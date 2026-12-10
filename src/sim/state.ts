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

export type GameState = {
  resources: Record<ResourceId, Decimal>;
  refineryShares: Record<RecipeId, number>;
  miningRatesPerSecond: Record<ResourceId, Decimal>;
  storageCapacity: Decimal;
  powerOutputMW: Decimal;
  totalPowerDemandMW: Decimal;
  operationSpeed: number;
  gameTimeSeconds: number;
  lastUpdatedAtMs: number;
};

export const createInitialState = (now = Date.now()): GameState => {
  const resources = Object.fromEntries(
    RESOURCE_IDS.map((id) => [id, new Decimal(0)]),
  ) as Record<ResourceId, Decimal>;

  Object.assign(resources, {
    hydrogen: new Decimal(120),
    interstellarDebris: new Decimal(100),
    rareOre: new Decimal(24),
    volatileIce: new Decimal(36),
    cultureData: new Decimal(5),
    alienHardDrive: new Decimal(1),
    basicStructure: new Decimal(0),
    enrichedFuel: new Decimal(0),
    superconductors: new Decimal(0),
    computeCoreParts: new Decimal(0),
  });

  const miningRatesPerSecond = Object.fromEntries(
    RESOURCE_IDS.map((id) => [id, new Decimal(0)]),
  ) as Record<ResourceId, Decimal>;
  Object.assign(miningRatesPerSecond, {
    hydrogen: new Decimal(2.5),
    interstellarDebris: new Decimal(1.5),
    rareOre: new Decimal(0.25),
    volatileIce: new Decimal(0.3),
    cultureData: new Decimal(0.02),
    alienHardDrive: new Decimal(0.001),
    darin: new Decimal(0.0001),
  });

  return {
    resources,
    refineryShares: {
      basicCasting: 40,
      hydrogenEnrichment: 20,
      superconductorRefining: 20,
      computeCoreAssembly: 20,
      metamaterialSynthesis: 0,
      spacetimeConversion: 0,
    },
    miningRatesPerSecond,
    storageCapacity: new Decimal(1_000),
    powerOutputMW: new Decimal(80),
    totalPowerDemandMW: new Decimal(0),
    operationSpeed: 1,
    gameTimeSeconds: 0,
    lastUpdatedAtMs: now,
  };
};
