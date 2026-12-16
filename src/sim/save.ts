import Decimal from 'break_eternity.js';
import { compressToBase64, decompressFromBase64 } from 'lz-string';
import { advanceSimulation, recalculateDerivedStats } from './engine';
import { getCurrentHullTier } from './hullSpecs';
import {
  computeMaxYieldFromPhysicalSize,
  defaultPhysicalSizeForKind,
  ensureRadarNodes,
  RADAR_KIND_META,
  syncAnchoredTargets,
} from './radar';
import {
  BRIDGE_CONTROL_MODES,
  BRIDGE_MODE_IDS,
  COSMIC_CONSTANT_IDS,
  createInitialState,
  RADAR_NODE_KINDS,
  RECIPE_IDS,
  RESOURCE_IDS,
  TECH_TREE_IDS,
  type BridgeControlMode,
  type BridgeModeId,
  type CosmicConstantId,
  type GameState,
  type RadarNavStatus,
  type RadarNodeKind,
  type RecipeId,
  type ResourceId,
  type TechTreeId,
} from './state';
import { getMaxThrottle, getTreeMeta } from './techTree';

export const SAVE_VERSION = 5;
const MAX_OFFLINE_SECONDS = 7 * 24 * 3_600;

type LegacyBridgeSave = Partial<GameState['bridge']> & {
  mode?: string;
  autopilot?: boolean;
};

type SaveDataV5 = {
  version: number;
  resources: Record<string, string>;
  refineryShares: Record<string, number>;
  techLevels?: Record<string, number>;
  cosmicConstants?: Partial<Record<CosmicConstantId, number>>;
  seedsRestored?: boolean;
  bridge?: LegacyBridgeSave;
  radar?: Partial<GameState['radar']>;
  starn?: Partial<GameState['starn']>;
  lastEventMessage?: string;
  gameTimeSeconds: number;
  savedAtMs: number;
};

const VALID_RESOURCE_SET = new Set<string>(RESOURCE_IDS);
const VALID_TREE_SET = new Set<string>(TECH_TREE_IDS);

const LEGACY_RESOURCE_KEY_MAP: Readonly<Record<string, ResourceId>> = {
  hydrogen: 'interstellar-hydrogen',
  metallicDebris: 'structural-ore',
  rareOre: 'silicate-rare-earth',
  heavyPlasma: 'nebula-plasma',
  degenerateMatter: 'degenerate-nuclei',
};

const resolveResourceKey = (rawKey: string): ResourceId | null => {
  if (VALID_RESOURCE_SET.has(rawKey)) return rawKey as ResourceId;
  return LEGACY_RESOURCE_KEY_MAP[rawKey] ?? null;
};

export const serializeGame = (state: GameState, savedAtMs = Date.now()): string => {
  const data: SaveDataV5 = {
    version: SAVE_VERSION,
    resources: Object.fromEntries(
      RESOURCE_IDS.map((id) => [id, state.resources[id].toString()]),
    ) as Record<ResourceId, string>,
    refineryShares: { ...state.refineryShares },
    techLevels: { ...state.techLevels },
    cosmicConstants: { ...state.cosmicConstants },
    seedsRestored: state.seedsRestored,
    bridge: { ...state.bridge },
    radar: {
      ...state.radar,
      dockedNodeIds: [...state.radar.dockedNodeIds],
      nodes: state.radar.nodes.map((n) => ({ ...n, baseRates: { ...n.baseRates } })),
    },
    starn: {
      shellBroken: state.starn.shellBroken,
      breakProgress: state.starn.breakProgress,
    },
    lastEventMessage: state.lastEventMessage,
    gameTimeSeconds: state.gameTimeSeconds,
    savedAtMs,
  };
  return compressToBase64(JSON.stringify(data));
};

const parseDecimalSafe = (value: unknown): Decimal | null => {
  if (typeof value !== 'string' || value.length === 0) return null;
  try {
    const decimal = new Decimal(value);
    if (/nan|infinity/i.test(decimal.toString())) return null;
    return decimal.max(0);
  } catch {
    return null;
  }
};

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

