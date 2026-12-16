import {
  getActiveRefineryAllocations,
  getRecipePowerDemandMW,
  getRecipeYieldMultiplier,
  runManualRecipeBatch,
  setAllUnlockedRefineryShares,
  setRefineryShare,
} from '../sim/engine';
import {
  canProcessRecipe,
  FACILITY_ORDER,
  isRecipeUnlocked,
  RECIPES,
  type FacilityType,
  type Recipe,
} from '../sim/recipes';
import { getCurrentHullTier } from '../sim/hullSpecs';
import { getMaxThrottle } from '../sim/techTree';
import type { GameState, RecipeId, ResourceId } from '../sim/state';
import { RESOURCE_LABELS, renderResourceIconSvg } from './resourceIcons';

const SVG_NS = 'http://www.w3.org/2000/svg';

const FACILITY_TAB_LABELS: Record<FacilityType, string> = {
  refinery: '① 정제소',
  accelerator: '② 가속기 링',
  condenser: '③ 에너지 응집기',
  resonator: '④ 위상 공명기',
};

const FACILITY_TIER_NUM: Record<FacilityType, string> = {
  refinery: '①',
  accelerator: '②',
  condenser: '③',
  resonator: '④',
};

/** 3-tier horizontal depth layers for staggered directional signposts */
const RECIPE_BASE_LAYER: Record<RecipeId, 1 | 2 | 3> = {
  // Layer 1 (Foreground): Basic thermochemical refining
  alloySmelting: 1,
  fuelEnrichment: 1,
  superconductorSintering: 1,
  // Layer 2 (Mid-depth): Accelerator & condenser processes
  metamaterialWeaving: 2,
  antimatterCollision: 2,
  photonicLithography: 2,
  degenerateStabilization: 2,
  // Layer 3 (Deep-layer): Exotic particles & metric phase resonance
  exoticSynthesis: 3,
  phaseCrystallization: 3,
  darinResonance: 3,
};

/** 열역학 단계에 따른 스로틀 게이지 상한(%): 100 ~ 150 */
const getMaxShare = (state: GameState): number => Math.round(getMaxThrottle(state) * 100);

const formatNum = (value: number, maxFrac = 2): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: maxFrac }).format(value);

const getRecipeStatus = (
  state: GameState,
  recipe: Recipe,
  effectiveRatio: number,
): { code: 'running' | 'paused' | 'no-input' | 'full' | 'global-off'; label: string } => {
  if (!state.bridge.autoFabricate) return { code: 'global-off', label: '자동 정지' };
  const share = state.refineryShares[recipe.id] ?? 0;
  if (share <= 0) return { code: 'paused', label: 'OFF' };

  for (const [resId, amount] of Object.entries(recipe.inputs)) {
    if (state.resources[resId as ResourceId].lt(amount)) {
      return { code: 'no-input', label: '원료 부족' };
    }
  }
  for (const [resId] of Object.entries(recipe.outputs)) {
    if (state.resources[resId as ResourceId].gte(state.storageCapacity)) {
      return { code: 'full', label: '저장 한계' };
    }
  }
  if (effectiveRatio > 0) return { code: 'running', label: '가동 중' };
  return { code: 'paused', label: '대기' };
};

/**
 * Inline double-hairline brass directional signpost SVG frame (chamfered tail notch + pointed ▶ arrowhead tip)
 * Uses non-scaling-stroke so hairline borders stay razor-crisp at any signpost width/height.
 */
const buildSignpostFrameSvg = (): string => `
  <svg class="signpost-frame-svg" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
    <polygon
      class="sp-frame-bg"
      points="14,2 946,2 997,60 946,118 14,118 2,106 11,60 2,14"
    />
    <polygon
      class="sp-frame-outer"
      points="14,2 946,2 997,60 946,118 14,118 2,106 11,60 2,14"
      vector-effect="non-scaling-stroke"
    />
    <polygon
      class="sp-frame-inner"
      points="19,7 943,7 989,60 943,113 19,113 8,103 16,60 8,17"
      vector-effect="non-scaling-stroke"
    />
    <line
      class="sp-frame-ticks"
      x1="34" y1="5" x2="930" y2="5"
      vector-effect="non-scaling-stroke"
    />
    <polygon class="sp-rivet-dot" points="20,9 23,12 20,15 17,12" />
    <polygon class="sp-rivet-dot" points="20,105 23,108 20,111 17,108" />
    <polygon class="sp-rivet-dot" points="941,9 944,12 941,15 938,12" />
    <polygon class="sp-rivet-dot" points="941,105 944,108 941,111 938,108" />
  </svg>
`;

/** Geometric astrolabe core SVG inside signpost center body (rotates & pulses with throttle) */
const buildChamberCoreSvg = (): string => `
  <svg class="sp-core-svg" viewBox="0 0 48 48" aria-hidden="true">
    <circle class="core-ring-outer" cx="24" cy="24" r="21" />
    <circle class="core-ring-dash" cx="24" cy="24" r="16.5" stroke-dasharray="3 4" />
    <g class="core-rotor">
      <polygon class="core-octagram" points="24,6 28.5,19.5 42,24 28.5,28.5 24,42 19.5,28.5 6,24 19.5,19.5" />
      <polygon class="core-diamond" points="24,11 37,24 24,37 11,24" />
    </g>
    <circle class="core-center-gem" cx="24" cy="24" r="4.2" />
  </svg>
`;

/**
 * Inlet Trace (Left Resource / BUS -> Unique Vertical Lane -> Signpost Left Upper Inlet):
 * (srcX, srcY) -> horizontal -> 45° chamfer into laneX -> vertical along laneX -> 45° chamfer -> horizontal into (dstX, dstY)
 */
