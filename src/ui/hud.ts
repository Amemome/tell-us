import { getCurrentHullTier } from '../sim/hullSpecs';
import { getHeadingCompassDeg, getOriginDistance, getSectorLevel } from '../sim/radar';
import type { GameState, RecipeId } from '../sim/state';
import { isEpochUnlocked, TECH_EPOCHS } from '../sim/techTree';
import { mountBridgePanel, type CenterConsoleMode } from './bridgePanel';
import { mountDebugPanel } from './debugPanel';
import { mountNavDeckPanel } from './navDeckPanel';
import { mountFeaturePanels } from './panels';
import { mountRadarPanel } from './radarPanel';
import { mountRefiningFlowPanel } from './refiningFlowPanel';
import { mountResourcePanel } from './resourcePanel';

type RightDiscPhase = 'observation' | 'bridge';

const formatNumber = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(value);

const formatDecimalMW = (value: GameState['powerOutputMW']): string => {
  if (value.lt(1_000_000_000)) return formatNumber(value.toNumber());
  return value.toExponential(2);
};

/** Build SVG 360-degree graduation ticks for the Circular Astrolabe 3D Viewport Bezel */
const buildViewportAstrolabeTicks = (): string => {
  const cx = 230;
  const cy = 230;
  const rOuter = 218;
  const ticks: string[] = [];

  for (let deg = 0; deg < 360; deg += 5) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const isMajor = deg % 15 === 0;
    if (isCardinal) continue;
    const rIn = isMajor ? rOuter - 11 : rOuter - 5;
    const x1 = (cx + Math.cos(rad) * rIn).toFixed(1);
    const y1 = (cy + Math.sin(rad) * rIn).toFixed(1);
    const x2 = (cx + Math.cos(rad) * rOuter).toFixed(1);
    const y2 = (cy + Math.sin(rad) * rOuter).toFixed(1);
    ticks.push(
      `<line class="${isMajor ? 'vp-tick-major' : 'vp-tick-minor'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`,
    );
  }
  return ticks.join('');
};

/** Build SVG semicircular 0%~100% graduation ticks for the Topbar Astrolabe Power Dial */
const buildPowerDialTicks = (): string => {
  const cx = 90;
  const cy = 66;
  const rOut = 52;
  const ticks: string[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const pct = i / 20;
    const rad = Math.PI + pct * Math.PI;
    const isMajor = i % 5 === 0;
    const rIn = isMajor ? rOut - 7 : rOut - 4;
    const x1 = (cx + Math.cos(rad) * rIn).toFixed(1);
    const y1 = (cy + Math.sin(rad) * rIn).toFixed(1);
    const x2 = (cx + Math.cos(rad) * rOut).toFixed(1);
    const y2 = (cy + Math.sin(rad) * rOut).toFixed(1);
    ticks.push(
      `<line class="${isMajor ? 'pd-tick-major' : 'pd-tick-minor'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`,
    );
  }
  return ticks.join('');
};

/**
 * Build Unified Continuous 360° Master Astrolabe Chassis SVG (viewBox="0 0 1000 1000")
 * Shared center (500, 500):
 *  - R_outer = 494 (matches 100% of --r-outer)
 *  - R_mid   = 390 (0.78 * R_outer)
 *  - R_core  = 280 (0.56 * R_outer, exact rim of center 3D Ocular O)
 * Connects Left Resource Arc & Right Command/Observation Arc seamlessly via 12h Zenith & 6h Nadir Bridges.
 */
