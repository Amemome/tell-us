import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  Color,
  DoubleSide,
  LineBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';

/**
 * Deterministic PRNG for procedural 512x512 canvas textures.
 */
const createSeededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
};

export type ProceduralTextureBundle = {
  armorBumpMap: CanvasTexture;
  armorRoughnessMap: CanvasTexture;
  brassBumpMap: CanvasTexture;
  brassRoughnessMap: CanvasTexture;
  continentColorMap: CanvasTexture;
  continentBumpMap: CanvasTexture;
  allTextures: readonly Texture[];
};

const configureTilingTexture = (tex: CanvasTexture, repeatX = 2, repeatY = 2): CanvasTexture => {
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
};

/**
 * Generates paired 512x512 procedural spacecraft armor plate bumpMap + roughnessMap
 * with asymmetric hull seam lines, beveled panels, rivets, and micro radiator vent slits.
 */
const createArmorTextures = (): {
  bumpMap: CanvasTexture;
  roughnessMap: CanvasTexture;
} => {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (bCtx && rCtx) {
    const rand = createSeededRandom(0x7e1105);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#929292';
    rCtx.fillRect(0, 0, size, size);

    const rows = [0, 72, 168, 256, 360, 448, 512];
    for (let r = 0; r < rows.length - 1; r += 1) {
      const y0 = rows[r];
      const h = rows[r + 1] - y0;
      const colSteps = r % 2 === 0 ? [0, 96, 224, 336, 440, 512] : [0, 128, 208, 352, 464, 512];

      for (let c = 0; c < colSteps.length - 1; c += 1) {
        const x0 = colSteps[c];
        const w = colSteps[c + 1] - x0;

        const heightShift = Math.floor((rand() - 0.5) * 30);
        const bv = Math.max(92, Math.min(168, 128 + heightShift));
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x0 + 2, y0 + 2, w - 4, h - 4);

        const roughShift = Math.floor((rand() - 0.5) * 44);
        const rv = Math.max(96, Math.min(186, 144 + roughShift));
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x0 + 2, y0 + 2, w - 4, h - 4);

        bCtx.strokeStyle = 'rgba(218, 218, 218, 0.55)';
        bCtx.lineWidth = 1.5;
        bCtx.beginPath();
        bCtx.moveTo(x0 + 2.5, y0 + h - 3);
        bCtx.lineTo(x0 + 2.5, y0 + 2.5);
        bCtx.lineTo(x0 + w - 3, y0 + 2.5);
        bCtx.stroke();

        bCtx.strokeStyle = '#1e1e1e';
        bCtx.lineWidth = 2.5;
        bCtx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);

        rCtx.strokeStyle = '#e8e8e8';
        rCtx.lineWidth = 3;
        rCtx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);

        const rivetStep = 22;
        for (let rx = x0 + 10; rx < x0 + w - 8; rx += rivetStep) {
          for (const ry of [y0 + 8, y0 + h - 8]) {
            bCtx.fillStyle = '#363636';
            bCtx.beginPath();
            bCtx.arc(rx, ry, 2.0, 0, Math.PI * 2);
            bCtx.fill();
            bCtx.fillStyle = '#cfcfcf';
            bCtx.beginPath();
            bCtx.arc(rx - 0.5, ry - 0.5, 1.0, 0, Math.PI * 2);
            bCtx.fill();

            rCtx.fillStyle = '#525252';
            rCtx.beginPath();
            rCtx.arc(rx, ry, 1.8, 0, Math.PI * 2);
            rCtx.fill();
          }
        }

        if ((r + c) % 3 === 1 && w >= 80 && h >= 64) {
          const slitCount = 5;
          const slitW = Math.min(48, w * 0.45);
          const slitX = x0 + (w - slitW) * 0.5;
          const slitStartY = y0 + h * 0.34;
          for (let s = 0; s < slitCount; s += 1) {
            const sy = slitStartY + s * 6;
            bCtx.fillStyle = '#151515';
            bCtx.fillRect(slitX, sy, slitW, 2.6);
            bCtx.fillStyle = '#b4b4b4';
            bCtx.fillRect(slitX, sy + 2.6, slitW, 1.1);

            rCtx.fillStyle = '#f0f0f0';
            rCtx.fillRect(slitX, sy, slitW, 3);
          }
        }

        if ((r * 5 + c) % 7 === 0 && w >= 96 && h >= 72) {
          const hx = x0 + 18;
          const hy = y0 + 18;
          const hw = w - 36;
          const hh = h - 36;
          bCtx.strokeStyle = '#2d2d2d';
          bCtx.lineWidth = 1.6;
          bCtx.strokeRect(hx, hy, hw, hh);
          rCtx.fillStyle = '#6e6e6e';
          rCtx.fillRect(hx + 2, hy + 2, hw - 4, hh - 4);
        }
      }
    }

    for (let i = 0; i < 650; i += 1) {
      const gx = rand() * size;
      const gy = rand() * size;
      const gl = 16 + rand() * 48;
      const alpha = 0.04 + rand() * 0.06;
      bCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      bCtx.fillRect(gx, gy, gl, 1);
      rCtx.fillStyle = rand() > 0.5 ? `rgba(220,220,220,${alpha})` : `rgba(60,60,60,${alpha})`;
      rCtx.fillRect(gx, gy, gl, 1);
    }
  }

  return {
    bumpMap: configureTilingTexture(new CanvasTexture(bumpCanvas), 2, 2),
    roughnessMap: configureTilingTexture(new CanvasTexture(roughCanvas), 2, 2),
  };
};

