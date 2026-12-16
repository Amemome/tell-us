import Decimal from 'break_eternity.js';
import {
  getAutoExpansionTier,
  getCurrentHullTier,
  getHullStageSpec,
} from './hullSpecs';
import {
  makeTechNodeKey,
  TECH_TREE_IDS,
  type GameState,
  type ResourceId,
  type TechEpochId,
  type TechStage,
  type TechTreeId,
} from './state';

export type TechTreeMeta = {
  id: TechTreeId;
  number: number;
  name: string;
  epochId: TechEpochId;
  maxStage: number;
};

export const TECH_TREES: readonly TechTreeMeta[] = [
  // EPOCH I: 개척기 (3)
  { id: 'mining-capture', number: 1, name: '채굴·천체 자원 포집', epochId: 'pioneer', maxStage: 6 },
  { id: 'refining-materials', number: 2, name: '정제', epochId: 'pioneer', maxStage: 6 },
  { id: 'megastructure-grid', number: 3, name: '선체', epochId: 'pioneer', maxStage: 12 },
  // EPOCH II: 항해기 (4)
  { id: 'propulsion-navigation', number: 4, name: '추진·항법 엔진', epochId: 'voyage', maxStage: 5 },
  { id: 'long-range-observation', number: 5, name: '장거리 관측·탐사', epochId: 'voyage', maxStage: 5 },
  { id: 'power-transmission', number: 6, name: '코어 발전·송전', epochId: 'voyage', maxStage: 5 },
  { id: 'matter-storage', number: 7, name: '물질 격납·저장고', epochId: 'voyage', maxStage: 5 },
  // EPOCH III: 방주기 (5)
  { id: 'drones-exploration', number: 8, name: '드론·자율 탐사 편대', epochId: 'ark', maxStage: 5 },
  { id: 'thermodynamics', number: 9, name: '열역학', epochId: 'ark', maxStage: 5 },
  { id: 'core-extraction', number: 10, name: '심부 추출', epochId: 'ark', maxStage: 5 },
  { id: 'orbital-sync', number: 11, name: '궤도 동기화', epochId: 'ark', maxStage: 5 },
  { id: 'gravity-control', number: 12, name: '중력 제어 (제4힘)', epochId: 'ark', maxStage: 5 },
  // EPOCH IV: 조율기 (2)
  { id: 'metric-control', number: 13, name: '계량력 제어 (제5의 힘)', epochId: 'tuning', maxStage: 5 },
  { id: 'constant-tuning', number: 14, name: '우주 상수 조율', epochId: 'tuning', maxStage: 5 },
];

export type TechRequirement =
  | { kind: 'technology'; treeId: TechTreeId; stage: TechStage; level: number; label: string }
  | { kind: 'starn-shell-broken'; label: string };

export type TechEpochDefinition = {
  id: TechEpochId;
  code: string;
  roman: string;
  name: string;
  treeIds: readonly TechTreeId[];
  unlockLabel: string;
  requirements: readonly TechRequirement[];
};

export const TECH_EPOCHS: readonly TechEpochDefinition[] = [
  {
    id: 'pioneer',
    code: 'EPOCH I',
    roman: 'I',
    name: '개척기',
    treeIds: ['mining-capture', 'refining-materials', 'megastructure-grid'],
    unlockLabel: '기본 해금',
    requirements: [],
  },
  {
    id: 'voyage',
    code: 'EPOCH II',
    roman: 'II',
    name: '항해기',
    treeIds: [
      'propulsion-navigation',
      'long-range-observation',
      'power-transmission',
      'matter-storage',
    ],
    unlockLabel: '개척기 선체 Lv.3 (선체 3단계) 개방',
    requirements: [
      {
        kind: 'technology',
        treeId: 'megastructure-grid',
        stage: 3,
        level: 1,
        label: '선체 3단계 (다중 결속 개척 선단)',
      },
    ],
  },
  {
    id: 'ark',
    code: 'EPOCH III',
    roman: 'III',
    name: '방주기',
    treeIds: [
      'drones-exploration',
      'thermodynamics',
      'core-extraction',
      'orbital-sync',
      'gravity-control',
    ],
    unlockLabel: '항해기 선체 Lv.3 (선체 6단계) 개방',
    requirements: [
      {
        kind: 'technology',
        treeId: 'megastructure-grid',
        stage: 6,
        level: 1,
        label: '선체 6단계 (선형 코어 드레드노트)',
      },
    ],
  },
  {
    id: 'tuning',
    code: 'EPOCH IV',
    roman: 'IV',
    name: '조율기',
    treeIds: ['metric-control', 'constant-tuning'],
    unlockLabel: '방주기 선체 Lv.3 (선체 9단계) + 스타른 중력 껍질 파쇄 완료',
    requirements: [
      {
        kind: 'technology',
        treeId: 'megastructure-grid',
        stage: 9,
        level: 1,
        label: '선체 9단계 (인공 항성·군도 방주)',
      },
      {
        kind: 'starn-shell-broken',
        label: '스타른 중력 껍질 파쇄 완료 (중력 5 개방 후 스타른 정박 현장 실행)',
      },
    ],
  },
];

const EPOCH_MAP = new Map<TechEpochId, TechEpochDefinition>(
  TECH_EPOCHS.map((epoch) => [epoch.id, epoch]),
);

const TREE_META_MAP = new Map<TechTreeId, TechTreeMeta>(
  TECH_TREES.map((tree) => [tree.id, tree]),
);

export type TechNodeDefinition = {
  id: string;
  treeId: TechTreeId;
  stage: TechStage;
  name: string;
  effectSummary: string;
  baseCosts: Readonly<Partial<Record<ResourceId, number>>>;
  costGrowth: number;
  powerDemandMW: number;
  requirements: readonly TechRequirement[];
};

