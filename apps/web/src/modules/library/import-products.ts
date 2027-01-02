import {
  articleKey,
  EMPTY_PRODUCT,
  EMPTY_PURCHASE,
  newId,
  sameFields,
  type ImportedProduct,
  type ProductFields,
  type StoredRecord,
} from '@interior-studio/core';
import type { RecordDraft, RecordRegister } from '@interior-studio/io';

const BATCH = 200;
export interface ImportSummary {
  added: number;
  changed: number;
  same: number;
}

/**
 * Legt Artikel an oder ergänzt die mit derselben Nummer vom selben Hersteller. Geändert werden nur
 * die Felder aus der Tabelle. Bricht es ab, macht ein zweiter Lauf dort weiter.
 */
export async function importProducts(
  register: RecordRegister,
  products: readonly ImportedProduct[],
  withPurchase: boolean,
  onProgress: (done: number) => void,
): Promise<ImportSummary> {
  const summary: ImportSummary = { added: 0, changed: 0, same: 0 };
  for (let from = 0; from < products.length; from += BATCH) {
    const batch = products.slice(from, from + BATCH).map((product) => ({
      ...product,
      key: articleKey({ ...EMPTY_PRODUCT, ...product.fields }),
    }));
    const articles = batch.flatMap(({ key }) => (key === undefined ? [] : [key]));
    const known = new Map<string | undefined, StoredRecord<'product'>>();
    for (let offset = 0; articles.length > 0;) {
      const found = await register.find('product', { articles, limit: 500, offset });
      for (const record of found.records) known.set(articleKey(record.fields), record);
      offset += found.records.length;
      if (found.records.length === 0 || offset >= found.total) break;
    }
    const drafts: RecordDraft<'product'>[] = [];
    const purchases = new Map<string, NonNullable<ImportedProduct['purchase']>>();
    for (const { key, fields, purchase } of batch) {
      const before = key === undefined ? undefined : known.get(key);
      const id = before?.id ?? newId();
      const next: ProductFields = { ...(before?.fields ?? EMPTY_PRODUCT), ...fields };
      if (purchase && withPurchase) purchases.set(id, purchase);
      if (!before) summary.added += 1;
      else if (sameFields(before.fields, next)) summary.same += 1;
      else summary.changed += 1;
      if (!before || !sameFields(before.fields, next))
        drafts.push({ id, version: before?.version ?? 0, fields: next });
    }
    if (drafts.length > 0) await register.save('product', drafts);
    if (purchases.size > 0) {
      const ids = [...purchases.keys()];
      const { records } = await register.find('purchase', { ids, limit: 500, offset: 0 });
      const stored = new Map(records.map((record) => [record.id, record]));
      await register.save(
        'purchase',
        ids.map((id) => {
          const before = stored.get(id);
          const fields = { ...(before?.fields ?? EMPTY_PURCHASE), ...purchases.get(id) };
          return { id, version: before?.version ?? 0, fields };
        }),
      );
    }
    onProgress(Math.min(from + BATCH, products.length));
  }
  return summary;
}
