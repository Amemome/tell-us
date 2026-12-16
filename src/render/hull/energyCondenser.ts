import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { createEdgesFromTempGeometry, type HullPalette } from './hullBuilders';

export type EnergyCondenserStyle = 'magnetic' | 'degenerate';

export type EnergyCondenserOptions = {
  /** Outer radius of the radial frustum shell */
  radius: number;
  /** Grid subdivisions per cube face (3 -> 54 wedges, 4 -> 96 wedges). Default 3 (54 wedges). */
  gridPerFace?: 3 | 4;
  style: EnergyCondenserStyle;
  position?: [number, number, number];
  pulseSpeed?: number;
};

export type EnergyCondenserHandle = {
  group: Group;
  update: (timeSeconds: number) => void;
};

/**
 * Builds a single Tapered Quadrilateral Wedge (Radial Spherical Frustum) with clean normals.
 */
const createTaperedSquareFrustumGeometry = (
  innerHalf: number,
  outerHalf: number,
  radialLength: number,
): BufferGeometry => {
  const y0 = -radialLength * 0.5;
  const y1 = radialLength * 0.5;

  const b0: [number, number, number] = [-innerHalf, y0, -innerHalf];
  const b1: [number, number, number] = [innerHalf, y0, -innerHalf];
  const b2: [number, number, number] = [innerHalf, y0, innerHalf];
  const b3: [number, number, number] = [-innerHalf, y0, innerHalf];

  const t0: [number, number, number] = [-outerHalf, y1, -outerHalf];
  const t1: [number, number, number] = [outerHalf, y1, -outerHalf];
  const t2: [number, number, number] = [outerHalf, y1, outerHalf];
  const t3: [number, number, number] = [-outerHalf, y1, outerHalf];

  const positions: number[] = [];
  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ): void => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  pushQuad(t0, t3, t2, t1);
  pushQuad(b0, b1, b2, b3);
  pushQuad(b0, t0, t1, b1);
  pushQuad(b1, t1, t2, b2);
  pushQuad(b2, t2, t3, b3);
  pushQuad(b3, t3, t0, b0);

  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
};

const createCondenserCoreShader = (style: EnergyCondenserStyle): ShaderMaterial => {
  const coreHex = 0xe8f4f8;
  const midHex = style === 'degenerate' ? 0xcfa95b : 0x4ea885;
  const edgeHex = style === 'degenerate' ? 0x4ea885 : 0x1d5b66;

  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: new Color(coreHex) },
      uMid: { value: new Color(midHex) },
      uEdge: { value: new Color(edgeHex) },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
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
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uEdge;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float ripple = 0.5 + 0.5 * sin(length(vLocalPos) * 14.0 - uTime * 5.2 + vLocalPos.y * 6.0);
        float pulse = 0.88 + 0.14 * sin(uTime * 3.8);
        vec3 col = mix(uEdge, uMid, smoothstep(0.08, 0.65, ndotv));
        col = mix(col, uCore, pow(ndotv, 1.6) * (0.72 + ripple * 0.28));
        gl_FragColor = vec4(col * 1.55 * pulse, 0.96);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
};

type WedgeSlot = {
  normal: Vector3;
  quaternion: Quaternion;
  phase: number;
};

const buildCubedSphereSlots = (gridPerFace: 3 | 4): WedgeSlot[] => {
  const faces: ReadonlyArray<{
    n: [number, number, number];
    u: [number, number, number];
    v: [number, number, number];
  }> = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ];

  const slots: WedgeSlot[] = [];
  const basisMat = new Matrix4();
  const upVec = new Vector3();
  const rightVec = new Vector3();
  const fwdVec = new Vector3();

  for (let f = 0; f < faces.length; f += 1) {
    const face = faces[f];
    const fn = new Vector3(...face.n);
    const fu = new Vector3(...face.u);
    const fv = new Vector3(...face.v);

    for (let row = 0; row < gridPerFace; row += 1) {
      for (let col = 0; col < gridPerFace; col += 1) {
        const s = ((col + 0.5) / gridPerFace) * 2 - 1;
        const t = ((row + 0.5) / gridPerFace) * 2 - 1;

        upVec.copy(fn).addScaledVector(fu, s).addScaledVector(fv, t).normalize();
        rightVec.copy(fu).addScaledVector(upVec, -fu.dot(upVec)).normalize();
        fwdVec.crossVectors(rightVec, upVec).normalize();

        basisMat.makeBasis(rightVec, upVec, fwdVec);
        const quat = new Quaternion().setFromRotationMatrix(basisMat);

        const phase = upVec.y * 2.4 + Math.atan2(upVec.z, upVec.x) * 1.5 + f * 0.45;
        slots.push({
          normal: upVec.clone(),
          quaternion: quat,
          phase,
        });
      }
    }
  }

  return slots;
};

