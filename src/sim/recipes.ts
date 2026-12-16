import Decimal from 'break_eternity.js';
import type { GameState, HullTier, RecipeId, ResourceId, TechStage } from './state';
import { makeTechNodeKey } from './state';

export type FacilityType = 'refinery' | 'accelerator' | 'condenser' | 'resonator';

export type FacilityMeta = {
  type: FacilityType;
  tier: 1 | 2 | 3 | 4;
  badge: string;
  name: string;
  subtitle: string;
};

export const FACILITY_META: Record<FacilityType, FacilityMeta> = {
  refinery: {
    type: 'refinery',
    tier: 1,
    badge: '① 정제소',
    name: '열화학 정제소',
    subtitle: '가열·분리·소결 — 구조 합금 · 농축 핵연료 · 극저온 초전도체 공정',
  },
  accelerator: {
    type: 'accelerator',
    tier: 2,
    badge: '② 가속기 링',
    name: '입자 가속기 링',
    subtitle: '고속 입자 충돌·합성 — 메타격자 장갑 · 반물질 · 고에너지 특이입자',
  },
  condenser: {
    type: 'condenser',
    tier: 3,
    badge: '③ 에너지 응집기',
    name: '자기·중력 에너지 응집기',
    subtitle: '방사형 구면 사각뿔대 다중 집속 — 광자 연산 소자 · 축퇴 복합재',
  },
  resonator: {
    type: 'resonator',
    tier: 4,
    badge: '④ 위상 공명기',
    name: '계량 위상 공명기',
    subtitle: '무구조물 블랙홀형 시공간 중력렌즈 왜곡장 — 위상 상수 결정 · 다린 공명',
  },
};

export const FACILITY_ORDER: readonly FacilityType[] = [
  'refinery',
  'accelerator',
  'condenser',
  'resonator',
];

export type Recipe = {
  id: RecipeId;
  name: string;
  facilityType: FacilityType;
  facility: string;
  tier: 1 | 2 | 3 | 4;
  requiredRefiningStage: TechStage;
  requiredHullTier: HullTier;
  requiredMetricStage?: TechStage;
  requiredConstantStage?: TechStage;
  inputs: Partial<Record<ResourceId, number>>;
  outputs: Partial<Record<ResourceId, number>>;
  powerMW: number;
};

export const RECIPES: readonly Recipe[] = [
  // ① 열화학 정제소 (1층 — 기초 3종 원료 가공)
  {
    id: 'alloySmelting',
    name: '구조 합금 주조',
    facilityType: 'refinery',
    facility: '열화학 정제소',
    tier: 1,
    requiredRefiningStage: 1,
    requiredHullTier: 1,
    inputs: { 'structural-ore': 6 },
    outputs: { structuralAlloy: 3 },
    powerMW: 18,
  },
  {
    id: 'fuelEnrichment',
    name: '중수소·핵연료 농축',
    facilityType: 'refinery',
    facility: '열화학 정제소',
    tier: 1,
    requiredRefiningStage: 1,
    requiredHullTier: 1,
    inputs: { 'interstellar-hydrogen': 8 },
    outputs: { enrichedFuel: 3 },
    powerMW: 24,
  },
  {
    id: 'superconductorSintering',
    name: '극저온 초전도체 합성',
    facilityType: 'refinery',
    facility: '열화학 정제소',
    tier: 1,
    requiredRefiningStage: 2,
    requiredHullTier: 1,
    inputs: { 'silicate-rare-earth': 5, 'interstellar-hydrogen': 6 },
    outputs: { superconductor: 3 },
    powerMW: 45,
  },

  // ② 입자 가속기 링 (2층 — 성운 플라즈마·특이 시공 잔류물 충돌 가속)
  {
    id: 'metamaterialWeaving',
    name: '메타격자 빔 소결',
    facilityType: 'accelerator',
    facility: '입자 가속기 링',
    tier: 2,
    requiredRefiningStage: 3,
    requiredHullTier: 4,
    inputs: { structuralAlloy: 4, superconductor: 3 },
    outputs: { metamaterial: 3 },
    powerMW: 130,
  },
  {
    id: 'antimatterCollision',
    name: '입자 충돌 반물질 생성',
    facilityType: 'accelerator',
    facility: '입자 가속기 링',
    tier: 2,
    requiredRefiningStage: 3,
    requiredHullTier: 4,
    inputs: { enrichedFuel: 4, 'nebula-plasma': 5 },
    outputs: { antimatter: 2 },
    powerMW: 180,
  },
  {
    id: 'exoticSynthesis',
    name: '초고에너지 특이입자 충돌',
    facilityType: 'accelerator',
    facility: '입자 가속기 링',
    tier: 2,
    requiredRefiningStage: 5,
    requiredHullTier: 7,
    inputs: { 'metric-residue': 5, antimatter: 2 },
    outputs: { exoticParticles: 3 },
    powerMW: 1_100,
  },

  // ③ 자기·중력 에너지 응집기 (3층 — 성운 플라즈마·축퇴 중성자핵 다중 집속)
  {
    id: 'photonicLithography',
    name: '고밀도 광자 소자 응집',
    facilityType: 'condenser',
    facility: '자기 플라즈마 응집기',
    tier: 3,
    requiredRefiningStage: 4,
    requiredHullTier: 5,
    inputs: { superconductor: 3, 'silicate-rare-earth': 5, 'nebula-plasma': 4 },
    outputs: { photonicCore: 3 },
    powerMW: 340,
  },
  {
    id: 'degenerateStabilization',
    name: '축퇴 중성자핵 초고압 응집',
    facilityType: 'condenser',
    facility: '중력·축퇴 응집기',
    tier: 3,
    requiredRefiningStage: 5,
    requiredHullTier: 7,
    inputs: { 'degenerate-nuclei': 5, metamaterial: 3, antimatter: 1 },
    outputs: { degenerateComposite: 3 },
    powerMW: 1_250,
  },

  // ④ 계량 위상 공명기 (4층 — 특이 시공 잔류물·다린 위상 공명)
  {
    id: 'phaseCrystallization',
    name: '위상 상수 결정 응고',
    facilityType: 'resonator',
    facility: '계량 위상 공명기',
    tier: 4,
    requiredRefiningStage: 6,
    requiredHullTier: 10,
    requiredMetricStage: 1,
    inputs: { 'metric-residue': 5, degenerateComposite: 2, exoticParticles: 2, darin: 2 },
    outputs: { phaseCrystal: 3 },
    powerMW: 3_600,
  },
  {
    id: 'darinResonance',
    name: '다린 진공 매질 공명 증폭',
    facilityType: 'resonator',
    facility: '계량 위상 공명기',
    tier: 4,
    requiredRefiningStage: 6,
    requiredHullTier: 11,
    requiredMetricStage: 3,
    requiredConstantStage: 3,
    inputs: { phaseCrystal: 1, exoticParticles: 2, 'metric-residue': 4 },
    outputs: { darin: 4 },
    powerMW: 5_200,
  },
];

