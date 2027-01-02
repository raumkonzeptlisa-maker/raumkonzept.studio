import type { Point3 } from '@interior-studio/core';

/** Dreiecke aus einer fremden Datei, in Millimetern und mit Z nach oben. */
export interface RawMesh {
  name: string;
  /** Drei Zahlen je Ecke. */
  positions: Float32Array<ArrayBuffer>;
  normals?: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  /** Rot, Grün, Blau und Deckkraft von 0 bis 1. */
  color: [number, number, number, number];
}

export function boundsOfMeshes(meshes: readonly RawMesh[]): { min: Point3; max: Point3 } {
  const min: Point3 = [Infinity, Infinity, Infinity];
  const max: Point3 = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of meshes)
    for (let i = 0; i < positions.length; i += 1) {
      const axis = (i % 3) as 0 | 1 | 2;
      min[axis] = Math.min(min[axis], positions[i]!);
      max[axis] = Math.max(max[axis], positions[i]!);
    }
  return { min, max };
}
