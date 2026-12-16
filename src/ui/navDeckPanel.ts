import { setBridgeControlMode } from '../sim/bridge';
import {
  applyAnalogSteer,
  getHeadingCompassDeg,
  getOriginDistance,
  getPitchDeg,
  getSectorLevel,
  getSectorPhysicalSizeMultiplier,
  levelShipPitch,
} from '../sim/radar';
import type { GameState } from '../sim/state';

const formatCoord = (value: number): string => {
  const rounded = Math.round(value);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
};

const STICK_MAX_TRAVEL_PX = 22;
const STICK_DEADZONE = 0.08;
const STICK_CURVE_EXP = 1.35;
const SYNC_INTERVAL_MS = 28;

const applyResponseCurve = (rawX: number, rawY: number): [number, number] => {
  const mag = Math.hypot(rawX, rawY);
  if (mag <= STICK_DEADZONE) return [0, 0];
  const clampedMag = Math.min(1, mag);
  const curved = Math.pow((clampedMag - STICK_DEADZONE) / (1 - STICK_DEADZONE), STICK_CURVE_EXP);
  return [(rawX / mag) * curved, (rawY / mag) * curved];
};

const buildStickReticleSvg = (): string => {
  const ticks: string[] = [];
  for (const offset of [-22, -16, -10, 10, 16, 22]) {
    const isMajor = Math.abs(offset) === 16;
    const len = isMajor ? 3.2 : 1.9;
    ticks.push(
      `<line class="stick-cross-tick" x1="${40 + offset}" y1="${40 - len}" x2="${40 + offset}" y2="${40 + len}" />`,
      `<line class="stick-cross-tick" x1="${40 - len}" y1="${40 + offset}" x2="${40 + len}" y2="${40 + offset}" />`,
    );
  }
  return `
    <svg class="stick-reticle-svg" viewBox="0 0 80 80" aria-hidden="true">
      <circle class="stick-ring-outer" cx="40" cy="40" r="37.5" />
      <circle class="stick-ring-inner" cx="40" cy="40" r="32.5" />
      <circle class="stick-ring-dash" cx="40" cy="40" r="22" stroke-dasharray="3 4" />
      <line class="stick-cross-axis" x1="10" y1="40" x2="70" y2="40" />
      <line class="stick-cross-axis" x1="40" y1="10" x2="40" y2="70" />
      ${ticks.join('')}
      <polygon class="stick-cardinal-mark" points="40,4 42.2,8.5 37.8,8.5" />
      <polygon class="stick-cardinal-mark" points="40,76 42.2,71.5 37.8,71.5" />
      <polygon class="stick-cardinal-mark" points="4,40 8.5,37.8 8.5,42.2" />
      <polygon class="stick-cardinal-mark" points="76,40 71.5,37.8 71.5,42.2" />
    </svg>
  `;
};

const buildTopVernierCollarSvg = (): string => `
  <svg class="ocular-top-vernier-svg" viewBox="0 0 680 96" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
    <!-- Center Meridian Inverted Triangle Aiming Marker (▼) -->
    <polygon class="vernier-meridian-caret" points="340,22 334,11 346,11" />

    <!-- Symmetric Left & Right 45° Brass Leader Lines + Baseline Rules + Vertical Vernier End Ticks -->
    <polyline class="vernier-leader-line" points="262,48 242,68 18,68" />
    <line class="vernier-end-tick" x1="18" y1="58" x2="18" y2="78" />
    <line class="vernier-base-ticks" x1="28" y1="71" x2="234" y2="71" />
    <polygon class="vernier-leader-pin" points="242,64.5 245.5,68 242,71.5 238.5,68" />

    <polyline class="vernier-leader-line" points="418,48 438,68 662,68" />
    <line class="vernier-end-tick" x1="662" y1="58" x2="662" y2="78" />
    <line class="vernier-base-ticks" x1="446" y1="71" x2="652" y2="71" />
    <polygon class="vernier-leader-pin" points="438,64.5 441.5,68 438,71.5 434.5,68" />
  </svg>
`;