const STAGE_NAMES: Record<TechTreeId, readonly string[]> = {
  'mining-capture': [
    '정전기 파편·성간 수소 포집망',
    '소행성·원시행성 파쇄 채굴기',
    '가스 행성·발광 성운 심층 스쿠프',
    '항성 코로나 플라즈마 집속 채취기',
    '중성자별·항성 잔해 축퇴핵 채굴기',
    '블랙홀 강착원반·스타른 시공 추출기',
  ],
  'refining-materials': [
    '선내 열화학 용해·동위원소 농축',
    '극저온 초전도체 소결 공학',
    '함재 입자 가속기 링 가동',
    '자기 플라즈마 응집기 건조',
    '중력·축퇴 응집기 및 특이입자 가속',
    '계량 위상 공명기 구현',
  ],
  'megastructure-grid': [
    '기초 개척선 tell-us',
    '트러스 증축 개척선',
    '다중 결속 개척 선단',
    '가속 링 순양함 (싱글 링)',
    '척추형 거대 요새함 (트윈 링+응집기)',
    '선형 코어 드레드노트 (트라이 링)',
    '삼각 오닐 실린더 방주',
    '계단식 대륙 방주 (인공 행성)',
    '인공 항성·다중 천체 군도 방주',
    '클라인 병 위상 함선 (Klein Vessel)',
    '테서랙트 균열 성체',
    '백색 지평선 공명체 (White Horizon)',
  ],
  'propulsion-navigation': [
    '고비추력 경수소 플라즈마 엔진',
    '헬륨-3 자기 노즐 토치 추진',
    '가속 링 연동 반물질 촉매 추진',
    '인공천체 관성 분산 추진 어레이',
    '시공간 위상 도약 드라이브',
  ],
  'long-range-observation': [
    '광역 전파·적외선 간섭 망원경',
    'X선·코로나 다중 주파수 스캐너',
    '심층 중성미자 펄서 탐지기',
    '장기선 중력파 간섭 관측망',
    '스타른 중력 껍질 위상 투시기',
  ],
  'power-transmission': [
    '중수소-삼중수소(D-T) 고밀도 핵융합로',
    '헬륨-3 무중성자 융합 코어',
    '가속 링 직결 반물질 쌍소멸 리액터',
    '인공 항성·중성자 자기장 유도 발전',
    '위상 열핵 변조 초고출력 리액터',
  ],
  'matter-storage': [
    '극저온 고압 복합 화물 포드',
    '자기부유·반물질 전자기 구속 셀',
    '인공천체 내부 지각 격납고',
    '고밀도 축퇴 물질 압축 격납장',
    '위상 접힘 아공간·플랑크 격납고',
  ],
  'drones-exploration': [
    '광역 정박 채굴 관제망',
    '가속 링 레일 사출 편대',
    '자가복제 폰 노이만 채굴 군집',
    '광역 다중 편대 관제 매트릭스',
    '백색 공간 전방위 공명 드론 군집',
  ],
  thermodynamics: [
    '방열 핀 확장 · 열 방출 한계 완화',
    '극저온 순환 냉각 루프',
    '입자 가속 폐열 회수 매니폴드',
    '축퇴 열교환 응집 방열판',
    '위상 열역학 평형 오버클럭 코어',
  ],
  'core-extraction': [
    '심부 시추 침 · 지각 하층 접근',
    '다중 침 수렴 코어 회수 채널',
    '중력 보정 심층 추출 갱도',
    '축퇴 핵 박리 무손실 회수망',
    '천체 핵 완전 회수 매트릭스',
  ],
  'orbital-sync': [
    '선체 공전 궤도 동기 안테나',
    '미시 천체 군집 궤도 추적망',
    '구역 성간 잔해 자율 수집 편대',
    '타원 궤도 다중 편대 위상 동기',
    '전역 궤도 공명 자율 수확 네트워크',
  ],
  'gravity-control': [
    '인공천체 구심 중력 안정기',
    '거시 관성 감쇄·조석력 제어장',
    '고중력 중성자별 정박 내성 브릿지',
    '강착원반 사건지평선 중력 차폐막',
    '중력자-반중력자 쌍소멸 투사기',
  ],
  'metric-control': [
    '계량장 검출 및 위상 공명 기반 확보',
    '시공간 계량 공명 증폭 · 상수 상한 확장',
    '다린 진공 매질 고조파 증폭기',
    '다중 차원 위상 공명 매트릭스',
    '계량 지평선 고정 · 상수 상한 완전 개방',
  ],
  'constant-tuning': [
    '7대 우주 상수 조율 콘솔 개방',
    '국소 상수 결합 정밀 보정',
    '다중 상수 동조 및 다린 공명 연계',
    '고차 시공간 상수 조율 확장',
    '7대 물리 상수 무한 증축 매트릭스',
  ],
};

