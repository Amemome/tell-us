import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Raycaster,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Camera,
  type Material,
  type Scene,
} from 'three';
import type { CustomHullModuleId } from '../sim/state';

const MAX_CUSTOM_SLOTS = 32;

type SlotAnchor = {
  pos: Vector3;
  normal: Vector3;
};

const makeHullMaterial = (
  color: number,
  metalness = 0.56,
  roughness = 0.42,
): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color,
    metalness,
    roughness,
    flatShading: true,
  });

const createFlameShaderMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-viewPos.xyz);
        gl_Position = projectionMatrix * viewPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float along = vUv.y;
        float viewCore = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float shockwave = 0.82 + 0.18 * sin(along * 26.0 + uTime * 22.0);
        float core = pow(viewCore, 1.5) * smoothstep(0.15, 0.95, along);
        float plume = pow(viewCore, 0.85) * pow(along, 1.45);
        vec3 outerBlue = vec3(0.1, 0.5, 1.0);
        vec3 innerCyan = vec3(0.78, 0.97, 1.0);
        vec3 color = mix(outerBlue, innerCyan, core);
        float alpha = (plume * 0.75 + core * 0.48) * shockwave;
        gl_FragColor = vec4(color * 1.4, clamp(alpha, 0.0, 0.96));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

const createSunCoreMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
        float pulse = 0.94 + 0.06 * sin(uTime * 3.6);
        vec3 edge = vec3(0.98, 0.38, 0.06);
        vec3 core = vec3(1.0, 0.96, 0.8);
        vec3 col = mix(edge, core, pow(ndotv, 0.48)) * pulse * 1.4;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

const createCoronaMaterial = (rgb: [number, number, number]): ShaderMaterial =>
  new ShaderMaterial({
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDir)));
        float glow = pow(facing, 3.0);
        gl_FragColor = vec4(vec3(${rgb[0].toFixed(2)}, ${rgb[1].toFixed(2)}, ${rgb[2].toFixed(2)}) * 1.25, glow * 0.9);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: BackSide,
  });

/**
 * 9단계 전용: 인공 백색 특이점 & 차원 도약 거울 셰이더
 */
const createWhiteSingularityMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = position;
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec3 dir = normalize(vLocalPos);
        float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
        float lattice = sin(dir.x * 20.0 + uTime * 1.4)
                      * sin(dir.y * 20.0 - uTime * 1.1)
                      * sin(dir.z * 20.0 + uTime * 1.2);
        float shimmer = 0.94 + 0.06 * lattice;
        vec3 iceRim = vec3(0.72, 0.95, 1.0);
        vec3 pureWhite = vec3(1.0, 1.0, 1.0);
        vec3 col = mix(iceRim, pureWhite, pow(ndotv, 0.35)) * shimmer * 1.32;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

const createDimensionalMirrorMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vLocalPos;
      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - 1.15) / (2.55 - 1.15), 0.0, 1.0);
        float ang = atan(vLocalPos.y, vLocalPos.x);
        float ripple = 0.5 + 0.5 * sin(r * 16.0 - uTime * 2.8 + sin(ang * 6.0) * 0.8);
        vec3 whiteCore = vec3(0.96, 0.99, 1.0);
        vec3 tealEdge = vec3(0.24, 0.88, 0.86);
        vec3 violetWave = vec3(0.64, 0.42, 0.98);
        vec3 prism = mix(tealEdge, violetWave, 0.5 + 0.5 * sin(ang * 3.0 + uTime));
        vec3 col = mix(whiteCore, prism, smoothstep(0.15, 0.95, t) * 0.65);
        float alpha = (1.0 - smoothstep(0.72, 1.0, t)) * (0.24 + ripple * 0.24);
        gl_FragColor = vec4(col * 1.2, alpha);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

/**
 * 1단계 개척선 단위 유닛 생성 (1단계 단독 & 2단계 다중 결속함에서 재사용)
 */