/**
 * Radial Spherical Frustum Energy Condenser Builder (Voyage Tier 5~6 & Ark Tier 7~8).
 * Batched InstancedMesh of 54 (or 96) tapered square wedges radiating from a blazing jade/brass core.
 */
export const buildEnergyCondenser = (
  p: HullPalette,
  options: EnergyCondenserOptions,
): EnergyCondenserHandle => {
  const {
    radius,
    gridPerFace = 3,
    style,
    position = [0, 0, 0],
    pulseSpeed = style === 'degenerate' ? 2.1 : 2.7,
  } = options;

  const group = new Group();
  group.position.set(...position);

  const slots = buildCubedSphereSlots(gridPerFace);
  const innerRadius = radius * 0.46;
  const radialLength = radius - innerRadius;
  const baseMidRadius = (radius + innerRadius) * 0.5;

  const cellHalfSpan = 0.76 / gridPerFace;
  const outerHalf = radius * cellHalfSpan * 0.84;
  const innerHalf = innerRadius * cellHalfSpan * 0.72;

  const coreMat = createCondenserCoreShader(style);
  const coreMesh = new Mesh(new IcosahedronGeometry(innerRadius * 1.12, 1), coreMat);
  const coreWire = new LineSegments(
    new EdgesGeometry(coreMesh.geometry, 15),
    style === 'degenerate' ? p.brassEdge : p.jadeEdge,
  );
  coreWire.scale.setScalar(1.06);
  group.add(coreMesh, coreWire);

  const frustumGeo = createTaperedSquareFrustumGeometry(innerHalf, outerHalf, radialLength);
  const wedges = new InstancedMesh(
    frustumGeo,
    style === 'degenerate' ? p.obsidianArmor : p.primaryHull,
    slots.length,
  );

  const capGeo = createTaperedSquareFrustumGeometry(
    outerHalf * 0.88,
    outerHalf * 0.94,
    radialLength * 0.12,
  );
  const caps = new InstancedMesh(
    capGeo,
    style === 'degenerate' ? p.goldTrim : p.ceramicArmor,
    slots.length,
  );

  const reusableMatrix = new Matrix4();
  const reusablePos = new Vector3();
  const unitScale = new Vector3(1, 1, 1);

  const applySlotMatrices = (timeSeconds: number): void => {
    const pulseAmp = radialLength * 0.14;
    for (let i = 0; i < slots.length; i += 1) {
      const slot = slots[i];
      const breathe = Math.sin(timeSeconds * pulseSpeed + slot.phase) * pulseAmp;
      const midR = baseMidRadius + breathe;

      reusablePos.copy(slot.normal).multiplyScalar(midR);
      reusableMatrix.compose(reusablePos, slot.quaternion, unitScale);
      wedges.setMatrixAt(i, reusableMatrix);

      reusablePos.copy(slot.normal).multiplyScalar(midR + radialLength * 0.54);
      reusableMatrix.compose(reusablePos, slot.quaternion, unitScale);
      caps.setMatrixAt(i, reusableMatrix);
    }
    wedges.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
  };

  applySlotMatrices(0);
  group.add(wedges, caps);

  const outerCage = createEdgesFromTempGeometry(
    new IcosahedronGeometry(radius * 1.07, 1),
    style === 'degenerate' ? p.brassEdge : p.jadeEdge,
    18,
  );
  group.add(outerCage);

  return {
    group,
    update: (timeSeconds) => {
      coreMat.uniforms.uTime.value = timeSeconds;
      applySlotMatrices(timeSeconds);
      group.rotation.y = timeSeconds * (style === 'degenerate' ? 0.14 : 0.22);
      outerCage.rotation.y = -timeSeconds * 0.3;
      outerCage.rotation.x = timeSeconds * 0.12;
    },
  };
};
