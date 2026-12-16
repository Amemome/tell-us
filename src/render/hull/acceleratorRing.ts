import {
  BoxGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineSegments,
  Mesh,
  Object3D,
  OctahedronGeometry,
  TorusGeometry,
} from 'three';
import {
  createRingInstancedParts,
  type HullPalette,
} from './hullBuilders';

export type AcceleratorRingStyle = 'voyage' | 'ark';

export type AcceleratorRingOptions = {
  radius: number;
  tubeRadius?: number;
  sides?: number;
  coilCount?: number;
  strutCount?: number;
  style: AcceleratorRingStyle;
  spinSpeed?: number;
  tilt?: [number, number, number];
  position?: [number, number, number];
  includeRailNodes?: boolean;
  includePhotonPulses?: boolean;
};

export type AcceleratorRingHandle = {
  group: Group;
  update: (timeSeconds: number) => void;
};

/**
 * Brushed-brass & graphite-titanium Particle Accelerator Ring builder for Epoch II (Tier 4~6) & Epoch III (Tier 7~9).
 * Uses InstancedMesh for repeating superconducting coils, rail nodes, struts, and orbiting photon pulse beads.
 */
export const buildAcceleratorRing = (
  p: HullPalette,
  options: AcceleratorRingOptions,
): AcceleratorRingHandle => {
  const {
    radius,
    tubeRadius = Math.max(0.085, radius * 0.044),
    sides = 24,
    coilCount = 14,
    strutCount = 0,
    style,
    spinSpeed = 0.45,
    tilt = [0, 0, 0],
    position = [0, 0, 0],
    includeRailNodes = style === 'ark',
    includePhotonPulses = style === 'voyage',
  } = options;

  const group = new Group();
  group.position.set(...position);
  group.rotation.set(...tilt);

  const rotor = new Group();
  const counterRotor = new Group();
  group.add(rotor, counterRotor);

  const trackMat = style === 'ark' ? p.primaryHull : p.secondaryArmor;
  const trimMat = p.goldTrim;
  const edgeMat = style === 'ark' ? p.brassEdge : p.jadeEdge;
  const beamMat = style === 'ark' ? p.arkBeamMaterial : p.voyageBeamMaterial;

  // 1. Primary machined titanium accelerator track + crisp astrolabe wireframe edge
  const mainTrackGeo = new TorusGeometry(radius, tubeRadius, 8, sides);
  const mainTrack = new Mesh(mainTrackGeo, trackMat);
  const mainEdges = new LineSegments(new EdgesGeometry(mainTrackGeo, 24), edgeMat);
  rotor.add(mainTrack, mainEdges);

  // Outer & inner brushed brass astrolabe flanges
  const outerRim = new Mesh(
    new TorusGeometry(radius + tubeRadius * 1.18, tubeRadius * 0.36, 8, sides),
    trimMat,
  );
  const innerRim = new Mesh(
    new TorusGeometry(radius - tubeRadius * 1.12, tubeRadius * 0.26, 6, sides),
    trimMat,
  );
  rotor.add(outerRim, innerRim);

  // 2. High-speed circulating plasma/photon beam inside the track aperture
  const beamGeo = new TorusGeometry(radius - tubeRadius * 0.72, tubeRadius * 0.36, 8, sides * 2);
  const beamMesh = new Mesh(beamGeo, beamMat);
  rotor.add(beamMesh);

  // 3. Instanced superconducting magnet coil housings around the ring
  if (coilCount > 0) {
    const coilGeo = new BoxGeometry(tubeRadius * 2.6, tubeRadius * 1.55, tubeRadius * 2.3);
    const coilMat = style === 'ark' ? p.goldTrim : p.primaryHull;
    const coils = createRingInstancedParts(coilGeo, coilMat, coilCount, radius + tubeRadius * 0.16, {
      plane: 'xy',
    });
    rotor.add(coils);

    // Brass clamping brackets on every coil
    const clampGeo = new BoxGeometry(tubeRadius * 2.85, tubeRadius * 0.45, tubeRadius * 2.55);
    const clamps = createRingInstancedParts(clampGeo, p.goldTrim, coilCount, radius + tubeRadius * 0.16, {
      plane: 'xy',
    });
    rotor.add(clamps);
  }

  // 4. Orbiting photon pulse nodes inside the accelerator aperture
  let pulseRing: InstancedMesh | null = null;
  if (includePhotonPulses) {
    pulseRing = createRingInstancedParts(
      new OctahedronGeometry(tubeRadius * 0.65, 0),
      p.platinumGlow,
      6,
      radius - tubeRadius * 0.72,
      { plane: 'xy' },
    );
    counterRotor.add(pulseRing);
  }

  // 5. Epoch III Ark enhancements
  if (style === 'ark') {
    const secondBeam = new Mesh(
      new TorusGeometry(radius + tubeRadius * 0.65, tubeRadius * 0.26, 8, sides * 2),
      p.voyageBeamMaterial,
    );
    counterRotor.add(secondBeam);

    if (includeRailNodes) {
      const railGeo = new BoxGeometry(tubeRadius * 3.4, tubeRadius * 1.0, tubeRadius * 1.35);
      const railNodes = createRingInstancedParts(
        railGeo,
        p.jadeGlow,
        Math.max(4, Math.floor(coilCount / 2)),
        radius + tubeRadius * 1.55,
        { plane: 'xy' },
      );
      rotor.add(railNodes);
    }
  }

  // 6. Optional radial support struts anchoring the ring inward (InstancedMesh)
  if (strutCount > 0) {
    const strutLen = radius * 0.34;
    const strutGeo = new CylinderGeometry(tubeRadius * 0.32, tubeRadius * 0.44, strutLen, 6, 1);
    const struts = new InstancedMesh(strutGeo, p.darkFrame, strutCount);
    const dummy = new Object3D();
    const midR = radius - strutLen * 0.5;
    for (let i = 0; i < strutCount; i += 1) {
      const a = (i / strutCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * midR, Math.sin(a) * midR, 0);
      dummy.rotation.set(0, 0, a - Math.PI / 2);
      dummy.updateMatrix();
      struts.setMatrixAt(i, dummy.matrix);
    }
    struts.instanceMatrix.needsUpdate = true;
    group.add(struts);
  }

  return {
    group,
    update: (timeSeconds) => {
      rotor.rotation.z = timeSeconds * spinSpeed;
      counterRotor.rotation.z = -timeSeconds * spinSpeed * 1.65;
    },
  };
};
