import { enterAnchorWork, enterAutopilotMode, enterCruiseMode } from './radar';
import type { BridgeControlMode, BridgeModeId, GameState } from './state';

export type BridgeControlDefinition = {
  id: BridgeControlMode;
  name: string;
  code: string;
  summary: string;
};

export const BRIDGE_CONTROL_DEFINITIONS: readonly BridgeControlDefinition[] = [
  {
    id: 'anchor',
    name: '정박',
    code: 'ANCHOR',
    summary: '추진 정지 · 작전 반경 내 천체 일괄 채굴 (고갈 시 정박 유지)',
  },
  {
    id: 'cruise',
    name: '항해',
    code: 'CRUISE',
    summary: '목표 또는 수동 조타 침로 비행 (천체 접근 시 자동 정박 안 함)',
  },
  {
    id: 'autopilot',
    name: '오토파일럿',
    code: 'AUTO',
    summary: '반경 내 천체 자동 정박 채굴 · 고갈 시 다음 천체 자동 항해',
  },
];

export const getEffectiveBridgeAction = (state: GameState): BridgeModeId => {
  if (state.bridge.controlMode === 'anchor') return 'anchor';
  if (state.bridge.controlMode === 'cruise') return 'cruise';
  return state.bridge.effectiveAction;
};

export const setBridgeControlMode = (state: GameState, mode: BridgeControlMode): void => {
  if (mode === 'anchor') {
    state.bridge.controlMode = 'anchor';
    enterAnchorWork(state);
    return;
  }
  if (mode === 'cruise') {
    state.bridge.controlMode = 'cruise';
    enterCruiseMode(state);
    return;
  }
  enterAutopilotMode(state);
};

export const toggleAutoFabricate = (state: GameState): boolean => {
  state.bridge.autoFabricate = !state.bridge.autoFabricate;
  return state.bridge.autoFabricate;
};
