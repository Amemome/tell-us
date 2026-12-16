import {
  getAutoExpansionTier,
  getHullStageSpec,
  TIER12_MILESTONE_LEVELS,
} from '../../sim/hullSpecs';

export type PreviewId =
  | 'ship'
  | 'hull-1'
  | 'hull-2'
  | 'hull-3'
  | 'hull-4'
  | 'hull-5'
  | 'hull-6'
  | 'hull-7'
  | 'hull-8'
  | 'hull-9'
  | 'hull-10'
  | 'hull-11'
  | 'hull-12'
  | 'drones'
  | 'debris-field'
  | 'ice-comet'
  | 'ore-asteroid'
  | 'proto-planet'
  | 'gas-giant'
  | 'nebula-cloud'
  | 'star'
  | 'blue-supergiant'
  | 'supernova-remnant'
  | 'neutron-star'
  | 'magnetar-binary'
  | 'black-hole'
  | 'starn-shell'
  | 'starn-peeled'
  | 'starn-white'
  | 'metric-rift'
  | 'skybox';

export const PREVIEW_OPTIONS: readonly { id: PreviewId; label: string; group: string }[] = [
  { id: 'ship', label: '실시간', group: 'live' },
  { id: 'hull-1', label: 'E1-1', group: 'e1' },
  { id: 'hull-2', label: 'E1-2', group: 'e1' },
  { id: 'hull-3', label: 'E1-3', group: 'e1' },
  { id: 'hull-4', label: 'E2-1', group: 'e2' },
  { id: 'hull-5', label: 'E2-2', group: 'e2' },
  { id: 'hull-6', label: 'E2-3', group: 'e2' },
  { id: 'hull-7', label: 'E3-1', group: 'e3' },
  { id: 'hull-8', label: 'E3-2', group: 'e3' },
  { id: 'hull-9', label: 'E3-3', group: 'e3' },
  { id: 'hull-10', label: 'E4-1', group: 'e4' },
  { id: 'hull-11', label: 'E4-2', group: 'e4' },
  { id: 'hull-12', label: 'E4-3', group: 'e4' },
  { id: 'drones', label: '드론', group: 'fleet' },
  { id: 'skybox', label: '성운', group: 'fleet' },
  { id: 'debris-field', label: '잔해', group: 'celestial' },
  { id: 'ice-comet', label: '혜성', group: 'celestial' },
  { id: 'ore-asteroid', label: '소행성', group: 'celestial' },
  { id: 'proto-planet', label: '원시행성', group: 'celestial' },
  { id: 'gas-giant', label: '가스행성', group: 'celestial' },
  { id: 'nebula-cloud', label: '성운성단', group: 'celestial' },
  { id: 'star', label: '항성', group: 'celestial' },
  { id: 'blue-supergiant', label: '청색초거성', group: 'celestial' },
  { id: 'supernova-remnant', label: '초신성잔해', group: 'celestial' },
  { id: 'neutron-star', label: '중성자별', group: 'celestial' },
  { id: 'magnetar-binary', label: '쌍성마그네타', group: 'celestial' },
  { id: 'black-hole', label: '블랙홀', group: 'celestial' },
  { id: 'starn-shell', label: '스타른(껍질)', group: 'celestial' },
  { id: 'starn-peeled', label: '스타른(균열)', group: 'celestial' },
  { id: 'starn-white', label: '스타른(백색)', group: 'celestial' },
  { id: 'metric-rift', label: '계량균열', group: 'celestial' },
];

const QUICK_EXPANSION_LEVELS: readonly number[] = [1, 2, 5, 10, 50];
const TIER12_EXTRA_PREVIEW_LEVELS: readonly number[] = [4, 40];

export const parseDebugHullStage = (previewId: PreviewId): number | null => {
  if (!previewId.startsWith('hull-')) return null;
  const stage = Number(previewId.slice(5));
  return Number.isInteger(stage) && stage >= 1 && stage <= 12 ? stage : null;
};

export type ViewportOverlaysHandle = {
  previewBar: HTMLElement;
  hullExpansionPreviewBar: HTMLElement;
  setDebugVisible: (visible: boolean) => void;
  setActivePreviewButton: (previewId: PreviewId) => void;
  updateHullExpansionBar: (debugHullTier: number | null, previewLevel: number) => void;
  dispose: () => void;
};