const buildInletTracePath = (
  srcX: number,
  srcY: number,
  dstX: number,
  dstY: number,
  laneX: number,
): string => {
  const dy = dstY - srcY;
  const absDy = Math.abs(dy);
  if (absDy < 2) {
    return `M ${srcX.toFixed(1)} ${srcY.toFixed(1)} L ${dstX.toFixed(1)} ${dstY.toFixed(1)}`;
  }

  const sgnY = dy >= 0 ? 1 : -1;
  const sgnIn = laneX >= srcX ? 1 : -1;
  const sgnOut = dstX >= laneX ? 1 : -1;
  const c1 = Math.min(6, Math.abs(laneX - srcX) * 0.45, absDy * 0.35);
  const c2 = Math.min(6, Math.abs(dstX - laneX) * 0.45, absDy * 0.35);

  return [
    `M ${srcX.toFixed(1)} ${srcY.toFixed(1)}`,
    `L ${(laneX - sgnIn * c1).toFixed(1)} ${srcY.toFixed(1)}`,
    `L ${laneX.toFixed(1)} ${(srcY + sgnY * c1).toFixed(1)}`,
    `L ${laneX.toFixed(1)} ${(dstY - sgnY * c2).toFixed(1)}`,
    `L ${(laneX + sgnOut * c2).toFixed(1)} ${dstY.toFixed(1)}`,
    `L ${dstX.toFixed(1)} ${dstY.toFixed(1)}`,
  ].join(' ');
};

/**
 * Outlet Return Trace (Signpost Arrowhead Tip -> Under-Signpost Channel -> Unique Vertical Lane -> Left Resource / BUS):
 * Never crosses over signpost body text/controls.
 */
const buildUnderSignpostReturnPath = (
  outX: number,
  outY: number,
  underY: number,
  laneX: number,
  dstX: number,
  dstY: number,
): string => {
  const stubX = outX + 10;
  const dropDy = Math.max(4, underY - outY);
  const cDrop = Math.min(6, dropDy * 0.38);

  const pts: string[] = [
    `M ${outX.toFixed(1)} ${outY.toFixed(1)}`,
    `L ${(stubX - cDrop).toFixed(1)} ${outY.toFixed(1)}`,
    `L ${stubX.toFixed(1)} ${(outY + cDrop).toFixed(1)}`,
    `L ${stubX.toFixed(1)} ${(underY - cDrop).toFixed(1)}`,
    `L ${(stubX - cDrop).toFixed(1)} ${underY.toFixed(1)}`,
  ];

  const dy = dstY - underY;
  const absDy = Math.abs(dy);
  if (absDy < 2) {
    pts.push(`L ${dstX.toFixed(1)} ${dstY.toFixed(1)}`);
  } else {
    const sgnY = dy >= 0 ? 1 : -1;
    const c1 = Math.min(6, Math.abs(stubX - laneX) * 0.2, absDy * 0.35);
    const c2 = Math.min(6, Math.abs(laneX - dstX) * 0.45, absDy * 0.35);
    const sgnToDst = dstX >= laneX ? 1 : -1;

    pts.push(
      `L ${(laneX + c1).toFixed(1)} ${underY.toFixed(1)}`,
      `L ${laneX.toFixed(1)} ${(underY + sgnY * c1).toFixed(1)}`,
      `L ${laneX.toFixed(1)} ${(dstY - sgnY * c2).toFixed(1)}`,
      `L ${(laneX + sgnToDst * c2).toFixed(1)} ${dstY.toFixed(1)}`,
      `L ${dstX.toFixed(1)} ${dstY.toFixed(1)}`,
    );
  }

  return pts.join(' ');
};

/** Fit unlocked active recipe throttles cleanly within powerOutputMW so operationSpeed stays 100% */
const fitRefinerySharesToPowerBudget = (state: GameState): void => {
  const unlocked = RECIPES.filter((r) => isRecipeUnlocked(state, r));
  if (unlocked.length === 0) return;

  const budgetMW = state.powerOutputMW.toNumber();
  if (!Number.isFinite(budgetMW) || budgetMW <= 0) {
    setAllUnlockedRefineryShares(state, 0);
    return;
  }

  const activeTargets = unlocked.filter((r) => (state.refineryShares[r.id] ?? 0) > 0);
  const targets = activeTargets.length > 0 ? activeTargets : unlocked;

  const working = new Map<RecipeId, number>();
  if (activeTargets.length > 0) {
    let curMW = 0;
    for (const r of targets) {
      const sh = Math.max(0, Math.min(100, Math.round(state.refineryShares[r.id] ?? 0)));
      working.set(r.id, sh);
      curMW += r.powerMW * (sh / 100);
    }
    const scale = curMW > 0 ? budgetMW / curMW : 1;
    for (const r of targets) {
      const prev = working.get(r.id) ?? 0;
      const scaled = Math.min(100, Math.max(0, Math.floor((prev * scale) / 10) * 10));
      working.set(r.id, scaled);
    }
  } else {
    const maxMW = targets.reduce((sum, r) => sum + r.powerMW, 0);
    const uniform = maxMW > 0 ? Math.min(100, Math.floor((budgetMW / maxMW) * 10) * 10) : 100;
    for (const r of targets) {
      working.set(r.id, uniform);
    }
  }

  const calcTotal = (): number => {
    let total = 0;
    for (const r of targets) {
      total += r.powerMW * ((working.get(r.id) ?? 0) / 100);
    }
    return total;
  };

  const descByPower = [...targets].sort((a, b) => b.powerMW - a.powerMW);
  let guard = 0;
  while (calcTotal() > budgetMW + 0.01 && guard < 120) {
    guard += 1;
    let trimmed = false;
    for (const r of descByPower) {
      const cur = working.get(r.id) ?? 0;
      if (cur >= 10) {
        working.set(r.id, cur - 10);
        trimmed = true;
        if (calcTotal() <= budgetMW + 0.01) break;
      }
    }
    if (!trimmed) break;
  }

  const ascByPower = [...targets].sort((a, b) => a.powerMW - b.powerMW);
  let fillGuard = 0;
  while (fillGuard < 120) {
    fillGuard += 1;
    let added = false;
    for (const r of ascByPower) {
      const cur = working.get(r.id) ?? 0;
      if (cur < 100 && calcTotal() + r.powerMW * 0.1 <= budgetMW + 0.01) {
        working.set(r.id, cur + 10);
        added = true;
      }
    }
    if (!added) break;
  }

  for (const r of targets) {
    setRefineryShare(state, r.id, working.get(r.id) ?? 0);
  }
};

