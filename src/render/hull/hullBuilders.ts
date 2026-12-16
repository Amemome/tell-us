import {
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  Object3D,
  Points,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
  type Camera,
  type Material,
  type Texture,
} from 'three';
import type { HullTier } from '../../sim/state';
import type { SharedHullPalette } from './hullMaterials';

export type HullPalette = SharedHullPalette;

export type HullAnimationContext = {
  dt: number;
  timeSeconds: number;
  camera?: Camera;
  /** 0.2 when anchored, 1.0 when cruising, up to 1.35 at high transit speed */
  thrustFactor: number;
  isAnchored: boolean;
};

export type HullStageNode = {
  tier: HullTier;
  root: Group;
  /** Normalized visual bounding radius used by ViewportCameraRig for framing */
  visualRadius: number;
  /** Optional local camera look-at offset [x, y, z] */
  cameraTargetOffset?: readonly [number, number, number];
  /** Tiers 1~11: 3 auto-expansion part groups revealed at Lv.2, Lv.5, Lv.10 */
  autoParts?: readonly [Group, Group, Group];
  /** Optional callback for dynamic expansion scaling (e.g. Tier 12 infinite layers) */
  setAutoExpansionTier?: (autoTier: number) => void;
  /** Optional fine-grained hullLevel hook (e.g. Tier 12 per-level pylon & orbital node scaling) */
  setHullLevel?: (hullLevel: number, autoTier: number) => void;
  /** Dynamic radius getter when expansion alters hull bounds (Tier 12) */
  getVisualRadius?: () => number;
  update?: (ctx: HullAnimationContext) => void;
};

export const addOutlinedPart = (
  targetGroup: Group,
  geometry: BufferGeometry,
  material: Material,
  position: [number, number, number],
  rotation: [number, number, number],
  edgeMaterial: LineBasicMaterial,
  thresholdAngle = 22,
): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);

  const edges = new LineSegments(new EdgesGeometry(geometry, thresholdAngle), edgeMaterial);
  edges.position.copy(mesh.position);
  edges.rotation.copy(mesh.rotation);

  targetGroup.add(mesh, edges);
  return mesh;
};

/**
 * Creates a LineSegments wireframe from a temporary source geometry and immediately disposes
 * the temporary source geometry so no unattached BufferGeometry leaks.
 */
export const createEdgesFromTempGeometry = (
  tempGeometry: BufferGeometry,
  edgeMaterial: LineBasicMaterial,
  thresholdAngle = 16,
): LineSegments => {
  const edges = new LineSegments(new EdgesGeometry(tempGeometry, thresholdAngle), edgeMaterial);
  tempGeometry.dispose();
  return edges;
};

/**
 * Creates a centered chamfered octagonal ExtrudeGeometry aligned along the Z axis.
 */
export const createOctagonalHullGeometry = (
  halfW: number,
  halfH: number,
  length: number,
  chamfer = 0.34,
  bevelSize = 0.06,
): ExtrudeGeometry => {
  const cx = halfW * chamfer;
  const cy = halfH * chamfer;
  const shape = new Shape();
  shape.moveTo(-halfW + cx, -halfH);
  shape.lineTo(halfW - cx, -halfH);
  shape.lineTo(halfW, -halfH + cy);
  shape.lineTo(halfW, halfH - cy);
  shape.lineTo(halfW - cx, halfH);
  shape.lineTo(-halfW + cx, halfH);
  shape.lineTo(-halfW, halfH - cy);
  shape.lineTo(-halfW, -halfH + cy);
  shape.closePath();

  const geo = new ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize * 1.15,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
};

/**
 * Creates a sleek hard-SF beveled wedge/delta hull ExtrudeGeometry aligned along Z (bow at +Z).
 */
export const createWedgeHullGeometry = (
  aftHalfW: number,
  bowHalfW: number,
  length: number,
  thickness: number,
  bevel = 0.08,
): ExtrudeGeometry => {
  const hl = length * 0.5;
  const shape = new Shape();
  shape.moveTo(-aftHalfW, -hl);
  shape.lineTo(aftHalfW, -hl);
  shape.lineTo(aftHalfW * 0.92, -hl * 0.25);
  shape.lineTo(bowHalfW, hl * 0.86);
  shape.lineTo(0, hl);
  shape.lineTo(-bowHalfW, hl * 0.86);
  shape.lineTo(-aftHalfW * 0.92, -hl * 0.25);
  shape.closePath();

  const geo = new ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
  });
  // Extrude is in XY with depth along +Z; rotate so width is X, thickness is Y, bow is +Z
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
};

/**
 * Creates a smooth parabolic aerospace bell engine nozzle via LatheGeometry.
 * Throat at y = +0.26*scale, exit bell lip at y = -0.34*scale.
 */
export const createBellNozzleGeometry = (scale = 1): LatheGeometry => {
  const pts: Vector2[] = [
    new Vector2(0.14 * scale, 0.26 * scale),
    new Vector2(0.19 * scale, 0.14 * scale),
    new Vector2(0.16 * scale, 0.04 * scale),
    new Vector2(0.24 * scale, -0.08 * scale),
    new Vector2(0.32 * scale, -0.22 * scale),
    new Vector2(0.36 * scale, -0.34 * scale),
    new Vector2(0.32 * scale, -0.34 * scale),
    new Vector2(0.22 * scale, -0.14 * scale),
    new Vector2(0.13 * scale, 0.04 * scale),
  ];
  const geo = new LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
};

