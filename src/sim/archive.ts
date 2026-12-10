import type { ArchiveEntryDefinition } from './progression';

export type ArchiveSource = 'probe' | 'farewell-beacon';

export type ArchiveRecord = ArchiveEntryDefinition & {
  source: ArchiveSource;
  fragments: readonly string[];
  requiredTechnologyId?: string;
};

export type LanguageLearningState = {
  discoveredRecordIds: readonly string[];
  decodedRecordIds: readonly string[];
  learningProgress: number;
};

// TODO: Add sparse archive records; the farewell beacon begins fragmented.
export const ARCHIVE_RECORDS: readonly ArchiveRecord[] = [];

// TODO: Define how the onboard AI learns the universal language and decodes fragments.
// Keep records discoverable non-linearly; do not make an external model call required.
