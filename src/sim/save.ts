import Decimal from 'break_eternity.js';
import { compressToBase64, decompressFromBase64 } from 'lz-string';
import { recalculateDerivedStats, tick } from './engine';
import { ensureRadarNodes } from './radar';
import {
  createInitialState,
  CUSTOM_HULL_MODULE_IDS,
  RECIPE_IDS,
  RESOURCE_IDS,
  type CustomHullModuleId,
  type GameState,
  type RecipeId,
  type ResourceId,
} from './state';

const SAVE_VERSION = 4;

type SaveDataV4 = {
  version: number;
  resources: Record<ResourceId, string>;
  refineryShares: Record<RecipeId, number>;
  techLevels?: Record<string, number>;
  structures?: GameState['structures'];
  hullCustomSlots?: Partial<Record<number, CustomHullModuleId>>;
  bridge?: GameState['bridge'];
  radar?: GameState['radar'];
  exploration?: GameState['exploration'];
  archive?: GameState['archive'];
  starn?: GameState['starn'];
  progression?: GameState['progression'];
  gameTimeSeconds: number;
  savedAtMs: number;
};

export const serializeGame = (state: GameState, savedAtMs = Date.now()): string => {
  const data: SaveDataV4 = {
    version: SAVE_VERSION,
    resources: Object.fromEntries(
      RESOURCE_IDS.map((id) => [id, state.resources[id].toString()]),
    ) as Record<ResourceId, string>,
    refineryShares: { ...state.refineryShares },
    techLevels: { ...state.techLevels },
    structures: state.structures.map((s) => ({ ...s })),
    hullCustomSlots: { ...state.hullCustomSlots },
    bridge: { ...state.bridge },
    radar: {
      ...state.radar,
      nodes: state.radar.nodes.map((n) => ({ ...n, baseRates: { ...n.baseRates } })),
    },
    exploration: {
      ...state.exploration,
      recoveredBeaconIds: [...state.exploration.recoveredBeaconIds],
    },
    archive: {
      ...state.archive,
      decodedRecordIds: [...state.archive.decodedRecordIds],
    },
    starn: {
      shellBroken: state.starn.shellBroken,
      breakProgress: state.starn.breakProgress,
      tuningLevels: { ...state.starn.tuningLevels },
    },
    progression: {
      ...state.progression,
      awakenedExperts: [...state.progression.awakenedExperts],
    },
    gameTimeSeconds: state.gameTimeSeconds,
    savedAtMs,
  };
  return compressToBase64(JSON.stringify(data));
};

const parseDecimal = (value: unknown, field: string): Decimal => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`저장 데이터의 ${field} 값이 올바르지 않습니다.`);
  }
  const decimal = new Decimal(value);
  if (/nan|infinity/i.test(decimal.toString())) {
    throw new Error(`저장 데이터의 ${field} 값이 유효한 수가 아닙니다.`);
  }
  return decimal;
};

export const deserializeGame = (save: string): GameState => {
  const json = decompressFromBase64(save);
  if (json === null) throw new Error('압축 저장 문자열을 해제할 수 없습니다.');
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('저장 데이터 형식이 올바르지 않습니다.');
  }

  const data = parsed as Partial<SaveDataV4>;
  if (
    (data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== SAVE_VERSION) ||
    typeof data.resources !== 'object' ||
    data.resources === null
  ) {
    throw new Error('지원하지 않거나 손상된 저장 데이터입니다.');
  }
  if (
    typeof data.refineryShares !== 'object' ||
    data.refineryShares === null ||
    typeof data.gameTimeSeconds !== 'number' ||
    !Number.isFinite(data.gameTimeSeconds) ||
    data.gameTimeSeconds < 0 ||
    typeof data.savedAtMs !== 'number' ||
    !Number.isFinite(data.savedAtMs) ||
    data.savedAtMs < 0
  ) {
    throw new Error('저장 데이터의 진행 정보가 올바르지 않습니다.');
  }

  const state = createInitialState(data.savedAtMs);
  for (const id of RESOURCE_IDS) {
    if (data.resources[id] !== undefined) {
      state.resources[id] = parseDecimal(data.resources[id], `resources.${id}`);
    }
  }
  for (const id of RECIPE_IDS) {
    const share = data.refineryShares[id];
    if (typeof share === 'number' && Number.isFinite(share) && share >= 0 && share <= 100) {
      state.refineryShares[id] = share;
    }
  }

  if (data.techLevels) Object.assign(state.techLevels, data.techLevels);
  if (Array.isArray(data.structures) && data.structures.length > 0) {
    state.structures = data.structures;
  }
  if (data.hullCustomSlots && typeof data.hullCustomSlots === 'object') {
    const validSet = new Set<string>(CUSTOM_HULL_MODULE_IDS);
    const nextSlots: Partial<Record<number, CustomHullModuleId>> = {};
    for (const [k, v] of Object.entries(data.hullCustomSlots)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < 32 && typeof v === 'string' && validSet.has(v)) {
        nextSlots[idx] = v as CustomHullModuleId;
      }
    }
    state.hullCustomSlots = nextSlots;
  }
  if (data.bridge) {
    Object.assign(state.bridge, data.bridge);
  }
  if (data.radar && Array.isArray(data.radar.nodes)) {
    Object.assign(state.radar, data.radar);
  }
  if (data.exploration) Object.assign(state.exploration, data.exploration);
  if (data.archive) Object.assign(state.archive, data.archive);
  if (data.starn) {
    state.starn.shellBroken = Boolean(data.starn.shellBroken);
    state.starn.breakProgress = Number(data.starn.breakProgress) || 0;
    if (data.starn.tuningLevels) Object.assign(state.starn.tuningLevels, data.starn.tuningLevels);
  }
  if (data.progression) {
    Object.assign(state.progression, data.progression);
  }

  state.gameTimeSeconds = data.gameTimeSeconds;
  state.lastUpdatedAtMs = data.savedAtMs;
  ensureRadarNodes(state);
  recalculateDerivedStats(state);
  return state;
};

export const applyOfflineProgress = (
  state: GameState,
  now = Date.now(),
): number => {
  if (!Number.isFinite(now) || now < state.lastUpdatedAtMs) {
    throw new RangeError('현재 시각은 저장 시각 이후여야 합니다.');
  }
  const elapsedSeconds = (now - state.lastUpdatedAtMs) / 1_000;
  tick(state, elapsedSeconds);
  state.lastUpdatedAtMs = now;
  return elapsedSeconds;
};