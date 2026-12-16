import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  Mesh,
  Points,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

export type StarVariant = 'star' | 'blue-supergiant';

const FLARE_PARTICLE_COUNT = 220;

const buildProminenceLoop = (
  radius: number,
  azimuth: number,
  latitude: number,
  archHeight: number,
  spanRad: number,
  material: ShaderMaterial,
): Mesh => {
  const pts: Vector3[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const a = azimuth + (t - 0.5) * spanRad;
    const lat = latitude + Math.sin(t * Math.PI) * 0.12;
    const r = radius * 0.97 + Math.sin(t * Math.PI) * archHeight;
    pts.push(
      new Vector3(
        r * Math.cos(lat) * Math.cos(a),
        r * Math.sin(lat),
        r * Math.cos(lat) * Math.sin(a),
      ),
    );
  }
  const curve = new CatmullRomCurve3(pts);
  return new Mesh(new TubeGeometry(curve, 24, 0.036, 6, false), material);
};

/**
 * 주계열 항성 (star) & 청색 초거성 (blue-supergiant):
 * - star: 대류 입상반 광구 + 자기력선 아치형 코로나 플레어 루프(TubeGeometry 5기) + 코로나 헤일로.
 * - blue-supergiant: 고속 자전 적도 팽창 청백색 고온 광구 + 적도 방출 항성풍 원반 셰이더.
 */
export class StarObject extends Group {
  private readonly variant: StarVariant;
  private readonly spinGroup = new Group();
  private readonly coreMaterial: ShaderMaterial;
  private readonly coronaMaterial: ShaderMaterial;
  private readonly flareMaterial: ShaderMaterial;
  private readonly loopMaterial: ShaderMaterial | null = null;
  private readonly windDiskMaterial: ShaderMaterial | null = null;

  constructor(variant: StarVariant = 'star') {
    super();
    this.variant = variant;

    const isBlue = variant === 'blue-supergiant';
    const coreRadius = isBlue ? 1.18 : 1.05;

    this.add(this.spinGroup);

    // 1. 항성 광구 (3D 대류 셀 + 흑점/고온 영역 + 주연감광)
    this.coreMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIsBlue: { value: isBlue ? 1.0 : 0.0 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          vLocalPos = position;
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDirection = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIsBlue;
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        float hash31(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        float noise3D(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = hash31(i);
          float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
          float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
          float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
          float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
          float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
          float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
          float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
          return mix(
            mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
            mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
            f.z
          );
        }

        float fbm(vec3 p) {
          float value = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 4; i++) {
            value += amp * noise3D(p);
            p = p * 2.07 + vec3(0.13, -0.17, 0.21);
            amp *= 0.5;
          }
          return value;
        }

        void main() {
          vec3 dir = normalize(vLocalPos);
          float speed = mix(1.0, 1.9, uIsBlue);
          vec3 flow = vec3(uTime * 0.14 * speed, -uTime * 0.11 * speed, uTime * 0.09 * speed);
          float warp = fbm(dir * 3.4 + flow);
          float granules = fbm(dir * 7.8 - flow * 1.4 + warp * 1.6);

          float spotMask = smoothstep(0.24, 0.42, warp * 0.65 + granules * 0.35);
          float hotSpots = smoothstep(0.60, 0.88, granules);
          float ndotv = max(dot(normalize(vNormalView), normalize(vViewDirection)), 0.0);
          float limb = pow(ndotv, mix(0.55, 0.42, uIsBlue));

          // Yellow G-type palette vs O/B-type Blue Supergiant palette
          vec3 darkCol = mix(vec3(0.42, 0.08, 0.01), vec3(0.08, 0.28, 0.78), uIsBlue);
          vec3 edgeCol = mix(vec3(0.95, 0.24, 0.03), vec3(0.16, 0.56, 1.0), uIsBlue);
          vec3 midCol  = mix(vec3(1.0, 0.66, 0.14), vec3(0.58, 0.88, 1.0), uIsBlue);
          vec3 coreCol = mix(vec3(1.0, 0.97, 0.85), vec3(0.96, 0.99, 1.0), uIsBlue);

          vec3 surface = mix(darkCol, midCol, spotMask);
          surface = mix(surface, coreCol, hotSpots * 0.88);
          vec3 finalColor = mix(edgeCol, surface, limb);

          // Gravity darkening at oblate equator for blue supergiant (brighter poles)
          float polarBoost = 1.0 + uIsBlue * abs(dir.y) * 0.24;
          float chromosphere = pow(1.0 - ndotv, 3.2) * 0.5;
          finalColor += mix(vec3(1.0, 0.42, 0.08), vec3(0.42, 0.88, 1.0), uIsBlue) * chromosphere;

          gl_FragColor = vec4(finalColor * (0.98 + limb * 0.38) * polarBoost, 1.0);
        }
      `,
    });

    const coreMesh = new Mesh(new SphereGeometry(coreRadius, 48, 36), this.coreMaterial);
    if (isBlue) {
      // 고속 자전으로 적도가 부푼 편구형 청색 초거성
      coreMesh.scale.set(1.16, 0.86, 1.16);
    }
    this.spinGroup.add(coreMesh);

    // 2. 변형별 고유 구조물
    if (!isBlue) {
      // 주계열 항성: 자기력선 아치형 코로나 플레어 루프 5기 (TubeGeometry)
      this.loopMaterial = new ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 vp = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-vp.xyz);
            gl_Position = projectionMatrix * vp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            float flow = 0.65 + 0.35 * sin(vUv.x * 18.0 - uTime * 4.5);
            float arch = sin(vUv.x * 3.14159265);
            float core = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.7);
            vec3 col = mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.92, 0.62), arch * core);
            float alpha = (0.35 + 0.65 * arch) * flow * core;
            gl_FragColor = vec4(col * 1.55, clamp(alpha, 0.0, 0.92));
          }
        `,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });

