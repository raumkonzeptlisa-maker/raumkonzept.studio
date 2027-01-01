import type {
  CatalogPin,
  CatalogRef,
  Client,
  Level,
  Placement,
  Point3,
  Project,
  ProjectDocument,
  Room,
  TableName,
} from './schema';

/** Alles, was ein Kundenverzeichnis über einen Kunden weiß, samt dessen Herkunft. */
export type ClientData = Omit<Client, 'id' | 'type' | 'createdAt' | 'updatedAt'>;

/** `null` entfernt ein freiwilliges Feld. Nicht genannte Felder bleiben, wie sie sind. */
export type Command =
  | {
      type: 'updateProject';
      changes: {
        number?: string;
        title?: string;
        status?: Project['status'];
        priceDate?: string | null;
        notes?: string | null;
      };
    }
  /** Legt den Kunden des Projekts fest. Ein anderer Kunde wird damit vollständig ersetzt. */
  | { type: 'setClient'; id: string; client: ClientData }
  | { type: 'removeClient' }
  | { type: 'addLevel'; id: string; name: string; elevation: number; height: number }
  | {
      type: 'updateLevel';
      id: string;
      changes: { name?: string; elevation?: number; height?: number };
    }
  | { type: 'removeLevel'; id: string }
  | {
      type: 'addRoom';
      id: string;
      levelId: string;
      name: string;
      number?: string;
      notes?: string;
    }
  | {
      type: 'updateRoom';
      id: string;
      changes: { name?: string; levelId?: string; number?: string | null; notes?: string | null };
    }
  | { type: 'removeRoom'; id: string }
  | {
      type: 'placeProduct';
      id: string;
      levelId: string;
      product: CatalogRef;
      /** Prüfsumme der Produktrevision, damit das Projekt reproduzierbar bleibt. */
      hash: string;
      position: Point3;
      rotation?: number;
      config?: Placement['config'];
    }
  | {
      type: 'updatePlacement';
      id: string;
      changes: {
        name?: string | null;
        levelId?: string;
        position?: Point3;
        rotation?: number;
        config?: Placement['config'];
      };
    }
  | { type: 'removePlacement'; id: string };

export type CommandErrorCode =
  'exists' | 'not-found' | 'in-use' | 'missing-reference' | 'invalid' | 'hash-conflict';

