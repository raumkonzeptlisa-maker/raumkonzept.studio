import type {
  Appointment,
  AppointmentFields,
  Task,
  TaskFields,
  TaskStatus,
} from '@interior-studio/core';

export type Item = { kind: 'task'; entry: Task } | { kind: 'appointment'; entry: Appointment };

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Offen',
  doing: 'In Arbeit',
  done: 'Erledigt',
};

const two = (value: number) => String(value).padStart(2, '0');

/** Der Tag in der Zeitzone dieses Geräts, zum Beispiel „2027-02-01“. */
export const localDay = (date: Date): string =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** Rechnet mit reinen Tagen. Eine Sommerzeitumstellung verschiebt dabei nichts. */
export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** Ein Zeitpunkt in der Form, die das Eingabefeld für Datum und Uhrzeit braucht, und zurück. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  return `${localDay(date)}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
export function fromLocalInput(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

const firstDay = ({ allDay, start }: AppointmentFields) =>
  allDay ? start : localDay(new Date(start));

/** Der letzte Tag, an dem ein Termin noch läuft. Ein Ende um Mitternacht zählt zum Vortag. */
function lastDay({ allDay, start, end }: AppointmentFields): string {
  if (allDay) return end;
  return localDay(new Date(end > start ? Date.parse(end) - 1 : end));
}

export const isClosed = (item: Item, today: string): boolean =>
  item.kind === 'task' ? item.entry.fields.status === 'done' : lastDay(item.entry.fields) < today;

export const isOverdue = ({ status, dueOn }: TaskFields, today: string): boolean =>
  status !== 'done' && dueOn !== '' && dueOn < today;

/** Wonach sortiert wird: Tag, darin Ganztägiges zuerst, dann die Uhrzeit. */
function sortKey({ kind, entry }: Item): string {
  if (kind === 'task') return entry.fields.dueOn;
  const { allDay, start } = entry.fields;
  return allDay ? start : toLocalInput(start);
}
const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
const byTime = (a: Item, b: Item) =>
  sortKey(a).localeCompare(sortKey(b)) ||
  collator.compare(a.entry.fields.title, b.entry.fields.title) ||
  a.entry.id.localeCompare(b.entry.id);

export interface Section {
  title: string;
  items: Item[];
}

/** Die Übersicht nach Dringlichkeit. Leere Abschnitte fehlen. */
export function agenda(items: readonly Item[], today: string, closed: boolean): Section[] {
  const shown = items.filter((item) => isClosed(item, today) === closed).sort(byTime);
  if (closed) {
    return shown.length > 0 ? [{ title: 'Erledigt und vergangen', items: shown.reverse() }] : [];
  }
  const week = addDays(today, 7);
  const sections: Record<string, Item[]> = {
    Überfällig: [],
    Heute: [],
    'Nächste sieben Tage': [],
    Später: [],
    'Ohne Datum': [],
  };
  for (const item of shown) {
    const day = item.kind === 'task' ? item.entry.fields.dueOn : firstDay(item.entry.fields);
    let title = 'Später';
    if (day === '') title = 'Ohne Datum';
    else if (day < today) title = item.kind === 'task' ? 'Überfällig' : 'Heute';
    else if (day === today) title = 'Heute';
    else if (day <= week) title = 'Nächste sieben Tage';
    sections[title]?.push(item);
  }
  return Object.entries(sections)
    .filter(([, entries]) => entries.length > 0)
    .map(([title, entries]) => ({ title, items: entries }));
}

const day = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const moment = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const atNoon = (value: string) => new Date(`${value}T12:00:00Z`);

export const formatDay = (value: string): string => day.format(atNoon(value));
export const formatWhen = ({ allDay, start, end }: AppointmentFields): string =>
  allDay
    ? `${day.formatRange(atNoon(start), atNoon(end))}, ganztägig`
    : moment.formatRange(new Date(start), new Date(end));
