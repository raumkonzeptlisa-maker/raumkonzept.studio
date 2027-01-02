import {
  createDocument,
  EMPTY_PRODUCT,
  newId,
  type ImportedProduct,
  type ProductFields,
  type RecordFields,
  type RecordKind,
  type StoredRecord,
} from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { describe, expect, it } from 'vitest';
import { parseRoute } from '../src/app/route';
import { coverOf } from '../src/modules/boards/board-image';
import { importProducts } from '../src/modules/library/import-products';
import { definitionOf, materialOf, productFor } from '../src/modules/library/project-library';

const AT = '2027-01-02T09:00:00Z';
const record = (fields: Partial<ProductFields>, version = 1): StoredRecord<'product'> => ({
  kind: 'product',
  id: newId(),
  version,
  archived: false,
  createdAt: AT,
  updatedAt: AT,
  fields: { ...EMPTY_PRODUCT, name: 'Sofa', ...fields },
});

/** Merkt sich nur, was der Import liest und schreibt. */
function memory() {
  const all = new Map<string, StoredRecord>();
  const register = {
    find: async (kind: RecordKind, query: { ids?: string[]; articles?: string[] }) => {
      const records = [...all.values()].filter(
        (entry) =>
          entry.kind === kind &&
          (!query.ids || query.ids.includes(entry.id)) &&
          (!query.articles ||
            query.articles.includes(
              `${(entry.fields as ProductFields).manufacturer.toLowerCase()}|${(entry.fields as ProductFields).articleNumber.toLowerCase()}`,
            )),
      );
      return { records, total: records.length };
    },
    save: async (
      kind: RecordKind,
      drafts: { id: string; version: number; fields: RecordFields[RecordKind] }[],
    ) => {
      for (const { id, version, fields } of drafts) {
        expect(all.get(`${kind} ${id}`)?.version ?? 0).toBe(version);
        all.set(`${kind} ${id}`, { ...record({}), kind, id, version: version + 1, fields });
      }
    },
  };
  return { all, register: register as unknown as RecordRegister };
}

describe('Import', () => {
  const rows: ImportedProduct[] = [
    {
      row: 2,
      fields: { name: 'Sofa', manufacturer: 'Muster', articleNumber: 'S1', salesPrice: 10 },
      purchase: { price: 5 },
    },
    { row: 3, fields: { name: 'Ohne Nummer' } },
  ];
  it('ergänzt bekannte Artikel und lässt andere Felder stehen', async () => {
    const { all, register } = memory();
    const progress: number[] = [];
    const run = (list: typeof rows) =>
      importProducts(register, list, true, (done) => progress.push(done));
    expect(await run(rows)).toEqual({ added: 2, changed: 0, same: 0 });
    const product = [...all.values()].find(
      ({ kind, fields }) => kind === 'product' && (fields as ProductFields).articleNumber === 'S1',
    )!;
    (product.fields as ProductFields).description = 'bleibt';
    const again = [{ ...rows[0]!, fields: { ...rows[0]!.fields, salesPrice: 12 } }];
    expect(await run(again)).toEqual({ added: 0, changed: 1, same: 0 });
    expect(await run(again)).toEqual({ added: 0, changed: 0, same: 1 });
    expect(all.get(`product ${product.id}`)?.fields).toMatchObject({
      salesPrice: 12,
      description: 'bleibt',
    });
    expect(all.get(`purchase ${product.id}`)?.fields).toMatchObject({ price: 5 });
    expect(progress).toEqual([2, 1, 1]);
  });

  it('schreibt ohne Recht keinen Einkaufspreis', async () => {
    const { all, register } = memory();
    await importProducts(register, rows, false, () => undefined);
    expect([...all.values()].every(({ kind }) => kind === 'product')).toBe(true);
  });
});

describe('Artikel im Projekt', () => {
  const blue = { id: newId(), name: 'Blau', articleNumber: '', color: '#0000ff', salesPrice: null };
  const image = { sha256: 'a'.repeat(64), size: 1, name: 'a.png' };
  const { fields } = record({
    size: [2000, 900, 800],
    variants: [blue],
    image,
    license: 'x',
    surface: { color: '#aabbcc', roughness: 0.5, metalness: 0, image: [600, 300] },
  });

  it('wird Quader oder Modell in den Maßen der Bibliothek', () => {
    expect(definitionOf(fields, blue.id, 'p')).toMatchObject({ kind: 'box', color: '#0000ff' });
    const model = { sha256: 'b'.repeat(64), size: 1, name: 'a.glb' };
    expect(definitionOf({ ...fields, model }, undefined, 'p')).toMatchObject({
      kind: 'model',
      productId: 'p',
      size: [2000, 900, 800],
    });
    expect(definitionOf({ ...fields, size: null }, undefined, 'p')).toBeUndefined();
  });

  it('wird Material mit Bild, eine eigene Farbe der Ausführung geht vor', () => {
    expect(materialOf(fields, undefined, 'p')?.image).toEqual({
      sha256: image.sha256,
      width: 600,
      height: 300,
    });
    expect(materialOf(fields, blue.id, 'p')).toMatchObject({ name: 'Sofa Blau', color: '#0000ff' });
    expect(materialOf(fields, blue.id, 'p')?.image).toBeUndefined();
  });

  it('liegt in derselben Fassung nur einmal im Projekt', () => {
    const document = createDocument({ id: newId(), number: '1', title: 'P', at: AT });
    const source = record({});
    const first = productFor(document, source, undefined, undefined);
    document.entities.products[first.id] = {
      ...first.product!.data,
      id: first.id,
      type: 'product',
      createdAt: AT,
      updatedAt: AT,
    };
    expect(productFor(document, source, undefined, undefined)).toEqual({ id: first.id });
    const newer = productFor(document, { ...source, version: 2 }, undefined, undefined);
    expect(newer.product?.data.rev).toBe(2);
  });
});

it('ein Bild füllt sein Feld unverzerrt und mittig', () => {
  expect(coverOf([200, 100], [100, 100])).toEqual([50, 0, 100, 100]);
  expect(coverOf([100, 200], [100, 50])).toEqual([0, 75, 100, 50]);
});

it('die Adressen der neuen Seiten', () => {
  const id = newId();
  expect(parseRoute('#/bibliothek')).toMatchObject({ page: 'library', place: undefined });
  expect(parseRoute(`#/bibliothek/geraet/${id}`)).toEqual({
    page: 'library',
    place: 'geraet',
    view: id,
  });
  expect(parseRoute(`#/projekt/${id}/kalkulation`)).toMatchObject({ workspace: 'costs' });
  expect(parseRoute(`#/projekt/${id}/moodboard`)).toMatchObject({ workspace: 'boards' });
  expect(parseRoute(`#/projekt/${id}/constructor`)).toEqual({ page: 'dashboard' });
});
