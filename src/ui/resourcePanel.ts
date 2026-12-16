import Decimal from 'break_eternity.js';
import { WORLDVIEW_LORE } from '../sim/constants';
import { computeResourceNetRates } from '../sim/engine';
import { isCelestialMacroVisible } from '../sim/radar';
import { isRecipeUnlocked, RECIPES } from '../sim/recipes';
import type { GameState, ResourceId } from '../sim/state';
import { isTechNodeUnlocked, TECH_NODES } from '../sim/techTree';
import { RESOURCE_LABELS, renderResourceIconSvg } from './resourceIcons';

const RESOURCE_TOOLTIPS: Partial<Record<ResourceId, string>> = {
  'interstellar-hydrogen': '혜성 · 성운 외곽 · 가스 거대행성 주력 기초 원료',
  'structural-ore': '금속 소행성 · 파편대 · 암석 행성 주력 기초 원료',
  'silicate-rare-earth': '규산질 소행성 · 위성 · 왜행성 주력 기초 원료',
  'nebula-plasma': '거대 성운 중심부 · 항성 잔해 주력 원료 (가속기·응집기 핵심 투입물)',
  'degenerate-nuclei': '백색왜성 · 중성자별 주력 원료 (축퇴 복합재 및 방주 핵심 투입물)',
  'metric-residue': '블랙홀 강착원반 · 스타른 외곽 주력 원료 (특이입자·위상 결정 핵심 투입물)',
  darin: WORLDVIEW_LORE.darin,
};

type ResourceSectorId = 'raw' | 'processed' | 'exotic';

type ResourceSector = {
  id: ResourceSectorId;
  label: string;
  degLabel: string;
  rotDeg: number;
  switchDx: number;
  items: readonly ResourceId[];
};

const RESOURCE_SECTORS: readonly ResourceSector[] = [
  {
    id: 'raw',
    label: '채취 원료',
    degLabel: '338°',
    rotDeg: -22,
    switchDx: 22,
    items: [
      'interstellar-hydrogen',
      'structural-ore',
      'silicate-rare-earth',
      'nebula-plasma',
      'degenerate-nuclei',
      'metric-residue',
    ],
  },
  {
    id: 'processed',
    label: '정제·가공',
    degLabel: '000°',
    rotDeg: 0,
    switchDx: 0,
    items: [
      'structuralAlloy',
      'enrichedFuel',
      'superconductor',
      'metamaterial',
      'antimatter',
      'photonicCore',
    ],
  },
  {
    id: 'exotic',
    label: '고밀도·위상',
    degLabel: '022°',
    rotDeg: 22,
    switchDx: 22,
    items: ['degenerateComposite', 'exoticParticles', 'phaseCrystal', 'darin'],
  },
];

const ALWAYS_VISIBLE_RESOURCES = new Set<ResourceId>([
  'interstellar-hydrogen',
  'structural-ore',
  'silicate-rare-earth',
]);

const collectProgressivelyRevealedResources = (state: GameState): ReadonlySet<ResourceId> => {
  const revealed = new Set<ResourceId>(ALWAYS_VISIBLE_RESOURCES);

  for (const r of RECIPES) {
    if (!isRecipeUnlocked(state, r)) continue;
    for (const inId of Object.keys(r.inputs)) revealed.add(inId as ResourceId);
    for (const outId of Object.keys(r.outputs)) revealed.add(outId as ResourceId);
  }

  for (const node of TECH_NODES) {
    if (!isTechNodeUnlocked(state, node)) continue;
    for (const costId of Object.keys(node.baseCosts)) revealed.add(costId as ResourceId);
  }

  const shipMult = Math.max(1, state.hullMultiplier);
  for (const radarNode of state.radar.nodes) {
    if (!isCelestialMacroVisible(radarNode.physicalSize, shipMult)) continue;
    for (const resId of Object.keys(radarNode.baseRates)) revealed.add(resId as ResourceId);
  }

  if (state.starn.shellBroken) {
    revealed.add('darin');
  }

  return revealed;
};

