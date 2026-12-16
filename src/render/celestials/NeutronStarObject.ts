import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  Points,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const JET_PARTICLE_COUNT = 160;

export class NeutronStarObject extends Group {
  private readonly spinAxis = new Group();
  private readonly coreMaterial: ShaderMaterial;
  private readonly haloMaterial: ShaderMaterial;
  private readonly jetMaterial: ShaderMaterial;
  private readonly particleMaterial: ShaderMaterial;
  private readonly accretionDiskMaterial: ShaderMaterial;
  private readonly pulseWaveMaterial: ShaderMaterial;

  constructor() {
    super();

    const coreRadius = 0.34;

    // 자전축을 살짝 기울여 등대 빔이 대각선으로 휩쓸리도록 배치
    this.spinAxis.rotation.set(0.14, 0, 0.22);
    this.add(this.spinAxis);

    // 1. 초고밀도 중성자별 코어 (청백색 크러스트 + 자기극 핫스팟)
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

        void main() {
          vec3 dir = normalize(vLocalPos);
          float ndotv = max(dot(normalize(vNormalView), normalize(vViewDirection)), 0.0);

          // 미세한 표면 자기 플라즈마 일렁임
          float ripple = 0.92 + 0.08 * sin(dir.x * 18.0 + uTime * 4.0)
                                   * cos(dir.z * 18.0 - uTime * 3.5);

          vec3 edgeBlue = vec3(0.22, 0.62, 1.0);
          vec3 hotWhite = vec3(0.92, 0.98, 1.0);

          vec3 color = mix(edgeBlue, hotWhite, pow(ndotv, 0.45)) * ripple;
          gl_FragColor = vec4(color * 1.45, 1.0);
        }
      `,
    });

    this.spinAxis.add(
      new Mesh(new SphereGeometry(coreRadius, 32, 24), this.coreMaterial),
    );

    // 2. 자기권 코로나 헤일로 (BackSide 역법선 내적으로 Bloom 없이 주변 빛 번짐 구현)
    this.haloMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDirection = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDirection)));
          float glow = pow(facing, 3.8);
          float pulse = 0.9 + 0.1 * sin(uTime * 6.0);

          vec3 innerColor = vec3(0.75, 0.93, 1.0);
          vec3 outerColor = vec3(0.12, 0.45, 1.0);
          vec3 color = mix(outerColor, innerColor, clamp(glow * 1.6, 0.0, 1.0));

          gl_FragColor = vec4(color * 1.2 * pulse, clamp(glow * 0.95, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });

    this.spinAxis.add(
      new Mesh(new SphereGeometry(coreRadius * 2.35, 32, 24), this.haloMaterial),
    );

    // 3. 자전축 대비 약 28도 어긋난 자기축 그룹 (제트 빔 + 쌍극자 자기력선)
    const magneticAxis = new Group();
    magneticAxis.rotation.z = 0.48;
    this.spinAxis.add(magneticAxis);

    // 4. 상대론적 쌍극 제트 빔 (시선 내적 기반 중심축 발광 -> 360도 어느 각도에서도 입체적)
    this.jetMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          vUv = uv;
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDirection = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDirection;

        void main() {
          // vUv.y = 0 (자기극 시작점), vUv.y = 1 (우주 공간 끝단)
          float viewCore = abs(dot(normalize(vNormalView), normalize(vViewDirection)));
          float spine = pow(viewCore, 1.8 + vUv.y * 1.4);
          float sheath = pow(viewCore, 0.95);

          // 자기극에서 바깥으로 뿜어져 나가는 고에너지 플라즈마 파동
          float stream = 0.8 + 0.2 * sin(vUv.y * 22.0 - uTime * 14.0);
          float poleFade = smoothstep(0.0, 0.06, vUv.y);
          float tipFade = pow(1.0 - vUv.y, 1.75);

          vec3 outerBlue = vec3(0.14, 0.48, 1.0);
          vec3 coreCyan  = vec3(0.86, 0.97, 1.0);
          vec3 color = mix(outerBlue, coreCyan, spine);

          float alpha = (spine * 0.75 + sheath * 0.3) * poleFade * tipFade * stream;
          gl_FragColor = vec4(color * (1.1 + spine * 0.6), clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    // 자기극에서 좁게 출발해 바깥으로 퍼지는 오픈 실린더형 제트
    const jetLength = 2.75;
    const jetGeometry = new CylinderGeometry(0.32, 0.045, jetLength, 32, 1, true);
    const jetOffset = coreRadius * 0.82 + jetLength * 0.5;

    const upperJet = new Mesh(jetGeometry, this.jetMaterial);
    upperJet.position.y = jetOffset;

    const lowerJet = new Mesh(jetGeometry, this.jetMaterial);
    lowerJet.rotation.z = Math.PI;
    lowerJet.position.y = -jetOffset;

    magneticAxis.add(upperJet, lowerJet);

    // 5. 쌍극자 자기력선 루프 (r = R * sin^2(theta) 실제 3D 자기장 곡선)
    const loopMaterial = new LineBasicMaterial({
      color: 0x4da6ff,
      transparent: true,
      opacity: 0.34,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    const shells = [0.85, 1.25];
    const azimuthCount = 6;

    for (const maxRadius of shells) {
      for (let i = 0; i < azimuthCount; i += 1) {
        const phi = (i / azimuthCount) * Math.PI * 2;
        const points: Vector3[] = [];
        const segments = 48;

        for (let s = 0; s <= segments; s += 1) {
          const theta = (s / segments) * Math.PI;
          const sinTheta = Math.sin(theta);
          const r = maxRadius * sinTheta * sinTheta;
          if (r < coreRadius * 0.9) continue;

          const x = r * sinTheta * Math.cos(phi);
          const y = r * Math.cos(theta);
          const z = r * sinTheta * Math.sin(phi);
          points.push(new Vector3(x, y, z));
        }

        const curveGeometry = new BufferGeometry().setFromPoints(points);
        magneticAxis.add(new Line(curveGeometry, loopMaterial));
      }
    }

    // 6. 제트 축을 따라 방출되는 고속 하전 입자 스트림
    const positions = new Float32Array(JET_PARTICLE_COUNT * 3);
    const seeds = new Float32Array(JET_PARTICLE_COUNT * 3); // [phase, radialSpread, directionSign]

    for (let i = 0; i < JET_PARTICLE_COUNT; i += 1) {
      const offset = i * 3;
      const angle = Math.random() * Math.PI * 2;
      positions[offset] = Math.cos(angle);
      positions[offset + 1] = 0;
      positions[offset + 2] = Math.sin(angle);

      seeds[offset] = Math.random(); // 진행 위상 (0~1)
      seeds[offset + 1] = 0.02 + Math.random() * 0.16; // 퍼짐 반경
      seeds[offset + 2] = i % 2 === 0 ? 1 : -1; // 상/하극 방향
    }

    const particleGeometry = new BufferGeometry();
    particleGeometry.setAttribute('position', new BufferAttribute(positions, 3));
    particleGeometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));

    this.particleMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLength: { value: jetLength },
        uStart: { value: coreRadius * 0.95 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uLength;
        uniform float uStart;
        attribute vec3 aSeed;
        varying float vAlpha;

        void main() {
          float progress = fract(aSeed.x + uTime * 1.15);
          float dist = uStart + progress * uLength;
          float radius = aSeed.y * (0.3 + progress * 1.4);

          vec3 pos = vec3(
            position.x * radius,
            dist * aSeed.z,
            position.z * radius
          );

          vAlpha = smoothstep(0.0, 0.12, progress) * (1.0 - smoothstep(0.65, 1.0, progress));
          vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = (9.0 * (1.0 - progress * 0.5)) / max(-viewPosition.z, 0.1);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float soft = pow(1.0 - d, 2.0);
          gl_FragColor = vec4(vec3(0.68, 0.92, 1.0) * 1.3, soft * vAlpha * 0.85);
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    magneticAxis.add(new Points(particleGeometry, this.particleMaterial));

    // 7. 적도 강착 원반 (Equatorial Accretion Disk around Neutron Star)
    this.accretionDiskMaterial = new ShaderMaterial({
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
          float t = clamp((r - 0.62) / (1.82 - 0.62), 0.0, 1.0);
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float swirl = 0.58 + 0.42 * sin(angle * 4.0 + r * 12.0 - uTime * 5.6);
          float innerFade = smoothstep(0.0, 0.14, t);
          float outerFade = pow(1.0 - t, 1.65);
          vec3 col = mix(vec3(0.84, 0.96, 1.0), vec3(0.18, 0.52, 1.0), smoothstep(0.05, 0.85, t));
          float alpha = innerFade * outerFade * swirl * 0.78;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.4, clamp(alpha, 0.0, 0.88));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const accretionDisk = new Mesh(
      new RingGeometry(0.62, 1.82, 80, 6),
      this.accretionDiskMaterial,
    );
    accretionDisk.rotation.x = Math.PI / 2;
    this.spinAxis.add(accretionDisk);

    // 8. 확장 펄스 파동 링 (Pulsar Radio Wave Rings)
    this.pulseWaveMaterial = new ShaderMaterial({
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
          float t = clamp((r - 0.9) / (2.95 - 0.9), 0.0, 1.0);
          float w1 = exp(-pow((t - fract(uTime * 0.55)) * 12.0, 2.0));
          float w2 = exp(-pow((t - fract(uTime * 0.55 + 0.5)) * 12.0, 2.0));
          float wave = (w1 + w2) * (1.0 - t);
          vec3 col = vec3(0.45, 0.88, 1.0);
          float alpha = wave * 0.72;
          if (alpha < 0.015) discard;
          gl_FragColor = vec4(col * 1.5, clamp(alpha, 0.0, 0.85));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const pulseRing = new Mesh(new RingGeometry(0.9, 2.95, 72, 2), this.pulseWaveMaterial);
    pulseRing.rotation.x = Math.PI / 2;
    this.add(pulseRing);
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.coreMaterial.uniforms.uTime.value = elapsedTime;
    this.haloMaterial.uniforms.uTime.value = elapsedTime;
    this.jetMaterial.uniforms.uTime.value = elapsedTime;
    this.particleMaterial.uniforms.uTime.value = elapsedTime;
    this.accretionDiskMaterial.uniforms.uTime.value = elapsedTime;
    this.pulseWaveMaterial.uniforms.uTime.value = elapsedTime;

    // 펄서 자전 (초당 약 0.85회전)
    this.spinAxis.rotation.y = elapsedTime * Math.PI * 2 * 0.85;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}