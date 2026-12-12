import {
  BRIDGE_MODES,
  canTriggerOverdrive,
  getOverdriveCostLabel,
  OVERDRIVE_DURATION_SEC,
  setBridgeMode,
  toggleAutoFabricate,
  toggleAutopilot,
  triggerOverdrive,
} from '../sim/bridge';
import {
  getActiveDroneCount,
  getCurrentShipSpeed,
  getDockedNode,
  getDroneMiningPower,
  getObservationLevel,
} from '../sim/radar';
import { isRecipeUnlocked, RECIPES } from '../sim/recipes';
import {
  type BridgeModeId,
  type GameState,
  type RecipeId,
  type ResourceId,
} from '../sim/state';
import { getHullStageMultiplier, getHullStageSpec } from '../sim/structures';
import { getHighestStageInTree } from '../sim/techTree';
import { mountFeaturePanels } from './panels';
import { mountRadarPanel } from './radarPanel';

const RESOURCE_LABELS: Record<ResourceId, string> = {
  hydrogen: '수소',
  interstellarDebris: '성간 잔해',
  rareOre: '희귀 광석',
  volatileIce: '휘발성 얼음',
  cultureData: '문화 데이터',
  alienHardDrive: '외계 디스크',
  darin: '다린',
  basicStructure: '기초 구조재',
  enrichedFuel: '농축 연료',
  superconductors: '초전도 소자',
  computeCoreParts: '연산 코어',
  metamaterialHull: '메타 외벽',
  antimatterCapsules: '반물질 캡슐',
  degenerateMatter: '축퇴 물질',
  exoticParticles: '특이입자',
  spacetimeComposite: '시공간재',
  auxiliaryEnergy: '보조 에너지',
  propellant: '추진 연료',
};

type ResourceSector = {
  id: string;
  label: string;
  items: readonly ResourceId[];
};

const RESOURCE_SECTORS: readonly ResourceSector[] = [
  {
    id: 'raw',
    label: '채취 원료',
    items: ['hydrogen', 'interstellarDebris', 'rareOre', 'volatileIce'],
  },
  {
    id: 'processed',
    label: '자동 합성 소재',
    items: [
      'basicStructure',
      'enrichedFuel',
      'superconductors',
      'computeCoreParts',
      'metamaterialHull',
      'antimatterCapsules',
    ],
  },
  {
    id: 'exotic',
    label: '문명 · 특이',
    items: [
      'cultureData',
      'alienHardDrive',
      'degenerateMatter',
      'exoticParticles',
      'spacetimeComposite',
      'darin',
    ],
  },
  {
    id: 'overflow',
    label: '잉여 환원',
    items: ['auxiliaryEnergy', 'propellant'],
  },
];

const formatNumber = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(value);

const formatResource = (value: GameState['resources'][ResourceId]): string => {
  if (value.lt(1_000_000_000)) return formatNumber(value.toNumber());
  return value.toString();
};

export type HudActions = {
  onShareChange?: (recipeId: RecipeId, value: number) => void;
  onImport: (save: string) => void;
  onExport: () => string;
  onSave: () => void;
  onToggleObservation: () => boolean;
  onToggleViewport: (visible: boolean) => void;
  onStateMutated: () => void;
};

