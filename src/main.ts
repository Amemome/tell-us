import { applyOfflineProgress, deserializeGame, serializeGame } from './sim/save';
import { createInitialState } from './sim/state';
import {
  isAutonomousHarvestActive,
  recalculateDerivedStats,
  setRefineryShare,
  tick,
} from './sim/engine';
import {
  ensureRadarNodes,
  getActiveDroneCount,
  getCurrentShipSpeed,
  getDroneMiningRange,
  getRadarRadius,
} from './sim/radar';
import { getAutoExpansionTier, getCurrentHullTier } from './sim/hullSpecs';
import { getTechLevel } from './sim/techTree';
import { mountHud } from './ui/hud';
import type {
  SpaceViewportHandle,
  ViewportNodeSnapshot,
  ViewportWorldSnapshot,
} from './render/SpaceViewport';
import './style.css';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('앱 루트 요소를 찾을 수 없습니다.');

const STORAGE_KEY = 'tell-us-save-v1';
let state = createInitialState();
ensureRadarNodes(state);
recalculateDerivedStats(state);
let autosaveEnabled = true;
let startupMessage = '';
let debugModeActive = false;
let debugBackupSave: string | null = null;
let debugSpeedMultiplier = 1;

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    state = deserializeGame(saved);
    const offlineSeconds = applyOfflineProgress(state);
    startupMessage =
      offlineSeconds >= 1
        ? `오프라인 항해 ${Math.floor(offlineSeconds / 60)}분의 성과를 반영했습니다.`
        : '저장된 항해를 이어갑니다.';
  }
} catch (error) {
  autosaveEnabled = false;
  startupMessage = `저장 데이터를 불러오지 못했습니다. 자동 저장을 중지했습니다: ${
    error instanceof Error ? error.message : '알 수 없는 오류'
  }`;
}

const persist = (): void => {
  if (debugModeActive) {
    throw new Error('디버그 모드에서는 실제 저장이 비활성화됩니다. 디버그 종료 후 저장하세요.');
  }
  localStorage.setItem(STORAGE_KEY, serializeGame(state));
  state.lastUpdatedAtMs = Date.now();
  autosaveEnabled = true;
};

let viewport: SpaceViewportHandle | null = null;
let viewportVisible = true;
let appDisposed = false;

const getCurrentHullStage = (): number => getCurrentHullTier(state);

const getCurrentHullLevel = (): number => {
  const tier = getCurrentHullTier(state);
  return Math.max(1, getTechLevel(state, 'megastructure-grid', tier));
};

const buildWorldSnapshot = (): ViewportWorldSnapshot => {
  const cosH = Math.cos(state.radar.shipHeadingRad);
  const sinH = Math.sin(state.radar.shipHeadingRad);
  const isAnchored = state.bridge.effectiveAction === 'anchor';

  const nodes: ViewportNodeSnapshot[] = state.radar.nodes.map((node) => {
    const dx = node.x - state.radar.shipX;
    const dy = node.y - state.radar.shipY;
    return {
      id: node.id,
      kind: node.kind,
      physicalSize: node.physicalSize,
      relForward: dx * cosH + dy * sinH,
      relRight: -dx * sinH + dy * cosH,
      relUp: node.alt - (state.radar.shipZ ?? 0),
      alt: node.alt,
    };
  });

  return {
    navStatus: state.radar.navStatus,
    bridgeMode: state.bridge.effectiveAction,
    bridgeControlMode: state.bridge.controlMode,
    currentSpeedU: getCurrentShipSpeed(state),
    droneCount: getActiveDroneCount(state),
    starnBreakRatio: state.starn.shellBroken ? 1 : state.starn.breakProgress,
    radarRadiusU: getRadarRadius(state),
    droneMiningRangeU: getDroneMiningRange(state),
    dockedNodeIds: isAnchored ? [...state.radar.dockedNodeIds] : [],
    hullTier: getCurrentHullStage(),
    hullLevel: getCurrentHullLevel(),
    autoExpansionTier: getAutoExpansionTier(getCurrentHullLevel(), getCurrentHullStage()),
    shipSizeMultiplier: state.hullMultiplier,
    autonomousHarvestActive: isAutonomousHarvestActive(state),
    techLevels: state.techLevels,
    shipHeadingRad: state.radar.shipHeadingRad,
    shipPitchRad: state.radar.shipPitchRad,
    nodes,
  };
};

