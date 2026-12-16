import {
  makeTechNodeKey,
  type GameState,
  type HullTier,
  type TechEpochId,
  type TechStage,
} from './state';

export const AUTO_EXPANSION_LEVELS = [2, 5, 10] as const;
export const TIER12_MILESTONE_LEVELS = [3, 5, 8, 12, 15, 20, 25, 30] as const;

export type AutoExpansionMilestone = {
  level: number;
  name: string;
  bonusPercent: number;
};

export type HullStageSpec = {
  tier: HullTier;
  epochId: TechEpochId;
  epochLabel: string;
  name: string;
  multiplier: number;
  epochEffect: string;
  autoMilestones: readonly AutoExpansionMilestone[];
};

const PIONEER_MILESTONES: readonly AutoExpansionMilestone[] = [
  { level: 2, name: '외벽 안테나·컨테이너 배열', bonusPercent: 15 },
  { level: 5, name: '측면 보조 탱크·드론 암', bonusPercent: 15 },
  { level: 10, name: '하부 화물 포드·방열판', bonusPercent: 15 },
];

const VOYAGE_MILESTONES: readonly AutoExpansionMilestone[] = [
  { level: 2, name: '가속 링 자석 코일·정제 타워', bonusPercent: 15 },
  { level: 5, name: '센서 어레이·발전 블록', bonusPercent: 15 },
  { level: 10, name: '드론 베이·프리즘 날개 증설', bonusPercent: 15 },
];

const ARK_MILESTONES: readonly AutoExpansionMilestone[] = [
  { level: 2, name: '반사 거울·대륙 테라스 확장', bonusPercent: 15 },
  { level: 5, name: '궤도 사출 레일·도크 링', bonusPercent: 15 },
  { level: 10, name: '보조 생태 실린더·중력 브릿지', bonusPercent: 15 },
];

const TUNING_MILESTONES: readonly AutoExpansionMilestone[] = [
  { level: 2, name: '관통 포트 위상 보강·내부 테서랙트', bonusPercent: 15 },
  { level: 5, name: '다중 경로 목 분기·흑요석 첨탑 8기', bonusPercent: 15 },
  { level: 10, name: '중력렌즈 굴절 확장·극축 광자 기둥', bonusPercent: 15 },
];

const TIER12_MILESTONES: readonly AutoExpansionMilestone[] = [
  { level: 3, name: '제1 계량 지평선 공명파', bonusPercent: 25 },
  { level: 5, name: '제2 위상 아인슈타인 렌즈층', bonusPercent: 25 },
  { level: 8, name: '제3 다린 진공 간섭 헤일로', bonusPercent: 25 },
  { level: 12, name: '제4 중첩 테서랙트 위상 격자', bonusPercent: 25 },
  { level: 15, name: '제5 전방위 시공 곡률 증폭장', bonusPercent: 25 },
  { level: 20, name: '제6 플랑크 지평선 고조파', bonusPercent: 25 },
  { level: 25, name: '제7 백색 상수 동기화 맥동', bonusPercent: 25 },
  { level: 30, name: '제8 무한 계량 지평선 (매 +10Lv 지속 증축)', bonusPercent: 25 },
];