export const mountHud = (
  root: HTMLElement,
  state: GameState,
  actions: HudActions,
): (() => void) => {
  root.innerHTML = `
    <header class="cockpit-topbar">
      <div class="topbar-brand">
        <span class="brand">지구2호</span>
        <span class="time-pill" data-game-time></span>
      </div>

      <section id="overview" class="output-bar" aria-label="코어 출력 현황">
        <div class="output-meta">
          <span class="output-title">출력</span>
          <strong class="power-value"><span data-power></span> / <span data-demand></span> MW</strong>
          <span class="speed-pill">가동 <b data-speed></b></span>
        </div>
        <div class="meter output-meter"><span data-power-meter></span></div>
      </section>

      <div class="topbar-actions">
        <button type="button" class="view-toggle" data-viewport-toggle aria-pressed="false">관제 전용</button>
        <details class="record-menu">
          <summary>기록</summary>
          <div class="record-panel">
            <label class="save-label" for="save-code">저장 문자열</label>
            <textarea id="save-code" rows="4" spellcheck="false"></textarea>
            <div class="save-actions">
              <button type="button" data-save>현재 저장</button>
              <button type="button" class="secondary" data-export>내보내기</button>
              <button type="button" class="secondary" data-import>불러오기</button>
            </div>
            <p data-save-status role="status" aria-live="polite"></p>
          </div>
        </details>
      </div>
    </header>

    <main class="cockpit-main">
      <div class="cockpit-deck" data-cockpit-deck>
        <!-- 좌측: 자원 섹터 패널 -->
        <aside class="side-drawer left-drawer" data-left-drawer>
          <section id="resources" class="panel resource-panel">
            <div class="section-heading">
              <h2>자원</h2>
              <span class="capacity">한계 <b data-capacity></b></span>
            </div>
            <div class="sector-tabs" role="tablist" aria-label="자원 섹터 필터">
              <button type="button" class="sector-btn active" data-sector-filter="all">전체</button>
              ${RESOURCE_SECTORS.map(
                (s) =>
                  `<button type="button" class="sector-btn" data-sector-filter="${s.id}">${s.label}</button>`,
              ).join('')}
            </div>
            <div class="resource-sectors" data-resources></div>
          </section>
          <button
            type="button"
            class="drawer-handle left-handle"
            data-toggle-left
            title="자원 패널 접기/펼치기"
            aria-label="자원 패널 접기/펼치기"
            aria-expanded="true"
          >‹</button>
        </aside>

        <!-- 중앙: 3D 뷰포트 + 항법 레이더 -->
        <div class="center-console">
          <section class="panel viewport-panel" aria-label="3D 관측창">
            <div class="viewport-heading">
              <h2>뷰포트</h2>
              <div class="viewport-head-right">
                <span data-viewport-status>관측 중</span>
                <button type="button" class="secondary compact-btn" data-observation-toggle aria-pressed="false">관측 중단</button>
              </div>
            </div>
            <div class="viewport-container" data-viewport></div>
          </section>
          <div data-radar-slot></div>
        </div>

        <!-- 우측: 함교 제어 패널 -->
        <aside class="side-drawer right-drawer" data-right-drawer>
          <button
            type="button"
            class="drawer-handle right-handle"
            data-toggle-right
            title="함교 패널 접기/펼치기"
            aria-label="함교 패널 접기/펼치기"
            aria-expanded="true"
          >›</button>
          <section id="bridge" class="panel bridge-panel" aria-label="함교 제어">
            <div class="section-heading">
              <h2>함교 제어</h2>
              <span class="subtle-tag" data-bridge-badge>균형 순항</span>
            </div>

            <!-- 1. 코어 출력 집중 모드 4종 -->
            <div class="bridge-block">
              <h3 class="bridge-subhead">출력 집중 모드</h3>
              <div class="mode-grid" data-mode-grid>
                ${BRIDGE_MODES.map(
                  (m) => `
                  <button type="button" class="mode-card" data-bridge-mode="${m.id}">
                    <span class="mode-top">
                      <span class="mode-icon" aria-hidden="true">${m.icon}</span>
                      <strong>${m.name}</strong>
                    </span>
                    <small>${m.summary}</small>
                  </button>`,
                ).join('')}
              </div>
            </div>

            <!-- 2. 오버드라이브 부스터 -->
            <div class="bridge-block">
              <button type="button" class="overdrive-btn" data-overdrive-btn>
                <span class="overdrive-main">
                  <strong>▲ 코어 오버드라이브 (×2)</strong>
                  <small data-overdrive-meta>15초간 항해 · 채굴 · 해독 2배</small>
                </span>
                <span class="overdrive-cost" data-overdrive-cost></span>
              </button>
              <div class="meter overdrive-meter" data-overdrive-bar hidden>
                <span data-overdrive-fill></span>
              </div>
            </div>

            <!-- 3. 선체 등급 · 편대 텔레메트리 -->
            <div class="bridge-block">
              <h3 class="bridge-subhead">선체 · 편대 계기</h3>
              <div class="bridge-telemetry">
                <div class="tele-box">
                  <span>선체 규격</span>
                  <b data-tele-hull>1단계 (×1)</b>
                </div>
                <div class="tele-box">
                  <span>출격 드론</span>
                  <b data-tele-drones>2기</b>
                </div>
                <div class="tele-box">
                  <span>현재 속도</span>
                  <b data-tele-speed>0 U/s</b>
                </div>
                <div class="tele-box">
                  <span>관측 등급</span>
                  <b data-tele-obs>Lv.1</b>
                </div>
              </div>

              <div class="bridge-toggles">
                <button type="button" class="toggle-card" data-toggle-autopilot aria-pressed="true">
                  <span class="toggle-copy">
                    <strong>오토파일럿 순회</strong>
                    <small>채굴 종료 시 다음 천체 자동 항해</small>
                  </span>
                  <span class="switch-pill" data-autopilot-pill>ON</span>
                </button>

                <button type="button" class="toggle-card" data-toggle-autofab aria-pressed="true">
                  <span class="toggle-copy">
                    <strong>자동 소재 합성</strong>
                    <small data-autofab-desc>해금된 소재 백그라운드 제작</small>
                  </span>
                  <span class="switch-pill" data-autofab-pill>ON</span>
                </button>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <div data-cockpit-bottom></div>
    </main>
  `;

  const cockpitDeck = root.querySelector<HTMLElement>('[data-cockpit-deck]')!;
  const leftDrawer = root.querySelector<HTMLElement>('[data-left-drawer]')!;
  const rightDrawer = root.querySelector<HTMLElement>('[data-right-drawer]')!;
  const toggleLeftBtn = root.querySelector<HTMLButtonElement>('[data-toggle-left]')!;
  const toggleRightBtn = root.querySelector<HTMLButtonElement>('[data-toggle-right]')!;

  const radarSlot = root.querySelector<HTMLElement>('[data-radar-slot]')!;
  const bottomSlot = root.querySelector<HTMLElement>('[data-cockpit-bottom]')!;

  const radarPanel = mountRadarPanel(state, () => {
    actions.onStateMutated();
    update();
  });
  radarSlot.replaceWith(radarPanel.element);

  const featurePanels = mountFeaturePanels(state, () => {
    actions.onStateMutated();
    update();
  });
  bottomSlot.replaceWith(featurePanels.element);

  const resourceContainer = root.querySelector<HTMLElement>('[data-resources]')!;
  const bridgePanel = root.querySelector<HTMLElement>('#bridge')!;
  const saveInput = root.querySelector<HTMLTextAreaElement>('#save-code')!;
  const saveStatus = root.querySelector<HTMLElement>('[data-save-status]')!;
  const observationButton = root.querySelector<HTMLButtonElement>('[data-observation-toggle]')!;
  const viewportToggle = root.querySelector<HTMLButtonElement>('[data-viewport-toggle]')!;

  let activeSectorFilter = 'all';

  resourceContainer.innerHTML = RESOURCE_SECTORS.map(
    (sector) => `
      <div class="resource-sector-group" data-sector-group="${sector.id}">
        <h3 class="sector-heading">${sector.label}</h3>
        ${sector.items
          .map(
            (id) => `
          <div class="resource-row" data-resource-row="${id}">
            <span class="res-name">${RESOURCE_LABELS[id]}</span>
            <b data-resource="${id}">0</b>
            <small class="rate-tag" data-resource-rate="${id}"></small>
          </div>`,
          )
          .join('')}
      </div>`,
  ).join('');

  const listeners: Array<() => void> = [];

  const handleToggleLeft = (): void => {
    const collapsed = leftDrawer.classList.toggle('collapsed');
    cockpitDeck.classList.toggle('left-collapsed', collapsed);
    toggleLeftBtn.textContent = collapsed ? '›' : '‹';
    toggleLeftBtn.setAttribute('aria-expanded', String(!collapsed));
  };

  const handleToggleRight = (): void => {
    const collapsed = rightDrawer.classList.toggle('collapsed');
    cockpitDeck.classList.toggle('right-collapsed', collapsed);
    toggleRightBtn.textContent = collapsed ? '‹' : '›';
    toggleRightBtn.setAttribute('aria-expanded', String(!collapsed));
  };

  const handleSectorClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>('[data-sector-filter]');
    if (!btn?.dataset.sectorFilter) return;
    activeSectorFilter = btn.dataset.sectorFilter;
    root.querySelectorAll<HTMLButtonElement>('[data-sector-filter]').forEach((b) => {
      b.classList.toggle('active', b.dataset.sectorFilter === activeSectorFilter);
    });
    update();
  };

  const handleBridgeClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const modeBtn = target.closest<HTMLButtonElement>('[data-bridge-mode]');
    if (modeBtn?.dataset.bridgeMode) {
      setBridgeMode(state, modeBtn.dataset.bridgeMode as BridgeModeId);
      actions.onStateMutated();
      update();
      return;
    }

    if (target.closest('[data-overdrive-btn]')) {
      if (triggerOverdrive(state)) {
        actions.onStateMutated();
        update();
      }
      return;
    }

    if (target.closest('[data-toggle-autopilot]')) {
      toggleAutopilot(state);
      actions.onStateMutated();
      update();
      return;
    }

    if (target.closest('[data-toggle-autofab]')) {
      toggleAutoFabricate(state);
      actions.onStateMutated();
      update();
    }
  };

  const exportButton = root.querySelector<HTMLButtonElement>('[data-export]');
  const importButton = root.querySelector<HTMLButtonElement>('[data-import]');
  const saveButton = root.querySelector<HTMLButtonElement>('[data-save]');
  const handleExport = (): void => {
    saveInput.value = actions.onExport();
    saveStatus.textContent = '압축 저장 문자열을 준비했습니다.';
  };
  const handleImport = (): void => {
    try {
      actions.onImport(saveInput.value.trim());
      saveStatus.textContent = '저장 데이터를 불러왔습니다.';
    } catch (error) {
      saveStatus.textContent = error instanceof Error ? error.message : '불러오기에 실패했습니다.';
    }
  };
  const handleSave = (): void => {
    try {
      actions.onSave();
      saveStatus.textContent = '저장했습니다.';
    } catch (error) {
      saveStatus.textContent = error instanceof Error ? error.message : '저장에 실패했습니다.';
    }
  };
  const handleObservationToggle = (): void => {
    const paused = actions.onToggleObservation();
    observationButton.textContent = paused ? '관측 재개' : '관측 중단';
    observationButton.setAttribute('aria-pressed', String(paused));
  };
  const handleViewportToggle = (): void => {
    const hidden = cockpitDeck.classList.toggle('viewport-hidden');
    viewportToggle.textContent = hidden ? '3D 보기' : '관제 전용';
    viewportToggle.setAttribute('aria-pressed', String(hidden));
    actions.onToggleViewport(!hidden);
  };

  toggleLeftBtn.addEventListener('click', handleToggleLeft);
  toggleRightBtn.addEventListener('click', handleToggleRight);
  root.querySelector('.sector-tabs')?.addEventListener('click', handleSectorClick);
  bridgePanel.addEventListener('click', handleBridgeClick);
  exportButton?.addEventListener('click', handleExport);
  importButton?.addEventListener('click', handleImport);
  saveButton?.addEventListener('click', handleSave);
  observationButton.addEventListener('click', handleObservationToggle);
  viewportToggle.addEventListener('click', handleViewportToggle);

  listeners.push(
    () => toggleLeftBtn.removeEventListener('click', handleToggleLeft),
    () => toggleRightBtn.removeEventListener('click', handleToggleRight),
    () => root.querySelector('.sector-tabs')?.removeEventListener('click', handleSectorClick),
    () => bridgePanel.removeEventListener('click', handleBridgeClick),
    () => exportButton?.removeEventListener('click', handleExport),
    () => importButton?.removeEventListener('click', handleImport),
    () => saveButton?.removeEventListener('click', handleSave),
    () => observationButton.removeEventListener('click', handleObservationToggle),
    () => viewportToggle.removeEventListener('click', handleViewportToggle),
  );

  const previousValues = new Map<string, string>();
  const updateText = (selector: string, value: string): void => {
    if (previousValues.get(selector) === value) return;
    const element = root.querySelector<HTMLElement>(selector);
    if (element) element.textContent = value;
    previousValues.set(selector, value);
  };

  const update = (): void => {
    updateText('[data-power]', formatNumber(state.powerOutputMW.toNumber()));
    updateText('[data-demand]', formatNumber(state.totalPowerDemandMW.toNumber()));
    updateText('[data-speed]', `${formatNumber(state.operationSpeed * 100)}%`);
    updateText('[data-game-time]', `항해 ${formatNumber(state.gameTimeSeconds / 60)}분`);
    updateText('[data-capacity]', formatResource(state.storageCapacity));

    const meter = root.querySelector<HTMLElement>('[data-power-meter]');
    if (meter) {
      const ratio = state.totalPowerDemandMW.lte(0)
        ? 100
        : Math.min(100, state.powerOutputMW.div(state.totalPowerDemandMW).mul(100).toNumber());
      meter.style.width = `${ratio}%`;
    }

    for (const sector of RESOURCE_SECTORS) {
      const groupEl = root.querySelector<HTMLElement>(`[data-sector-group="${sector.id}"]`);
      if (!groupEl) continue;

      const sectorVisible = activeSectorFilter === 'all' || activeSectorFilter === sector.id;
      let anyVisibleRow = false;

      for (const id of sector.items) {
        const val = state.resources[id];
        const rate = state.miningRatesPerSecond[id];
        const rowEl = root.querySelector<HTMLElement>(`[data-resource-row="${id}"]`);

        const discovered =
          sector.id === 'raw' ||
          id === 'basicStructure' ||
          id === 'enrichedFuel' ||
          id === 'cultureData' ||
          val.gt(0) ||
          rate.gt(0) ||
          activeSectorFilter === sector.id;

        if (rowEl) rowEl.hidden = !discovered;
        if (discovered) anyVisibleRow = true;

        updateText(`[data-resource="${id}"]`, formatResource(val));
        const rateText = rate.gt(0.0005) ? `+${formatNumber(rate.toNumber())}/s` : '';
        updateText(`[data-resource-rate="${id}"]`, rateText);
      }

      groupEl.hidden = !sectorVisible || !anyVisibleRow;
    }

    const activeModeMeta =
      BRIDGE_MODES.find((m) => m.id === state.bridge.mode) ?? BRIDGE_MODES[0];
    updateText('[data-bridge-badge]', activeModeMeta.name);

    bridgePanel.querySelectorAll<HTMLButtonElement>('[data-bridge-mode]').forEach((btn) => {
      const selected = btn.dataset.bridgeMode === state.bridge.mode;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });

    const odBtn = bridgePanel.querySelector<HTMLButtonElement>('[data-overdrive-btn]')!;
    const odBar = bridgePanel.querySelector<HTMLElement>('[data-overdrive-bar]')!;
    const odFill = bridgePanel.querySelector<HTMLElement>('[data-overdrive-fill]')!;
    const odLeft = state.bridge.overdriveSecondsLeft;

    if (odLeft > 0) {
      odBtn.disabled = true;
      odBtn.classList.add('is-active');
      updateText('[data-overdrive-meta]', `출력 200% 가동 중 (${odLeft.toFixed(1)}초 남음)`);
      updateText('[data-overdrive-cost]', '가동 중');
      odBar.hidden = false;
      odFill.style.width = `${Math.min(100, (odLeft / OVERDRIVE_DURATION_SEC) * 100)}%`;
    } else {
      odBtn.disabled = !canTriggerOverdrive(state);
      odBtn.classList.remove('is-active');
      updateText('[data-overdrive-meta]', '15초간 항해 · 채굴 · 해독 2배');
      updateText('[data-overdrive-cost]', getOverdriveCostLabel(state));
      odBar.hidden = true;
    }

    const hullStage = Math.max(1, getHighestStageInTree(state, 'megastructure-grid'));
    const hullSpec = getHullStageSpec(hullStage);
    const hullMult = getHullStageMultiplier(state);
    const docked = getDockedNode(state);

    updateText(
      '[data-tele-hull]',
      `${hullSpec.stage}단계 (×${formatNumber(hullMult)})`,
    );
    updateText(
      '[data-tele-drones]',
      `${getActiveDroneCount(state)}기${docked ? ' 채굴' : ''} (×${getDroneMiningPower(state).toFixed(1)})`,
    );
    updateText('[data-tele-speed]', `${Math.round(getCurrentShipSpeed(state))} U/s`);
    updateText('[data-tele-obs]', `Lv.${getObservationLevel(state)}`);

    const apBtn = bridgePanel.querySelector<HTMLButtonElement>('[data-toggle-autopilot]')!;
    apBtn.classList.toggle('is-on', state.bridge.autopilot);
    apBtn.setAttribute('aria-pressed', String(state.bridge.autopilot));
    updateText('[data-autopilot-pill]', state.bridge.autopilot ? 'ON' : 'OFF');

    const fabBtn = bridgePanel.querySelector<HTMLButtonElement>('[data-toggle-autofab]')!;
    const unlockedRecipeCount = RECIPES.filter((r) => isRecipeUnlocked(state, r)).length;
    fabBtn.classList.toggle('is-on', state.bridge.autoFabricate);
    fabBtn.setAttribute('aria-pressed', String(state.bridge.autoFabricate));
    updateText('[data-autofab-pill]', state.bridge.autoFabricate ? 'ON' : 'OFF');
    updateText(
      '[data-autofab-desc]',
      state.bridge.autoFabricate
        ? `해금 소재 ${unlockedRecipeCount}종 자동 합성 중`
        : '일시 정지 (원료 비축 우선)',
    );

    radarPanel.sync();
    featurePanels.sync();
  };

  update();
  window.addEventListener('earth-two-hud-update', update);
  listeners.push(() => window.removeEventListener('earth-two-hud-update', update));

  return () => {
    listeners.forEach((removeListener) => removeListener());
    radarPanel.dispose();
    featurePanels.dispose();
  };
};