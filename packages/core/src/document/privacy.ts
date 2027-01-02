import type { ProjectDocument } from './schema';

/**
 * Dasselbe Projekt ohne Kundendaten, etwa zur Weitergabe an einen Handwerksbetrieb. Entfernt wird
 * der ganze Kunde samt Verweis und jede Präsentation, denn sie spricht ihn an. Was jemand in Titel
 * oder Notizen geschrieben hat, bleibt stehen.
 */
export function withoutClients(document: ProjectDocument): ProjectDocument {
  const projects = Object.fromEntries(
    Object.entries(document.entities.projects).map(([id, { clientId: _, ...project }]) => [
      id,
      project,
    ]),
  );
  return {
    ...document,
    entities: { ...document.entities, projects, clients: {}, presentations: {} },
  };
}
