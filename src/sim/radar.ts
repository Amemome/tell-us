import { getCosmicConstantBonuses, shouldShowStarnBreakAction } from './constants';
import { getHullStageMultiplier } from './hullSpecs';
import type {
  GameState,
  RadarNode,
  RadarNodeKind,
  ResourceId,
  TechStage,
} from './state';
import { getHighestStageInTree, getTechLevel, getTreeTotalLevels } from './techTree';

export const MIN_VISIBLE_SIZE_RATIO = 0.032;

export type RadarKindMeta = {
  kind: RadarNodeKind;
  label: string;
  color: string;
  minObsLevel: number;
  requiredMiningStage: TechStage;
  isHighGravity?: boolean;
  requiresShellBroken?: boolean;
  weight: number;
  physicalSizeRange: readonly [number, number];
  maxYield: number;
  dockDistance: number;
  /** 주력 자원 1종(70~80%) + 보조 자원 1종(20~30%) */
  baseRates: Partial<Record<ResourceId, number>>;
};

export const RADAR_KIND_META: Record<RadarNodeKind, RadarKindMeta> = {
  'debris-field': {
    kind: 'debris-field',
    label: '성간 파편 벨트',
    color: '#b8a98a',
    minObsLevel: 0,
    requiredMiningStage: 1,
    weight: 28,
    physicalSizeRange: [0.6, 2.0],
    maxYield: 750,
    dockDistance: 8.5,
    baseRates: { 'structural-ore': 6.0, 'interstellar-hydrogen': 2.0 }, // 75% / 25%
  },
  'ice-comet': {
    kind: 'ice-comet',
    label: '장주기 얼음 혜성',
    color: '#67e8f9',
    minObsLevel: 0,
    requiredMiningStage: 1,
    weight: 26,
    physicalSizeRange: [0.75, 2.6],
    maxYield: 920,
    dockDistance: 8.5,
    baseRates: { 'interstellar-hydrogen': 6.4, 'silicate-rare-earth': 1.6 }, // 80% / 20%
  },
  'ore-asteroid': {
    kind: 'ore-asteroid',
    label: '규산·희토 소행성대',
    color: '#f59e0b',
    minObsLevel: 0,
    requiredMiningStage: 2,
    weight: 24,
    physicalSizeRange: [1.0, 3.5],
    maxYield: 1_280,
    dockDistance: 9.0,
    baseRates: { 'silicate-rare-earth': 5.6, 'structural-ore': 2.4 }, // 70% / 30%
  },
  'proto-planet': {
    kind: 'proto-planet',
    label: '암석 원시행성',
    color: '#f97316',
    minObsLevel: 0,
    requiredMiningStage: 2,
    weight: 15,
    physicalSizeRange: [10, 75],
    maxYield: 62_000,
    dockDistance: 10.5,
    baseRates: { 'structural-ore': 7.5, 'silicate-rare-earth': 2.5 }, // 75% / 25%
  },
  'gas-giant': {
    kind: 'gas-giant',
    label: '고리 가스 거대행성',
    color: '#e6b88a',
    minObsLevel: 1,
    requiredMiningStage: 3,
    weight: 18,
    physicalSizeRange: [350, 1_150],
    maxYield: 2_900_000,
    dockDistance: 13.5,
    baseRates: { 'interstellar-hydrogen': 10.5, 'nebula-plasma': 3.5 }, // 75% / 25%
  },
  'nebula-cloud': {
    kind: 'nebula-cloud',
    label: '발광 거대 성운',
    color: '#f472b6',
    minObsLevel: 1,
    requiredMiningStage: 3,
    weight: 18,
    physicalSizeRange: [850, 2_900],
    maxYield: 10_200_000,
    dockDistance: 12.0,
    baseRates: { 'nebula-plasma': 10.5, 'interstellar-hydrogen': 3.5 }, // 75% / 25%
  },
  star: {
    kind: 'star',
    label: '주계열 항성 코로나',
    color: '#fde047',
    minObsLevel: 2,
    requiredMiningStage: 4,
    weight: 14,
    physicalSizeRange: [1_200, 3_100],
    maxYield: 12_400_000,
    dockDistance: 14.5,
    baseRates: { 'nebula-plasma': 12.4, 'interstellar-hydrogen': 3.6 }, // 77.5% / 22.5%
  },
  'blue-supergiant': {
    kind: 'blue-supergiant',
    label: '청색 초거성',
    color: '#38bdf8',
    minObsLevel: 2,
    requiredMiningStage: 4,
    weight: 11,
    physicalSizeRange: [2_100, 3_800],
    maxYield: 18_500_000,
    dockDistance: 15.0,
    baseRates: { 'nebula-plasma': 12.8, 'silicate-rare-earth': 4.2 }, // 75.3% / 24.7%
  },
  'supernova-remnant': {
    kind: 'supernova-remnant',
    label: '초신성 항성 잔해',
    color: '#2dd4bf',
    minObsLevel: 3,
    requiredMiningStage: 5,
    weight: 13,
    physicalSizeRange: [1_650, 3_600],
    maxYield: 16_000_000,
    dockDistance: 13.5,
    baseRates: { 'nebula-plasma': 11.4, 'degenerate-nuclei': 3.8 }, // 75% / 25%
  },
  'neutron-star': {
    kind: 'neutron-star',
    label: '중성자별 펄서',
    color: '#60a5fa',
    minObsLevel: 3,
    requiredMiningStage: 5,
    isHighGravity: true,
    weight: 13,
    physicalSizeRange: [10_000, 42_000],
    maxYield: 340_000_000,
    dockDistance: 13.0,
    baseRates: { 'degenerate-nuclei': 10.5, 'silicate-rare-earth': 3.5 }, // 75% / 25%
  },
  'magnetar-binary': {
    kind: 'magnetar-binary',
    label: '백색왜성·마그네타 쌍성',
    color: '#818cf8',
    minObsLevel: 4,
    requiredMiningStage: 5,
    isHighGravity: true,
    weight: 11,
    physicalSizeRange: [24_000, 82_000],
    maxYield: 920_000_000,
    dockDistance: 14.5,
    baseRates: { 'degenerate-nuclei': 11.2, 'metric-residue': 3.8 }, // 74.7% / 25.3%
  },
  'black-hole': {
    kind: 'black-hole',
    label: '강착원반 블랙홀',
    color: '#fb7185',
    minObsLevel: 4,
    requiredMiningStage: 6,
    isHighGravity: true,
    weight: 11,
    physicalSizeRange: [55_000, 155_000],
    maxYield: 2_300_000_000,
    dockDistance: 14.0,
    baseRates: { 'metric-residue': 11.4, 'degenerate-nuclei': 3.8 }, // 75% / 25%
  },
  starn: {
    kind: 'starn',
    label: '특이천체 스타른',
    color: '#c084fc',
    minObsLevel: 5,
    requiredMiningStage: 6,
    isHighGravity: true,
    weight: 10,
    physicalSizeRange: [105_000, 225_000],
    maxYield: 4_200_000_000,
    dockDistance: 13.5,
    baseRates: { 'metric-residue': 10.5, 'degenerate-nuclei': 3.5 }, // 75% / 25% (파쇄 후 다린 25%로 전환)
  },
  'metric-rift': {
    kind: 'metric-rift',
    label: '진공 계량 균열',
    color: '#f8fafc',
    minObsLevel: 5,
    requiredMiningStage: 6,
    isHighGravity: true,
    requiresShellBroken: true,
    weight: 12,
    physicalSizeRange: [135_000, 250_000],
    maxYield: 5_200_000_000,
    dockDistance: 14.0,
    baseRates: { darin: 11.4, 'metric-residue': 3.8 }, // 75% / 25%
  },
};

