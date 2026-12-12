import Decimal from 'break_eternity.js';

import {

  makeTechNodeKey,

  RESOURCE_IDS,

  type GameState,

  type ResourceId,

  type TechStage,

  type TechTreeId,

} from '../sim/state';

import {

  canUpgradeTechNode,

  checkRequirementMet,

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

  coolant: '냉각재',

  denseAlloy: '고밀도합금',

  superconductors: '초전도',

  computeCoreParts: '연산코어',

  containmentCell: '격납셀',

  metamaterialHull: '메타외벽',

  antimatterCapsules: '반물질',

  degenerateMatter: '축퇴물질',

  stabilizedDegenerate: '축퇴판',

  exoticParticles: '특이입자',

  spacetimeComposite: '시공간재',

  auxiliaryEnergy: '보조전력',

  propellant: '추진제',

};



const SHORT_TREE_NAMES: readonly string[] = [

  '추진',

  '채굴',

  '정제',

  '발전',

  '관측',

  '격납',

  '드론',

  '연산',

  '생태',

  '선체',

  '중력',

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

): string =>

  RESOURCE_IDS.filter((id) => costs[id] !== undefined)

    .map((id) => {

      const raw = costs[id]!;

      const needed = raw instanceof Decimal ? raw : new Decimal(raw);

      const met = state.resources[id].gte(needed);

      return `<span class="cost-chip" data-cost-owner="${ownerKey}" data-cost-res="${id}" data-cost-need="${needed.toString()}" data-met="${met}">

        <span class="chip-name">${SHORT_RESOURCE_NAMES[id]}</span>

        <b class="chip-val">${formatCompact(needed)}</b>

      </span>`;

    })

    .join('');



const SVG_CX = 500;

const SVG_CY = 18;

const FAN_START_DEG = 176;

const FAN_END_DEG = 4;

const WEDGE_GAP_DEG = 1.15;



const HUB_R_OUT = 148;

const WEDGE_R_IN = 160;

const WEDGE_R_OUT = 412;



const polar = (r: number, deg: number): [number, number] => {

  const rad = (deg * Math.PI) / 180;

  return [SVG_CX + r * Math.cos(rad), SVG_CY + r * Math.sin(rad)];

};



const fmt = (n: number): string => n.toFixed(2);



const polySectorPath = (

  rIn: number,

  rOut: number,

  degStart: number,

  degEnd: number,

): string => {

  const [ox1, oy1] = polar(rOut, degStart);

  const [ox2, oy2] = polar(rOut, degEnd);

  const [ix2, iy2] = polar(rIn, degEnd);

  const [ix1, iy1] = polar(rIn, degStart);

  return `M ${fmt(ox1)} ${fmt(oy1)} L ${fmt(ox2)} ${fmt(oy2)} L ${fmt(ix2)} ${fmt(iy2)} L ${fmt(ix1)} ${fmt(iy1)} Z`;

};



const polyRimPath = (r: number, angles: readonly number[]): string =>

  angles

    .map((deg, idx) => {

      const [x, y] = polar(r, deg);

      return `${idx === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`;

    })

    .join(' ');



const buildHubPath = (r: number, topY: number): string => {

  const angles = [166, 140, 114, 66, 40, 14];

  const pts = angles.map((deg) => polar(r, deg));

  const [lx] = pts[0];

  const [rx] = pts[pts.length - 1];

  return [

    `M ${fmt(lx)} ${fmt(topY)}`,

    ...pts.map(([x, y]) => `L ${fmt(x)} ${fmt(y)}`),

    `L ${fmt(rx)} ${fmt(topY)}`,

    'Z',

  ].join(' ');

};



