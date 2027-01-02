import { beforeAll, describe, expect, it } from 'vitest';
import {
  guessSetup,
  meshFileToGlb,
  openMeshFile,
  rawMeshesToGlb,
  sizeOf,
  type MeshFormat,
} from '../src/mesh-file';
import { ModelError, readModel } from '../src/model';
import { addFileReader } from './file-reader';

beforeAll(addFileReader);

/** Ein Quader als Ecken und Vierecke, wie ihn die Textformate schreiben. */
const corners = ([w, d, h]: [number, number, number]) =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? w : 0, i & 2 ? d : 0, i & 4 ? h : 0]);
const FACES = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
];
const obj = (size: [number, number, number], extra = '') =>
  `${extra}${corners(size)
    .map((at) => `v ${at.join(' ')}`)
    .join('\n')}\n${FACES.map((face) => `f ${face.map((i) => i + 1).join(' ')}`).join('\n')}\n`;
const stl = (size: [number, number, number]) => {
  const at = corners(size);
  const facet = (face: number[]) =>
    `facet normal 0 0 0\nouter loop\n${face.map((i) => `vertex ${at[i]!.join(' ')}`).join('\n')}\nendloop\nendfacet`;
  return `solid x\n${FACES.flatMap(([a, b, c, d]) => [facet([a!, b!, c!]), facet([a!, c!, d!])]).join('\n')}\nendsolid x\n`;
};
const fbx = (size: [number, number, number], scale: number) => `; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXVersion: 7400
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",2
		P: "UnitScaleFactor", "double", "Number", "",${scale}
	}
}
Objects:  {
	Geometry: 1, "Geometry::", "Mesh" {
		Vertices: *24 {
			a: ${corners(size).flat().join(',')}
		}
		PolygonVertexIndex: *24 {
			a: ${FACES.flatMap(([a, b, c, d]) => [a, b, c, -d! - 1]).join(',')}
		}
	}
	Model: 2, "Model::Box", "Mesh" {
		Version: 232
	}
}
Connections:  {
	C: "OO",2,0
	C: "OO",1,2
}
`;
const file = (name: string, content: string) => new File([content], name);
const convert = async (name: MeshFormat, content: string) => {
  const opened = await openMeshFile([file(`schrank.${name}`, content)]);
  const setup = guessSetup(opened, name);
  const glb = await meshFileToGlb(opened, setup);
  return { opened, setup, ...(await readModel(glb.buffer)) };
};

describe('Modelle aus anderen Programmen', () => {
  it('liest OBJ und erkennt Meter', async () => {
    // Y zeigt nach oben, darum stehen Tiefe und Höhe vertauscht in der Datei.
    const { size, setup } = await convert('obj', obj([1.2, 2, 0.6]));
    expect(setup).toEqual({ unit: 1000, up: 'y' });
    expect(size).toEqual([1200, 600, 2000]);
  });

  it('liest STL und erkennt Millimeter mit Z nach oben', async () => {
    const { size, setup, opened } = await convert('stl', stl([1200, 600, 2000]));
    expect(setup).toEqual({ unit: 1, up: 'z' });
    expect(size).toEqual([1200, 600, 2000]);
    expect(opened.triangles).toBe(12);
  });

  it('nimmt bei FBX Einheit und Achse aus der Datei', async () => {
    const { size, setup } = await convert('fbx', fbx([120, 60, 200], 1));
    expect(setup).toEqual({ unit: 10, up: 'y' });
    expect(size).toEqual([1200, 600, 2000]);
    expect((await convert('fbx', fbx([47.2441, 23.622, 78.7402], 2.54))).size).toEqual([
      1200, 600, 2000,
    ]);
  });

  it('rechnet mit der gewählten Einheit und Achse um', async () => {
    const opened = await openMeshFile([file('a.obj', obj([10, 20, 30]))]);
    expect(sizeOf(opened, { unit: 25.4, up: 'z' }).map(Math.round)).toEqual([254, 508, 762]);
    expect(sizeOf(opened, { unit: 10, up: 'y' })).toEqual([100, 300, 200]);
  });

  it('dreht ein Modell um die Hochachse, damit vorn auch vorn ist', async () => {
    // Die Spitze zeigt in der Datei nach +X. Vorn ist in der GLB-Datei +Z.
    const tip = 'v 0 0 0\nv 0 1 0\nv 0 0 1\nv 3 0 0\nf 1 2 3\nf 1 4 2\nf 1 3 4\nf 2 4 3\n';
    const opened = await openMeshFile([file('a.obj', tip)]);
    const glb = await meshFileToGlb(opened, { unit: 1000, up: 'y', turn: -90 });
    expect((await readModel(glb.buffer)).size.map(Math.round)).toEqual([1000, 3000, 1000]);
    const length = new DataView(glb.buffer).getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as {
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min: number[]; max: number[] }[];
    };
    const { min, max } = json.accessors[json.meshes[0]!.primitives[0]!.attributes.POSITION]!;
    // Andersherum gedreht läge die Spitze bei -3.
    expect(min[2]).toBeCloseTo(0);
    expect(max[2]).toBeCloseTo(3);
  });

  it('nennt fehlende Bilder, statt sie aus dem Netz zu laden', async () => {
    const withLibrary = obj([1, 1, 1], 'mtllib a.mtl\nusemtl Holz\n');
    const opened = await openMeshFile([
      file('a.obj', withLibrary),
      file('a.mtl', 'newmtl Holz\nKd 0.8 0.4 0.2\n'),
    ]);
    expect(opened.missing).toEqual([]);
  });

  it('weist leere, beschädigte und fremde Dateien ab', async () => {
    const codeOf = async (name: string, content: string) => {
      try {
        await openMeshFile([file(name, content)]);
      } catch (error) {
        return error instanceof ModelError ? error.code : error;
      }
      return 'kein Fehler';
    };
    expect(await codeOf('a.obj', '# leer\n')).toBe('empty');
    expect(await codeOf('a.fbx', 'Hallo')).toBe('damaged');
    expect(await codeOf('a.3ds', 'Hallo Welt, das ist kein Modell')).not.toBe('kein Fehler');
    expect(await codeOf('a.gltf', '{"asset":')).toBe('damaged');
    expect(await codeOf('a.txt', 'Hallo')).toBe('not-glb');
  });

  it('macht aus Dreiecken eines Gebäudemodells eine lesbare Datei', async () => {
    const positions = new Float32Array([0, 0, 0, 1000, 0, 0, 0, 0, 2000, 0, 500, 0]);
    const glb = await rawMeshesToGlb([
      {
        name: 'Teil',
        positions,
        indices: new Uint32Array([0, 1, 2, 0, 3, 1]),
        color: [1, 0, 0, 1],
      },
    ]);
    expect((await readModel(glb.buffer)).size).toEqual([1000, 500, 2000]);
    await expect(rawMeshesToGlb([])).rejects.toThrow('empty');
  });
});
