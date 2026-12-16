import Decimal from 'break_eternity.js';

export const RESOURCE_IDS = [
  // 기초 채취 원료 (6)
  'interstellar-hydrogen',
  'structural-ore',
  'silicate-rare-earth',
  'nebula-plasma',
  'degenerate-nuclei',
  'metric-residue',
  // 1층 열화학 정제 (3)
  'structuralAlloy',
  'enrichedFuel',
  'superconductor',
  // 2층 입자 가속기 링 (3)
  'metamaterial',
  'antimatter',
  'exoticParticles',
  // 3층 에너지 응집기 (2)
  'photonicCore',
  'degenerateComposite',
  // 4층 위상 공명 및 미결정 진공 매질 (2)
  'phaseCrystal',
  'darin',
] as const;

export type ResourceId = (typeof RESOURCE_IDS)[number];

export const RECIPE_IDS = [
  'alloySmelting',
  'fuelEnrichment',
  'superconductorSintering',
  'metamaterialWeaving',
  'antimatterCollision',
  'exoticSynthesis',
  'photonicLithography',
  'degenerateStabilization',
  'phaseCrystallization',
  'darinResonance',
] as const;

export type RecipeId = (typeof RECIPE_IDS)[number];

export const TECH_EPOCH_IDS = [
  'pioneer',
  'voyage',
  'ark',
  'tuning',
] as const;

export type TechEpochId = (typeof TECH_EPOCH_IDS)[number];

export const TECH_TREE_IDS = [
  // EPOCH I: 개척기 (3)
  'mining-capture',
  'refining-materials',
  'megastructure-grid',
  // EPOCH II: 항해기 (4)
  'propulsion-navigation',
  'long-range-observation',
  'power-transmission',
  'matter-storage',
  // EPOCH III: 방주기 (5)
  'drones-exploration',
  'thermodynamics',
  'core-extraction',
  'orbital-sync',
  'gravity-control',
  // EPOCH IV: 조율기 (2)
  'metric-control',
  'constant-tuning',
] as const;

export type TechTreeId = (typeof TECH_TREE_IDS)[number];
export type TechStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type HullTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export const COSMIC_CONSTANT_IDS = [
  'lightSpeed',
  'vacuumPermittivity',
  'planckAction',
  'timeDensity',
  'fineStructure',
  'gravityCoupling',
  'darinResonance',
] as const;

export type CosmicConstantId = (typeof COSMIC_CONSTANT_IDS)[number];

export const BRIDGE_MODE_IDS = ['cruise', 'anchor'] as const;

export type BridgeModeId = (typeof BRIDGE_MODE_IDS)[number];

export const BRIDGE_CONTROL_MODES = ['anchor', 'cruise', 'autopilot'] as const;

export type BridgeControlMode = (typeof BRIDGE_CONTROL_MODES)[number];

export type BridgeState = {
  controlMode: BridgeControlMode;
  effectiveAction: BridgeModeId;
  autoFabricate: boolean;
};

export const RADAR_NODE_KINDS = [
  'debris-field',
  'ice-comet',
  'ore-asteroid',
  'proto-planet',
  'gas-giant',
  'nebula-cloud',
  'star',
  'blue-supergiant',
  'supernova-remnant',
  'neutron-star',
  'magnetar-binary',
  'black-hole',
  'starn',
  'metric-rift',
] as const;

export type RadarNodeKind = (typeof RADAR_NODE_KINDS)[number];

export type RadarNode = {
  id: string;
  kind: RadarNodeKind;
  name: string;
  x: number;
  y: number;
  alt: number;
  physicalSize: number;
  baseRates: Partial<Record<ResourceId, number>>;
  maxYield: number;
  remainingYield: number;
};

export type RadarNavStatus = 'cruising' | 'traveling' | 'docked' | 'stopped';

export type RadarState = {
  shipX: number;
  shipY: number;
  shipZ: number;
  shipHeadingRad: number;
  shipPitchRad: number;
  manualSteerActive: boolean;
  navStatus: RadarNavStatus;
  targetNodeId: string | null;
  dockedNodeIds: string[];
  travelStartDistance: number;
  nodes: RadarNode[];
  nextNodeSeq: number;
};

