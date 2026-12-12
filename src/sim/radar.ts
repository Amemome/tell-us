import { getBridgeMultipliers } from './bridge';
import type {
  GameState,
  RadarNode,
  RadarNodeKind,
  ResourceId,
} from './state';
import {
  getCustomHullModuleCount,
  getHullStageMultiplier,
  getStructureCount,
} from './structures';
import { getHighestStageInTree, getTreeTotalLevels } from './techTree';

export type RadarKindMeta = {
  kind: RadarNodeKind;
  label: string;
  color: string;
  minObsLevel: number;
  weight: number;
  maxYield: number;
  dockDistance: number;
  baseRates: Partial<Record<ResourceId, number>>;
};

export const RADAR_KIND_META: Record<RadarNodeKind, RadarKindMeta> = {
  'debris-field': {
    kind: 'debris-field',
    label: '성간 잔해 벨트',
    color: '#b8a98a',
    minObsLevel: 1,
    weight: 34,
    maxYield: 900,
    dockDistance: 8.5,
    baseRates: { interstellarDebris: 5.5, hydrogen: 2.2, rareOre: 0.45 },
  },
  'ice-comet': {
    kind: 'ice-comet',
    label: '휘발성 얼음 혜성',
    color: '#67e8f9',
    minObsLevel: 1,
    weight: 30,
    maxYield: 850,
    dockDistance: 8.5,
    baseRates: { hydrogen: 7.2, volatileIce: 2.6, rareOre: 0.35 },
  },
  'ore-asteroid': {
    kind: 'ore-asteroid',
    label: '희귀 광석 소행성대',
    color: '#f59e0b',
    minObsLevel: 2,
    weight: 22,
    maxYield: 1_100,
    dockDistance: 9.0,
    baseRates: { rareOre: 3.4, interstellarDebris: 4.0 },
  },
  'gas-giant': {
    kind: 'gas-giant',
    label: '고리 가스 행성',
    color: '#e6b88a',
    minObsLevel: 2,
    weight: 16,
    maxYield: 0,
    dockDistance: 13.5,
    baseRates: { hydrogen: 14.0, volatileIce: 3.2, alienHardDrive: 0.008 },
  },
  star: {
    kind: 'star',
    label: '주계열 항성',
    color: '#fde047',
    minObsLevel: 3,
    weight: 12,
    maxYield: 0,
    dockDistance: 14.5,
    baseRates: { hydrogen: 22.0, auxiliaryEnergy: 6.0, propellant: 3.0 },
  },
  'neutron-star': {
    kind: 'neutron-star',
    label: '고밀도 중성자별 펄서',
    color: '#60a5fa',
    minObsLevel: 5,
    weight: 9,
    maxYield: 0,
    dockDistance: 13.0,
    baseRates: { degenerateMatter: 0.9, rareOre: 6.5, auxiliaryEnergy: 10.0 },
  },
  'black-hole': {
    kind: 'black-hole',
    label: '강착 블랙홀',
    color: '#fb7185',
    minObsLevel: 6,
    weight: 7,
    maxYield: 0,
    dockDistance: 14.0,
    baseRates: { exoticParticles: 0.65, alienHardDrive: 0.04, degenerateMatter: 0.5 },
  },
  starn: {
    kind: 'starn',
    label: '특이천체 스타른',
    color: '#c084fc',
    minObsLevel: 7,
    weight: 6,
    maxYield: 0,
    dockDistance: 13.5,
    baseRates: { darin: 0.12, exoticParticles: 0.8 },
  },
};

const TARGET_NODE_COUNT = 7;
const TURN_RATE_RAD_PER_SEC = 2.4;

export const getObservationLevel = (state: GameState): number => {
  const totalLevels = getTreeTotalLevels(state, 'deep-space-observation');
  const highestStage = getHighestStageInTree(state, 'deep-space-observation');
  const labs = getStructureCount(state, 'research-lab');
  return Math.max(
    1,
    Math.max(highestStage, Math.floor(1 + (totalLevels - 1) * 0.6 + labs * 0.5)),
  );
};