const STAGE_EFFECTS: Record<TechTreeId, readonly string[]> = {
  'mining-capture': [
    '단일 광선 채굴 속도 ×1.0 · 파편 벨트·혜성 정격 채굴',
    '단일 광선 채굴 속도 ×2.0 · 규산 소행성·암석 원시행성 정격 채굴 개방',
    '단일 광선 채굴 속도 ×4.0 · 가스 거대행성·발광 성운 정격 채굴 개방',
    '단일 광선 채굴 속도 ×8.0 · 주계열 항성·청색 초거성 정격 채굴 개방',
    '단일 광선 채굴 속도 ×16.0 · 초신성 잔해·중성자별·마그네타 정격 채굴 개방',
    '단일 광선 채굴 속도 ×32.0 · 블랙홀·스타른·진공 계량 균열 정격 채굴 개방',
  ],
  'refining-materials': [
    '① 열화학 정제소 가동 — 구조 합금 주조 · 핵연료 농축 (기본 변환 ×1.0)',
    '① 열화학 정제소 — 극저온 초전도체 공정 해금 · 정제 변환 속도 ×2.05',
    '② 입자 가속기 링 해금(메타격자·반물질) · 정제 변환 속도 ×4.20',
    '③ 자기 플라즈마 응집기 해금(광자 소자) · 정제 변환 속도 ×8.62',
    '③ 중력·축퇴 응집기 & 특이입자 충돌 해금 · 정제 변환 속도 ×17.66',
    '④ 계량 위상 공명기 해금(위상 결정·다린 공명) · 정제 변환 속도 ×36.21',
  ],
  'megastructure-grid': [
    '개척기 Lv.1 · 선체 크기·생산 기본 배율 ×1 (채취·정제 공통 적용)',
    '개척기 Lv.2 · 선체 크기·생산 기본 배율 ×2.5 (기초 3종 자율 수급 활성화)',
    '개척기 Lv.3 · 선체 크기·생산 기본 배율 ×6 (★ 항해기 EPOCH II 해금)',
    '항해기 Lv.1 · 선체 크기·생산 기본 배율 ×15 (② 입자 가속기 링 가동)',
    '항해기 Lv.2 · 선체 크기·생산 기본 배율 ×40 (③ 자기 플라즈마 응집기 탑재)',
    '항해기 Lv.3 · 선체 크기·생산 기본 배율 ×100 (★ 방주기 EPOCH III 해금)',
    '방주기 Lv.1 · 선체 크기·생산 기본 배율 ×300 (③ 중력·축퇴 응집기 탑재)',
    '방주기 Lv.2 · 선체 크기·생산 기본 배율 ×900 (인공 행성 대륙 방주)',
    '방주기 Lv.3 · 선체 크기·생산 기본 배율 ×2,500 (중력 5 스타른 파쇄 후 ★ 조율기 해금)',
    '조율기 Lv.1 · 선체 크기·생산 기본 배율 ×8,000 (④ 계량 위상 공명기 가동)',
    '조율기 Lv.2 · 선체 크기·생산 기본 배율 ×25,000 (다린 공명 증폭 가동)',
    '조율기 Lv.3 · 선체 크기·생산 기본 배율 ×100,000 (★ 무한 선체 자동 증축 개방)',
  ],
  'propulsion-navigation': [
    '함선 항해 속도 ×1.90 (원점 거리 확장 → 구역 Lv 상승 견인)',
    '함선 항해 속도 ×3.61',
    '함선 항해 속도 ×6.86',
    '함선 항해 속도 ×13.03',
    '함선 항해 속도 ×24.76',
  ],
  'long-range-observation': [
    '레이더 탐지 거리 확장 · 동시 포착 6기 · 가스 거대행성·발광 성운 개방',
    '탐지 거리 확장 · 동시 포착 7기 · 주계열 항성·청색 초거성 개방',
    '탐지 거리 확장 · 동시 포착 8기 · 초신성 잔해·중성자별 펄서 개방',
    '탐지 거리 확장 · 동시 포착 9기 · 마그네타 쌍성·강착 블랙홀 개방',
    '탐지 거리 확장 · 동시 포착 10기 · 특이천체 스타른 및 희귀 천체 포착 보정 극대화',
  ],
  'power-transmission': [
    '코어 발전 출력 ×2.25 상승 · 전력 부족 감속 완화',
    '코어 발전 출력 ×5.06 상승 · 전력 부족 감속 추가 완화',
    '코어 발전 출력 ×11.39 상승 · 가속기·응집기 전력 안정화',
    '코어 발전 출력 ×25.63 상승 · 방주기 대용량 공정 전력 공급',
    '코어 발전 출력 ×57.67 상승 · 위상 공명기 및 오버클럭 전력 완충',
  ],
  'matter-storage': [
    '전 자원 최대 저장 한계 대폭 확장 (1단계 화물 포드)',
    '최대 저장 한계 확장 (2단계 전자기 구속 셀)',
    '최대 저장 한계 확장 (3단계 인공천체 지각 격납고)',
    '최대 저장 한계 확장 (4단계 축퇴 물질 압축 격납장)',
    '최대 저장 한계 극대화 (5단계 아공간·플랑크 격납고 · 반복 강화 시 지수 확장)',
  ],
  'drones-exploration': [
    '동시 정박 채굴 타겟 2개 · 드론 작전 사거리 확장 · 편대 증원',
    '동시 정박 채굴 타겟 3개 · 작전 사거리 확장 · 편대 증원',
    '동시 정박 채굴 타겟 4개 · 작전 사거리 확장 · 편대 대폭 증원',
    '동시 정박 채굴 타겟 5개(최대) · 광역 작전 사거리 확장',
    '동시 정박 채굴 타겟 5개 유지 · 최대 작전 사거리 및 72기 완편 군집 가동',
  ],
  thermodynamics: [
    '정제 스로틀 상한 110% 개방 · 오버클럭 열효율 보정',
    '정제 스로틀 상한 120% · 오버클럭 열효율 보정 강화',
    '정제 스로틀 상한 130% · 오버클럭 전력 부하 완화',
    '정제 스로틀 상한 140% · 고열 구간 효율 보정 극대화',
    '정제 스로틀 상한 150% · 오버클럭 열효율 최대 보정',
  ],
  'core-extraction': [
    '천체 매장량 1단위 소모당 실제 회수 수율 ×1.25',
    '천체 매장량 1단위 소모당 실제 회수 수율 ×1.55',
    '천체 매장량 1단위 소모당 실제 회수 수율 ×1.95',
    '천체 매장량 1단위 소모당 실제 회수 수율 ×2.45',
    '천체 매장량 1단위 소모당 실제 회수 수율 ×3.00 (유한 천체 총 수확량 3배)',
  ],
  'orbital-sync': [
    '기초 3종 원료 자율 수급 배율 ×1.80',
    '기초 3종 원료 자율 수급 배율 ×3.25',
    '기초 3종 원료 자율 수급 배율 ×5.85',
    '기초 3종 원료 자율 수급 배율 ×10.50',
    '기초 3종 원료 자율 수급 배율 ×19.00',
  ],
  'gravity-control': [
    '고중력 천체 정박 감쇠 완화 (수율 0.62×)',
    '고중력 천체 정박 내성 확보 (수율 1.18×)',
    '고중력 중성자별·마그네타 정박 수율 ×2.20',
    '블랙홀·스타른 외곽 고중력 정박 수율 ×4.10',
    '고중력 정박 수율 ×7.60 · 특이천체 스타른 정박 시 중력 껍질 파쇄 권한 해금!',
  ],
  'metric-control': [
    '위상 공명기·다린 산출 ×2.0 · 우주 상수 조율 상한 +2Lv 확장',
    '위상 공명기·다린 산출 ×4.0 · 우주 상수 조율 상한 +4Lv 확장',
    '위상 공명기·다린 산출 ×8.0 · 우주 상수 조율 상한 +6Lv 확장',
    '위상 공명기·다린 산출 ×16.0 · 우주 상수 조율 상한 +8Lv 확장',
    '위상 공명기·다린 산출 ×32.0 · 상수 조율 5단계와 함께 무한 상수 증축 개방',
  ],
  'constant-tuning': [
    '7대 물리 상수 1:1 조율 개방 (기본 상한 확장)',
    '7대 물리 상수 조율 상한 추가 확장',
    '다린 진공 매질 공명 공정 연계 및 상수 상한 확장',
    '고차 물리 상수 조율 상한 확장',
    '계량력 5단계와 함께 7대 물리 상수 무한 증축 영구 해금!',
  ],
};

