import type { ResourceId } from './state';

export const TUNING_PARAMETERS = [
  { id: 'light-speed-limit', name: '광속 상한', location: 'propulsion' },
  { id: 'energy-conversion', name: '에너지 변환율', location: 'reactor' },
  { id: 'planck-length', name: '플랑크 길이', location: 'research' },
  { id: 'time-density', name: '시간 밀도', location: 'computing' },
] as const;

export type TuningParameterId = (typeof TUNING_PARAMETERS)[number]['id'];
export type TuningLocation = (typeof TUNING_PARAMETERS)[number]['location'];

export type TuningAllocation = {
  parameterId: TuningParameterId;
  location: TuningLocation;
  level: number;
  resourceCost: Partial<Record<ResourceId, string>>;
};

export type PhysicsTuningState = {
  allocations: readonly TuningAllocation[];
};

// TODO: Gate tuning behind Starn research and high-purity Darin.
// TODO: Define tuning costs and effects; keep changes local to the selected system.
