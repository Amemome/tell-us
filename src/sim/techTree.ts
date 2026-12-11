import Decimal from 'break_eternity.js';
import type {
  GameState,
  ResourceId,
  TechStage,
  TechTreeId,
} from './state';
import { makeTechNodeKey, TECH_TREE_IDS } from './state';

export const TECH_TREES: readonly { id: TechTreeId; number: number; name: string }[] = [
  { id: 'propulsion-navigation', number: 1, name: '추진·항법 엔진' },
  { id: 'deep-space-observation', number: 2, name: '심우주 관측·탐사' },
  { id: 'mining-capture', number: 3, name: '채굴·천체 자원 포집' },
  { id: 'refining-materials', number: 4, name: '정제·첨단 소재 공학' },
  { id: 'power-transmission', number: 5, name: '코어 발전·원거리 송전' },
  { id: 'drones-exploration', number: 6, name: '드론·자율 탐사선 편대' },
  { id: 'computing-archive', number: 7, name: '연산·외계 아카이브 해독' },
  { id: 'ecology-biodomes', number: 8, name: '폐쇄순환 생태·바이오돔' },
  { id: 'megastructure-grid', number: 9, name: '3D 그리드·메가스트럭처 건축' },
  { id: 'gravity-constants', number: 10, name: '중력 제어·우주 상수 조율' },
  { id: 'matter-storage', number: 11, name: '물질 격납·아공간 저장소' },
];

export type TechMilestoneLevel = 10 | 25 | 50 | 100;

export type TechRequirement =
  | { kind: 'technology'; treeId: TechTreeId; stage: TechStage; level: number; label: string }
  | { kind: 'archive'; archiveId: string; label: string }
  | { kind: 'starn-sample'; minDarin: number; label: string };

export type TechNodeDefinition = {
  id: string;
  treeId: TechTreeId;
  stage: TechStage;
  name: string;
  baseCosts: Readonly<Partial<Record<ResourceId, number>>>;
  costGrowth: number;
  powerDemandMW: number;
  requirements: readonly TechRequirement[];
};

