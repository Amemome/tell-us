import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import {
  addOutlinedPart,
  createEdgesFromTempGeometry,
  createRingInstancedParts,
  type HullPalette,
  type HullStageNode,
} from './hullBuilders';
import {
  createCoronaMaterial,
  createEinsteinLensingHaloMaterial,
  createNonEuclideanPhaseMaterial,
  createVerticalRiftMaterial,
} from './hullMaterials';
import { buildSpacetimeLensingField } from './spacetimeLensing';

/**
 * Evaluates a point on the classic Figure-8 Immersion of the Klein Bottle in R^3.
 * u, v in [0, 2*PI]. Self-intersects seamlessly along the central circle of radius R.
 */
const evalFigure8KleinPoint = (
  u: number,
  v: number,
  majorR: number,
  tubeScale: number,
  out: Vector3,
): Vector3 => {
  const halfU = u * 0.5;
  const cosHalfU = Math.cos(halfU);
  const sinHalfU = Math.sin(halfU);
  const sinV = Math.sin(v);
  const sin2V = Math.sin(2 * v);

  const q = majorR + tubeScale * (cosHalfU * sinV - sinHalfU * sin2V);
  const x = q * Math.cos(u);
  const y = q * Math.sin(u);
  const z = tubeScale * (sinHalfU * sinV + cosHalfU * sin2V);
  return out.set(x, y, z);
};

/**
 * Generates a high-resolution Figure-8 Immersion Parametric Klein Bottle BufferGeometry.
 */
const createFigure8KleinBottleGeometry = (
  uSegments = 72,
  vSegments = 36,
  majorR = 2.05,
  tubeScale = 0.88,
): BufferGeometry => {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new Vector3();

  for (let iu = 0; iu <= uSegments; iu += 1) {
    const uFrac = iu / uSegments;
    const u = uFrac * Math.PI * 2;
    for (let iv = 0; iv <= vSegments; iv += 1) {
      const vFrac = iv / vSegments;
      const v = vFrac * Math.PI * 2;
      evalFigure8KleinPoint(u, v, majorR, tubeScale, tmp);
      positions.push(tmp.x, tmp.y, tmp.z);
      uvs.push(uFrac, vFrac);
    }
  }

  const stride = vSegments + 1;
  for (let iu = 0; iu < uSegments; iu += 1) {
    for (let iv = 0; iv < vSegments; iv += 1) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = (iu + 1) * stride + (iv + 1);
      const d = iu * stride + (iv + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

/**
 * Builds a Vertical Dimensional Rift core framed by obsidian jaws (for Tier 11).
 */
const buildVerticalRiftCore = (
  p: HullPalette,
  height: number,
  width: number,
  riftMaterial = p.verticalRiftMaterial,
): Group => {
  const rift = new Group();
  const planeGeo = new PlaneGeometry(width, height);
  const p1 = new Mesh(planeGeo, riftMaterial);
  const p2 = new Mesh(planeGeo, riftMaterial);
  p2.rotation.y = Math.PI / 2;
  const p3 = new Mesh(planeGeo, riftMaterial);
  p3.rotation.y = Math.PI / 4;
  rift.add(p1, p2, p3);

  for (const sign of [-1, 1] as const) {
    addOutlinedPart(
      rift,
      new CylinderGeometry(0.05, 0.34, 0.88, 4, 1),
      p.obsidianArmor,
      [0, sign * (height * 0.5 + 0.32), 0],
      [sign === 1 ? 0 : Math.PI, Math.PI / 4, 0],
      p.brassEdge,
    );
  }
  return rift;
};

/**
 * Builds a static nested 4D wireframe lattice (for Tier 11 Lv.2 secondary resonance layer).
 */
const buildStaticTesseractWire = (
  outerSize: number,
  innerSize: number,
  outerEdge: LineBasicMaterial,
  innerEdge: LineBasicMaterial,
): Group => {
  const group = new Group();
  group.add(
    createEdgesFromTempGeometry(new BoxGeometry(outerSize, outerSize, outerSize), outerEdge, 15),
    createEdgesFromTempGeometry(new BoxGeometry(innerSize, innerSize, innerSize), innerEdge, 15),
  );
  const ho = outerSize * 0.5;
  const hi = innerSize * 0.5;
  const positions: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        positions.push(sx * hi, sy * hi, sz * hi, sx * ho, sy * ho, sz * ho);
      }
    }
  }
  const strutGeo = new BufferGeometry();
  strutGeo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  group.add(new LineSegments(strutGeo, innerEdge));
  return group;
};

/**
 * Builds an instanced ring of floating obsidian & brushed-brass obelisk anchor pylons.
 */
const buildPhaseAnchorPylonRing = (
  p: HullPalette,
  count: number,
  orbitRadius: number,
  pylonHeight: number,
  yWave: number,
): Group => {
  const g = new Group();
  const bodyGeo = new CylinderGeometry(0.06, 0.3, pylonHeight, 4, 1);
  const collarGeo = new TorusGeometry(0.28, 0.042, 5, 4);
  collarGeo.rotateX(Math.PI / 2);
  const tipGeo = new OctahedronGeometry(0.22, 0);

  const bodies = new InstancedMesh(bodyGeo, p.obsidianArmor, count);
  const collars = new InstancedMesh(collarGeo, p.goldTrim, count);
  const tips = new InstancedMesh(tipGeo, p.platinumGlow, count);

  const mat4 = new Matrix4();
  const pos = new Vector3();
  const quat = new Quaternion();
  const yAxis = new Vector3(0, 1, 0);
  const scl = new Vector3(1, 1, 1);

  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const y = (i % 2 === 0 ? 1 : -1) * yWave;
    pos.set(Math.cos(a) * orbitRadius, y, Math.sin(a) * orbitRadius);
    quat.setFromAxisAngle(yAxis, -a + Math.PI / 4);
    mat4.compose(pos, quat, scl);
    bodies.setMatrixAt(i, mat4);

    pos.y = y + pylonHeight * 0.14;
    mat4.compose(pos, quat, scl);
    collars.setMatrixAt(i, mat4);

    pos.y = y + pylonHeight * 0.58;
    mat4.compose(pos, quat, scl);
    tips.setMatrixAt(i, mat4);
  }
  bodies.instanceMatrix.needsUpdate = true;
  collars.instanceMatrix.needsUpdate = true;
  tips.instanceMatrix.needsUpdate = true;
  g.add(bodies, collars, tips);
  return g;
};

