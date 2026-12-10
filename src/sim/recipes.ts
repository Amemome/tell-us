import Decimal from 'break_eternity.js';
import type { GameState, RecipeId, ResourceId } from './state';

export type Recipe = {
  id: RecipeId;
  name: string;
  inputs: Partial<Record<ResourceId, number>>;
  outputs: Partial<Record<ResourceId, number>>;
  powerMW: number;
};

export const RECIPES: readonly Recipe[] = [
  {
    id: 'basicCasting',
    name: '기초 주조',
    inputs: { interstellarDebris: 10 },
    outputs: { basicStructure: 5 },
    powerMW: 10,
  },
  {
    id: 'hydrogenEnrichment',
    name: '수소 동위원소 농축',
    inputs: { hydrogen: 20 },
    outputs: { enrichedFuel: 4 },
    powerMW: 15,
  },
  {
    id: 'superconductorRefining',
    name: '초전도 정련',
    inputs: { interstellarDebris: 15, rareOre: 5 },
    outputs: { superconductors: 2 },
    powerMW: 40,
  },
  {
    id: 'computeCoreAssembly',
    name: '연산 코어 조립',
    inputs: { superconductors: 4, volatileIce: 10 },
    outputs: { computeCoreParts: 1 },
    powerMW: 120,
  },
  {
    id: 'metamaterialSynthesis',
    name: '메타물질·반물질 합성',
    inputs: { superconductors: 5 },
    outputs: { metamaterialHull: 2, antimatterCapsules: 1 },
    powerMW: 500,
  },
  {
    id: 'spacetimeConversion',
    name: '시공간 복합재 변환',
    inputs: { degenerateMatter: 5, exoticParticles: 2, darin: 1 },
    outputs: { spacetimeComposite: 1 },
    powerMW: 2_500,
  },
];

export const normalizeShares = (
  shares: Record<RecipeId, number>,
): Map<RecipeId, number> => {
  const validShares = RECIPES.map((recipe) =>
    Number.isFinite(shares[recipe.id]) ? Math.max(0, shares[recipe.id]) : 0,
  );
  const total = validShares.reduce((sum, share) => sum + share, 0);
  return new Map(
    RECIPES.map((recipe, index) => [
      recipe.id,
      total === 0 ? 0 : validShares[index] / total,
    ]),
  );
};

const maximumAffordableBatches = (
  state: GameState,
  recipe: Recipe,
): Decimal => {
  let maximum: Decimal | undefined;

  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const available = state.resources[resourceId as ResourceId].div(amount);
    maximum = maximum === undefined ? available : Decimal.min(maximum, available);
  }

  for (const [resourceId, amount] of Object.entries(recipe.outputs)) {
    const room = state.storageCapacity
      .minus(state.resources[resourceId as ResourceId])
      .max(0)
      .div(amount);
    maximum = maximum === undefined ? room : Decimal.min(maximum, room);
  }

  return maximum ?? new Decimal(0);
};

export const canProcessRecipe = (state: GameState, recipe: Recipe): boolean =>
  maximumAffordableBatches(state, recipe).gt(0);

export const processRecipeWork = (
  state: GameState,
  recipe: Recipe,
  requestedBatches: number,
): number => {
  if (requestedBatches <= 0) return 0;
  const batches = Decimal.min(
    new Decimal(requestedBatches),
    maximumAffordableBatches(state, recipe),
  ).toNumber();
  if (!Number.isFinite(batches) || batches <= 0) return 0;

  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const id = resourceId as ResourceId;
    state.resources[id] = state.resources[id].minus(new Decimal(amount).mul(batches));
  }
  for (const [resourceId, amount] of Object.entries(recipe.outputs)) {
    const id = resourceId as ResourceId;
    state.resources[id] = state.resources[id].plus(new Decimal(amount).mul(batches));
  }

  return batches;
};
