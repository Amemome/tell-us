import type { TechRequirement } from './techTree';

export const STRUCTURE_TYPES = [
  { id: 'biodome', name: '바이오돔' },
  { id: 'research-lab', name: '연구소' },
  { id: 'data-center', name: '데이터센터' },
  { id: 'reactor', name: '코어 발전소' },
  { id: 'refinery', name: '정제소' },
  { id: 'drone-hangar', name: '드론 격납고' },
  { id: 'cargo-pod', name: '화물 포드' },
  { id: 'gravity-plane-projector', name: '중력면 투사기' },
] as const;

export type StructureTypeId = (typeof STRUCTURE_TYPES)[number]['id'];
export type GridCoordinate = readonly [x: number, y: number, z: number];

export type StructureDefinition = {
  id: StructureTypeId;
  requirements: readonly TechRequirement[];
  requiresSymmetricSlots: boolean;
};

export type StructurePlacement = {
  id: string;
  type: StructureTypeId;
  position: GridCoordinate;
};

// TODO: Add per-structure requirements and progression data from the proposal.
export const STRUCTURE_DEFINITIONS: readonly StructureDefinition[] = [];

export type StructureLayout = {
  placements: readonly StructurePlacement[];
};

// TODO: Validate occupied slots and the projector's symmetric placement rule.
// Ordinary modules have no adjacency bonus and may be freely arranged.
