import type { Appointment, AppointmentFields, Task, TaskFields } from '@interior-studio/core';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRoute, planningHref } from '../src/app/route';
import {
  addDays,
  agenda,
  formatWhen,
  fromLocalInput,
  isClosed,
  toLocalInput,
  type Item,
} from '../src/modules/planning/agenda';
import { calendarFile } from '../src/modules/planning/ics';

const zone = process.env.TZ;
const inZone = (name: string) => (process.env.TZ = name);
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const TODAY = '2027-03-10';
const meta = {
  version: 3,
  createdAt: '2027-01-01T09:00:00.000Z',
  updatedAt: '2027-01-02T09:00:00.000Z',
};
const none = { notes: '', projectId: '', clientId: '' };
const task = (title: string, fields: Partial<TaskFields> = {}): Item => ({
  kind: 'task',
  entry: {
    id: title,
    ...meta,
    fields: { title, status: 'open', dueOn: '', assigneeId: '', ...none, ...fields },
  } as Task,
});
const appointment = (title: string, fields: Partial<AppointmentFields>): Appointment =>
  ({
    id: title,
    ...meta,
    fields: { title, location: '', allDay: true, start: TODAY, end: TODAY, ...none, ...fields },
  }) as Appointment;
const meeting = (title: string, fields: Partial<AppointmentFields> = {}): Item => ({
  kind: 'appointment',
  entry: appointment(title, fields),
});
const shown = (items: Item[], closed = false) =>
  agenda(items, TODAY, closed).map(({ title, items: found }) => [
    title,
    ...found.map(({ entry }) => entry.fields.title),
  ]);

describe('Übersicht', () => {
  it('ordnet nach Dringlichkeit, darin nach Tag, Uhrzeit und Titel', () => {
    inZone('Europe/Berlin');
    const at = (start: string, end = start) => ({ allDay: false, start, end });
    expect(
      shown([
        task('ohne'),
        task('spät', { dueOn: '2027-03-18' }),
        task('Woche', { dueOn: '2027-03-17' }),
        meeting('abends', at('2027-03-10T17:00:00.000Z')),
        meeting('morgens', at('2027-03-10T07:00:00.000Z')),
        task('heute', { dueOn: TODAY }),
        task('alt 10', { dueOn: '2027-03-09' }),
        task('alt 9', { dueOn: '2027-03-09' }),
        meeting('läuft noch', { start: '2027-03-08', end: TODAY }),
      ]),
    ).toEqual([
      ['Überfällig', 'alt 9', 'alt 10'],
      ['Heute', 'läuft noch', 'heute', 'morgens', 'abends'],
      ['Nächste sieben Tage', 'Woche'],
      ['Später', 'spät'],
      ['Ohne Datum', 'ohne'],
    ]);
  });

  it('trennt Erledigtes und Vergangenes ab, das Neueste zuerst', () => {
    const items = [
      task('fertig', { status: 'done', dueOn: '2027-03-01' }),
      task('offen', { dueOn: '2027-03-01' }),
      meeting('gestern', { start: '2027-03-09', end: '2027-03-09' }),
    ];
    expect(shown(items)).toEqual([['Überfällig', 'offen']]);
    expect(shown(items, true)).toEqual([['Erledigt und vergangen', 'gestern', 'fertig']]);
  });

  it('richtet sich nach der Zeitzone des Geräts', () => {
    const late = meeting('spät', {
      allDay: false,
      start: '2027-03-09T22:00:00.000Z',
      end: '2027-03-09T23:00:00.000Z',
    });
    inZone('Europe/Berlin');
    // 23 bis 24 Uhr: Das Ende um Mitternacht macht den Termin nicht zu einem von heute.
    expect(isClosed(late, TODAY)).toBe(true);
    inZone('Asia/Tokyo');
    expect(isClosed(late, TODAY)).toBe(false);
  });
});

describe('Zeiten', () => {
  it('rechnet über die Sommerzeit und das Jahresende hinweg', () => {
    for (const name of ['Europe/Berlin', 'America/New_York', 'Pacific/Auckland']) {
      inZone(name);
      expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
      expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    }
  });

  it('wandelt Eingaben hin und zurück', () => {
    inZone('Europe/Berlin');
    expect(fromLocalInput('2027-03-28T03:30')).toBe('2027-03-28T01:30:00.000Z');
    expect(toLocalInput('2027-03-28T01:30:00.000Z')).toBe('2027-03-28T03:30');
    expect(fromLocalInput('')).toBe('');
  });

  it('nennt ganztägige Termine in jeder Zeitzone mit demselben Tag', () => {
    for (const name of ['Pacific/Auckland', 'Pacific/Honolulu']) {
      inZone(name);
      const { fields } = appointment('x', {});
      expect(formatWhen(fields)).toContain('10. März 2027, ganztägig');
    }
  });
});

describe('Kalenderdatei', () => {
  const linesOf = (fields: Partial<AppointmentFields>) =>
    calendarFile(appointment('Aufmaß', fields)).split('\r\n');

  it('schreibt ganztägige Termine mit dem Tag danach als Ende', () => {
    const lines = linesOf({ start: '2027-02-27', end: '2027-02-28' });
    expect(lines).toContain('DTSTART;VALUE=DATE:20270227');
    expect(lines).toContain('DTEND;VALUE=DATE:20270301');
    expect(lines).toContain('UID:Aufmaß@interior-studio');
    expect(lines).toContain('SEQUENCE:3');
    expect(lines.at(-1)).toBe('');
  });

  it('schreibt Uhrzeiten in Weltzeit', () => {
    const lines = linesOf({
      allDay: false,
      start: '2027-03-28T01:30:00.000Z',
      end: '2027-03-28T02:30:00.000Z',
    });
    expect(lines).toContain('DTSTART:20270328T013000Z');
    expect(lines).toContain('DTEND:20270328T023000Z');
    expect(lines).toContain('DTSTAMP:20270102T090000Z');
  });

  it('maskiert Sonderzeichen, eingeschmuggelte Zeilen bleiben Text', () => {
    const lines = linesOf({ location: 'Hof; Tor\\2, links', notes: 'Eins\r\nBEGIN:VALARM\nZwei' });
    expect(lines).toContain('LOCATION:Hof\\; Tor\\\\2\\, links');
    expect(lines).toContain('DESCRIPTION:Eins\\nBEGIN:VALARM\\nZwei');
  });

  it('bricht lange Zeilen nach höchstens 75 Byte um, ohne Zeichen zu zerteilen', () => {
    const notes = 'Küche mit Übergröße 🛋️ '.repeat(20).trim();
    const file = calendarFile(appointment('Aufmaß', { notes }));
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(file.replaceAll('\r\n ', '')).toContain(`DESCRIPTION:${notes}`);
  });
});

it('Adressen der Planung', () => {
  expect(parseRoute(planningHref())).toEqual({ page: 'planning', place: undefined });
  const studio = '01970000-0000-7000-8000-000000000001';
  expect(parseRoute(planningHref(studio))).toEqual({ page: 'planning', place: studio });
});
