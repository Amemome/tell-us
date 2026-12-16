import Decimal from 'break_eternity.js';
import {
  makeTechNodeKey,
  type CosmicConstantId,
  type GameState,
  type ResourceId,
  type TechStage,
} from './state';

export const WORLDVIEW_LORE = {
  darin:
    '다린(Darin): 빅뱅 직후 우주의 물리 상수(c, G, h, α)가 식어 굳어지기 전의 유동적 진공 상태가 스타른의 중력 껍질 안에 고립되어 남은 "상수 고정 이전의 미결정 진공 매질". 스타른 내부가 순백색인 이유도 아직 어떤 법칙도 기록되지 않은 백지 시공간이기 때문입니다.',
  metricForce:
    '계량력(Metric Force · 제5의 기본 상호작용): 전자기력·약한 핵력·강한 핵력·중력(4대 힘)이 고정된 시공간 "안"에서 작용한다면, 제5의 힘 계량력은 시공간 격자 자체의 거리·밀도·상수 결합을 붙잡고 변형하는 힘입니다.',
  fiveForces:
    '5대 기본 상호작용 계보: ① 전자기력(잔해 포집·초전도체·가속 링 자기 구속) → ② 약한 핵력(동위원소 농축·중성미자 펄서 탐지) → ③ 강한 핵력(D-T/He-3 융합·축퇴 중성자핵 안정화) → ④ 중력(고중력 천체 정박 내성·스타른 껍질 파쇄) → ⑤ 계량력(위상 공명기 증폭·우주 상수 조율 상한 확장).',
  infiniteConstants:
    '단일 회차 연속 우주상수 조율: 초기화(회귀) 없이 현재 우주에서 다린·위상 상수 결정·고에너지 특이입자를 투입해 7대 물리 상수가 서로 다른 7개 축을 1:1로 변조합니다.',
} as const;

// =========================================================================
// 1. Starn On-Site 1-Time Gravity Shell Break Action
// =========================================================================
export const STARN_BREAK_ANTIMATTER_COST = 50;

export const shouldShowStarnBreakAction = (state: GameState): boolean => {
  if (state.starn.shellBroken) return false;
  if ((state.techLevels[makeTechNodeKey('gravity-control', 5)] ?? 0) < 1) return false;
  if (state.radar.navStatus !== 'docked' || state.radar.dockedNodeIds.length === 0) return false;
  const dockedSet = new Set(state.radar.dockedNodeIds);
  return state.radar.nodes.some((n) => dockedSet.has(n.id) && n.kind === 'starn');
};

export const canBreakStarnShell = (state: GameState): boolean =>
  shouldShowStarnBreakAction(state) && state.resources.antimatter.gte(STARN_BREAK_ANTIMATTER_COST);

export const executeStarnShellBreak = (state: GameState): boolean => {
  if (!canBreakStarnShell(state)) return false;
  state.resources.antimatter = state.resources.antimatter.minus(STARN_BREAK_ANTIMATTER_COST);
  state.starn.shellBroken = true;
  state.starn.breakProgress = 1;
  for (const node of state.radar.nodes) {
    if (node.kind === 'starn') {
      node.baseRates = { 'metric-residue': 10.5, darin: 3.5 };
    }
  }
  state.lastEventMessage =
    '[스타른 중력 껍질 파쇄 완료] 순백의 백지 시공간과 미결정 진공 매질 "다린"이 드러났습니다! 조율기(EPOCH IV)가 해금되었습니다.';
  return true;
};

// =========================================================================
// 2. Orthogonal 1:1 7 Cosmic Constants Expansion
// =========================================================================
export type CosmicConstantDefinition = {
  id: CosmicConstantId;
  symbol: string;
  name: string;
  baseDarin: number;
  basePhaseCrystal: number;
  baseExoticParticles: number;
  costGrowth: number;
  effectSummary: string;
  formatBonus: (level: number) => string;
};

export const COSMIC_CONSTANTS: readonly CosmicConstantDefinition[] = [
  {
    id: 'lightSpeed',
    symbol: 'c',
    name: '진공 광속 상수',
    baseDarin: 1_200_000,
    basePhaseCrystal: 480_000,
    baseExoticParticles: 360_000,
    costGrowth: 1.52,
    effectSummary: '함선 항해 속도(순항·변침) +30%/Lv 단일 변조',
    formatBonus: (lv) => `항해 속도 +${lv * 30}%`,
  },
  {
    id: 'vacuumPermittivity',
    symbol: 'ε₀',
    name: '진공 유전율 상수',
    baseDarin: 1_200_000,
    basePhaseCrystal: 520_000,
    baseExoticParticles: 360_000,
    costGrowth: 1.52,
    effectSummary: '코어 발전 출력(MW) +35%/Lv 단일 변조',
    formatBonus: (lv) => `발전 출력 +${lv * 35}%`,
  },
  {
    id: 'planckAction',
    symbol: 'h',
    name: '플랑크 작용 상수',
    baseDarin: 1_500_000,
    basePhaseCrystal: 650_000,
    baseExoticParticles: 450_000,
    costGrowth: 1.54,
    effectSummary: '모든 정제·가속·응집·공명 공정 변환 속도 +30%/Lv 단일 변조',
    formatBonus: (lv) => `정제 속도 +${lv * 30}%`,
  },
  {
    id: 'timeDensity',
    symbol: 'τ',
    name: '국소 시간밀도 계수',
    baseDarin: 1_500_000,
    basePhaseCrystal: 650_000,
    baseExoticParticles: 450_000,
    costGrowth: 1.54,
    effectSummary: '기초 3종 원료 자율 드론 수급량 +35%/Lv 단일 변조',
    formatBonus: (lv) => `자율 드론 수급 +${lv * 35}%`,
  },
  {
    id: 'fineStructure',
    symbol: 'α',
    name: '미세구조 상수',
    baseDarin: 1_650_000,
    basePhaseCrystal: 720_000,
    baseExoticParticles: 500_000,
    costGrowth: 1.55,
    effectSummary: '단일 채굴 광선 초당 추출 속도 +30%/Lv 단일 변조',
    formatBonus: (lv) => `단일 채굴 속도 +${lv * 30}%`,
  },
  {
    id: 'gravityCoupling',
    symbol: 'G',
    name: '중력 결합 상수',
    baseDarin: 1_400_000,
    basePhaseCrystal: 600_000,
    baseExoticParticles: 420_000,
    costGrowth: 1.52,
    effectSummary: '포착 천체 매장량 +35%/Lv · 고중력 천체 수율 +30%/Lv 단일 변조',
    formatBonus: (lv) => `매장량 +${lv * 35}% · 고중력 수율 +${lv * 30}%`,
  },
  {
    id: 'darinResonance',
    symbol: 'Ω',
    name: '다린 진공 공명 계수',
    baseDarin: 2_100_000,
    basePhaseCrystal: 920_000,
    baseExoticParticles: 640_000,
    costGrowth: 1.58,
    effectSummary: '선체 전체 체급 및 기본 생산 배율 +25%/Lv 단일 변조',
    formatBonus: (lv) => `선체 전체 체급 배율 +${lv * 25}%`,
  },
];