export const getRadarRadius = (state: GameState): number => {
  const obs = getObservationLevel(state);
  const { radarRadiusMult } = getBridgeMultipliers(state);
  return (115 + (obs - 1) * 28) * radarRadiusMult;
};

export const getShipMaxSpeed = (state: GameState): number => {
  const propLevels = getTreeTotalLevels(state, 'propulsion-navigation');
  const lightSpeedMult = 1 + state.starn.tuningLevels['light-speed-limit'] * 0.35;
  const customThrusters = getCustomHullModuleCount(state, 'thruster');
  const hullMult = Math.sqrt(getHullStageMultiplier(state));
  const { speedMult } = getBridgeMultipliers(state);
  return (
    11 *
    (1 + propLevels * 0.22) *
    (1 + customThrusters * 0.18) *
    lightSpeedMult *
    hullMult *
    speedMult
  );
};

export const getCurrentShipSpeed = (state: GameState): number => {
  if (state.radar.navStatus === 'traveling') return getShipMaxSpeed(state);
  if (state.radar.navStatus === 'cruising') return getShipMaxSpeed(state) * 0.68;
  return 0;
};

export const getActiveDroneCount = (state: GameState): number => {
  const droneLevels = getTreeTotalLevels(state, 'drones-exploration');
  const hangars = getStructureCount(state, 'drone-hangar');
  return Math.max(2, 1 + droneLevels + hangars * 2);
};

export const getDroneMiningPower = (state: GameState): number => {
  const miningLevels = getTreeTotalLevels(state, 'mining-capture');
  const drones = getActiveDroneCount(state);
  const { miningMult } = getBridgeMultipliers(state);
  return (0.75 + drones * 0.22) * (1 + miningLevels * 0.2) * miningMult;
};

export const getDistanceToNode = (state: GameState, node: RadarNode): number =>
  Math.hypot(node.x - state.radar.shipX, node.y - state.radar.shipY);

export const getTargetNode = (state: GameState): RadarNode | null =>
  state.radar.nodes.find((n) => n.id === state.radar.targetNodeId) ?? null;

export const getDockedNode = (state: GameState): RadarNode | null =>
  state.radar.nodes.find((n) => n.id === state.radar.dockedNodeId) ?? null;

const wrapAngleDiff = (diff: number): number => {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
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
  const alt = (Math.random() * 2 - 1) * (meta.maxYield === 0 ? 5.2 : 3.2);
  return {
    id: `node-${seq}`,
    kind,
    name: `${meta.label} #${code}`,
    x,
    y,
    alt,
    baseRates: { ...meta.baseRates },
    maxYield: meta.maxYield,
    remainingYield: meta.maxYield,
  };
};

const pickWeightedKind = (obsLevel: number, state: GameState): RadarNodeKind => {
  const pool = Object.values(RADAR_KIND_META).filter((m) => m.minObsLevel <= obsLevel);
  const weights = pool.map((m) => {
    const exists = state.radar.nodes.some((n) => n.kind === m.kind);
    return !exists && m.minObsLevel === obsLevel && obsLevel >= 2 ? m.weight * 2.5 : m.weight;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return pool[i].kind;
  }
  return 'debris-field';
};

const findLeadingEdgeSpot = (state: GameState, radius: number): [number, number] => {
  const heading = state.radar.shipHeadingRad;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    let spread = (Math.random() * 2 - 1) * 1.3;
    if (Math.abs(spread) < 0.14) spread = spread >= 0 ? 0.16 : -0.16;
    const angle = heading + spread;
    const dist = radius * (0.92 + Math.random() * 0.12);
    const x = state.radar.shipX + Math.cos(angle) * dist;
    const y = state.radar.shipY + Math.sin(angle) * dist;
    const tooClose = state.radar.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 28);
    if (!tooClose) return [x, y];
  }
  const angle = heading + (Math.random() < 0.5 ? 0.55 : -0.55);
  return [
    state.radar.shipX + Math.cos(angle) * radius * 0.98,
    state.radar.shipY + Math.sin(angle) * radius * 0.98,
  ];
};

