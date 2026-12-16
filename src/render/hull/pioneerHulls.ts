import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  Quaternion,
  TorusGeometry,
  Vector3,
} from 'three';
import {
  addOutlinedPart,
  addThrusterNozzle,
  createOctagonalHullGeometry,
  createStrutInstancedMesh,
  type HullPalette,
  type HullStageNode,
} from './hullBuilders';

/**
 * Reusable detailed Pioneer command module with chamfered octagonal ExtrudeGeometry core,
 * forward observation sensor needle, brass astrolabe collars, and armored bridge.
 */
const buildPioneerCommandCore = (p: HullPalette, lengthScale = 1): Group => {
  const core = new Group();

  // Main chamfered octagonal armored hull (ExtrudeGeometry)
  addOutlinedPart(
    core,
    createOctagonalHullGeometry(0.56, 0.48, 2.35 * lengthScale, 0.36, 0.06),
    p.primaryHull,
    [0, 0, 0],
    [0, 0, 0],
    p.hullEdge,
    24,
  );

  // Mid-hull stepped steel-titanium armor jacket
  addOutlinedPart(
    core,
    createOctagonalHullGeometry(0.62, 0.52, 0.96 * lengthScale, 0.34, 0.045),
    p.secondaryArmor,
    [0, 0, -0.18 * lengthScale],
    [0, 0, 0],
    p.hullEdge,
    24,
  );

  // Tapered armored prow fairing
  addOutlinedPart(
    core,
    new CylinderGeometry(0.22, 0.54, 0.78, 8, 1),
    p.secondaryArmor,
    [0, 0.02, 1.54 * lengthScale],
    [Math.PI / 2, 0, Math.PI / 8],
    p.hullEdge,
    20,
  );

  // Brushed brass astrolabe structural bulkhead collars
  for (const cz of [-1.02 * lengthScale, 0.96 * lengthScale]) {
    addOutlinedPart(
      core,
      new TorusGeometry(0.58, 0.048, 8, 8),
      p.goldTrim,
      [0, 0, cz],
      [0, 0, Math.PI / 8],
      p.brassEdge,
      20,
    );
  }

  // Stepped dorsal observatory command bridge & jade-platinum visor slits
  addOutlinedPart(
    core,
    createOctagonalHullGeometry(0.32, 0.18, 0.78, 0.38, 0.03),
    p.darkFrame,
    [0, 0.56, 0.42 * lengthScale],
    [0, 0, 0],
    p.hullEdge,
    24,
  );
  addOutlinedPart(
    core,
    new BoxGeometry(0.46, 0.08, 0.16),
    p.bridgeGlow,
    [0, 0.62, 0.8 * lengthScale],
    [0.24, 0, 0],
    p.jadeEdge,
  );

  // Forward precision observation sensor needle + astrolabe focusing rings
  const needleBaseZ = 1.92 * lengthScale;
  addOutlinedPart(
    core,
    new CylinderGeometry(0.025, 0.095, 1.15, 8, 1),
    p.ceramicArmor,
    [0, 0.02, needleBaseZ + 0.52],
    [Math.PI / 2, 0, 0],
    p.hullEdge,
  );
  addOutlinedPart(
    core,
    new TorusGeometry(0.18, 0.02, 6, 12),
    p.goldTrim,
    [0, 0.02, needleBaseZ + 0.34],
    [0, 0, 0],
    p.brassEdge,
  );
  addOutlinedPart(
    core,
    new TorusGeometry(0.11, 0.016, 6, 12),
    p.goldTrim,
    [0, 0.02, needleBaseZ + 0.72],
    [0, 0, 0],
    p.brassEdge,
  );
  const beacon = new Mesh(new CylinderGeometry(0.032, 0.032, 0.12, 8, 1), p.jadeGlow);
  beacon.rotation.x = Math.PI / 2;
  beacon.position.set(0, 0.02, needleBaseZ + 1.12);
  core.add(beacon);

  // Dorsal observation dome housing with brass ribs
  addOutlinedPart(
    core,
    new CylinderGeometry(0.32, 0.42, 0.16, 8, 1),
    p.darkFrame,
    [0, 0.52, -0.35 * lengthScale],
    [0, Math.PI / 8, 0],
    p.brassEdge,
  );
  addOutlinedPart(
    core,
    new CylinderGeometry(0.14, 0.3, 0.24, 8, 1),
    p.biodomeGlass,
    [0, 0.7, -0.35 * lengthScale],
    [0, Math.PI / 8, 0],
    p.jadeEdge,
  );

  return core;
};