const syncViewportFromState = (): void => {
  ensureRadarNodes(state);
  recalculateDerivedStats(state);
  viewport?.setHullStage(getCurrentHullStage());
  viewport?.syncWorld(buildWorldSnapshot());
};

const disposeHud = mountHud(root, state, {
  onShareChange: (recipeId, value) => setRefineryShare(state, recipeId, value),
  onImport: (save) => {
    const loaded = deserializeGame(save);
    applyOfflineProgress(loaded);
    localStorage.setItem(STORAGE_KEY, serializeGame(loaded));
    state = loaded;
    window.location.reload();
  },
  onExport: () => serializeGame(state),
  onSave: persist,
  onToggleObservation: () => viewport?.toggleObservation() ?? false,
  onToggleViewport: (visible) => {
    viewportVisible = visible;
    viewport?.setVisible(visible);
  },
  onToggleDebugMode: () => {
    if (!debugModeActive) {
      debugBackupSave = serializeGame(state);
      debugModeActive = true;
      debugSpeedMultiplier = 1;
      viewport?.setDebugMode(true);
      return true;
    }

    if (debugBackupSave !== null) {
      const restored = deserializeGame(debugBackupSave);
      Object.assign(state, restored);
      debugBackupSave = null;
    }
    debugModeActive = false;
    debugSpeedMultiplier = 1;
    viewport?.setDebugMode(false);
    syncViewportFromState();
    return false;
  },
  getDebugSpeedMultiplier: () => debugSpeedMultiplier,
  setDebugSpeedMultiplier: (speed) => {
    debugSpeedMultiplier = debugModeActive ? Math.max(1, Math.min(100, speed)) : 1;
  },
  onStateMutated: syncViewportFromState,
});

const viewportContainer = root.querySelector<HTMLElement>('[data-viewport]');
const viewportStatus = root.querySelector<HTMLElement>('[data-viewport-status]');
const observationButton = root.querySelector<HTMLButtonElement>('[data-observation-toggle]');
const debugViewerSlot = root.querySelector<HTMLElement>('[data-debug-viewer-slot]');
if (!viewportContainer || !viewportStatus || !observationButton) {
  throw new Error('3D 관측창 요소를 찾을 수 없습니다.');
}

void import('./render/SpaceViewport')
  .then(({ mountSpaceViewport }) => {
    if (appDisposed) return;
    viewport = mountSpaceViewport(viewportContainer, viewportStatus, debugViewerSlot);
    syncViewportFromState();
    viewport.setVisible(viewportVisible);
    viewport.setDebugMode(debugModeActive);
  })
  .catch((error: unknown) => {
    viewportStatus.textContent = '렌더링 오류';
    viewportContainer.textContent = `3D 뷰포트를 초기화하지 못했습니다: ${
      error instanceof Error ? error.message : '알 수 없는 오류'
    }`;
    observationButton.disabled = true;
  });

if (startupMessage) {
  const status = root.querySelector<HTMLElement>('[data-save-status]');
  if (status) status.textContent = startupMessage;
}

let lastTickAt = performance.now();
const simulationInterval = window.setInterval(() => {
  const now = performance.now();
  const elapsedSeconds = (now - lastTickAt) / 1_000;
  lastTickAt = now;
  const effectiveElapsed = elapsedSeconds * (debugModeActive ? debugSpeedMultiplier : 1);
  tick(state, effectiveElapsed);
  viewport?.syncWorld(buildWorldSnapshot());
}, 100);

const autosaveInterval = window.setInterval(() => {
  if (!autosaveEnabled || debugModeActive) return;
  try {
    persist();
  } catch (error) {
    autosaveEnabled = false;
    const status = root.querySelector<HTMLElement>('[data-save-status]');
    if (status) {
      status.textContent = `자동 저장을 중지했습니다: ${
        error instanceof Error ? error.message : '알 수 없는 오류'
      }`;
    }
  }
}, 10_000);

const hudInterval = window.setInterval(() => {
  window.dispatchEvent(new Event('tell-us-hud-update'));
  viewport?.setHullStage(getCurrentHullStage());
  viewport?.syncWorld(buildWorldSnapshot());
}, 200);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    appDisposed = true;
    window.clearInterval(simulationInterval);
    window.clearInterval(autosaveInterval);
    window.clearInterval(hudInterval);
    disposeHud();
    viewport?.dispose();
  });
}