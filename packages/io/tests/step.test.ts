import {
  createDocument,
  execute,
  exchangeParts,
  FURNITURE_TEMPLATES,
  meshVolume,
  newId,
  planOfLevel,
  startHistory,
  wallsAroundRoom,
  type Command,
  type DefinitionData,
} from '@interior-studio/core';
import { OcctKernel } from 'occt-wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { readStep } from '../src/exchange/step-read';
import { boundsOfMeshes, writeStep, type StepPart } from '../src/index';

const AT = '2027-01-02T09:00:00.000Z';
const encode = (text: string) => new TextEncoder().encode(text);
const level = newId();
let occt: OcctKernel;
beforeAll(async () => {
  occt = await OcctKernel.init();
});

function room(...more: Command[]): StepPart[] {
  const walls = wallsAroundRoom(undefined, [0, 0], [4000, 3000], 240).map((wall) => ({
    ...wall,
    id: newId(),
  }));
  const commands: Command[] = [
    { type: 'addLevel', id: level, name: 'Erdgeschoss', elevation: 0, height: 2600 },
    { type: 'addWalls', levelId: level, walls },
    {
      type: 'addOpening',
      id: newId(),
      opening: {
        kind: 'window',
        wallId: walls[0]!.id,
        offset: 700,
        width: 1200,
        height: 1300,
        sill: 900,
      },
    },
    { type: 'addRoom', id: newId(), levelId: level, name: 'Küche', at: [2000, 1500] },
    {
      type: 'addBody',
      id: newId(),
      definitionId: newId(),
      definition: { kind: 'box', name: 'Schrank', size: [1000, 600, 2000], color: '#804020' },
      levelId: level,
      position: [1500, 1500, 0],
      rotation: 30,
    },
    ...more,
  ];
  const { document } = commands.reduce(
    (all, command) => execute(all, command, AT),
    startHistory(createDocument({ id: newId(), number: '1', title: 'Haus', at: AT })),
  );
  return exchangeParts(planOfLevel(document, level)!, {}).map(({ kind, solids }) => ({
    name: kind === 'body' ? 'Schränkchen' : kind,
    solids,
  }));
}

describe('STEP', () => {
  it('schreibt Körper, die Open CASCADE als geschlossen und gleich groß erkennt', () => {
    const parts = room();
    expect(new Set(parts.map(({ name }) => name))).toEqual(
      new Set(['wall', 'floor', 'glass', 'Schränkchen']),
    );
    const shape = occt.importStep(writeStep(parts, 'Erdgeschoss', AT));
    const solids = occt.getSubShapes(shape, 'solid');
    const meshes = parts.flatMap(({ solids: own }) => own.map(({ mesh }) => mesh));
    expect(solids).toHaveLength(meshes.length);
    expect(solids.every((solid) => occt.isValid(solid))).toBe(true);
    const sorted = (values: number[]) => values.sort((a, b) => a - b);
    const measured = sorted(solids.map((solid) => occt.getVolume(solid)));
    sorted(meshes.map(meshVolume)).forEach((volume, i) => {
      expect(volume).toBeGreaterThan(0);
      expect(measured[i]! / volume).toBeCloseTo(1, 6);
    });
  });

  it('runde Teile und Ausschnitte bleiben geschlossene Körper', () => {
    const parts = room(
      ...(['chair', 'floorLamp', 'worktopCutout'] as const).map((id, i): Command => ({
        type: 'addBody',
        id: newId(),
        definitionId: newId(),
        definition: {
          ...structuredClone(FURNITURE_TEMPLATES[id]),
          kind: 'furniture',
        } as DefinitionData,
        levelId: level,
        position: [9000 + i * 4000, 0, 0],
        rotation: 20,
      })),
    );
    const shape = occt.importStep(writeStep(parts, 'Erdgeschoss', AT));
    const solids = occt.getSubShapes(shape, 'solid');
    expect(solids).toHaveLength(parts.flatMap(({ solids: own }) => own).length);
    expect(solids.every((solid) => occt.isValid(solid))).toBe(true);
  }, 20_000);

  it('liest Namen, Farben und Maße zurück', async () => {
    const meshes = await readStep(encode(writeStep(room(), 'Erdgeschoss', AT)));
    const [cabinet] = meshes.filter(({ name }) => name === 'Schränkchen');
    expect(cabinet!.color.map((value) => Math.round(value * 255))).toEqual([128, 64, 32, 255]);
    const { min, max } = boundsOfMeshes([cabinet!]);
    const wide = 1000 * Math.cos(Math.PI / 6) + 600 * Math.sin(Math.PI / 6);
    expect(max[0] - min[0]).toBeCloseTo(wide, 1);
    expect([min[2], max[2]]).toEqual([0, 2000]);
    expect(boundsOfMeshes(meshes).max[0]).toBeCloseTo(4240, 1);
  });

  it('liest jede Fläche genau einmal', async () => {
    const document = occt.createXCAFDocument();
    document.addShape(occt.makeBox(400, 200, 300), { name: 'Klotz' });
    document.addShape(occt.makeCylinder(50, 300), { name: 'Rolle' });
    const text = document.exportSTEP();
    document.close();
    const [block, roll, ...rest] = await readStep(encode(text));
    expect(rest).toHaveLength(0);
    expect(block!.indices).toHaveLength(36);
    for (const { positions, indices } of [block!, roll!]) {
      expect(Math.max(...indices)).toBe(positions.length / 3 - 1);
      const corners = Array.from({ length: indices.length / 3 }, (_, i) =>
        [...indices.subarray(i * 3, i * 3 + 3)].sort((a, b) => a - b).join(),
      );
      expect(new Set(corners).size).toBe(corners.length);
    }
  });

  it('setzt mehrfach verwendete Bauteile an ihre Stellen', async () => {
    const document = occt.createXCAFDocument();
    const box = occt.makeBox(100, 50, 20);
    const root = document.addShape(occt.makeCompound([occt.makeBox(10, 10, 10)]), {
      assembly: true,
      name: 'Gruppe',
    });
    document.addChild(root, box, { name: 'links', location: { tx: 1000 } });
    document.addChild(root, box, { name: 'rechts', location: { ty: 2000, rz: Math.PI / 2 } });
    const text = document.exportSTEP();
    document.close();
    const meshes = await readStep(encode(text));
    expect(meshes).toHaveLength(3);
    const boxes = meshes.map((mesh) => {
      const { min, max } = boundsOfMeshes([mesh]);
      return [...min, ...max].map(Math.round);
    });
    expect(boxes).toContainEqual([1000, 0, 0, 1100, 50, 20]);
    expect(boxes).toContainEqual([-50, 2000, 0, 0, 2100, 20]);
  });

  it('weist fremde, beschädigte und leere Dateien ab', async () => {
    await expect(readStep(encode('Hallo'))).rejects.toThrow('wrong-format');
    const text = writeStep(room(), 'Erdgeschoss', AT);
    await expect(readStep(encode(text.slice(0, 5000)))).rejects.toThrow('damaged');
    await expect(readStep(encode(writeStep([], 'Leer', AT)))).rejects.toThrow('empty');
  });
});
