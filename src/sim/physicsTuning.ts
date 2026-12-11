import Decimal from 'break_eternity.js';
import type { GameState, TuningParameterId } from './state';
import { getStructureCount } from './structures';
import { getTechLevel } from './techTree';

export const TUNING_PARAMETERS: readonly {
  id: TuningParameterId;
  name: string;
  locationLabel: string;
  effectDescription: string;
  baseDarinCost: number;
}[] = [
  {
    id: 'light-speed-limit',
    name: '국소 광속 상한 (c) 확장',
    locationLabel: '추진 구역 버블',
    effectDescription: '레벨당 심우주 관측 스캔 및 항해 속도 +25%',
    baseDarinCost: 2,
  },
  {
    id: 'energy-conversion',
    name: '열역학 에너지 변환 상수',
    locationLabel: '격리 코어 리액터',
    effectDescription: '레벨당 코어 최대 전력 출력 +30%',
    baseDarinCost: 3,
  },
  {
    id: 'planck-length',
    name: '국소 플랑크 길이 변조',
    locationLabel: '아공간 물질 격납고',
    effectDescription: '레벨당 저장소 격납 한계 +40%',
    baseDarinCost: 3,
  },
  {
    id: 'time-density',
    name: '국소 시간 밀도 간섭',
    locationLabel: '고차원 연산 클러스터',
    effectDescription: '레벨당 아카이브 해독 속도 +35%',
    baseDarinCost: 4,
  },
];

export const canBreakStarnShell = (state: GameState): boolean => {
  if (state.starn.shellBroken) return false;
  const hasGravityTech = getTechLevel(state, 'gravity-constants', 7) >= 1;
  const projectorCount = getStructureCount(state, 'gravity-plane-projector');
  const hasAntimatter = state.resources.antimatterCapsules.gte(10);
  return hasGravityTech && projectorCount >= 2 && hasAntimatter;
};

export const executeStarnShellBreak = (state: GameState): boolean => {
  if (!canBreakStarnShell(state)) return false;
  state.resources.antimatterCapsules = state.resources.antimatterCapsules.minus(10);
  state.starn.shellBroken = true;
  state.starn.breakProgress = 1;
  state.exploration.activeZoneId = 'starn-interior';
  state.exploration.lastEventMessage =
    '반중력자 쌍소멸 성공! 스타른의 중력 껍질이 상쇄되며 순백의 내부 공간이 열렸습니다.';
  return true;
};

export const getTuningCost = (state: GameState, paramId: TuningParameterId): Decimal => {
  const param = TUNING_PARAMETERS.find((p) => p.id === paramId)!;
  const level = state.starn.tuningLevels[paramId] ?? 0;
  return new Decimal(param.baseDarinCost).mul(Decimal.pow(1.8, level)).ceil();
};

export const canUpgradeTuning = (state: GameState, paramId: TuningParameterId): boolean => {
  if (!state.starn.shellBroken) return false;
  if (getTechLevel(state, 'gravity-constants', 8) < 1) return false;
  return state.resources.darin.gte(getTuningCost(state, paramId));
};

export const upgradeTuning = (state: GameState, paramId: TuningParameterId): boolean => {
  if (!canUpgradeTuning(state, paramId)) return false;
  const cost = getTuningCost(state, paramId);
  state.resources.darin = state.resources.darin.minus(cost);
  state.starn.tuningLevels[paramId] = (state.starn.tuningLevels[paramId] ?? 0) + 1;
  return true;
};