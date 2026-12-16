import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

const SHARD_COUNT = 72;

type ShardOrbit = {
  radius: number;
  angle: number;
  speed: number;
  yOffset: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  sx: number;
  sy: number;
  sz: number;
};

/**
 * 성간 잔해 벨트 (debris-field):
 * 회전하는 금속 파편 고리(InstancedMesh) + 중앙에 부유하는 파손된 대형 트러스 골격 잔해.
 */
export class DebrisFieldObject extends Group {
  private readonly wreckGroup = new Group();
  private readonly shardsMesh: InstancedMesh;
  private readonly shardOrbits: ShardOrbit[] = [];
  private readonly dummy = new Object3D();
  private readonly beaconMat: MeshStandardMaterial;

  constructor() {
    super();

    const hullMat = new MeshStandardMaterial({
      color: 0x86929c,
      metalness: 0.7,
      roughness: 0.42,
      flatShading: true,
    });
    const darkTrussMat = new MeshStandardMaterial({
      color: 0x3b4652,
      metalness: 0.78,
      roughness: 0.48,
      flatShading: true,
    });
    const bronzePlateMat = new MeshStandardMaterial({
      color: 0x9b8262,
      metalness: 0.62,
      roughness: 0.5,
      flatShading: true,
    });
    const edgeMat = new LineBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.45,
    });
    this.beaconMat = new MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.25,
      flatShading: true,
    });

    // 1. 중앙 파손 대형 트러스 골격 잔해
    this.wreckGroup.rotation.set(0.32, 0.25, -0.44);
    this.add(this.wreckGroup);

    const railGeo = new BoxGeometry(0.08, 0.08, 2.35);
    const railOffsets: ReadonlyArray<[number, number]> = [
      [-0.36, -0.28],
      [0.36, -0.28],
      [-0.36, 0.28],
      [0.36, 0.28],
    ];
    for (let i = 0; i < railOffsets.length; i += 1) {
      const [rx, ry] = railOffsets[i];
      const rail = new Mesh(railGeo, darkTrussMat);
      rail.position.set(rx, ry, i === 2 ? -0.18 : 0);
      if (i === 2) {
        rail.scale.z = 0.65;
        rail.rotation.x = 0.12;
      }
      this.wreckGroup.add(rail);
    }

    // 횡방향 트러스 브레이스 & 대각 보강대
    const crossGeo = new BoxGeometry(0.76, 0.06, 0.06);
    const vertGeo = new BoxGeometry(0.06, 0.6, 0.06);
    for (const z of [-0.95, -0.4, 0.18, 0.78]) {
      const topBar = new Mesh(crossGeo, darkTrussMat);
      topBar.position.set(0, 0.28, z);
      const botBar = new Mesh(crossGeo, darkTrussMat);
      botBar.position.set(0, -0.28, z);
      const leftBar = new Mesh(vertGeo, darkTrussMat);
      leftBar.position.set(-0.36, 0, z);
      const rightBar = new Mesh(vertGeo, darkTrussMat);
      rightBar.position.set(0.36, 0, z);
      this.wreckGroup.add(topBar, botBar, leftBar, rightBar);
    }

    // 파손된 외장 장갑판 & 찢어진 추진 노즐 잔해
    const plate1Geo = new BoxGeometry(0.92, 0.08, 1.15);
    const plate1 = new Mesh(plate1Geo, hullMat);
    plate1.position.set(0.14, 0.36, -0.24);
    plate1.rotation.set(0.08, 0.14, -0.22);
    plate1.add(new LineSegments(new EdgesGeometry(plate1Geo, 15), edgeMat));

    const plate2Geo = new BoxGeometry(0.78, 0.07, 0.85);
    const plate2 = new Mesh(plate2Geo, bronzePlateMat);
    plate2.position.set(-0.46, -0.18, 0.45);
    plate2.rotation.set(-0.24, 0.3, 0.88);
    plate2.add(new LineSegments(new EdgesGeometry(plate2Geo, 15), edgeMat));

    const brokenRingGeo = new CylinderGeometry(0.42, 0.56, 0.45, 7, 1, true);
    const brokenRing = new Mesh(brokenRingGeo, hullMat);
    brokenRing.rotation.x = Math.PI / 2;
    brokenRing.position.set(0, -0.02, -1.24);
    brokenRing.add(new LineSegments(new EdgesGeometry(brokenRingGeo, 15), edgeMat));

    // 점멸하는 앰버 잔해 비콘
    const beacon = new Mesh(new OctahedronGeometry(0.11, 0), this.beaconMat);
    beacon.position.set(0.38, 0.36, 0.84);

    this.wreckGroup.add(plate1, plate2, brokenRing, beacon);

    // 2. 회전하는 금속 파편 고리 (InstancedMesh)
    const shardGeo = new IcosahedronGeometry(0.16, 0);
    const shardMat = new MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.72,
      roughness: 0.44,
      flatShading: true,
    });
    this.shardsMesh = new InstancedMesh(shardGeo, shardMat, SHARD_COUNT);
    const tint = new Color();
    const axisTilt = new Vector3(0.24, 0.94, 0.22).normalize();
    void axisTilt;

    for (let i = 0; i < SHARD_COUNT; i += 1) {
      const frac = i / SHARD_COUNT;
      const radius = 1.28 + Math.random() * 1.42;
      const angle = frac * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = (0.28 + Math.random() * 0.16) / Math.pow(radius, 0.75);
      const yOffset = (Math.random() - 0.5) * 0.78;
      const isPlate = i % 3 !== 0;

      this.shardOrbits.push({
        radius,
        angle,
        speed,
        yOffset,
        rotX: Math.random() * Math.PI * 2,
        rotY: Math.random() * Math.PI * 2,
        rotZ: Math.random() * Math.PI * 2,
        spinX: (Math.random() - 0.5) * 1.2,
        spinY: (Math.random() - 0.5) * 1.2,
        sx: isPlate ? 0.9 + Math.random() * 1.15 : 0.45 + Math.random() * 0.65,
        sy: isPlate ? 0.18 + Math.random() * 0.22 : 0.45 + Math.random() * 0.65,
        sz: isPlate ? 0.75 + Math.random() * 1.0 : 0.45 + Math.random() * 0.65,
      });

      const shade = 0.48 + Math.random() * 0.42;
      const warm = i % 4 === 0 ? 1.08 : 0.96;
      tint.setRGB(shade * warm, shade * 0.96, shade * (i % 4 === 0 ? 0.82 : 1.04));
      this.shardsMesh.setColorAt(i, tint);
    }
    if (this.shardsMesh.instanceColor) this.shardsMesh.instanceColor.needsUpdate = true;

    const beltTilt = new Group();
    beltTilt.rotation.set(0.24, 0, -0.18);
    beltTilt.add(this.shardsMesh);
    this.add(beltTilt);

    this.updateMatrices(0);
  }

  private updateMatrices(elapsedTime: number): void {
    for (let i = 0; i < this.shardOrbits.length; i += 1) {
      const s = this.shardOrbits[i];
      const a = s.angle + elapsedTime * s.speed;
      this.dummy.position.set(
        Math.cos(a) * s.radius,
        s.yOffset + Math.sin(elapsedTime * 0.7 + i) * 0.06,
        Math.sin(a) * s.radius,
      );
      this.dummy.rotation.set(
        s.rotX + elapsedTime * s.spinX,
        s.rotY + elapsedTime * s.spinY,
        s.rotZ,
      );
      this.dummy.scale.set(s.sx, s.sy, s.sz);
      this.dummy.updateMatrix();
      this.shardsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.shardsMesh.instanceMatrix.needsUpdate = true;
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.wreckGroup.rotation.y = 0.25 + elapsedTime * 0.14;
    this.wreckGroup.rotation.x = 0.32 + Math.sin(elapsedTime * 0.35) * 0.08;
    const blink = Math.pow(0.5 + 0.5 * Math.sin(elapsedTime * 3.8), 3);
    this.beaconMat.emissiveIntensity = 0.45 + blink * 2.4;
    this.updateMatrices(elapsedTime);
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