/**
 * Generates paired 512x512 brushed brass / astrolabe degree-engraving bumpMap + roughnessMap.
 */
const createBrushedBrassTextures = (): {
  bumpMap: CanvasTexture;
  roughnessMap: CanvasTexture;
} => {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (bCtx && rCtx) {
    const rand = createSeededRandom(0xb4a55);
    bCtx.fillStyle = '#848484';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#5c5c5c';
    rCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 1) {
      const delta = Math.floor((rand() - 0.5) * 26);
      const bv = 132 + delta;
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(0, y, size, 1);

      const rv = Math.max(48, Math.min(126, 86 + delta));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, size, 1);
    }

    for (const gy of [64, 192, 320, 448]) {
      bCtx.fillStyle = '#242424';
      bCtx.fillRect(0, gy, size, 3);
      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(0, gy + 3, size, 1.5);
      rCtx.fillStyle = '#c8c8c8';
      rCtx.fillRect(0, gy, size, 4);

      for (let x = 0; x < size; x += 16) {
        const major = x % 64 === 0;
        const tickH = major ? 22 : 11;
        bCtx.fillStyle = '#2a2a2a';
        bCtx.fillRect(x, gy - tickH, major ? 2.5 : 1.5, tickH);
        rCtx.fillStyle = '#b4b4b4';
        rCtx.fillRect(x, gy - tickH, major ? 2.5 : 1.5, tickH);
      }
    }
  }

  return {
    bumpMap: configureTilingTexture(new CanvasTexture(bumpCanvas), 2, 2),
    roughnessMap: configureTilingTexture(new CanvasTexture(roughCanvas), 2, 2),
  };
};

/**
 * Generates procedural 512x512 terraced biosphere terrain + ocean relief textures.
 */
const createContinentTextures = (): {
  colorMap: CanvasTexture;
  bumpMap: CanvasTexture;
} => {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    const rand = createSeededRandom(0x4ea885);

    cCtx.fillStyle = '#123e4a';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 42; i += 1) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = 28 + rand() * 76;

      cCtx.fillStyle = '#1f6468';
      cCtx.beginPath();
      cCtx.arc(cx, cy, rad * 1.12, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.fillStyle = rand() > 0.35 ? '#2d7a5e' : '#3d8b68';
      cCtx.beginPath();
      cCtx.arc(cx, cy, rad * 0.9, 0, Math.PI * 2);
      cCtx.fill();

      bCtx.fillStyle = '#8e8e8e';
      bCtx.beginPath();
      bCtx.arc(cx, cy, rad * 0.9, 0, Math.PI * 2);
      bCtx.fill();

      if (rad > 52) {
        cCtx.fillStyle = '#687d76';
        cCtx.beginPath();
        cCtx.arc(cx + rad * 0.12, cy - rad * 0.1, rad * 0.42, 0, Math.PI * 2);
        cCtx.fill();

        bCtx.fillStyle = '#dcdcdc';
        bCtx.beginPath();
        bCtx.arc(cx + rad * 0.12, cy - rad * 0.1, rad * 0.42, 0, Math.PI * 2);
        bCtx.fill();

        cCtx.fillStyle = '#cfe4e2';
        cCtx.beginPath();
        cCtx.arc(cx + rad * 0.14, cy - rad * 0.12, rad * 0.18, 0, Math.PI * 2);
        cCtx.fill();
      }
    }

    cCtx.strokeStyle = 'rgba(104, 214, 198, 0.28)';
    cCtx.lineWidth = 1.5;
    for (let g = 32; g < size; g += 64) {
      cCtx.beginPath();
      cCtx.moveTo(0, g);
      cCtx.lineTo(size, g);
      cCtx.stroke();
      cCtx.beginPath();
      cCtx.moveTo(g, 0);
      cCtx.lineTo(g, size);
      cCtx.stroke();
    }
  }

  const colorMap = configureTilingTexture(new CanvasTexture(colorCanvas), 1, 1);
  colorMap.colorSpace = SRGBColorSpace;
  const bumpMap = configureTilingTexture(new CanvasTexture(bumpCanvas), 1, 1);
  return { colorMap, bumpMap };
};

export const createProceduralTextureBundle = (): ProceduralTextureBundle => {
  const armor = createArmorTextures();
  const brass = createBrushedBrassTextures();
  const continent = createContinentTextures();
  return {
    armorBumpMap: armor.bumpMap,
    armorRoughnessMap: armor.roughnessMap,
    brassBumpMap: brass.bumpMap,
    brassRoughnessMap: brass.roughnessMap,
    continentColorMap: continent.colorMap,
    continentBumpMap: continent.bumpMap,
    allTextures: [
      armor.bumpMap,
      armor.roughnessMap,
      brass.bumpMap,
      brass.roughnessMap,
      continent.colorMap,
      continent.bumpMap,
    ],
  };
};

