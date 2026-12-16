import {
  Group,
  type Camera,
  type Scene,
} from 'three';
import { getAutoExpansionTier } from '../sim/hullSpecs';
import type { HullTier } from '../sim/state';
import {
  disposeStageResources,
  type HullPalette,
  type HullStageNode,
} from './hull/hullBuilders';
import { createSharedHullPalette } from './hull/hullMaterials';
import { buildHullStage } from './hull/hullStages';

export type HullFlightAnimationState = {
  timeSeconds: number;
  camera?: Camera;
  preserveRoll?: boolean;
  isAnchored?: boolean;
  /** Normalized speed 0..1+ for engine plume surge */
  speedRatio?: number;
};

export class GridRenderer {
  readonly group = new Group();

  private readonly palette: HullPalette;
  private activeStage: HullStageNode | null = null;

  private hullTier: HullTier = 1;
  private hullLevel = 1;
  private autoExpansionTier = 0;
  private smoothedThrust = 1.0;
  private disposed = false;

  constructor(scene: Scene) {
    this.palette = createSharedHullPalette();
    this.setHullState(1, 1, 0);
    scene.add(this.group);
  }

  getVisualRadius(): number {
    if (!this.activeStage) return 2.4;
    return this.activeStage.getVisualRadius
      ? this.activeStage.getVisualRadius()
      : this.activeStage.visualRadius;
  }

  getCameraTargetOffset(): readonly [number, number, number] {
    return this.activeStage?.cameraTargetOffset ?? [0, 0, 0];
  }

  setHullStage(tier: number): void {
    this.setHullState(tier, this.hullLevel);
  }

  setHullState(tier: number, level: number, autoExpansionTier?: number): void {
    if (this.disposed) return;
    const clampedTier = (
      Number.isFinite(tier) ? Math.max(1, Math.min(12, Math.floor(tier))) : 1
    ) as HullTier;
    const clampedLevel = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
    const nextAutoTier =
      typeof autoExpansionTier === 'number' && Number.isFinite(autoExpansionTier)
        ? Math.max(0, Math.floor(autoExpansionTier))
        : getAutoExpansionTier(clampedLevel, clampedTier);

    const needsRebuild = !this.activeStage || this.activeStage.tier !== clampedTier;

    this.hullTier = clampedTier;
    this.hullLevel = clampedLevel;
    this.autoExpansionTier = nextAutoTier;

    if (needsRebuild) {
      if (this.activeStage) {
        this.activeStage.root.removeFromParent();
        disposeStageResources(this.activeStage.root, this.palette);
        this.activeStage = null;
      }
      const nextStage = buildHullStage(clampedTier, this.palette);
      this.group.add(nextStage.root);
      this.activeStage = nextStage;
    }

    if (this.activeStage) {
      if (this.activeStage.autoParts) {
        this.activeStage.autoParts[0].visible = this.autoExpansionTier >= 1;
        this.activeStage.autoParts[1].visible = this.autoExpansionTier >= 2;
        this.activeStage.autoParts[2].visible = this.autoExpansionTier >= 3;
      }
      if (this.activeStage.setHullLevel) {
        this.activeStage.setHullLevel(this.hullLevel, this.autoExpansionTier);
      } else {
        this.activeStage.setAutoExpansionTier?.(this.autoExpansionTier);
      }
    }
  }

  setModuleCount(_count: number): void {
    // 12단계 선체 자동 증축 시스템(autoExpansionTier)으로 통합됨
  }

  /**
   * Drives per-frame hull shader uniforms, thrust-responsive engine plumes,
   * O'Neill cylinder counter-rotation, Dyson shell breathing, Klein circulation,
   * real-time 4D Tesseract projection, and astrolabe precession.
   */
  updateHullAnimation(dt: number, state: HullFlightAnimationState): void {
    if (this.disposed) return;

    const { timeSeconds, camera, preserveRoll = false, isAnchored = false, speedRatio = 0.55 } = state;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

    const targetThrust = isAnchored ? 0.2 : 0.92 + Math.min(0.42, Math.max(0, speedRatio) * 0.42);
    const lerpAlpha = safeDt > 0 ? 1 - Math.exp(-6.5 * safeDt) : 1;
    this.smoothedThrust += (targetThrust - this.smoothedThrust) * lerpAlpha;

    this.palette.flameMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.flameMaterial.uniforms.uThrust.value = this.smoothedThrust;
    this.palette.linearPlasmaMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.sunCoreMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.biosphereMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.metricResonanceMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.whiteHorizonMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.photonPrismMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.verticalRiftMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.portalMirrorMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.voyageBeamMaterial.uniforms.uTime.value = timeSeconds;
    this.palette.arkBeamMaterial.uniforms.uTime.value = timeSeconds;

    this.group.position.y = Math.sin(timeSeconds * 0.85) * 0.04;
    if (!preserveRoll) {
      this.group.rotation.z =
        this.hullTier <= 6 ? Math.sin(timeSeconds * 0.5) * 0.02 : 0;
    }
    this.group.updateMatrixWorld(true);

    this.activeStage?.update?.({
      dt: safeDt,
      timeSeconds,
      camera,
      thrustFactor: this.smoothedThrust,
      isAnchored,
    });
  }

  update(timeSeconds: number, camera?: Camera, preserveRoll = false): void {
    this.updateHullAnimation(0, { timeSeconds, camera, preserveRoll });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();

    if (this.activeStage) {
      this.activeStage.root.removeFromParent();
      disposeStageResources(this.activeStage.root, this.palette);
      this.activeStage = null;
    }

    this.palette.dispose();
    this.group.clear();
  }
}
