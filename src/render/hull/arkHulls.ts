import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  Object3D,
  OctahedronGeometry,
  Quaternion,
  RingGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { buildAcceleratorRing } from './acceleratorRing';
import { buildEnergyCondenser } from './energyCondenser';
import {
  addOutlinedPart,
  addThrusterNozzle,
  createStrutInstancedMesh,
  type HullPalette,
  type HullStageNode,
} from './hullBuilders';
import { createCoronaMaterial } from './hullMaterials';

/**
 * Generates hexagonal axial zero-G docking hub truss segments along Z (for Tier 7).
 */
const buildZeroGHubTrussSegments = (
  zStart: number,
  zEnd: number,
  bays: number,
  radius: number,
): Array<readonly [Vector3, Vector3]> => {
  const segs: Array<readonly [Vector3, Vector3]> = [];
  const ringPts = (z: number): Vector3[] => {
    const pts: Vector3[] = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      pts.push(new Vector3(Math.cos(a) * radius, Math.sin(a) * radius, z));
    }
    return pts;
  };

  const pStart = ringPts(zStart);
  const pEnd = ringPts(zEnd);
  for (let i = 0; i < 6; i += 1) segs.push([pStart[i], pEnd[i]]);

  for (let b = 0; b <= bays; b += 1) {
    const z0 = zStart + ((zEnd - zStart) * b) / bays;
    const r0 = ringPts(z0);
    for (let i = 0; i < 6; i += 1) {
      segs.push([r0[i], r0[(i + 1) % 6]]);
    }
    if (b < bays) {
      const z1 = zStart + ((zEnd - zStart) * (b + 1)) / bays;
      const r1 = ringPts(z1);
      for (let i = 0; i < 6; i += 1) {
        const next = (i + 1) % 6;
        segs.push(b % 2 === 0 ? [r0[i], r1[next]] : [r0[next], r1[i]]);
      }
    }
  }
  return segs;
};

/**
 * Builds a megascale O'Neill Cylinder with:
 * - Interior Biosphere GLSL Shader drum (elevation biomes + night-side brass city grids + atmo rim)
 * - 3 wide skylight strips + 3 giant 45°-angled specular reflection mirror wings (6 total on pair)
 * - InstancedMesh exterior brass reinforcing ribs & 72 micro radiator/superstructure blocks
 */
