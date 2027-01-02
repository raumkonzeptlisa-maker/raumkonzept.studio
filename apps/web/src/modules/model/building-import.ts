import {
  buildingCommand,
  newId,
  type BuildingImport,
  type Command,
  type ProjectDocument,
} from '@interior-studio/core';
import type { IfcBuilding, ProjectFiles } from '@interior-studio/io';
import { readModel } from '@interior-studio/render/model';
import { rawMeshesToGlb } from '@interior-studio/render/mesh-file';

type Rest = NonNullable<IfcBuilding['levels'][number]['rest']>;
export interface StoredRest {
  name: string;
  sha256: string;
  size: Rest['size'];
  origin: Rest['origin'];
}

/** Nimmt alle übrigen Teile als eine Modelldatei je Geschoss ins Projekt auf. */
export async function storeRests(
  building: IfcBuilding,
  title: string,
  files: ProjectFiles,
  projectId: string,
): Promise<(StoredRest | undefined)[]> {
  const ready = [];
  // Erst alle umwandeln, dann aufnehmen: Ein zu großes Modell lässt so keine Reste zurück.
  for (const { name: level, rest } of building.levels) {
    if (!rest) {
      ready.push(undefined);
      continue;
    }
    const bytes = await rawMeshesToGlb(rest.meshes);
    const { size } = await readModel(bytes.buffer);
    ready.push({ bytes, size, origin: rest.origin, name: `${title} ${level}`.slice(0, 150) });
  }
  const stored: (StoredRest | undefined)[] = [];
  for (const entry of ready) {
    if (!entry) {
      stored.push(undefined);
      continue;
    }
    const { bytes, name, size, origin } = entry;
    const { sha256 } = await files.add(
      projectId,
      `${name.replace(/[\\/:*?"<>|]/g, ' ')}.glb`,
      new Blob([bytes]),
    );
    stored.push({ name, sha256, size, origin });
  }
  return stored;
}

/** Ein einziger Schritt für das ganze Gebäude, damit Rückgängig es auch ganz entfernt. */
export function importCommand(
  document: ProjectDocument,
  building: IfcBuilding,
  rests: readonly (StoredRest | undefined)[] = [],
): BuildingImport {
  const result = buildingCommand(document, building.levels, newId);
  const own = result.command.type === 'together' ? result.command.commands : [];
  const bodies = building.levels.flatMap((level, index): Command[] => {
    const rest = rests[index];
    const levelId = result.levelIds[index];
    if (!rest || levelId === undefined) return [];
    const { name, sha256, size, origin } = rest;
    return [
      {
        type: 'addBody',
        id: newId(),
        definitionId: newId(),
        definition: { kind: 'model', name, size, sha256 },
        levelId,
        // Ein Körper steht an der Mitte seiner Grundfläche.
        position: [origin[0] + size[0] / 2, origin[1] + size[1] / 2, origin[2]],
        rotation: 0,
      },
    ];
  });
  return { ...result, command: { type: 'together', commands: [...own, ...bodies] } };
}