/**
 * Generates triangular space truss beam segments along the Z axis (for Tier 2).
 */
const generateTriangularTrussSegments = (
  zStart: number,
  zEnd: number,
  bayCount: number,
  triRadius: number,
  xOffset = 0,
  yOffset = 0,
): Array<readonly [Vector3, Vector3]> => {
  const segments: Array<readonly [Vector3, Vector3]> = [];
  const angles = [Math.PI / 2, Math.PI / 2 + (Math.PI * 2) / 3, Math.PI / 2 + (Math.PI * 4) / 3];

  const ringPoints = (z: number): [Vector3, Vector3, Vector3] => [
    new Vector3(xOffset + Math.cos(angles[0]) * triRadius, yOffset + Math.sin(angles[0]) * triRadius, z),
    new Vector3(xOffset + Math.cos(angles[1]) * triRadius, yOffset + Math.sin(angles[1]) * triRadius, z),
    new Vector3(xOffset + Math.cos(angles[2]) * triRadius, yOffset + Math.sin(angles[2]) * triRadius, z),
  ];

  // 3 continuous longitudinal chords
  const startPts = ringPoints(zStart);
  const endPts = ringPoints(zEnd);
  for (let c = 0; c < 3; c += 1) {
    segments.push([startPts[c], endPts[c]]);
  }

  for (let b = 0; b <= bayCount; b += 1) {
    const t0 = b / bayCount;
    const z0 = zStart + (zEnd - zStart) * t0;
    const p0 = ringPoints(z0);

    // Triangular cross frame
    segments.push([p0[0], p0[1]], [p0[1], p0[2]], [p0[2], p0[0]]);

    if (b < bayCount) {
      const t1 = (b + 1) / bayCount;
      const z1 = zStart + (zEnd - zStart) * t1;
      const p1 = ringPoints(z1);
      // Alternating diagonal triangulation bracing
      for (let c = 0; c < 3; c += 1) {
        const next = (c + 1) % 3;
        if (b % 2 === 0) {
          segments.push([p0[c], p1[next]]);
        } else {
          segments.push([p0[next], p1[c]]);
        }
      }
    }
  }

  return segments;
};

/**
 * [Tier 1] 기초 개척선 tell-us
 */