export const makeHullMaterial = (
  color: number,
  metalness = 0.74,
  roughness = 0.44,
  options: {
    bumpMap?: CanvasTexture;
    bumpScale?: number;
    roughnessMap?: CanvasTexture;
    map?: CanvasTexture;
    emissive?: number;
    emissiveIntensity?: number;
    flatShading?: boolean;
  } = {},
): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color,
    metalness,
    roughness,
    map: options.map ?? null,
    bumpMap: options.bumpMap ?? null,
    bumpScale: options.bumpScale ?? 0.03,
    roughnessMap: options.roughnessMap ?? null,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    flatShading: options.flatShading ?? false,
  });

export const makeEmissiveHullMaterial = (
  color: number,
  emissive: number,
  emissiveIntensity = 1.45,
  roughness = 0.24,
): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    metalness: 0.32,
    roughness,
  });

export const makeBiodomeGlassMaterial = (): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color: 0x4ea885,
    emissive: 0x164a3a,
    emissiveIntensity: 0.55,
    metalness: 0.18,
    roughness: 0.12,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: DoubleSide,
  });

/**
 * Shared GLSL 3D procedural value noise + 4-octave FBM snippet for star & biosphere shaders.
 */
const GLSL_NOISE_3D = `
  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float noise3D(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm3D(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3D(p);
      p = p * 2.07 + vec3(0.17, -0.13, 0.23);
      a *= 0.5;
    }
    return v;
  }
`;

/**
 * Ion / Fusion Engine Plume ShaderMaterial (Epoch I~III thrusters).
 */
export const createFlameShaderMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrust: { value: 1.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uThrust;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float tail = 1.0 - uv.y;
        float stretch = mix(0.32, 1.38, clamp(uThrust, 0.1, 1.4));
        pos.y = 0.5 - tail * stretch;
        float flutter = 1.0 + 0.045 * sin(uTime * 34.0 + tail * 12.0) * tail * clamp(uThrust, 0.2, 1.2);
        pos.xz *= flutter;

        vec4 viewPos = modelViewMatrix * vec4(pos, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-viewPos.xyz);
        gl_Position = projectionMatrix * viewPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uThrust;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        float along = vUv.y;
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnelCore = pow(ndotv, 1.35);
        float fresnelSheath = pow(ndotv, 0.65);

        float n1 = valueNoise(vec2(vUv.x * 7.0, along * 9.0 + uTime * 11.5));
        float n2 = valueNoise(vec2(vUv.x * 14.0, along * 18.0 + uTime * 18.0));
        float turbulence = 0.72 + 0.28 * (n1 * 0.65 + n2 * 0.35);
        float machDiamonds = 0.8 + 0.2 * sin(along * 28.0 + uTime * 26.0);

        float axialFade = smoothstep(0.0, 0.72, along) * pow(along, 1.15);
        float throatHot = smoothstep(0.55, 1.0, along);

        vec3 outerTeal = vec3(0.12, 0.52, 0.56);
        vec3 midJade = vec3(0.31, 0.72, 0.58);
        vec3 corePlatinum = vec3(0.91, 0.96, 0.98);

        vec3 col = mix(outerTeal, midJade, clamp(fresnelSheath * 0.95, 0.0, 1.0));
        col = mix(col, corePlatinum, clamp(fresnelCore * (0.45 + throatHot * 0.75), 0.0, 1.0));

        float thrustGain = mix(0.36, 1.35, clamp(uThrust, 0.1, 1.4));
        float alpha = (axialFade * fresnelSheath * 0.72 + throatHot * fresnelCore * 0.55) * turbulence * machDiamonds * thrustGain;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * (1.2 + 0.45 * thrustGain), clamp(alpha, 0.0, 0.96));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

/**
 * [Shader 1] Artificial Star Photosphere ShaderMaterial (Tier 8~9)
 * 3D FBM platinum-gold granulation convection, magnetic sunspots/flares,
 * limb darkening, and blazing chromosphere Fresnel rim.
 */
