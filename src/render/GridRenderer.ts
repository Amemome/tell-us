import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  type Material,
  type Scene,
} from 'three';

type ModuleKind = 'compute' | 'biodome' | 'cargo';

type GridSlot = {
  pos: readonly [number, number, number];
  rot: readonly [number, number, number];
  kind: ModuleKind;
};

// 중앙 코어를 중심으로 안쪽 트러스에서 바깥쪽 입체 블록으로 확장되는 24개 증축 슬롯
const GRID_SLOTS: readonly GridSlot[] = [
  // 1층 측면 코어 부착 슬롯 (초기 증축 구역)
  { pos: [-1.18, 0.0, 0.38], rot: [0, 0, 0], kind: 'cargo' },
  { pos: [1.18, 0.0, 0.38], rot: [0, 0, 0], kind: 'compute' },
  { pos: [-1.18, 0.0, -0.52], rot: [0, 0.06, 0], kind: 'compute' },
  { pos: [1.18, 0.0, -0.52], rot: [0, -0.06, 0], kind: 'cargo' },
  { pos: [0.0, -1.06, 0.35], rot: [0, 0, 0], kind: 'cargo' },
  { pos: [0.0, -1.06, -0.55], rot: [0, 0, 0], kind: 'compute' },

  // 2층 상·하부 대각 확장 슬롯
  { pos: [-1.18, 0.88, -0.58], rot: [0, 0, 0.05], kind: 'biodome' },
  { pos: [1.18, 0.88, -0.58], rot: [0, 0, -0.05], kind: 'biodome' },
  { pos: [-1.18, -0.88, 0.38], rot: [0, 0.04, 0], kind: 'compute' },
  { pos: [1.18, -0.88, 0.38], rot: [0, -0.04, 0], kind: 'cargo' },
  { pos: [-1.18, -0.88, -0.52], rot: [0, 0, 0], kind: 'cargo' },
  { pos: [1.18, -0.88, -0.52], rot: [0, 0, 0], kind: 'compute' },

  // 3층 외곽 구룡성채형 복합 증축 슬롯
  { pos: [-1.96, 0.0, 0.25], rot: [0, 0.08, 0], kind: 'compute' },
  { pos: [1.96, 0.0, 0.25], rot: [0, -0.08, 0], kind: 'cargo' },
  { pos: [-1.96, 0.78, -0.45], rot: [0, 0, 0], kind: 'cargo' },
  { pos: [1.96, 0.78, -0.45], rot: [0, 0, 0], kind: 'compute' },
  { pos: [-1.96, -0.78, -0.35], rot: [0, 0, 0], kind: 'biodome' },
  { pos: [1.96, -0.78, -0.35], rot: [0, 0, 0], kind: 'biodome' },

  // 4층 전·후방 외곽 블록
  { pos: [-1.18, 0.88, 0.82], rot: [0, -0.05, 0], kind: 'compute' },
  { pos: [1.18, 0.88, 0.82], rot: [0, 0.05, 0], kind: 'cargo' },
  { pos: [-1.18, -0.88, -1.28], rot: [0, 0, 0], kind: 'compute' },
  { pos: [1.18, -0.88, -1.28], rot: [0, 0, 0], kind: 'cargo' },
  { pos: [0.0, 1.48, -0.68], rot: [0, 0, 0], kind: 'biodome' },
  { pos: [0.0, -1.68, -0.15], rot: [0, 0, 0], kind: 'cargo' },
];

const UPCOMING_GUIDE_COUNT = 4;

const makeHullMaterial = (
  color: number,
  metalness = 0.55,
  roughness = 0.48,
): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color,
    metalness,
    roughness,
    flatShading: true,
  });

export class GridRenderer {
  readonly group = new Group();
  private readonly gravityRing = new Group();
  private readonly flameMaterial: ShaderMaterial;
  private readonly computeMesh: InstancedMesh;
  private readonly biodomeMesh: InstancedMesh;
  private readonly cargoMesh: InstancedMesh;
  private readonly guideSegments: LineSegments;
  private readonly slotWireVertices: Float32Array;
  private readonly guidePositions: Float32Array;
  private readonly verticesPerSlot: number;
  private disposed = false;

