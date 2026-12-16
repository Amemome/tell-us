import {
  canBreakStarnShell,
  executeStarnShellBreak,
  shouldShowStarnBreakAction,
  STARN_BREAK_ANTIMATTER_COST,
} from '../sim/constants';
import { computeCelestialNodeYieldRates } from '../sim/engine';
import { getHullStageMultiplier } from '../sim/hullSpecs';
import {
  getActiveDroneCount,
  getBearingCompassDeg,
  getCurrentShipSpeed,
  getDistanceToNode,
  getDockedNodes,
  getDroneMiningRange,
  getHeadingCompassDeg,
  getMaxSimultaneousTargets,
  getObservationLevel,
  getPitchDeg,
  getRadarRadius,
  getShipMaxSpeed,
  getTargetNode,
  isCelestialMacroVisible,
  navigateToNode,
  RADAR_KIND_META,
  steerTowardCoordinate,
} from '../sim/radar';
import type { GameState, RadarNode, ResourceId } from '../sim/state';

const SHORT_RES: Partial<Record<ResourceId, string>> = {
  'interstellar-hydrogen': '수소',
  'structural-ore': '금속원광',
  'silicate-rare-earth': '규산·희토',
  'nebula-plasma': '성운플라즈마',
  'degenerate-nuclei': '축퇴핵',
  'metric-residue': '시공잔류물',
  darin: '다린',
};

type RadarProjectionMode = 'heading-up' | 'north-up';

const LOGICAL_SIZE = 280;
const CANVAS_SCALE = 2;
const SCOPE_RADIUS = 100;
const SWEEP_RAD_PER_SEC = 0.35;

const formatSigned = (value: number): string => {
  const n = Math.round(value);
  return n >= 0 ? `+${n}` : `${n}`;
};

const padDeg = (deg: number): string => `${String(((deg % 360) + 360) % 360).padStart(3, '0')}°`;

const formatCompactMetric = (value: number, maxFrac = 1): string => {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}G`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${(value / 1e3).toFixed(1)}K`;
  return new Intl.NumberFormat('ko-KR', { maximumFractionDigits: maxFrac }).format(value);
};

const formatReserveAmount = (value: number): string =>
  formatCompactMetric(Math.max(0, Math.ceil(value)), 0);

const pickGridStep = (radius: number): number => {
  if (radius <= 160) return 50;
  if (radius <= 340) return 100;
  if (radius <= 700) return 200;
  return 500;
};