/**
 * Builds a precision-engraved Astronomical Astrolabe Brushed Brass Metric Ring.
 */
const buildAstrolabeMetricRing = (
  p: HullPalette,
  radius: number,
  tubeRadius: number,
  tickCount: number,
  includePhaseArcs = true,
): Group => {
  const g = new Group();
  addOutlinedPart(
    g,
    new TorusGeometry(radius, tubeRadius, 8, 52),
    p.goldTrim,
    [0, 0, 0],
    [0, 0, 0],
    p.brassEdge,
    24,
  );
  g.add(
    new Mesh(new TorusGeometry(radius + tubeRadius * 1.38, tubeRadius * 0.32, 6, 52), p.platinumTrim),
    new Mesh(new TorusGeometry(radius - tubeRadius * 1.28, tubeRadius * 0.24, 6, 52), p.goldTrim),
  );

  // Instanced engraved astrolabe degree boss markers
  const ticks = createRingInstancedParts(
    new BoxGeometry(tubeRadius * 2.5, tubeRadius * 0.85, tubeRadius * 1.95),
    p.obsidianArmor,
    tickCount,
    radius + tubeRadius * 0.22,
    { plane: 'xy' },
  );
  g.add(ticks);

  // Cardinal jade-platinum meridian index needles
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2;
    const needle = new Group();
    needle.rotation.z = a;
    addOutlinedPart(
      needle,
      new CylinderGeometry(0.02, 0.08, radius * 0.13, 4, 1),
      p.jadeGlow,
      [radius - radius * 0.08, 0, 0],
      [0, 0, Math.PI / 2],
      p.jadeEdge,
    );
    g.add(needle);
  }

  if (includePhaseArcs) {
    const arcGeo = new TorusGeometry(radius - tubeRadius * 1.55, tubeRadius * 0.4, 6, 22, Math.PI * 0.34);
    for (let i = 0; i < 3; i += 1) {
      const seg = new Mesh(arcGeo, p.voyageBeamMaterial);
      seg.rotation.z = (i / 3) * Math.PI * 2;
      g.add(seg);
    }
  }

  return g;
};

/**
 * [Tier 10] 클라인 병 공명체 (Klein Bottle Resonator)
 * High-res Figure-8 Immersion Parametric Klein Bottle with Non-Euclidean Phase Interference Shader +
 * Triple counter-rotating engraved brass astrolabe rings piercing the self-intersection neck +
 * 160 InstancedMesh luminous phase particles flowing seamlessly inside-out.
 */