const CROSS_TREE_GATES: Readonly<Record<string, readonly TechRequirement[]>> = {
  // 채굴 (6)
  'mining-capture:3': [
    { kind: 'technology', treeId: 'long-range-observation', stage: 1, level: 1, label: '관측 1단계' },
  ],
  'mining-capture:4': [
    { kind: 'technology', treeId: 'long-range-observation', stage: 2, level: 1, label: '관측 2단계' },
  ],
  'mining-capture:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'mining-capture:6': [
    { kind: 'technology', treeId: 'long-range-observation', stage: 4, level: 1, label: '관측 4단계' },
    { kind: 'technology', treeId: 'gravity-control', stage: 3, level: 1, label: '중력 제어 3단계' },
  ],

  // 정제·가속 (6)
  'refining-materials:2': [
    { kind: 'technology', treeId: 'mining-capture', stage: 2, level: 1, label: '채굴 2단계' },
  ],
  'refining-materials:3': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 4, level: 1, label: '선체 4단계 (항해기 Lv.1)' },
  ],
  'refining-materials:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 5, level: 1, label: '선체 5단계 (항해기 Lv.2)' },
  ],
  'refining-materials:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계 (방주기 Lv.1)' },
  ],
  'refining-materials:6': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계 (조율기 Lv.1)' },
  ],

  // 선체 (12)
  'megastructure-grid:2': [
    { kind: 'technology', treeId: 'mining-capture', stage: 2, level: 1, label: '채굴 2단계' },
  ],
  'megastructure-grid:3': [
    { kind: 'technology', treeId: 'refining-materials', stage: 2, level: 1, label: '정제 2단계' },
  ],
  'megastructure-grid:4': [
    { kind: 'technology', treeId: 'propulsion-navigation', stage: 1, level: 1, label: '추진 1단계' },
    { kind: 'technology', treeId: 'long-range-observation', stage: 1, level: 1, label: '관측 1단계' },
    { kind: 'technology', treeId: 'power-transmission', stage: 1, level: 1, label: '발전 1단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 1, level: 1, label: '격납 1단계' },
  ],
  'megastructure-grid:5': [
    { kind: 'technology', treeId: 'propulsion-navigation', stage: 2, level: 1, label: '추진 2단계' },
    { kind: 'technology', treeId: 'long-range-observation', stage: 2, level: 1, label: '관측 2단계' },
    { kind: 'technology', treeId: 'power-transmission', stage: 2, level: 1, label: '발전 2단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 2, level: 1, label: '격납 2단계' },
  ],
  'megastructure-grid:6': [
    { kind: 'technology', treeId: 'propulsion-navigation', stage: 3, level: 1, label: '추진 3단계' },
    { kind: 'technology', treeId: 'long-range-observation', stage: 3, level: 1, label: '관측 3단계' },
    { kind: 'technology', treeId: 'power-transmission', stage: 3, level: 1, label: '발전 3단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 3, level: 1, label: '격납 3단계' },
  ],
  'megastructure-grid:7': [
    { kind: 'technology', treeId: 'drones-exploration', stage: 1, level: 1, label: '드론 1단계' },
    { kind: 'technology', treeId: 'gravity-control', stage: 1, level: 1, label: '중력 제어 1단계' },
  ],
  'megastructure-grid:8': [
    { kind: 'technology', treeId: 'thermodynamics', stage: 2, level: 1, label: '열역학 2단계' },
    { kind: 'technology', treeId: 'core-extraction', stage: 2, level: 1, label: '심부 추출 2단계' },
    { kind: 'technology', treeId: 'drones-exploration', stage: 2, level: 1, label: '드론 2단계' },
    { kind: 'technology', treeId: 'orbital-sync', stage: 2, level: 1, label: '궤도 동기화 2단계' },
    { kind: 'technology', treeId: 'gravity-control', stage: 2, level: 1, label: '중력 제어 2단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 4, level: 1, label: '격납 4단계' },
  ],
  'megastructure-grid:9': [
    { kind: 'technology', treeId: 'thermodynamics', stage: 3, level: 1, label: '열역학 3단계' },
    { kind: 'technology', treeId: 'core-extraction', stage: 3, level: 1, label: '심부 추출 3단계' },
    { kind: 'technology', treeId: 'drones-exploration', stage: 3, level: 1, label: '드론 3단계' },
    { kind: 'technology', treeId: 'orbital-sync', stage: 3, level: 1, label: '궤도 동기화 3단계' },
    { kind: 'technology', treeId: 'gravity-control', stage: 4, level: 1, label: '중력 제어 4단계' },
    { kind: 'technology', treeId: 'long-range-observation', stage: 5, level: 1, label: '관측 5단계' },
  ],
  'megastructure-grid:10': [
    { kind: 'technology', treeId: 'metric-control', stage: 1, level: 1, label: '계량력 1단계' },
    { kind: 'technology', treeId: 'constant-tuning', stage: 1, level: 1, label: '상수 조율 1단계' },
  ],
  'megastructure-grid:11': [
    { kind: 'technology', treeId: 'metric-control', stage: 3, level: 1, label: '계량력 3단계' },
    { kind: 'technology', treeId: 'constant-tuning', stage: 2, level: 1, label: '상수 조율 2단계' },
    { kind: 'technology', treeId: 'matter-storage', stage: 5, level: 1, label: '격납 5단계' },
  ],
  'megastructure-grid:12': [
    { kind: 'technology', treeId: 'metric-control', stage: 4, level: 1, label: '계량력 4단계' },
    { kind: 'technology', treeId: 'constant-tuning', stage: 4, level: 1, label: '상수 조율 4단계' },
  ],

  // 추진 (5)
  'propulsion-navigation:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 4, level: 1, label: '선체 4단계' },
  ],
  'propulsion-navigation:3': [
    { kind: 'technology', treeId: 'refining-materials', stage: 3, level: 1, label: '정제 3단계' },
  ],
  'propulsion-navigation:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'propulsion-navigation:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 관측 (5)
  'long-range-observation:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 4, level: 1, label: '선체 4단계' },
  ],
  'long-range-observation:3': [
    { kind: 'technology', treeId: 'refining-materials', stage: 3, level: 1, label: '정제 3단계' },
  ],
  'long-range-observation:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'long-range-observation:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 8, level: 1, label: '선체 8단계' },
  ],

  // 발전 (5)
  'power-transmission:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 4, level: 1, label: '선체 4단계' },
  ],
  'power-transmission:3': [
    { kind: 'technology', treeId: 'refining-materials', stage: 3, level: 1, label: '정제 3단계' },
  ],
  'power-transmission:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'power-transmission:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 격납 (5)
  'matter-storage:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 4, level: 1, label: '선체 4단계' },
  ],
  'matter-storage:3': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 5, level: 1, label: '선체 5단계' },
  ],
  'matter-storage:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'matter-storage:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 드론 (5)
  'drones-exploration:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'drones-exploration:3': [
    { kind: 'technology', treeId: 'refining-materials', stage: 5, level: 1, label: '정제 5단계' },
  ],
  'drones-exploration:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 8, level: 1, label: '선체 8단계' },
  ],
  'drones-exploration:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 열역학 (5)
  'thermodynamics:1': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'thermodynamics:2': [
    { kind: 'technology', treeId: 'refining-materials', stage: 5, level: 1, label: '정제 5단계' },
  ],
  'thermodynamics:3': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 8, level: 1, label: '선체 8단계' },
  ],
  'thermodynamics:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 9, level: 1, label: '선체 9단계' },
  ],
  'thermodynamics:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 심부 추출 (5)
  'core-extraction:1': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'core-extraction:2': [
    { kind: 'technology', treeId: 'mining-capture', stage: 5, level: 1, label: '채굴 5단계' },
  ],
  'core-extraction:3': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 8, level: 1, label: '선체 8단계' },
  ],
  'core-extraction:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 9, level: 1, label: '선체 9단계' },
  ],
  'core-extraction:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 궤도 동기화 (5)
  'orbital-sync:1': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'orbital-sync:2': [
    { kind: 'technology', treeId: 'drones-exploration', stage: 2, level: 1, label: '드론 2단계' },
  ],
  'orbital-sync:3': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 8, level: 1, label: '선체 8단계' },
  ],
  'orbital-sync:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 9, level: 1, label: '선체 9단계' },
  ],
  'orbital-sync:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],

  // 중력 제어 (5)
  'gravity-control:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 7, level: 1, label: '선체 7단계' },
  ],
  'gravity-control:3': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 8, level: 1, label: '선체 8단계' },
  ],
  'gravity-control:4': [
    { kind: 'technology', treeId: 'long-range-observation', stage: 4, level: 1, label: '관측 4단계' },
  ],
  'gravity-control:5': [
    { kind: 'technology', treeId: 'long-range-observation', stage: 5, level: 1, label: '관측 5단계' },
    { kind: 'technology', treeId: 'megastructure-grid', stage: 9, level: 1, label: '선체 9단계' },
  ],

  // 계량력 제어 (5)
  'metric-control:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],
  'metric-control:3': [
    { kind: 'technology', treeId: 'refining-materials', stage: 6, level: 1, label: '정제 6단계' },
  ],
  'metric-control:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 11, level: 1, label: '선체 11단계' },
  ],
  'metric-control:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 12, level: 1, label: '선체 12단계' },
  ],

  // 우주 상수 조율 (5)
  'constant-tuning:2': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 10, level: 1, label: '선체 10단계' },
  ],
  'constant-tuning:3': [
    { kind: 'technology', treeId: 'metric-control', stage: 2, level: 1, label: '계량력 2단계' },
  ],
  'constant-tuning:4': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 11, level: 1, label: '선체 11단계' },
  ],
  'constant-tuning:5': [
    { kind: 'technology', treeId: 'megastructure-grid', stage: 12, level: 1, label: '선체 12단계' },
    { kind: 'technology', treeId: 'metric-control', stage: 5, level: 1, label: '계량력 5단계' },
  ],
};

