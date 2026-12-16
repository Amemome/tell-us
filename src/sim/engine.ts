import Decimal from 'break_eternity.js';
import { getCosmicConstantBonuses } from './constants';
import {
  getAutoExpansionTier,
  getCurrentHullTier,
  getHullStageMultiplier,
} from './hullSpecs';
import {
  computeRawNodeDepletionRates,
  getDockedNodes,
  getMetricAmplificationMultiplier,
  syncAnchoredTargets,
  tickRadar,
} from './radar';
import {
  canProcessRecipe,
  isRecipeUnlocked,
  processRecipeWork,
  RECIPES,
  type Recipe,
} from './recipes';
import type { GameState, RadarNode, RecipeId, ResourceId } from './state';
import { RECIPE_IDS, RESOURCE_IDS } from './state';
import {
  getAutonomousHarvestMultiplier,
  getExtractionYieldMultiplier,
  getHighestStageInTree,
  getMaxThrottle,
  getOverclockPowerFactor,
  getPowerSlowdownExponent,
  getStorageCapacityMultiplier,
  getTechLevel,
  getTreeTotalLevels,
} from './techTree';

const MAX_SINGLE_TICK_SECONDS = 5;
const MAX_ADVANCE_STEPS = 120;
const BASE_REFINERY_CYCLES_PER_SEC = 0.24;
const BASE_STORAGE_CAPACITY = 1_600;

/** 레시피 1종의 전력 수요(MW): 100% 초과 오버클럭 구간은 열역학 단계에 따른 전력 계수 적용 */
export const getRecipePowerDemandMW = (
  state: GameState,
  powerMW: number,
  throttle: number,
): number => {
  const base = Math.min(1, throttle);
  const over = Math.max(0, throttle - 1);
  return powerMW * (base + over * getOverclockPowerFactor(state));
};

/** 계량력 제어(metric-control) 단독 전담: 위상 공명기(4층 설비) 산출 배율 */
export const getRecipeYieldMultiplier = (state: GameState, recipeId: RecipeId): number => {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe || recipe.facilityType !== 'resonator') return 1;
  return getMetricAmplificationMultiplier(state);
};

export type AutonomousBasicRates = {
  'interstellar-hydrogen': number;
  'structural-ore': number;
  'silicate-rare-earth': number;
};

/** 선체 크기 배율이 미소 소행성 체급을 넘어서거나(>=2.0) 드론 편대가 해금되면 자율 기초 수급 활성화 */
export const isAutonomousHarvestActive = (state: GameState): boolean =>
  getHullStageMultiplier(state) >= 2.0 ||
  getHighestStageInTree(state, 'drones-exploration') >= 1;

/**
 * 궤도 동기화(orbital-sync) + 시간밀도 상수(τ) + 선체 기본 생산 배율(hullMult) 연동 기초 3종 자율 수급:
 * 성간 수소, 구조 금속 원광, 규산 · 희토류만 자동 수급하며 후반 3종 원료는 직접 채굴해야 한다.
 */
export const computeAutonomousBasicRates = (state: GameState): AutonomousBasicRates => {
  if (!isAutonomousHarvestActive(state)) {
    return {
      'interstellar-hydrogen': 0,
      'structural-ore': 0,
      'silicate-rare-earth': 0,
    };
  }
  const hullProdMult = getHullStageMultiplier(state);
  const orbitalSyncMult = getAutonomousHarvestMultiplier(state);
  const cosmicAutoMult = getCosmicConstantBonuses(state).autonomousHarvestMult;
  const scale = hullProdMult * orbitalSyncMult * cosmicAutoMult;

  return {
    'interstellar-hydrogen': 0.72 * scale,
    'structural-ore': 0.58 * scale,
    'silicate-rare-earth': 0.34 * scale,
  };
};

