import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const ASTEROID_COUNT = 320;
const STAR_LIGHT_DIR = new Vector3(1.15, 0.42, 0.82).normalize();

export class GasGiantObject extends Group {
  private readonly tiltGroup = new Group();
  private readonly planetMesh: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly planetMaterial: ShaderMaterial;
  private readonly atmosphereMaterial: ShaderMaterial;
  private readonly ringMaterial: ShaderMaterial;
  private readonly asteroidTime = { value: 0 };
  private readonly asteroids: InstancedMesh;

  constructor() {
    super();

    const planetRadius = 1.28;
    const ringInner = 1.56;
    const ringOuter = 2.72;

    // 행성 자전축 기울기 (행성 본체, 대기, 고리, 소행성대가 동일한 적도면을 공유)
    this.tiltGroup.rotation.set(0.16, 0, 0.24);
    this.add(this.tiltGroup);

    // 1. 가스 행성 본체 (3D 난류 구름대 + 대적점 소용돌이 + 주광원 명암)
    this.planetMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLightDir: { value: STAR_LIGHT_DIR },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        void main() {
          vLocalPos = position;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-viewPos.xyz);
          gl_Position = projectionMatrix * viewPos;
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
            p = p * 2.05 + vec3(0.17, -0.11, 0.23);
            amp *= 0.5;
          }
          return sum;
        }

        void main() {
          vec3 dir = normalize(vLocalPos);
          float lat = dir.y; // -1.0 (남극) ~ +1.0 (북극)

          // 위도별 제트 기류 속도 차이와 난류 소용돌이
          float jetShear = cos(lat * 9.0) * 0.25 - uTime * 0.025;
          vec3 flowPos = vec3(
            dir.x * cos(jetShear) - dir.z * sin(jetShear),
            dir.y * 2.4,
            dir.x * sin(jetShear) + dir.z * cos(jetShear)
          );

          float turb1 = fbm(flowPos * 3.8);
          float turb2 = fbm(flowPos * 9.5 + vec3(turb1 * 1.4));
          float warpedLat = lat + (turb1 - 0.5) * 0.14 + (turb2 - 0.5) * 0.045;

          // 대적점(거대 고기압 폭풍 소용돌이) 배치
          vec3 stormCenter = normalize(vec3(0.76, -0.26, 0.59));
          vec3 delta = (dir - stormCenter) * vec3(1.0, 1.85, 1.0);
          float stormDist = length(delta);
          float stormMask = 1.0 - smoothstep(0.06, 0.22, stormDist);
          float stormSwirl = sin(stormDist * 58.0 - atan(delta.y, delta.x) * 2.0 + uTime * 0.4);

          // 목성형 구름 띠 (밝은 크림 존 + 짙은 적갈색 벨트 + 극지방 헤이즈)
          float majorBand = sin(warpedLat * 21.0 + turb1 * 2.2);
          float minorBand = sin(warpedLat * 54.0 - turb2 * 3.0);

          vec3 beltDark   = vec3(0.44, 0.22, 0.12);
          vec3 beltAmber  = vec3(0.74, 0.47, 0.26);
          vec3 zoneCream  = vec3(0.93, 0.85, 0.70);
          vec3 polarSlate = vec3(0.56, 0.50, 0.43);
          vec3 stormRust  = vec3(0.86, 0.34, 0.16);

          vec3 cloud = mix(beltAmber, zoneCream, smoothstep(-0.25, 0.35, majorBand + minorBand * 0.22));
          cloud = mix(cloud, beltDark, smoothstep(0.35, 0.85, -majorBand) * 0.75);
          cloud = mix(cloud, polarSlate, smoothstep(0.62, 0.96, abs(lat)) * 0.65);
          cloud = mix(cloud, stormRust * (0.85 + 0.15 * stormSwirl), stormMask * 0.88);

          // 주광원 명암 (낮/밤 경계 터미네이터 + 황혼 산란 + 대기 림)
          float ndotl = dot(normalize(vWorldNormal), normalize(uLightDir));
          float dayLight = smoothstep(-0.14, 0.24, ndotl);
          float twilight = smoothstep(-0.22, 0.02, ndotl) * (1.0 - smoothstep(0.02, 0.22, ndotl));
          float nightSide = 0.045; // 우주 배경광에 의한 최소 어둠 깊이

          float ndotv = max(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0);
          float fresnel = pow(1.0 - ndotv, 2.75);
          vec3 atmosRim = mix(vec3(0.42, 0.72, 1.0), vec3(0.96, 0.80, 0.56), smoothstep(-0.1, 0.5, ndotl))
            * fresnel * smoothstep(-0.22, 0.35, ndotl) * 0.92;

          vec3 litColor = cloud * (nightSide + dayLight * 1.12);
          litColor += vec3(0.55, 0.25, 0.10) * twilight * 0.36;
          litColor += atmosRim;

          gl_FragColor = vec4(litColor, 1.0);
        }
      `,
    });

    this.planetMesh = new Mesh(
      new SphereGeometry(planetRadius, 56, 40),
      this.planetMaterial,
    );
    this.tiltGroup.add(this.planetMesh);

    // 2. 상층 대기 산란 헤일로 (BackSide 역법선 내적으로 낮 쪽 테두리만 은은하게 발광)
    this.atmosphereMaterial = new ShaderMaterial({
      uniforms: {
        uLightDir: { value: STAR_LIGHT_DIR },
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        void main() {
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-viewPos.xyz);
          gl_Position = projectionMatrix * viewPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uLightDir;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        void main() {
          float facing = max(0.0, -dot(normalize(vViewNormal), normalize(vViewDir)));
          float halo = pow(facing, 4.2);
          float sunSide = smoothstep(-0.2, 0.45, dot(normalize(vWorldNormal), normalize(uLightDir)));

          vec3 color = mix(vec3(0.55, 0.68, 0.85), vec3(0.96, 0.82, 0.60), sunSide);
          float alpha = halo * (0.12 + sunSide * 0.68);

          gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.8));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: BackSide,
    });

    this.tiltGroup.add(
      new Mesh(
        new SphereGeometry(planetRadius * 1.075, 48, 32),
        this.atmosphereMaterial,
      ),
    );

    // 3. 다중 얼음·먼지 고리 (단일 RingGeometry 셰이더로 카시니 간극 + 행성 본그림자 투영)
    this.ringMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: ringInner },
        uOuter: { value: ringOuter },
        uPlanetRadius: { value: planetRadius },
        uLightDir: { value: STAR_LIGHT_DIR },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vCenterWorld;

        void main() {
          vLocalPos = position;
          vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
          vCenterWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uInner;
        uniform float uOuter;
        uniform float uPlanetRadius;
        uniform vec3 uLightDir;

        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vCenterWorld;

        void main() {
          float r = length(vLocalPos.xy);
          float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          float angle = atan(vLocalPos.y, vLocalPos.x);

          // 다중 동심원 고리 밀도 패턴 (C고리 -> B고리 -> 카시니 간극 -> A고리 -> 엥케 간극)
          float ringlets = 0.55
            + 0.24 * sin(t * 95.0)
            + 0.14 * sin(t * 230.0 + 1.1)
            + 0.07 * sin(t * 510.0);

          // 주요 간극(Gap) 마스크
          float cassiniGap = 1.0 - smoothstep(0.035, 0.0, abs(t - 0.58)) * 0.92;
          float enckeGap   = 1.0 - smoothstep(0.015, 0.0, abs(t - 0.84)) * 0.78;
          float cRingDim   = mix(0.32, 1.0, smoothstep(0.0, 0.22, t));

          float edgeFade = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.92, 1.0, t));
          float density = clamp(ringlets * cassiniGap * enckeGap * cRingDim * edgeFade, 0.0, 1.0);

          // 고리 성분별 색조 (안쪽 먼지 갈색 -> 주 고리 아이보리/베이지 -> 외곽 얼음빛)
          vec3 dustInner = vec3(0.56, 0.46, 0.36);
          vec3 iceMain   = vec3(0.88, 0.80, 0.68);
          vec3 iceOuter  = vec3(0.74, 0.78, 0.84);

          vec3 color = mix(dustInner, iceMain, smoothstep(0.05, 0.42, t));
          color = mix(color, iceOuter, smoothstep(0.62, 0.95, t));

          // 미세한 입자 반짝임
          float shimmer = 0.94 + 0.06 * sin(angle * 16.0 + r * 40.0 - uTime * 0.8);
          color *= shimmer;

          // 행성 본체가 고리 위에 드리우는 원통형 본그림자(umbra) + 반그림자(penumbra) 대비 강화
          vec3 relPos = vWorldPos - vCenterWorld;
          vec3 light = normalize(uLightDir);
          float proj = dot(relPos, light);
          float perpDist = length(relPos - light * proj);
          float planetShadow = proj < 0.0
            ? smoothstep(uPlanetRadius * 0.92, uPlanetRadius * 1.05, perpDist)
            : 1.0;

          color *= mix(0.03, 1.12, planetShadow);

          gl_FragColor = vec4(color, density * mix(0.92, 0.84, planetShadow));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });

    const ringMesh = new Mesh(
      new RingGeometry(ringInner, ringOuter, 160, 4),
      this.ringMaterial,
    );
    ringMesh.rotation.x = -Math.PI / 2;
    this.tiltGroup.add(ringMesh);

    // 4. 고리 평면 내부를 공전하는 미세 위성·얼음 파편 (InstancedMesh + GPU 케플러 공전)
    const asteroidGeometry = new IcosahedronGeometry(0.026, 0);
    const orbitData = new Float32Array(ASTEROID_COUNT * 4);
    const asteroidMaterial = new MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.15,
      roughness: 0.85,
      flatShading: true,
    });

    asteroidMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.asteroidTime;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nattribute vec4 aOrbit;',
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float orbitAngle = aOrbit.y + uTime * aOrbit.z;
         vec3 orbitOffset = vec3(
           cos(orbitAngle) * aOrbit.x,
           sin(orbitAngle * 1.3 + aOrbit.y) * 0.022,
           sin(orbitAngle) * aOrbit.x
         );
         transformed = transformed * aOrbit.w + orbitOffset;`,
      );
    };

    const asteroidTransform = new Object3D();
    const asteroidMesh = new InstancedMesh(
      asteroidGeometry,
      asteroidMaterial,
      ASTEROID_COUNT,
    );

    for (let index = 0; index < ASTEROID_COUNT; index += 1) {
      const offset = index * 4;
      const radius = ringInner + 0.06 + Math.random() * (ringOuter - ringInner - 0.08);
      const phase = Math.random() * Math.PI * 2;
      // 안쪽 궤도일수록 빠르게 공전하는 케플러 법칙 근사
      const speed = 0.24 / Math.pow(radius, 1.35);
      const scale = 0.45 + Math.random() * 1.15;
      orbitData.set([radius, phase, speed, scale], offset);

      asteroidTransform.position.set(0, 0, 0);
      asteroidTransform.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      );
      asteroidTransform.scale.set(1, 0.72 + Math.random() * 0.4, 1);
      asteroidTransform.updateMatrix();
      asteroidMesh.setMatrixAt(index, asteroidTransform.matrix);

      const shade = 0.58 + Math.random() * 0.34;
      asteroidMesh.setColorAt(
        index,
        new Color(shade, shade * 0.94, shade * 0.84),
      );
    }

    asteroidGeometry.setAttribute(
      'aOrbit',
      new InstancedBufferAttribute(orbitData, 4),
    );
    asteroidMesh.instanceMatrix.needsUpdate = true;
    asteroidMesh.instanceColor!.needsUpdate = true;
    this.asteroids = asteroidMesh;
    this.tiltGroup.add(this.asteroids);
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.planetMaterial.uniforms.uTime.value = elapsedTime;
    this.ringMaterial.uniforms.uTime.value = elapsedTime;
    this.asteroidTime.value = elapsedTime;

    // 가스 행성 본체 자전 (대적점이 천천히 이동)
    this.planetMesh.rotation.y = elapsedTime * 0.045;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}