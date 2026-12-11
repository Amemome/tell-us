import Decimal from 'break_eternity.js';
import {
  ARCHIVE_RECORDS,
  canDecodeArchiveRecord,
  decodeArchiveRecord,
} from '../sim/archive';
import { BEACON_SITES, recoverBeacon } from '../sim/exploration';
import {
  canBreakStarnShell,
  canUpgradeTuning,
  executeStarnShellBreak,
  getTuningCost,
  TUNING_PARAMETERS,
  upgradeTuning,
} from '../sim/physicsTuning';
import {
  advanceEvolution,
  advanceOpeningScene,
  awakenExpert,
  canAdvanceEvolution,
  canAwakenExpert,
  EVOLUTION_STAGES,
  EXPERTS,
  OPENING_SCENES,
  skipOpening,
} from '../sim/progression';
import {
  makeTechNodeKey,
  RESOURCE_IDS,
  type GameState,
  type ResourceId,
  type TechStage,
  type TechTreeId,
} from '../sim/state';
import {
  buildStructure,
  canBuildStructure,
  getStructureCost,
  getStructureCount,
  isStructureUnlocked,
  MAX_GRID_SLOTS,
  STRUCTURE_DEFINITIONS,
} from '../sim/structures';
import {
  canUpgradeTechNode,
  checkRequirementMet,
  getTechLevel,
  getTechUpgradeCosts,
  isTechNodeUnlocked,
  TECH_NODES,
  TECH_TREES,
  upgradeTechNode,
  type TechNodeDefinition,
} from '../sim/techTree';

const SHORT_RESOURCE_NAMES: Record<ResourceId, string> = {
  hydrogen: '수소',
  interstellarDebris: '잔해',
  rareOre: '희귀광',
  volatileIce: '얼음',
  cultureData: '문화',
  alienHardDrive: '디스크',
  darin: '다린',
  basicStructure: '구조재',
  enrichedFuel: '농축연료',
  superconductors: '초전도',
  computeCoreParts: '연산코어',
  metamaterialHull: '메타외벽',
  antimatterCapsules: '반물질',
  degenerateMatter: '축퇴물질',
  exoticParticles: '특이입자',
  spacetimeComposite: '시공간재',
  auxiliaryEnergy: '보조전력',
  propellant: '추진제',
};

const SHORT_TREE_NAMES: readonly string[] = [
  '추진',
  '관측',
  '채굴',
  '정제',
  '발전',
  '드론',
  '연산',
  '생태',
  '그리드',
  '중력',
  '격납',
];