export const getCelestialSizeRatio = (
  physicalSize: number,
  shipSizeMultiplier: number,
): number => physicalSize / Math.max(1, shipSizeMultiplier);

export const isCelestialMacroVisible = (
  physicalSize: number,
  shipSizeMultiplier: number,
): boolean => getCelestialSizeRatio(physicalSize, shipSizeMultiplier) >= MIN_VISIBLE_SIZE_RATIO;

export const defaultPhysicalSizeForKind = (kind: RadarNodeKind): number => {
  const [minSize, maxSize] = RADAR_KIND_META[kind].physicalSizeRange;
  const mid = (minSize + maxSize) * 0.5;
  return mid >= 100 ? Math.round(mid) : Number(mid.toFixed(2));
};

/** 구역 Lv 전담 1: 포착 천체 physicalSize(= 매장량) 스케일링 */
export const getSectorPhysicalSizeMultiplier = (sectorLevel: number): number =>
  1 + Math.log2(Math.max(1, sectorLevel)) * 0.25;

/** 구역 Lv 전담 2: 희귀 천체 기본 출현 확률 배율 */
export const getSectorRareWeightMultiplier = (sectorLevel: number): number =>
  1 + Math.log2(Math.max(1, sectorLevel)) * 0.3;

export const rollPhysicalSizeForKind = (
  kind: RadarNodeKind,
  sectorLevel: number,
): number => {
  const [minSize, maxSize] = RADAR_KIND_META[kind].physicalSizeRange;
  const sectorBias = Math.min(1, Math.log2(Math.max(1, sectorLevel)) / 6);
  const t = Math.min(1, Math.max(0, Math.random() * 0.72 + sectorBias * 0.28));
  const baseSize = minSize + (maxSize - minSize) * t;
  const scaled = Math.min(maxSize, baseSize * Math.min(1.35, getSectorPhysicalSizeMultiplier(sectorLevel)));
  return scaled >= 100 ? Math.round(scaled) : Number(scaled.toFixed(2));
};

/** 모든 천체는 무한 매장량 없이 physicalSize^1.35에 비례하는 유한 매장량을 보유 */
export const computeMaxYieldFromPhysicalSize = (
  physicalSize: number,
  reserveMult = 1,
): number =>
  Math.max(120, Math.round(380 * Math.pow(Math.max(0.5, physicalSize), 1.35) * reserveMult));

const TURN_RATE_RAD_PER_SEC = 2.4;
const PITCH_RATE_RAD_PER_SEC = 1.6;
const MAX_PITCH_RAD = (55 * Math.PI) / 180;
const SECTOR_STEP_DISTANCE_U = 220;
const BASE_DRONE_MINING_RANGE_U = 24;

const wrapAngleDiff = (diff: number): number => {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const clampPitch = (rad: number): number =>
  Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, rad));

export const getOriginDistance = (state: GameState): number =>
  Math.hypot(state.radar.shipX, state.radar.shipY, state.radar.shipZ);

export const getSectorLevel = (state: GameState): number =>
  1 + Math.floor(getOriginDistance(state) / SECTOR_STEP_DISTANCE_U);

export const getHeadingCompassDeg = (state: GameState): number => {
  const deg = ((state.radar.shipHeadingRad + Math.PI / 2) * 180) / Math.PI;
  return ((Math.round(deg) % 360) + 360) % 360;
};

export const getBearingCompassDeg = (
  state: GameState,
  targetX: number,
  targetY: number,
): number => {
  const angle = Math.atan2(targetY - state.radar.shipY, targetX - state.radar.shipX);
  const deg = ((angle + Math.PI / 2) * 180) / Math.PI;
  return ((Math.round(deg) % 360) + 360) % 360;
};

export const getPitchDeg = (state: GameState): number =>
  Math.round((state.radar.shipPitchRad * 180) / Math.PI);

export const getObservationLevel = (state: GameState): number =>
  getHighestStageInTree(state, 'long-range-observation');

/** 관측(long-range-observation) 단독 전담 1: 레이더 탐지 거리 */
export const getRadarRadius = (state: GameState): number => {
  const obsStage = getObservationLevel(state);
  const obsExtra = Math.max(0, getTreeTotalLevels(state, 'long-range-observation') - obsStage);
  return 118 * Math.pow(1.46, obsStage) * (1 + obsExtra * 0.07);
};

