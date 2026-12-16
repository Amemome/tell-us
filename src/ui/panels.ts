import Decimal from 'break_eternity.js';
import {
  canUpgradeCosmicConstant,
  COSMIC_CONSTANTS,
  getCosmicConstantCosts,
  getCosmicConstantLevel,
  getCosmicConstantMaxLevel,
  isConstantTuningUnlocked,
  upgradeCosmicConstant,
} from '../sim/constants';
import {
  getAutoExpansionTier,
  getHullStageSpec,
  getNextTier12MilestoneLevel,
} from '../sim/hullSpecs';
import {
  makeTechNodeKey,
  RESOURCE_IDS,
  type CosmicConstantId,
  type GameState,
  type ResourceId,
  type TechEpochId,
  type TechTreeId,
} from '../sim/state';
import {
  canUpgradeTechNode,
  checkRequirementMet,
  getEpochTrees,
  getTechUpgradeCosts,
  getTreeMeta,
  getTreeStages,
  isEpochUnlocked,
  isTechNodeUnlocked,
  TECH_EPOCHS,
  TECH_NODES,
  upgradeTechNode,
  type TechNodeDefinition,
} from '../sim/techTree';
import { RESOURCE_LABELS, renderResourceIconSvg } from './resourceIcons';

const SHORT_TREE_NAMES: Record<TechTreeId, string> = {
  'mining-capture': '채굴',
  'refining-materials': '정제',
  'megastructure-grid': '선체',
  'propulsion-navigation': '추진',
  'long-range-observation': '관측',
  'power-transmission': '발전',
  'matter-storage': '격납',
  'drones-exploration': '드론',
  thermodynamics: '열역학',
  'core-extraction': '심부 추출',
  'orbital-sync': '궤도 동기화',
  'gravity-control': '중력 제어',
  'metric-control': '계량력 제어',
  'constant-tuning': '상수 조율',
};

type ConstellationLayout = {
  /** Normalized 0..100 coordinates, 1:1 with the tree's stages (5 / 6 / 12) */
  points: readonly (readonly [number, number])[];
  /** Optional subtle geometric guide lines [fromIdx, toIdx] */
  extraGuides?: readonly (readonly [number, number])[];
};

/** 14 distinct normalized star-chart layouts (1:1 stage count per TechTreeId) */
const CONSTELLATION_LAYOUTS: Record<TechTreeId, ConstellationLayout> = {
  'mining-capture': {
    points: [
      [10, 34],
      [27, 24],
      [43, 35],
      [58, 45],
      [62, 76],
      [88, 56],
    ],
    extraGuides: [[5, 3]],
  },
  'refining-materials': {
    points: [
      [22, 16],
      [76, 20],
      [41, 49],
      [59, 46],
      [25, 82],
      [79, 78],
    ],
    extraGuides: [
      [0, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [0, 1],
      [4, 5],
    ],
  },
  'megastructure-grid': {
    points: [
      [8, 82],
      [20, 68],
      [34, 78],
      [50, 84],
      [68, 76],
      [84, 64],
      [90, 44],
      [74, 36],
      [56, 44],
      [38, 30],
      [20, 18],
      [44, 12],
    ],
  },
  'propulsion-navigation': {
    points: [
      [10, 26],
      [30, 74],
      [50, 34],
      [70, 76],
      [90, 24],
    ],
  },
  'long-range-observation': {
    points: [
      [50, 14],
      [16, 46],
      [50, 46],
      [84, 46],
      [50, 84],
    ],
    extraGuides: [
      [0, 2],
      [2, 4],
      [1, 2],
      [2, 3],
    ],
  },
  'power-transmission': {
    points: [
      [26, 18],
      [44, 40],
      [76, 48],
      [66, 82],
      [34, 72],
    ],
    extraGuides: [[4, 1]],
  },
  'matter-storage': {
    points: [
      [20, 22],
      [64, 20],
      [66, 74],
      [22, 76],
      [88, 36],
    ],
    extraGuides: [
      [3, 0],
      [1, 4],
    ],
  },
  'drones-exploration': {
    points: [
      [12, 30],
      [28, 62],
      [50, 78],
      [72, 62],
      [88, 30],
    ],
  },
  // 열역학: 중앙 방열 코어에서 4방향 방열 핀이 대칭으로 뻗는 방사형 격자
  thermodynamics: {
    points: [
      [12, 50],
      [50, 50],
      [50, 12],
      [88, 50],
      [50, 88],
    ],
    extraGuides: [
      [1, 3],
      [1, 4],
      [0, 2],
      [4, 0],
    ],
  },
  // 심부 추출: 중심 핵으로 3방향 시추 침이 수렴하는 쐐기형
  'core-extraction': {
    points: [
      [10, 22],
      [50, 56],
      [90, 22],
      [50, 6],
      [50, 90],
    ],
    extraGuides: [
      [0, 3],
      [0, 2],
    ],
  },
  // 궤도 동기화: 중앙 모선을 감싸고 공전하는 비대칭 타원 궤도
  'orbital-sync': {
    points: [
      [10, 60],
      [32, 14],
      [84, 24],
      [88, 78],
      [50, 50],
    ],
    extraGuides: [[3, 0]],
  },
  'gravity-control': {
    points: [
      [16, 22],
      [36, 36],
      [54, 58],
      [78, 78],
      [86, 44],
    ],
  },
  'metric-control': {
    points: [
      [14, 52],
      [48, 36],
      [86, 18],
      [48, 68],
      [86, 82],
    ],
    extraGuides: [[0, 3]],
  },
  'constant-tuning': {
    points: [
      [50, 12],
      [22, 40],
      [78, 40],
      [34, 66],
      [66, 66],
    ],
    extraGuides: [
      [0, 2],
      [1, 3],
      [2, 4],
      [1, 2],
    ],
  },
};

const TECH_NODE_MAP = new Map<string, TechNodeDefinition>(
  TECH_NODES.map((node) => [node.id, node]),
);

const TOTAL_NODE_COUNT = TECH_NODES.length;

const formatCompact = (value: Decimal | number): string => {
  const dec = value instanceof Decimal ? value : new Decimal(value);
  if (dec.lt(1_000)) {
    return new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(dec.toNumber());
  }
  if (dec.lt(1_000_000)) return `${(dec.toNumber() / 1_000).toFixed(1)}K`;
  if (dec.lt(1_000_000_000)) return `${(dec.toNumber() / 1_000_000).toFixed(2)}M`;
  if (dec.lt(1e12)) return `${(dec.toNumber() / 1e9).toFixed(2)}G`;
  return dec.toString();
};

const truncateLabel = (text: string, maxLen = 10): string =>
  text.length <= maxLen ? text : `${text.slice(0, maxLen - 1)}…`;

const renderCostChips = (
  state: GameState,
  costs: Partial<Record<ResourceId, Decimal | number>>,
  ownerKey: string,
): string =>
  RESOURCE_IDS.filter((id) => costs[id] !== undefined)
    .map((id) => {
      const raw = costs[id]!;
      const needed = raw instanceof Decimal ? raw : new Decimal(raw);
      const have = state.resources[id];
      const met = have.gte(needed);
      return `<span class="cost-chip" data-cost-owner="${ownerKey}" data-cost-res="${id}" data-cost-need="${needed.toString()}" data-met="${met}">
        <span class="cost-tick" aria-hidden="true"></span>
        ${renderResourceIconSvg(id, 'cost-res-svg')}
        <span class="chip-name">${RESOURCE_LABELS[id]}</span>
        <span class="chip-nums">
          <b class="chip-have" data-cost-have="${id}">${formatCompact(have)}</b>
          <span class="chip-sep">/</span>
          <b class="chip-need">${formatCompact(needed)}</b>
        </span>
      </span>`;
    })
    .join('');

// Circular Gear Hub + Right Star-Chart Geometry (viewBox="0 0 1000 450")
const HUB_CX = 216;
const HUB_CY = 225;
const HUB_R_IN = 30;
const HUB_R_OUT = 98;
const GEAR_ROOT_R = 106;
const GEAR_TIP_R = 114;
const FAN_START_DEG = -98;
const FAN_END_DEG = 98;
const FAN_R_IN = 124;
const FAN_R_OUT = 212;

const CONST_LEFT = 470;
const CONST_RIGHT = 966;
const CONST_TOP = 54;
const CONST_BOTTOM = 404;

const fmt = (n: number): string => n.toFixed(2);

const polar = (r: number, deg: number, cx = HUB_CX, cy = HUB_CY): [number, number] => {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
};

/** True circular arc annular sector path (ZERO octagons) */
const buildCircularArcSectorPath = (
  rIn: number,
  rOut: number,
  degStart: number,
  degEnd: number,
  cx = HUB_CX,
  cy = HUB_CY,
): string => {
  const largeArc = Math.abs(degEnd - degStart) > 180 ? 1 : 0;
  const [x1, y1] = polar(rOut, degStart, cx, cy);
  const [x2, y2] = polar(rOut, degEnd, cx, cy);
  const [x3, y3] = polar(rIn, degEnd, cx, cy);
  const [x4, y4] = polar(rIn, degStart, cx, cy);
  return [
    `M ${fmt(x1)} ${fmt(y1)}`,
    `A ${fmt(rOut)} ${fmt(rOut)} 0 ${largeArc} 1 ${fmt(x2)} ${fmt(y2)}`,
    `L ${fmt(x3)} ${fmt(y3)}`,
    `A ${fmt(rIn)} ${fmt(rIn)} 0 ${largeArc} 0 ${fmt(x4)} ${fmt(y4)}`,
    'Z',
  ].join(' ');
};

const buildCircularArcStrokePath = (
  r: number,
  degStart: number,
  degEnd: number,
  cx = HUB_CX,
  cy = HUB_CY,
): string => {
  const largeArc = Math.abs(degEnd - degStart) > 180 ? 1 : 0;
  const [x1, y1] = polar(r, degStart, cx, cy);
  const [x2, y2] = polar(r, degEnd, cx, cy);
  return `M ${fmt(x1)} ${fmt(y1)} A ${fmt(r)} ${fmt(r)} 0 ${largeArc} 1 ${fmt(x2)} ${fmt(y2)}`;
};

/** Precision circular involute brass gear wheel */
const buildCircularGearWheelPath = (
  teeth: number,
  rootR: number,
  tipR: number,
  cx = HUB_CX,
  cy = HUB_CY,
): string => {
  const pts: string[] = [];
  const step = 360 / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const base = i * step;
    const [x1, y1] = polar(rootR, base, cx, cy);
    const [x2, y2] = polar(tipR, base + step * 0.22, cx, cy);
    const [x3, y3] = polar(tipR, base + step * 0.52, cx, cy);
    const [x4, y4] = polar(rootR, base + step * 0.74, cx, cy);
    pts.push(
      `${i === 0 ? 'M' : 'L'} ${fmt(x1)} ${fmt(y1)} L ${fmt(x2)} ${fmt(y2)} L ${fmt(x3)} ${fmt(y3)} L ${fmt(x4)} ${fmt(y4)}`,
    );
  }
  return `${pts.join(' ')} Z`;
};

