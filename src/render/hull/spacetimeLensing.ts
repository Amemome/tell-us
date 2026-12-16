import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  type Camera,
} from 'three';

export type SpacetimeLensingOptions = {
  /** 10: single Einstein ring, 11: dual intersecting Einstein rings, 12: omnidirectional metric horizon halo */
  tier: 10 | 11 | 12;
  /** Visual radius of the gravitational lensing quad */
  radius: number;
  /** Primary tint hex color */
  tintHex?: number;
};

export type SpacetimeLensingHandle = {
  group: Group;
  setRadiusScale: (scale: number) => void;
  setTintHex: (hex: number) => void;
  update: (timeSeconds: number, camera?: Camera) => void;
};

const createBillboardLensingMaterial = (
  mode: 1 | 2 | 3,
  tintHex: number,
): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMode: { value: mode },
      uTint: { value: new Color(tintHex) },
      uBoost: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMode;
      uniform vec3 uTint;
      uniform float uBoost;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.08) discard;

        float theta = atan(p.y, p.x);

        float einsteinR1 = uMode < 1.5 ? 0.56 : (uMode < 2.5 ? 0.52 : 0.48);
        float einsteinR2 = 0.72;

        // 1. Primary Einstein Ring optical refraction arch
        float d1 = abs(r - einsteinR1);
        float archMod1 = 0.62 + 0.38 * abs(sin(theta * 2.0 - uTime * 0.45));
        float ring1 = exp(-d1 * 26.0) * archMod1;
        float corona1 = exp(-d1 * 7.8) * 0.4;

        // 2. Secondary / Dual Einstein Ring (Tier 11 & Tier 12)
        float ring2 = 0.0;
        float corona2 = 0.0;
        if (uMode > 1.5) {
          float ellipR = einsteinR2 + 0.055 * cos(theta * 2.0 + uTime * 0.7);
          float d2 = abs(r - ellipR);
          float archMod2 = 0.58 + 0.42 * abs(cos(theta * 2.0 + uTime * 0.6));
          ring2 = exp(-d2 * 24.0) * archMod2 * (uMode > 2.5 ? 1.15 : 0.95);
          corona2 = exp(-d2 * 7.2) * 0.34;
        }

        // 3. Omnidirectional Metric Horizon Outer Halo (Tier 12)
        float ring3 = 0.0;
        if (uMode > 2.5) {
          float d3 = abs(r - 0.87);
          ring3 = exp(-d3 * 22.0) * (0.55 + 0.45 * sin(theta * 6.0 - uTime * 1.1));
        }

        // 4. Jade / Brushed-Brass Doppler gravitational ripples
        float rippleFreq = uMode > 2.5 ? 30.0 : 22.0;
        float wave = 0.5 + 0.5 * sin(r * rippleFreq - uTime * 2.8 + sin(theta * 3.0 + uTime * 0.8) * 1.25);
        float dopplerSide = 0.5 + 0.5 * cos(theta - 0.85 - uTime * 0.25);
        vec3 brassShift = vec3(0.812, 0.663, 0.357);
        vec3 jadeShift = vec3(0.306, 0.659, 0.522);
        vec3 shiftCol = mix(brassShift, jadeShift, dopplerSide);
        vec3 baseTint = mix(shiftCol, uTint, 0.46);

        // 5. Refracted tangentially sheared starlight arcs
        float bendStrength = 0.18 / (abs(r - einsteinR1) + 0.09);
        float warpedTheta = theta + bendStrength * 0.35 + uTime * 0.04;
        float bandIndex = floor(r * 22.0);
        float bandFrac = fract(r * 22.0);
        float arcCell = floor((warpedTheta + 3.14159265) * 4.2);
        float h = hash12(vec2(bandIndex, arcCell));
        float streakRadial = smoothstep(0.5, 0.0, abs(bandFrac - 0.5)) * smoothstep(0.76, 0.98, h);
        float arcPhase = fract((warpedTheta + 3.14159265) * 4.2);
        float streakAngular = smoothstep(0.0, 0.25, arcPhase) * smoothstep(1.0, 0.72, arcPhase);
        float lensedStarArc = streakRadial * streakAngular * smoothstep(0.22, 0.48, r) * smoothstep(0.98, 0.62, r);

        float outerMask = smoothstep(1.0, 0.72, r) * smoothstep(0.14, 0.36, r);
        float rippleGlow = wave * outerMask * (uMode > 2.5 ? 0.26 : 0.18);
        float totalEnergy = (ring1 * 1.15 + corona1 + ring2 * 1.05 + corona2 + ring3 * 0.9 + rippleGlow + lensedStarArc * 1.35) * uBoost;

        vec3 whiteHot = vec3(0.96, 0.98, 1.0);
        vec3 col = mix(baseTint, whiteHot, clamp(ring1 * 0.85 + ring2 * 0.65 + lensedStarArc * 0.9, 0.0, 1.0));
        col *= 1.15 + 0.32 * wave;

        float alpha = clamp(totalEnergy * outerMask * 0.9 + (ring1 + ring2 + ring3) * 0.6, 0.0, 0.94);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