/**
 * Attaches a LatheGeometry parabolic bell thruster + glowing throat + custom Fresnel/noise ion plume
 * pointing rearward along -Z.
 */
export const addThrusterNozzle = (
  targetGroup: Group,
  p: HullPalette,
  position: [number, number, number],
  scale = 1,
): void => {
  const [x, y, z] = position;
  const bellGeo = createBellNozzleGeometry(scale);
  const bell = new Mesh(bellGeo, p.darkFrame);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(x, y, z);

  // Brushed brass nozzle strengthening collar
  const collar = new Mesh(
    new CylinderGeometry(0.22 * scale, 0.24 * scale, 0.1 * scale, 12, 1),
    p.goldTrim,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(x, y, z + 0.06 * scale);

  // Glowing inner ion throat disc
  const throat = new Mesh(
    new CylinderGeometry(0.18 * scale, 0.18 * scale, 0.05 * scale, 12, 1),
    p.jadeGlow,
  );
  throat.rotation.x = Math.PI / 2;
  throat.position.set(x, y, z - 0.18 * scale);

  // Plume cone: CylinderGeometry has uv.y = 1 at +Y (top/radiusTop) and uv.y = 0 at -Y (bottom/radiusBottom).
  // Rotating +Math.PI/2 around X puts +Y toward +Z (nozzle exit) and -Y toward -Z (exhaust tail).
  const plumeLen = 1.45 * scale;
  const plume = new Mesh(
    new CylinderGeometry(0.24 * scale, 0.03 * scale, plumeLen, 14, 4, true),
    p.flameMaterial,
  );
  plume.rotation.x = Math.PI / 2;
  plume.position.set(x, y, z - 0.3 * scale - plumeLen * 0.5);

  targetGroup.add(bell, collar, throat, plume);
};

export const createRingInstancedParts = (
  geometry: BufferGeometry,
  material: Material,
  count: number,
  radius: number,
  options: {
    plane?: 'xy' | 'xz';
    offsetAxis?: number;
    radialTilt?: number;
    scale?: [number, number, number];
  } = {},
): InstancedMesh => {
  const mesh = new InstancedMesh(geometry, material, count);
  const dummy = new Object3D();
  const plane = options.plane ?? 'xy';
  const offsetAxis = options.offsetAxis ?? 0;
  const radialTilt = options.radialTilt ?? 0;
  const [sx, sy, sz] = options.scale ?? [1, 1, 1];

  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    if (plane === 'xy') {
      dummy.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, offsetAxis);
      dummy.rotation.set(radialTilt, 0, angle);
    } else {
      dummy.position.set(Math.cos(angle) * radius, offsetAxis, Math.sin(angle) * radius);
      dummy.rotation.set(radialTilt, -angle, 0);
    }
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
};

/**
 * Batches an arbitrary list of 3D point-to-point structural beams/trusses into a single InstancedMesh.
 */
export const createStrutInstancedMesh = (
  segments: ReadonlyArray<readonly [Vector3, Vector3]>,
  radius: number,
  material: Material,
  radialSegments = 6,
): InstancedMesh => {
  const geo = new CylinderGeometry(radius, radius, 1, radialSegments, 1);
  const inst = new InstancedMesh(geo, material, segments.length);
  const up = new Vector3(0, 1, 0);
  const dir = new Vector3();
  const mid = new Vector3();
  const quat = new Quaternion();
  const scl = new Vector3();
  const mat = new Matrix4();

  for (let i = 0; i < segments.length; i += 1) {
    const [a, b] = segments[i];
    dir.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) {
      scl.set(0, 0, 0);
      mat.compose(a, quat.identity(), scl);
    } else {
      mid.addVectors(a, b).multiplyScalar(0.5);
      dir.divideScalar(len);
      quat.setFromUnitVectors(up, dir);
      scl.set(1, len, 1);
      mat.compose(mid, quat, scl);
    }
    inst.setMatrixAt(i, mat);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
};

/**
 * Thoroughly disposes every BufferGeometry and every non-shared Material/Texture inside a hull stage group.
 * Shared palette materials & procedural CanvasTextures are preserved across tier swaps.
 */
export const disposeStageResources = (root: Group, palette: HullPalette): void => {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();

  const collectMaterialTextures = (mat: Material): void => {
    const record = mat as unknown as Record<string, unknown>;
    const texKeys = [
      'map',
      'bumpMap',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'emissiveMap',
      'alphaMap',
      'aoMap',
    ];
    for (const key of texKeys) {
      const val = record[key];
      if (val && typeof val === 'object' && 'isTexture' in val) {
        const tex = val as Texture;
        if (!palette.allTextures.has(tex)) {
          textures.add(tex);
        }
      }
    }
  };

  root.traverse((obj) => {
    if (
      obj instanceof InstancedMesh ||
      obj instanceof Mesh ||
      obj instanceof LineSegments ||
      obj instanceof Line ||
      obj instanceof Points
    ) {
      geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!palette.allMaterials.has(m as never)) {
          materials.add(m);
          collectMaterialTextures(m);
        }
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  root.clear();
};