const buildTier10Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();
  const vessel = new Group();
  vessel.rotation.set(0.52, -0.34, 0.22);
  root.add(vessel);

  // 1. High-Resolution Figure-8 Immersion Parametric Klein Bottle Surface (72 x 36)
  const majorR = 2.05;
  const tubeScale = 0.88;
  const kleinGeo = createFigure8KleinBottleGeometry(72, 36, majorR, tubeScale);
  const kleinMesh = new Mesh(kleinGeo, p.metricResonanceMaterial);
  const kleinWire = new LineSegments(new EdgesGeometry(kleinGeo, 26), p.jadeEdge);
  vessel.add(kleinMesh, kleinWire);

  // 2. TRIPLE COUNTER-ROTATING ENGRAVED BRASS ASTROLABE RINGS piercing the self-intersection throat
  const throatRing1 = buildAstrolabeMetricRing(p, 2.08, 0.075, 24, true);
  throatRing1.rotation.set(0, 0, 0);

  const throatRing2 = buildAstrolabeMetricRing(p, 2.75, 0.068, 28, true);
  throatRing2.rotation.set(Math.PI / 2 - 0.28, 0.24, 0);

  const throatRing3 = buildAstrolabeMetricRing(p, 3.35, 0.062, 32, false);
  throatRing3.rotation.set(0.45, Math.PI / 3, -0.36);

  vessel.add(throatRing1, throatRing2, throatRing3);

  // 3. 160 LUMINOUS PHASE PARTICLES (InstancedMesh) streaming continuously inside-out along Figure-8 surface
  const particleCount = 160;
  const particleGeo = new OctahedronGeometry(0.068, 0);
  const particles = new InstancedMesh(particleGeo, p.platinumGlow, particleCount);
  vessel.add(particles);

  // 4. Central Darin Vacuum Singularity Core pulsing inside the figure-8 aperture
  const darinCore = new Group();
  const darinInner = new Mesh(new IcosahedronGeometry(0.56, 1), p.photonPrismMaterial);
  const darinWire = createEdgesFromTempGeometry(new OctahedronGeometry(0.84, 0), p.brassEdge, 12);
  const darinCoronaMat = createCoronaMaterial([0.38, 0.88, 0.72]);
  const darinAura = new Mesh(new IcosahedronGeometry(1.12, 1), darinCoronaMat);
  darinCore.add(darinInner, darinWire, darinAura);
  vessel.add(darinCore);

  // 5. Single Einstein Ring Gravitational Lensing Field
  const lensing = buildSpacetimeLensingField({
    tier: 10,
    radius: 5.5,
    tintHex: 0x4ea885,
  });
  root.add(lensing.group);

  // Lv.2: 자가 교차 목 위상 보강 칼라
  const lv2 = new Group();
  const boostCollar = buildAstrolabeMetricRing(p, 1.48, 0.055, 16, true);
  boostCollar.rotation.set(Math.PI / 2, 0.4, 0);
  lv2.add(boostCollar);
  vessel.add(lv2);

  // Lv.5: 교차 위상 공명 리본 (orthogonal harmonic brass ring)
  const lv5 = new Group();
  const phaseRibbon = buildAstrolabeMetricRing(p, 3.85, 0.06, 24, true);
  phaseRibbon.rotation.set(-0.62, 0.48, 0.25);
  lv5.add(phaseRibbon);
  vessel.add(lv5);

  // Lv.10: 외곽 확장 중력렌즈 굴절 파동
  const lv10 = new Group();
  const outerLensing = buildSpacetimeLensingField({
    tier: 11,
    radius: 6.7,
    tintHex: 0xe0be72,
  });
  lv10.add(outerLensing.group);
  root.add(lv10);

  // Pre-allocated zero-GC buffers for 160-particle inside-out circulation
  const pMat = new Matrix4();
  const pPos = new Vector3();
  const pQuat = new Quaternion();
  const pScl = new Vector3();
  const yAxis = new Vector3(0, 1, 0);

  const updateParticles = (t: number): void => {
    for (let i = 0; i < particleCount; i += 1) {
      const frac = i / particleCount;
      // Continuous parametric flow along u (around major loop) & v (inverting from interior to exterior lobe)
      const streamSpeed = i % 2 === 0 ? 0.14 : -0.11;
      const u = (((frac + t * streamSpeed) % 1) + 1) % 1 * Math.PI * 2;
      const v = (frac * 7.0 * Math.PI * 2 + t * 1.45) % (Math.PI * 2);
      const radialMod = 0.86 + 0.2 * Math.sin(v * 2.0 + t * 2.2);
      evalFigure8KleinPoint(u, v, majorR, tubeScale * radialMod, pPos);
      pQuat.setFromAxisAngle(yAxis, t * 2.4 + i * 0.5);
      const s = 0.65 + 0.55 * Math.sin(t * 3.8 + i * 0.9);
      pScl.setScalar(s);
      pMat.compose(pPos, pQuat, pScl);
      particles.setMatrixAt(i, pMat);
    }
    particles.instanceMatrix.needsUpdate = true;
  };
  updateParticles(0);

  return {
    tier: 10,
    root,
    visualRadius: 6.2,
    cameraTargetOffset: [0, 0, 0],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      darinCoronaMat.uniforms.uTime.value = t;
      vessel.rotation.y = -0.34 + Math.sin(t * 0.22) * 0.28;
      throatRing1.rotation.z = t * 0.36;
      throatRing2.rotation.z = -t * 0.48;
      throatRing3.rotation.z = t * 0.28;
      boostCollar.rotation.z = -t * 0.55;
      phaseRibbon.rotation.z = t * 0.24;
      darinCore.scale.setScalar(1 + Math.sin(t * 2.8) * 0.09);
      darinCore.rotation.set(t * 0.36, t * 0.54, t * 0.2);
      updateParticles(t);
      lensing.setRadiusScale(lv10.visible ? 1.15 : 1.0);
      lensing.update(t, ctx.camera);
      if (lv10.visible) {
        outerLensing.update(t * 1.12, ctx.camera);
      }
    },
  };
};

// Precomputed 4D Hypercube (Tesseract) topology: 16 vertices, 32 edges, 24 quad faces
const TESSERACT_VERTICES_4D: ReadonlyArray<readonly [number, number, number, number]> = Array.from(
  { length: 16 },
  (_, i) => [
    i & 1 ? 1 : -1,
    i & 2 ? 1 : -1,
    i & 4 ? 1 : -1,
    i & 8 ? 1 : -1,
  ],
);

const TESSERACT_EDGES: ReadonlyArray<readonly [number, number]> = (() => {
  const edges: Array<readonly [number, number]> = [];
  for (let a = 0; a < 16; a += 1) {
    for (let bit = 0; bit < 4; bit += 1) {
      const b = a ^ (1 << bit);
      if (a < b) edges.push([a, b]);
    }
  }
  return edges;
})();

const TESSERACT_FACES: ReadonlyArray<readonly [number, number, number, number]> = (() => {
  const faces: Array<readonly [number, number, number, number]> = [];
  const axes = [0, 1, 2, 3];
  for (let i = 0; i < 4; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      const fixed = axes.filter((ax) => ax !== i && ax !== j);
      for (let mask = 0; mask < 4; mask += 1) {
        let base = 0;
        if (mask & 1) base |= 1 << fixed[0];
        if (mask & 2) base |= 1 << fixed[1];
        const v0 = base;
        const v1 = base | (1 << i);
        const v2 = base | (1 << i) | (1 << j);
        const v3 = base | (1 << j);
        faces.push([v0, v1, v2, v3]);
      }
    }
  }
  return faces;
})();

/**
 * [Tier 11] 테서랙트 균열 성체 (Tesseract Rift Citadel)
 * Real-time 4D Hypercube (16 vertices, 32 dynamic brass beams via InstancedMesh,
 * 16 articulated joint spheres, 24 inverting translucent phase membranes) +
 * central pulsing gold-jade singularity core.
 */
