import Decimal from 'break_eternity.js';

export const RESOURCE_IDS = [
  'hydrogen',
  'interstellarDebris',
  'rareOre',
  'volatileIce',
  'cultureData',
  'alienHardDrive',
  'darin',
  'basicStructure',
  'enrichedFuel',
  'superconductors',
  'computeCoreParts',
  'metamaterialHull',
  'antimatterCapsules',
  'degenerateMatter',
  'exoticParticles',
  'spacetimeComposite',
  'auxiliaryEnergy',
  'propellant',
] as const;

export type ResourceId = (typeof RESOURCE_IDS)[number];

export const RECIPE_IDS = [
  'basicCasting',
  'hydrogenEnrichment',
  'superconductorRefining',
  'computeCoreAssembly',
  'metamaterialSynthesis',
  'spacetimeConversion',
] as const;

export type RecipeId = (typeof RECIPE_IDS)[number];

export const TECH_TREE_IDS = [
  'propulsion-navigation',
  'deep-space-observation',
  'mining-capture',
  'refining-materials',
  'power-transmission',
  'drones-exploration',
  'computing-archive',
  'ecology-biodomes',
  'megastructure-grid',
  'gravity-constants',
  'matter-storage',
] as const;

export type TechTreeId = (typeof TECH_TREE_IDS)[number];
export type TechStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export const STRUCTURE_IDS = [
  'biodome',
  'research-lab',
  'data-center',
  'reactor',
  'refinery',
  'drone-hangar',
  'cargo-pod',
  'gravity-plane-projector',
] as const;

export type StructureTypeId = (typeof STRUCTURE_IDS)[number];

export const CUSTOM_HULL_MODULE_IDS = [
  'biodome',
  'thruster',
  'reactor',
  'compute',
  'refinery',
  'gravity',
] as const;

export type CustomHullModuleId = (typeof CUSTOM_HULL_MODULE_IDS)[number];

export const ZONE_IDS = [
  'interstellar-void',
  'nebula-gas',
  'debris-belt',
  'gravity-anomaly',
  'starn-outskirts',
  'starn-interior',
] as const;

export type ExplorationZoneId = (typeof ZONE_IDS)[number];

export const TUNING_IDS = [
  'light-speed-limit',
  'energy-conversion',
  'planck-length',
  'time-density',
] as const;

export type TuningParameterId = (typeof TUNING_IDS)[number];

export const EVOLUTION_STAGE_IDS = [
  'colony-ship',
  'megastructure',
  'artificial-planet',
  'planet-village',
  'planetary-system',
] as const;

export type EvolutionStageId = (typeof EVOLUTION_STAGE_IDS)[number];

export const EXPERT_IDS = [
  'chief-engineer',
  'astronomer',
  'reactor-director',
  'data-architect',
  'ecologist',
  'gravity-physicist',
] as const;

export type ExpertId = (typeof EXPERT_IDS)[number];

export const BRIDGE_MODE_IDS = [
  'balanced',
  'navigation',
  'mining',
  'compute',
] as const;

export type BridgeModeId = (typeof BRIDGE_MODE_IDS)[number];

export type BridgeState = {
  mode: BridgeModeId;
  autopilot: boolean;
  autoFabricate: boolean;
  overdriveSecondsLeft: number;
};

export type RadarNodeKind =
  | 'debris-field'
  | 'ice-comet'
  | 'ore-asteroid'
  | 'gas-giant'
  | 'star'
  | 'neutron-star'
  | 'black-hole'
  | 'starn';

export type RadarNode = {
  id: string;
  kind: RadarNodeKind;
  name: string;
  x: number;
  y: number;
  alt: number;
  baseRates: Partial<Record<ResourceId, number>>;
  maxYield: number;
  remainingYield: number;
};

export type RadarNavStatus = 'cruising' | 'traveling' | 'docked' | 'stopped';

export type RadarState = {
  shipX: number;
  shipY: number;
  shipHeadingRad: number;
  navStatus: RadarNavStatus;
  targetNodeId: string | null;
  dockedNodeId: string | null;
  travelStartDistance: number;
  nodes: RadarNode[];
  nextNodeSeq: number;
};

export type StructurePlacement = {
  id: string;
  type: StructureTypeId;
  slotIndex: number;
};