const STAGE_NAMES: Record<TechTreeId, readonly [string, string, string, string, string, string, string, string, string]> = {
  'propulsion-navigation': [
    '화학·이온 미세 추진기',
    '원자력 열추진',
    '고출력 경수소 플라즈마 엔진',
    '헬륨-3 핵융합 토치 엔진',
    '반물질 촉매 추진기',
    '거시 양자 도약 항법',
    '중력파 서핑 추진',
    '다린 위상 변조 광속(c) 확장 드라이브',
    '초광속 위상 도약 드라이브',
  ],
  'deep-space-observation': [
    '광학·전파 기본 망원경',
    '적외선·X선 성운 투시 스캐너',
    '심우주 장거리 레이더',
    '다중 주파수 간섭계',
    '중성미자 이상 신호 탐지기',
    '양자 얽힘 초장거리 스캐너',
    '고밀도 중력파 관측소 (스타른 포착)',
    '중력 껍질 위상 투시기',
    '스타른 백색 공간 공명 스캐너',
  ],
  'mining-capture': [
    '우주먼지·정전기 포집망',
    '소행성·위성 파쇄 드릴',
    '성운 가스 스쿠프 (수소 대량 포집)',
    '행성 지각 궤도 채굴기',
    '고중력 가스 행성 심층 추출기',
    '항성 코로나 플라즈마 추출기',
    '국소 중력 구배 박리 채굴기 (축퇴 물질)',
    '블랙홀 강착원반 특이입자 포집기',
    '스타른 백색 공간 다린 추출기',
  ],
  'refining-materials': [
    '우주 잔해 용해·주조',
    '탄소 나노튜브·그래핀 직조',
    '기초 초전도 합금 정련',
    '상온 초전도체 양산',
    '자기장 반물질 격리 캡슐',
    '메타물질 외벽 장갑',
    '축퇴 물질 위상 안정화 공학',
    '블랙홀 특이입자 합성 코어',
    '다린 감응형 시공간 복합재',
  ],
  'power-transmission': [
    '경수소 기본 핵융합로',
    '중수소·삼중수소 농축 원자로',
    '헬륨-3 고출력 원자로',
    '반물질 소멸 발전 코어',
    '항성 궤도 집광 위성군 (Dyson Swarm)',
    '다이슨 스피어 초공간 워프 송전',
    '중성자별 자기장 회전 발전기',
    '블랙홀 회전 에너지 추출 리액터',
    '다린 우주 상수 변조 초고효율 리액터',
  ],
  'drones-exploration': [
    '원격 회수 암(Arm)',
    '만능 채굴 드론',
    '대형 성운 수송 드론 편대',
    '소형 유인 탐사선 격납고',
    '편대 합동 방어 배리어 프로토콜',
    '자기복제 폰 노이만 채굴 군집',
    '초고중력 내성 탐사선',
    '순수 에너지 중계 드론 네트워크',
    '백색 공간 전용 탐사선',
  ],
  'computing-archive': [
    '고전 실리콘 메인프레임',
    '극저온 초전도 데이터센터',
    '광자(Photonic) 병렬 연산 클러스터',
    '초기 큐비트 양자컴퓨터',
    '우주 보편 언어 자가 학습 모듈',
    '납(Pb) 기반 비실리콘 연산 코어',
    '극고열 혼란 예측 & 평행 중첩 코어',
    '고차원 위상 회로 설계 아키텍처',
    '다린 시간밀도 간섭 연산 코어',
  ],
  'ecology-biodomes': [
    '초기 폐쇄순환 수경 재배 돔',
    '완전 대기·수자원 재활용 순환계',
    '다층 입체 주거 바이오돔',
    '회전식 인공 중력 생태 구역',
    '문화 아카이브 및 예술 창작 구역',
    '동면 사출 캡슐 대규모 수용 도크',
    '대륙 규모 기상 제어 바이오돔',
    '인공 행성 자생 생태권',
    '고밀도 복원 씨앗 부화 테라포밍 코어',
  ],
  'megastructure-grid': [
    '기초 선체 외벽 트러스',
    '다층 모듈 확장 골조',
    '우주 구룡성채식 복합 생활 블록',
    '고강도 확장 그리드 프레임',
    '대칭형 거대 요새 골조 (투사기 슬롯)',
    '자가 중력 안정화 코어 링',
    '인공 행성 지각·대기 외피 구조',
    '궤도 위성·행성촌 연결 테더',
    '인공 태양 점화 및 행성계 궤도 설계',
  ],
  'gravity-constants': [
    '국소 인공 중력 바닥재',
    '소행성 궤도 견인 트랙터 빔',
    '돌발 우주 현상 완충 필드',
    '선체 질량 관성 감쇄기',
    '미세 웜홀 단거리 물자 전송관',
    '중력 렌즈 증폭장',
    '중력자-반중력자 쌍소멸 중력면 투사기',
    '다린 위상 변조 우주 상수 변환장',
    '다중 격리 구역 동시 상수 조율 매트릭스',
  ],
  'matter-storage': [
    '외벽 표준 화물 포드',
    '극저온 고압 압축 탱크',
    '자기부유 물류 격납고',
    '중력 압축 격납 필드',
    '위상 접힘 아공간 포켓',
    '반물질 자기 구속 격납 셀',
    '절대 정지·확률 차단 격리 격납고',
    '다차원 중첩 적층 매트릭스',
    '다린 플랑크 길이 변조 초고밀도 수납장',
  ],
};

