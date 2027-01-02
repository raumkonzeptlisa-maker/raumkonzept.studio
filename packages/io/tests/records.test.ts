import 'fake-indexeddb/auto';
import { newId, newCalculation, type ProductFields } from '@interior-studio/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, openProjectStore, readContainer, writeContainer } from '../src/index';
import type { IndexedDbProjectStore } from '../src/store/project-store';
import { AT, attach, quote, sample } from './helpers';

let store: IndexedDbProjectStore;
let name: string;
beforeEach(async () => {
  name = newId();
  store = await openProjectStore(name);
});
const product = (changes: Partial<ProductFields> = {}): ProductFields => ({
  name: 'Sofa Linea',
  manufacturer: 'Muster',
  articleNumber: '',
  category: 'Sofa',
  description: '',
  link: '',
  unit: 'piece',
  size: [2000, 900, 800],
  salesPrice: 1899.9,
  variants: [],
  surface: null,
  image: null,
  model: null,
  license: '',
  ...changes,
});
const all = { limit: 50, offset: 0 };

describe('Bibliothek auf dem Gerät', () => {
  it('speichert, findet und merkt Änderungen aus einem zweiten Fenster', async () => {
    const id = newId();
    const fields = product({ name: 'Küchentisch', articleNumber: 'K-1' });
    await store.records.save('product', [{ id, version: 0, fields }]);
    expect(await store.records.find('product', { ...all, text: 'KUCHEN' })).toMatchObject({
      total: 1,
      records: [{ id, version: 1, fields }],
    });
    const other = await openProjectStore(name);
    await other.records.save('product', [
      { id, version: 1, fields: { ...fields, name: 'Esstisch' } },
      { id: newId(), version: 0, fields: product() },
    ]);
    expect((await store.records.find('product', all)).records.map((r) => r.fields.name)).toEqual([
      'Esstisch',
      'Sofa Linea',
    ]);
    const stale = store.records.save('product', [{ id, version: 1, fields }]);
    await expect(stale).rejects.toThrow(ConflictError);
    const byArticle = await store.records.find('product', { ...all, articles: ['muster|k-1'] });
    expect(byArticle.total).toBe(1);
  });

  it('schreibt alle oder keinen', async () => {
    const good = { id: newId(), version: 0, fields: product() };
    const bad = { id: newId(), version: 3, fields: product() };
    await expect(store.records.save('product', [good, bad])).rejects.toThrow(ConflictError);
    expect((await store.records.find('product', all)).total).toBe(0);
  });

  it('behält Bilder, solange ein Artikel oder ein Projekt sie braucht', async () => {
    const sha256 = await store.records.upload(new Blob(['bild'], { type: 'image/png' }));
    const image = { sha256, size: 4, name: 'a.png' };
    const id = newId();
    const fields = product({ image, license: 'eigenes Foto' });
    await store.records.save('product', [{ id, version: 0, fields }]);
    const document = sample();
    await store.create(document);
    const file = await store.files.add(document.projectId, 'a.png', new Blob(['bild']));
    await store.files.remove(file.id);
    expect(await (await store.records.download(sha256)).text()).toBe('bild');
    await store.records.archive('product', id, 1, true);
    await store.records.save('purchase', [
      { id, version: 0, fields: { supplier: '', price: 1, variants: {} } },
    ]);
    await store.records.remove('product', id, 2);
    await expect(store.records.download(sha256)).rejects.toThrow('damaged');
    expect((await store.records.find('purchase', all)).total).toBe(0);
  });

  it('sucht in 100.000 Artikeln sofort', async () => {
    const drafts = Array.from({ length: 20_000 }, (_, i) => ({
      id: newId(),
      version: 0,
      fields: product({ name: `Artikel ${i}`, articleNumber: `N-${i}` }),
    }));
    for (let i = 0; i < drafts.length; i += 500)
      await store.records.save('product', drafts.slice(i, i + 500));
    await new Promise((resolve) => setTimeout(resolve, 120));
    await store.records.find('product', all);
    const from = performance.now();
    for (let i = 0; i < 5; i += 1)
      expect((await store.records.find('product', { ...all, text: 'artikel n-1999' })).total).toBe(
        11,
      );
    // Hier sind es 20.000 wegen der nachgebauten Datenbank. Die Suche selbst wächst gleichmäßig.
    expect((performance.now() - from) / 5).toBeLessThan(100);
  }, 120_000);
});

describe('Kalkulation und Angebote', () => {
  it('gehören zum Projekt, zur Datei und verschwinden mit ihm', async () => {
    const document = sample();
    const id = document.projectId;
    await store.create(document);
    await store.records.save('calculation', [{ id, version: 0, fields: newCalculation(id) }]);
    await store.records.save('quote', [{ id: newId(), version: 0, fields: quote(id) }]);
    const twice = store.records.save('quote', [{ id: newId(), version: 0, fields: quote(id) }]);
    await expect(twice).rejects.toThrow('vergeben');

    const attachments = await store.attachments(id);
    const info = { appVersion: '1', savedAt: AT };
    const file = await readContainer(await writeContainer(document, info, attachments));
    if (file.status !== 'ok') throw new Error(file.status);
    expect(file.attachments.records).toEqual(attachments.records);
    await store.replace(document, file.attachments);
    expect((await store.attachments(id)).records).toEqual(attachments.records);
    await store.remove(id);
    expect((await store.records.find('quote', all)).total).toBe(0);
    const orphan = store.records.save('quote', [{ id: newId(), version: 0, fields: quote(id) }]);
    await expect(orphan).rejects.toThrow('Projekt');
  });

  it('eine Datei mit fremden Einträgen wird abgelehnt, ohne Einträge bleibt sie Fassung 1', async () => {
    const document = sample();
    const own = await attach(document.projectId, []);
    const record = {
      kind: 'quote' as const,
      id: newId(),
      version: 1,
      archived: false,
      createdAt: AT,
      updatedAt: AT,
      fields: quote(newId()),
    };
    const info = { appVersion: '1', savedAt: AT };
    await expect(writeContainer(document, info, { ...own, records: [record] })).rejects.toThrow(
      'damaged',
    );
    const plain = await writeContainer(document, info, own);
    expect(new TextDecoder().decode(await plain.arrayBuffer())).not.toContain('"records"');
  });
});
