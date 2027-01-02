import type { ProjectDocument, TableName } from './schema';

/** Ein Verweis von einem Objekt auf ein anderes. */
export interface Reference {
  table: TableName;
  id: string;
  field: string;
  targetTable: string;
  targetId: string;
}

/**
 * Alle Verweise eines Objekts. Neue Verweisfelder werden nur hier eingetragen. Wandseiten eines
 * Raums und Anker eines Maßes fehlen bewusst: Ohne ihre Wand sind beide offen, nicht ungültig.
 */
export function referencesOf(document: ProjectDocument, table: TableName, id: string): Reference[] {
  const result: Reference[] = [];
  const add = (field: string, targetTable: string, targetId: string | undefined) => {
    if (targetId !== undefined) result.push({ table, id, field, targetTable, targetId });
  };
  if (table === 'projects') {
    add('clientId', 'clients', document.entities.projects[id]?.clientId);
  }
  if (table === 'rooms') {
    add('levelId', 'levels', document.entities.rooms[id]?.levelId);
    add('floorMaterialId', 'materials', document.entities.rooms[id]?.floorMaterialId);
  }
  if (table === 'walls') {
    add('levelId', 'levels', document.entities.walls[id]?.levelId);
    add('materialId', 'materials', document.entities.walls[id]?.materialId);
  }
  if (table === 'openings') {
    add('wallId', 'walls', document.entities.openings[id]?.wallId);
  }
  if (table === 'dimensions') {
    add('levelId', 'levels', document.entities.dimensions[id]?.levelId);
  }
  if (table === 'views') {
    add('levelId', 'levels', document.entities.views[id]?.levelId);
  }
  if (table === 'materials')
    add('productId', 'products', document.entities.materials[id]?.productId);
  if (table === 'boards')
    for (const item of document.entities.boards[id]?.items ?? [])
      add('items.productId', 'products', item.productId);
  if (table === 'presentations')
    for (const item of document.entities.presentations[id]?.items ?? [])
      add('items.boardId', 'boards', item.boardId);
  if (table === 'underlays') add('levelId', 'levels', document.entities.underlays[id]?.levelId);
  if (table === 'lights') {
    add('levelId', 'levels', document.entities.lights[id]?.levelId);
    add('productId', 'products', document.entities.lights[id]?.productId);
  }
  if (table === 'definitions') {
    const definition = document.entities.definitions[id];
    if (definition && definition.kind !== 'mesh')
      add('productId', 'products', definition.productId);
    if (definition?.kind === 'box' || definition?.kind === 'mesh')
      add('materialId', 'materials', definition.materialId);
    if (definition?.kind === 'furniture' || definition?.kind === 'model')
      for (const [slot, materialId] of Object.entries(definition.materials ?? {}))
        add(`materials.${slot}`, 'materials', materialId);
  }
  if (table === 'placements') {
    const placement = document.entities.placements[id];
    add('levelId', 'levels', placement?.levelId);
    add('hostId', 'placements', placement?.hostId);
    if (placement && 'definitionId' in placement.ref) {
      add('ref.definitionId', 'definitions', placement.ref.definitionId);
    }
  }
  return result;
}

export function allReferences(document: ProjectDocument): Reference[] {
  return (
    [
      'projects',
      'rooms',
      'walls',
      'openings',
      'dimensions',
      'materials',
      'boards',
      'presentations',
      'underlays',
      'lights',
      'definitions',
      'placements',
      'views',
    ] as const
  ).flatMap((table) =>
    Object.keys(document.entities[table]).flatMap((id) => referencesOf(document, table, id)),
  );
}

export function targetExists(document: ProjectDocument, reference: Reference): boolean {
  const tables: Record<string, object | undefined> = document.entities;
  const target = tables[reference.targetTable];
  return target !== undefined && Object.hasOwn(target, reference.targetId);
}

/** Jede verwendete Produktrevision muss in catalogPins festgehalten sein. */
export function hasPin(document: ProjectDocument, placementId: string): boolean {
  const ref = document.entities.placements[placementId]?.ref;
  if (!ref || 'definitionId' in ref) return true;
  return document.catalogPins.some(
    (pin) => pin.kind === 'product' && pin.id === ref.id && pin.rev === ref.rev,
  );
}