/** 단일 천체에 정박 채굴할 때의 실제 인벤토리 초당 획득량 (원시 추출량 × 심부 추출 회수율) */
export const computeCelestialNodeYieldRates = (
  state: GameState,
  docked: RadarNode,
): Partial<Record<ResourceId, number>> => {
  const rawRates = computeRawNodeDepletionRates(state, docked);
  const extractionYield = getExtractionYieldMultiplier(state);
  const out: Partial<Record<ResourceId, number>> = {};
  for (const [resKey, rawPerSec] of Object.entries(rawRates)) {
    const id = resKey as ResourceId;
    out[id] = (rawPerSec ?? 0) * extractionYield;
  }
  return out;
};

/** 정제·가속(refining-materials) + 플랑크 상수(h) + 선체 기본 생산 배율(hullMult) 통합 변환 속도 */
export const getRefinerySpeedMultiplier = (state: GameState): number => {
  const highestRefiningStage = Math.max(1, getHighestStageInTree(state, 'refining-materials'));
  const extraRefiningLevels = Math.max(
    0,
    getTreeTotalLevels(state, 'refining-materials') - highestRefiningStage,
  );
  const refiningMult =
    Math.pow(2.05, highestRefiningStage - 1) * (1 + extraRefiningLevels * 0.15);
  const hullProdMult = getHullStageMultiplier(state);
  const cosmicRefineryMult = getCosmicConstantBonuses(state).refinerySpeedMult;

  return BASE_REFINERY_CYCLES_PER_SEC * hullProdMult * refiningMult * cosmicRefineryMult;
};

export const recalculateDerivedStats = (state: GameState): void => {
  const cosmic = getCosmicConstantBonuses(state);
  const hullTier = getCurrentHullTier(state);
  state.hullTier = hullTier;
  const hullLevel = Math.max(1, getTechLevel(state, 'megastructure-grid', hullTier));
  state.autoExpansionTier = getAutoExpansionTier(hullLevel, hullTier);

  const hullMult = getHullStageMultiplier(state);
  state.hullMultiplier = hullMult;

  if (state.bridge.controlMode === 'anchor') {
    state.bridge.effectiveAction = 'anchor';
  } else if (state.bridge.controlMode === 'cruise') {
    state.bridge.effectiveAction = 'cruise';
  }

  if (state.bridge.effectiveAction === 'anchor') {
    syncAnchoredTargets(state);
  }

  // 격납(matter-storage) 단독 전담: 최대 저장 한계
  state.storageCapacity = new Decimal(BASE_STORAGE_CAPACITY)
    .mul(getStorageCapacityMultiplier(state))
    .floor();

  // 발전(power-transmission) + 유전율 상수(ε₀) 단독 전담: 코어 발전 출력(MW)
  const highestPowerStage = getHighestStageInTree(state, 'power-transmission');
  const extraPowerLevels = Math.max(
    0,
    getTreeTotalLevels(state, 'power-transmission') - highestPowerStage,
  );
  const fuelBonus = state.resources.enrichedFuel.gt(0) ? 25 : 0;
  const powerStageMult =
    Math.pow(2.25, highestPowerStage) * (1 + extraPowerLevels * 0.18);

  state.powerOutputMW = new Decimal(80 + fuelBonus).mul(powerStageMult * cosmic.powerMult);

  for (const id of RESOURCE_IDS) {
    state.miningRatesPerSecond[id] = new Decimal(0);
  }

  const autonomousBasic = computeAutonomousBasicRates(state);
  state.miningRatesPerSecond['interstellar-hydrogen'] = new Decimal(
    autonomousBasic['interstellar-hydrogen'],
  );
  state.miningRatesPerSecond['structural-ore'] = new Decimal(autonomousBasic['structural-ore']);
  state.miningRatesPerSecond['silicate-rare-earth'] = new Decimal(
    autonomousBasic['silicate-rare-earth'],
  );

  if (state.bridge.effectiveAction === 'anchor' && state.radar.navStatus === 'docked') {
    const dockedNodes = getDockedNodes(state);
    for (const docked of dockedNodes) {
      const nodeRates = computeCelestialNodeYieldRates(state, docked);
      for (const [resId, perSec] of Object.entries(nodeRates)) {
        const id = resId as ResourceId;
        if (perSec && perSec > 0) {
          state.miningRatesPerSecond[id] = state.miningRatesPerSecond[id].plus(perSec);
        }
      }
    }
  }

  recalculateRefineryTelemetry(state);
};