const buildTier11Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // 1. Central Pulsing Gold-Jade Singularity Core + Vertical Rift Accent
  const riftCore = buildVerticalRiftCore(p, 3.0, 1.25);
  const singularityGroup = new Group();
  const singCore = new Mesh(new SphereGeometry(0.54, 24, 18), p.amberGlow);
  const singCage = createEdgesFromTempGeometry(new IcosahedronGeometry(0.76, 1), p.jadeEdge, 14);
  const singCoronaMat = createCoronaMaterial([0.88, 0.78, 0.42]);
  const singCorona = new Mesh(new SphereGeometry(1.08, 22, 16), singCoronaMat);
  singularityGroup.add(singCore, singCage, singCorona);
  root.add(riftCore, singularityGroup);

  // 2. Real-time 4D Projected Tesseract:
  //    - 32 brushed brass beams (InstancedMesh, stretching & scaling thickness with 4D w-depth)
  //    - 16 articulated joint spheres (InstancedMesh, brass outer joint + jade glow core)
  //    - 24 translucent non-Euclidean phase faces (dynamic BufferGeometry updated in-place)
  const beamGeo = new CylinderGeometry(0.058, 0.058, 1.0, 8, 1);
  const brassBeams = new InstancedMesh(beamGeo, p.goldTrim, TESSERACT_EDGES.length);

  const jointGeo = new SphereGeometry(0.14, 12, 10);
  const jointSpheres = new InstancedMesh(jointGeo, p.goldTrim, TESSERACT_VERTICES_4D.length);
  const jointHaloGeo = new OctahedronGeometry(0.18, 0);
  const jointHalos = new InstancedMesh(jointHaloGeo, p.jadeGlow, TESSERACT_VERTICES_4D.length);

  const facePositions = new Float32Array(TESSERACT_FACES.length * 6 * 3);
  const faceUvs = new Float32Array(TESSERACT_FACES.length * 6 * 2);
  for (let f = 0; f < TESSERACT_FACES.length; f += 1) {
    const o = f * 12;
    faceUvs[o + 0] = 0; faceUvs[o + 1] = 0;
    faceUvs[o + 2] = 1; faceUvs[o + 3] = 0;
    faceUvs[o + 4] = 1; faceUvs[o + 5] = 1;
    faceUvs[o + 6] = 0; faceUvs[o + 7] = 0;
    faceUvs[o + 8] = 1; faceUvs[o + 9] = 1;
    faceUvs[o + 10] = 0; faceUvs[o + 11] = 1;
  }
  const faceGeo = new BufferGeometry();
  const facePosAttr = new Float32BufferAttribute(facePositions, 3);
  faceGeo.setAttribute('position', facePosAttr);
  faceGeo.setAttribute('uv', new Float32BufferAttribute(faceUvs, 2));

  const faceMat = createNonEuclideanPhaseMaterial(0.32, 1.35);
  const phaseFaces = new Mesh(faceGeo, faceMat);
  phaseFaces.renderOrder = 1;

  root.add(phaseFaces, brassBeams, jointSpheres, jointHalos);

  // 3. Orbiting 6-spire Obsidian Monolith Anchor Ring (InstancedMesh)
  const baseSpires = buildPhaseAnchorPylonRing(p, 6, 4.55, 2.4, 0.48);
  root.add(baseSpires);

  // 4. Dual Einstein Ring Gravitational Lensing Field
  const lensing = buildSpacetimeLensingField({
    tier: 11,
    radius: 6.5,
    tintHex: 0xe0be72,
  });
  root.add(lensing.group);

  // Lv.2: 내부 중첩 공명 테서랙트 격자
  const lv2 = new Group();
  const innerLattice = buildStaticTesseractWire(1.68, 1.05, p.jadeEdge, p.platinumEdge);
  lv2.add(innerLattice);

  // Lv.5: 외곽 흑요석 첨탑 8기 증축 + 위상 결속 광선
  const lv5 = new Group();
  const extraSpires = buildPhaseAnchorPylonRing(p, 8, 5.25, 2.8, 0.72);
  lv5.add(extraSpires);
  const tetherMat = new MeshBasicMaterial({ color: 0x4ea885, transparent: true, opacity: 0.36 });
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const from = new Vector3(Math.cos(a) * 4.55, 0, Math.sin(a) * 4.55);
    const beam = new Mesh(new CylinderGeometry(0.022, 0.022, from.length(), 6, 1), tetherMat);
    beam.position.copy(from).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), from.clone().normalize());
    lv5.add(beam);
  }

  // Lv.10: 극축 백색 광자 기둥
  const lv10 = new Group();
  const colOuterMat = new MeshBasicMaterial({ color: 0x4ea885, transparent: true, opacity: 0.28 });
  const colCoreMat = new MeshBasicMaterial({ color: 0xe8f4f8, transparent: true, opacity: 0.85 });
  lv10.add(
    new Mesh(new CylinderGeometry(0.28, 0.28, 9.8, 10, 1, true), colOuterMat),
    new Mesh(new CylinderGeometry(0.09, 0.09, 11.0, 8, 1), colCoreMat),
  );

  root.add(lv2, lv5, lv10);

  // Pre-allocated 4D projection buffers (zero heap allocation per frame)
  const proj3D: Vector3[] = Array.from({ length: 16 }, () => new Vector3());
  const projScale: number[] = new Array<number>(16).fill(1);
  const upVec = new Vector3(0, 1, 0);
  const dirVec = new Vector3();
  const midVec = new Vector3();
  const quat = new Quaternion();
  const unitQuat = new Quaternion();
  const sclVec = new Vector3();
  const mat4 = new Matrix4();

  const updateTesseract4D = (t: number): void => {
    const aXW = t * 0.58;
    const aYW = t * 0.39;
    const aZW = t * 0.28;
    const aXZ = t * 0.14;

    const cXW = Math.cos(aXW), sXW = Math.sin(aXW);
    const cYW = Math.cos(aYW), sYW = Math.sin(aYW);
    const cZW = Math.cos(aZW), sZW = Math.sin(aZW);
    const cXZ = Math.cos(aXZ), sXZ = Math.sin(aXZ);

    const wDist = 2.75;
    const projRadius = 3.15;

    for (let i = 0; i < 16; i += 1) {
      let [x, y, z, w] = TESSERACT_VERTICES_4D[i];

      let nx = x * cXW - w * sXW;
      let nw = x * sXW + w * cXW;
      x = nx; w = nw;

      let ny = y * cYW - w * sYW;
      nw = y * sYW + w * cYW;
      y = ny; w = nw;

      let nz = z * cZW - w * sZW;
      nw = z * sZW + w * cZW;
      z = nz; w = nw;

      nx = x * cXZ - z * sXZ;
      nz = x * sXZ + z * cXZ;
      x = nx; z = nz;

      const factor = projRadius / (wDist - w);
      proj3D[i].set(x * factor, y * factor, z * factor);
      projScale[i] = factor / (projRadius / wDist);

      sclVec.setScalar(0.7 + projScale[i] * 0.5);
      mat4.compose(proj3D[i], unitQuat, sclVec);
      jointSpheres.setMatrixAt(i, mat4);

      sclVec.setScalar(0.52 + projScale[i] * 0.42);
      mat4.compose(proj3D[i], unitQuat, sclVec);
      jointHalos.setMatrixAt(i, mat4);
    }
    jointSpheres.instanceMatrix.needsUpdate = true;
    jointHalos.instanceMatrix.needsUpdate = true;

    for (let e = 0; e < TESSERACT_EDGES.length; e += 1) {
      const [ia, ib] = TESSERACT_EDGES[e];
      const pa = proj3D[ia];
      const pb = proj3D[ib];
      dirVec.subVectors(pb, pa);
      const len = dirVec.length();
      midVec.addVectors(pa, pb).multiplyScalar(0.5);
      dirVec.divideScalar(Math.max(1e-5, len));
      quat.setFromUnitVectors(upVec, dirVec);
      const thick = 0.65 + (projScale[ia] + projScale[ib]) * 0.26;
      sclVec.set(thick, len, thick);
      mat4.compose(midVec, quat, sclVec);
      brassBeams.setMatrixAt(e, mat4);
    }
    brassBeams.instanceMatrix.needsUpdate = true;

    let ptr = 0;
    for (let f = 0; f < TESSERACT_FACES.length; f += 1) {
      const [i0, i1, i2, i3] = TESSERACT_FACES[f];
      const v0 = proj3D[i0];
      const v1 = proj3D[i1];
      const v2 = proj3D[i2];
      const v3 = proj3D[i3];
      facePositions[ptr++] = v0.x; facePositions[ptr++] = v0.y; facePositions[ptr++] = v0.z;
      facePositions[ptr++] = v1.x; facePositions[ptr++] = v1.y; facePositions[ptr++] = v1.z;
      facePositions[ptr++] = v2.x; facePositions[ptr++] = v2.y; facePositions[ptr++] = v2.z;
      facePositions[ptr++] = v0.x; facePositions[ptr++] = v0.y; facePositions[ptr++] = v0.z;
      facePositions[ptr++] = v2.x; facePositions[ptr++] = v2.y; facePositions[ptr++] = v2.z;
      facePositions[ptr++] = v3.x; facePositions[ptr++] = v3.y; facePositions[ptr++] = v3.z;
    }
    facePosAttr.needsUpdate = true;
    faceGeo.computeVertexNormals();
  };

  updateTesseract4D(0);

  return {
    tier: 11,
    root,
    visualRadius: 6.9,
    cameraTargetOffset: [0, 0, 0],
    autoParts: [lv2, lv5, lv10],
    update: (ctx) => {
      const t = ctx.timeSeconds;
      faceMat.uniforms.uTime.value = t;
      singCoronaMat.uniforms.uTime.value = t;
      updateTesseract4D(t);
      singularityGroup.scale.setScalar(1 + Math.sin(t * 3.1) * 0.1);
      singCage.rotation.set(t * 0.4, -t * 0.52, t * 0.28);
      baseSpires.rotation.y = t * 0.08;
      extraSpires.rotation.y = -t * 0.06;
      innerLattice.rotation.set(t * 0.42, -t * 0.34, t * 0.25);
      lensing.update(t, ctx.camera);
    },
  };
};

