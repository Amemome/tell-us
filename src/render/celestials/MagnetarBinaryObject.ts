import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

/**
 * 쌍성 마그네타 (magnetar-binary):
 * 적색 동반성과 청백색 마그네타 쌍성 공전 + 동반성에서 마그네타로 빨려 들어가는 곡선 플라즈마 물질 스트림(TubeGeometry 셰이더)
 * + 뒤틀린 초강력 자기장 루프 + 소형 강착원반.
 */
export class MagnetarBinaryObject extends Group {
  private readonly orbitSystem = new Group();
  private readonly magnetarSpin = new Group();
  private readonly companionMat: ShaderMaterial;
  private readonly magnetarCoreMat: ShaderMaterial;
  private readonly streamMat: ShaderMaterial;
  private readonly diskMat: ShaderMaterial;
  private readonly jetMat: ShaderMaterial;

  constructor() {
    super();

    this.orbitSystem.rotation.set(0.22, 0, -0.14);
    this.add(this.orbitSystem);

    const companionPos = new Vector3(-1.42, 0, 0);
    const magnetarPos = new Vector3(1.18, 0, 0);

    // 1. 적색 거성 동반성 (끓어오르는 붉은 대류 광구 + 림 헤일로)
    this.companionMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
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
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec3 d = normalize(vLocalPos);
          float boil = 0.5 + 0.5 * sin(d.x * 9.0 + uTime * 1.4) * cos(d.y * 11.0 - uTime * 1.1) * sin(d.z * 8.0 + uTime * 0.9);
          float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
          vec3 darkRed = vec3(0.55, 0.06, 0.02);
          vec3 brightOrange = vec3(1.0, 0.42, 0.1);
          vec3 hotTip = vec3(1.0, 0.85, 0.52);
          // L1 라그랑주점(+X 방향)이 마그네타 조석력으로 특히 뜨거움
          float tidalHeat = smoothstep(0.35, 0.98, d.x);
          vec3 col = mix(darkRed, brightOrange, 0.35 + boil * 0.65);
          col = mix(col, hotTip, clamp(tidalHeat * 0.72 + pow(ndotv, 1.4) * 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col * 1.2, 1.0);
        }
      `,
    });
    const companion = new Mesh(new SphereGeometry(0.76, 36, 28), this.companionMat);
    companion.position.copy(companionPos);
    companion.scale.set(1.16, 0.94, 0.94); // 조석 변형으로 마그네타 쪽으로 약간 늘어남
    this.orbitSystem.add(companion);

    const companionHalo = new Mesh(
      new SphereGeometry(1.05, 24, 18),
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
            float f = max(0.0, -dot(normalize(vNormalView), normalize(vViewDir)));
            float g = pow(f, 3.2);
            gl_FragColor = vec4(vec3(1.0, 0.35, 0.08) * 1.2, clamp(g * 0.72, 0.0, 0.8));
          }
        `,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: BackSide,
      }),
    );
    companionHalo.position.copy(companionPos);
    this.orbitSystem.add(companionHalo);

    // 2. 청백색 마그네타 + 뒤틀린 초강력 자기장 루프 + 소형 제트
    const magnetarGroup = new Group();
    magnetarGroup.position.copy(magnetarPos);
    this.orbitSystem.add(magnetarGroup);

    this.magnetarSpin.rotation.z = 0.36;
    magnetarGroup.add(this.magnetarSpin);

    this.magnetarCoreMat = new ShaderMaterial({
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
          float flare = 0.92 + 0.16 * sin(uTime * 8.0);
          vec3 col = mix(vec3(0.42, 0.56, 1.0), vec3(0.96, 0.99, 1.0), pow(f, 0.35));
          gl_FragColor = vec4(col * 1.7 * flare, 1.0);
        }
      `,
    });
    this.magnetarSpin.add(new Mesh(new SphereGeometry(0.28, 28, 22), this.magnetarCoreMat));

    // 뒤틀린 초강력 자기장 루프 (Twisted Magnetosphere)
    const loopMat = new LineBasicMaterial({
      color: 0xa5b4fc,
      transparent: true,
      opacity: 0.62,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i += 1) {
      const basePhi = (i / 8) * Math.PI * 2;
      const maxR = i % 2 === 0 ? 1.15 : 0.82;
      const twist = i % 2 === 0 ? 1.15 : -0.9;
      const pts: Vector3[] = [];
      for (let s = 0; s <= 40; s += 1) {
        const theta = (s / 40) * Math.PI;
        const sinT = Math.sin(theta);
        const r = maxR * sinT * sinT;
        if (r < 0.24) continue;
        const phi = basePhi + Math.cos(theta) * twist;
        pts.push(new Vector3(r * sinT * Math.cos(phi), r * Math.cos(theta), r * sinT * Math.sin(phi)));
      }
      this.magnetarSpin.add(new Line(new BufferGeometry().setFromPoints(pts), loopMat));
    }

    // 마그네타 양극 제트
    this.jetMat = new ShaderMaterial({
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
          float c = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.5);
          float pulse = 0.78 + 0.22 * sin(vUv.y * 24.0 - uTime * 16.0);
          float fade = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.6);
          vec3 col = mix(vec3(0.48, 0.38, 1.0), vec3(0.86, 0.97, 1.0), c);
          gl_FragColor = vec4(col * 1.45, clamp(c * fade * pulse * 0.9, 0.0, 0.92));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const jetGeo = new CylinderGeometry(0.22, 0.04, 1.95, 20, 1, true);
    const upperJet = new Mesh(jetGeo, this.jetMat);
    upperJet.position.y = 1.22;
    const lowerJet = new Mesh(jetGeo, this.jetMat);
    lowerJet.rotation.z = Math.PI;
    lowerJet.position.y = -1.22;
    this.magnetarSpin.add(upperJet, lowerJet);

    // 마그네타 주변 강착 플라즈마 원반
    this.diskMat = new ShaderMaterial({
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
          float t = clamp((r - 0.42) / (1.05 - 0.42), 0.0, 1.0);
          float ang = atan(vLocalPos.y, vLocalPos.x);
          float swirl = 0.65 + 0.35 * sin(ang * 4.0 + r * 14.0 - uTime * 5.2);
          float fade = smoothstep(0.0, 0.14, t) * pow(1.0 - t, 1.4);
          vec3 col = mix(vec3(0.62, 0.88, 1.0), vec3(1.0, 0.56, 0.18), t);
          gl_FragColor = vec4(col * 1.4, clamp(fade * swirl * 0.88, 0.0, 0.9));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const disk = new Mesh(new RingGeometry(0.42, 1.05, 64, 4), this.diskMat);
    disk.rotation.x = Math.PI / 2;
    magnetarGroup.add(disk);

    // 3. 동반성에서 마그네타로 빨려 들어가는 곡선 플라즈마 물질 스트림 (TubeGeometry + 흐름 셰이더)
    const streamCurve = new CatmullRomCurve3([
      new Vector3(-0.62, 0.04, 0.0),
      new Vector3(-0.14, 0.08, 0.38),
      new Vector3(0.45, 0.04, 0.56),
      new Vector3(0.94, 0.0, 0.46),
      new Vector3(1.36, -0.02, 0.12),
      new Vector3(1.22, -0.02, -0.42),
    ]);
    const streamGeo = new TubeGeometry(streamCurve, 44, 0.11, 10, false);
    this.streamMat = new ShaderMaterial({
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
          // vUv.x runs from 0 (red companion L1 point) to 1 (magnetar accretion disk)
          float flow = 0.55 + 0.45 * sin(vUv.x * 26.0 - uTime * 9.5 + sin(vUv.y * 12.566) * 0.8);
          float core = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.85);
          float endFade = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
          vec3 startRed = vec3(1.0, 0.38, 0.1);
          vec3 midGold = vec3(1.0, 0.82, 0.38);
          vec3 endCyan = vec3(0.58, 0.92, 1.0);
          vec3 col = mix(startRed, midGold, smoothstep(0.0, 0.55, vUv.x));
          col = mix(col, endCyan, smoothstep(0.55, 0.95, vUv.x));
          float alpha = core * flow * endFade * 0.94;
          gl_FragColor = vec4(col * 1.5, clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.orbitSystem.add(new Mesh(streamGeo, this.streamMat));
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.companionMat.uniforms.uTime.value = elapsedTime;
    this.magnetarCoreMat.uniforms.uTime.value = elapsedTime;
    this.streamMat.uniforms.uTime.value = elapsedTime;
    this.diskMat.uniforms.uTime.value = elapsedTime;
    this.jetMat.uniforms.uTime.value = elapsedTime;

    // 쌍성 공전 + 마그네타 고속 자전
    this.orbitSystem.rotation.y = elapsedTime * 0.42;
    this.magnetarSpin.rotation.y = elapsedTime * 3.8;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