const STAGES: readonly TechStage[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const MILESTONES: readonly number[] = [10, 25, 50, 100];

const TECH_NODE_MAP = new Map<string, TechNodeDefinition>(
  TECH_NODES.map((node) => [node.id, node]),
);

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

const getNextMilestone = (level: number): number =>
  MILESTONES.find((m) => level < m) ?? Math.ceil((level + 1) / 100) * 100;

const renderCostChips = (
  state: GameState,
  costs: Partial<Record<ResourceId, Decimal | number>>,
  ownerKey: string,
  multiplier = 1,
): string =>
  RESOURCE_IDS.filter((id) => costs[id] !== undefined)
    .map((id) => {
      const raw = costs[id]!;
      const needed = (raw instanceof Decimal ? raw : new Decimal(raw)).mul(multiplier);
      const met = state.resources[id].gte(needed);
      return `<span class="cost-chip" data-cost-owner="${ownerKey}" data-cost-res="${id}" data-cost-need="${needed.toString()}" data-met="${met}">
        <span class="chip-name">${SHORT_RESOURCE_NAMES[id]}</span>
        <b class="chip-val">${formatCompact(needed)}</b>
      </span>`;
    })
    .join('');

// --- 방사형 SVG 기하학 계산 ---
const SVG_CX = 500;
const SVG_CY = 12;
const FAN_START_DEG = 176;
const FAN_END_DEG = 4;
const WEDGE_GAP_DEG = 1.1;

const HUB_R_IN = 86;
const HUB_R_OUT = 154;
const WEDGE_R_IN = 162;
const WEDGE_R_OUT = 412;

const polar = (r: number, deg: number): [number, number] => {
  const rad = (deg * Math.PI) / 180;
  return [SVG_CX + r * Math.cos(rad), SVG_CY + r * Math.sin(rad)];
};

const fmt = (n: number): string => n.toFixed(2);

const sectorPath = (
  rIn: number,
  rOut: number,
  degStart: number,
  degEnd: number,
): string => {
  const [ox1, oy1] = polar(rOut, degStart);
  const [ox2, oy2] = polar(rOut, degEnd);
  const [ix2, iy2] = polar(rIn, degEnd);
  const [ix1, iy1] = polar(rIn, degStart);
  const largeArc = Math.abs(degStart - degEnd) > 180 ? 1 : 0;
  return [
    `M ${fmt(ox1)} ${fmt(oy1)}`,
    `A ${fmt(rOut)} ${fmt(rOut)} 0 ${largeArc} 0 ${fmt(ox2)} ${fmt(oy2)}`,
    `L ${fmt(ix2)} ${fmt(iy2)}`,
    `A ${fmt(rIn)} ${fmt(rIn)} 0 ${largeArc} 1 ${fmt(ix1)} ${fmt(iy1)}`,
    'Z',
  ].join(' ');
};

const arcLinePath = (r: number, degStart: number, degEnd: number): string => {
  const [x1, y1] = polar(r, degStart);
  const [x2, y2] = polar(r, degEnd);
  const largeArc = Math.abs(degStart - degEnd) > 180 ? 1 : 0;
  return `M ${fmt(x1)} ${fmt(y1)} A ${fmt(r)} ${fmt(r)} 0 ${largeArc} 0 ${fmt(x2)} ${fmt(y2)}`;
};

const buildRadialSvgMarkup = (selectedTreeId: TechTreeId): string => {
  const treeCount = TECH_TREES.length;
  const totalSweep = FAN_START_DEG - FAN_END_DEG;
  const slotSpan = totalSweep / treeCount;

  const hubBand = sectorPath(HUB_R_IN, HUB_R_OUT, 168, 12);
  const hubTextArc = arcLinePath(118, 164, 16);
  const hubSubArc = arcLinePath(142, 158, 22);
  const outerRimArc = arcLinePath(WEDGE_R_OUT + 7, FAN_START_DEG, FAN_END_DEG);

  const wedgesMarkup = TECH_TREES.map((tree, idx) => {
    const degA = FAN_START_DEG - idx * slotSpan - WEDGE_GAP_DEG / 2;
    const degB = FAN_START_DEG - (idx + 1) * slotSpan + WEDGE_GAP_DEG / 2;
    const midDeg = (degA + degB) / 2;
    const frameD = sectorPath(WEDGE_R_IN, WEDGE_R_OUT, degA, degB);

    const innerPad = 5;
    const outerPad = 5;
    const cellGap = 2.4;
    const usableR = WEDGE_R_OUT - WEDGE_R_IN - innerPad - outerPad;
    const stepR = usableR / 9;
    const degPad = 0.4;

    const cellsMarkup = STAGES.map((stage, sIdx) => {
      const r0 = WEDGE_R_IN + innerPad + sIdx * stepR;
      const r1 = r0 + stepR - cellGap;
      const cellD = sectorPath(r0, r1, degA - degPad, degB + degPad);
      const nodeKey = makeTechNodeKey(tree.id, stage);
      return `<path class="radial-cell" d="${cellD}" data-cell="${nodeKey}" data-state="locked" />`;
    }).join('');

    const [numX, numY] = polar(WEDGE_R_IN + 42, midDeg);
    const [lblX, lblY] = polar(WEDGE_R_IN + 124, midDeg);
    const [cntX, cntY] = polar(WEDGE_R_IN + 198, midDeg);

    return `
      <g
        class="radial-wedge ${tree.id === selectedTreeId ? 'selected' : ''}"
        data-tree-select="${tree.id}"
        role="button"
        tabindex="0"
        aria-label="${tree.number}번 ${tree.name}"
      >
        <path class="wedge-bg" d="${frameD}" />
        ${cellsMarkup}
        <path class="wedge-frame" d="${frameD}" />
        <text class="wedge-num-txt" x="${fmt(numX)}" y="${fmt(numY)}">${tree.number}</text>
        <text class="wedge-name-txt" x="${fmt(lblX)}" y="${fmt(lblY)}">${SHORT_TREE_NAMES[idx]}</text>
        <text class="wedge-fill-txt" x="${fmt(cntX)}" y="${fmt(cntY)}" data-wedge-fill="${tree.id}">0/9</text>
      </g>`;
  }).join('');

  return `
    <svg
      class="radial-tech-svg"
      viewBox="64 6 872 424"
      role="img"
      aria-label="11대 방사형 테크트리 콘솔"
    >
      <defs>
        <path id="tech-hub-title-arc" d="${hubTextArc}" />
        <path id="tech-hub-sub-arc" d="${hubSubArc}" />
      </defs>

      <path class="radial-outer-rim" d="${outerRimArc}" />

      <g class="radial-hub">
        <path class="radial-hub-bg" d="${hubBand}" />
        <text class="radial-hub-title">
          <textPath href="#tech-hub-title-arc" startOffset="50%" text-anchor="middle">테 크 트 리</textPath>
        </text>
        <text class="radial-hub-sub">
          <textPath href="#tech-hub-sub-arc" startOffset="50%" text-anchor="middle" data-total-fill>0 / 99 단계 가동</textPath>
        </text>
      </g>

      <g class="radial-wedges-layer">
        ${wedgesMarkup}
      </g>
    </svg>
  `;
};

export type SheetId = 'structures' | 'archive' | 'starn' | 'progression';

const SYSTEM_DOCK_ITEMS: readonly { id: SheetId; icon: string; label: string; subtitle: string }[] = [
  { id: 'structures', icon: '⬡', label: '3D 그리드', subtitle: '지구2호 외벽 증축' },
  { id: 'archive', icon: '◈', label: '유물 · 비콘', subtitle: '동면 캡슐 & 보편 언어' },
  { id: 'starn', icon: '◎', label: '스타른 · 다린', subtitle: '경계면 돌파 & 상수 조율' },
  { id: 'progression', icon: '✦', label: '전문가 · 진화', subtitle: '승무원 각성 & 행성계 로드맵' },
];

export type FeaturePanelsHandle = {
  element: HTMLElement;
  sync: () => void;
  dispose: () => void;
};

export const mountFeaturePanels = (
  state: GameState,
  onStateMutated: () => void,
): FeaturePanelsHandle => {
  const wrapper = document.createElement('div');
  wrapper.className = 'cockpit-systems-root';

  let selectedTreeId: TechTreeId = TECH_TREES[0].id;
  let activeSheet: SheetId | null = null;
  let lastTechUnlockSignature = '';

  const mobileQuickChips = TECH_TREES.map(
    (tree, idx) => `
      <button
        type="button"
        class="mobile-tree-pill ${tree.id === selectedTreeId ? 'selected' : ''}"
        data-tree-select="${tree.id}"
      >
        <span class="pill-idx">${tree.number}</span>
        <span>${SHORT_TREE_NAMES[idx]}</span>
      </button>`,
  ).join('');

  const dockButtons = SYSTEM_DOCK_ITEMS.map(
    (item) => `
      <button type="button" class="dock-btn" data-open-sheet="${item.id}" aria-haspopup="dialog">
        <span class="dock-icon" aria-hidden="true">${item.icon}</span>
        <span class="dock-text">${item.label}</span>
        <span class="dock-dot" data-dock-dot="${item.id}" hidden></span>
      </button>`,
  ).join('');

  wrapper.innerHTML = `
    <div class="opening-banner" data-opening-box></div>

    <!-- 1. 오직 11대 테크트리 전용 섹션 -->
    <section class="tech-console-section" aria-label="11대 방사형 테크트리">
      <div class="radial-hud-shell">
        <div class="radial-svg-wrap" data-radial-mount>
          ${buildRadialSvgMarkup(selectedTreeId)}
        </div>
        <div class="mobile-tree-strip" data-mobile-strip aria-label="모바일 테크트리 빠른 선택">
          ${mobileQuickChips}
        </div>
      </div>

      <div class="tech-detail-shell panel" data-tech-detail></div>
    </section>

    <!-- 2. 완전 분리된 함교 특수 시스템 도크 (그리드 / 유물·비콘 / 스타른 / 전문가·진화) -->
    <nav class="system-dock" aria-label="함교 특수 시스템 메뉴">
      <span class="dock-caption">함교 특수 시스템</span>
      <div class="dock-actions">${dockButtons}</div>
    </nav>

    <!-- 3. 특수 시스템 전용 오버레이 시트 (모바일 바텀 시트 / 데스크톱 모달) -->
    <div class="system-sheet-backdrop" data-sheet-backdrop hidden>
      <section class="system-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <header class="sheet-header">
          <div class="sheet-heading-group">
            <h2 id="sheet-title" data-sheet-title></h2>
            <p class="sheet-subtitle" data-sheet-subtitle></p>
          </div>
          <button type="button" class="sheet-close-btn" data-close-sheet aria-label="닫기">✕</button>
        </header>
        <div class="sheet-body" data-sheet-body></div>
      </section>
    </div>
  `;

  const openingBox = wrapper.querySelector<HTMLElement>('[data-opening-box]')!;
  const radialMount = wrapper.querySelector<HTMLElement>('[data-radial-mount]')!;
  const mobileStrip = wrapper.querySelector<HTMLElement>('[data-mobile-strip]')!;
  const techDetailBox = wrapper.querySelector<HTMLElement>('[data-tech-detail]')!;
  const sheetBackdrop = wrapper.querySelector<HTMLElement>('[data-sheet-backdrop]')!;
  const sheetTitle = wrapper.querySelector<HTMLElement>('[data-sheet-title]')!;
  const sheetSubtitle = wrapper.querySelector<HTMLElement>('[data-sheet-subtitle]')!;
  const sheetBody = wrapper.querySelector<HTMLElement>('[data-sheet-body]')!;

  // 200ms 차분 갱신용 SVG 캐시
  const cellElements = new Map<string, SVGPathElement>();
  const cellPrevState = new Map<string, string>();
  radialMount.querySelectorAll<SVGPathElement>('[data-cell]').forEach((el) => {
    const key = el.getAttribute('data-cell');
    if (key) cellElements.set(key, el);
  });

  const wedgeGroups = new Map<TechTreeId, SVGGElement>();
  const wedgeFillLabels = new Map<TechTreeId, SVGTextElement>();
  radialMount.querySelectorAll<SVGGElement>('[data-tree-select]').forEach((g) => {
    const id = g.getAttribute('data-tree-select') as TechTreeId | null;
    if (id) wedgeGroups.set(id, g);
  });
  radialMount.querySelectorAll<SVGTextElement>('[data-wedge-fill]').forEach((txt) => {
    const id = txt.getAttribute('data-wedge-fill') as TechTreeId | null;
    if (id) wedgeFillLabels.set(id, txt);
  });
  const totalFillLabel = radialMount.querySelector<SVGTextPathElement>('[data-total-fill]');

  const renderOpening = (): void => {
    const sceneId = state.progression.openingScene;
    if (sceneId === null) {
      openingBox.hidden = true;
      return;
    }
    openingBox.hidden = false;
    const scene = OPENING_SCENES.find((s) => s.id === sceneId) ?? OPENING_SCENES[0];
    openingBox.innerHTML = `
      <div class="opening-card panel">
        <div class="section-heading">
          <h2>${scene.title}</h2>
          <button type="button" class="ghost-btn" data-opening-skip>건너뛰기</button>
        </div>
        <p class="opening-narration">${scene.narration}</p>
        <blockquote class="opening-dialogue">${scene.dialogue}</blockquote>
        <div class="opening-footer">
          <span class="subtle">보조 AI ${state.progression.aiName} · 장면 ${sceneId} / 5</span>
          <button type="button" class="primary-cta" data-opening-next>${scene.actionLabel}</button>
        </div>
      </div>
    `;
  };

  const syncSelectionHighlight = (): void => {
    for (const [id, group] of wedgeGroups.entries()) {
      group.classList.toggle('selected', id === selectedTreeId);
    }
    mobileStrip.querySelectorAll<HTMLButtonElement>('[data-tree-select]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.treeSelect === selectedTreeId);
    });
    wrapper.querySelectorAll<HTMLButtonElement>('[data-open-sheet]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.openSheet === activeSheet);
    });
  };

  const computeTreeUnlockSignature = (treeId: TechTreeId): string =>
    STAGES.map((stage) => {
      const node = TECH_NODE_MAP.get(makeTechNodeKey(treeId, stage))!;
      const unlocked = isTechNodeUnlocked(state, node) ? '1' : '0';
      const level = state.techLevels[node.id] ?? 0;
      return `${unlocked}:${level}`;
    }).join('|');

  /** 선택된 테크트리의 1~9단계 상세 카드 렌더링 (큰 가독성 + 큰 터치 버튼) */
  const renderTechDrawer = (): void => {
    syncSelectionHighlight();
    const treeMeta = TECH_TREES.find((t) => t.id === selectedTreeId) ?? TECH_TREES[0];
    const nodes = TECH_NODES.filter((n) => n.treeId === selectedTreeId);
    const filledStages = nodes.filter((n) => (state.techLevels[n.id] ?? 0) >= 1).length;
    const fillPct = Math.round((filledStages / 9) * 100);
    lastTechUnlockSignature = computeTreeUnlockSignature(selectedTreeId);

    const cardsMarkup = nodes
      .map((node) => {
        const level = state.techLevels[node.id] ?? 0;
        const unlocked = isTechNodeUnlocked(state, node);
        const affordable = canUpgradeTechNode(state, node);
        const costs = getTechUpgradeCosts(node, level);
        const nextMilestone = getNextMilestone(level);
        const milestonePct = Math.min(100, Math.round((level / nextMilestone) * 100));

        const bodyContent = unlocked
          ? `<div class="chip-row">${renderCostChips(state, costs, node.id)}</div>`
          : `<div class="gate-row">
              ${node.requirements
                .map((req) => {
                  const met = checkRequirementMet(state, req);
                  return `<span class="gate-chip" data-met="${met}">
                    ${met ? '✓' : '🔒'} ${req.label}
                  </span>`;
                })
                .join('')}
            </div>`;

        const statusClass = !unlocked
          ? 'is-locked'
          : level >= 10
            ? 'is-milestone'
            : level >= 1
              ? 'is-active'
              : affordable
                ? 'is-ready'
                : 'is-unlocked';

        return `
          <article class="modern-card tech-stage-card ${statusClass}">
            <div class="card-main">
              <div class="card-title-row">
                <span class="stage-pill">0${node.stage}</span>
                <h3 class="card-title">${node.name}</h3>
                <span class="level-pill ${level > 0 ? 'has-level' : ''}">Lv.${level}</span>
              </div>
              ${
                level > 0
                  ? `<div class="milestone-track" title="다음 마일스톤 특전까지 진행도">
                      <div class="milestone-bar"><span style="width:${milestonePct}%"></span></div>
                      <span class="milestone-text">특전 목표 Lv.${nextMilestone}</span>
                    </div>`
                  : ''
              }
              ${bodyContent}
            </div>
            <button
              type="button"
              class="card-action-btn ${level === 0 ? 'is-unlock-btn' : ''}"
              data-tech-up="${node.id}"
              ${affordable ? '' : 'disabled'}
            >
              <span>${!unlocked ? '잠김' : level === 0 ? '연구 개방' : '단계 강화'}</span>
            </button>
          </article>`;
      })
      .join('');

    techDetailBox.innerHTML = `
      <header class="tech-drawer-header">
        <div class="tech-drawer-title">
          <span class="tree-num-pill">${treeMeta.number}</span>
          <div>
            <h2>${treeMeta.name}</h2>
            <p class="drawer-meta">${filledStages} / 9 단계 가동 중 · 총 ${fillPct}% 개방</p>
          </div>
        </div>
        <div class="drawer-progress-wrap" aria-hidden="true">
          <div class="drawer-progress-bar"><span style="width:${fillPct}%"></span></div>
        </div>
      </header>
      <div class="modern-card-grid">${cardsMarkup}</div>
    `;
  };

  /** 분리된 특수 시스템 시트(모달/바텀 시트) 렌더링 */
  const renderSheetBody = (): void => {
    syncSelectionHighlight();
    if (activeSheet === null) {
      sheetBackdrop.hidden = true;
      document.body.classList.remove('sheet-open');
      return;
    }

    const meta = SYSTEM_DOCK_ITEMS.find((item) => item.id === activeSheet)!;
    sheetTitle.textContent = `${meta.icon} ${meta.label}`;
    sheetSubtitle.textContent = meta.subtitle;
    sheetBackdrop.hidden = false;
    document.body.classList.add('sheet-open');

    if (activeSheet === 'structures') {
      const cards = STRUCTURE_DEFINITIONS.map((def) => {
        const count = getStructureCount(state, def.id);
        const unlocked = isStructureUnlocked(state, def);
        const buildable = canBuildStructure(state, def.id);
        const costs = getStructureCost(state, def);
        const mult = def.requiresSymmetricSlots ? 2 : 1;

        return `
          <article class="modern-card ${unlocked ? (count > 0 ? 'is-active' : 'is-unlocked') : 'is-locked'}">
            <div class="card-main">
              <div class="card-title-row">
                <h3 class="card-title">${def.name}</h3>
                <span class="level-pill ${count > 0 ? 'has-level' : ''}">${count}기</span>
              </div>
              <p class="card-desc">${def.effectSummary}</p>
              ${
                unlocked
                  ? `<div class="chip-row">${renderCostChips(state, costs, `struct:${def.id}`, mult)}</div>`
                  : `<div class="gate-row"><span class="gate-chip" data-met="false">🔒 선행 기술 ${def.requiredTech.stage}단계 필요</span></div>`
              }
            </div>
            <button type="button" class="card-action-btn" data-build-struct="${def.id}" ${buildable ? '' : 'disabled'}>
              ${def.requiresSymmetricSlots ? '대칭 2기 증축' : '그리드 증축'}
            </button>
          </article>`;
      }).join('');

      sheetBody.innerHTML = `
        <div class="sheet-summary-strip">
          <span>사용 슬롯 <b data-sheet-slots>${state.structures.length} / ${MAX_GRID_SLOTS}</b></span>
          <span class="subtle">인접 페널티 없음 · 외벽에 실시간 반영</span>
        </div>
        <div class="modern-card-grid">${cards}</div>
      `;
      return;
    }

    if (activeSheet === 'archive') {
      const beacons = BEACON_SITES.map((b) => {
        const recovered = state.exploration.recoveredBeaconIds.includes(b.id);
        const ready = !recovered && state.exploration.scanProgress >= b.requiredScanProgress;
        return `
          <article class="modern-card ${recovered ? 'is-active' : ready ? 'is-ready' : 'is-unlocked'}">
            <div class="card-main">
              <div class="card-title-row">
                <h3 class="card-title">${b.name}</h3>
                <span class="level-pill ${recovered ? 'has-level' : ''}">${recovered ? '회수 완료' : `스캔 ${b.requiredScanProgress}`}</span>
              </div>
              <p class="card-desc">${b.survivorCountLabel} · ${b.rewardSummary}</p>
            </div>
            <button type="button" class="card-action-btn" data-beacon-recover="${b.id}" ${ready ? '' : 'disabled'}>
              ${recovered ? '완료됨' : '캡슐 회수'}
            </button>
          </article>`;
      }).join('');

      const archives = ARCHIVE_RECORDS.map((rec) => {
        const decoded = state.archive.decodedRecordIds.includes(rec.id);
        const ready = canDecodeArchiveRecord(state, rec.id);
        const langMet = state.archive.languageProgress >= rec.requiredLanguageProgress;
        const diskMet = state.resources.alienHardDrive.gte(rec.requiredHardDrives);

        return `
          <article class="modern-card ${decoded ? 'is-milestone' : ready ? 'is-ready' : 'is-unlocked'}">
            <div class="card-main">
              <div class="card-title-row">
                <h3 class="card-title">${rec.title}</h3>
                <span class="level-pill ${decoded ? 'has-level' : ''}">${decoded ? '해독 완료' : rec.source === 'probe' ? '탐사선' : '작별 비콘'}</span>
              </div>
              <p class="card-desc">${decoded ? rec.summary : rec.unlockBonusDescription}</p>
              ${
                decoded
                  ? `<p class="card-bonus-note">✓ ${rec.unlockBonusDescription}</p>`
                  : `<div class="gate-row">
                      <span class="gate-chip" data-met="${langMet}">${langMet ? '✓' : '○'} 보편 언어 ${rec.requiredLanguageProgress}%</span>
                      <span class="gate-chip" data-met="${diskMet}">${diskMet ? '✓' : '○'} 외계 디스크 ${rec.requiredHardDrives}</span>
                    </div>`
              }
            </div>
            <button type="button" class="card-action-btn" data-archive-decode="${rec.id}" ${ready ? '' : 'disabled'}>
              ${decoded ? '열람됨' : '유물 해독'}
            </button>
          </article>`;
      }).join('');

      sheetBody.innerHTML = `
        <div class="sheet-summary-strip">
          <span>누적 스캔 <b data-sheet-scan>${state.exploration.scanProgress.toFixed(1)}</b></span>
          <span>${state.progression.aiName} 보편 언어 학습 <b data-sheet-lang>${state.archive.languageProgress.toFixed(1)}%</b></span>
        </div>
        <p class="encounter-banner" data-sheet-event>${state.exploration.lastEventMessage}</p>
        <h3 class="sheet-section-label">선대 문명 아카이브 (외계 유물)</h3>
        <div class="modern-card-grid">${archives}</div>
        <h3 class="sheet-section-label">심우주 동면 사출 캡슐 비콘</h3>
        <div class="modern-card-grid">${beacons}</div>
      `;
      return;
    }

    if (activeSheet === 'starn') {
      const canBreak = canBreakStarnShell(state);
      const tuningCards = TUNING_PARAMETERS.map((param) => {
        const lv = state.starn.tuningLevels[param.id] ?? 0;
        const cost = getTuningCost(state, param.id);
        const ready = canUpgradeTuning(state, param.id);
        return `
          <article class="modern-card ${state.starn.shellBroken ? (lv > 0 ? 'is-milestone' : 'is-unlocked') : 'is-locked'}">
            <div class="card-main">
              <div class="card-title-row">
                <h3 class="card-title">${param.name}</h3>
                <span class="level-pill ${lv > 0 ? 'has-level' : ''}">Lv.${lv}</span>
              </div>
              <p class="card-desc">[${param.locationLabel}] ${param.effectDescription}</p>
              <div class="chip-row">${renderCostChips(state, { darin: cost }, `tune:${param.id}`)}</div>
            </div>
            <button type="button" class="card-action-btn" data-tune-param="${param.id}" ${ready ? '' : 'disabled'}>
              상수 변조
            </button>
          </article>`;
      }).join('');

      sheetBody.innerHTML = `
        <div class="hero-action-card ${state.starn.shellBroken ? 'is-complete' : ''}">
          <div class="hero-copy">
            <h3>${state.starn.shellBroken ? '스타른 백색 내부 공간 개방 완료' : '특이천체 스타른 — 중력 껍질 봉쇄 중'}</h3>
            <p class="card-desc">
              ⑩ 중력 제어 7단계(중력면 투사기) 연구 후 3D 그리드에 투사기 2기(대칭)와 반물질 격리 캡슐 10개를 투입하면 중력자-반중력자 쌍소멸로 백색 공간이 열립니다.
            </p>
          </div>
          <button type="button" class="primary-cta hero-btn" data-break-starn ${canBreak ? '' : 'disabled'}>
            ${state.starn.shellBroken ? '백색 공간 진입 가능' : '반중력자 쌍소멸 가동 (알 깨기)'}
          </button>
        </div>
        <h3 class="sheet-section-label">'신의 손' 다린 국소 물리 상수 조율</h3>
        <div class="modern-card-grid">${tuningCards}</div>
      `;
      return;
    }

    // progression 시트
    const currentStage = EVOLUTION_STAGES.find(
      (s) => s.id === state.progression.evolutionStage,
    )!;
    const nextStage = EVOLUTION_STAGES.find((s) => s.step === currentStage.step + 1);
    const canEvo = canAdvanceEvolution(state);

    const expertCards = EXPERTS.map((exp) => {
      const awake = state.progression.awakenedExperts.includes(exp.id);
      const ready = canAwakenExpert(state, exp.id);
      return `
        <article class="modern-card ${awake ? 'is-active' : ready ? 'is-ready' : 'is-unlocked'}">
          <div class="card-main">
            <div class="card-title-row">
              <h3 class="card-title">${exp.name}</h3>
              <span class="level-pill ${awake ? 'has-level' : ''}">${exp.role}</span>
            </div>
            <p class="card-desc">${exp.bonusSummary}</p>
            ${
              awake
                ? ''
                : `<div class="chip-row">${renderCostChips(state, exp.unlockCost, `exp:${exp.id}`)}</div>`
            }
          </div>
          <button type="button" class="card-action-btn" data-awaken-expert="${exp.id}" ${ready ? '' : 'disabled'}>
            ${awake ? '각성 완료' : '동면 해제'}
          </button>
        </article>`;
    }).join('');

    sheetBody.innerHTML = `
      <div class="hero-action-card ${!nextStage ? 'is-complete' : ''}">
        <div class="hero-copy">
          <h3>${currentStage.name}</h3>
          <p class="card-desc">${currentStage.description}</p>
          ${
            nextStage
              ? `<p class="card-bonus-note">다음 단계 조건: 그리드 모듈 ${nextStage.requiredStructures}기 · ⑨ 그리드 ${nextStage.requiredGridStage}단계${
                  nextStage.requiredResource
                    ? ` · ${SHORT_RESOURCE_NAMES[nextStage.requiredResource.id]} ${nextStage.requiredResource.amount}`
                    : ''
                }</p>`
              : ''
          }
        </div>
        <button type="button" class="primary-cta hero-btn" data-advance-evo ${canEvo ? '' : 'disabled'}>
          ${nextStage ? `${nextStage.name} 진화` : '최종 행성계 달성'}
        </button>
      </div>
      <h3 class="sheet-section-label">동면 승무원 · 전문가 순차 각성</h3>
      <div class="modern-card-grid">${expertCards}</div>
    `;
  };

  const openSheet = (id: SheetId): void => {
    activeSheet = activeSheet === id ? null : id;
    renderSheetBody();
  };

  const closeSheet = (): void => {
    if (activeSheet === null) return;
    activeSheet = null;
    renderSheetBody();
  };

  const handleInteraction = (target: Element): void => {
    if (target === sheetBackdrop || target.closest('[data-close-sheet]')) {
      closeSheet();
      return;
    }

    const dockBtn = target.closest<HTMLButtonElement>('[data-open-sheet]');
    if (dockBtn?.dataset.openSheet) {
      openSheet(dockBtn.dataset.openSheet as SheetId);
      return;
    }

    const wedgeEl = target.closest('[data-tree-select]');
    const treeId = wedgeEl?.getAttribute('data-tree-select') as TechTreeId | null;
    if (treeId) {
      selectedTreeId = treeId;
      renderTechDrawer();
      return;
    }

    if (target.closest('[data-opening-next]')) {
      advanceOpeningScene(state);
      renderOpening();
      onStateMutated();
      return;
    }
    if (target.closest('[data-opening-skip]')) {
      skipOpening(state);
      renderOpening();
      onStateMutated();
      return;
    }

    const techBtn = target.closest<HTMLButtonElement>('[data-tech-up]');
    if (techBtn?.dataset.techUp && upgradeTechNode(state, techBtn.dataset.techUp)) {
      renderTechDrawer();
      if (activeSheet !== null) renderSheetBody();
      onStateMutated();
      return;
    }

    const structBtn = target.closest<HTMLButtonElement>('[data-build-struct]');
    if (
      structBtn?.dataset.buildStruct &&
      buildStructure(state, structBtn.dataset.buildStruct as never)
    ) {
      renderSheetBody();
      onStateMutated();
      return;
    }

    const beaconBtn = target.closest<HTMLButtonElement>('[data-beacon-recover]');
    if (
      beaconBtn?.dataset.beaconRecover &&
      recoverBeacon(state, beaconBtn.dataset.beaconRecover)
    ) {
      renderSheetBody();
      onStateMutated();
      return;
    }

    const archiveBtn = target.closest<HTMLButtonElement>('[data-archive-decode]');
    if (
      archiveBtn?.dataset.archiveDecode &&
      decodeArchiveRecord(state, archiveBtn.dataset.archiveDecode)
    ) {
      renderSheetBody();
      renderTechDrawer();
      onStateMutated();
      return;
    }

    if (target.closest('[data-break-starn]') && executeStarnShellBreak(state)) {
      renderSheetBody();
      renderTechDrawer();
      onStateMutated();
      return;
    }

    const tuneBtn = target.closest<HTMLButtonElement>('[data-tune-param]');
    if (
      tuneBtn?.dataset.tuneParam &&
      upgradeTuning(state, tuneBtn.dataset.tuneParam as never)
    ) {
      renderSheetBody();
      onStateMutated();
      return;
    }

    const expertBtn = target.closest<HTMLButtonElement>('[data-awaken-expert]');
    if (
      expertBtn?.dataset.awakenExpert &&
      awakenExpert(state, expertBtn.dataset.awakenExpert as never)
    ) {
      renderSheetBody();
      onStateMutated();
      return;
    }

    if (target.closest('[data-advance-evo]') && advanceEvolution(state)) {
      renderSheetBody();
      onStateMutated();
    }
  };

  const handleClick = (event: MouseEvent): void => {
    if (event.target instanceof Element) handleInteraction(event.target);
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && activeSheet !== null) {
      closeSheet();
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
      if (event.target.closest('[data-tree-select]')) {
        event.preventDefault();
        handleInteraction(event.target);
      }
    }
  };

  wrapper.addEventListener('click', handleClick);
  window.addEventListener('keydown', handleKeyDown);
  renderOpening();
  renderTechDrawer();

  /** 200ms 경량 차분 갱신 (DOM 재생성 없이 상태·색상·알림점만 업데이트) */
  const sync = (): void => {
    let totalFilledStages = 0;

    for (const tree of TECH_TREES) {
      let filledCount = 0;
      let anyAffordable = false;

      for (const stage of STAGES) {
        const key = makeTechNodeKey(tree.id, stage);
        const node = TECH_NODE_MAP.get(key)!;
        const level = getTechLevel(state, tree.id, stage);
        const unlocked = isTechNodeUnlocked(state, node);
        const affordable = canUpgradeTechNode(state, node);

        if (level >= 1) {
          filledCount += 1;
          totalFilledStages += 1;
        }
        if (affordable) anyAffordable = true;

        const nextState =
          level >= 10
            ? 'milestone'
            : level >= 1
              ? 'filled'
              : affordable
                ? 'ready'
                : unlocked
                  ? 'unlocked'
                  : 'locked';

        if (cellPrevState.get(key) !== nextState) {
          cellPrevState.set(key, nextState);
          cellElements.get(key)?.setAttribute('data-state', nextState);
        }
      }

      wedgeGroups.get(tree.id)?.classList.toggle('has-upgrade', anyAffordable);
      const pill = mobileStrip.querySelector<HTMLButtonElement>(`[data-tree-select="${tree.id}"]`);
      pill?.classList.toggle('has-upgrade', anyAffordable);

      const label = wedgeFillLabels.get(tree.id);
      const nextFillText = `${filledCount}/9`;
      if (label && label.textContent !== nextFillText) {
        label.textContent = nextFillText;
      }
    }

    if (totalFillLabel) {
      const nextTotal = `${totalFilledStages} / 99 단계 가동`;
      if (totalFillLabel.textContent !== nextTotal) {
        totalFillLabel.textContent = nextTotal;
      }
    }

    // 현재 열려있는 테크트리의 잠금 상태가 바뀌었다면 카드만 재렌더
    const curUnlockSig = computeTreeUnlockSignature(selectedTreeId);
    if (curUnlockSig !== lastTechUnlockSignature) {
      renderTechDrawer();
    } else {
      techDetailBox.querySelectorAll<HTMLButtonElement>('[data-tech-up]').forEach((btn) => {
        const node = TECH_NODE_MAP.get(btn.dataset.techUp!);
        if (node) btn.disabled = !canUpgradeTechNode(state, node);
      });
    }

    // 비용 칩 충족 여부(초록/적색) 실시간 반영
    wrapper.querySelectorAll<HTMLElement>('[data-cost-res]').forEach((chip) => {
      const resId = chip.dataset.costRes as ResourceId;
      const need = chip.dataset.costNeed;
      if (!resId || !need) return;
      const met = String(state.resources[resId].gte(need));
      if (chip.dataset.met !== met) chip.dataset.met = met;
    });

    // 분리된 특수 시스템 도크 알림 점 갱신
    const dockAlerts: Record<SheetId, boolean> = {
      structures: STRUCTURE_DEFINITIONS.some((d) => canBuildStructure(state, d.id)),
      archive:
        ARCHIVE_RECORDS.some((r) => canDecodeArchiveRecord(state, r.id)) ||
        BEACON_SITES.some(
          (b) =>
            !state.exploration.recoveredBeaconIds.includes(b.id) &&
            state.exploration.scanProgress >= b.requiredScanProgress,
        ),
      starn:
        canBreakStarnShell(state) ||
        TUNING_PARAMETERS.some((p) => canUpgradeTuning(state, p.id)),
      progression:
        canAdvanceEvolution(state) ||
        EXPERTS.some((e) => canAwakenExpert(state, e.id)),
    };

    for (const [sheetId, hasAlert] of Object.entries(dockAlerts)) {
      const dot = wrapper.querySelector<HTMLElement>(`[data-dock-dot="${sheetId}"]`);
      if (dot) dot.hidden = !hasAlert;
    }

    // 시트가 열려있을 때만 시트 내부 버튼 및 실시간 텍스트 갱신
    if (activeSheet !== null) {
      sheetBody.querySelectorAll<HTMLButtonElement>('[data-build-struct]').forEach((btn) => {
        btn.disabled = !canBuildStructure(state, btn.dataset.buildStruct as never);
      });
      sheetBody.querySelectorAll<HTMLButtonElement>('[data-beacon-recover]').forEach((btn) => {
        const id = btn.dataset.beaconRecover!;
        const beacon = BEACON_SITES.find((b) => b.id === id);
        const recovered = state.exploration.recoveredBeaconIds.includes(id);
        btn.disabled =
          recovered || !beacon || state.exploration.scanProgress < beacon.requiredScanProgress;
      });
      sheetBody.querySelectorAll<HTMLButtonElement>('[data-archive-decode]').forEach((btn) => {
        btn.disabled = !canDecodeArchiveRecord(state, btn.dataset.archiveDecode!);
      });
      sheetBody.querySelectorAll<HTMLButtonElement>('[data-tune-param]').forEach((btn) => {
        btn.disabled = !canUpgradeTuning(state, btn.dataset.tuneParam as never);
      });
      sheetBody.querySelectorAll<HTMLButtonElement>('[data-awaken-expert]').forEach((btn) => {
        btn.disabled = !canAwakenExpert(state, btn.dataset.awakenExpert as never);
      });
      const breakBtn = sheetBody.querySelector<HTMLButtonElement>('[data-break-starn]');
      if (breakBtn) breakBtn.disabled = !canBreakStarnShell(state);
      const evoBtn = sheetBody.querySelector<HTMLButtonElement>('[data-advance-evo]');
      if (evoBtn) evoBtn.disabled = !canAdvanceEvolution(state);

      const scanEl = sheetBody.querySelector<HTMLElement>('[data-sheet-scan]');
      if (scanEl) scanEl.textContent = state.exploration.scanProgress.toFixed(1);
      const langEl = sheetBody.querySelector<HTMLElement>('[data-sheet-lang]');
      if (langEl) langEl.textContent = `${state.archive.languageProgress.toFixed(1)}%`;
      const evEl = sheetBody.querySelector<HTMLElement>('[data-sheet-event]');
      if (evEl && evEl.textContent !== state.exploration.lastEventMessage) {
        evEl.textContent = state.exploration.lastEventMessage;
      }
    }
  };

  sync();

  return {
    element: wrapper,
    sync,
    dispose: () => {
      wrapper.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.classList.remove('sheet-open');
    },
  };
};