const buildMegascaleONeillCylinder = (
  p: HullPalette,
  radius: number,
  length: number,
  includeMirrors = true,
): Group => {
  const cyl = new Group();
  const dummy = new Object3D();

  // 1. Interior Biosphere Shader Cylinder (visible through skylights)
  const innerBiosphere = new Mesh(
    new CylinderGeometry(radius * 0.87, radius * 0.87, length * 0.88, 28, 6),
    p.biosphereMaterial,
  );
  innerBiosphere.rotation.x = Math.PI / 2;
  cyl.add(innerBiosphere);

  // 2. Alternating 3 armored hull corridors + 3 skylight corridors with 45° giant reflection mirrors
  for (let i = 0; i < 3; i += 1) {
    const solidAngle = (i / 3) * Math.PI * 2;
    const windowAngle = solidAngle + Math.PI / 3;

    // Solid graphite-titanium hull strip + longitudinal brass spine
    const armorStrip = new Group();
    armorStrip.rotation.z = solidAngle;
    addOutlinedPart(
      armorStrip,
      new BoxGeometry(radius * 0.94, radius * 0.14, length * 0.92),
      p.primaryHull,
      [0, radius * 0.98, 0],
      [0, 0, 0],
      p.hullEdge,
    );
    addOutlinedPart(
      armorStrip,
      new BoxGeometry(radius * 0.14, radius * 0.22, length * 0.94),
      p.goldTrim,
      [0, radius * 1.03, 0],
      [0, 0, 0],
      p.brassEdge,
    );
    cyl.add(armorStrip);

    // Translucent skylight strip + giant 45° specular reflection mirror wing
    const skyStrip = new Group();
    skyStrip.rotation.z = windowAngle;
    addOutlinedPart(
      skyStrip,
      new BoxGeometry(radius * 0.82, 0.04, length * 0.86),
      p.biodomeGlass,
      [0, radius * 0.97, 0],
      [0, 0, 0],
      p.jadeEdge,
    );

    if (includeMirrors) {
      const mirrorPivot = new Group();
      mirrorPivot.position.set(0, radius * 1.06, -length * 0.45);
      mirrorPivot.rotation.x = -Math.PI / 4; // Exact 45° solar reflection mirror angle

      // Giant mirror blade (specular platinum surface)
      addOutlinedPart(
        mirrorPivot,
        new BoxGeometry(radius * 1.05, 0.04, length * 0.92),
        p.platinumTrim,
        [0, 0, length * 0.46],
        [0, 0, 0],
        p.brassEdge,
      );
      // Brushed brass perimeter ribs + structural backing frame on mirror wing
      for (const sx of [-radius * 0.48, 0, radius * 0.48]) {
        addOutlinedPart(
          mirrorPivot,
          new BoxGeometry(0.06, 0.08, length * 0.94),
          p.goldTrim,
          [sx, 0.035, length * 0.46],
          [0, 0, 0],
          p.brassEdge,
        );
      }
      skyStrip.add(mirrorPivot);
    }

    cyl.add(skyStrip);
  }

  // 3. InstancedMesh Exterior Brushed-Brass Reinforcing Ribs (8 circumferential rings)
  const ribRingCount = 8;
  const ribRingGeo = new TorusGeometry(radius * 1.05, 0.042, 6, 24);
  const ribRings = new InstancedMesh(ribRingGeo, p.goldTrim, ribRingCount);
  for (let r = 0; r < ribRingCount; r += 1) {
    const z = -length * 0.46 + (r / (ribRingCount - 1)) * length * 0.92;
    dummy.position.set(0, 0, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ribRings.setMatrixAt(r, dummy.matrix);
  }
  ribRings.instanceMatrix.needsUpdate = true;
  cyl.add(ribRings);

  // 4. InstancedMesh Micro Radiator Fins & Hull Superstructure Blocks along armor strips (72 instances)
  const rows = 12;
  const microCount = rows * 6;
  const microFinGeo = new BoxGeometry(0.06, 0.2, 0.24);
  const microFins = new InstancedMesh(microFinGeo, p.secondaryArmor, microCount);
  const microBeaconGeo = new BoxGeometry(0.05, 0.06, 0.08);
  const microBeacons = new InstancedMesh(microBeaconGeo, p.amberGlow, rows * 3);

  let mIdx = 0;
  let bIdx = 0;
  for (let i = 0; i < 3; i += 1) {
    const baseA = (i / 3) * Math.PI * 2;
    for (let r = 0; r < rows; r += 1) {
      const z = -length * 0.42 + (r / (rows - 1)) * length * 0.84;
      for (const offsetA of [-0.24, 0.24]) {
        const a = baseA + offsetA;
        dummy.position.set(Math.cos(a) * (radius * 1.08), Math.sin(a) * (radius * 1.08), z);
        dummy.rotation.set(0, 0, a - Math.PI / 2);
        dummy.scale.set(1, 0.75 + ((r + i) % 3) * 0.3, 1);
        dummy.updateMatrix();
        microFins.setMatrixAt(mIdx++, dummy.matrix);
      }
      // Subtle brass running beacons along each armored spine
      dummy.position.set(Math.cos(baseA) * (radius * 1.15), Math.sin(baseA) * (radius * 1.15), z);
      dummy.rotation.set(0, 0, baseA);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      microBeacons.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  microFins.instanceMatrix.needsUpdate = true;
  microBeacons.instanceMatrix.needsUpdate = true;
  cyl.add(microFins, microBeacons);

  // 5. Heavy Armored Hemispherical End Caps & Zero-G Agricultural Docking Cones
  for (const sign of [-1, 1] as const) {
    const endZ = sign * (length * 0.5 + 0.2);
    addOutlinedPart(
      cyl,
      new CylinderGeometry(radius * 0.42, radius * 1.0, 0.48, 16, 1),
      p.secondaryArmor,
      [0, 0, endZ],
      [sign > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0],
      p.brassEdge,
    );
    addOutlinedPart(
      cyl,
      new CylinderGeometry(radius * 0.22, radius * 0.22, 0.3, 12, 1),
      p.jadeGlow,
      [0, 0, endZ + sign * 0.26],
      [Math.PI / 2, 0, 0],
      p.jadeEdge,
    );
  }

  return cyl;
};

/**
 * Generates an organic faceted polygonal ExtrudeGeometry continent plate (for Tier 8 & Tier 9).
 */
const createContinentPlateGeometry = (
  radius: number,
  thickness: number,
  vertices: number,
  seedOffset: number,
): ExtrudeGeometry => {
  const shape = new Shape();
  for (let i = 0; i < vertices; i += 1) {
    const a = (i / vertices) * Math.PI * 2;
    const jitter =
      0.8 + 0.22 * Math.sin(a * 3 + seedOffset) + 0.1 * Math.cos(a * 5 - seedOffset * 1.6);
    const r = radius * jitter;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const geo = new ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.18,
    bevelSize: radius * 0.03,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
};

/**
 * Builds a sculptural Halved-Hexagon Floating Dyson Shell Canopy (curved arched half-hex dome) for Tier 9.
 */
const buildHalvedHexagonShellCanopy = (
  p: HullPalette,
  shellRadius: number,
  domeDepth: number,
): Group => {
  const canopy = new Group();

  // Half-hexagon arch profile extruded with faceted outer armor & brushed brass structural rim
  const shape = new Shape();
  const rOut = shellRadius;
  const rIn = shellRadius * 0.78;
  // Upper 3 sides of a hexagon (angles 0 -> PI/3 -> 2*PI/3 -> PI) forming a dramatic halved-hex canopy
  const hexAngles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI];
  shape.moveTo(Math.cos(hexAngles[0]) * rOut, Math.sin(hexAngles[0]) * rOut);
  for (let i = 1; i < hexAngles.length; i += 1) {
    shape.lineTo(Math.cos(hexAngles[i]) * rOut, Math.sin(hexAngles[i]) * rOut);
  }
  for (let i = hexAngles.length - 1; i >= 0; i -= 1) {
    shape.lineTo(Math.cos(hexAngles[i]) * rIn, Math.sin(hexAngles[i]) * rIn);
  }
  shape.closePath();

  const archGeo = new ExtrudeGeometry(shape, {
    depth: domeDepth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  archGeo.translate(0, 0, -domeDepth * 0.5);
  archGeo.computeVertexNormals();

  addOutlinedPart(canopy, archGeo, p.primaryHull, [0, 0, 0], [0, 0, 0], p.brassEdge, 24);

  // Inner brass energy-collection ribs + glowing jade-gold receiver strips facing the star
  for (let i = 0; i < 3; i += 1) {
    const midA = (i + 0.5) * (Math.PI / 3);
    const rx = Math.cos(midA) * (rIn * 0.94);
    const ry = Math.sin(midA) * (rIn * 0.94);
    addOutlinedPart(
      canopy,
      new BoxGeometry(rIn * 0.82, 0.09, domeDepth * 0.72),
      p.goldTrim,
      [rx, ry, 0],
      [0, 0, midA - Math.PI / 2],
      p.brassEdge,
    );
    addOutlinedPart(
      canopy,
      new BoxGeometry(rIn * 0.64, 0.05, domeDepth * 0.44),
      p.amberGlow,
      [Math.cos(midA) * (rIn * 0.88), Math.sin(midA) * (rIn * 0.88), 0],
      [0, 0, midA - Math.PI / 2],
      p.platinumEdge,
    );
  }

  return canopy;
};

/**
 * Builds a hero orbiting archipelago continent island (used in Tier 9).
 */
const buildHeroArchipelagoContinent = (p: HullPalette, scale: number, seedIdx: number): Group => {
  const island = new Group();
  const keel = new Mesh(new OctahedronGeometry(scale * 0.96, 0), p.primaryHull);
  keel.scale.set(1.2, 0.66, 1.2);
  const keelEdges = new LineSegments(new EdgesGeometry(keel.geometry, 18), p.brassEdge);
  keelEdges.scale.copy(keel.scale);
  island.add(keel, keelEdges);

  addOutlinedPart(
    island,
    new TorusGeometry(scale * 1.08, scale * 0.06, 6, 14),
    p.goldTrim,
    [0, scale * 0.16, 0],
    [Math.PI / 2, 0, 0],
    p.brassEdge,
  );
  addOutlinedPart(
    island,
    createContinentPlateGeometry(scale * 0.94, scale * 0.24, 10, seedIdx * 1.9),
    p.biosphereMaterial,
    [0, scale * 0.18, 0],
    [0, seedIdx * 0.7, 0],
    p.hullEdge,
  );
  addOutlinedPart(
    island,
    new CylinderGeometry(scale * 0.05, scale * 0.22, scale * 0.74, 6, 1),
    p.platinumTrim,
    [0, scale * 0.78, 0],
    [0, 0, 0],
    p.platinumEdge,
  );
  addOutlinedPart(
    island,
    new OctahedronGeometry(scale * 0.12, 0),
    p.amberGlow,
    [0, scale * 1.22, 0],
    [0, 0, 0],
    p.brassEdge,
  );
  return island;
};

/**
 * [Tier 7] 오닐 실린더 방주 (O'Neill Cylinder Ark)
 * Dual counter-rotating megascale O'Neill cylinders around a central zero-G truss hub,
 * 6 giant 45° specular reflection mirror wings, biosphere shader bands, instanced exterior ribs/fins,
 * and an 80-ship InstancedMesh shuttle light swarm commuting between the cylinders.
 */
const buildTier7Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();
  const spinCylinders: Array<{ group: Group; speed: number }> = [];

  // 1. Central Zero-G Docking Hub Truss Backbone (InstancedMesh)
  const hubTrussSegs = buildZeroGHubTrussSegments(-3.2, 3.2, 8, 0.44);
  root.add(createStrutInstancedMesh(hubTrussSegs, 0.032, p.goldTrim, 6));
  const centralCondenser = buildEnergyCondenser(p, {
    radius: 0.98,
    gridPerFace: 3,
    style: 'degenerate',
    position: [0, 0, 0],
    pulseSpeed: 2.0,
  });
  root.add(centralCondenser.group);

  // Heavy twin structural cross-yokes linking the counter-rotating pair
  const pairOffsetX = 2.15;
  for (const yz of [-2.55, 2.55]) {
    addOutlinedPart(
      root,
      new BoxGeometry(pairOffsetX * 2 + 0.6, 0.32, 0.34),
      p.goldTrim,
      [0, 0, yz],
      [0, 0, 0],
      p.brassEdge,
    );
    addOutlinedPart(
      root,
      new TorusGeometry(0.62, 0.06, 8, 16),
      p.goldTrim,
      [0, 0, yz],
      [0, 0, 0],
      p.brassEdge,
    );
  }

  // 2. COUNTER-ROTATING DUAL O'NEILL CYLINDERS (total 6 giant 45° reflection mirror wings)
  for (const side of [-1, 1] as const) {
    const cyl = buildMegascaleONeillCylinder(p, 1.08, 4.6, true);
    cyl.position.set(side * pairOffsetX, 0, 0);
    root.add(cyl);
    spinCylinders.push({ group: cyl, speed: side * 0.38 });
  }

  // 3. 80 Micro Orbital Shuttle Lights commuting between cylinders & central zero-G hub (InstancedMesh)
  const shuttleCount = 80;
  const shuttleGeo = new BoxGeometry(0.045, 0.045, 0.14);
  const shuttles = new InstancedMesh(shuttleGeo, p.platinumGlow, shuttleCount);
  root.add(shuttles);

  const shuttleSeeds = Array.from({ length: shuttleCount }, (_, i) => ({
    phase: (i / shuttleCount) * Math.PI * 2,
    speed: 0.28 + (i % 7) * 0.05,
    zLane: -2.1 + ((i * 17) % 42) * 0.1,
    yArc: ((i % 2 === 0 ? 1 : -1) * (0.45 + (i % 5) * 0.24)),
    dir: i % 2 === 0 ? 1 : -1,
  }));

  const sMat = new Matrix4();
  const sPos = new Vector3();
  const sQuat = new Quaternion();
  const sScl = new Vector3(1, 1, 1);
  const zAxis = new Vector3(0, 0, 1);
  const sVel = new Vector3();

  const updateShuttles = (t: number): void => {
    for (let i = 0; i < shuttleCount; i += 1) {
      const s = shuttleSeeds[i];
      const u = t * s.speed * s.dir + s.phase;
      // Figure-8 commuter path weaving between Port cylinder, central hub, and Starboard cylinder
      const x = Math.sin(u) * (pairOffsetX * 0.92);
      const y = Math.sin(u * 2.0) * s.yArc;
      const z = s.zLane + Math.cos(u) * 0.35;
      const dx = Math.cos(u) * (pairOffsetX * 0.92) * s.speed * s.dir;
      const dy = Math.cos(u * 2.0) * 2.0 * s.yArc * s.speed * s.dir;
      const dz = -Math.sin(u) * 0.35 * s.speed * s.dir;
      sPos.set(x, y, z);
      sVel.set(dx, dy, dz).normalize();
      sQuat.setFromUnitVectors(zAxis, sVel);
      sMat.compose(sPos, sQuat, sScl);
      shuttles.setMatrixAt(i, sMat);
    }
    shuttles.instanceMatrix.needsUpdate = true;
  };
  updateShuttles(0);

  // 4. Orbital Ark Brushed-Brass Accelerator Ring
  const arkRing = buildAcceleratorRing(p, {
    radius: 4.75,
    tubeRadius: 0.15,
    sides: 32,
    coilCount: 18,
    strutCount: 4,
    style: 'ark',
    spinSpeed: 0.28,
    includeRailNodes: true,
  });
  root.add(arkRing.group);

  // Lv.2: 외곽 보조 태양광 집속 거울 & 방열 패널 (InstancedMesh)
  const lv2 = new Group();
  const panelGeo = new BoxGeometry(0.06, 1.65, 3.65);
  const panels = new InstancedMesh(panelGeo, p.platinumTrim, 4);
  const dummy = new Object3D();
  const pCoords: ReadonlyArray<[number, number, number]> = [
    [-3.75, 1.35, 0.42],
    [3.75, 1.35, -0.42],
    [-3.75, -1.35, -0.42],
    [3.75, -1.35, 0.42],
  ];
  pCoords.forEach(([px, py, rotZ], i) => {
    dummy.position.set(px, py, 0);
    dummy.rotation.set(0, 0, rotZ);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    panels.setMatrixAt(i, dummy.matrix);
  });
  panels.instanceMatrix.needsUpdate = true;
  lv2.add(panels);

  // Lv.5: 궤도 드론 사출 캐터펄트 레일 4기
  const lv5 = new Group();
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const rail = new Group();
    rail.rotation.z = a;
    addOutlinedPart(rail, new BoxGeometry(1.85, 0.2, 0.38), p.primaryHull, [5.25, 0, 0.35], [0, 0, 0], p.brassEdge);
    addOutlinedPart(rail, new BoxGeometry(1.62, 0.08, 0.14), p.jadeGlow, [5.35, 0.14, 0.35], [0, 0, 0], p.jadeEdge);
    lv5.add(rail);
  }

  // Lv.10: 상·하부 보조 역회전 생태 실린더 2기
  const lv10 = new Group();
  for (const sy of [-1, 1] as const) {
    const subCyl = buildMegascaleONeillCylinder(p, 0.64, 3.55, false);
    subCyl.position.set(0, sy * 2.28, -0.12);
    lv10.add(subCyl);
    spinCylinders.push({ group: subCyl, speed: -sy * 0.54 });
  }

  root.add(lv2, lv5, lv10);

  return {
    tier: 7,
    root,
    visualRadius: 6.1,
    cameraTargetOffset: [0, 0, 0],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      for (const item of spinCylinders) {
        item.group.rotation.z = t * item.speed;
      }
      updateShuttles(t);
      centralCondenser.update(t);
      arkRing.update(t);
    },
  };
};

/**
 * [Tier 8] 계단식 대륙 방주 (Stepped Continental Ark)
 * Dual brass orbital rings cradling 3-tier stepped ExtrudeGeometry terraforming continents
 * (dark titanium armored cliffs + Biosphere GLSL shader plateaus + ocean basins),
 * 220+ instanced city spires/domes/beacons, and an orbiting central artificial sun lamp
 * dynamically sweeping day/night city lights across the terraces.
 */
const buildTier8Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();
  const continentGroup = new Group();
  root.add(continentGroup);

  // 1. Inverted-pyramid titanium planetary gravity keel + ventral degenerate energy core
  addOutlinedPart(
    continentGroup,
    new CylinderGeometry(3.65, 2.05, 1.38, 12, 1),
    p.primaryHull,
    [0, -0.84, 0],
    [0, 0, 0],
    p.hullEdge,
  );
  addOutlinedPart(
    continentGroup,
    new CylinderGeometry(2.05, 0.54, 1.6, 12, 1),
    p.secondaryArmor,
    [0, -2.32, 0],
    [0, 0, 0],
    p.brassEdge,
  );
  const ventralCore = buildEnergyCondenser(p, {
    radius: 1.15,
    gridPerFace: 3,
    style: 'degenerate',
    position: [0, -3.65, 0],
    pulseSpeed: 2.0,
  });
  continentGroup.add(ventralCore.group);

  // Heavy retaining rim + ocean basin water level
  addOutlinedPart(
    continentGroup,
    new TorusGeometry(3.78, 0.16, 8, 32),
    p.goldTrim,
    [0, 0.04, 0],
    [Math.PI / 2, 0, 0],
    p.brassEdge,
  );
  addOutlinedPart(
    continentGroup,
    new CylinderGeometry(3.68, 3.55, 0.24, 24, 1),
    p.oceanCanal,
    [0, 0.04, 0],
    [0, 0, 0],
    p.jadeEdge,
  );

  // 2. THREE-TIER STEPPED CONTINENTAL PLATES (Titanium armored cliffs + Biosphere GLSL Shader top plains)
  const terraceSpecs: ReadonlyArray<{
    radius: number;
    cliffHeight: number;
    yBase: number;
    verts: number;
    seed: number;
    offsetX: number;
    offsetZ: number;
  }> = [
    { radius: 3.18, cliffHeight: 0.34, yBase: 0.14, verts: 14, seed: 0.8, offsetX: 0, offsetZ: 0 },
    { radius: 2.28, cliffHeight: 0.38, yBase: 0.56, verts: 12, seed: 2.4, offsetX: 0.14, offsetZ: -0.1 },
    { radius: 1.38, cliffHeight: 0.4, yBase: 1.02, verts: 10, seed: 4.2, offsetX: 0, offsetZ: 0 },
  ];

  for (const spec of terraceSpecs) {
    // Dark graphite-titanium armored cliff base
    const cliffGeo = createContinentPlateGeometry(spec.radius, spec.cliffHeight, spec.verts, spec.seed);
    addOutlinedPart(
      continentGroup,
      cliffGeo,
      p.primaryHull,
      [spec.offsetX, spec.yBase, spec.offsetZ],
      [0, spec.seed * 0.25, 0],
      p.brassEdge,
      26,
    );
    // Upper terraforming plateau coated with Biosphere & Night-Side Brass City Shader
    const plainGeo = createContinentPlateGeometry(spec.radius * 0.94, 0.1, spec.verts, spec.seed);
    const plainMesh = new Mesh(plainGeo, p.biosphereMaterial);
    plainMesh.position.set(spec.offsetX, spec.yBase + spec.cliffHeight + 0.02, spec.offsetZ);
    plainMesh.rotation.y = spec.seed * 0.25;
    continentGroup.add(plainMesh);
  }

  // 3. 220 MICRO ARCHITECTURAL BLOCKS ON THE 3 TERRACES (InstancedMesh: towers, domes, beacons)
  const dummy = new Object3D();
  const towerCount = 120;
  const domeCount = 60;
  const beaconCount = 40;

  const towerGeo = new BoxGeometry(0.11, 0.42, 0.11);
  const towers = new InstancedMesh(towerGeo, p.ceramicArmor, towerCount);

  const domeGeo = new SphereGeometry(0.11, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const domes = new InstancedMesh(domeGeo, p.biodomeGlass, domeCount);

  const beaconGeo = new CylinderGeometry(0.025, 0.065, 0.58, 6, 1);
  const beacons = new InstancedMesh(beaconGeo, p.amberGlow, beaconCount);

  // Deterministic placement across the 3 terraced rings for extreme megastructure scale contrast
  for (let i = 0; i < towerCount; i += 1) {
    const tierIdx = i < 64 ? 0 : i < 100 ? 1 : 2;
    const minR = tierIdx === 0 ? 2.15 : tierIdx === 1 ? 1.32 : 0.24;
    const maxR = tierIdx === 0 ? 2.75 : tierIdx === 1 ? 1.92 : 0.98;
    const yTop = tierIdx === 0 ? 0.6 : tierIdx === 1 ? 1.06 : 1.54;
    const frac = ((i * 37) % 97) / 97;
    const r = minR + frac * (maxR - minR);
    const a = i * 2.39996; // Golden angle distribution
    const hScale = 0.55 + ((i * 13) % 11) * 0.14 + tierIdx * 0.35;

    dummy.position.set(Math.cos(a) * r, yTop + hScale * 0.2, Math.sin(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(0.8 + (i % 3) * 0.25, hScale, 0.8 + ((i + 1) % 3) * 0.25);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
  }
  towers.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < domeCount; i += 1) {
    const tierIdx = i < 32 ? 0 : i < 50 ? 1 : 2;
    const minR = tierIdx === 0 ? 2.2 : tierIdx === 1 ? 1.38 : 0.35;
    const maxR = tierIdx === 0 ? 2.72 : tierIdx === 1 ? 1.88 : 0.95;
    const yTop = tierIdx === 0 ? 0.58 : tierIdx === 1 ? 1.04 : 1.52;
    const r = minR + (((i * 29) % 53) / 53) * (maxR - minR);
    const a = i * 2.39996 + 0.5;
    const s = 0.8 + (i % 4) * 0.32;

    dummy.position.set(Math.cos(a) * r, yTop, Math.sin(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    domes.setMatrixAt(i, dummy.matrix);
  }
  domes.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < beaconCount; i += 1) {
    const tierIdx = i < 20 ? 0 : i < 32 ? 1 : 2;
    const r = tierIdx === 0 ? 2.52 : tierIdx === 1 ? 1.66 : i === beaconCount - 1 ? 0 : 0.72;
    const yTop = tierIdx === 0 ? 0.62 : tierIdx === 1 ? 1.08 : 1.56;
    const a = i * 2.39996 + 1.1;
    const hScale = i === beaconCount - 1 ? 2.4 : 0.7 + (i % 3) * 0.35;

    dummy.position.set(Math.cos(a) * r, yTop + hScale * 0.28, Math.sin(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, hScale, 1);
    dummy.updateMatrix();
    beacons.setMatrixAt(i, dummy.matrix);
  }
  beacons.instanceMatrix.needsUpdate = true;
  continentGroup.add(towers, domes, beacons);

  // 4. ORBITING CENTRAL ARTIFICIAL SUN LAMP + ORBITAL REFLECTION MIRROR RING OVERHEAD
  const solarLampGroup = new Group();
  const sunLampCoronaMat = createCoronaMaterial([1.0, 0.82, 0.38]);
  const sunLampCore = new Mesh(new SphereGeometry(0.54, 24, 18), p.sunCoreMaterial);
  const sunLampCorona = new Mesh(new SphereGeometry(0.95, 20, 14), sunLampCoronaMat);
  const sunLampCradle = new Mesh(new TorusGeometry(0.76, 0.036, 6, 18), p.goldTrim);
  sunLampCradle.rotation.x = Math.PI / 2;
  solarLampGroup.add(sunLampCore, sunLampCorona, sunLampCradle);
  solarLampGroup.position.set(1.35, 3.25, 0);
  root.add(solarLampGroup);

  // Subtle brass solar orbital rail overhead + 6 orbiting mirror reflectors
  const mirrorRig = new Group();
  mirrorRig.position.y = 3.25;
  addOutlinedPart(mirrorRig, new TorusGeometry(2.75, 0.04, 6, 36), p.goldTrim, [0, 0, 0], [Math.PI / 2, 0, 0], p.brassEdge);
  const mirrorPanels = new InstancedMesh(new BoxGeometry(1.12, 0.045, 0.72), p.platinumTrim, 6);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 2.75, 0, Math.sin(a) * 2.75);
    dummy.rotation.set(0.58, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mirrorPanels.setMatrixAt(i, dummy.matrix);
  }
  mirrorPanels.instanceMatrix.needsUpdate = true;
  mirrorRig.add(mirrorPanels);
  root.add(mirrorRig);

  addThrusterNozzle(continentGroup, p, [0, -0.56, -3.72], 1.15);

  // 5. DUAL MASSIVE BRUSHED-BRASS ORBITAL RINGS
  const ring1 = buildAcceleratorRing(p, {
    radius: 5.05,
    tubeRadius: 0.16,
    sides: 32,
    coilCount: 20,
    style: 'ark',
    spinSpeed: 0.22,
    tilt: [Math.PI / 2 + 0.22, 0, 0.12],
  });
  const ring2 = buildAcceleratorRing(p, {
    radius: 5.72,
    tubeRadius: 0.15,
    sides: 36,
    coilCount: 22,
    style: 'ark',
    spinSpeed: -0.18,
    tilt: [Math.PI / 2 - 0.28, 0, -0.2],
  });
  root.add(ring1.group, ring2.group);

  // Lv.2: 외곽 6기 계단식 대륙 테라스 발코니 (InstancedMesh)
  const lv2 = new Group();
  const balconyGeo = createContinentPlateGeometry(0.9, 0.22, 8, 1.4);
  const balconies = new InstancedMesh(balconyGeo, p.biosphereMaterial, 6);
  const balconyRims = new InstancedMesh(new TorusGeometry(0.96, 0.055, 6, 10), p.goldTrim, 6);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const rx = Math.cos(a) * 3.55;
    const rz = Math.sin(a) * 3.55;
    dummy.position.set(rx, 0.22, rz);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    balconies.setMatrixAt(i, dummy.matrix);

    dummy.position.set(rx, 0.24, rz);
    dummy.rotation.set(Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    balconyRims.setMatrixAt(i, dummy.matrix);
  }
  balconies.instanceMatrix.needsUpdate = true;
  balconyRims.instanceMatrix.needsUpdate = true;
  lv2.add(balconies, balconyRims);
  continentGroup.add(lv2);

  // Lv.5: 적도 궤도 도크 링 + 6기 대형 도킹 부두
  const lv5 = new Group();
  const dockRing = new Mesh(new RingGeometry(4.12, 4.58, 28, 1), p.primaryHull);
  dockRing.rotation.x = -Math.PI / 2;
  lv5.add(dockRing);
  addOutlinedPart(lv5, new TorusGeometry(4.58, 0.085, 6, 28), p.goldTrim, [0, 0, 0], [Math.PI / 2, 0, 0], p.brassEdge);
  const piers = new InstancedMesh(new BoxGeometry(0.48, 0.24, 1.24), p.ceramicArmor, 6);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 4.86, 0.06, Math.sin(a) * 4.86);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    piers.setMatrixAt(i, dummy.matrix);
  }
  piers.instanceMatrix.needsUpdate = true;
  lv5.add(piers);
  continentGroup.add(lv5);

  // Lv.10: 하단 중력 안정 파일런 6기 (InstancedMesh)
  const lv10 = new Group();
  const pylons = new InstancedMesh(new BoxGeometry(0.28, 2.45, 0.36), p.primaryHull, 6);
  const tips = new InstancedMesh(new OctahedronGeometry(0.24, 0), p.jadeGlow, 6);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 2.25, -2.1, Math.sin(a) * 2.25);
    dummy.rotation.set(Math.sin(a) * 0.32, -a, -Math.cos(a) * 0.32);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pylons.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(a) * 1.82, -3.38, Math.sin(a) * 1.82);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    tips.setMatrixAt(i, dummy.matrix);
  }
  pylons.instanceMatrix.needsUpdate = true;
  tips.instanceMatrix.needsUpdate = true;
  lv10.add(pylons, tips);
  continentGroup.add(lv10);

  const dynamicSunDir = new Vector3();

  return {
    tier: 8,
    root,
    visualRadius: 6.8,
    cameraTargetOffset: [0, 0.25, 0],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      sunLampCoronaMat.uniforms.uTime.value = t;
      continentGroup.rotation.y = t * 0.08;

      // Orbit the miniature artificial sun lamp above the terraces and sweep day/night city lights!
      const sunAngle = t * 0.42;
      const sx = Math.cos(sunAngle) * 1.65;
      const sy = 3.25 + Math.sin(sunAngle * 2.0) * 0.28;
      const sz = Math.sin(sunAngle) * 1.65;
      solarLampGroup.position.set(sx, sy, sz);
      sunLampCore.rotation.y = t * 0.6;
      mirrorRig.rotation.y = -t * 0.22;

      dynamicSunDir.set(sx, sy * 0.55, sz).normalize();
      (p.biosphereMaterial.uniforms.uSunDir.value as Vector3).copy(dynamicSunDir);

      ventralCore.update(t);
      ring1.update(t);
      ring2.update(t);
    },
  };
};