/**
 * 단계별 자원 티어 치환 (Stage 1 기초 원광 → Stage 2 1층 정제소 → Stage 3 가속기 링 → Stage 4 응집기 → Stage 5 위상 공명기)
 * 및 자기참조 비용 제거 + 4시간(14,400초) 완주 곡선 캘리브레이션
 */
const NODE_BASE_COSTS: Readonly<Record<string, Readonly<Partial<Record<ResourceId, number>>>>> = {
  // 채굴 (6) — Stage 1~2 기초 원광 위주
  'mining-capture:1': { 'structural-ore': 65, 'interstellar-hydrogen': 80 },
  'mining-capture:2': { 'structural-ore': 190, 'silicate-rare-earth': 110 },
  'mining-capture:3': { structuralAlloy: 950, superconductor: 620, 'nebula-plasma': 850 },
  'mining-capture:4': { metamaterial: 3_600, antimatter: 1_900, 'nebula-plasma': 6_200 },
  'mining-capture:5': { photonicCore: 32_000, metamaterial: 48_000, 'degenerate-nuclei': 42_000 },
  'mining-capture:6': { degenerateComposite: 310_000, photonicCore: 420_000, 'metric-residue': 380_000 },

  // 정제 (6) — 자기참조 제거: 초기~중기 가공 속도 업그레이드는 기초 원료 위주
  'refining-materials:1': { 'structural-ore': 75, 'interstellar-hydrogen': 95 },
  'refining-materials:2': { 'silicate-rare-earth': 260, 'interstellar-hydrogen': 340, 'structural-ore': 280 },
  'refining-materials:3': { 'nebula-plasma': 1_200, 'silicate-rare-earth': 1_600, superconductor: 420 },
  'refining-materials:4': { 'nebula-plasma': 5_800, metamaterial: 2_600, antimatter: 1_400 },
  'refining-materials:5': { 'degenerate-nuclei': 36_000, photonicCore: 24_000, metamaterial: 38_000 },
  'refining-materials:6': { 'metric-residue': 4_200_000, degenerateComposite: 2_400_000, darin: 1_800_000 },

  // 선체 (12) — 4시간(14,400초) 시대 관문 기준선
  'megastructure-grid:1': { 'structural-ore': 90, 'interstellar-hydrogen': 110 },
  'megastructure-grid:2': { 'structural-ore': 420, 'interstellar-hydrogen': 480, structuralAlloy: 135 },
  'megastructure-grid:3': { structuralAlloy: 480, enrichedFuel: 360, superconductor: 240 },
  'megastructure-grid:4': { structuralAlloy: 980, enrichedFuel: 760, superconductor: 560 },
  'megastructure-grid:5': { metamaterial: 3_800, antimatter: 2_100, superconductor: 4_600 },
  'megastructure-grid:6': { photonicCore: 11_500, metamaterial: 16_500, antimatter: 8_800 },
  'megastructure-grid:7': { photonicCore: 28_000, metamaterial: 38_000, antimatter: 21_000 },
  'megastructure-grid:8': { degenerateComposite: 185_000, photonicCore: 260_000, antimatter: 170_000 },
  'megastructure-grid:9': { degenerateComposite: 980_000, exoticParticles: 860_000, photonicCore: 1_250_000 },
  'megastructure-grid:10': { degenerateComposite: 3_600_000, exoticParticles: 3_900_000, darin: 1_650_000 },
  'megastructure-grid:11': { phaseCrystal: 24_000_000, exoticParticles: 28_000_000, darin: 32_000_000 },
  'megastructure-grid:12': { phaseCrystal: 185_000_000, darin: 260_000_000, degenerateComposite: 120_000_000 },

  // 추진 (5): Stage 1 원광 → Stage 2 1층 정제 → Stage 3 가속기 → Stage 4 응집기 → Stage 5 위상 공명기
  'propulsion-navigation:1': { 'interstellar-hydrogen': 620, 'structural-ore': 540 },
  'propulsion-navigation:2': { enrichedFuel: 2_400, structuralAlloy: 2_800, superconductor: 1_800 },
  'propulsion-navigation:3': { metamaterial: 9_600, antimatter: 5_400 },
  'propulsion-navigation:4': { photonicCore: 68_000, degenerateComposite: 46_000 },
  'propulsion-navigation:5': { phaseCrystal: 9_500_000, darin: 12_500_000 },

  // 관측 (5): Stage 1 원광 → Stage 2 1층 정제 → Stage 3 가속기 → Stage 4 응집기 → Stage 5 후기 응집/특이입자(스타른 탐색 관문)
  'long-range-observation:1': { 'silicate-rare-earth': 520, 'structural-ore': 560 },
  'long-range-observation:2': { superconductor: 2_200, structuralAlloy: 2_600 },
  'long-range-observation:3': { metamaterial: 10_200, antimatter: 5_200 },
  'long-range-observation:4': { photonicCore: 78_000, degenerateComposite: 52_000 },
  'long-range-observation:5': { photonicCore: 480_000, degenerateComposite: 360_000 },

  // 발전 (5): Stage 1 원광 → Stage 2 1층 정제 → Stage 3 가속기 → Stage 4 응집기 → Stage 5 위상 공명기
  'power-transmission:1': { 'interstellar-hydrogen': 660, 'silicate-rare-earth': 480 },
  'power-transmission:2': { enrichedFuel: 2_600, superconductor: 2_100 },
  'power-transmission:3': { antimatter: 5_800, metamaterial: 9_800 },
  'power-transmission:4': { degenerateComposite: 54_000, photonicCore: 72_000 },
  'power-transmission:5': { phaseCrystal: 10_500_000, darin: 14_000_000 },

  // 격납 (5): Stage 1 원광 → Stage 2 1층 정제 → Stage 3 가속기 → Stage 4 응집기 → Stage 5 위상 공명기
  'matter-storage:1': { 'structural-ore': 640, 'silicate-rare-earth': 460 },
  'matter-storage:2': { structuralAlloy: 2_900, superconductor: 2_000 },
  'matter-storage:3': { metamaterial: 8_400, antimatter: 4_200 },
  'matter-storage:4': { degenerateComposite: 48_000, photonicCore: 64_000 },
  'matter-storage:5': { phaseCrystal: 8_200_000, darin: 10_800_000 },

  // 드론 (5 — 방주기)
  'drones-exploration:1': { 'nebula-plasma': 9_500, 'silicate-rare-earth': 11_000 },
  'drones-exploration:2': { structuralAlloy: 46_000, superconductor: 38_000 },
  'drones-exploration:3': { metamaterial: 135_000, antimatter: 82_000 },
  'drones-exploration:4': { photonicCore: 460_000, degenerateComposite: 340_000 },
  'drones-exploration:5': { phaseCrystal: 12_000_000, darin: 15_000_000 },

  // 열역학 (5 — 방주기)
  'thermodynamics:1': { 'nebula-plasma': 14_000, 'interstellar-hydrogen': 18_000 },
  'thermodynamics:2': { superconductor: 52_000, enrichedFuel: 58_000 },
  'thermodynamics:3': { metamaterial: 165_000, antimatter: 105_000 },
  'thermodynamics:4': { degenerateComposite: 780_000, photonicCore: 960_000 },
  'thermodynamics:5': { phaseCrystal: 14_500_000, darin: 18_000_000 },

  // 심부 추출 (5 — 방주기)
  'core-extraction:1': { 'structural-ore': 18_000, 'silicate-rare-earth': 15_000 },
  'core-extraction:2': { structuralAlloy: 58_000, superconductor: 46_000 },
  'core-extraction:3': { metamaterial: 175_000, exoticParticles: 95_000 },
  'core-extraction:4': { degenerateComposite: 840_000, photonicCore: 920_000 },
  'core-extraction:5': { phaseCrystal: 15_500_000, darin: 19_500_000 },

  // 궤도 동기화 (5 — 방주기)
  'orbital-sync:1': { 'silicate-rare-earth': 16_000, 'nebula-plasma': 14_000 },
  'orbital-sync:2': { superconductor: 54_000, structuralAlloy: 62_000 },
  'orbital-sync:3': { metamaterial: 180_000, antimatter: 115_000 },
  'orbital-sync:4': { photonicCore: 1_050_000, degenerateComposite: 820_000 },
  'orbital-sync:5': { phaseCrystal: 16_500_000, darin: 21_000_000 },

  // 중력 제어 (5 — 방주기 · 5단계 스타른 파쇄 관문)
  'gravity-control:1': { 'nebula-plasma': 10_500, 'structural-ore': 12_500 },
  'gravity-control:2': { superconductor: 48_000, enrichedFuel: 52_000 },
  'gravity-control:3': { metamaterial: 190_000, antimatter: 125_000 },
  'gravity-control:4': { degenerateComposite: 420_000, photonicCore: 540_000 },
  'gravity-control:5': { degenerateComposite: 1_850_000, exoticParticles: 1_950_000 },

  // 계량력 제어 (5 — 조율기)
  'metric-control:1': { 'metric-residue': 2_600_000, darin: 850_000 },
  'metric-control:2': { structuralAlloy: 14_000_000, superconductor: 11_000_000, darin: 4_800_000 },
  'metric-control:3': { exoticParticles: 18_000_000, antimatter: 14_000_000, phaseCrystal: 9_500_000 },
  'metric-control:4': { degenerateComposite: 78_000_000, photonicCore: 95_000_000, phaseCrystal: 68_000_000 },
  'metric-control:5': { phaseCrystal: 420_000_000, darin: 580_000_000 },

  // 우주 상수 조율 (5 — 조율기)
  'constant-tuning:1': { 'metric-residue': 2_900_000, darin: 980_000 },
  'constant-tuning:2': { superconductor: 12_500_000, enrichedFuel: 15_000_000, darin: 5_400_000 },
  'constant-tuning:3': { exoticParticles: 22_000_000, metamaterial: 26_000_000, phaseCrystal: 12_000_000 },
  'constant-tuning:4': { degenerateComposite: 92_000_000, photonicCore: 110_000_000, phaseCrystal: 82_000_000 },
  'constant-tuning:5': { phaseCrystal: 560_000_000, darin: 780_000_000 },
};