export const createArtificialStarMaterial = (): ShaderMaterial =>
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

      ${GLSL_NOISE_3D}

      void main() {
        vec3 dir = normalize(vLocalPos);
        vec3 flow = vec3(uTime * 0.16, -uTime * 0.12, uTime * 0.10);

        // Domain-warped 3D plasma granulation cells + magnetic sunspot belts
        float warp = fbm3D(dir * 3.6 + flow);
        float granules = fbm3D(dir * 9.2 - flow * 1.45 + warp * 1.9);
        float fineCells = noise3D(dir * 18.0 + flow * 2.2);

        float sunspotNoise = fbm3D(dir * 2.6 + vec3(0.0, uTime * 0.05, 0.0));
        float sunspotMask = smoothstep(0.24, 0.42, sunspotNoise + abs(dir.y) * 0.14);

        float flarePulse = 0.5 + 0.5 * sin(uTime * 3.4 + warp * 8.0);
        float hotFlare = smoothstep(0.62, 0.86, granules * 0.75 + fineCells * 0.25) * (0.78 + 0.32 * flarePulse);

        float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
        float limb = pow(ndotv, 0.58);
        float coronaRim = pow(1.0 - ndotv, 2.5);

        vec3 umbra = vec3(0.32, 0.10, 0.02);
        vec3 amberGold = vec3(0.88, 0.58, 0.18);
        vec3 brassPlasma = vec3(0.96, 0.82, 0.46);
        vec3 platinumHot = vec3(1.0, 0.99, 0.94);

        vec3 surface = mix(umbra, amberGold, sunspotMask);
        surface = mix(surface, brassPlasma, smoothstep(0.32, 0.72, granules));
        surface = mix(surface, platinumHot, clamp(hotFlare, 0.0, 1.0));

        // Limb darkening toward fiery gold edge + outer Fresnel corona brilliance
        vec3 limbEdge = vec3(0.95, 0.48, 0.12);
        vec3 col = mix(limbEdge, surface, limb);
        col += mix(vec3(1.0, 0.82, 0.42), vec3(0.94, 0.98, 1.0), 0.35) * coronaRim * (1.15 + 0.25 * flarePulse);

        gl_FragColor = vec4(col * (1.08 + limb * 0.36), 1.0);
      }
    `,
  });

export const createSunCoreMaterial = createArtificialStarMaterial;

/**
 * [Shader 1b] Artificial Star Outer Corona Halo ShaderMaterial (BackSide Additive Fresnel + Solar Streamers)
 */
export const createCoronaMaterial = (rgb: [number, number, number]): ShaderMaterial =>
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
        float facing = max(0.0, -dot(normalize(vNormalView), normalize(vViewDir)));
        float glow = pow(facing, 2.8);
        vec3 dir = normalize(vLocalPos);
        float ang = atan(dir.y, dir.x);
        float streamers = 0.76 + 0.24 * sin(ang * 9.0 + dir.z * 6.0 + uTime * 1.25)
                                      * cos(ang * 13.0 - uTime * 0.85);
        vec3 base = vec3(${rgb[0].toFixed(2)}, ${rgb[1].toFixed(2)}, ${rgb[2].toFixed(2)});
        vec3 hotInner = mix(base, vec3(1.0, 0.98, 0.92), clamp(glow * 1.4, 0.0, 1.0));
        float alpha = glow * streamers * 0.92;
        gl_FragColor = vec4(hotInner * 1.38, clamp(alpha, 0.0, 0.96));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: BackSide,
  });

/**
 * [Shader 2] Terraforming Biosphere & Night-Side Brass City Light Grid ShaderMaterial (Tier 7~8)
 * - Procedural elevation biomes: deep ocean teal, coastal turquoise, jade-ochre continents, alpine snowcaps
 * - Night-side brushed-brass city illumination grid on dark shadow regions
 * - Thin atmospheric scattering Fresnel rim
 */
export const createBiosphereMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new Vector3(0.65, 0.62, 0.44).normalize() },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = position;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 p = vLocalPos * 1.25;
        float elev = fbm3D(p + vec3(1.4, 0.7, -0.9));
        float moisture = fbm3D(p * 1.9 + vec3(-2.1, 3.3, 1.2));

        // Elevation-based biome colors
        vec3 deepOcean = vec3(0.04, 0.22, 0.30);
        vec3 shallowTeal = vec3(0.11, 0.44, 0.48);
        vec3 jadeForest = vec3(0.18, 0.52, 0.38);
        vec3 ochreSteppe = vec3(0.56, 0.49, 0.31);
        vec3 alpineRock = vec3(0.42, 0.46, 0.45);
        vec3 snowPeak = vec3(0.90, 0.95, 0.97);

        vec3 landCol = mix(jadeForest, ochreSteppe, smoothstep(0.36, 0.68, moisture));
        vec3 surface = mix(deepOcean, shallowTeal, smoothstep(0.34, 0.48, elev));
        float isLand = smoothstep(0.46, 0.52, elev);
        surface = mix(surface, landCol, isLand);
        surface = mix(surface, alpineRock, smoothstep(0.66, 0.76, elev));
        surface = mix(surface, snowPeak, smoothstep(0.76, 0.85, elev));

        // Subtle animated cloud wisps drifting across biosphere
        float cloud = smoothstep(0.58, 0.78, fbm3D(p * 1.6 + vec3(uTime * 0.04, 0.0, -uTime * 0.03)));
        surface = mix(surface, vec3(0.92, 0.96, 0.98), cloud * 0.26);

        // Day / Night terminator shading
        vec3 sunDir = normalize(uSunDir);
        float ndotl = dot(normalize(vWorldNormal), sunDir);
        float dayFactor = smoothstep(-0.18, 0.42, ndotl);
        float nightFactor = smoothstep(0.16, -0.32, ndotl);

        // Specular glint on open ocean water
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float oceanMask = 1.0 - isLand;
        float waterGlint = pow(max(ndotv, 0.0), 4.0) * oceanMask * dayFactor * 0.24;

        // Night-side brushed-brass city illumination grid on habitable lowland/coastal continents
        float habitable = isLand * (1.0 - smoothstep(0.68, 0.78, elev));
        vec3 g = abs(fract(vLocalPos * 7.5) - 0.5);
        float roadGrid = smoothstep(0.38, 0.49, max(g.x, g.z));
        float cityCluster = smoothstep(0.48, 0.72, noise3D(vLocalPos * 3.8 + vec3(4.2)));
        float shimmer = 0.86 + 0.14 * sin(uTime * 2.2 + vLocalPos.x * 11.0 + vLocalPos.z * 9.0);
        float cityGlow = habitable * cityCluster * (0.35 + 0.65 * roadGrid) * nightFactor * shimmer;

        vec3 litSurface = surface * (0.24 + 0.92 * dayFactor) + vec3(0.32, 0.68, 0.74) * waterGlint;
        vec3 brassLights = vec3(0.94, 0.76, 0.40) * cityGlow * 1.45;

        // Thin atmospheric scattering Fresnel rim
        float atmoFresnel = pow(1.0 - ndotv, 2.9);
        vec3 atmoCol = mix(vec3(0.28, 0.72, 0.68), vec3(0.86, 0.95, 0.98), dayFactor) * atmoFresnel * 0.72;

        gl_FragColor = vec4(litSurface + brassLights + atmoCol, 1.0);
      }
    `,
    side: DoubleSide,
  });

