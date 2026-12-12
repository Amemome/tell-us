import { getBridgeMultipliers } from './bridge';
import type { GameState } from './state';
import {
  getCustomHullModuleCount,
  getHullStageMultiplier,
  getStructureCount,
} from './structures';
import { getTechLevel } from './techTree';

export type ArchiveSource = 'probe' | 'farewell-beacon';

export type ArchiveRecord = {
  id: string;
  source: ArchiveSource;
  title: string;
  requiredLanguageProgress: number;
  requiredHardDrives: number;
  summary: string;
  unlockBonusDescription: string;
};

export const ARCHIVE_RECORDS: readonly ArchiveRecord[] = [
  {
    id: 'probe-gen1-primer',
    source: 'probe',
    title: '1세대 탐사선: 우주 보편 언어 기초 도식',
    requiredLanguageProgress: 15,
    requiredHardDrives: 1,
    summary: '수소 원자의 초미세 구조 선스펙트럼(21cm)을 기준으로 수학·물리 기호를 대응시키는 자가 학습 체계.',
    unlockBonusDescription: '연산 해독 효율 +20%, 기초 기술 이해 가속',
  },
  {
    id: 'probe-gen1-drive',
    source: 'probe',
    title: '1세대 탐사선: 고밀도 핵융합 토치 설계도',
    requiredLanguageProgress: 35,
    requiredHardDrives: 1,
    summary: '항성 간 장거리 순항을 위해 헬륨-3 플라즈마를 자기 노즐로 집속하는 추진 이론 아카이브.',
    unlockBonusDescription: '① 추진·항법 4단계(헬륨-3 토치 엔진) 교차 해금 조건 충족',
  },
  {
    id: 'probe-gen2-matter',
    source: 'probe',
    title: '2세대 탐사선: 상온 초전도 격자 위상 기록',
    requiredLanguageProgress: 60,
    requiredHardDrives: 2,
    summary: '특수 결정 배열을 통해 상온에서 전기 저항을 0으로 유지하는 선대 문명의 중기 공학 로그.',
    unlockBonusDescription: '④ 정제·첨단 소재 4단계(상온 초전도체 양산) 교차 해금 조건 충족',
  },
  {
    id: 'farewell-beacon-1',
    source: 'farewell-beacon',
    title: '최후의 작별 비콘 (1차 파편): 상위 차원 도약의 흔적',
    requiredLanguageProgress: 85,
    requiredHardDrives: 3,
    summary: '"우리가 떠난 자리의 에너지 공백이 파동으로 남으리라. 어서 이 언어를 해독해 우리를 만나러 와 달라."',
    unlockBonusDescription: '② 심우주 관측 7단계(고밀도 중력파 관측소 — 스타른 포착) 해금 조건 충족',
  },
  {
    id: 'farewell-beacon-final',
    source: 'farewell-beacon',
    title: '최후의 작별 비콘 (완전판): 진리는 하나',
    requiredLanguageProgress: 100,
    requiredHardDrives: 5,
    summary: '스타른 내부의 매개체 다린을 통해 국소 물리 상수를 조율하고 새로운 우주 개척자로 거듭나는 초대장.',
    unlockBonusDescription: '문화 데이터 +200, 최상위 샌드박스 기록 달성',
  },
];

export const computeDecodingRatePerSecond = (state: GameState): number => {
  if (!state.progression.hasLaunched) return 0;
  const dataCenterCount = getStructureCount(state, 'data-center');
  const customCompute = getCustomHullModuleCount(state, 'compute');
  const hullMult = Math.sqrt(getHullStageMultiplier(state));
  const compLevel =
    getTechLevel(state, 'computing-archive', 1) * 0.5 +
    getTechLevel(state, 'computing-archive', 2) * 1.5 +
    getTechLevel(state, 'computing-archive', 3) * 3.0 +
    getTechLevel(state, 'computing-archive', 4) * 6.0;
  const timeTuning = 1 + state.starn.tuningLevels['time-density'] * 0.35;
  const { computeMult } = getBridgeMultipliers(state);

  const base = dataCenterCount > 0 ? 0.35 + dataCenterCount * 0.45 : 0.12;
  return (base + compLevel * 0.25) * (1 + customCompute * 0.25) * timeTuning * computeMult * hullMult;
};

export const advanceArchiveDecoding = (state: GameState, elapsedSeconds: number): void => {
  state.decodingRatePerSecond = computeDecodingRatePerSecond(state);
  if (state.decodingRatePerSecond <= 0) return;

  if (state.archive.languageProgress < 100) {
    state.archive.languageProgress = Math.min(
      100,
      state.archive.languageProgress + state.decodingRatePerSecond * 0.35 * elapsedSeconds,
    );
  }
};

export const canDecodeArchiveRecord = (state: GameState, recordId: string): boolean => {
  if (state.archive.decodedRecordIds.includes(recordId)) return false;
  const record = ARCHIVE_RECORDS.find((r) => r.id === recordId);
  if (!record) return false;
  return (
    state.archive.languageProgress >= record.requiredLanguageProgress &&
    state.resources.alienHardDrive.gte(record.requiredHardDrives)
  );
};

export const decodeArchiveRecord = (state: GameState, recordId: string): boolean => {
  if (!canDecodeArchiveRecord(state, recordId)) return false;
  const record = ARCHIVE_RECORDS.find((r) => r.id === recordId)!;
  state.resources.alienHardDrive = state.resources.alienHardDrive.minus(
    record.requiredHardDrives,
  );
  state.archive.decodedRecordIds.push(record.id);
  if (record.id === 'farewell-beacon-final') {
    state.resources.cultureData = state.resources.cultureData.plus(200);
  }
  return true;
};