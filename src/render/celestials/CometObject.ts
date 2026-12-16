import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const ICE_PARTICLE_COUNT = 200;

const createDeformedNucleusGeometry = (): IcosahedronGeometry => {
  const geo = new IcosahedronGeometry(0.68, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 3.4 + y * 2.1) * Math.cos(z * 2.9 - x * 1.7);
    const n2 = Math.sin(y * 5.2 - z * 4.3) * 0.5;
    const scale = 0.92 + n1 * 0.22 + n2 * 0.1;
    // 비대칭 감자형 빙하 핵
    pos.setXYZ(i, x * scale * 1.18, y * scale * 0.84, z * scale * 0.92);
  }
  geo.computeVertexNormals();
  return geo;
};

const createTailShaderMaterial = (
  innerHex: number,
  outerHex: number,
  speed: number,
  opacityScale: number,
): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: new Color(innerHex) },
      uOuter: { value: new Color(outerHex) },
      uSpeed: { value: speed },
      uOpacity: { value: opacityScale },
    },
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
      uniform vec3 uInner;
      uniform vec3 uOuter;
      uniform float uSpeed;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        // vUv.y: 0 = 핵 근접부, 1 = 먼 꼬리 끝단
        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float core = pow(facing, 1.35 + vUv.y * 0.9);
        float wisp = 0.72 + 0.28 * sin(vUv.x * 18.849 + vUv.y * 10.0 - uTime * uSpeed)
                   * cos(vUv.y * 16.0 - uTime * (uSpeed * 1.35));
        float headFade = smoothstep(0.0, 0.08, vUv.y);
        float tailFade = pow(1.0 - vUv.y, 1.65);

        vec3 col = mix(uInner, uOuter, smoothstep(0.05, 0.88, vUv.y));
        float alpha = core * headFade * tailFade * wisp * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * (1.15 + core * 0.55), clamp(alpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

/**
 * 장주기 얼음 혜성 (ice-comet):
 * 비대칭 빙하 핵 + 코마 발광 셸 + 길게 뻗어 나오는 이중 이온·먼지 꼬리 + 흘러가는 얼음 입자(Points).
 */
export class CometObject extends Group {
  private readonly nucleusMesh: Mesh;
  private readonly comaMat: ShaderMaterial;
  private readonly ionTailMat: ShaderMaterial;
  private readonly dustTailMat: ShaderMaterial;
  private readonly particleMat: ShaderMaterial;

  constructor() {
    super();

    const orientation = new Group();
    orientation.rotation.set(0.16, 0.35, -0.22);
    this.add(orientation);

    // 1. 비대칭 빙하 핵 + 다각형 서리 외곽선
    const nucleusGeo = createDeformedNucleusGeometry();
    const nucleusMat = new MeshStandardMaterial({
      color: 0xa5d8ec,
      emissive: 0x0e4f6c,
      emissiveIntensity: 0.42,
      metalness: 0.22,
      roughness: 0.56,
      flatShading: true,
    });
    this.nucleusMesh = new Mesh(nucleusGeo, nucleusMat);
    const nucleusEdges = new LineSegments(
      new EdgesGeometry(nucleusGeo, 18),
      new LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.48 }),
    );
    this.nucleusMesh.add(nucleusEdges);
    orientation.add(this.nucleusMesh);

    // 2. 코마 발광 셸 (BackSide 프레넬 글로우)
    this.comaMat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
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
          float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDir)));
          float glow = pow(facing, 3.0);
          float pulse = 0.92 + 0.08 * sin(uTime * 2.4);
          vec3 col = mix(vec3(0.22, 0.72, 0.96), vec3(0.88, 0.98, 1.0), glow);
          gl_FragColor = vec4(col * 1.25 * pulse, clamp(glow * 0.85, 0.0, 0.9));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });
    orientation.add(new Mesh(new SphereGeometry(1.18, 32, 24), this.comaMat));

    // 3. 이중 꼬리: 직선 푸른 이온 꼬리 + 살짝 각진 따뜻한 먼지 꼬리 (오픈 원뿔)
    const ionLength = 4.6;
    const ionGeo = new CylinderGeometry(0.95, 0.46, ionLength, 24, 1, true);
    ionGeo.translate(0, ionLength * 0.5, 0);
    ionGeo.rotateX(Math.PI / 2); // +Z 방향(뒤쪽)으로 뻗음
    this.ionTailMat = createTailShaderMaterial(0x7dd3fc, 0x0284c7, 5.2, 0.72);
    const ionTail = new Mesh(ionGeo, this.ionTailMat);
    ionTail.position.set(0, 0, 0.15);
    orientation.add(ionTail);

    const dustLength = 3.9;
    const dustGeo = new CylinderGeometry(1.42, 0.58, dustLength, 24, 1, true);
    dustGeo.translate(0, dustLength * 0.5, 0);
    dustGeo.rotateX(Math.PI / 2);
    this.dustTailMat = createTailShaderMaterial(0xfef3c7, 0x94a3b8, 3.1, 0.48);
    const dustTail = new Mesh(dustGeo, this.dustTailMat);
    dustTail.position.set(0, 0, 0.1);
    dustTail.rotation.y = 0.22;
    dustTail.rotation.x = 0.08;
    orientation.add(dustTail);

    // 4. 꼬리 방향으로 흘러가는 얼음·승화 입자 (Points)
    const positions = new Float32Array(ICE_PARTICLE_COUNT * 3);
    const seeds = new Float32Array(ICE_PARTICLE_COUNT * 3); // [phase, radialSpread, speedMult]
    for (let i = 0; i < ICE_PARTICLE_COUNT; i += 1) {
      const off = i * 3;
      const a = Math.random() * Math.PI * 2;
      positions[off] = Math.cos(a);
      positions[off + 1] = Math.sin(a);
      positions[off + 2] = (Math.random() - 0.5) * 0.4;

      seeds[off] = Math.random();
      seeds[off + 1] = 0.16 + Math.random() * 0.72;
      seeds[off + 2] = 0.35 + Math.random() * 0.45;
    }

    const pGeo = new BufferGeometry();
    pGeo.setAttribute('position', new BufferAttribute(positions, 3));
    pGeo.setAttribute('aSeed', new BufferAttribute(seeds, 3));

    this.particleMat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLength: { value: 4.5 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uLength;
        attribute vec3 aSeed;
        varying float vAlpha;

        void main() {
          float p = fract(aSeed.x + uTime * aSeed.z);
          float spread = aSeed.y * (0.35 + p * 1.45);
          vec3 pos = vec3(
            position.x * spread + p * p * 0.42,
            position.y * spread + sin(uTime * 1.8 + aSeed.x * 12.0) * 0.06,
            0.2 + p * uLength
          );
          vAlpha = smoothstep(0.0, 0.12, p) * pow(1.0 - p, 1.5);
          vec4 vp = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = (8.5 * (1.0 - p * 0.45)) / max(-vp.z, 0.1);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 2.0);
          gl_FragColor = vec4(vec3(0.76, 0.95, 1.0) * 1.3, soft * vAlpha * 0.85);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    orientation.add(new Points(pGeo, this.particleMat));
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.nucleusMesh.rotation.y = elapsedTime * 0.32;
    this.nucleusMesh.rotation.x = elapsedTime * 0.18;
    this.comaMat.uniforms.uTime.value = elapsedTime;
    this.ionTailMat.uniforms.uTime.value = elapsedTime;
    this.dustTailMat.uniforms.uTime.value = elapsedTime;
    this.particleMat.uniforms.uTime.value = elapsedTime;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