/** 4-point celestial starlight symbol */
const buildStarlightPath = (cx: number, cy: number, outerR: number, innerR: number): string => {
  const pts: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const rad = ((i * 45 - 90) * Math.PI) / 180;
    const x = cx + Math.cos(rad) * r;
    const y = cy + Math.sin(rad) * r;
    pts.push(`${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`);
  }
  return `${pts.join(' ')} Z`;
};

/** Tiny vector padlock SVG icon for locked circular epoch quadrants (no emoji text) */
const buildMiniPadlockSvg = (cx: number, cy: number): string => `
  <g class="epoch-lock-icon" aria-hidden="true">
    <path d="M ${fmt(cx - 3.5)} ${fmt(cy - 1)} V ${fmt(cy - 4)} A 3.5 3.5 0 0 1 ${fmt(cx + 3.5)} ${fmt(cy - 4)} V ${fmt(cy - 1)}" />
    <rect x="${fmt(cx - 5)}" y="${fmt(cy - 1)}" width="10" height="7.5" rx="1.2" />
  </g>
`;

/** Rotating brass crosshair reticle wrapping the currently selected star */
const buildStarReticleSvg = (cx: number, cy: number, r: number): string => {
  const b = 5.5;
  return `
    <g class="star-reticle-spin" style="transform-origin: ${fmt(cx)}px ${fmt(cy)}px" aria-hidden="true">
      <circle class="reticle-ring" cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" stroke-dasharray="6 6" />
      <line class="reticle-tick" x1="${fmt(cx)}" y1="${fmt(cy - r - b)}" x2="${fmt(cx)}" y2="${fmt(cy - r + 2)}" />
      <line class="reticle-tick" x1="${fmt(cx)}" y1="${fmt(cy + r - 2)}" x2="${fmt(cx)}" y2="${fmt(cy + r + b)}" />
      <line class="reticle-tick" x1="${fmt(cx - r - b)}" y1="${fmt(cy)}" x2="${fmt(cx - r + 2)}" y2="${fmt(cy)}" />
      <line class="reticle-tick" x1="${fmt(cx + r - 2)}" y1="${fmt(cy)}" x2="${fmt(cx + r + b)}" y2="${fmt(cy)}" />
    </g>
  `;
};

type EpochSectorSpec = {
  epochId: TechEpochId;
  startDeg: number;
  endDeg: number;
  needleDeg: number;
};

// Reading order: Top-Left (I), Top-Right (II), Bottom-Left (III), Bottom-Right (IV)
const EPOCH_SECTORS: readonly EpochSectorSpec[] = [
  { epochId: 'pioneer', startDeg: 183, endDeg: 267, needleDeg: 225 },
  { epochId: 'voyage', startDeg: 273, endDeg: 357, needleDeg: 315 },
  { epochId: 'ark', startDeg: 93, endDeg: 177, needleDeg: 135 },
  { epochId: 'tuning', startDeg: 3, endDeg: 87, needleDeg: 45 },
];

const EPOCH_NEEDLE_DEG: Record<TechEpochId, number> = {
  pioneer: 225,
  voyage: 315,
  ark: 135,
  tuning: 45,
};

/** Ambient faint background starfield dots for the right astronomical star chart */
const buildAmbientStarfieldSvg = (): string => {
  const dots: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    const sx = CONST_LEFT - 10 + ((i * 97 + 23) % (CONST_RIGHT - CONST_LEFT + 20));
    const sy = CONST_TOP - 16 + ((i * 53 + 17) % (CONST_BOTTOM - CONST_TOP + 32));
    const r = i % 5 === 0 ? 1.4 : i % 3 === 0 ? 1.0 : 0.7;
    const op = i % 4 === 0 ? '0.45' : '0.24';
    dots.push(`<circle class="bg-star-dot" cx="${sx}" cy="${sy}" r="${r}" opacity="${op}" />`);
  }
  return dots.join('');
};

const mapNormalizedPoint = (
  nx: number,
  ny: number,
  isConstantTree: boolean,
): [number, number] => {
  const x = CONST_LEFT + (nx / 100) * (CONST_RIGHT - CONST_LEFT);
  const topY = CONST_TOP + 12;
  const botY = isConstantTree ? CONST_BOTTOM - 36 : CONST_BOTTOM - 18;
  const y = topY + (ny / 100) * (botY - topY);
  return [x, y];
};

