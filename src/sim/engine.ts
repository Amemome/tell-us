import Decimal from 'break_eternity.js';
import {
  canProcessRecipe,
  normalizeShares,
  processRecipeWork,
  RECIPES,
} from './recipes';
import type { GameState, RecipeId, ResourceId } from './state';
import { RESOURCE_IDS } from './state';

const OVERFLOW_ENERGY_PER_UNIT = new Decimal(0.1);
const OVERFLOW_PROPELLANT_PER_UNIT = new Decimal(0.05);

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

const runRefineries = (state: GameState, elapsedSeconds: number): void => {
  const weights = normalizeShares(state.refineryShares);
  const activeRecipes = RECIPES.filter((recipe) => (weights.get(recipe.id) ?? 0) > 0);
  if (activeRecipes.length === 0) {
    state.totalPowerDemandMW = new Decimal(0);
    state.operationSpeed = 1;
    return;
  }

  const demand = activeRecipes.reduce(
    (sum, recipe) =>
      sum.plus(new Decimal(recipe.powerMW).mul(weights.get(recipe.id) ?? 0)),
    new Decimal(0),
  );
  state.totalPowerDemandMW = demand;
  state.operationSpeed = demand.lte(0)
    ? 1
    : Decimal.min(1, state.powerOutputMW.div(demand)).toNumber();

  const totalWork = elapsedSeconds * state.operationSpeed;
  let blockedWork = 0;
  for (const recipe of activeRecipes) {
    const requested = totalWork * (weights.get(recipe.id) ?? 0);
    blockedWork += requested - processRecipeWork(state, recipe, requested);
  }

  for (let pass = 0; pass < RECIPES.length && blockedWork > 1e-9; pass += 1) {
    const eligible = activeRecipes.filter(
      (recipe) =>
        (weights.get(recipe.id) ?? 0) > 0 &&
        canProcessRecipe(state, recipe),
    );
    const eligibleWeight = eligible.reduce(
      (sum, recipe) => sum + (weights.get(recipe.id) ?? 0),
      0,
    );
    if (eligibleWeight === 0) break;

    let remainingWork = blockedWork;
    for (const recipe of eligible) {
      const requested = blockedWork * (weights.get(recipe.id) ?? 0) / eligibleWeight;
      const completed = processRecipeWork(state, recipe, requested);
      remainingWork -= completed;
    }
    if (remainingWork >= blockedWork - 1e-9) break;
    blockedWork = Math.max(0, remainingWork);
  }
};

export const tick = (state: GameState, elapsedSeconds: number): void => {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return;
  addMinedResources(state, elapsedSeconds);
  runRefineries(state, elapsedSeconds);
  state.gameTimeSeconds += elapsedSeconds;
};

export const setRefineryShare = (
  state: GameState,
  recipeId: RecipeId,
  share: number,
): void => {
  if (!Number.isFinite(share)) {
    throw new RangeError('정제 배분 값은 유한한 숫자여야 합니다.');
  }
  state.refineryShares[recipeId] = Math.min(100, Math.max(0, share));
};

export const getOperationSpeed = (state: GameState): number =>
  Math.min(1, Math.max(0, state.operationSpeed));

export const getStoredResourceTotal = (state: GameState): Decimal =>
  RESOURCE_IDS.reduce((sum, id) => sum.plus(state.resources[id]), new Decimal(0));
