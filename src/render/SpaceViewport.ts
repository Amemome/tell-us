import {
  BufferGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  LineDashedMaterial,
  LineLoop,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import type {
  BridgeControlMode,
  BridgeModeId,
  RadarNavStatus,
  RadarNodeKind,
} from '../sim/state';
import { getAutoExpansionTier } from '../sim/hullSpecs';
import { defaultPhysicalSizeForKind, isCelestialMacroVisible } from '../sim/radar';
import { GridRenderer } from './GridRenderer';
import { MiningDroneSwarmRenderer } from './miningDroneSwarm';
import { ViewportCameraRig } from './viewport/cameraRig';
import {
  CelestialField,
  FAR_MAX_3D,
  NEAR_LIMIT_3D,
  NEAR_LINEAR_LIMIT_U,
  NEAR_LINEAR_SCALE,
} from './viewport/celestialField';
import { ViewportPreviewController } from './viewport/previewController';
import { createNebulaBackdrop, createStarField } from './viewport/spaceBackdrop';
import {
  createViewportOverlays,
  PREVIEW_OPTIONS,
  type ViewportOverlaysHandle,
} from './viewport/viewportOverlays';

export type ViewportNodeSnapshot = {
  id: string;
  kind: RadarNodeKind;
  physicalSize?: number;
  relForward: number;
  relRight: number;
  relUp: number;
  alt: number;
};

export type ViewportWorldSnapshot = {
  navStatus: RadarNavStatus;
  bridgeMode?: BridgeModeId;
  bridgeControlMode?: BridgeControlMode;
  currentSpeedU: number;
  droneCount: number;
  starnBreakRatio: number;
  radarRadiusU?: number;
  droneMiningRangeU: number;
  dockedNodeIds: readonly string[];
  hullTier?: number;
  hullLevel?: number;
  autoExpansionTier?: number;
  shipSizeMultiplier?: number;
  autonomousHarvestActive?: boolean;
  techLevels?: Readonly<Record<string, number>>;
  shipHeadingRad?: number;
  shipPitchRad?: number;
  nodes: ViewportNodeSnapshot[];
};

const createMiningRangeRing = (): {
  ring: LineLoop;
  geometry: BufferGeometry;
  material: LineDashedMaterial;
} => {
  const sides = 24;
  const positions: number[] = [];
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    positions.push(Math.cos(a), 0, Math.sin(a));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const material = new LineDashedMaterial({
    color: 0x4ea885,
    dashSize: 0.24,
    gapSize: 0.14,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const ring = new LineLoop(geometry, material);
  ring.computeLineDistances();
  ring.position.y = -0.35;
  ring.visible = false;
  return { ring, geometry, material };
};

const mapRangeUTo3D = (rangeU: number, effectiveRadiusU: number): number => {
  if (rangeU <= NEAR_LINEAR_LIMIT_U) {
    return Math.max(3.5, rangeU * NEAR_LINEAR_SCALE);
  }
  const spanU = Math.max(100, effectiveRadiusU - NEAR_LINEAR_LIMIT_U);
  const t = Math.min(1.25, (rangeU - NEAR_LINEAR_LIMIT_U) / spanU);
  return NEAR_LIMIT_3D + (FAR_MAX_3D - NEAR_LIMIT_3D) * Math.pow(t, 0.78);
};

export type SpaceViewportHandle = {
  toggleObservation: () => boolean;
  setVisible: (visible: boolean) => void;
  setDebugMode: (enabled: boolean) => void;
  setModuleCount: (count: number) => void;
  setHullStage: (tier: number) => void;
  syncWorld: (snapshot: ViewportWorldSnapshot) => void;
  dispose: () => void;
};

export const mountSpaceViewport = (
  container: HTMLElement,
  status: HTMLElement,
  debugViewerHost?: HTMLElement | null,
): SpaceViewportHandle => {
  const canvas = document.createElement('canvas');
  canvas.setAttribute(
    'aria-label',
    'tell-us 3D 관측 뷰포트. 드래그로 회전, 스크롤로 확대할 수 있습니다.',
  );
  canvas.setAttribute('tabindex', '0');
  canvas.style.imageRendering = 'auto';
  canvas.style.touchAction = 'none';

  const previousContainerPosition = container.style.position;
  if (window.getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }

  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'low-power',
    stencil: false,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(1, 1, false);
  renderer.setClearColor(0x040a0c);

  const scene = new Scene();
  const camera = new PerspectiveCamera(48, 1, 0.1, 1_400);
  const cameraRig = new ViewportCameraRig(camera);

  const hemisphereLight = new HemisphereLight(0xc8e4f4, 0x1d2630, 1.35);
  const keyLight = new DirectionalLight(0xfff1dc, 2.6);
  keyLight.position.set(6, 8, 5);
  const observatoryFillLight = new DirectionalLight(0xd2e8f2, 1.45);
  observatoryFillLight.position.set(-7, 5, -8);
  const rimLight = new DirectionalLight(0x4ea885, 1.1);
  rimLight.position.set(-6, -4, 6);
  scene.add(hemisphereLight, keyLight, observatoryFillLight, rimLight);

  const nebula = createNebulaBackdrop();
  const stars = createStarField();
  const droneSwarm = new MiningDroneSwarmRenderer();
  const miningRangeBoundary = createMiningRangeRing();
  const ship = new GridRenderer(scene);
  const celestialField = new CelestialField(scene);
  scene.add(nebula.mesh, stars.points, droneSwarm, miningRangeBoundary.ring);

  let disposed = false;
  let liveHullTier = 1;
  let liveHullLevel = 1;
  let liveAutoExpansionTier = 0;
  let frameId: number | null = null;
  let pendingResizeRafId: number | null = null;
  let userPaused = false;
  let visible = true;
  let previousFrameTime = 0;
  let starScrollZ = 0;

  let worldState: ViewportWorldSnapshot = {
    navStatus: 'cruising',
    bridgeMode: 'cruise',
    bridgeControlMode: 'autopilot',
    currentSpeedU: 0,
    droneCount: 2,
    starnBreakRatio: 0,
    radarRadiusU: 120,
    droneMiningRangeU: 24,
    dockedNodeIds: [],
    hullTier: 1,
    hullLevel: 1,
    autoExpansionTier: 0,
    shipSizeMultiplier: 1,
    autonomousHarvestActive: false,
    techLevels: { 'mining-capture:1': 1, 'megastructure-grid:1': 1 },
    shipHeadingRad: -Math.PI / 2,
    shipPitchRad: 0,
    nodes: [],
  };

  const getEffectiveRadarRadiusU = (): number => {
    if (
      typeof worldState.radarRadiusU === 'number' &&
      Number.isFinite(worldState.radarRadiusU) &&
      worldState.radarRadiusU > 0
    ) {
      return Math.max(120, worldState.radarRadiusU);
    }
    let maxDist = 120;
    for (const n of worldState.nodes) {
      const d = Math.hypot(n.relForward, n.relRight);
      if (d > maxDist) maxDist = d;
    }
    return maxDist;
  };

  const render = (): void => {
    renderer.render(scene, camera);
  };

  const updateStatus = (): void => {
    if (!visible) {
      status.textContent = '관제 전용';
      return;
    }
    if (userPaused) {
      status.textContent = '관측 중단';
      return;
    }
    if (document.visibilityState === 'hidden') {
      status.textContent = '탭 비활성';
      return;
    }
    if (previewCtrl.activePreview !== 'ship') {
      const opt = PREVIEW_OPTIONS.find((o) => o.id === previewCtrl.activePreview);
      status.textContent = `디버그: ${opt?.label ?? previewCtrl.activePreview}`;
      return;
    }
    const shipSizeMult = Math.max(1, worldState.shipSizeMultiplier ?? 1);
    const visibleNodes = worldState.nodes.filter((n) =>
      isCelestialMacroVisible(n.physicalSize ?? defaultPhysicalSizeForKind(n.kind), shipSizeMult),
    );
    const count = visibleNodes.length;
    const isAnchor = worldState.bridgeMode === 'anchor' || worldState.navStatus === 'docked';
    const dockedSet = new Set(worldState.dockedNodeIds);
    const dockedCount = visibleNodes.filter((n) => dockedSet.has(n.id)).length;
    if (isAnchor) {
      status.textContent =
        dockedCount > 1
          ? `광역 정박 채굴 · ${dockedCount}개 천체 · 드론 ${Math.floor(worldState.droneCount).toLocaleString('ko-KR')}기`
          : dockedCount === 1
            ? `정박 채굴 중 · 드론 ${Math.floor(worldState.droneCount).toLocaleString('ko-KR')}기`
            : worldState.autonomousHarvestActive
              ? `자율 편대 수급 · 반경 ${Math.round(worldState.droneMiningRangeU)}U`
              : `정박 대기 · 작전 반경 ${Math.round(worldState.droneMiningRangeU)}U`;
      return;
    }
    status.textContent =
      worldState.navStatus === 'traveling'
        ? `변침 접근 중 · ${Math.round(worldState.currentSpeedU)}U/s`
        : `선체 ${liveHullTier}단계 (Lv.${liveHullLevel}) · 천체 ${count}개 관측`;
  };

  let overlays: ViewportOverlaysHandle;
  const previewCtrl = new ViewportPreviewController(
    ship,
    droneSwarm,
    celestialField,
    cameraRig,
    () => overlays,
    () => liveHullTier,
    () => liveHullLevel,
    () => liveAutoExpansionTier,
    () => disposed,
    () => {
      status.textContent = '3D 오브젝트 로딩 중';
    },
    () => {
      updateStatus();
      ship.update(performance.now() / 1_000, camera);
      render();
    },
  );

  overlays = createViewportOverlays({
    onSelectPreview: (id) => previewCtrl.selectPreview(id),
    onSelectExpansionLevel: (level) => previewCtrl.setDebugExpansionLevel(level),
  });
  container.replaceChildren(canvas);
  if (debugViewerHost) {
    debugViewerHost.replaceChildren(overlays.previewBar, overlays.hullExpansionPreviewBar);
  }

  const applyLiveHullState = (tier: number, level: number, autoTier?: number): void => {
    const clampedTier = Number.isFinite(tier) ? Math.max(1, Math.min(12, Math.floor(tier))) : 1;
    const clampedLevel = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
    const nextAutoTier =
      typeof autoTier === 'number' && Number.isFinite(autoTier)
        ? Math.max(0, Math.floor(autoTier))
        : getAutoExpansionTier(clampedLevel, clampedTier);
    const prevTier = liveHullTier;
    const prevLevel = liveHullLevel;
    const prevAutoTier = liveAutoExpansionTier;
    liveHullTier = clampedTier;
    liveHullLevel = clampedLevel;
    liveAutoExpansionTier = nextAutoTier;

    if (previewCtrl.activePreview === 'ship') {
      const prevRadius = ship.getVisualRadius();
      ship.setHullState(clampedTier, clampedLevel, nextAutoTier);
      const nextRadius = ship.getVisualRadius();

      if (
        clampedTier !== prevTier ||
        (clampedTier >= 12 &&
          (nextAutoTier !== prevAutoTier ||
            (clampedLevel !== prevLevel && Math.abs(nextRadius - prevRadius) > 0.35)))
      ) {
        cameraRig.applyFraming(
          'ship',
          clampedTier,
          clampedTier >= 12 ? Math.min(10, nextAutoTier) : 0,
          nextRadius,
          ship.getCameraTargetOffset(),
        );
      }
      previewCtrl.syncExpansionPreviewBar();
    }
  };

  const resetCamera = (): void => {
    previewCtrl.resetCamera();
    if (userPaused && visible && !disposed) render();
  };

  canvas.addEventListener('dblclick', resetCamera);

  const handleControlsChange = (): void => {
    if (userPaused && visible && !disposed) {
      ship.update(performance.now() / 1_000, camera);
      render();
    }
  };

  const animate = (now: number): void => {
    frameId = null;
    if (disposed || !visible || userPaused || document.visibilityState === 'hidden') return;

    const elapsedSeconds =
      previousFrameTime === 0 ? 0 : Math.min((now - previousFrameTime) / 1_000, 0.05);
    previousFrameTime = now;

    const totalSeconds = now / 1_000;
    const effectiveRadiusU = getEffectiveRadarRadiusU();
    const speed3D =
      previewCtrl.activePreview === 'ship'
        ? Math.min(36, worldState.currentSpeedU * (FAR_MAX_3D / effectiveRadiusU))
        : 5.5;

    starScrollZ += Math.min(48, Math.max(0.8, speed3D * 2.1)) * elapsedSeconds;
    nebula.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uOffsetZ.value = starScrollZ;

    if (previewCtrl.activePreview === 'ship') {
      ship.group.rotation.z = liveHullTier <= 6 ? Math.sin(totalSeconds * 0.5) * 0.02 : 0;
      cameraRig.applyShipAttitude(
        ship.group,
        liveHullTier,
        worldState.shipHeadingRad ?? -Math.PI / 2,
        worldState.shipPitchRad ?? 0,
        elapsedSeconds,
      );
      const isAnchorMode =
        worldState.bridgeMode === 'anchor' || worldState.navStatus === 'docked';
      const speedRatio = Math.min(1.2, Math.max(0, speed3D / 14));
      ship.updateHullAnimation(elapsedSeconds, {
        timeSeconds: totalSeconds,
        camera,
        preserveRoll: true,
        isAnchored: isAnchorMode,
        speedRatio,
      });
      const shipSizeMult = Math.max(1, worldState.shipSizeMultiplier ?? 1);
      const dockedPositions = celestialField.updateWorldNodes(
        elapsedSeconds,
        totalSeconds,
        speed3D,
        camera,
        shipSizeMult,
        true,
      );
      const miningRange3D = mapRangeUTo3D(worldState.droneMiningRangeU, effectiveRadiusU);
      const swarmTargets = celestialField.getSwarmTargets(miningRange3D);
      droneSwarm.visible = true;
      droneSwarm.update({
        dt: elapsedSeconds,
        timeSeconds: totalSeconds,
        hullPosition: ship.group.position,
        hullQuaternion: ship.group.quaternion,
        hullVisualRadius: ship.getVisualRadius(),
        hullTier: liveHullTier,
        shipSizeMultiplier: shipSizeMult,
        autonomousHarvestActive: worldState.autonomousHarvestActive,
        techLevels: worldState.techLevels,
        bridgeMode: worldState.bridgeMode,
        bridgeControlMode: worldState.bridgeControlMode,
        isDocked: dockedPositions.length > 0,
        targets: swarmTargets,
      });

      miningRangeBoundary.ring.visible = isAnchorMode;
      if (isAnchorMode) {
        miningRangeBoundary.ring.scale.setScalar(miningRange3D);
        miningRangeBoundary.ring.rotation.y = totalSeconds * 0.06;
      }
    } else {
      miningRangeBoundary.ring.visible = previewCtrl.activePreview === 'drones';
      if (previewCtrl.activePreview === 'drones') {
        miningRangeBoundary.ring.scale.setScalar(8.4);
        miningRangeBoundary.ring.rotation.y = totalSeconds * 0.08;
      }
      previewCtrl.stepDebugFrame(elapsedSeconds, totalSeconds, camera);
    }

    cameraRig.update();
    render();
    frameId = window.requestAnimationFrame(animate);
  };

  const stopLoop = (): void => {
    if (frameId === null) return;
    window.cancelAnimationFrame(frameId);
    frameId = null;
    previousFrameTime = 0;
  };

  const syncLoop = (): void => {
    const shouldRun =
      !disposed && visible && !userPaused && document.visibilityState !== 'hidden';
    if (!shouldRun) {
      stopLoop();
      updateStatus();
      return;
    }
    updateStatus();
    if (frameId === null) frameId = window.requestAnimationFrame(animate);
  };

  const resize = (): void => {
    if (disposed || !visible) return;
    const bounds = container.getBoundingClientRect();
    // Never shrink WebGL backbuffer to 1x1 when container is display:none (refining / control-only mode)
    if (bounds.width < 2 || bounds.height < 2) return;
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    cameraRig.update();
    if (userPaused || document.visibilityState === 'hidden') {
      ship.update(performance.now() / 1_000, camera);
      render();
    }
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const handleVisibilityChange = (): void => syncLoop();
  document.addEventListener('visibilitychange', handleVisibilityChange);
  syncLoop();
  resize();
  render();

  cameraRig.initControls(
    canvas,
    () => liveHullTier,
    () => disposed,
    handleControlsChange,
    (msg) => {
      status.textContent = `카메라 조작을 초기화하지 못했습니다: ${msg}`;
    },
  );

  return {
    toggleObservation: () => {
      userPaused = !userPaused;
      syncLoop();
      if (userPaused && visible) render();
      return userPaused;
    },
    setVisible: (nextVisible) => {
      if (visible === nextVisible) return;
      visible = nextVisible;
      if (pendingResizeRafId !== null) {
        window.cancelAnimationFrame(pendingResizeRafId);
        pendingResizeRafId = null;
      }
      if (visible) {
        resize();
        ship.update(performance.now() / 1_000, camera);
        render();
        // Re-measure after CSS transition/display restoration settles so canvas never stays stale
        pendingResizeRafId = window.requestAnimationFrame(() => {
          pendingResizeRafId = null;
          if (!disposed && visible) {
            resize();
            ship.update(performance.now() / 1_000, camera);
            render();
          }
        });
      }
      syncLoop();
    },
    setDebugMode: (enabled) => {
      overlays.setDebugVisible(enabled);
      if (!enabled && previewCtrl.activePreview !== 'ship') {
        previewCtrl.selectPreview('ship');
      }
      updateStatus();
    },
    setModuleCount: (count) => {
      ship.setModuleCount(count);
    },
    setHullStage: (tier) => {
      applyLiveHullState(tier, liveHullLevel);
      if (userPaused && visible && !disposed) render();
    },
    syncWorld: (snapshot) => {
      worldState = snapshot;
      const nextTier = typeof worldState.hullTier === 'number' ? worldState.hullTier : liveHullTier;
      const nextLevel =
        typeof worldState.hullLevel === 'number' ? worldState.hullLevel : liveHullLevel;
      const nextAutoTier =
        typeof worldState.autoExpansionTier === 'number'
          ? worldState.autoExpansionTier
          : getAutoExpansionTier(nextLevel, nextTier);

      if (
        nextTier !== liveHullTier ||
        nextLevel !== liveHullLevel ||
        nextAutoTier !== liveAutoExpansionTier
      ) {
        applyLiveHullState(nextTier, nextLevel, nextAutoTier);
      }
      celestialField.syncWorldNodes(
        worldState.nodes,
        worldState.dockedNodeIds,
        getEffectiveRadarRadiusU(),
        worldState.starnBreakRatio,
        Math.max(1, worldState.shipSizeMultiplier ?? 1),
        previewCtrl.activePreview === 'ship',
        () => worldState.nodes,
        () => worldState.dockedNodeIds,
        getEffectiveRadarRadiusU,
        () => Math.max(1, worldState.shipSizeMultiplier ?? 1),
      );
      updateStatus();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stopLoop();
      if (pendingResizeRafId !== null) {
        window.cancelAnimationFrame(pendingResizeRafId);
        pendingResizeRafId = null;
      }
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cameraRig.dispose(handleControlsChange);
      ship.dispose();
      droneSwarm.dispose();
      miningRangeBoundary.geometry.dispose();
      miningRangeBoundary.material.dispose();
      celestialField.dispose();
      nebula.geometry.dispose();
      nebula.material.dispose();
      stars.geometry.dispose();
      stars.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      overlays.dispose();
      canvas.removeEventListener('dblclick', resetCamera);
      canvas.remove();
      container.style.position = previousContainerPosition;
    },
  };
};