const addMinedResources = (state: GameState, elapsedSeconds: number): void => {
  for (const id of RESOURCE_IDS) {
    const mined = state.miningRatesPerSecond[id].mul(elapsedSeconds);
    if (mined.lte(0)) continue;

    const room = state.storageCapacity.minus(state.resources[id]).max(0);
    const stored = Decimal.min(room, mined);
    state.resources[id] = state.resources[id].plus(stored);
  }
};

export const getActiveRefineryAllocations = (
  state: GameState,
): ReadonlyMap<RecipeId, number> => {
  const result = new Map<RecipeId, number>();
  if (!state.bridge.autoFabricate) return result;

  const maxThrottle = getMaxThrottle(state);
  for (const r of RECIPES) {
    const share = state.refineryShares[r.id] ?? 0;
    if (share <= 0) continue;
    if (!isRecipeUnlocked(state, r)) continue;
    if (!canProcessRecipe(state, r, getRecipeYieldMultiplier(state, r.id))) continue;
    result.set(r.id, Math.min(maxThrottle, share / 100));
  }
  return result;
};

export const getRecipeBatchesPerSecond = (state: GameState, recipeId: RecipeId): number => {
  const throttle = getActiveRefineryAllocations(state).get(recipeId) ?? 0;
  if (throttle <= 0) return 0;
  return state.operationSpeed * getRefinerySpeedMultiplier(state) * throttle;
};

const computeSoftOperationSpeed = (
  state: GameState,
  hullTier: number,
  fabDemandMW: Decimal,
): number => {
  if (hullTier >= 12 || fabDemandMW.lte(0)) return 1;
  const rawRatio = state.powerOutputMW.div(fabDemandMW).toNumber();
  if (!Number.isFinite(rawRatio) || rawRatio >= 1) return 1;
  if (rawRatio <= 0) return 0;
  // 발전(power-transmission) 전담 2: 전력 부족 시 완만 감속 지수 완화
  return Math.pow(rawRatio, getPowerSlowdownExponent(state));
};

const recalculateRefineryTelemetry = (state: GameState): ReadonlyMap<RecipeId, number> => {
  const hullTier = getCurrentHullTier(state);
  const allocations = getActiveRefineryAllocations(state);

  let fabDemand = new Decimal(0);
  for (const recipe of RECIPES) {
    const throttle = allocations.get(recipe.id);
    if (throttle && throttle > 0) {
      fabDemand = fabDemand.plus(getRecipePowerDemandMW(state, recipe.powerMW, throttle));
    }
  }

  state.totalPowerDemandMW = fabDemand;
  state.operationSpeed = computeSoftOperationSpeed(state, hullTier, fabDemand);

  const speedMultiplier = getRefinerySpeedMultiplier(state);

  for (const id of RECIPE_IDS) {
    state.effectiveOutputPerSec[id] = 0;
  }

  for (const recipe of RECIPES) {
    const throttle = allocations.get(recipe.id);
    if (!throttle || throttle <= 0) continue;
    const primaryOutAmt = Object.values(recipe.outputs)[0] ?? 1;
    const yieldMult = getRecipeYieldMultiplier(state, recipe.id);
    state.effectiveOutputPerSec[recipe.id] =
      state.operationSpeed * speedMultiplier * throttle * primaryOutAmt * yieldMult;
  }

  return allocations;
};