const buildStage1ShipUnit = (
  primaryHull: MeshStandardMaterial,
  darkFrame: MeshStandardMaterial,
  ceramicArmor: MeshStandardMaterial,
  flameMat: ShaderMaterial,
  hullEdge: LineBasicMaterial,
  cyanEdge: LineBasicMaterial,
): Group => {
  const unit = new Group();

  const addPart = (
    geo: BufferGeometry,
    mat: Material,
    pos: [number, number, number],
    rot: [number, number, number],
    edge: LineBasicMaterial,
  ): void => {
    const mesh = new Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    const lines = new LineSegments(new EdgesGeometry(geo, 22), edge);
    lines.position.copy(mesh.position);
    lines.rotation.copy(mesh.rotation);
    unit.add(mesh, lines);
  };

  addPart(
    new CylinderGeometry(0.42, 0.56, 2.7, 10, 1),
    primaryHull,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
    hullEdge,
  );
  addPart(
    new CylinderGeometry(0.24, 0.43, 0.62, 8, 1),
    ceramicArmor,
    [0, 0.03, 1.58],
    [Math.PI / 2, 0, 0],
    hullEdge,
  );
  addPart(
    new BoxGeometry(0.34, 0.13, 0.26),
    new MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      roughness: 0.22,
      flatShading: true,
    }),
    [0, 0.22, 1.44],
    [0.2, 0, 0],
    cyanEdge,
  );
  addPart(
    new CylinderGeometry(0.64, 0.6, 0.22, 10, 1),
    darkFrame,
    [0, 0, 1.05],
    [Math.PI / 2, 0, 0],
    hullEdge,
  );
  addPart(
    new CylinderGeometry(0.62, 0.68, 0.28, 10, 1),
    darkFrame,
    [0, 0, -1.16],
    [Math.PI / 2, 0, 0],
    hullEdge,
  );
  addPart(
    new BoxGeometry(1.72, 0.1, 0.24),
    darkFrame,
    [0, 0, 0.12],
    [0, 0, 0],
    hullEdge,
  );
  addPart(
    new CylinderGeometry(0.5, 0.54, 0.14, 14, 1),
    ceramicArmor,
    [0, 0.5, 0.12],
    [0, 0, 0],
    hullEdge,
  );
  addPart(
    new SphereGeometry(0.46, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new MeshStandardMaterial({
      color: 0x4fd1c5,
      emissive: 0x0d4f4b,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.62,
      flatShading: true,
      depthWrite: false,
      side: DoubleSide,
    }),
    [0, 0.57, 0.12],
    [0, 0, 0],
    cyanEdge,
  );
  addPart(
    new CylinderGeometry(0.22, 0.34, 0.52, 10, 1),
    darkFrame,
    [0, 0, -1.56],
    [Math.PI / 2, 0, 0],
    hullEdge,
  );
  const flame = new Mesh(
    new CylinderGeometry(0.22, 0.03, 1.4, 16, 1, true),
    flameMat,
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.set(0, 0, -2.5);
  unit.add(flame);

  return unit;
};

/**
 * 4단계 이상 커스텀 슬롯 위에 배치되는 6종 건물 3D 모델 빌더
 */
const buildCustomBuildingMesh = (
  kind: CustomHullModuleId,
  flameMat: ShaderMaterial,
): Group => {
  const g = new Group();

  const plinth = new Mesh(
    new CylinderGeometry(0.32, 0.36, 0.12, 6, 1),
    makeHullMaterial(0x3a4652, 0.68, 0.45),
  );
  plinth.position.y = 0.06;
  g.add(plinth);

  if (kind === 'biodome') {
    const lawn = new Mesh(
      new CylinderGeometry(0.27, 0.27, 0.05, 12, 1),
      makeHullMaterial(0x2f855a, 0.1, 0.85),
    );
    lawn.position.y = 0.14;
    const dome = new Mesh(
      new SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x065f46,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.72,
        flatShading: true,
      }),
    );
    dome.position.y = 0.14;
    g.add(lawn, dome);
    return g;
  }

  if (kind === 'thruster') {
    const housing = new Mesh(
      new BoxGeometry(0.42, 0.32, 0.36),
      makeHullMaterial(0x8899a6, 0.6, 0.4),
    );
    housing.position.y = 0.26;
    const nozzle = new Mesh(
      new CylinderGeometry(0.14, 0.2, 0.28, 8, 1),
      makeHullMaterial(0x28323c, 0.75, 0.35),
    );
    nozzle.position.y = 0.52;
    const jet = new Mesh(
      new CylinderGeometry(0.13, 0.02, 0.75, 12, 1, true),
      flameMat,
    );
    jet.position.y = 1.02;
    g.add(housing, nozzle, jet);
    return g;
  }

  if (kind === 'reactor') {
    const pylon = new Mesh(
      new CylinderGeometry(0.16, 0.22, 0.48, 8, 1),
      makeHullMaterial(0x475569, 0.65, 0.4),
    );
    pylon.position.y = 0.34;
    const torus = new Mesh(
      new TorusGeometry(0.24, 0.06, 6, 16),
      new MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 1.5,
        flatShading: true,
      }),
    );
    torus.rotation.x = Math.PI / 2;
    torus.position.y = 0.46;
    g.add(pylon, torus);
    return g;
  }

  if (kind === 'compute') {
    const tower = new Mesh(
      new BoxGeometry(0.32, 0.76, 0.32),
      makeHullMaterial(0x1e293b, 0.7, 0.32),
    );
    tower.position.y = 0.48;
    const coreStrip = new Mesh(
      new BoxGeometry(0.36, 0.56, 0.12),
      new MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x0284c7,
        emissiveIntensity: 1.6,
        flatShading: true,
      }),
    );
    coreStrip.position.y = 0.48;
    g.add(tower, coreStrip);
    return g;
  }

  if (kind === 'refinery') {
    for (const sx of [-0.14, 0.14]) {
      const tank = new Mesh(
        new CylinderGeometry(0.11, 0.11, 0.54, 8, 1),
        makeHullMaterial(0xd97706, 0.52, 0.46),
      );
      tank.position.set(sx, 0.38, 0);
      g.add(tank);
    }
    const bridge = new Mesh(
      new BoxGeometry(0.42, 0.1, 0.2),
      makeHullMaterial(0x94a3b8, 0.6, 0.4),
    );
    bridge.position.y = 0.58;
    g.add(bridge);
    return g;
  }

  // gravity pylon
  const base = new Mesh(
    new CylinderGeometry(0.12, 0.26, 0.38, 6, 1),
    makeHullMaterial(0x3b4252, 0.68, 0.38),
  );
  base.position.y = 0.28;
  const crystal = new Mesh(
    new OctahedronGeometry(0.19, 0),
    new MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7e22ce,
      emissiveIntensity: 1.7,
      flatShading: true,
    }),
  );
  crystal.position.y = 0.66;
  g.add(base, crystal);
  return g;
};