export type GameState = {
  resources: Record<ResourceId, Decimal>;
  refineryShares: Record<RecipeId, number>;
  techLevels: Record<string, number>;
  cosmicConstants: Record<CosmicConstantId, number>;
  hullTier: HullTier;
  autoExpansionTier: number;
  hullMultiplier: number;
  hasLaunched: boolean;
  seedsRestored: boolean;
  bridge: BridgeState;
  radar: RadarState;
  starn: {
    shellBroken: boolean;
    breakProgress: number;
  };
  lastEventMessage: string;
  miningRatesPerSecond: Record<ResourceId, Decimal>;
  effectiveOutputPerSec: Record<RecipeId, number>;
  storageCapacity: Decimal;
  powerOutputMW: Decimal;
  totalPowerDemandMW: Decimal;
  operationSpeed: number;
  gameTimeSeconds: number;
  lastUpdatedAtMs: number;
};

export const makeTechNodeKey = (treeId: TechTreeId, stage: TechStage): string =>
  `${treeId}:${stage}`;

export const createInitialCosmicConstants = (): Record<CosmicConstantId, number> => ({
  lightSpeed: 0,
  vacuumPermittivity: 0,
  planckAction: 0,
  timeDensity: 0,
  fineStructure: 0,
  gravityCoupling: 0,
  darinResonance: 0,
});

export const createInitialState = (now = Date.now()): GameState => {
  const resources = Object.fromEntries(
    RESOURCE_IDS.map((id) => [id, new Decimal(0)]),
  ) as Record<ResourceId, Decimal>;

  Object.assign(resources, {
    'interstellar-hydrogen': new Decimal(45),
    'structural-ore': new Decimal(40),
    'silicate-rare-earth': new Decimal(10),
  });

  const miningRatesPerSecond = Object.fromEntries(
    RESOURCE_IDS.map((id) => [id, new Decimal(0)]),
  ) as Record<ResourceId, Decimal>;

  const effectiveOutputPerSec = Object.fromEntries(
    RECIPE_IDS.map((id) => [id, 0]),
  ) as Record<RecipeId, number>;

  return {
    resources,
    refineryShares: {
      alloySmelting: 60,
      fuelEnrichment: 40,
      superconductorSintering: 50,
      metamaterialWeaving: 50,
      antimatterCollision: 50,
      exoticSynthesis: 50,
      photonicLithography: 50,
      degenerateStabilization: 50,
      phaseCrystallization: 50,
      darinResonance: 50,
    },
    techLevels: {
      'mining-capture:1': 1,
      'refining-materials:1': 1,
      'megastructure-grid:1': 1,
    },
    cosmicConstants: createInitialCosmicConstants(),
    hullTier: 1,
    autoExpansionTier: 0,
    hullMultiplier: 1,
    hasLaunched: true,
    seedsRestored: false,
    bridge: {
      controlMode: 'autopilot',
      effectiveAction: 'cruise',
      autoFabricate: true,
    },
    radar: {
      shipX: 0,
      shipY: 0,
      shipZ: 0,
      shipHeadingRad: -Math.PI / 2,
      shipPitchRad: 0,
      manualSteerActive: false,
      navStatus: 'cruising',
      targetNodeId: null,
      dockedNodeIds: [],
      travelStartDistance: 0,
      nodes: [],
      nextNodeSeq: 1,
    },
    starn: {
      shellBroken: false,
      breakProgress: 0,
    },
    lastEventMessage:
      'tell-us 관제실 온라인. 순항으로 천체에 접근하거나 정박 작업으로 작전 반경 내 천체를 일괄 채굴하세요.',
    miningRatesPerSecond,
    effectiveOutputPerSec,
    storageCapacity: new Decimal(1_600),
    powerOutputMW: new Decimal(95),
    totalPowerDemandMW: new Decimal(0),
    operationSpeed: 1,
    gameTimeSeconds: 0,
    lastUpdatedAtMs: now,
  };
};