/** 관측(long-range-observation) 단독 전담 2: 동시 천체 포착 슬롯 수 (5 → 최대 12) */
export const getMaxRadarContacts = (state: GameState): number => {
  const obsStage = getObservationLevel(state);
  const obsExtra = Math.max(0, getTreeTotalLevels(state, 'long-range-observation') - obsStage);
  return Math.min(12, 5 + obsStage + Math.floor(obsExtra / 4));
};

/** 관측(long-range-observation) 단독 전담 3: 희귀 천체 포착 확률 보정 */
export const getObservationRareBonus = (state: GameState): number => {
  const obsStage = getObservationLevel(state);
  const obsExtra = Math.max(0, getTreeTotalLevels(state, 'long-range-observation') - obsStage);
  return Math.pow(1.4, obsStage) * (1 + obsExtra * 0.08);
};

/** 드론(drones-exploration) 단독 전담 1: 드론 작전 사거리 */
export const getDroneMiningRange = (state: GameState): number => {
  const droneStage = getHighestStageInTree(state, 'drones-exploration');
  const droneExtra = Math.max(0, getTreeTotalLevels(state, 'drones-exploration') - droneStage);
  const rawRange =
    BASE_DRONE_MINING_RANGE_U * Math.pow(1.44, droneStage) * (1 + droneExtra * 0.07);
  return Math.min(getRadarRadius(state) * 0.92, rawRange);
};

/** 드론(drones-exploration) 단독 전담 2: 동시 정박 채굴 타겟 수 (1개 → 최대 5개) */
export const getMaxSimultaneousTargets = (state: GameState): number => {
  const highest = getHighestStageInTree(state, 'drones-exploration');
  const table: readonly number[] = [1, 2, 3, 4, 5, 5];
  return table[Math.min(highest, 5)] ?? 1;
};

/** 드론(drones-exploration) 단독 전담 3: 편대 기체 수 */
export const getActiveDroneCount = (state: GameState): number => {
  const droneStage = getHighestStageInTree(state, 'drones-exploration');
  const droneExtra = Math.max(0, getTreeTotalLevels(state, 'drones-exploration') - droneStage);
  return Math.max(2, 2 + droneStage * 8 + droneExtra * 2);
};

/** 추진(propulsion-navigation) + 광속 상수(c) 단독 전담: 함선 항해 속도 */
export const getShipMaxSpeed = (state: GameState): number => {
  const propStage = getHighestStageInTree(state, 'propulsion-navigation');
  const propExtra = Math.max(0, getTreeTotalLevels(state, 'propulsion-navigation') - propStage);
  const cosmic = getCosmicConstantBonuses(state);
  return 12 * Math.pow(1.9, propStage) * (1 + propExtra * 0.12) * cosmic.shipSpeedMult;
};

export const getCurrentShipSpeed = (state: GameState): number => {
  if (state.bridge.effectiveAction === 'anchor') return 0;
  if (state.radar.navStatus === 'traveling') return getShipMaxSpeed(state);
  if (state.radar.navStatus === 'cruising') return getShipMaxSpeed(state) * 0.72;
  return 0;
};

/** 채굴(mining-capture) + 미세구조 상수(α) 단독 전담: 단일 광선 초당 추출 속도 배율 */
export const getSingleBeamMiningSpeed = (state: GameState): number => {
  const miningStage = Math.max(1, getHighestStageInTree(state, 'mining-capture'));
  const miningExtra = Math.max(0, getTreeTotalLevels(state, 'mining-capture') - miningStage);
  const cosmic = getCosmicConstantBonuses(state);
  return Math.pow(2.0, miningStage - 1) * (1 + miningExtra * 0.14) * cosmic.miningSpeedMult;
};

/** 중력 제어(gravity-control) + 중력 결합 상수(G) 전담: 고중력 천체 정박 내성 배율 */
export const getHighGravityResistanceMultiplier = (state: GameState): number => {
  const gravStage = getHighestStageInTree(state, 'gravity-control');
  const gravExtra = Math.max(0, getTreeTotalLevels(state, 'gravity-control') - gravStage);
  const stageTable: readonly number[] = [0.28, 0.62, 1.18, 2.2, 4.1, 7.6];
  const base = stageTable[Math.min(gravStage, 5)] ?? 0.28;
  return base * (1 + gravExtra * 0.1) * getCosmicConstantBonuses(state).highGravityYieldMult;
};

/** 계량력 제어(metric-control) 전담: 다린 · 진공 계량 균열 · 위상 공명 산출 증폭 배율 */
export const getMetricAmplificationMultiplier = (state: GameState): number => {
  const metricStage = getHighestStageInTree(state, 'metric-control');
  const metricExtra = Math.max(0, getTreeTotalLevels(state, 'metric-control') - metricStage);
  return Math.pow(2.0, metricStage) * (1 + metricExtra * 0.12);
};

/**
 * 단일 정박 천체에서 심부 추출(core-extraction) 적용 전 초당 원시 차감/추출량 계산:
 * 선체 기본 생산 배율(hullMult) × 단일 광선 채굴 속도 × 천체 채굴 등급 권한 × 고중력 내성 × 계량 공명
 */
export const computeRawNodeDepletionRates = (
  state: GameState,
  node: RadarNode,
): Partial<Record<ResourceId, number>> => {
  const meta = RADAR_KIND_META[node.kind];
  const hullProdMult = getHullStageMultiplier(state);
  const beamSpeed = getSingleBeamMiningSpeed(state);
  const highestMiningStage = Math.max(1, getHighestStageInTree(state, 'mining-capture'));
  const gradeAuthFactor = highestMiningStage >= meta.requiredMiningStage ? 1 : 0.3;
  const highGravFactor = meta.isHighGravity ? getHighGravityResistanceMultiplier(state) : 1;
  const metricMult = getMetricAmplificationMultiplier(state);

  const rates: Partial<Record<ResourceId, number>> = {};
  for (const [resKey, baseRate] of Object.entries(node.baseRates)) {
    const id = resKey as ResourceId;
    if (id === 'darin' && !state.starn.shellBroken) continue;
    let mult = hullProdMult * beamSpeed * gradeAuthFactor * highGravFactor;
    if (id === 'darin' || node.kind === 'metric-rift') {
      mult *= metricMult;
    }
    rates[id] = (baseRate ?? 0) * mult;
  }
  return rates;
};

