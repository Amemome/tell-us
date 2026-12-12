import Decimal from 'break_eternity.js';
import type {
  CustomHullModuleId,
  GameState,
  ResourceId,
  StructurePlacement,
  StructureTypeId,
  TechStage,
  TechTreeId,
} from './state';
import { getHighestStageInTree, getTechLevel } from './techTree';

export const MAX_GRID_SLOTS = 32;

export type HullStageSpec = {
  stage: TechStage;
  name: string;
  multiplier: number;
  customSlotCount: number;
};

// 단계 진행에 따른 곱의 증가 (1 -> 3 -> 8 -> 20 -> 50 -> 120 -> 300 -> 800 -> 2500)
export const HULL_STAGE_SPECS: readonly HullStageSpec[] = [
  { stage: 1, name: '기초 개척선', multiplier: 1, customSlotCount: 0 },
  { stage: 2, name: '다중 결속 함대선', multiplier: 3, customSlotCount: 0 },
  { stage: 3, name: '3D 격자 매트릭스', multiplier: 8, customSlotCount: 0 },
  { stage: 4, name: '육각 기둥 모듈 선체', multiplier: 20, customSlotCount: 12 },
  { stage: 5, name: '인공태양 <o> 외곽 쉘', multiplier: 50, customSlotCount: 16 },
  { stage: 6, name: '인공태양·다중 바이오돔 링', multiplier: 120, customSlotCount: 20 },
  { stage: 7, name: '인공 행성 코어', multiplier: 300, customSlotCount: 24 },
  { stage: 8, name: '다중 공전 행성계', multiplier: 800, customSlotCount: 28 },
  { stage: 9, name: '초월 테서랙트: 백색 차원문 성계', multiplier: 2_500, customSlotCount: 32 },
];

export type CustomHullModuleSpec = {
  id: CustomHullModuleId;
  name: string;
  shortName: string;
  color: string;
  effectSummary: string;
};

export const CUSTOM_HULL_MODULES: readonly CustomHullModuleSpec[] = [
  {
    id: 'biodome',
    name: '생태 바이오돔',
    shortName: '바이오돔',
    color: '#34d399',
    effectSummary: '문화 생성 +25% · 격납 한계 +15%',
  },
  {
    id: 'thruster',
    name: '보조 추진 엔진',
    shortName: '추진엔진',
    color: '#38bdf8',
    effectSummary: '항해 속도 +18%',
  },
  {
    id: 'reactor',
    name: '핵융합 발전 블록',
    shortName: '발전블록',
    color: '#fbbf24',
    effectSummary: '전력 출력 +22%',
  },
  {
    id: 'compute',
    name: '양자 연산 타워',
    shortName: '연산타워',
    color: '#818cf8',
    effectSummary: '해독 속도 +25%',
  },
  {
    id: 'refinery',
    name: '궤도 정제 플랜트',
    shortName: '정제플랜트',
    color: '#fb923c',
    effectSummary: '정제 속도 +20%',
  },
  {
    id: 'gravity',
    name: '중력 제어 파일런',
    shortName: '중력파일런',
    color: '#c084fc',
    effectSummary: '채굴 효율 +20%',
  },
];

export const getHullStageSpec = (stage: number): HullStageSpec => {
  const clamped = Math.max(1, Math.min(9, Math.floor(stage)));
  return HULL_STAGE_SPECS[clamped - 1] ?? HULL_STAGE_SPECS[0];
};

export const getHullStageMultiplier = (state: GameState): number => {
  const stage = Math.max(1, getHighestStageInTree(state, 'megastructure-grid'));
  const levelBonus = 1 + (getTechLevel(state, 'megastructure-grid', stage as TechStage) - 1) * 0.12;
  return getHullStageSpec(stage).multiplier * Math.max(1, levelBonus);
};

export const getAvailableCustomSlotCount = (stage: number): number =>
  getHullStageSpec(stage).customSlotCount;

export const getCustomHullModuleCount = (
  state: GameState,
  moduleId: CustomHullModuleId,
): number => {
  const stage = Math.max(1, getHighestStageInTree(state, 'megastructure-grid'));
  const maxSlots = getAvailableCustomSlotCount(stage);
  let count = 0;
  for (let i = 0; i < maxSlots; i += 1) {
    if (state.hullCustomSlots[i] === moduleId) count += 1;
  }
  return count;
};

export const setHullCustomSlot = (
  state: GameState,
  slotIndex: number,
  moduleId: CustomHullModuleId | null,
): boolean => {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= MAX_GRID_SLOTS) {
    return false;
  }
  if (moduleId === null) {
    delete state.hullCustomSlots[slotIndex];
    return true;
  }
  state.hullCustomSlots[slotIndex] = moduleId;
  return true;
};

export type StructureDefinition = {
  id: StructureTypeId;
  name: string;
  effectSummary: string;
  baseCost: Readonly<Partial<Record<ResourceId, number>>>;
  costMultiplier: number;
  powerDemandMW: number;
  requiredTech: { treeId: TechTreeId; stage: TechStage };
  requiresSymmetricSlots: boolean;
};

