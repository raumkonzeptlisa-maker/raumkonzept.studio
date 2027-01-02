import { meshProblem } from '../space/mesh';
import { allReferences, hasPin, targetExists } from './references';
import { documentSchema, entitySchemas, type ProjectDocument, type TableName } from './schema';

/**
 * Ein Befund im Reparaturbericht. `code` ist der Schlüssel für den Oberflächentext,
 * `detail` eine technische Ergänzung.
 */
export interface Problem {
  code: 'schema' | 'id-mismatch' | 'missing-reference' | 'missing-pin' | 'duplicate-pin' | 'shape';
  path: string;
  detail: string;
}

/** Prüft ein Dokument vollständig und wirft nie. Eine leere Liste bedeutet: in Ordnung. */
export function validateDocument(raw: unknown): Problem[] {
  const result = documentSchema.safeParse(raw);
  if (!result.success) {
    return result.error.issues.map((issue) => ({
      code: 'schema',
      path: issue.path.join('.'),
      detail: issue.message,
    }));
  }

  // Ab hier ist die Form geprüft. Gelesen wird das Original, nicht die Ausgabe des Schemas.
  const document = raw as ProjectDocument;
  const problems: Problem[] = [];

  for (const table of Object.keys(entitySchemas) as TableName[]) {
    for (const [key, entity] of Object.entries(document.entities[table])) {
      if (entity.id !== key) {
        problems.push({
          code: 'id-mismatch',
          path: `entities.${table}.${key}`,
          detail: entity.id,
        });
      }
    }
  }

  if (!Object.hasOwn(document.entities.projects, document.projectId)) {
    problems.push({ code: 'missing-reference', path: 'projectId', detail: document.projectId });
  }
  for (const reference of allReferences(document)) {
    if (!targetExists(document, reference)) {
      problems.push({
        code: 'missing-reference',
        path: `entities.${reference.table}.${reference.id}.${reference.field}`,
        detail: reference.targetId,
      });
    }
  }

  for (const definition of Object.values(document.entities.definitions)) {
    const problem = definition.kind === 'mesh' ? meshProblem(definition) : undefined;
    if (problem)
      problems.push({
        code: 'shape',
        path: `entities.definitions.${definition.id}`,
        detail: problem,
      });
  }

  const pins = new Set<string>();
  document.catalogPins.forEach((pin, index) => {
    const key = `${pin.kind}:${pin.id}:${pin.rev}`;
    if (pins.has(key)) {
      problems.push({ code: 'duplicate-pin', path: `catalogPins.${index}`, detail: key });
    }
    pins.add(key);
  });
  for (const id of Object.keys(document.entities.placements)) {
    if (!hasPin(document, id)) {
      problems.push({
        code: 'missing-pin',
        path: `entities.placements.${id}.ref`,
        detail: 'product',
      });
    }
  }
  return problems;
}
