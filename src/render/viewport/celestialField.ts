import { Vector3, type Camera, type Scene } from 'three';
import {
  defaultPhysicalSizeForKind,
  getCelestialSizeRatio,
  MIN_VISIBLE_SIZE_RATIO,
} from '../../sim/radar';
import type { RadarNodeKind } from '../../sim/state';
import type { SwarmCelestialTarget } from '../miningDroneSwarm';
import { AsteroidBeltObject } from '../celestials/AsteroidBeltObject';
import { CometObject } from '../celestials/CometObject';
import { DebrisFieldObject } from '../celestials/DebrisFieldObject';
import type { BlackHoleObject } from '../celestials/BlackHoleObject';
import type { GasGiantObject } from '../celestials/GasGiantObject';
import type { MagnetarBinaryObject } from '../celestials/MagnetarBinaryObject';
import type { MetricRiftObject } from '../celestials/MetricRiftObject';
import type { NebulaCloudObject } from '../celestials/NebulaCloudObject';
import type { NeutronStarObject } from '../celestials/NeutronStarObject';
import type { ProtoPlanetObject } from '../celestials/ProtoPlanetObject';
import type { StarObject } from '../celestials/StarObject';
import type { StarnObject } from '../celestials/StarnObject';
import type { SupernovaRemnantObject } from '../celestials/SupernovaRemnantObject';

export type DebugPoolKey = RadarNodeKind;

export type UpdatableCelestial =
  | DebrisFieldObject
  | CometObject
  | AsteroidBeltObject
  | ProtoPlanetObject
  | GasGiantObject
  | NebulaCloudObject
  | StarObject
  | SupernovaRemnantObject
  | NeutronStarObject
  | MagnetarBinaryObject
  | BlackHoleObject
  | StarnObject
  | MetricRiftObject;

export type MappedNodeInput = {
  id: string;
  kind: RadarNodeKind;
  physicalSize?: number;
  relForward: number;
  relRight: number;
  relUp: number;
  alt: number;
};

type WorldCelestialEntry = {
  id: string;
  kind: RadarNodeKind;
  physicalSize: number;
  visualScale: number;
  object: UpdatableCelestial;
  targetPos: Vector3;
  isDocked: boolean;
};

export const NEAR_LINEAR_LIMIT_U = 16;
export const NEAR_LINEAR_SCALE = 0.52;
export const NEAR_LIMIT_3D = NEAR_LINEAR_LIMIT_U * NEAR_LINEAR_SCALE;
export const FAR_MAX_3D = 72;

export const kindToPoolKey = (kind: RadarNodeKind): DebugPoolKey => kind;

const HIGH_GRAVITY_NODE_KINDS: ReadonlySet<RadarNodeKind> = new Set([
  'neutron-star',
  'magnetar-binary',
  'black-hole',
  'starn',
  'metric-rift',
]);

const getWorldScaleForKind = (kind: RadarNodeKind): number => {
  switch (kind) {
    case 'debris-field':
    case 'ice-comet':
    case 'ore-asteroid':
      return 1.05;
    case 'proto-planet':
      return 1.18;
    case 'nebula-cloud':
    case 'supernova-remnant':
      return 1.32;
    case 'blue-supergiant':
      return 1.55;
    case 'magnetar-binary':
      return 1.34;
    case 'metric-rift':
      return 1.38;
    default:
      return 1.45;
  }
};

const computeRelativeCelestialScale = (
  kind: RadarNodeKind,
  ratio: number,
  dist3D: number,
): number => {
  const baseScale = getWorldScaleForKind(kind);
  const rawRel = Math.pow(Math.max(MIN_VISIBLE_SIZE_RATIO, ratio), 0.62);
  // Smooth strictly-monotonic upper compression keeps giant nebulae/stars majestic without clipping camera
  const relFactor =
    rawRel <= 1.8 ? rawRel : Math.min(3.35, 1.8 + Math.log1p(rawRel - 1.8) * 0.58);
  const desired = baseScale * relFactor;
  if (dist3D > 0.5) {
    return Math.min(desired, Math.max(0.12, dist3D * 0.48));
  }
  return desired;
};

