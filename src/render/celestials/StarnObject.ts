import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  OctahedronGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { buildSpacetimeLensingField, type SpacetimeLensingHandle } from '../hull/spacetimeLensing';
import { disposeGroupResources } from './shared';

const DARIN_COUNT = 200;
const BREACH_ORIGIN = new Vector3(0.58, 0.32, 0.75).normalize();

/**
 * 특이천체 스타른 (starn):
 * 외피에 비유클리드 위상 격자 와이어프레임 + 간섭 파동 중력 껍질 + 블랙홀형 중력렌즈 굴절 헤일로를 적용하며,
 * breakRatio 증가에 따라 외피와 위상 격자가 기하학적으로 붕괴하며 내부의 순백색 미결정 진공 매질(다린) 핵이 드러난다.
 */
export class StarnObject extends Group {
  private readonly whiteCoreMaterial: ShaderMaterial;
  private readonly shellMaterial: ShaderMaterial;
  private readonly darinMaterial: ShaderMaterial;
  private readonly outerLattice: LineSegments;
  private readonly midLattice: LineSegments;
  private readonly outerLatticeMat: LineBasicMaterial;
  private readonly midLatticeMat: LineBasicMaterial;
  private readonly innerCrystalWire: LineSegments;
  private readonly lensing: SpacetimeLensingHandle;
  private readonly particleOrbit = new Group();
  private breakRatio = 0;

