import {
  Color,
  ConeGeometry,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const SATELLITE_COUNT = 48;
const CRYSTAL_COUNT = 22;

const CRATER_CENTERS: ReadonlyArray<{ dir: Vector3; radius: number; depth: number }> = [
  { dir: new Vector3(0.75, 0.45, 0.48).normalize(), radius: 0.48, depth: 0.24 },
  { dir: new Vector3(-0.68, -0.35, 0.64).normalize(), radius: 0.52, depth: 0.26 },
  { dir: new Vector3(0.22, -0.82, -0.52).normalize(), radius: 0.44, depth: 0.22 },
  { dir: new Vector3(-0.42, 0.72, -0.55).normalize(), radius: 0.46, depth: 0.22 },
  { dir: new Vector3(0.15, 0.18, -0.97).normalize(), radius: 0.38, depth: 0.18 },
];

const createCrateredMotherRockGeometry = (): IcosahedronGeometry => {
  const geo = new IcosahedronGeometry(1.12, 2);
  const pos = geo.attributes.position;
  const v = new Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const dir = v.clone().normalize();
    const rough =
      Math.sin(dir.x * 4.8 + dir.y * 3.2) * 0.08 +
      Math.cos(dir.z * 5.6 - dir.x * 2.9) * 0.06;

    let craterOffset = 0;
    for (const c of CRATER_CENTERS) {
      const dist = dir.distanceTo(c.dir);
      if (dist < c.radius) {
        const t = dist / c.radius;
        // 안쪽은 움푹 파이고 테두리(t~0.85)는 살짝 솟아오른 분화구 림
        const bowl = -(1 - t * t) * c.depth;
        const rim = Math.exp(-Math.pow((t - 0.88) * 7, 2)) * c.depth * 0.28;
        craterOffset += bowl + rim;
      }
    }

    const r = Math.max(0.74, 1.12 + rough + craterOffset);
    pos.setXYZ(i, dir.x * r * 1.08, dir.y * r * 0.92, dir.z * r);
  }

  geo.computeVertexNormals();
  return geo;
};

type SatelliteOrbit = {
  radius: number;
  angle: number;
  speed: number;
  inclination: number;
  rotSpeed: number;
  scale: number;
};

/**
 * 금속·규산 소행성대 (ore-asteroid):
 * 거대 분화구 모암 코어 + 표면에 박힌 발광 광맥 크리스탈 + 주변 공전 위성 암석(InstancedMesh).
 */
export class AsteroidBeltObject extends Group {
  private readonly motherGroup = new Group();
  private readonly crystalMat: MeshStandardMaterial;
  private readonly satellites: InstancedMesh;
  private readonly satOrbits: SatelliteOrbit[] = [];
  private readonly dummy = new Object3D();

  constructor() {
    super();

    // 1. 거대 분화구 모암 코어
    const rockGeo = createCrateredMotherRockGeometry();
    const rockMat = new MeshStandardMaterial({
      color: 0x6b5a4d,
      metalness: 0.35,
      roughness: 0.84,
      flatShading: true,
    });
    const motherMesh = new Mesh(rockGeo, rockMat);
    const motherEdges = new LineSegments(
      new EdgesGeometry(rockGeo, 20),
      new LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28 }),
    );
    this.motherGroup.add(motherMesh, motherEdges);
    this.add(this.motherGroup);

    // 2. 표면에 박힌 발광 희귀 광맥 크리스탈 (InstancedMesh)
    const crystalGeo = new ConeGeometry(0.085, 0.42, 5);
    crystalGeo.translate(0, 0.16, 0);
    this.crystalMat = new MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xd97706,
      emissiveIntensity: 1.5,
      metalness: 0.4,
      roughness: 0.22,
      flatShading: true,
    });
    const crystals = new InstancedMesh(crystalGeo, this.crystalMat, CRYSTAL_COUNT);
    const mat4 = new Matrix4();
    const quat = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const scaleVec = new Vector3();
    const pos = new Vector3();
    const tint = new Color();

    for (let i = 0; i < CRYSTAL_COUNT; i += 1) {
      // 피보나치 구면 분포로 광맥 군집 배치
      const y = 1 - (i / (CRYSTAL_COUNT - 1)) * 2;
      const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * 2.39996323;
      const dir = new Vector3(Math.cos(theta) * rSlice, y, Math.sin(theta) * rSlice).normalize();
      pos.set(dir.x * 1.04, dir.y * 0.9, dir.z * 0.98);

      quat.setFromUnitVectors(up, dir);
      const s = 0.65 + (i % 5) * 0.18;
      scaleVec.set(s, s * (0.9 + (i % 3) * 0.3), s);
      mat4.compose(pos, quat, scaleVec);
      crystals.setMatrixAt(i, mat4);

      if (i % 3 === 0) tint.setHex(0x67e8f9); // 규산 시안 결정
      else tint.setHex(0xfbbf24); // 희귀 광맥 앰버 결정
      crystals.setColorAt(i, tint);
    }
    crystals.instanceMatrix.needsUpdate = true;
    if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
    this.motherGroup.add(crystals);

    // 3. 주변 공전 위성 암석대 (InstancedMesh)
    const satGeo = new IcosahedronGeometry(0.14, 0);
    const satMat = new MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.32,
      roughness: 0.82,
      flatShading: true,
    });
    this.satellites = new InstancedMesh(satGeo, satMat, SATELLITE_COUNT);

    for (let i = 0; i < SATELLITE_COUNT; i += 1) {
      const radius = 1.62 + Math.random() * 1.25;
      this.satOrbits.push({
        radius,
        angle: (i / SATELLITE_COUNT) * Math.PI * 2 + Math.random() * 0.35,
        speed: (0.34 + Math.random() * 0.18) / Math.pow(radius, 0.8),
        inclination: (Math.random() - 0.5) * 0.65,
        rotSpeed: (Math.random() - 0.5) * 1.4,
        scale: 0.45 + Math.random() * 1.1,
      });

      const shade = 0.42 + Math.random() * 0.35;
      tint.setRGB(shade * 1.12, shade * 0.92, shade * 0.74);
      this.satellites.setColorAt(i, tint);
    }
    if (this.satellites.instanceColor) this.satellites.instanceColor.needsUpdate = true;
    this.add(this.satellites);

    this.updateSatellites(0);
  }

  private updateSatellites(elapsedTime: number): void {
    for (let i = 0; i < this.satOrbits.length; i += 1) {
      const o = this.satOrbits[i];
      const a = o.angle + elapsedTime * o.speed;
      this.dummy.position.set(
        Math.cos(a) * o.radius,
        Math.sin(a * 1.2 + i) * o.inclination,
        Math.sin(a) * o.radius,
      );
      this.dummy.rotation.set(
        elapsedTime * o.rotSpeed,
        elapsedTime * o.rotSpeed * 0.7,
        i * 0.5,
      );
      this.dummy.scale.set(o.scale * 1.15, o.scale * 0.82, o.scale);
      this.dummy.updateMatrix();
      this.satellites.setMatrixAt(i, this.dummy.matrix);
    }
    this.satellites.instanceMatrix.needsUpdate = true;
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.motherGroup.rotation.y = elapsedTime * 0.16;
    this.motherGroup.rotation.z = Math.sin(elapsedTime * 0.22) * 0.12;
    this.crystalMat.emissiveIntensity = 1.25 + 0.45 * Math.sin(elapsedTime * 2.6);
    this.updateSatellites(elapsedTime);
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