export const mapRadarNodeTo3D = (
  node: MappedNodeInput,
  effectiveRadarRadiusU: number,
  out: Vector3,
): Vector3 => {
  const horizDistU = Math.hypot(node.relForward, node.relRight);
  const verticalU = typeof node.relUp === 'number' ? node.relUp : node.alt;
  if (horizDistU < 0.001) {
    return out.set(0, verticalU * 0.65, 0);
  }

  let dist3D: number;
  if (horizDistU <= NEAR_LINEAR_LIMIT_U) {
    dist3D = horizDistU * NEAR_LINEAR_SCALE;
  } else {
    const spanU = Math.max(100, effectiveRadarRadiusU - NEAR_LINEAR_LIMIT_U);
    const t = Math.min(1.25, (horizDistU - NEAR_LINEAR_LIMIT_U) / spanU);
    dist3D = NEAR_LIMIT_3D + (FAR_MAX_3D - NEAR_LIMIT_3D) * Math.pow(t, 0.78);
  }

  const posX = (-node.relRight / horizDistU) * dist3D;
  const posZ = (node.relForward / horizDistU) * dist3D;
  const posY = Math.max(-24, Math.min(24, verticalU * (dist3D / Math.max(horizDistU, 8))));
  return out.set(posX, posY, posZ);
};

export class CelestialField {
  private readonly debugPool = new Map<DebugPoolKey, UpdatableCelestial>();
  private readonly worldCelestials = new Map<string, WorldCelestialEntry>();
  private readonly pendingNodeIds = new Set<string>();
  private readonly tempMappedPos = new Vector3();
  private readonly dockedPositionsBuffer: Vector3[] = [];
  private readonly swarmTargetPool: SwarmCelestialTarget[] = [];
  private readonly swarmTargetsBuffer: SwarmCelestialTarget[] = [];
  private disposed = false;

  constructor(private readonly scene: Scene) {}

  async instantiateByPoolKey(key: DebugPoolKey): Promise<UpdatableCelestial> {
    switch (key) {
      case 'debris-field':
        return new DebrisFieldObject();
      case 'ice-comet':
        return new CometObject();
      case 'ore-asteroid':
        return new AsteroidBeltObject();
      case 'proto-planet': {
        const { ProtoPlanetObject } = await import('../celestials/ProtoPlanetObject');
        return new ProtoPlanetObject();
      }
      case 'gas-giant': {
        const { GasGiantObject } = await import('../celestials/GasGiantObject');
        return new GasGiantObject();
      }
      case 'nebula-cloud': {
        const { NebulaCloudObject } = await import('../celestials/NebulaCloudObject');
        return new NebulaCloudObject();
      }
      case 'star': {
        const { StarObject } = await import('../celestials/StarObject');
        return new StarObject('star');
      }
      case 'blue-supergiant': {
        const { StarObject } = await import('../celestials/StarObject');
        return new StarObject('blue-supergiant');
      }
      case 'supernova-remnant': {
        const { SupernovaRemnantObject } = await import('../celestials/SupernovaRemnantObject');
        return new SupernovaRemnantObject();
      }
      case 'neutron-star': {
        const { NeutronStarObject } = await import('../celestials/NeutronStarObject');
        return new NeutronStarObject();
      }
      case 'magnetar-binary': {
        const { MagnetarBinaryObject } = await import('../celestials/MagnetarBinaryObject');
        return new MagnetarBinaryObject();
      }
      case 'black-hole': {
        const { BlackHoleObject } = await import('../celestials/BlackHoleObject');
        return new BlackHoleObject();
      }
      case 'starn': {
        const { StarnObject } = await import('../celestials/StarnObject');
        return new StarnObject();
      }
      case 'metric-rift': {
        const { MetricRiftObject } = await import('../celestials/MetricRiftObject');
        return new MetricRiftObject();
      }
    }
  }