const runAutoFabricationTierPass = (
  state: GameState,
  tierRecipes: readonly Recipe[],
  allocations: ReadonlyMap<RecipeId, number>,
  totalWork: number,
): void => {
  const activeEntries: Array<{
    recipe: Recipe;
    desiredBatches: Decimal;
    yieldMult: number;
  }> = [];

  for (const recipe of tierRecipes) {
    const throttle = allocations.get(recipe.id);
    if (!throttle || throttle <= 0) continue;

    const yieldMult = getRecipeYieldMultiplier(state, recipe.id);
    let capByRoom = new Decimal(totalWork * throttle);
    for (const [resId, amount] of Object.entries(recipe.outputs)) {
      const outPerBatch = amount * yieldMult;
      if (outPerBatch <= 0) continue;
      const room = state.storageCapacity
        .minus(state.resources[resId as ResourceId])
        .max(0)
        .div(outPerBatch);
      capByRoom = Decimal.min(capByRoom, room);
    }

    if (capByRoom.gt(0)) {
      activeEntries.push({ recipe, desiredBatches: capByRoom, yieldMult });
    }
  }

  if (activeEntries.length === 0) return;

  const totalRequested = new Map<ResourceId, Decimal>();
  for (const { recipe, desiredBatches } of activeEntries) {
    for (const [resId, amount] of Object.entries(recipe.inputs)) {
      const id = resId as ResourceId;
      const req = desiredBatches.mul(amount);
      const prev = totalRequested.get(id);
      totalRequested.set(id, prev ? prev.plus(req) : req);
    }
  }

  const resourceScale = new Map<ResourceId, Decimal>();
  for (const [id, req] of totalRequested.entries()) {
    const avail = state.resources[id].max(0);
    if (req.gt(avail) && req.gt(0)) {
      resourceScale.set(id, avail.div(req));
    } else {
      resourceScale.set(id, new Decimal(1));
    }
  }

  for (const { recipe, desiredBatches, yieldMult } of activeEntries) {
    let minScale = new Decimal(1);
    for (const resId of Object.keys(recipe.inputs)) {
      const scale = resourceScale.get(resId as ResourceId);
      if (scale && scale.lt(minScale)) {
        minScale = scale;
      }
    }
    const grantedBatches = desiredBatches.mul(minScale);
    if (grantedBatches.lte(0)) continue;
    processRecipeWork(state, recipe, grantedBatches, yieldMult);
  }
};

const runAutoFabrication = (state: GameState, elapsedSeconds: number): void => {
  if (!state.bridge.autoFabricate) {
    recalculateRefineryTelemetry(state);
    return;
  }

  // Tier-ordered fabrication (1 -> 4) prevents downstream recipes from starving when upstream outputs are produced in the same tick
  const maxThrottle = getMaxThrottle(state);
  const hullTier = getCurrentHullTier(state);
  let fabDemand = new Decimal(0);
  const candidateThrottles = new Map<RecipeId, number>();

  for (const r of RECIPES) {
    const share = state.refineryShares[r.id] ?? 0;
    if (share <= 0 || !isRecipeUnlocked(state, r)) continue;
    const yieldMult = getRecipeYieldMultiplier(state, r.id);
    const hasOutputRoom = Object.entries(r.outputs).every(([outId, amt]) =>
      amt * yieldMult > 0 && state.resources[outId as ResourceId].lt(state.storageCapacity),
    );
    if (!hasOutputRoom) continue;
    const throttle = Math.min(maxThrottle, share / 100);
    candidateThrottles.set(r.id, throttle);
    if (canProcessRecipe(state, r, yieldMult)) {
      fabDemand = fabDemand.plus(getRecipePowerDemandMW(state, r.powerMW, throttle));
    }
  }

  state.totalPowerDemandMW = fabDemand;
  state.operationSpeed = computeSoftOperationSpeed(state, hullTier, fabDemand);

  const speedMultiplier = getRefinerySpeedMultiplier(state);
  const totalWork = elapsedSeconds * state.operationSpeed * speedMultiplier;
  if (!Number.isFinite(totalWork) || totalWork <= 0) {
    recalculateRefineryTelemetry(state);
    return;
  }

  for (const tier of [1, 2, 3, 4] as const) {
    const tierRecipes = RECIPES.filter((r) => r.tier === tier && candidateThrottles.has(r.id));
    if (tierRecipes.length > 0) {
      runAutoFabricationTierPass(state, tierRecipes, candidateThrottles, totalWork);
    }
  }

  recalculateRefineryTelemetry(state);
};