const extractNodeCode = (node: RadarNode): string => {
  const match = node.name.match(/#\d+/);
  return match ? match[0] : `#${node.id.replace('node-', '')}`;
};

/** Build a precision SVG involute-like toothed brass gear path */
const buildBrassGearPath = (
  cx: number,
  cy: number,
  teeth: number,
  outerR: number,
  rootR: number,
): string => {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.78;
    const coords: Array<[number, number]> = [
      [cx + Math.cos(a0) * rootR, cy + Math.sin(a0) * rootR],
      [cx + Math.cos(a1) * rootR, cy + Math.sin(a1) * rootR],
      [cx + Math.cos(a2) * outerR, cy + Math.sin(a2) * outerR],
      [cx + Math.cos(a3) * outerR, cy + Math.sin(a3) * outerR],
      [cx + Math.cos(a4) * rootR, cy + Math.sin(a4) * rootR],
    ];
    for (let j = 0; j < coords.length; j += 1) {
      const [x, y] = coords[j];
      pts.push(`${i === 0 && j === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
  }
  return `${pts.join(' ')} Z`;
};

const buildInterlockingGearPairSvg = (side: 'left' | 'right'): string => {
  const bigGear = buildBrassGearPath(46, 54, 12, 30, 23.5);
  const smallGear = buildBrassGearPath(84, 30, 8, 19, 14);
  return `
    <svg class="radar-gear-svg is-${side}" viewBox="0 0 112 96" aria-hidden="true">
      <g class="gear-rotor ${side === 'left' ? 'gear-cw' : 'gear-ccw'}" style="transform-origin: 46px 54px">
        <path class="gear-body" d="${bigGear}" />
        <circle class="gear-ring" cx="46" cy="54" r="15" />
        <line class="gear-spoke" x1="31" y1="54" x2="61" y2="54" />
        <line class="gear-spoke" x1="46" y1="39" x2="46" y2="69" />
        <circle class="gear-hub" cx="46" cy="54" r="5.5" />
      </g>
      <g class="gear-rotor ${side === 'left' ? 'gear-ccw' : 'gear-cw'}" style="transform-origin: 84px 30px">
        <path class="gear-body-sm" d="${smallGear}" />
        <circle class="gear-ring" cx="84" cy="30" r="8.5" />
        <circle class="gear-hub" cx="84" cy="30" r="3.2" />
      </g>
    </svg>`;
};

/** Unified Astrolabe Celestial Blip Tone (Jade-Forward / Brass / Ivory / Crimson-Copper) */
const getAstrolabeBlipColor = (node: RadarNode): string => {
  switch (node.kind) {
    case 'debris-field':
      return '#6ac2a0';
    case 'ice-comet':
      return '#8adcc0';
    case 'ore-asteroid':
      return '#cfa95b';
    case 'proto-planet':
      return '#c9544d';
    case 'gas-giant':
      return '#d8b467';
    case 'nebula-cloud':
      return '#4ea885';
    case 'star':
      return '#e0be72';
    case 'blue-supergiant':
      return '#ede6d6';
    case 'supernova-remnant':
      return '#4ea885';
    case 'neutron-star':
      return '#8adcc0';
    case 'magnetar-binary':
      return '#c9544d';
    case 'black-hole':
      return '#c9544d';
    case 'starn':
      return '#f3e7c9';
    case 'metric-rift':
      return '#ede6d6';
  }
};

const CONTACT_LEADER_SVG = `
  <svg class="obs-leader-svg" viewBox="0 0 18 20" aria-hidden="true">
    <polyline class="obs-leader-line" points="1,10 9,10 17,17" />
    <polygon class="obs-leader-pin" points="9,7.3 11.7,10 9,12.7 6.3,10" />
  </svg>
`;

export type RadarPanelHandle = {
  scopeElement: HTMLElement;
  observationElement: HTMLElement;
  sync: () => void;
  dispose: () => void;
};

export const mountRadarPanel = (
  state: GameState,
  onNavigate: () => void,
): RadarPanelHandle => {
  // 1. Overlapping Circular Finder Radar Scope (mounts at O's lower-right rim)
  const scopeStage = document.createElement('div');
  scopeStage.className = 'radar-dial-stage';
  scopeStage.setAttribute('aria-label', '원형 아스트롤라베 파인더 레이더 스코프');
  scopeStage.innerHTML = `
    <div class="radar-gear-wing wing-mesh">${buildInterlockingGearPairSvg('left')}</div>
    <div class="radar-scope-wrap">
      <canvas
        class="radar-canvas"
        width="${LOGICAL_SIZE * CANVAS_SCALE}"
        height="${LOGICAL_SIZE * CANVAS_SCALE}"
        aria-label="좌표 격자 파인더 레이더 스코프. 천체를 클릭하면 변침 접근하고, 빈 좌표를 클릭하면 해당 좌표 방향으로 선회합니다."
      ></canvas>
    </div>
  `;

  // 2. Right Rotary Disc Phase 1: 항법 · 천체 관측 (Zero-Box Curved Contact Track + Sight Glass Yield Lens + Starn Brass Lever)
  const obsPhase = document.createElement('div');
  obsPhase.id = 'radar';
  obsPhase.className = 'right-phase-pane obs-phase-pane';
  obsPhase.setAttribute('aria-label', '항법 및 천체 관측 국면');

  obsPhase.innerHTML = `
    <div class="obs-phase-meta">
      <div class="obs-meta-left">
        <span class="obs-badge-glyph" aria-hidden="true">◈</span>
        <span class="obs-lvl-tag" data-radar-obs>관측 Lv.0</span>
        <span class="obs-count-tag" data-radar-count>0기</span>
      </div>
      <div class="obs-meta-right">
        <button
          type="button"
          class="obs-mini-oct"
          data-mode-toggle
          aria-pressed="false"
          title="기수 고정 / 북방(좌표) 고정 전환"
        >기수 고정</button>
      </div>
    </div>

    <div class="obs-radius-rule">
      <span data-radar-radius>반경 180U · 0/0U/s</span>
    </div>

    <!-- Curved Celestial Contact List (45° Brass Leader Lines along Right Arc Δx) -->
    <div class="obs-contact-track" data-radar-list></div>

    <!-- Circular/Oval Brass Sight Glass Telemetry Lens (Target Yield +X.X/s) -->
    <div class="obs-sight-glass-wrap">
      <div class="obs-sight-glass" data-target-card>
        <div class="obs-lens-top">
          <span class="obs-lens-dot" data-target-dot></span>
          <strong class="obs-lens-name" data-target-name>지정 목표 없음</strong>
          <span class="obs-lens-state" data-target-state>순항</span>
        </div>
        <div class="obs-lens-sub" data-target-class>좌측 명단 또는 레이더 클릭</div>
        <div class="obs-lens-metrics">
          <span data-target-dist>—</span>
          <span class="obs-lens-sep">·</span>
          <span data-target-bearing>—</span>
        </div>
        <div class="obs-lens-yields" data-target-resources>산출 대기 중</div>
        <div class="obs-yield-track">
          <span class="obs-yield-fill" data-target-yield-bar></span>
        </div>
      </div>
    </div>

    <!-- Engraved Borderless Nav Status + Drone Note + Starn Brass Lever -->
    <div class="obs-footer-controls">
      <p class="obs-nav-line" data-radar-nav></p>
      <div class="obs-action-row">
        <span class="obs-drone-note" data-drone-ops>드론 0기 · 반경 0U</span>
      </div>
      <button
        type="button"
        class="starn-break-btn obs-starn-lever"
        data-starn-break
        hidden
      >
        반중력자 쌍소멸: 스타른 중력 껍질 파쇄 (반물질 ${STARN_BREAK_ANTIMATTER_COST})
      </button>
    </div>
  `;

  const canvas = scopeStage.querySelector<HTMLCanvasElement>('.radar-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const obsBadge = obsPhase.querySelector<HTMLElement>('[data-radar-obs]')!;
  const countBadge = obsPhase.querySelector<HTMLElement>('[data-radar-count]')!;
  const radiusLabel = obsPhase.querySelector<HTMLElement>('[data-radar-radius]')!;
  const navStatusLabel = obsPhase.querySelector<HTMLElement>('[data-radar-nav]')!;
  const droneOpsLabel = obsPhase.querySelector<HTMLElement>('[data-drone-ops]')!;
  const starnBreakBtn = obsPhase.querySelector<HTMLButtonElement>('[data-starn-break]')!;
  const listContainer = obsPhase.querySelector<HTMLElement>('[data-radar-list]')!;
  const modeToggleBtn = obsPhase.querySelector<HTMLButtonElement>('[data-mode-toggle]')!;

  const targetStatePill = obsPhase.querySelector<HTMLElement>('[data-target-state]')!;
  const targetDot = obsPhase.querySelector<HTMLElement>('[data-target-dot]')!;
  const targetNameEl = obsPhase.querySelector<HTMLElement>('[data-target-name]')!;
  const targetClassEl = obsPhase.querySelector<HTMLElement>('[data-target-class]')!;
  const targetDistEl = obsPhase.querySelector<HTMLElement>('[data-target-dist]')!;
  const targetBearingEl = obsPhase.querySelector<HTMLElement>('[data-target-bearing]')!;
  const targetYieldBar = obsPhase.querySelector<HTMLElement>('[data-target-yield-bar]')!;
  const targetResourcesEl = obsPhase.querySelector<HTMLElement>('[data-target-resources]')!;

  let projectionMode: RadarProjectionMode = 'heading-up';
  const sweepOriginMs = performance.now();
  let lastListSignature = '';
  let lastListOrderSignature = '';
  let hoverCanvasPos: { x: number; y: number } | null = null;
  let hoveredNodeId: string | null = null;
  let listHoverNodeId: string | null = null;
  let waypointCoord: { x: number; y: number } | null = null;

  const cx = LOGICAL_SIZE / 2;
  const cy = LOGICAL_SIZE / 2;

  const getShipSizeMultiplier = (): number =>
    Math.max(1, state.hullMultiplier || getHullStageMultiplier(state));

  /** 현재 선체 크기 배율 대비 MIN_VISIBLE_SIZE_RATIO(0.032) 이상인 거시 가시 천체만 추출 */
  const getVisibleRadarNodes = (): RadarNode[] => {
    const shipSizeMult = getShipSizeMultiplier();
    const visible = state.radar.nodes.filter((n) =>
      isCelestialMacroVisible(n.physicalSize, shipSizeMult),
    );
    if (visible.length > 0 || state.radar.nodes.length === 0) {
      return visible;
    }
    return [...state.radar.nodes]
      .sort((a, b) => b.physicalSize - a.physicalSize)
      .slice(0, 3);
  };

  const worldToCanvas = (wx: number, wy: number): [number, number] => {
    const radius = getRadarRadius(state);
    const dx = wx - state.radar.shipX;
    const dy = wy - state.radar.shipY;

    if (projectionMode === 'north-up') {
      return [cx + (dx / radius) * SCOPE_RADIUS, cy + (dy / radius) * SCOPE_RADIUS];
    }

    const cosH = Math.cos(state.radar.shipHeadingRad);
    const sinH = Math.sin(state.radar.shipHeadingRad);
    const relForward = dx * cosH + dy * sinH;
    const relRight = -dx * sinH + dy * cosH;
    return [
      cx + (relRight / radius) * SCOPE_RADIUS,
      cy - (relForward / radius) * SCOPE_RADIUS,
    ];
  };

  const canvasToWorld = (sx: number, sy: number): { x: number; y: number } => {
    const radius = getRadarRadius(state);
    if (projectionMode === 'north-up') {
      return {
        x: state.radar.shipX + ((sx - cx) / SCOPE_RADIUS) * radius,
        y: state.radar.shipY + ((sy - cy) / SCOPE_RADIUS) * radius,
      };
    }

    const relRight = ((sx - cx) / SCOPE_RADIUS) * radius;
    const relForward = ((cy - sy) / SCOPE_RADIUS) * radius;
    const cosH = Math.cos(state.radar.shipHeadingRad);
    const sinH = Math.sin(state.radar.shipHeadingRad);
    return {
      x: state.radar.shipX + relForward * cosH - relRight * sinH,
      y: state.radar.shipY + relForward * sinH + relRight * cosH,
    };
  };

  const findNearestNodeAtCanvas = (sx: number, sy: number, maxPx = 18): RadarNode | null => {
    const visibleNodes = getVisibleRadarNodes();
    let closest: RadarNode | null = null;
    let bestDist = maxPx;
    for (const node of visibleNodes) {
      const [nx, ny] = worldToCanvas(node.x, node.y);
      if (Math.hypot(nx - cx, ny - cy) > SCOPE_RADIUS + 6) continue;
      const d = Math.hypot(nx - sx, ny - sy);
      if (d < bestDist) {
        bestDist = d;
        closest = node;
      }
    }
    return closest;
  };

  const drawPolygonRing = (
    centerX: number,
    centerY: number,
    r: number,
    sides: number,
    rotationRad = -Math.PI / 2,
  ): void => {
    ctx.beginPath();
    for (let i = 0; i < sides; i += 1) {
      const a = rotationRad + (i / sides) * Math.PI * 2;
      const x = centerX + Math.cos(a) * r;
      const y = centerY + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  const drawTargetBrackets = (x: number, y: number, half: number, arm: number): void => {
    ctx.beginPath();
    ctx.moveTo(x - half, y - half + arm);
    ctx.lineTo(x - half, y - half);
    ctx.lineTo(x - half + arm, y - half);

    ctx.moveTo(x + half - arm, y - half);
    ctx.lineTo(x + half, y - half);
    ctx.lineTo(x + half, y - half + arm);

    ctx.moveTo(x + half, y + half - arm);
    ctx.lineTo(x + half, y + half);
    ctx.lineTo(x + half - arm, y + half);

    ctx.moveTo(x - half + arm, y + half);
    ctx.lineTo(x - half, y + half);
    ctx.lineTo(x - half, y + half - arm);
    ctx.stroke();
  };

  const drawWorldCoordinateGrid = (radius: number, gridStep: number): void => {
    ctx.save();
    drawPolygonRing(cx, cy, SCOPE_RADIUS, 24);
    ctx.clip();

    const span = radius * 1.45;
    const minX = Math.floor((state.radar.shipX - span) / gridStep) * gridStep;
    const maxX = Math.ceil((state.radar.shipX + span) / gridStep) * gridStep;
    const minY = Math.floor((state.radar.shipY - span) / gridStep) * gridStep;
    const maxY = Math.ceil((state.radar.shipY + span) / gridStep) * gridStep;

    ctx.lineWidth = 0.75;

    for (let gx = minX; gx <= maxX; gx += gridStep) {
      const [x1, y1] = worldToCanvas(gx, state.radar.shipY - span);
      const [x2, y2] = worldToCanvas(gx, state.radar.shipY + span);
      ctx.strokeStyle = gx === 0 ? 'rgba(224, 190, 114, 0.3)' : 'rgba(184, 147, 74, 0.11)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    for (let gy = minY; gy <= maxY; gy += gridStep) {
      const [x1, y1] = worldToCanvas(state.radar.shipX - span, gy);
      const [x2, y2] = worldToCanvas(state.radar.shipX + span, gy);
      ctx.strokeStyle = gy === 0 ? 'rgba(224, 190, 114, 0.3)' : 'rgba(184, 147, 74, 0.11)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    const [ox, oy] = worldToCanvas(0, 0);
    if (Math.hypot(ox - cx, oy - cy) <= SCOPE_RADIUS - 6) {
      ctx.strokeStyle = 'rgba(224, 190, 114, 0.85)';
      ctx.lineWidth = 1;
      drawPolygonRing(ox, oy, 4.5, 4, 0);
      ctx.stroke();
      ctx.fillStyle = '#ede6d6';
      ctx.font = '700 13px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('0,0', ox + 7, oy - 5);
    }

    ctx.restore();
  };

  const drawScope = (): void => {
    const radius = getRadarRadius(state);
    const gridStep = pickGridStep(radius);

    ctx.save();
    ctx.setTransform(CANVAS_SCALE, 0, 0, CANVAS_SCALE, 0, 0);

    ctx.fillStyle = '#040a0c';
    ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, SCOPE_RADIUS);
    grad.addColorStop(0, 'rgba(16, 38, 42, 0.56)');
    grad.addColorStop(1, 'rgba(4, 10, 12, 0.2)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, SCOPE_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    drawWorldCoordinateGrid(radius, gridStep);

    const forwardScreenAngle =
      projectionMode === 'heading-up' ? -Math.PI / 2 : state.radar.shipHeadingRad;
    ctx.fillStyle = 'rgba(184, 147, 74, 0.065)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, SCOPE_RADIUS - 3.5, forwardScreenAngle - 0.5, forwardScreenAngle + 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 1.1;
    for (const frac of [0.33, 0.66]) {
      ctx.strokeStyle = 'rgba(207, 169, 91, 0.34)';
      ctx.beginPath();
      ctx.arc(cx, cy, SCOPE_RADIUS * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = '#d4ad5c';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, SCOPE_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(224, 190, 114, 0.5)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, SCOPE_RADIUS - 4.5, 0, Math.PI * 2);
    ctx.stroke();

    const miningRangeU = getDroneMiningRange(state);
    const miningRangePx = Math.max(
      11,
      Math.min(SCOPE_RADIUS - 6, (miningRangeU / Math.max(1, radius)) * SCOPE_RADIUS),
    );
    const isAnchorMode = state.bridge.effectiveAction === 'anchor';
    ctx.save();
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = isAnchorMode ? 1.85 : 1.25;
    ctx.strokeStyle = isAnchorMode ? '#52c499' : 'rgba(224, 190, 114, 0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, miningRangePx, 0, Math.PI * 2);
    if (isAnchorMode) {
      ctx.fillStyle = 'rgba(78, 168, 133, 0.12)';
      ctx.fill();
    }
    ctx.stroke();
    ctx.restore();

    ctx.font = '700 13px ui-monospace, Consolas, monospace';
    ctx.fillStyle = isAnchorMode ? '#7fd1b0' : 'rgba(224, 190, 114, 0.88)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(miningRangeU)}U`, cx - 4, cy + miningRangePx - 8);

    ctx.strokeStyle = 'rgba(184, 147, 74, 0.22)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(cx - SCOPE_RADIUS + 4, cy);
    ctx.lineTo(cx + SCOPE_RADIUS - 4, cy);
    ctx.moveTo(cx, cy - SCOPE_RADIUS + 4);
    ctx.lineTo(cx, cy + SCOPE_RADIUS - 4);
    ctx.stroke();

    const compassRotation =
      projectionMode === 'north-up' ? 0 : -(state.radar.shipHeadingRad + Math.PI / 2);
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = ((deg - 90) * Math.PI) / 180 + compassRotation;
      const isCardinal = deg % 90 === 0;
      const isMajor = deg % 15 === 0;
      if (isCardinal) {
        const dx = cx + Math.cos(rad) * (SCOPE_RADIUS - 2);
        const dy = cy + Math.sin(rad) * (SCOPE_RADIUS - 2);
        ctx.fillStyle = deg === 0 ? '#e0be72' : '#b8934a';
        drawPolygonRing(dx, dy, 3.2, 4, rad);
        ctx.fill();
        continue;
      }
      const tickIn = isMajor ? SCOPE_RADIUS - 7.5 : SCOPE_RADIUS - 3.8;
      ctx.strokeStyle = isMajor ? 'rgba(232, 200, 128, 0.85)' : 'rgba(184, 147, 74, 0.45)';
      ctx.lineWidth = isMajor ? 1.45 : 0.85;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * tickIn, cy + Math.sin(rad) * tickIn);
      ctx.lineTo(cx + Math.cos(rad) * SCOPE_RADIUS, cy + Math.sin(rad) * SCOPE_RADIUS);
      ctx.stroke();
    }

    const cardinals: readonly { label: string; deg: number; highlight?: boolean }[] = [
      { label: 'N', deg: 0, highlight: true },
      { label: 'E', deg: 90 },
      { label: 'S', deg: 180 },
      { label: 'W', deg: 270 },
    ];
    ctx.font = '800 15px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of cardinals) {
      const rad = ((c.deg - 90) * Math.PI) / 180 + compassRotation;
      const lx = cx + Math.cos(rad) * (SCOPE_RADIUS + 14);
      const ly = cy + Math.sin(rad) * (SCOPE_RADIUS + 14);
      ctx.fillStyle = c.highlight ? '#e0be72' : '#b8b09f';
      ctx.fillText(c.label, lx, ly);
    }

    const sweepElapsedSec = Math.max(0, (performance.now() - sweepOriginMs) / 1_000);
    const sweepAngle = (-Math.PI / 2 + sweepElapsedSec * SWEEP_RAD_PER_SEC) % (Math.PI * 2);
    ctx.fillStyle = 'rgba(78, 168, 133, 0.18)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, SCOPE_RADIUS - 4.5, sweepAngle - 0.34, sweepAngle);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#efd182';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(sweepAngle) * (SCOPE_RADIUS - 4.5),
      cy + Math.sin(sweepAngle) * (SCOPE_RADIUS - 4.5),
    );
    ctx.stroke();

    if (waypointCoord) {
      const wpDistWorld = Math.hypot(
        waypointCoord.x - state.radar.shipX,
        waypointCoord.y - state.radar.shipY,
      );
      if (wpDistWorld < 10 || state.radar.navStatus !== 'cruising' || !state.radar.manualSteerActive) {
        waypointCoord = null;
      } else {
        const [wx, wy] = worldToCanvas(waypointCoord.x, waypointCoord.y);
        const clampedDist = Math.hypot(wx - cx, wy - cy);
        const drawX =
          clampedDist > SCOPE_RADIUS - 6
            ? cx + ((wx - cx) / clampedDist) * (SCOPE_RADIUS - 6)
            : wx;
        const drawY =
          clampedDist > SCOPE_RADIUS - 6
            ? cy + ((wy - cy) / clampedDist) * (SCOPE_RADIUS - 6)
            : wy;

        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(78, 168, 133, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(drawX, drawY);
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = '#4ea885';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(drawX - 4, drawY);
        ctx.lineTo(drawX + 4, drawY);
        ctx.moveTo(drawX, drawY - 4);
        ctx.lineTo(drawX, drawY + 4);
        ctx.stroke();
      }
    }

    const visibleNodes = getVisibleRadarNodes();
    const visibleIdSet = new Set(visibleNodes.map((n) => n.id));
    const dockedNodes = isAnchorMode
      ? getDockedNodes(state).filter((n) => visibleIdSet.has(n.id))
      : [];
    const dockedIdSet = new Set(dockedNodes.map((n) => n.id));
    if (dockedNodes.length > 0) {
      ctx.save();
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = '#4ea885';
      ctx.lineWidth = 1.25;
      for (const dn of dockedNodes) {
        const [dxp, dyp] = worldToCanvas(dn.x, dn.y);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(dxp, dyp);
        ctx.stroke();
      }
      ctx.restore();
    }

    const rawTarget = getTargetNode(state);
    const target = rawTarget && visibleIdSet.has(rawTarget.id) ? rawTarget : null;
    if (target && !dockedIdSet.has(target.id)) {
      const [tx, ty] = worldToCanvas(target.x, target.y);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#e0be72';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }

    if (hoverCanvasPos) {
      const hd = Math.hypot(hoverCanvasPos.x - cx, hoverCanvasPos.y - cy);
      if (hd <= SCOPE_RADIUS) {
        ctx.save();
        ctx.strokeStyle = 'rgba(184, 147, 74, 0.35)';
        ctx.lineWidth = 0.75;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(hoverCanvasPos.x, hoverCanvasPos.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(237, 230, 214, 0.72)';
        ctx.beginPath();
        ctx.moveTo(hoverCanvasPos.x - 5, hoverCanvasPos.y);
        ctx.lineTo(hoverCanvasPos.x + 5, hoverCanvasPos.y);
        ctx.moveTo(hoverCanvasPos.x, hoverCanvasPos.y - 5);
        ctx.lineTo(hoverCanvasPos.x, hoverCanvasPos.y + 5);
        ctx.stroke();
        ctx.restore();
      }
    }

    const activeHoverId = hoveredNodeId ?? listHoverNodeId;
    const shipZ = state.radar.shipZ ?? 0;

    for (const node of visibleNodes) {
      const [nx, ny] = worldToCanvas(node.x, node.y);
      if (Math.hypot(nx - cx, ny - cy) > SCOPE_RADIUS - 2) continue;
      const blipColor = getAstrolabeBlipColor(node);
      const isDockedNode = dockedIdSet.has(node.id);
      const isTargetNode = node.id === state.radar.targetNodeId && !isDockedNode;
      const isSelected = isDockedNode || isTargetNode;
      const isHovered = node.id === activeHoverId;

      const dz = node.alt - shipZ;
      if (Math.abs(dz) >= 1.5) {
        const stemLen = Math.max(4, Math.min(14, Math.abs(dz) * 1.1));
        const stemEndY = ny - Math.sign(dz) * stemLen;
        ctx.strokeStyle = 'rgba(184, 147, 74, 0.55)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx, stemEndY);
        ctx.stroke();
        ctx.fillStyle = blipColor;
        ctx.fillRect(nx - 1.5, stemEndY - 0.75, 3, 1.5);
      }

      ctx.fillStyle = blipColor;
      const isMega = node.physicalSize >= 350;
      const sides = isMega ? 6 : 4;
      const blipR = isMega ? 5.8 : 4.8;
      drawPolygonRing(nx, ny, blipR, sides, -Math.PI / 2);
      ctx.fill();
      ctx.strokeStyle = '#040a0c';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      if (isMega) {
        ctx.strokeStyle = blipColor;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.arc(nx, ny, blipR + 2.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (isSelected || isHovered) {
        ctx.strokeStyle = isHovered
          ? '#ede6d6'
          : isDockedNode
            ? '#4ea885'
            : '#e0be72';
        ctx.lineWidth = 1.25;
        drawTargetBrackets(nx, ny, blipR + 4.8, 3.8);
      }

      ctx.fillStyle = isSelected || isHovered ? '#ede6d6' : 'rgba(205, 198, 182, 0.86)';
      ctx.font = `${isSelected || isHovered ? '700' : '600'} 13px ui-monospace, Consolas, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(extractNodeCode(node), nx + blipR + 4.5, ny - 1);
    }

    // Center Ship Brass Delta Pointer
    ctx.save();
    ctx.translate(cx, cy);
    if (projectionMode === 'north-up') {
      ctx.rotate(state.radar.shipHeadingRad + Math.PI / 2);
    }
    ctx.fillStyle = '#e0be72';
    ctx.beginPath();
    ctx.moveTo(0, -6.8);
    ctx.lineTo(-4.8, 4.8);
    ctx.lineTo(0, 2.0);
    ctx.lineTo(4.8, 4.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  };

  const syncTargetTelemetry = (): void => {
    const visibleNodes = getVisibleRadarNodes();
    const visibleIdSet = new Set(visibleNodes.map((n) => n.id));
    if (hoveredNodeId && !visibleIdSet.has(hoveredNodeId)) hoveredNodeId = null;
    if (listHoverNodeId && !visibleIdSet.has(listHoverNodeId)) listHoverNodeId = null;

    const activeHoverId = hoveredNodeId ?? listHoverNodeId;
    const hoveredNode = activeHoverId
      ? visibleNodes.find((n) => n.id === activeHoverId) ?? null
      : null;
    const isAnchorMode = state.bridge.effectiveAction === 'anchor';
    const dockedNodes = isAnchorMode
      ? getDockedNodes(state).filter((n) => visibleIdSet.has(n.id))
      : [];
    const rawTarget = getTargetNode(state);
    const targetNode = rawTarget && visibleIdSet.has(rawTarget.id) ? rawTarget : null;
    const focusNode = hoveredNode ?? dockedNodes[0] ?? targetNode;

    const curSpeed = Math.max(1, getCurrentShipSpeed(state));
    const miningRange = Math.round(getDroneMiningRange(state));
    const shipZ = state.radar.shipZ ?? 0;

    if (focusNode) {
      const meta = RADAR_KIND_META[focusNode.kind];
      const dist = getDistanceToNode(state, focusNode);
      const distRounded = Math.round(dist);
      const brg = padDeg(getBearingCompassDeg(state, focusNode.x, focusNode.y));
      const dz = focusNode.alt - shipZ;
      const isHoveredFocus = hoveredNode?.id === focusNode.id;
      const isDockedFocus = isAnchorMode && dockedNodes.some((node) => node.id === focusNode.id);
      const isMegaFocus = focusNode.physicalSize >= 350;

      const pillText = isHoveredFocus
        ? '호버'
        : isDockedFocus
          ? dockedNodes.length > 1
            ? `채굴×${dockedNodes.length}`
            : '정박'
          : '접근';
      const pillTone = isHoveredFocus ? 'hover' : isDockedFocus ? 'docked' : 'approach';

      targetStatePill.textContent = pillText;
      targetStatePill.dataset.tone = pillTone;
      targetDot.style.background = getAstrolabeBlipColor(focusNode);
      targetDot.classList.toggle('is-mega', isMegaFocus);
      targetNameEl.textContent = focusNode.name;
      targetClassEl.textContent = `${meta.label} · 잔여 ${formatReserveAmount(focusNode.remainingYield)}`;

      if (isDockedFocus) {
        targetDistEl.textContent = `${distRounded}U 정박`;
      } else {
        const eta = Math.max(0.1, dist / curSpeed);
        targetDistEl.textContent = `${distRounded}U · ${eta.toFixed(1)}s`;
      }
      targetBearingEl.textContent = `${brg} ΔZ${formatSigned(dz)}`;

      if (focusNode.maxYield > 0) {
        const ratio = Math.max(0, Math.min(1, focusNode.remainingYield / focusNode.maxYield));
        targetYieldBar.style.width = `${(ratio * 100).toFixed(1)}%`;
        targetYieldBar.dataset.infinite = 'false';
      } else {
        targetYieldBar.style.width = '100%';
        targetYieldBar.dataset.infinite = 'true';
      }

      const exactRates = computeCelestialNodeYieldRates(state, focusNode);
      const resEntries = Object.entries(exactRates)
        .map(([id, perSec]) => {
          const val = Number(perSec ?? 0);
          return `${SHORT_RES[id as ResourceId] ?? id} +${formatCompactMetric(val, val >= 100 ? 0 : 1)}/s`;
        })
        .join(' · ');
      targetResourcesEl.textContent = resEntries || '특수 관측체';
      return;
    }

    const isFreeSteer =
      state.radar.manualSteerActive && state.radar.navStatus === 'cruising';
    targetStatePill.textContent = isAnchorMode ? '대기' : isFreeSteer ? '자유' : '순항';
    targetStatePill.dataset.tone = isFreeSteer || isAnchorMode ? 'docked' : 'idle';
    targetDot.style.background = isFreeSteer ? '#4ea885' : '#b8934a';
    targetDot.classList.remove('is-mega');
    targetNameEl.textContent = isFreeSteer ? '자유 순항 침로' : '지정 천체 없음';
    targetClassEl.textContent = isAnchorMode
      ? `작전 반경 ${miningRange}U 내 천체 대기`
      : '명단 또는 레이더에서 천체 선택';
    targetDistEl.textContent = `${Math.round(getCurrentShipSpeed(state))}U/s`;
    targetBearingEl.textContent = `${padDeg(getHeadingCompassDeg(state))} ${formatSigned(getPitchDeg(state))}°`;
    targetYieldBar.style.width = '0%';
    targetYieldBar.dataset.infinite = 'false';
    targetResourcesEl.textContent = `포착 ${visibleNodes.length}기 · 반경 ${miningRange}U`;
  };

  /** Apply shared-center concentric right-arc curvature Δx = sqrt(R_track^2 - (y - cy)^2) */
  const applyCurvedContactOffsets = (): void => {
    const btns = Array.from(listContainer.querySelectorAll<HTMLElement>('.radar-node-btn'));
    const count = btns.length;
    if (count === 0) return;

    const rTrack = 290;
    const halfSpanY = Math.min(180, Math.max(70, count * 18));
    const minChord = Math.sqrt(Math.max(1, rTrack * rTrack - halfSpanY * halfSpanY));
    for (let i = 0; i < count; i += 1) {
      const u = count <= 1 ? 0 : (i / (count - 1)) * 2 - 1;
      const dy = u * halfSpanY;
      const chord = Math.sqrt(Math.max(1, rTrack * rTrack - dy * dy));
      const dx = Math.round(Math.max(0, chord - minChord));
      btns[i].style.setProperty('--obs-dx', `${Math.min(28, dx)}px`);
    }
  };

  const renderNodeList = (): void => {
    const shipSizeMult = getShipSizeMultiplier();
    const visibleNodes = getVisibleRadarNodes();
    const dockedIdsSig = state.radar.dockedNodeIds.join(',');
    const dockedIdSet = new Set(state.radar.dockedNodeIds);

    const getScalePriorityBucket = (node: RadarNode): number => {
      if (dockedIdSet.has(node.id) || node.id === state.radar.targetNodeId) return 3;
      if (shipSizeMult >= 150) {
        return node.physicalSize >= 350 ? 2 : node.physicalSize >= 10 ? 1 : 0;
      }
      if (shipSizeMult >= 15) {
        return node.physicalSize >= 10 ? 1 : 0;
      }
      return 0;
    };

    const sorted = [...visibleNodes].sort((a, b) => {
      const bucketDiff = getScalePriorityBucket(b) - getScalePriorityBucket(a);
      if (bucketDiff !== 0) return bucketDiff;
      return getDistanceToNode(state, a) - getDistanceToNode(state, b);
    });

    const sig = sorted
      .map(
        (n) =>
          `${n.id}:${Math.round(getDistanceToNode(state, n))}:${getBearingCompassDeg(state, n.x, n.y)}:${formatReserveAmount(n.remainingYield)}:${state.radar.targetNodeId}:${dockedIdsSig}:${state.radar.navStatus}:${state.bridge.controlMode}:${state.bridge.effectiveAction}:${Math.round(shipSizeMult * 10)}`,
      )
      .join('|');
    if (sig === lastListSignature) return;
    lastListSignature = sig;

    const orderSig = sorted.map((n) => n.id).join(',');
    if (orderSig === lastListOrderSignature && sorted.length > 0) {
      for (const node of sorted) {
        const btn = listContainer.querySelector<HTMLButtonElement>(`[data-nav-node="${node.id}"]`);
        if (!btn) continue;
        const dist = Math.round(getDistanceToNode(state, node));
        const brg = padDeg(getBearingCompassDeg(state, node.x, node.y));
        const isDocked =
          state.bridge.effectiveAction === 'anchor' &&
          state.radar.navStatus === 'docked' &&
          dockedIdSet.has(node.id);
        const isTarget =
          state.radar.targetNodeId === node.id && state.radar.navStatus === 'traveling';
        btn.classList.toggle('docked', isDocked);
        btn.classList.toggle('traveling', !isDocked && isTarget);

        const distEl = btn.querySelector<HTMLElement>('.node-dist');
        const nextDist = isDocked ? '채굴' : isTarget ? `${dist}U▸` : `${dist}U`;
        if (distEl && distEl.textContent !== nextDist) distEl.textContent = nextDist;

        const brgEl = btn.querySelector<HTMLElement>('.node-brg');
        if (brgEl && brgEl.textContent !== brg) brgEl.textContent = brg;

        const remainEl = btn.querySelector<HTMLElement>('[data-node-remain]');
        if (remainEl && node.maxYield > 0) {
          const nextRem = formatReserveAmount(node.remainingYield);
          if (remainEl.textContent !== nextRem) remainEl.textContent = nextRem;
        }
      }
      return;
    }

    lastListOrderSignature = orderSig;
    const prevScrollTop = listContainer.scrollTop;

    listContainer.innerHTML = sorted
      .map((node) => {
        const dist = Math.round(getDistanceToNode(state, node));
        const brg = padDeg(getBearingCompassDeg(state, node.x, node.y));
        const isDocked =
          state.bridge.effectiveAction === 'anchor' &&
          state.radar.navStatus === 'docked' &&
          dockedIdSet.has(node.id);
        const isTarget =
          state.radar.targetNodeId === node.id && state.radar.navStatus === 'traveling';
        const yields = Object.keys(node.baseRates)
          .map((id) => SHORT_RES[id as ResourceId] ?? id)
          .join('·');
        const remainText = node.maxYield > 0 ? formatReserveAmount(node.remainingYield) : '∞';
        const dotColor = getAstrolabeBlipColor(node);

        return `
          <button type="button" class="radar-node-btn ${isDocked ? 'docked' : isTarget ? 'traveling' : ''}" data-nav-node="${node.id}">
            ${CONTACT_LEADER_SVG}
            <span class="node-dot ${node.physicalSize >= 350 ? 'is-mega' : ''}" style="background:${dotColor}"></span>
            <span class="node-main">
              <strong>${node.name}</strong>
              <small class="node-meta-row">
                <span>${yields}</span>
                <span class="node-sep">·</span>
                <span data-node-remain>${remainText}</span>
              </small>
            </span>
            <span class="node-right">
              <span class="node-dist">${isDocked ? '채굴' : isTarget ? `${dist}U▸` : `${dist}U`}</span>
              <span class="node-brg">${brg}</span>
            </span>
          </button>`;
      })
      .join('');

    applyCurvedContactOffsets();
    if (prevScrollTop > 0) {
      listContainer.scrollTop = prevScrollTop;
    }
  };

  const getLogicalCanvasPoint = (event: MouseEvent): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * LOGICAL_SIZE,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * LOGICAL_SIZE,
    };
  };

  const handleCanvasPointerMove = (event: PointerEvent): void => {
    const pt = getLogicalCanvasPoint(event);
    hoverCanvasPos = pt;
    const nearNode = findNearestNodeAtCanvas(pt.x, pt.y, 16);
    hoveredNodeId = nearNode?.id ?? null;
    syncTargetTelemetry();
    drawScope();
  };

  const handleCanvasPointerLeave = (): void => {
    hoverCanvasPos = null;
    hoveredNodeId = null;
    syncTargetTelemetry();
    drawScope();
  };

  const handleCanvasClick = (event: MouseEvent): void => {
    const pt = getLogicalCanvasPoint(event);
    const closest = findNearestNodeAtCanvas(pt.x, pt.y, 18);

    if (closest) {
      waypointCoord = null;
      if (navigateToNode(state, closest.id)) {
        sync();
        onNavigate();
      }
      return;
    }

    if (Math.hypot(pt.x - cx, pt.y - cy) <= SCOPE_RADIUS) {
      const targetCoord = canvasToWorld(pt.x, pt.y);
      if (steerTowardCoordinate(state, targetCoord.x, targetCoord.y)) {
        waypointCoord = targetCoord;
        lastListSignature = '';
        sync();
        onNavigate();
      }
    }
  };

  const handleListClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>('[data-nav-node]');
    if (btn?.dataset.navNode) {
      waypointCoord = null;
      if (navigateToNode(state, btn.dataset.navNode)) {
        sync();
        onNavigate();
      }
    }
  };

  const handleListMouseOver = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>('[data-nav-node]');
    const nextId = btn?.dataset.navNode ?? null;
    if (nextId !== listHoverNodeId) {
      listHoverNodeId = nextId;
      syncTargetTelemetry();
      drawScope();
    }
  };

  const handleListMouseLeave = (): void => {
    if (listHoverNodeId !== null) {
      listHoverNodeId = null;
      syncTargetTelemetry();
      drawScope();
    }
  };

  const handleModeToggle = (): void => {
    projectionMode = projectionMode === 'heading-up' ? 'north-up' : 'heading-up';
    modeToggleBtn.textContent = projectionMode === 'heading-up' ? '기수 고정' : '좌표 고정';
    modeToggleBtn.setAttribute('aria-pressed', String(projectionMode === 'north-up'));
    drawScope();
  };

  const handleStarnBreak = (): void => {
    if (executeStarnShellBreak(state)) {
      sync();
      onNavigate();
    }
  };

  canvas.addEventListener('pointermove', handleCanvasPointerMove);
  canvas.addEventListener('pointerleave', handleCanvasPointerLeave);
  canvas.addEventListener('click', handleCanvasClick);
  listContainer.addEventListener('click', handleListClick);
  listContainer.addEventListener('mouseover', handleListMouseOver);
  listContainer.addEventListener('mouseleave', handleListMouseLeave);
  modeToggleBtn.addEventListener('click', handleModeToggle);
  starnBreakBtn.addEventListener('click', handleStarnBreak);

  const sync = (): void => {
    const obsLevel = getObservationLevel(state);
    const radius = Math.round(getRadarRadius(state));
    const curSpeed = Math.round(getCurrentShipSpeed(state));
    const maxSpeed = Math.round(getShipMaxSpeed(state));

    const visibleNodes = getVisibleRadarNodes();
    obsBadge.textContent = `관측 Lv.${obsLevel}`;
    countBadge.textContent = `${visibleNodes.length}기`;
    radiusLabel.textContent = `반경 ${radius}U · ${curSpeed}/${maxSpeed}U/s`;

    const isAnchor = state.bridge.effectiveAction === 'anchor';

    const miningRange = Math.round(getDroneMiningRange(state));
    const maxTargets = getMaxSimultaneousTargets(state);
    const maxTargetsLabel = Number.isFinite(maxTargets) ? `${maxTargets}기` : '∞';
    const droneCount = getActiveDroneCount(state);

    droneOpsLabel.textContent = `드론 ${droneCount}기 · ${miningRange}U · 동시 ${maxTargetsLabel}`;

    if (isAnchor) {
      const dockedNodes = getDockedNodes(state);
      if (dockedNodes.length === 1) {
        navStatusLabel.textContent = `◆ 정박 채굴: ${dockedNodes[0].name}`;
      } else if (dockedNodes.length > 1) {
        navStatusLabel.textContent = `◆ 광역 채굴: ${dockedNodes.length}개 천체 동시 가동`;
      } else {
        navStatusLabel.textContent = `◇ 정박 대기 — 반경 ${miningRange}U 내 천체 없음`;
      }
    } else if (state.radar.navStatus === 'traveling') {
      const target = getTargetNode(state);
      const dist = target ? getDistanceToNode(state, target) : 0;
      const eta = Math.max(0.1, dist / Math.max(1, curSpeed));
      navStatusLabel.textContent = `▸ 변침 접근 → ${target?.name ?? ''} (${Math.round(dist)}U · ${eta.toFixed(1)}s)`;
    } else if (state.radar.manualSteerActive) {
      navStatusLabel.textContent = `◇ 자유 조타 순항 (${curSpeed}U/s)`;
    } else {
      navStatusLabel.textContent = `◇ 성간 순항 (${curSpeed}U/s) · 천체 클릭 접근`;
    }

    const showStarnBreak = shouldShowStarnBreakAction(state);
    starnBreakBtn.hidden = !showStarnBreak;
    if (showStarnBreak) {
      const canBreak = canBreakStarnShell(state);
      starnBreakBtn.disabled = !canBreak;
      const curAmLabel = state.resources.antimatter.gte(1_000_000)
        ? '1M+'
        : String(Math.floor(state.resources.antimatter.toNumber()));
      starnBreakBtn.textContent = `반중력자 쌍소멸: 스타른 중력 껍질 파쇄 (반물질 ${curAmLabel}/${STARN_BREAK_ANTIMATTER_COST})`;
    }

    syncTargetTelemetry();
    drawScope();
    renderNodeList();
  };

  sync();

  return {
    scopeElement: scopeStage,
    observationElement: obsPhase,
    sync,
    dispose: () => {
      canvas.removeEventListener('pointermove', handleCanvasPointerMove);
      canvas.removeEventListener('pointerleave', handleCanvasPointerLeave);
      canvas.removeEventListener('click', handleCanvasClick);
      listContainer.removeEventListener('click', handleListClick);
      listContainer.removeEventListener('mouseover', handleListMouseOver);
      listContainer.removeEventListener('mouseleave', handleListMouseLeave);
      modeToggleBtn.removeEventListener('click', handleModeToggle);
      starnBreakBtn.removeEventListener('click', handleStarnBreak);
    },
  };
};
