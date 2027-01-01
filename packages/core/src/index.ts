export { metersToMm, mmToMeters } from './units/length';
export { CommandError, type Command, type CommandErrorCode } from './document/commands';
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
  type Level,
  type Placement,
  type Point3,
  type Project,
  type ProjectDocument,
} from './document/schema';
export { nextProjectNumber } from './document/project-number';
export { validateDocument, type Problem } from './document/validate';
export type { Patch } from 'immer';
