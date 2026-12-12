import Decimal from 'break_eternity.js';
import { advanceArchiveDecoding } from './archive';
import { getBridgeMultipliers, tickBridge } from './bridge';
import { advanceExploration } from './exploration';
import {
  getDockedNode,
  getDroneMiningPower,
  tickRadar,
} from './radar';
import {
  canProcessRecipe,
  isRecipeUnlocked,
  processRecipeWork,
  RECIPES,
} from './recipes';
import type { GameState, RecipeId, ResourceId } from './state';
import { RESOURCE_IDS } from './state';
import {
  getCustomHullModuleCount,
  getHullStageMultiplier,
  getStructureCount,
} from './structures';
import { getHighestStageInTree, getTechLevel, getTreeTotalLevels } from './techTree';

const OVERFLOW_ENERGY_PER_UNIT = new Decimal(0.1);
const OVERFLOW_PROPELLANT_PER_UNIT = new Decimal(0.05);

export const recalculateDerivedStats = (state: GameState): void => {
  const bridgeMult = getBridgeMultipliers(state);
  const hullStage = Math.max(1, getHighestStageInTree(state, 'megastructure-grid'));
  const hullMult = getHullStageMultiplier(state);
  state.hullMultiplier = hullMult;

  const customBiodomes = getCustomHullModuleCount(state, 'biodome');
  const customReactors = getCustomHullModuleCount(state, 'reactor');
  const customGravity = getCustomHullModuleCount(state, 'gravity');

  const storageLevels = getTreeTotalLevels(state, 'matter-storage');
  const cargoPods = getStructureCount(state, 'cargo-pod');
  const planckMult = 1 + state.starn.tuningLevels['planck-length'] * 0.4;

  state.storageCapacity = new Decimal(1_000)
    .mul(1 + storageLevels * 0.35)
    .mul(1 + cargoPods * 0.45 + customBiodomes * 0.15)
    .mul(planckMult * Math.sqrt(hullMult))
    .floor();

  const reactorCount = getStructureCount(state, 'reactor');
  const powerLevels = getTreeTotalLevels(state, 'power-transmission');
  const fuelBonus = state.resources.enrichedFuel.gt(0) ? 25 : 0;
  const energyTuning = 1 + state.starn.tuningLevels['energy-conversion'] * 0.3;

  state.powerOutputMW = new Decimal(80 + fuelBonus)
    .plus(reactorCount * 65)
    .plus(powerLevels * 18)
    .mul(energyTuning * (1 + customReactors * 0.22) * hullMult);

  for (const id of RESOURCE_IDS) {
    state.miningRatesPerSecond[id] = new Decimal(0);
  }

  state.miningRatesPerSecond.hydrogen = new Decimal(0.35).mul(hullMult);
  state.miningRatesPerSecond.interstellarDebris = new Decimal(0.25).mul(hullMult);

  // 9단계(초월 테서랙트: 백색 차원문 성계): 중앙 백색 특이점 코어에서 다린 자가 응축
  if (hullStage >= 9) {
    state.miningRatesPerSecond.darin = new Decimal(0.25).mul(
      1 + state.starn.tuningLevels['energy-conversion'] * 0.25,
    );
  }

  const biodomes = getStructureCount(state, 'biodome');
  const ecoLevels = getTreeTotalLevels(state, 'ecology-biodomes');
  const cultureMult =
    (1 + biodomes * 0.35 + ecoLevels * 0.15 + customBiodomes * 0.25) *
    bridgeMult.cultureMult *
    hullMult;
  state.miningRatesPerSecond.cultureData = new Decimal(0.06).mul(cultureMult);

  if (state.radar.navStatus === 'docked') {
    const docked = getDockedNode(state);
    if (docked) {
      const dronePower =
        getDroneMiningPower(state) * (1 + customGravity * 0.2) * hullMult;

      for (const [resId, baseRate] of Object.entries(docked.baseRates)) {
        const id = resId as ResourceId;
        let mult = dronePower;
        if (docked.kind === 'starn' && id === 'darin') {
          mult *= state.starn.shellBroken ? 12 : 1;
        }
        state.miningRatesPerSecond[id] = state.miningRatesPerSecond[id].plus(
          new Decimal(baseRate ?? 0).mul(mult),
        );
      }
    }
  }

  if (getTechLevel(state, 'deep-space-observation', 2) >= 1) {
    state.miningRatesPerSecond.alienHardDrive = state.miningRatesPerSecond.alienHardDrive.plus(
      new Decimal(0.002).mul(Math.sqrt(hullMult)),
    );
  }
};

