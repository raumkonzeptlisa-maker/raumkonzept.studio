import { newId, type Quote, type RecordKind, type StoredRecord } from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { expect, it } from 'vitest';
import { ApiError } from '../src/app/api';
import { moveRecords } from '../src/modules/studio/move-records';

const AT = '2027-01-02T09:00:00Z';
const entry = (kind: RecordKind, fields: object, id: string = newId()) =>
  ({ kind, id, version: 1, archived: false, createdAt: AT, updatedAt: AT, fields }) as StoredRecord;
const quote = (number: string, status: Quote['status'], id?: string) =>
  entry('quote', { number, status, date: '2027-01-02' }, id);

/** Ein Studio, das wie der Server doppelte Kennungen und doppelte Nummern ablehnt. */
function studio(initial: StoredRecord[], canSeePurchasing = true) {
  const all = new Map(initial.map((record) => [record.id, record]));
  const numberOf = (record: { fields: unknown }) => (record.fields as Partial<Quote>).number;
  const register = {
    find: async (kind: RecordKind, { ids }: { ids?: string[] }) => {
      const records = [...all.values()].filter(
        (record) => record.kind === kind && (!ids || ids.includes(record.id)),
      );
      return { records, total: records.length };
    },
    save: async (kind: RecordKind, drafts: { id: string; fields: object }[]) => {
      if (kind === 'calculation' && !canSeePurchasing) throw new ApiError('forbidden');
      for (const draft of drafts) {
        const number = numberOf(draft);
        const clash = [...all.values()].some((other) => number && numberOf(other) === number);
        if (all.has(draft.id) || clash) throw new ApiError('conflict');
        all.set(draft.id, entry(kind, draft.fields, draft.id));
      }
    },
  } as unknown as RecordRegister;
  return { all, register, number: (id: string) => numberOf(all.get(id)!) };
}

it('bringt Kalkulation und Angebote ins Studio', async () => {
  const records = [entry('calculation', { tax: 19 }), quote('AN-2027-001', 'sent')];
  const { all, register } = studio([]);
  expect(await moveRecords(register, records)).toEqual(records);
  expect(all.size).toBe(2);
});

it('behält die Kalkulation auf dem Gerät, wenn das Recht auf Einkaufspreise fehlt', async () => {
  const calculation = entry('calculation', { tax: 19 });
  const offer = quote('AN-2027-001', 'sent');
  const { register } = studio([], false);
  expect(await moveRecords(register, [calculation, offer])).toEqual([offer]);
});

it('gibt einem Entwurf eine neue Nummer und lässt Verschicktes unverändert hier', async () => {
  const draft = quote('AN-2027-001', 'draft');
  const sent = quote('AN-2027-002', 'sent');
  const { all, register, number } = studio([
    quote('AN-2027-001', 'sent'),
    quote('AN-2027-002', 'sent'),
  ]);
  expect(await moveRecords(register, [draft, sent])).toEqual([draft]);
  expect(number(draft.id)).toBe('AN-2027-003');
  expect(all.has(sent.id)).toBe(false);
});

it('erkennt einen früheren Versuch und verwirft keinen abweichenden Inhalt', async () => {
  const same = entry('calculation', { tax: 19 });
  const other = entry('calculation', { tax: 19 });
  const { all, register } = studio([same, { ...other, fields: { tax: 7 } } as never]);
  expect(await moveRecords(register, [same, other])).toEqual([same]);
  expect(all.get(other.id)!.fields).toEqual({ tax: 7 });
});

it('behandelt Bestellungen wie Angebote, mit ihrer eigenen Nummernfolge', async () => {
  const order = (number: string, status: string) =>
    entry('order', { number, status, date: '2027-01-02' });
  const draft = order('BE-2027-001', 'draft');
  const placed = order('BE-2027-002', 'ordered');
  const { all, register, number } = studio([
    order('BE-2027-001', 'ordered'),
    order('BE-2027-002', 'ordered'),
  ]);
  expect(await moveRecords(register, [draft, placed])).toEqual([draft]);
  expect(number(draft.id)).toBe('BE-2027-003');
  expect(all.has(placed.id)).toBe(false);
});
