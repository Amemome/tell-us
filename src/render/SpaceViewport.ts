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
import type { CustomHullModuleId, RadarNavStatus, RadarNodeKind } from '../sim/state';
import { CUSTOM_HULL_MODULES, getAvailableCustomSlotCount } from '../sim/structures';
import { GridRenderer } from './GridRenderer';
import { MiningDrones } from './MiningDrones';
import { DebrisClusterObject, type DebrisVariant } from './celestials/DebrisClusterObject';
import type { BlackHoleObject } from './celestials/BlackHoleObject';
import type { GasGiantObject } from './celestials/GasGiantObject';
import type { NeutronStarObject } from './celestials/NeutronStarObject';
import type { StarObject } from './celestials/StarObject';
import type { StarnObject } from './celestials/StarnObject';

type PreviewId =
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
  | 'drones'
  | 'debris-field'
  | 'ice-comet'
  | 'ore-asteroid'
  | 'gas-giant'
  | 'star'
  | 'neutron-star'
  | 'black-hole'
  | 'starn-shell'
  | 'starn-peeled'
  | 'starn-white'
  | 'skybox';

type DebugPoolKey =
  | 'debris-field'
  | 'ice-comet'
  | 'ore-asteroid'
  | 'gas-giant'
  | 'star'
  | 'neutron-star'
  | 'black-hole'
  | 'starn';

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
  relForward: number;
  relRight: number;
  alt: number;
  isDocked: boolean;
};

export type ViewportWorldSnapshot = {
  navStatus: RadarNavStatus;
  currentSpeedU: number;
  droneCount: number;
  starnBreakRatio: number;
  radarRadiusU?: number;
  hullStage?: number;
  customSlots?: Partial<Record<number, CustomHullModuleId>>;
  nodes: ViewportNodeSnapshot[];
};

const PREVIEW_OPTIONS: readonly { id: PreviewId; label: string; group: string }[] = [
  { id: 'ship', label: '실시간 항해', group: 'live' },

  { id: 'hull-1', label: '1:단함', group: 'hull' },
  { id: 'hull-2', label: '2:다중결속', group: 'hull' },
  { id: 'hull-3', label: '3:그리드', group: 'hull' },
  { id: 'hull-4', label: '4:육각기둥', group: 'hull' },
  { id: 'hull-5', label: '5:<o>태양쉘', group: 'hull' },
  { id: 'hull-6', label: '6:바이오돔링', group: 'hull' },
  { id: 'hull-7', label: '7:인공행성', group: 'hull' },
  { id: 'hull-8', label: '8:다중행성', group: 'hull' },
  { id: 'hull-9', label: '9:초월차원성계', group: 'hull' },

  { id: 'drones', label: '드론', group: 'fleet' },
  { id: 'skybox', label: '성운', group: 'fleet' },

  { id: 'debris-field', label: '잔해', group: 'celestial' },
  { id: 'ice-comet', label: '혜성', group: 'celestial' },
  { id: 'ore-asteroid', label: '소행성', group: 'celestial' },
  { id: 'gas-giant', label: '가스행성', group: 'celestial' },
  { id: 'star', label: '항성', group: 'celestial' },
  { id: 'neutron-star', label: '중성자별', group: 'celestial' },
  { id: 'black-hole', label: '블랙홀', group: 'celestial' },
  { id: 'starn-shell', label: '스타른(껍질)', group: 'celestial' },
  { id: 'starn-peeled', label: '스타른(균열)', group: 'celestial' },
  { id: 'starn-white', label: '스타른(백색)', group: 'celestial' },
];

const DEFAULT_CAMERA_POS: readonly [number, number, number] = [-5.8, 3.6, -7.2];
const DEFAULT_CAMERA_TARGET: readonly [number, number, number] = [0, 0.2, 1.8];
const DEFAULT_DRONE_TARGET = new Vector3(0, 0, 5);
const DEBUG_DRONE_TARGET = new Vector3(0, 0.25, 6.2);

