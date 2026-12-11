import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { OrbitControls as OrbitControlsType } from 'three/addons/controls/OrbitControls.js';
import type { RadarNavStatus, RadarNodeKind } from '../sim/state';
import type { GridRenderer } from './GridRenderer';
import { MiningDrones } from './MiningDrones';
import { DebrisClusterObject } from './celestials/DebrisClusterObject';
import type { BlackHoleObject } from './celestials/BlackHoleObject';
import type { GasGiantObject } from './celestials/GasGiantObject';
import type { NeutronStarObject } from './celestials/NeutronStarObject';
import type { StarObject } from './celestials/StarObject';
import type { StarnObject } from './celestials/StarnObject';

type PreviewId =
  | 'ship'
  | 'star'
  | 'neutron-star'
  | 'black-hole'
  | 'starn-shell'
  | 'starn-peeled'
  | 'starn-white'
  | 'gas-giant';

type CelestialId =
  | 'debris'
  | 'star'
  | 'neutron-star'
  | 'black-hole'
  | 'starn'
  | 'gas-giant';

type UpdatableCelestial =
  | DebrisClusterObject
  | StarObject
  | NeutronStarObject
  | BlackHoleObject
  | StarnObject
  | GasGiantObject;

export type ViewportNodeSnapshot = {
  id: string;
  kind: RadarNodeKind;
  relForward: number; // 함선 진행 방향 전방 거리 (+ 앞, - 뒤)
  relRight: number;   // 함선 진행 방향 우측 거리 (+ 우, - 좌)
  alt: number;        // 3D 고도(Y)
  isDocked: boolean;
};

export type ViewportWorldSnapshot = {
  navStatus: RadarNavStatus;
  currentSpeedU: number;
  droneCount: number;
  starnBreakRatio: number;
  nodes: ViewportNodeSnapshot[];
};

const PREVIEW_OPTIONS: readonly { id: PreviewId; label: string }[] = [
  { id: 'ship', label: '실시간 항해 (지구2호)' },
  { id: 'star', label: '디버그: 항성' },
  { id: 'neutron-star', label: '디버그: 중성자별' },
  { id: 'black-hole', label: '디버그: 블랙홀' },
  { id: 'starn-shell', label: '디버그: 스타른(껍질)' },
  { id: 'starn-peeled', label: '디버그: 스타른(균열)' },
  { id: 'starn-white', label: '디버그: 스타른(백색)' },
  { id: 'gas-giant', label: '디버그: 가스행성' },
];

// 지구2호 후방 대각선에서 전방 심우주와 다가오는 천체를 바라보는 기본 시점
const DEFAULT_CAMERA_POS: readonly [number, number, number] = [-5.8, 3.6, -7.2];
const DEFAULT_CAMERA_TARGET: readonly [number, number, number] = [0, 0.2, 1.8];

// 레이더 단위(U) -> Three.js 3D 거리 변환 계수
const RADAR_TO_3D_SCALE = 0.56;
const STAR_COUNT = 2_600;
const STAR_BOUND = 420;

export type SpaceViewportHandle = {
  toggleObservation: () => boolean;
  setVisible: (visible: boolean) => void;
  setModuleCount: (count: number) => void;
  syncWorld: (snapshot: ViewportWorldSnapshot) => void;
  dispose: () => void;
};

type StarField = {
  points: Points;
  geometry: BufferGeometry;
  material: ShaderMaterial;
};

type NebulaBackdrop = {
  mesh: Mesh;
  geometry: SphereGeometry;
  material: ShaderMaterial;
};

type WorldCelestialEntry = {
  id: string;
  kind: RadarNodeKind;
  object: UpdatableCelestial;
  targetPos: Vector3;
  isDocked: boolean;
};