const buildTier1Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();
  root.add(buildPioneerCommandCore(p, 1.0));

  // Rear LatheGeometry bell nozzle + ion plume
  addThrusterNozzle(root, p, [0, 0, -1.46], 1.08);

  // 4 foldable lateral radiator wings (articulated gently between anchor & cruise)
  const wingPivots: Array<{ pivot: Group; baseAngle: number; side: number }> = [];
  const wingSpecs: ReadonlyArray<[number, number, number]> = [
    [1, 1, 0.62],
    [1, -1, -0.62],
    [-1, 1, Math.PI - 0.62],
    [-1, -1, Math.PI + 0.62],
  ];

  for (const [sx, sy, angle] of wingSpecs) {
    const pivot = new Group();
    pivot.position.set(sx * 0.56, sy * 0.28, -0.32);
    pivot.rotation.z = angle;

    // Brass hinge actuator
    addOutlinedPart(
      pivot,
      new CylinderGeometry(0.065, 0.065, 0.36, 8, 1),
      p.goldTrim,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
      p.brassEdge,
    );

    // Primary graphite-titanium radiator blade + platinum reflective thermal strip
    addOutlinedPart(
      pivot,
      new BoxGeometry(1.18, 0.045, 0.92),
      p.darkFrame,
      [0.64, 0, -0.05],
      [0, 0, 0],
      p.brassEdge,
    );
    addOutlinedPart(
      pivot,
      new BoxGeometry(0.96, 0.055, 0.22),
      p.platinumTrim,
      [0.64, 0, 0.18],
      [0, 0, 0],
      p.hullEdge,
    );
    addOutlinedPart(
      pivot,
      new BoxGeometry(0.96, 0.055, 0.22),
      p.secondaryArmor,
      [0.64, 0, -0.26],
      [0, 0, 0],
      p.jadeEdge,
    );

    root.add(pivot);
    wingPivots.push({ pivot, baseAngle: angle, side: sx * sy });
  }

  // Lv.2: 외벽 아스트롤라베 안테나 & 관측 접시 배열
  const lv2 = new Group();
  for (const side of [-1, 1] as const) {
    addOutlinedPart(
      lv2,
      new CylinderGeometry(0.025, 0.045, 0.9, 6, 1),
      p.goldTrim,
      [side * 0.44, 0.46, 0.95],
      [0, 0, side * -0.4],
      p.brassEdge,
    );
    addOutlinedPart(
      lv2,
      new CylinderGeometry(0.24, 0.06, 0.12, 8, 1),
      p.platinumTrim,
      [side * 0.62, 0.84, 0.98],
      [0.36, 0, side * -0.4],
      p.jadeEdge,
    );
  }
  addOutlinedPart(lv2, new BoxGeometry(0.08, 0.54, 0.24), p.darkFrame, [0, -0.62, 1.05], [0, 0, 0], p.jadeEdge);

  // Lv.5: 측면 가압 연료 탱크 + 황동 클램프
  const lv5 = new Group();
  for (const side of [-1, 1] as const) {
    addOutlinedPart(
      lv5,
      new CylinderGeometry(0.2, 0.2, 1.48, 10, 1),
      p.ceramicArmor,
      [side * 0.86, -0.04, -0.18],
      [Math.PI / 2, 0, 0],
      p.hullEdge,
    );
    for (const bz of [-0.56, 0.22]) {
      addOutlinedPart(
        lv5,
        new TorusGeometry(0.22, 0.032, 6, 10),
        p.goldTrim,
        [side * 0.86, -0.04, bz],
        [0, 0, 0],
        p.brassEdge,
      );
    }
  }

  // Lv.10: 하부 모듈러 화물 포드 & 보조 열방출 핀
  const lv10 = new Group();
  addOutlinedPart(lv10, new BoxGeometry(0.92, 0.26, 1.32), p.darkFrame, [0, -0.66, -0.12], [0, 0, 0], p.hullEdge);
  const podGeo = createOctagonalHullGeometry(0.18, 0.14, 0.56, 0.35, 0.02);
  const pods = new InstancedMesh(podGeo, p.secondaryArmor, 4);
  const dummy = new Object3D();
  let idx = 0;
  for (const sx of [-0.3, 0.3]) {
    for (const sz of [-0.46, 0.24]) {
      dummy.position.set(sx, -0.88, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pods.setMatrixAt(idx++, dummy.matrix);
    }
  }
  pods.instanceMatrix.needsUpdate = true;
  lv10.add(pods);

  root.add(lv2, lv5, lv10);

  return {
    tier: 1,
    root,
    visualRadius: 2.35,
    cameraTargetOffset: [0, 0.08, 0.2],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      // Gently fold radiator wings tighter during high-speed cruise, fan wider at anchor
      const foldDelta = ctx.isAnchored ? 0.16 : -0.08 + Math.sin(ctx.timeSeconds * 0.9) * 0.025;
      for (const w of wingPivots) {
        w.pivot.rotation.z = w.baseAngle + w.side * foldDelta;
      }
    },
  };
};

/**
 * [Tier 2] 트러스 증축 개척선
 */
