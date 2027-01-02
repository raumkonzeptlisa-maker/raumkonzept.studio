import type { ProjectDocument } from './schema';

/**
 * Eigenständige Kopie mit neuen Kennungen für alle Objekte. Ersetzt wird jede Zeichenkette, die
 * genau einer alten Kennung entspricht, damit auch Verweise in unbekannten Feldern stimmen.
 * Verweise auf Katalog und Kundenstamm bleiben, denn deren Objekte liegen nicht im Dokument.
 */
export function copyDocument(
  document: ProjectDocument,
  changes: { number: string; title: string; at: string },
  newId: () => string,
  /** Nimmt auf, welche neue Kennung an die Stelle welcher alten tritt. */
  ids = new Map<string, string>(),
): ProjectDocument {
  for (const table of Object.values(document.entities)) {
    for (const id of Object.keys(table)) ids.set(id, newId());
  }
  const replace = (value: unknown): unknown => {
    if (typeof value === 'string') return ids.get(value) ?? value;
    if (Array.isArray(value)) return value.map(replace);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [ids.get(key) ?? key, replace(inner)]),
    );
  };

  const copy = replace(document) as ProjectDocument;
  const project = copy.entities.projects[copy.projectId];
  if (!project) throw new Error('Das Dokument enthält sein Projekt nicht.');
  const { number, title, at } = changes;
  return {
    ...copy,
    revision: 0,
    entities: {
      ...copy.entities,
      projects: {
        ...copy.entities.projects,
        [project.id]: { ...project, number, title, createdAt: at, updatedAt: at },
      },
    },
  };
}
