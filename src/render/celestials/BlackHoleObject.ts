import {
  AdditiveBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

export class BlackHoleObject extends Group {
  private readonly diskMaterial: ShaderMaterial;
  private readonly lensMaterial: ShaderMaterial;
  private readonly lensHalo: Mesh<RingGeometry, ShaderMaterial>;

  constructor() {
    super();

    const horizonRadius = 0.76;
    const diskInner = 0.82;
    const diskOuter = 2.45;

    // 1. 사건의 지평선 (빛을 완전히 삼키는 순수 검정 구체)
    this.add(
      new Mesh(
        new SphereGeometry(horizonRadius, 40, 32),
        new MeshBasicMaterial({ color: 0x000000 }),
      ),
    );

    // 2. 수평 강착원반 (로컬 좌표 기반 동심원 난류 + 도플러 열색상)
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
          // 반시계 회전 접선 벡터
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

          // 케플러 차등 회전(안쪽이 더 빠르게 도는 동심원 가스 결)
          float speed = mix(3.2, 0.9, t);
          float spiral = angle + r * 3.5 - uTime * speed;

          float ring1 = sin(r * 34.0 + sin(spiral * 2.0) * 1.4);
          float ring2 = sin(r * 72.0 - spiral * 3.0 + uTime * 1.5);
          float streak = 0.62 + 0.24 * ring1 + 0.14 * ring2;

          // 도플러 비밍: 카메라로 다가오는 왼쪽/앞쪽 가스가 훨씬 뜨겁고 밝음
          float doppler = dot(normalize(vTangentView), normalize(-vViewPosition));
          float heat = clamp((1.0 - t) * 0.72 + doppler * 0.38, 0.0, 1.0);

          // 흑체 복사 팔레트: 암적색 -> 호박색 오렌지 -> 백금색 크림 화이트
          vec3 coolEdge = vec3(0.42, 0.06, 0.01);
          vec3 midAmber = vec3(1.0, 0.44, 0.08);
          vec3 hotCore  = vec3(1.0, 0.94, 0.82);

          vec3 color = mix(coolEdge, midAmber, smoothstep(0.05, 0.55, heat));
          color = mix(color, hotCore, smoothstep(0.55, 0.98, heat));

          // 안쪽 경계와 바깥쪽 꼬리가 부드럽게 사라지도록 감쇠
          float innerFade = smoothstep(0.0, 0.08, t);
          float outerFade = pow(1.0 - t, 1.65);
          float alpha = innerFade * outerFade * streak * (0.65 + max(doppler, -0.3) * 0.45);

          gl_FragColor = vec4(color * (0.85 + heat * 0.85), clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    const disk = new Mesh(
      new RingGeometry(diskInner, diskOuter, 128, 16),
      this.diskMaterial,
    );
    // 원반을 수평에 가깝게 눕힘 (약 77도)
    disk.rotation.x = 1.34;
    disk.rotation.z = -0.18;
    this.add(disk);

    // 3. 중력 렌즈 링 (사건의 지평선 테두리에 밀착되어 위아래로 휘어 감기는 빛)
    this.lensMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: horizonRadius * 0.99 },
        uOuter: { value: horizonRadius * 1.38 },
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

          // 사건의 지평선 경계(t=0)에 강하게 밀착되고 바깥으로 지수 감쇠
          float rimGlow = exp(-t * 7.5);
          // 위·아래 아치(sin(angle)이 큰 쪽)가 더 두껍게 휘어 보이도록 보정
          float archBoost = 0.55 + 0.45 * abs(sin(angle));
          float shimmer = 0.92 + 0.08 * sin(angle * 4.0 - uTime * 2.0);

          vec3 color = mix(vec3(0.95, 0.38, 0.07), vec3(1.0, 0.92, 0.78), rimGlow);
          float alpha = rimGlow * archBoost * shimmer * 0.9;

          gl_FragColor = vec4(color * 1.25, clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    this.lensHalo = new Mesh(
      new RingGeometry(horizonRadius * 0.99, horizonRadius * 1.38, 128, 1),
      this.lensMaterial,
    );
    this.add(this.lensHalo);
  }

  update(_dt: number, elapsedTime: number, camera: Camera): void {
    this.diskMaterial.uniforms.uTime.value = elapsedTime;
    this.lensMaterial.uniforms.uTime.value = elapsedTime;
    // 중력 렌즈 링은 항상 카메라 정면을 향함
    this.lensHalo.quaternion.copy(camera.quaternion);
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}