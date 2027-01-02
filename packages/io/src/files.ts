import type { Appointment, ProjectFile, StoredRecord, Task } from '@interior-studio/core';

/** Alles, was zu einem Projekt gehört und nicht in der Zeichnung steht. */
export interface Attachments {
  tasks: Task[];
  appointments: Appointment[];
  /** Kalkulation und Angebote des Projekts. */
  records: StoredRecord[];
  files: ProjectFile[];
  /** Inhalte nach Fingerabdruck. */
  contents: ReadonlyMap<string, Blob>;
}
export const NO_ATTACHMENTS: Attachments = {
  tasks: [],
  appointments: [],
  records: [],
  files: [],
  contents: new Map(),
};
