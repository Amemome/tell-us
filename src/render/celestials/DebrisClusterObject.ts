import {
  Color,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from 'three';
import type { Camera } from 'three';
import { disposeGroupResources } from './shared';

export type DebrisVariant = 'debris-field' | 'ice-comet' | 'ore-asteroid';

const CHUNK_COUNT = 42;

export class DebrisClusterObject extends Group {
  private readonly mesh: InstancedMesh;
  private readonly material: MeshStandardMaterial;

  constructor() {
    super();

    this.material = new MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.35,
      roughness: 0.72,
      flatShading: true,
    });

    this.mesh = new InstancedMesh(
      new DodecahedronGeometry(0.24, 0),
      this.material,
      CHUNK_COUNT,
    );

    const dummy = new Object3D();
    for (let i = 0; i < CHUNK_COUNT; i += 1) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / CHUNK_COUNT);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = i === 0 ? 0 : 0.45 + ((i * 19) % 100) / 100 * 1.15;

      dummy.position.set(
        Math.sin(phi) * Math.cos(theta) * r,
        Math.cos(phi) * r * 0.72,
        Math.sin(phi) * Math.sin(theta) * r,
      );
      dummy.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      const s = i === 0 ? 2.4 : 0.45 + ((i * 13) % 10) * 0.11;
      dummy.scale.set(s * 1.1, s * 0.85, s);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.add(this.mesh);
    this.setVariant('debris-field');
  }

  setVariant(variant: DebrisVariant): void {
    const color = new Color();
    if (variant === 'ice-comet') {
      this.material.emissive.setHex(0x0b3a4a);
      this.material.emissiveIntensity = 0.55;
      this.material.roughness = 0.28;
    } else if (variant === 'ore-asteroid') {
      this.material.emissive.setHex(0x3a2006);
      this.material.emissiveIntensity = 0.45;
      this.material.roughness = 0.52;
    } else {
      this.material.emissive.setHex(0x000000);
      this.material.emissiveIntensity = 0;
      this.material.roughness = 0.78;
    }

    for (let i = 0; i < CHUNK_COUNT; i += 1) {
      const jitter = ((i * 17) % 10) * 0.025;
      if (variant === 'ice-comet') {
        color.setRGB(0.56 + jitter, 0.84 + jitter * 0.5, 0.94);
      } else if (variant === 'ore-asteroid') {
        color.setRGB(0.76 + jitter, 0.52 + jitter, 0.24 + jitter * 0.5);
      } else {
        color.setRGB(0.48 + jitter, 0.46 + jitter, 0.42 + jitter);
      }
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(_dt: number, elapsedTime: number, _camera: Camera): void {
    this.rotation.y = elapsedTime * 0.14;
    this.rotation.x = Math.sin(elapsedTime * 0.2) * 0.08;
  }

  dispose(): void {
    disposeGroupResources(this);
  }
}