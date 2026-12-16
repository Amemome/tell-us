import { Vector3, type Camera } from 'three';
import { getAutoExpansionTier } from '../../sim/hullSpecs';
import type { StarnObject } from '../celestials/StarnObject';
import type { GridRenderer } from '../GridRenderer';
import type {
  MiningDroneSwarmRenderer,
  SwarmCelestialTarget,
} from '../miningDroneSwarm';
import type { ViewportCameraRig } from './cameraRig';
import type { CelestialField, DebugPoolKey, UpdatableCelestial } from './celestialField';
import {
  parseDebugHullStage,
  type PreviewId,
  type ViewportOverlaysHandle,
} from './viewportOverlays';

export const DEBUG_DRONE_TARGETS: readonly SwarmCelestialTarget[] = [
  {
    position: new Vector3(0, 0.35, 7.6),
    kind: 'ore-asteroid',
    radius: 1.25,
    isDocked: true,
    isHighGravity: false,
  },
  {
    position: new Vector3(-6.8, 0.85, 4.4),
    kind: 'ice-comet',
    radius: 1.15,
    isDocked: true,
    isHighGravity: false,
  },
  {
    position: new Vector3(6.6, -0.35, 5.2),
    kind: 'neutron-star',
    radius: 1.45,
    isDocked: true,
    isHighGravity: true,
  },
];

export class ViewportPreviewController {
  activePreview: PreviewId = 'ship';
  debugCelestial: UpdatableCelestial | null = null;
  private debugDroneCelestials: UpdatableCelestial[] = [];
  private activeDebugSwarmTargets: SwarmCelestialTarget[] = [];
  debugExpansionLevel = 10;

  constructor(
    private readonly ship: GridRenderer,
    private readonly droneSwarm: MiningDroneSwarmRenderer,
    private readonly celestialField: CelestialField,
    private readonly cameraRig: ViewportCameraRig,
    private readonly getOverlays: () => ViewportOverlaysHandle,
    private readonly getLiveHullTier: () => number,
    private readonly getLiveHullLevel: () => number,
    private readonly getLiveAutoExpansionTier: () => number,
    private readonly isDisposed: () => boolean,
    private readonly setLoadingStatus: () => void,
    private readonly onPreviewReady: () => void,
  ) {}

  syncExpansionPreviewBar(): void {
    const debugTier = parseDebugHullStage(this.activePreview);
    this.getOverlays().updateHullExpansionBar(debugTier, this.debugExpansionLevel);
  }

  setDebugExpansionLevel(level: number): void {
    this.debugExpansionLevel = Math.max(1, Math.floor(level));
    const debugTier = parseDebugHullStage(this.activePreview);
    if (debugTier !== null) {
      const autoTier = getAutoExpansionTier(this.debugExpansionLevel, debugTier);
      this.ship.setHullState(debugTier, this.debugExpansionLevel, autoTier);
      if (debugTier === 12) {
        this.resetCamera();
      }
      this.syncExpansionPreviewBar();
      this.onPreviewReady();
    }
  }