export type RefiningFlowOptions = {
  onReturnToViewport?: () => void;
};

export type RefiningFlowPanelHandle = {
  element: HTMLElement;
  circuitSvg: SVGSVGElement;
  setActive: (active: boolean) => void;
  scheduleCircuitRedraw: () => void;
  sync: () => void;
  dispose: () => void;
};

type TraceJob =
  | {
      kind: 'inlet';
      isRunning: boolean;
      srcX: number;
      srcY: number;
      dstX: number;
      dstY: number;
      onBus: boolean;
      sortY: number;
    }
  | {
      kind: 'outlet';
      isRunning: boolean;
      outX: number;
      outY: number;
      underY: number;
      dstX: number;
      dstY: number;
      rowEl: HTMLElement | null;
      onBus: boolean;
      sortY: number;
    };

export const mountRefiningFlowPanel = (
  state: GameState,
  cockpitDeck: HTMLElement,
  onStateMutated: () => void,
  options: RefiningFlowOptions = {},
): RefiningFlowPanelHandle => {
  const section = document.createElement('section');
  section.className = 'refining-flow-panel';
  section.dataset.refiningFlow = 'true';
  section.setAttribute('aria-label', '정제 · 입자 공정 방향표지판 챔버');
  section.hidden = true;

  section.innerHTML = `
    <aside class="resource-bus-rail" data-resource-bus aria-hidden="true">
      <span class="bus-rail-label">RESOURCE BUS</span>
    </aside>

    <div class="rf-routing-corridor" data-routing-corridor aria-hidden="true"></div>

    <div class="rf-chamber-frame" data-rf-chamber>
      <span class="rf-rivet is-tl" aria-hidden="true">◆</span>
      <span class="rf-rivet is-tr" aria-hidden="true">◆</span>
      <span class="rf-rivet is-bl" aria-hidden="true">◆</span>
      <span class="rf-rivet is-br" aria-hidden="true">◆</span>

      <header class="rf-header">
        <div class="rf-facility-tabs" data-rf-tabs role="tablist" aria-label="설비 등급 필터"></div>

        <div class="rf-power-cluster">
          <span class="rf-power-meter">정제 소모 <b data-rf-total-mw>0 MW</b></span>
          <button
            type="button"
            class="rf-tool-btn is-fit"
            data-rf-fit-power
            title="코어 여유 전력 범위 내에서 공정 가동률을 100% 효율로 자동 조정"
          >전력 맞춤</button>
          <button
            type="button"
            class="rf-tool-btn is-idle-all"
            data-rf-all-off
            title="모든 해금 공정의 가동률을 0%로 일괄 대기"
          >일괄 대기</button>
        </div>

        <button
          type="button"
          class="rf-return-btn"
          data-rf-return-3d
          title="3D 아스트롤라베 관측 뷰포트로 복귀"
        >
          <span class="rf-return-glyph" aria-hidden="true">◈</span>
          <span>3D 관측 복귀</span>
        </button>
      </header>

      <div class="rf-signpost-scroll" data-rf-scroll>
        <div class="signpost-stack" data-rf-signposts></div>
        <div class="rf-locked-strip" data-rf-locked></div>
      </div>
    </div>
  `;

  // Cockpit-wide zero-overlap brass (#cfa95b inlet) & jade (#4ea885 return) circuit SVG overlay
  const circuitSvg = document.createElementNS(SVG_NS, 'svg');
  circuitSvg.setAttribute('class', 'refining-circuit-svg');
  circuitSvg.setAttribute('aria-hidden', 'true');
  circuitSvg.style.display = 'none';
  circuitSvg.innerHTML = `
    <defs>
      <marker id="rf-arrow-in" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="#cfa95b" />
      </marker>
      <marker id="rf-arrow-in-dim" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="rgba(184, 147, 74, 0.42)" />
      </marker>
      <marker id="rf-arrow-out" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6.5" markerHeight="6.5" orient="auto">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="#4ea885" />
      </marker>
      <marker id="rf-arrow-out-dim" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="rgba(78, 168, 133, 0.38)" />
      </marker>
    </defs>
    <g data-rf-traces-layer></g>
  `;

  const busRail = section.querySelector<HTMLElement>('[data-resource-bus]')!;
  const routingCorridor = section.querySelector<HTMLElement>('[data-routing-corridor]')!;
  const facilityTabsEl = section.querySelector<HTMLElement>('[data-rf-tabs]')!;
  const totalMwEl = section.querySelector<HTMLElement>('[data-rf-total-mw]')!;
  const signpostScroll = section.querySelector<HTMLElement>('[data-rf-scroll]')!;
  const signpostStack = section.querySelector<HTMLElement>('[data-rf-signposts]')!;
  const lockedStrip = section.querySelector<HTMLElement>('[data-rf-locked]')!;
  const tracesLayer = circuitSvg.querySelector<SVGGElement>('[data-rf-traces-layer]')!;

  let active = false;
  let selectedFacility: FacilityType | 'all' = 'all';
  let lastStructureSignature = '';
  let lastFacilitySignature = '';
  let redrawRafId: number | null = null;
  let draggingThrottleRecipeId: RecipeId | null = null;
  const activeReceivingRows = new Set<HTMLElement>();

  const clearReceivingHighlights = (): void => {
    for (const row of activeReceivingRows) {
      row.removeAttribute('data-receiving');
    }
    activeReceivingRows.clear();
  };

  const computeUnlockSignature = (): string => {
    const hullTier = getCurrentHullTier(state);
    const unlocked = RECIPES.map((r) => (isRecipeUnlocked(state, r) ? '1' : '0')).join('');
    return `${hullTier}|${unlocked}|${getMaxShare(state)}`;
  };

  const rebuildFacilityTabs = (unlockedRecipes: readonly Recipe[]): void => {
    const unlockedFacilities = FACILITY_ORDER.filter((type) =>
      unlockedRecipes.some((r) => r.facilityType === type),
    );
    const facSig = `${unlockedFacilities.join(',')}|${selectedFacility}`;
    if (facSig === lastFacilitySignature) return;
    lastFacilitySignature = facSig;

    if (selectedFacility !== 'all' && !unlockedFacilities.includes(selectedFacility)) {
      selectedFacility = 'all';
    }

    const tabs: Array<{ id: FacilityType | 'all'; label: string }> = [
      { id: 'all', label: '전체' },
      ...unlockedFacilities.map((type) => ({ id: type, label: FACILITY_TAB_LABELS[type] })),
    ];

    facilityTabsEl.innerHTML = tabs
      .map(
        (tab) => `
          <button
            type="button"
            class="rf-fac-tab${selectedFacility === tab.id ? ' is-active' : ''}"
            data-rf-facility="${tab.id}"
            role="tab"
            aria-selected="${selectedFacility === tab.id}"
          >${tab.label}</button>`,
      )
      .join('');
  };

  const resolveVisualLayer = (
    recipe: Recipe,
    visibleIdx: number,
    allShareSingleBaseLayer: boolean,
  ): 1 | 2 | 3 => {
    if (allShareSingleBaseLayer) {
      return visibleIdx % 2 === 0 ? 1 : 2;
    }
    return RECIPE_BASE_LAYER[recipe.id];
  };

  const rebuildSignposts = (): void => {
    const unlockedRecipes = RECIPES.filter((r) => isRecipeUnlocked(state, r));
    const lockedRecipes = RECIPES.filter((r) => !isRecipeUnlocked(state, r));

    rebuildFacilityTabs(unlockedRecipes);

    const visibleRecipes =
      selectedFacility === 'all'
        ? unlockedRecipes
        : unlockedRecipes.filter((r) => r.facilityType === selectedFacility);

    const uniqueBaseLayers = new Set(visibleRecipes.map((r) => RECIPE_BASE_LAYER[r.id]));
    const allShareSingleBaseLayer =
      visibleRecipes.length > 1 && (selectedFacility !== 'all' || uniqueBaseLayers.size === 1);

    const maxShare = getMaxShare(state);
    const segCount = Math.max(10, Math.round(maxShare / 10));

    const segButtonsTemplate = (recipeId: RecipeId, share: number): string =>
      Array.from({ length: segCount }, (_, idx) => {
        const segVal = (idx + 1) * 10;
        const lit = share >= segVal;
        const over = segVal > 100;
        const tip = over ? `${segVal}% 오버클럭` : `${segVal}%`;
        return `<button type="button" class="sp-vernier-seg${lit ? ' is-lit' : ''}${over ? ' is-overclock' : ''}" data-sp-seg="${recipeId}" data-seg-val="${segVal}" aria-label="${tip}" title="${tip}"></button>`;
      }).join('');

    signpostStack.innerHTML = visibleRecipes
      .map((recipe, idx) => {
        const inputs = Object.entries(recipe.inputs) as [ResourceId, number][];
        const outputs = Object.entries(recipe.outputs) as [ResourceId, number][];
        const primaryOutputId = outputs[0]?.[0] ?? 'structuralAlloy';
        const outputName = RESOURCE_LABELS[primaryOutputId];
        const share = Math.round(state.refineryShares[recipe.id] ?? 0);
        const tierGlyph = FACILITY_TIER_NUM[recipe.facilityType];
        const visualLayer = resolveVisualLayer(recipe, idx, allShareSingleBaseLayer);

        return `
          <article
            class="signpost-module layer-${visualLayer}"
            data-signpost="${recipe.id}"
            data-signpost-layer="${visualLayer}"
            data-facility="${recipe.facilityType}"
            data-tier="${recipe.tier}"
            data-running="false"
          >
            ${buildSignpostFrameSvg()}

            <div class="signpost-body">
              <!-- Zone 1: Left Upper Inlet Notch -->
              <div class="sp-inlet-zone">
                ${inputs
                  .map(
                    ([resId, amt]) => `
                    <div
                      class="sp-inlet-item"
                      data-port="inlet"
                      data-sp-in-port="${recipe.id}:${resId}"
                      data-input-res="${resId}"
                    >
                      <span class="sp-inlet-pin" aria-hidden="true"></span>
                      ${renderResourceIconSvg(resId, 'sp-res-svg')}
                      <span class="sp-res-label">${RESOURCE_LABELS[resId]}</span>
                      <b class="sp-res-amt">${amt}</b>
                    </div>`,
                  )
                  .join('')}
              </div>

              <!-- Zone 2: Center Signpost Core & Vernier Throttle -->
              <div class="sp-center-zone">
                <div class="sp-head-row">
                  <div class="sp-title-group">
                    <span class="sp-tier-medallion tier-${recipe.tier}">${tierGlyph}</span>
                    <strong class="sp-recipe-name">${recipe.name}</strong>
                  </div>
                  <span class="sp-status-pill" data-sp-status="${recipe.id}">대기</span>
                </div>

                <div class="sp-throttle-row">
                  <div class="sp-core-wrap" data-sp-core="${recipe.id}" style="--core-spin: 0s">
                    ${buildChamberCoreSvg()}
                    <b class="sp-core-pct${share > 100 ? ' is-overclock' : ''}" data-sp-pct="${recipe.id}">${share}%</b>
                  </div>

                  <div class="sp-vernier-cluster">
                    <div
                      class="sp-vernier-bar"
                      data-sp-vernier="${recipe.id}"
                      role="slider"
                      aria-label="${recipe.name} ${segCount}칸 황동 버니어 스로틀"
                      aria-valuemin="0"
                      aria-valuemax="${maxShare}"
                      aria-valuenow="${share}"
                      style="--seg-count: ${segCount}"
                    >
                      ${segButtonsTemplate(recipe.id, share)}
                    </div>
                    <div class="sp-stud-cluster">
                      <button type="button" class="sp-stud-btn" data-sp-step="${recipe.id}" data-delta="-10">-10%</button>
                      <button type="button" class="sp-stud-btn" data-sp-step="${recipe.id}" data-delta="10"${share >= maxShare ? ' disabled' : ''}>+10%</button>
                      <button type="button" class="sp-stud-btn is-off" data-sp-off="${recipe.id}">OFF</button>
                      <button type="button" class="sp-stud-btn is-manual" data-sp-manual="${recipe.id}" title="수동 1회 합성">1회</button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Zone 3: Right Arrowhead Tip Outlet -->
              <div
                class="sp-outlet-zone"
                data-port="outlet"
                data-sp-out-port="${recipe.id}"
                data-output-res="${primaryOutputId}"
              >
                <div class="sp-outlet-readout">
                  <div class="sp-outlet-top">
                    ${renderResourceIconSvg(primaryOutputId, 'sp-res-svg is-out')}
                    <strong class="sp-out-rate" data-sp-out-rate="${recipe.id}">+0.00/s</strong>
                  </div>
                  <span class="sp-out-name">${outputName}</span>
                  <span class="sp-power-tag" data-sp-power="${recipe.id}" title="기준 ${recipe.powerMW} MW (100% 초과 오버클럭 구간은 열 부하로 전력 가산)">⚡ 0 MW</span>
                </div>
                <span class="sp-outlet-tip-pin" data-sp-outlet-tip="${recipe.id}" aria-hidden="true"></span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    const visibleLocked =
      selectedFacility === 'all'
        ? lockedRecipes
        : lockedRecipes.filter((r) => r.facilityType === selectedFacility);

    if (visibleLocked.length > 0) {
      lockedStrip.hidden = false;
      lockedStrip.innerHTML = `
        <div class="rf-locked-title">◆ 미해금 상위 공정 (${visibleLocked.length}종)</div>
        <div class="rf-locked-grid">
          ${visibleLocked
            .map((r) => {
              const gates: string[] = [
                `정제 ${r.requiredRefiningStage}`,
                `선체 T${r.requiredHullTier}+`,
              ];
              if (r.requiredMetricStage) gates.push(`계량 ${r.requiredMetricStage}`);
              if (r.requiredConstantStage) gates.push(`상수 ${r.requiredConstantStage}`);
              return `
                <div class="rf-locked-chip">
                  <span class="sp-tier-medallion tier-${r.tier}">${FACILITY_TIER_NUM[r.facilityType]}</span>
                  <strong>${r.name}</strong>
                  <small>${gates.join(' · ')}</small>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    } else {
      lockedStrip.hidden = true;
      lockedStrip.innerHTML = '';
    }
  };

  /**
   * Zero-Overlap Dedicated-Lane Routing Algorithm:
   * - Collects all visible inlet & outlet traces across all signposts
   * - Assigns 1 unique vertical laneX_i per trace across the dedicated routing corridor
   * - Routes brass inlet lines directly into left upper inlet notch
   * - Routes jade return lines from right arrowhead tip down into the dedicated under-signpost channel
   *   and back to the target left resource row (or fallback RESOURCE BUS rail)
   */
  const redrawCircuitsNow = (): void => {
    redrawRafId = null;
    if (!active) {
      circuitSvg.style.display = 'none';
      tracesLayer.innerHTML = '';
      clearReceivingHighlights();
      return;
    }

    const deckRect = cockpitDeck.getBoundingClientRect();
    if (deckRect.width < 10 || deckRect.height < 10) return;

    circuitSvg.style.display = 'block';
    circuitSvg.setAttribute('viewBox', `0 0 ${deckRect.width} ${deckRect.height}`);
    circuitSvg.setAttribute('width', String(deckRect.width));
    circuitSvg.setAttribute('height', String(deckRect.height));

    const sectorsEl = cockpitDeck.querySelector<HTMLElement>('.resource-sectors');
    const sectorsRect = sectorsEl?.getBoundingClientRect() ?? null;
    const busRect = busRail.getBoundingClientRect();
    const corridorRect = routingCorridor.getBoundingClientRect();
    const scrollRect = signpostScroll.getBoundingClientRect();

    const busRightX = busRect.right - deckRect.left;
    const busAnchorX = busRect.left - deckRect.left + busRect.width * 0.5;
    const busTopY = busRect.top - deckRect.top + 14;
    const busBotY = Math.max(busTopY + 12, busRect.bottom - deckRect.top - 14);

    // Dedicated vertical routing corridor between RESOURCE BUS and chamber frame
    const laneMinX = Math.max(busRightX + 5, corridorRect.left - deckRect.left + 4);
    const laneMaxX = Math.max(laneMinX + 12, corridorRect.right - deckRect.left - 4);
    const usableCorridorWidth = Math.max(8, laneMaxX - laneMinX);

    const resolveResourceAnchor = (
      resId: ResourceId,
      fallbackY: number,
    ): { x: number; y: number; rowEl: HTMLElement | null; onBus: boolean } => {
      if (sectorsRect) {
        const rowEl = cockpitDeck.querySelector<HTMLElement>(`[data-resource-row="${resId}"]`);
        if (rowEl && !rowEl.hidden) {
          const r = rowEl.getBoundingClientRect();
          if (r.height > 0) {
            const midY = r.top + r.height * 0.5;
            if (midY >= sectorsRect.top + 4 && midY <= sectorsRect.bottom - 4) {
              return {
                x: r.right - deckRect.left + 2,
                y: midY - deckRect.top,
                rowEl,
                onBus: false,
              };
            }
          }
        }
      }
      const clampedY = Math.max(busTopY, Math.min(busBotY, fallbackY));
      return { x: busAnchorX, y: clampedY, rowEl: null, onBus: true };
    };

    const jobs: TraceJob[] = [];
    const signposts = Array.from(signpostStack.querySelectorAll<HTMLElement>('[data-signpost]'));

    for (const sp of signposts) {
      const spRect = sp.getBoundingClientRect();
      if (spRect.bottom < scrollRect.top + 4 || spRect.top > scrollRect.bottom - 4) {
        continue;
      }

      const isRunning = sp.dataset.running === 'true';

      // 1. Collect Inlet Jobs (Left Resource / BUS -> Signpost Left Upper Inlet)
      const inletPorts = Array.from(sp.querySelectorAll<HTMLElement>('[data-sp-in-port]'));
      for (const portEl of inletPorts) {
        const resId = portEl.dataset.inputRes as ResourceId | undefined;
        if (!resId) continue;
        const pRect = portEl.getBoundingClientRect();
        if (pRect.top < scrollRect.top - 2 || pRect.bottom > scrollRect.bottom + 2) continue;

        const dstX = pRect.left - deckRect.left - 1;
        const dstY = pRect.top + pRect.height * 0.5 - deckRect.top;
        const src = resolveResourceAnchor(resId, dstY);

        jobs.push({
          kind: 'inlet',
          isRunning,
          srcX: src.x,
          srcY: src.y,
          dstX,
          dstY,
          onBus: src.onBus,
          sortY: (src.y + dstY) * 0.5,
        });
      }

      // 2. Collect Outlet Return Job (Right Arrowhead Tip -> Under-Signpost Channel -> Left Resource / BUS)
      const outPort = sp.querySelector<HTMLElement>('[data-sp-out-port]');
      if (outPort) {
        const outResId = outPort.dataset.outputRes as ResourceId | undefined;
        const tipPin = sp.querySelector<HTMLElement>('[data-sp-outlet-tip]') ?? outPort;
        if (outResId) {
          const tRect = tipPin.getBoundingClientRect();
          const underY = spRect.bottom - deckRect.top + 8;
          if (
            tRect.top >= scrollRect.top - 4 &&
            spRect.bottom <= scrollRect.bottom + 4
          ) {
            const outX = tRect.right - deckRect.left;
            const outY = tRect.top + tRect.height * 0.5 - deckRect.top;
            const dst = resolveResourceAnchor(outResId, underY);

            jobs.push({
              kind: 'outlet',
              isRunning,
              outX,
              outY,
              underY,
              dstX: dst.x,
              dstY: dst.y,
              rowEl: dst.rowEl,
              onBus: dst.onBus,
              sortY: (underY + dst.y) * 0.5,
            });
          }
        }
      }
    }

    // Sort all traces by vertical midpoint so dedicated lanes fan cleanly without tangled vertical overlaps
    jobs.sort((a, b) => {
      if (Math.abs(a.sortY - b.sortY) > 1) return a.sortY - b.sortY;
      if (a.kind !== b.kind) return a.kind === 'inlet' ? -1 : 1;
      return a.dstY - b.dstY;
    });

    // Assign 1 unique vertical laneX_i to every single trace (guaranteed zero vertical overlap)
    const count = jobs.length;
    const desiredStep = count > 1 ? Math.min(6.5, usableCorridorWidth / (count - 1)) : 0;
    const totalSpan = count > 1 ? desiredStep * (count - 1) : 0;
    const startLaneX = laneMinX + Math.max(0, (usableCorridorWidth - totalSpan) * 0.5);

    const nextReceivingRows = new Set<HTMLElement>();
    const pathsHtml: string[] = [];

    for (let i = 0; i < count; i += 1) {
      const job = jobs[i];
      const laneX =
        count <= 1
          ? (laneMinX + laneMaxX) * 0.5
          : Math.min(laneMaxX, Math.max(laneMinX, startLaneX + i * desiredStep));

      if (job.kind === 'inlet') {
        const d = buildInletTracePath(job.srcX, job.srcY, job.dstX - 2, job.dstY, laneX);
        const cls = job.isRunning ? 'rf-trace rf-trace-in is-flowing' : 'rf-trace rf-trace-in is-idle';
        const marker = job.isRunning ? 'url(#rf-arrow-in)' : 'url(#rf-arrow-in-dim)';

        pathsHtml.push(`<path class="${cls}" d="${d}" marker-end="${marker}" />`);
        if (job.isRunning) {
          pathsHtml.push(`<path class="rf-trace-pulse pulse-in" d="${d}" />`);
        }
        pathsHtml.push(
          `<circle class="rf-pad ${job.isRunning ? 'pad-in' : 'pad-dim'}" cx="${job.srcX.toFixed(1)}" cy="${job.srcY.toFixed(1)}" r="${job.onBus ? 3 : 2.5}" />`,
        );
      } else {
        const d = buildUnderSignpostReturnPath(
          job.outX,
          job.outY,
          job.underY,
          laneX,
          job.dstX + 2,
          job.dstY,
        );
        const cls = job.isRunning ? 'rf-trace rf-trace-out is-flowing' : 'rf-trace rf-trace-out is-idle';
        const marker = job.isRunning ? 'url(#rf-arrow-out)' : 'url(#rf-arrow-out-dim)';

        pathsHtml.push(`<path class="${cls}" d="${d}" marker-end="${marker}" />`);
        if (job.isRunning) {
          pathsHtml.push(`<path class="rf-trace-pulse pulse-out" d="${d}" />`);
        }
        pathsHtml.push(
          `<circle class="rf-pad ${job.isRunning ? 'pad-out' : 'pad-dim'}" cx="${job.outX.toFixed(1)}" cy="${job.outY.toFixed(1)}" r="2.6" />`,
        );

        if (job.rowEl) {
          if (job.isRunning) nextReceivingRows.add(job.rowEl);
        } else {
          pathsHtml.push(
            `<circle class="rf-pad ${job.isRunning ? 'pad-out' : 'pad-dim'}" cx="${job.dstX.toFixed(1)}" cy="${job.dstY.toFixed(1)}" r="3" />`,
          );
        }
      }
    }

    tracesLayer.innerHTML = pathsHtml.join('');

    for (const prev of activeReceivingRows) {
      if (!nextReceivingRows.has(prev)) {
        prev.removeAttribute('data-receiving');
      }
    }
    activeReceivingRows.clear();
    for (const row of nextReceivingRows) {
      row.setAttribute('data-receiving', 'true');
      activeReceivingRows.add(row);
    }
  };

  const scheduleCircuitRedraw = (): void => {
    if (!active || redrawRafId !== null) return;
    redrawRafId = window.requestAnimationFrame(redrawCircuitsNow);
  };

  const sync = (): void => {
    if (!active) return;

    const structSig = `${computeUnlockSignature()}|${selectedFacility}`;
    if (structSig !== lastStructureSignature) {
      lastStructureSignature = structSig;
      rebuildSignposts();
    }

    const allocations = getActiveRefineryAllocations(state);
    const maxShare = getMaxShare(state);

    let totalMw = 0;

    for (const recipe of RECIPES) {
      const share = Math.round(state.refineryShares[recipe.id] ?? 0);
      const effectiveRatio = allocations.get(recipe.id) ?? 0;
      const status = getRecipeStatus(state, recipe, effectiveRatio);
      const isRunning = status.code === 'running';
      if (isRunning) {
        totalMw += getRecipePowerDemandMW(state, recipe.powerMW, share / 100);
      }

      const sp = signpostStack.querySelector<HTMLElement>(`[data-signpost="${recipe.id}"]`);
      if (!sp) continue;

      if (sp.dataset.running !== String(isRunning)) sp.dataset.running = String(isRunning);
      if (sp.dataset.status !== status.code) sp.dataset.status = status.code;

      const coreEl = sp.querySelector<HTMLElement>(`[data-sp-core="${recipe.id}"]`);
      if (coreEl) {
        const spinSec = isRunning && share > 0 ? Math.max(2.2, 11 - (share / 100) * 8.2) : 0;
        const spinVal = spinSec > 0 ? `${spinSec.toFixed(2)}s` : '0s';
        if (coreEl.style.getPropertyValue('--core-spin') !== spinVal) {
          coreEl.style.setProperty('--core-spin', spinVal);
        }
      }

      const pctEl = sp.querySelector<HTMLElement>(`[data-sp-pct="${recipe.id}"]`);
      const pctText = `${share}%`;
      if (pctEl && pctEl.textContent !== pctText) pctEl.textContent = pctText;
      if (pctEl) pctEl.classList.toggle('is-overclock', share > 100);
      if (sp.dataset.overclock !== String(share > 100)) sp.dataset.overclock = String(share > 100);

      const plusBtn = sp.querySelector<HTMLButtonElement>(
        `[data-sp-step="${recipe.id}"][data-delta="10"]`,
      );
      if (plusBtn) plusBtn.disabled = share >= maxShare;

      const statusEl = sp.querySelector<HTMLElement>(`[data-sp-status="${recipe.id}"]`);
      if (statusEl && statusEl.textContent !== status.label) {
        statusEl.textContent = status.label;
      }

      const activeMw = isRunning
        ? Math.round(getRecipePowerDemandMW(state, recipe.powerMW, share / 100))
        : 0;
      const powerEl = sp.querySelector<HTMLElement>(`[data-sp-power="${recipe.id}"]`);
      const powerText = `⚡ ${activeMw} MW`;
      if (powerEl && powerEl.textContent !== powerText) powerEl.textContent = powerText;

      const outPerSec = state.effectiveOutputPerSec[recipe.id] ?? 0;
      const outEl = sp.querySelector<HTMLElement>(`[data-sp-out-rate="${recipe.id}"]`);
      const outText = `+${formatNum(outPerSec, 2)}/s`;
      if (outEl && outEl.textContent !== outText) outEl.textContent = outText;

      const vernierBar = sp.querySelector<HTMLElement>(`[data-sp-vernier="${recipe.id}"]`);
      if (vernierBar) {
        if (vernierBar.getAttribute('aria-valuenow') !== String(share)) {
          vernierBar.setAttribute('aria-valuenow', String(share));
          const segs = vernierBar.children;
          for (let i = 0; i < segs.length; i += 1) {
            const segVal = (i + 1) * 10;
            segs[i].classList.toggle('is-lit', share >= segVal);
          }
        }
      }

      const manualBtn = sp.querySelector<HTMLButtonElement>(`[data-sp-manual="${recipe.id}"]`);
      if (manualBtn) {
        manualBtn.disabled = !canProcessRecipe(
          state,
          recipe,
          getRecipeYieldMultiplier(state, recipe.id),
        );
      }
    }

    const totalMwText = `${Math.round(totalMw)} MW`;
    if (totalMwEl.textContent !== totalMwText) {
      totalMwEl.textContent = totalMwText;
    }

    scheduleCircuitRedraw();
  };

  const applyVernierPointer = (bar: HTMLElement, clientX: number): void => {
    const id = bar.dataset.spVernier as RecipeId | undefined;
    if (!id) return;
    const rect = bar.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const next = Math.round(frac * (getMaxShare(state) / 10)) * 10;
    if ((state.refineryShares[id] ?? 0) !== next) {
      setRefineryShare(state, id, next);
      onStateMutated();
      sync();
    }
  };

  const handlePointerDown = (event: PointerEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const seg = target.closest<HTMLButtonElement>('[data-sp-seg]');
    const bar = target.closest<HTMLElement>('[data-sp-vernier]');
    if (seg && bar && seg.dataset.spSeg) {
      event.preventDefault();
      const id = seg.dataset.spSeg as RecipeId;
      const segVal = Number(seg.dataset.segVal ?? 0);
      const cur = Math.round(state.refineryShares[id] ?? 0);
      const next = cur === segVal && segVal === 10 ? 0 : segVal;
      draggingThrottleRecipeId = id;
      bar.setPointerCapture(event.pointerId);
      setRefineryShare(state, id, next);
      onStateMutated();
      sync();
    }
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (!draggingThrottleRecipeId) return;
    const bar = signpostStack.querySelector<HTMLElement>(
      `[data-sp-vernier="${draggingThrottleRecipeId}"]`,
    );
    if (bar) applyVernierPointer(bar, event.clientX);
  };

  const handlePointerUp = (): void => {
    draggingThrottleRecipeId = null;
  };

  const handleClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest('[data-rf-return-3d]')) {
      options.onReturnToViewport?.();
      return;
    }

    const facTab = target.closest<HTMLButtonElement>('[data-rf-facility]');
    if (facTab?.dataset.rfFacility) {
      const nextFac = facTab.dataset.rfFacility as FacilityType | 'all';
      if (nextFac !== selectedFacility) {
        selectedFacility = nextFac;
        lastFacilitySignature = '';
        lastStructureSignature = '';
        sync();
      }
      return;
    }

    if (target.closest('[data-rf-fit-power]')) {
      fitRefinerySharesToPowerBudget(state);
      onStateMutated();
      sync();
      return;
    }

    if (target.closest('[data-rf-all-off]')) {
      setAllUnlockedRefineryShares(state, 0);
      onStateMutated();
      sync();
      return;
    }

    const stepBtn = target.closest<HTMLButtonElement>('[data-sp-step]');
    if (stepBtn?.dataset.spStep) {
      const id = stepBtn.dataset.spStep as RecipeId;
      const delta = Number(stepBtn.dataset.delta ?? 0);
      const next = Math.max(0, Math.min(getMaxShare(state), (state.refineryShares[id] ?? 0) + delta));
      setRefineryShare(state, id, next);
      onStateMutated();
      sync();
      return;
    }

    const offBtn = target.closest<HTMLButtonElement>('[data-sp-off]');
    if (offBtn?.dataset.spOff) {
      setRefineryShare(state, offBtn.dataset.spOff as RecipeId, 0);
      onStateMutated();
      sync();
      return;
    }

    const manualBtn = target.closest<HTMLButtonElement>('[data-sp-manual]');
    if (manualBtn?.dataset.spManual) {
      if (runManualRecipeBatch(state, manualBtn.dataset.spManual as RecipeId)) {
        onStateMutated();
        sync();
      }
    }
  };

  const handleScrollOrResize = (): void => {
    scheduleCircuitRedraw();
  };

  const resizeObserver = new ResizeObserver(handleScrollOrResize);
  resizeObserver.observe(cockpitDeck);
  const leftWingEl = cockpitDeck.querySelector<HTMLElement>('[data-left-wing]');
  if (leftWingEl) resizeObserver.observe(leftWingEl);

  section.addEventListener('click', handleClick);
  section.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  signpostScroll.addEventListener('scroll', handleScrollOrResize, { passive: true });
  window.addEventListener('resize', handleScrollOrResize);

  const attachResourceScrollListener = (): (() => void) => {
    const sectorsEl = cockpitDeck.querySelector<HTMLElement>('.resource-sectors');
    const leftDisc = cockpitDeck.querySelector<HTMLElement>('.left-rotary-disc');
    let discTimer: number | null = null;
    const handleDiscRotated = (): void => {
      scheduleCircuitRedraw();
      if (discTimer !== null) window.clearTimeout(discTimer);
      discTimer = window.setTimeout(() => {
        discTimer = null;
        scheduleCircuitRedraw();
      }, 340);
    };
    sectorsEl?.addEventListener('scroll', handleScrollOrResize, { passive: true });
    leftDisc?.addEventListener('tell-us-disc-rotated', handleDiscRotated);
    return () => {
      if (discTimer !== null) window.clearTimeout(discTimer);
      sectorsEl?.removeEventListener('scroll', handleScrollOrResize);
      leftDisc?.removeEventListener('tell-us-disc-rotated', handleDiscRotated);
    };
  };
  let detachResourceListeners: (() => void) | null = null;

  return {
    element: section,
    circuitSvg,
    setActive: (nextActive) => {
      if (active === nextActive) return;
      active = nextActive;
      section.hidden = !nextActive;
      if (nextActive) {
        if (!detachResourceListeners) {
          detachResourceListeners = attachResourceScrollListener();
        }
        lastStructureSignature = '';
        lastFacilitySignature = '';
        sync();
        scheduleCircuitRedraw();
      } else {
        if (redrawRafId !== null) {
          window.cancelAnimationFrame(redrawRafId);
          redrawRafId = null;
        }
        circuitSvg.style.display = 'none';
        tracesLayer.innerHTML = '';
        clearReceivingHighlights();
      }
    },
    scheduleCircuitRedraw,
    sync,
    dispose: () => {
      if (redrawRafId !== null) {
        window.cancelAnimationFrame(redrawRafId);
        redrawRafId = null;
      }
      clearReceivingHighlights();
      detachResourceListeners?.();
      resizeObserver.disconnect();
      section.removeEventListener('click', handleClick);
      section.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      signpostScroll.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      circuitSvg.remove();
    },
  };
};
