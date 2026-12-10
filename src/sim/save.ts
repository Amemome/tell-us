import Decimal from 'break_eternity.js';
import { compressToBase64, decompressFromBase64 } from 'lz-string';
import { tick } from './engine';
import {
  createInitialState,
  RECIPE_IDS,
  RESOURCE_IDS,
  type GameState,
  type RecipeId,
  type ResourceId,
} from './state';

const SAVE_VERSION = 1;

type SaveData = {
  version: number;
  resources: Record<ResourceId, string>;
  refineryShares: Record<RecipeId, number>;
  gameTimeSeconds: number;
  savedAtMs: number;
};

export const serializeGame = (state: GameState, savedAtMs = Date.now()): string => {
  const data: SaveData = {
    version: SAVE_VERSION,
    resources: Object.fromEntries(
      RESOURCE_IDS.map((id) => [id, state.resources[id].toString()]),
    ) as Record<ResourceId, string>,
    refineryShares: { ...state.refineryShares },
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

  const data = parsed as Partial<SaveData>;
  if (data.version !== SAVE_VERSION || typeof data.resources !== 'object' || data.resources === null) {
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
    state.resources[id] = parseDecimal(data.resources[id], `resources.${id}`);
  }
  for (const id of RECIPE_IDS) {
    const share = data.refineryShares[id];
    if (typeof share !== 'number' || !Number.isFinite(share) || share < 0 || share > 100) {
      throw new Error(`저장 데이터의 refineryShares.${id} 값이 올바르지 않습니다.`);
    }
    state.refineryShares[id] = share;
  }

  state.gameTimeSeconds = data.gameTimeSeconds;
  state.lastUpdatedAtMs = data.savedAtMs;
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