const CROSS_TREE_GATES: Readonly<Record<string, readonly TechRequirement[]>> = {
  'propulsion-navigation:4': [
    { kind: 'technology', treeId: 'power-transmission', stage: 3, level: 1, label: '⑤ 코어 발전 3단계' },
    { kind: 'archive', archiveId: 'probe-gen1-drive', label: '1세대 탐사선 추진 아카이브' },
  ],
  'propulsion-navigation:5': [
    { kind: 'technology', treeId: 'refining-materials', stage: 5, level: 1, label: '④ 정제·소재 5단계' },
  ],
  'propulsion-navigation:7': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 7, level: 1, label: '⑩ 중력·상수 7단계' },
    { kind: 'starn-sample', minDarin: 1, label: '스타른 다린 1 이상 확보' },
  ],
  'propulsion-navigation:8': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 8, level: 1, label: '⑩ 중력·상수 8단계' },
  ],
  'deep-space-observation:4': [
    { kind: 'technology', treeId: 'computing-archive', stage: 3, level: 1, label: '⑦ 연산·해독 3단계' },
    { kind: 'technology', treeId: 'propulsion-navigation', stage: 3, level: 1, label: '① 추진·항법 3단계' },
  ],
  'deep-space-observation:6': [
    { kind: 'technology', treeId: 'computing-archive', stage: 4, level: 1, label: '⑦ 연산·해독 4단계' },
  ],
  'deep-space-observation:7': [
    { kind: 'technology', treeId: 'computing-archive', stage: 6, level: 1, label: '⑦ 연산·해독 6단계' },
    { kind: 'archive', archiveId: 'farewell-beacon-1', label: '작별 비콘 1차 파편 해독' },
  ],
  'deep-space-observation:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 7, level: 1, label: '⑩ 중력·상수 7단계' },
  ],
  'mining-capture:4': [
    { kind: 'technology', treeId: 'drones-exploration', stage: 4, level: 1, label: '⑥ 드론·탐사선 4단계' },
    { kind: 'technology', treeId: 'propulsion-navigation', stage: 4, level: 1, label: '① 추진·항법 4단계' },
  ],
  'mining-capture:6': [
    { kind: 'technology', treeId: 'refining-materials', stage: 4, level: 1, label: '④ 정제·소재 4단계' },
  ],
  'mining-capture:7': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 6, level: 1, label: '⑩ 중력·상수 6단계' },
    { kind: 'technology', treeId: 'drones-exploration', stage: 7, level: 1, label: '⑥ 드론·탐사선 7단계' },
  ],
  'mining-capture:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 7, level: 1, label: '⑩ 중력·상수 7단계' },
    { kind: 'technology', treeId: 'drones-exploration', stage: 9, level: 1, label: '⑥ 드론·탐사선 9단계' },
  ],
  'refining-materials:4': [
    { kind: 'technology', treeId: 'power-transmission', stage: 3, level: 1, label: '⑤ 코어 발전 3단계' },
    { kind: 'archive', archiveId: 'probe-gen2-matter', label: '2세대 탐사선 소재 아카이브' },
  ],
  'refining-materials:5': [
    { kind: 'technology', treeId: 'matter-storage', stage: 4, level: 1, label: '⑪ 물질 격납 4단계' },
  ],
  'refining-materials:7': [
    { kind: 'technology', treeId: 'mining-capture', stage: 7, level: 1, label: '③ 채굴 7단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 7, level: 1, label: '⑪ 물질 격납 7단계' },
  ],
  'refining-materials:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 8, level: 1, label: '⑩ 중력·상수 8단계' },
  ],
  'power-transmission:4': [
    { kind: 'technology', treeId: 'refining-materials', stage: 5, level: 1, label: '④ 정제·소재 5단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 6, level: 1, label: '⑪ 물질 격납 6단계' },
  ],
  'power-transmission:5': [
    { kind: 'technology', treeId: 'propulsion-navigation', stage: 6, level: 1, label: '① 추진·항법 6단계' },
  ],
  'power-transmission:6': [
    { kind: 'technology', treeId: 'drones-exploration', stage: 8, level: 1, label: '⑥ 드론·탐사선 8단계' },
  ],
  'power-transmission:7': [
    { kind: 'technology', treeId: 'mining-capture', stage: 7, level: 1, label: '③ 채굴 7단계' },
    { kind: 'technology', treeId: 'gravity-constants', stage: 6, level: 1, label: '⑩ 중력·상수 6단계' },
  ],
  'power-transmission:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 8, level: 1, label: '⑩ 중력·상수 8단계' },
  ],
  'drones-exploration:3': [
    { kind: 'technology', treeId: 'matter-storage', stage: 2, level: 1, label: '⑪ 물질 격납 2단계' },
  ],
  'drones-exploration:4': [
    { kind: 'technology', treeId: 'ecology-biodomes', stage: 3, level: 1, label: '⑧ 생태·바이오돔 3단계' },
    { kind: 'technology', treeId: 'refining-materials', stage: 3, level: 1, label: '④ 정제·소재 3단계' },
  ],
  'drones-exploration:6': [
    { kind: 'technology', treeId: 'computing-archive', stage: 5, level: 1, label: '⑦ 연산·해독 5단계' },
  ],
  'drones-exploration:7': [
    { kind: 'technology', treeId: 'refining-materials', stage: 6, level: 1, label: '④ 정제·소재 6단계' },
    { kind: 'technology', treeId: 'gravity-constants', stage: 6, level: 1, label: '⑩ 중력·상수 6단계' },
  ],
  'drones-exploration:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 7, level: 1, label: '⑩ 중력·상수 7단계' },
  ],
  'computing-archive:4': [
    { kind: 'technology', treeId: 'power-transmission', stage: 3, level: 1, label: '⑤ 코어 발전 3단계' },
    { kind: 'technology', treeId: 'megastructure-grid', stage: 3, level: 1, label: '⑨ 3D 그리드 3단계' },
  ],
  'computing-archive:6': [
    { kind: 'technology', treeId: 'refining-materials', stage: 4, level: 1, label: '④ 정제·소재 4단계' },
  ],
  'computing-archive:7': [
    { kind: 'technology', treeId: 'power-transmission', stage: 6, level: 1, label: '⑤ 코어 발전 6단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 7, level: 1, label: '⑪ 물질 격납 7단계' },
  ],
  'computing-archive:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 8, level: 1, label: '⑩ 중력·상수 8단계' },
  ],
  'ecology-biodomes:4': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 1, level: 1, label: '⑩ 중력·상수 1단계' },
    { kind: 'technology', treeId: 'deep-space-observation', stage: 3, level: 1, label: '② 관측·탐사 3단계' },
  ],
  'ecology-biodomes:6': [
    { kind: 'technology', treeId: 'deep-space-observation', stage: 6, level: 1, label: '② 관측·탐사 6단계' },
  ],
  'ecology-biodomes:7': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '⑨ 3D 그리드 7단계' },
    { kind: 'technology', treeId: 'power-transmission', stage: 6, level: 1, label: '⑤ 코어 발전 6단계' },
  ],
  'megastructure-grid:4': [
    { kind: 'technology', treeId: 'refining-materials', stage: 4, level: 1, label: '④ 정제·소재 4단계' },
    { kind: 'technology', treeId: 'gravity-constants', stage: 4, level: 1, label: '⑩ 중력·상수 4단계' },
  ],
  'megastructure-grid:7': [
    { kind: 'technology', treeId: 'refining-materials', stage: 7, level: 1, label: '④ 정제·소재 7단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 8, level: 1, label: '⑪ 물질 격납 8단계' },
  ],
  'gravity-constants:4': [
    { kind: 'technology', treeId: 'computing-archive', stage: 5, level: 1, label: '⑦ 연산·해독 5단계' },
    { kind: 'technology', treeId: 'power-transmission', stage: 4, level: 1, label: '⑤ 코어 발전 4단계' },
  ],
  'gravity-constants:7': [
    { kind: 'technology', treeId: 'deep-space-observation', stage: 7, level: 1, label: '② 관측·탐사 7단계' },
    { kind: 'technology', treeId: 'megastructure-grid', stage: 5, level: 1, label: '⑨ 3D 그리드 5단계' },
    { kind: 'starn-sample', minDarin: 0.1, label: '스타른 외곽 샘플 채취' },
  ],
  'matter-storage:4': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 2, level: 1, label: '⑩ 중력·상수 2단계' },
    { kind: 'technology', treeId: 'refining-materials', stage: 3, level: 1, label: '④ 정제·소재 3단계' },
  ],
  'matter-storage:6': [
    { kind: 'technology', treeId: 'refining-materials', stage: 5, level: 1, label: '④ 정제·소재 5단계' },
  ],
  'matter-storage:7': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 6, level: 1, label: '⑩ 중력·상수 6단계' },
    { kind: 'technology', treeId: 'computing-archive', stage: 6, level: 1, label: '⑦ 연산·해독 6단계' },
  ],
  'matter-storage:9': [
    { kind: 'technology', treeId: 'gravity-constants', stage: 8, level: 1, label: '⑩ 중력·상수 8단계' },
  ],
};

