import Decimal from 'break_eternity.js';
import { recalculateDerivedStats } from '../sim/engine';
import { getCurrentHullTier } from '../sim/hullSpecs';
import { computeMaxYieldFromPhysicalSize, ensureRadarNodes } from '../sim/radar';
import { isRecipeUnlocked, RECIPES } from '../sim/recipes';
import {
  RESOURCE_IDS,
  type GameState,
  type HullTier,
  type TechStage,
  type TechTreeId,
} from '../sim/state';
import { getTechLevel, TECH_NODES } from '../sim/techTree';

export type DebugPanelHandle = {
  element: HTMLElement;
  setActive: (active: boolean) => void;
  sync: () => void;
  dispose: () => void;
};

const SPEED_OPTIONS: readonly number[] = [1, 5, 20, 100];

const unlockUpTo = (state: GameState, treeId: TechTreeId, maxStage: number, level = 1): void => {
  for (const node of TECH_NODES) {
    if (node.treeId === treeId && node.stage <= maxStage) {
      state.techLevels[node.id] = Math.max(state.techLevels[node.id] ?? 0, level);
    }
  }
};

const grantAllResources = (state: GameState, amount: number): void => {
  const addDec = new Decimal(amount);
  for (const id of RESOURCE_IDS) {
    state.resources[id] = state.resources[id].plus(addDec);
  }
};

const applyEpochPreset = (state: GameState, preset: 'e1' | 'e2' | 'e3' | 'e4' | 't12'): void => {
  if (preset === 'e1') {
    unlockUpTo(state, 'mining-capture', 2, 1);
    unlockUpTo(state, 'refining-materials', 2, 1);
    unlockUpTo(state, 'megastructure-grid', 3, 2);
    grantAllResources(state, 500);
  } else if (preset === 'e2') {
    unlockUpTo(state, 'mining-capture', 4, 2);
    unlockUpTo(state, 'refining-materials', 4, 2);
    unlockUpTo(state, 'megastructure-grid', 6, 5);
    unlockUpTo(state, 'propulsion-navigation', 3, 2);
    unlockUpTo(state, 'long-range-observation', 3, 2);
    unlockUpTo(state, 'power-transmission', 3, 2);
    unlockUpTo(state, 'matter-storage', 3, 2);
    grantAllResources(state, 5_000);
  } else if (preset === 'e3') {
    unlockUpTo(state, 'mining-capture', 5, 3);
    unlockUpTo(state, 'refining-materials', 5, 3);
    unlockUpTo(state, 'megastructure-grid', 9, 5);
    unlockUpTo(state, 'propulsion-navigation', 4, 2);
    unlockUpTo(state, 'long-range-observation', 5, 2);
    unlockUpTo(state, 'power-transmission', 4, 2);
    unlockUpTo(state, 'matter-storage', 4, 2);
    unlockUpTo(state, 'drones-exploration', 4, 2);
    unlockUpTo(state, 'thermodynamics', 3, 2);
    unlockUpTo(state, 'core-extraction', 3, 2);
    unlockUpTo(state, 'orbital-sync', 3, 2);
    unlockUpTo(state, 'gravity-control', 5, 1);
    state.seedsRestored = true;
    grantAllResources(state, 50_000);
  } else if (preset === 'e4') {
    applyEpochPreset(state, 'e3');
    state.starn.shellBroken = true;
    state.starn.breakProgress = 1;
    unlockUpTo(state, 'mining-capture', 6, 3);
    unlockUpTo(state, 'refining-materials', 6, 3);
    unlockUpTo(state, 'megastructure-grid', 11, 5);
    unlockUpTo(state, 'metric-control', 4, 2);
    unlockUpTo(state, 'constant-tuning', 4, 2);
    grantAllResources(state, 250_000);
  } else if (preset === 't12') {
    applyEpochPreset(state, 'e4');
    for (const node of TECH_NODES) {
      state.techLevels[node.id] = Math.max(state.techLevels[node.id] ?? 0, 2);
    }
    state.techLevels['megastructure-grid:12'] = 50;
    grantAllResources(state, 1_000_000);
  }

  state.hullTier = getCurrentHullTier(state) as HullTier;
  ensureRadarNodes(state);
  recalculateDerivedStats(state);
};

const dockAtStarnForBreakTest = (state: GameState): void => {
  applyEpochPreset(state, 'e3');
  state.starn.shellBroken = false;
  state.starn.breakProgress = 0;
  state.resources.antimatter = Decimal.max(state.resources.antimatter, new Decimal(120));

  const existing = state.radar.nodes.find((n) => n.kind === 'starn');
  const starnId = existing?.id ?? `debug-starn-${Date.now()}`;
  if (existing) {
    existing.x = state.radar.shipX + 2;
    existing.y = state.radar.shipY;
    existing.alt = state.radar.shipZ ?? 0;
  } else {
    const starnSize = 165_000;
    const starnYield = computeMaxYieldFromPhysicalSize(starnSize);
    state.radar.nodes.push({
      id: starnId,
      kind: 'starn',
      name: '[디버그] 특이천체 스타른',
      x: state.radar.shipX + 2,
      y: state.radar.shipY,
      alt: state.radar.shipZ ?? 0,
      physicalSize: starnSize,
      baseRates: { 'metric-residue': 10.5, 'degenerate-nuclei': 3.5 },
      maxYield: starnYield,
      remainingYield: starnYield,
    });
  }
  state.bridge.controlMode = 'anchor';
  state.bridge.effectiveAction = 'anchor';
  state.radar.targetNodeId = starnId;
  state.radar.dockedNodeIds = [starnId];
  state.radar.navStatus = 'docked';
  recalculateDerivedStats(state);
};

