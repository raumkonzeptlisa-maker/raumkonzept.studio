import { meshProblem } from '../space/mesh';
import { FormulaError } from '../furniture/formula';
import { partsOf } from '../furniture/parts';
import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer';
import { apply, CommandError, type Command, type Touched } from './commands';
import { allReferences, referencesOf, targetExists } from './references';
import { documentSchema, entitySchemas, type ProjectDocument } from './schema';

enablePatches();

/** Ein ausgeführter Befehl mit dem Weg vor und zurück. Lässt sich als JSON speichern. */
export interface Step {
  command: Command;
  at: string;
  patches: Patch[];
  inverse: Patch[];
}

/** Verkettete Liste: Anhängen und Entfernen kosten auch nach langer Arbeit gleich wenig. */
interface Steps {
  step: Step;
  rest: Steps | undefined;
}

/** Geöffnetes Dokument mit Verlauf. Unveränderlich, jede Funktion liefert einen neuen Stand. */
export interface History {
  readonly document: ProjectDocument;
  readonly undoable: Steps | undefined;
  readonly redoable: Steps | undefined;
}

export function startHistory(document: ProjectDocument): History {
  return { document, undoable: undefined, redoable: undefined };
}

/**
 * Führt einen Befehl aus. Ungültige Befehle lösen einen CommandError aus; der übergebene Stand
 * bleibt gültig. Ändert der Befehl nichts, kommt derselbe Stand zurück.
 */
export function execute(history: History, command: Command, at: string): History {
  let touched: Touched = [];
  const [document, patches, inverse] = produceWithPatches(history.document, (draft) => {
    touched = apply(draft as ProjectDocument, command, at);
  });
  if (touched.length === 0) return history;
  for (const entity of touched) check(document, entity);
  return {
    document,
    undoable: { step: { command, at, patches, inverse }, rest: history.undoable },
    redoable: undefined,
  };
}

export function undo(history: History): History {
  if (!history.undoable) return history;
  const { step, rest } = history.undoable;
  return {
    document: applyPatches(history.document, step.inverse),
    undoable: rest,
    redoable: { step, rest: history.redoable },
  };
}

export function redo(history: History): History {
  if (!history.redoable) return history;
  const { step, rest } = history.redoable;
  return {
    document: applyPatches(history.document, step.patches),
    undoable: { step, rest: history.undoable },
    redoable: rest,
  };
}

/** Spielt gespeicherte Änderungen auf einen älteren Stand auf. */
export function replay(document: ProjectDocument, patches: Patch[]): ProjectDocument {
  return applyPatches(document, patches);
}

/** Neuer Speicherstand. Die Nummer gehört nicht zum Verlauf und wird nie zurückgenommen. */
export function nextRevision(history: History): History {
  const { document } = history;
  return { ...history, document: { ...document, revision: document.revision + 1 } };
}

/** Prüft nur ein geändertes Objekt und seine Verweise, damit große Projekte schnell bleiben. */
function check(document: ProjectDocument, { table, id }: Touched[number]): void {
  const entity = Object.hasOwn(document.entities[table], id)
    ? document.entities[table][id]
    : undefined;

  if (!entity) {
    const user = allReferences(document).find(
      (reference) => reference.targetTable === table && reference.targetId === id,
    );
    if (user) throw new CommandError('in-use', `${id} <- ${user.id}`);
    return;
  }

  const result = entitySchemas[table].safeParse(entity);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new CommandError('invalid', `${issue?.path.join('.')}: ${issue?.message}`);
  }
  const missing = referencesOf(document, table, id).find(
    (reference) => !targetExists(document, reference),
  );
  if (missing) throw new CommandError('missing-reference', `${missing.field}: ${missing.targetId}`);

  if (table === 'definitions') {
    const definition = document.entities.definitions[id]!;
    const problem = definition.kind === 'mesh' ? meshProblem(definition) : undefined;
    if (problem) throw new CommandError('shape', problem);
    try {
      if (definition.kind === 'furniture') partsOf(definition);
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      throw new CommandError('formula', error.message, { cause: error });
    }
  }

  if (table === 'placements') {
    const pins = documentSchema.shape.catalogPins.safeParse(document.catalogPins.slice(-1));
    if (!pins.success) throw new CommandError('invalid', 'catalogPins');
  }
}
