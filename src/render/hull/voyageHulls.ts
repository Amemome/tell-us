import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  Shape,
  TorusGeometry,
} from 'three';
import { buildAcceleratorRing } from './acceleratorRing';
import { buildEnergyCondenser } from './energyCondenser';
import {
  addOutlinedPart,
  addThrusterNozzle,
  createOctagonalHullGeometry,
  createRingInstancedParts,
  createWedgeHullGeometry,
  type HullPalette,
  type HullStageNode,
} from './hullBuilders';

/**
 * Creates a swept trapezoidal armor cowling shell (used for Tier 6 separated 3-layer outer armor).
 */
const createArmorCowlingGeometry = (length: number, width: number, thickness: number): ExtrudeGeometry => {
  const hw = width * 0.5;
  const shape = new Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw * 0.68, thickness);
  shape.lineTo(hw * 0.68, thickness);
  shape.lineTo(hw, 0);
  shape.lineTo(hw * 0.78, -thickness * 0.35);
  shape.lineTo(-hw * 0.78, -thickness * 0.35);
  shape.closePath();

  const geo = new ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
};

/**
 * [Tier 4] 가속 링 순양함 (Sleek wedge cruiser + gyro-gimbal dual brushed brass accelerator rings + photon pulse core)
 */
const buildTier4Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // Sleek chamfered wedge-shaped armored hull (ExtrudeGeometry)
  addOutlinedPart(
    root,
    createWedgeHullGeometry(1.12, 0.24, 5.2, 0.72, 0.09),
    p.primaryHull,
    [0, 0, 0.35],
    [0, 0, 0],
    p.hullEdge,
    24,
  );
  // Layered dorsal ceramic-steel wedge carapace
  addOutlinedPart(
    root,
    createWedgeHullGeometry(0.76, 0.16, 3.85, 0.36, 0.06),
    p.secondaryArmor,
    [0, 0.44, 0.3],
    [0, 0, 0],
    p.brassEdge,
    24,
  );
  // Command citadel & jade-platinum bridge visor
  addOutlinedPart(
    root,
    createOctagonalHullGeometry(0.38, 0.2, 0.96, 0.36, 0.03),
    p.darkFrame,
    [0, 0.76, 0.95],
    [0, 0, 0],
    p.jadeEdge,
  );
  addOutlinedPart(
    root,
    new BoxGeometry(0.56, 0.1, 0.22),
    p.bridgeGlow,
    [0, 0.82, 1.44],
    [0.2, 0, 0],
    p.platinumEdge,
  );
  // Ventral armored keel ridge
  addOutlinedPart(
    root,
    createWedgeHullGeometry(0.56, 0.12, 3.4, 0.32, 0.05),
    p.darkFrame,
    [0, -0.44, 0.2],
    [0, 0, 0],
    p.hullEdge,
  );

  // Port & starboard brass trim sponsons
  for (const side of [-1, 1] as const) {
    addOutlinedPart(
      root,
      new BoxGeometry(0.28, 0.22, 2.35),
      p.goldTrim,
      [side * 1.18, 0.02, -0.42],
      [0, side * -0.14, 0],
      p.brassEdge,
    );
  }

  // Triple LatheGeometry fusion bell nozzles
  addThrusterNozzle(root, p, [0, 0.16, -2.42], 1.18);
  addThrusterNozzle(root, p, [-0.66, -0.16, -2.35], 0.94);
  addThrusterNozzle(root, p, [0.66, -0.16, -2.35], 0.94);

  // DUAL BRUSHED BRASS GYRO-GIMBAL PARTICLE ACCELERATOR RINGS piercing central waist
  const gimbalOuter = new Group();
  gimbalOuter.position.set(0, 0, -0.15);
  const outerRing = buildAcceleratorRing(p, {
    radius: 2.42,
    tubeRadius: 0.13,
    sides: 28,
    coilCount: 12,
    strutCount: 4,
    style: 'voyage',
    spinSpeed: 0.42,
    includePhotonPulses: true,
  });
  gimbalOuter.add(outerRing.group);

  // Inner counter-rotating brushed brass gyro ring + circulating photon pulse core
  const gimbalInner = new Group();
  gimbalInner.position.set(0, 0, -0.15);
  const innerRing = buildAcceleratorRing(p, {
    radius: 1.92,
    tubeRadius: 0.095,
    sides: 24,
    coilCount: 10,
    strutCount: 0,
    style: 'voyage',
    spinSpeed: -0.68,
    includePhotonPulses: true,
  });
  gimbalInner.add(innerRing.group);

  // Central photon pulse aperture ring glow inside the waist channel
  const pulseAperture = new Mesh(
    new TorusGeometry(1.52, 0.055, 8, 32),
    p.voyageBeamMaterial,
  );
  pulseAperture.position.set(0, 0, -0.15);

  root.add(gimbalOuter, gimbalInner, pulseAperture);

  // Lv.2: 링 외주 초전도 자석 코일 증설 (InstancedMesh)
  const lv2 = new Group();
  const extraCoils = createRingInstancedParts(
    new BoxGeometry(0.42, 0.24, 0.36),
    p.goldTrim,
    12,
    2.78,
    { plane: 'xy', offsetAxis: -0.15 },
  );
  lv2.add(extraCoils);

  // Lv.5: 전방 측면 센서 날개 어레이
  const lv5 = new Group();
  for (const side of [-1, 1] as const) {
    addOutlinedPart(
      lv5,
      new BoxGeometry(1.15, 0.07, 0.56),
      p.ceramicArmor,
      [side * 1.48, 0.24, 1.55],
      [0, side * -0.28, side * 0.12],
      p.brassEdge,
    );
    addOutlinedPart(
      lv5,
      new CylinderGeometry(0.032, 0.048, 1.1, 8, 1),
      p.jadeGlow,
      [side * 1.98, 0.32, 1.92],
      [Math.PI / 2, 0, 0],
      p.jadeEdge,
    );
  }

  // Lv.10: 하부 중장갑 드론 베이
  const lv10 = new Group();
  addOutlinedPart(lv10, new BoxGeometry(1.26, 0.46, 2.0), p.primaryHull, [0, -0.84, 0.52], [0, 0, 0], p.brassEdge);
  for (const side of [-1, 1] as const) {
    addOutlinedPart(lv10, new BoxGeometry(0.24, 0.12, 1.6), p.jadeGlow, [side * 0.42, -0.98, 0.66], [0, 0, 0], p.jadeEdge);
  }

  root.add(lv2, lv5, lv10);

  return {
    tier: 4,
    root,
    visualRadius: 3.9,
    cameraTargetOffset: [0, 0.05, 0.15],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      outerRing.update(t);
      innerRing.update(t);
      // Smooth gyro-gimbal precession around the hull waist
      gimbalOuter.rotation.x = 0.2 + Math.sin(t * 0.45) * 0.12;
      gimbalInner.rotation.x = -0.24 + Math.cos(t * 0.62) * 0.18;
      gimbalInner.rotation.y = Math.sin(t * 0.38) * 0.16;
      pulseAperture.rotation.z = t * 1.2;
      lv2.rotation.x = gimbalOuter.rotation.x;
    },
  };
};