export const mountDebugPanel = (
  state: GameState,
  callbacks: {
    getSpeedMultiplier: () => number;
    setSpeedMultiplier: (speed: number) => void;
    onExitDebug: () => void;
    onMutated: () => void;
  },
): DebugPanelHandle => {
  const bar = document.createElement('section');
  bar.className = 'debug-sandbox-bar';
  bar.setAttribute('aria-label', '디버그 샌드박스 콘솔');
  bar.hidden = true;

  bar.innerHTML = `
    <div class="debug-bar-head">
      <div class="debug-badge-group">
        <span class="debug-live-badge">⚙ DEBUG SANDBOX</span>
        <span class="debug-safe-note">실제 저장 비활성 · 종료 시 진입 전 상태로 100% 원상복구</span>
      </div>
      <div class="debug-telemetry-inline" data-debug-telemetry></div>
      <button type="button" class="debug-exit-btn" data-debug-exit>원상복구 · 디버그 종료</button>
    </div>

    <div class="debug-bar-controls">
      <div class="debug-group">
        <span class="debug-group-label">시대 프리셋</span>
        <button type="button" class="debug-btn" data-debug-preset="e1">E1 개척기</button>
        <button type="button" class="debug-btn" data-debug-preset="e2">E2 항해기</button>
        <button type="button" class="debug-btn" data-debug-preset="e3">E3 방주기</button>
        <button type="button" class="debug-btn" data-debug-preset="e4">E4 조율기</button>
        <button type="button" class="debug-btn is-accent" data-debug-preset="t12">T12 무한증축(Lv.50)</button>
      </div>

      <div class="debug-group">
        <span class="debug-group-label">테스트 액션</span>
        <button type="button" class="debug-btn" data-debug-grant="10000">+10K 전 자원</button>
        <button type="button" class="debug-btn" data-debug-grant="1000000">+1M 전 자원</button>
        <button type="button" class="debug-btn" data-debug-action="starn-dock">스타른 정박(파쇄)</button>
        <button type="button" class="debug-btn" data-debug-action="unlock-constants">7대 우주상수 해금</button>
      </div>

      <div class="debug-group">
        <span class="debug-group-label">시뮬 배속</span>
        ${SPEED_OPTIONS.map(
          (spd) =>
            `<button type="button" class="debug-btn" data-debug-speed="${spd}">×${spd}</button>`,
        ).join('')}
      </div>
    </div>

    <div class="debug-viewer-slot" data-debug-viewer-slot></div>
  `;

  let active = false;
  const teleEl = bar.querySelector<HTMLElement>('[data-debug-telemetry]')!;

  const sync = (): void => {
    if (!active) return;
    const tier = getCurrentHullTier(state);
    const hullLv = getTechLevel(state, 'megastructure-grid', tier as TechStage);
    const unlockedRecipes = RECIPES.filter((r) => isRecipeUnlocked(state, r)).length;
    const totalConstLv = Object.values(state.cosmicConstants).reduce((s, v) => s + v, 0);
    const spd = callbacks.getSpeedMultiplier();
    const teleText = `선체 T${tier} (Lv.${hullLv} · 증축 ${state.autoExpansionTier}) · 공정 ${unlockedRecipes}/${RECIPES.length} · 상수 합 ${totalConstLv} · 배속 ×${spd}`;
    if (teleEl.textContent !== teleText) {
      teleEl.textContent = teleText;
    }

    bar.querySelectorAll<HTMLButtonElement>('[data-debug-speed]').forEach((btn) => {
      const val = Number(btn.dataset.debugSpeed);
      btn.classList.toggle('is-selected', val === spd);
      btn.setAttribute('aria-pressed', String(val === spd));
    });
  };

  const handleClick = (event: MouseEvent): void => {
    if (!active) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest('[data-debug-exit]')) {
      callbacks.onExitDebug();
      return;
    }

    const presetBtn = target.closest<HTMLButtonElement>('[data-debug-preset]');
    if (presetBtn?.dataset.debugPreset) {
      applyEpochPreset(
        state,
        presetBtn.dataset.debugPreset as 'e1' | 'e2' | 'e3' | 'e4' | 't12',
      );
      callbacks.onMutated();
      sync();
      return;
    }

    const grantBtn = target.closest<HTMLButtonElement>('[data-debug-grant]');
    if (grantBtn?.dataset.debugGrant) {
      grantAllResources(state, Number(grantBtn.dataset.debugGrant));
      recalculateDerivedStats(state);
      callbacks.onMutated();
      sync();
      return;
    }

    const actionBtn = target.closest<HTMLButtonElement>('[data-debug-action]');
    if (actionBtn?.dataset.debugAction === 'starn-dock') {
      dockAtStarnForBreakTest(state);
      callbacks.onMutated();
      sync();
      return;
    }
    if (actionBtn?.dataset.debugAction === 'unlock-constants') {
      applyEpochPreset(state, 'e4');
      state.techLevels['constant-tuning:5'] = Math.max(1, state.techLevels['constant-tuning:5'] ?? 0);
      state.resources.darin = state.resources.darin.plus(2_500);
      state.resources.phaseCrystal = state.resources.phaseCrystal.plus(2_500);
      recalculateDerivedStats(state);
      callbacks.onMutated();
      sync();
      return;
    }

    const speedBtn = target.closest<HTMLButtonElement>('[data-debug-speed]');
    if (speedBtn?.dataset.debugSpeed) {
      callbacks.setSpeedMultiplier(Number(speedBtn.dataset.debugSpeed));
      sync();
    }
  };

  bar.addEventListener('click', handleClick);

  return {
    element: bar,
    setActive: (nextActive) => {
      active = nextActive;
      bar.hidden = !nextActive;
      if (nextActive) sync();
    },
    sync,
    dispose: () => {
      bar.removeEventListener('click', handleClick);
    },
  };
};