export const deserializeGame = (save: string): GameState => {
  const json = decompressFromBase64(save);
  if (!json) throw new Error('압축 저장 문자열을 해제할 수 없습니다.');
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('저장 데이터 형식이 올바르지 않습니다.');
  }

  const data = parsed as Partial<SaveDataV5>;
  const version = data.version;

  // 구버전(v1~v4) 세이브는 에러 없이 새 v5 초기 상태로 안전 마이그레이션
  if (version === 1 || version === 2 || version === 3 || version === 4) {
    const fresh = createInitialState(Date.now());
    fresh.lastEventMessage =
      '[세이브 마이그레이션] 코어 시스템 개편(v5)에 따라 새 초기 상태로 안전 전환했습니다.';
    ensureRadarNodes(fresh);
    recalculateDerivedStats(fresh);
    return fresh;
  }

  if (
    version !== SAVE_VERSION ||
    typeof data.resources !== 'object' ||
    data.resources === null
  ) {
    throw new Error('지원하지 않거나 손상된 저장 데이터입니다.');
  }

  const savedAtMs = finiteOr(data.savedAtMs, Date.now());
  const state = createInitialState(savedAtMs);

  // 1. Resources (16종 — 구버전 키는 신규 6종 원료 키로 안전 매핑, 알 수 없는 키는 무시)
  for (const [rawKey, rawVal] of Object.entries(data.resources)) {
    const mappedId = resolveResourceKey(rawKey);
    if (!mappedId) continue;
    const dec = parseDecimalSafe(rawVal);
    if (dec !== null) {
      state.resources[mappedId] = dec;
    }
  }

  // 2. Refinery Shares (10% 스냅)
  if (data.refineryShares && typeof data.refineryShares === 'object') {
    for (const id of RECIPE_IDS) {
      const share = data.refineryShares[id];
      if (typeof share === 'number' && Number.isFinite(share) && share >= 0 && share <= 150) {
        state.refineryShares[id] = Math.min(150, Math.max(0, Math.round(share / 10) * 10));
      }
    }
  }

  // 3. Tech Levels (14 trees — 알 수 없는 구버전 트리 키는 무시)
  if (data.techLevels && typeof data.techLevels === 'object') {
    for (const [rawKey, lvl] of Object.entries(data.techLevels)) {
      if (typeof lvl !== 'number' || !Number.isFinite(lvl) || lvl < 0) continue;
      const [rawTree, rawStageStr] = rawKey.split(':');
      const stageNum = Number(rawStageStr);
      if (!rawTree || !VALID_TREE_SET.has(rawTree) || !Number.isInteger(stageNum) || stageNum < 1) {
        continue;
      }
      const treeId = rawTree as TechTreeId;
      if (stageNum > getTreeMeta(treeId).maxStage) continue;
      state.techLevels[`${treeId}:${stageNum}`] = Math.floor(lvl);
    }
  }
  state.techLevels['mining-capture:1'] = Math.max(1, state.techLevels['mining-capture:1'] ?? 1);
  state.techLevels['refining-materials:1'] = Math.max(1, state.techLevels['refining-materials:1'] ?? 1);
  state.techLevels['megastructure-grid:1'] = Math.max(1, state.techLevels['megastructure-grid:1'] ?? 1);

  // 열역학 단계가 허용하는 스로틀 상한(100%~150%)으로 저장된 가동률 보정
  const maxShare = Math.round(getMaxThrottle(state) * 100);
  for (const id of RECIPE_IDS) {
    state.refineryShares[id] = Math.min(maxShare, state.refineryShares[id] ?? 0);
  }

  // 4. Infinite Cosmic Constants (7종)
  if (data.cosmicConstants && typeof data.cosmicConstants === 'object') {
    for (const cid of COSMIC_CONSTANT_IDS) {
      const lv = data.cosmicConstants[cid];
      if (typeof lv === 'number' && Number.isFinite(lv) && lv >= 0) {
        state.cosmicConstants[cid] = Math.floor(lv);
      }
    }
  }

  state.seedsRestored = Boolean(data.seedsRestored);

  // 5. Bridge (3-State: anchor | cruise | autopilot + Legacy v5 migration)
  if (data.bridge && typeof data.bridge === 'object') {
    const validControlModes = new Set<string>(BRIDGE_CONTROL_MODES);
    const validActions = new Set<string>(BRIDGE_MODE_IDS);

    if (typeof data.bridge.controlMode === 'string' && validControlModes.has(data.bridge.controlMode)) {
      state.bridge.controlMode = data.bridge.controlMode as BridgeControlMode;
    } else {
      // Legacy save migration: autopilot:boolean + mode:'anchor'|'cruise'
      state.bridge.controlMode =
        data.bridge.autopilot === true
          ? 'autopilot'
          : data.bridge.mode === 'anchor'
            ? 'anchor'
            : 'cruise';
    }

    if (state.bridge.controlMode === 'anchor') {
      state.bridge.effectiveAction = 'anchor';
    } else if (state.bridge.controlMode === 'cruise') {
      state.bridge.effectiveAction = 'cruise';
    } else if (
      typeof data.bridge.effectiveAction === 'string' &&
      validActions.has(data.bridge.effectiveAction)
    ) {
      state.bridge.effectiveAction = data.bridge.effectiveAction as BridgeModeId;
    } else {
      state.bridge.effectiveAction = data.bridge.mode === 'anchor' ? 'anchor' : 'cruise';
    }

    if (typeof data.bridge.autoFabricate === 'boolean') {
      state.bridge.autoFabricate = data.bridge.autoFabricate;
    }
  }

  // 6. Radar
  if (data.radar && typeof data.radar === 'object') {
    state.radar.shipX = finiteOr(data.radar.shipX, 0);
    state.radar.shipY = finiteOr(data.radar.shipY, 0);
    state.radar.shipZ = finiteOr(data.radar.shipZ, 0);
    state.radar.shipHeadingRad = finiteOr(data.radar.shipHeadingRad, -Math.PI / 2);
    state.radar.shipPitchRad = finiteOr(data.radar.shipPitchRad, 0);
    state.radar.manualSteerActive = Boolean(data.radar.manualSteerActive);
    const validStatus = new Set<RadarNavStatus>(['cruising', 'traveling', 'docked', 'stopped']);
    if (
      typeof data.radar.navStatus === 'string' &&
      validStatus.has(data.radar.navStatus as RadarNavStatus)
    ) {
      state.radar.navStatus = data.radar.navStatus as RadarNavStatus;
    }
    state.radar.targetNodeId =
      typeof data.radar.targetNodeId === 'string' ? data.radar.targetNodeId : null;
    if (Array.isArray(data.radar.dockedNodeIds)) {
      state.radar.dockedNodeIds = data.radar.dockedNodeIds.filter(
        (id): id is string => typeof id === 'string',
      );
    } else {
      state.radar.dockedNodeIds = [];
    }
    state.radar.travelStartDistance = Math.max(0, finiteOr(data.radar.travelStartDistance, 0));
    state.radar.nextNodeSeq = Math.max(1, Math.floor(finiteOr(data.radar.nextNodeSeq, 1)));

    if (Array.isArray(data.radar.nodes)) {
      const validKinds = new Set<string>(RADAR_NODE_KINDS);
      state.radar.nodes = data.radar.nodes
        .filter(
          (n) =>
            n &&
            typeof n.id === 'string' &&
            typeof n.kind === 'string' &&
            validKinds.has(n.kind) &&
            typeof n.name === 'string',
        )
        .map((n) => {
          const kind = n.kind as RadarNodeKind;
          const sanitizedRates: Partial<Record<ResourceId, number>> = {};
          if (n.baseRates && typeof n.baseRates === 'object') {
            for (const [resKey, rate] of Object.entries(n.baseRates)) {
              const mappedRes = resolveResourceKey(resKey);
              if (mappedRes && typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
                sanitizedRates[mappedRes] = rate;
              }
            }
          }
          const finalRates =
            Object.keys(sanitizedRates).length > 0
              ? sanitizedRates
              : { ...RADAR_KIND_META[kind].baseRates };
          const rawPhysicalSize = finiteOr(
            (n as Partial<GameState['radar']['nodes'][number]>).physicalSize,
            0,
          );
          const physicalSize =
            rawPhysicalSize > 0 ? rawPhysicalSize : defaultPhysicalSizeForKind(kind);
          const derivedMaxYield = computeMaxYieldFromPhysicalSize(physicalSize);
          const savedMaxYield = finiteOr(n.maxYield, 0);
          const maxYield = savedMaxYield > 0 ? savedMaxYield : derivedMaxYield;
          const savedRemaining = finiteOr(n.remainingYield, maxYield);
          const remainingYield = savedRemaining > 0 ? Math.min(maxYield, savedRemaining) : maxYield;
          return {
            id: n.id,
            kind,
            name: n.name,
            x: finiteOr(n.x, 0),
            y: finiteOr(n.y, 0),
            alt: finiteOr(n.alt, state.radar.shipZ),
            physicalSize,
            baseRates: finalRates,
            maxYield,
            remainingYield,
          };
        });
    }
  }

  // 7. Starn & Message
  if (data.starn && typeof data.starn === 'object') {
    state.starn.shellBroken = Boolean(data.starn.shellBroken);
    state.starn.breakProgress = Math.min(1, Math.max(0, finiteOr(data.starn.breakProgress, 0)));
  }

  if (typeof data.lastEventMessage === 'string' && data.lastEventMessage.length > 0) {
    state.lastEventMessage = data.lastEventMessage;
  }

  state.gameTimeSeconds = Math.max(0, finiteOr(data.gameTimeSeconds, 0));
  state.lastUpdatedAtMs = savedAtMs;
  state.hullTier = getCurrentHullTier(state);
  ensureRadarNodes(state);
  if (state.bridge.effectiveAction === 'anchor') {
    syncAnchoredTargets(state);
  }
  recalculateDerivedStats(state);
  return state;
};

export const applyOfflineProgress = (state: GameState, now = Date.now()): number => {
  if (!Number.isFinite(now)) return 0;
  const rawSeconds = (now - state.lastUpdatedAtMs) / 1_000;
  const elapsedSeconds = Math.min(MAX_OFFLINE_SECONDS, Math.max(0, rawSeconds));
  if (elapsedSeconds > 0) {
    advanceSimulation(state, elapsedSeconds);
  }
  state.lastUpdatedAtMs = now;
  return elapsedSeconds;
};