/**
 * [Shader 3] Non-Euclidean Phase Interference ShaderMaterial (Tier 10~12)
 * Translucent deep-teal glass substrate overlaid with view-angle & 3D wave interference
 * across jade (#4ea885), brushed brass (#e0be72), and pure white (#f4fbff),
 * with intense energy condensation along grazing edges and phase lattices.
 */
export const createNonEuclideanPhaseMaterial = (
  opacity = 0.76,
  phaseShift = 0,
): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uPhaseShift: { value: phaseShift },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uPhaseShift;
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec2 vUv;

      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.0);
        float sharpEdge = pow(1.0 - ndotv, 4.2);

        // 3D standing & traveling non-Euclidean phase waves
        float wave1 = sin(vLocalPos.x * 3.8 + vLocalPos.y * 2.9 - uTime * 1.9 + uPhaseShift);
        float wave2 = cos(vLocalPos.z * 4.4 - vLocalPos.y * 3.1 + uTime * 1.4 - uPhaseShift);
        float interference = 0.5 + 0.5 * sin((1.0 - ndotv) * 11.0 + (wave1 + wave2) * 1.8 - uTime * 1.3);

        // Fine geodesic contour lattice
        float gx = abs(fract(vLocalPos.x * 2.4 + uTime * 0.16) - 0.5);
        float gy = abs(fract(vLocalPos.y * 2.4 - uTime * 0.14) - 0.5);
        float gz = abs(fract(vLocalPos.z * 2.4 + uTime * 0.12) - 0.5);
        float lattice = smoothstep(0.455, 0.495, max(max(gx, gy), gz));

        // Translucent deep-teal glass base + Jade (#4ea885) / Brushed Brass (#e0be72) / Pure White
        vec3 deepTealGlass = vec3(0.04, 0.17, 0.21);
        vec3 jadeCol = vec3(0.306, 0.659, 0.522);
        vec3 brassCol = vec3(0.878, 0.745, 0.447);
        vec3 pureWhite = vec3(0.96, 0.99, 1.0);

        vec3 bandCol = mix(jadeCol, brassCol, interference);
        vec3 col = mix(deepTealGlass, bandCol, 0.34 + fresnel * 0.66);
        // Energy condensation along grazing edges & wave crests
        float crest = pow(0.5 + 0.5 * (wave1 * wave2), 2.6);
        col = mix(col, pureWhite, clamp(sharpEdge * 0.92 + crest * 0.32, 0.0, 1.0));
        col += mix(jadeCol, brassCol, 0.45) * lattice * (0.42 + 0.68 * fresnel);

        float alpha = clamp(uOpacity * (0.24 + fresnel * 0.74 + sharpEdge * 0.45 + lattice * 0.32), 0.12, 0.97);
        gl_FragColor = vec4(col * (1.22 + sharpEdge * 0.65), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

export const createMetricResonanceMaterial = createNonEuclideanPhaseMaterial;

/**
 * [Shader 4a] Pure-White Event Horizon ShaderMaterial (Tier 12 central sphere).
 */
export const createWhiteHorizonMaterial = (): ShaderMaterial =>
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
        float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
        float rim = pow(1.0 - ndotv, 2.2);
        float photonRing = exp(-abs(ndotv - 0.24) * 14.0);
        float harmonic = 0.5 + 0.5 * sin(vLocalPos.y * 9.0 - uTime * 3.2 + atan(vLocalPos.z, vLocalPos.x) * 4.0);

        vec3 pureWhite = vec3(0.99, 0.995, 1.0);
        vec3 jadeBrass = mix(vec3(0.31, 0.66, 0.52), vec3(0.88, 0.75, 0.45), harmonic);

        vec3 col = mix(pureWhite, jadeBrass, rim * 0.52);
        col += vec3(1.0, 0.96, 0.86) * photonRing * 0.65;
        gl_FragColor = vec4(col * (1.32 + 0.16 * harmonic), 1.0);
      }
    `,
  });

/**
 * [Shader 4b] View-Angle Einstein Gravitational Lensing Halo ShaderMaterial (Tier 12)
 * Renders concentric Einstein refraction rings, gravitationally bent orbital ring arcs,
 * and tangentially sheared background starlight streaks reacting to camera view direction.
 */
export const createEinsteinLensingHaloMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uViewAngle: { value: 0 },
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
      uniform float uViewAngle;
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
        if (r > 1.0 || r < 0.14) discard;

        float theta = atan(p.y, p.x);

        // View-angle dependent gravitational shear warping Einstein ring arcs
        float shear = 0.045 * cos(theta * 2.0 + uViewAngle * 2.0 - uTime * 0.5);
        float rPrimary = 0.44 + shear;
        float rSecondary = 0.68 - shear * 0.8;
        float rOuter = 0.88;

        float ring1 = exp(-abs(r - rPrimary) * 32.0) * (0.68 + 0.32 * abs(sin(theta * 2.0 + uViewAngle)));
        float ring2 = exp(-abs(r - rSecondary) * 26.0) * (0.58 + 0.42 * abs(cos(theta * 3.0 - uTime * 0.7 + uViewAngle)));
        float ring3 = exp(-abs(r - rOuter) * 24.0) * (0.48 + 0.52 * sin(theta * 6.0 - uTime * 0.9));

        // Bent background starlight & refracted brass orbital arcs
        float bend = 0.24 / (abs(r - rPrimary) + 0.08);
        float warpedTheta = theta + bend * 0.4 + uViewAngle * 0.35 + uTime * 0.03;
        float bandIdx = floor(r * 26.0);
        float bandFrac = fract(r * 26.0);
        float cellIdx = floor((warpedTheta + 3.14159265) * 4.8);
        float h = hash12(vec2(bandIdx, cellIdx));
        float arcRad = smoothstep(0.48, 0.0, abs(bandFrac - 0.5)) * smoothstep(0.74, 0.98, h);
        float cellFrac = fract((warpedTheta + 3.14159265) * 4.8);
        float arcAng = smoothstep(0.0, 0.24, cellFrac) * smoothstep(1.0, 0.72, cellFrac);
        float bentStars = arcRad * arcAng * smoothstep(0.24, 0.48, r) * smoothstep(0.98, 0.66, r);

        float outerMask = smoothstep(1.0, 0.74, r) * smoothstep(0.16, 0.34, r);
        float wave = 0.5 + 0.5 * sin(r * 34.0 - uTime * 2.6 + sin(theta * 4.0 + uViewAngle) * 1.1);

        vec3 brassArc = vec3(0.88, 0.75, 0.45);
        vec3 jadeShift = vec3(0.31, 0.66, 0.52);
        vec3 pureWhite = vec3(0.98, 0.99, 1.0);

        vec3 tint = mix(brassArc, jadeShift, 0.5 + 0.5 * cos(theta - uViewAngle));
        float energy = (ring1 * 1.25 + ring2 * 0.95 + ring3 * 0.75 + bentStars * 1.45 + wave * outerMask * 0.22) * uBoost;
        vec3 col = mix(tint, pureWhite, clamp(ring1 * 0.9 + ring2 * 0.55 + bentStars * 0.85, 0.0, 1.0));
        col *= 1.2 + 0.28 * wave;

        float alpha = clamp(energy * outerMask * 0.9 + (ring1 + ring2 + ring3) * 0.58, 0.0, 0.95);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

export const createAcceleratorBeamMaterial = (
  colorAHex: number,
  colorBHex: number,
  pulseSpeed = 7.5,
): ShaderMaterial => {
  const colA = new Color(colorAHex);
  const colB = new Color(colorBHex);
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: colA },
      uColorB: { value: colB },
      uSpeed: { value: pulseSpeed },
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
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uSpeed;
      varying vec2 vUv;
      void main() {
        float wave1 = 0.5 + 0.5 * sin(vUv.x * 18.84955 - uTime * uSpeed);
        float wave2 = 0.5 + 0.5 * sin(vUv.x * 37.69911 + uTime * uSpeed * 0.65);
        float streak = pow(wave1, 2.2) * 0.72 + pow(wave2, 3.0) * 0.45;
        vec3 col = mix(uColorA, uColorB, clamp(streak, 0.0, 1.0));
        float alpha = 0.36 + streak * 0.62;
        gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
};

export const createLinearPlasmaMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-vp.xyz);
        gl_Position = projectionMatrix * vp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float bands = 0.5 + 0.5 * sin(vUv.y * 28.0 - uTime * 9.0);
        float pulse = 0.86 + 0.14 * sin(uTime * 5.2 + vUv.y * 8.0);
        vec3 jade = vec3(0.31, 0.78, 0.64);
        vec3 whiteHot = vec3(0.94, 0.98, 1.0);
        vec3 col = mix(jade, whiteHot, pow(ndotv, 1.2) * (0.62 + bands * 0.38)) * pulse * 1.45;
        gl_FragColor = vec4(col, 0.92);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

export const createPhotonPrismMaterial = (): ShaderMaterial =>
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
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.2);
        float phase = 0.5 + 0.5 * sin(vLocalPos.y * 8.0 + uTime * 2.4);
        vec3 pureWhite = vec3(0.95, 0.98, 1.0);
        vec3 prismEdge = mix(vec3(0.31, 0.66, 0.52), vec3(0.88, 0.75, 0.45), phase);
        vec3 col = mix(pureWhite, prismEdge, fresnel * 0.78) * 1.32;
        gl_FragColor = vec4(col, 0.96);
      }
    `,
    transparent: true,
    side: DoubleSide,
  });

