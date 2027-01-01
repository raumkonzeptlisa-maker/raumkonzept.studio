export { metersToMm, mmToMeters } from './units/length';
export {
  CommandError,
  type ClientData,
  type Command,
  type CommandErrorCode,
} from './document/commands';
export { createDocument, type NewProject } from './document/create';
export { copyDocument } from './document/copy';
export {
  execute,
  nextRevision,
  redo,
  replay,
  startHistory,
  undo,
  type History,
  type Step,
} from './document/history';
export { newId } from './document/ids';
export { openDocument, type OpenResult } from './document/open';
export {
  SCHEMA_VERSION,
  type CatalogPin,
  type CatalogRef,
  type Client,
  type Level,
  type Placement,
  type Point3,
  type Project,
  type ProjectDocument,
  type Room,
} from './document/schema';
export { withoutClients } from './document/privacy';
export { nextProjectNumber } from './document/project-number';
export { validateDocument, type Problem } from './document/validate';
export type { Patch } from 'immer';