const buildMasterAstrolabeChassisSvg = (): string => {
  const cx = 500;
  const cy = 500;
  const rOuter = 494;
  const rOuterIn = 480;
  const rMid = 390;
  const rTrackGuide = 335;
  const rCore = 280;

  const outerTicks: string[] = [];
  for (let deg = 0; deg < 360; deg += 2) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const isMajor = deg % 10 === 0;
    if (isCardinal) {
      const dx = (cx + Math.cos(rad) * (rOuter - 7)).toFixed(1);
      const dy = (cy + Math.sin(rad) * (rOuter - 7)).toFixed(1);
      outerTicks.push(
        `<circle class="chassis-cardinal-rivet" cx="${dx}" cy="${dy}" r="3.4" />`,
      );
      continue;
    }
    const r0 = isMajor ? rOuter - 12 : rOuter - 6;
    const x1 = (cx + Math.cos(rad) * r0).toFixed(1);
    const y1 = (cy + Math.sin(rad) * r0).toFixed(1);
    const x2 = (cx + Math.cos(rad) * rOuter).toFixed(1);
    const y2 = (cy + Math.sin(rad) * rOuter).toFixed(1);
    outerTicks.push(
      `<line class="${isMajor ? 'chassis-tick-major' : 'chassis-tick-minor'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`,
    );
  }

  const midTicks: string[] = [];
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 15 === 0;
    const r0 = isMajor ? rMid - 8 : rMid - 4;
    const x1 = (cx + Math.cos(rad) * r0).toFixed(1);
    const y1 = (cy + Math.sin(rad) * r0).toFixed(1);
    const x2 = (cx + Math.cos(rad) * rMid).toFixed(1);
    const y2 = (cy + Math.sin(rad) * rMid).toFixed(1);
    midTicks.push(
      `<line class="${isMajor ? 'chassis-tick-major' : 'chassis-tick-minor'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`,
    );
  }

  // Radial sector dividers framing 12h Zenith Bridge, 6h Nadir Bridge, Left Track & Right Track
  const dividerAngles = [-122, -58, 58, 122, -150, -30, 30, 150];
  const spokes = dividerAngles
    .map((deg) => {
      const rad = (deg * Math.PI) / 180;
      const isBridgeBorder = Math.abs(deg) === 58 || Math.abs(deg) === 122;
      const x1 = (cx + Math.cos(rad) * rCore).toFixed(1);
      const y1 = (cy + Math.sin(rad) * rCore).toFixed(1);
      const x2 = (cx + Math.cos(rad) * rOuterIn).toFixed(1);
      const y2 = (cy + Math.sin(rad) * rOuterIn).toFixed(1);
      return `<line class="${isBridgeBorder ? 'chassis-bridge-spoke' : 'chassis-minor-spoke'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
    })
    .join('');

  // Zenith (12h) & Nadir (6h) Brass Joinery Arch Brackets
  const arcSegment = (r: number, degA: number, degB: number): string => {
    const ra = ((degA - 90) * Math.PI) / 180;
    const rb = ((degB - 90) * Math.PI) / 180;
    const x1 = (cx + Math.cos(ra) * r).toFixed(1);
    const y1 = (cy + Math.sin(ra) * r).toFixed(1);
    const x2 = (cx + Math.cos(rb) * r).toFixed(1);
    const y2 = (cy + Math.sin(rb) * r).toFixed(1);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };

  return `
    <svg
      class="astrolabe-master-chassis"
      data-master-chassis
      viewBox="0 0 1000 1000"
      aria-hidden="true"
    >
      <!-- Subtle Concentric Track Wash -->
      <circle class="chassis-track-fill" cx="${cx}" cy="${cy}" r="${rOuterIn}" />

      <!-- Fixed Outer & Core Continuous 360° Brass Rings -->
      <circle class="chassis-ring-outer" cx="${cx}" cy="${cy}" r="${rOuter}" />
      <circle class="chassis-ring-outer-sub" cx="${cx}" cy="${cy}" r="${rOuterIn}" />
      <circle class="chassis-ring-track-guide" cx="${cx}" cy="${cy}" r="${rTrackGuide}" />
      <circle class="chassis-ring-core" cx="${cx}" cy="${cy}" r="${rCore}" />

      <!-- Rotating Outer 360° Vernier Degree Ring (turns with Left/Right Disc Rotation) -->
      <g class="chassis-outer-rotor" data-chassis-outer-rotor>
        ${outerTicks.join('')}
        <polygon class="chassis-index-gem" points="500,12 505,22 500,28 495,22" />
        <polygon class="chassis-index-gem" points="500,988 505,978 500,972 495,978" />
        <polygon class="chassis-index-gem" points="12,500 22,495 28,500 22,505" />
        <polygon class="chassis-index-gem" points="988,500 978,495 972,500 978,505" />
      </g>

      <!-- Counter-Rotating Mid Orbital Ring (360° continuous) -->
      <g class="chassis-mid-rotor" data-chassis-mid-rotor>
        <circle class="chassis-ring-mid" cx="${cx}" cy="${cy}" r="${rMid}" />
        <circle class="chassis-ring-mid-dash" cx="${cx}" cy="${cy}" r="${rMid - 14}" />
        ${midTicks.join('')}
      </g>

      <!-- Radial Sector & Bridge Dividers -->
      ${spokes}

      <!-- 12h Zenith & 6h Nadir Brass Joinery Brackets locking Left & Right Hemispheres -->
      <path class="chassis-bridge-arc" d="${arcSegment(rOuter - 6, -32, 32)}" />
      <path class="chassis-bridge-arc is-inner" d="${arcSegment(rCore + 12, -32, 32)}" />
      <path class="chassis-bridge-arc" d="${arcSegment(rOuter - 6, 148, 212)}" />
      <path class="chassis-bridge-arc is-inner" d="${arcSegment(rCore + 12, 148, 212)}" />

      <!-- Equatorial 9h & 3h Index Pointers -->
      <polygon class="chassis-equator-spear" points="16,500 32,494 27,500 32,506" />
      <polygon class="chassis-equator-spear" points="984,500 968,494 973,500 968,506" />
    </svg>
  `;
};

const getHighestUnlockedEpoch = (state: GameState) => {
  let highest = TECH_EPOCHS[0];
  for (const ep of TECH_EPOCHS) {
    if (isEpochUnlocked(state, ep.id)) highest = ep;
  }
  return highest;
};

const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
};

export type HudActions = {
  onShareChange?: (recipeId: RecipeId, value: number) => void;
  onImport: (save: string) => void;
  onExport: () => string;
  onSave: () => void;
  onToggleObservation: () => boolean;
  onToggleViewport: (visible: boolean) => void;
  onToggleDebugMode: () => boolean;
  getDebugSpeedMultiplier: () => number;
  setDebugSpeedMultiplier: (speed: number) => void;
  onStateMutated: () => void;
};

export const mountHud = (
  root: HTMLElement,
  state: GameState,
  actions: HudActions,
): (() => void) => {
  const powerDialTicks = buildPowerDialTicks();
  const vpBezelTicks = buildViewportAstrolabeTicks();
  const masterChassisSvg = buildMasterAstrolabeChassisSvg();
  const arcHalfLen = (Math.PI * 43).toFixed(2);

  root.innerHTML = `
    <header class="cockpit-topbar">
      <div class="brand-cartouche">
        <span class="brand-emblem" aria-hidden="true">◆</span>
        <span class="brand">tell-us</span>
        <span class="brand-divider" aria-hidden="true"></span>
        <div class="brand-meta">
          <span class="cartouche-epoch" data-active-epoch>EPOCH I · 개척기</span>
          <span class="hull-tier-mini" data-topbar-hull>T1</span>
          <span class="time-pill" data-game-time>항해 0분</span>
        </div>
      </div>

      <section id="overview" class="power-dial-assembly" aria-label="아스트롤라베 코어 전력 계기">
        <svg class="power-dial-svg" viewBox="0 0 180 76" role="img" aria-label="전력 부하 아스트롤라베 반원 다이얼">
          <path class="pd-arc-outer" d="M 38 66 A 52 52 0 0 1 142 66" />
          <path class="pd-arc-inner" d="M 47 66 A 43 43 0 0 1 133 66" />
          <path
            class="pd-arc-load"
            data-power-arc
            d="M 47 66 A 43 43 0 0 1 133 66"
            stroke-dasharray="${arcHalfLen}"
            stroke-dashoffset="${arcHalfLen}"
          />
          <line class="pd-base-rule" x1="30" y1="66" x2="150" y2="66" />
          ${powerDialTicks}
          <text class="pd-scale-lbl" x="30" y="64" text-anchor="end">0%</text>
          <text class="pd-scale-lbl" x="90" y="10" text-anchor="middle">50%</text>
          <text class="pd-scale-lbl" x="150" y="64" text-anchor="start">100%</text>

          <g class="pd-needle-group" data-power-needle style="--needle-deg: -90deg">
            <polygon class="pd-needle-blade" points="90,22 92.5,66 90,70 87.5,66" />
            <line class="pd-needle-spine" x1="90" y1="24" x2="90" y2="63" />
          </g>
          <circle class="pd-pivot-outer" cx="90" cy="66" r="5.5" />
          <circle class="pd-pivot-inner" cx="90" cy="66" r="2.3" />
        </svg>

        <div class="power-dial-readout">
          <strong class="power-value"><span data-power>0</span> / <span data-demand>0</span> MW</strong>
          <span class="speed-pill"><b data-speed>100%</b></span>
        </div>
      </section>

      <button
        type="button"
        class="tech-trigger-btn"
        data-tech-shutter-toggle
        aria-expanded="false"
        aria-controls="tech-tree-shutter"
        title="기술 트리 열기/닫기 (단축키 T)"
      >
        <svg class="tech-gear-star-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            class="tg-teeth"
            d="M12 1.8 L13.4 4.2 L16.1 3.2 L16.4 6 L19.2 6.3 L18.2 9 L20.6 10.4 L19 12.6 L20.6 14.8 L18.2 16.2 L19.2 18.9 L16.4 19.2 L16.1 22 L13.4 21 L12 23.4 L10.6 21 L7.9 22 L7.6 19.2 L4.8 18.9 L5.8 16.2 L3.4 14.8 L5 12.6 L3.4 10.4 L5.8 9 L4.8 6.3 L7.6 6 L7.9 3.2 L10.6 4.2 Z"
          />
          <circle class="tg-ring" cx="12" cy="12.6" r="5.6" />
          <polygon class="tg-star" points="12,8.2 13.2,11.4 16.4,12.6 13.2,13.8 12,17 10.8,13.8 7.6,12.6 10.8,11.4" />
        </svg>
        <span class="tech-trigger-label">기술 트리</span>
        <span class="tech-trigger-epoch" data-latch-epoch>EPOCH I</span>
        <kbd class="tech-trigger-kbd">T</kbd>
        <span class="tech-trigger-caret" aria-hidden="true">▾</span>
        <span class="tech-ready-badge" data-tech-ready-count hidden>0</span>
      </button>

      <div class="topbar-actions">
        <button type="button" class="debug-topbar-btn" data-debug-toggle aria-pressed="false" title="실제 저장에 영향 없는 샌드박스 디버깅 모드 전환">⚙ 디버그</button>
        <button type="button" class="obs-toggle" data-observation-toggle aria-pressed="false" title="3D 관측 루프 일시 중단/재개">관측 중단</button>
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

    <div data-debug-slot></div>

    <main class="cockpit-main">
      <div class="cockpit-deck" data-cockpit-deck>
        <!-- Unified Continuous 360° Concentric Astrolabe Master Chassis (Shared cx, cy) -->
        ${masterChassisSvg}

        <!-- 12h Zenith Bridge Plaque: Connects Left & Right Hemispheres at Crown -->
        <div class="chassis-zenith-bridge" data-viewport-heading>
          <span class="vp-crown-status" data-viewport-status>관측 중</span>
          <div data-nav-top-arc-slot></div>
        </div>

        <!-- 6h Nadir Bridge Plaque: Locks Left & Right Hemispheres at Base -->
        <div class="chassis-nadir-bridge" aria-label="천저 자오선 명판">
          <span class="nadir-gem" aria-hidden="true">◆</span>
          <span class="nadir-readout" data-nadir-meridian>자오선 000° · 원점 0U · 구역 Lv.1</span>
          <span class="nadir-gem" aria-hidden="true">◆</span>
        </div>

        <!-- Left Arc Orbit (7:30 ~ 10:30): Rotary Resource Track -->
        <div class="astrolabe-left-wing" data-left-wing>
          <div data-resource-slot></div>
        </div>

        <!-- Center Core (R_core = 0.56 * R_outer) + 7:30 Helm + 4:30 Radar Scope + Refining Chamber -->
        <section class="viewport-panel observatory-stage-panel" data-viewport-panel aria-label="대형 주경 3D 관측창 및 폐쇄 루프 공정 보드">
          <div class="astrolabe-viewport-stage" data-viewport-stage>
            <div class="vp-ocular-cluster">
              <div class="vp-circle-shell">
                <div class="viewport-container" data-viewport></div>
                <svg class="viewport-astrolabe-svg" viewBox="0 0 460 460" aria-hidden="true">
                  <g class="astro-orbit-cw">
                    <circle class="vp-orbit-ring" cx="230" cy="230" r="206" stroke-dasharray="18 10 4 10" />
                    <circle class="vp-orbit-node" cx="230" cy="24" r="3.5" />
                    <circle class="vp-orbit-node" cx="230" cy="436" r="3.5" />
                  </g>
                  <g class="astro-orbit-ccw">
                    <circle class="vp-orbit-ring-inner" cx="230" cy="230" r="196" stroke-dasharray="6 14" />
                    <polygon class="vp-orbit-gem" points="426,230 421,234 416,230 421,226" />
                    <polygon class="vp-orbit-gem" points="34,230 39,234 44,230 39,226" />
                  </g>

                  <circle class="vp-bezel-outer" cx="230" cy="230" r="222" />
                  <circle class="vp-bezel-mid" cx="230" cy="230" r="218" />
                  <circle class="vp-bezel-inner" cx="230" cy="230" r="188" />
                  ${vpBezelTicks}

                  <polygon class="vp-compass-spear" points="230,2 236,24 230,36 224,24" />
                  <polygon class="vp-compass-spear" points="458,230 436,236 424,230 436,224" />
                  <polygon class="vp-compass-spear" points="230,458 236,436 230,424 224,436" />
                  <polygon class="vp-compass-spear" points="2,230 24,236 36,230 24,224" />
                </svg>
              </div>

              <!-- 7:30 Lower-Left Rim: Xbox 2-Axis Brass Thumbstick + Octagonal [◇ 자유 순항] -->
              <div data-nav-bottom-arc-slot></div>

              <!-- 4:30 Lower-Right Rim: Meshed Circular Finder Radar (R_outer * 0.34, strictly inside R_outer) -->
              <div data-radar-scope-slot></div>
            </div>
          </div>

          <div data-refining-flow-slot></div>
        </section>

        <!-- Right Arc Orbit (1:30 ~ 4:30): Rotary Command & Observation Track -->
        <div class="astrolabe-right-wing" data-right-wing>
          <section class="right-rotary-disc" data-right-disc aria-label="우측 회전식 함교 및 관측 원판">
            <header class="right-rotary-crown">
              <h2 data-right-phase-title>항법 · 천체 관측</h2>
              <span class="right-phase-indicator" data-right-phase-deg>344°</span>
            </header>

            <div class="right-rotary-stage">
              <div class="right-phase-switches" role="tablist" aria-label="우측 원판 국면 전환">
                <button
                  type="button"
                  class="right-phase-tab active"
                  data-right-phase="observation"
                  role="tab"
                  aria-selected="true"
                  title="항법 · 천체 관측 국면으로 원판 회전"
                >
                  <span class="right-tab-pilot" aria-hidden="true"></span>
                  <span class="right-tab-glyph" aria-hidden="true">◈</span>
                  <span class="right-tab-lbl">항법·관측</span>
                </button>
                <button
                  type="button"
                  class="right-phase-tab"
                  data-right-phase="bridge"
                  role="tab"
                  aria-selected="false"
                  title="함교 · 운용 제어 국면으로 원판 회전"
                >
                  <span class="right-tab-pilot" aria-hidden="true"></span>
                  <span class="right-tab-glyph" aria-hidden="true">⬡</span>
                  <span class="right-tab-lbl">함교·제어</span>
                </button>
              </div>

              <div class="right-phase-viewport">
                <div data-radar-obs-slot></div>
                <div data-bridge-slot></div>
              </div>
            </div>

            <footer class="right-rotary-foot">
              <span>↻ 휠 회전</span>
              <span data-right-phase-code>국면 1 / 2</span>
            </footer>
          </section>
        </div>
      </div>
    </main>

    <!-- Top Dropdown Tech Tree Shutter (Preserves Topbar & Left Resource Track) -->
    <div class="tech-shutter-clip" data-tech-shutter-clip aria-hidden="true">
      <div id="tech-tree-shutter" class="tech-shutter-shell" data-tech-shutter>
        <div data-tech-shutter-slot></div>
      </div>
    </div>
  `;

  const cockpitDeck = root.querySelector<HTMLElement>('[data-cockpit-deck]')!;
  const viewportPanel = root.querySelector<HTMLElement>('[data-viewport-panel]')!;
  const rightDiscEl = root.querySelector<HTMLElement>('[data-right-disc]')!;
  const rightPhaseTitleEl = root.querySelector<HTMLElement>('[data-right-phase-title]')!;
  const rightPhaseDegEl = root.querySelector<HTMLElement>('[data-right-phase-deg]')!;
  const rightPhaseCodeEl = root.querySelector<HTMLElement>('[data-right-phase-code]')!;
  const debugToggleBtn = root.querySelector<HTMLButtonElement>('[data-debug-toggle]')!;
  const techShutterToggleBtn = root.querySelector<HTMLButtonElement>('[data-tech-shutter-toggle]')!;
  const techReadyCountBadge = root.querySelector<HTMLElement>('[data-tech-ready-count]')!;
  const techShutterClip = root.querySelector<HTMLElement>('[data-tech-shutter-clip]')!;
  const powerNeedleEl = root.querySelector<SVGGElement>('[data-power-needle]')!;
  const powerArcEl = root.querySelector<SVGPathElement>('[data-power-arc]')!;

  let centerMode: CenterConsoleMode = 'viewport';
  let rightPhase: RightDiscPhase = 'observation';
  let leftDiscRotDeg = -22;
  let rightDiscRotDeg = -16;
  let lastRightWheelAt = 0;
  let techShutterOpen = false;
  let modeTransitionTimer: number | null = null;
  let modeCircuitRedrawTimer: number | null = null;

  const syncMasterChassisRotation = (): void => {
    const outerRot = leftDiscRotDeg + rightDiscRotDeg * 0.65;
    const midRot = -leftDiscRotDeg * 0.55 + rightDiscRotDeg * 0.9;
    cockpitDeck.style.setProperty('--master-outer-rot', `${outerRot.toFixed(1)}deg`);
    cockpitDeck.style.setProperty('--master-mid-rot', `${midRot.toFixed(1)}deg`);
  };

  const notifyMutated = (): void => {
    actions.onStateMutated();
    update();
  };

  const syncEffectiveViewportVisibility = (): void => {
    actions.onToggleViewport(centerMode === 'viewport');
  };

  const setTechShutterOpen = (nextOpen: boolean): void => {
    if (techShutterOpen === nextOpen) return;
    techShutterOpen = nextOpen;
    techShutterClip.classList.toggle('is-open', techShutterOpen);
    techShutterClip.setAttribute('aria-hidden', String(!techShutterOpen));
    techShutterToggleBtn.classList.toggle('is-open', techShutterOpen);
    techShutterToggleBtn.setAttribute('aria-expanded', String(techShutterOpen));
    if (techShutterOpen) {
      featurePanels.sync();
    }
  };

  const resourcePanel = mountResourcePanel(state);
  root.querySelector('[data-resource-slot]')!.replaceWith(resourcePanel.element);

  const navDeckPanel = mountNavDeckPanel(state, notifyMutated);
  root.querySelector('[data-nav-top-arc-slot]')!.replaceWith(navDeckPanel.topArcElement);
  root.querySelector('[data-nav-bottom-arc-slot]')!.replaceWith(navDeckPanel.bottomArcElement);

  const refiningFlowPanel = mountRefiningFlowPanel(state, cockpitDeck, notifyMutated, {
    onReturnToViewport: () => {
      bridgePanel.setCenterMode('viewport');
      applyCenterMode('viewport');
    },
  });
  root.querySelector('[data-refining-flow-slot]')!.replaceWith(refiningFlowPanel.element);
  cockpitDeck.append(refiningFlowPanel.circuitSvg);

  const radarPanel = mountRadarPanel(state, notifyMutated);
  root.querySelector('[data-radar-scope-slot]')!.replaceWith(radarPanel.scopeElement);
  root.querySelector('[data-radar-obs-slot]')!.replaceWith(radarPanel.observationElement);

  const applyCenterMode = (nextMode: CenterConsoleMode): void => {
    centerMode = nextMode;
    const isRefining = nextMode === 'refining';

    if (modeTransitionTimer !== null) window.clearTimeout(modeTransitionTimer);
    if (modeCircuitRedrawTimer !== null) window.clearTimeout(modeCircuitRedrawTimer);

    viewportPanel.removeAttribute('data-mode-transition');
    void viewportPanel.offsetWidth;
    viewportPanel.dataset.modeTransition = isRefining ? 'to-refining' : 'to-viewport';

    viewportPanel.classList.toggle('is-refining-mode', isRefining);
    cockpitDeck.classList.toggle('is-refining-mode', isRefining);
    refiningFlowPanel.setActive(isRefining);
    syncEffectiveViewportVisibility();

    if (isRefining) {
      modeCircuitRedrawTimer = window.setTimeout(() => {
        modeCircuitRedrawTimer = null;
        refiningFlowPanel.scheduleCircuitRedraw();
      }, 310);
    }

    modeTransitionTimer = window.setTimeout(() => {
      modeTransitionTimer = null;
      viewportPanel.removeAttribute('data-mode-transition');
    }, 420);
  };

  const bridgePanel = mountBridgePanel(state, notifyMutated, {
    initialCenterMode: centerMode,
    onCenterModeChange: applyCenterMode,
  });
  root.querySelector('[data-bridge-slot]')!.replaceWith(bridgePanel.element);

  const applyRightDiscPhase = (nextPhase: RightDiscPhase): void => {
    rightPhase = nextPhase;
    const isObs = nextPhase === 'observation';
    rightDiscRotDeg = isObs ? -16 : 16;
    syncMasterChassisRotation();

    radarPanel.observationElement.hidden = !isObs;
    bridgePanel.element.hidden = isObs;
    rightPhaseTitleEl.textContent = isObs ? '항법 · 천체 관측' : '함교 · 운용 제어';
    rightPhaseDegEl.textContent = isObs ? '344°' : '016°';
    rightPhaseCodeEl.textContent = isObs ? '국면 1 / 2' : '국면 2 / 2';

    rightDiscEl.querySelectorAll<HTMLButtonElement>('[data-right-phase]').forEach((btn) => {
      const selected = btn.dataset.rightPhase === nextPhase;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-selected', String(selected));
    });
  };

  const handleLeftDiscRotated = (event: Event): void => {
    const detail = (event as CustomEvent<{ rotDeg?: number }>).detail;
    if (typeof detail?.rotDeg === 'number') {
      leftDiscRotDeg = detail.rotDeg;
      syncMasterChassisRotation();
    }
  };

  const handleRightDiscClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const tab = target.closest<HTMLButtonElement>('[data-right-phase]');
    const nextPhase = tab?.dataset.rightPhase as RightDiscPhase | undefined;
    if (nextPhase && nextPhase !== rightPhase) {
      applyRightDiscPhase(nextPhase);
    }
  };

  const handleRightDiscWheel = (event: WheelEvent): void => {
    if (Math.abs(event.deltaY) < 4) return;
    const target = event.target;
    if (rightPhase === 'observation' && target instanceof Element) {
      const contactList = target.closest<HTMLElement>('[data-radar-list]');
      if (contactList && contactList.scrollHeight > contactList.clientHeight + 4) {
        const atTop = contactList.scrollTop <= 1;
        const atBottom =
          contactList.scrollTop + contactList.clientHeight >= contactList.scrollHeight - 2;
        if ((event.deltaY < 0 && !atTop) || (event.deltaY > 0 && !atBottom)) {
          return;
        }
      }
    }

    event.preventDefault();
    const now = performance.now();
    if (now - lastRightWheelAt < 240) return;
    lastRightWheelAt = now;
    applyRightDiscPhase(rightPhase === 'observation' ? 'bridge' : 'observation');
  };

  const setDebugUiState = (enabled: boolean): void => {
    debugToggleBtn.classList.toggle('is-active', enabled);
    debugToggleBtn.setAttribute('aria-pressed', String(enabled));
    debugToggleBtn.textContent = enabled ? '⚙ 디버그 ON' : '⚙ 디버그';
    debugPanel.setActive(enabled);
  };

  const handleToggleDebug = (): void => {
    const enabled = actions.onToggleDebugMode();
    setDebugUiState(enabled);
    update();
  };

  const debugPanel = mountDebugPanel(state, {
    getSpeedMultiplier: actions.getDebugSpeedMultiplier,
    setSpeedMultiplier: actions.setDebugSpeedMultiplier,
    onExitDebug: () => {
      const enabled = actions.onToggleDebugMode();
      setDebugUiState(enabled);
      update();
    },
    onMutated: notifyMutated,
  });
  root.querySelector('[data-debug-slot]')!.replaceWith(debugPanel.element);

  const featurePanels = mountFeaturePanels(state, notifyMutated, {
    onRequestClose: () => setTechShutterOpen(false),
  });
  root.querySelector('[data-tech-shutter-slot]')!.replaceWith(featurePanels.element);

  const saveInput = root.querySelector<HTMLTextAreaElement>('#save-code')!;
  const saveStatus = root.querySelector<HTMLElement>('[data-save-status]')!;
  const observationButton = root.querySelector<HTMLButtonElement>('[data-observation-toggle]')!;
  const exportButton = root.querySelector<HTMLButtonElement>('[data-export]');
  const importButton = root.querySelector<HTMLButtonElement>('[data-import]');
  const saveButton = root.querySelector<HTMLButtonElement>('[data-save]');

  const handleTechShutterToggle = (): void => {
    setTechShutterOpen(!techShutterOpen);
  };

  const handleGlobalKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;

    if (event.key === 'Escape' && techShutterOpen) {
      event.preventDefault();
      setTechShutterOpen(false);
      return;
    }

    if ((event.key === 't' || event.key === 'T') && !event.repeat) {
      event.preventDefault();
      setTechShutterOpen(!techShutterOpen);
    }
  };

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

  cockpitDeck.addEventListener('tell-us-disc-rotated', handleLeftDiscRotated);
  rightDiscEl.addEventListener('click', handleRightDiscClick);
  rightDiscEl.addEventListener('wheel', handleRightDiscWheel, { passive: false });
  techShutterToggleBtn.addEventListener('click', handleTechShutterToggle);
  window.addEventListener('keydown', handleGlobalKeyDown);
  exportButton?.addEventListener('click', handleExport);
  importButton?.addEventListener('click', handleImport);
  saveButton?.addEventListener('click', handleSave);
  observationButton.addEventListener('click', handleObservationToggle);
  debugToggleBtn.addEventListener('click', handleToggleDebug);

  applyRightDiscPhase('observation');
  syncMasterChassisRotation();

  const previousValues = new Map<string, string>();
  const updateText = (selector: string, value: string): void => {
    if (previousValues.get(selector) === value) return;
    const element = root.querySelector<HTMLElement>(selector);
    if (element) element.textContent = value;
    previousValues.set(selector, value);
  };

  const arcLenNum = Math.PI * 43;

  const update = (): void => {
    const highestEpoch = getHighestUnlockedEpoch(state);
    updateText('[data-active-epoch]', `${highestEpoch.code} · ${highestEpoch.name}`);
    updateText('[data-latch-epoch]', highestEpoch.code);
    updateText('[data-topbar-hull]', `T${getCurrentHullTier(state)}`);
    updateText('[data-power]', formatDecimalMW(state.powerOutputMW));
    updateText('[data-demand]', formatDecimalMW(state.totalPowerDemandMW));
    updateText('[data-speed]', `${formatNumber(state.operationSpeed * 100)}%`);
    updateText('[data-game-time]', `항해 ${formatNumber(state.gameTimeSeconds / 60)}분`);

    const headingDeg = String(getHeadingCompassDeg(state)).padStart(3, '0');
    const originR = Math.round(getOriginDistance(state));
    const sectorLv = getSectorLevel(state);
    updateText('[data-nadir-meridian]', `자오선 ${headingDeg}° · 원점 ${originR}U · 구역 Lv.${sectorLv}`);

    const rawLoad = state.powerOutputMW.lte(0)
      ? 1
      : state.totalPowerDemandMW.div(state.powerOutputMW).toNumber();
    const clampedLoad = Number.isFinite(rawLoad) ? Math.max(0, Math.min(1, rawLoad)) : 0;
    const needleDeg = -90 + clampedLoad * 180;
    const dashOffset = arcLenNum * (1 - clampedLoad);
    const loadState = rawLoad > 1.001 ? 'overload' : clampedLoad > 0.75 ? 'high' : 'nominal';

    powerNeedleEl.style.setProperty('--needle-deg', `${needleDeg.toFixed(1)}deg`);
    powerArcEl.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
    powerArcEl.dataset.loadState = loadState;

    resourcePanel.sync();
    navDeckPanel.sync();
    refiningFlowPanel.sync();
    radarPanel.sync();
    bridgePanel.sync();
    featurePanels.sync();
    const readyCount = featurePanels.getAffordableCount();
    techShutterToggleBtn.classList.toggle('has-affordable', readyCount > 0);
    techReadyCountBadge.hidden = readyCount <= 0;
    if (readyCount > 0) {
      const badgeStr = readyCount > 99 ? '99+' : String(readyCount);
      if (techReadyCountBadge.textContent !== badgeStr) {
        techReadyCountBadge.textContent = badgeStr;
      }
    }
    debugPanel.sync();
  };

  update();
  window.addEventListener('tell-us-hud-update', update);

  return () => {
    if (modeTransitionTimer !== null) window.clearTimeout(modeTransitionTimer);
    if (modeCircuitRedrawTimer !== null) window.clearTimeout(modeCircuitRedrawTimer);
    window.removeEventListener('tell-us-hud-update', update);
    window.removeEventListener('keydown', handleGlobalKeyDown);
    cockpitDeck.removeEventListener('tell-us-disc-rotated', handleLeftDiscRotated);
    rightDiscEl.removeEventListener('click', handleRightDiscClick);
    rightDiscEl.removeEventListener('wheel', handleRightDiscWheel);
    techShutterToggleBtn.removeEventListener('click', handleTechShutterToggle);
    exportButton?.removeEventListener('click', handleExport);
    importButton?.removeEventListener('click', handleImport);
    saveButton?.removeEventListener('click', handleSave);
    observationButton.removeEventListener('click', handleObservationToggle);
    debugToggleBtn.removeEventListener('click', handleToggleDebug);
    resourcePanel.dispose();
    navDeckPanel.dispose();
    refiningFlowPanel.dispose();
    radarPanel.dispose();
    bridgePanel.dispose();
    featurePanels.dispose();
    debugPanel.dispose();
  };
};
