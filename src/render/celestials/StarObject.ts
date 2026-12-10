import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const FLARE_PARTICLE_COUNT = 220;

export class StarObject extends Group {
  private readonly coreMesh: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly coreMaterial: ShaderMaterial;
  private readonly coronaMaterial: ShaderMaterial;
  private readonly flareMaterial: ShaderMaterial;

  constructor() {
    super();

    const coreRadius = 1.05;

    // 1. 항성 광구 (3D 대류 셀 + 흑점 + 주연감광 셰이더)
    this.coreMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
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

          float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
          float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
          float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
          float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
          float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
          float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
          float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
          float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);

          float nxy0 = mix(nx00, nx10, f.y);
          float nxy1 = mix(nx01, nx11, f.y);

          return mix(nxy0, nxy1, f.z);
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

          // 끓어오르는 플라즈마 대류 패턴 (도메인 워핑)
          vec3 flow = vec3(uTime * 0.14, -uTime * 0.11, uTime * 0.09);
          float warp = fbm(dir * 3.2 + flow);
          float granules = fbm(dir * 7.5 - flow * 1.4 + warp * 1.6);

          // 흑점(어두운 영역)과 백반(고온 플라즈마 영역) 대비
          float spotMask = smoothstep(0.24, 0.42, warp * 0.65 + granules * 0.35);
          float hotSpots = smoothstep(0.62, 0.88, granules);

          // 물리적 주연감광: 정면은 눈부신 백황색, 가장자리로 갈수록 짙은 적주황색
          float ndotv = max(dot(normalize(vNormalView), normalize(vViewDirection)), 0.0);
          float limb = pow(ndotv, 0.55);

          vec3 sunspotColor = vec3(0.42, 0.08, 0.01);
          vec3 edgeCrimson  = vec3(0.95, 0.24, 0.03);
          vec3 midGold      = vec3(1.0, 0.66, 0.14);
          vec3 coreWhite    = vec3(1.0, 0.97, 0.85);

          vec3 surface = mix(sunspotColor, midGold, spotMask);
          surface = mix(surface, coreWhite, hotSpots * 0.85);

          vec3 finalColor = mix(edgeCrimson, surface, limb);
          // 가장자리 극소 테두리에 얇은 채층 림 하이라이트 추가
          float chromosphere = pow(1.0 - ndotv, 3.5) * 0.45;
          finalColor += vec3(1.0, 0.42, 0.08) * chromosphere;

          gl_FragColor = vec4(finalColor * (0.95 + limb * 0.35), 1.0);
        }
      `,
    });

    this.coreMesh = new Mesh(
      new SphereGeometry(coreRadius, 48, 36),
      this.coreMaterial,
    );
    this.add(this.coreMesh);

    // 2. 외곽 코로나 대기 (BackSide 역법선 내적으로 Bloom 없이 부드러운 빛 번짐 구현)
    this.coronaMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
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
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          // BackSide 구체이므로 중심 뒤쪽이 1.0, 외곽 실루엣 끝단이 0.0으로 자연 감쇠
          float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDirection)));
          float glow = pow(facing, 3.4);

          // 은은하게 일렁이는 코로나 스트리머(방사형 광선)
          vec3 dir = normalize(vLocalPos);
          float angle = atan(dir.y, dir.x);
          float rays = 0.88 + 0.12 * sin(angle * 7.0 + dir.z * 5.0 + uTime * 0.8)
                             * cos(angle * 11.0 - uTime * 0.5);

          vec3 innerGlow = vec3(1.0, 0.72, 0.28);
          vec3 outerGlow = vec3(0.92, 0.28, 0.05);
          vec3 color = mix(outerGlow, innerGlow, clamp(glow * 1.4, 0.0, 1.0));

          float alpha = glow * rays * 0.92;
          gl_FragColor = vec4(color * 1.15, clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });

    this.add(
      new Mesh(
        new SphereGeometry(coreRadius * 1.62, 40, 32),
        this.coronaMaterial,
      ),
    );

    // 3. 주변 플레어 / 코로나 방출 입자 (사각 점 대신 부드러운 원형 글로우 스프라이트)
    const positions = new Float32Array(FLARE_PARTICLE_COUNT * 3);
    const colors = new Float32Array(FLARE_PARTICLE_COUNT * 3);
    const seeds = new Float32Array(FLARE_PARTICLE_COUNT);
    const tempColor = new Color();

    for (let i = 0; i < FLARE_PARTICLE_COUNT; i += 1) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = coreRadius * (1.83 + Math.pow(Math.random(), 1.8) * 0.34);

      const offset = i * 3;
      positions[offset] = r * Math.sin(phi) * Math.cos(theta);
      positions[offset + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[offset + 2] = r * Math.cos(phi);

      tempColor.setHSL(0.06 + Math.random() * 0.06, 0.95, 0.55 + Math.random() * 0.25);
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
      uniforms: {
        uTime: { value: 0 },
      },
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

          // 표면 위로 미세하게 부풀었다 가라앉는 플레어 움직임
          vec3 displaced = position * (1.0 + 0.035 * sin(uTime * 1.4 + aSeed * 1.7));
          vec4 viewPosition = modelViewMatrix * vec4(displaced, 1.0);
          gl_PointSize = (10.0 + 10.0 * pulse) / max(-viewPosition.z, 0.1);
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
          gl_FragColor = vec4(vColor * 1.2, soft * vAlpha);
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
    this.coreMesh.rotation.y = elapsedTime * 0.06;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}