export class GridRenderer {
  readonly group = new Group();

  // 1~9단계 선체 그룹
  private readonly stage1Solo = new Group();
  private readonly stage2Fleet = new Group();
  private readonly stage3Grid = new Group();
  private readonly stage4HexColumn = new Group();
  private readonly stage5BracketSun = new Group();
  private readonly stage6RingBiodomes = new Group();
  private readonly stage7Planet = new Group();
  private readonly stage8MultiPlanet = new Group();
  private readonly stage9TranscendentGate = new Group();

  // 애니메이션 전용 서브 그룹
  private readonly stage6BiodomeOrbit = new Group();
  private readonly stage8PlanetOrbit = new Group();
  private readonly stage9OuterTesseract = new Group();
  private readonly stage9InnerTesseract = new Group();
  private readonly stage9GateRing = new Group();

  // 커스텀 슬롯(4~9단계) 인터랙션 & 건물 부착 그룹
  private readonly customSlotsLayer = new Group();
  private readonly slotPadMeshes: Mesh[] = [];
  private readonly slotPadMaterials: MeshStandardMaterial[] = [];
  private readonly slotBuildingContainers: Group[] = [];
  private readonly slotModuleCache: Array<CustomHullModuleId | null> = Array(MAX_CUSTOM_SLOTS).fill(null);

  private readonly flameMaterial: ShaderMaterial;
  private readonly sunCoreMaterial: ShaderMaterial;
  private readonly whiteSingularityMaterial: ShaderMaterial;
  private readonly portalMirrorMaterial: ShaderMaterial;
  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();

  private hullStage = 1;
  private selectedSlotIndex = 0;
  private disposed = false;

