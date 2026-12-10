export const EXPLORATION_ZONES = [
  { id: 'interstellar-void', name: '성간 공허' },
  { id: 'nebula-gas', name: '성운 가스 지대' },
  { id: 'debris-belt', name: '고대 잔해 벨트' },
  { id: 'gravity-anomaly', name: '중력 이상 지대' },
  { id: 'starn-outskirts', name: '스타른 외곽' },
  { id: 'starn-interior', name: '스타른 백색 공간' },
] as const;

export type ExplorationZoneId = (typeof EXPLORATION_ZONES)[number]['id'];
export type ExpeditionStatus = 'ready' | 'traveling' | 'complete';

export type Expedition = {
  id: string;
  zoneId: ExplorationZoneId;
  status: ExpeditionStatus;
  startedAtSeconds: number;
  durationSeconds: number;
};

export type BeaconSite = {
  id: string;
  zoneId: ExplorationZoneId;
  recovered: boolean;
  capsuleIds: readonly string[];
};

export type SpaceEncounter = {
  id: string;
  zoneId: ExplorationZoneId;
  resultId: string;
};

// TODO: Add scan signals, beacon coordinates, and encounter definitions.
export const BEACON_SITES: readonly BeaconSite[] = [];
export const SPACE_ENCOUNTERS: readonly SpaceEncounter[] = [];

// TODO: Implement scan, expedition dispatch, and reward resolution.
// Keep encounters non-destructive; expeditions do not lose ships or resources.