export const STRUCTURE_DEFINITIONS: readonly StructureDefinition[] = [
  {
    id: 'biodome',
    name: '폐쇄순환 바이오돔',
    effectSummary: '문화 데이터 생성 +35%, 인류 수용량 확장',
    baseCost: { basicStructure: 18, hydrogen: 40 },
    costMultiplier: 1.32,
    powerDemandMW: 12,
    requiredTech: { treeId: 'ecology-biodomes', stage: 1 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'reactor',
    name: '코어 핵융합 발전소',
    effectSummary: '코어 최대 전력 출력 +65 MW',
    baseCost: { basicStructure: 22, enrichedFuel: 10 },
    costMultiplier: 1.34,
    powerDemandMW: 0,
    requiredTech: { treeId: 'power-transmission', stage: 1 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'refinery',
    name: '통합 정제 모듈',
    effectSummary: '정제 라인 처리 속도 +18%',
    baseCost: { basicStructure: 20, interstellarDebris: 45 },
    costMultiplier: 1.3,
    powerDemandMW: 18,
    requiredTech: { treeId: 'refining-materials', stage: 1 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'cargo-pod',
    name: '외벽 화물 격납 포드',
    effectSummary: '저장소 격납 한계 +45%',
    baseCost: { basicStructure: 15 },
    costMultiplier: 1.28,
    powerDemandMW: 5,
    requiredTech: { treeId: 'matter-storage', stage: 1 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'drone-hangar',
    name: '드론·탐사선 격납고',
    effectSummary: '전 자원 채굴 속도 +22%',
    baseCost: { basicStructure: 28, rareOre: 12 },
    costMultiplier: 1.35,
    powerDemandMW: 20,
    requiredTech: { treeId: 'drones-exploration', stage: 2 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'data-center',
    name: '극저온 데이터센터',
    effectSummary: '보편 언어 학습 및 하드디스크 해독 속도 +30%',
    baseCost: { basicStructure: 35, superconductors: 8 },
    costMultiplier: 1.38,
    powerDemandMW: 45,
    requiredTech: { treeId: 'computing-archive', stage: 2 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'research-lab',
    name: '심우주 물리 연구소',
    effectSummary: '관측 스캔 속도 +25%, 희귀 단서 포착률 상승',
    baseCost: { basicStructure: 32, volatileIce: 25 },
    costMultiplier: 1.35,
    powerDemandMW: 30,
    requiredTech: { treeId: 'deep-space-observation', stage: 2 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'gravity-plane-projector',
    name: '중력면 투사기 (대칭 배열)',
    effectSummary: '스타른 경계면 중력자-반중력자 쌍소멸 출력 +50%',
    baseCost: { metamaterialHull: 12, antimatterCapsules: 6 },
    costMultiplier: 1.65,
    powerDemandMW: 280,
    requiredTech: { treeId: 'gravity-constants', stage: 7 },
    requiresSymmetricSlots: true,
  },
];

export const getStructureCount = (state: GameState, type: StructureTypeId): number =>
  state.structures.filter((s) => s.type === type).length;

export const getStructureCost = (
  state: GameState,
  def: StructureDefinition,
): Partial<Record<ResourceId, Decimal>> => {
  const count = getStructureCount(state, def.id);
  const mult = Decimal.pow(def.costMultiplier, count);
  const costs: Partial<Record<ResourceId, Decimal>> = {};
  for (const [resId, amount] of Object.entries(def.baseCost)) {
    costs[resId as ResourceId] = new Decimal(amount).mul(mult).ceil();
  }
  return costs;
};

export const isStructureUnlocked = (state: GameState, def: StructureDefinition): boolean =>
  getTechLevel(state, def.requiredTech.treeId, def.requiredTech.stage) >= 1;

export const canBuildStructure = (state: GameState, type: StructureTypeId): boolean => {
  if (state.structures.length >= MAX_GRID_SLOTS) return false;
  const def = STRUCTURE_DEFINITIONS.find((d) => d.id === type);
  if (!def || !isStructureUnlocked(state, def)) return false;

  if (def.requiresSymmetricSlots && state.structures.length + 2 > MAX_GRID_SLOTS) {
    return false;
  }

  const costs = getStructureCost(state, def);
  const batchMult = def.requiresSymmetricSlots ? 2 : 1;
  for (const [resId, amount] of Object.entries(costs)) {
    if (state.resources[resId as ResourceId].lt(amount.mul(batchMult))) return false;
  }
  return true;
};

export const buildStructure = (state: GameState, type: StructureTypeId): boolean => {
  if (!canBuildStructure(state, type)) return false;
  const def = STRUCTURE_DEFINITIONS.find((d) => d.id === type)!;
  const costs = getStructureCost(state, def);
  const batchMult = def.requiresSymmetricSlots ? 2 : 1;

  for (const [resId, amount] of Object.entries(costs)) {
    const id = resId as ResourceId;
    state.resources[id] = state.resources[id].minus(amount.mul(batchMult));
  }

  const occupied = new Set(state.structures.map((s) => s.slotIndex));
  const addSlot = (): void => {
    for (let slot = 0; slot < MAX_GRID_SLOTS; slot += 1) {
      if (!occupied.has(slot)) {
        occupied.add(slot);
        const placement: StructurePlacement = {
          id: `${type}-${Date.now()}-${slot}`,
          type,
          slotIndex: slot,
        };
        state.structures.push(placement);
        return;
      }
    }
  };

  addSlot();
  if (def.requiresSymmetricSlots) addSlot();
  return true;
};