/**
 * Vertical Dimensional Rift shader (shared by MetricRiftObject and Epoch IV).
 */
export const createVerticalRiftMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new Color(0x4ea885) },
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
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float yFade = smoothstep(1.0, 0.14, abs(p.y));
        float jitter = sin(p.y * 14.0 - uTime * 4.5) * 0.045 + cos(p.y * 23.0 + uTime * 3.1) * 0.025;
        float width = max(0.03, (1.0 - abs(p.y) * 0.92) * 0.42);
        float dist = abs(p.x + jitter) / width;

        float whiteCore = smoothstep(0.55, 0.0, dist) * yFade;
        float edgeGlow = smoothstep(1.65, 0.15, dist) * yFade;
        float crackle = 0.84 + 0.16 * sin(p.y * 32.0 + uTime * 9.0);

        vec3 outerCol = mix(vec3(0.88, 0.75, 0.45), uTint, 0.5 + 0.5 * sin(p.y * 5.0 - uTime * 2.0));
        vec3 col = mix(outerCol, vec3(1.0, 1.0, 1.0), clamp(whiteCore * 1.35, 0.0, 1.0)) * crackle * 1.65;
        float alpha = clamp(edgeGlow * 0.85 + whiteCore * 0.95, 0.0, 1.0);
        if (alpha < 0.03) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });

export const createDimensionalMirrorMaterial = (): ShaderMaterial =>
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
        vec3 whiteCore = vec3(0.95, 0.98, 1.0);
        vec3 jadeEdge = vec3(0.31, 0.66, 0.52);
        vec3 brassWave = vec3(0.88, 0.75, 0.45);
        vec3 prism = mix(jadeEdge, brassWave, 0.5 + 0.5 * sin(ang * 3.0 + uTime));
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

export type SharedHullPalette = {
  textures: ProceduralTextureBundle;
  primaryHull: MeshStandardMaterial;
  secondaryArmor: MeshStandardMaterial;
  darkFrame: MeshStandardMaterial;
  ceramicArmor: MeshStandardMaterial;
  goldTrim: MeshStandardMaterial;
  obsidianArmor: MeshStandardMaterial;
  platinumTrim: MeshStandardMaterial;
  biodomeGlass: MeshStandardMaterial;
  bridgeGlow: MeshStandardMaterial;
  emeraldTerrain: MeshStandardMaterial;
  oceanCanal: MeshStandardMaterial;
  jadeGlow: MeshStandardMaterial;
  platinumGlow: MeshStandardMaterial;
  cyanGlow: MeshStandardMaterial;
  amberGlow: MeshStandardMaterial;
  violetGlow: MeshStandardMaterial;
  hullEdge: LineBasicMaterial;
  brassEdge: LineBasicMaterial;
  jadeEdge: LineBasicMaterial;
  cyanEdge: LineBasicMaterial;
  amberEdge: LineBasicMaterial;
  violetEdge: LineBasicMaterial;
  platinumEdge: LineBasicMaterial;
  flameMaterial: ShaderMaterial;
  linearPlasmaMaterial: ShaderMaterial;
  sunCoreMaterial: ShaderMaterial;
  biosphereMaterial: ShaderMaterial;
  metricResonanceMaterial: ShaderMaterial;
  whiteHorizonMaterial: ShaderMaterial;
  photonPrismMaterial: ShaderMaterial;
  verticalRiftMaterial: ShaderMaterial;
  portalMirrorMaterial: ShaderMaterial;
  voyageBeamMaterial: ShaderMaterial;
  arkBeamMaterial: ShaderMaterial;
  allMaterials: ReadonlySet<MeshStandardMaterial | LineBasicMaterial | ShaderMaterial>;
  allTextures: ReadonlySet<Texture>;
  dispose: () => void;
};

/**
 * Factory creating the shared observatory/hard-SF PBR hull material & shader palette once per viewport.
 */