/**
 * [Tier 5] 척추형 거대 요새함 (Central keel spine + cruciform heavy hangar blocks + dense radiator fins + twin rings)
 */
const buildTier5Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // Massive central articulated keel spine
  addOutlinedPart(
    root,
    createOctagonalHullGeometry(0.68, 0.68, 6.6, 0.3, 0.07),
    p.primaryHull,
    [0, 0, 0],
    [0, 0, 0],
    p.hullEdge,
    24,
  );
  // Armored bow prow ram + jade command bridge slits
  addOutlinedPart(
    root,
    createWedgeHullGeometry(0.84, 0.24, 1.65, 0.96, 0.07),
    p.secondaryArmor,
    [0, 0.04, 3.88],
    [0, 0, 0],
    p.brassEdge,
  );
  addOutlinedPart(root, new BoxGeometry(0.72, 0.12, 0.22), p.bridgeGlow, [0, 0.34, 4.42], [0.16, 0, 0], p.jadeEdge);

  // Brass spinal ribs along the keel (InstancedMesh)
  const ribGeo = new TorusGeometry(0.86, 0.055, 6, 8);
  const ribCount = 9;
  const spineRibs = new InstancedMesh(ribGeo, p.goldTrim, ribCount);
  const dummy = new Object3D();
  for (let i = 0; i < ribCount; i += 1) {
    const z = -2.6 + (i / (ribCount - 1)) * 5.2;
    dummy.position.set(0, 0, z);
    dummy.rotation.set(0, 0, Math.PI / 8);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    spineRibs.setMatrixAt(i, dummy.matrix);
  }
  spineRibs.instanceMatrix.needsUpdate = true;
  root.add(spineRibs);

  // CRUCIFORM (+X, -X, +Y, -Y) HEAVY ARMORED HANGAR BLOCKS tightly packed along the keel (InstancedMesh)
  const hangarRows = 5;
  const hangarCount = hangarRows * 4;
  const hangarGeo = createOctagonalHullGeometry(0.56, 0.34, 0.86, 0.28, 0.04);
  const hangars = new InstancedMesh(hangarGeo, p.secondaryArmor, hangarCount);
  const bayLightGeo = new BoxGeometry(0.72, 0.08, 0.56);
  const bayLights = new InstancedMesh(bayLightGeo, p.jadeGlow, hangarCount);

  let hIdx = 0;
  for (let r = 0; r < hangarRows; r += 1) {
    const z = -2.1 + r * 1.08;
    const dirs: ReadonlyArray<[number, number, number]> = [
      [1.14, 0, 0],
      [-1.14, 0, 0],
      [0, 1.06, Math.PI / 2],
      [0, -1.06, Math.PI / 2],
    ];
    for (const [hx, hy, rotZ] of dirs) {
      dummy.position.set(hx, hy, z);
      dummy.rotation.set(0, 0, rotZ);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hangars.setMatrixAt(hIdx, dummy.matrix);

      // Recessed jade docking bay slit facing outward
      const outX = hx + Math.sign(hx) * 0.42;
      const outY = hy + Math.sign(hy) * 0.42;
      dummy.position.set(outX, outY, z);
      dummy.rotation.set(0, 0, rotZ + Math.PI / 2);
      dummy.updateMatrix();
      bayLights.setMatrixAt(hIdx, dummy.matrix);
      hIdx += 1;
    }
  }
  hangars.instanceMatrix.needsUpdate = true;
  bayLights.instanceMatrix.needsUpdate = true;
  root.add(hangars, bayLights);

  // DENSE ARRAYS OF LARGE RADIATOR FINS tucked into the 4 diagonal quadrants (InstancedMesh)
  const finRows = 6;
  const finCount = finRows * 4;
  const finGeo = new BoxGeometry(1.42, 0.045, 0.62);
  const fins = new InstancedMesh(finGeo, p.darkFrame, finCount);
  const finEdgeGeo = new BoxGeometry(1.22, 0.055, 0.12);
  const finAccents = new InstancedMesh(finEdgeGeo, p.goldTrim, finCount);

  let fIdx = 0;
  const diagAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  for (let r = 0; r < finRows; r += 1) {
    const z = -2.3 + r * 0.94;
    for (const a of diagAngles) {
      dummy.position.set(Math.cos(a) * 1.48, Math.sin(a) * 1.48, z);
      dummy.rotation.set(0, 0, a);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fins.setMatrixAt(fIdx, dummy.matrix);

      dummy.position.set(Math.cos(a) * 1.54, Math.sin(a) * 1.54, z);
      dummy.updateMatrix();
      finAccents.setMatrixAt(fIdx, dummy.matrix);
      fIdx += 1;
    }
  }
  fins.instanceMatrix.needsUpdate = true;
  finAccents.instanceMatrix.needsUpdate = true;
  root.add(fins, finAccents);

  // Quad heavy LatheGeometry bell thrusters
  for (const [tx, ty] of [[-0.82, 0.42], [0.82, 0.42], [-0.82, -0.42], [0.82, -0.42]] as const) {
    addThrusterNozzle(root, p, [tx, ty, -3.55], 1.18);
  }

  // Twin coaxial fore & aft brushed brass accelerator rings
  const ringFore = buildAcceleratorRing(p, {
    radius: 2.72,
    tubeRadius: 0.14,
    sides: 24,
    coilCount: 14,
    strutCount: 4,
    style: 'voyage',
    spinSpeed: 0.46,
    position: [0, 0, 1.55],
  });
  const ringAft = buildAcceleratorRing(p, {
    radius: 3.02,
    tubeRadius: 0.15,
    sides: 24,
    coilCount: 16,
    strutCount: 4,
    style: 'voyage',
    spinSpeed: -0.4,
    position: [0, 0, -1.65],
  });
  root.add(ringFore.group, ringAft.group);

  // Twin flank magnetic plasma energy condensers
  const condenserPort = buildEnergyCondenser(p, {
    radius: 0.9,
    gridPerFace: 3,
    style: 'magnetic',
    position: [-2.25, 0.42, -0.52],
    pulseSpeed: 2.5,
  });
  const condenserStarboard = buildEnergyCondenser(p, {
    radius: 0.9,
    gridPerFace: 3,
    style: 'magnetic',
    position: [2.25, 0.42, -0.52],
    pulseSpeed: 2.5,
  });
  root.add(condenserPort.group, condenserStarboard.group);

  // Lv.2: 갑판 정제 타워
  const lv2 = new Group();
  for (const tz of [-0.55, 0.55]) {
    addOutlinedPart(lv2, new CylinderGeometry(0.3, 0.4, 0.95, 8, 1), p.ceramicArmor, [0, 1.62, tz], [0, 0, 0], p.brassEdge);
    addOutlinedPart(lv2, new CylinderGeometry(0.14, 0.18, 0.42, 8, 1), p.amberGlow, [0, 2.24, tz], [0, 0, 0], p.brassEdge);
  }

  // Lv.5: 측면 중형 발전 블록
  const lv5 = new Group();
  for (const side of [-1, 1] as const) {
    addOutlinedPart(lv5, new BoxGeometry(0.66, 0.66, 2.05), p.primaryHull, [side * 2.15, -0.18, 0.35], [0, 0, 0], p.jadeEdge);
    addOutlinedPart(lv5, new BoxGeometry(0.16, 0.32, 1.6), p.jadeGlow, [side * 2.5, -0.18, 0.35], [0, 0, 0], p.jadeEdge);
  }

  // Lv.10: 상부 장거리 천문 관측 브릿지
  const lv10 = new Group();
  addOutlinedPart(lv10, new BoxGeometry(0.72, 0.92, 1.02), p.darkFrame, [0, 1.62, 2.55], [0, 0, 0], p.hullEdge);
  addOutlinedPart(lv10, new BoxGeometry(1.58, 0.28, 0.68), p.ceramicArmor, [0, 2.18, 2.65], [0, 0, 0], p.brassEdge);
  addOutlinedPart(lv10, new BoxGeometry(1.24, 0.12, 0.24), p.bridgeGlow, [0, 2.2, 2.94], [0, 0, 0], p.platinumEdge);

  root.add(lv2, lv5, lv10);

  return {
    tier: 5,
    root,
    visualRadius: 5.15,
    cameraTargetOffset: [0, 0.05, 0.05],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      ringFore.update(t);
      ringAft.update(t);
      condenserPort.update(t);
      condenserStarboard.update(t);
    },
  };
};