const addMinedResources = (state: GameState, elapsedSeconds: number): void => {
  for (const id of RESOURCE_IDS) {
    const mined = state.miningRatesPerSecond[id].mul(elapsedSeconds);
    if (mined.lte(0)) continue;

    const room = state.storageCapacity.minus(state.resources[id]).max(0);
    const stored = Decimal.min(room, mined);
    const overflow = mined.minus(stored);
    state.resources[id] = state.resources[id].plus(stored);

    if (overflow.gt(0)) {
      state.resources.auxiliaryEnergy = state.resources.auxiliaryEnergy.plus(
        overflow.mul(OVERFLOW_ENERGY_PER_UNIT),
      );
      state.resources.propellant = state.resources.propellant.plus(
        overflow.mul(OVERFLOW_PROPELLANT_PER_UNIT),
      );
    }
  }
};

const runAutoFabrication = (state: GameState, elapsedSeconds: number): void => {
  const hullStage = Math.max(1, getHighestStageInTree(state, 'megastructure-grid'));

  const structureLoad = state.structures.reduce((sum, s) => {
    const loadMap: Record<string, number> = {
      biodome: 12,
      refinery: 18,
      'cargo-pod': 5,
      'drone-hangar': 20,
      'data-center': 45,
      'research-lab': 30,
      'gravity-plane-projector': 280,
      reactor: 0,
    };
    return sum + (loadMap[s.type] ?? 0);
  }, 0);

  const unlockedRecipes = state.bridge.autoFabricate
    ? RECIPES.filter((r) => isRecipeUnlocked(state, r) && canProcessRecipe(state, r))
    : [];

  const fabDemand =
    unlockedRecipes.length === 0
      ? new Decimal(0)
      : unlockedRecipes.reduce(
          (sum, r) => sum.plus(r.powerMW / unlockedRecipes.length),
          new Decimal(0),
        );

  const demand = fabDemand.plus(structureLoad);
  state.totalPowerDemandMW = demand;

  // 9단계(비케플러 상수 고정계): 열역학·관성 상수 재작성으로 전력 부하 감속 페널티 완전 소멸
  if (hullStage >= 9) {
    state.operationSpeed = 1;
  } else {
    state.operationSpeed = demand.lte(0)
      ? 1
      : Decimal.min(1, state.powerOutputMW.div(demand)).toNumber();
  }

  if (unlockedRecipes.length === 0) return;

  const refineryCount = getStructureCount(state, 'refinery');
  const customRefineries = getCustomHullModuleCount(state, 'refinery');
  const hullMult = getHullStageMultiplier(state);
  const bridgeMult = getBridgeMultipliers(state);
  const fabBoost = state.bridge.mode === 'mining' ? 1.5 : 1.0;
  const speedMultiplier =
    (1 + refineryCount * 0.25 + customRefineries * 0.2) *
    fabBoost *
    (bridgeMult.overdriveActive ? 1.5 : 1) *
    hullMult;

  const shareWork = (elapsedSeconds * state.operationSpeed * speedMultiplier) / unlockedRecipes.length;
  for (const recipe of unlockedRecipes) {
    processRecipeWork(state, recipe, shareWork);
  }
};

export const tick = (state: GameState, elapsedSeconds: number): void => {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return;
  tickBridge(state, elapsedSeconds);
  recalculateDerivedStats(state);
  addMinedResources(state, elapsedSeconds);
  tickRadar(state, elapsedSeconds);
  runAutoFabrication(state, elapsedSeconds);
  advanceExploration(state, elapsedSeconds);
  advanceArchiveDecoding(state, elapsedSeconds);
  state.gameTimeSeconds += elapsedSeconds;
};

export const setRefineryShare = (
  state: GameState,
  recipeId: RecipeId,
  share: number,
): void => {
  if (!Number.isFinite(share)) return;
  state.refineryShares[recipeId] = Math.min(100, Math.max(0, share));
};