export const HULL_STAGE_SPECS: readonly HullStageSpec[] = [
  {
    tier: 1,
    epochId: 'pioneer',
    epochLabel: '개척기 Lv.1',
    name: '기초 개척선 tell-us',
    multiplier: 1,
    epochEffect: '개척기 3트리 가동',
    autoMilestones: PIONEER_MILESTONES,
  },
  {
    tier: 2,
    epochId: 'pioneer',
    epochLabel: '개척기 Lv.2',
    name: '트러스 증축 개척선',
    multiplier: 2.5,
    epochEffect: '외벽 트러스 구조 확장',
    autoMilestones: PIONEER_MILESTONES,
  },
  {
    tier: 3,
    epochId: 'pioneer',
    epochLabel: '개척기 Lv.3',
    name: '다중 결속 개척 선단',
    multiplier: 6,
    epochEffect: '★ 항해기(EPOCH II) 해금',
    autoMilestones: PIONEER_MILESTONES,
  },
  {
    tier: 4,
    epochId: 'voyage',
    epochLabel: '항해기 Lv.1',
    name: '가속 링 순양함 (싱글 링)',
    multiplier: 15,
    epochEffect: '② 입자 가속기 링 가동',
    autoMilestones: VOYAGE_MILESTONES,
  },
  {
    tier: 5,
    epochId: 'voyage',
    epochLabel: '항해기 Lv.2',
    name: '척추형 거대 요새함 (트윈 링+응집기)',
    multiplier: 40,
    epochEffect: '③ 자기 플라즈마 응집기 탑재',
    autoMilestones: VOYAGE_MILESTONES,
  },
  {
    tier: 6,
    epochId: 'voyage',
    epochLabel: '항해기 Lv.3',
    name: '선형 코어 드레드노트 (트라이 링)',
    multiplier: 100,
    epochEffect: '★ 방주기(EPOCH III) 해금',
    autoMilestones: VOYAGE_MILESTONES,
  },
  {
    tier: 7,
    epochId: 'ark',
    epochLabel: '방주기 Lv.1',
    name: '삼각 오닐 실린더 방주',
    multiplier: 300,
    epochEffect: '인공천체 & ③ 중력·축퇴 응집기',
    autoMilestones: ARK_MILESTONES,
  },
  {
    tier: 8,
    epochId: 'ark',
    epochLabel: '방주기 Lv.2',
    name: '계단식 대륙 방주 (인공 행성)',
    multiplier: 900,
    epochEffect: '복원 씨앗 부화 (정제 가속 시너지)',
    autoMilestones: ARK_MILESTONES,
  },
  {
    tier: 9,
    epochId: 'ark',
    epochLabel: '방주기 Lv.3',
    name: '인공 항성·다중 천체 군도 방주',
    multiplier: 2_500,
    epochEffect: '중력 5(스타른 파쇄) 후 ★ 조율기 해금',
    autoMilestones: ARK_MILESTONES,
  },
  {
    tier: 10,
    epochId: 'tuning',
    epochLabel: '조율기 Lv.1',
    name: '클라인 병 위상 함선 (Klein Vessel)',
    multiplier: 8_000,
    epochEffect: '클라인 병 위상 구조 + ④ 시공간 중력렌즈 왜곡장',
    autoMilestones: TUNING_MILESTONES,
  },
  {
    tier: 11,
    epochId: 'tuning',
    epochLabel: '조율기 Lv.2',
    name: '테서랙트 균열 성체',
    multiplier: 25_000,
    epochEffect: '다린 공명 증폭 + 이중 아인슈타인 링 왜곡',
    autoMilestones: TUNING_MILESTONES,
  },
  {
    tier: 12,
    epochId: 'tuning',
    epochLabel: '조율기 Lv.3',
    name: '백색 지평선 공명체 (White Horizon)',
    multiplier: 100_000,
    epochEffect: '★ 무한 선체 강화 + 전방위 시공간 계량 지평선',
    autoMilestones: TIER12_MILESTONES,
  },
];

export const getHullStageSpec = (tier: number): HullStageSpec => {
  const clamped = Number.isFinite(tier) ? Math.max(1, Math.min(12, Math.floor(tier))) : 1;
  return HULL_STAGE_SPECS[clamped - 1] ?? HULL_STAGE_SPECS[0];
};

export const getCurrentHullTier = (state: GameState): HullTier => {
  let highest: HullTier = 1;
  for (let tier = 1; tier <= 12; tier += 1) {
    const key = makeTechNodeKey('megastructure-grid', tier as TechStage);
    if ((state.techLevels[key] ?? 0) >= 1) {
      highest = tier as HullTier;
    }
  }
  return highest;
};

/**
 * Computes autoExpansionTier from hull level:
 * - Hull Tiers 1~11: 0 ~ 3 (milestones at Lv.2 / Lv.5 / Lv.10)
 * - Hull Tier 12: 0 ~ 8+ (milestones at Lv.3 / 5 / 8 / 12 / 15 / 20 / 25 / 30, then +1 every +10 levels)
 */
export const getAutoExpansionTier = (level: number, hullTier = 1): number => {
  const lv = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  if (hullTier >= 12) {
    let tier = 0;
    for (const req of TIER12_MILESTONE_LEVELS) {
      if (lv >= req) tier += 1;
    }
    if (lv > 30) {
      tier += Math.floor((lv - 30) / 10);
    }
    return tier;
  }
  if (lv >= 10) return 3;
  if (lv >= 5) return 2;
  if (lv >= 2) return 1;
  return 0;
};

export const getNextTier12MilestoneLevel = (level: number): number => {
  const lv = Math.max(0, Math.floor(level));
  for (const req of TIER12_MILESTONE_LEVELS) {
    if (lv < req) return req;
  }
  return 30 + (Math.floor((lv - 30) / 10) + 1) * 10;
};

export const getAutoExpansionPassiveBonus = (state: GameState): number => {
  let add = 0;
  for (let tier = 1; tier <= 11; tier += 1) {
    const level = state.techLevels[makeTechNodeKey('megastructure-grid', tier as TechStage)] ?? 0;
    add += getAutoExpansionTier(level, tier) * 0.15;
  }
  const tier12Level = state.techLevels[makeTechNodeKey('megastructure-grid', 12)] ?? 0;
  if (tier12Level >= 1) {
    add += getAutoExpansionTier(tier12Level, 12) * 0.25;
  }
  return add;
};

export const getHullStageMultiplier = (state: GameState): number => {
  const tier = getCurrentHullTier(state);
  const currentLevel = state.techLevels[makeTechNodeKey('megastructure-grid', tier)] ?? 1;
  const levelBonus = 1 + Math.max(0, currentLevel - 1) * 0.12;
  const autoExpBonus = 1 + getAutoExpansionPassiveBonus(state);
  const darinOmegaBonus = 1 + (state.cosmicConstants.darinResonance ?? 0) * 0.25;
  return getHullStageSpec(tier).multiplier * levelBonus * autoExpBonus * darinOmegaBonus;
};