export const tick = (state: GameState, elapsedSeconds: number): void => {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return;
  recalculateDerivedStats(state);
  addMinedResources(state, elapsedSeconds);
  tickRadar(state, elapsedSeconds);
  runAutoFabrication(state, elapsedSeconds);
  state.gameTimeSeconds += elapsedSeconds;
};

export const advanceSimulation = (state: GameState, totalElapsedSeconds: number): void => {
  if (!Number.isFinite(totalElapsedSeconds) || totalElapsedSeconds <= 0) return;
  if (totalElapsedSeconds <= MAX_SINGLE_TICK_SECONDS) {
    tick(state, totalElapsedSeconds);
    return;
  }
  const stepCount = Math.min(
    MAX_ADVANCE_STEPS,
    Math.ceil(totalElapsedSeconds / MAX_SINGLE_TICK_SECONDS),
  );
  const dt = totalElapsedSeconds / stepCount;
  for (let i = 0; i < stepCount; i += 1) {
    tick(state, dt);
  }
};

export const setRefineryShare = (
  state: GameState,
  recipeId: RecipeId,
  share: number,
): void => {
  if (!Number.isFinite(share)) return;
  const snapped = Math.round(share / 10) * 10;
  const maxShare = Math.round(getMaxThrottle(state) * 100);
  state.refineryShares[recipeId] = Math.min(maxShare, Math.max(0, snapped));
};

export const equalizeUnlockedRefineryShares = (state: GameState): void => {
  const unlocked = RECIPES.filter((r) => isRecipeUnlocked(state, r));
  if (unlocked.length === 0) return;
  const perRecipe = Math.max(10, Math.round(100 / unlocked.length / 10) * 10);
  for (const r of unlocked) {
    state.refineryShares[r.id] = perRecipe;
  }
};

export const setAllUnlockedRefineryShares = (state: GameState, value: number): void => {
  const maxShare = Math.round(getMaxThrottle(state) * 100);
  const clamped = Math.min(maxShare, Math.max(0, Math.round(value / 10) * 10));
  for (const r of RECIPES) {
    if (isRecipeUnlocked(state, r)) {
      state.refineryShares[r.id] = clamped;
    }
  }
};

export const runManualRecipeBatch = (state: GameState, recipeId: RecipeId): boolean => {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe || !isRecipeUnlocked(state, recipe)) return false;
  const yieldMult = getRecipeYieldMultiplier(state, recipe.id);
  return processRecipeWork(state, recipe, 1, yieldMult) > 0;
};

export type ResourceNetRateEntry = {
  net: number;
  grossIn: number;
  grossOut: number;
};

const safeDecimalToNumber = (value: Decimal): number => {
  const n = value.toNumber();
  return Number.isFinite(n) ? n : 1e300;
};

