import Decimal from 'break_eternity.js';
import type {
  GameState,
  ResourceId,
  StructurePlacement,
  StructureTypeId,
  TechStage,
  TechTreeId,
} from './state';
import { getTechLevel } from './techTree';

export const MAX_GRID_SLOTS = 24;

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
    effectSummary: '6단계 정제 라인 처리 속도 +18%',
    baseCost: { basicStructure: 20, interstellarDebris: 45 },
    costMultiplier: 1.3,
    powerDemandMW: 18,
    requiredTech: { treeId: 'refining-materials', stage: 1 },
    requiresSymmetricSlots: false,
  },
  {
    id: 'cargo-pod',
    name: '외벽 화물 격납 포드',
    effectSummary: '저장소 격납 한계 +45% (격납 테크와 곱연산)',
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
    effectSummary: '스타른 경계면 중력자-반중력자 쌍소멸 출력 +50% (대칭 2기 필수)',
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

  // 대칭형 구조물은 한 번에 2기(좌/우 대칭 슬롯) 여유가 있어야 배치 가능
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