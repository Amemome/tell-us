import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const DARIN_COUNT = 180;
// 반중력자 투사가 집중되어 껍질이 벗겨지기 시작하는 전면부 방향
const BREACH_ORIGIN = new Vector3(0.58, 0.32, 0.75).normalize();

export class StarnObject extends Group {
  private readonly whiteCoreMaterial: ShaderMaterial;
  private readonly shellMaterial: ShaderMaterial;
  private readonly haloMaterial: ShaderMaterial;
  private readonly darinMaterial: ShaderMaterial;
  private readonly particleOrbit = new Group();

  constructor() {
    super();

    const innerRadius = 1.14;
    const shellRadius = 1.26;

    // 1. 내부 순백색 공간 (껍질이 벗겨지면 드러나는 고요한 상위 차원 백색 공간)
    this.whiteCoreMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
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
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          vec3 dir = normalize(vLocalPos);
          float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);

          // 상위 차원의 편린을 암시하는 미세한 기하학 간섭 파문
          float lattice = sin(dir.x * 22.0 + uTime * 0.9)
                        * sin(dir.y * 22.0 - uTime * 0.7)
                        * sin(dir.z * 22.0 + uTime * 0.8);
          float shimmer = 0.94 + 0.06 * lattice;

          // 중심은 순백색, 가장자리는 차가운 빙청색 발광
          vec3 pureWhite = vec3(1.0, 1.0, 1.0);
          vec3 edgeTint  = vec3(0.84, 0.95, 1.0);
          vec3 color = mix(edgeTint, pureWhite, pow(ndotv, 0.35)) * shimmer;