  constructor(scene: Scene) {
    const primaryHull = makeHullMaterial(0x7c8b96, 0.58, 0.44);
    const darkFrame = makeHullMaterial(0x3a434c, 0.68, 0.52);
    const ceramicArmor = makeHullMaterial(0xc4c9be, 0.35, 0.55);
    const goldTrim = makeHullMaterial(0xc79c52, 0.75, 0.36);

    const hullEdge = new LineBasicMaterial({
      color: 0xa9c4cf,
      transparent: true,
      opacity: 0.42,
    });
    const cyanEdge = new LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.58,
    });

    // 1. 중앙 척추 코어 및 다단 선체
    this.addOutlinedPart(
      new CylinderGeometry(0.46, 0.62, 2.95, 12, 1),
      primaryHull,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
      hullEdge,
    );

    // 전방 장갑 함수 및 브릿지 관측창
    this.addOutlinedPart(
      new CylinderGeometry(0.28, 0.48, 0.65, 10, 1),
      ceramicArmor,
      [0, 0.04, 1.72],
      [Math.PI / 2, 0, 0],
      hullEdge,
    );
    this.addOutlinedPart(
      new BoxGeometry(0.36, 0.14, 0.28),
      new MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.4,
        roughness: 0.25,
        flatShading: true,
      }),
      [0, 0.24, 1.56],
      [0.2, 0, 0],
      cyanEdge,
    );

    // 전·후방 외골격 링 격벽
    this.addOutlinedPart(
      new CylinderGeometry(0.7, 0.66, 0.24, 12, 1),
      darkFrame,
      [0, 0, 1.18],
      [Math.PI / 2, 0, 0],
      hullEdge,
    );
    this.addOutlinedPart(
      new CylinderGeometry(0.68, 0.74, 0.32, 12, 1),
      darkFrame,
      [0, 0, -1.28],
      [Math.PI / 2, 0, 0],
      hullEdge,
    );

    // 좌우 트러스 윙 마운트 (3D 그리드 모듈 지지 골조)
    for (const side of [-1, 1]) {
      this.addOutlinedPart(
        new BoxGeometry(1.45, 0.12, 0.26),
        darkFrame,
        [side * 0.85, 0, 0.38],
        [0, 0, 0],
        hullEdge,
      );
      this.addOutlinedPart(
        new BoxGeometry(1.45, 0.12, 0.26),
        darkFrame,
        [side * 0.85, 0, -0.52],
        [0, 0, 0],
        hullEdge,
      );
    }

    // 2. 상단 메인 폐쇄순환 바이오돔 (원형 기단 + 내부 녹지 + 반투명 유리 돔)
    this.addOutlinedPart(
      new CylinderGeometry(0.64, 0.68, 0.16, 16, 1),
      ceramicArmor,
      [0, 0.56, 0.14],
      [0, 0, 0],
      hullEdge,
    );
    this.addOutlinedPart(
      new CylinderGeometry(0.54, 0.54, 0.05, 16, 1),
      makeHullMaterial(0x3f7d58, 0.1, 0.85),
      [0, 0.65, 0.14],
      [0, 0, 0],
      hullEdge,
    );
    this.addOutlinedPart(
      new SphereGeometry(0.58, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new MeshStandardMaterial({
        color: 0x4fd1c5,
        emissive: 0x0d4f4b,
        emissiveIntensity: 0.75,
        transparent: true,
        opacity: 0.54,
        roughness: 0.22,
        metalness: 0.1,
        flatShading: true,
        depthWrite: false,
        side: DoubleSide,
      }),
      [0, 0.64, 0.14],
      [0, 0, 0],
      cyanEdge,
    );

    // 3. 회전 중력 거주 링 + 코어 연결 스포크
    const ringTrack = new Mesh(
      new TorusGeometry(1.16, 0.052, 8, 48),
      ceramicArmor,
    );
    const ringInnerTrim = new Mesh(
      new TorusGeometry(1.09, 0.022, 6, 48),
      goldTrim,
    );
    this.gravityRing.add(ringTrack, ringInnerTrim);

    for (let i = 0; i < 4; i += 1) {
      const spoke = new Mesh(
        new CylinderGeometry(0.022, 0.022, 2.18, 6, 1),
        darkFrame,
      );
      spoke.rotation.z = (i * Math.PI) / 4;
      this.gravityRing.add(spoke);
    }
    this.gravityRing.position.set(0, 0, -0.15);
    this.group.add(this.gravityRing);

    // 4. 후미 주추진기 노즐 + 경수소 플라즈마 불꽃 셰이더
    this.addOutlinedPart(
      new CylinderGeometry(0.24, 0.36, 0.56, 10, 1),
      darkFrame,
      [0, 0, -1.72],
      [Math.PI / 2, 0, 0],
      hullEdge,
    );

    this.flameMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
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
          // vUv.y: 1.0 = 노즐 출구, 0.0 = 꼬리 끝단
          float along = vUv.y;
          float viewCore = abs(dot(normalize(vNormalView), normalize(vViewDir)));

          // 마하 다이아몬드(충격파 매듭) 및 플라즈마 맥동
          float shockwave = 0.82 + 0.18 * sin(along * 26.0 + uTime * 22.0);
          float core = pow(viewCore, 1.5) * smoothstep(0.15, 0.95, along);
          float plume = pow(viewCore, 0.85) * pow(along, 1.45);

          vec3 outerBlue = vec3(0.08, 0.46, 1.0);
          vec3 innerCyan = vec3(0.76, 0.96, 1.0);
          vec3 color = mix(outerBlue, innerCyan, core);

          float alpha = (plume * 0.72 + core * 0.45) * shockwave;
          gl_FragColor = vec4(color * 1.35, clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });

    const flameMesh = new Mesh(
      new CylinderGeometry(0.24, 0.04, 1.45, 20, 1, true),
      this.flameMaterial,
    );
    flameMesh.rotation.x = Math.PI / 2;
    flameMesh.position.set(0, 0, -2.72);
    this.group.add(flameMesh);

    // 5. 3D 그리드 증축 모듈 3종 (데이터센터 / 보조 바이오돔 / 화물·정제 포드)
    const computeMaterial = new MeshStandardMaterial({
      color: 0x3b4d5e,
      emissive: 0x0e4f6e,
      emissiveIntensity: 0.65,
      metalness: 0.6,
      roughness: 0.35,
      flatShading: true,
    });
    const biodomeModuleMaterial = new MeshStandardMaterial({
      color: 0x49b8a8,
      emissive: 0x114a43,
      emissiveIntensity: 0.7,
      metalness: 0.25,
      roughness: 0.32,
      flatShading: true,
    });
    const cargoMaterial = new MeshStandardMaterial({
      color: 0xb58d52,
      metalness: 0.48,
      roughness: 0.55,
      flatShading: true,
    });

    this.computeMesh = new InstancedMesh(
      new BoxGeometry(0.54, 0.52, 0.56),
      computeMaterial,
      GRID_SLOTS.length,
    );
    this.biodomeMesh = new InstancedMesh(
      new CylinderGeometry(0.28, 0.32, 0.46, 10, 1),
      biodomeModuleMaterial,
      GRID_SLOTS.length,
    );
    this.cargoMesh = new InstancedMesh(
      new BoxGeometry(0.62, 0.42, 0.52),
      cargoMaterial,
      GRID_SLOTS.length,
    );

    this.group.add(this.computeMesh, this.biodomeMesh, this.cargoMesh);

    // 6. 다음 증축 예정 슬롯 와이어프레임 (초기 선체를 가리지 않도록 4개만 표시)
    const slotBox = new BoxGeometry(0.72, 0.64, 0.72);
    const slotEdges = new EdgesGeometry(slotBox);
    slotBox.dispose();
    const edgePosAttr = slotEdges.getAttribute('position');
    this.verticesPerSlot = edgePosAttr.count;
    this.slotWireVertices = new Float32Array(this.verticesPerSlot * 3);
    for (let v = 0; v < this.verticesPerSlot; v += 1) {
      this.slotWireVertices[v * 3] = edgePosAttr.getX(v);
      this.slotWireVertices[v * 3 + 1] = edgePosAttr.getY(v);
      this.slotWireVertices[v * 3 + 2] = edgePosAttr.getZ(v);
    }
    slotEdges.dispose();

    this.guidePositions = new Float32Array(
      UPCOMING_GUIDE_COUNT * this.verticesPerSlot * 3,
    );
    const guideGeometry = new BufferGeometry();
    guideGeometry.setAttribute(
      'position',
      new BufferAttribute(this.guidePositions, 3),
    );
    this.guideSegments = new LineSegments(
      guideGeometry,
      new LineBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.24,
      }),
    );
    this.group.add(this.guideSegments);

    this.setModuleCount(2);
    scene.add(this.group);
  }

  private addOutlinedPart(
    geometry: BufferGeometry,
    material: MeshStandardMaterial,
    position: [number, number, number],
    rotation: [number, number, number],
    edgeMaterial: LineBasicMaterial,
  ): void {
    const part = new Group();
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);

    const edges = new LineSegments(new EdgesGeometry(geometry, 22), edgeMaterial);
    edges.position.copy(mesh.position);
    edges.rotation.copy(mesh.rotation);

    part.add(mesh, edges);
    this.group.add(part);
  }

  update(timeSeconds: number): void {
    if (this.disposed) return;

    // 중력 거주 링 회전 및 선체 미세 부유감
    this.gravityRing.rotation.z = timeSeconds * 0.42;
    this.group.position.y = Math.sin(timeSeconds * 0.9) * 0.04;
    this.group.rotation.z = Math.sin(timeSeconds * 0.55) * 0.025;
    this.flameMaterial.uniforms.uTime.value = timeSeconds;
  }

  setModuleCount(count: number): void {
    if (this.disposed || !Number.isFinite(count)) return;

    const activeCount = Math.max(
      1,
      Math.min(GRID_SLOTS.length, Math.floor(count)),
    );

    const transform = new Object3D();
    const tint = new Color();
    let computeCount = 0;
    let biodomeCount = 0;
    let cargoCount = 0;

    for (let i = 0; i < activeCount; i += 1) {
      const slot = GRID_SLOTS[i];
      transform.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      transform.rotation.set(slot.rot[0], slot.rot[1], slot.rot[2]);
      const scaleJitter = 0.94 + ((i * 7) % 5) * 0.03;
      transform.scale.set(scaleJitter, scaleJitter, scaleJitter);
      transform.updateMatrix();

      const shade = 0.88 + ((i * 3) % 4) * 0.05;
      tint.setRGB(shade, shade, shade);

      if (slot.kind === 'compute') {
        this.computeMesh.setMatrixAt(computeCount, transform.matrix);
        this.computeMesh.setColorAt(computeCount, tint);
        computeCount += 1;
      } else if (slot.kind === 'biodome') {
        this.biodomeMesh.setMatrixAt(biodomeCount, transform.matrix);
        this.biodomeMesh.setColorAt(biodomeCount, tint);
        biodomeCount += 1;
      } else {
        this.cargoMesh.setMatrixAt(cargoCount, transform.matrix);
        this.cargoMesh.setColorAt(cargoCount, tint);
        cargoCount += 1;
      }
    }

    this.computeMesh.count = computeCount;
    this.biodomeMesh.count = biodomeCount;
    this.cargoMesh.count = cargoCount;

    this.computeMesh.instanceMatrix.needsUpdate = true;
    this.biodomeMesh.instanceMatrix.needsUpdate = true;
    this.cargoMesh.instanceMatrix.needsUpdate = true;
    if (this.computeMesh.instanceColor) this.computeMesh.instanceColor.needsUpdate = true;
    if (this.biodomeMesh.instanceColor) this.biodomeMesh.instanceColor.needsUpdate = true;
    if (this.cargoMesh.instanceColor) this.cargoMesh.instanceColor.needsUpdate = true;

    // 다음 증축 예정 슬롯 최대 4개만 와이어프레임 표시
    const guideStart = activeCount;
    const guideEnd = Math.min(GRID_SLOTS.length, activeCount + UPCOMING_GUIDE_COUNT);
    const visibleGuides = guideEnd - guideStart;

    for (let g = 0; g < UPCOMING_GUIDE_COUNT; g += 1) {
      const slot = g < visibleGuides ? GRID_SLOTS[guideStart + g] : null;
      for (let v = 0; v < this.verticesPerSlot; v += 1) {
        const dst = (g * this.verticesPerSlot + v) * 3;
        if (!slot) {
          this.guidePositions[dst] = 0;
          this.guidePositions[dst + 1] = 0;
          this.guidePositions[dst + 2] = 0;
        } else {
          const src = v * 3;
          this.guidePositions[dst] = this.slotWireVertices[src] + slot.pos[0];
          this.guidePositions[dst + 1] = this.slotWireVertices[src + 1] + slot.pos[1];
          this.guidePositions[dst + 2] = this.slotWireVertices[src + 2] + slot.pos[2];
        }
      }
    }

    this.guideSegments.geometry.setDrawRange(0, visibleGuides * this.verticesPerSlot);
    this.guideSegments.geometry.attributes.position.needsUpdate = true;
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