const createSpatialDistortionShellMaterial = (
  mode: 1 | 2 | 3,
  tintHex: number,
): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMode: { value: mode },
      uTint: { value: new Color(tintHex) },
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
      uniform float uMode;
      uniform vec3 uTint;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float rim = pow(1.0 - facing, 2.4);
        float latWave = 0.5 + 0.5 * sin(vLocalPos.y * 4.5 - uTime * 2.4 + atan(vLocalPos.z, vLocalPos.x) * 2.0);
        float shift = 0.5 + 0.5 * sin(vLocalPos.x * 1.8 + uTime * 1.2);
        vec3 col = mix(vec3(0.31, 0.66, 0.52), vec3(0.81, 0.66, 0.36), shift);
        col = mix(col, uTint, 0.48);
        float strength = uMode > 2.5 ? 0.5 : (uMode > 1.5 ? 0.42 : 0.34);
        float alpha = rim * (0.45 + 0.55 * latWave) * strength;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * 1.32, clamp(alpha, 0.0, 0.78));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: BackSide,
  });

/**
 * Gravitational Lensing & Spacetime Distortion Field (Tuning Tiers 10~12).
 */
export const buildSpacetimeLensingField = (
  options: SpacetimeLensingOptions,
): SpacetimeLensingHandle => {
  const { tier, radius, tintHex = tier === 12 ? 0xe8f4f8 : tier === 11 ? 0xcfa95b : 0x4ea885 } =
    options;
  const mode: 1 | 2 | 3 = tier === 10 ? 1 : tier === 11 ? 2 : 3;

  const group = new Group();

  const billboardMat = createBillboardLensingMaterial(mode, tintHex);
  const billboardMesh = new Mesh(new PlaneGeometry(radius * 2, radius * 2, 1, 1), billboardMat);
  billboardMesh.renderOrder = 3;
  group.add(billboardMesh);

  const shellMat = createSpatialDistortionShellMaterial(mode, tintHex);
  const shellMesh = new Mesh(new IcosahedronGeometry(radius * 0.72, 2), shellMat);
  shellMesh.renderOrder = 2;
  group.add(shellMesh);

  const parentWorldQuat = new Quaternion();
  const invParentQuat = new Quaternion();

  return {
    group,
    setRadiusScale: (scale) => {
      const clamped = Math.max(0.5, scale);
      group.scale.setScalar(clamped);
      billboardMat.uniforms.uBoost.value = clamped > 1.05 ? 1.18 : 1.0;
    },
    setTintHex: (hex) => {
      (billboardMat.uniforms.uTint.value as Color).setHex(hex);
      (shellMat.uniforms.uTint.value as Color).setHex(hex);
    },
    update: (timeSeconds, camera) => {
      billboardMat.uniforms.uTime.value = timeSeconds;
      shellMat.uniforms.uTime.value = timeSeconds;
      shellMesh.rotation.y = timeSeconds * 0.14;
      shellMesh.rotation.z = -timeSeconds * 0.08;

      if (camera) {
        group.getWorldQuaternion(parentWorldQuat);
        invParentQuat.copy(parentWorldQuat).invert();
        billboardMesh.quaternion.copy(invParentQuat).multiply(camera.quaternion);
      }
    },
  };
};