const createBaseCostsForStage = (stage: TechStage): Partial<Record<ResourceId, number>> => {
  const scale = Math.pow(3.6, stage - 1);
  if (stage <= 2) {
    return {
      basicStructure: Math.round(12 * scale),
      hydrogen: Math.round(35 * scale),
    };
  }
  if (stage <= 4) {
    return {
      basicStructure: Math.round(25 * scale),
      superconductors: Math.round(6 * Math.pow(2.4, stage - 3)),
      enrichedFuel: Math.round(15 * Math.pow(2.2, stage - 3)),
    };
  }
  if (stage <= 6) {
    return {
      superconductors: Math.round(24 * Math.pow(2.6, stage - 5)),
      computeCoreParts: Math.round(8 * Math.pow(2.6, stage - 5)),
      metamaterialHull: stage === 6 ? 12 : 4,
    };
  }
  return {
    metamaterialHull: Math.round(25 * Math.pow(2.5, stage - 7)),
    antimatterCapsules: Math.round(10 * Math.pow(2.5, stage - 7)),
    ...(stage >= 8 ? { darin: Math.pow(3, stage - 8) } : {}),
  };
};

export const TECH_NODES: readonly TechNodeDefinition[] = TECH_TREE_IDS.flatMap((treeId) => {
  const names = STAGE_NAMES[treeId];
  return ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((stage) => {
    const id = makeTechNodeKey(treeId, stage);
    const prevStageReq: TechRequirement[] =
      stage > 1
        ? [
            {
              kind: 'technology',
              treeId,
              stage: (stage - 1) as TechStage,
              level: 1,
              label: `이전 ${stage - 1}단계 개방`,
            },
          ]
        : [];
    const crossReqs = CROSS_TREE_GATES[id] ?? [];

    return {
      id,
      treeId,
      stage,
      name: names[stage - 1],
      baseCosts: createBaseCostsForStage(stage),
      costGrowth: 1.14 + stage * 0.015,
      powerDemandMW: Math.round(4 * Math.pow(2.15, stage - 1)),
      requirements: [...prevStageReq, ...crossReqs],
    };
  });
});

