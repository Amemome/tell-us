export const EVOLUTION_STAGES = [
  { id: 'colony-ship', name: '개척선 지구2호' },
  { id: 'megastructure', name: '메가스트럭처' },
  { id: 'artificial-planet', name: '인공 행성' },
  { id: 'planet-village', name: '행성촌' },
  { id: 'planetary-system', name: '행성계' },
] as const;

export const EXPERT_SPECIALTIES = [
  'engineering',
  'astronomy',
  'mining',
  'refining',
  'computing',
  'ecology',
] as const;

export type EvolutionStageId = (typeof EVOLUTION_STAGES)[number]['id'];
export type ExpertSpecialty = (typeof EXPERT_SPECIALTIES)[number];
export type OpeningSceneId = 1 | 2 | 3 | 4 | 5;

export type OpeningSceneDefinition = {
  id: OpeningSceneId;
  title: string;
  narration: string;
  advancesOnPlayerAction: boolean;
};

export type ExpertDefinition = {
  id: string;
  specialty: ExpertSpecialty;
  unlockRequirement?: string;
};

export type ArchiveEntryDefinition = {
  id: string;
  title: string;
  unlockRequirement: string;
};

export type ProgressionState = {
  openingScene: OpeningSceneId | null;
  hasLaunched: boolean;
  awakenedExperts: string[];
  decodedArchives: string[];
  evolutionStage: EvolutionStageId;
};

// TODO: Fill the five opening scenes and connect the launch action.
export const OPENING_SCENES: readonly OpeningSceneDefinition[] = [];

// TODO: Define the sequential expert unlocks and their system introductions.
export const EXPERTS: readonly ExpertDefinition[] = [];

// TODO: Add non-linear archive entries and their exploration/research gates.
export const ARCHIVE_ENTRIES: readonly ArchiveEntryDefinition[] = [];

// TODO: Implement progression transitions without failure or destructive penalties.