const buildOuterTreeArcMarkup = (
  epochId: TechEpochId,
  selectedTreeId: TechTreeId,
): { markup: string; selectedAnchor: [number, number] } => {
  const trees = getEpochTrees(epochId);
  const count = Math.max(1, trees.length);
  const totalSweep = FAN_END_DEG - FAN_START_DEG;
  const slotSpan = totalSweep / count;
  const gap = count === 1 ? 0 : 3.2;

  const outerRim = buildCircularArcStrokePath(FAN_R_OUT + 8, FAN_START_DEG, FAN_END_DEG);
  const innerRim = buildCircularArcStrokePath(FAN_R_OUT + 3, FAN_START_DEG, FAN_END_DEG);
  const backOuter = buildCircularArcStrokePath(FAN_R_OUT + 8, FAN_END_DEG + 4, FAN_START_DEG + 356);

  const ticks: string[] = [];
  for (let deg = FAN_START_DEG; deg <= FAN_END_DEG; deg += 5) {
    const isMajor = deg % 15 === 0;
    const [x1, y1] = polar(FAN_R_OUT + 4, deg);
    const [x2, y2] = polar(FAN_R_OUT + (isMajor ? 14 : 9), deg);
    ticks.push(
      `<line class="arc-degree-tick ${isMajor ? 'is-major' : ''}" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" />`,
    );
  }

  let selectedAnchor: [number, number] = polar(FAN_R_OUT + 8, 0);

  const wedges = trees
    .map((tree, idx) => {
      const degA = FAN_START_DEG + idx * slotSpan + gap / 2;
      const degB = FAN_START_DEG + (idx + 1) * slotSpan - gap / 2;
      const midDeg = (degA + degB) / 2;
      const outerD = buildCircularArcSectorPath(FAN_R_IN, FAN_R_OUT, degA, degB);
      const innerD = buildCircularArcSectorPath(FAN_R_IN + 4, FAN_R_OUT - 4, degA + 1, degB - 1);
      const stages = getTreeStages(tree.id);

      if (tree.id === selectedTreeId) {
        selectedAnchor = polar(FAN_R_OUT + 9, midDeg);
      }

      const [lblX, lblY] = polar(FAN_R_IN + 36, midDeg);
      const [cntX, cntY] = polar(FAN_R_IN + 64, midDeg);
      const [dotX, dotY] = polar(FAN_R_OUT - 10, degA + 5);

      return `
        <g
          class="tree-arc-wedge ${tree.id === selectedTreeId ? 'selected' : ''}"
          data-tree-select="${tree.id}"
          role="button"
          tabindex="0"
          aria-label="${tree.name}"
        >
          <path class="wedge-bg" d="${outerD}" />
          <path class="wedge-inner-hair" d="${innerD}" />
          <path class="wedge-frame" d="${outerD}" />
          <circle class="wedge-ready-dot" cx="${fmt(dotX)}" cy="${fmt(dotY)}" r="3.4" />
          <text class="wedge-name-txt" x="${fmt(lblX)}" y="${fmt(lblY)}">${SHORT_TREE_NAMES[tree.id]}</text>
          <text class="wedge-fill-txt" x="${fmt(cntX)}" y="${fmt(cntY)}" data-wedge-fill="${tree.id}">0/${stages.length}</text>
        </g>`;
    })
    .join('');

  return {
    selectedAnchor,
    markup: `
      <path class="hub-back-arc" d="${backOuter}" />
      <path class="fan-rim-inner" d="${innerRim}" />
      <path class="fan-rim-outer" d="${outerRim}" />
      ${ticks.join('')}
      <g class="tree-wedges-layer">${wedges}</g>
    `,
  };
};

const getConstSubCoords = (): [number, number][] =>
  COSMIC_CONSTANTS.map((_, i) => {
    const t = i / (COSMIC_CONSTANTS.length - 1);
    const x = CONST_LEFT + 28 + t * (CONST_RIGHT - CONST_LEFT - 56);
    const y = CONST_BOTTOM - 22 + Math.sin(t * Math.PI) * 14;
    return [x, y] as [number, number];
  });