      const loopSpecs: ReadonlyArray<[number, number, number, number]> = [
        [0.4, 0.25, 0.54, 0.72],
        [1.75, -0.32, 0.48, 0.64],
        [3.1, 0.14, 0.62, 0.78],
        [4.55, -0.18, 0.44, 0.6],
        [5.6, 0.42, 0.5, 0.68],
      ];
      for (const [az, lat, h, span] of loopSpecs) {
        this.spinGroup.add(buildProminenceLoop(coreRadius, az, lat, h, span, this.loopMaterial));
      }
    } else {
      // 청색 초거성: 적도 방출 항성풍 원반 셰이더 (Be-star / Luminous Blue Variable outflow disk)
      this.windDiskMaterial = new ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec3 vLocalPos;
          void main() {
            float r = length(vLocalPos.xy);
            float t = clamp((r - 1.32) / (3.15 - 1.32), 0.0, 1.0);
            float ang = atan(vLocalPos.y, vLocalPos.x);
            float spiral = 0.55 + 0.45 * sin(ang * 5.0 - r * 7.5 + uTime * 4.2);
            float radialWave = 0.72 + 0.28 * sin(r * 16.0 - uTime * 5.8);
            float innerFade = smoothstep(0.0, 0.14, t);
            float outerFade = pow(1.0 - t, 1.55);
            vec3 innerWhite = vec3(0.88, 0.97, 1.0);
            vec3 midCyan = vec3(0.24, 0.78, 1.0);
            vec3 outerIndigo = vec3(0.22, 0.34, 0.96);
            vec3 col = mix(innerWhite, midCyan, smoothstep(0.0, 0.48, t));
            col = mix(col, outerIndigo, smoothstep(0.48, 1.0, t));
            float alpha = innerFade * outerFade * spiral * radialWave * 0.85;
            if (alpha < 0.01) discard;
            gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.9));
          }
        `,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });

      const disk = new Mesh(new RingGeometry(1.32, 3.15, 96, 8), this.windDiskMaterial);
      disk.rotation.x = Math.PI / 2;
      this.spinGroup.add(disk);
      this.spinGroup.rotation.set(0.24, 0, -0.18);
    }

    // 3. 외곽 코로나 대기 (BackSide)
    this.coronaMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIsBlue: { value: isBlue ? 1.0 : 0.0 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          vLocalPos = position;
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDirection = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIsBlue;
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDirection)));
          float glow = pow(facing, 3.3);
          vec3 dir = normalize(vLocalPos);
          float angle = atan(dir.y, dir.x);
          float rays = 0.86 + 0.14 * sin(angle * 7.0 + dir.z * 5.0 + uTime * 0.9)
                             * cos(angle * 11.0 - uTime * 0.6);

          vec3 innerGlow = mix(vec3(1.0, 0.72, 0.28), vec3(0.76, 0.95, 1.0), uIsBlue);
          vec3 outerGlow = mix(vec3(0.92, 0.28, 0.05), vec3(0.14, 0.48, 1.0), uIsBlue);
          vec3 color = mix(outerGlow, innerGlow, clamp(glow * 1.45, 0.0, 1.0));
          float alpha = glow * rays * 0.94;
          gl_FragColor = vec4(color * 1.2, clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });

    const coronaMesh = new Mesh(
      new SphereGeometry(coreRadius * 1.65, 40, 32),
      this.coronaMaterial,
    );
    if (isBlue) coronaMesh.scale.set(1.12, 0.92, 1.12);
    this.add(coronaMesh);

    // 4. 주변 플레어 / 항성풍 방출 입자 (Points)
    const positions = new Float32Array(FLARE_PARTICLE_COUNT * 3);
    const colors = new Float32Array(FLARE_PARTICLE_COUNT * 3);
    const seeds = new Float32Array(FLARE_PARTICLE_COUNT);
    const tempColor = new Color();

    for (let i = 0; i < FLARE_PARTICLE_COUNT; i += 1) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = coreRadius * (1.42 + Math.pow(Math.random(), 1.6) * 0.75);

      const offset = i * 3;
      positions[offset] = r * Math.sin(phi) * Math.cos(theta);
      positions[offset + 1] = r * Math.sin(phi) * Math.sin(theta) * (isBlue ? 0.65 : 1.0);
      positions[offset + 2] = r * Math.cos(phi);

      if (isBlue) {
        tempColor.setHSL(0.54 + Math.random() * 0.08, 0.92, 0.65 + Math.random() * 0.28);
      } else {
        tempColor.setHSL(0.06 + Math.random() * 0.06, 0.95, 0.55 + Math.random() * 0.25);
      }
      colors[offset] = tempColor.r;
      colors[offset + 1] = tempColor.g;
      colors[offset + 2] = tempColor.b;
      seeds[i] = Math.random() * Math.PI * 2;
    }

    const flareGeometry = new BufferGeometry();
    flareGeometry.setAttribute('position', new BufferAttribute(positions, 3));
    flareGeometry.setAttribute('color', new BufferAttribute(colors, 3));
    flareGeometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));

    this.flareMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        attribute vec3 color;
        attribute float aSeed;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = color;
          float pulse = 0.5 + 0.5 * sin(uTime * 1.9 + aSeed);
          vAlpha = 0.25 + 0.65 * pulse;
          vec3 displaced = position * (1.0 + 0.04 * sin(uTime * 1.6 + aSeed * 1.7));
          vec4 viewPosition = modelViewMatrix * vec4(displaced, 1.0);
          gl_PointSize = (9.5 + 9.5 * pulse) / max(-viewPosition.z, 0.1);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec2 center = gl_PointCoord - vec2(0.5);
          float dist = length(center) * 2.0;
          if (dist > 1.0) discard;
          float soft = pow(1.0 - dist, 2.2);
          gl_FragColor = vec4(vColor * 1.25, soft * vAlpha);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    this.add(new Points(flareGeometry, this.flareMaterial));
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.coreMaterial.uniforms.uTime.value = elapsedTime;
    this.coronaMaterial.uniforms.uTime.value = elapsedTime;
    this.flareMaterial.uniforms.uTime.value = elapsedTime;
    if (this.loopMaterial) this.loopMaterial.uniforms.uTime.value = elapsedTime;
    if (this.windDiskMaterial) this.windDiskMaterial.uniforms.uTime.value = elapsedTime;
    this.spinGroup.rotation.y = elapsedTime * (this.variant === 'blue-supergiant' ? 0.34 : 0.09);
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
