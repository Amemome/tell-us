import Decimal from 'break_eternity.js';
import { getBridgeMultipliers } from './bridge';
import type { ExplorationZoneId, GameState, ResourceId, TechStage } from './state';
import { getStructureCount } from './structures';
import { getTechLevel } from './techTree';

export type ExplorationZoneDefinition = {
  id: ExplorationZoneId;
  name: string;
  description: string;
  requiredObservationStage: TechStage;
  requiresStarnBreak?: boolean;
  rateMultipliers: Partial<Record<ResourceId, number>>;
};

export const EXPLORATION_ZONES: readonly ExplorationZoneDefinition[] = [
  {
    id: 'interstellar-void',
    name: '성간 공허',
    description: '태양계 외곽의 고요한 성간 공간. 기초 수소와 성간 잔해를 안정적으로 수집합니다.',
    requiredObservationStage: 1,
    rateMultipliers: { hydrogen: 1, interstellarDebris: 1 },
  },
  {
    id: 'nebula-gas',
    name: '성운 가스 지대',
    description: '짙은 성운 구름 속 구역. 수소 포집량이 2.4배로 급증합니다.',
    requiredObservationStage: 2,
    rateMultipliers: { hydrogen: 2.4, volatileIce: 1.5 },
  },
  {
    id: 'debris-belt',
    name: '고대 잔해 벨트',
    description: '원시 행성계 형성기의 암석·금속 파편대. 성간 잔해와 희귀 광석이 풍부합니다.',
    requiredObservationStage: 3,
    rateMultipliers: { interstellarDebris: 2.2, rareOre: 2.5 },
  },
  {
    id: 'gravity-anomaly',
    name: '중력 이상 지대',
    description: '파동 중첩의 흔적이 감지되는 왜곡 공간. 휘발성 얼음과 특이 신호가 관측됩니다.',
    requiredObservationStage: 5,
    rateMultipliers: { volatileIce: 2.6, alienHardDrive: 2.0 },
  },
  {
    id: 'starn-outskirts',
    name: '특이천체 스타른 외곽',
    description: '강력한 중력 껍질 바깥쪽. 상위 차원에서 새어 나온 미량의 다린이 포착됩니다.',
    requiredObservationStage: 7,
    rateMultipliers: { darin: 1.0, exoticParticles: 0.4 },
  },
  {
    id: 'starn-interior',
    name: '스타른 백색 내부 공간',
    description: '중력면 상쇄로 열린 고요한 순백의 공간. 고순도 다린과 특이입자를 대량 채취합니다.',
    requiredObservationStage: 8,
    requiresStarnBreak: true,
    rateMultipliers: { darin: 12.0, degenerateMatter: 2.0, exoticParticles: 2.5 },
  },
];

export type BeaconSite = {
  id: string;
  name: string;
  zoneId: ExplorationZoneId;
  requiredScanProgress: number;
  survivorCountLabel: string;
  rewardSummary: string;
  rewards: Partial<Record<ResourceId, number>>;
};

export const BEACON_SITES: readonly BeaconSite[] = [
  {
    id: 'beacon-alpha-01',
    name: '동면 사출 캡슐 군집 #01 (알파 항로)',
    zoneId: 'interstellar-void',
    requiredScanProgress: 35,
    survivorCountLabel: '동면 인류 12,400명 회수',
    rewardSummary: '성간 잔해 +120, 문화 데이터 +15',
    rewards: { interstellarDebris: 120, cultureData: 15 },
  },
  {
    id: 'beacon-nebula-02',
    name: '동면 사출 캡슐 군집 #02 (성운 표류선)',
    zoneId: 'nebula-gas',
    requiredScanProgress: 75,
    survivorCountLabel: '동면 인류 48,000명 회수',
    rewardSummary: '수소 +300, 희귀 광석 +60, 외계 하드디스크 +1',
    rewards: { hydrogen: 300, rareOre: 60, alienHardDrive: 1 },
  },
  {
    id: 'beacon-debris-03',
    name: '동면 사출 캡슐 군집 #03 (고대 소행성 피난포드)',
    zoneId: 'debris-belt',
    requiredScanProgress: 130,
    survivorCountLabel: '동면 인류 185,000명 회수',
    rewardSummary: '초전도 소자 +30, 문화 데이터 +40',
    rewards: { superconductors: 30, cultureData: 40 },
  },
  {
    id: 'beacon-anomaly-04',
    name: '동면 사출 캡슐 군집 #04 (중력파 그림자 선단)',
    zoneId: 'gravity-anomaly',
    requiredScanProgress: 210,
    survivorCountLabel: '동면 인류 640,000명 회수',
    rewardSummary: '연산 코어 부품 +20, 외계 하드디스크 +2',
    rewards: { computeCoreParts: 20, alienHardDrive: 2 },
  },
];