  constructor() {
    super();

    const innerRadius = 1.08;
    const shellRadius = 1.24;

    // 1. 내부 순백색 미결정 진공 매질(다린) 핵
    this.whiteCoreMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vLocalPos = position;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-viewPos.xyz);
          gl_Position = projectionMatrix * viewPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec3 dir = normalize(vLocalPos);
          float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
          float lattice = sin(dir.x * 24.0 + uTime * 1.1)
                        * sin(dir.y * 24.0 - uTime * 0.9)
                        * sin(dir.z * 24.0 + uTime * 1.0);
          float shimmer = 0.94 + 0.06 * lattice;
          vec3 pureWhite = vec3(1.0, 1.0, 1.0);
          vec3 edgeTint  = vec3(0.86, 0.97, 1.0);
          vec3 color = mix(edgeTint, pureWhite, pow(ndotv, 0.3)) * shimmer;
          gl_FragColor = vec4(color * 1.25, 1.0);
        }
      `,
    });
    this.add(new Mesh(new SphereGeometry(innerRadius, 48, 36), this.whiteCoreMaterial));

    // 내부 순백 결정질 위상 코어 와이어프레임
    const innerGeo = new OctahedronGeometry(innerRadius * 1.06, 1);
    this.innerCrystalWire = new LineSegments(
      new EdgesGeometry(innerGeo, 12),
      new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
    );
    innerGeo.dispose();
    this.add(this.innerCrystalWire);

    // 2. 외곽 간섭 파동 중력 껍질 (breakRatio에 따라 기하학적 균열·침식 붕괴)
    this.shellMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBreakRatio: { value: 0 },
        uBreachOrigin: { value: BREACH_ORIGIN },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vLocalPos = position;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-viewPos.xyz);
          gl_Position = projectionMatrix * viewPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uBreakRatio;
        uniform vec3 uBreachOrigin;
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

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
          float sum = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 4; i++) {
            sum += amp * noise3D(p);
            p = p * 2.08 + vec3(0.15, -0.19, 0.23);
            amp *= 0.5;
          }
          return sum;
        }

        void main() {
          vec3 dir = normalize(vLocalPos);
          float frontBias = dot(dir, normalize(uBreachOrigin)) * 0.5 + 0.5;
          float fractureNoise = fbm(dir * 4.5 + vec3(0.2, -0.15, 0.3));
          // Geometric hex/cubic step crack pattern
          float geoGrid = abs(sin(dir.x * 16.0)) * abs(sin(dir.y * 16.0)) * abs(sin(dir.z * 16.0));
          float peelField = frontBias * 0.62 + fractureNoise * 0.26 + geoGrid * 0.12;
          float threshold = mix(1.06, -0.06, uBreakRatio);
          float distToEdge = threshold - peelField;
          if (distToEdge < 0.0) discard;

          float wave1 = sin(dot(dir, vec3(14.0, 9.0, -11.0)) + uTime * 2.0);
          float wave2 = sin(dot(dir, vec3(-10.0, 15.0, 8.0)) - uTime * 1.5);
          float interference = smoothstep(0.32, 0.94, 0.5 + 0.25 * wave1 + 0.25 * wave2);

          float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float rim = pow(1.0 - ndotv, 2.2);

          vec3 voidAbyss  = vec3(0.01, 0.014, 0.032);
          vec3 waveTeal   = vec3(0.12, 0.88, 0.82);
          vec3 waveViolet = vec3(0.56, 0.26, 0.98);
          vec3 waveColor  = mix(waveTeal, waveViolet, 0.5 + 0.5 * wave2);

          vec3 baseShell = gl_FrontFacing
            ? voidAbyss + waveColor * (interference * 0.36 + rim * 1.05)
            : mix(vec3(0.2, 0.36, 0.52), vec3(0.92, 0.98, 1.0), 0.6);

          float ablationRim = (1.0 - smoothstep(0.0, 0.11, distToEdge))
                            * smoothstep(0.0, 0.02, uBreakRatio);
          float innerGlow = (1.0 - smoothstep(0.0, 0.25, distToEdge))
                          * smoothstep(0.0, 0.02, uBreakRatio);
          vec3 annihilationColor = mix(vec3(0.36, 0.94, 1.0), vec3(1.0, 1.0, 1.0), ablationRim);
          vec3 finalColor = baseShell + vec3(0.24, 0.72, 0.92) * innerGlow * 0.6;
          finalColor = mix(finalColor, annihilationColor * 1.55, ablationRim);

          gl_FragColor = vec4(finalColor, 0.96);
        }
      `,
      transparent: true,
      side: DoubleSide,
      depthWrite: true,
    });
    this.add(new Mesh(new SphereGeometry(shellRadius, 56, 42), this.shellMaterial));

    // 3. 비유클리드 위상 격자 와이어프레임 (2중 역회전 다면체 케이지 — 껍질 파쇄 시 바깥으로 붕괴·소산)
    this.outerLatticeMat = new LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.68,
    });
    this.midLatticeMat = new LineBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.62,
    });

    const outerCageGeo = new IcosahedronGeometry(shellRadius * 1.14, 1);
    this.outerLattice = new LineSegments(new EdgesGeometry(outerCageGeo, 10), this.outerLatticeMat);
    outerCageGeo.dispose();

    const midCageGeo = new IcosahedronGeometry(shellRadius * 1.06, 0);
    this.midLattice = new LineSegments(new EdgesGeometry(midCageGeo, 10), this.midLatticeMat);
    midCageGeo.dispose();
    this.add(this.outerLattice, this.midLattice);

    // 4. 중력렌즈 굴절 헤일로 (블랙홀형 아인슈타인 링 왜곡장)
    this.lensing = buildSpacetimeLensingField({
      tier: 10,
      radius: 2.95,
      tintHex: 0x67e8f9,
    });
    this.add(this.lensing.group);

    // 5. 외곽 및 균열 틈에서 새어 나오는 다린 입자 (Points)
    const positions = new Float32Array(DARIN_COUNT * 3);
    const colors = new Float32Array(DARIN_COUNT * 3);
    const seeds = new Float32Array(DARIN_COUNT);
    const tempColor = new Color();

    for (let index = 0; index < DARIN_COUNT; index += 1) {
      const azimuth = Math.random() * Math.PI * 2;
      const vertical = Math.random() * 2 - 1;
      const horizontal = Math.sqrt(1 - vertical * vertical);
      const radius = shellRadius * (1.08 + Math.pow(Math.random(), 1.5) * 0.72);

      const offset = index * 3;
      positions[offset] = Math.cos(azimuth) * horizontal * radius;
      positions[offset + 1] = vertical * radius;
      positions[offset + 2] = Math.sin(azimuth) * horizontal * radius;

      const hue = index % 3 === 0 ? 0.48 : index % 3 === 1 ? 0.74 : 0.54;
      const sat = index % 3 === 2 ? 0.12 : 0.8;
      tempColor.setHSL(hue, sat, 0.74 + Math.random() * 0.22);
      colors[offset] = tempColor.r;
      colors[offset + 1] = tempColor.g;
      colors[offset + 2] = tempColor.b;
      seeds[index] = Math.random() * Math.PI * 2;
    }

    const darinGeometry = new BufferGeometry();
    darinGeometry.setAttribute('position', new BufferAttribute(positions, 3));
    darinGeometry.setAttribute('color', new BufferAttribute(colors, 3));
    darinGeometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));

    this.darinMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBreakRatio: { value: 0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uBreakRatio;
        attribute vec3 color;
        attribute float aSeed;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = mix(color, vec3(0.97, 0.99, 1.0), uBreakRatio * 0.65);
          float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + aSeed);
          vAlpha = (0.3 + 0.65 * pulse) * (0.75 + uBreakRatio * 0.35);
          vec3 pos = position * (1.0 + 0.045 * sin(uTime * 1.4 + aSeed));
          vec4 viewPos = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = (9.5 + 8.5 * pulse + uBreakRatio * 4.5) / max(-viewPos.z, 0.1);
          gl_Position = projectionMatrix * viewPos;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 2.2);
          gl_FragColor = vec4(vColor * 1.3, soft * vAlpha);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    this.particleOrbit.add(new Points(darinGeometry, this.darinMaterial));
    this.add(this.particleOrbit);
  }

  setBreakRatio(ratio: number): void {
    const clamped = Math.min(1, Math.max(0, ratio));
    this.breakRatio = clamped;
    this.shellMaterial.uniforms.uBreakRatio.value = clamped;
    this.darinMaterial.uniforms.uBreakRatio.value = clamped;

    // 껍질이 파쇄될수록 외곽 위상 격자가 팽창하며 붕괴·소산되고 백색 중력렌즈가 밝아짐
    const cageExpand = 1 + clamped * 0.42;
    this.outerLattice.scale.setScalar(cageExpand);
    this.midLattice.scale.setScalar(1 + clamped * 0.28);
    this.outerLatticeMat.opacity = Math.max(0, (1 - clamped) * 0.72);
    this.midLatticeMat.opacity = Math.max(0, (1 - clamped * 1.15) * 0.65);
    this.outerLattice.visible = clamped < 0.98;
    this.midLattice.visible = clamped < 0.88;

    this.lensing.setTintHex(clamped > 0.6 ? 0xf8fafc : 0x67e8f9);
    this.lensing.setRadiusScale(1 + clamped * 0.16);
  }

  update(_dt: number, elapsedTime: number, camera: Camera): void {
    this.whiteCoreMaterial.uniforms.uTime.value = elapsedTime;
    this.shellMaterial.uniforms.uTime.value = elapsedTime;
    this.darinMaterial.uniforms.uTime.value = elapsedTime;

    const rotBoost = 1 + this.breakRatio * 1.8;
    this.outerLattice.rotation.set(
      elapsedTime * 0.14 * rotBoost,
      elapsedTime * 0.22 * rotBoost,
      elapsedTime * 0.08,
    );
    this.midLattice.rotation.set(
      -elapsedTime * 0.21 * rotBoost,
      -elapsedTime * 0.16 * rotBoost,
      elapsedTime * 0.19,
    );
    this.innerCrystalWire.rotation.set(elapsedTime * 0.12, -elapsedTime * 0.18, 0);

    this.lensing.update(elapsedTime, camera);
    this.particleOrbit.rotation.y = elapsedTime * 0.14;
    this.particleOrbit.rotation.x = Math.sin(elapsedTime * 0.18) * 0.09;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
