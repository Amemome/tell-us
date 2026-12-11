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
import { getStructureCount } from './structures';
import { getTechLevel, getTreeTotalLevels } from './techTree';

const OVERFLOW_ENERGY_PER_UNIT = new Decimal(0.1);
const OVERFLOW_PROPELLANT_PER_UNIT = new Decimal(0.05);

export const recalculateDerivedStats = (state: GameState): void => {
  const awakened = new Set(state.progression.awakenedExperts);
  const bridgeMult = getBridgeMultipliers(state);

  const storageLevels = getTreeTotalLevels(state, 'matter-storage');
  const cargoPods = getStructureCount(state, 'cargo-pod');
  const planckMult = 1 + state.starn.tuningLevels['planck-length'] * 0.4;
  const ecologistBonus = awakened.has('ecologist') ? 1.25 : 1;

  state.storageCapacity = new Decimal(1_000)
    .mul(1 + storageLevels * 0.35)
    .mul(1 + cargoPods * 0.45)
    .mul(planckMult * ecologistBonus)
    .floor();

  const reactorCount = getStructureCount(state, 'reactor');
  const powerLevels = getTreeTotalLevels(state, 'power-transmission');
  const directorBonus = awakened.has('reactor-director') ? 45 : 0;
  const fuelBonus = state.resources.enrichedFuel.gt(0) ? 25 : 0;
  const energyTuning = 1 + state.starn.tuningLevels['energy-conversion'] * 0.3;

  state.powerOutputMW = new Decimal(80 + directorBonus + fuelBonus)
    .plus(reactorCount * 65)
    .plus(powerLevels * 18)
    .mul(energyTuning);

  for (const id of RESOURCE_IDS) {
    state.miningRatesPerSecond[id] = new Decimal(0);
  }

  state.miningRatesPerSecond.hydrogen = new Decimal(0.35);
  state.miningRatesPerSecond.interstellarDebris = new Decimal(0.25);

  const biodomes = getStructureCount(state, 'biodome');
  const ecoLevels = getTreeTotalLevels(state, 'ecology-biodomes');
  const cultureMult =
    (awakened.has('ecologist') ? 1.5 : 1) *
    (1 + biodomes * 0.35 + ecoLevels * 0.15) *
    bridgeMult.cultureMult;
  state.miningRatesPerSecond.cultureData = new Decimal(0.06).mul(cultureMult);

  if (state.radar.navStatus === 'docked') {
    const docked = getDockedNode(state);
    if (docked) {
      const dronePower = getDroneMiningPower(state);
      const gravPhysicist = awakened.has('gravity-physicist') ? 1.35 : 1;

      for (const [resId, baseRate] of Object.entries(docked.baseRates)) {
        const id = resId as ResourceId;
        let mult = dronePower;
        if (docked.kind === 'starn' && id === 'darin') {
          mult *= (state.starn.shellBroken ? 12 : 1) * gravPhysicist;
        }
        state.miningRatesPerSecond[id] = state.miningRatesPerSecond[id].plus(
          new Decimal(baseRate ?? 0).mul(mult),
        );
      }
    }
  }

  if (getTechLevel(state, 'deep-space-observation', 2) >= 1) {
    state.miningRatesPerSecond.alienHardDrive = state.miningRatesPerSecond.alienHardDrive.plus(
      new Decimal(0.002),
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

/** 수동 슬라이더 대신 해금된 소재를 백그라운드에서 균등 자동 합성 */
const runAutoFabrication = (state: GameState, elapsedSeconds: number): void => {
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
  state.operationSpeed = demand.lte(0)
    ? 1
    : Decimal.min(1, state.powerOutputMW.div(demand)).toNumber();

  if (unlockedRecipes.length === 0) return;

  const refineryCount = getStructureCount(state, 'refinery');
  const engineerBonus = state.progression.awakenedExperts.includes('chief-engineer') ? 1.25 : 1;
  const bridgeMult = getBridgeMultipliers(state);
  const fabBoost = state.bridge.mode === 'mining' ? 1.5 : 1.0;
  const speedMultiplier =
    (1 + refineryCount * 0.25) * engineerBonus * fabBoost * (bridgeMult.overdriveActive ? 1.5 : 1);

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