export const getDistanceToNode = (state: GameState, node: RadarNode): number =>
  Math.hypot(
    node.x - state.radar.shipX,
    node.y - state.radar.shipY,
    node.alt - state.radar.shipZ,
  );

export const getTargetNode = (state: GameState): RadarNode | null =>
  state.radar.nodes.find((n) => n.id === state.radar.targetNodeId) ?? null;

export const getNodesInMiningRange = (state: GameState): RadarNode[] => {
  const range = getDroneMiningRange(state);
  return state.radar.nodes
    .filter((n) => getDistanceToNode(state, n) <= range)
    .sort((a, b) => getDistanceToNode(state, a) - getDistanceToNode(state, b));
};

export const getDockedNodes = (state: GameState): RadarNode[] => {
  if (state.radar.dockedNodeIds.length === 0) return [];
  const idSet = new Set(state.radar.dockedNodeIds);
  return state.radar.nodes.filter((n) => idSet.has(n.id));
};

export const syncAnchoredTargets = (state: GameState): RadarNode[] => {
  if (state.bridge.effectiveAction !== 'anchor') {
    state.radar.dockedNodeIds = [];
    return [];
  }
  const shipSizeMult = getHullStageMultiplier(state);
  const inRange = getNodesInMiningRange(state).sort((a, b) => {
    const aMacro = isCelestialMacroVisible(a.physicalSize, shipSizeMult);
    const bMacro = isCelestialMacroVisible(b.physicalSize, shipSizeMult);
    if (aMacro !== bMacro) return aMacro ? -1 : 1;
    return getDistanceToNode(state, a) - getDistanceToNode(state, b);
  });
  const macroInRange = inRange.filter((n) => isCelestialMacroVisible(n.physicalSize, shipSizeMult));
  const pool =
    macroInRange.length > 0 ||
    state.radar.nodes.some((n) => isCelestialMacroVisible(n.physicalSize, shipSizeMult))
      ? macroInRange
      : inRange;
  const maxTargets = getMaxSimultaneousTargets(state);
  const selected = pool.slice(0, maxTargets);
  state.radar.dockedNodeIds = selected.map((n) => n.id);
  state.radar.navStatus = selected.length > 0 ? 'docked' : 'stopped';
  return selected;
};

export const enterAnchorWork = (state: GameState, fromAutopilot = false): void => {
  if (!fromAutopilot) {
    state.bridge.controlMode = 'anchor';
  }
  state.bridge.effectiveAction = 'anchor';
  state.radar.targetNodeId = null;
  state.radar.manualSteerActive = false;
  state.radar.shipPitchRad = 0;
  const targets = syncAnchoredTargets(state);
  if (targets.length > 0) {
    state.lastEventMessage = fromAutopilot
      ? `[오토파일럿 · 정박] 작전 반경(${Math.round(getDroneMiningRange(state))}U) 내 천체 ${targets.length}기 자동 채굴 개시 (드론 ${getActiveDroneCount(state)}기).`
      : `[정박 작업] 작전 반경(${Math.round(getDroneMiningRange(state))}U) 내 천체 ${targets.length}기 동시 채굴 개시 (드론 ${getActiveDroneCount(state)}기).`;
  } else {
    state.lastEventMessage =
      `[정박 대기] 현재 작전 반경(${Math.round(getDroneMiningRange(state))}U) 내 채굴 가능한 천체가 없습니다. 항해로 접근하세요.`;
  }
};

export const enterCruiseMode = (state: GameState, fromAutopilot = false): void => {
  if (!fromAutopilot) {
    state.bridge.controlMode = 'cruise';
  }
  state.bridge.effectiveAction = 'cruise';
  state.radar.dockedNodeIds = [];
  if (!fromAutopilot && getNodesInMiningRange(state).length > 0) {
    state.radar.manualSteerActive = true;
    state.radar.targetNodeId = null;
  }
  if (state.radar.targetNodeId) {
    state.radar.navStatus = 'traveling';
  } else {
    state.radar.navStatus = 'cruising';
  }
  state.lastEventMessage = fromAutopilot
    ? `[오토파일럿 · 항해] 천체 매장량 고갈 — 다음 유효 천체 탐색 및 이동 (${Math.round(getCurrentShipSpeed(state))}U/s).`
    : `[항해 모드] 외우주 항해 가동 (${Math.round(getCurrentShipSpeed(state))}U/s) — 자동 정박 비활성.`;
};

export const enterAutopilotMode = (state: GameState): void => {
  state.bridge.controlMode = 'autopilot';
  state.radar.manualSteerActive = false;
  ensureRadarNodes(state);

  if (getNodesInMiningRange(state).length > 0) {
    enterAnchorWork(state, true);
    return;
  }

  state.bridge.effectiveAction = 'cruise';
  state.radar.dockedNodeIds = [];
  if (!engageBestAutopilotNode(state)) {
    state.radar.navStatus = 'cruising';
    state.lastEventMessage =
      '[오토파일럿 가동] 천체 탐색 항해 중 — 작전 반경 진입 시 자동 정박 채굴을 시작합니다.';
  }
};