export const getTreeMeta = (treeId: TechTreeId): TechTreeMeta =>
  TREE_META_MAP.get(treeId) ?? TECH_TREES[0];

export const getTreeStages = (treeId: TechTreeId): readonly TechStage[] => {
  const maxStage = getTreeMeta(treeId).maxStage;
  const stages: TechStage[] = [];
  for (let s = 1; s <= maxStage; s += 1) {
    stages.push(s as TechStage);
  }
  return stages;
};

export const TECH_NODES: readonly TechNodeDefinition[] = TECH_TREE_IDS.flatMap((treeId) => {
  const names = STAGE_NAMES[treeId];
  const effects = STAGE_EFFECTS[treeId];
  return getTreeStages(treeId).map((stage) => {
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
      name: names[stage - 1] ?? `${treeId} ${stage}단계`,
      effectSummary: effects[stage - 1] ?? '',
      baseCosts: NODE_BASE_COSTS[id] ?? { 'structural-ore': 50 },
      costGrowth: treeId === 'megastructure-grid' && stage === 12 ? 1.2 : 1.18 + stage * 0.015,
      powerDemandMW: Math.round(4 * Math.pow(1.9, stage - 1)),
      requirements: [...prevStageReq, ...crossReqs],
    };
  });
});

export const getTechLevel = (state: GameState, treeId: TechTreeId, stage: TechStage): number =>
  state.techLevels[makeTechNodeKey(treeId, stage)] ?? 0;

