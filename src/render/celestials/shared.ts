import {
  Group,
  LineSegments,
  Mesh,
  Points,
} from 'three';
import type { BufferGeometry, Material } from 'three';

export const disposeGroupResources = (group: Group): void => {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();

  group.traverse((object) => {
    if (object instanceof Mesh || object instanceof LineSegments || object instanceof Points) {
      geometries.add(object.geometry);
      const objectMaterials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      objectMaterials.forEach((material) => materials.add(material));
    }
  });

  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  group.clear();
};