export const steerTowardCoordinate = (
  state: GameState,
  targetX: number,
  targetY: number,
): boolean => {
  if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
  const dx = targetX - state.radar.shipX;
  const dy = targetY - state.radar.shipY;
  if (Math.hypot(dx, dy) < 1) return false;

  state.bridge.controlMode = 'cruise';
  state.bridge.effectiveAction = 'cruise';
  state.radar.shipHeadingRad = Math.atan2(dy, dx);
  state.radar.manualSteerActive = true;
  state.radar.targetNodeId = null;
  state.radar.dockedNodeIds = [];
  state.radar.navStatus = 'cruising';

  const fx = Math.round(targetX);
  const fy = Math.round(targetY);
  const xLabel = fx >= 0 ? `+${fx}` : `${fx}`;
  const yLabel = fy >= 0 ? `+${fy}` : `${fy}`;
  const bearing = String(getHeadingCompassDeg(state)).padStart(3, '0');
  state.lastEventMessage =
    `[좌표 변침] (X ${xLabel}, Y ${yLabel}) 방향 · 방위 ${bearing}° 침로로 항해합니다.`;
  return true;
};

export const steerShip = (
  state: GameState,
  deltaYawDeg: number,
  deltaPitchDeg: number,
): void => {
  state.bridge.controlMode = 'cruise';
  state.bridge.effectiveAction = 'cruise';
  state.radar.shipHeadingRad = wrapAngleDiff(
    state.radar.shipHeadingRad + (deltaYawDeg * Math.PI) / 180,
  );
  state.radar.shipPitchRad = clampPitch(
    state.radar.shipPitchRad + (deltaPitchDeg * Math.PI) / 180,
  );
  state.radar.manualSteerActive = true;
  state.radar.targetNodeId = null;
  state.radar.dockedNodeIds = [];
  state.radar.navStatus = 'cruising';
};

const MANUAL_YAW_RATE_RAD_PER_SEC = 2.05;
const MANUAL_PITCH_RATE_RAD_PER_SEC = 1.25;

export const applyAnalogSteer = (
  state: GameState,
  yawAxis: number,
  pitchAxis: number,
  elapsedSeconds: number,
): boolean => {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return false;
  const clampedYaw = Math.max(-1, Math.min(1, Number.isFinite(yawAxis) ? yawAxis : 0));
  const clampedPitch = Math.max(-1, Math.min(1, Number.isFinite(pitchAxis) ? pitchAxis : 0));
  const mag = Math.hypot(clampedYaw, clampedPitch);
  if (mag < 0.01) return false;

  const dt = Math.min(elapsedSeconds, 0.08);
  state.bridge.controlMode = 'cruise';
  state.bridge.effectiveAction = 'cruise';
  state.radar.shipHeadingRad = wrapAngleDiff(
    state.radar.shipHeadingRad + clampedYaw * MANUAL_YAW_RATE_RAD_PER_SEC * dt,
  );
  state.radar.shipPitchRad = clampPitch(
    state.radar.shipPitchRad + clampedPitch * MANUAL_PITCH_RATE_RAD_PER_SEC * dt,
  );
  state.radar.manualSteerActive = true;
  state.radar.targetNodeId = null;
  state.radar.dockedNodeIds = [];
  state.radar.navStatus = 'cruising';
  return true;
};

export const levelShipPitch = (state: GameState): void => {
  state.radar.shipPitchRad = 0;
};

export const engageFreeCruise = (state: GameState): void => {
  if (
    state.radar.manualSteerActive &&
    state.bridge.effectiveAction === 'cruise' &&
    state.radar.navStatus === 'cruising'
  ) {
    state.radar.manualSteerActive = false;
    state.lastEventMessage =
      '[자유 조타 해제] 레이더 지정 항법으로 복귀합니다.';
    return;
  }
  state.bridge.controlMode = 'cruise';
  state.bridge.effectiveAction = 'cruise';
  state.radar.manualSteerActive = true;
  state.radar.targetNodeId = null;
  state.radar.dockedNodeIds = [];
  state.radar.navStatus = 'cruising';
  state.lastEventMessage =
    `[자유 조타 항해] 방위 ${String(getHeadingCompassDeg(state)).padStart(3, '0')}° · 고도 ${getPitchDeg(state)}° 침로로 항해합니다.`;
};

const createNode = (
  state: GameState,
  kind: RadarNodeKind,
  x: number,
  y: number,
): RadarNode => {
  const meta = RADAR_KIND_META[kind];
  const seq = state.radar.nextNodeSeq;
  state.radar.nextNodeSeq += 1;
  const code = String(seq).padStart(2, '0');
  const physicalSize = rollPhysicalSizeForKind(kind, getSectorLevel(state));
  const reserveMult = getCosmicConstantBonuses(state).celestialReserveMult;
  const maxYield = computeMaxYieldFromPhysicalSize(physicalSize, reserveMult);
  const pitchLead = Math.sin(state.radar.shipPitchRad) * 18;
  const alt =
    state.radar.shipZ +
    pitchLead +
    (Math.random() * 2 - 1) * (physicalSize >= 350 ? 5.6 : 3.4);

  const baseRates: Partial<Record<ResourceId, number>> =
    kind === 'starn' && state.starn.shellBroken
      ? { 'metric-residue': 10.5, darin: 3.5 }
      : { ...meta.baseRates };

  return {
    id: `node-${seq}`,
    kind,
    name: `${meta.label} #${code}`,
    x,
    y,
    alt,
    physicalSize,
    baseRates,
    maxYield,
    remainingYield: maxYield,
  };
};

const pickWeightedKind = (obsLevel: number, state: GameState): RadarNodeKind => {
  const pool = Object.values(RADAR_KIND_META).filter(
    (m) => m.minObsLevel <= obsLevel && (!m.requiresShellBroken || state.starn.shellBroken),
  );
  const shipSizeMult = getHullStageMultiplier(state);
  const hasMacroInPool = pool.some((m) =>
    isCelestialMacroVisible(m.physicalSizeRange[1], shipSizeMult),
  );
  const rareDensityMult =
    getSectorRareWeightMultiplier(getSectorLevel(state)) * getObservationRareBonus(state);

  const weights = pool.map((m) => {
    if (hasMacroInPool && !isCelestialMacroVisible(m.physicalSizeRange[1], shipSizeMult)) {
      return 0;
    }
    const exists = state.radar.nodes.some((n) => n.kind === m.kind);
    const isRare = m.minObsLevel >= 3;
    let base = m.weight;
    if (!exists && m.kind === 'starn' && obsLevel >= 5 && !state.starn.shellBroken) {
      base = m.weight * 8;
    } else if (!exists && m.kind === 'metric-rift' && state.starn.shellBroken) {
      base = m.weight * 6;
    } else if (!exists && m.minObsLevel === obsLevel && obsLevel >= 1) {
      base = m.weight * 3.5;
    }
    if (hasMacroInPool && !isCelestialMacroVisible(m.physicalSizeRange[0], shipSizeMult)) {
      base *= 0.35;
    }
    return isRare ? base * rareDensityMult : base;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) {
    return pool[pool.length - 1]?.kind ?? 'debris-field';
  }
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return pool[i].kind;
  }
  return pool[pool.length - 1]?.kind ?? 'debris-field';
};