const NEAR_LINEAR_LIMIT_U = 16;
const NEAR_LINEAR_SCALE = 0.52;
const NEAR_LIMIT_3D = NEAR_LINEAR_LIMIT_U * NEAR_LINEAR_SCALE;
const FAR_MAX_3D = 72;

const STAR_COUNT = 2_600;
const STAR_BOUND = 420;

export type SpaceViewportHandle = {
  toggleObservation: () => boolean;
  setVisible: (visible: boolean) => void;
  setModuleCount: (count: number) => void;
  setHullStage: (stage: number) => void;
  syncWorld: (snapshot: ViewportWorldSnapshot) => void;
  dispose: () => void;
};

export type SpaceViewportCallbacks = {
  onSelectCustomModule?: (slotIndex: number, moduleId: CustomHullModuleId | null) => void;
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

const kindToPoolKey = (kind: RadarNodeKind): DebugPoolKey => {
  const k = kind as string;
  if (k === 'ice-comet' || k === 'nebula-cloud') return 'ice-comet';
  if (k === 'ore-asteroid' || k === 'meteor-storm') return 'ore-asteroid';
  if (k === 'star' || k === 'plasma-storm') return 'star';
  if (k === 'neutron-star') return 'neutron-star';
  if (k === 'black-hole') return 'black-hole';
  if (k === 'starn') return 'starn';
  if (k === 'gas-giant' || k === 'rogue-planet') return 'gas-giant';
  return 'debris-field';
};

const getWorldScaleForKind = (kind: RadarNodeKind): number => {
  const k = kind as string;
  if (
    k === 'debris-field' ||
    k === 'ice-comet' ||
    k === 'ore-asteroid' ||
    k === 'ancient-derelict'
  ) {
    return 1.05;
  }
  if (k === 'meteor-storm') return 1.25;
  if (k === 'rogue-planet') return 1.15;
  if (k === 'plasma-storm') return 1.3;
  return 1.45;
};

const parseDebugHullStage = (previewId: PreviewId): number | null => {
  if (!previewId.startsWith('hull-')) return null;
  const stage = Number(previewId.slice(5));
  return Number.isInteger(stage) && stage >= 1 && stage <= 9 ? stage : null;
};

const mapRadarNodeTo3D = (
  node: ViewportNodeSnapshot,
  effectiveRadarRadiusU: number,
  out: Vector3,
): Vector3 => {
  const horizDistU = Math.hypot(node.relForward, node.relRight);
  if (horizDistU < 0.001) {
    return out.set(0, node.alt, 0);
  }

  let dist3D: number;
  if (horizDistU <= NEAR_LINEAR_LIMIT_U) {
    dist3D = horizDistU * NEAR_LINEAR_SCALE;
  } else {
    const spanU = Math.max(100, effectiveRadarRadiusU - NEAR_LINEAR_LIMIT_U);
    const t = Math.min(1.25, (horizDistU - NEAR_LINEAR_LIMIT_U) / spanU);
    dist3D = NEAR_LIMIT_3D + (FAR_MAX_3D - NEAR_LIMIT_3D) * Math.pow(t, 0.78);
  }

  const posX = (-node.relRight / horizDistU) * dist3D;
  const posZ = (node.relForward / horizDistU) * dist3D;
  return out.set(posX, node.alt, posZ);
};

export const mountSpaceViewport = (
  container: HTMLElement,
  status: HTMLElement,
  callbacks: SpaceViewportCallbacks = {},
): SpaceViewportHandle => {
  const canvas = document.createElement('canvas');
  canvas.setAttribute(
    'aria-label',
    '지구2호 3D 관측 뷰포트. 드래그로 회전, 스크롤로 확대, 4단계 이상에서는 슬롯을 클릭해 건물을 배치할 수 있습니다.',
  );
  canvas.setAttribute('tabindex', '0');
  canvas.style.imageRendering = 'auto';
  canvas.style.touchAction = 'none';

  const previousContainerPosition = container.style.position;
  container.style.position = 'relative';

  // 1) 상단 3D 디버그 뷰어 바
  const previewBar = document.createElement('div');
  previewBar.className = 'viewport-debug-bar';
  previewBar.setAttribute('aria-label', '3D 오브젝트 디버그 뷰어');
  previewBar.setAttribute('role', 'group');
  Object.assign(previewBar.style, {
    position: 'absolute',
    top: '6px',
    left: '6px',
    zIndex: '2',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '3px',
    maxWidth: 'calc(100% - 12px)',
    padding: '4px',
    border: '1px solid #394e60',
    background: 'rgba(7, 10, 13, 0.9)',
  });

  const tabsWrap = document.createElement('div');
  Object.assign(tabsWrap.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '3px',
    flex: '1 1 auto',
  });

  let prevGroup = PREVIEW_OPTIONS[0].group;
  for (const option of PREVIEW_OPTIONS) {
    if (option.group !== prevGroup) {
      const divider = document.createElement('span');
      divider.setAttribute('aria-hidden', 'true');
      Object.assign(divider.style, {
        width: '1px',
        height: '14px',
        background: '#394e60',
        alignSelf: 'center',
        margin: '0 2px',
      });
      tabsWrap.append(divider);
      prevGroup = option.group;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'viewport-debug-btn';
    button.textContent = option.label;
    button.dataset.preview = option.id;
    button.setAttribute('aria-pressed', String(option.id === 'ship'));
    Object.assign(button.style, {
      padding: '2px 5px',
      font: '600 10px/1.3 ui-monospace, Consolas, monospace',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    });
    tabsWrap.append(button);
  }

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.textContent = '접기';
  collapseBtn.dataset.debugCollapse = 'true';
  Object.assign(collapseBtn.style, {
    padding: '2px 6px',
    font: '700 10px/1.3 ui-monospace, Consolas, monospace',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    color: '#e6a23c',
    borderColor: '#e6a23c',
  });

  previewBar.append(tabsWrap, collapseBtn);

  // 2) 하단 커스텀 선체 건물 배치 바 (4단계 이상일 때 활성화)
  const builderBar = document.createElement('div');
  builderBar.setAttribute('aria-label', '선체 커스텀 슬롯 건물 배치');
  Object.assign(builderBar.style, {
    position: 'absolute',
    bottom: '6px',
    left: '6px',
    right: '6px',
    zIndex: '2',
    display: 'none',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '4px',
    padding: '5px 8px',
    border: '1px solid #e6a23c',
    background: 'rgba(7, 10, 13, 0.92)',
    font: '600 10.5px/1.3 ui-monospace, Consolas, monospace',
    color: '#e6eef4',
  });

  const slotInfoSpan = document.createElement('span');
  slotInfoSpan.style.color = '#fbbf24';

  const buildBtnsWrap = document.createElement('div');
  Object.assign(buildBtnsWrap.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '3px',
  });

  for (const mod of CUSTOM_HULL_MODULES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `+${mod.shortName}`;
    btn.title = `${mod.name}: ${mod.effectSummary}`;
    btn.dataset.customBuild = mod.id;
    Object.assign(btn.style, {
      padding: '2px 6px',
      font: '600 10px/1.3 ui-monospace, Consolas, monospace',
      cursor: 'pointer',
      borderColor: mod.color,
      color: mod.color,
    });
    buildBtnsWrap.append(btn);
  }

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.textContent = '비우기';
  clearBtn.dataset.customClear = 'true';
  Object.assign(clearBtn.style, {
    padding: '2px 6px',
    font: '600 10px/1.3 ui-monospace, Consolas, monospace',
    cursor: 'pointer',
    color: '#94a3b8',
  });
  buildBtnsWrap.append(clearBtn);

  builderBar.append(slotInfoSpan, buildBtnsWrap);
  container.replaceChildren(canvas, previewBar, builderBar);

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
  const ship = new GridRenderer(scene);
  scene.add(nebula.mesh, stars.points, miningDrones);

  let disposed = false;
  let liveHullStage = 1;
  let activePreview: PreviewId = 'ship';
  let debugBarCollapsed = false;
  let selectedSlotIndex = 0;
  let debugCustomSlots: Partial<Record<number, CustomHullModuleId>> = {
    0: 'biodome',
    1: 'thruster',
    2: 'reactor',
    3: 'compute',
  };
  let debugCelestial: UpdatableCelestial | null = null;
  let controls: OrbitControlsType | null = null;

  let frameId: number | null = null;
  let userPaused = false;
  let visible = true;
  let previousFrameTime = 0;
  let starScrollZ = 0;
  let pointerDownPos = { x: 0, y: 0 };

  let worldState: ViewportWorldSnapshot = {
    navStatus: 'cruising',
    currentSpeedU: 0,
    droneCount: 2,
    starnBreakRatio: 0,
    radarRadiusU: 120,
    hullStage: 1,
    customSlots: {},
    nodes: [],
  };

  const debugPool = new Map<DebugPoolKey, UpdatableCelestial>();
  const worldCelestials = new Map<string, WorldCelestialEntry>();
  const pendingNodeIds = new Set<string>();
  const tempMappedPos = new Vector3();

  const getDisplayedHullStage = (): number => {
    if (activePreview === 'ship') return liveHullStage;
    return parseDebugHullStage(activePreview) ?? 0;
  };

  const getActiveSlotMap = (): Partial<Record<number, CustomHullModuleId>> =>
    activePreview === 'ship' ? (worldState.customSlots ?? {}) : debugCustomSlots;

  const syncBuilderBar = (): void => {
    const stage = getDisplayedHullStage();
    const slotCount = stage >= 4 ? getAvailableCustomSlotCount(stage) : 0;
    if (slotCount <= 0) {
      builderBar.style.display = 'none';
      return;
    }

    if (selectedSlotIndex >= slotCount) {
      selectedSlotIndex = 0;
    }
    ship.setSelectedSlot(selectedSlotIndex);

    const slotMap = getActiveSlotMap();
    const curModId = slotMap[selectedSlotIndex];
    const curMod = CUSTOM_HULL_MODULES.find((m) => m.id === curModId);
    slotInfoSpan.textContent = `슬롯 #${String(selectedSlotIndex + 1).padStart(2, '0')}/${slotCount} [${
      curMod ? curMod.shortName : '빈 칸'
    }] (3D 슬롯 클릭 선택)`;
    builderBar.style.display = 'flex';
  };

  const getEffectiveRadarRadiusU = (): number => {
    if (
      typeof worldState.radarRadiusU === 'number' &&
      Number.isFinite(worldState.radarRadiusU) &&
      worldState.radarRadiusU > 0
    ) {
      return Math.max(120, worldState.radarRadiusU);
    }
    let maxDist = 120;
    for (const n of worldState.nodes) {
      const d = Math.hypot(n.relForward, n.relRight);
      if (d > maxDist) maxDist = d;
    }
    return maxDist;
  };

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
      const opt = PREVIEW_OPTIONS.find((o) => o.id === activePreview);
      status.textContent = `디버그: ${opt?.label ?? activePreview}`;
      return;
    }
    const count = worldState.nodes.length;
    status.textContent =
      worldState.navStatus === 'traveling'
        ? `변침 접근 중 · ${Math.round(worldState.currentSpeedU)}U/s`
        : worldState.navStatus === 'docked'
          ? `드론 ${Math.floor(worldState.droneCount).toLocaleString('ko-KR')}기 채굴 중`
          : worldState.navStatus === 'cruising'
            ? `선체 ${liveHullStage}단계 · 천체 ${count}개 관측`
            : `정지 대기 · 천체 ${count}개 관측`;
  };

  const applyCameraFramingForPreview = (previewId: PreviewId, hullStage: number): void => {
    if (previewId === 'ship' || previewId.startsWith('hull-')) {
      if (hullStage >= 9) {
        if (controls) controls.minDistance = 6.0;
        camera.position.set(-11.2, 7.6, -13.5);
        controls?.target.set(0, 0, 0);
      } else if (hullStage >= 8) {
        if (controls) controls.minDistance = 5.5;
        camera.position.set(-9.5, 6.8, -11.5);
        controls?.target.set(0, 0, 0);
      } else if (hullStage >= 5) {
        if (controls) controls.minDistance = 4.5;
        camera.position.set(-7.8, 5.4, -9.2);
        controls?.target.set(0, 0, 0);
      } else {
        if (controls) controls.minDistance = 3.0;
        camera.position.set(...DEFAULT_CAMERA_POS);
        controls?.target.set(...DEFAULT_CAMERA_TARGET);
      }
    } else if (previewId === 'drones') {
      if (controls) controls.minDistance = 3.0;
      camera.position.set(-6.8, 4.2, -5.5);
      controls?.target.set(0, 0.2, 3.2);
    } else if (previewId === 'skybox') {
      if (controls) controls.minDistance = 1.0;
      camera.position.set(0, 0, -6);
      controls?.target.set(0, 0, 20);
    } else {
      if (controls) controls.minDistance = 2.4;
      camera.position.set(5.4, 3.6, 6.8);
      controls?.target.set(0, 0, 0);
    }
    controls?.update();
  };

  const applyLiveHullStage = (stage: number): void => {
    const clamped = Number.isFinite(stage)
      ? Math.max(1, Math.min(9, Math.floor(stage)))
      : 1;
    const prevStage = liveHullStage;
    liveHullStage = clamped;

    if (activePreview === 'ship') {
      ship.setHullStage(clamped);
      ship.setCustomSlots(worldState.customSlots ?? {});
      syncBuilderBar();
      if (controls && ((clamped >= 5 && prevStage < 5) || (clamped < 5 && prevStage >= 5))) {
        applyCameraFramingForPreview('ship', clamped);
      }
    }
  };

  const resetCamera = (): void => {
    const debugStage = parseDebugHullStage(activePreview);
    applyCameraFramingForPreview(activePreview, debugStage ?? liveHullStage);
    if (userPaused && visible && !disposed) render();
  };

  const instantiateCelestialByPoolKey = async (key: DebugPoolKey): Promise<UpdatableCelestial> => {
    if (key === 'debris-field' || key === 'ice-comet' || key === 'ore-asteroid') {
      const cluster = new DebrisClusterObject();
      cluster.setVariant(key as DebrisVariant);
      return cluster;
    }
    if (key === 'star') {
      const { StarObject } = await import('./celestials/StarObject');
      return new StarObject();
    }
    if (key === 'neutron-star') {
      const { NeutronStarObject } = await import('./celestials/NeutronStarObject');
      return new NeutronStarObject();
    }
    if (key === 'black-hole') {
      const { BlackHoleObject } = await import('./celestials/BlackHoleObject');
      return new BlackHoleObject();
    }
    if (key === 'starn') {
      const { StarnObject } = await import('./celestials/StarnObject');
      return new StarnObject();
    }
    const { GasGiantObject } = await import('./celestials/GasGiantObject');
    return new GasGiantObject();
  };

  const loadDebugCelestial = async (key: DebugPoolKey): Promise<UpdatableCelestial | null> => {
    const existing = debugPool.get(key);
    if (existing) return existing;
    const obj = await instantiateCelestialByPoolKey(key);
    if (disposed) {
      obj.dispose();
      return null;
    }
    obj.visible = false;
    debugPool.set(key, obj);
    scene.add(obj);
    return obj;
  };

  const syncWorldCelestials = (): void => {
    if (typeof worldState.hullStage === 'number' && worldState.hullStage !== liveHullStage) {
      applyLiveHullStage(worldState.hullStage);
    } else if (activePreview === 'ship') {
      ship.setCustomSlots(worldState.customSlots ?? {});
      syncBuilderBar();
    }

    const activeIds = new Set(worldState.nodes.map((n) => n.id));
    const effectiveRadiusU = getEffectiveRadarRadiusU();

    for (const [id, entry] of worldCelestials.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(entry.object);
        entry.object.dispose();
        worldCelestials.delete(id);
      }
    }

    for (const node of worldState.nodes) {
      mapRadarNodeTo3D(node, effectiveRadiusU, tempMappedPos);

      const existing = worldCelestials.get(node.id);
      if (existing) {
        existing.targetPos.copy(tempMappedPos);
        existing.isDocked = node.isDocked;
        existing.object.visible = activePreview === 'ship';
        if (existing.kind === 'starn' && 'setBreakRatio' in existing.object) {
          (existing.object as StarnObject).setBreakRatio(worldState.starnBreakRatio);
        }
        continue;
      }

      if (pendingNodeIds.has(node.id)) continue;
      pendingNodeIds.add(node.id);

      const poolKey = kindToPoolKey(node.kind);
      void instantiateCelestialByPoolKey(poolKey)
        .then((obj) => {
          pendingNodeIds.delete(node.id);
          const stillAlive = worldState.nodes.find((n) => n.id === node.id);
          if (disposed || !stillAlive) {
            obj.dispose();
            return;
          }

          const initialPos = mapRadarNodeTo3D(
            stillAlive,
            getEffectiveRadarRadiusU(),
            new Vector3(),
          );

          obj.position.copy(initialPos);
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
            targetPos: initialPos.clone(),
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
    const buttonNodes = tabsWrap.querySelectorAll<HTMLButtonElement>('[data-preview]');
    buttonNodes.forEach((button) => {
      const selected = button.dataset.preview === previewId;
      button.setAttribute('aria-pressed', String(selected));
    });

    for (const entry of worldCelestials.values()) entry.object.visible = previewId === 'ship';
    for (const c of debugPool.values()) c.visible = false;
    debugCelestial = null;
    miningDrones.visible = false;

    if (previewId === 'ship') {
      ship.group.visible = true;
      ship.setHullStage(liveHullStage);
      ship.setCustomSlots(worldState.customSlots ?? {});
      syncBuilderBar();
      resetCamera();
      updateStatus();
      render();
      return;
    }

    const debugHullStage = parseDebugHullStage(previewId);
    if (debugHullStage !== null) {
      ship.group.visible = true;
      ship.setHullStage(debugHullStage);
      ship.setCustomSlots(debugCustomSlots);
      syncBuilderBar();
      resetCamera();
      updateStatus();
      render();
      return;
    }

    builderBar.style.display = 'none';

    if (previewId === 'skybox') {
      ship.group.visible = false;
      resetCamera();
      updateStatus();
      render();
      return;
    }

    if (previewId === 'drones') {
      ship.group.visible = true;
      ship.setHullStage(2);
      resetCamera();
      updateStatus();
      void loadDebugCelestial('ore-asteroid').then((targetAsteroid) => {
        if (!targetAsteroid || disposed || activePreview !== 'drones') return;
        targetAsteroid.position.copy(DEBUG_DRONE_TARGET);
        targetAsteroid.scale.setScalar(1.15);
        targetAsteroid.visible = true;
        debugCelestial = targetAsteroid;
        miningDrones.update(performance.now() / 1_000, true, 1_250, DEBUG_DRONE_TARGET);
        render();
      });
      return;
    }

    ship.group.visible = false;
    const poolKey: DebugPoolKey =
      previewId === 'starn-shell' ||
      previewId === 'starn-peeled' ||
      previewId === 'starn-white'
        ? 'starn'
        : previewId;

    status.textContent = '3D 오브젝트 로딩 중';
    void loadDebugCelestial(poolKey).then((celestial) => {
      if (!celestial || disposed || activePreview !== previewId) return;
      if (poolKey === 'starn' && 'setBreakRatio' in celestial) {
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

  const applyCustomModuleChoice = (moduleId: CustomHullModuleId | null): void => {
    if (activePreview === 'ship') {
      const next = { ...(worldState.customSlots ?? {}) };
      if (moduleId === null) delete next[selectedSlotIndex];
      else next[selectedSlotIndex] = moduleId;
      worldState.customSlots = next;
      ship.setCustomSlots(next);
      callbacks.onSelectCustomModule?.(selectedSlotIndex, moduleId);
    } else {
      const next = { ...debugCustomSlots };
      if (moduleId === null) delete next[selectedSlotIndex];
      else next[selectedSlotIndex] = moduleId;
      debugCustomSlots = next;
      ship.setCustomSlots(next);
    }
    syncBuilderBar();
    if (userPaused && visible && !disposed) render();
  };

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
      selectPreview(previewId);
    }
  };

  const handleBuilderClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const buildBtn = target.closest<HTMLButtonElement>('[data-custom-build]');
    if (buildBtn?.dataset.customBuild) {
      applyCustomModuleChoice(buildBtn.dataset.customBuild as CustomHullModuleId);
      return;
    }

    if (target.closest('[data-custom-clear]')) {
      applyCustomModuleChoice(null);
    }
  };

  const handleCanvasPointerDown = (event: PointerEvent): void => {
    pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  const handleCanvasPointerUp = (event: PointerEvent): void => {
    const dist = Math.hypot(
      event.clientX - pointerDownPos.x,
      event.clientY - pointerDownPos.y,
    );
    if (dist > 6) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    const picked = ship.pickSlotAtNdc(ndcX, ndcY, camera);
    if (picked !== null) {
      selectedSlotIndex = picked;
      syncBuilderBar();
      if (userPaused && visible && !disposed) render();
    }
  };

  previewBar.addEventListener('click', handlePreviewClick);
  builderBar.addEventListener('click', handleBuilderClick);
  canvas.addEventListener('pointerdown', handleCanvasPointerDown);
  canvas.addEventListener('pointerup', handleCanvasPointerUp);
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
    const effectiveRadiusU = getEffectiveRadarRadiusU();
    const speed3D =
      activePreview === 'ship'
        ? Math.min(36, worldState.currentSpeedU * (FAR_MAX_3D / effectiveRadiusU))
        : 5.5;

    starScrollZ += Math.min(48, Math.max(0.8, speed3D * 2.1)) * elapsedSeconds;
    nebula.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uOffsetZ.value = starScrollZ;

    if (activePreview === 'ship') {
      ship.update(totalSeconds);

      let dockedPos: Vector3 | null = null;
      const lerpFactor = 1 - Math.exp(-12 * elapsedSeconds);

      for (const entry of worldCelestials.values()) {
        if (speed3D > 0 && !entry.isDocked) {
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
        dockedPos ?? DEFAULT_DRONE_TARGET,
      );
    } else if (parseDebugHullStage(activePreview) !== null) {
      ship.update(totalSeconds);
    } else if (activePreview === 'drones') {
      ship.update(totalSeconds);
      debugCelestial?.update(elapsedSeconds, totalSeconds, camera);
      miningDrones.update(totalSeconds, true, 1_250, DEBUG_DRONE_TARGET);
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
  render();

  void import('three/addons/controls/OrbitControls.js')
    .then(({ OrbitControls }) => {
      if (disposed) return;
      controls = new OrbitControls(camera, canvas);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.enableZoom = true;
      controls.minDistance = liveHullStage >= 5 ? 4.5 : 3.0;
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
      ship.setModuleCount(count);
    },
    setHullStage: (stage) => {
      applyLiveHullStage(stage);
      if (userPaused && visible && !disposed) render();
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
      ship.dispose();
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
      builderBar.removeEventListener('click', handleBuilderClick);
      canvas.removeEventListener('pointerdown', handleCanvasPointerDown);
      canvas.removeEventListener('pointerup', handleCanvasPointerUp);
      canvas.removeEventListener('dblclick', resetCamera);
      previewBar.remove();
      builderBar.remove();
      canvas.remove();
      container.style.position = previousContainerPosition;
    },
  };
};