/** Der Befehl wurde abgelehnt, das Dokument ist unverändert. `code` ist der Textschlüssel. */
export class CommandError extends Error {
  override name = 'CommandError';
  constructor(
    readonly code: CommandErrorCode,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

/** Die geänderten Objekte. Leer, wenn der Befehl nichts geändert hat. */
export type Touched = { table: TableName; id: string }[];

/** Ändert den Entwurf. Die Prüfung des Ergebnisses übernimmt `execute`. */
export function apply(draft: ProjectDocument, command: Command, at: string): Touched {
  const { projects, clients, levels, rooms, placements } = draft.entities;
  switch (command.type) {
    case 'updateProject': {
      const { status } = command.changes;
      const before = get(projects, draft.projectId).status;
      const changes = {
        ...command.changes,
        ...(status !== undefined &&
          status !== before && {
            statusBeforeArchive: status === 'archived' ? before : null,
          }),
      };
      return update('projects', projects, draft.projectId, changes, at);
    }

    case 'setClient': {
      const { id, client } = command;
      const previous = get(projects, draft.projectId).clientId;
      if (previous === id) {
        const cleared = Object.fromEntries(OPTIONAL_CLIENT_FIELDS.map((field) => [field, null]));
        return update('clients', clients, id, { ...cleared, ...client }, at);
      }
      add(clients, { ...client, id, type: 'client', createdAt: at, updatedAt: at });
      const touched = update('projects', projects, draft.projectId, { clientId: id }, at);
      // Die Daten des bisherigen Kunden dürfen nicht unsichtbar im Projekt bleiben.
      if (previous !== undefined) touched.push(...remove('clients', clients, previous));
      return [{ table: 'clients', id }, ...touched];
    }
    case 'removeClient': {
      const { clientId } = get(projects, draft.projectId);
      if (clientId === undefined) return [];
      const touched = update('projects', projects, draft.projectId, { clientId: null }, at);
      return [...touched, ...remove('clients', clients, clientId)];
    }

    case 'addLevel': {
      const { id, name, elevation, height } = command;
      add(levels, { id, type: 'level', name, elevation, height, createdAt: at, updatedAt: at });
      return [{ table: 'levels', id }];
    }
    case 'updateLevel':
      return update('levels', levels, command.id, command.changes, at);

    case 'removeLevel':
      return remove('levels', levels, command.id);

    case 'addRoom': {
      const { id, levelId, name, number, notes } = command;
      add(rooms, {
        id,
        type: 'room',
        levelId,
        name,
        ...(number !== undefined && { number }),
        ...(notes !== undefined && { notes }),
        createdAt: at,
        updatedAt: at,
      });
      return [{ table: 'rooms', id }];
    }
    case 'updateRoom':
      return update('rooms', rooms, command.id, command.changes, at);

    case 'removeRoom':
      return remove('rooms', rooms, command.id);

    case 'placeProduct': {
      const { id, levelId, product, hash, position, rotation = 0, config = {} } = command;
      add(placements, {
        id,
        type: 'placement',
        levelId,
        ref: { ...product },
        transform: { position: [...position], rotation },
        config: { ...config },
        createdAt: at,
        updatedAt: at,
      });
      pinProduct(draft, { kind: 'product', ...product, hash });
      return [{ table: 'placements', id }];
    }
    case 'updatePlacement': {
      const { position, rotation, ...fields } = command.changes;
      const { transform } = get(placements, command.id);
      const changes = {
        ...fields,
        transform: {
          ...transform,
          position: position ?? transform.position,
          rotation: rotation ?? transform.rotation,
        },
      };
      return update('placements', placements, command.id, changes, at);
    }
    case 'removePlacement':
      return remove('placements', placements, command.id);
  }
}

/** Was ein Kunde haben kann, aber nicht muss. Fehlt es in der neuen Fassung, wird es entfernt. */
const OPTIONAL_CLIENT_FIELDS = [
  'orgId',
  'orgClientId',
  'deviceClientId',
  'kind',
  'company',
  'email',
  'phone',
  'notes',
] as const satisfies (keyof ClientData)[];

type Entity = Project | Client | Level | Room | Placement;

function get<T extends Entity>(table: Record<string, T>, id: string): T {
  const entity = Object.hasOwn(table, id) ? table[id] : undefined;
  if (!entity) throw new CommandError('not-found', id);
  return entity;
}

function add<T extends Entity>(table: Record<string, T>, entity: T): void {
  if (Object.hasOwn(table, entity.id)) throw new CommandError('exists', entity.id);
  table[entity.id] = entity;
}

function remove<T extends Entity>(name: TableName, table: Record<string, T>, id: string): Touched {
  get(table, id);
  delete table[id];
  return [{ table: name, id }];
}

function update<T extends Entity>(
  name: TableName,
  table: Record<string, T>,
  id: string,
  changes: object,
  at: string,
): Touched {
  const entity = get(table, id);
  const target = entity as unknown as Record<string, unknown>;
  let changed = false;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (value === null) {
      if (!(key in target)) continue;
      delete target[key];
    } else {
      if (sameValue(target[key], value)) continue;
      target[key] = value;
    }
    changed = true;
  }
  if (!changed) return [];
  entity.updatedAt = at;
  return [{ table: name, id }];
}

function pinProduct(draft: ProjectDocument, pin: CatalogPin): void {
  const existing = draft.catalogPins.find(
    (other) => other.kind === pin.kind && other.id === pin.id && other.rev === pin.rev,
  );
  if (!existing) draft.catalogPins.push(pin);
  // Dieselbe Revision mit anderem Inhalt darf es nicht geben: Revisionen sind unveränderlich.
  else if (existing.hash !== pin.hash) throw new CommandError('hash-conflict', pin.id);
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const left = Object.entries(a);
  const right = b as Record<string, unknown>;
  return (
    left.length === Object.keys(b).length &&
    left.every(([key, value]) => Object.hasOwn(right, key) && sameValue(value, right[key]))
  );
}
