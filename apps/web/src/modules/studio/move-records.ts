import {
  nextOrderNumber,
  nextQuoteNumber,
  sameFields,
  type Order,
  type Quote,
  type StoredRecord,
} from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { ApiError } from '@/app/api';
import { findAll } from '@/modules/library/registers';

/** Gründe, die der Abgleich selbst behandelt. Alles andere bricht ihn ab. */
export async function expectReasons<T, R extends string | undefined>(
  work: Promise<T>,
  reasons: Partial<Record<string, R>>,
): Promise<T | R> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && Object.hasOwn(reasons, error.code)) {
      return reasons[error.code] as R;
    }
    throw error;
  }
}

const NEXT = { quote: nextQuoteNumber, order: nextOrderNumber };

/** Bringt Kalkulation, Angebote, Bestellungen und Kosten ins Studio und nennt, was dort angekommen ist. */
export async function moveRecords(
  register: RecordRegister,
  records: readonly StoredRecord[],
): Promise<StoredRecord[]> {
  const arrived: StoredRecord[] = [];
  for (const record of records) {
    const { kind, id, fields } = record;
    // Ohne das Recht auf Einkaufspreise bleibt die Kalkulation auf dem Gerät. Nichts geht verloren.
    const done = await expectReasons(
      register.save(kind, [{ id, version: 0, fields }]).then(() => 'saved'),
      { forbidden: 'kept', conflict: 'taken' },
    );
    if (done === 'saved') arrived.push(record);
    if (done !== 'taken') continue;
    const there = (await register.find(kind, { ids: [id], limit: 1, offset: 0 })).records[0];
    if (there) {
      // Derselbe Inhalt: Nur die letzte Antwort ging verloren. Ein anderer bleibt auf dem Gerät.
      if (sameFields(there.fields, fields)) arrived.push(record);
    } else if (
      (kind === 'quote' || kind === 'order') &&
      (fields as Quote | Order).status === 'draft'
    ) {
      // Die Nummer ist dort schon vergeben. Ein Entwurf bekommt eine neue. Was verschickt ist,
      // behält seine und bleibt deshalb auf dem Gerät.
      const draft = fields as Quote | Order;
      const taken = (await findAll(register, kind)).map((other) => other.fields.number);
      const number = NEXT[kind](taken, Number(draft.date.slice(0, 4)));
      await register.save(kind, [{ id, version: 0, fields: { ...draft, number } as Quote }]);
      arrived.push(record);
    }
  }
  return arrived;
}
