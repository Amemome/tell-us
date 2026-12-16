import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';

export const STAR_COUNT = 2_600;
export const STAR_BOUND = 420;

export type StarField = {
  points: Points;
  geometry: BufferGeometry;
  material: ShaderMaterial;
};

export type NebulaBackdrop = {
  mesh: Mesh;
  geometry: SphereGeometry;
  material: ShaderMaterial;
};

export const createNebulaBackdrop = (): NebulaBackdrop => {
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
        vec3 deepVoid = vec3(0.014, 0.028, 0.032);
        vec3 tealNebula = vec3(0.032, 0.088, 0.098);
        vec3 brassDust = vec3(0.11, 0.088, 0.045);
        vec3 color = deepVoid;
        color += tealNebula * dust * (0.45 + galacticPlane * 0.72);
        color += brassDust * smoothstep(0.42, 0.88, n2) * galacticPlane * 0.72;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
    side: BackSide,
    depthWrite: false,
  });
  return { mesh: new Mesh(geometry, material), geometry, material };
};

export const createStarField = (): StarField => {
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