const getCurrentHullTierFromState = (state: GameState): number => {
  let highest = 1;
  for (let tier = 1; tier <= 12; tier += 1) {
    const key = makeTechNodeKey('megastructure-grid', tier as TechStage);
    if ((state.techLevels[key] ?? 0) >= 1) {
      highest = tier;
    }
  }
  return highest;
};

export const isRecipeUnlocked = (state: GameState, recipe: Recipe): boolean => {
  const refiningKey = makeTechNodeKey('refining-materials', recipe.requiredRefiningStage);
  if ((state.techLevels[refiningKey] ?? 0) < 1) return false;

  if (getCurrentHullTierFromState(state) < recipe.requiredHullTier) return false;

  if (recipe.requiredMetricStage !== undefined) {
    const metricKey = makeTechNodeKey('metric-control', recipe.requiredMetricStage);
    if ((state.techLevels[metricKey] ?? 0) < 1) return false;
  }

  if (recipe.requiredConstantStage !== undefined) {
    const constantKey = makeTechNodeKey('constant-tuning', recipe.requiredConstantStage);
    if ((state.techLevels[constantKey] ?? 0) < 1) return false;
  }

  return true;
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

export const canProcessRecipe = (state: GameState, recipe: Recipe, outputYieldMult = 1): boolean =>
  maximumAffordableBatches(state, recipe, outputYieldMult).gt(0);

export const processRecipeWork = (
  state: GameState,
  recipe: Recipe,
  requestedBatches: number | Decimal,
  outputYieldMult = 1,
): number => {
  const reqDec =
    requestedBatches instanceof Decimal ? requestedBatches : new Decimal(requestedBatches);
  if (!isRecipeUnlocked(state, recipe) || reqDec.lte(0) || /nan|infinity/i.test(reqDec.toString())) {
    return 0;
  }
  const batches = Decimal.min(
    reqDec,
    maximumAffordableBatches(state, recipe, outputYieldMult),
  );
  if (batches.lte(0) || /nan|infinity/i.test(batches.toString())) return 0;

  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const id = resourceId as ResourceId;
    state.resources[id] = state.resources[id].minus(batches.mul(amount)).max(0);
  }
  for (const [resourceId, amount] of Object.entries(recipe.outputs)) {
    const id = resourceId as ResourceId;
    state.resources[id] = state.resources[id].plus(batches.mul(amount * outputYieldMult));
  }

  return batches.toNumber();
};
