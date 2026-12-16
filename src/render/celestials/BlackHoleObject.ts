import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

/**
 * 강착 블랙홀 (black-hole):
 * 사건의 지평선 + 도플러 수평 강착원반 + 인터스텔라식 상·하부 3D 중력렌즈 굴절 돔 아치 + 양극 상대론적 제트.
 */
export class BlackHoleObject extends Group {
  private readonly diskMaterial: ShaderMaterial;
  private readonly lensMaterial: ShaderMaterial;
  private readonly archMaterial: ShaderMaterial;
  private readonly jetMaterial: ShaderMaterial;
  private readonly lensRig = new Group();
  private readonly parentWorldQuat = new Quaternion();
  private readonly invParentQuat = new Quaternion();

  constructor() {
    super();

    const horizonRadius = 0.76;
    const diskInner = 0.84;
    const diskOuter = 2.55;

    // 1. 사건의 지평선 (순수 흑체 구체)
    this.add(
      new Mesh(
        new SphereGeometry(horizonRadius, 40, 32),
        new MeshBasicMaterial({ color: 0x000000 }),
      ),
    );

    // 2. 수평 강착원반 (케플러 난류 + 도플러 열색상)
    const diskGroup = new Group();
    diskGroup.rotation.set(1.34, 0, -0.18);
    this.add(diskGroup);

    this.diskMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: diskInner },
        uOuter: { value: diskOuter },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vViewPosition;
        varying vec3 vTangentView;
        void main() {
          vLocalPos = position;
          vec3 tangent = normalize(vec3(-position.y, position.x, 0.0));
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = viewPosition.xyz;
          vTangentView = normalize(mat3(modelViewMatrix) * tangent);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uInner;
        uniform float uOuter;
        varying vec3 vLocalPos;
        varying vec3 vViewPosition;
        varying vec3 vTangentView;

        void main() {
          float r = length(vLocalPos.xy);
          float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          float angle = atan(vLocalPos.y, vLocalPos.x);

          float speed = mix(3.2, 0.9, t);
          float spiral = angle + r * 3.5 - uTime * speed;
          float ring1 = sin(r * 34.0 + sin(spiral * 2.0) * 1.4);
          float ring2 = sin(r * 72.0 - spiral * 3.0 + uTime * 1.5);
          float streak = 0.62 + 0.24 * ring1 + 0.14 * ring2;

          float doppler = dot(normalize(vTangentView), normalize(-vViewPosition));
          float heat = clamp((1.0 - t) * 0.72 + doppler * 0.38, 0.0, 1.0);

          vec3 coolEdge = vec3(0.42, 0.06, 0.01);
          vec3 midAmber = vec3(1.0, 0.44, 0.08);
          vec3 hotCore  = vec3(1.0, 0.94, 0.82);

          vec3 color = mix(coolEdge, midAmber, smoothstep(0.05, 0.55, heat));
          color = mix(color, hotCore, smoothstep(0.55, 0.98, heat));

          float innerFade = smoothstep(0.0, 0.08, t);
          float outerFade = pow(1.0 - t, 1.65);
          float alpha = innerFade * outerFade * streak * (0.65 + max(doppler, -0.3) * 0.45);
          gl_FragColor = vec4(color * (0.88 + heat * 0.88), clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    diskGroup.add(new Mesh(new RingGeometry(diskInner, diskOuter, 128, 16), this.diskMaterial));

    // 3. 양극 상대론적 제트 (강착원반 축 수직 방향)
    this.jetMaterial = new ShaderMaterial({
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
          float spine = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.7 + vUv.y * 1.2);
          float helix = 0.72 + 0.28 * sin(vUv.y * 28.0 + vUv.x * 12.566 - uTime * 14.0);
          float fade = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.65);
          vec3 outerViolet = vec3(0.55, 0.26, 1.0);
          vec3 coreWhite = vec3(0.92, 0.95, 1.0);
          vec3 col = mix(outerViolet, coreWhite, spine);
          float alpha = spine * helix * fade * 0.78;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.5, clamp(alpha, 0.0, 0.92));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    const jetLength = 2.8;
    const jetGeo = new CylinderGeometry(0.28, 0.055, jetLength, 24, 1, true);
    // diskGroup의 Z축이 원반 수직 축이므로 X축 90도 회전해 +Z/-Z로 배치
    const northJet = new Mesh(jetGeo, this.jetMaterial);
    northJet.rotation.x = Math.PI / 2;
    northJet.position.z = horizonRadius * 0.85 + jetLength * 0.5;
    const southJet = new Mesh(jetGeo, this.jetMaterial);
    southJet.rotation.x = -Math.PI / 2;
    southJet.position.z = -(horizonRadius * 0.85 + jetLength * 0.5);
    diskGroup.add(northJet, southJet);

    // 4. 카메라 정면 추종 중력렌즈 리그 (광자구 링 + 인터스텔라식 상·하부 3D 굴절 돔 아치)
    this.add(this.lensRig);

    this.lensMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: horizonRadius * 0.98 },
        uOuter: { value: horizonRadius * 1.42 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uInner;
        uniform float uOuter;
        varying vec3 vLocalPos;

        void main() {
          float r = length(vLocalPos.xy);
          float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float rimGlow = exp(-t * 7.8);
          float archBoost = 0.52 + 0.48 * abs(sin(angle));
          float shimmer = 0.92 + 0.08 * sin(angle * 4.0 - uTime * 2.2);
          vec3 color = mix(vec3(0.96, 0.42, 0.08), vec3(1.0, 0.95, 0.82), rimGlow);
          float alpha = rimGlow * archBoost * shimmer * 0.92;
          gl_FragColor = vec4(color * 1.32, clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.lensRig.add(
      new Mesh(new RingGeometry(horizonRadius * 0.98, horizonRadius * 1.42, 128, 1), this.lensMaterial),
    );

    // 상·하부 3D 중력렌즈 빛 아치 (뒤쪽 강착원반의 빛이 사건의 지평선 위아래로 둥글게 휘어 감기는 돔 링)
    this.archMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          // vUv.y: 0..1 across band width, vUv.x: 0..1 along half-arch
          float archPeak = sin(vUv.x * 3.14159265);
          float radial = sin(vUv.y * 3.14159265);
          float streak = 0.65 + 0.35 * sin(vUv.y * 24.0 + vUv.x * 8.0 - uTime * 2.8);
          vec3 col = mix(vec3(0.95, 0.38, 0.06), vec3(1.0, 0.93, 0.78), pow(radial, 1.6));
          float alpha = pow(archPeak, 1.15) * pow(radial, 1.4) * streak * 0.88;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.38, clamp(alpha, 0.0, 0.92));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    const upperArch = new Mesh(
      new RingGeometry(horizonRadius * 1.01, horizonRadius * 1.78, 64, 6, 0, Math.PI),
      this.archMaterial,
    );
    upperArch.rotation.x = -0.34;
    upperArch.position.set(0, 0.02, -0.06);

    const lowerArch = new Mesh(
      new RingGeometry(horizonRadius * 1.01, horizonRadius * 1.62, 64, 6, Math.PI, Math.PI),
      this.archMaterial,
    );
    lowerArch.rotation.x = 0.34;
    lowerArch.position.set(0, -0.02, -0.06);

    this.lensRig.add(upperArch, lowerArch);
  }

  update(_dt: number, elapsedTime: number, camera: Camera): void {
    this.diskMaterial.uniforms.uTime.value = elapsedTime;
    this.lensMaterial.uniforms.uTime.value = elapsedTime;
    this.archMaterial.uniforms.uTime.value = elapsedTime;
    this.jetMaterial.uniforms.uTime.value = elapsedTime;

    if (this.parent) {
      this.parent.getWorldQuaternion(this.parentWorldQuat);
      this.invParentQuat.copy(this.parentWorldQuat).invert();
      this.lensRig.quaternion.copy(this.invParentQuat).multiply(camera.quaternion);
    } else {
      this.lensRig.quaternion.copy(camera.quaternion);
    }
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