const ENCOUNTER_TEMPLATES: readonly {
  title: string;
  action: string;
  rewardId: ResourceId;
  amount: number;
}[] = [
  {
    title: '장주기 얼음 혜성 조우',
    action: '견인 트랙터 빔으로 꼬리 휘발성 물질을 무사히 포집했습니다.',
    rewardId: 'volatileIce',
    amount: 35,
  },
  {
    title: '미세 소행성 군집 통과',
    action: '드론 편대가 전방 방어 배리어를 전개하고 금속 파편을 회수했습니다.',
    rewardId: 'interstellarDebris',
    amount: 55,
  },
  {
    title: '성간 플라즈마 폭풍 스침',
    action: '선체 선회 기동 후 외벽 집전기에서 보조 에너지를 충전했습니다.',
    rewardId: 'auxiliaryEnergy',
    amount: 40,
  },
  {
    title: '선대 문명 부유 데이터 파편 포착',
    action: '관측 망원경이 미세 신호를 추적해 결정 메모리 1기를 인양했습니다.',
    rewardId: 'alienHardDrive',
    amount: 1,
  },
];

export const isZoneUnlocked = (state: GameState, zone: ExplorationZoneDefinition): boolean => {
  if (zone.requiresStarnBreak && !state.starn.shellBroken) return false;
  return getTechLevel(state, 'deep-space-observation', zone.requiredObservationStage) >= 1;
};

export const setActiveExplorationZone = (state: GameState, zoneId: ExplorationZoneId): boolean => {
  const zone = EXPLORATION_ZONES.find((z) => z.id === zoneId);
  if (!zone || !isZoneUnlocked(state, zone)) return false;
  state.exploration.activeZoneId = zoneId;
  state.exploration.lastEventMessage = `항로 변경: [${zone.name}] 구역 관측 및 채취 개시.`;
  return true;
};

export const recoverBeacon = (state: GameState, beaconId: string): boolean => {
  if (state.exploration.recoveredBeaconIds.includes(beaconId)) return false;
  const beacon = BEACON_SITES.find((b) => b.id === beaconId);
  if (!beacon || state.exploration.scanProgress < beacon.requiredScanProgress) return false;

  state.exploration.recoveredBeaconIds.push(beacon.id);
  for (const [resId, amount] of Object.entries(beacon.rewards)) {
    const id = resId as ResourceId;
    state.resources[id] = state.resources[id].plus(amount);
  }
  state.exploration.lastEventMessage = `${beacon.name} 회수 완료 — ${beacon.survivorCountLabel}`;
  return true;
};

export const advanceExploration = (state: GameState, elapsedSeconds: number): void => {
  if (!state.progression.hasLaunched) return;

  const obsLevel =
    getTechLevel(state, 'deep-space-observation', 1) +
    getTechLevel(state, 'deep-space-observation', 2) * 2 +
    getTechLevel(state, 'deep-space-observation', 3) * 4;
  const labCount = getStructureCount(state, 'research-lab');
  const speedTuning = 1 + state.starn.tuningLevels['light-speed-limit'] * 0.25;
  const { scanMult } = getBridgeMultipliers(state);

  const scanRate = (0.4 + obsLevel * 0.25) * (1 + labCount * 0.25) * speedTuning * scanMult;
  const prevProgress = state.exploration.scanProgress;
  state.exploration.scanProgress += scanRate * elapsedSeconds;

  const prevMilestone = Math.floor(prevProgress / 45);
  const nextMilestone = Math.floor(state.exploration.scanProgress / 45);
  if (nextMilestone > prevMilestone) {
    const template =
      ENCOUNTER_TEMPLATES[state.exploration.encounterCount % ENCOUNTER_TEMPLATES.length];
    state.exploration.encounterCount += 1;
    state.resources[template.rewardId] = state.resources[template.rewardId].plus(
      new Decimal(template.amount),
    );
    state.exploration.lastEventMessage = `[조우] ${template.title}: ${template.action}`;
  }
};