  constructor(scene: Scene) {
    const primaryHull = makeHullMaterial(0x8899a6, 0.56, 0.42);
    const darkFrame = makeHullMaterial(0x3a4652, 0.68, 0.48);
    const ceramicArmor = makeHullMaterial(0xcbd2c9, 0.35, 0.5);
    const goldTrim = makeHullMaterial(0xd4a44c, 0.78, 0.34);

    const hullEdge = new LineBasicMaterial({
      color: 0xb6d2de,
      transparent: true,
      opacity: 0.48,
    });
    const cyanEdge = new LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.68,
    });
    const amberEdge = new LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.68,
    });
    const violetEdge = new LineBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.65,
    });

    this.flameMaterial = createFlameShaderMaterial();
    this.sunCoreMaterial = createSunCoreMaterial();
    this.whiteSingularityMaterial = createWhiteSingularityMaterial();
    this.portalMirrorMaterial = createDimensionalMirrorMaterial();

    // =========================================================================
    // [1단계] 기초 개척선 (1단계 우주선 단함)
    // =========================================================================
    const soloShip = buildStage1ShipUnit(
      primaryHull,
      darkFrame,
      ceramicArmor,
      this.flameMaterial,
      hullEdge,
      cyanEdge,
    );
    this.stage1Solo.add(soloShip);

    // =========================================================================
    // [2단계] 다중 결속 함대선 (1단계 우주선 5대 십자 결속)
    // =========================================================================
    const fleetOffsets: readonly [number, number, number, number][] = [
      [0, 0, 0.25, 1.0],
      [-1.55, 0, -0.15, 0.84],
      [1.55, 0, -0.15, 0.84],
      [0, 1.28, -0.25, 0.82],
      [0, -1.28, -0.25, 0.82],
    ];
    for (const [fx, fy, fz, fScale] of fleetOffsets) {
      const subShip = buildStage1ShipUnit(
        primaryHull,
        darkFrame,
        ceramicArmor,
        this.flameMaterial,
        hullEdge,
        cyanEdge,
      );
      subShip.position.set(fx, fy, fz);
      subShip.scale.setScalar(fScale);
      this.stage2Fleet.add(subShip);
    }
    this.addOutlinedPart(
      this.stage2Fleet,
      new BoxGeometry(3.35, 0.22, 0.36),
      goldTrim,
      [0, 0, 0.1],
      [0, 0, 0],
      amberEdge,
    );
    this.addOutlinedPart(
      this.stage2Fleet,
      new BoxGeometry(0.22, 2.75, 0.36),
      goldTrim,
      [0, 0, 0.1],
      [0, 0, 0],
      amberEdge,
    );

    // =========================================================================
    // [3단계] 3D 격자 매트릭스 (3x3x3 스페이스 프레임 격자)
    // =========================================================================
    const gridSpan = 2.7;
    const gridHalf = gridSpan / 2;
    const steps = [-gridHalf, 0, gridHalf];

    for (const a of steps) {
      for (const b of steps) {
        const beamX = new Mesh(new BoxGeometry(gridSpan + 0.16, 0.08, 0.08), primaryHull);
        beamX.position.set(0, a, b);
        const beamY = new Mesh(new BoxGeometry(0.08, gridSpan + 0.16, 0.08), primaryHull);
        beamY.position.set(a, 0, b);
        const beamZ = new Mesh(new BoxGeometry(0.08, 0.08, gridSpan + 0.16), primaryHull);
        beamZ.position.set(a, b, 0);
        this.stage3Grid.add(beamX, beamY, beamZ);
      }
    }
    for (const x of steps) {
      for (const y of steps) {
        for (const z of steps) {
          const joint = new Mesh(new BoxGeometry(0.22, 0.22, 0.22), goldTrim);
          joint.position.set(x, y, z);
          this.stage3Grid.add(joint);
        }
      }
    }
    const outerGridCage = new LineSegments(
      new EdgesGeometry(new BoxGeometry(gridSpan + 0.2, gridSpan + 0.2, gridSpan + 0.2)),
      cyanEdge,
    );
    this.stage3Grid.add(outerGridCage);

    const cellCoords: readonly [number, number, number, number][] = [
      [0, 0, 0, 0x38bdf8],
      [-0.68, 0.68, 0.68, 0x4fd1c5],
      [0.68, 0.68, 0.68, 0xb58d52],
      [-0.68, -0.68, 0.68, 0x3b4d5e],
      [0.68, -0.68, 0.68, 0x4fd1c5],
      [-0.68, 0.68, -0.68, 0xb58d52],
      [0.68, 0.68, -0.68, 0x3b4d5e],
      [-0.68, -0.68, -0.68, 0x4fd1c5],
      [0.68, -0.68, -0.68, 0xb58d52],
    ];
    for (const [cx, cy, cz, col] of cellCoords) {
      this.addOutlinedPart(
        this.stage3Grid,
        new BoxGeometry(0.76, 0.76, 0.76),
        makeHullMaterial(col, 0.45, 0.42),
        [cx, cy, cz],
        [0, 0, 0],
        hullEdge,
      );
    }
    const gridFlame = new Mesh(
      new CylinderGeometry(0.42, 0.08, 1.85, 16, 1, true),
      this.flameMaterial,
    );
    gridFlame.rotation.x = Math.PI / 2;
    gridFlame.position.set(0, 0, -2.45);
    this.stage3Grid.add(gridFlame);

    // =========================================================================
    // [4단계] 육각 기둥 모듈 선체 (기본 바이오돔 + 3연장 엔진 + 12커스텀 슬롯)
    // =========================================================================
    this.addOutlinedPart(
      this.stage4HexColumn,
      new CylinderGeometry(1.18, 1.18, 2.8, 6, 1),
      primaryHull,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
      cyanEdge,
    );
    this.addOutlinedPart(
      this.stage4HexColumn,
      new CylinderGeometry(0.72, 1.18, 0.68, 6, 1),
      ceramicArmor,
      [0, 0, 1.74],
      [Math.PI / 2, 0, 0],
      hullEdge,
    );
    this.addOutlinedPart(
      this.stage4HexColumn,
      new SphereGeometry(0.64, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new MeshStandardMaterial({
        color: 0x4fd1c5,
        emissive: 0x0d4f4b,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.68,
        flatShading: true,
      }),
      [0, 0, 2.02],
      [Math.PI / 2, 0, 0],
      cyanEdge,
    );
    for (let e = 0; e < 3; e += 1) {
      const ea = (e * Math.PI * 2) / 3;
      const ex = Math.cos(ea) * 0.48;
      const ey = Math.sin(ea) * 0.48;
      this.addOutlinedPart(
        this.stage4HexColumn,
        new CylinderGeometry(0.24, 0.34, 0.56, 8, 1),
        darkFrame,
        [ex, ey, -1.62],
        [Math.PI / 2, 0, 0],
        hullEdge,
      );
      const hexFlame = new Mesh(
        new CylinderGeometry(0.24, 0.04, 1.5, 14, 1, true),
        this.flameMaterial,
      );
      hexFlame.rotation.x = Math.PI / 2;
      hexFlame.position.set(ex, ey, -2.6);
      this.stage4HexColumn.add(hexFlame);
    }

    // =========================================================================
    // [5단계] 인공태양 + <o> 빈 공간 감싸는 외곽 쉘 (16커스텀 슬롯)
    // =========================================================================
    const sun5 = new Mesh(new SphereGeometry(0.82, 24, 18), this.sunCoreMaterial);
    const corona5 = new Mesh(
      new SphereGeometry(1.38, 20, 16),
      createCoronaMaterial([1.0, 0.65, 0.18]),
    );
    this.stage5BracketSun.add(sun5, corona5);

    for (const side of [-1, 1]) {
      for (const armSign of [-1, 1]) {
        const arm = new Mesh(new BoxGeometry(2.15, 0.44, 1.35), ceramicArmor);
        arm.position.set(side * 2.45, armSign * 0.76, 0);
        arm.rotation.z = side * armSign * -0.62;
        const armEdges = new LineSegments(new EdgesGeometry(arm.geometry), amberEdge);
        armEdges.position.copy(arm.position);
        armEdges.rotation.copy(arm.rotation);

        const collector = new Mesh(
          new BoxGeometry(1.85, 0.08, 1.15),
          new MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0369a1,
            emissiveIntensity: 0.9,
            flatShading: true,
          }),
        );
        collector.position.set(side * 2.26, armSign * 0.62, 0);
        collector.rotation.z = arm.rotation.z;

        this.stage5BracketSun.add(arm, armEdges, collector);
      }
      this.addOutlinedPart(
        this.stage5BracketSun,
        new CylinderGeometry(0.45, 0.45, 1.5, 6, 1),
        goldTrim,
        [side * 3.35, 0, 0],
        [Math.PI / 2, 0, 0],
        amberEdge,
      );
    }

    // =========================================================================
    // [6단계] 인공태양 + 주변 다중 바이오돔 + 외곽 링 건물군 (20커스텀 슬롯)
    // =========================================================================
    const sun6 = new Mesh(new SphereGeometry(0.95, 24, 18), this.sunCoreMaterial);
    const corona6 = new Mesh(
      new SphereGeometry(1.56, 20, 16),
      createCoronaMaterial([1.0, 0.7, 0.24]),
    );
    this.stage6RingBiodomes.add(sun6, corona6);

    const innerDomeCount = 6;
    const innerDomeRadius = 2.15;
    for (let i = 0; i < innerDomeCount; i += 1) {
      const a = (i / innerDomeCount) * Math.PI * 2;
      const dx = Math.cos(a) * innerDomeRadius;
      const dz = Math.sin(a) * innerDomeRadius;
      const domeGroup = new Group();
      domeGroup.position.set(dx, 0, dz);

      const baseDisk = new Mesh(
        new CylinderGeometry(0.44, 0.48, 0.14, 12, 1),
        ceramicArmor,
      );
      const greenBed = new Mesh(
        new CylinderGeometry(0.38, 0.38, 0.05, 12, 1),
        makeHullMaterial(0x2f855a, 0.1, 0.85),
      );
      greenBed.position.y = 0.08;
      const glass = new Mesh(
        new SphereGeometry(0.4, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        new MeshStandardMaterial({
          color: 0x34d399,
          emissive: 0x065f46,
          emissiveIntensity: 0.95,
          transparent: true,
          opacity: 0.68,
          flatShading: true,
        }),
      );
      glass.position.y = 0.08;
      domeGroup.add(baseDisk, greenBed, glass);
      this.stage6BiodomeOrbit.add(domeGroup);
    }
    this.stage6RingBiodomes.add(this.stage6BiodomeOrbit);

    const ringDeck = new Mesh(
      new RingGeometry(3.15, 4.15, 24, 1),
      primaryHull,
    );
    ringDeck.rotation.x = -Math.PI / 2;
    const ringOuterRail = new Mesh(
      new TorusGeometry(4.15, 0.08, 6, 24),
      goldTrim,
    );
    ringOuterRail.rotation.x = Math.PI / 2;
    const ringInnerRail = new Mesh(
      new TorusGeometry(3.15, 0.06, 6, 24),
      darkFrame,
    );
    ringInnerRail.rotation.x = Math.PI / 2;
    this.stage6RingBiodomes.add(ringDeck, ringOuterRail, ringInnerRail);

    // =========================================================================
    // [7단계] 인공 행성 (24커스텀 슬롯)
    // =========================================================================
    const planetCrust = new Mesh(
      new IcosahedronGeometry(2.45, 2),
      new MeshStandardMaterial({
        color: 0x2f6b5c,
        emissive: 0x0b2622,
        emissiveIntensity: 0.45,
        metalness: 0.18,
        roughness: 0.72,
        flatShading: true,
      }),
    );
    const planetGrid = new LineSegments(
      new EdgesGeometry(new IcosahedronGeometry(2.47, 2), 18),
      new LineBasicMaterial({
        color: 0x5ec4b6,
        transparent: true,
        opacity: 0.34,
      }),
    );
    const planetAtmos = new Mesh(
      new SphereGeometry(2.74, 26, 18),
      createCoronaMaterial([0.42, 0.82, 0.94]),
    );
    const planetEqRing = new Mesh(
      new RingGeometry(3.15, 3.55, 24, 1),
      darkFrame,
    );
    planetEqRing.rotation.x = -Math.PI / 2;
    this.stage7Planet.add(planetCrust, planetGrid, planetAtmos, planetEqRing);

    // =========================================================================
    // [8단계] 다중 행성 공전계 (비슷한 규모의 행성 4기 공전 + 28커스텀 슬롯)
    // =========================================================================
    const barycenterCore = new Mesh(
      new OctahedronGeometry(0.32, 0),
      new MeshBasicMaterial({ color: 0x67e8f9 }),
    );
    const orbitTrack = new Mesh(
      new TorusGeometry(3.35, 0.03, 6, 48),
      goldTrim,
    );
    orbitTrack.rotation.x = Math.PI / 2;
    this.stage8MultiPlanet.add(barycenterCore, orbitTrack);

    const coOrbitPlanets: readonly { angle: number; radius: number; color: number; atmos: [number, number, number] }[] = [
      { angle: 0, radius: 1.32, color: 0x2f6b5c, atmos: [0.38, 0.85, 0.78] },
      { angle: Math.PI * 0.5, radius: 1.24, color: 0x3b6ea5, atmos: [0.45, 0.76, 1.0] },
      { angle: Math.PI, radius: 1.28, color: 0x8c5a3c, atmos: [0.95, 0.68, 0.42] },
      { angle: Math.PI * 1.5, radius: 1.18, color: 0x56528c, atmos: [0.72, 0.62, 0.98] },
    ];
    for (const p of coOrbitPlanets) {
      const px = Math.cos(p.angle) * 3.35;
      const pz = Math.sin(p.angle) * 3.35;
      const pGroup = new Group();
      pGroup.position.set(px, 0, pz);

      const body = new Mesh(
        new IcosahedronGeometry(p.radius, 2),
        makeHullMaterial(p.color, 0.22, 0.68),
      );
      const wire = new LineSegments(
        new EdgesGeometry(new IcosahedronGeometry(p.radius * 1.01, 2), 20),
        cyanEdge,
      );
      const atm = new Mesh(
        new SphereGeometry(p.radius * 1.14, 18, 14),
        createCoronaMaterial(p.atmos),
      );
      const tether = new Mesh(
        new CylinderGeometry(0.03, 0.03, 3.35, 6, 1),
        goldTrim,
      );
      tether.rotation.z = Math.PI / 2;
      tether.rotation.y = -p.angle;
      tether.position.set(-px * 0.5, 0, -pz * 0.5);

      pGroup.add(body, wire, atm, tether);
      this.stage8PlanetOrbit.add(pGroup);
    }
    this.stage8MultiPlanet.add(this.stage8PlanetOrbit);

    // =========================================================================
    // [9단계] 초월 테서랙트: 백색 차원문 성계 (3개 컨셉 통합 최종형)
    // 1) 중앙 순백 특이점 코어(역전 스타른) + 2중 역회전 4D 테서랙트 기관
    // 2) 수직 12각형 초월 차원 도약 게이트 링 & 백색 차원 거울 개구면
    // 3) 정팔면체 6개 꼭짓점에 공전 없이 공중 정지 고정된 다중 행성 성좌
    // 4) 외곽 32슬롯 십이각형 메가스트럭처 링 데크
    // =========================================================================
    // 1. 중앙 순백 특이점 코어 + 헤일로
    const whiteCore = new Mesh(
      new SphereGeometry(0.95, 32, 24),
      this.whiteSingularityMaterial,
    );
    const whiteHalo = new Mesh(
      new SphereGeometry(1.52, 24, 18),
      createCoronaMaterial([0.82, 0.96, 1.0]),
    );

    // 4D 테서랙트(이중 초입방체 와이어프레임 기관)
    const outerCubeEdges = new LineSegments(
      new EdgesGeometry(new BoxGeometry(2.15, 2.15, 2.15)),
      amberEdge,
    );
    this.stage9OuterTesseract.add(outerCubeEdges);

    const innerCubeEdges = new LineSegments(
      new EdgesGeometry(new BoxGeometry(1.42, 1.42, 1.42)),
      cyanEdge,
    );
    this.stage9InnerTesseract.add(innerCubeEdges);

    // 2. 수직 12각형 초월 차원 도약 게이트 링 + 내부 백색 차원 거울
    const gateFrame = new Mesh(
      new TorusGeometry(2.58, 0.11, 6, 12),
      ceramicArmor,
    );
    const gateGoldTrim = new Mesh(
      new TorusGeometry(2.74, 0.045, 6, 12),
      goldTrim,
    );
    const portalMirror = new Mesh(
      new RingGeometry(1.15, 2.55, 12, 2),
      this.portalMirrorMaterial,
    );
    this.stage9GateRing.add(gateFrame, gateGoldTrim, portalMirror);
    // 수직으로 세우되 카메라 시선에서 입체적으로 보이도록 살짝 사선 배치
    this.stage9GateRing.rotation.y = 0.36;

    // 3. 비케플러 상수 고정 성좌: 정팔면체 6개 꼭짓점에 공중 정지한 행성군
    const octaRadius = 3.72;
    const octaVertices: readonly {
      pos: [number, number, number];
      r: number;
      color: number;
      atmos: [number, number, number];
    }[] = [
      { pos: [octaRadius, 0, 0], r: 0.72, color: 0x2f6b5c, atmos: [0.38, 0.88, 0.82] },
      { pos: [-octaRadius, 0, 0], r: 0.72, color: 0x3b6ea5, atmos: [0.45, 0.78, 1.0] },
      { pos: [0, 0, octaRadius], r: 0.68, color: 0x8c5a3c, atmos: [0.96, 0.72, 0.45] },
      { pos: [0, 0, -octaRadius], r: 0.68, color: 0x56528c, atmos: [0.76, 0.64, 0.98] },
      { pos: [0, octaRadius * 0.82, 0], r: 0.62, color: 0x3f826d, atmos: [0.55, 0.94, 0.86] },
      { pos: [0, -octaRadius * 0.82, 0], r: 0.62, color: 0x4c6896, atmos: [0.62, 0.84, 1.0] },
    ];

    // 정팔면체 꼭짓점 간 황금 상수 고정 격자 프레임
    const octaLattice = new LineSegments(
      new EdgesGeometry(new OctahedronGeometry(octaRadius, 0)),
      amberEdge,
    );
    octaLattice.scale.set(1, 0.82, 1);
    this.stage9TranscendentGate.add(octaLattice);

    for (const v of octaVertices) {
      const pMesh = new Mesh(
        new IcosahedronGeometry(v.r, 2),
        makeHullMaterial(v.color, 0.25, 0.62),
      );
      pMesh.position.set(...v.pos);

      const pAtm = new Mesh(
        new SphereGeometry(v.r * 1.15, 16, 12),
        createCoronaMaterial(v.atmos),
      );
      pAtm.position.copy(pMesh.position);

      // 중앙 백색 특이점 코어와 행성을 잇는 다린 위상 고정 빔
      const dist = Math.hypot(...v.pos);
      const beam = new Mesh(
        new CylinderGeometry(0.025, 0.025, dist, 6, 1),
        new MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.55,
        }),
      );
      beam.position.set(v.pos[0] * 0.5, v.pos[1] * 0.5, v.pos[2] * 0.5);
      beam.quaternion.setFromUnitVectors(
        new Vector3(0, 1, 0),
        new Vector3(...v.pos).normalize(),
      );

      this.stage9TranscendentGate.add(pMesh, pAtm, beam);
    }

    // 4. 외곽 32슬롯 십이각형 메가스트럭처 링 데크
    const outerDeck9 = new Mesh(
      new RingGeometry(4.85, 5.85, 12, 1),
      darkFrame,
    );
    outerDeck9.rotation.x = -Math.PI / 2;
    const outerRim9 = new Mesh(
      new TorusGeometry(5.85, 0.08, 6, 12),
      goldTrim,
    );
    outerRim9.rotation.x = Math.PI / 2;
    const innerRim9 = new Mesh(
      new TorusGeometry(4.85, 0.06, 6, 12),
      violetEdge,
    );
    innerRim9.rotation.x = Math.PI / 2;

    this.stage9TranscendentGate.add(
      whiteCore,
      whiteHalo,
      this.stage9OuterTesseract,
      this.stage9InnerTesseract,
      this.stage9GateRing,
      outerDeck9,
      outerRim9,
      innerRim9,
    );

    // =========================================================================
    // 4~9단계 커스텀 슬롯 패드 32기 초기화
    // =========================================================================
    const padGeo = new CylinderGeometry(0.36, 0.4, 0.08, 6, 1);
    for (let i = 0; i < MAX_CUSTOM_SLOTS; i += 1) {
      const mat = new MeshStandardMaterial({
        color: 0x16222d,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        flatShading: true,
      });
      const pad = new Mesh(padGeo, mat);
      pad.userData.customSlotIndex = i;

      const bContainer = new Group();
      pad.add(bContainer);

      this.slotPadMeshes.push(pad);
      this.slotPadMaterials.push(mat);
      this.slotBuildingContainers.push(bContainer);
      this.customSlotsLayer.add(pad);
    }

    this.group.add(
      this.stage1Solo,
      this.stage2Fleet,
      this.stage3Grid,
      this.stage4HexColumn,
      this.stage5BracketSun,
      this.stage6RingBiodomes,
      this.stage7Planet,
      this.stage8MultiPlanet,
      this.stage9TranscendentGate,
      this.customSlotsLayer,
    );

    this.setHullStage(1);
    scene.add(this.group);
  }

  private addOutlinedPart(
    targetGroup: Group,
    geometry: BufferGeometry,
    material: Material,
    position: [number, number, number],
    rotation: [number, number, number],
    edgeMaterial: LineBasicMaterial,
  ): void {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);

    const edges = new LineSegments(new EdgesGeometry(geometry, 22), edgeMaterial);
    edges.position.copy(mesh.position);
    edges.rotation.copy(mesh.rotation);

    targetGroup.add(mesh, edges);
  }

  private computeSlotAnchors(stage: number): SlotAnchor[] {
    const anchors: SlotAnchor[] = [];

    if (stage === 4) {
      const hexApothem = 1.04;
      for (const z of [0.68, -0.58]) {
        for (let face = 0; face < 6; face += 1) {
          const ang = (face * Math.PI) / 3 + Math.PI / 6;
          const nx = Math.cos(ang);
          const ny = Math.sin(ang);
          anchors.push({
            pos: new Vector3(nx * hexApothem, ny * hexApothem, z),
            normal: new Vector3(nx, ny, 0),
          });
        }
      }
      return anchors;
    }

    if (stage === 5) {
      for (const side of [-1, 1]) {
        for (const armSign of [-1, 1]) {
          for (let k = 0; k < 4; k += 1) {
            const t = (k + 0.5) / 4;
            const x = side * (3.25 - t * 1.55);
            const y = armSign * (0.28 + t * 1.18);
            const z = k % 2 === 0 ? 0.36 : -0.36;
            anchors.push({
              pos: new Vector3(x, y, z),
              normal: new Vector3(side * 0.78, armSign * 0.62, 0).normalize(),
            });
          }
        }
      }
      return anchors;
    }

    if (stage === 6) {
      const r = 3.65;
      for (let i = 0; i < 20; i += 1) {
        const a = (i / 20) * Math.PI * 2;
        anchors.push({
          pos: new Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r),
          normal: new Vector3(0, 1, 0),
        });
      }
      return anchors;
    }

    if (stage === 7) {
      const r = 3.35;
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * Math.PI * 2;
        anchors.push({
          pos: new Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r),
          normal: new Vector3(0, 1, 0),
        });
      }
      return anchors;
    }

    if (stage === 8) {
      const r = 4.95;
      for (let i = 0; i < 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        anchors.push({
          pos: new Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r),
          normal: new Vector3(0, 1, 0),
        });
      }
      return anchors;
    }

    if (stage === 9) {
      // 초월 테서랙트 백색 차원문 성계 외곽 링 데크 위 32슬롯
      const r = 5.35;
      for (let i = 0; i < 32; i += 1) {
        const a = (i / 32) * Math.PI * 2;
        anchors.push({
          pos: new Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r),
          normal: new Vector3(0, 1, 0),
        });
      }
      return anchors;
    }

    return anchors;
  }

  setHullStage(stage: number): void {
    if (this.disposed) return;
    const clamped = Number.isFinite(stage)
      ? Math.max(1, Math.min(9, Math.floor(stage)))
      : 1;
    this.hullStage = clamped;

    this.stage1Solo.visible = clamped === 1;
    this.stage2Fleet.visible = clamped === 2;
    this.stage3Grid.visible = clamped === 3;
    this.stage4HexColumn.visible = clamped === 4;
    this.stage5BracketSun.visible = clamped === 5;
    this.stage6RingBiodomes.visible = clamped === 6;
    this.stage7Planet.visible = clamped === 7;
    this.stage8MultiPlanet.visible = clamped === 8;
    this.stage9TranscendentGate.visible = clamped === 9;

    const anchors = this.computeSlotAnchors(clamped);
    this.customSlotsLayer.visible = anchors.length > 0;
    const up = new Vector3(0, 1, 0);

    for (let i = 0; i < MAX_CUSTOM_SLOTS; i += 1) {
      const pad = this.slotPadMeshes[i];
      if (i >= anchors.length) {
        pad.visible = false;
        continue;
      }
      pad.visible = true;
      pad.position.copy(anchors[i].pos);
      pad.quaternion.setFromUnitVectors(up, anchors[i].normal);
    }

    if (this.selectedSlotIndex >= anchors.length) {
      this.selectedSlotIndex = 0;
    }
    this.refreshSlotHighlights();
  }

  setCustomSlots(slots: Partial<Record<number, CustomHullModuleId>>): void {
    if (this.disposed) return;
    for (let i = 0; i < MAX_CUSTOM_SLOTS; i += 1) {
      const nextMod = slots[i] ?? null;
      if (this.slotModuleCache[i] === nextMod) continue;
      this.slotModuleCache[i] = nextMod;

      const container = this.slotBuildingContainers[i];
      while (container.children.length > 0) {
        container.remove(container.children[0]);
      }

      if (nextMod !== null) {
        container.add(buildCustomBuildingMesh(nextMod, this.flameMaterial));
      }
    }
    this.refreshSlotHighlights();
  }

  setSelectedSlot(slotIndex: number): void {
    this.selectedSlotIndex = Math.max(0, Math.min(MAX_CUSTOM_SLOTS - 1, slotIndex));
    this.refreshSlotHighlights();
  }

  private refreshSlotHighlights(): void {
    for (let i = 0; i < MAX_CUSTOM_SLOTS; i += 1) {
      const mat = this.slotPadMaterials[i];
      const isSelected = i === this.selectedSlotIndex;
      const hasBuilding = this.slotModuleCache[i] !== null;

      if (isSelected) {
        mat.color.setHex(0x3b2a10);
        mat.emissive.setHex(0xfbbf24);
        mat.emissiveIntensity = 1.4;
      } else if (hasBuilding) {
        mat.color.setHex(0x132a24);
        mat.emissive.setHex(0x34d399);
        mat.emissiveIntensity = 0.75;
      } else {
        mat.color.setHex(0x16222d);
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 0.5;
      }
    }
  }

  pickSlotAtNdc(ndcX: number, ndcY: number, camera: Camera): number | null {
    if (!this.customSlotsLayer.visible || this.disposed) return null;
    this.pointerNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const visiblePads = this.slotPadMeshes.filter((p) => p.visible);
    const hits = this.raycaster.intersectObjects(visiblePads, true);
    if (hits.length === 0) return null;

    let obj: Object3D | null = hits[0].object;
    while (obj) {
      if (typeof obj.userData.customSlotIndex === 'number') {
        return obj.userData.customSlotIndex;
      }
      obj = obj.parent;
    }
    return null;
  }

  setModuleCount(_count: number): void {
    // 선체 단계별 진화 및 커스텀 슬롯 시스템으로 통합됨
  }

  update(timeSeconds: number): void {
    if (this.disposed) return;

    this.flameMaterial.uniforms.uTime.value = timeSeconds;
    this.sunCoreMaterial.uniforms.uTime.value = timeSeconds;
    this.whiteSingularityMaterial.uniforms.uTime.value = timeSeconds;
    this.portalMirrorMaterial.uniforms.uTime.value = timeSeconds;

    if (this.hullStage === 6) {
      this.stage6BiodomeOrbit.rotation.y = timeSeconds * 0.25;
    } else if (this.hullStage === 7) {
      this.stage7Planet.rotation.y = timeSeconds * 0.08;
    } else if (this.hullStage === 8) {
      this.stage8PlanetOrbit.rotation.y = timeSeconds * 0.28;
    } else if (this.hullStage === 9) {
      // 비케플러 성좌: 외곽 6행성은 상수 고정 정지 상태, 중앙 4D 테서랙트 기관만 역회전
      this.stage9OuterTesseract.rotation.set(
        timeSeconds * 0.22,
        timeSeconds * 0.31,
        timeSeconds * 0.14,
      );
      this.stage9InnerTesseract.rotation.set(
        -timeSeconds * 0.38,
        -timeSeconds * 0.27,
        timeSeconds * 0.42,
      );
    }

    this.group.position.y = Math.sin(timeSeconds * 0.85) * 0.04;
    this.group.rotation.z =
      this.hullStage <= 4 ? Math.sin(timeSeconds * 0.5) * 0.02 : 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();

    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    this.group.traverse((object) => {
      if (object instanceof Mesh || object instanceof LineSegments) {
        geometries.add(object.geometry);
        const objectMaterials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        objectMaterials.forEach((material) => materials.add(material));
      }
    });

    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    this.group.clear();
  }
}