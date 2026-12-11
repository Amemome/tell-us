import Decimal from 'break_eternity.js';
import type { BridgeModeId, GameState } from './state';

export type BridgeModeDefinition = {
  id: BridgeModeId;
  name: string;
  icon: string;
  summary: string;
  speedMult: number;
  radarRadiusMult: number;
  scanMult: number;
  miningMult: number;
  computeMult: number;
  cultureMult: number;
};

export const BRIDGE_MODES: readonly BridgeModeDefinition[] = [
  {
    id: 'balanced',
    name: '균형 순항',
    icon: '◈',
    summary: '항해 · 채굴 · 해독 +15% 균등 배분',
    speedMult: 1.15,
    radarRadiusMult: 1.0,
    scanMult: 1.15,
    miningMult: 1.15,
    computeMult: 1.15,
    cultureMult: 1.15,
  },
  {
    id: 'navigation',
    name: '항해 · 탐사',
    icon: '➤',
    summary: '항해 속도 ×1.65 · 스캔 ×1.8 · 반경 +15%',
    speedMult: 1.65,
    radarRadiusMult: 1.15,
    scanMult: 1.8,
    miningMult: 0.9,
    computeMult: 0.95,
    cultureMult: 1.0,
  },
  {
    id: 'mining',
    name: '드론 채굴',
    icon: '⬡',
    summary: '드론 채굴 ×1.85 · 자동 소재 합성 가속',
    speedMult: 0.9,
    radarRadiusMult: 1.0,
    scanMult: 0.95,
    miningMult: 1.85,
    computeMult: 0.95,
    cultureMult: 1.0,
  },
  {
    id: 'compute',
    name: '연산 · 해독',
    icon: '◎',
    summary: '보편 언어 해독 ×2.2 · 문화 데이터 ×1.5',
    speedMult: 0.95,
    radarRadiusMult: 1.05,
    scanMult: 1.25,
    miningMult: 0.9,
    computeMult: 2.2,
    cultureMult: 1.5,
  },
];

export const OVERDRIVE_DURATION_SEC = 15;
const OVERDRIVE_PROPELLANT_COST = 10;
const OVERDRIVE_HYDROGEN_COST = 60;

export type ActiveBridgeMultipliers = {
  speedMult: number;
  radarRadiusMult: number;
  scanMult: number;
  miningMult: number;
  computeMult: number;
  cultureMult: number;
  overdriveActive: boolean;
};

export const getBridgeMultipliers = (state: GameState): ActiveBridgeMultipliers => {
  const mode =
    BRIDGE_MODES.find((m) => m.id === state.bridge.mode) ?? BRIDGE_MODES[0];
  const overdriveActive = state.bridge.overdriveSecondsLeft > 0;
  const boost = overdriveActive ? 2.0 : 1.0;

  return {
    speedMult: mode.speedMult * boost,
    radarRadiusMult: mode.radarRadiusMult,
    scanMult: mode.scanMult * boost,
    miningMult: mode.miningMult * boost,
    computeMult: mode.computeMult * boost,
    cultureMult: mode.cultureMult * (overdriveActive ? 1.5 : 1.0),
    overdriveActive,
  };
};

export const setBridgeMode = (state: GameState, modeId: BridgeModeId): void => {
  if (state.bridge.mode === modeId) return;
  state.bridge.mode = modeId;
  const meta = BRIDGE_MODES.find((m) => m.id === modeId);
  if (meta) {
    state.exploration.lastEventMessage = `[함교 모드] ${meta.name} 가동 — ${meta.summary}`;
  }
};

export const toggleAutopilot = (state: GameState): boolean => {
  state.bridge.autopilot = !state.bridge.autopilot;
  state.exploration.lastEventMessage = state.bridge.autopilot
    ? '[오토파일럿 ON] 채굴 완료 시 가장 가까운 천체로 자동 변침합니다.'
    : '[오토파일럿 OFF] 수동 레이더 지정 항해로 전환합니다.';
  return state.bridge.autopilot;
};

export const toggleAutoFabricate = (state: GameState): boolean => {
  state.bridge.autoFabricate = !state.bridge.autoFabricate;
  return state.bridge.autoFabricate;
};

export const getOverdriveCostLabel = (state: GameState): string =>
  state.resources.propellant.gte(OVERDRIVE_PROPELLANT_COST)
    ? `추진제 ${OVERDRIVE_PROPELLANT_COST}`
    : `수소 ${OVERDRIVE_HYDROGEN_COST}`;

export const canTriggerOverdrive = (state: GameState): boolean => {
  if (state.bridge.overdriveSecondsLeft > 0) return false;
  return (
    state.resources.propellant.gte(OVERDRIVE_PROPELLANT_COST) ||
    state.resources.hydrogen.gte(OVERDRIVE_HYDROGEN_COST)
  );
};

export const triggerOverdrive = (state: GameState): boolean => {
  if (!canTriggerOverdrive(state)) return false;

  if (state.resources.propellant.gte(OVERDRIVE_PROPELLANT_COST)) {
    state.resources.propellant = state.resources.propellant.minus(
      new Decimal(OVERDRIVE_PROPELLANT_COST),
    );
  } else {
    state.resources.hydrogen = state.resources.hydrogen.minus(
      new Decimal(OVERDRIVE_HYDROGEN_COST),
    );
  }

  state.bridge.overdriveSecondsLeft = OVERDRIVE_DURATION_SEC;
  state.exploration.lastEventMessage =
    `[코어 오버드라이브] ${OVERDRIVE_DURATION_SEC}초간 항해 · 채굴 · 해독 출력 200% 가동!`;
  return true;
};

export const tickBridge = (state: GameState, elapsedSeconds: number): void => {
  if (state.bridge.overdriveSecondsLeft > 0) {
    state.bridge.overdriveSecondsLeft = Math.max(
      0,
      state.bridge.overdriveSecondsLeft - elapsedSeconds,
    );
  }
};


