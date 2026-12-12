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



// 드론 수가 수십만 기로 늘어나도 화면에는 최대 18기만 표시 (10진 단위 대형 기체로 통합)

const MAX_VISUAL_DRONES = 18;



type VisualDroneSpec = {

  scale: number;

  tier: 0 | 1 | 2 | 3; // 0: 소형(1), 1: 중형(10), 2: 대형(100), 3: 모함급(1000+)

};



const buildVisualFleet = (totalDrones: number): VisualDroneSpec[] => {

  const fleet: VisualDroneSpec[] = [];

  let remaining = Math.max(1, Math.floor(totalDrones));



  const carriers = Math.min(4, Math.floor(remaining / 1_000));

  for (let i = 0; i < carriers; i += 1) fleet.push({ scale: 2.5, tier: 3 });

  remaining %= 1_000;



  const heavies = Math.min(5, Math.floor(remaining / 100));

  for (let i = 0; i < heavies; i += 1) fleet.push({ scale: 1.9, tier: 2 });

  remaining %= 100;



  const mediums = Math.min(5, Math.floor(remaining / 10));

  for (let i = 0; i < mediums; i += 1) fleet.push({ scale: 1.4, tier: 1 });

  remaining %= 10;



  const smalls = Math.min(MAX_VISUAL_DRONES - fleet.length, remaining);

  for (let i = 0; i < smalls; i += 1) fleet.push({ scale: 1.0, tier: 0 });



  if (fleet.length === 0) fleet.push({ scale: 1.0, tier: 0 });

  return fleet.slice(0, MAX_VISUAL_DRONES);

};



export class MiningDrones extends Group {

  private readonly droneMesh: InstancedMesh;

  private readonly laserLines: LineSegments;

  private readonly laserPositions: Float32Array;

  private readonly dummy = new Object3D();

  private readonly tempPos = new Vector3();

  private readonly targetSpot = new Vector3();

  private readonly tint = new Color();

  private lastDroneCount = -1;

  private cachedFleet: VisualDroneSpec[] = [];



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

    this.droneMesh.count = 0;

    this.add(this.droneMesh);



    this.laserPositions = new Float32Array(MAX_VISUAL_DRONES * 2 * 3);

    const laserGeo = new BufferGeometry();

    laserGeo.setAttribute('position', new BufferAttribute(this.laserPositions, 3));

    const laserMat = new LineBasicMaterial({

      color: 0x6dc5d8,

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



    if (droneCount !== this.lastDroneCount) {

      this.lastDroneCount = droneCount;

      this.cachedFleet = buildVisualFleet(droneCount);

      for (let i = 0; i < this.cachedFleet.length; i += 1) {

        const tier = this.cachedFleet[i].tier;

        // 티어별 색상 구분: 소형(시안), 중형(민트), 대형(앰버), 모함급(화이트골드)

        if (tier === 3) this.tint.setHex(0xfde8c8);

        else if (tier === 2) this.tint.setHex(0xe6a23c);

        else if (tier === 1) this.tint.setHex(0x5ec4b6);

        else this.tint.setHex(0x6dc5d8);

        this.droneMesh.setColorAt(i, this.tint);

      }

      if (this.droneMesh.instanceColor) this.droneMesh.instanceColor.needsUpdate = true;

    }



    const count = this.cachedFleet.length;

    this.droneMesh.count = count;

    let activeBeamVertices = 0;



    for (let i = 0; i < count; i += 1) {

      const spec = this.cachedFleet[i];

      const cycle = (elapsedTime * (0.18 + (i % 4) * 0.025) + i / count) % 1;

      const laneAngle = (i / count) * Math.PI * 2;

      const arcLift = Math.sin(laneAngle) * 1.1;

      const arcSide = Math.cos(laneAngle) * 0.9;



      const orbitR = 1.45 + spec.tier * 0.28;

      const hoverAngle = elapsedTime * (1.25 - spec.tier * 0.15) + laneAngle;

      const hoverX = targetCenter.x + Math.cos(hoverAngle) * orbitR;

      const hoverY = targetCenter.y + Math.sin(hoverAngle * 1.2 + i) * 0.72;

      const hoverZ = targetCenter.z + Math.sin(hoverAngle) * orbitR;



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



      this.dummy.scale.setScalar(spec.scale);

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