const buildTier2Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // Forward command prow evolved from Tier 1
  const prow = buildPioneerCommandCore(p, 0.92);
  prow.position.set(0, 0, 1.52);
  root.add(prow);

  // Central + lateral triangular space truss skeleton (batched in ONE InstancedMesh!)
  const trussSegments: Array<readonly [Vector3, Vector3]> = [
    ...generateTriangularTrussSegments(0.45, -2.55, 6, 0.58, 0, 0),
    ...generateTriangularTrussSegments(0.1, -1.95, 4, 0.32, 1.38, -0.06),
    ...generateTriangularTrussSegments(0.1, -1.95, 4, 0.32, -1.38, -0.06),
  ];
  // Cross-boom connectors joining central spine to port/starboard truss booms
  for (const bz of [-1.8, -0.85, 0.05]) {
    for (const side of [-1, 1] as const) {
      trussSegments.push(
        [new Vector3(side * 0.5, 0.24, bz), new Vector3(side * 1.18, 0.18, bz)],
        [new Vector3(side * 0.5, -0.28, bz), new Vector3(side * 1.18, -0.22, bz)],
        [new Vector3(side * 0.5, 0.24, bz), new Vector3(side * 1.18, -0.22, bz)],
      );
    }
  }
  const trussMesh = createStrutInstancedMesh(trussSegments, 0.036, p.goldTrim, 6);
  root.add(trussMesh);

  // 6 cylindrical fuel & resource containment tanks (InstancedMesh) + brass retaining collars
  const tankGeo = new CylinderGeometry(0.24, 0.24, 1.48, 12, 1);
  tankGeo.rotateX(Math.PI / 2);
  const tanks = new InstancedMesh(tankGeo, p.ceramicArmor, 6);

  const strapGeo = new TorusGeometry(0.26, 0.028, 6, 12);
  const straps = new InstancedMesh(strapGeo, p.goldTrim, 12);

  const dummy = new Object3D();
  const tankPositions: ReadonlyArray<[number, number, number]> = [
    [-0.95, 0.26, -0.35],
    [0.95, 0.26, -0.35],
    [-0.95, -0.34, -0.35],
    [0.95, -0.34, -0.35],
    [-0.95, -0.04, -1.78],
    [0.95, -0.04, -1.78],
  ];
  tankPositions.forEach(([tx, ty, tz], i) => {
    dummy.position.set(tx, ty, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tanks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, ty, tz - 0.42);
    dummy.updateMatrix();
    straps.setMatrixAt(i * 2, dummy.matrix);

    dummy.position.set(tx, ty, tz + 0.42);
    dummy.updateMatrix();
    straps.setMatrixAt(i * 2 + 1, dummy.matrix);
  });
  tanks.instanceMatrix.needsUpdate = true;
  straps.instanceMatrix.needsUpdate = true;
  root.add(tanks, straps);

  // Aft radiator panel array (InstancedMesh) extending radially from engineering collar
  addOutlinedPart(
    root,
    new CylinderGeometry(0.68, 0.74, 0.48, 8, 1),
    p.primaryHull,
    [0, 0, -2.62],
    [Math.PI / 2, 0, Math.PI / 8],
    p.brassEdge,
  );

  const finGeo = new BoxGeometry(1.45, 0.04, 1.25);
  const finCount = 6;
  const radiators = new InstancedMesh(finGeo, p.darkFrame, finCount);
  const finAccentGeo = new BoxGeometry(1.1, 0.055, 0.24);
  const radiatorAccents = new InstancedMesh(finAccentGeo, p.platinumTrim, finCount);

  for (let i = 0; i < finCount; i += 1) {
    const a = (i / finCount) * Math.PI * 2 + Math.PI / 6;
    dummy.position.set(Math.cos(a) * 1.48, Math.sin(a) * 1.48, -2.15);
    dummy.rotation.set(0, 0, a);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    radiators.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(a) * 1.52, Math.sin(a) * 1.52, -2.15);
    dummy.updateMatrix();
    radiatorAccents.setMatrixAt(i, dummy.matrix);
  }
  radiators.instanceMatrix.needsUpdate = true;
  radiatorAccents.instanceMatrix.needsUpdate = true;
  root.add(radiators, radiatorAccents);

  // Triple LatheGeometry bell nozzles
  addThrusterNozzle(root, p, [0, 0.24, -2.96], 1.08);
  addThrusterNozzle(root, p, [-0.48, -0.22, -2.92], 0.88);
  addThrusterNozzle(root, p, [0.48, -0.22, -2.92], 0.88);

  // Lv.2: 좌우 중형 화물 컨테이너 모듈 (InstancedMesh)
  const lv2 = new Group();
  const containerGeo = createOctagonalHullGeometry(0.28, 0.22, 0.86, 0.3, 0.03);
  const containers = new InstancedMesh(containerGeo, p.secondaryArmor, 4);
  const cCoords: ReadonlyArray<[number, number, number]> = [
    [-1.78, -0.22, -0.35],
    [1.78, -0.22, -0.35],
    [-1.78, -0.22, -1.42],
    [1.78, -0.22, -1.42],
  ];
  cCoords.forEach(([cx, cy, cz], i) => {
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    containers.setMatrixAt(i, dummy.matrix);
  });
  containers.instanceMatrix.needsUpdate = true;
  lv2.add(containers);

  // Lv.5: 드론 사출 거치 암 (port & starboard articulated gantries)
  const lv5 = new Group();
  for (const side of [-1, 1] as const) {
    addOutlinedPart(
      lv5,
      new BoxGeometry(0.22, 0.18, 1.55),
      p.primaryHull,
      [side * 1.88, 0.34, 0.86],
      [0, side * -0.14, 0],
      p.jadeEdge,
    );
    addOutlinedPart(
      lv5,
      new BoxGeometry(0.46, 0.14, 0.34),
      p.goldTrim,
      [side * 2.02, 0.34, 1.66],
      [0, 0, 0],
      p.brassEdge,
    );
    addOutlinedPart(
      lv5,
      new BoxGeometry(0.18, 0.1, 0.26),
      p.jadeGlow,
      [side * 2.02, 0.46, 1.66],
      [0, 0, 0],
      p.jadeEdge,
    );
  }

  // Lv.10: 광폭 보조 방열판 & 외곽 황동 안정 링
  const lv10 = new Group();
  addOutlinedPart(
    lv10,
    new TorusGeometry(1.78, 0.06, 6, 12),
    p.goldTrim,
    [0, 0, -1.08],
    [0, 0, 0],
    p.brassEdge,
  );
  const extFinGeo = new BoxGeometry(1.42, 0.04, 1.55);
  const extFins = new InstancedMesh(extFinGeo, p.secondaryArmor, 4);
  const extSpecs: ReadonlyArray<[number, number, number]> = [
    [-2.42, 0.62, -1.08],
    [2.42, 0.62, -1.08],
    [-2.42, -0.62, -1.08],
    [2.42, -0.62, -1.08],
  ];
  extSpecs.forEach(([fx, fy, fz], i) => {
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(0, 0, Math.sign(fx) * Math.sign(fy) * 0.42);
    dummy.updateMatrix();
    extFins.setMatrixAt(i, dummy.matrix);
  });
  extFins.instanceMatrix.needsUpdate = true;
  lv10.add(extFins);

  root.add(lv2, lv5, lv10);

  return {
    tier: 2,
    root,
    visualRadius: 3.45,
    cameraTargetOffset: [0, 0.05, -0.25],
    autoParts: [lv2, lv5, lv10],
  };
};

