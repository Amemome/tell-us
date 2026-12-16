import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import type { BridgeControlMode, BridgeModeId, RadarNodeKind } from '../sim/state';

export const MAX_SCOUT_DRONES = 28;
export const MAX_BORE_DRONES = 20;
export const MAX_HARVESTER_DRONES = 16;
export const MAX_SIPHON_DRONES = 8;
export const MAX_TOTAL_DRONES =
  MAX_SCOUT_DRONES + MAX_BORE_DRONES + MAX_HARVESTER_DRONES + MAX_SIPHON_DRONES; // 72

const MAX_LASER_BEAMS = 128;
const MAX_SPARK_PARTICLES = 240;

const HIGH_GRAVITY_KINDS: ReadonlySet<RadarNodeKind> = new Set([
  'neutron-star',
  'magnetar-binary',
  'black-hole',
  'starn',
  'metric-rift',
]);

export type SwarmCelestialTarget = {
  position: Vector3;
  kind: RadarNodeKind;
  radius: number;
  isDocked: boolean;
  isHighGravity: boolean;
};

export type MiningSwarmUpdateInput = {
  dt: number;
  timeSeconds: number;
  hullPosition: Vector3;
  hullQuaternion: Quaternion;
  hullVisualRadius: number;
  hullTier: number;
  shipSizeMultiplier?: number;
  autonomousHarvestActive?: boolean;
  techLevels?: Readonly<Record<string, number>>;
  bridgeMode?: BridgeModeId;
  bridgeControlMode?: BridgeControlMode;
  isDocked?: boolean;
  targets: readonly SwarmCelestialTarget[];
  /** Optional debug override for direct level inspection */
  overrideMiningLevel?: number;
  overrideDroneLevel?: number;
};

export type SwarmClassCounts = {
  scout: number;
  bore: number;
  harvester: number;
  siphon: number;
  total: number;
  maxTargets: number;
  miningLevel: number;
  droneLevel: number;
};

/**
 * Reads highest unlocked stage (0..maxStage) for a tech tree from GameState.techLevels.
 */
export const getTechTreeStageLevel = (
  techLevels: Readonly<Record<string, number>> | undefined,
  treeId: string,
  maxStage: number,
): number => {
  if (!techLevels) return 0;
  let highest = 0;
  for (let stage = 1; stage <= maxStage; stage += 1) {
    if ((techLevels[`${treeId}:${stage}`] ?? 0) >= 1) {
      highest = stage;
    }
  }
  return highest;
};

/**
 * Computes active counts for each of the 4 specialized mining drone classes from techLevels & hullTier.
 * Starts at Lv.0 with 4 Scout Extractors and progressively unlocks & scales up to 72 total drones.
 */
export const computeSwarmClassCounts = (
  techLevels: Readonly<Record<string, number>> | undefined,
  hullTier: number,
  overrideMiningLevel?: number,
  overrideDroneLevel?: number,
): SwarmClassCounts => {
  const miningLevel =
    typeof overrideMiningLevel === 'number'
      ? Math.max(0, Math.min(6, Math.floor(overrideMiningLevel)))
      : getTechTreeStageLevel(techLevels, 'mining-capture', 6);
  const droneLevel =
    typeof overrideDroneLevel === 'number'
      ? Math.max(0, Math.min(5, Math.floor(overrideDroneLevel)))
      : getTechTreeStageLevel(techLevels, 'drones-exploration', 5);
  const clampedHull = Math.max(1, Math.min(12, Math.floor(hullTier)));

  // Class 1: Scout Extractor — always unlocked, starts at 4 at Lv.0, scales up to 28
  const scout = Math.min(
    MAX_SCOUT_DRONES,
    4 + droneLevel * 4 + Math.max(0, miningLevel - 1) * 1,
  );

  // Class 2: Heavy Bore Rig — unlocks at mining-capture >= 2 OR drones-exploration >= 1 (max 20)
  const boreUnlocked = miningLevel >= 2 || droneLevel >= 1;
  const bore = boreUnlocked
    ? Math.min(
        MAX_BORE_DRONES,
        3 + droneLevel * 3 + Math.max(0, miningLevel - 2) * 1,
      )
    : 0;

  // Class 3: Spectrum Harvester — unlocks at drones-exploration >= 3 OR hullTier >= 4 (max 16)
  const harvesterUnlocked = droneLevel >= 3 || clampedHull >= 4;
  const harvester = harvesterUnlocked
    ? Math.min(
        MAX_HARVESTER_DRONES,
        2 + droneLevel * 2 + Math.floor(Math.max(0, clampedHull - 3) * 0.6),
      )
    : 0;

  // Class 4: Singularity Siphon — unlocks at mining-capture >= 5 AND hullTier >= 7 (max 8)
  const siphonUnlocked = miningLevel >= 5 && clampedHull >= 7;
  const siphon = siphonUnlocked
    ? Math.min(
        MAX_SIPHON_DRONES,
        2 + Math.floor(droneLevel * 0.9) + Math.floor((clampedHull - 7) * 0.5),
      )
    : 0;

  const maxTargets = Math.min(5, 1 + droneLevel);

  return {
    scout,
    bore,
    harvester,
    siphon,
    total: scout + bore + harvester + siphon,
    maxTargets,
    miningLevel,
    droneLevel,
  };
};

// ============================================================================
// Pure Three.js Composite Geometry Merger (with per-part vertex colors!)
// ============================================================================
type ColoredGeoPart = {
  geometry: BufferGeometry;
  colorHex: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
};