          gl_FragColor = vec4(color * 1.18, 1.0);
        }
      `,
    });

    this.add(
      new Mesh(new SphereGeometry(innerRadius, 48, 36), this.whiteCoreMaterial),
    );

    // 2. 외곽 중력 껍질 (파동 중첩 간섭 무늬 + 반중력자 쌍소멸로 벗겨지는 이중면 껍질)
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

          return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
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

          // 반중력자 투사 지점으로부터 퍼져 나가는 침식 마스크
          float frontBias = dot(dir, normalize(uBreachOrigin)) * 0.5 + 0.5;
          float fractureNoise = fbm(dir * 4.2 + vec3(0.2, -0.15, 0.3));
          float fineCrack = fbm(dir * 11.0 - vec3(uTime * 0.05));

          float peelField = frontBias * 0.66 + fractureNoise * 0.26 + fineCrack * 0.08;
          // uBreakRatio = 0.0 이면 전원 유지, 0.42면 전면 껍질 일부 파열, 1.0이면 완전 소멸
          float threshold = mix(1.06, -0.06, uBreakRatio);
          float distToEdge = threshold - peelField;

          if (distToEdge < 0.0) discard;

          // 에너지 공백 파동의 중첩 간섭 무늬
          float wave1 = sin(dot(dir, vec3(14.0, 9.0, -11.0)) + uTime * 1.9);
          float wave2 = sin(dot(dir, vec3(-10.0, 15.0, 8.0)) - uTime * 1.4);
          float interference = smoothstep(0.35, 0.95, 0.5 + 0.25 * wave1 + 0.25 * wave2);

          float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float rim = pow(1.0 - ndotv, 2.4);

          vec3 voidAbyss  = vec3(0.008, 0.012, 0.026);
          vec3 waveTeal   = vec3(0.10, 0.86, 0.78);
          vec3 waveViolet = vec3(0.50, 0.24, 0.96);
          vec3 waveColor  = mix(waveTeal, waveViolet, 0.5 + 0.5 * wave2);

          // 껍질 바깥면(앞면)은 암흑 중력 껍질, 안쪽면(뒷면)은 백색 공간 반사광이 비침
          vec3 baseShell = gl_FrontFacing
            ? voidAbyss + waveColor * (interference * 0.32 + rim * 0.95)
            : mix(vec3(0.18, 0.32, 0.45), vec3(0.85, 0.96, 1.0), 0.55);

          // 벗겨지는 경계선(distToEdge -> 0)에서 일어나는 중력자-반중력자 쌍소멸 방전
          float ablationRim = (1.0 - smoothstep(0.0, 0.11, distToEdge))
                            * smoothstep(0.0, 0.02, uBreakRatio);
          float innerGlow = (1.0 - smoothstep(0.0, 0.24, distToEdge))
                          * smoothstep(0.0, 0.02, uBreakRatio);

          vec3 annihilationColor = mix(vec3(0.32, 0.92, 1.0), vec3(1.0, 1.0, 1.0), ablationRim);
          vec3 finalColor = baseShell;
          finalColor += vec3(0.22, 0.68, 0.85) * innerGlow * 0.55;
          finalColor = mix(finalColor, annihilationColor * 1.45, ablationRim);

          gl_FragColor = vec4(finalColor, 0.97);
        }
      `,
      transparent: true,
      side: DoubleSide,
      depthWrite: true,
    });

    this.add(
      new Mesh(new SphereGeometry(shellRadius, 64, 48), this.shellMaterial),
    );

    // 3. 외곽 중력 간섭 코로나 헤일로 (껍질이 깨질수록 차가운 중력 아우라가 걷힘)
    this.haloMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBreakRatio: { value: 0 },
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
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDir)));
          float glow = pow(facing, 3.6);
          vec3 dir = normalize(vLocalPos);
          float pulse = 0.88 + 0.12 * sin(dir.y * 12.0 + dir.x * 9.0 - uTime * 2.2);

          vec3 shellAura = mix(vec3(0.36, 0.18, 0.85), vec3(0.14, 0.85, 0.78), glow);
          vec3 whiteAura = vec3(0.86, 0.96, 1.0);
          vec3 color = mix(shellAura, whiteAura, uBreakRatio);

          float alpha = glow * pulse * mix(0.85, 0.65, uBreakRatio);
          gl_FragColor = vec4(color * 1.15, clamp(alpha, 0.0, 0.9));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });

    this.add(
      new Mesh(new SphereGeometry(shellRadius * 1.38, 40, 32), this.haloMaterial),
    );

    // 4. 외곽 및 균열 틈에서 새어 나오는 '신의 손' 다린 입자 (원형 글로우 스프라이트)
    const positions = new Float32Array(DARIN_COUNT * 3);
    const colors = new Float32Array(DARIN_COUNT * 3);
    const seeds = new Float32Array(DARIN_COUNT);
    const tempColor = new Color();

    for (let index = 0; index < DARIN_COUNT; index += 1) {
      const azimuth = Math.random() * Math.PI * 2;
      const vertical = Math.random() * 2 - 1;
      const horizontal = Math.sqrt(1 - vertical * vertical);
      const radius = shellRadius * (1.06 + Math.pow(Math.random(), 1.5) * 0.68);

      const offset = index * 3;
      positions[offset] = Math.cos(azimuth) * horizontal * radius;
      positions[offset + 1] = vertical * radius;
      positions[offset + 2] = Math.sin(azimuth) * horizontal * radius;

      // 청록, 보라, 순백빛이 섞인 상위 차원 매개체 색조
      const hue = index % 3 === 0 ? 0.48 : index % 3 === 1 ? 0.74 : 0.54;
      const sat = index % 3 === 2 ? 0.15 : 0.78;
      tempColor.setHSL(hue, sat, 0.72 + Math.random() * 0.22);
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
          vColor = mix(color, vec3(0.95, 0.99, 1.0), uBreakRatio * 0.55);
          float pulse = 0.5 + 0.5 * sin(uTime * 2.1 + aSeed);
          vAlpha = (0.3 + 0.65 * pulse) * (0.75 + uBreakRatio * 0.35);

          vec3 pos = position * (1.0 + 0.04 * sin(uTime * 1.3 + aSeed));
          vec4 viewPos = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = (9.5 + 8.5 * pulse + uBreakRatio * 4.0) / max(-viewPos.z, 0.1);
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
          gl_FragColor = vec4(vColor * 1.25, soft * vAlpha);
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
    this.shellMaterial.uniforms.uBreakRatio.value = clamped;
    this.haloMaterial.uniforms.uBreakRatio.value = clamped;
    this.darinMaterial.uniforms.uBreakRatio.value = clamped;
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.whiteCoreMaterial.uniforms.uTime.value = elapsedTime;
    this.shellMaterial.uniforms.uTime.value = elapsedTime;
    this.haloMaterial.uniforms.uTime.value = elapsedTime;
    this.darinMaterial.uniforms.uTime.value = elapsedTime;

    this.particleOrbit.rotation.y = elapsedTime * 0.14;
    this.particleOrbit.rotation.x = Math.sin(elapsedTime * 0.18) * 0.09;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}