const CONSTANT_MAP = new Map<CosmicConstantId, CosmicConstantDefinition>(
  COSMIC_CONSTANTS.map((def) => [def.id, def]),
);

const getHighestStageRaw = (state: GameState, treeId: 'metric-control' | 'constant-tuning'): number => {
  let highest = 0;
  for (let s = 1; s <= 5; s += 1) {
    if ((state.techLevels[makeTechNodeKey(treeId, s as TechStage)] ?? 0) >= 1) {
      highest = s;
    }
  }
  return highest;
};

export const getCosmicConstantLevel = (state: GameState, id: CosmicConstantId): number =>
  state.cosmicConstants[id] ?? 0;

/** 계량력 제어 + 상수 조율 단계에 따른 상수 조율 레벨 상한 (양쪽 5단계 달성 시 무한) */
export const getCosmicConstantMaxLevel = (state: GameState): number => {
  const constantStage = getHighestStageRaw(state, 'constant-tuning');
  if (constantStage < 1) return 0;
  const metricStage = getHighestStageRaw(state, 'metric-control');
  if (constantStage >= 5 && metricStage >= 5) return Number.POSITIVE_INFINITY;
  return constantStage * 2 + metricStage * 2;
};

export const isConstantTuningUnlocked = (state: GameState): boolean =>
  getCosmicConstantMaxLevel(state) > 0;

export const isInfiniteConstantsUnlocked = (state: GameState): boolean =>
  !Number.isFinite(getCosmicConstantMaxLevel(state));

export const getCosmicConstantBonuses = (state: GameState) => {
  const c = state.cosmicConstants;
  return {
    shipSpeedMult: 1 + c.lightSpeed * 0.3,
    powerMult: 1 + c.vacuumPermittivity * 0.35,
    refinerySpeedMult: 1 + c.planckAction * 0.3,
    autonomousHarvestMult: 1 + c.timeDensity * 0.35,
    miningSpeedMult: 1 + c.fineStructure * 0.3,
    celestialReserveMult: 1 + c.gravityCoupling * 0.35,
    highGravityYieldMult: 1 + c.gravityCoupling * 0.3,
    darinHullMult: 1 + c.darinResonance * 0.25,
  };
};

export const getCosmicConstantCosts = (
  state: GameState,
  id: CosmicConstantId,
): Partial<Record<ResourceId, Decimal>> => {
  const def = CONSTANT_MAP.get(id);
  if (!def) return { darin: new Decimal(10) };
  const lv = getCosmicConstantLevel(state, id);
  const mult = Decimal.pow(def.costGrowth, lv);
  return {
    darin: new Decimal(def.baseDarin).mul(mult).ceil().max(1),
    phaseCrystal: new Decimal(def.basePhaseCrystal).mul(mult).ceil().max(1),
    exoticParticles: new Decimal(def.baseExoticParticles).mul(mult).ceil().max(1),
  };
};

export const canUpgradeCosmicConstant = (
  state: GameState,
  id: CosmicConstantId,
): boolean => {
  const maxLv = getCosmicConstantMaxLevel(state);
  if (maxLv <= 0) return false;
  if (getCosmicConstantLevel(state, id) >= maxLv) return false;
  const costs = getCosmicConstantCosts(state, id);
  for (const [resId, amount] of Object.entries(costs)) {
    if (state.resources[resId as ResourceId].lt(amount)) return false;
  }
  return true;
};

export const upgradeCosmicConstant = (
  state: GameState,
  id: CosmicConstantId,
): boolean => {
  if (!canUpgradeCosmicConstant(state, id)) return false;
  const costs = getCosmicConstantCosts(state, id);
  for (const [resId, amount] of Object.entries(costs)) {
    const rid = resId as ResourceId;
    state.resources[rid] = state.resources[rid].minus(amount).max(0);
  }
  const nextLv = getCosmicConstantLevel(state, id) + 1;
  state.cosmicConstants[id] = nextLv;
  const def = CONSTANT_MAP.get(id);
  if (def) {
    state.lastEventMessage = `[우주 상수 증축] ${def.name}(${def.symbol}) Lv.${nextLv} — ${def.formatBonus(nextLv)}`;
  }
  return true;
};