const SECTOR_MEDALLION_FRAME_SVG = `
  <svg class="sector-medallion-svg" viewBox="0 0 180 56" preserveAspectRatio="none" aria-hidden="true">
    <polygon
      class="sec-med-bg"
      points="13,2 167,2 178,13 178,43 167,54 13,54 2,43 2,13"
    />
    <polygon
      class="sec-med-outer"
      points="13,2 167,2 178,13 178,43 167,54 13,54 2,43 2,13"
      vector-effect="non-scaling-stroke"
    />
    <polygon
      class="sec-med-inner"
      points="16,6 164,6 174,16 174,40 164,50 16,50 6,40 6,16"
      vector-effect="non-scaling-stroke"
    />
    <polygon class="sec-med-rivet" points="16,9 19,12 16,15 13,12" />
    <polygon class="sec-med-rivet" points="164,9 167,12 164,15 161,12" />
    <polygon class="sec-med-rivet" points="16,41 19,44 16,47 13,44" />
    <polygon class="sec-med-rivet" points="164,41 167,44 164,47 161,44" />
  </svg>
`;

export type NavDeckHandle = {
  topArcElement: HTMLElement;
  bottomArcElement: HTMLElement;
  sync: () => void;
  dispose: () => void;
};

export const mountNavDeckPanel = (
  state: GameState,
  onSteered: () => void,
): NavDeckHandle => {
  // Top Meridian Vernier Telemetry Assembly: Curved Arc Collar + Center Octagonal Sector Medallion + 45° Leader Wings
  const topArc = document.createElement('div');
  topArc.className = 'vp-meridian-assembly';
  topArc.setAttribute('aria-label', '성간 좌표 · 구역 레벨 · 방위 자오선 계측기');
  topArc.innerHTML = `
    ${buildTopVernierCollarSvg()}
    <div class="meridian-grid">
      <div class="meridian-wing is-left">
        <div class="meridian-wing-main">
          <span class="wing-pin" aria-hidden="true">◆</span>
          <span class="wing-label">좌표</span>
          <span class="wing-origin" data-vp-origin>원점 0U</span>
        </div>
        <div class="vp-xyz-stack" aria-label="함선 3축 좌표">
          <div class="vp-coord-row"><span class="vp-axis">X</span><code class="vp-xyz" data-vp-x>+0</code></div>
          <div class="vp-coord-row"><span class="vp-axis">Y</span><code class="vp-xyz" data-vp-y>+0</code></div>
          <div class="vp-coord-row"><span class="vp-axis">Z</span><code class="vp-xyz" data-vp-z>+0</code></div>
        </div>
      </div>

      <div class="meridian-sector-medallion">
        ${SECTOR_MEDALLION_FRAME_SVG}
        <div class="sector-medallion-body">
          <div class="sector-med-top">
            <span class="sector-jade-pip" aria-hidden="true"></span>
            <span class="sector-med-mult" data-vp-sector-mult>×1.00</span>
          </div>
          <strong class="sector-med-level" data-vp-sector>구역 Lv.1</strong>
        </div>
      </div>

      <div class="meridian-wing is-right">
        <div class="meridian-wing-main">
          <code class="vp-hdg" data-vp-hdg>000° · 고도 +0°</code>
          <span class="wing-label">방위</span>
          <span class="wing-pin" aria-hidden="true">◆</span>
        </div>
        <div class="meridian-wing-sub">
          <span class="vp-nav-tag" data-vp-navmode>성간 항해</span>
        </div>
      </div>
    </div>
  `;

  // Lower-Left Ocular Rim Compact Helm: Xbox-Style 2-Axis Brass Thumbstick + Single Engraved [ ◇ 오토파일럿 ] Button
  const bottomArc = document.createElement('div');
  bottomArc.className = 'vp-bottom-arc-helm';
  bottomArc.setAttribute('aria-label', '수동 조타 썸스틱 및 오토파일럿 전환 제어');
  bottomArc.innerHTML = `
    <div class="vp-arc-stick-mount" role="group" aria-label="2축 아날로그 조타 썸스틱">
      <div
        class="xbox-stick-housing"
        data-stick-well
        role="application"
        tabindex="0"
        title="드래그하여 좌우 선회 및 상하 고도를 연속 제어 (중앙 클릭 시 수평 정렬)"
        aria-label="2축 아날로그 조타 썸스틱. 드래그하여 좌우 선회 및 상하 고도를 연속 제어하고, 중앙을 탭하면 수평 정렬합니다."
      >
        ${buildStickReticleSvg()}
        <div class="xbox-stick-glow" data-stick-glow aria-hidden="true"></div>
        <div class="xbox-stick-stalk" data-stick-stalk aria-hidden="true"></div>
        <div class="xbox-stick-cap" data-stick-cap aria-hidden="true">
          <div class="xbox-cap-grip"></div>
          <div class="xbox-cap-dish">
            <span class="xbox-cap-core">LS</span>
          </div>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="helm-free-cruise-btn"
      data-steer="autopilot"
      aria-pressed="false"
      title="수동 조타를 해제하고 오토파일럿 모드로 전환"
    >
      <span class="free-cruise-pilot" aria-hidden="true"></span>
      <span class="free-cruise-label">오토파일럿</span>
    </button>
  `;

  const stickWell = bottomArc.querySelector<HTMLElement>('[data-stick-well]')!;
  const stickCap = bottomArc.querySelector<HTMLElement>('[data-stick-cap]')!;
  const stickStalk = bottomArc.querySelector<HTMLElement>('[data-stick-stalk]')!;
  const stickGlow = bottomArc.querySelector<HTMLElement>('[data-stick-glow]')!;
  const autopilotBtn = bottomArc.querySelector<HTMLButtonElement>('[data-steer="autopilot"]')!;

  const prevText = new Map<string, string>();
  const setText = (selector: string, value: string): void => {
    if (prevText.get(selector) === value) return;
    const el =
      topArc.querySelector<HTMLElement>(selector) ?? bottomArc.querySelector<HTMLElement>(selector);
    if (el) el.textContent = value;
    prevText.set(selector, value);
  };

  let activePointerId: number | null = null;
  let pointerDownMoved = false;
  let pointerRawX = 0;
  let pointerRawY = 0;

  const heldKeys = new Set<string>();
  let connectedGamepads = 0;
  let prevL3Pressed = false;

  let rafId: number | null = null;
  let lastFrameMs = 0;
  let lastSyncMs = 0;
  let disposed = false;

  const renderStickVisual = (nx: number, ny: number, isDragging: boolean): void => {
    const tx = nx * STICK_MAX_TRAVEL_PX;
    const ty = ny * STICK_MAX_TRAVEL_PX;
    const tiltX = -ny * 16;
    const tiltY = nx * 16;
    const mag = Math.min(1, Math.hypot(nx, ny));

    stickWell.classList.toggle('is-dragging', isDragging);
    stickWell.classList.toggle('is-active', mag > STICK_DEADZONE);

    stickCap.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotateX(${tiltX.toFixed(1)}deg) rotateY(${tiltY.toFixed(1)}deg)`;
    stickStalk.style.transform = `translate3d(${(tx * 0.42).toFixed(1)}px, ${(ty * 0.42).toFixed(1)}px, 0)`;

    if (mag > STICK_DEADZONE) {
      const deg = (Math.atan2(ny, nx) * 180) / Math.PI + 90;
      stickGlow.style.opacity = String(Math.min(1, 0.25 + mag * 0.75));
      stickGlow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    } else {
      stickGlow.style.opacity = '0';
    }
  };

  const getCombinedRawAxes = (): [number, number] => {
    if (activePointerId !== null) {
      return [pointerRawX, pointerRawY];
    }

    let kx = 0;
    let ky = 0;
    if (heldKeys.has('ArrowLeft')) kx -= 1;
    if (heldKeys.has('ArrowRight')) kx += 1;
    if (heldKeys.has('ArrowUp')) ky -= 1;
    if (heldKeys.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      return [kx / len, ky / len];
    }

    if (connectedGamepads > 0 && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      for (const pad of pads) {
        if (!pad) continue;
        const l3 = Boolean(pad.buttons[10]?.pressed);
        if (l3 && !prevL3Pressed) {
          levelShipPitch(state);
          sync();
          onSteered();
        }
        prevL3Pressed = l3;
        const gx = pad.axes[0] ?? 0;
        const gy = pad.axes[1] ?? 0;
        const gMag = Math.hypot(gx, gy);
        if (gMag > STICK_DEADZONE) {
          return gMag > 1 ? [gx / gMag, gy / gMag] : [gx, gy];
        }
      }
    }

    return [0, 0];
  };

  const shouldRunLoop = (): boolean =>
    !disposed && (activePointerId !== null || heldKeys.size > 0 || connectedGamepads > 0);

  const stopSteerLoop = (): void => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = 0;
  };

  const stepSteerFrame = (now: number): void => {
    rafId = null;
    if (disposed) return;

    const dt = lastFrameMs === 0 ? 0.016 : Math.min((now - lastFrameMs) / 1_000, 0.05);
    lastFrameMs = now;

    const [rawX, rawY] = getCombinedRawAxes();
    renderStickVisual(rawX, rawY, activePointerId !== null);

    const [yawAxis, downAxis] = applyResponseCurve(rawX, rawY);
    const pitchAxis = -downAxis;

    if (applyAnalogSteer(state, yawAxis, pitchAxis, dt)) {
      sync();
      if (now - lastSyncMs >= SYNC_INTERVAL_MS) {
        lastSyncMs = now;
        onSteered();
      }
    }

    if (shouldRunLoop()) {
      rafId = window.requestAnimationFrame(stepSteerFrame);
    } else {
      lastFrameMs = 0;
      renderStickVisual(0, 0, false);
    }
  };

  const ensureSteerLoop = (): void => {
    if (rafId === null && shouldRunLoop()) {
      lastFrameMs = 0;
      rafId = window.requestAnimationFrame(stepSteerFrame);
    }
  };

  const updatePointerStickFromEvent = (event: PointerEvent): void => {
    const rect = stickWell.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > 6) pointerDownMoved = true;

    const clamped = Math.min(dist, STICK_MAX_TRAVEL_PX);
    if (dist > 0.001) {
      pointerRawX = (dx / dist) * (clamped / STICK_MAX_TRAVEL_PX);
      pointerRawY = (dy / dist) * (clamped / STICK_MAX_TRAVEL_PX);
    } else {
      pointerRawX = 0;
      pointerRawY = 0;
    }
    renderStickVisual(pointerRawX, pointerRawY, true);
  };

  const handleStickPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    activePointerId = event.pointerId;
    pointerDownMoved = false;
    stickWell.setPointerCapture(event.pointerId);
    updatePointerStickFromEvent(event);
    ensureSteerLoop();
  };

  const handleStickPointerMove = (event: PointerEvent): void => {
    if (activePointerId !== event.pointerId) return;
    updatePointerStickFromEvent(event);
  };

  const finishPointerDrag = (event: PointerEvent): void => {
    if (activePointerId !== event.pointerId) return;
    if (stickWell.hasPointerCapture(event.pointerId)) {
      stickWell.releasePointerCapture(event.pointerId);
    }
    const wasCenterTap = !pointerDownMoved;
    activePointerId = null;
    pointerRawX = 0;
    pointerRawY = 0;
    renderStickVisual(0, 0, false);

    if (wasCenterTap) {
      // L3 center click -> level pitch to 0°
      levelShipPitch(state);
      sync();
    }
    onSteered();
  };

  const handleAutopilotClick = (): void => {
    setBridgeControlMode(state, 'autopilot');
    sync();
    onSteered();
  };

  const isArrowKey = (key: string): boolean =>
    key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';

  const handleKeyDown = (event: KeyboardEvent): void => {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement ||
      (active instanceof HTMLElement && active.isContentEditable) ||
      document.body.classList.contains('sheet-open')
    ) {
      return;
    }
    if (!event.altKey && !event.ctrlKey && !event.metaKey && isArrowKey(event.key)) {
      event.preventDefault();
      heldKeys.add(event.key);
      ensureSteerLoop();
    }
  };

  const handleKeyUp = (event: KeyboardEvent): void => {
    if (heldKeys.delete(event.key) && heldKeys.size === 0 && activePointerId === null) {
      renderStickVisual(0, 0, false);
      onSteered();
    }
  };

  const handleWindowBlur = (): void => {
    heldKeys.clear();
    if (activePointerId === null) {
      renderStickVisual(0, 0, false);
    }
  };

  const refreshGamepadCount = (): void => {
    if (typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    let count = 0;
    for (const pad of pads) {
      if (pad && pad.connected) count += 1;
    }
    connectedGamepads = count;
    if (connectedGamepads > 0) ensureSteerLoop();
  };

  const sync = (): void => {
    const sx = formatCoord(state.radar.shipX);
    const sy = formatCoord(state.radar.shipY);
    const sz = formatCoord(state.radar.shipZ ?? 0);
    const originR = Math.round(getOriginDistance(state));
    const sectorLv = getSectorLevel(state);
    const sectorSizeMult = getSectorPhysicalSizeMultiplier(sectorLv);
    const bearing = String(getHeadingCompassDeg(state)).padStart(3, '0');
    const pitch = getPitchDeg(state);
    const pitchLabel = pitch > 0 ? `+${pitch}°` : `${pitch}°`;

    setText('[data-vp-x]', sx);
    setText('[data-vp-y]', sy);
    setText('[data-vp-z]', sz);
    setText('[data-vp-origin]', `원점 ${originR}U`);
    setText('[data-vp-sector]', `구역 Lv.${sectorLv}`);
    setText('[data-vp-sector-mult]', `매장 ×${sectorSizeMult.toFixed(2)}`);
    setText('[data-vp-hdg]', `${bearing}° · 고도 ${pitchLabel}`);

    const navModeBadge = topArc.querySelector<HTMLElement>('[data-vp-navmode]');
    const isFreeSteer =
      state.radar.manualSteerActive && state.radar.navStatus === 'cruising';

    if (navModeBadge) {
      const dockedCount = state.radar.dockedNodeIds.length;
      const modeLabel = isFreeSteer
        ? '자유 조타 항해'
        : state.bridge.effectiveAction === 'anchor'
          ? dockedCount > 0
            ? `정박 채굴 (${dockedCount}기)`
            : '정박 대기'
          : state.radar.navStatus === 'traveling'
            ? '목표 접근'
            : '성간 항해';
      setText('[data-vp-navmode]', modeLabel);
      navModeBadge.classList.toggle('is-free', isFreeSteer);
    }

    const isAutopilot = state.bridge.controlMode === 'autopilot';
    autopilotBtn.classList.toggle('active', isAutopilot);
    autopilotBtn.setAttribute('aria-pressed', String(isAutopilot));
  };

  stickWell.addEventListener('pointerdown', handleStickPointerDown);
  stickWell.addEventListener('pointermove', handleStickPointerMove);
  stickWell.addEventListener('pointerup', finishPointerDrag);
  stickWell.addEventListener('pointercancel', finishPointerDrag);
  autopilotBtn.addEventListener('click', handleAutopilotClick);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleWindowBlur);
  window.addEventListener('gamepadconnected', refreshGamepadCount);
  window.addEventListener('gamepaddisconnected', refreshGamepadCount);

  refreshGamepadCount();
  sync();

  return {
    topArcElement: topArc,
    bottomArcElement: bottomArc,
    sync,
    dispose: () => {
      disposed = true;
      stopSteerLoop();
      stickWell.removeEventListener('pointerdown', handleStickPointerDown);
      stickWell.removeEventListener('pointermove', handleStickPointerMove);
      stickWell.removeEventListener('pointerup', finishPointerDrag);
      stickWell.removeEventListener('pointercancel', finishPointerDrag);
      autopilotBtn.removeEventListener('click', handleAutopilotClick);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('gamepadconnected', refreshGamepadCount);
      window.removeEventListener('gamepaddisconnected', refreshGamepadCount);
    },
  };
};
