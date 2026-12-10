import { RECIPES } from '../sim/recipes';
import { RESOURCE_IDS, type GameState, type RecipeId, type ResourceId } from '../sim/state';

const RESOURCE_LABELS: Record<ResourceId, string> = {
  hydrogen: '수소',
  interstellarDebris: '성간 잔해',
  rareOre: '희귀 광석',
  volatileIce: '휘발성 얼음',
  cultureData: '문화 데이터',
  alienHardDrive: '외계 하드디스크',
  darin: '다린',
  basicStructure: '기초 구조재',
  enrichedFuel: '농축 핵융합 연료',
  superconductors: '초전도 소자',
  computeCoreParts: '연산 코어 부품',
  metamaterialHull: '메타물질 외벽',
  antimatterCapsules: '반물질 격리 캡슐',
  degenerateMatter: '축퇴 물질',
  exoticParticles: '특이입자',
  spacetimeComposite: '시공간 복합재',
  auxiliaryEnergy: '보조 에너지',
  propellant: '추진 연료',
};

const formatNumber = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(value);

const formatResource = (value: GameState['resources'][ResourceId]): string => {
  if (value.lt(1_000_000_000)) return formatNumber(value.toNumber());
  return value.toString();
};

export type HudActions = {
  onShareChange: (recipeId: RecipeId, value: number) => void;
  onImport: (save: string) => void;
  onExport: () => string;
  onSave: () => void;
  onToggleObservation: () => boolean;
  onToggleViewport: (visible: boolean) => void;
};