const SEG_COUNT = 10;

const formatNumber = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(value);

const formatResource = (value: GameState['resources'][ResourceId]): string => {
  if (value.lt(1_000_000_000)) return formatNumber(value.toNumber());
  return value.toExponential(2);
};

const LEADER_SVG = `
  <svg class="res-leader-svg" viewBox="0 0 20 22" aria-hidden="true">
    <polyline class="res-leader-line" points="1,18 9,11 19,11" />
    <polygon class="res-leader-pin" points="9,8.3 11.7,11 9,13.7 6.3,11" />
  </svg>
`;

export type ResourcePanelHandle = {
  element: HTMLElement;
  sync: () => void;
  dispose: () => void;
};

export const mountResourcePanel = (state: GameState): ResourcePanelHandle => {
  const section = document.createElement('section');
  section.id = 'resources';
  section.className = 'left-rotary-disc';
  section.setAttribute('aria-label', '좌측 회전식 아스트롤라베 자원 원판');

  const segTemplate = Array.from({ length: SEG_COUNT }, () => '<span class="res-seg"></span>').join('');

  section.innerHTML = `
    <header class="rotary-disc-crown">
      <h2>자원 원판</h2>
      <span class="capacity-sight-glass">한계 <b data-capacity>0</b></span>
    </header>

    <div class="rotary-disc-stage">
      <div class="rotary-sector-switches" role="tablist" aria-label="자원 원판 섹터 스위치">
        ${RESOURCE_SECTORS.map(
          (s, idx) => `
            <button
              type="button"
              class="rotary-sector-btn${idx === 0 ? ' active' : ''}"
              data-sector-filter="${s.id}"
              role="tab"
              aria-selected="${idx === 0}"
              style="--sw-dy: ${idx === 1 ? 0 : 4}px"
              title="${s.label} 섹터로 원판 회전"
            >
              <span class="sector-pilot-gem" aria-hidden="true"></span>
              <span class="sector-btn-lbl">${s.label}</span>
            </button>`,
        ).join('')}
      </div>

      <div class="resource-sectors" data-resources>
        ${RESOURCE_SECTORS.map(
          (sector, sIdx) => `
            <div class="resource-sector-group" data-sector-group="${sector.id}"${sIdx === 0 ? '' : ' hidden'}>
              <div class="sector-arc-banner">◆ ${sector.label}</div>
              ${sector.items
                .map((id) => {
                  const tip = RESOURCE_TOOLTIPS[id];
                  const titleAttr = tip ? ` title="${tip.replace(/"/g, '&quot;')}"` : '';
                  return `
                    <div class="resource-row res-gauge-row" data-resource-row="${id}"${titleAttr}>
                      ${LEADER_SVG}
                      <div class="res-icon-medallion" aria-hidden="true">
                        ${renderResourceIconSvg(id)}
                        <span class="res-led" data-res-led="${id}"></span>
                      </div>
                      <div class="res-gauge-body">
                        <div class="res-gauge-top">
                          <span class="res-name">${RESOURCE_LABELS[id]}</span>
                          <b class="res-amount" data-resource="${id}">0</b>
                        </div>
                        <div class="res-gauge-bottom">
                          <div class="res-seg-bar" data-res-segs="${id}">${segTemplate}</div>
                          <small class="rate-tag" data-resource-rate="${id}"></small>
                        </div>
                      </div>
                      <span class="res-terminal-pin" aria-hidden="true"></span>
                    </div>`;
                })
                .join('')}
            </div>`,
        ).join('')}
      </div>
    </div>

    <footer class="rotary-disc-foot">
      <span class="rotary-wheel-hint">↻ 휠로 원판 회전</span>
      <button type="button" class="rotary-all-stud" data-sector-filter="all" aria-pressed="false" title="발견된 모든 자원 한눈에 보기">◆ 전체</button>
    </footer>
  `;

  const switchesWrap = section.querySelector<HTMLElement>('.rotary-sector-switches')!;
  const allStudBtn = section.querySelector<HTMLButtonElement>('.rotary-all-stud')!;
  const sectorsContainer = section.querySelector<HTMLElement>('.resource-sectors')!;

  let activeSectorFilter: ResourceSectorId | 'all' = 'raw';
  let lastWheelAt = 0;
  const prevText = new Map<string, string>();
  const prevLitSegs = new Map<ResourceId, number>();

  const setText = (selector: string, value: string): void => {
    if (prevText.get(selector) === value) return;
    const el = section.querySelector<HTMLElement>(selector);
    if (el) el.textContent = value;
    prevText.set(selector, value);
  };

  /** Apply shared-center concentric circle curvature Δx = R_track - sqrt(R_track^2 - (y - cy)^2) */
  const applyCurvedRowOffsets = (): void => {
    const visibleRows = Array.from(
      sectorsContainer.querySelectorAll<HTMLElement>('.resource-sector-group:not([hidden]) .resource-row:not([hidden])'),
    );
    const count = visibleRows.length;
    if (count === 0) return;

    const rTrack = 360;
    const halfSpanY = Math.min(180, Math.max(70, count * 20));
    for (let i = 0; i < count; i += 1) {
      const u = count <= 1 ? 0 : (i / (count - 1)) * 2 - 1;
      const dy = u * halfSpanY;
      const dx = Math.round((rTrack - Math.sqrt(Math.max(1, rTrack * rTrack - dy * dy))) * 0.45);
      visibleRows[i].style.setProperty('--arc-dx', `${Math.min(18, dx)}px`);
    }
  };

  const applyDiscRotation = (): number => {
    const sector = RESOURCE_SECTORS.find((s) => s.id === activeSectorFilter);
    const deg = sector ? sector.rotDeg : 0;
    section.style.setProperty('--disc-rot', `${deg}deg`);

    switchesWrap.querySelectorAll<HTMLButtonElement>('[data-sector-filter]').forEach((btn) => {
      const isActive = btn.dataset.sectorFilter === activeSectorFilter;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    const isAll = activeSectorFilter === 'all';
    allStudBtn.classList.toggle('active', isAll);
    allStudBtn.setAttribute('aria-pressed', String(isAll));
    return deg;
  };

  const setActiveSector = (next: ResourceSectorId | 'all'): void => {
    if (activeSectorFilter === next) return;
    activeSectorFilter = next;
    const rotDeg = applyDiscRotation();
    sync();
    // Notify Master Astrolabe Chassis & Closed-Loop Refining SVG circuits
    section.dispatchEvent(
      new CustomEvent('tell-us-disc-rotated', { bubbles: true, detail: { rotDeg } }),
    );
  };

  const sync = (): void => {
    setText('[data-capacity]', formatResource(state.storageCapacity));
    const netRates = computeResourceNetRates(state);
    const revealedSet = collectProgressivelyRevealedResources(state);

    for (const sector of RESOURCE_SECTORS) {
      const groupEl = section.querySelector<HTMLElement>(`[data-sector-group="${sector.id}"]`);
      if (!groupEl) continue;

      const sectorVisible = activeSectorFilter === 'all' || activeSectorFilter === sector.id;
      let anyVisibleRow = false;

      for (const id of sector.items) {
        const val = state.resources[id];
        const flow = netRates[id];
        const netRate = flow.net;
        const isPositive = netRate > 0.0005;
        const isNegative = netRate < -0.0005;
        const isBalancedFlow = !isPositive && !isNegative && flow.grossIn > 0.0005;
        const isFlowing = isPositive || isNegative || isBalancedFlow;
        const rowEl = section.querySelector<HTMLElement>(`[data-resource-row="${id}"]`);

        const discovered =
          revealedSet.has(id) ||
          val.gt(0) ||
          flow.grossIn > 0.0005 ||
          state.miningRatesPerSecond[id].gt(0);

        if (rowEl) rowEl.hidden = !discovered;
        if (discovered) anyVisibleRow = true;

        setText(`[data-resource="${id}"]`, formatResource(val));
        const rateText = isPositive
          ? `+${formatResource(new Decimal(netRate))}/s`
          : isNegative
            ? `-${formatResource(new Decimal(Math.abs(netRate)))}/s`
            : isBalancedFlow
              ? '±0/s'
              : '';
        setText(`[data-resource-rate="${id}"]`, rateText);

        const rateEl = section.querySelector<HTMLElement>(`[data-resource-rate="${id}"]`);
        if (rateEl) {
          rateEl.classList.toggle('is-negative', isNegative);
          rateEl.classList.toggle('is-balanced', isBalancedFlow);
          const flowTip =
            flow.grossIn > 0.0005 && flow.grossOut > 0.0005
              ? `수급 +${formatResource(new Decimal(flow.grossIn))}/s · 공정 소모 -${formatResource(new Decimal(flow.grossOut))}/s`
              : '';
          if ((rateEl.getAttribute('title') ?? '') !== flowTip) {
            if (flowTip) rateEl.setAttribute('title', flowTip);
            else rateEl.removeAttribute('title');
          }
        }

        const ledEl = section.querySelector<HTMLElement>(`[data-res-led="${id}"]`);
        if (ledEl) ledEl.classList.toggle('is-lit', isFlowing);

        let fillRatio = 0;
        if (state.storageCapacity.gt(0) && val.gt(0)) {
          const ratioDec = val.div(state.storageCapacity);
          fillRatio = ratioDec.gte(1) ? 1 : Math.max(0, ratioDec.toNumber());
        }
        const litCount = val.gt(0) ? Math.max(1, Math.min(SEG_COUNT, Math.round(fillRatio * SEG_COUNT))) : 0;
        if (prevLitSegs.get(id) !== litCount) {
          prevLitSegs.set(id, litCount);
          const segWrap = section.querySelector<HTMLElement>(`[data-res-segs="${id}"]`);
          if (segWrap) {
            const segs = segWrap.children;
            for (let i = 0; i < segs.length; i += 1) {
              segs[i].classList.toggle('is-lit', i < litCount);
              segs[i].classList.toggle('is-full', litCount === SEG_COUNT);
            }
          }
        }
      }

      groupEl.hidden = !sectorVisible || !anyVisibleRow;
    }

    applyCurvedRowOffsets();
  };

  const handleClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>('[data-sector-filter]');
    const filter = btn?.dataset.sectorFilter as ResourceSectorId | 'all' | undefined;
    if (!filter) return;
    if (filter === 'all' && activeSectorFilter === 'all') {
      setActiveSector('raw');
      return;
    }
    setActiveSector(filter);
  };

  const handleWheel = (event: WheelEvent): void => {
    if (Math.abs(event.deltaY) < 4) return;
    // Allow natural internal scroll when viewing ALL 16 resources if overflowing
    if (
      activeSectorFilter === 'all' &&
      sectorsContainer.scrollHeight > sectorsContainer.clientHeight + 4
    ) {
      return;
    }

    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelAt < 210) return;
    lastWheelAt = now;

    const currentIdx = RESOURCE_SECTORS.findIndex((s) => s.id === activeSectorFilter);
    const baseIdx = currentIdx < 0 ? 0 : currentIdx;
    const step = event.deltaY > 0 ? 1 : -1;
    const nextIdx = (baseIdx + step + RESOURCE_SECTORS.length) % RESOURCE_SECTORS.length;
    setActiveSector(RESOURCE_SECTORS[nextIdx].id);
  };

  section.addEventListener('click', handleClick);
  section.addEventListener('wheel', handleWheel, { passive: false });
  applyDiscRotation();
  sync();

  return {
    element: section,
    sync,
    dispose: () => {
      section.removeEventListener('click', handleClick);
      section.removeEventListener('wheel', handleWheel);
    },
  };
};