const buildRadialSvgMarkup = (selectedTreeId: TechTreeId): string => {

  const treeCount = TECH_TREES.length;

  const totalSweep = FAN_START_DEG - FAN_END_DEG;

  const slotSpan = totalSweep / treeCount;



  const rimAngles = Array.from({ length: treeCount + 1 }, (_, i) => FAN_START_DEG - i * slotSpan);

  const outerRimPath = polyRimPath(WEDGE_R_OUT + 9, rimAngles);

  const hubOuterPath = buildHubPath(HUB_R_OUT, SVG_CY);

  const hubInnerPath = buildHubPath(HUB_R_OUT - 9, SVG_CY + 8);



  const outerTicksMarkup = rimAngles

    .map((deg) => {

      const [x1, y1] = polar(WEDGE_R_OUT + 4, deg);

      const [x2, y2] = polar(WEDGE_R_OUT + 15, deg);

      return `<line class="radial-guide-tick" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" />`;

    })

    .join('');



  const wedgesMarkup = TECH_TREES.map((tree, idx) => {

    const degA = FAN_START_DEG - idx * slotSpan - WEDGE_GAP_DEG / 2;

    const degB = FAN_START_DEG - (idx + 1) * slotSpan + WEDGE_GAP_DEG / 2;

    const midDeg = (degA + degB) / 2;

    const frameD = polySectorPath(WEDGE_R_IN, WEDGE_R_OUT, degA, degB);



    const innerPad = 5;

    const outerPad = 5;

    const cellGap = 2.4;

    const usableR = WEDGE_R_OUT - WEDGE_R_IN - innerPad - outerPad;

    const stepR = usableR / 9;

    const degPad = 0.45;



    const cellsMarkup = STAGES.map((stage, sIdx) => {

      const r0 = WEDGE_R_IN + innerPad + sIdx * stepR;

      const r1 = r0 + stepR - cellGap;

      const cellD = polySectorPath(r0, r1, degA - degPad, degB + degPad);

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

        <text class="wedge-num-txt" x="${fmt(numX)}" y="${fmt(numY)}">${String(tree.number).padStart(2, '0')}</text>

        <text class="wedge-name-txt" x="${fmt(lblX)}" y="${fmt(lblY)}">${SHORT_TREE_NAMES[idx]}</text>

        <text class="wedge-fill-txt" x="${fmt(cntX)}" y="${fmt(cntY)}" data-wedge-fill="${tree.id}">0/9</text>

      </g>`;

  }).join('');



  return `

    <svg

      class="radial-tech-svg"

      viewBox="16 2 968 442"

      role="img"

      aria-label="11대 다각형 테크트리 콘솔"

    >

      <path class="radial-mount-rail" d="M 24 30 L 36 18 L 356 18" />

      <path class="radial-mount-rail" d="M 644 18 L 964 18 L 976 30" />

      <path class="radial-mount-accent" d="M 24 18 L 116 18" />

      <path class="radial-mount-accent" d="M 884 18 L 976 18" />

      <text class="radial-mount-meta" x="38" y="13">TECH MATRIX // AXIS 01-11</text>

      <text class="radial-mount-meta" x="962" y="13" text-anchor="end">CROSS-TREE GATE BUS</text>



      <path class="radial-outer-rim" d="${outerRimPath}" />

      ${outerTicksMarkup}



      <g class="radial-hub">

        <path class="radial-hub-bg" d="${hubOuterPath}" />

        <path class="radial-hub-inner" d="${hubInnerPath}" />

        <text class="radial-hub-tag" x="${SVG_CX}" y="58">SYS // 11-AXIS</text>

        <text class="radial-hub-title" x="${SVG_CX}" y="92">테크트리</text>

        <text class="radial-hub-sub" x="${SVG_CX}" y="122" data-total-fill>0 / 99 ONLINE</text>

      </g>



      <g class="radial-wedges-layer">

        ${wedgesMarkup}

      </g>

    </svg>

  `;

};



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

  let lastTechUnlockSignature = '';



  const mobileQuickChips = TECH_TREES.map(

    (tree, idx) => `

      <button

        type="button"

        class="mobile-tree-pill ${tree.id === selectedTreeId ? 'selected' : ''}"

        data-tree-select="${tree.id}"

      >

        <span class="pill-idx">${String(tree.number).padStart(2, '0')}</span>

        <span>${SHORT_TREE_NAMES[idx]}</span>

      </button>`,

  ).join('');



  wrapper.innerHTML = `

    <section class="tech-console-section" aria-label="11대 다각형 테크트리">

      <div class="radial-hud-shell">

        <div class="radial-svg-wrap" data-radial-mount>

          ${buildRadialSvgMarkup(selectedTreeId)}

        </div>

        <div class="mobile-tree-strip" data-mobile-strip aria-label="모바일 테크트리 빠른 선택">

          ${mobileQuickChips}

        </div>

      </div>



      <div class="tech-detail-shell" data-tech-detail></div>

    </section>

  `;



  const radialMount = wrapper.querySelector<HTMLElement>('[data-radial-mount]')!;

  const mobileStrip = wrapper.querySelector<HTMLElement>('[data-mobile-strip]')!;

  const techDetailBox = wrapper.querySelector<HTMLElement>('[data-tech-detail]')!;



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

  const totalFillLabel = radialMount.querySelector<SVGTextElement>('[data-total-fill]');



  const syncSelectionHighlight = (): void => {

    for (const [id, group] of wedgeGroups.entries()) {

      group.classList.toggle('selected', id === selectedTreeId);

    }

    mobileStrip.querySelectorAll<HTMLButtonElement>('[data-tree-select]').forEach((btn) => {

      btn.classList.toggle('selected', btn.dataset.treeSelect === selectedTreeId);

    });

  };



  const computeTreeUnlockSignature = (treeId: TechTreeId): string =>

    STAGES.map((stage) => {

      const node = TECH_NODE_MAP.get(makeTechNodeKey(treeId, stage))!;

      const unlocked = isTechNodeUnlocked(state, node) ? '1' : '0';

      const level = state.techLevels[node.id] ?? 0;

      return `${unlocked}:${level}`;

    }).join('|');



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

                    ${met ? '[+]' : '[×]'} ${req.label}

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

          <span class="tree-num-pill">${String(treeMeta.number).padStart(2, '0')}</span>

          <div>

            <h2>${treeMeta.name}</h2>

            <p class="drawer-meta">${filledStages} / 9 ACTIVE · ${fillPct}% UNLOCKED</p>

          </div>

        </div>

        <div class="drawer-progress-wrap" aria-hidden="true">

          <div class="drawer-progress-bar"><span style="width:${fillPct}%"></span></div>

        </div>

      </header>

      <div class="modern-card-grid">${cardsMarkup}</div>

    `;

  };



  const handleInteraction = (target: Element): void => {

    const wedgeEl = target.closest('[data-tree-select]');

    const treeId = wedgeEl?.getAttribute('data-tree-select') as TechTreeId | null;

    if (treeId) {

      selectedTreeId = treeId;

      renderTechDrawer();

      return;

    }



    const techBtn = target.closest<HTMLButtonElement>('[data-tech-up]');

    if (techBtn?.dataset.techUp && upgradeTechNode(state, techBtn.dataset.techUp)) {

      renderTechDrawer();

      onStateMutated();

    }

  };



  const handleClick = (event: MouseEvent): void => {

    if (event.target instanceof Element) handleInteraction(event.target);

  };



  const handleKeyDown = (event: KeyboardEvent): void => {

    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {

      if (event.target.closest('[data-tree-select]')) {

        event.preventDefault();

        handleInteraction(event.target);

      }

    }

  };



  wrapper.addEventListener('click', handleClick);

  window.addEventListener('keydown', handleKeyDown);

  renderTechDrawer();



  const sync = (): void => {

    let totalFilledStages = 0;



    for (const tree of TECH_TREES) {

      let filledCount = 0;

      let anyAffordable = false;



      for (const stage of STAGES) {

        const key = makeTechNodeKey(tree.id, stage);

        const node = TECH_NODE_MAP.get(key)!;

        const level = state.techLevels[node.id] ?? 0;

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

      const nextTotal = `${totalFilledStages} / 99 ONLINE`;

      if (totalFillLabel.textContent !== nextTotal) {

        totalFillLabel.textContent = nextTotal;

      }

    }



    const curUnlockSig = computeTreeUnlockSignature(selectedTreeId);

    if (curUnlockSig !== lastTechUnlockSignature) {

      renderTechDrawer();

    } else {

      techDetailBox.querySelectorAll<HTMLButtonElement>('[data-tech-up]').forEach((btn) => {

        const node = TECH_NODE_MAP.get(btn.dataset.techUp!);

        if (node) btn.disabled = !canUpgradeTechNode(state, node);

      });

    }



    wrapper.querySelectorAll<HTMLElement>('[data-cost-res]').forEach((chip) => {

      const resId = chip.dataset.costRes as ResourceId;

      const need = chip.dataset.costNeed;

      if (!resId || !need) return;

      const met = String(state.resources[resId].gte(need));

      if (chip.dataset.met !== met) chip.dataset.met = met;

    });

  };



  sync();



  return {

    element: wrapper,

    sync,

    dispose: () => {

      wrapper.removeEventListener('click', handleClick);

      window.removeEventListener('keydown', handleKeyDown);

    },

  };

};