export const computeResourceNetRates = (
  state: GameState,
): Record<ResourceId, ResourceNetRateEntry> => {
  const grossIn = Object.fromEntries(RESOURCE_IDS.map((id) => [id, 0])) as Record<
    ResourceId,
    number
  >;
  const grossOut = Object.fromEntries(RESOURCE_IDS.map((id) => [id, 0])) as Record<
    ResourceId,
    number
  >;

  for (const id of RESOURCE_IDS) {
    const mineRate = safeDecimalToNumber(state.miningRatesPerSecond[id]);
    if (mineRate > 0) {
      grossIn[id] += mineRate;
    }
  }

  if (state.bridge.autoFabricate) {
    const hullTier = getCurrentHullTier(state);
    const maxThrottle = getMaxThrottle(state);
    const speedMultiplier = getRefinerySpeedMultiplier(state);

    const avail = Object.fromEntries(
      RESOURCE_IDS.map((id) => [
        id,
        Math.max(0, safeDecimalToNumber(state.resources[id])) + grossIn[id],
      ]),
    ) as Record<ResourceId, number>;

    const candidateRecipes = RECIPES.filter((r) => {
      const share = state.refineryShares[r.id] ?? 0;
      if (share <= 0 || !isRecipeUnlocked(state, r)) return false;
      for (const [outId] of Object.entries(r.outputs)) {
        if (state.resources[outId as ResourceId].gte(state.storageCapacity)) return false;
      }
      return true;
    });

    if (candidateRecipes.length > 0) {
      let fabDemandMW = 0;
      for (const r of candidateRecipes) {
        const throttle = Math.min(maxThrottle, (state.refineryShares[r.id] ?? 0) / 100);
        const hasInputs = Object.keys(r.inputs).every(
          (inId) =>
            avail[inId as ResourceId] > 1e-9 ||
            candidateRecipes.some((p) => p.outputs[inId as ResourceId] !== undefined),
        );
        if (hasInputs) {
          fabDemandMW += getRecipePowerDemandMW(state, r.powerMW, throttle);
        }
      }

      const opSpeed = computeSoftOperationSpeed(state, hullTier, new Decimal(fabDemandMW));

      for (const tier of [1, 2, 3, 4] as const) {
        const tierRecipes = candidateRecipes.filter((r) => r.tier === tier);
        if (tierRecipes.length === 0) continue;

        const requested = new Map<ResourceId, number>();
        const desiredMap = new Map<RecipeId, number>();
        for (const r of tierRecipes) {
          const throttle = Math.min(maxThrottle, (state.refineryShares[r.id] ?? 0) / 100);
          const desired = opSpeed * speedMultiplier * throttle;
          desiredMap.set(r.id, desired);
          for (const [inId, amt] of Object.entries(r.inputs)) {
            const id = inId as ResourceId;
            requested.set(id, (requested.get(id) ?? 0) + desired * amt);
          }
        }

        const scaleMap = new Map<ResourceId, number>();
        for (const [id, req] of requested.entries()) {
          const sup = avail[id];
          scaleMap.set(id, req > sup && req > 0 ? Math.max(0, sup / req) : 1);
        }

        for (const r of tierRecipes) {
          const desired = desiredMap.get(r.id) ?? 0;
          let minScale = 1;
          for (const inId of Object.keys(r.inputs)) {
            const sc = scaleMap.get(inId as ResourceId) ?? 1;
            if (sc < minScale) minScale = sc;
          }
          const granted = desired * minScale;
          if (granted <= 0) continue;

          const yieldMult = getRecipeYieldMultiplier(state, r.id);
          for (const [inId, amt] of Object.entries(r.inputs)) {
            const id = inId as ResourceId;
            const used = granted * amt;
            grossOut[id] += used;
            avail[id] = Math.max(0, avail[id] - used);
          }
          for (const [outId, amt] of Object.entries(r.outputs)) {
            const id = outId as ResourceId;
            const made = granted * amt * yieldMult;
            grossIn[id] += made;
            avail[id] += made;
          }
        }
      }
    }
  }

  return Object.fromEntries(
    RESOURCE_IDS.map((id) => [
      id,
      {
        net: grossIn[id] - grossOut[id],
        grossIn: grossIn[id],
        grossOut: grossOut[id],
      },
    ]),
  ) as Record<ResourceId, ResourceNetRateEntry>;
};
