import Decimal from 'break_eternity.js';
import type { GameState, RecipeId, ResourceId, TechStage } from './state';
import { makeTechNodeKey } from './state';

export type Recipe = {
  id: RecipeId;
  name: string;
  tier: 1 | 2 | 3 | 4;
  requiredRefiningStage: TechStage;
  inputs: Partial<Record<ResourceId, number>>;
  outputs: Partial<Record<ResourceId, number>>;
  powerMW: number;
};

export const RECIPES: readonly Recipe[] = [
  // T1: 기초 공정
  {
    id: 'basicCasting',
    name: '기초 주조',
    tier: 1,
    requiredRefiningStage: 1,
    inputs: { interstellarDebris: 10 },
    outputs: { basicStructure: 5 },
    powerMW: 10,
  },
  {
    id: 'hydrogenEnrichment',
    name: '수소 농축',
    tier: 1,
    requiredRefiningStage: 1,
    inputs: { hydrogen: 20 },
    outputs: { enrichedFuel: 4 },
    powerMW: 14,
  },
  {
    id: 'coolantRefining',
    name: '극저온 냉각재 정제',
    tier: 1,
    requiredRefiningStage: 2,
    inputs: { volatileIce: 12 },
    outputs: { coolant: 6 },
    powerMW: 18,
  },

  // T2: 합금 및 추진·초전도 분기
  {
    id: 'alloyCasting',
    name: '고밀도 합금 주조',
    tier: 2,
    requiredRefiningStage: 2,
    inputs: { basicStructure: 6, rareOre: 4 },
    outputs: { denseAlloy: 4 },
    powerMW: 26,
  },
  {
    id: 'propellantSynthesis',
    name: '고비추력 추진제 합성',
    tier: 2,
    requiredRefiningStage: 3,
    inputs: { enrichedFuel: 4, volatileIce: 6 },
    outputs: { propellant: 8 },
    powerMW: 30,
  },
  {
    id: 'superconductorRefining',
    name: '초전도 소자 정련',
    tier: 2,
    requiredRefiningStage: 3,
    inputs: { denseAlloy: 4, coolant: 6, rareOre: 4 },
    outputs: { superconductors: 2 },
    powerMW: 45,
  },

  // T3: 첨단 연산·격납·메타·반물질
  {
    id: 'computeCoreAssembly',
    name: '연산 코어 조립',
    tier: 3,
    requiredRefiningStage: 4,
    inputs: { superconductors: 3, coolant: 8 },
    outputs: { computeCoreParts: 1 },
    powerMW: 110,
  },
  {
    id: 'containmentCellFabrication',
    name: '자기 격납 셀 제작',
    tier: 3,
    requiredRefiningStage: 5,
    inputs: { denseAlloy: 6, superconductors: 4 },
    outputs: { containmentCell: 2 },
    powerMW: 180,
  },
  {
    id: 'metamaterialSynthesis',
    name: '메타물질 외벽 직조',
    tier: 3,
    requiredRefiningStage: 5,
    inputs: { denseAlloy: 8, superconductors: 4 },
    outputs: { metamaterialHull: 2 },
    powerMW: 240,
  },
  {
    id: 'antimatterEncapsulation',
    name: '반물질 격리 봉입',
    tier: 3,
    requiredRefiningStage: 6,
    inputs: { containmentCell: 1, enrichedFuel: 10 },
    outputs: { antimatterCapsules: 1 },
    powerMW: 480,
  },

  // T4: 축퇴 안정화 및 시공간 복합재
  {
    id: 'degenerateStabilization',
    name: '축퇴 물질 위상 안정화',
    tier: 4,
    requiredRefiningStage: 7,
    inputs: { degenerateMatter: 5, containmentCell: 2, antimatterCapsules: 1 },
    outputs: { stabilizedDegenerate: 2 },
    powerMW: 1_200,
  },
  {
    id: 'spacetimeConversion',
    name: '시공간 복합재 변환',
    tier: 4,
    requiredRefiningStage: 8,
    inputs: { stabilizedDegenerate: 2, exoticParticles: 3, darin: 1 },
    outputs: { spacetimeComposite: 1 },
    powerMW: 2_600,
  },
];

export const isRecipeUnlocked = (state: GameState, recipe: Recipe): boolean => {
  const key = makeTechNodeKey('refining-materials', recipe.requiredRefiningStage);
  return (state.techLevels[key] ?? 0) >= 1;
};

export const maximumAffordableBatches = (
  state: GameState,
  recipe: Recipe,
  outputYieldMult = 1,
): Decimal => {
  if (!isRecipeUnlocked(state, recipe)) return new Decimal(0);
  let maximum: Decimal | undefined;

  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const available = state.resources[resourceId as ResourceId].div(amount);
    maximum = maximum === undefined ? available : Decimal.min(maximum, available);
  }

  for (const [resourceId, amount] of Object.entries(recipe.outputs)) {
    const outPerBatch = amount * outputYieldMult;
    const room = state.storageCapacity
      .minus(state.resources[resourceId as ResourceId])
      .max(0)
      .div(outPerBatch);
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
  outputYieldMult = 1,
): number => {
  if (requestedBatches <= 0 || !isRecipeUnlocked(state, recipe)) return 0;
  const batches = Decimal.min(
    new Decimal(requestedBatches),
    maximumAffordableBatches(state, recipe, outputYieldMult),
  ).toNumber();
  if (!Number.isFinite(batches) || batches <= 0) return 0;

  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const id = resourceId as ResourceId;
    state.resources[id] = state.resources[id].minus(new Decimal(amount).mul(batches));
  }
  for (const [resourceId, amount] of Object.entries(recipe.outputs)) {
    const id = resourceId as ResourceId;
    state.resources[id] = state.resources[id].plus(
      new Decimal(amount * outputYieldMult).mul(batches),
    );
  }

  return batches;
};