export const getTreeTotalLevels = (state: GameState, treeId: TechTreeId): number => {
  const maxStage = getTreeMeta(treeId).maxStage;
  let sum = 0;
  for (let s = 1; s <= maxStage; s += 1) {
    sum += getTechLevel(state, treeId, s as TechStage);
  }
  return sum;
};

export const getHighestStageInTree = (state: GameState, treeId: TechTreeId): number => {
  const maxStage = getTreeMeta(treeId).maxStage;
  let highest = 0;
  for (let s = 1; s <= maxStage; s += 1) {
    if (getTechLevel(state, treeId, s as TechStage) >= 1) highest = s;
  }
  return highest;
};

// ---------------------------------------------------------------------------
// 직교화 전용 트리 효과 계산기 (중복 스탯 0%)
// ---------------------------------------------------------------------------

const THERMODYNAMICS_MAX_THROTTLE: readonly number[] = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5];
const EXTRACTION_YIELD_MULTIPLIERS: readonly number[] = [1, 1.25, 1.55, 1.95, 2.45, 3.0];
const AUTONOMOUS_HARVEST_MULTIPLIERS: readonly number[] = [1, 1.8, 3.25, 5.85, 10.5, 19.0];
const STORAGE_STAGE_MULTIPLIERS: readonly number[] = [1, 10, 65, 420, 2_800, 750_000];

const pickByHighestStage = (
  state: GameState,
  treeId: TechTreeId,
  table: readonly number[],
): number => table[Math.min(getHighestStageInTree(state, treeId), table.length - 1)] ?? table[0];

/** 열역학 전담 1: 정제 스로틀 최대치 (1.0 ~ 1.5) */
export const getMaxThrottle = (state: GameState): number =>
  pickByHighestStage(state, 'thermodynamics', THERMODYNAMICS_MAX_THROTTLE);

/** 열역학 전담 2: 100% 초과 오버클럭 구간 전력 부하 계수 완화 */
export const getOverclockPowerFactor = (state: GameState): number => {
  const stage = Math.min(getHighestStageInTree(state, 'thermodynamics'), 5);
  if (stage <= 0) return 1.6;
  const extra = Math.max(0, getTreeTotalLevels(state, 'thermodynamics') - stage);
  return Math.max(1.02, 1.6 - stage * 0.1 - extra * 0.015);
};

/** 심부 추출 전담: 천체 매장량 1단위 차감당 실제 획득 자원 회수 수율 (1.25x ~ 3.0x+) */
export const getExtractionYieldMultiplier = (state: GameState): number => {
  const stage = getHighestStageInTree(state, 'core-extraction');
  const base = pickByHighestStage(state, 'core-extraction', EXTRACTION_YIELD_MULTIPLIERS);
  if (stage <= 0) return 1;
  const extra = Math.max(0, getTreeTotalLevels(state, 'core-extraction') - stage);
  return base * (1 + extra * 0.05);
};

/** 궤도 동기화 전담: 기초 3종 자율 수급 배율 */
export const getAutonomousHarvestMultiplier = (state: GameState): number => {
  const stage = getHighestStageInTree(state, 'orbital-sync');
  const base = pickByHighestStage(state, 'orbital-sync', AUTONOMOUS_HARVEST_MULTIPLIERS);
  if (stage <= 0) return 1;
  const extra = Math.max(0, getTreeTotalLevels(state, 'orbital-sync') - stage);
  return base * (1 + extra * 0.1);
};

/** 격납(matter-storage) 단독 전담: 최대 저장 용량 배율 */
export const getStorageCapacityMultiplier = (state: GameState): number => {
  const stage = getHighestStageInTree(state, 'matter-storage');
  const base = STORAGE_STAGE_MULTIPLIERS[Math.min(stage, 5)] ?? 1;
  if (stage <= 0) return 1;
  const extra = Math.max(0, getTreeTotalLevels(state, 'matter-storage') - stage);
  const stage5Extra = Math.max(0, getTechLevel(state, 'matter-storage', 5) - 1);
  return base * (1 + extra * 0.35) * Math.pow(1.45, stage5Extra);
};

