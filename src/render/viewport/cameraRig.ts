import type { Group, PerspectiveCamera } from 'three';
import type { OrbitControls as OrbitControlsType } from 'three/addons/controls/OrbitControls.js';
import type { PreviewId } from './viewportOverlays';

// Normalized 3/4 observatory hero view vector matching [-5.8, 3.6, -7.2]
const HERO_DIR_LEN = Math.hypot(-5.8, 3.6, -7.2);
const HERO_DIR: readonly [number, number, number] = [
  -5.8 / HERO_DIR_LEN,
  3.6 / HERO_DIR_LEN,
  -7.2 / HERO_DIR_LEN,
];

export const DEFAULT_CAMERA_POS: readonly [number, number, number] = [-5.8, 3.6, -7.2];
export const DEFAULT_CAMERA_TARGET: readonly [number, number, number] = [0, 0.08, 0.2];

const DEFAULT_TIER_VISUAL_RADIUS: readonly number[] = [
  2.35, // Tier 1
  3.45, // Tier 2
  4.25, // Tier 3
  3.9,  // Tier 4
  5.15, // Tier 5
  5.85, // Tier 6
  6.1,  // Tier 7
  6.8,  // Tier 8
  7.75, // Tier 9
  6.2,  // Tier 10
  6.9,  // Tier 11
  8.35, // Tier 12 base
];

export class ViewportCameraRig {
  private controls: OrbitControlsType | null = null;
  private prevHeadingRad: number | null = null;
  private smoothedRollRad = 0;
  private smoothedPitchRad = 0;

  constructor(private readonly camera: PerspectiveCamera) {
    this.camera.position.set(...DEFAULT_CAMERA_POS);
  }

  private computeIdealHullDistance(visualRadius: number): number {
    const halfFovRad = ((this.camera.fov || 48) * Math.PI) / 360;
    // Keeps every hull tier comfortably within ~64% of vertical viewport without clipping rings/plumes
    const baseDist = (visualRadius / Math.sin(halfFovRad)) * 1.48;
    return Math.max(7.8, baseDist);
  }

  initControls(
    canvas: HTMLCanvasElement,
    getInitialHullTier: () => number,
    isDisposed: () => boolean,
    onControlsChange: () => void,
    onError: (msg: string) => void,
  ): void {
    void import('three/addons/controls/OrbitControls.js')
      .then(({ OrbitControls }) => {
        if (isDisposed()) return;
        const ctrl = new OrbitControls(this.camera, canvas);
        ctrl.enableDamping = true;
        ctrl.dampingFactor = 0.065;
        ctrl.enableZoom = true;
        const tier = Math.max(1, Math.min(12, Math.floor(getInitialHullTier())));
        const radius = DEFAULT_TIER_VISUAL_RADIUS[tier - 1] ?? 2.35;
        ctrl.minDistance = Math.max(2.6, radius * 1.15);
        ctrl.maxDistance = Math.max(96, this.computeIdealHullDistance(radius) * 4.5);
        ctrl.minPolarAngle = 0.08;
        ctrl.maxPolarAngle = Math.PI - 0.08;
        ctrl.target.set(...DEFAULT_CAMERA_TARGET);
        ctrl.addEventListener('change', onControlsChange);
        ctrl.update();
        this.controls = ctrl;
        onControlsChange();
      })
      .catch((error: unknown) => {
        onError(error instanceof Error ? error.message : '알 수 없는 오류');
      });
  }

  applyFraming(
    previewId: PreviewId,
    hullTier: number,
    finalRingCount = 0,
    visualRadius?: number,
    targetOffset: readonly [number, number, number] = [0, 0, 0],
  ): void {
    if (previewId === 'ship' || previewId.startsWith('hull-')) {
      const clampedTier = Math.max(1, Math.min(12, Math.floor(hullTier)));
      const fallbackRadius =
        (DEFAULT_TIER_VISUAL_RADIUS[clampedTier - 1] ?? 2.35) +
        (clampedTier >= 12 ? Math.max(0, finalRingCount) * 0.62 : 0);
      const radius =
        typeof visualRadius === 'number' && Number.isFinite(visualRadius) && visualRadius > 0
          ? visualRadius
          : fallbackRadius;

      const dist = this.computeIdealHullDistance(radius);
      const [tx, ty, tz] = targetOffset;

      if (this.controls) {
        this.controls.minDistance = Math.max(2.6, radius * 1.12);
        this.controls.maxDistance = Math.max(110, dist * 4.5);
        this.controls.target.set(tx, ty, tz);
      }

      this.camera.position.set(
        tx + HERO_DIR[0] * dist,
        ty + HERO_DIR[1] * dist,
        tz + HERO_DIR[2] * dist,
      );
      this.camera.lookAt(tx, ty, tz);
    } else if (previewId === 'drones') {
      if (this.controls) {
        this.controls.minDistance = 4.0;
        this.controls.maxDistance = 120;
      }
      this.camera.position.set(-9.5, 6.8, -8.5);
      this.controls?.target.set(0, 0.2, 2.8);
    } else if (previewId === 'skybox') {
      if (this.controls) {
        this.controls.minDistance = 1.0;
        this.controls.maxDistance = 120;
      }
      this.camera.position.set(0, 0, -6);
      this.controls?.target.set(0, 0, 20);
    } else {
      if (this.controls) {
        this.controls.minDistance = 2.4;
        this.controls.maxDistance = 120;
      }
      this.camera.position.set(5.4, 3.6, 6.8);
      this.controls?.target.set(0, 0, 0);
    }
    this.controls?.update();
  }

  applyShipAttitude(
    shipGroup: Group,
    hullTier: number,
    headingRad: number,
    pitchRad: number,
    elapsedSeconds: number,
  ): void {
    let targetRoll = 0;
    if (this.prevHeadingRad !== null) {
      let dH = headingRad - this.prevHeadingRad;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      targetRoll = Math.max(-0.24, Math.min(0.24, -dH * 2.2));
    }
    this.prevHeadingRad = headingRad;

    const attLerp = 1 - Math.exp(-8 * elapsedSeconds);
    this.smoothedRollRad += (targetRoll - this.smoothedRollRad) * attLerp;
    this.smoothedPitchRad += (pitchRad * 0.42 - this.smoothedPitchRad) * attLerp;

    if (hullTier <= 6) {
      shipGroup.rotation.x = -this.smoothedPitchRad;
      shipGroup.rotation.z += this.smoothedRollRad;
    } else {
      shipGroup.rotation.x = -this.smoothedPitchRad * 0.22;
    }
  }

  update(): void {
    this.controls?.update();
  }

  dispose(onControlsChange: () => void): void {
    this.controls?.removeEventListener('change', onControlsChange);
    this.controls?.dispose();
    this.controls = null;
  }
}