type DynamicObeliskRingHandle = {
  group: Group;
  setActiveCount: (activeCount: number) => void;
};

/**
 * Pre-allocated dynamic InstancedMesh ring of giant Obelisk Phase Anchor Pylons for Tier 12 infinite hullLevel scaling.
 * Changes active pylon count smoothly with zero memory allocations or leaks.
 */
const buildDynamicObeliskPylonRing = (
  p: HullPalette,
  maxCount: number,
  orbitRadius: number,
  pylonHeight: number,
  yWave: number,
  tiltX: number,
  tiltZ: number,
): DynamicObeliskRingHandle => {
  const group = new Group();
  group.rotation.set(tiltX, 0, tiltZ);

  const bodyGeo = new CylinderGeometry(0.08, 0.36, pylonHeight, 4, 1);
  const collarGeo = new TorusGeometry(0.34, 0.048, 5, 4);
  collarGeo.rotateX(Math.PI / 2);
  const tipGeo = new OctahedronGeometry(0.26, 0);

  const bodies = new InstancedMesh(bodyGeo, p.obsidianArmor, maxCount);
  const collars = new InstancedMesh(collarGeo, p.goldTrim, maxCount);
  const tips = new InstancedMesh(tipGeo, p.platinumGlow, maxCount);
  group.add(bodies, collars, tips);

  const mat4 = new Matrix4();
  const pos = new Vector3();
  const quat = new Quaternion();
  const yAxis = new Vector3(0, 1, 0);
  const scl = new Vector3(1, 1, 1);

  const setActiveCount = (rawCount: number): void => {
    const count = Math.max(0, Math.min(maxCount, Math.floor(rawCount)));
    bodies.count = count;
    collars.count = count;
    tips.count = count;
    group.visible = count > 0;
    if (count === 0) return;

    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const y = (i % 2 === 0 ? 1 : -1) * yWave;
      pos.set(Math.cos(a) * orbitRadius, y, Math.sin(a) * orbitRadius);
      quat.setFromAxisAngle(yAxis, -a + Math.PI / 4);
      mat4.compose(pos, quat, scl);
      bodies.setMatrixAt(i, mat4);

      pos.y = y + pylonHeight * 0.16;
      mat4.compose(pos, quat, scl);
      collars.setMatrixAt(i, mat4);

      pos.y = y + pylonHeight * 0.58;
      mat4.compose(pos, quat, scl);
      tips.setMatrixAt(i, mat4);
    }
    bodies.instanceMatrix.needsUpdate = true;
    collars.instanceMatrix.needsUpdate = true;
    tips.instanceMatrix.needsUpdate = true;
  };

  setActiveCount(0);
  return { group, setActiveCount };
};