const findLeadingEdgeSpot = (
  state: GameState,
  radius: number,
  allowMidField = false,
): [number, number] => {
  const heading = state.radar.shipHeadingRad;
  const minFrac = allowMidField ? 0.36 : 0.78;
  const spanFrac = allowMidField ? 0.52 : 0.18;

  for (let attempt = 0; attempt < 16; attempt += 1) {
    let spread = (Math.random() * 2 - 1) * 1.35;
    if (Math.abs(spread) < 0.14) spread = spread >= 0 ? 0.16 : -0.16;
    const angle = heading + spread;
    const dist = radius * (minFrac + Math.random() * spanFrac);
    const x = state.radar.shipX + Math.cos(angle) * dist;
    const y = state.radar.shipY + Math.sin(angle) * dist;
    const tooClose = state.radar.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < radius * 0.16);
    if (!tooClose) return [x, y];
  }
  const angle = heading + (Math.random() < 0.5 ? 0.55 : -0.55);
  return [
    state.radar.shipX + Math.cos(angle) * radius * (minFrac + spanFrac * 0.5),
    state.radar.shipY + Math.sin(angle) * radius * (minFrac + spanFrac * 0.5),
  ];
};

export const ensureRadarNodes = (state: GameState, forceRefill = false): void => {
  if ((state.radar.navStatus as string) === 'idle') {
    state.radar.navStatus = 'cruising';
  }
  if (!Number.isFinite(state.radar.shipZ)) state.radar.shipZ = 0;
  if (!Number.isFinite(state.radar.shipPitchRad)) state.radar.shipPitchRad = 0;
  if (typeof state.radar.manualSteerActive !== 'boolean') {
    state.radar.manualSteerActive = false;
  }
  if (!Array.isArray(state.radar.dockedNodeIds)) {
    state.radar.dockedNodeIds = [];
  }
  for (const node of state.radar.nodes) {
    if (typeof node.alt !== 'number' || !Number.isFinite(node.alt)) {
      node.alt = state.radar.shipZ;
    }
    if (
      typeof node.physicalSize !== 'number' ||
      !Number.isFinite(node.physicalSize) ||
      node.physicalSize <= 0
    ) {
      node.physicalSize = defaultPhysicalSizeForKind(node.kind);
    }
    if (typeof node.maxYield !== 'number' || !Number.isFinite(node.maxYield) || node.maxYield <= 0) {
      const derivedMax = computeMaxYieldFromPhysicalSize(node.physicalSize);
      node.maxYield = derivedMax;
      node.remainingYield =
        typeof node.remainingYield === 'number' &&
        Number.isFinite(node.remainingYield) &&
        node.remainingYield > 0
          ? Math.min(derivedMax, node.remainingYield)
          : derivedMax;
    }
    if (node.kind === 'starn' && state.starn.shellBroken && node.baseRates.darin === undefined) {
      node.baseRates = { 'metric-residue': 10.5, darin: 3.5 };
    }
  }

  const radius = getRadarRadius(state);
  const obsLevel = getObservationLevel(state);
  const maxContacts = getMaxRadarContacts(state);
  const shipSizeMult = getHullStageMultiplier(state);
  const dockedSet = new Set(state.radar.dockedNodeIds);
  const hasMacroKindUnlocked = Object.values(RADAR_KIND_META).some(
    (m) =>
      m.minObsLevel <= obsLevel &&
      (!m.requiresShellBroken || state.starn.shellBroken) &&
      isCelestialMacroVisible(m.physicalSizeRange[1], shipSizeMult),
  );

  const countMacroVisible = (): number =>
    state.radar.nodes.filter((n) => isCelestialMacroVisible(n.physicalSize, shipSizeMult)).length;
  const needMacroRefill = hasMacroKindUnlocked && countMacroVisible() < Math.min(3, maxContacts);

  state.radar.nodes = state.radar.nodes.filter((n) => {
    if (n.remainingYield <= 0) return false;
    if (n.id === state.radar.targetNodeId || dockedSet.has(n.id)) return true;
    if (getDistanceToNode(state, n) > radius * 1.18) return false;
    if (needMacroRefill && !isCelestialMacroVisible(n.physicalSize, shipSizeMult)) {
      return false;
    }
    return true;
  });

  if (state.radar.nodes.length === 0 && state.radar.nextNodeSeq <= 1) {
    const h = state.radar.shipHeadingRad;
    const starterSpecs: Array<{ kind: RadarNodeKind; offsetAngle: number; dist: number }> = [
      { kind: 'debris-field', offsetAngle: -0.25, dist: 38 },
      { kind: 'ice-comet', offsetAngle: 0.34, dist: 52 },
      { kind: 'ore-asteroid', offsetAngle: -0.58, dist: 66 },
      { kind: 'debris-field', offsetAngle: 0.18, dist: 80 },
      { kind: 'ore-asteroid', offsetAngle: 0.78, dist: 90 },
    ];
    for (const s of starterSpecs) {
      const a = h + s.offsetAngle;
      const x = state.radar.shipX + Math.cos(a) * s.dist;
      const y = state.radar.shipY + Math.sin(a) * s.dist;
      state.radar.nodes.push(createNode(state, s.kind, x, y));
    }
    return;
  }

  const isMoving =
    state.bridge.effectiveAction === 'cruise' &&
    (state.radar.navStatus === 'cruising' || state.radar.navStatus === 'traveling');
  if (!forceRefill && !isMoving && state.radar.nodes.length > 0 && !needMacroRefill) return;

  const allowMidField = state.radar.nodes.length < 2 || needMacroRefill || forceRefill;
  while (state.radar.nodes.length < maxContacts) {
    const kind = pickWeightedKind(obsLevel, state);
    const [x, y] = findLeadingEdgeSpot(state, radius, allowMidField);
    state.radar.nodes.push(createNode(state, kind, x, y));
  }
};