type EscortSlot = {
  basePos: Vector3;
  scale: number;
  phase: number;
  minAutoTier: number;
};

/**
 * [Tier 3] 다중 결속 개척 선단
 * Central heavy flagship + 6~10 instanced escort mining/cargo vessels in 3D formation
 * linked by brushed brass magnetic tether beams.
 */
const buildTier3Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // Upgraded central flagship
  const flagship = buildPioneerCommandCore(p, 1.24);
  flagship.scale.setScalar(1.16);
  root.add(flagship);

  // Heavy cruciform brass docking gantry + astrolabe alignment ring on flagship
  addOutlinedPart(root, new BoxGeometry(2.6, 0.18, 0.34), p.goldTrim, [0, 0, -0.08], [0, 0, 0], p.brassEdge);
  addOutlinedPart(root, new BoxGeometry(0.18, 2.3, 0.34), p.goldTrim, [0, 0, -0.08], [0, 0, 0], p.brassEdge);
  addOutlinedPart(root, new TorusGeometry(1.36, 0.065, 8, 16), p.goldTrim, [0, 0, -0.08], [0, 0, 0], p.brassEdge);
  addThrusterNozzle(root, p, [0, 0.18, -1.96], 1.18);
  addThrusterNozzle(root, p, [-0.46, -0.22, -1.9], 0.9);
  addThrusterNozzle(root, p, [0.46, -0.22, -1.9], 0.9);

  // 10 formation escort slots (6 always visible, +2 at Lv.2, +2 at Lv.5)
  const escortSlots: readonly EscortSlot[] = [
    // Base 6-ship 3D echelon
    { basePos: new Vector3(-2.15, 0.35, -0.15), scale: 1.0, phase: 0.0, minAutoTier: 0 },
    { basePos: new Vector3(2.15, 0.35, -0.15), scale: 1.0, phase: 1.1, minAutoTier: 0 },
    { basePos: new Vector3(-1.45, -1.18, -0.58), scale: 0.92, phase: 2.2, minAutoTier: 0 },
    { basePos: new Vector3(1.45, -1.18, -0.58), scale: 0.92, phase: 3.3, minAutoTier: 0 },
    { basePos: new Vector3(-1.18, 1.38, -0.78), scale: 0.88, phase: 4.4, minAutoTier: 0 },
    { basePos: new Vector3(1.18, 1.38, -0.78), scale: 0.88, phase: 5.5, minAutoTier: 0 },
    // Lv.2 (+2 outer flank corvettes -> 8 ships)
    { basePos: new Vector3(-3.05, -0.24, -0.92), scale: 0.94, phase: 1.8, minAutoTier: 1 },
    { basePos: new Vector3(3.05, -0.24, -0.92), scale: 0.94, phase: 4.9, minAutoTier: 1 },
    // Lv.5 (+2 dorsal/ventral heavy cargo haulers -> 10 ships)
    { basePos: new Vector3(0.0, 2.08, -0.45), scale: 1.06, phase: 2.8, minAutoTier: 2 },
    { basePos: new Vector3(0.0, -2.02, -0.45), scale: 1.06, phase: 5.9, minAutoTier: 2 },
  ];

  // Shared InstancedMesh layers for all 10 escort vessels (hull + brass ring + jade engine + magnetic tether)
  const escortHullGeo = createOctagonalHullGeometry(0.28, 0.22, 1.32, 0.35, 0.03);
  const escortRingGeo = new TorusGeometry(0.32, 0.032, 6, 8);
  const escortEngineGeo = new CylinderGeometry(0.11, 0.025, 0.56, 8, 1, true);
  escortEngineGeo.rotateX(Math.PI / 2);
  const tetherGeo = new CylinderGeometry(0.024, 0.024, 1.0, 6, 1);

  const escortHulls = new InstancedMesh(escortHullGeo, p.secondaryArmor, escortSlots.length);
  const escortRings = new InstancedMesh(escortRingGeo, p.goldTrim, escortSlots.length);
  const escortEngines = new InstancedMesh(escortEngineGeo, p.flameMaterial, escortSlots.length);
  const escortTethers = new InstancedMesh(tetherGeo, p.goldTrim, escortSlots.length);

  root.add(escortHulls, escortRings, escortEngines, escortTethers);

  // Auto-expansion visibility sentinels (Lv.2 & Lv.5 unlock escort count + beacon pylons)
  const lv2 = new Group();
  for (const side of [-1, 1] as const) {
    addOutlinedPart(lv2, new BoxGeometry(0.26, 0.22, 0.42), p.goldTrim, [side * 1.48, 0, -0.08], [0, 0, 0], p.brassEdge);
    addOutlinedPart(lv2, new BoxGeometry(0.1, 0.1, 0.22), p.jadeGlow, [side * 1.62, 0, 0.05], [0, 0, 0], p.jadeEdge);
  }

  const lv5 = new Group();
  for (const vy of [-1, 1] as const) {
    addOutlinedPart(lv5, new BoxGeometry(0.24, 0.26, 0.42), p.goldTrim, [0, vy * 1.32, -0.08], [0, 0, 0], p.brassEdge);
    addOutlinedPart(lv5, new BoxGeometry(0.1, 0.1, 0.22), p.platinumGlow, [0, vy * 1.45, 0.05], [0, 0, 0], p.platinumEdge);
  }

  // Lv.10: 외곽 황동 예비 가속 링 브라켓 (Epoch II 예고)
  const lv10 = new Group();
  for (let i = 0; i < 4; i += 1) {
    const startAng = (i * Math.PI) / 2 + Math.PI / 8;
    addOutlinedPart(
      lv10,
      new TorusGeometry(3.25, 0.085, 6, 10, Math.PI / 4),
      p.goldTrim,
      [0, 0, -0.42],
      [0, 0, startAng],
      p.brassEdge,
    );
    const strutAng = (i * Math.PI) / 2 + Math.PI / 4;
    addOutlinedPart(
      lv10,
      new BoxGeometry(0.18, 1.05, 0.22),
      p.primaryHull,
      [Math.cos(strutAng) * 2.68, Math.sin(strutAng) * 2.68, -0.42],
      [0, 0, strutAng - Math.PI / 2],
      p.jadeEdge,
    );
  }

  root.add(lv2, lv5, lv10);

  // Reusable math objects for zero-GC formation animation
  const mat = new Matrix4();
  const pos = new Vector3();
  const anchor = new Vector3(0, 0, -0.08);
  const dir = new Vector3();
  const mid = new Vector3();
  const up = new Vector3(0, 1, 0);
  const quat = new Quaternion();
  const zeroQuat = new Quaternion();
  const scl = new Vector3();
  const zeroScl = new Vector3(0, 0, 0);

  const updateEscortFormation = (t: number): void => {
    const currentAutoTier = lv5.visible ? 2 : lv2.visible ? 1 : 0;
    for (let i = 0; i < escortSlots.length; i += 1) {
      const slot = escortSlots[i];
      if (slot.minAutoTier > currentAutoTier) {
        mat.compose(anchor, zeroQuat, zeroScl);
        escortHulls.setMatrixAt(i, mat);
        escortRings.setMatrixAt(i, mat);
        escortEngines.setMatrixAt(i, mat);
        escortTethers.setMatrixAt(i, mat);
        continue;
      }

      const bobY = Math.sin(t * 1.15 + slot.phase) * 0.09;
      const bobZ = Math.cos(t * 0.85 + slot.phase) * 0.07;
      pos.set(slot.basePos.x, slot.basePos.y + bobY, slot.basePos.z + bobZ);

      scl.setScalar(slot.scale);
      mat.compose(pos, zeroQuat, scl);
      escortHulls.setMatrixAt(i, mat);

      // Brass magnetic collar ring around each escort
      escortRings.setMatrixAt(i, mat);

      // Exhaust plume behind each escort
      pos.z -= 0.92 * slot.scale;
      mat.compose(pos, zeroQuat, scl);
      escortEngines.setMatrixAt(i, mat);
      pos.z += 0.92 * slot.scale;

      // Brushed brass magnetic tether beam connecting flagship hub -> escort
      dir.subVectors(pos, anchor);
      const len = dir.length();
      mid.addVectors(pos, anchor).multiplyScalar(0.5);
      dir.divideScalar(len);
      quat.setFromUnitVectors(up, dir);
      scl.set(1, len, 1);
      mat.compose(mid, quat, scl);
      escortTethers.setMatrixAt(i, mat);
    }
    escortHulls.instanceMatrix.needsUpdate = true;
    escortRings.instanceMatrix.needsUpdate = true;
    escortEngines.instanceMatrix.needsUpdate = true;
    escortTethers.instanceMatrix.needsUpdate = true;
  };

  updateEscortFormation(0);

  return {
    tier: 3,
    root,
    visualRadius: 4.25,
    cameraTargetOffset: [0, 0, -0.25],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      updateEscortFormation(ctx.timeSeconds);
    },
  };
};

/**
 * EPOCH I — Pioneer Hull Factory (Tiers 1~3)
 */
export const buildPioneerTier = (tier: 1 | 2 | 3, p: HullPalette): HullStageNode => {
  if (tier === 1) return buildTier1Hull(p);
  if (tier === 2) return buildTier2Hull(p);
  return buildTier3Hull(p);
};