export const mountHud = (
  root: HTMLElement,
  state: GameState,
  actions: HudActions,
): (() => void) => {
  root.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#overview">지구2호</a>
      <nav aria-label="주 메뉴">
        <a href="#overview">현황</a>
        <a href="#resources">자원</a>
        <a href="#refinery">정제</a>
        <button type="button" class="view-toggle" data-viewport-toggle aria-pressed="false">관제 전용</button>
        <details class="record-menu">
          <summary>기록</summary>
          <div class="record-panel">
            <label class="save-label" for="save-code">저장 문자열</label>
            <textarea id="save-code" rows="4" spellcheck="false"></textarea>
            <div class="save-actions">
              <button type="button" data-save>현재 저장</button>
              <button type="button" class="secondary" data-export>문자열 내보내기</button>
              <button type="button" class="secondary" data-import>문자열 불러오기</button>
            </div>
            <p data-save-status role="status" aria-live="polite"></p>
          </div>
        </details>
      </nav>
    </header>
    <main class="control-room">
      <h1>관제 현황</h1>
      <div class="station-grid" data-station-grid>
        <aside class="left-rail">
          <section id="overview" class="panel power-panel" aria-label="함선 전력 상태">
            <div class="section-heading"><h2>코어 출력</h2><b class="power-value"><span data-power></span> MW</b></div>
            <p class="subtle">요구 부하 <span data-demand></span> MW</p>
            <div class="meter"><span data-power-meter></span></div>
            <p class="speed-label">전체 생산 가동률 <b data-speed></b></p>
          </section>
          <section id="resources" class="panel resource-panel">
            <div class="section-heading">
              <h2>자원</h2>
              <span class="capacity">한계 <b data-capacity></b></span>
            </div>
            <div class="resource-list" data-resources></div>
          </section>
        </aside>
        <section class="panel viewport-panel" aria-label="3D 관측창">
          <div class="viewport-heading">
            <h2>지구2호 외부 관측</h2>
            <span data-viewport-status>관측 중</span>
          </div>
          <div class="viewport-container" data-viewport></div>
          <div class="viewport-controls">
            <p class="subtle">항해 경과 <b data-game-time></b></p>
            <button type="button" class="secondary" data-observation-toggle aria-pressed="false">저전력 관측 중단</button>
          </div>
        </section>
        <aside class="right-rail">
          <section id="refinery" class="panel refinery-panel">
            <div class="section-heading"><h2>정제 라인 배분</h2></div>
            <p class="hint">가중치에 따라 생산 역량을 나눕니다. 막힌 라인의 여력은 가능한 다른 라인으로 자동 이관됩니다.</p>
            <div class="recipe-list" data-recipes></div>
          </section>
        </aside>
      </div>
    </main>
  `;

  const resourceContainer = root.querySelector<HTMLElement>('[data-resources]');
  const recipeContainer = root.querySelector<HTMLElement>('[data-recipes]');
  const saveInput = root.querySelector<HTMLTextAreaElement>('#save-code');
  const saveStatus = root.querySelector<HTMLElement>('[data-save-status]');
  const observationButton = root.querySelector<HTMLButtonElement>('[data-observation-toggle]');
  const viewportToggle = root.querySelector<HTMLButtonElement>('[data-viewport-toggle]');
  const stationGrid = root.querySelector<HTMLElement>('[data-station-grid]');
  if (
    !resourceContainer ||
    !recipeContainer ||
    !saveInput ||
    !saveStatus ||
    !observationButton ||
    !viewportToggle ||
    !stationGrid
  ) {
    throw new Error('관제 HUD 필수 요소를 찾을 수 없습니다.');
  }

  resourceContainer.innerHTML = RESOURCE_IDS.map(
    (id) => `
      <div class="resource-row">
        <span>${RESOURCE_LABELS[id]}</span>
        <b data-resource="${id}"></b>
        <small>/ <span data-resource-capacity></span></small>
      </div>`,
  ).join('');

  recipeContainer.innerHTML = RECIPES.map(
    (recipe) => `
      <label class="recipe-row">
        <span>${recipe.name}<small>${recipe.powerMW.toLocaleString('ko-KR')} MW</small></span>
        <input type="range" min="0" max="100" step="1" value="${state.refineryShares[recipe.id]}" data-share="${recipe.id}" aria-label="${recipe.name} 배분 가중치" />
        <output data-share-value="${recipe.id}"></output>
      </label>`,
  ).join('');

  const listeners: Array<() => void> = [];
  root.querySelectorAll<HTMLInputElement>('[data-share]').forEach((input) => {
    const recipeId = input.dataset.share as RecipeId;
    const output = root.querySelector<HTMLOutputElement>(`[data-share-value="${recipeId}"]`);
    const handleInput = (): void => {
      const value = Number(input.value);
      actions.onShareChange(recipeId, value);
      if (output) output.value = `${value}%`;
      update();
    };
    input.addEventListener('input', handleInput);
    listeners.push(() => input.removeEventListener('input', handleInput));
  });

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
    observationButton.textContent = paused ? '관측 재개' : '저전력 관측 중단';
    observationButton.setAttribute('aria-pressed', String(paused));
  };
  const handleViewportToggle = (): void => {
    const visible = stationGrid.classList.toggle('viewport-hidden') === false;
    viewportToggle.textContent = visible ? '관제 전용' : '3D 관측 보기';
    viewportToggle.setAttribute('aria-pressed', String(!visible));
    actions.onToggleViewport(visible);
  };
  exportButton?.addEventListener('click', handleExport);
  importButton?.addEventListener('click', handleImport);
  saveButton?.addEventListener('click', handleSave);
  observationButton.addEventListener('click', handleObservationToggle);
  viewportToggle.addEventListener('click', handleViewportToggle);
  listeners.push(
    () => exportButton?.removeEventListener('click', handleExport),
    () => importButton?.removeEventListener('click', handleImport),
    () => saveButton?.removeEventListener('click', handleSave),
    () => observationButton.removeEventListener('click', handleObservationToggle),
    () => viewportToggle.removeEventListener('click', handleViewportToggle),
  );

  let previousValues = new Map<string, string>();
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
    updateText('[data-game-time]', `${formatNumber(state.gameTimeSeconds / 3_600)} 시간`);
    updateText('[data-capacity]', formatResource(state.storageCapacity));

    const meter = root.querySelector<HTMLElement>('[data-power-meter]');
    if (meter) {
      const ratio = state.totalPowerDemandMW.lte(0)
        ? 100
        : Math.min(100, state.powerOutputMW.div(state.totalPowerDemandMW).mul(100).toNumber());
      meter.style.width = `${ratio}%`;
    }
    root.querySelectorAll<HTMLElement>('[data-resource-capacity]').forEach((element) => {
      if (element.textContent !== formatResource(state.storageCapacity)) {
        element.textContent = formatResource(state.storageCapacity);
      }
    });
    for (const id of RESOURCE_IDS) {
      updateText(`[data-resource="${id}"]`, formatResource(state.resources[id]));
    }
    for (const recipe of RECIPES) {
      const input = root.querySelector<HTMLInputElement>(`[data-share="${recipe.id}"]`);
      const output = root.querySelector<HTMLOutputElement>(`[data-share-value="${recipe.id}"]`);
      if (input && Number(input.value) !== state.refineryShares[recipe.id]) {
        input.value = String(state.refineryShares[recipe.id]);
      }
      if (output) output.value = `${state.refineryShares[recipe.id]}%`;
    }
  };
  update();
  window.addEventListener('earth-two-hud-update', update);
  listeners.push(() => window.removeEventListener('earth-two-hud-update', update));

  return () => {
    listeners.forEach((removeListener) => removeListener());
  };
};