export const toggleCruise = (state: GameState): void => {
  if (state.bridge.effectiveAction === 'cruise') {
    enterAnchorWork(state);
    return;
  }
  enterCruiseMode(state);
};

export const navigateToNode = (state: GameState, nodeId: string): boolean => {
  const node = state.radar.nodes.find((n) => n.id === nodeId);
  if (!node) return false;

  const isAutopilot = state.bridge.controlMode === 'autopilot';

  if (state.bridge.effectiveAction === 'anchor' && state.radar.dockedNodeIds.includes(node.id)) {
    return true;
  }

  state.radar.manualSteerActive = false;
  const dist = getDistanceToNode(state, node);
  const miningRange = getDroneMiningRange(state);
  const approachStopDist = Math.min(RADAR_KIND_META[node.kind].dockDistance, miningRange * 0.72);

  state.radar.targetNodeId = node.id;

  if (dist <= approachStopDist + 0.5) {
    state.radar.shipHeadingRad = Math.atan2(node.y - state.radar.shipY, node.x - state.radar.shipX);
    enterAnchorWork(state, isAutopilot);
    return true;
  }

  if (!isAutopilot) {
    state.bridge.controlMode = 'cruise';
  }
  state.bridge.effectiveAction = 'cruise';
  state.radar.dockedNodeIds = [];
  state.radar.navStatus = 'traveling';
  state.radar.travelStartDistance = Math.max(0, dist - approachStopDist);
  state.lastEventMessage =
    `[변침 항해] ${node.name}(거리 ${Math.round(dist)}U)로 접근 후 정박합니다.`;
  return true;
};

/** 천체가 산출하는 자원 중 창고 여유가 남아 있는 유효 수요 점수 (0 = 모든 산출 자원 창고 만재) */
const scoreAutopilotNodeUtility = (state: GameState, node: RadarNode): number => {
  if (
    node.kind === 'starn' &&
    !state.starn.shellBroken &&
    getTechLevel(state, 'gravity-control', 5) >= 1
  ) {
    return 1_000;
  }
  const cap = Math.max(1, state.storageCapacity.toNumber());
  let score = 0;
  let totalWeight = 0;
  for (const [resKey, rate] of Object.entries(node.baseRates)) {
    const id = resKey as ResourceId;
    if (id === 'darin' && !state.starn.shellBroken) continue;
    const w = rate ?? 0;
    if (w <= 0) continue;
    totalWeight += w;
    const held = Number.isFinite(state.resources[id].toNumber())
      ? state.resources[id].toNumber()
      : cap;
    if (held >= cap * 0.995) continue;
    const emptiness = Math.max(0.05, 1 - held / cap);
    score += w * emptiness;
  }
  return totalWeight > 0 ? score / totalWeight : 0;
};

/** 오토파일럿 전용: 탐지 범위 내 유효(매장량 잔존 & 비포화 자원 산출) 거시 천체로 즉시 이동 */
const engageBestAutopilotNode = (state: GameState, excludeIds?: ReadonlySet<string>): boolean => {
  ensureRadarNodes(state, true);
  if (state.radar.nodes.length === 0) return false;

  const shipSizeMult = getHullStageMultiplier(state);
  const candidates = state.radar.nodes.filter(
    (n) => n.remainingYield > 0 && (!excludeIds || !excludeIds.has(n.id)),
  );
  if (candidates.length === 0) return false;

  const macroCandidates = candidates.filter((n) =>
    isCelestialMacroVisible(n.physicalSize, shipSizeMult),
  );
  const pool = macroCandidates.length > 0 ? macroCandidates : candidates;

  const nonFullPool = pool.filter((n) => scoreAutopilotNodeUtility(state, n) > 0.02);
  const finalPool = nonFullPool.length > 0 ? nonFullPool : pool;

  const best = [...finalPool].sort((a, b) => {
    const utilA = scoreAutopilotNodeUtility(state, a);
    const utilB = scoreAutopilotNodeUtility(state, b);
    // 거리 대비 자원 필요도 가중 평가
    const distA = Math.max(12, getDistanceToNode(state, a));
    const distB = Math.max(12, getDistanceToNode(state, b));
    return (utilB + 0.15) / Math.pow(distB, 0.55) - (utilA + 0.15) / Math.pow(distA, 0.55);
  })[0];

  return best ? navigateToNode(state, best.id) : false;
};