const createNebulaBackdrop = (): NebulaBackdrop => {
  const geometry = new SphereGeometry(820, 28, 20);
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vDir;

      float hash31(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3D(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);
        return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
      }

      float fbm(vec3 p) {
        float sum = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 3; i++) {
          sum += amp * noise3D(p);
          p = p * 2.04 + vec3(0.19, -0.13, 0.27);
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        vec3 d = normalize(vDir);
        float n1 = fbm(d * 2.3 + vec3(uTime * 0.004, 0.0, -uTime * 0.003));
        float n2 = fbm(d * 4.8 - vec3(0.4, 0.7, 0.2));
        float galacticPlane = exp(-pow((d.y * 0.85 + d.x * 0.45) * 3.2, 2.0));
        float dust = smoothstep(0.32, 0.78, n1 * 0.7 + n2 * 0.3);
        vec3 deepVoid   = vec3(0.015, 0.022, 0.032);
        vec3 tealNebula = vec3(0.04, 0.11, 0.14);
        vec3 warmBand   = vec3(0.11, 0.08, 0.13);
        vec3 color = deepVoid;
        color += tealNebula * dust * (0.45 + galacticPlane * 0.75);
        color += warmBand * smoothstep(0.45, 0.88, n2) * galacticPlane * 0.65;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
    side: BackSide,
    depthWrite: false,
  });
  return { mesh: new Mesh(geometry, material), geometry, material };
};

const createStarField = (): StarField => {
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const palette = [
    [0.92, 0.96, 1.0],
    [0.64, 0.82, 1.0],
    [1.0, 0.86, 0.68],
    [0.74, 0.95, 0.9],
  ] as const;

  for (let index = 0; index < STAR_COUNT; index += 1) {
    let x = 0;
    let y = 0;
    let z = 0;
    do {
      x = (Math.random() * 2 - 1) * STAR_BOUND;
      y = (Math.random() * 2 - 1) * STAR_BOUND;
      z = (Math.random() * 2 - 1) * STAR_BOUND;
    } while (x * x + y * y < 28 * 28);

    positions.set([x, y, z], index * 3);
    const color = palette[Math.floor(Math.random() * palette.length)];
    colors.set(color, index * 3);
    sizes[index] = 0.75 + Math.pow(Math.random(), 2.4) * 2.1;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));

  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBound: { value: STAR_BOUND },
      uOffsetZ: { value: 0 },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      uniform float uTime;
      uniform float uBound;
      uniform float uOffsetZ;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        float span = uBound * 2.0;
        pos.z = mod(pos.z - uOffsetZ + uBound, span) - uBound;
        vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        float depth = max(-viewPosition.z, 1.0);
        float seed = position.x * 0.041 + position.y * 0.029 + position.z * 0.037;
        float twinkle = 0.78 + 0.22 * sin(uTime * 1.8 + seed);
        float edgeFade = 1.0 - smoothstep(uBound * 0.72, uBound, abs(pos.z));
        vAlpha = twinkle * edgeFade;
        vColor = color;
        gl_PointSize = clamp((240.0 * aSize) / depth, 1.0, 4.5);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float dist = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (dist > 1.0) discard;
        float core = pow(1.0 - dist, 2.2);
        gl_FragColor = vec4(vColor * (1.1 + core * 0.4), core * vAlpha);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });

  return { points: new Points(geometry, material), geometry, material };
};

const kindToCelestialId = (kind: RadarNodeKind): CelestialId => {
  if (kind === 'debris-field' || kind === 'ice-comet' || kind === 'ore-asteroid') {
    return 'debris';
  }
  return kind;
};

const getWorldScaleForKind = (kind: RadarNodeKind): number => {
  if (kind === 'debris-field' || kind === 'ice-comet' || kind === 'ore-asteroid') {
    return 1.05;
  }
  return 1.45;
};

