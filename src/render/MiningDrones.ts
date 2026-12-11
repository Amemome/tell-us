import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three';

const MAX_VISUAL_DRONES = 14;

export class MiningDrones extends Group {
  private readonly droneMesh: InstancedMesh;
  private readonly laserLines: LineSegments;
  private readonly laserPositions: Float32Array;
  private readonly dummy = new Object3D();
  private readonly tempPos = new Vector3();
  private readonly targetSpot = new Vector3();

  constructor() {
    super();

    const droneGeo = new ConeGeometry(0.085, 0.26, 6);
    droneGeo.rotateX(Math.PI / 2);

    const droneMat = new MeshStandardMaterial({
      color: 0xe2f2ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      metalness: 0.6,
      roughness: 0.3,
      flatShading: true,
    });

    this.droneMesh = new InstancedMesh(droneGeo, droneMat, MAX_VISUAL_DRONES);
    const tint = new Color();
    for (let i = 0; i < MAX_VISUAL_DRONES; i += 1) {
      tint.setHSL(0.53 + (i % 3) * 0.04, 0.65, 0.72);
      this.droneMesh.setColorAt(i, tint);
    }
    if (this.droneMesh.instanceColor) this.droneMesh.instanceColor.needsUpdate = true;
    this.droneMesh.count = 0;
    this.add(this.droneMesh);

    this.laserPositions = new Float32Array(MAX_VISUAL_DRONES * 2 * 3);
    const laserGeo = new BufferGeometry();
    laserGeo.setAttribute('position', new BufferAttribute(this.laserPositions, 3));
    const laserMat = new LineBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.85,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    this.laserLines = new LineSegments(laserGeo, laserMat);
    this.laserLines.frustumCulled = false;
    this.add(this.laserLines);
    this.visible = false;
  }

  update(
    elapsedTime: number,
    active: boolean,
    droneCount: number,
    targetCenter: Vector3,
  ): void {
    if (!active || droneCount <= 0) {
      this.visible = false;
      return;
    }

    this.visible = true;
    const count = Math.min(MAX_VISUAL_DRONES, Math.max(1, Math.floor(droneCount)));
    this.droneMesh.count = count;

    let activeBeamVertices = 0;

    for (let i = 0; i < count; i += 1) {
      // 각 드론은 [0~0.35 출격] -> [0.35~0.75 천체 주변 선회+채굴 레이저] -> [0.75~1.0 귀환] 순환
      const cycle = (elapsedTime * (0.18 + (i % 4) * 0.025) + i / count) % 1;
      const laneAngle = (i / count) * Math.PI * 2;
      const arcLift = Math.sin(laneAngle) * 1.1;
      const arcSide = Math.cos(laneAngle) * 0.9;

      // 채굴 지점 (천체 주변 궤도)
      const hoverAngle = elapsedTime * 1.3 + laneAngle;
      const hoverX = targetCenter.x + Math.cos(hoverAngle) * 1.45;
      const hoverY = targetCenter.y + Math.sin(hoverAngle * 1.2 + i) * 0.72;
      const hoverZ = targetCenter.z + Math.sin(hoverAngle) * 1.45;

      if (cycle < 0.35) {
        const t = cycle / 0.35;
        const s = t * t * (3 - 2 * t);
        this.tempPos.set(
          hoverX * s + arcSide * Math.sin(t * Math.PI),
          hoverY * s + arcLift * Math.sin(t * Math.PI),
          hoverZ * s,
        );
        this.dummy.position.copy(this.tempPos);
        this.dummy.lookAt(hoverX, hoverY, hoverZ);
      } else if (cycle < 0.75) {
        this.tempPos.set(hoverX, hoverY, hoverZ);
        this.dummy.position.copy(this.tempPos);
        this.dummy.lookAt(targetCenter);

        // 채굴 구간 동안 천체 중심 표면을 향해 레이저 빔 발사
        this.targetSpot.set(
          targetCenter.x + Math.cos(hoverAngle) * 0.45,
          targetCenter.y + Math.sin(hoverAngle) * 0.3,
          targetCenter.z + Math.sin(hoverAngle) * 0.45,
        );
        const offset = activeBeamVertices * 3;
        this.laserPositions[offset] = this.tempPos.x;
        this.laserPositions[offset + 1] = this.tempPos.y;
        this.laserPositions[offset + 2] = this.tempPos.z;
        this.laserPositions[offset + 3] = this.targetSpot.x;
        this.laserPositions[offset + 4] = this.targetSpot.y;
        this.laserPositions[offset + 5] = this.targetSpot.z;
        activeBeamVertices += 2;
      } else {
        const t = (cycle - 0.75) / 0.25;
        const s = 1 - t * t * (3 - 2 * t);
        this.tempPos.set(
          hoverX * s - arcSide * 0.6 * Math.sin(t * Math.PI),
          hoverY * s - arcLift * 0.5 * Math.sin(t * Math.PI),
          hoverZ * s,
        );
        this.dummy.position.copy(this.tempPos);
        this.dummy.lookAt(0, 0, 0);
      }

      this.dummy.updateMatrix();
      this.droneMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.droneMesh.instanceMatrix.needsUpdate = true;
    this.laserLines.geometry.setDrawRange(0, activeBeamVertices);
    this.laserLines.geometry.attributes.position.needsUpdate = true;
  }

  dispose(): void {
    this.droneMesh.geometry.dispose();
    (this.droneMesh.material as MeshStandardMaterial).dispose();
    this.laserLines.geometry.dispose();
    (this.laserLines.material as LineBasicMaterial).dispose();
  }
}