export const tickRadar = (state: GameState, elapsedSeconds: number): void => {
  ensureRadarNodes(state);

  if (state.bridge.controlMode === 'anchor') {
    state.bridge.effectiveAction = 'anchor';
  } else if (state.bridge.controlMode === 'cruise') {
    state.bridge.effectiveAction = 'cruise';
  }

  const isAutopilot = state.bridge.controlMode === 'autopilot';

  if (state.bridge.effectiveAction === 'anchor') {
    const targets = syncAnchoredTargets(state);

    if (targets.length === 0) {
      if (isAutopilot) {
        enterCruiseMode(state, true);
        engageBestAutopilotNode(state);
      }
      return;
    }

    const depletedIds = new Set<string>();
    const depletedNames: string[] = [];

    for (const node of targets) {
      const rawRates = computeRawNodeDepletionRates(state, node);
      const totalDepletionPerSec = Object.values(rawRates).reduce(
        (sum, v) => sum + (v ?? 0),
        0,
      );
      node.remainingYield = Math.max(
        0,
        node.remainingYield - totalDepletionPerSec * elapsedSeconds,
      );
      if (node.remainingYield <= 0) {
        depletedIds.add(node.id);
        depletedNames.push(node.name);
      }
    }

    if (depletedIds.size > 0) {
      state.radar.nodes = state.radar.nodes.filter((n) => !depletedIds.has(n.id));
      const remainingTargets = syncAnchoredTargets(state);

      if (remainingTargets.length === 0 && isAutopilot) {
        enterCruiseMode(state, true);
        ensureRadarNodes(state, true);
        if (!engageBestAutopilotNode(state)) {
          state.lastEventMessage =
            `[광역 채굴 완료] ${depletedNames.join(', ')} 수확 종료 — 오토파일럿 항해로 자동 전환합니다.`;
        }
      } else {
        ensureRadarNodes(state, true);
        state.lastEventMessage =
          remainingTargets.length > 0
            ? `[채굴 완료] ${depletedNames.join(', ')} 수확 완료 — 반경 내 잔여 ${remainingTargets.length}기 채굴 계속.`
            : `[채굴 완료] ${depletedNames.join(', ')} 수확 종료 — 정박 상태 유지.`;
      }
      return;
    }

    // 오토파일럿: 현재 정박 천체의 모든 산출 자원이 창고 한계에 도달했고, 필요한 다른 자원을 지닌 천체가 탐지 중이면 자동 이동
    if (isAutopilot && !shouldShowStarnBreakAction(state)) {
      const allSaturated = targets.every((t) => scoreAutopilotNodeUtility(state, t) <= 0.001);
      if (allSaturated) {
        const dockedIdSet = new Set(targets.map((t) => t.id));
        const hasUsefulOther = state.radar.nodes.some(
          (n) => !dockedIdSet.has(n.id) && scoreAutopilotNodeUtility(state, n) > 0.15,
        );
        if (hasUsefulOther) {
          enterCruiseMode(state, true);
          engageBestAutopilotNode(state, dockedIdSet);
        }
      }
    }
    return;
  }

  state.radar.dockedNodeIds = [];

  if (state.radar.navStatus === 'docked' || state.radar.navStatus === 'stopped') {
    state.radar.navStatus = state.radar.targetNodeId ? 'traveling' : 'cruising';
  }

  if (state.radar.navStatus === 'cruising') {
    const speed = getCurrentShipSpeed(state);
    const cosP = Math.cos(state.radar.shipPitchRad);
    const sinP = Math.sin(state.radar.shipPitchRad);
    state.radar.shipX += Math.cos(state.radar.shipHeadingRad) * cosP * speed * elapsedSeconds;
    state.radar.shipY += Math.sin(state.radar.shipHeadingRad) * cosP * speed * elapsedSeconds;
    state.radar.shipZ += sinP * speed * elapsedSeconds;
    ensureRadarNodes(state);

    if (isAutopilot) {
      const shipSizeMult = getHullStageMultiplier(state);
      const inRange = getNodesInMiningRange(state);
      const usefulMacroInRange = inRange.some(
        (n) =>
          isCelestialMacroVisible(n.physicalSize, shipSizeMult) &&
          scoreAutopilotNodeUtility(state, n) > 0.01,
      );
      if (usefulMacroInRange) {
        enterAnchorWork(state, true);
        return;
      }
      engageBestAutopilotNode(state);
    }
    return;
  }

  if (state.radar.navStatus === 'traveling') {
    const target = getTargetNode(state);
    if (!target || target.remainingYield <= 0) {
      state.radar.navStatus = 'cruising';
      state.radar.targetNodeId = null;
      if (isAutopilot) {
        engageBestAutopilotNode(state);
      }
      return;
    }

    const dx = target.x - state.radar.shipX;
    const dy = target.y - state.radar.shipY;
    const dz = target.alt - state.radar.shipZ;
    const horizDist = Math.hypot(dx, dy);
    const dist = Math.hypot(horizDist, dz);
    const miningRange = getDroneMiningRange(state);
    const stopDist = Math.min(RADAR_KIND_META[target.kind].dockDistance, miningRange * 0.72);

    const desiredHeading = Math.atan2(dy, dx);
    const headingDiff = wrapAngleDiff(desiredHeading - state.radar.shipHeadingRad);
    const maxTurn = TURN_RATE_RAD_PER_SEC * elapsedSeconds;
    state.radar.shipHeadingRad = wrapAngleDiff(
      state.radar.shipHeadingRad +
        (Math.abs(headingDiff) <= maxTurn ? headingDiff : Math.sign(headingDiff) * maxTurn),
    );

    const desiredPitch = clampPitch(Math.atan2(dz, Math.max(horizDist, 0.001)));
    const pitchDiff = desiredPitch - state.radar.shipPitchRad;
    const maxPitchStep = PITCH_RATE_RAD_PER_SEC * elapsedSeconds;
    state.radar.shipPitchRad = clampPitch(
      state.radar.shipPitchRad +
        (Math.abs(pitchDiff) <= maxPitchStep ? pitchDiff : Math.sign(pitchDiff) * maxPitchStep),
    );

    const speed = getCurrentShipSpeed(state);
    const step = speed * elapsedSeconds;
    const remainingToStop = dist - stopDist;

    if (remainingToStop <= step || (isAutopilot && dist <= miningRange * 0.85)) {
      if (remainingToStop > 0 && dist > 0.001) {
        const ratio = Math.min(1, remainingToStop / dist);
        state.radar.shipX += dx * ratio;
        state.radar.shipY += dy * ratio;
        state.radar.shipZ += dz * ratio;
      }
      state.radar.shipHeadingRad = desiredHeading;
      state.radar.shipPitchRad = 0;
      enterAnchorWork(state, isAutopilot);
    } else {
      const moveRatio = step / dist;
      state.radar.shipX += dx * moveRatio;
      state.radar.shipY += dy * moveRatio;
      state.radar.shipZ += dz * moveRatio;
    }

    ensureRadarNodes(state);
  }
};
