import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const CLUSTER_STAR_COUNT = 190;

const createVolumetricNebulaShellMaterial = (
  primaryHex: number,
  secondaryHex: number,
  densityScale: number,
  phaseOffset: number,
): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new Color(primaryHex) },
      uSecondary: { value: new Color(secondaryHex) },
      uDensity: { value: densityScale },
      uPhase: { value: phaseOffset },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vLocalPos = position;
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform float uDensity;
      uniform float uPhase;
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
          p = p * 2.03 + vec3(0.21, -0.17, 0.14);
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        vec3 dir = normalize(vLocalPos);
        vec3 flow = vec3(uTime * 0.045, -uTime * 0.03, uTime * 0.035) + vec3(uPhase);
        float w1 = fbm(dir * 2.6 + flow);
        float w2 = fbm(dir * 5.4 - flow * 1.2 + vec3(w1 * 1.5));
        float cloud = smoothstep(0.32, 0.82, w1 * 0.55 + w2 * 0.45);

        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        // Soft edge fade + volumetric core fullness
        float shellMask = smoothstep(0.05, 0.72, facing) * (0.55 + 0.45 * (1.0 - facing));

        vec3 col = mix(uPrimary, uSecondary, smoothstep(0.25, 0.78, w2));
        float alpha = cloud * shellMask * uDensity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * 1.28, clamp(alpha, 0.0, 0.78));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

/**
 * 발광 성운 성단 (nebula-cloud):
 * 반투명 다중 구면 셸 3D FBM 볼류메트릭 성운 셰이더 + 중심 푸른/자홍색 원시별 발광핵 + 성단 별빛 입자.
 */
export class NebulaCloudObject extends Group {
  private readonly shellMaterials: ShaderMaterial[] = [];
  private readonly shellMeshes: Mesh[] = [];
  private readonly starMaterial: ShaderMaterial;
  private readonly coreMat: ShaderMaterial;

  constructor() {
    super();

    // 1. 3중 반투명 3D FBM 볼류메트릭 성운 셸
    const shellSpecs: ReadonlyArray<{
      radius: number;
      scale: [number, number, number];
      primary: number;
      secondary: number;
      density: number;
      phase: number;
    }> = [
      { radius: 1.45, scale: [1.15, 0.88, 1.05], primary: 0x38bdf8, secondary: 0xf472b6, density: 0.52, phase: 0.0 },
      { radius: 2.05, scale: [1.22, 0.94, 0.86], primary: 0xec4899, secondary: 0x6366f1, density: 0.36, phase: 2.3 },
      { radius: 2.65, scale: [1.08, 1.18, 0.92], primary: 0x0ea5e9, secondary: 0xa855f7, density: 0.24, phase: 4.7 },
    ];

    for (const spec of shellSpecs) {
      const mat = createVolumetricNebulaShellMaterial(
        spec.primary,
        spec.secondary,
        spec.density,
        spec.phase,
      );
      const mesh = new Mesh(new SphereGeometry(spec.radius, 32, 24), mat);
      mesh.scale.set(...spec.scale);
      this.shellMaterials.push(mat);
      this.shellMeshes.push(mesh);
      this.add(mesh);
    }

    // 2. 중심 푸른/자홍 원시별 발광핵 (3기 성단 코어)
    this.coreMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 vp = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-vp.xyz);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float f = max(0.0, dot(normalize(vNormalView), normalize(vViewDir)));
          float pulse = 0.88 + 0.14 * sin(uTime * 3.4);
          vec3 col = mix(vec3(0.95, 0.38, 0.78), vec3(0.85, 0.97, 1.0), pow(f, 0.6));
          gl_FragColor = vec4(col * 1.65 * pulse, 0.95);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    const corePositions: ReadonlyArray<[number, number, number, number]> = [
      [0, 0, 0, 0.32],
      [0.56, 0.28, -0.34, 0.2],
      [-0.48, -0.22, 0.42, 0.18],
    ];
    for (const [cx, cy, cz, cr] of corePositions) {
      const m = new Mesh(new SphereGeometry(cr, 18, 14), this.coreMat);
      m.position.set(cx, cy, cz);
      this.add(m);
    }

    // 3. 성단 별빛 입자 (Points)
    const positions = new Float32Array(CLUSTER_STAR_COUNT * 3);
    const colors = new Float32Array(CLUSTER_STAR_COUNT * 3);
    const seeds = new Float32Array(CLUSTER_STAR_COUNT);
    const tint = new Color();

    for (let i = 0; i < CLUSTER_STAR_COUNT; i += 1) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.35 + Math.pow(Math.random(), 0.75) * 2.15;
      const off = i * 3;
      positions[off] = r * Math.sin(phi) * Math.cos(theta);
      positions[off + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.85;
      positions[off + 2] = r * Math.cos(phi);

      const palette = [0xe0f2fe, 0x38bdf8, 0xf472b6, 0xc084fc, 0xffffff];
      tint.setHex(palette[i % palette.length]);
      colors[off] = tint.r;
      colors[off + 1] = tint.g;
      colors[off + 2] = tint.b;
      seeds[i] = Math.random() * Math.PI * 2;
    }

    const starGeo = new BufferGeometry();
    starGeo.setAttribute('position', new BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new BufferAttribute(colors, 3));
    starGeo.setAttribute('aSeed', new BufferAttribute(seeds, 1));

    this.starMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        attribute vec3 color;
        attribute float aSeed;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          float twinkle = 0.45 + 0.55 * sin(uTime * 2.6 + aSeed);
          vAlpha = 0.35 + 0.65 * twinkle;
          vec4 vp = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (6.0 + 7.5 * twinkle) / max(-vp.z, 0.1);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 2.4);
          gl_FragColor = vec4(vColor * 1.4, soft * vAlpha);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.add(new Points(starGeo, this.starMaterial));
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.coreMat.uniforms.uTime.value = elapsedTime;
    this.starMaterial.uniforms.uTime.value = elapsedTime;
    for (let i = 0; i < this.shellMaterials.length; i += 1) {
      this.shellMaterials[i].uniforms.uTime.value = elapsedTime;
      const dir = i % 2 === 0 ? 1 : -1;
      this.shellMeshes[i].rotation.y = elapsedTime * (0.04 + i * 0.015) * dir;
      this.shellMeshes[i].rotation.x = Math.sin(elapsedTime * 0.12 + i) * 0.15;
    }
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
