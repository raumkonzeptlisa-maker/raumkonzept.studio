import type { Appointment } from '@interior-studio/core';
import { addDays } from './agenda';

const PRODUCT = '-//INTERIOR STUDIO//Termine//DE';

/** Ein Termin als Kalenderdatei (RFC 5545), die die üblichen Kalender öffnen. */
export function calendarFile({ id, updatedAt, version, fields }: Appointment): string {
  const { title, location, notes, allDay, start, end } = fields;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODUCT}`,
    'BEGIN:VEVENT',
    // Dieselbe Kennung: Ein zweites Öffnen nach einer Änderung ersetzt den Termin im Kalender.
    `UID:${id}@interior-studio`,
    `SEQUENCE:${version}`,
    `DTSTAMP:${utc(updatedAt)}`,
    ...(allDay
      ? // Im Kalenderformat zählt der Tag des Endes nicht mehr dazu.
        [`DTSTART;VALUE=DATE:${plain(start)}`, `DTEND;VALUE=DATE:${plain(addDays(end, 1))}`]
      : [`DTSTART:${utc(start)}`, `DTEND:${utc(end)}`]),
    `SUMMARY:${escape(title)}`,
    ...(location ? [`LOCATION:${escape(location)}`] : []),
    ...(notes ? [`DESCRIPTION:${escape(notes)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

const plain = (day: string) => day.replaceAll('-', '');
/** In Weltzeit braucht die Datei keine Regeln zur Sommerzeit. */
const utc = (iso: string) => iso.replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '');
const escape = (text: string) =>
  text.replace(/[\\;,]/g, (char) => `\\${char}`).replace(/\r\n|\r|\n/g, '\\n');

/** Höchstens 75 Byte je Zeile. Getrennt wird nur zwischen ganzen Zeichen. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let result = '';
  let length = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += size;
  }
  return result;
}
