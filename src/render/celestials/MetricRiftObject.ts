import {
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import type { Camera } from 'three';
import { createVerticalRiftMaterial } from '../hull/hullMaterials';
import { buildSpacetimeLensingField, type SpacetimeLensingHandle } from '../hull/spacetimeLensing';
import { disposeGroupResources } from './shared';

const SHARD_COUNT = 26;

type CrystalOrbit = {
  radius: number;
  angle: number;
  speed: number;
  yBase: number;
  bobAmp: number;
  scale: number;
};

/**
 * 진공 계량 균열 (metric-rift · 조율기 전용):
 * 수직으로 찢어진 순백색 시공간 균열(Vertical Rift 셰이더) + 이중 아인슈타인 링 중력렌즈 왜곡장 + 부유 위상 결정 파편.
 */
export class MetricRiftObject extends Group {
  private readonly riftMat: ShaderMaterial;
  private readonly lensing: SpacetimeLensingHandle;
  private readonly shardsMesh: InstancedMesh;
  private readonly shardOrbits: CrystalOrbit[] = [];
  private readonly dummy = new Object3D();
  private readonly jawsGroup = new Group();

  constructor() {
    super();

    // 1. 수직으로 찢어진 순백색 시공간 균열 (Vertical Rift 셰이더 교차 평면)
    this.riftMat = createVerticalRiftMaterial();
    (this.riftMat.uniforms.uTint.value as Color).setHex(0xe0f2fe);

    const riftGeo = new PlaneGeometry(1.35, 3.25);
    const r1 = new Mesh(riftGeo, this.riftMat);
    const r2 = new Mesh(riftGeo, this.riftMat);
    r2.rotation.y = Math.PI / 2;
    const r3 = new Mesh(riftGeo, this.riftMat);
    r3.rotation.y = Math.PI / 4;
    this.add(r1, r2, r3);

    // 균열 상하단 흑요석 계량 쐐기
    const jawMat = new MeshStandardMaterial({
      color: 0x161f2b,
      metalness: 0.78,
      roughness: 0.25,
      flatShading: true,
    });
    const edgeMat = new LineBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.82,
    });
    for (const sign of [-1, 1] as const) {
      const jawGeo = new CylinderGeometry(0.05, 0.34, 0.88, 4, 1);
      const jaw = new Mesh(jawGeo, jawMat);
      jaw.position.set(0, sign * 1.92, 0);
      jaw.rotation.set(sign === 1 ? 0 : Math.PI, Math.PI / 4, 0);
      jaw.add(new LineSegments(new EdgesGeometry(jawGeo, 15), edgeMat));
      this.jawsGroup.add(jaw);
    }
    this.add(this.jawsGroup);

    // 2. 이중 아인슈타인 링 중력렌즈 왜곡장 (배경 시공간 왜곡)
    this.lensing = buildSpacetimeLensingField({
      tier: 11,
      radius: 3.15,
      tintHex: 0xbae6fd,
    });
    this.add(this.lensing.group);

    // 3. 부유하는 위상 상수 결정 파편 (InstancedMesh)
    const shardGeo = new OctahedronGeometry(0.16, 0);
    const shardMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x7dd3fc,
      emissiveIntensity: 1.35,
      metalness: 0.45,
      roughness: 0.18,
      flatShading: true,
    });
    this.shardsMesh = new InstancedMesh(shardGeo, shardMat, SHARD_COUNT);
    const tint = new Color();

    for (let i = 0; i < SHARD_COUNT; i += 1) {
      const r = 1.15 + Math.random() * 1.45;
      this.shardOrbits.push({
        radius: r,
        angle: (i / SHARD_COUNT) * Math.PI * 2 + Math.random() * 0.4,
        speed: (0.28 + Math.random() * 0.24) * (i % 2 === 0 ? 1 : -1),
        yBase: (Math.random() - 0.5) * 2.1,
        bobAmp: 0.14 + Math.random() * 0.22,
        scale: 0.45 + Math.random() * 0.95,
      });
      tint.setHex(i % 3 === 0 ? 0xf8fafc : i % 3 === 1 ? 0x67e8f9 : 0xc084fc);
      this.shardsMesh.setColorAt(i, tint);
    }
    if (this.shardsMesh.instanceColor) this.shardsMesh.instanceColor.needsUpdate = true;
    this.add(this.shardsMesh);

    this.updateShards(0);
  }

  private updateShards(elapsedTime: number): void {
    for (let i = 0; i < this.shardOrbits.length; i += 1) {
      const o = this.shardOrbits[i];
      const a = o.angle + elapsedTime * o.speed;
      this.dummy.position.set(
        Math.cos(a) * o.radius,
        o.yBase + Math.sin(elapsedTime * 1.5 + i) * o.bobAmp,
        Math.sin(a) * o.radius,
      );
      this.dummy.rotation.set(elapsedTime * 0.7 + i, elapsedTime * 1.1, i * 0.4);
      this.dummy.scale.set(o.scale * 0.68, o.scale * 1.5, o.scale * 0.68);
      this.dummy.updateMatrix();
      this.shardsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.shardsMesh.instanceMatrix.needsUpdate = true;
  }

  update(_dt: number, elapsedTime: number, camera: Camera): void {
    this.riftMat.uniforms.uTime.value = elapsedTime;
    this.jawsGroup.rotation.y = elapsedTime * 0.28;
    this.lensing.update(elapsedTime, camera);
    this.updateShards(elapsedTime);
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}
