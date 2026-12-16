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
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const EJECTA_COUNT = 220;

const createFilamentShellMaterial = (isOuter: boolean): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOuter: { value: isOuter ? 1.0 : 0.0 },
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
      uniform float uOuter;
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
          p = p * 2.12 + vec3(0.16, -0.22, 0.19);
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        vec3 dir = normalize(vLocalPos);
        float n1 = fbm(dir * 4.2 + vec3(uTime * 0.07, -uTime * 0.05, uTime * 0.06));
        float n2 = fbm(dir * 8.6 - vec3(n1 * 1.4) + vec3(uTime * 0.04));

        // Sharp interference shock filaments (Crab Nebula / Veil Nebula aesthetic)
        float filament = 1.0 - abs(n2 * 2.0 - 1.0);
        filament = pow(clamp(filament, 0.0, 1.0), 3.2);
        float shockWave = 0.5 + 0.5 * sin(n1 * 14.0 - uTime * 1.8);

        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float rim = pow(1.0 - ndotv, 1.55);

        vec3 tealShock = vec3(0.12, 0.92, 0.84);
        vec3 magentaShock = vec3(0.96, 0.24, 0.72);
        vec3 amberIon = vec3(1.0, 0.68, 0.26);

        vec3 col = mix(tealShock, magentaShock, smoothstep(0.28, 0.76, n1));
        col = mix(col, amberIon, filament * shockWave * 0.45);

        float density = (filament * 0.85 + rim * 0.65) * mix(0.68, 0.48, uOuter);
        if (density < 0.04) discard;
        gl_FragColor = vec4(col * 1.35, clamp(density, 0.0, 0.88));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

/**
 * 초신성 잔해 성운 (supernova-remnant):
 * 폭발로 팽창하는 필라멘트 충격파 외피(청록·자홍 간섭 노이즈 셸 + 기하학 충격파 링) + 중심 소형 중성자 핵.
 */
export class SupernovaRemnantObject extends Group {
  private readonly innerShellMat: ShaderMaterial;
  private readonly outerShellMat: ShaderMaterial;
  private readonly shockRingMat: ShaderMaterial;
  private readonly coreHaloMat: ShaderMaterial;
  private readonly ejectaMat: ShaderMaterial;
  private readonly innerShell: Mesh;
  private readonly outerShell: Mesh;
  private readonly ringGroup = new Group();

