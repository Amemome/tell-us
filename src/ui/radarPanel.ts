import {
  getActiveDroneCount,
  getCurrentShipSpeed,
  getDistanceToNode,
  getDockedNode,
  getObservationLevel,
  getRadarRadius,
  getShipMaxSpeed,
  getTargetNode,
  navigateToNode,
  RADAR_KIND_META,
  toggleCruise,
} from '../sim/radar';
import type { GameState, RadarNode, ResourceId } from '../sim/state';

const SHORT_RES: Partial<Record<ResourceId, string>> = {
  hydrogen: '수소',
  interstellarDebris: '잔해',
  rareOre: '희귀광',
  volatileIce: '얼음',
  alienHardDrive: '하드',
  darin: '다린',
  degenerateMatter: '축퇴',
  exoticParticles: '특이입자',
  auxiliaryEnergy: '보조전력',
  propellant: '추진제',
};

export type RadarPanelHandle = {
  element: HTMLElement;
  sync: () => void;
  dispose: () => void;
};

export const mountRadarPanel = (
  state: GameState,
  onNavigate: () => void,
): RadarPanelHandle => {
  const section = document.createElement('section');
  section.id = 'radar';
  section.className = 'panel radar-panel';
  section.setAttribute('aria-label', '심우주 항법 레이더');

  section.innerHTML = `
    <div class="section-heading">
      <h2>항법 레이더 <span class="lvl-badge" data-radar-obs></span></h2>
      <div class="radar-head-actions">
        <span class="subtle" data-radar-radius></span>
        <button type="button" class="secondary" data-cruise-toggle>순항 정지</button>
      </div>
    </div>
    <div class="radar-layout">
      <div class="radar-scope-wrap">
        <canvas class="radar-canvas" width="240" height="240" aria-label="전방 기준 레이더 스코프. 천체를 클릭하면 변침 항해합니다."></canvas>
      </div>
      <div class="radar-sidebar">
        <p class="radar-nav-status" data-radar-nav></p>
        <div class="radar-node-list" data-radar-list></div>
      </div>
    </div>
  `;

  const canvas = section.querySelector<HTMLCanvasElement>('.radar-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const obsBadge = section.querySelector<HTMLElement>('[data-radar-obs]')!;
  const radiusLabel = section.querySelector<HTMLElement>('[data-radar-radius]')!;
  const navStatusLabel = section.querySelector<HTMLElement>('[data-radar-nav]')!;
  const listContainer = section.querySelector<HTMLElement>('[data-radar-list]')!;
  const cruiseToggleBtn = section.querySelector<HTMLButtonElement>('[data-cruise-toggle]')!;

  let sweepAngle = -Math.PI / 2;
  let lastListSignature = '';

  /** 함선 진행 방향이 레이더 위쪽(12시)을 향하도록 상대 좌표 변환 (3D 뷰포트 시야와 1:1 일치) */
  const nodeToCanvas = (node: RadarNode): [number, number] => {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const maxR = cx - 14;
    const radius = getRadarRadius(state);

    const dx = node.x - state.radar.shipX;
    const dy = node.y - state.radar.shipY;
    const cosH = Math.cos(state.radar.shipHeadingRad);
    const sinH = Math.sin(state.radar.shipHeadingRad);

    const relForward = dx * cosH + dy * sinH;
    const relRight = -dx * sinH + dy * cosH;

    return [
      cx + (relRight / radius) * maxR,
      cy - (relForward / radius) * maxR,
    ];
  };

  const drawScope = (): void => {
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = cx - 12;

    ctx.fillStyle = '#060c0a';
    ctx.fillRect(0, 0, w, h);

    // 전방 시야 콘(부채꼴) 표시 — 3D 뷰포트 정면 방향과 일치
    ctx.fillStyle = 'rgba(130, 215, 165, 0.06)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.closePath();
    ctx.fill();

    // 동심원 그리드 & 십자선
    ctx.strokeStyle = 'rgba(110, 180, 140, 0.22)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.stroke();

    // 회전 스캔 스위프 라인
    sweepAngle = (sweepAngle + 0.09) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(130, 235, 175, 0.42)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepAngle) * maxR, cy + Math.sin(sweepAngle) * maxR);
    ctx.stroke();

    // 목적지 점선 항로
    const target = getTargetNode(state);
    if (target) {
      const [tx, ty] = nodeToCanvas(target);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = state.radar.navStatus === 'docked' ? '#5eead4' : '#a7cf74';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }

    // 레이더 반경 내 모든 천체 점
    for (const node of state.radar.nodes) {
      const [nx, ny] = nodeToCanvas(node);
      if (Math.hypot(nx - cx, ny - cy) > maxR + 4) continue;
      const meta = RADAR_KIND_META[node.kind];
      const isSelected =
        node.id === state.radar.targetNodeId || node.id === state.radar.dockedNodeId;

      ctx.fillStyle = meta.color;
      ctx.beginPath();
      const dotR = node.maxYield === 0 ? 5.2 : 4.0;
      ctx.arc(nx, ny, dotR, 0, Math.PI * 2);
      ctx.fill();

      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(nx, ny, dotR + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 중앙 지구2호 삼각형 (항상 12시 전방 고정)
    ctx.fillStyle = '#a7cf74';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();
  };

  const renderNodeList = (): void => {
    const sorted = [...state.radar.nodes].sort(
      (a, b) => getDistanceToNode(state, a) - getDistanceToNode(state, b),
    );
    const sig = sorted
      .map(
        (n) =>
          `${n.id}:${Math.round(getDistanceToNode(state, n))}:${Math.round(n.remainingYield)}:${state.radar.targetNodeId}:${state.radar.dockedNodeId}:${state.radar.navStatus}`,
      )
      .join('|');
    if (sig === lastListSignature) return;
    lastListSignature = sig;

    listContainer.innerHTML = sorted
      .map((node) => {
        const meta = RADAR_KIND_META[node.kind];
        const dist = Math.round(getDistanceToNode(state, node));
        const isDocked =
          state.radar.dockedNodeId === node.id && state.radar.navStatus === 'docked';
        const isTarget =
          state.radar.targetNodeId === node.id && state.radar.navStatus === 'traveling';
        const yields = Object.keys(node.baseRates)
          .map((id) => SHORT_RES[id as ResourceId] ?? id)
          .join('·');
        const remainText =
          node.maxYield > 0 ? `잔여 ${Math.ceil(node.remainingYield)}` : '거대 천체(무한)';

        return `
          <button type="button" class="radar-node-btn ${isDocked ? 'docked' : isTarget ? 'traveling' : ''}" data-nav-node="${node.id}">
            <span class="node-dot" style="background:${meta.color}"></span>
            <span class="node-main">
              <strong>${node.name}</strong>
              <small>${yields} · ${remainText}</small>
            </span>
            <span class="node-dist">${isDocked ? '채굴 중' : isTarget ? `${dist}U 접근` : `${dist}U`}</span>
          </button>`;
      })
      .join('');
  };

  const handleCanvasClick = (event: MouseEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const clickX = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const clickY = ((event.clientY - rect.top) / rect.height) * canvas.height;

    let closest: RadarNode | null = null;
    let bestDist = 22;
    for (const node of state.radar.nodes) {
      const [nx, ny] = nodeToCanvas(node);
      const d = Math.hypot(nx - clickX, ny - clickY);
      if (d < bestDist) {
        bestDist = d;
        closest = node;
      }
    }

    if (closest && navigateToNode(state, closest.id)) {
      sync();
      onNavigate();
    }
  };

  const handleListClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>('[data-nav-node]');
    if (btn?.dataset.navNode && navigateToNode(state, btn.dataset.navNode)) {
      sync();
      onNavigate();
    }
  };

  const handleCruiseToggle = (): void => {
    toggleCruise(state);
    lastListSignature = '';
    sync();
    onNavigate();
  };

  canvas.addEventListener('click', handleCanvasClick);
  listContainer.addEventListener('click', handleListClick);
  cruiseToggleBtn.addEventListener('click', handleCruiseToggle);

  const sync = (): void => {
    const obsLevel = getObservationLevel(state);
    const radius = Math.round(getRadarRadius(state));
    const curSpeed = Math.round(getCurrentShipSpeed(state));
    const maxSpeed = Math.round(getShipMaxSpeed(state));

    obsBadge.textContent = `관측 Lv.${obsLevel}`;
    radiusLabel.textContent = `반경 ${radius}U · ${curSpeed}/${maxSpeed}U/s`;
    cruiseToggleBtn.textContent =
      state.radar.navStatus === 'cruising' ? '순항 정지' : '심우주 순항 재개';

    if (state.radar.navStatus === 'traveling') {
      const target = getTargetNode(state);
      const dist = target ? getDistanceToNode(state, target) : 0;
      const eta = Math.max(0.1, dist / Math.max(1, curSpeed));
      navStatusLabel.textContent = `변침 접근 → ${target?.name ?? ''} (${Math.round(dist)}U · 약 ${eta.toFixed(1)}초)`;
    } else if (state.radar.navStatus === 'docked') {
      const docked = getDockedNode(state);
      navStatusLabel.textContent = `정박 채굴: ${docked?.name ?? ''} (드론 ${getActiveDroneCount(state)}기 가동)`;
    } else if (state.radar.navStatus === 'cruising') {
      navStatusLabel.textContent = `심우주 순항 중 (${curSpeed}U/s) — 레이더에 포착된 천체를 클릭해 접근하세요.`;
    } else {
      navStatusLabel.textContent = '추진 정지 대기 중 — 천체를 클릭하거나 순항을 재개하세요.';
    }

    drawScope();
    renderNodeList();
  };

  sync();

  return {
    element: section,
    sync,
    dispose: () => {
      canvas.removeEventListener('click', handleCanvasClick);
      listContainer.removeEventListener('click', handleListClick);
      cruiseToggleBtn.removeEventListener('click', handleCruiseToggle);
    },
  };
};