  selectPreview(previewId: PreviewId): void {
    this.activePreview = previewId;
    this.getOverlays().setActivePreviewButton(previewId);
    this.celestialField.setVisibility(previewId === 'ship');
    this.debugCelestial = null;
    this.debugDroneCelestials = [];
    this.activeDebugSwarmTargets = [];
    this.droneSwarm.visible = previewId === 'ship';

    if (previewId === 'ship') {
      this.ship.group.visible = true;
      this.ship.setHullState(
        this.getLiveHullTier(),
        this.getLiveHullLevel(),
        this.getLiveAutoExpansionTier(),
      );
      this.syncExpansionPreviewBar();
      this.resetCamera();
      this.onPreviewReady();
      return;
    }

    const debugHullTier = parseDebugHullStage(previewId);
    if (debugHullTier !== null) {
      this.ship.group.visible = true;
      const autoTier = getAutoExpansionTier(this.debugExpansionLevel, debugHullTier);
      this.ship.setHullState(debugHullTier, this.debugExpansionLevel, autoTier);
      this.syncExpansionPreviewBar();
      this.resetCamera();
      this.onPreviewReady();
      return;
    }

    this.syncExpansionPreviewBar();

    if (previewId === 'skybox') {
      this.ship.group.visible = false;
      this.resetCamera();
      this.onPreviewReady();
      return;
    }

    if (previewId === 'drones') {
      this.ship.group.visible = true;
      this.droneSwarm.visible = true;
      this.ship.setHullState(4, 5, 2);
      this.resetCamera();
      this.onPreviewReady();
      const debugKinds: readonly DebugPoolKey[] = ['ore-asteroid', 'ice-comet', 'neutron-star'];
      void Promise.all(
        debugKinds.map((key) => this.celestialField.loadDebugCelestial(key)),
      ).then((loaded) => {
        if (this.isDisposed() || this.activePreview !== 'drones') return;
        const activeTargets: SwarmCelestialTarget[] = [];
        const activeObjects: UpdatableCelestial[] = [];
        loaded.forEach((obj, idx) => {
          if (!obj) return;
          const spec = DEBUG_DRONE_TARGETS[idx];
          obj.position.copy(spec.position);
          obj.scale.setScalar(idx === 2 ? 1.15 : 1.0);
          obj.visible = true;
          activeObjects.push(obj);
          activeTargets.push(spec);
        });
        this.debugDroneCelestials = activeObjects;
        this.activeDebugSwarmTargets = activeTargets;
        this.droneSwarm.update({
          dt: 0.016,
          timeSeconds: performance.now() / 1_000,
          hullPosition: this.ship.group.position,
          hullQuaternion: this.ship.group.quaternion,
          hullVisualRadius: this.ship.getVisualRadius(),
          hullTier: 7,
          bridgeMode: 'anchor',
          bridgeControlMode: 'anchor',
          isDocked: true,
          targets: activeTargets,
          overrideMiningLevel: 6,
          overrideDroneLevel: 5,
        });
        this.onPreviewReady();
      });
      return;
    }

    this.ship.group.visible = false;
    let poolKey: DebugPoolKey;
    if (
      previewId === 'starn-shell' ||
      previewId === 'starn-peeled' ||
      previewId === 'starn-white'
    ) {
      poolKey = 'starn';
    } else if (
      previewId === 'debris-field' ||
      previewId === 'ice-comet' ||
      previewId === 'ore-asteroid' ||
      previewId === 'proto-planet' ||
      previewId === 'gas-giant' ||
      previewId === 'nebula-cloud' ||
      previewId === 'star' ||
      previewId === 'blue-supergiant' ||
      previewId === 'supernova-remnant' ||
      previewId === 'neutron-star' ||
      previewId === 'magnetar-binary' ||
      previewId === 'black-hole' ||
      previewId === 'metric-rift'
    ) {
      poolKey = previewId;
    } else {
      return;
    }

    this.setLoadingStatus();
    void this.celestialField.loadDebugCelestial(poolKey).then((celestial) => {
      if (!celestial || this.isDisposed() || this.activePreview !== previewId) return;
      if (poolKey === 'starn' && 'setBreakRatio' in celestial) {
        const ratio =
          previewId === 'starn-white' ? 1 : previewId === 'starn-peeled' ? 0.42 : 0;
        (celestial as StarnObject).setBreakRatio(ratio);
      }
      celestial.position.set(0, 0, 0);
      celestial.scale.setScalar(1);
      celestial.visible = true;
      this.debugCelestial = celestial;
      this.resetCamera();
      this.onPreviewReady();
    });
  }

  resetCamera(): void {
    const debugTier = parseDebugHullStage(this.activePreview);
    const tier = debugTier ?? this.getLiveHullTier();
    const autoTier =
      tier >= 12
        ? debugTier !== null
          ? getAutoExpansionTier(this.debugExpansionLevel, 12)
          : this.getLiveAutoExpansionTier()
        : 0;
    this.cameraRig.applyFraming(
      this.activePreview,
      tier,
      Math.min(10, autoTier),
      this.ship.getVisualRadius(),
      this.ship.getCameraTargetOffset(),
    );
  }

  stepDebugFrame(elapsedSeconds: number, totalSeconds: number, camera: Camera): void {
    if (parseDebugHullStage(this.activePreview) !== null) {
      this.ship.group.rotation.x = 0;
      this.ship.updateHullAnimation(elapsedSeconds, {
        timeSeconds: totalSeconds,
        camera,
        isAnchored: false,
        speedRatio: 0.72,
      });
    } else if (this.activePreview === 'drones') {
      this.ship.group.rotation.x = 0;
      this.ship.updateHullAnimation(elapsedSeconds, {
        timeSeconds: totalSeconds,
        camera,
        isAnchored: true,
        speedRatio: 0,
      });
      for (const c of this.debugDroneCelestials) {
        c.update(elapsedSeconds, totalSeconds, camera);
      }
      this.droneSwarm.update({
        dt: elapsedSeconds,
        timeSeconds: totalSeconds,
        hullPosition: this.ship.group.position,
        hullQuaternion: this.ship.group.quaternion,
        hullVisualRadius: this.ship.getVisualRadius(),
        hullTier: 7,
        bridgeMode: 'anchor',
        bridgeControlMode: 'anchor',
        isDocked: true,
        targets: this.activeDebugSwarmTargets,
        overrideMiningLevel: 6,
        overrideDroneLevel: 5,
      });
    } else {
      this.debugCelestial?.update(elapsedSeconds, totalSeconds, camera);
    }
  }
}