  constructor() {
    super();

    // 1. 중심 소형 중성자 잔해 핵 + 청백색 글로우
    const coreMesh = new Mesh(
      new SphereGeometry(0.24, 24, 18),
      new ShaderMaterial({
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
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            float f = max(0.0, dot(normalize(vNormalView), normalize(vViewDir)));
            vec3 col = mix(vec3(0.35, 0.82, 1.0), vec3(1.0, 1.0, 1.0), pow(f, 0.4));
            gl_FragColor = vec4(col * 1.6, 1.0);
          }
        `,
      }),
    );
    this.add(coreMesh);

    this.coreHaloMat = new ShaderMaterial({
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
          float f = max(0.0, -dot(normalize(vNormalView), normalize(vViewDir)));
          float glow = pow(f, 3.2) * (0.88 + 0.12 * sin(uTime * 5.0));
          gl_FragColor = vec4(vec3(0.45, 0.94, 1.0) * 1.4, clamp(glow * 0.9, 0.0, 0.9));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });
    this.add(new Mesh(new SphereGeometry(0.62, 24, 18), this.coreHaloMat));

    // 2. 청록·자홍 필라멘트 충격파 외피 (2중 셸)
    this.innerShellMat = createFilamentShellMaterial(false);
    this.outerShellMat = createFilamentShellMaterial(true);
    this.innerShell = new Mesh(new SphereGeometry(1.58, 40, 30), this.innerShellMat);
    this.innerShell.scale.set(1.12, 0.94, 1.04);
    this.outerShell = new Mesh(new SphereGeometry(2.22, 40, 30), this.outerShellMat);
    this.outerShell.scale.set(0.95, 1.08, 1.14);
    this.add(this.innerShell, this.outerShell);

    // 3. 기하학 충격파 링 (2개 교차 평면)
    this.shockRingMat = new ShaderMaterial({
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
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float t = clamp((r - 1.55) / (2.75 - 1.55), 0.0, 1.0);
          float pulse = exp(-pow((t - fract(uTime * 0.22)) * 5.2, 2.0));
          float ringRidge = exp(-pow((t - 0.55) * 5.5, 2.0));
          float knots = 0.6 + 0.4 * sin(angle * 12.0 + r * 6.0 - uTime * 1.4);
          vec3 col = mix(vec3(0.14, 0.9, 0.85), vec3(0.95, 0.28, 0.72), 0.5 + 0.5 * sin(angle * 4.0 + uTime));
          float alpha = (ringRidge * 0.62 + pulse * 0.72) * knots * smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.88, 1.0, t));
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.88));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    const ringGeo = new RingGeometry(1.55, 2.75, 48, 4);
    const ring1 = new Mesh(ringGeo, this.shockRingMat);
    ring1.rotation.set(1.25, 0.25, 0);
    const ring2 = new Mesh(ringGeo, this.shockRingMat);
    ring2.rotation.set(-0.65, 0.85, 0.42);
    this.ringGroup.add(ring1, ring2);
    this.add(this.ringGroup);

    // 4. 방사형 팽창 방출 입자 (Points)
    const positions = new Float32Array(EJECTA_COUNT * 3);
    const colors = new Float32Array(EJECTA_COUNT * 3);
    const seeds = new Float32Array(EJECTA_COUNT);
    const tint = new Color();

    for (let i = 0; i < EJECTA_COUNT; i += 1) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const off = i * 3;
      positions[off] = Math.sin(phi) * Math.cos(theta);
      positions[off + 1] = Math.sin(phi) * Math.sin(theta);
      positions[off + 2] = Math.cos(phi);

      tint.setHex(i % 2 === 0 ? 0x2dd4bf : 0xf472b6);
      colors[off] = tint.r;
      colors[off + 1] = tint.g;
      colors[off + 2] = tint.b;
      seeds[i] = Math.random();
    }

    const eGeo = new BufferGeometry();
    eGeo.setAttribute('position', new BufferAttribute(positions, 3));
    eGeo.setAttribute('color', new BufferAttribute(colors, 3));
    eGeo.setAttribute('aSeed', new BufferAttribute(seeds, 1));

    this.ejectaMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        attribute vec3 color;
        attribute float aSeed;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          float p = fract(aSeed + uTime * 0.16);
          float r = 0.55 + p * 2.35;
          vAlpha = smoothstep(0.0, 0.18, p) * (1.0 - smoothstep(0.72, 1.0, p));
          vec4 vp = modelViewMatrix * vec4(position * r, 1.0);
          gl_PointSize = (8.0 * (1.0 - p * 0.45)) / max(-vp.z, 0.1);
          gl_Position = projectionMatrix * vp;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 2.0);
          gl_FragColor = vec4(vColor * 1.4, soft * vAlpha * 0.9);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.add(new Points(eGeo, this.ejectaMat));
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.innerShellMat.uniforms.uTime.value = elapsedTime;
    this.outerShellMat.uniforms.uTime.value = elapsedTime;
    this.shockRingMat.uniforms.uTime.value = elapsedTime;
    this.coreHaloMat.uniforms.uTime.value = elapsedTime;
    this.ejectaMat.uniforms.uTime.value = elapsedTime;

    this.innerShell.rotation.y = elapsedTime * 0.08;
    this.outerShell.rotation.y = -elapsedTime * 0.05;
    this.ringGroup.rotation.y = elapsedTime * 0.09;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
