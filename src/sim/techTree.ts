import type { ResourceId } from './state';

export const TECH_TREES = [
  { id: 'propulsion-navigation', name: '추진·항법' },
  { id: 'deep-space-observation', name: '심우주 관측·탐사' },
  { id: 'mining-capture', name: '채굴·천체 자원 포집' },
  { id: 'refining-materials', name: '정제·첨단 소재' },
  { id: 'power-transmission', name: '코어 발전·송전' },
  { id: 'drones-exploration', name: '드론·자율 탐사선' },
  { id: 'computing-archive', name: '연산·외계 아카이브 해독' },
  { id: 'ecology-biodomes', name: '폐쇄순환 생태·바이오돔' },
  { id: 'megastructure-grid', name: '3D 그리드·메가스트럭처' },
  { id: 'gravity-constants', name: '중력 제어·우주 상수 조율' },
  { id: 'matter-storage', name: '물질 격납·아공간 저장소' },
] as const;

export type TechTreeId = (typeof TECH_TREES)[number]['id'];
export type TechStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type TechMilestoneLevel = 10 | 25 | 50 | 100;

export type TechRequirement =
  | { kind: 'technology'; treeId: TechTreeId; stage: TechStage; level: number }
  | { kind: 'archive'; archiveId: string }
  | { kind: 'sample'; sampleId: string };

export type TechNodeDefinition = {
  id: string;
  treeId: TechTreeId;
  stage: TechStage;
  name: string;
  costs: Readonly<Partial<Record<ResourceId, string>>>;
  powerDemandMW: string;
  requirements: readonly TechRequirement[];
  milestones: readonly {
    level: TechMilestoneLevel;
    description: string;
  }[];
};

// TODO: Add the proposal's 9 stages, cross-tree gates, costs, and milestone perks.
export const TECH_NODES: readonly TechNodeDefinition[] = [];

// TODO: Implement node availability, level-up validation, and cost growth.