/** 발전(power-transmission) 전담 2: 전력 초과 시 감속 지수 완화 (1.0 → 0.55) */
export const getPowerSlowdownExponent = (state: GameState): number => {
  const stage = getHighestStageInTree(state, 'power-transmission');
  return Math.max(0.55, 1.0 - stage * 0.09);
};

export const getEpochTrees = (epochId: TechEpochId): readonly TechTreeMeta[] => {
  const epoch = EPOCH_MAP.get(epochId) ?? TECH_EPOCHS[0];
  return epoch.treeIds
    .map((id) => TREE_META_MAP.get(id))
    .filter((meta): meta is TechTreeMeta => meta !== undefined);
};

export const getTreeEpoch = (treeId: TechTreeId): TechEpochDefinition => {
  const meta = TREE_META_MAP.get(treeId);
  return (meta ? EPOCH_MAP.get(meta.epochId) : undefined) ?? TECH_EPOCHS[0];
};

export const getEpochUnlockLabel = (epochId: TechEpochId): string =>
  (EPOCH_MAP.get(epochId) ?? TECH_EPOCHS[0]).unlockLabel;

export const checkRequirementMet = (state: GameState, req: TechRequirement): boolean => {
  if (req.kind === 'technology') {
    return getTechLevel(state, req.treeId, req.stage) >= req.level;
  }
  return state.starn.shellBroken;
};

export const isEpochUnlocked = (state: GameState, epochId: TechEpochId): boolean => {
  const epoch = EPOCH_MAP.get(epochId);
  if (!epoch) return false;
  return epoch.requirements.every((req) => checkRequirementMet(state, req));
};

export const getTechUpgradeCosts = (
  node: TechNodeDefinition,
  currentLevel: number,
  _state?: GameState,
): Partial<Record<ResourceId, Decimal>> => {
  const multiplier = Decimal.pow(node.costGrowth, currentLevel);
  const result: Partial<Record<ResourceId, Decimal>> = {};
  for (const [resId, base] of Object.entries(node.baseCosts)) {
    result[resId as ResourceId] = new Decimal(base).mul(multiplier).ceil().max(1);
  }
  return result;
};

export const isTechNodeUnlocked = (state: GameState, node: TechNodeDefinition): boolean => {
  const epoch = getTreeEpoch(node.treeId);
  if (!isEpochUnlocked(state, epoch.id)) return false;
  if ((state.techLevels[node.id] ?? 0) >= 1) return true;
  return node.requirements.every((req) => checkRequirementMet(state, req));
};

export const canUpgradeTechNode = (state: GameState, node: TechNodeDefinition): boolean => {
  if (!isTechNodeUnlocked(state, node)) return false;
  const currentLevel = state.techLevels[node.id] ?? 0;
  const costs = getTechUpgradeCosts(node, currentLevel, state);
  for (const [resId, amount] of Object.entries(costs)) {
    if (state.resources[resId as ResourceId].lt(amount)) return false;
  }
  return true;
};

export const upgradeTechNode = (state: GameState, nodeId: string): boolean => {
  const node = TECH_NODES.find((item) => item.id === nodeId);
  if (!node || !canUpgradeTechNode(state, node)) return false;
  const currentLevel = state.techLevels[node.id] ?? 0;
  const costs = getTechUpgradeCosts(node, currentLevel, state);
  for (const [resId, amount] of Object.entries(costs)) {
    const id = resId as ResourceId;
    state.resources[id] = state.resources[id].minus(amount);
  }
  const nextLevel = currentLevel + 1;
  state.techLevels[node.id] = nextLevel;

  if (node.treeId === 'megastructure-grid') {
    state.hullTier = getCurrentHullTier(state);
    state.autoExpansionTier = getAutoExpansionTier(
      state.techLevels[makeTechNodeKey('megastructure-grid', state.hullTier)] ?? 1,
      state.hullTier,
    );
    const spec = getHullStageSpec(node.stage);

    if (node.stage === 8 && currentLevel === 0 && !state.seedsRestored) {
      state.seedsRestored = true;
      state.lastEventMessage =
        '[대륙 방주 완성] 계단식 인공 행성 지각과 생태 환경이 안정화되었습니다.';
    } else if (node.stage === 12) {
      const prevTier = getAutoExpansionTier(currentLevel, 12);
      const nextTier = getAutoExpansionTier(nextLevel, 12);
      if (currentLevel === 0) {
        state.lastEventMessage =
          '[최종 선체 진화] 백색 지평선 공명체 (White Horizon) 완성! 무한 선체 강화 및 전방위 시공간 계량 지평선이 개방됩니다.';
      } else if (nextTier > prevTier) {
        state.lastEventMessage = `[무한 선체 자동 증축] 백색 지평선 Lv.${nextLevel} 도달 — 계량 지평선 증축 단계 ${nextTier} 달성 (+25%)`;
      }
    } else if (node.stage <= 11) {
      const hitMilestone = spec.autoMilestones.find((m) => m.level === nextLevel);
      if (hitMilestone) {
        state.lastEventMessage = `[자동 증축] ${spec.name} Lv.${nextLevel} 도달 — ${hitMilestone.name} 자동 증축 (+${hitMilestone.bonusPercent}%)`;
      } else if (currentLevel === 0 && spec.epochEffect) {
        state.lastEventMessage = `[선체 진화] ${spec.name} 완성 — ${spec.epochEffect}`;
      }
    }
  } else if (node.id === 'gravity-control:5' && currentLevel === 0) {
    state.lastEventMessage =
      '[중력자-반중력자 쌍소멸 투사기 완성] 레이더에서 특이천체 스타른에 정박하면 현장 껍질 파쇄(반물질 50)를 실행할 수 있습니다.';
  } else if (node.id === 'metric-control:1' && currentLevel === 0) {
    state.lastEventMessage =
      '[제5의 기본 상호작용: 계량력 개방] 시공간 격자 자체의 거리·밀도·상수 결합을 제어하기 시작했습니다.';
  } else if (node.id === 'constant-tuning:5' && currentLevel === 0) {
    state.lastEventMessage =
      '[✦ 7대 우주상수 무한 증축 해금] 우주 상수 조율 콘솔에서 다린과 위상 결정으로 물리 상수를 무한히 증폭할 수 있습니다!';
  }

  return true;
};