export const getTechLevel = (state: GameState, treeId: TechTreeId, stage: TechStage): number =>
  state.techLevels[makeTechNodeKey(treeId, stage)] ?? 0;

export const getTreeTotalLevels = (state: GameState, treeId: TechTreeId): number => {
  let sum = 0;
  for (let s = 1; s <= 9; s += 1) {
    sum += getTechLevel(state, treeId, s as TechStage);
  }
  return sum;
};

export const getHighestStageInTree = (state: GameState, treeId: TechTreeId): number => {
  let highest = 0;
  for (let s = 1; s <= 9; s += 1) {
    if (getTechLevel(state, treeId, s as TechStage) >= 1) highest = s;
  }
  return highest;
};

export const getTechUpgradeCosts = (
  node: TechNodeDefinition,
  currentLevel: number,
): Partial<Record<ResourceId, Decimal>> => {
  const multiplier = Decimal.pow(node.costGrowth, currentLevel);
  const result: Partial<Record<ResourceId, Decimal>> = {};
  for (const [resId, base] of Object.entries(node.baseCosts)) {
    result[resId as ResourceId] = new Decimal(base).mul(multiplier).ceil();
  }
  return result;
};

export const checkRequirementMet = (state: GameState, req: TechRequirement): boolean => {
  if (req.kind === 'technology') {
    return getTechLevel(state, req.treeId, req.stage) >= req.level;
  }
  if (req.kind === 'archive') {
    return state.archive.decodedRecordIds.includes(req.archiveId);
  }
  return state.resources.darin.gte(req.minDarin);
};

export const isTechNodeUnlocked = (state: GameState, node: TechNodeDefinition): boolean =>
  node.requirements.every((req) => checkRequirementMet(state, req));

export const canUpgradeTechNode = (state: GameState, node: TechNodeDefinition): boolean => {
  if (!isTechNodeUnlocked(state, node)) return false;
  const currentLevel = state.techLevels[node.id] ?? 0;
  const costs = getTechUpgradeCosts(node, currentLevel);
  for (const [resId, amount] of Object.entries(costs)) {
    if (state.resources[resId as ResourceId].lt(amount)) return false;
  }
  return true;
};

export const upgradeTechNode = (state: GameState, nodeId: string): boolean => {
  const node = TECH_NODES.find((item) => item.id === nodeId);
  if (!node || !canUpgradeTechNode(state, node)) return false;
  const currentLevel = state.techLevels[node.id] ?? 0;
  const costs = getTechUpgradeCosts(node, currentLevel);
  for (const [resId, amount] of Object.entries(costs)) {
    const id = resId as ResourceId;
    state.resources[id] = state.resources[id].minus(amount);
  }
  state.techLevels[node.id] = currentLevel + 1;
  return true;
};