export const createSharedHullPalette = (): SharedHullPalette => {
  const textures = createProceduralTextureBundle();

  const primaryHull = makeHullMaterial(0x1a242b, 0.78, 0.44, {
    bumpMap: textures.armorBumpMap,
    bumpScale: 0.04,
    roughnessMap: textures.armorRoughnessMap,
    emissive: 0x060b0f,
    emissiveIntensity: 0.6,
  });
  const secondaryArmor = makeHullMaterial(0x2c3b46, 0.72, 0.46, {
    bumpMap: textures.armorBumpMap,
    bumpScale: 0.032,
    roughnessMap: textures.armorRoughnessMap,
  });
  const darkFrame = makeHullMaterial(0x121920, 0.82, 0.52, {
    bumpMap: textures.armorBumpMap,
    bumpScale: 0.024,
  });
  const ceramicArmor = makeHullMaterial(0x7c8e99, 0.48, 0.44, {
    bumpMap: textures.armorBumpMap,
    bumpScale: 0.028,
    roughnessMap: textures.armorRoughnessMap,
  });
  const goldTrim = makeHullMaterial(0xcfa95b, 0.88, 0.28, {
    bumpMap: textures.brassBumpMap,
    bumpScale: 0.024,
    roughnessMap: textures.brassRoughnessMap,
    emissive: 0x241a08,
    emissiveIntensity: 0.25,
  });
  const obsidianArmor = makeHullMaterial(0x131a21, 0.86, 0.24, {
    bumpMap: textures.armorBumpMap,
    bumpScale: 0.03,
    roughnessMap: textures.armorRoughnessMap,
    emissive: 0x05090d,
    emissiveIntensity: 0.5,
  });
  const platinumTrim = makeHullMaterial(0xe8f4f8, 0.94, 0.14, {
    bumpMap: textures.brassBumpMap,
    bumpScale: 0.012,
    roughnessMap: textures.brassRoughnessMap,
    emissive: 0x162228,
    emissiveIntensity: 0.28,
  });

  const biodomeGlass = makeBiodomeGlassMaterial();
  const bridgeGlow = makeEmissiveHullMaterial(0xe8f4f8, 0x4ea885, 1.55, 0.18);
  const emeraldTerrain = makeHullMaterial(0x8bb8a2, 0.14, 0.78, {
    map: textures.continentColorMap,
    bumpMap: textures.continentBumpMap,
    bumpScale: 0.055,
  });
  const oceanCanal = makeEmissiveHullMaterial(0x246b7c, 0x124252, 0.72, 0.2);
  const jadeGlow = makeEmissiveHullMaterial(0x8af0c8, 0x4ea885, 1.65, 0.2);
  const platinumGlow = makeEmissiveHullMaterial(0xe8f4f8, 0xcce8f0, 1.7, 0.16);
  const cyanGlow = makeEmissiveHullMaterial(0x8de4dc, 0x4ea885, 1.5, 0.2);
  const amberGlow = makeEmissiveHullMaterial(0xf2d992, 0xe0be72, 1.48, 0.22);
  const violetGlow = makeEmissiveHullMaterial(0xdbe8f8, 0x6ea8c8, 1.5, 0.22);

  const hullEdge = new LineBasicMaterial({ color: 0x4d6878, transparent: true, opacity: 0.44 });
  const brassEdge = new LineBasicMaterial({ color: 0xe0be72, transparent: true, opacity: 0.74 });
  const jadeEdge = new LineBasicMaterial({ color: 0x4ea885, transparent: true, opacity: 0.76 });
  const cyanEdge = new LineBasicMaterial({ color: 0x67cdb8, transparent: true, opacity: 0.68 });
  const amberEdge = new LineBasicMaterial({ color: 0xe0be72, transparent: true, opacity: 0.72 });
  const violetEdge = new LineBasicMaterial({ color: 0x9ec8dc, transparent: true, opacity: 0.7 });
  const platinumEdge = new LineBasicMaterial({ color: 0xe8f4f8, transparent: true, opacity: 0.82 });

  const flameMaterial = createFlameShaderMaterial();
  const linearPlasmaMaterial = createLinearPlasmaMaterial();
  const sunCoreMaterial = createArtificialStarMaterial();
  const biosphereMaterial = createBiosphereMaterial();
  const metricResonanceMaterial = createNonEuclideanPhaseMaterial(0.76, 0);
  const whiteHorizonMaterial = createWhiteHorizonMaterial();
  const photonPrismMaterial = createPhotonPrismMaterial();
  const verticalRiftMaterial = createVerticalRiftMaterial();
  const portalMirrorMaterial = createDimensionalMirrorMaterial();
  const voyageBeamMaterial = createAcceleratorBeamMaterial(0x4ea885, 0xe8f4f8, 8.2);
  const arkBeamMaterial = createAcceleratorBeamMaterial(0xe0be72, 0xfff6d8, 6.2);

  const allMaterials = new Set<MeshStandardMaterial | LineBasicMaterial | ShaderMaterial>([
    primaryHull,
    secondaryArmor,
    darkFrame,
    ceramicArmor,
    goldTrim,
    obsidianArmor,
    platinumTrim,
    biodomeGlass,
    bridgeGlow,
    emeraldTerrain,
    oceanCanal,
    jadeGlow,
    platinumGlow,
    cyanGlow,
    amberGlow,
    violetGlow,
    hullEdge,
    brassEdge,
    jadeEdge,
    cyanEdge,
    amberEdge,
    violetEdge,
    platinumEdge,
    flameMaterial,
    linearPlasmaMaterial,
    sunCoreMaterial,
    biosphereMaterial,
    metricResonanceMaterial,
    whiteHorizonMaterial,
    photonPrismMaterial,
    verticalRiftMaterial,
    portalMirrorMaterial,
    voyageBeamMaterial,
    arkBeamMaterial,
  ]);
  const allTextures = new Set<Texture>(textures.allTextures);

  return {
    textures,
    primaryHull,
    secondaryArmor,
    darkFrame,
    ceramicArmor,
    goldTrim,
    obsidianArmor,
    platinumTrim,
    biodomeGlass,
    bridgeGlow,
    emeraldTerrain,
    oceanCanal,
    jadeGlow,
    platinumGlow,
    cyanGlow,
    amberGlow,
    violetGlow,
    hullEdge,
    brassEdge,
    jadeEdge,
    cyanEdge,
    amberEdge,
    violetEdge,
    platinumEdge,
    flameMaterial,
    linearPlasmaMaterial,
    sunCoreMaterial,
    biosphereMaterial,
    metricResonanceMaterial,
    whiteHorizonMaterial,
    photonPrismMaterial,
    verticalRiftMaterial,
    portalMirrorMaterial,
    voyageBeamMaterial,
    arkBeamMaterial,
    allMaterials,
    allTextures,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      allTextures.forEach((t) => t.dispose());
    },
  };
};