const buildConstellationMarkup = (
  treeId: TechTreeId,
  selectedNodeId: string,
  selectedConstantId: CosmicConstantId | null,
  anchorPt: [number, number],
): string => {
  const treeMeta = getTreeMeta(treeId);
  const stages = getTreeStages(treeId);
  const layout = CONSTELLATION_LAYOUTS[treeId];
  const isConstantTree = treeId === 'constant-tuning';
  const isHullTree = treeId === 'megastructure-grid';

  const coords = stages.map((_, idx) => {
    const pt = layout.points[idx] ?? [50, 50];
    return mapNormalizedPoint(pt[0], pt[1], isConstantTree);
  });

  const firstPt = coords[0] ?? [CONST_LEFT + 40, HUB_CY];
  const conduitMidX = (anchorPt[0] + firstPt[0]) * 0.5;
  const conduitPath = `M ${fmt(anchorPt[0])} ${fmt(anchorPt[1])} C ${fmt(conduitMidX)} ${fmt(anchorPt[1])}, ${fmt(conduitMidX)} ${fmt(firstPt[1])}, ${fmt(firstPt[0] - 20)} ${fmt(firstPt[1])}`;

  // Subtle geometric silhouette guides completing each star-chart shape
  const extraGuidesMarkup = (layout.extraGuides ?? [])
    .map(([aIdx, bIdx]) => {
      const pA = coords[aIdx];
      const pB = coords[bIdx];
      if (!pA || !pB) return '';
      return `<line class="const-silhouette-guide" x1="${fmt(pA[0])}" y1="${fmt(pA[1])}" x2="${fmt(pB[0])}" y2="${fmt(pB[1])}" />`;
    })
    .join('');

  // Sequential progression edges with 3 live states: researched (#e0be72) | next (#4ea885 dashed) | locked (#5c4928)
  const edgesMarkup = stages
    .slice(1)
    .map((stage, i) => {
      const prevKey = makeTechNodeKey(treeId, stages[i]);
      const curKey = makeTechNodeKey(treeId, stage);
      const [x1, y1] = coords[i];
      const [x2, y2] = coords[i + 1];
      return `<line class="const-edge" data-const-edge="${prevKey}::${curKey}" data-edge-state="locked" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" />`;
    })
    .join('');

  // Starlight Nodes with Twinkling Star Emblem + Pure Stage Name + Level + Rotating Reticle (zero index prefixes)
  const nodesMarkup = stages
    .map((stage, idx) => {
      const key = makeTechNodeKey(treeId, stage);
      const def = TECH_NODE_MAP.get(key);
      const [nx, ny] = coords[idx];
      const isSelected = selectedConstantId === null && key === selectedNodeId;
      const shortName = truncateLabel(def?.name ?? '', isHullTree ? 7 : 10);
      const starOuterR = isHullTree ? 14 : 16.5;
      const starInnerR = isHullTree ? 5.2 : 6.2;
      const labelAbove = isHullTree && idx % 2 === 1 && ny < 240;
      const nameY = labelAbove ? ny - starOuterR - 18 : ny + starOuterR + 16;
      const lvY = labelAbove ? ny - starOuterR - 3 : ny + starOuterR + 32;

      return `
        <g
          class="star-node ${isSelected ? 'is-selected' : ''}"
          data-node-select="${key}"
          data-state="locked"
          role="button"
          tabindex="0"
          aria-label="${treeMeta.name} ${def?.name ?? ''}"
        >
          ${buildStarReticleSvg(nx, ny, starOuterR + 7)}
          <circle class="star-halo" cx="${fmt(nx)}" cy="${fmt(ny)}" r="${fmt(starOuterR + 3)}" />
          <path class="star-sparkle" d="${buildStarlightPath(nx, ny, starOuterR, starInnerR)}" />
          <circle class="star-core" cx="${fmt(nx)}" cy="${fmt(ny)}" r="${fmt(starInnerR * 0.72)}" />
          <circle class="star-pip" cx="${fmt(nx)}" cy="${fmt(ny)}" r="1.9" />
          <text class="star-name" x="${fmt(nx)}" y="${fmt(nameY)}">${shortName}</text>
          <text class="star-lv" x="${fmt(nx)}" y="${fmt(lvY)}" data-orb-lv="${key}"></text>
        </g>`;
    })
    .join('');

  // Optional 7 Cosmic Constants orbital sub-arc along bottom for constant-tuning
  let constantsMarkup = '';
  if (isConstantTree) {
    const constCoords = getConstSubCoords();

    const constLineD = constCoords
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`)
      .join(' ');

    const medallions = COSMIC_CONSTANTS.map((def, i) => {
      const [cx, cy] = constCoords[i];
      const isSelected = selectedConstantId === def.id;
      return `
        <g
          class="const-sub-node ${isSelected ? 'is-selected' : ''}"
          data-cosmic-select="${def.id}"
          data-state="locked"
          role="button"
          tabindex="0"
          aria-label="우주 상수 ${def.name}"
        >
          ${buildStarReticleSvg(cx, cy, 20)}
          <circle class="const-sub-ring" cx="${fmt(cx)}" cy="${fmt(cy)}" r="15" />
          <circle class="const-sub-core" cx="${fmt(cx)}" cy="${fmt(cy)}" r="11.5" />
          <text class="const-sub-sym" x="${fmt(cx)}" y="${fmt(cy)}">${def.symbol}</text>
          <text class="const-sub-lv" x="${fmt(cx)}" y="${fmt(cy + 26)}" data-const-lv="${def.id}">Lv.0</text>
        </g>`;
    }).join('');

    constantsMarkup = `
      <g class="orbital-constants-layer">
        <text class="const-sub-kicker" x="${CONST_LEFT + 8}" y="${CONST_BOTTOM - 48}">✦ 7대 물리 상수 무한 증축 궤도</text>
        <path class="const-silhouette-guide" d="${constLineD}" />
        ${medallions}
      </g>`;
  }

  return `
    <path class="conduit-beam" d="${conduitPath}" />
    <circle class="conduit-anchor" cx="${fmt(anchorPt[0])}" cy="${fmt(anchorPt[1])}" r="3.4" />
    <text class="const-canvas-header" x="${CONST_LEFT + 6}" y="34">✦ ${treeMeta.name}</text>
    <g class="const-guides-layer">${extraGuidesMarkup}</g>
    <g class="const-edges-layer">${edgesMarkup}</g>
    <g class="const-nodes-layer">${nodesMarkup}</g>
    ${constantsMarkup}
  `;
};

const buildTechStageSvgMarkup = (
  selectedEpochId: TechEpochId,
  selectedTreeId: TechTreeId,
  selectedNodeId: string,
  selectedConstantId: CosmicConstantId | null,
): string => {
  const gearWheelPath = buildCircularGearWheelPath(32, GEAR_ROOT_R, GEAR_TIP_R);
  const initialNeedleDeg = EPOCH_NEEDLE_DEG[selectedEpochId];

  const degreeTicks = Array.from({ length: 36 }, (_, i) => {
    const deg = i * 10;
    const isMajor = deg % 30 === 0;
    const [x1, y1] = polar(HUB_R_OUT + 2, deg);
    const [x2, y2] = polar(HUB_R_OUT + (isMajor ? 8 : 5), deg);
    return `<line class="gear-degree-tick ${isMajor ? 'is-major' : ''}" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" />`;
  }).join('');

  const quadrantsMarkup = EPOCH_SECTORS.map((sec) => {
    const epoch = TECH_EPOCHS.find((e) => e.id === sec.epochId)!;
    const outerD = buildCircularArcSectorPath(HUB_R_IN, HUB_R_OUT, sec.startDeg, sec.endDeg);
    const innerD = buildCircularArcSectorPath(
      HUB_R_IN + 3,
      HUB_R_OUT - 3,
      sec.startDeg + 1.5,
      sec.endDeg - 1.5,
    );
    const midDeg = (sec.startDeg + sec.endDeg) / 2;
    const [lx, ly] = polar(65, midDeg);

    return `
      <g
        class="epoch-sector ${epoch.id === selectedEpochId ? 'selected' : ''}"
        data-epoch-select="${epoch.id}"
        data-epoch-state="locked"
        role="button"
        tabindex="0"
        aria-label="${epoch.code} ${epoch.name}"
      >
        <path class="epoch-sector-bg" d="${outerD}" />
        <path class="epoch-sector-hair" d="${innerD}" />
        <path class="epoch-sector-frame" d="${outerD}" />
        <text class="epoch-sector-roman" x="${fmt(lx)}" y="${fmt(ly - 17)}">${epoch.roman}</text>
        <text class="epoch-sector-name" x="${fmt(lx)}" y="${fmt(ly)}">${epoch.name}</text>
        <text class="epoch-sector-sub" x="${fmt(lx)}" y="${fmt(ly + 17)}" data-epoch-sub="${epoch.id}"></text>
        ${buildMiniPadlockSvg(lx, ly + 16)}
      </g>`;
  }).join('');

  const outerArc = buildOuterTreeArcMarkup(selectedEpochId, selectedTreeId);
  const constellation = buildConstellationMarkup(
    selectedTreeId,
    selectedNodeId,
    selectedConstantId,
    outerArc.selectedAnchor,
  );

  // Subtle concentric astronomical arcs behind the right Constellation Canvas
  const bgArcs = [295, 425, 555, 685]
    .map((r) => `<path class="chart-bg-arc" d="${buildCircularArcStrokePath(r, -46, 46)}" />`)
    .join('');

  return `
    <svg
      class="tech-constellation-svg"
      viewBox="0 0 1000 450"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="원형 톱니 시대 허브 및 기술 트리 성도"
    >
      <defs>
        <linearGradient id="techNeedleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#8f6e32" />
          <stop offset="55%" stop-color="#e0be72" />
          <stop offset="100%" stop-color="#f8e8be" />
        </linearGradient>
      </defs>

      <!-- Right Dark Astronomical Star-Chart Canvas -->
      <rect class="const-canvas-bg" x="456" y="14" width="530" height="422" rx="3" />
      <g class="const-bg-guides" aria-hidden="true">
        ${bgArcs}
        <line class="chart-equator" x1="456" y1="${HUB_CY}" x2="986" y2="${HUB_CY}" />
        ${buildAmbientStarfieldSvg()}
      </g>

      <!-- Outer Concentric Tree Fan Arc -->
      <g data-outer-arc-layer>
        ${outerArc.markup}
      </g>

      <!-- Right 13-Unique Constellation Layer -->
      <g data-constellation-layer>
        ${constellation}
      </g>

      <!-- Left Circular Brass Gear Wheel & 4-Epoch Concentric Hub (ZERO Octagons) -->
      <g class="circular-gear-hub">
        <g
          class="gear-hub-rotor"
          data-hub-gear
          style="transform: rotate(${initialNeedleDeg}deg)"
          aria-hidden="true"
        >
          <path class="hub-gear-teeth" d="${gearWheelPath}" />
          <circle class="hub-gear-collar" cx="${HUB_CX}" cy="${HUB_CY}" r="${GEAR_ROOT_R - 4}" />
          ${degreeTicks}
        </g>

        <circle class="hub-outer-bezel" cx="${HUB_CX}" cy="${HUB_CY}" r="${HUB_R_OUT + 2}" />
        <circle class="hub-inner-bezel" cx="${HUB_CX}" cy="${HUB_CY}" r="${HUB_R_IN - 2}" />
        <line class="hub-axis-hair" x1="${HUB_CX - HUB_R_OUT}" y1="${HUB_CY}" x2="${HUB_CX + HUB_R_OUT}" y2="${HUB_CY}" />
        <line class="hub-axis-hair" x1="${HUB_CX}" y1="${HUB_CY - HUB_R_OUT}" x2="${HUB_CX}" y2="${HUB_CY + HUB_R_OUT}" />

        ${quadrantsMarkup}

        <!-- Rotating Central Brass Compass Needle -->
        <g
          class="hub-needle-group"
          data-compass-needle
          style="transform: rotate(${initialNeedleDeg}deg)"
          aria-hidden="true"
        >
          <polygon
            class="hub-needle-tail"
            points="${HUB_CX - 26},${HUB_CY} ${HUB_CX - 10},${HUB_CY - 4} ${HUB_CX},${HUB_CY} ${HUB_CX - 10},${HUB_CY + 4}"
          />
          <polygon
            class="hub-needle-blade"
            points="${HUB_CX},${HUB_CY - 4.8} ${HUB_CX + 90},${HUB_CY} ${HUB_CX},${HUB_CY + 4.8}"
          />
          <line class="hub-needle-spine" x1="${HUB_CX - 20}" y1="${HUB_CY}" x2="${HUB_CX + 84}" y2="${HUB_CY}" />
        </g>

        <!-- Circular Central Pivot Core -->
        <g class="hub-pivot-core" aria-hidden="true">
          <circle class="hub-pivot-outer" cx="${HUB_CX}" cy="${HUB_CY}" r="26" />
          <circle class="hub-pivot-inner" cx="${HUB_CX}" cy="${HUB_CY}" r="22" />
          <text class="hub-pivot-val" x="${HUB_CX}" y="${HUB_CY}" data-total-fill>0/${TOTAL_NODE_COUNT}</text>
        </g>
      </g>
    </svg>
  `;
};

export type FeaturePanelsOptions = {
  onRequestClose?: () => void;
};

export type FeaturePanelsHandle = {
  element: HTMLElement;
  sync: () => void;
  hasAnyAffordable: () => boolean;
  getAffordableCount: () => number;
  dispose: () => void;
};