  async loadDebugCelestial(key: DebugPoolKey): Promise<UpdatableCelestial | null> {
    const existing = this.debugPool.get(key);
    if (existing) return existing;
    const obj = await this.instantiateByPoolKey(key);
    if (this.disposed) {
      obj.dispose();
      return null;
    }
    obj.visible = false;
    this.debugPool.set(key, obj);
    this.scene.add(obj);
    return obj;
  }

  setVisibility(showWorld: boolean, shipSizeMultiplier = 1): void {
    for (const entry of this.worldCelestials.values()) {
      const ratio = getCelestialSizeRatio(entry.physicalSize, shipSizeMultiplier);
      entry.object.visible = showWorld && ratio >= MIN_VISIBLE_SIZE_RATIO;
    }
    for (const c of this.debugPool.values()) {
      c.visible = false;
    }
  }

  syncWorldNodes(
    nodes: readonly MappedNodeInput[],
    dockedNodeIds: readonly string[],
    effectiveRadiusU: number,
    starnBreakRatio: number,
    shipSizeMultiplier: number,
    isLiveShipPreview: boolean,
    getLatestNodes: () => readonly MappedNodeInput[],
    getLatestDockedIds: () => readonly string[],
    getLatestRadiusU: () => number,
    getLatestShipSizeMultiplier: () => number,
  ): void {
    const activeIds = new Set(nodes.map((n) => n.id));
    const dockedIdSet = new Set(dockedNodeIds);
    const safeShipMult = Math.max(1, shipSizeMultiplier);

    for (const [id, entry] of this.worldCelestials.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.object);
        entry.object.dispose();
        this.worldCelestials.delete(id);
      }
    }

    for (const node of nodes) {
      mapRadarNodeTo3D(node, effectiveRadiusU, this.tempMappedPos);
      const isNodeDocked = dockedIdSet.has(node.id);
      const physicalSize =
        typeof node.physicalSize === 'number' &&
        Number.isFinite(node.physicalSize) &&
        node.physicalSize > 0
          ? node.physicalSize
          : defaultPhysicalSizeForKind(node.kind);
      const ratio = getCelestialSizeRatio(physicalSize, safeShipMult);
      const isMacroVisible = ratio >= MIN_VISIBLE_SIZE_RATIO;

      const existing = this.worldCelestials.get(node.id);
      if (existing) {
        existing.targetPos.copy(this.tempMappedPos);
        existing.isDocked = isNodeDocked;
        existing.physicalSize = physicalSize;
        if (isMacroVisible) {
          const nextScale = computeRelativeCelestialScale(
            existing.kind,
            ratio,
            existing.object.position.length(),
          );
          existing.visualScale = nextScale;
          existing.object.scale.setScalar(nextScale);
          existing.object.visible = isLiveShipPreview;
        } else {
          existing.object.visible = false;
        }
        if (existing.kind === 'starn' && 'setBreakRatio' in existing.object) {
          (existing.object as StarnObject).setBreakRatio(starnBreakRatio);
        }
        continue;
      }

      if (this.pendingNodeIds.has(node.id)) continue;
      this.pendingNodeIds.add(node.id);

      const poolKey = kindToPoolKey(node.kind);
      void this.instantiateByPoolKey(poolKey)
        .then((obj) => {
          this.pendingNodeIds.delete(node.id);
          const stillAlive = getLatestNodes().find((n) => n.id === node.id);
          if (this.disposed || !stillAlive) {
            obj.dispose();
            return;
          }

          const latestPhysicalSize =
            typeof stillAlive.physicalSize === 'number' &&
            Number.isFinite(stillAlive.physicalSize) &&
            stillAlive.physicalSize > 0
              ? stillAlive.physicalSize
              : defaultPhysicalSizeForKind(stillAlive.kind);
          const latestShipMult = Math.max(1, getLatestShipSizeMultiplier());
          const latestRatio = getCelestialSizeRatio(latestPhysicalSize, latestShipMult);
          const latestVisible = latestRatio >= MIN_VISIBLE_SIZE_RATIO;

          const initialPos = mapRadarNodeTo3D(
            stillAlive,
            getLatestRadiusU(),
            new Vector3(),
          );
          const initialScale = latestVisible
            ? computeRelativeCelestialScale(node.kind, latestRatio, initialPos.length())
            : 0.12;

          obj.position.copy(initialPos);
          obj.scale.setScalar(initialScale);
          obj.visible = isLiveShipPreview && latestVisible;
          if (node.kind === 'starn' && 'setBreakRatio' in obj) {
            (obj as StarnObject).setBreakRatio(starnBreakRatio);
          }

          this.scene.add(obj);
          this.worldCelestials.set(node.id, {
            id: node.id,
            kind: node.kind,
            physicalSize: latestPhysicalSize,
            visualScale: initialScale,
            object: obj,
            targetPos: initialPos.clone(),
            isDocked: getLatestDockedIds().includes(stillAlive.id),
          });
        })
        .catch(() => {
          this.pendingNodeIds.delete(node.id);
        });
    }
  }

  updateWorldNodes(
    elapsedSeconds: number,
    totalSeconds: number,
    speed3D: number,
    camera: Camera,
    shipSizeMultiplier = 1,
    isLiveShipPreview = true,
  ): readonly Vector3[] {
    this.dockedPositionsBuffer.length = 0;
    const lerpFactor = 1 - Math.exp(-12 * elapsedSeconds);
    const safeShipMult = Math.max(1, shipSizeMultiplier);

    for (const entry of this.worldCelestials.values()) {
      if (speed3D > 0 && !entry.isDocked) {
        entry.targetPos.z -= speed3D * elapsedSeconds;
      }
      entry.object.position.lerp(entry.targetPos, lerpFactor);

      const ratio = getCelestialSizeRatio(entry.physicalSize, safeShipMult);
      if (ratio < MIN_VISIBLE_SIZE_RATIO) {
        entry.object.visible = false;
        continue;
      }

      const nextScale = computeRelativeCelestialScale(
        entry.kind,
        ratio,
        entry.object.position.length(),
      );
      entry.visualScale = nextScale;
      entry.object.scale.setScalar(nextScale);
      entry.object.visible = isLiveShipPreview;

      if (entry.object.visible) {
        entry.object.update(elapsedSeconds, totalSeconds, camera);
        if (entry.isDocked) {
          this.dockedPositionsBuffer.push(entry.object.position);
        }
      }
    }
    return this.dockedPositionsBuffer;
  }

  /**
   * Returns a zero-GC list of harvestable celestial targets (docked first, then nearby within miningRange3D).
   */
  getSwarmTargets(miningRange3D: number): readonly SwarmCelestialTarget[] {
    this.swarmTargetsBuffer.length = 0;
    const rangeSq = miningRange3D * miningRange3D;
    let poolIdx = 0;

    for (const entry of this.worldCelestials.values()) {
      if (!entry.object.visible) continue;
      const distSq = entry.object.position.lengthSq();
      if (!entry.isDocked && distSq > rangeSq) continue;

      let slot = this.swarmTargetPool[poolIdx];
      if (!slot) {
        slot = {
          position: new Vector3(),
          kind: entry.kind,
          radius: 1.2,
          isDocked: false,
          isHighGravity: false,
        };
        this.swarmTargetPool[poolIdx] = slot;
      }
      slot.position.copy(entry.object.position);
      slot.kind = entry.kind;
      slot.radius = Math.max(0.35, entry.visualScale * 1.12);
      slot.isDocked = entry.isDocked;
      slot.isHighGravity = HIGH_GRAVITY_NODE_KINDS.has(entry.kind);
      this.swarmTargetsBuffer.push(slot);
      poolIdx += 1;
    }

    this.swarmTargetsBuffer.sort((a, b) => {
      if (a.isDocked !== b.isDocked) return a.isDocked ? -1 : 1;
      return a.position.lengthSq() - b.position.lengthSq();
    });
    return this.swarmTargetsBuffer;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.worldCelestials.forEach((entry) => entry.object.dispose());
    this.worldCelestials.clear();
    this.debugPool.forEach((celestial) => celestial.dispose());
    this.debugPool.clear();
  }
}