/**
 * [Tier 6] 선형 코어 드레드노트
 * Ultra-long magnetic rail accelerator barrel + 3-layer separated armor outer shells +
 * lateral energy-condensing frustum wings + triple intersecting brass rings.
 */
const buildTier6Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // 1. Central Ultra-Long Magnetic Rail Accelerator Barrel + Linear Plasma Core
  const plasmaCol = new Mesh(
    new CylinderGeometry(0.46, 0.46, 7.2, 12, 1),
    p.linearPlasmaMaterial,
  );
  plasmaCol.rotation.x = Math.PI / 2;
  plasmaCol.position.z = 0.25;
  root.add(plasmaCol);

  // Twin upper/lower heavy electromagnetic rail cannon barrels flanking the plasma core
  for (const sy of [-1, 1] as const) {
    addOutlinedPart(
      root,
      new BoxGeometry(0.44, 0.26, 7.6),
      p.primaryHull,
      [0, sy * 0.72, 0.35],
      [0, 0, 0],
      p.brassEdge,
    );
    addOutlinedPart(
      root,
      new BoxGeometry(0.16, 0.08, 7.45),
      p.goldTrim,
      [0, sy * 0.56, 0.38],
      [0, 0, 0],
      p.brassEdge,
    );
  }

  // 14 Instanced rail-capacitor containment rings marching along the magnetic rail barrel
  const capRingGeo = new TorusGeometry(0.84, 0.048, 6, 12);
  const capRings = new InstancedMesh(capRingGeo, p.goldTrim, 14);
  const dummy = new Object3D();
  for (let i = 0; i < 14; i += 1) {
    const z = -2.85 + (i / 13) * 6.4;
    dummy.position.set(0, 0, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    capRings.setMatrixAt(i, dummy.matrix);
  }
  capRings.instanceMatrix.needsUpdate = true;
  root.add(capRings);

  // 2. THREE-LAYERED SEPARATED ARMORED OUTER SHELLS floating around the rail core
  // 3 layers (inner / mid / outer) × 3 radial sectors = dramatic layered hard-SF dreadnought profile
  const shellLayers: ReadonlyArray<{
    radius: number;
    length: number;
    width: number;
    thickness: number;
    zOffset: number;
    mat: typeof p.primaryHull;
    edge: typeof p.hullEdge;
  }> = [
    { radius: 1.06, length: 5.2, width: 1.05, thickness: 0.18, zOffset: -0.25, mat: p.primaryHull, edge: p.jadeEdge },
    { radius: 1.44, length: 4.1, width: 1.32, thickness: 0.2, zOffset: -0.45, mat: p.secondaryArmor, edge: p.brassEdge },
    { radius: 1.84, length: 2.95, width: 1.54, thickness: 0.22, zOffset: -0.65, mat: p.ceramicArmor, edge: p.platinumEdge },
  ];

  const shellGroups: Group[] = [];
  for (let layerIdx = 0; layerIdx < shellLayers.length; layerIdx += 1) {
    const spec = shellLayers[layerIdx];
    const layerGroup = new Group();
    const cowlingGeo = createArmorCowlingGeometry(spec.length, spec.width, spec.thickness);
    for (let s = 0; s < 3; s += 1) {
      const a = (s / 3) * Math.PI * 2 + Math.PI / 6 + layerIdx * 0.08;
      const sector = new Group();
      sector.rotation.z = a;
      addOutlinedPart(
        sector,
        cowlingGeo,
        spec.mat,
        [0, spec.radius, spec.zOffset],
        [0, 0, 0],
        spec.edge,
        24,
      );
      layerGroup.add(sector);
    }
    root.add(layerGroup);
    shellGroups.push(layerGroup);
  }

  // Stern dreadnought armored thruster manifold + 6 LatheGeometry bell nozzles
  addOutlinedPart(
    root,
    new CylinderGeometry(1.16, 0.88, 1.25, 6, 1),
    p.darkFrame,
    [0, 0, -3.55],
    [Math.PI / 2, 0, 0],
    p.brassEdge,
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    addThrusterNozzle(root, p, [Math.cos(a) * 0.78, Math.sin(a) * 0.78, -4.25], 0.92);
  }

  // 3. LATERAL ENERGY-CONDENSING FRUSTUM WINGS (Port & Starboard swept wings + embedded frustum condensers)
  const condenserPort = buildEnergyCondenser(p, {
    radius: 0.98,
    gridPerFace: 3,
    style: 'magnetic',
    position: [-2.65, 0, -0.35],
    pulseSpeed: 2.9,
  });
  const condenserStarboard = buildEnergyCondenser(p, {
    radius: 0.98,
    gridPerFace: 3,
    style: 'magnetic',
    position: [2.65, 0, -0.35],
    pulseSpeed: 2.9,
  });
  for (const side of [-1, 1] as const) {
    // Swept frustum-wing frame cradling each lateral condenser
    addOutlinedPart(
      root,
      createWedgeHullGeometry(1.85, 0.65, 2.55, 0.16, 0.04),
      p.primaryHull,
      [side * 2.55, 0, -0.45],
      [0, 0, side * 0.12],
      p.brassEdge,
    );
    addOutlinedPart(
      root,
      new BoxGeometry(1.5, 0.08, 0.24),
      p.jadeGlow,
      [side * 2.45, 0.12, -0.35],
      [0, 0, side * 0.12],
      p.jadeEdge,
    );
  }
  root.add(condenserPort.group, condenserStarboard.group);

  // Triple intersecting brushed brass accelerator rings
  const ring1 = buildAcceleratorRing(p, {
    radius: 3.15,
    tubeRadius: 0.14,
    sides: 28,
    coilCount: 16,
    style: 'voyage',
    spinSpeed: 0.5,
    tilt: [0, 0, 0],
  });
  const ring2 = buildAcceleratorRing(p, {
    radius: 3.42,
    tubeRadius: 0.125,
    sides: 28,
    coilCount: 16,
    style: 'voyage',
    spinSpeed: -0.44,
    tilt: [0.82, 0.42, 0],
  });
  const ring3 = buildAcceleratorRing(p, {
    radius: 3.42,
    tubeRadius: 0.125,
    sides: 28,
    coilCount: 16,
    style: 'voyage',
    spinSpeed: 0.42,
    tilt: [-0.82, 0.42, 0],
  });
  root.add(ring1.group, ring2.group, ring3.group);

  const addPrismWingPair = (target: Group, angles: readonly number[]): void => {
    for (const a of angles) {
      const wingGroup = new Group();
      wingGroup.rotation.z = a;
      addOutlinedPart(
        wingGroup,
        new BoxGeometry(2.35, 0.1, 3.25),
        p.secondaryArmor,
        [2.78, 0, -0.45],
        [0, 0.14, 0],
        p.jadeEdge,
      );
      addOutlinedPart(
        wingGroup,
        new BoxGeometry(1.85, 0.055, 2.35),
        p.goldTrim,
        [2.95, 0.08, -0.45],
        [0, 0.14, 0],
        p.brassEdge,
      );
      target.add(wingGroup);
    }
  };

  // Lv.2: 프리즘 날개 2매
  const lv2 = new Group();
  addPrismWingPair(lv2, [0, Math.PI]);

  // Lv.5: 프리즘 날개 4매
  const lv5 = new Group();
  addPrismWingPair(lv5, [Math.PI / 3, (4 * Math.PI) / 3]);

  // Lv.10: 프리즘 날개 6매 + 전방 레일 가속 노드 (InstancedMesh)
  const lv10 = new Group();
  addPrismWingPair(lv10, [(2 * Math.PI) / 3, (5 * Math.PI) / 3]);
  const muzzleNodes = createRingInstancedParts(
    new CylinderGeometry(0.12, 0.22, 0.92, 6, 1),
    p.jadeGlow,
    6,
    1.35,
    { plane: 'xy', offsetAxis: 3.65, radialTilt: Math.PI / 2 },
  );
  lv10.add(muzzleNodes);

  root.add(lv2, lv5, lv10);

  return {
    tier: 6,
    root,
    visualRadius: 5.85,
    cameraTargetOffset: [0, 0, -0.15],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      ring1.update(t);
      ring2.update(t);
      ring3.update(t);
      condenserPort.update(t);
      condenserStarboard.update(t);
      // Subtle harmonic breathing of the 3 separated outer armor shells
      shellGroups[0].scale.setScalar(1 + Math.sin(t * 1.4) * 0.012);
      shellGroups[1].scale.setScalar(1 + Math.sin(t * 1.4 + 1.1) * 0.016);
      shellGroups[2].scale.setScalar(1 + Math.sin(t * 1.4 + 2.2) * 0.02);
    },
  };
};

/**
 * EPOCH II — Voyage Hull Factory (Tiers 4~6)
 */
export const buildVoyageTier = (tier: 4 | 5 | 6, p: HullPalette): HullStageNode => {
  if (tier === 4) return buildTier4Hull(p);
  if (tier === 5) return buildTier5Hull(p);
  return buildTier6Hull(p);
};