export const mountFeaturePanels = (
  state: GameState,
  onStateMutated: () => void,
  options: FeaturePanelsOptions = {},
): FeaturePanelsHandle => {
  const wrapper = document.createElement('section');
  wrapper.className = 'tech-shutter-inner';
  wrapper.setAttribute('aria-label', '기술 트리');

  let selectedEpochId: TechEpochId = 'pioneer';
  let selectedTreeId: TechTreeId = getEpochTrees('pioneer')[0].id;
  let selectedNodeId: string = makeTechNodeKey(selectedTreeId, getTreeStages(selectedTreeId)[0]);
  let selectedConstantId: CosmicConstantId | null = null;
  let currentNeedleAngle = EPOCH_NEEDLE_DEG[selectedEpochId];
  let renderedArcEpochId: TechEpochId = selectedEpochId;
  let renderedTrackTreeId: TechTreeId = selectedTreeId;
  let lastReadoutSignature = '';
  let cachedAffordableCount = 0;

  const pickBestNodeForTree = (treeId: TechTreeId): string => {
    const stages = getTreeStages(treeId);
    let firstAffordableNew: string | null = null;
    let firstAffordableAny: string | null = null;
    let highestUnlocked: string | null = null;

    for (const stage of stages) {
      const key = makeTechNodeKey(treeId, stage);
      const node = TECH_NODE_MAP.get(key);
      if (!node) continue;
      const lv = state.techLevels[node.id] ?? 0;
      const unlocked = isTechNodeUnlocked(state, node);
      const affordable = canUpgradeTechNode(state, node);

      if (unlocked) highestUnlocked = key;
      if (!firstAffordableNew && affordable && lv === 0) firstAffordableNew = key;
      if (!firstAffordableAny && affordable) firstAffordableAny = key;
    }

    return (
      firstAffordableNew ??
      firstAffordableAny ??
      highestUnlocked ??
      makeTechNodeKey(treeId, stages[0])
    );
  };

  const buildMobileStripMarkup = (): string => {
    const epochBtns = TECH_EPOCHS.map((epoch) => {
      const unlocked = isEpochUnlocked(state, epoch.id);
      const selected = epoch.id === selectedEpochId;
      return `
        <button
          type="button"
          class="mobile-epoch-pill ${selected ? 'selected' : ''} ${unlocked ? '' : 'is-locked'}"
          data-epoch-select="${epoch.id}"
        >
          <span class="pill-idx">${epoch.roman}</span>
          <span>${epoch.name}</span>
        </button>`;
    }).join('');

    const treeBtns = getEpochTrees(selectedEpochId)
      .map(
        (tree) => `
          <button
            type="button"
            class="mobile-tree-pill ${tree.id === selectedTreeId ? 'selected' : ''}"
            data-tree-select="${tree.id}"
          >
            <span>${SHORT_TREE_NAMES[tree.id]}</span>
          </button>`,
      )
      .join('');

    const stageBtns = getTreeStages(selectedTreeId)
      .map((stage) => {
        const key = makeTechNodeKey(selectedTreeId, stage);
        const def = TECH_NODE_MAP.get(key);
        const lv = state.techLevels[key] ?? 0;
        return `
          <button
            type="button"
            class="mobile-stage-pill ${selectedConstantId === null && key === selectedNodeId ? 'selected' : ''} ${lv > 0 ? 'has-lv' : ''}"
            data-node-select="${key}"
          >
            <span>${truncateLabel(def?.name ?? '', 7)}</span>
            ${lv > 0 ? `<small>Lv.${lv}</small>` : ''}
          </button>`;
      })
      .join('');

    return `
      <div class="mobile-epoch-row">${epochBtns}</div>
      <div class="mobile-tree-row">${treeBtns}</div>
      <div class="mobile-stage-row">${stageBtns}</div>
    `;
  };

  wrapper.innerHTML = `
    <header class="shutter-topbar">
      <div class="shutter-title-group">
        <span class="shutter-glyph" aria-hidden="true">⚙</span>
        <strong class="shutter-title">기술 트리</strong>
        <span class="shutter-breadcrumb" data-shutter-breadcrumb>EPOCH I · 개척기 // 채굴</span>
        <span class="shutter-count-pill" data-shutter-count>0/${TOTAL_NODE_COUNT}</span>
      </div>
      <div class="shutter-right-group">
        <button type="button" class="shutter-close-btn" data-shutter-close>✕ 닫기</button>
      </div>
    </header>

    <div class="shutter-constellation-stage">
      <div class="constellation-svg-wrap" data-radial-mount>
        ${buildTechStageSvgMarkup(selectedEpochId, selectedTreeId, selectedNodeId, selectedConstantId)}
      </div>
      <div class="mobile-tree-strip" data-mobile-strip aria-label="모바일 시대 및 노드 선택">
        ${buildMobileStripMarkup()}
      </div>
    </div>

    <div class="micrometer-host" data-tech-detail></div>
  `;

  const radialMount = wrapper.querySelector<HTMLElement>('[data-radial-mount]')!;
  const outerArcLayer = radialMount.querySelector<SVGGElement>('[data-outer-arc-layer]')!;
  const constellationLayer = radialMount.querySelector<SVGGElement>('[data-constellation-layer]')!;
  const hubGearRotor = radialMount.querySelector<SVGGElement>('[data-hub-gear]');
  const compassNeedle = radialMount.querySelector<SVGGElement>('[data-compass-needle]');
  const totalFillLabel = radialMount.querySelector<SVGTextElement>('[data-total-fill]');
  const shutterBreadcrumb = wrapper.querySelector<HTMLElement>('[data-shutter-breadcrumb]')!;
  const shutterCountPill = wrapper.querySelector<HTMLElement>('[data-shutter-count]')!;
  const mobileStrip = wrapper.querySelector<HTMLElement>('[data-mobile-strip]')!;
  const techDetailBox = wrapper.querySelector<HTMLElement>('[data-tech-detail]')!;

  const epochSectorGroups = new Map<TechEpochId, SVGGElement>();
  const epochSubLabels = new Map<TechEpochId, SVGTextElement>();
  radialMount.querySelectorAll<SVGGElement>('[data-epoch-select]').forEach((g) => {
    const id = g.getAttribute('data-epoch-select') as TechEpochId | null;
    if (id) epochSectorGroups.set(id, g);
  });
  radialMount.querySelectorAll<SVGTextElement>('[data-epoch-sub]').forEach((txt) => {
    const id = txt.getAttribute('data-epoch-sub') as TechEpochId | null;
    if (id) epochSubLabels.set(id, txt);
  });

  const wedgeGroups = new Map<TechTreeId, SVGGElement>();
  const wedgeFillLabels = new Map<TechTreeId, SVGTextElement>();
  const starNodeGroups = new Map<string, SVGGElement>();
  const starNodePrevState = new Map<string, string>();
  const starNodeLvLabels = new Map<string, SVGTextElement>();
  const constEdges = new Map<string, SVGElement>();
  const constSubGroups = new Map<CosmicConstantId, SVGGElement>();
  const constSubLvLabels = new Map<CosmicConstantId, SVGTextElement>();

  const bindOuterArcRefs = (): void => {
    wedgeGroups.clear();
    wedgeFillLabels.clear();
    outerArcLayer.querySelectorAll<SVGGElement>('[data-tree-select]').forEach((g) => {
      const id = g.getAttribute('data-tree-select') as TechTreeId | null;
      if (id) wedgeGroups.set(id, g);
    });
    outerArcLayer.querySelectorAll<SVGTextElement>('[data-wedge-fill]').forEach((txt) => {
      const id = txt.getAttribute('data-wedge-fill') as TechTreeId | null;
      if (id) wedgeFillLabels.set(id, txt);
    });
  };

  const bindConstellationRefs = (): void => {
    starNodeGroups.clear();
    starNodePrevState.clear();
    starNodeLvLabels.clear();
    constEdges.clear();
    constSubGroups.clear();
    constSubLvLabels.clear();

    constellationLayer.querySelectorAll<SVGGElement>('[data-node-select]').forEach((g) => {
      const key = g.getAttribute('data-node-select');
      if (key) starNodeGroups.set(key, g);
    });
    constellationLayer.querySelectorAll<SVGTextElement>('[data-orb-lv]').forEach((el) => {
      const key = el.getAttribute('data-orb-lv');
      if (key) starNodeLvLabels.set(key, el);
    });
    constellationLayer.querySelectorAll<SVGElement>('[data-const-edge]').forEach((el) => {
      const key = el.getAttribute('data-const-edge');
      if (key) constEdges.set(key, el);
    });
    constellationLayer.querySelectorAll<SVGGElement>('[data-cosmic-select]').forEach((g) => {
      const id = g.getAttribute('data-cosmic-select') as CosmicConstantId | null;
      if (id) constSubGroups.set(id, g);
    });
    constellationLayer.querySelectorAll<SVGTextElement>('[data-const-lv]').forEach((el) => {
      const id = el.getAttribute('data-const-lv') as CosmicConstantId | null;
      if (id) constSubLvLabels.set(id, el);
    });
  };

  bindOuterArcRefs();
  bindConstellationRefs();

  const getSelectedTreeAnchor = (epochId: TechEpochId, treeId: TechTreeId): [number, number] => {
    const trees = getEpochTrees(epochId);
    const count = Math.max(1, trees.length);
    const idx = Math.max(0, trees.findIndex((t) => t.id === treeId));
    const slotSpan = (FAN_END_DEG - FAN_START_DEG) / count;
    const midDeg = FAN_START_DEG + (idx + 0.5) * slotSpan;
    return polar(FAN_R_OUT + 9, midDeg);
  };

  const rotateGearAndNeedle = (epochId: TechEpochId): void => {
    const target = EPOCH_NEEDLE_DEG[epochId];
    const delta = ((((target - currentNeedleAngle) % 360) + 540) % 360) - 180;
    currentNeedleAngle += delta;
    if (compassNeedle) compassNeedle.style.transform = `rotate(${currentNeedleAngle}deg)`;
    if (hubGearRotor) hubGearRotor.style.transform = `rotate(${currentNeedleAngle}deg)`;
  };

  const updateBreadcrumb = (): void => {
    const epoch = TECH_EPOCHS.find((e) => e.id === selectedEpochId) ?? TECH_EPOCHS[0];
    const text = `${epoch.code} · ${epoch.name} // ${SHORT_TREE_NAMES[selectedTreeId]}`;
    if (shutterBreadcrumb.textContent !== text) {
      shutterBreadcrumb.textContent = text;
    }
  };

  const syncSelectionHighlight = (): void => {
    for (const [id, group] of epochSectorGroups.entries()) {
      group.classList.toggle('selected', id === selectedEpochId);
    }
    for (const [id, group] of wedgeGroups.entries()) {
      group.classList.toggle('selected', id === selectedTreeId);
    }
    for (const [id, group] of starNodeGroups.entries()) {
      group.classList.toggle('is-selected', selectedConstantId === null && id === selectedNodeId);
    }
    for (const [id, group] of constSubGroups.entries()) {
      group.classList.toggle('is-selected', selectedConstantId === id);
    }
    mobileStrip.querySelectorAll<HTMLButtonElement>('[data-epoch-select]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.epochSelect === selectedEpochId);
    });
    mobileStrip.querySelectorAll<HTMLButtonElement>('[data-tree-select]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.treeSelect === selectedTreeId);
    });
    mobileStrip.querySelectorAll<HTMLButtonElement>('[data-node-select]').forEach((btn) => {
      btn.classList.toggle(
        'selected',
        selectedConstantId === null && btn.dataset.nodeSelect === selectedNodeId,
      );
    });
  };

  const rebuildArcAndConstellation = (forceArc: boolean, forceConstellation: boolean): void => {
    let anchor = getSelectedTreeAnchor(selectedEpochId, selectedTreeId);
    if (forceArc || renderedArcEpochId !== selectedEpochId) {
      renderedArcEpochId = selectedEpochId;
      const built = buildOuterTreeArcMarkup(selectedEpochId, selectedTreeId);
      outerArcLayer.innerHTML = built.markup;
      anchor = built.selectedAnchor;
      bindOuterArcRefs();
    }
    if (forceConstellation || renderedTrackTreeId !== selectedTreeId || forceArc) {
      renderedTrackTreeId = selectedTreeId;
      constellationLayer.innerHTML = buildConstellationMarkup(
        selectedTreeId,
        selectedNodeId,
        selectedConstantId,
        anchor,
      );
      bindConstellationRefs();
    }
    mobileStrip.innerHTML = buildMobileStripMarkup();
    updateBreadcrumb();
  };

  const computeReadoutSignature = (): string => {
    if (selectedConstantId) {
      const lv = getCosmicConstantLevel(state, selectedConstantId);
      const maxLv = getCosmicConstantMaxLevel(state);
      return `cc:${selectedConstantId}:${lv}:${maxLv}`;
    }
    const node = TECH_NODE_MAP.get(selectedNodeId);
    if (!node) return '';
    const lv = state.techLevels[node.id] ?? 0;
    const unlocked = isTechNodeUnlocked(state, node) ? '1' : '0';
    return `node:${node.id}:${lv}:${unlocked}`;
  };

  const HORIZON_RULE_HTML = `
    <div class="horizon-rule" aria-hidden="true">
      <span class="horizon-ticks"></span>
      <span class="horizon-diamond">◆</span>
    </div>
  `;

  const MICRO_STAR_EMBLEM_SVG = `
    <svg class="micro-emblem-svg" viewBox="0 0 36 36" aria-hidden="true">
      <circle class="emblem-outer" cx="18" cy="18" r="15.5" />
      <circle class="emblem-inner" cx="18" cy="18" r="11.5" stroke-dasharray="3 3" />
      <path class="emblem-star" d="M18 5.5 L20.4 15.6 L30.5 18 L20.4 20.4 L18 30.5 L15.6 20.4 L5.5 18 L15.6 15.6 Z" />
      <circle class="emblem-pip" cx="18" cy="18" r="2.2" />
    </svg>
  `;

  /** Bottom Engraved Horizon Telemetry (Borderless Astrolabe Integration, Zero Scroll) */
  const renderMicrometerReadout = (): void => {
    syncSelectionHighlight();
    lastReadoutSignature = computeReadoutSignature();

    if (selectedConstantId) {
      const def =
        COSMIC_CONSTANTS.find((c) => c.id === selectedConstantId) ?? COSMIC_CONSTANTS[0];
      const unlocked = isConstantTuningUnlocked(state);
      const maxLv = getCosmicConstantMaxLevel(state);
      const lv = getCosmicConstantLevel(state, def.id);
      const atCap = unlocked && Number.isFinite(maxLv) && lv >= maxLv;
      const costs = getCosmicConstantCosts(state, def.id);
      const affordable = canUpgradeCosmicConstant(state, def.id);
      const statusClass = !unlocked ? 'is-locked' : affordable ? 'is-ready' : 'is-active';
      const capLabel = !unlocked
        ? `Lv.${lv}`
        : Number.isFinite(maxLv)
          ? `Lv.${lv}/${maxLv}`
          : `Lv.${lv} · ∞`;

      techDetailBox.innerHTML = `
        <div class="micrometer-readout ${statusClass}">
          ${HORIZON_RULE_HTML}
          <div class="micro-row-body">
            <div class="micro-left">
              <span class="micro-emblem is-const" aria-hidden="true">
                <strong>${def.symbol}</strong>
              </span>
              <div class="micro-copy">
                <div class="micro-title-line">
                  <h3 class="micro-title">${def.name}</h3>
                  <span class="level-pill ${lv > 0 ? 'has-level' : ''}">${capLabel}</span>
                  <span class="micro-bonus-tag">${def.formatBonus(lv)}</span>
                </div>
                <p class="micro-desc">${def.effectSummary}</p>
              </div>
            </div>

            <div class="micro-center">
              ${
                !unlocked
                  ? `<span class="gate-chip" data-met="false">[×] 상수 조율 1단계 개방 필요</span>`
                  : atCap
                    ? `<span class="gate-chip" data-met="false">[×] 현재 상수 상한(Lv.${maxLv}) 도달 — 계량력 제어·상수 조율 상위 단계 개방으로 상한 확장</span>`
                    : `<div class="chip-row">${renderCostChips(state, costs, `cosmic:${def.id}`)}</div>`
              }
            </div>

            <div class="micro-right">
              <button
                type="button"
                class="micro-latch-btn ${affordable ? 'is-ready is-unlock-btn' : ''}"
                data-cosmic-up="${def.id}"
                ${affordable ? '' : 'disabled'}
              >
                ${
                  !unlocked
                    ? `<span class="latch-text">잠김</span>`
                    : atCap
                      ? `<span class="latch-text">상한 도달</span>`
                      : `<span class="latch-pilot" aria-hidden="true"></span><span class="latch-dia" aria-hidden="true">◇</span><span class="latch-text">상수 증축</span><span class="latch-dia" aria-hidden="true">◇</span>`
                }
              </button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const node = TECH_NODE_MAP.get(selectedNodeId)!;
    const stages = getTreeStages(node.treeId);
    const stageIdx = stages.indexOf(node.stage);
    const prevNodeKey = stageIdx > 0 ? makeTechNodeKey(node.treeId, stages[stageIdx - 1]) : null;
    const nextNodeKey =
      stageIdx >= 0 && stageIdx < stages.length - 1
        ? makeTechNodeKey(node.treeId, stages[stageIdx + 1])
        : null;

    const level = state.techLevels[node.id] ?? 0;
    const unlocked = isTechNodeUnlocked(state, node);
    const affordable = canUpgradeTechNode(state, node);
    const costs = getTechUpgradeCosts(node, level, state);

    let hullInlineNote = '';
    if (node.treeId === 'megastructure-grid') {
      const spec = getHullStageSpec(node.stage);
      const autoTier = getAutoExpansionTier(level, node.stage);
      hullInlineNote =
        node.stage === 12
          ? `<span class="micro-hull-tag">무한 증축 T${autoTier} (다음 Lv.${getNextTier12MilestoneLevel(level)})</span>`
          : `<span class="micro-hull-tag">×${formatCompact(spec.multiplier)} · 자동증축 ${autoTier}/3</span>`;
    }

    const statusClass = !unlocked
      ? 'is-locked'
      : affordable
        ? 'is-ready'
        : level >= 10
          ? 'is-milestone'
          : level >= 1
            ? 'is-active'
            : 'is-unlocked';

    const centerContent = unlocked
      ? `<div class="chip-row">${renderCostChips(state, costs, node.id)}</div>`
      : `<div class="gate-row">
          ${node.requirements
            .map((req) => {
              const met = checkRequirementMet(state, req);
              return `<span class="gate-chip" data-met="${met}">${met ? '[+]' : '[×]'} ${req.label}</span>`;
            })
            .join('')}
        </div>`;

    const actionLabel = !unlocked ? '잠김' : level === 0 ? '연구 개방' : '단계 강화';

    techDetailBox.innerHTML = `
      <div class="micrometer-readout ${statusClass}" data-inst-node="${node.id}">
        ${HORIZON_RULE_HTML}
        <div class="micro-row-body">
          <div class="micro-left">
            <span class="micro-emblem" aria-hidden="true">${MICRO_STAR_EMBLEM_SVG}</span>
            <div class="micro-copy">
              <div class="micro-title-line">
                <h3 class="micro-title">${node.name}</h3>
                <span class="level-pill ${level > 0 ? 'has-level' : ''}">Lv.${level}</span>
                ${hullInlineNote}
              </div>
              <p class="micro-desc">${node.effectSummary || '기초 관측 및 함선 계통 모듈'}</p>
            </div>
          </div>

          <div class="micro-center">
            ${centerContent}
          </div>

          <div class="micro-right">
            <div class="micro-steppers">
              <button
                type="button"
                class="micro-step-btn"
                data-node-step="${prevNodeKey ?? ''}"
                ${prevNodeKey ? '' : 'disabled'}
                aria-label="이전 단계"
              >◀</button>
              <button
                type="button"
                class="micro-step-btn"
                data-node-step="${nextNodeKey ?? ''}"
                ${nextNodeKey ? '' : 'disabled'}
                aria-label="다음 단계"
              >▶</button>
            </div>
            <button
              type="button"
              class="micro-latch-btn ${affordable ? 'is-ready' : ''} ${level === 0 && unlocked ? 'is-unlock-btn' : ''}"
              data-tech-up="${node.id}"
              ${affordable ? '' : 'disabled'}
            >
              ${
                unlocked
                  ? `<span class="latch-pilot" aria-hidden="true"></span><span class="latch-dia" aria-hidden="true">◇</span><span class="latch-text">${actionLabel}</span><span class="latch-dia" aria-hidden="true">◇</span>`
                  : `<span class="latch-text">${actionLabel}</span>`
              }
            </button>
          </div>
        </div>
      </div>
    `;
  };

  const selectEpoch = (epochId: TechEpochId): void => {
    if (!isEpochUnlocked(state, epochId)) {
      return;
    }

    if (selectedEpochId !== epochId) {
      selectedEpochId = epochId;
      selectedConstantId = null;
      const trees = getEpochTrees(epochId);
      selectedTreeId = trees[0].id;
      selectedNodeId = pickBestNodeForTree(selectedTreeId);
      rotateGearAndNeedle(epochId);
      rebuildArcAndConstellation(true, true);
      renderMicrometerReadout();
      sync();
    }
  };

  const selectTree = (treeId: TechTreeId): void => {
    selectedTreeId = treeId;
    selectedConstantId = null;
    selectedNodeId = pickBestNodeForTree(treeId);
    rebuildArcAndConstellation(false, true);
    renderMicrometerReadout();
    sync();
  };

  const selectNode = (nodeKey: string): void => {
    const node = TECH_NODE_MAP.get(nodeKey);
    if (!node) return;
    selectedConstantId = null;
    const treeChanged = selectedTreeId !== node.treeId;
    selectedTreeId = node.treeId;
    selectedNodeId = nodeKey;
    if (treeChanged) {
      rebuildArcAndConstellation(false, true);
    } else {
      mobileStrip.innerHTML = buildMobileStripMarkup();
    }
    renderMicrometerReadout();
    sync();
  };

  const handleInteraction = (target: Element): void => {
    if (target.closest('[data-shutter-close]')) {
      options.onRequestClose?.();
      return;
    }

    const epochEl = target.closest('[data-epoch-select]');
    const epochId = epochEl?.getAttribute('data-epoch-select') as TechEpochId | null;
    if (epochId) {
      selectEpoch(epochId);
      return;
    }

    const stepBtn = target.closest<HTMLButtonElement>('[data-node-step]');
    if (stepBtn?.dataset.nodeStep) {
      selectNode(stepBtn.dataset.nodeStep);
      return;
    }

    const constSelEl = target.closest('[data-cosmic-select]');
    const constSelId = constSelEl?.getAttribute('data-cosmic-select') as CosmicConstantId | null;
    if (constSelId) {
      selectedConstantId = constSelId;
      renderMicrometerReadout();
      sync();
      return;
    }

    const nodeEl = target.closest('[data-node-select]');
    const nodeKey = nodeEl?.getAttribute('data-node-select');
    if (nodeKey) {
      selectNode(nodeKey);
      return;
    }

    const wedgeEl = target.closest('[data-tree-select]');
    const treeId = wedgeEl?.getAttribute('data-tree-select') as TechTreeId | null;
    if (treeId) {
      selectTree(treeId);
      return;
    }

    const techBtn = target.closest<HTMLButtonElement>('[data-tech-up]');
    if (techBtn?.dataset.techUp && upgradeTechNode(state, techBtn.dataset.techUp)) {
      renderMicrometerReadout();
      onStateMutated();
      return;
    }

    const cosmicBtn = target.closest<HTMLButtonElement>('[data-cosmic-up]');
    if (
      cosmicBtn?.dataset.cosmicUp &&
      upgradeCosmicConstant(state, cosmicBtn.dataset.cosmicUp as CosmicConstantId)
    ) {
      renderMicrometerReadout();
      onStateMutated();
    }
  };

  const handleClick = (event: MouseEvent): void => {
    if (event.target instanceof Element) handleInteraction(event.target);
  };

  const handleDblClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const nodeEl = event.target.closest('[data-node-select]');
    const nodeKey = nodeEl?.getAttribute('data-node-select');
    if (nodeKey && upgradeTechNode(state, nodeKey)) {
      selectNode(nodeKey);
      onStateMutated();
      return;
    }
    const constEl = event.target.closest('[data-cosmic-select]');
    const cid = constEl?.getAttribute('data-cosmic-select') as CosmicConstantId | null;
    if (cid && upgradeCosmicConstant(state, cid)) {
      selectedConstantId = cid;
      renderMicrometerReadout();
      onStateMutated();
    }
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
      if (
        wrapper.contains(event.target) &&
        event.target.closest('[data-node-select], [data-tree-select], [data-epoch-select], [data-cosmic-select]')
      ) {
        event.preventDefault();
        handleInteraction(event.target);
      }
    }
  };

  wrapper.addEventListener('click', handleClick);
  wrapper.addEventListener('dblclick', handleDblClick);
  wrapper.addEventListener('keydown', handleKeyDown);
  selectedNodeId = pickBestNodeForTree(selectedTreeId);
  rebuildArcAndConstellation(true, true);
  renderMicrometerReadout();

  const sync = (): void => {
    if (!isEpochUnlocked(state, selectedEpochId)) {
      selectedEpochId = 'pioneer';
      selectedTreeId = getEpochTrees('pioneer')[0].id;
      selectedConstantId = null;
      selectedNodeId = pickBestNodeForTree(selectedTreeId);
      rotateGearAndNeedle(selectedEpochId);
      rebuildArcAndConstellation(true, true);
      renderMicrometerReadout();
    }

    let totalFilledStages = 0;
    let affordableCount = 0;

    for (const epoch of TECH_EPOCHS) {
      const unlocked = isEpochUnlocked(state, epoch.id);
      const epochTrees = getEpochTrees(epoch.id);
      let epochFilled = 0;
      let epochTotal = 0;
      let epochAnyAffordable = false;

      for (const tree of epochTrees) {
        const stages = getTreeStages(tree.id);
        epochTotal += stages.length;
        let filledCount = 0;
        let treeAnyAffordable = false;

        for (let i = 0; i < stages.length; i += 1) {
          const stage = stages[i];
          const key = makeTechNodeKey(tree.id, stage);
          const node = TECH_NODE_MAP.get(key)!;
          const level = state.techLevels[node.id] ?? 0;
          const nodeUnlocked = isTechNodeUnlocked(state, node);
          const affordable = canUpgradeTechNode(state, node);

          if (level >= 1) {
            filledCount += 1;
            epochFilled += 1;
            totalFilledStages += 1;
          }
          if (affordable) {
            treeAnyAffordable = true;
            epochAnyAffordable = true;
            if (unlocked) affordableCount += 1;
          }

          if (tree.id === selectedTreeId) {
            const nextState =
              level >= 10
                ? 'milestone'
                : level >= 1
                  ? 'filled'
                  : affordable
                    ? 'ready'
                    : nodeUnlocked
                      ? 'unlocked'
                      : 'locked';

            if (starNodePrevState.get(key) !== nextState) {
              starNodePrevState.set(key, nextState);
              starNodeGroups.get(key)?.setAttribute('data-state', nextState);
            }

            const lvEl = starNodeLvLabels.get(key);
            const nextLvText = level >= 1 ? `Lv.${level}` : '';
            if (lvEl && lvEl.textContent !== nextLvText) {
              lvEl.textContent = nextLvText;
            }

            if (i > 0) {
              const prevKey = makeTechNodeKey(tree.id, stages[i - 1]);
              const prevLv = state.techLevels[prevKey] ?? 0;
              const edgeEl = constEdges.get(`${prevKey}::${key}`);
              if (edgeEl) {
                const edgeState =
                  prevLv >= 1 && level >= 1
                    ? 'researched'
                    : prevLv >= 1 && (nodeUnlocked || affordable)
                      ? 'next'
                      : 'locked';
                if (edgeEl.getAttribute('data-edge-state') !== edgeState) {
                  edgeEl.setAttribute('data-edge-state', edgeState);
                }
              }
            }
          }
        }

        if (epoch.id === selectedEpochId) {
          wedgeGroups.get(tree.id)?.classList.toggle('has-upgrade', treeAnyAffordable);
          const pill = mobileStrip.querySelector<HTMLButtonElement>(`[data-tree-select="${tree.id}"]`);
          pill?.classList.toggle('has-upgrade', treeAnyAffordable);

          const label = wedgeFillLabels.get(tree.id);
          const nextFillText = `${filledCount}/${stages.length}`;
          if (label && label.textContent !== nextFillText) {
            label.textContent = nextFillText;
          }
        }
      }

      const sector = epochSectorGroups.get(epoch.id);
      if (sector) {
        const nextEpochState = !unlocked
          ? 'locked'
          : epoch.id === selectedEpochId
            ? 'selected'
            : 'unlocked';
        if (sector.getAttribute('data-epoch-state') !== nextEpochState) {
          sector.setAttribute('data-epoch-state', nextEpochState);
        }
        sector.classList.toggle('has-upgrade', unlocked && epochAnyAffordable);
      }

      const subLabel = epochSubLabels.get(epoch.id);
      const nextSubText = unlocked ? `${epochFilled}/${epochTotal}` : '';
      if (subLabel && subLabel.textContent !== nextSubText) {
        subLabel.textContent = nextSubText;
      }

      const mobileEpochBtn = mobileStrip.querySelector<HTMLButtonElement>(
        `[data-epoch-select="${epoch.id}"]`,
      );
      if (mobileEpochBtn) {
        mobileEpochBtn.classList.toggle('is-locked', !unlocked);
        mobileEpochBtn.classList.toggle('has-upgrade', unlocked && epochAnyAffordable);
      }
    }

    if (isConstantTuningUnlocked(state)) {
      for (const def of COSMIC_CONSTANTS) {
        if (canUpgradeCosmicConstant(state, def.id)) affordableCount += 1;
      }
    }
    if (selectedTreeId === 'constant-tuning') {
      const constsUnlocked = isConstantTuningUnlocked(state);
      for (const def of COSMIC_CONSTANTS) {
        const lv = getCosmicConstantLevel(state, def.id);
        const affordable = canUpgradeCosmicConstant(state, def.id);
        const g = constSubGroups.get(def.id);
        if (g) {
          const nextState = !constsUnlocked
            ? 'locked'
            : affordable
              ? 'ready'
              : lv > 0
                ? 'filled'
                : 'unlocked';
          if (g.getAttribute('data-state') !== nextState) {
            g.setAttribute('data-state', nextState);
          }
        }
        const lvEl = constSubLvLabels.get(def.id);
        const lvText = `Lv.${lv}`;
        if (lvEl && lvEl.textContent !== lvText) lvEl.textContent = lvText;
      }
    }

    cachedAffordableCount = affordableCount;

    const nextTotal = `${totalFilledStages}/${TOTAL_NODE_COUNT}`;
    if (totalFillLabel && totalFillLabel.textContent !== nextTotal) {
      totalFillLabel.textContent = nextTotal;
    }
    if (shutterCountPill.textContent !== nextTotal) {
      shutterCountPill.textContent = nextTotal;
    }

    const curSig = computeReadoutSignature();
    if (curSig !== lastReadoutSignature) {
      renderMicrometerReadout();
    } else {
      techDetailBox.querySelectorAll<HTMLButtonElement>('[data-tech-up]').forEach((btn) => {
        const node = TECH_NODE_MAP.get(btn.dataset.techUp!);
        if (!node) return;
        const affordable = canUpgradeTechNode(state, node);
        const unlocked = isTechNodeUnlocked(state, node);
        btn.disabled = !affordable;
        btn.classList.toggle('is-ready', affordable);
        const readout = btn.closest<HTMLElement>('.micrometer-readout');
        if (readout && unlocked) {
          readout.classList.toggle('is-ready', affordable);
        }
      });
      techDetailBox.querySelectorAll<HTMLButtonElement>('[data-cosmic-up]').forEach((btn) => {
        const cid = btn.dataset.cosmicUp as CosmicConstantId | undefined;
        if (!cid) return;
        const affordable = canUpgradeCosmicConstant(state, cid);
        btn.disabled = !affordable;
        btn.classList.toggle('is-ready', affordable);
        btn.classList.toggle('is-unlock-btn', affordable);
        const readout = btn.closest<HTMLElement>('.micrometer-readout');
        if (readout && isConstantTuningUnlocked(state)) {
          readout.classList.toggle('is-ready', affordable);
        }
      });
    }

    wrapper.querySelectorAll<HTMLElement>('[data-cost-res]').forEach((chip) => {
      const resId = chip.dataset.costRes as ResourceId;
      const need = chip.dataset.costNeed;
      if (!resId || !need) return;
      const have = state.resources[resId];
      const met = String(have.gte(need));
      if (chip.dataset.met !== met) chip.dataset.met = met;
      const haveEl = chip.querySelector<HTMLElement>('[data-cost-have]');
      if (haveEl) {
        const nextHave = formatCompact(have);
        if (haveEl.textContent !== nextHave) haveEl.textContent = nextHave;
      }
    });
  };

  sync();

  return {
    element: wrapper,
    sync,
    hasAnyAffordable: () => cachedAffordableCount > 0,
    getAffordableCount: () => cachedAffordableCount,
    dispose: () => {
      wrapper.removeEventListener('click', handleClick);
      wrapper.removeEventListener('dblclick', handleDblClick);
      wrapper.removeEventListener('keydown', handleKeyDown);
    },
  };
};
