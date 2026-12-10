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
  WebGLRenderer,
} from 'three';
import type { OrbitControls as OrbitControlsType } from 'three/addons/controls/OrbitControls.js';
import type { GridRenderer } from './GridRenderer';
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

type CelestialId = 'star' | 'neutron-star' | 'black-hole' | 'starn' | 'gas-giant';

type UpdatableCelestial =
  | StarObject
  | NeutronStarObject
  | BlackHoleObject
  | StarnObject
  | GasGiantObject;

const PREVIEW_OPTIONS: readonly { id: PreviewId; label: string }[] = [
  { id: 'ship', label: '개척선 지구2호' },
  { id: 'star', label: '항성' },
  { id: 'neutron-star', label: '중성자별' },
  { id: 'black-hole', label: '블랙홀' },
  { id: 'starn-shell', label: '스타른(껍질)' },
  { id: 'starn-peeled', label: '스타른(껍질 균열)' },
  { id: 'starn-white', label: '스타른(백색공간)' },
  { id: 'gas-giant', label: '가스행성' },
];

const DEFAULT_CAMERA_POS: readonly [number, number, number] = [5.4, 3.6, 6.8];
const STAR_COUNT = 2_600;
const STAR_BOUND = 420;
const STAR_TRAVEL_SPEED = 11;

export type SpaceViewportHandle = {
  toggleObservation: () => boolean;
  setVisible: (visible: boolean) => void;
  setModuleCount: (count: number) => void;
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

const createNebulaBackdrop = (): NebulaBackdrop => {
  const geometry = new SphereGeometry(820, 28, 20);
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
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

  return {
    mesh: new Mesh(geometry, material),
    geometry,
    material,
  };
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
      uSpeed: { value: STAR_TRAVEL_SPEED },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aSize;
      uniform float uTime;
      uniform float uBound;
      uniform float uSpeed;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        float span = uBound * 2.0;
        pos.z = mod(pos.z - uTime * uSpeed + uBound, span) - uBound;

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

  return {
    points: new Points(geometry, material),
    geometry,
    material,
  };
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
  previewBar.setAttribute('aria-label', '천체 평가 프리뷰');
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
      padding: '4px 6px',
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
  const camera = new PerspectiveCamera(46, 1, 0.1, 1_200);
  camera.position.set(...DEFAULT_CAMERA_POS);

  const hemisphereLight = new HemisphereLight(0xb8d8f8, 0x222933, 1.15);
  const keyLight = new DirectionalLight(0xfff1dc, 2.5);
  keyLight.position.set(6, 7, 5);
  const rimLight = new DirectionalLight(0x4ea8de, 1.15);
  rimLight.position.set(-6, -3, -6);
  scene.add(hemisphereLight, keyLight, rimLight);

  const nebula = createNebulaBackdrop();
  const stars = createStarField();
  scene.add(nebula.mesh, stars.points);

  let disposed = false;
  let ship: GridRenderer | null = null;
  let requestedModuleCount = 2;
  let activePreview: PreviewId = 'ship';
  let activeCelestial: UpdatableCelestial | null = null;
  let controls: OrbitControlsType | null = null;

  let frameId: number | null = null;
  let userPaused = false;
  let visible = true;
  let previousFrameTime = 0;

  const celestialObjects = new Map<CelestialId, UpdatableCelestial>();
  const loadingCelestials = new Map<CelestialId, Promise<UpdatableCelestial | null>>();

  const render = (): void => {
    renderer.render(scene, camera);
  };

  const updateStatus = (): void => {
    status.textContent = !visible
      ? '관제 전용'
      : userPaused
        ? '관측 중단'
        : document.visibilityState === 'hidden'
          ? '탭 비활성'
          : '관측 중';
  };

  const resetCamera = (): void => {
    camera.position.set(...DEFAULT_CAMERA_POS);
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    } else {
      camera.lookAt(0, 0, 0);
    }
    if (userPaused && visible && !disposed) render();
  };

  const createCelestial = async (id: CelestialId): Promise<UpdatableCelestial> => {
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

  const loadCelestial = (id: CelestialId): Promise<UpdatableCelestial | null> => {
    const existing = celestialObjects.get(id);
    if (existing) return Promise.resolve(existing);

    const pending = loadingCelestials.get(id);
    if (pending) return pending;

    const loading = createCelestial(id)
      .then((celestial) => {
        if (disposed) {
          celestial.dispose();
          return null;
        }
        celestial.visible = false;
        celestialObjects.set(id, celestial);
        scene.add(celestial);
        return celestial;
      })
      .finally(() => loadingCelestials.delete(id));

    loadingCelestials.set(id, loading);
    return loading;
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

    if (ship) ship.group.visible = previewId === 'ship';
    for (const celestial of celestialObjects.values()) {
      celestial.visible = false;
    }
    activeCelestial = null;

    if (previewId === 'ship') {
      updateStatus();
      render();
      return;
    }

    const celestialId: CelestialId =
      previewId === 'starn-shell' ||
      previewId === 'starn-peeled' ||
      previewId === 'starn-white'
        ? 'starn'
        : previewId;

    status.textContent = '천체 프리뷰 로딩 중';
    void loadCelestial(celestialId)
      .then((celestial) => {
        if (!celestial || disposed || activePreview !== previewId) return;

        if (celestialId === 'starn') {
          const starn = celestial as StarnObject;
          const ratio =
            previewId === 'starn-white'
              ? 1
              : previewId === 'starn-peeled'
                ? 0.42
                : 0;
          starn.setBreakRatio(ratio);
        }

        celestial.visible = true;
        activeCelestial = celestial;
        updateStatus();
        render();
      })
      .catch((error: unknown) => {
        if (activePreview !== previewId) return;
        status.textContent = `천체 프리뷰 로드 실패: ${
          error instanceof Error ? error.message : '알 수 없는 오류'
        }`;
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
    nebula.material.uniforms.uTime.value = totalSeconds;
    stars.material.uniforms.uTime.value = totalSeconds;
    if (activePreview === 'ship') ship?.update(totalSeconds);
    activeCelestial?.update(elapsedSeconds, totalSeconds, camera);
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

    status.textContent = '관측 중';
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
      controls.maxDistance = 36;
      controls.minPolarAngle = 0.08;
      controls.maxPolarAngle = Math.PI - 0.08;
      controls.target.set(0, 0, 0);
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
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stopLoop();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      controls?.removeEventListener('change', handleControlsChange);
      controls?.dispose();
      ship?.dispose();
      celestialObjects.forEach((celestial) => celestial.dispose());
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