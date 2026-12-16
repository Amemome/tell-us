import {
  BRIDGE_CONTROL_DEFINITIONS,
  getEffectiveBridgeAction,
  setBridgeControlMode,
} from '../sim/bridge';
import { getCurrentHullTier, getHullStageMultiplier, getHullStageSpec } from '../sim/hullSpecs';
import {
  getActiveDroneCount,
  getCurrentShipSpeed,
  getDockedNodes,
  getDroneMiningRange,
  getMaxSimultaneousTargets,
  getSingleBeamMiningSpeed,
} from '../sim/radar';
import type { BridgeControlMode, GameState } from '../sim/state';

const formatNumber = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(value);

const buildMiniGearPath = (cx: number, cy: number, teeth: number, rOut: number, rIn: number): string => {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    const a1 = a0 + step * 0.25;
    const a2 = a0 + step * 0.36;
    const a3 = a0 + step * 0.64;
    const a4 = a0 + step * 0.75;
    const coords: Array<[number, number]> = [
      [cx + Math.cos(a0) * rIn, cy + Math.sin(a0) * rIn],
      [cx + Math.cos(a1) * rIn, cy + Math.sin(a1) * rIn],
      [cx + Math.cos(a2) * rOut, cy + Math.sin(a2) * rOut],
      [cx + Math.cos(a3) * rOut, cy + Math.sin(a3) * rOut],
      [cx + Math.cos(a4) * rIn, cy + Math.sin(a4) * rIn],
    ];
    for (let j = 0; j < coords.length; j += 1) {
      const [x, y] = coords[j];
      pts.push(`${i === 0 && j === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
  }
  return `${pts.join(' ')} Z`;
};

const CONTROL_ICONS: Record<BridgeControlMode, string> = {
  anchor:
    '<polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5"/><circle cx="12" cy="12" r="2.6"/><line x1="12" y1="6" x2="12" y2="9.4"/>',
  cruise:
    '<polygon points="12,3 19,19 12,15.5 5,19"/><line x1="12" y1="6.5" x2="12" y2="15"/>',
  autopilot:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><polygon points="12,4 14,10 12,12 10,10"/><polygon points="12,20 14,14 12,12 10,14"/><line x1="4" y1="12" x2="8" y2="12"/><line x1="16" y1="12" x2="20" y2="12"/>',
};

const CONTROL_INDEX: Record<BridgeControlMode, number> = {
  anchor: 0,
  cruise: 1,
  autopilot: 2,
};

const MEDALLION_ARC_DY: Record<BridgeControlMode, number> = {
  anchor: 10,
  cruise: 0,
  autopilot: 10,
};

export type CenterConsoleMode = 'viewport' | 'refining';

export type BridgePanelHandle = {
  element: HTMLElement;
  setCenterMode: (mode: CenterConsoleMode) => void;
  sync: () => void;
  dispose: () => void;
};

export const mountBridgePanel = (
  state: GameState,
  onMutated: () => void,
  options: {
    initialCenterMode?: CenterConsoleMode;
    onCenterModeChange?: (mode: CenterConsoleMode) => void;
  } = {},
): BridgePanelHandle => {
  const section = document.createElement('div');
  section.id = 'bridge';
  section.className = 'right-phase-pane bridge-phase-pane';
  section.setAttribute('aria-label', '함교 운용 제어 국면');

  let centerMode: CenterConsoleMode = options.initialCenterMode ?? 'viewport';
  const leftGearD = buildMiniGearPath(16, 16, 8, 12.5, 9.2);
  const rightGearD = buildMiniGearPath(16, 16, 8, 12.5, 9.2);

  const slotsHtml = BRIDGE_CONTROL_DEFINITIONS.map(
    (def) => `
      <button
        type="button"
        class="tri-slot oct-medallion"
        data-bridge-control="${def.id}"
        data-active="false"
        data-sub-active="false"
        role="radio"
        aria-checked="false"
        style="--med-dy: ${MEDALLION_ARC_DY[def.id]}px"
        title="${def.summary}"
      >
        <span class="tri-sub-led" aria-hidden="true"></span>
        <span class="tri-main-lamp" aria-hidden="true">
          <span class="tri-main-lens"></span>
        </span>
        <svg class="tri-slot-icon" viewBox="0 0 24 24" aria-hidden="true">
          ${CONTROL_ICONS[def.id]}
        </svg>
        <strong class="tri-slot-name">${def.name}</strong>
        <span class="tri-sub-tag" aria-hidden="true">AUTO</span>
      </button>`,
  ).join('');

  section.innerHTML = `
    <div class="bridge-phase-head">
      <span class="bridge-kicker">⬡ 함교 운용</span>
      <span class="bridge-mode-tag" data-bridge-badge>오토파일럿</span>
    </div>

    <!-- 1. 3-Consecutive Octagonal Medallions along Arc Curve (정박 · 항해 · 오토파일럿) -->
    <div class="bridge-block">
      <div
        class="tri-selector-arc"
        data-tri-selector
        data-selected-index="2"
        role="radiogroup"
        aria-label="함교 운용 3-State 팔각형 메달리온 셀렉터"
      >
        <div class="tri-arc-rail" aria-hidden="true">
          <span class="tri-detent detent-0">◆</span>
          <span class="tri-detent detent-1">◆</span>
          <span class="tri-detent detent-2">◆</span>
          <div class="tri-carriage" data-tri-carriage>
            <span class="tri-carriage-needle"></span>
          </div>
        </div>

        <div class="tri-medallion-row">
          ${slotsHtml}
        </div>

        <div class="tri-status-line">
          <span class="tri-status-led" data-tri-status-led aria-hidden="true"></span>
          <span class="tri-status-text" data-tri-status>오토파일럿 · 자동 항해 중</span>
        </div>
      </div>
    </div>

    <!-- 2. 3 Circular Sight Glass Lenses (선체 배율 · 작전 반경 · 동시 채굴 수) -->
    <div class="bridge-block">
      <h3 class="bridge-subhead">◆ 편대 유리 관측창</h3>
      <div class="sight-glass-trio">
        <div class="sight-glass-unit">
          <div class="sight-glass bridge-sight-lens">
            <b data-tele-hull>T1 ×1</b>
          </div>
          <span class="sight-glass-lbl">선체 배율</span>
        </div>

        <div class="sight-glass-unit is-center">
          <div class="sight-glass bridge-sight-lens">
            <b data-tele-range>24 U</b>
          </div>
          <span class="sight-glass-lbl">작전 반경</span>
        </div>

        <div class="sight-glass-unit">
          <div class="sight-glass bridge-sight-lens">
            <b data-tele-targets>0 / 1기</b>
          </div>
          <span class="sight-glass-lbl">동시 채굴</span>
        </div>
      </div>

      <div class="bridge-engraved-telemetry">
        <span>속도 <b data-tele-speed>0 U/s</b></span>
        <span class="tele-sep">·</span>
        <span>편대 <b data-tele-drones>2기 (×1.0)</b></span>
      </div>
    </div>

    <!-- 3. Bottom Brass Gear Slide Latch (3D 관측 <-> 정제 · 입자 공정) -->
    <div class="bridge-block is-latch-block">
      <h3 class="bridge-subhead">◆ 3D 관측 ↔ 정제 · 입자 공정</h3>
      <div class="brass-slide-actuator" data-center-actuator data-mode="${centerMode}" role="tablist" aria-label="중앙 콘솔 모드 전환">
        <button
          type="button"
          class="slide-end-btn${centerMode === 'viewport' ? ' is-active' : ''}"
          data-center-mode="viewport"
          role="tab"
          aria-selected="${centerMode === 'viewport'}"
          title="3D 아스트롤라베 관측 뷰포트"
        >
          <strong>3D 관측</strong>
        </button>

        <button
          type="button"
          class="slide-track-core"
          data-center-toggle
          title="3D 관측 ↔ 정제 · 입자 공정 황동 기어 슬라이드 절체"
          aria-label="중앙 콘솔 모드 절체"
        >
          <svg class="slide-gear gear-l" viewBox="0 0 32 32" aria-hidden="true">
            <path class="sgear-tooth" d="${leftGearD}" />
            <circle class="sgear-pin" cx="16" cy="16" r="3.5" />
          </svg>
          <span class="slide-rail" aria-hidden="true">
            <span class="slide-bolt">
              <span class="slide-bolt-grip"></span>
            </span>
          </span>
          <svg class="slide-gear gear-r" viewBox="0 0 32 32" aria-hidden="true">
            <path class="sgear-tooth" d="${rightGearD}" />
            <circle class="sgear-pin" cx="16" cy="16" r="3.5" />
          </svg>
        </button>

        <button
          type="button"
          class="slide-end-btn${centerMode === 'refining' ? ' is-active' : ''}"
          data-center-mode="refining"
          role="tab"
          aria-selected="${centerMode === 'refining'}"
          title="폐쇄 루프 정제 · 입자 공정 보드"
        >
          <strong>정제 공정</strong>
        </button>
      </div>
    </div>
  `;

  const triSelectorEl = section.querySelector<HTMLElement>('[data-tri-selector]')!;
  const triStatusLed = section.querySelector<HTMLElement>('[data-tri-status-led]')!;
  const triSlotButtons = Array.from(
    section.querySelectorAll<HTMLButtonElement>('[data-bridge-control]'),
  );

  const prevText = new Map<string, string>();
  const setText = (selector: string, value: string): void => {
    if (prevText.get(selector) === value) return;
    const el = section.querySelector<HTMLElement>(selector);
    if (el) el.textContent = value;
    prevText.set(selector, value);
  };

  const sync = (): void => {
    const controlMode = state.bridge.controlMode;
    const effectiveAction = getEffectiveBridgeAction(state);
    const activeDef =
      BRIDGE_CONTROL_DEFINITIONS.find((d) => d.id === controlMode) ?? BRIDGE_CONTROL_DEFINITIONS[2];

    setText('[data-bridge-badge]', activeDef.name);
    triSelectorEl.dataset.selectedIndex = String(CONTROL_INDEX[controlMode]);

    for (const btn of triSlotButtons) {
      const slotMode = btn.dataset.bridgeControl as BridgeControlMode;
      const isActive = slotMode === controlMode;
      const isSubActive =
        controlMode === 'autopilot' &&
        (slotMode === 'anchor' || slotMode === 'cruise') &&
        slotMode === effectiveAction;

      if (btn.dataset.active !== String(isActive)) {
        btn.dataset.active = String(isActive);
        btn.setAttribute('aria-checked', String(isActive));
      }
      if (btn.dataset.subActive !== String(isSubActive)) {
        btn.dataset.subActive = String(isSubActive);
      }
    }

    const hullTier = getCurrentHullTier(state);
    const hullSpec = getHullStageSpec(hullTier);
    const hullMult = getHullStageMultiplier(state);
    const miningRange = Math.round(getDroneMiningRange(state));
    const maxTargets = getMaxSimultaneousTargets(state);
    const maxTargetsLabel = Number.isFinite(maxTargets) ? String(maxTargets) : '∞';
    const dockedNodes = effectiveAction === 'anchor' ? getDockedNodes(state) : [];

    triStatusLed.dataset.action = effectiveAction;
    if (controlMode === 'autopilot') {
      setText(
        '[data-tri-status]',
        effectiveAction === 'anchor'
          ? `오토파일럿 · 자동 정박 채굴 (${dockedNodes.length}기)`
          : '오토파일럿 · 다음 천체 자동 항해 중',
      );
    } else if (controlMode === 'anchor') {
      setText(
        '[data-tri-status]',
        dockedNodes.length > 0
          ? `정박 · 반경 내 ${dockedNodes.length}기 동시 채굴`
          : '정박 · 작전 반경 내 천체 대기',
      );
    } else {
      setText(
        '[data-tri-status]',
        state.radar.manualSteerActive
          ? '항해 · 수동 조타 침로 비행'
          : '항해 · 자동 정박 비활성 비행',
      );
    }

    setText('[data-tele-hull]', `T${hullSpec.tier} ×${formatNumber(hullMult)}`);
    setText('[data-tele-range]', `${miningRange} U`);
    setText('[data-tele-targets]', `${dockedNodes.length}/${maxTargetsLabel}기`);
    setText('[data-tele-speed]', `${Math.round(getCurrentShipSpeed(state))} U/s`);
    setText(
      '[data-tele-drones]',
      `${getActiveDroneCount(state)}기 (×${getSingleBeamMiningSpeed(state).toFixed(1)})`,
    );
  };

  const actuatorEl = section.querySelector<HTMLElement>('[data-center-actuator]')!;

  const applyCenterModeUI = (nextMode: CenterConsoleMode): void => {
    centerMode = nextMode;
    actuatorEl.dataset.mode = nextMode;
    actuatorEl.querySelectorAll<HTMLButtonElement>('[data-center-mode]').forEach((btn) => {
      const isSelected = btn.dataset.centerMode === nextMode;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });
  };

  const handleClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const centerModeBtn = target.closest<HTMLButtonElement>('[data-center-mode]');
    if (centerModeBtn?.dataset.centerMode) {
      const next = centerModeBtn.dataset.centerMode as CenterConsoleMode;
      if (next !== centerMode) {
        applyCenterModeUI(next);
        options.onCenterModeChange?.(next);
      }
      return;
    }

    if (target.closest('[data-center-toggle]')) {
      const next: CenterConsoleMode = centerMode === 'viewport' ? 'refining' : 'viewport';
      applyCenterModeUI(next);
      options.onCenterModeChange?.(next);
      return;
    }

    const controlBtn = target.closest<HTMLButtonElement>('[data-bridge-control]');
    if (controlBtn?.dataset.bridgeControl) {
      setBridgeControlMode(state, controlBtn.dataset.bridgeControl as BridgeControlMode);
      sync();
      onMutated();
    }
  };

  section.addEventListener('click', handleClick);
  sync();

  return {
    element: section,
    setCenterMode: applyCenterModeUI,
    sync,
    dispose: () => {
      section.removeEventListener('click', handleClick);
    },
  };
};
