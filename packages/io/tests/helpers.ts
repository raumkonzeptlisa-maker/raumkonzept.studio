import {
  createDocument,
  newId,
  type Appointment,
  type ProjectDocument,
  type Quote,
  type Task,
} from '@interior-studio/core';
import { sha256Hex, type Attachments, type ProjectFile } from '../src/index';

export const AT = '2027-01-01T09:00:00.000Z';

export const sample = (title = 'Test', number = '2027-001'): ProjectDocument =>
  createDocument({ id: newId(), number, title, at: AT });

export const task = (projectId: string, title = 'Fliesen bestellen'): Task => ({
  id: newId(),
  version: 1,
  createdAt: AT,
  updatedAt: AT,
  fields: {
    title,
    status: 'open',
    dueOn: '2027-02-01',
    notes: 'Muster liegen bereit',
    projectId,
    clientId: '',
    assigneeId: '',
  },
});

export const appointment = (projectId: string): Appointment => ({
  id: newId(),
  version: 3,
  createdAt: AT,
  updatedAt: AT,
  fields: {
    title: 'Aufmaß',
    allDay: false,
    start: '2027-02-01T08:00:00.000Z',
    end: '2027-02-01T09:30:00.000Z',
    location: 'Musterweg 7',
    notes: '',
    projectId,
    clientId: '',
  },
});

/** Eine Aufgabe, ein Termin und die genannten Dateien. */
export async function attach(
  projectId: string,
  files: [name: string, content: Uint8Array][],
): Promise<Attachments> {
  const contents = new Map<string, Blob>();
  const entries: ProjectFile[] = [];
  for (const [name, content] of files) {
    const bytes = content as Uint8Array<ArrayBuffer>;
    const sha256 = await sha256Hex(bytes);
    contents.set(sha256, new Blob([bytes]));
    const size = bytes.length;
    entries.push({ id: newId(), projectId, name, version: 1, sha256, size, addedAt: AT });
  }
  return {
    tasks: [task(projectId)],
    appointments: [appointment(projectId)],
    records: [],
    files: entries,
    contents,
  };
}

export const quote = (projectId: string, changes: Partial<Quote> = {}): Quote => ({
  projectId,
  number: 'AN-2027-001',
  status: 'sent',
  date: '2027-01-02',
  validUntil: '2027-02-01',
  recipient: 'Kim Beispiel',
  sender: null,
  project: 'P',
  intro: '',
  terms: '',
  lines: [{ text: 'A', detail: '', quantity: 1, unit: 'flat', price: 1, net: 100 }],
  tax: 19,
  net: 100,
  taxAmount: 19,
  gross: 119,
  ...changes,
});