const mergeColoredParts = (parts: readonly ColoredGeoPart[]): BufferGeometry => {
  const mat = new Matrix4();
  const quat = new Quaternion();
  const euler = new Euler();
  const pos = new Vector3();
  const scl = new Vector3();
  const col = new Color();

  const nonIndexedParts: Array<{ geo: BufferGeometry; color: Color }> = [];
  let totalVertices = 0;

  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    part.geometry.dispose();

    pos.set(...(part.position ?? [0, 0, 0]));
    scl.set(...(part.scale ?? [1, 1, 1]));
    const [rx, ry, rz] = part.rotation ?? [0, 0, 0];
    euler.set(rx, ry, rz);
    quat.setFromEuler(euler);
    mat.compose(pos, quat, scl);
    g.applyMatrix4(mat);
    g.computeVertexNormals();

    const posAttr = g.getAttribute('position');
    totalVertices += posAttr.count;
    nonIndexedParts.push({ geo: g, color: col.setHex(part.colorHex).clone() });
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const colors = new Float32Array(totalVertices * 3);

  let vOffset = 0;
  for (const { geo, color } of nonIndexedParts) {
    const pAttr = geo.getAttribute('position');
    const nAttr = geo.getAttribute('normal');
    const count = pAttr.count;
    for (let i = 0; i < count; i += 1) {
      const o = (vOffset + i) * 3;
      positions[o] = pAttr.getX(i);
      positions[o + 1] = pAttr.getY(i);
      positions[o + 2] = pAttr.getZ(i);
      normals[o] = nAttr.getX(i);
      normals[o + 1] = nAttr.getY(i);
      normals[o + 2] = nAttr.getZ(i);
      colors[o] = color.r;
      colors[o + 1] = color.g;
      colors[o + 2] = color.b;
    }
    vOffset += count;
    geo.dispose();
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return merged;
};

// Palette hex constants matching observatory astrolabe & brushed brass theme
const TITANIUM_DARK = 0x1c272f;
const TITANIUM_MID = 0x2f404c;
const BRASS_TRIM = 0xcfa95b;
const JADE_ACCENT = 0x4ea885;
const PLATINUM_ACCENT = 0xf5ebd6;

/**
 * Class 1: Scout Extractor — sleek twin-boom wedge probe + central forward focusing needle (+Z nose).
 */
const createScoutExtractorGeometry = (): BufferGeometry =>
  mergeColoredParts([
    // Central slim fuselage core
    { geometry: new BoxGeometry(0.11, 0.065, 0.28), colorHex: TITANIUM_DARK, position: [0, 0, -0.02] },
    // Port & starboard swept twin booms
    { geometry: new BoxGeometry(0.048, 0.045, 0.34), colorHex: TITANIUM_MID, position: [-0.11, 0, 0.04], rotation: [0, 0.14, 0] },
    { geometry: new BoxGeometry(0.048, 0.045, 0.34), colorHex: TITANIUM_MID, position: [0.11, 0, 0.04], rotation: [0, -0.14, 0] },
    // Brushed brass cross-bridge & twin boom leading rails
    { geometry: new BoxGeometry(0.26, 0.028, 0.065), colorHex: BRASS_TRIM, position: [0, 0.02, -0.04] },
    { geometry: new BoxGeometry(0.025, 0.055, 0.16), colorHex: BRASS_TRIM, position: [-0.12, 0.01, -0.08] },
    { geometry: new BoxGeometry(0.025, 0.055, 0.16), colorHex: BRASS_TRIM, position: [0.12, 0.01, -0.08] },
    // Forward central precision focusing needle + jade emitter tip
    { geometry: new CylinderGeometry(0.012, 0.036, 0.24, 6, 1), colorHex: BRASS_TRIM, position: [0, 0, 0.22], rotation: [Math.PI / 2, 0, 0] },
    { geometry: new OctahedronGeometry(0.028, 0), colorHex: JADE_ACCENT, position: [0, 0, 0.35] },
    // Aft micro-ion engine glow
    { geometry: new BoxGeometry(0.06, 0.04, 0.04), colorHex: JADE_ACCENT, position: [0, 0, -0.17] },
  ]);

/**
 * Class 2: Heavy Bore Rig — hexagonal armored drum core + twin conical drill nozzles + 4 brass radiator fins.
 */
const createHeavyBoreRigGeometry = (): BufferGeometry =>
  mergeColoredParts([
    // Heavy hexagonal armored drum chassis
    { geometry: new CylinderGeometry(0.16, 0.19, 0.36, 6, 1), colorHex: TITANIUM_DARK, position: [0, 0, -0.04], rotation: [Math.PI / 2, 0, Math.PI / 6] },
    // Forward reinforced brass collar bulkhead
    { geometry: new TorusGeometry(0.17, 0.028, 6, 6), colorHex: BRASS_TRIM, position: [0, 0, 0.12] },
    // Twin forward conical bore drill nozzles (+Z)
    { geometry: new ConeGeometry(0.068, 0.24, 8, 1), colorHex: BRASS_TRIM, position: [-0.075, 0, 0.26], rotation: [Math.PI / 2, 0, 0] },
    { geometry: new ConeGeometry(0.068, 0.24, 8, 1), colorHex: BRASS_TRIM, position: [0.075, 0, 0.26], rotation: [Math.PI / 2, 0, 0] },
    // Central jade fracture emitter lens between twin drills
    { geometry: new CylinderGeometry(0.035, 0.045, 0.08, 6, 1), colorHex: JADE_ACCENT, position: [0, 0, 0.18], rotation: [Math.PI / 2, 0, 0] },
    // 4 lateral brushed-brass radiator fins in X-pattern
    { geometry: new BoxGeometry(0.24, 0.024, 0.24), colorHex: BRASS_TRIM, position: [0.22, 0.14, -0.08], rotation: [0, 0, 0.58] },
    { geometry: new BoxGeometry(0.24, 0.024, 0.24), colorHex: BRASS_TRIM, position: [-0.22, 0.14, -0.08], rotation: [0, 0, -0.58] },
    { geometry: new BoxGeometry(0.24, 0.024, 0.24), colorHex: BRASS_TRIM, position: [0.22, -0.14, -0.08], rotation: [0, 0, -0.58] },
    { geometry: new BoxGeometry(0.24, 0.024, 0.24), colorHex: BRASS_TRIM, position: [-0.22, -0.14, -0.08], rotation: [0, 0, 0.58] },
    // Heavy aft thruster block
    { geometry: new CylinderGeometry(0.11, 0.14, 0.12, 6, 1), colorHex: TITANIUM_MID, position: [0, 0, -0.26], rotation: [Math.PI / 2, 0, 0] },
  ]);

/**
 * Class 3: Spectrum Harvester — central astrolabe ring core + 4 wide cruciform collector panel wings.
 */
const createSpectrumHarvesterGeometry = (): BufferGeometry =>
  mergeColoredParts([
    // Central brushed-brass astrolabe ring core
    { geometry: new TorusGeometry(0.18, 0.028, 6, 16), colorHex: BRASS_TRIM, position: [0, 0, 0] },
    // Central titanium & jade optical prism hub
    { geometry: new OctahedronGeometry(0.11, 0), colorHex: TITANIUM_DARK, position: [0, 0, 0] },
    { geometry: new ConeGeometry(0.055, 0.16, 6, 1), colorHex: JADE_ACCENT, position: [0, 0, 0.14], rotation: [Math.PI / 2, 0, 0] },
    // 4 wide cruciform collector panel wings (+X, -X, +Y, -Y)
    { geometry: new BoxGeometry(0.36, 0.022, 0.22), colorHex: TITANIUM_MID, position: [0.36, 0, -0.02] },
    { geometry: new BoxGeometry(0.36, 0.022, 0.22), colorHex: TITANIUM_MID, position: [-0.36, 0, -0.02] },
    { geometry: new BoxGeometry(0.022, 0.36, 0.22), colorHex: TITANIUM_MID, position: [0, 0.36, -0.02] },
    { geometry: new BoxGeometry(0.022, 0.36, 0.22), colorHex: TITANIUM_MID, position: [0, -0.36, -0.02] },
    // Brass collector wing edge trim & spectral tip emitters
    { geometry: new BoxGeometry(0.38, 0.032, 0.032), colorHex: BRASS_TRIM, position: [0.36, 0, 0.09] },
    { geometry: new BoxGeometry(0.38, 0.032, 0.032), colorHex: BRASS_TRIM, position: [-0.36, 0, 0.09] },
    { geometry: new BoxGeometry(0.032, 0.38, 0.032), colorHex: BRASS_TRIM, position: [0, 0.36, 0.09] },
    { geometry: new BoxGeometry(0.032, 0.38, 0.032), colorHex: BRASS_TRIM, position: [0, -0.36, 0.09] },
    { geometry: new OctahedronGeometry(0.032, 0), colorHex: PLATINUM_ACCENT, position: [0.55, 0, 0.04] },
    { geometry: new OctahedronGeometry(0.032, 0), colorHex: PLATINUM_ACCENT, position: [-0.55, 0, 0.04] },
  ]);

/**
 * Class 4: Singularity Siphon — inclined dual brushed-brass gyro rings framing a translucent phase core.
 */
const createSingularitySiphonRingGeometry = (): BufferGeometry =>
  mergeColoredParts([
    // Outer tilted brushed-brass gyro ring
    { geometry: new TorusGeometry(0.38, 0.032, 8, 22), colorHex: BRASS_TRIM, rotation: [0.42, 0.35, 0] },
    // Inner counter-tilted brushed-brass gyro ring
    { geometry: new TorusGeometry(0.3, 0.026, 8, 20), colorHex: PLATINUM_ACCENT, rotation: [-0.58, -0.42, 0.5] },
    // 4 graphite-titanium cardinal field anchors
    { geometry: new BoxGeometry(0.08, 0.08, 0.1), colorHex: TITANIUM_DARK, position: [0.38, 0, 0] },
    { geometry: new BoxGeometry(0.08, 0.08, 0.1), colorHex: TITANIUM_DARK, position: [-0.38, 0, 0] },
    { geometry: new BoxGeometry(0.08, 0.08, 0.1), colorHex: TITANIUM_DARK, position: [0, 0.38, 0] },
    { geometry: new BoxGeometry(0.08, 0.08, 0.1), colorHex: TITANIUM_DARK, position: [0, -0.38, 0] },
    // Forward gravity siphon focusing crown (+Z)
    { geometry: new TorusGeometry(0.16, 0.024, 6, 14), colorHex: BRASS_TRIM, position: [0, 0, 0.34] },
  ]);

// ============================================================================
// Dedicated Additive Shaders for Siphon Core, Laser Beams & Gravity Vortex Columns
// ============================================================================

const createSiphonPhaseCoreMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
        #endif
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 1.8);
        float wave = 0.5 + 0.5 * sin(vLocalPos.y * 16.0 - uTime * 4.2 + vLocalPos.x * 10.0);
        vec3 jade = vec3(0.306, 0.659, 0.522);
        vec3 brass = vec3(0.878, 0.745, 0.447);
        vec3 platinum = vec3(0.96, 0.94, 0.88);
        vec3 col = mix(jade, brass, wave * 0.55);
        col = mix(col, platinum, clamp(ndotv * 0.65 + fresnel * 0.75, 0.0, 1.0));
        float alpha = clamp(0.42 + fresnel * 0.55, 0.0, 0.96);
        gl_FragColor = vec4(col * 1.45, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

const createMiningBeamShaderMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulseSpeed: { value: 10.0 },
      uBrightness: { value: 1.25 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.306, 0.659, 0.522);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
        #endif
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulseSpeed;
      uniform float uBrightness;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vColor;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float core = pow(ndotv, 1.25);
        // Harmonic energy pulse streaming along beam
        float pulse = 0.72 + 0.28 * sin(vUv.y * 22.0 - uTime * uPulseSpeed);
        float endFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        vec3 col = mix(vColor, vec3(0.97, 0.98, 0.95), core * 0.62) * uBrightness * pulse;
        float alpha = (0.35 + core * 0.65) * endFade;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

const createGravityVortexBeamMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulseSpeed: { value: 6.5 },
      uBrightness: { value: 1.35 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
        #endif
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulseSpeed;
      uniform float uBrightness;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float sheath = pow(1.0 - ndotv, 1.4) * 0.75 + pow(ndotv, 1.6) * 0.55;
        // Helical gravity vortex bands spiraling upward from target toward ship
        float helixA = 0.5 + 0.5 * sin(vUv.x * 18.84955 + vUv.y * 24.0 - uTime * uPulseSpeed);
        float helixB = 0.5 + 0.5 * sin(vUv.x * 12.56637 - vUv.y * 16.0 - uTime * uPulseSpeed * 0.75);
        float spiral = pow(helixA, 2.0) * 0.72 + pow(helixB, 2.2) * 0.42;
        float endFade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);

        vec3 brass = vec3(0.878, 0.745, 0.447);     // #e0be72
        vec3 platinum = vec3(0.961, 0.922, 0.839);  // #f5ebd6
        vec3 col = mix(brass, platinum, clamp(spiral * 0.75 + ndotv * 0.35, 0.0, 1.0)) * uBrightness;
        float alpha = clamp((0.28 + spiral * 0.72) * sheath * endFade * 1.15, 0.0, 0.95);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

const createSparkParticleMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uBrightness: { value: 1.45 } },
    vertexShader: `
      varying vec3 vColor;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.95, 0.92, 0.84);
        #endif
        #ifdef USE_INSTANCING
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uBrightness;
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor * uBrightness, 0.94);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });

/**
 * Multi-class 3D Mining Drone Swarm Renderer (4 specialized classes, max 72 drones).
 * 100% InstancedMesh batched & Zero-GC per-frame update.
 */
export class MiningDroneSwarmRenderer extends Group {
  // 4 specialized drone class InstancedMeshes (+ separate translucent core for Class 4)
  private readonly scoutMesh: InstancedMesh;
  private readonly boreMesh: InstancedMesh;
  private readonly harvesterMesh: InstancedMesh;
  private readonly siphonRingMesh: InstancedMesh;
  private readonly siphonCoreMesh: InstancedMesh;

  // Batched mining beams & recovered mineral sparks
  private readonly laserBeamMesh: InstancedMesh;
  private readonly siphonVortexMesh: InstancedMesh;
  private readonly sparkMesh: InstancedMesh;

  // Owned materials for clean disposal
  private readonly droneBodyMat: MeshStandardMaterial;
  private readonly siphonCoreMat: ShaderMaterial;
  private readonly laserBeamMat: ShaderMaterial;
  private readonly vortexBeamMat: ShaderMaterial;
  private readonly sparkMat: ShaderMaterial;

  // Pre-allocated smooth flight state per drone slot (zero per-frame GC!)
  private readonly dronePosX = new Float32Array(MAX_TOTAL_DRONES);
  private readonly dronePosY = new Float32Array(MAX_TOTAL_DRONES);
  private readonly dronePosZ = new Float32Array(MAX_TOTAL_DRONES);
  private readonly droneQuats: Quaternion[] = Array.from(
    { length: MAX_TOTAL_DRONES },
    () => new Quaternion(),
  );
  private readonly initializedFlags = new Uint8Array(MAX_TOTAL_DRONES);

  // Pre-allocated scratch math objects (strictly reused every frame — zero per-frame GC)
  private readonly _mat4 = new Matrix4();
  private readonly _lookMat = new Matrix4();
  private readonly _dronePos = new Vector3();
  private readonly _sparkPos = new Vector3();
  private readonly _posB = new Vector3();
  private readonly _desiredPos = new Vector3();
  private readonly _targetSpot = new Vector3();
  private readonly _startSpot = new Vector3();
  private readonly _dir = new Vector3();
  private readonly _mid = new Vector3();
  private readonly _right = new Vector3();
  private readonly _up = new Vector3();
  private readonly _scl = new Vector3();
  private readonly _quat = new Quaternion();
  private readonly _spinQuat = new Quaternion();
  private readonly _color = new Color();
  private readonly _worldUp = new Vector3(0, 1, 0);
  private readonly _fallbackUp = new Vector3(1, 0, 0);
  private readonly _yAxis = new Vector3(0, 1, 0);
  private readonly _zAxis = new Vector3(0, 0, 1);

  private readonly _highGravityTargets: SwarmCelestialTarget[] = [];
  private readonly _activeTargets: SwarmCelestialTarget[] = [];

  private lastCounts: SwarmClassCounts = {
    scout: 0,
    bore: 0,
    harvester: 0,
    siphon: 0,
    total: 0,
    maxTargets: 1,
    miningLevel: 0,
    droneLevel: 0,
  };
  private disposed = false;

  constructor() {
    super();

    this.droneBodyMat = new MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.78,
      roughness: 0.36,
      flatShading: true,
    });
    this.siphonCoreMat = createSiphonPhaseCoreMaterial();
    this.laserBeamMat = createMiningBeamShaderMaterial();
    this.vortexBeamMat = createGravityVortexBeamMaterial();
    this.sparkMat = createSparkParticleMaterial();

    // 4 specialized drone class InstancedMeshes
    this.scoutMesh = new InstancedMesh(
      createScoutExtractorGeometry(),
      this.droneBodyMat,
      MAX_SCOUT_DRONES,
    );
    this.boreMesh = new InstancedMesh(
      createHeavyBoreRigGeometry(),
      this.droneBodyMat,
      MAX_BORE_DRONES,
    );
    this.harvesterMesh = new InstancedMesh(
      createSpectrumHarvesterGeometry(),
      this.droneBodyMat,
      MAX_HARVESTER_DRONES,
    );
    this.siphonRingMesh = new InstancedMesh(
      createSingularitySiphonRingGeometry(),
      this.droneBodyMat,
      MAX_SIPHON_DRONES,
    );
    this.siphonCoreMesh = new InstancedMesh(
      new IcosahedronGeometry(0.19, 1),
      this.siphonCoreMat,
      MAX_SIPHON_DRONES,
    );

    // Beam unit cylinder (height 1 along Y) + tapered siphon gravity vortex cone (height 1 along Y)
    const beamGeo = new CylinderGeometry(0.024, 0.024, 1.0, 6, 1, true);
    this.laserBeamMesh = new InstancedMesh(beamGeo, this.laserBeamMat, MAX_LASER_BEAMS);

    // Tapered vortex column: narrow at drone (+Y), wider flare at celestial surface (-Y)
    const vortexGeo = new CylinderGeometry(0.065, 0.3, 1.0, 14, 1, true);
    this.siphonVortexMesh = new InstancedMesh(vortexGeo, this.vortexBeamMat, MAX_SIPHON_DRONES);

    const sparkGeo = new OctahedronGeometry(0.048, 0);
    this.sparkMesh = new InstancedMesh(sparkGeo, this.sparkMat, MAX_SPARK_PARTICLES);

    // Pre-initialize instanceColor buffers so USE_INSTANCING_COLOR is always bound cleanly
    this._color.setHex(0x4ea885);
    for (let i = 0; i < MAX_LASER_BEAMS; i += 1) {
      this.laserBeamMesh.setColorAt(i, this._color);
    }
    if (this.laserBeamMesh.instanceColor) this.laserBeamMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < MAX_SPARK_PARTICLES; i += 1) {
      this.sparkMesh.setColorAt(i, this._color);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    for (const mesh of [
      this.scoutMesh,
      this.boreMesh,
      this.harvesterMesh,
      this.siphonRingMesh,
      this.siphonCoreMesh,
      this.laserBeamMesh,
      this.siphonVortexMesh,
      this.sparkMesh,
    ]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.add(mesh);
    }
  }

  getLastCounts(): SwarmClassCounts {
    return this.lastCounts;
  }

  private pushLaserBeam(
    beamIndex: number,
    from: Vector3,
    to: Vector3,
    radiusScale: number,
    colorHex: number,
  ): number {
    if (beamIndex >= MAX_LASER_BEAMS) return beamIndex;
    this._dir.subVectors(to, from);
    const len = this._dir.length();
    if (len < 0.05) return beamIndex;

    this._mid.addVectors(from, to).multiplyScalar(0.5);
    this._dir.divideScalar(len);
    this._quat.setFromUnitVectors(this._yAxis, this._dir);
    this._scl.set(radiusScale, len, radiusScale);
    this._mat4.compose(this._mid, this._quat, this._scl);
    this.laserBeamMesh.setMatrixAt(beamIndex, this._mat4);
    this._color.setHex(colorHex);
    this.laserBeamMesh.setColorAt(beamIndex, this._color);
    return beamIndex + 1;
  }

  private pushSparkAlongPath(
    sparkIndex: number,
    fromSurface: Vector3,
    toDest: Vector3,
    tFrac: number,
    spiralRadius: number,
    spiralPhase: number,
    scale: number,
    colorHex: number,
  ): number {
    if (sparkIndex >= MAX_SPARK_PARTICLES) return sparkIndex;
    this._dir.subVectors(toDest, fromSurface);
    const len = this._dir.length();
    if (len < 0.05) return sparkIndex;

    this._dir.divideScalar(len);
    const refUp = Math.abs(this._dir.y) > 0.92 ? this._fallbackUp : this._worldUp;
    this._right.crossVectors(refUp, this._dir).normalize();
    this._up.crossVectors(this._dir, this._right).normalize();

    const env = Math.sin(tFrac * Math.PI);
    const cosA = Math.cos(spiralPhase);
    const sinA = Math.sin(spiralPhase);
    this._sparkPos
      .copy(fromSurface)
      .lerp(toDest, tFrac)
      .addScaledVector(this._right, cosA * spiralRadius * env)
      .addScaledVector(this._up, sinA * spiralRadius * env);

    this._spinQuat.setFromAxisAngle(this._yAxis, spiralPhase * 0.8);
    this._scl.setScalar(scale * (0.55 + 0.55 * env));
    this._mat4.compose(this._sparkPos, this._spinQuat, this._scl);
    this.sparkMesh.setMatrixAt(sparkIndex, this._mat4);
    this._color.setHex(colorHex);
    this.sparkMesh.setColorAt(sparkIndex, this._color);
    return sparkIndex + 1;
  }

  private stepDronePose(
    slot: number,
    desiredPos: Vector3,
    lookAtTarget: Vector3,
    dt: number,
    turnRate: number,
    posRate: number,
  ): Vector3 {
    if (this.initializedFlags[slot] === 0) {
      this.dronePosX[slot] = desiredPos.x;
      this.dronePosY[slot] = desiredPos.y;
      this.dronePosZ[slot] = desiredPos.z;
      this.initializedFlags[slot] = 1;
    } else {
      const alpha = dt > 0 ? 1 - Math.exp(-posRate * dt) : 1;
      this.dronePosX[slot] += (desiredPos.x - this.dronePosX[slot]) * alpha;
      this.dronePosY[slot] += (desiredPos.y - this.dronePosY[slot]) * alpha;
      this.dronePosZ[slot] += (desiredPos.z - this.dronePosZ[slot]) * alpha;
    }

    this._dronePos.set(this.dronePosX[slot], this.dronePosY[slot], this.dronePosZ[slot]);
    this._dir.subVectors(lookAtTarget, this._dronePos);
    if (this._dir.lengthSq() > 1e-6) {
      // Three.js Matrix4.lookAt(eye, target, up) points -Z toward target; swap eye/target so +Z nose faces target!
      this._lookMat.lookAt(lookAtTarget, this._dronePos, this._worldUp);
      this._quat.setFromRotationMatrix(this._lookMat);
      const qAlpha = dt > 0 ? 1 - Math.exp(-turnRate * dt) : 1;
      this.droneQuats[slot].slerp(this._quat, qAlpha);
    }

    return this._dronePos;
  }

  update(input: MiningSwarmUpdateInput): void {
    if (this.disposed) return;

    const {
      dt,
      timeSeconds,
      hullPosition,
      hullVisualRadius,
      hullTier,
      techLevels,
      bridgeMode,
      bridgeControlMode,
      isDocked = false,
      targets,
      overrideMiningLevel,
      overrideDroneLevel,
    } = input;

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;
    const counts = computeSwarmClassCounts(
      techLevels,
      hullTier,
      overrideMiningLevel,
      overrideDroneLevel,
    );
    this.lastCounts = counts;

    // Collect up to counts.maxTargets active targets without allocating new arrays
    this._activeTargets.length = 0;
    this._highGravityTargets.length = 0;
    const cap = Math.min(counts.maxTargets, targets.length);
    for (let i = 0; i < cap; i += 1) {
      const t = targets[i];
      this._activeTargets.push(t);
      if (t.isHighGravity || HIGH_GRAVITY_KINDS.has(t.kind)) {
        this._highGravityTargets.push(t);
      }
    }

    const isAnchorIntent =
      bridgeMode === 'anchor' || bridgeControlMode === 'anchor' || isDocked;
    const isMiningActive = this._activeTargets.length > 0 && (isAnchorIntent || targets.some((t) => t.isDocked));
    const orbitalSyncLevel = getTechTreeStageLevel(techLevels, 'orbital-sync', 5);
    const isAutoSweepActive = Boolean(
      input.autonomousHarvestActive ??
        ((input.shipSizeMultiplier ?? 1) >= 2.0 || counts.droneLevel >= 1),
    );

    // Scale beam thickness (0.75x -> 2.1x), pulse speed, luminance & spark density by mining-capture level (0..6)
    const miningNorm = counts.miningLevel / 6;
    const beamThickness = 0.75 + miningNorm * 1.35; // 0.75x -> 2.10x
    const pulseSpeed = 7.5 + miningNorm * 12.5;
    const beamBrightness = 1.05 + miningNorm * 0.7;
    const sparkSpeed = 0.42 + miningNorm * 0.65;
    const sparksPerBeam = counts.miningLevel >= 5 ? 3 : counts.miningLevel >= 2 ? 2 : 1;

    this.siphonCoreMat.uniforms.uTime.value = timeSeconds;
    this.laserBeamMat.uniforms.uTime.value = timeSeconds;
    this.laserBeamMat.uniforms.uPulseSpeed.value = pulseSpeed;
    this.laserBeamMat.uniforms.uBrightness.value = beamBrightness;
    this.vortexBeamMat.uniforms.uTime.value = timeSeconds;
    this.vortexBeamMat.uniforms.uPulseSpeed.value = 4.8 + miningNorm * 7.5;
    this.vortexBeamMat.uniforms.uBrightness.value = 1.15 + miningNorm * 0.65;
    this.sparkMat.uniforms.uBrightness.value = 1.2 + miningNorm * 0.65;

    // Hull-relative scale & deployment radius expanding with hullVisualRadius & drones-exploration level
    const hullR = Math.max(2.1, hullVisualRadius);
    const droneScale = Math.min(2.2, Math.max(0.95, 0.85 + hullR * 0.1));
    const spreadBonus = 1 + counts.droneLevel * 0.08;

    let laserIdx = 0;
    let vortexIdx = 0;
    let sparkIdx = 0;

    // =========================================================================
    // CLASS 1: Scout Extractor (Inner agile low-orbit + crisp single jade laser)
    // =========================================================================
    this.scoutMesh.count = counts.scout;
    for (let i = 0; i < counts.scout; i += 1) {
      const slot = i;
      const frac = i / Math.max(1, counts.scout);
      const orbitAngle = timeSeconds * (0.72 + (i % 5) * 0.08) + frac * Math.PI * 2;
      const isPerimeterSweeper =
        isAutoSweepActive && (!isMiningActive || (counts.scout >= 6 && i % 4 === 3));

      if (!isMiningActive || isPerimeterSweeper) {
        // Multi-tier escort / omnidirectional autonomous micro-debris sweep around ship
        const r = (hullR * 1.18 + 0.58) * spreadBonus;
        const y = Math.sin(orbitAngle * 1.6 + i * 1.3) * (hullR * (isAutoSweepActive ? 0.48 : 0.34));
        this._desiredPos.set(
          hullPosition.x + Math.cos(orbitAngle) * r,
          hullPosition.y + y,
          hullPosition.z + Math.sin(orbitAngle) * r,
        );

        const sweepGate =
          isAutoSweepActive && Math.sin(timeSeconds * 2.35 + i * 1.97) > -0.18;
        if (sweepGate) {
          const theta = i * 2.39996 + timeSeconds * (0.26 + (i % 4) * 0.06);
          const elev = Math.sin(i * 1.73 + timeSeconds * 0.38) * 0.82;
          const cosE = Math.cos(elev);
          const sweepR = r + 1.85 + (i % 4) * 0.55 + orbitalSyncLevel * 0.3;
          this._posB.set(
            hullPosition.x + Math.cos(theta) * cosE * sweepR,
            hullPosition.y + Math.sin(elev) * sweepR,
            hullPosition.z + Math.sin(theta) * cosE * sweepR,
          );
          const pos = this.stepDronePose(slot, this._desiredPos, this._posB, safeDt, 7.5, 5.5);
          this._scl.setScalar(droneScale * 0.92);
          this._mat4.compose(pos, this.droneQuats[slot], this._scl);
          this.scoutMesh.setMatrixAt(i, this._mat4);

          this._startSpot
            .set(0, 0, 0.35 * droneScale * 0.92)
            .applyQuaternion(this.droneQuats[slot])
            .add(pos);
          laserIdx = this.pushLaserBeam(
            laserIdx,
            this._startSpot,
            this._posB,
            (0.38 + orbitalSyncLevel * 0.04) * beamThickness,
            i % 3 === 0 ? 0xd8b467 : 0x4ea885,
          );

          const tFrac = (timeSeconds * (0.62 + orbitalSyncLevel * 0.08) + frac) % 1;
          sparkIdx = this.pushSparkAlongPath(
            sparkIdx,
            this._posB,
            hullPosition,
            tFrac,
            0.1,
            timeSeconds * 4.5 + i,
            0.62 * droneScale,
            i % 2 === 0 ? 0x67e0b4 : 0xe0be72,
          );
        } else {
          // Look tangent along flight heading (forward + slight lead)
          this._targetSpot.set(
            this._desiredPos.x - Math.sin(orbitAngle) * 1.4,
            this._desiredPos.y,
            this._desiredPos.z + Math.cos(orbitAngle) * 1.4 + 2.2,
          );
          const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 7.0, 5.5);
          this._scl.setScalar(droneScale * 0.92);
          this._mat4.compose(pos, this.droneQuats[slot], this._scl);
          this.scoutMesh.setMatrixAt(i, this._mat4);
        }
      } else {
        const target = this._activeTargets[i % this._activeTargets.length];
        const hoverR = target.radius + 1.25 + (i % 3) * 0.28;
        const hoverA = timeSeconds * 0.95 + frac * Math.PI * 2;
        this._desiredPos.set(
          target.position.x + Math.cos(hoverA) * hoverR,
          target.position.y + Math.sin(hoverA * 1.4 + i) * 0.72,
          target.position.z + Math.sin(hoverA) * hoverR,
        );
        this._targetSpot.set(
          target.position.x + Math.cos(hoverA) * (target.radius * 0.62),
          target.position.y + Math.sin(hoverA * 1.4 + i) * (target.radius * 0.35),
          target.position.z + Math.sin(hoverA) * (target.radius * 0.62),
        );
        const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 9.0, 4.6);
        this._scl.setScalar(droneScale * 0.92);
        this._mat4.compose(pos, this.droneQuats[slot], this._scl);
        this.scoutMesh.setMatrixAt(i, this._mat4);

        // Single crisp jade precision laser from nose tip
        this._startSpot
          .set(0, 0, 0.35 * droneScale * 0.92)
          .applyQuaternion(this.droneQuats[slot])
          .add(pos);
        laserIdx = this.pushLaserBeam(
          laserIdx,
          this._startSpot,
          this._targetSpot,
          0.62 * beamThickness,
          0x4ea885,
        );

        // Small jade ore particles returning from surface -> ship
        for (let s = 0; s < sparksPerBeam; s += 1) {
          const tFrac = (timeSeconds * sparkSpeed + frac + s * 0.37) % 1;
          const dest = tFrac < 0.45 ? this._startSpot : hullPosition;
          const orig = tFrac < 0.45 ? this._targetSpot : this._startSpot;
          const localT = tFrac < 0.45 ? tFrac / 0.45 : (tFrac - 0.45) / 0.55;
          sparkIdx = this.pushSparkAlongPath(
            sparkIdx,
            orig,
            dest,
            localT,
            0.09,
            timeSeconds * 5.0 + i + s * 2.1,
            0.78 * droneScale,
            0x67e0b4,
          );
        }
      }
    }

    // =========================================================================
    // CLASS 2: Heavy Bore Rig (Close-range hover + dual crossing jade-brass fracture beams)
    // =========================================================================
    this.boreMesh.count = counts.bore;
    for (let i = 0; i < counts.bore; i += 1) {
      const slot = MAX_SCOUT_DRONES + i;
      const frac = i / Math.max(1, counts.bore);
      const orbitAngle = -timeSeconds * 0.42 + frac * Math.PI * 2 + 0.4;

      if (!isMiningActive) {
        // Mid-tier armored escort shell (+ dispersed micro-asteroid fracture sweep when autonomous)
        const r = (hullR * 1.48 + 1.1) * spreadBonus;
        const y = ((i % 2 === 0 ? 1 : -1) * hullR * (isAutoSweepActive ? 0.38 : 0.26)) + Math.cos(orbitAngle + i) * 0.25;
        this._desiredPos.set(
          hullPosition.x + Math.cos(orbitAngle) * r,
          hullPosition.y + y,
          hullPosition.z + Math.sin(orbitAngle) * r,
        );

        const boreSweepGate =
          isAutoSweepActive && Math.sin(timeSeconds * 1.75 + i * 2.31) > 0.05;
        if (boreSweepGate) {
          const theta = orbitAngle + Math.sin(timeSeconds * 0.6 + i) * 0.45;
          const elev = ((i % 2 === 0 ? 1 : -1) * 0.42) + Math.sin(timeSeconds * 0.5 + i) * 0.25;
          const cosE = Math.cos(elev);
          const sweepR = r + 2.2 + (i % 3) * 0.6 + orbitalSyncLevel * 0.32;
          this._posB.set(
            hullPosition.x + Math.cos(theta) * cosE * sweepR,
            hullPosition.y + Math.sin(elev) * sweepR,
            hullPosition.z + Math.sin(theta) * cosE * sweepR,
          );
          const pos = this.stepDronePose(slot, this._desiredPos, this._posB, safeDt, 5.5, 3.8);
          const s = droneScale * 1.12;
          this._scl.setScalar(s);
          this._mat4.compose(pos, this.droneQuats[slot], this._scl);
          this.boreMesh.setMatrixAt(i, this._mat4);

          this._startSpot.set(0, 0, 0.32 * s).applyQuaternion(this.droneQuats[slot]).add(pos);
          laserIdx = this.pushLaserBeam(
            laserIdx,
            this._startSpot,
            this._posB,
            (0.46 + orbitalSyncLevel * 0.04) * beamThickness,
            0xe0be72,
          );
          const tFrac = (timeSeconds * (0.55 + orbitalSyncLevel * 0.07) + frac * 1.3) % 1;
          sparkIdx = this.pushSparkAlongPath(
            sparkIdx,
            this._posB,
            hullPosition,
            tFrac,
            0.14,
            timeSeconds * 3.8 + i * 1.7,
            0.78 * droneScale,
            0xe0be72,
          );
        } else {
          this._targetSpot.set(
            this._desiredPos.x + Math.sin(orbitAngle) * 1.2,
            this._desiredPos.y,
            this._desiredPos.z - Math.cos(orbitAngle) * 1.2 + 2.4,
          );
          const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 5.0, 3.8);
          this._scl.setScalar(droneScale * 1.12);
          this._mat4.compose(pos, this.droneQuats[slot], this._scl);
          this.boreMesh.setMatrixAt(i, this._mat4);
        }
      } else {
        const target = this._activeTargets[i % this._activeTargets.length];
        // Deep close-range stationary hover right near the celestial crust
        const stationAngle = frac * Math.PI * 2 + Math.sin(timeSeconds * 0.22 + i) * 0.14;
        const hoverR = target.radius + 0.92 + (i % 2) * 0.22;
        const hoverY = Math.sin(frac * Math.PI * 4) * (target.radius * 0.42);
        this._desiredPos.set(
          target.position.x + Math.cos(stationAngle) * hoverR,
          target.position.y + hoverY,
          target.position.z + Math.sin(stationAngle) * hoverR,
        );
        this._targetSpot.set(
          target.position.x + Math.cos(stationAngle) * (target.radius * 0.68),
          target.position.y + hoverY * 0.65,
          target.position.z + Math.sin(stationAngle) * (target.radius * 0.68),
        );
        const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 6.5, 3.6);
        this._scl.setScalar(droneScale * 1.12);
        this._mat4.compose(pos, this.droneQuats[slot], this._scl);
        this.boreMesh.setMatrixAt(i, this._mat4);

        // Dual crossing helical jade + brass fracture beams from twin conical drill nozzles!
        const pulseThick = (1.18 + 0.28 * Math.sin(timeSeconds * 16.0 + i * 1.7)) * beamThickness;
        const s = droneScale * 1.12;
        const helixSpin = timeSeconds * 7.5 + i * 1.3;
        const swirlR = 0.14;

        // Strand A (Jade) from port drill -> offset surface impact
        this._startSpot.set(-0.075 * s, 0, 0.34 * s).applyQuaternion(this.droneQuats[slot]).add(pos);
        this._posB.set(
          this._targetSpot.x + Math.cos(helixSpin) * swirlR,
          this._targetSpot.y + Math.sin(helixSpin) * swirlR,
          this._targetSpot.z,
        );
        laserIdx = this.pushLaserBeam(laserIdx, this._startSpot, this._posB, pulseThick, 0x4ea885);

        // Strand B (Brushed Brass) from starboard drill -> opposite crossing surface impact
        this._startSpot.set(0.075 * s, 0, 0.34 * s).applyQuaternion(this.droneQuats[slot]).add(pos);
        this._posB.set(
          this._targetSpot.x - Math.cos(helixSpin) * swirlR,
          this._targetSpot.y - Math.sin(helixSpin) * swirlR,
          this._targetSpot.z,
        );
        laserIdx = this.pushLaserBeam(laserIdx, this._startSpot, this._posB, pulseThick * 0.92, 0xe0be72);

        // Chunky mineral fracture shards streaming back to ship
        for (let sp = 0; sp < sparksPerBeam; sp += 1) {
          const tFrac = (timeSeconds * sparkSpeed * 0.85 + frac * 1.3 + sp * 0.41) % 1;
          sparkIdx = this.pushSparkAlongPath(
            sparkIdx,
            this._targetSpot,
            hullPosition,
            tFrac,
            0.22,
            timeSeconds * 4.2 + i * 1.7 + sp * 2.5,
            1.28 * droneScale,
            sp % 2 === 0 ? 0xe0be72 : 0x52c49c,
          );
        }
      }
    }

    // =========================================================================
    // CLASS 3: Spectrum Harvester (Outer graceful orbit + 2~3 fan-out spectral beams)
    // =========================================================================
    this.harvesterMesh.count = counts.harvester;
    for (let i = 0; i < counts.harvester; i += 1) {
      const slot = MAX_SCOUT_DRONES + MAX_BORE_DRONES + i;
      const frac = i / Math.max(1, counts.harvester);
      const orbitAngle = timeSeconds * 0.28 + frac * Math.PI * 2 + 1.1;

      if (!isMiningActive) {
        // Outer graceful high-orbit wingman ring (+ wide omnidirectional dust sweep when autonomous)
        const r = (hullR * 1.85 + 1.75) * spreadBonus;
        const y = Math.sin(orbitAngle * 1.2 + i) * (hullR * (isAutoSweepActive ? 0.62 : 0.48));
        this._desiredPos.set(
          hullPosition.x + Math.cos(orbitAngle) * r,
          hullPosition.y + y,
          hullPosition.z + Math.sin(orbitAngle) * r,
        );

        const harvSweepGate =
          isAutoSweepActive && Math.sin(timeSeconds * 1.95 + i * 2.07) > -0.1;
        if (harvSweepGate) {
          const baseTheta = orbitAngle + 0.3;
          const sweepR = r + 2.4 + (i % 3) * 0.75 + orbitalSyncLevel * 0.38;
          const elevMid = Math.sin(i * 2.1 + timeSeconds * 0.35) * 0.75;
          this._targetSpot.set(
            hullPosition.x + Math.cos(baseTheta) * Math.cos(elevMid) * sweepR,
            hullPosition.y + Math.sin(elevMid) * sweepR,
            hullPosition.z + Math.sin(baseTheta) * Math.cos(elevMid) * sweepR,
          );
          const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 4.6, 3.0);
          const s = droneScale * 1.16;
          this._scl.setScalar(s);
          this._mat4.compose(pos, this.droneQuats[slot], this._scl);
          this.harvesterMesh.setMatrixAt(i, this._mat4);

          for (let b = 0; b < 2; b += 1) {
            const offsetX = b === 0 ? 0.42 * s : -0.42 * s;
            this._startSpot.set(offsetX, 0, 0.14 * s).applyQuaternion(this.droneQuats[slot]).add(pos);
            const fanTheta = baseTheta + (b === 0 ? 0.28 : -0.28);
            const fanElev = elevMid + (b === 0 ? 0.18 : -0.18);
            const cosFE = Math.cos(fanElev);
            this._posB.set(
              hullPosition.x + Math.cos(fanTheta) * cosFE * sweepR,
              hullPosition.y + Math.sin(fanElev) * sweepR,
              hullPosition.z + Math.sin(fanTheta) * cosFE * sweepR,
            );
            laserIdx = this.pushLaserBeam(
              laserIdx,
              this._startSpot,
              this._posB,
              (0.42 + orbitalSyncLevel * 0.04) * beamThickness,
              b === 0 ? 0x4ea885 : 0x82dfc0,
            );
          }

          const tFrac = (timeSeconds * (0.58 + orbitalSyncLevel * 0.07) + frac * 1.9) % 1;
          sparkIdx = this.pushSparkAlongPath(
            sparkIdx,
            this._targetSpot,
            hullPosition,
            tFrac,
            0.18,
            timeSeconds * 3.6 + i * 2.2,
            0.76 * droneScale,
            0x8de8cc,
          );
        } else {
          this._targetSpot.set(
            this._desiredPos.x - Math.sin(orbitAngle) * 1.6,
            this._desiredPos.y,
            this._desiredPos.z + Math.cos(orbitAngle) * 1.6 + 2.0,
          );
          const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 4.2, 3.0);
          this._scl.setScalar(droneScale * 1.16);
          this._mat4.compose(pos, this.droneQuats[slot], this._scl);
          this.harvesterMesh.setMatrixAt(i, this._mat4);
        }
      } else {
        const primaryTarget = this._activeTargets[i % this._activeTargets.length];
        const hoverR = primaryTarget.radius + 2.35 + (i % 3) * 0.45;
        const hoverA = timeSeconds * 0.34 + frac * Math.PI * 2;
        this._desiredPos.set(
          primaryTarget.position.x + Math.cos(hoverA) * hoverR,
          primaryTarget.position.y + 0.85 + Math.sin(hoverA * 1.3 + i) * 0.75,
          primaryTarget.position.z + Math.sin(hoverA) * hoverR,
        );
        const pos = this.stepDronePose(
          slot,
          this._desiredPos,
          primaryTarget.position,
          safeDt,
          4.8,
          3.2,
        );
        this._scl.setScalar(droneScale * 1.16);
        this._mat4.compose(pos, this.droneQuats[slot], this._scl);
        this.harvesterMesh.setMatrixAt(i, this._mat4);

        // Fan out 2~3 simultaneous spectral beams onto distinct surface spots (or adjacent celestials!)
        const fanCount = counts.droneLevel >= 4 ? 3 : 2;
        const s = droneScale * 1.16;
        for (let b = 0; b < fanCount; b += 1) {
          const offsetX = b === 0 ? 0 : b === 1 ? 0.52 * s : -0.52 * s;
          this._startSpot.set(offsetX, 0, 0.14 * s).applyQuaternion(this.droneQuats[slot]).add(pos);

          const beamTarget =
            this._activeTargets.length > 1 && b === 2
              ? this._activeTargets[(i + 1) % this._activeTargets.length]
              : primaryTarget;
          const spotAng = hoverA + (b - 1) * 0.65;
          this._targetSpot.set(
            beamTarget.position.x + Math.cos(spotAng) * (beamTarget.radius * 0.75),
            beamTarget.position.y + (b - 1) * (beamTarget.radius * 0.45),
            beamTarget.position.z + Math.sin(spotAng) * (beamTarget.radius * 0.75),
          );
          const spectralColor = b === 0 ? 0x4ea885 : b === 1 ? 0x82dfc0 : 0xe0be72;
          laserIdx = this.pushLaserBeam(
            laserIdx,
            this._startSpot,
            this._targetSpot,
            0.72 * beamThickness,
            spectralColor,
          );
        }

        // Prismatic return particles
        const tFrac = (timeSeconds * sparkSpeed * 0.9 + frac * 2.1) % 1;
        sparkIdx = this.pushSparkAlongPath(
          sparkIdx,
          primaryTarget.position,
          hullPosition,
          tFrac,
          0.32,
          timeSeconds * 3.8 + i * 2.2,
          1.05 * droneScale,
          0x8de8cc,
        );
      }
    }

    // =========================================================================
    // CLASS 4: Singularity Siphon (High-altitude hover + brass-platinum gravity vortex column + helical stream)
    // =========================================================================
    this.siphonRingMesh.count = counts.siphon;
    this.siphonCoreMesh.count = counts.siphon;

    for (let i = 0; i < counts.siphon; i += 1) {
      const slot = MAX_SCOUT_DRONES + MAX_BORE_DRONES + MAX_HARVESTER_DRONES + i;
      const frac = i / Math.max(1, counts.siphon);
      const orbitAngle = -timeSeconds * 0.22 + frac * Math.PI * 2;

      if (!isMiningActive) {
        // Crown upper-tier resonant formation above the ship
        const r = (hullR * 1.45 + 1.4) * spreadBonus;
        const y = hullR * 0.92 + Math.sin(timeSeconds * 0.9 + i * 1.4) * 0.35;
        this._desiredPos.set(
          hullPosition.x + Math.cos(orbitAngle) * r,
          hullPosition.y + y,
          hullPosition.z + Math.sin(orbitAngle) * r,
        );
        this._targetSpot.set(
          hullPosition.x,
          hullPosition.y,
          hullPosition.z + 3.0,
        );
        const pos = this.stepDronePose(slot, this._desiredPos, this._targetSpot, safeDt, 3.6, 2.8);
        const s = droneScale * 1.32;
        this._spinQuat.setFromAxisAngle(this._zAxis, timeSeconds * 1.4 + i);
        this._quat.copy(this.droneQuats[slot]).multiply(this._spinQuat);
        this._scl.setScalar(s);
        this._mat4.compose(pos, this._quat, this._scl);
        this.siphonRingMesh.setMatrixAt(i, this._mat4);

        this._scl.setScalar(s * (0.94 + Math.sin(timeSeconds * 3.0 + i) * 0.08));
        this._mat4.compose(pos, this.droneQuats[slot], this._scl);
        this.siphonCoreMesh.setMatrixAt(i, this._mat4);
      } else {
        // Prioritize high-gravity celestials (neutron star, black hole, starn, metric rift), else primary targets
        const targetPool =
          this._highGravityTargets.length > 0 ? this._highGravityTargets : this._activeTargets;
        const target = targetPool[i % targetPool.length];
        const hoverA = timeSeconds * 0.18 + frac * Math.PI * 2;
        const lateralR = target.radius * 0.55 + 0.85;
        const highAlt = target.radius + 2.65 + (i % 2) * 0.65;

        this._desiredPos.set(
          target.position.x + Math.cos(hoverA) * lateralR,
          target.position.y + highAlt,
          target.position.z + Math.sin(hoverA) * lateralR,
        );
        const pos = this.stepDronePose(slot, this._desiredPos, target.position, safeDt, 4.2, 2.6);
        const s = droneScale * 1.32;

        // Gyro rings spin smoothly around translucent phase core
        this._spinQuat.setFromAxisAngle(this._zAxis, timeSeconds * 1.8 + i);
        this._quat.copy(this.droneQuats[slot]).multiply(this._spinQuat);
        this._scl.setScalar(s);
        this._mat4.compose(pos, this._quat, this._scl);
        this.siphonRingMesh.setMatrixAt(i, this._mat4);

        this._scl.setScalar(s * (0.96 + Math.sin(timeSeconds * 3.5 + i) * 0.1));
        this._mat4.compose(pos, this.droneQuats[slot], this._scl);
        this.siphonCoreMesh.setMatrixAt(i, this._mat4);

        // Tapered brass-platinum gravity vortex column connecting target -> siphon
        if (vortexIdx < MAX_SIPHON_DRONES) {
          this._dir.subVectors(pos, target.position);
          const vLen = this._dir.length();
          if (vLen > 0.1) {
            this._mid.addVectors(pos, target.position).multiplyScalar(0.5);
            this._dir.divideScalar(vLen);
            this._quat.setFromUnitVectors(this._yAxis, this._dir);
            this._scl.set(beamThickness * 0.95, vLen, beamThickness * 0.95);
            this._mat4.compose(this._mid, this._quat, this._scl);
            this.siphonVortexMesh.setMatrixAt(vortexIdx, this._mat4);
            vortexIdx += 1;
          }
        }

        // High-luminance helical vortex particles spiraling upward from celestial -> siphon -> hull
        const vortexSparks = 3 + Math.min(3, Math.floor(counts.miningLevel / 2));
        for (let k = 0; k < vortexSparks; k += 1) {
          const cycle = (timeSeconds * sparkSpeed * 0.95 + frac + k / vortexSparks) % 1;
          const phase = cycle * Math.PI * 10.0 + timeSeconds * 5.2 + i * 1.7 + k;
          if (cycle < 0.58) {
            const u = cycle / 0.58;
            sparkIdx = this.pushSparkAlongPath(
              sparkIdx,
              target.position,
              pos,
              u,
              0.38 * (1 - u * 0.6),
              phase,
              1.35 * droneScale,
              k % 2 === 0 ? 0xf5ebd6 : 0xe0be72,
            );
          } else {
            const u = (cycle - 0.58) / 0.42;
            sparkIdx = this.pushSparkAlongPath(
              sparkIdx,
              pos,
              hullPosition,
              u,
              0.24,
              phase,
              1.15 * droneScale,
              0xf5ebd6,
            );
          }
        }
      }
    }

    // Commit active counts & GPU instance buffers
    this.laserBeamMesh.count = laserIdx;
    this.siphonVortexMesh.count = vortexIdx;
    this.sparkMesh.count = sparkIdx;

    if (counts.scout > 0) this.scoutMesh.instanceMatrix.needsUpdate = true;
    if (counts.bore > 0) this.boreMesh.instanceMatrix.needsUpdate = true;
    if (counts.harvester > 0) this.harvesterMesh.instanceMatrix.needsUpdate = true;
    if (counts.siphon > 0) {
      this.siphonRingMesh.instanceMatrix.needsUpdate = true;
      this.siphonCoreMesh.instanceMatrix.needsUpdate = true;
    }
    if (laserIdx > 0) {
      this.laserBeamMesh.instanceMatrix.needsUpdate = true;
      if (this.laserBeamMesh.instanceColor) this.laserBeamMesh.instanceColor.needsUpdate = true;
    }
    if (vortexIdx > 0) {
      this.siphonVortexMesh.instanceMatrix.needsUpdate = true;
    }
    if (sparkIdx > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.removeFromParent();

    this.scoutMesh.geometry.dispose();
    this.boreMesh.geometry.dispose();
    this.harvesterMesh.geometry.dispose();
    this.siphonRingMesh.geometry.dispose();
    this.siphonCoreMesh.geometry.dispose();
    this.laserBeamMesh.geometry.dispose();
    this.siphonVortexMesh.geometry.dispose();
    this.sparkMesh.geometry.dispose();

    this.droneBodyMat.dispose();
    this.siphonCoreMat.dispose();
    this.laserBeamMat.dispose();
    this.vortexBeamMat.dispose();
    this.sparkMat.dispose();
    this.clear();
  }
}