export const ensureRadarNodes = (state: GameState): void => {
  if ((state.radar.navStatus as string) === 'idle') {
    state.radar.navStatus = 'cruising';
  }
  for (const node of state.radar.nodes) {
    if (typeof node.alt !== 'number' || !Number.isFinite(node.alt)) {
      node.alt = 0;
    }
  }

  const radius = getRadarRadius(state);
  const obsLevel = getObservationLevel(state);

  state.radar.nodes = state.radar.nodes.filter((n) => {
    if (n.id === state.radar.targetNodeId || n.id === state.radar.dockedNodeId) return true;
    return getDistanceToNode(state, n) <= radius * 1.12;
  });

  if (state.radar.nodes.length === 0) {
    const h = state.radar.shipHeadingRad;
    const starterSpecs: Array<{ kind: RadarNodeKind; offsetAngle: number; dist: number }> = [
      { kind: 'debris-field', offsetAngle: -0.28, dist: 42 },
      { kind: 'ice-comet', offsetAngle: 0.36, dist: 58 },
      { kind: 'debris-field', offsetAngle: -0.62, dist: 76 },
      { kind: 'ice-comet', offsetAngle: 0.18, dist: 92 },
      { kind: 'debris-field', offsetAngle: 0.82, dist: 88 },
      { kind: 'ice-comet', offsetAngle: -0.95, dist: 96 },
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
    state.radar.navStatus === 'cruising' || state.radar.navStatus === 'traveling';
  if (!isMoving) return;

  while (state.radar.nodes.length < TARGET_NODE_COUNT) {
    const kind = pickWeightedKind(obsLevel, state);
    const [x, y] = findLeadingEdgeSpot(state, radius);
    state.radar.nodes.push(createNode(state, kind, x, y));
  }
};

export const toggleCruise = (state: GameState): void => {
  state.progression.hasLaunched = true;
  if (state.radar.navStatus === 'cruising') {
    state.radar.navStatus = 'stopped';
    state.exploration.lastEventMessage = '주추진기 감속 정지. 현재 심우주 좌표에 대기합니다.';
    return;
  }
  state.radar.navStatus = 'cruising';
  state.radar.targetNodeId = null;
  state.radar.dockedNodeId = null;
  state.exploration.lastEventMessage =
    `심우주 순항 재개 (속도 ${Math.round(getCurrentShipSpeed(state))}U/s) — 전방 관측 레이더 가동 중.`;
};

export const navigateToNode = (state: GameState, nodeId: string): boolean => {
  const node = state.radar.nodes.find((n) => n.id === nodeId);
  if (!node) return false;

  if (state.radar.dockedNodeId === node.id && state.radar.navStatus === 'docked') {
    return true;
  }

  state.progression.hasLaunched = true;
  const dist = getDistanceToNode(state, node);
  const dockDist = RADAR_KIND_META[node.kind].dockDistance;

  state.radar.targetNodeId = node.id;
  state.radar.dockedNodeId = null;

  if (dist <= dockDist + 0.5) {
    state.radar.navStatus = 'docked';
    state.radar.dockedNodeId = node.id;
    state.radar.shipHeadingRad = Math.atan2(node.y - state.radar.shipY, node.x - state.radar.shipX);
    state.exploration.lastEventMessage =
      `[정박] ${node.name} 안전 궤도 진입 — 드론 ${getActiveDroneCount(state)}기 채굴 개시.`;
    return true;
  }

  state.radar.navStatus = 'traveling';
  state.radar.travelStartDistance = dist;
  state.exploration.lastEventMessage =
    `[변침 항해] ${node.name}(거리 ${Math.round(dist)}U)로 자동 항해합니다.`;
  return true;
};

const engageNearestNode = (state: GameState): boolean => {
  if (state.radar.nodes.length === 0) return false;
  const nearest = [...state.radar.nodes].sort(
    (a, b) => getDistanceToNode(state, a) - getDistanceToNode(state, b),
  )[0];
  return nearest ? navigateToNode(state, nearest.id) : false;
};

export const tickRadar = (state: GameState, elapsedSeconds: number): void => {
  ensureRadarNodes(state);

  if (state.radar.navStatus === 'cruising') {
    const speed = getCurrentShipSpeed(state);
    state.radar.shipX += Math.cos(state.radar.shipHeadingRad) * speed * elapsedSeconds;
    state.radar.shipY += Math.sin(state.radar.shipHeadingRad) * speed * elapsedSeconds;
    ensureRadarNodes(state);
    if (state.bridge.autopilot && state.progression.hasLaunched) {
      engageNearestNode(state);
    }
    return;
  }

  if (state.radar.navStatus === 'traveling') {
    const target = getTargetNode(state);
    if (!target) {
      state.radar.navStatus = 'cruising';
      state.radar.targetNodeId = null;
      return;
    }

    const dx = target.x - state.radar.shipX;
    const dy = target.y - state.radar.shipY;
    const dist = Math.hypot(dx, dy);
    const dockDist = RADAR_KIND_META[target.kind].dockDistance;

    const desiredHeading = Math.atan2(dy, dx);
    const diff = wrapAngleDiff(desiredHeading - state.radar.shipHeadingRad);
    const maxTurn = TURN_RATE_RAD_PER_SEC * elapsedSeconds;
    state.radar.shipHeadingRad += Math.abs(diff) <= maxTurn ? diff : Math.sign(diff) * maxTurn;

    const speed = getCurrentShipSpeed(state);
    const step = speed * elapsedSeconds;
    const remainingToDock = dist - dockDist;

    if (remainingToDock <= step) {
      const ratio = Math.max(0, remainingToDock) / Math.max(dist, 0.001);
      state.radar.shipX += dx * ratio;
      state.radar.shipY += dy * ratio;
      state.radar.shipHeadingRad = desiredHeading;
      state.radar.navStatus = 'docked';
      state.radar.dockedNodeId = target.id;
      state.exploration.lastEventMessage =
        `[도착] ${target.name} 정박 완료 — 드론 ${getActiveDroneCount(state)}기 채굴 개시!`;
    } else {
      const moveRatio = step / dist;
      state.radar.shipX += dx * moveRatio;
      state.radar.shipY += dy * moveRatio;
    }

    ensureRadarNodes(state);
    return;
  }

  if (state.radar.navStatus === 'docked') {
    const docked = getDockedNode(state);
    if (!docked) {
      state.radar.navStatus = 'cruising';
      state.radar.dockedNodeId = null;
      return;
    }

    if (docked.maxYield > 0) {
      const power = getDroneMiningPower(state);
      const totalPerSec = Object.values(docked.baseRates).reduce(
        (sum, v) => sum + (v ?? 0) * power,
        0,
      );
      docked.remainingYield = Math.max(0, docked.remainingYield - totalPerSec * elapsedSeconds);

      if (docked.remainingYield <= 0) {
        const finishedName = docked.name;
        state.radar.nodes = state.radar.nodes.filter((n) => n.id !== docked.id);
        state.radar.dockedNodeId = null;
        state.radar.targetNodeId = null;
        state.radar.navStatus = 'cruising';
        ensureRadarNodes(state);

        if (state.bridge.autopilot && engageNearestNode(state)) {
          return;
        }
        state.exploration.lastEventMessage =
          `[채굴 완료] ${finishedName} 수확 종료 — 심우주 순항을 재개합니다.`;
      }
    }
  }
};