export type GameState = {
  resources: Record<ResourceId, Decimal>;
  refineryShares: Record<RecipeId, number>;
  techLevels: Record<string, number>;
  structures: StructurePlacement[];
  hullCustomSlots: Partial<Record<number, CustomHullModuleId>>;
  hullMultiplier: number;
  bridge: BridgeState;
  radar: RadarState;
  exploration: {
    activeZoneId: ExplorationZoneId;
    scanProgress: number;
    recoveredBeaconIds: string[];
    encounterCount: number;
    lastEventMessage: string;
  };
  archive: {
    languageProgress: number;
    decodedRecordIds: string[];
    activeRecordId: string | null;
  };
  starn: {
    shellBroken: boolean;
    breakProgress: number;
    tuningLevels: Record<TuningParameterId, number>;
  };
  progression: {
    openingScene: number | null;
    hasLaunched: boolean;
    aiName: string;
    awakenedExperts: ExpertId[];
    evolutionStage: EvolutionStageId;
    seedsRestored: boolean;
  };
  miningRatesPerSecond: Record<ResourceId, Decimal>;
  storageCapacity: Decimal;
  powerOutputMW: Decimal;
  totalPowerDemandMW: Decimal;
  operationSpeed: number;
  decodingRatePerSecond: number;
  gameTimeSeconds: number;
  lastUpdatedAtMs: number;
};

export const makeTechNodeKey = (treeId: TechTreeId, stage: TechStage): string =>
  `${treeId}:${stage}`;

export const createInitialState = (now = Date.now()): GameState => {
  const resources = Object.fromEntries(
    RESOURCE_IDS.map((id) => [id, new Decimal(0)]),
  ) as Record<ResourceId, Decimal>;

  Object.assign(resources, {
    hydrogen: new Decimal(150),
    interstellarDebris: new Decimal(120),
    rareOre: new Decimal(20),
    volatileIce: new Decimal(30),
    cultureData: new Decimal(5),
    alienHardDrive: new Decimal(1),
  });

  const miningRatesPerSecond = Object.fromEntries(
    RESOURCE_IDS.map((id) => [id, new Decimal(0)]),
  ) as Record<ResourceId, Decimal>;

  return {
    resources,
    refineryShares: {
      basicCasting: 60,
      hydrogenEnrichment: 40,
      superconductorRefining: 0,
      computeCoreAssembly: 0,
      metamaterialSynthesis: 0,
      spacetimeConversion: 0,
    },
    techLevels: {
      'propulsion-navigation:1': 1,
      'deep-space-observation:1': 1,
      'mining-capture:1': 1,
      'refining-materials:1': 1,
      'power-transmission:1': 1,
      'drones-exploration:1': 1,
      'computing-archive:1': 1,
      'ecology-biodomes:1': 1,
      'megastructure-grid:1': 1,
      'gravity-constants:1': 0,
      'matter-storage:1': 1,
    },
    structures: [
      { id: 'init-biodome', type: 'biodome', slotIndex: 0 },
      { id: 'init-reactor', type: 'reactor', slotIndex: 1 },
    ],
    hullCustomSlots: {
      0: 'biodome',
      1: 'thruster',
    },
    hullMultiplier: 1,
    bridge: {
      mode: 'balanced',
      autopilot: true,
      autoFabricate: true,
      overdriveSecondsLeft: 0,
    },
    radar: {
      shipX: 0,
      shipY: 0,
      shipHeadingRad: -Math.PI / 2,
      navStatus: 'cruising',
      targetNodeId: null,
      dockedNodeId: null,
      travelStartDistance: 0,
      nodes: [],
      nextNodeSeq: 1,
    },
    exploration: {
      activeZoneId: 'interstellar-void',
      scanProgress: 0,
      recoveredBeaconIds: [],
      encounterCount: 0,
      lastEventMessage: '레이더에서 주변 잔해나 천체를 클릭해 자동 항해 및 드론 채굴을 시작하세요.',
    },
    archive: {
      languageProgress: 0,
      decodedRecordIds: [],
      activeRecordId: 'probe-gen1-primer',
    },
    starn: {
      shellBroken: false,
      breakProgress: 0,
      tuningLevels: {
        'light-speed-limit': 0,
        'energy-conversion': 0,
        'planck-length': 0,
        'time-density': 0,
      },
    },
    progression: {
      openingScene: 1,
      hasLaunched: false,
      aiName: '아리아',
      awakenedExperts: [],
      evolutionStage: 'colony-ship',
      seedsRestored: false,
    },
    miningRatesPerSecond,
    storageCapacity: new Decimal(1_000),
    powerOutputMW: new Decimal(80),
    totalPowerDemandMW: new Decimal(0),
    operationSpeed: 1,
    decodingRatePerSecond: 0,
    gameTimeSeconds: 0,
    lastUpdatedAtMs: now,
  };
};