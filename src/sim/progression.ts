import Decimal from 'break_eternity.js';
import type {
  EvolutionStageId,
  ExpertId,
  GameState,
  ResourceId,
} from './state';
import { getStructureCount } from './structures';
import { getTechLevel } from './techTree';

export type OpeningSceneDefinition = {
  id: 1 | 2 | 3 | 4 | 5;
  title: string;
  narration: string;
  dialogue: string;
  actionLabel: string;
};

export const OPENING_SCENES: readonly OpeningSceneDefinition[] = [
  {
    id: 1,
    title: '[SCENE 01] D-10년: 허공에서 응집된 어둠',
    narration:
      '인류는 이미 늙지 않는 법을 배웠다. 영원히 흐르는 시간 속에서 오직 새로운 문화를 빚어내며 살아 있음을 증명하던 시대. 그 평온한 궤도 너머, 태양계 외곽 0.4광년 지점의 허공에서 원인 불명의 초고밀도 중력 껍질이 관측되었다.',
    dialogue:
      '[관측 기록 #0001 — 최초 포착자: 당신] 당시 인류는 그 특이천체 스타른을 블랙홀이라 불렀다. 계산된 태양계 붕괴 유예 시간은 단 10년.',
    actionLabel: '다음 기록 열람 →',
  },
  {
    id: 2,
    title: '[SCENE 02] 인류의 영끌과 세 갈래의 작별',
    narration:
      '전 인류가 10년간 모든 역량을 쏟아부어 단 한 척의 개척 함선 「지구2호」를 빚어냈다. 영생을 살던 인류는 각자의 철학대로 세 갈래 길을 택했다. 고향 지구에 남은 이들, 동면 사출 캡슐에 오른 이들, 그리고 고밀도 복원 씨앗으로 스스로를 압축한 이들.',
    dialogue:
      '다툼도, 원망도 없었다. 그것은 각자가 완성한 마지막 철학이었다.',
    actionLabel: '함교 부팅 시퀀스로 →',
  },
  {
    id: 3,
    title: '[SCENE 03] 1호 각성과 함교 부팅',
    narration:
      '전 인류의 합의로 지휘권을 위임받은 최초 발견자 1호 탑승자. 차가운 동면액이 빠지고 고요한 함교의 계기판이 하나씩 숨을 쉰다. 폐쇄순환 생태계 자급률 100%.',
    dialogue:
      '보조 AI: "반갑습니다, 감독관님. 수석 엔지니어와 천문학자, 그리고 심우주에 흩어진 동면 좌표들이 당신의 지시를 기다리고 있습니다."',
    actionLabel: '주추진기 점화 준비 →',
  },
  {
    id: 4,
    title: '[SCENE 04] 출항 트리거',
    narration:
      '이제 텅 빈 우주에는 우리뿐이다. 아무도 밟지 않은 암흑을 건너, 언젠가 우리 스스로 하나의 행성과 태양을 띄울 때까지.',
    dialogue:
      '[SYSTEM // 지구2호 중앙 제어 코어 온라인 — 주추진기 점화 승인 대기]',
    actionLabel: '출항 — 지구2호 주추진기 점화',
  },
  {
    id: 5,
    title: '[SCENE 05] 태양계 중력권 이탈',
    narration:
      '후미에서 푸른 경수소 플라즈마 불꽃이 길게 뿜어져 나오며 지구2호가 심우주 안개 속으로 미끄러져 들어간다.',
    dialogue:
      '보조 AI: "주추진기 정상 점화. 우선 수석 엔지니어의 동면을 해제해 채굴 드론과 3D 증축 그리드부터 가동할까요?"',
    actionLabel: '관제실 개방 (샌드박스 시작)',
  },
];

export type ExpertDefinition = {
  id: ExpertId;
  name: string;
  role: string;
  unlockCost: Partial<Record<ResourceId, number>>;
  bonusSummary: string;
};

export const EXPERTS: readonly ExpertDefinition[] = [
  {
    id: 'chief-engineer',
    name: '수석 엔지니어 한도윤',
    role: '3D 그리드·채취·정제 총괄',
    unlockCost: { hydrogen: 60, interstellarDebris: 50 },
    bonusSummary: '기초 채굴 및 정제 효율 +25%, 그리드 증축 가속',
  },
  {
    id: 'astronomer',
    name: '천문학자 서지안',
    role: '심우주 관측·비콘 추적',
    unlockCost: { basicStructure: 25, volatileIce: 40 },
    bonusSummary: '심우주 스캔 속도 +35%, 구역 탐사 정밀도 향상',
  },
  {
    id: 'reactor-director',
    name: '동력 책임자 강태현',
    role: '코어 핵융합·전력 배분',
    unlockCost: { enrichedFuel: 30, rareOre: 35 },
    bonusSummary: '코어 기본 전력 출력 +45 MW',
  },
  {
    id: 'data-architect',
    name: '데이터 아키텍트 윤채원',
    role: '보편 언어 해독·연산 클러스터',
    unlockCost: { superconductors: 15, computeCoreParts: 5 },
    bonusSummary: '우주 보편 언어 및 외계 하드디스크 해독 속도 +40%',
  },
  {
    id: 'ecologist',
    name: '생태학자 정하린',
    role: '폐쇄순환 바이오돔·문화 아카이브',
    unlockCost: { cultureData: 40, basicStructure: 60 },
    bonusSummary: '문화 데이터 생성 +50%, 저장 한계 +25%',
  },
  {
    id: 'gravity-physicist',
    name: '중력물리학자 백시우',
    role: '스타른 경계면 상쇄·다린 연구',
    unlockCost: { metamaterialHull: 15, antimatterCapsules: 8 },
    bonusSummary: '다린 채취 및 국소 상수 조율 효율 +35%',
  },
];

