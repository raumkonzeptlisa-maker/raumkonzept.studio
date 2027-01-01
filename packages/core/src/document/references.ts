import type { ProjectDocument, TableName } from './schema';

/** Ein Verweis von einem Objekt auf ein anderes. */
export interface Reference {
  table: TableName;
  id: string;
  field: string;
  targetTable: string;
  targetId: string;
}

/** Alle Verweise eines Objekts. Neue Verweisfelder werden nur hier eingetragen. */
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
  return (['projects', 'rooms', 'placements'] as const).flatMap((table) =>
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
