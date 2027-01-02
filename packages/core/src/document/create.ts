import { SCHEMA_VERSION, type ProjectDocument } from './schema';

export interface NewProject {
  id: string;
  number: string;
  title: string;
  /** Zeitpunkt als ISO 8601. Der Kern liest selbst keine Uhr. */
  at: string;
}

export function createDocument({ id, number, title, at }: NewProject): ProjectDocument {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId: id,
    revision: 0,
    requiredFeatures: [],
    settings: {
      locale: 'de-DE',
      currency: 'EUR',
      taxProfile: 'DE',
      lengthDisplay: 'mm',
      areaRule: 'clear',
    },
    catalogPins: [],
    entities: {
      projects: {
        [id]: { id, type: 'project', number, title, status: 'draft', createdAt: at, updatedAt: at },
      },
      clients: {},
      levels: {},
      rooms: {},
      walls: {},
      openings: {},
      dimensions: {},
      products: {},
      underlays: {},
      boards: {},
      presentations: {},
      materials: {},
      lights: {},
      definitions: {},
      placements: {},
      views: {},
    },
  };
}