/**
 * [Tier 12] 백색 지평선 공명체 (White Horizon Resonator — Infinite hullLevel Expansion)
 * - Pure-White Event Horizon Sphere + View-Angle Einstein Gravitational Lensing Halo
 * - 5-Layer Astronomical Astrolabe Brushed-Brass Metric Gimbals precessing on 5 axes
 * - Infinite hullLevel-driven Obelisk Phase Anchor Pylons (4 multi-tier orbital shells, up to 168 obelisks)
 *   + up to 120 glowing Orbital Resonance Nodes (InstancedMesh) scaling on every single hullLevel upgrade!
 */
const buildTier12Hull = (p: HullPalette): HullStageNode => {
  const root = new Group();

  // 1. Central Pure-White Event Horizon Sphere + Platinum-Brass Corona + Meridian Cage
  const horizonSphere = new Mesh(new SphereGeometry(1.75, 44, 34), p.whiteHorizonMaterial);
  const horizonCoronaMat = createCoronaMaterial([0.96, 0.98, 1.0]);
  const horizonCorona = new Mesh(new SphereGeometry(2.65, 32, 24), horizonCoronaMat);
  const meridianCage = createEdgesFromTempGeometry(new IcosahedronGeometry(2.18, 1), p.brassEdge, 14);
  root.add(horizonSphere, horizonCorona, meridianCage);

  // Subtle vertical white horizon rift accent
  const whiteRiftMat = createVerticalRiftMaterial();
  (whiteRiftMat.uniforms.uTint.value as Color).setHex(0xe8f4f8);
  const poleRift = new Mesh(new PlaneGeometry(1.15, 4.7), whiteRiftMat);
  const poleRiftCross = new Mesh(new PlaneGeometry(1.15, 4.7), whiteRiftMat);
  poleRiftCross.rotation.y = Math.PI / 2;
  root.add(poleRift, poleRiftCross);

  // 2. VIEW-ANGLE EINSTEIN GRAVITATIONAL LENSING HALO (Shader 4b)
  const einsteinHaloMat = createEinsteinLensingHaloMaterial();
  const einsteinHaloMesh = new Mesh(new PlaneGeometry(16.2, 16.2, 1, 1), einsteinHaloMat);
  einsteinHaloMesh.renderOrder = 3;
  root.add(einsteinHaloMesh);

  // Secondary Outer Multi-Einstein Lensing Field (revealed at Lv.15+)
  const outerLensing = buildSpacetimeLensingField({
    tier: 12,
    radius: 11.8,
    tintHex: 0xe0be72,
  });
  outerLensing.group.visible = false;
  root.add(outerLensing.group);

  // 3. FIVE-LAYER ASTRONOMICAL ASTROLABE BRUSHED-BRASS METRIC GIMBALS
  const gimbals: ReadonlyArray<{
    group: Group;
    baseX: number;
    baseY: number;
    baseZ: number;
    speedX: number;
    speedY: number;
    speedZ: number;
  }> = [
    { group: buildAstrolabeMetricRing(p, 2.88, 0.082, 16, true), baseX: 0.35, baseY: 0, baseZ: 0.1, speedX: 0.32, speedY: 0.2, speedZ: 0.28 },
    { group: buildAstrolabeMetricRing(p, 3.68, 0.092, 20, true), baseX: Math.PI / 2 - 0.32, baseY: 0.4, baseZ: -0.15, speedX: -0.22, speedY: 0.26, speedZ: -0.18 },
    { group: buildAstrolabeMetricRing(p, 4.52, 0.102, 24, true), baseX: 0.22, baseY: -0.5, baseZ: 0.38, speedX: 0.16, speedY: -0.19, speedZ: 0.22 },
    { group: buildAstrolabeMetricRing(p, 5.42, 0.112, 30, true), baseX: -0.48, baseY: 0.8, baseZ: -0.24, speedX: -0.14, speedY: 0.15, speedZ: -0.16 },
    { group: buildAstrolabeMetricRing(p, 6.38, 0.122, 36, true), baseX: Math.PI / 2 + 0.26, baseY: -0.3, baseZ: 0.18, speedX: 0.1, speedY: -0.12, speedZ: 0.13 },
  ];
  for (const g of gimbals) {
    root.add(g.group);
  }

  // 4. INFINITE hullLevel-DRIVEN OBELISK PHASE ANCHOR PYLONS (4 Multi-Tier Orbital Bands via InstancedMesh)
  const pylonBand1 = buildDynamicObeliskPylonRing(p, 24, 7.45, 2.55, 0.62, 0.06, -0.05);
  const pylonBand2 = buildDynamicObeliskPylonRing(p, 32, 9.25, 2.95, 0.95, 0.26, -0.18);
  const pylonBand3 = buildDynamicObeliskPylonRing(p, 48, 11.35, 3.45, 1.38, -0.34, 0.24);
  const pylonBand4 = buildDynamicObeliskPylonRing(p, 64, 13.65, 4.05, 1.85, 0.42, 0.3);
  root.add(pylonBand1.group, pylonBand2.group, pylonBand3.group, pylonBand4.group);

  // 5. INFINITE hullLevel-DRIVEN ORBITAL RESONANCE NODES (up to 120 glowing nodes + brass collars via InstancedMesh)
  const maxNodes = 120;
  const nodeCoreGeo = new OctahedronGeometry(0.18, 0);
  const nodeRingGeo = new TorusGeometry(0.32, 0.03, 5, 10);
  const nodeCores = new InstancedMesh(nodeCoreGeo, p.jadeGlow, maxNodes);
  const nodeRings = new InstancedMesh(nodeRingGeo, p.goldTrim, maxNodes);
  const nodeOrbitGroup = new Group();
  nodeOrbitGroup.add(nodeCores, nodeRings);
  root.add(nodeOrbitGroup);

  const nodeMat4 = new Matrix4();
  const nodePos = new Vector3();
  const nodeQuat = new Quaternion();
  const nodeScl = new Vector3(1, 1, 1);

  const updateResonanceNodes = (activeCount: number): void => {
    const count = Math.max(8, Math.min(maxNodes, Math.floor(activeCount)));
    nodeCores.count = count;
    nodeRings.count = count;

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i += 1) {
      const band = i < 24 ? 0 : i < 56 ? 1 : i < 92 ? 2 : 3;
      const bandR = band === 0 ? 7.05 : band === 1 ? 8.65 : band === 2 ? 10.65 : 12.85;
      const a = i * goldenAngle;
      const elev = Math.sin(i * 1.37) * (1.2 + band * 0.75);
      nodePos.set(Math.cos(a) * bandR, elev, Math.sin(a) * bandR);
      nodeQuat.setFromAxisAngle(new Vector3(0, 1, 0), -a);
      nodeScl.setScalar(0.85 + (i % 3) * 0.22);
      nodeMat4.compose(nodePos, nodeQuat, nodeScl);
      nodeCores.setMatrixAt(i, nodeMat4);
      nodeRings.setMatrixAt(i, nodeMat4);
    }
    nodeCores.instanceMatrix.needsUpdate = true;
    nodeRings.instanceMatrix.needsUpdate = true;
  };

  // 6. MILESTONE NON-EUCLIDEAN PHASE RESONANCE ARCS & POLAR PHOTON AXIS
  const buildPhaseArcRing = (
    radius: number,
    arcCount: number,
    tiltX: number,
    tiltZ: number,
  ): Group => {
    const g = new Group();
    g.rotation.set(tiltX, 0, tiltZ);
    const arcGeo = new TorusGeometry(radius, 0.12, 6, 20, Math.PI * 0.36);
    const wireGeo = new EdgesGeometry(arcGeo, 18);
    for (let i = 0; i < arcCount; i += 1) {
      const seg = new Group();
      seg.rotation.y = (i / arcCount) * Math.PI * 2;
      const m = new Mesh(arcGeo, p.metricResonanceMaterial);
      m.rotation.x = Math.PI / 2;
      const w = new LineSegments(wireGeo, p.brassEdge);
      w.rotation.x = Math.PI / 2;
      seg.add(m, w);
      g.add(seg);
    }
    return g;
  };

  const phaseArcInner = buildPhaseArcRing(8.2, 4, 0.28, -0.18);
  const phaseArcMid = buildPhaseArcRing(10.2, 6, -0.44, 0.32);
  const phaseArcOuter = buildPhaseArcRing(12.4, 6, 0.36, -0.48);

  const polarAxis = new Group();
  const beamOuter = new MeshBasicMaterial({ color: 0x4ea885, transparent: true, opacity: 0.26 });
  const beamCore = new MeshBasicMaterial({ color: 0xe8f4f8, transparent: true, opacity: 0.86 });
  polarAxis.add(
    new Mesh(new CylinderGeometry(0.32, 0.32, 15.2, 10, 1, true), beamOuter),
    new Mesh(new CylinderGeometry(0.11, 0.11, 16.8, 8, 1), beamCore),
  );
  for (const sign of [1, -1] as const) {
    addOutlinedPart(polarAxis, new OctahedronGeometry(0.95, 0), p.platinumGlow, [0, sign * 7.2, 0], [0, 0, 0], p.brassEdge);
    addOutlinedPart(polarAxis, new TorusGeometry(2.05, 0.08, 6, 18), p.goldTrim, [0, sign * 6.4, 0], [Math.PI / 2, 0, 0], p.brassEdge);
  }

  phaseArcInner.visible = false;
  phaseArcMid.visible = false;
  phaseArcOuter.visible = false;
  polarAxis.visible = false;
  root.add(phaseArcInner, phaseArcMid, phaseArcOuter, polarAxis);

  let currentHullLevel = 1;
  let currentAutoTier = 0;

  const applyInfiniteScaling = (level: number, autoTier: number): void => {
    currentHullLevel = Math.max(1, Math.floor(level));
    currentAutoTier = Math.max(0, Math.floor(autoTier));

    // Per-level incremental obelisk pylon growth across 4 orbital layers
    const b1Count = Math.min(24, 6 + (currentHullLevel - 1) * 2);
    const b2Count = currentHullLevel >= 4 ? Math.min(32, 6 + (currentHullLevel - 4) * 2) : 0;
    const b3Count = currentHullLevel >= 10 ? Math.min(48, 8 + (currentHullLevel - 10) * 2) : 0;
    const b4Count = currentHullLevel >= 20 ? Math.min(64, 10 + (currentHullLevel - 20) * 2) : 0;

    pylonBand1.setActiveCount(b1Count);
    pylonBand2.setActiveCount(b2Count);
    pylonBand3.setActiveCount(b3Count);
    pylonBand4.setActiveCount(b4Count);

    // Per-level incremental orbital resonance nodes (12 -> 120)
    updateResonanceNodes(10 + currentHullLevel * 3);

    // Milestone structural layers
    phaseArcInner.visible = currentHullLevel >= 3 || currentAutoTier >= 1;
    phaseArcMid.visible = currentHullLevel >= 12 || currentAutoTier >= 4;
    outerLensing.group.visible = currentHullLevel >= 15 || currentAutoTier >= 5;
    polarAxis.visible = currentHullLevel >= 25 || currentAutoTier >= 7;
    phaseArcOuter.visible = currentHullLevel >= 35 || currentAutoTier >= 9;

    const haloScale = 1 + Math.min(0.68, (currentHullLevel - 1) * 0.015);
    einsteinHaloMesh.scale.setScalar(haloScale);
    einsteinHaloMat.uniforms.uBoost.value = 1 + Math.min(0.35, currentAutoTier * 0.04);
    if (outerLensing.group.visible) {
      outerLensing.setRadiusScale(1 + Math.min(0.45, Math.max(0, currentAutoTier - 4) * 0.07));
    }
  };

  applyInfiniteScaling(1, 0);

  const getVisualRadius = (): number => {
    if (currentHullLevel >= 20) return 14.8 + Math.min(1.6, (currentHullLevel - 20) * 0.04);
    if (currentHullLevel >= 10) return 12.2 + (currentHullLevel - 10) * 0.14;
    if (currentHullLevel >= 4) return 10.0 + (currentHullLevel - 4) * 0.22;
    return 8.35 + (currentHullLevel - 1) * 0.3;
  };

  // Zero-GC camera alignment buffers for view-angle Einstein Lensing Halo
  const parentWorldQuat = new Quaternion();
  const invParentQuat = new Quaternion();

  return {
    tier: 12,
    root,
    visualRadius: 8.35,
    cameraTargetOffset: [0, 0, 0],
    setAutoExpansionTier: (autoTier) => applyInfiniteScaling(currentHullLevel, autoTier),
    setHullLevel: (level, autoTier) => applyInfiniteScaling(level, autoTier),
    getVisualRadius,
    update: (ctx) => {
      const t = ctx.timeSeconds;
      horizonCoronaMat.uniforms.uTime.value = t;
      whiteRiftMat.uniforms.uTime.value = t;
      einsteinHaloMat.uniforms.uTime.value = t;

      // Update view-angle Einstein lensing halo billboard & gravitational shear direction from active camera
      if (ctx.camera) {
        root.getWorldQuaternion(parentWorldQuat);
        invParentQuat.copy(parentWorldQuat).invert();
        einsteinHaloMesh.quaternion.copy(invParentQuat).multiply(ctx.camera.quaternion);
        const camPos = ctx.camera.position;
        einsteinHaloMat.uniforms.uViewAngle.value =
          Math.atan2(camPos.z, camPos.x) + Math.atan2(camPos.y, Math.hypot(camPos.x, camPos.z)) * 0.5;
      }

      // 5-Axis Astronomical Astrolabe Precession
      meridianCage.rotation.set(t * 0.18, t * 0.24, -t * 0.12);
      for (const g of gimbals) {
        g.group.rotation.set(
          g.baseX + Math.sin(t * g.speedX) * 0.35 + t * g.speedX * 0.28,
          g.baseY + t * g.speedY,
          g.baseZ + t * g.speedZ,
        );
      }

      // Multi-tier obelisk pylon bands & orbital resonance nodes counter-orbiting majestically
      pylonBand1.group.rotation.y = t * 0.085;
      if (pylonBand2.group.visible) pylonBand2.group.rotation.y = -t * 0.068;
      if (pylonBand3.group.visible) pylonBand3.group.rotation.y = t * 0.052;
      if (pylonBand4.group.visible) pylonBand4.group.rotation.y = -t * 0.04;
      nodeOrbitGroup.rotation.y = -t * 0.095;
      nodeOrbitGroup.rotation.z = Math.sin(t * 0.22) * 0.06;

      if (phaseArcInner.visible) phaseArcInner.rotation.y = t * 0.12;
      if (phaseArcMid.visible) phaseArcMid.rotation.y = -t * 0.085;
      if (phaseArcOuter.visible) phaseArcOuter.rotation.y = t * 0.055;
      if (polarAxis.visible) polarAxis.rotation.y = t * 0.1;

      if (outerLensing.group.visible) {
        outerLensing.update(t * 1.1, ctx.camera);
      }
    },
  };
};

/**
 * EPOCH IV — Tuning Hull Factory (Tiers 10~12)
 */
export const buildTuningTier = (tier: 10 | 11 | 12, p: HullPalette): HullStageNode => {
  if (tier === 10) return buildTier10Hull(p);
  if (tier === 11) return buildTier11Hull(p);
  return buildTier12Hull(p);
};