export const mountSpaceViewport = (
  container: HTMLElement,
  status: HTMLElement,
): SpaceViewportHandle => {
  const canvas = document.createElement('canvas');
  canvas.setAttribute(
    'aria-label',
    '지구2호 3D 관측 뷰포트. 드래그로 회전, 스크롤로 확대, 더블클릭으로 시점을 초기화합니다.',
  );
  canvas.setAttribute('tabindex', '0');
  canvas.style.imageRendering = 'auto';
  canvas.style.touchAction = 'none';

  const previousContainerPosition = container.style.position;
  container.style.position = 'relative';

  const previewBar = document.createElement('div');
  previewBar.setAttribute('aria-label', '천체 평가 디버그 프리뷰');
  previewBar.setAttribute('role', 'group');
  Object.assign(previewBar.style, {
    position: 'absolute',
    top: '6px',
    left: '6px',
    zIndex: '2',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4px',
    maxWidth: 'calc(100% - 12px)',
    padding: '4px',
    border: '1px solid rgba(150, 185, 175, 0.3)',
    background: 'rgba(6, 10, 14, 0.78)',
    backdropFilter: 'blur(3px)',
  });

  for (const option of PREVIEW_OPTIONS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = option.label;
    button.dataset.preview = option.id;
    button.setAttribute('aria-pressed', String(option.id === 'ship'));
    Object.assign(button.style, {
      border: '1px solid rgba(160, 195, 185, 0.35)',
      borderRadius: '0',
      background:
        option.id === 'ship' ? 'rgba(95, 165, 148, 0.42)' : 'rgba(12, 18, 24, 0.88)',
      color: '#e2ece8',
      padding: '3px 6px',
      font: '10px/1.3 monospace',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    });
    previewBar.append(button);
  }
  container.replaceChildren(canvas, previewBar);

  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'low-power',
    stencil: false,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(1, 1, false);
  renderer.setClearColor(0x04070b);

  const scene = new Scene();
  const camera = new PerspectiveCamera(48, 1, 0.1, 1_200);
  camera.position.set(...DEFAULT_CAMERA_POS);

  const hemisphereLight = new HemisphereLight(0xb8d8f8, 0x222933, 1.15);
  const keyLight = new DirectionalLight(0xfff1dc, 2.5);
  keyLight.position.set(6, 7, 5);
  const rimLight = new DirectionalLight(0x4ea8de, 1.15);
  rimLight.position.set(-6, -3, -6);
  scene.add(hemisphereLight, keyLight, rimLight);

  const nebula = createNebulaBackdrop();
  const stars = createStarField();
  const miningDrones = new MiningDrones();
  scene.add(nebula.mesh, stars.points, miningDrones);

  let disposed = false;
  let ship: GridRenderer | null = null;
  let requestedModuleCount = 2;
  let activePreview: PreviewId = 'ship';
  let debugCelestial: UpdatableCelestial | null = null;
  let controls: OrbitControlsType | null = null;

  let frameId: number | null = null;
  let userPaused = false;
  let visible = true;
  let previousFrameTime = 0;
  let starScrollZ = 0;

  let worldState: ViewportWorldSnapshot = {
    navStatus: 'cruising',
    currentSpeedU: 0,
    droneCount: 2,
    starnBreakRatio: 0,
    nodes: [],
  };

  // 디버그 프리뷰 전용 캐시 (유형별 1개)
  const debugPool = new Map<CelestialId, UpdatableCelestial>();
  // 실시간 항해 전용 다중 천체 인스턴스 (노드 ID별 관리 -> 범위 이탈 시 즉시 dispose)
  const worldCelestials = new Map<string, WorldCelestialEntry>();
  const pendingNodeIds = new Set<string>();

  const render = (): void => {
    renderer.render(scene, camera);
  };

  const updateStatus = (): void => {
    if (!visible) {
      status.textContent = '관제 전용';
      return;
    }
    if (userPaused) {
      status.textContent = '관측 중단';
      return;
    }
    if (document.visibilityState === 'hidden') {
      status.textContent = '탭 비활성';
      return;
    }
    if (activePreview !== 'ship') {
      status.textContent = '디버그 프리뷰';
      return;
    }
    const count = worldState.nodes.length;
    status.textContent =
      worldState.navStatus === 'traveling'
        ? `변침 접근 중 · ${Math.round(worldState.currentSpeedU)}U/s`
        : worldState.navStatus === 'docked'
          ? `드론 ${worldState.droneCount}기 채굴 중`
          : worldState.navStatus === 'cruising'
            ? `심우주 순항 · 천체 ${count}개 관측`
            : `정지 대기 · 천체 ${count}개 관측`;
  };

  const resetCamera = (): void => {
    if (activePreview === 'ship') {
      camera.position.set(...DEFAULT_CAMERA_POS);
      controls?.target.set(...DEFAULT_CAMERA_TARGET);
    } else {
      camera.position.set(5.4, 3.6, 6.8);
      controls?.target.set(0, 0, 0);
    }
    controls?.update();
    if (userPaused && visible && !disposed) render();
  };

  const instantiateCelestial = async (kind: RadarNodeKind): Promise<UpdatableCelestial> => {
    const id = kindToCelestialId(kind);
    if (id === 'debris') {
      const cluster = new DebrisClusterObject();
      cluster.setVariant(kind as 'debris-field' | 'ice-comet' | 'ore-asteroid');
      return cluster;
    }
    if (id === 'star') {
      const { StarObject } = await import('./celestials/StarObject');
      return new StarObject();
    }
    if (id === 'neutron-star') {
      const { NeutronStarObject } = await import('./celestials/NeutronStarObject');
      return new NeutronStarObject();
    }
    if (id === 'black-hole') {
      const { BlackHoleObject } = await import('./celestials/BlackHoleObject');
      return new BlackHoleObject();
    }
    if (id === 'starn') {
      const { StarnObject } = await import('./celestials/StarnObject');
      return new StarnObject();
    }
    const { GasGiantObject } = await import('./celestials/GasGiantObject');
    return new GasGiantObject();
  };

  const loadDebugCelestial = async (id: CelestialId): Promise<UpdatableCelestial | null> => {
    const existing = debugPool.get(id);
    if (existing) return existing;
    const sampleKind: RadarNodeKind = id === 'debris' ? 'debris-field' : id;
    const obj = await instantiateCelestial(sampleKind);
    if (disposed) {
      obj.dispose();
      return null;
    }
    obj.visible = false;
    debugPool.set(id, obj);
    scene.add(obj);
    return obj;
  };

  /** 레이더에 잡힌 모든 주변 천체를 3D 씬과 1:1 동기화 (이탈 노드는 즉시 제거·해제) */
  const syncWorldCelestials = (): void => {
    const activeIds = new Set(worldState.nodes.map((n) => n.id));

    // 1. 관측 반경 밖으로 사라진 천체 제거
    for (const [id, entry] of worldCelestials.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(entry.object);
        entry.object.dispose();
        worldCelestials.delete(id);
      }
    }

    // 2. 현재 레이더 천체들의 상대 3D 좌표 갱신 또는 신규 생성
    for (const node of worldState.nodes) {
      // Three.js 좌표계: 전방 = +Z, 우측 = -X, 상하 = Y
      const posX = -node.relRight * RADAR_TO_3D_SCALE;
      const posY = node.alt;
      const posZ = node.relForward * RADAR_TO_3D_SCALE;

      const existing = worldCelestials.get(node.id);
      if (existing) {
        existing.targetPos.set(posX, posY, posZ);
        existing.isDocked = node.isDocked;
        existing.object.visible = activePreview === 'ship';
        if (existing.kind === 'starn' && 'setBreakRatio' in existing.object) {
          (existing.object as StarnObject).setBreakRatio(worldState.starnBreakRatio);
        }
        continue;
      }

      if (pendingNodeIds.has(node.id)) continue;
      pendingNodeIds.add(node.id);

      void instantiateCelestial(node.kind)
        .then((obj) => {
          pendingNodeIds.delete(node.id);
          const stillAlive = worldState.nodes.find((n) => n.id === node.id);
          if (disposed || !stillAlive) {
            obj.dispose();
            return;
          }

          const sx = -stillAlive.relRight * RADAR_TO_3D_SCALE;
          const sy = stillAlive.alt;
          const sz = stillAlive.relForward * RADAR_TO_3D_SCALE;

          obj.position.set(sx, sy, sz);
          obj.scale.setScalar(getWorldScaleForKind(node.kind));
          obj.visible = activePreview === 'ship';
          if (node.kind === 'starn' && 'setBreakRatio' in obj) {
            (obj as StarnObject).setBreakRatio(worldState.starnBreakRatio);
          }

          scene.add(obj);
          worldCelestials.set(node.id, {
            id: node.id,
            kind: node.kind,
            object: obj,
            targetPos: new Vector3(sx, sy, sz),
            isDocked: stillAlive.isDocked,
          });
        })
        .catch(() => {
          pendingNodeIds.delete(node.id);
        });
    }

    updateStatus();
  };

  const selectPreview = (previewId: PreviewId): void => {
    activePreview = previewId;
    const buttonNodes = previewBar.querySelectorAll<HTMLButtonElement>('[data-preview]');
    buttonNodes.forEach((button) => {
      const selected = button.dataset.preview === previewId;
      button.setAttribute('aria-pressed', String(selected));
      button.style.background = selected
        ? 'rgba(95, 165, 148, 0.42)'
        : 'rgba(12, 18, 24, 0.88)';
    });

    const isShipMode = previewId === 'ship';
    if (ship) ship.group.visible = isShipMode;
    for (const entry of worldCelestials.values()) entry.object.visible = isShipMode;
    for (const c of debugPool.values()) c.visible = false;
    debugCelestial = null;

    if (isShipMode) {
      resetCamera();
      updateStatus();
      render();
      return;
    }

    miningDrones.visible = false;
    const celestialId: CelestialId =
      previewId === 'starn-shell' ||
      previewId === 'starn-peeled' ||
      previewId === 'starn-white'
        ? 'starn'
        : previewId;

    status.textContent = '천체 프리뷰 로딩 중';
    void loadDebugCelestial(celestialId).then((celestial) => {
      if (!celestial || disposed || activePreview !== previewId) return;
      if (celestialId === 'starn' && 'setBreakRatio' in celestial) {
        const ratio =
          previewId === 'starn-white' ? 1 : previewId === 'starn-peeled' ? 0.42 : 0;
        (celestial as StarnObject).setBreakRatio(ratio);
      }
      celestial.position.set(0, 0, 0);
      celestial.scale.setScalar(1);
      celestial.visible = true;
      debugCelestial = celestial;
      resetCamera();
      updateStatus();
      render();
    });
  };

  const handlePreviewClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-preview]');
    const previewId = button?.dataset.preview as PreviewId | undefined;
    if (previewId && PREVIEW_OPTIONS.some((option) => option.id === previewId)) {
      selectPreview(previewId);
    }
  };
  previewBar.addEventListener('click', handlePreviewClick);
  canvas.addEventListener('dblclick', resetCamera);

  const handleControlsChange = (): void => {
    if (userPaused && visible && !disposed) render();
  };

  const animate = (now: number): void => {
    frameId = null;
    if (disposed || !visible || userPaused || document.visibilityState === 'hidden') return;

    const elapsedSeconds =
      previousFrameTime === 0 ? 0 : Math.min((now - previousFrameTime) / 1_000, 0.05);
    previousFrameTime = now;

    const totalSeconds = now / 1_000;
    const speed3D =
      activePreview === 'ship'
        ? worldState.currentSpeedU * RADAR_TO_3D_SCALE
        : 5.5;

    // 배경 별빛 흐름도 실제 함선 추진 속도와 물리적으로 동기화
    starScrollZ += Math.max(0.8, speed3D * 2.1) * elapsedSeconds;
    nebula.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uOffsetZ.value = starScrollZ;

    if (activePreview === 'ship') {
      ship?.update(totalSeconds);

      let dockedPos: Vector3 | null = null;
      const lerpFactor = 1 - Math.exp(-12 * elapsedSeconds);

      for (const entry of worldCelestials.values()) {
        // 100ms 틱 사이 프레임에도 실제 함선 속도만큼 Z축 외삽 후 부드럽게 보간
        if (speed3D > 0) {
          entry.targetPos.z -= speed3D * elapsedSeconds;
        }
        entry.object.position.lerp(entry.targetPos, lerpFactor);
        entry.object.update(elapsedSeconds, totalSeconds, camera);
        if (entry.isDocked) {
          dockedPos = entry.object.position;
        }
      }

      const dronesActive = worldState.navStatus === 'docked' && dockedPos !== null;
      miningDrones.update(
        totalSeconds,
        dronesActive,
        worldState.droneCount,
        dockedPos ?? new Vector3(0, 0, 5),
      );
    } else {
      debugCelestial?.update(elapsedSeconds, totalSeconds, camera);
    }

    controls?.update();
    render();
    frameId = window.requestAnimationFrame(animate);
  };

  const stopLoop = (): void => {
    if (frameId === null) return;
    window.cancelAnimationFrame(frameId);
    frameId = null;
    previousFrameTime = 0;
  };

  const syncLoop = (): void => {
    const shouldRun =
      !disposed && visible && !userPaused && document.visibilityState !== 'hidden';
    if (!shouldRun) {
      stopLoop();
      updateStatus();
      return;
    }
    updateStatus();
    if (frameId === null) frameId = window.requestAnimationFrame(animate);
  };

  const resize = (): void => {
    const bounds = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    controls?.update();
    if (userPaused || !visible || document.visibilityState === 'hidden') render();
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const handleVisibilityChange = (): void => syncLoop();
  document.addEventListener('visibilitychange', handleVisibilityChange);
  syncLoop();
  resize();

  void import('./GridRenderer')
    .then(({ GridRenderer: ShipRenderer }) => {
      if (disposed) return;
      ship = new ShipRenderer(scene);
      ship.setModuleCount(requestedModuleCount);
      ship.group.visible = activePreview === 'ship';
      render();
    })
    .catch((error: unknown) => {
      if (activePreview !== 'ship') return;
      status.textContent = `개척선 프리뷰 로드 실패: ${
        error instanceof Error ? error.message : '알 수 없는 오류'
      }`;
    });

  void import('three/addons/controls/OrbitControls.js')
    .then(({ OrbitControls }) => {
      if (disposed) return;
      controls = new OrbitControls(camera, canvas);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.enableZoom = true;
      controls.minDistance = 3.2;
      controls.maxDistance = 42;
      controls.minPolarAngle = 0.08;
      controls.maxPolarAngle = Math.PI - 0.08;
      controls.target.set(...DEFAULT_CAMERA_TARGET);
      controls.addEventListener('change', handleControlsChange);
      controls.update();
      render();
    })
    .catch((error: unknown) => {
      status.textContent = `카메라 조작을 초기화하지 못했습니다: ${
        error instanceof Error ? error.message : '알 수 없는 오류'
      }`;
    });

  return {
    toggleObservation: () => {
      userPaused = !userPaused;
      syncLoop();
      if (userPaused && visible) render();
      return userPaused;
    },
    setVisible: (nextVisible) => {
      if (visible === nextVisible) return;
      visible = nextVisible;
      if (visible) resize();
      syncLoop();
    },
    setModuleCount: (count) => {
      requestedModuleCount = count;
      ship?.setModuleCount(count);
    },
    syncWorld: (snapshot) => {
      worldState = snapshot;
      syncWorldCelestials();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stopLoop();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      controls?.removeEventListener('change', handleControlsChange);
      controls?.dispose();
      ship?.dispose();
      miningDrones.dispose();
      worldCelestials.forEach((entry) => entry.object.dispose());
      worldCelestials.clear();
      debugPool.forEach((celestial) => celestial.dispose());
      debugPool.clear();
      nebula.geometry.dispose();
      nebula.material.dispose();
      stars.geometry.dispose();
      stars.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      previewBar.removeEventListener('click', handlePreviewClick);
      canvas.removeEventListener('dblclick', resetCamera);
      previewBar.remove();
      canvas.remove();
      container.style.position = previousContainerPosition;
    },
  };
};