import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const EMBER_COUNT = 120;
const LIGHT_DIR = new Vector3(1.0, 0.45, 0.85).normalize();

/**
 * 용암 원시행성 (proto-planet):
 * 냉각 중인 암석 지각 구체 + 내부 용암이 갈라진 틈으로 붉게 빛나는 3D FBM 마그마 균열 셰이더 + 화산 가스 대기 림.
 */
export class ProtoPlanetObject extends Group {
  private readonly planetMesh: Mesh;
  private readonly crustMaterial: ShaderMaterial;
  private readonly hazeMaterial: ShaderMaterial;
  private readonly emberMaterial: ShaderMaterial;

  constructor() {
    super();

    const radius = 1.18;

    // 1. 냉각 암석 지각 + 3D FBM 마그마 균열 셰이더
    this.crustMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLightDir: { value: LIGHT_DIR },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        void main() {
          vLocalPos = position;
          vec4 vp = modelViewMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-vp.xyz);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uLightDir;
        varying vec3 vLocalPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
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
            p = p * 2.1 + vec3(0.19, -0.13, 0.27);
            amp *= 0.5;
          }
          return sum;
        }

        void main() {
          vec3 dir = normalize(vLocalPos);
          float warp = fbm(dir * 3.4 + vec3(uTime * 0.02));
          float plates = fbm(dir * 5.8 + vec3(warp * 1.4));
          float detail = fbm(dir * 13.0 - vec3(warp * 0.9));

          // Ridge noise creates sharp glowing tectonic magma fissures between cooled basalt plates
          float ridge1 = 1.0 - abs(plates * 2.0 - 1.0);
          float ridge2 = 1.0 - abs(detail * 2.0 - 1.0);
          float crack = smoothstep(0.76, 0.96, ridge1) + smoothstep(0.84, 0.98, ridge2) * 0.55;
          float magmaPool = smoothstep(0.68, 0.88, warp) * 0.45;
          float lavaMask = clamp(crack + magmaPool, 0.0, 1.0);

          float pulse = 0.86 + 0.14 * sin(uTime * 2.1 + warp * 8.0);

          // Basalt crust shaded by directional sunlight
          float ndotl = dot(normalize(vWorldNormal), normalize(uLightDir));
          float day = smoothstep(-0.18, 0.35, ndotl);
          vec3 basaltDark = vec3(0.08, 0.07, 0.08);
          vec3 basaltLit = vec3(0.32, 0.25, 0.22);
          vec3 crust = mix(basaltDark, basaltLit, day * (0.65 + detail * 0.35));

          // Glowing incandescent lava veins (visible even on the night side!)
          vec3 lavaRed = vec3(0.92, 0.16, 0.03);
          vec3 lavaOrange = vec3(1.0, 0.54, 0.08);
          vec3 lavaCore = vec3(1.0, 0.92, 0.65);
          vec3 lava = mix(lavaRed, lavaOrange, smoothstep(0.2, 0.72, lavaMask));
          lava = mix(lava, lavaCore, smoothstep(0.75, 1.0, lavaMask));

          float ndotv = max(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0);
          float fresnel = pow(1.0 - ndotv, 3.0);
          vec3 volcanicRim = vec3(0.95, 0.34, 0.08) * fresnel * 0.55;

          vec3 col = mix(crust, lava * 1.45 * pulse, smoothstep(0.12, 0.85, lavaMask));
          col += volcanicRim;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.planetMesh = new Mesh(new SphereGeometry(radius, 48, 36), this.crustMaterial);
    this.add(this.planetMesh);

    // 2. 희박한 화산 가스 대기 림 (BackSide)
    this.hazeMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLightDir: { value: LIGHT_DIR },
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 vp = modelViewMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-vp.xyz);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uLightDir;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          float facing = max(0.0, -dot(normalize(vViewNormal), normalize(vViewDir)));
          float halo = pow(facing, 3.6);
          float sunSide = smoothstep(-0.3, 0.45, dot(normalize(vWorldNormal), normalize(uLightDir)));
          float flicker = 0.92 + 0.08 * sin(uTime * 1.9);
          vec3 col = mix(vec3(0.78, 0.22, 0.06), vec3(1.0, 0.58, 0.22), sunSide);
          gl_FragColor = vec4(col * 1.2 * flicker, clamp(halo * (0.28 + sunSide * 0.48), 0.0, 0.85));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });
    this.add(new Mesh(new SphereGeometry(radius * 1.12, 36, 28), this.hazeMaterial));

    // 3. 상공으로 솟아오르는 화산재·불티 입자 (Points)
    const positions = new Float32Array(EMBER_COUNT * 3);
    const seeds = new Float32Array(EMBER_COUNT);
    for (let i = 0; i < EMBER_COUNT; i += 1) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = radius * (1.06 + Math.random() * 0.34);
      const off = i * 3;
      positions[off] = r * Math.sin(phi) * Math.cos(theta);
      positions[off + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[off + 2] = r * Math.cos(phi);
      seeds[i] = Math.random() * Math.PI * 2;
    }

    const emberGeo = new BufferGeometry();
    emberGeo.setAttribute('position', new BufferAttribute(positions, 3));
    emberGeo.setAttribute('aSeed', new BufferAttribute(seeds, 1));

    this.emberMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        attribute float aSeed;
        varying float vAlpha;
        void main() {
          float p = 0.5 + 0.5 * sin(uTime * 2.4 + aSeed);
          vAlpha = 0.25 + 0.7 * p;
          vec3 pos = position * (1.0 + 0.04 * sin(uTime * 1.5 + aSeed));
          vec4 vp = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = (6.5 + 5.5 * p) / max(-vp.z, 0.1);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 2.0);
          gl_FragColor = vec4(vec3(1.0, 0.52, 0.14) * 1.35, soft * vAlpha);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.add(new Points(emberGeo, this.emberMaterial));
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.crustMaterial.uniforms.uTime.value = elapsedTime;
    this.hazeMaterial.uniforms.uTime.value = elapsedTime;
    this.emberMaterial.uniforms.uTime.value = elapsedTime;
    this.planetMesh.rotation.y = elapsedTime * 0.08;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