export type EvolutionStageDefinition = {
  id: EvolutionStageId;
  step: number;
  name: string;
  description: string;
  requiredStructures: number;
  requiredGridStage: number;
  requiredResource?: { id: ResourceId; amount: number };
};

export const EVOLUTION_STAGES: readonly EvolutionStageDefinition[] = [
  {
    id: 'colony-ship',
    step: 1,
    name: '1단계: 개척선 지구2호',
    description: '중앙 코어와 초기 바이오돔을 품고 심우주를 유영하는 폐쇄순환 개척 함선.',
    requiredStructures: 2,
    requiredGridStage: 1,
  },
  {
    id: 'megastructure',
    step: 2,
    name: '2단계: 메가스트럭처',
    description: '3D 그리드 위로 바이오돔과 데이터센터가 입체적으로 증축된 거대 복합 구조물.',
    requiredStructures: 8,
    requiredGridStage: 3,
    requiredResource: { id: 'basicStructure', amount: 150 },
  },
  {
    id: 'artificial-planet',
    step: 3,
    name: '3단계: 인공 행성 (복원 씨앗 클라이맥스)',
    description: '자체 중력과 대기권을 품은 구형 인공 행성 완성. 아껴둔 고밀도 복원 씨앗을 해제해 인류를 되살립니다.',
    requiredStructures: 16,
    requiredGridStage: 7,
    requiredResource: { id: 'spacetimeComposite', amount: 5 },
  },
  {
    id: 'planet-village',
    step: 4,
    name: '4단계: 행성촌',
    description: '인공 행성 주변 궤도에 거주 위성과 소형 인공 천체들이 엮이며 이루는 천체 군락.',
    requiredStructures: 20,
    requiredGridStage: 8,
    requiredResource: { id: 'spacetimeComposite', amount: 25 },
  },
  {
    id: 'planetary-system',
    step: 5,
    name: '5단계: 행성계 (인공 태양 점화)',
    description: '중심에 인공 태양을 띄우고 여러 행성과 궤도 구조물을 거느린 완결된 항성계.',
    requiredStructures: 24,
    requiredGridStage: 9,
    requiredResource: { id: 'spacetimeComposite', amount: 100 },
  },
];

export const advanceOpeningScene = (state: GameState): void => {
  if (state.progression.openingScene === null) return;
  if (state.progression.openingScene === 4) {
    state.progression.hasLaunched = true;
    state.progression.openingScene = 5;
    return;
  }
  if (state.progression.openingScene >= 5) {
    state.progression.openingScene = null;
    state.progression.hasLaunched = true;
    return;
  }
  state.progression.openingScene = (state.progression.openingScene + 1) as 1 | 2 | 3 | 4 | 5;
};

export const skipOpening = (state: GameState): void => {
  state.progression.openingScene = null;
  state.progression.hasLaunched = true;
};

export const canAwakenExpert = (state: GameState, expertId: ExpertId): boolean => {
  if (state.progression.awakenedExperts.includes(expertId)) return false;
  const expert = EXPERTS.find((e) => e.id === expertId);
  if (!expert) return false;
  for (const [resId, amount] of Object.entries(expert.unlockCost)) {
    if (state.resources[resId as ResourceId].lt(amount)) return false;
  }
  return true;
};

export const awakenExpert = (state: GameState, expertId: ExpertId): boolean => {
  if (!canAwakenExpert(state, expertId)) return false;
  const expert = EXPERTS.find((e) => e.id === expertId)!;
  for (const [resId, amount] of Object.entries(expert.unlockCost)) {
    const id = resId as ResourceId;
    state.resources[id] = state.resources[id].minus(amount);
  }
  state.progression.awakenedExperts.push(expertId);
  return true;
};

export const canAdvanceEvolution = (state: GameState): boolean => {
  const currentIdx = EVOLUTION_STAGES.findIndex(
    (s) => s.id === state.progression.evolutionStage,
  );
  const next = EVOLUTION_STAGES[currentIdx + 1];
  if (!next) return false;

  const totalStructures = state.structures.length;
  const gridUnlocked = getTechLevel(state, 'megastructure-grid', next.requiredGridStage as 1) >= 1;
  const hasRes =
    !next.requiredResource ||
    state.resources[next.requiredResource.id].gte(next.requiredResource.amount);

  return totalStructures >= next.requiredStructures && gridUnlocked && hasRes;
};

export const advanceEvolution = (state: GameState): boolean => {
  if (!canAdvanceEvolution(state)) return false;
  const currentIdx = EVOLUTION_STAGES.findIndex(
    (s) => s.id === state.progression.evolutionStage,
  );
  const next = EVOLUTION_STAGES[currentIdx + 1]!;
  if (next.requiredResource) {
    state.resources[next.requiredResource.id] = state.resources[
      next.requiredResource.id
    ].minus(next.requiredResource.amount);
  }
  state.progression.evolutionStage = next.id;
  if (next.id === 'artificial-planet' && !state.progression.seedsRestored) {
    state.progression.seedsRestored = true;
    state.resources.cultureData = state.resources.cultureData.plus(new Decimal(500));
  }
  return true;
};

export const getTotalBuiltModules = (state: GameState): number =>
  Math.max(2, state.structures.length + getStructureCount(state, 'cargo-pod'));