export const createViewportOverlays = (callbacks: {
  onSelectPreview: (previewId: PreviewId) => void;
  onSelectExpansionLevel: (level: number) => void;
}): ViewportOverlaysHandle => {
  const previewBar = document.createElement('div');
  previewBar.className = 'viewport-debug-bar';
  previewBar.setAttribute('aria-label', '3D 오브젝트 디버그 뷰어');
  previewBar.setAttribute('role', 'group');

  const label = document.createElement('span');
  label.className = 'debug-group-label';
  label.textContent = '3D 모델 뷰어';

  const tabsWrap = document.createElement('div');
  tabsWrap.className = 'viewport-debug-tabs';

  let prevGroup = PREVIEW_OPTIONS[0].group;
  for (const option of PREVIEW_OPTIONS) {
    if (option.group !== prevGroup) {
      const divider = document.createElement('span');
      divider.className = 'viewport-debug-divider';
      divider.setAttribute('aria-hidden', 'true');
      tabsWrap.append(divider);
      prevGroup = option.group;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'viewport-debug-btn';
    button.textContent = option.label;
    const hullNum = parseDebugHullStage(option.id);
    if (hullNum !== null) {
      const spec = getHullStageSpec(hullNum);
      button.title = `${spec.epochLabel} · ${spec.name}`;
    }
    button.dataset.preview = option.id;
    button.setAttribute('aria-pressed', String(option.id === 'ship'));
    tabsWrap.append(button);
  }

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'debug-btn is-accent';
  collapseBtn.textContent = '접기';
  collapseBtn.dataset.debugCollapse = 'true';

  previewBar.append(label, tabsWrap, collapseBtn);

  // Hull Auto-Expansion Level Preview Bar (mounted inside debug panel below previewBar)
  const hullExpansionPreviewBar = document.createElement('div');
  hullExpansionPreviewBar.className = 'viewport-hull-expansion-bar';
  hullExpansionPreviewBar.setAttribute('aria-label', '선체 자동 증축 레벨 미리보기');

  const summarySpan = document.createElement('span');
  summarySpan.className = 'viewport-hull-expansion-summary';

  const levelBtnsWrap = document.createElement('div');
  levelBtnsWrap.className = 'viewport-hull-expansion-levels';

  const allPreviewLevels = [
    ...new Set([
      ...QUICK_EXPANSION_LEVELS,
      ...TIER12_MILESTONE_LEVELS,
      ...TIER12_EXTRA_PREVIEW_LEVELS,
    ]),
  ].sort((a, b) => a - b);

  for (const lvl of allPreviewLevels) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'viewport-debug-btn';
    btn.textContent = `Lv.${lvl}`;
    btn.dataset.expansionLevel = String(lvl);
    btn.dataset.tier12Only = String(!QUICK_EXPANSION_LEVELS.includes(lvl));
    btn.setAttribute('aria-pressed', 'false');
    levelBtnsWrap.append(btn);
  }

  hullExpansionPreviewBar.append(summarySpan, levelBtnsWrap);

  let debugBarCollapsed = false;

  const handlePreviewClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest('[data-debug-collapse]')) {
      debugBarCollapsed = !debugBarCollapsed;
      tabsWrap.style.display = debugBarCollapsed ? 'none' : 'flex';
      collapseBtn.textContent = debugBarCollapsed ? '펼치기' : '접기';
      return;
    }

    const button = target.closest<HTMLButtonElement>('[data-preview]');
    const previewId = button?.dataset.preview as PreviewId | undefined;
    if (previewId && PREVIEW_OPTIONS.some((option) => option.id === previewId)) {
      callbacks.onSelectPreview(previewId);
    }
  };

  const handleExpansionBarClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const lvlBtn = target.closest<HTMLButtonElement>('[data-expansion-level]');
    if (lvlBtn?.dataset.expansionLevel) {
      callbacks.onSelectExpansionLevel(Number(lvlBtn.dataset.expansionLevel));
    }
  };

  previewBar.addEventListener('click', handlePreviewClick);
  hullExpansionPreviewBar.addEventListener('click', handleExpansionBarClick);

  return {
    previewBar,
    hullExpansionPreviewBar,
    setDebugVisible: (visible) => {
      previewBar.style.display = visible ? 'flex' : 'none';
      if (!visible) hullExpansionPreviewBar.style.display = 'none';
    },
    setActivePreviewButton: (previewId) => {
      tabsWrap.querySelectorAll<HTMLButtonElement>('[data-preview]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.preview === previewId));
      });
    },
    updateHullExpansionBar: (debugHullTier, previewLevel) => {
      if (debugHullTier === null) {
        hullExpansionPreviewBar.style.display = 'none';
        return;
      }

      hullExpansionPreviewBar.style.display = 'flex';
      const spec = getHullStageSpec(debugHullTier);
      const isTier12 = debugHullTier === 12;
      const autoTier = getAutoExpansionTier(previewLevel, debugHullTier);

      summarySpan.textContent = isTier12
        ? `E4-3 ${spec.name} [Lv.${previewLevel}] · 무한 증축 Tier ${autoTier}`
        : `${spec.epochLabel} · ${spec.name} [Lv.${previewLevel}] · 자동 증축 ${autoTier}/3`;

      levelBtnsWrap.querySelectorAll<HTMLButtonElement>('[data-expansion-level]').forEach((btn) => {
        const lvl = Number(btn.dataset.expansionLevel);
        const tier12Only = btn.dataset.tier12Only === 'true';
        btn.style.display = !isTier12 && tier12Only ? 'none' : '';
        btn.setAttribute('aria-pressed', String(lvl === previewLevel));
      });
    },
    dispose: () => {
      previewBar.removeEventListener('click', handlePreviewClick);
      hullExpansionPreviewBar.removeEventListener('click', handleExpansionBarClick);
      previewBar.remove();
      hullExpansionPreviewBar.remove();
    },
  };
};
