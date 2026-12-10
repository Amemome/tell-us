import { applyOfflineProgress, deserializeGame, serializeGame } from './sim/save';
import { createInitialState } from './sim/state';
import { setRefineryShare, tick } from './sim/engine';
import { mountHud } from './ui/hud';
import type { SpaceViewportHandle } from './render/SpaceViewport';
import './style.css';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('앱 루트 요소를 찾을 수 없습니다.');

const STORAGE_KEY = 'earth-two-save-v1';
let state = createInitialState();
let autosaveEnabled = true;
let startupMessage = '';

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    state = deserializeGame(saved);
    const offlineSeconds = applyOfflineProgress(state);
    startupMessage = offlineSeconds >= 1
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
  localStorage.setItem(STORAGE_KEY, serializeGame(state));
  state.lastUpdatedAtMs = Date.now();
  autosaveEnabled = true;
};

const getVisibleModuleCount = (): number =>
  Math.min(27, 2 + Math.floor(state.resources.basicStructure.toNumber()));

let viewport: SpaceViewportHandle | null = null;
let viewportVisible = true;
let appDisposed = false;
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
});

const viewportContainer = root.querySelector<HTMLElement>('[data-viewport]');
const viewportStatus = root.querySelector<HTMLElement>('[data-viewport-status]');
const observationButton = root.querySelector<HTMLButtonElement>('[data-observation-toggle]');
if (!viewportContainer || !viewportStatus || !observationButton) {
  throw new Error('3D 관측창 요소를 찾을 수 없습니다.');
}

void import('./render/SpaceViewport')
  .then(({ mountSpaceViewport }) => {
    if (appDisposed) return;
    viewport = mountSpaceViewport(viewportContainer, viewportStatus);
    viewport.setModuleCount(getVisibleModuleCount());
    viewport.setVisible(viewportVisible);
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
  tick(state, elapsedSeconds);
}, 100);

const autosaveInterval = window.setInterval(() => {
  if (!autosaveEnabled) return;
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
  const event = new Event('earth-two-hud-update');
  window.dispatchEvent(event);
  viewport?.setModuleCount(getVisibleModuleCount());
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