type DysonPanelSlot = {
  normal: Vector3;
  quat: Quaternion;
  baseRadius: number;
  phase: number;
};

const buildDysonCollectorSlots = (radius: number): DysonPanelSlot[] => {
  const slots: DysonPanelSlot[] = [];
  const up = new Vector3(0, 1, 0);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const samples = 64;

  for (let i = 0; i < samples; i += 1) {
    const y = 1 - (i / (samples - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const nx = Math.cos(theta) * r;
    const nz = Math.sin(theta) * r;

    // Multi-directional halved bands leaving clear stellar viewing windows
    const keepNorth = y > 0.24 && nx > -0.4;
    const keepSouth = y < -0.24 && nx < 0.4;
    const keepEquat = Math.abs(y) <= 0.24 && Math.abs(nz) > 0.58;
    if (!keepNorth && !keepSouth && !keepEquat) continue;

    const normal = new Vector3(nx, y, nz).normalize();
    const quat = new Quaternion().setFromUnitVectors(up, normal);
    slots.push({
      normal,
      quat,
      baseRadius: radius + (i % 3) * 0.16,
      phase: theta * 0.65 + y * 2.6,
    });
  }
  return slots;
};

/**
 * [Tier 9] 인공 항성 군도 방주 (Artificial Star Archipelago Ark)
 * Central blazing Artificial Star Photosphere & Corona shader core +
 * Multi-directional Halved-Hexagon Floating Dyson Shell canopies + 48 instanced hex collector plates +
 * Brass energy focusing beams + 18 instanced orbiting habitat planetoids & hero archipelago continents.
 */
const buildTier9Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();
  const starSpinGroup = new Group();
  const dysonGroup = new Group();
  const archipelagoGroup = new Group();
  root.add(starSpinGroup, dysonGroup, archipelagoGroup);

  // 1. Central Artificial Star Photosphere & Corona Halo + 4 Magnetic Prominence Loops
  const starCore = new Mesh(new SphereGeometry(1.48, 42, 32), p.sunCoreMaterial);
  const coronaMat = createCoronaMaterial([1.0, 0.78, 0.32]);
  const starCorona = new Mesh(new SphereGeometry(2.38, 32, 24), coronaMat);
  starSpinGroup.add(starCore, starCorona);

  for (let i = 0; i < 4; i += 1) {
    const az = (i / 4) * Math.PI * 2 + 0.35;
    const pts: Vector3[] = [];
    for (let s = 0; s <= 14; s += 1) {
      const u = s / 14;
      const a = az + (u - 0.5) * 0.9;
      const rr = 1.42 + Math.sin(u * Math.PI) * 0.58;
      pts.push(
        new Vector3(
          Math.cos(a) * rr,
          Math.sin(u * Math.PI) * 0.42 * (i % 2 === 0 ? 1 : -1),
          Math.sin(a) * rr,
        ),
      );
    }
    starSpinGroup.add(
      new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 20, 0.042, 6, false), p.arkBeamMaterial),
    );
  }

  // 2. SIX MULTI-DIRECTIONAL HALVED-HEXAGON FLOATING DYSON SHELL CANOPIES
  const shellCanopySpecs: ReadonlyArray<{
    rot: [number, number, number];
    radius: number;
    depth: number;
    phase: number;
    baseScale: number;
  }> = [
    { rot: [0.35, 0.2, 0.15], radius: 2.85, depth: 0.95, phase: 0.0, baseScale: 1.0 },
    { rot: [-0.45, Math.PI * 0.65, Math.PI], radius: 3.05, depth: 0.88, phase: 1.1, baseScale: 1.0 },
    { rot: [Math.PI / 2 - 0.25, 0.8, 0.5], radius: 2.95, depth: 0.92, phase: 2.2, baseScale: 0.96 },
    { rot: [-Math.PI / 2 + 0.3, -0.7, Math.PI - 0.4], radius: 3.15, depth: 0.85, phase: 3.3, baseScale: 0.96 },
    { rot: [0.85, -1.4, -0.6], radius: 3.28, depth: 0.78, phase: 4.4, baseScale: 0.92 },
    { rot: [-0.85, 1.5, Math.PI + 0.5], radius: 3.35, depth: 0.78, phase: 5.5, baseScale: 0.92 },
  ];

  const floatingCanopies: Array<{ group: Group; phase: number; baseScale: number }> = [];
  const beamSegments: Array<readonly [Vector3, Vector3]> = [];

  for (const spec of shellCanopySpecs) {
    const holder = new Group();
    holder.rotation.set(...spec.rot);
    const canopy = buildHalvedHexagonShellCanopy(p, spec.radius, spec.depth);
    holder.add(canopy);
    dysonGroup.add(holder);
    floatingCanopies.push({ group: canopy, phase: spec.phase, baseScale: spec.baseScale });

    // Energy focusing beams connecting each canopy apex directly to the artificial star core
    const apexLocal = new Vector3(0, spec.radius * 0.84, 0);
    apexLocal.applyEuler(holder.rotation);
    const starAnchor = apexLocal.clone().normalize().multiplyScalar(1.38);
    beamSegments.push([starAnchor, apexLocal]);
  }

  // Batched Brass Energy Focusing Beams (InstancedMesh) from Dyson shells to star
  dysonGroup.add(createStrutInstancedMesh(beamSegments, 0.045, p.arkBeamMaterial, 6));

  // 3. SECONDARY SWARM OF FLOATING HEXAGONAL DYSON COLLECTOR PLATES (InstancedMesh)
  const hexSlots = buildDysonCollectorSlots(2.72);
  const hexPlateGeo = new CylinderGeometry(0.42, 0.4, 0.09, 6, 1);
  const hexTrimGeo = new TorusGeometry(0.41, 0.032, 5, 6);
  hexTrimGeo.rotateX(Math.PI / 2);

  const hexPlates = new InstancedMesh(hexPlateGeo, p.secondaryArmor, hexSlots.length);
  const hexTrims = new InstancedMesh(hexTrimGeo, p.goldTrim, hexSlots.length);
  dysonGroup.add(hexPlates, hexTrims);

  const rMat = new Matrix4();
  const rPos = new Vector3();
  const uScale = new Vector3(1, 1, 1);

  const updateHexSwarm = (t: number): void => {
    for (let i = 0; i < hexSlots.length; i += 1) {
      const slot = hexSlots[i];
      const breathe = Math.sin(t * 1.4 + slot.phase) * 0.14;
      const r = slot.baseRadius + breathe;

      rPos.copy(slot.normal).multiplyScalar(r);
      rMat.compose(rPos, slot.quat, uScale);
      hexPlates.setMatrixAt(i, rMat);

      rPos.copy(slot.normal).multiplyScalar(r + 0.055);
      rMat.compose(rPos, slot.quat, uScale);
      hexTrims.setMatrixAt(i, rMat);
    }
    hexPlates.instanceMatrix.needsUpdate = true;
    hexTrims.instanceMatrix.needsUpdate = true;
  };
  updateHexSwarm(0);

  // 4. OUTER ORBITING HABITAT ARCHIPELAGO PLANETOIDS (18 InstancedMesh planetoids + 3 hero islands)
  const planetoidCount = 18;
  const planetKeelGeo = new OctahedronGeometry(0.32, 1);
  const planetBioGeo = new SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const planetRingGeo = new TorusGeometry(0.46, 0.028, 5, 14);
  planetRingGeo.rotateX(Math.PI / 2);

  const planetKeels = new InstancedMesh(planetKeelGeo, p.primaryHull, planetoidCount);
  const planetBios = new InstancedMesh(planetBioGeo, p.biosphereMaterial, planetoidCount);
  const planetRings = new InstancedMesh(planetRingGeo, p.goldTrim, planetoidCount);

  const dummy = new Object3D();
  for (let i = 0; i < planetoidCount; i += 1) {
    const a = (i / planetoidCount) * Math.PI * 2;
    const orbitR = 4.45 + (i % 3) * 0.42;
    const py = Math.sin(a * 3.0) * 0.52;
    const s = 0.75 + (i % 4) * 0.22;

    dummy.position.set(Math.cos(a) * orbitR, py, Math.sin(a) * orbitR);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(s, s * 0.72, s);
    dummy.updateMatrix();
    planetKeels.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(a) * orbitR, py + 0.02 * s, Math.sin(a) * orbitR);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    planetBios.setMatrixAt(i, dummy.matrix);

    dummy.rotation.set(0.22 * (i % 2 === 0 ? 1 : -1), -a, 0.15);
    dummy.updateMatrix();
    planetRings.setMatrixAt(i, dummy.matrix);
  }
  planetKeels.instanceMatrix.needsUpdate = true;
  planetBios.instanceMatrix.needsUpdate = true;
  planetRings.instanceMatrix.needsUpdate = true;
  archipelagoGroup.add(planetKeels, planetBios, planetRings);

  // Brass archipelago transit ring + 3 hero polyhedral archipelago continents
  addOutlinedPart(
    archipelagoGroup,
    new TorusGeometry(4.65, 0.075, 6, 40),
    p.goldTrim,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
    p.brassEdge,
  );
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    const hero = buildHeroArchipelagoContinent(p, 0.92, i);
    hero.position.set(Math.cos(a) * 4.65, (i - 1) * 0.36, Math.sin(a) * 4.65);
    archipelagoGroup.add(hero);
  }

  // 5. TRIPLE PLANETARY-SCALE ARK BRASS RINGS
  const ring1 = buildAcceleratorRing(p, {
    radius: 5.95,
    tubeRadius: 0.16,
    sides: 36,
    coilCount: 22,
    style: 'ark',
    spinSpeed: 0.18,
    tilt: [Math.PI / 2, 0, 0],
  });
  const ring2 = buildAcceleratorRing(p, {
    radius: 6.45,
    tubeRadius: 0.145,
    sides: 36,
    coilCount: 22,
    style: 'ark',
    spinSpeed: -0.15,
    tilt: [Math.PI / 2 + 0.52, 0.4, 0],
  });
  const ring3 = buildAcceleratorRing(p, {
    radius: 6.45,
    tubeRadius: 0.145,
    sides: 36,
    coilCount: 22,
    style: 'ark',
    spinSpeed: 0.14,
    tilt: [Math.PI / 2 - 0.52, -0.4, 0],
  });
  root.add(ring1.group, ring2.group, ring3.group);

  // Lv.2: 4번째 영웅 군도 대륙 추가
  const lv2 = new Group();
  const hero4 = buildHeroArchipelagoContinent(p, 0.88, 3);
  hero4.position.set(Math.cos(Math.PI / 3) * 4.75, 0.48, Math.sin(Math.PI / 3) * 4.75);
  lv2.add(hero4);
  archipelagoGroup.add(lv2);

  // Lv.5: 5·6번째 군도 대륙 + 극축 항성 집속 황동 파일런
  const lv5 = new Group();
  const hero5 = buildHeroArchipelagoContinent(p, 0.88, 4);
  hero5.position.set(Math.cos(Math.PI) * 4.75, -0.48, Math.sin(Math.PI) * 4.75);
  const hero6 = buildHeroArchipelagoContinent(p, 0.88, 5);
  hero6.position.set(Math.cos((5 * Math.PI) / 3) * 4.75, 0.24, Math.sin((5 * Math.PI) / 3) * 4.75);
  lv5.add(hero5, hero6);
  for (const sign of [-1, 1] as const) {
    addOutlinedPart(
      lv5,
      new CylinderGeometry(0.14, 0.48, 1.65, 6, 1),
      p.goldTrim,
      [0, sign * 3.35, 0],
      [sign === 1 ? 0 : Math.PI, 0, 0],
      p.brassEdge,
    );
    addOutlinedPart(
      lv5,
      new OctahedronGeometry(0.32, 0),
      p.platinumGlow,
      [0, sign * 4.35, 0],
      [0, 0, 0],
      p.platinumEdge,
    );
  }
  archipelagoGroup.add(lv5);

  // Lv.10: 외곽 육각 중력 브릿지 결속 링
  const lv10 = new Group();
  addOutlinedPart(lv10, new TorusGeometry(4.8, 0.09, 6, 6), p.goldTrim, [0, 0, 0], [Math.PI / 2, 0, 0], p.brassEdge);
  const outerLink = new Mesh(new TorusGeometry(4.8, 0.04, 6, 40), p.arkBeamMaterial);
  outerLink.rotation.x = Math.PI / 2;
  lv10.add(outerLink);
  archipelagoGroup.add(lv10);

  return {
    tier: 9,
    root,
    visualRadius: 7.75,
    cameraTargetOffset: [0, 0, 0],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      coronaMat.uniforms.uTime.value = t;
      starSpinGroup.rotation.y = t * 0.24;
      dysonGroup.rotation.y = -t * 0.075;
      dysonGroup.rotation.z = Math.sin(t * 0.26) * 0.08;
      for (const c of floatingCanopies) {
        c.group.scale.setScalar(c.baseScale + Math.sin(t * 1.3 + c.phase) * 0.045);
      }
      updateHexSwarm(t);
      archipelagoGroup.rotation.y = t * 0.12;
      ring1.update(t);
      ring2.update(t);
      ring3.update(t);
    },
  };
};

/**
 * EPOCH III — Ark Hull Factory (Tiers 7~9)
 */
export const buildArkTier = (tier: 7 | 8 | 9, p: HullPalette): HullStageNode => {
  if (tier === 7) return buildTier7Hull(p);
  if (tier === 8) return buildTier8Hull(p);
  return buildTier9Hull(p);
};
