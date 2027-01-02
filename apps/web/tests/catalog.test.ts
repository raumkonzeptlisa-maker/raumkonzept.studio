import { productFieldsSchema } from '@interior-studio/core';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  categoriesOf,
  categoryOf,
  offersFrom,
  searchOffers,
  type Offer,
} from '../src/modules/catalog/search';
import { clearGlass, fieldsFor, setupFor } from '../src/modules/catalog/take-over';
import { CATEGORIES, GROUPS, NAMES } from '../src/modules/catalog/words';
import { CATALOG, OTHER } from './catalog-list';

const offers = offersFrom(CATALOG);
const search = (text: string, changes: { category?: string; limits?: (number | null)[] } = {}) =>
  searchOffers(offers, { text, category: '', limits: [], ...changes });
const labels = (found: Offer[]) => [...new Set(found.map(({ kind }) => kind.label))].sort();
const ids = (found: Offer[]) => found.map(({ id }) => id);

describe('Möbelsuche', () => {
  it('zeigt nur, was in die Innenplanung gehört', () => {
    expect(offers).toHaveLength(CATALOG.length);
    for (const path of OTHER) expect(categoryOf(path), path).toBeUndefined();
    expect(categoryOf('Furnituresque/Tables')).toBeUndefined();
  });

  it('kennt für jede Kategorie ein deutsches Wort, auch für neue', () => {
    expect(new Set(CATEGORIES.map(({ path }) => path)).size).toBe(CATEGORIES.length);
    for (const { label, one, group } of CATEGORIES) {
      expect(label).toMatch(/^\p{Lu}/u);
      expect(one).toMatch(/^\p{Lu}/u);
      expect(GROUPS).toContain(group);
    }
    expect(categoryOf('Furniture/Tables/Folding Tables')?.label).toBe('Weitere Tische');
    const [added] = offersFrom([
      { ...CATALOG[0]!, id: 'folding_01', name: 'Folding 01', category: 'Furniture/Tables/Neu' },
    ]);
    expect(added?.title).toBe('Tisch „Folding 01“');
  });

  it('gibt jedem Modell einen eigenen deutschen Namen', () => {
    expect(new Set(Object.values(NAMES)).size).toBe(Object.keys(NAMES).length);
    for (const { id } of CATALOG) expect(NAMES[id], id).toBeDefined();
  });

  it.each([
    ['Couchtisch', ['Couchtische']],
    ['Stuhl', ['Gartenmöbel', 'Hocker und Barstühle', 'Stühle und Sessel']],
    ['Stühle', ['Gartenmöbel', 'Hocker und Barstühle', 'Stühle und Sessel']],
    ['Lampe', ['Deckenleuchten', 'Kronleuchter', 'Steh- und Tischleuchten', 'Wandleuchten']],
    ['Uhr', ['Wanduhren']],
  ])('findet zu „%s“ die passenden Kategorien', (text, expected) => {
    expect(labels(search(text))).toEqual(expected);
  });

  it('verwechselt Wortteile nicht und stellt passende Namen voran', () => {
    // „gotisch“ enthält „tisch“, ein gotisches Bett ist aber kein Tisch.
    expect(ids(search('Tisch'))).not.toContain('GothicBed_01');
    expect(ids(search('gotisch'))).toContain('GothicBed_01');
    expect(search('Sofa')[0]?.kind.label).toBe('Sofas');
    expect(search('Sofa Leder')[0]?.id).toBe('sofa_02');
    // Auch der englische Name zählt mehr als ein Schlagwort.
    expect(search('coffee table')[0]?.kind.label).toBe('Couchtische');
    expect(search('Teppich')).toEqual([]);
  });

  it('filtert nach Kategorie, Gruppe und Größe', () => {
    expect(labels(search('', { category: 'Leuchten' }))).toHaveLength(4);
    expect(labels(search('', { category: 'Regale' }))).toEqual(['Regale']);
    const tables = search('Couchtisch', { limits: [1202, null, 400] });
    expect(ids(tables)).toEqual(['modern_coffee_table_01']);
    expect(ids(search('Couchtisch', { limits: [1201, null, 400] }))).toEqual([]);
    // Eine halb getippte Zahl blendet nicht alles aus.
    expect(search('', { limits: [NaN] })).toHaveLength(offers.length);
    const groups = categoriesOf(offers);
    expect(groups.map(({ group }) => group)).toEqual([...GROUPS]);
    expect(groups.reduce((sum, { count }) => sum + count, 0)).toBe(offers.length);
  });
});

describe('Übernehmen', () => {
  const file = { sha256: 'a'.repeat(64), size: 10, name: 'x.glb' };
  const files = { model: file, image: { ...file, name: 'x.webp' } };

  it('gleicht Drehung und Einheit mit der Angabe der Sammlung ab', () => {
    expect(setupFor([1202, 600, 390], [1202, 600, 390])).toEqual({ unit: 1000, up: 'y' });
    // So liegen „modern_coffee_table_01“ und „steel_frame_shelves_01“ bei Poly Haven.
    expect(setupFor([600, 1202, 390], [1202, 600, 390])).toMatchObject({ unit: 1000, turn: -90 });
    expect(setupFor([10974, 5021, 21405], [1097, 502, 2141]).unit).toBeCloseTo(100);
    // Passt nichts, bleibt das Modell, wie es ist.
    expect(setupFor([202, 614, 893], [617, 408, 879])).toEqual({ unit: 1000, up: 'y' });
  });

  it('macht Glas durchsichtig, alles andere nicht', () => {
    const named = (name: string, opacity = 1) => new MeshStandardMaterial({ name, opacity });
    const parts = [named('frame_01_glass'), named('frame_01'), named('cabinet_glass', 0.3)];
    const object = new Group().add(...parts.map((material) => new Mesh(undefined, material)));
    clearGlass({ object });
    expect(parts.map(({ opacity }) => opacity)).toEqual([0.2, 1, 0.3]);
  });

  it('nennt Herkunft und Lizenz und gilt als Artikel', () => {
    const table = offers.find(({ id }) => id === 'modern_coffee_table_01')!;
    const fields = fieldsFor(table, [1201.9, 600.1, 390], files);
    expect(productFieldsSchema.parse(fields)).toMatchObject({
      name: 'Couchtisch, modern, rechteckig',
      category: 'Couchtische',
      manufacturer: 'Poly Haven',
      articleNumber: 'modern_coffee_table_01',
      size: [1202, 600, 390],
      link: 'https://polyhaven.com/a/modern_coffee_table_01',
      salesPrice: null,
    });
    expect(fields.license).toContain('CC0');
    expect(fields.license).toContain('Kim Beispiel');
    expect(fields.light).toBeUndefined();
    expect(fields.description).not.toContain('Maße');
  });

  it('hängt Deckenleuchten auf und nennt das Licht einen Vorschlag', () => {
    const lamp = offers.find(({ kind }) => kind.label === 'Kronleuchter')!;
    const fields = productFieldsSchema.parse(fieldsFor(lamp, lamp.size, files));
    expect(fields.light?.mount).toBe('ceiling');
    expect(fields.description).toContain('Vorschlag');
    expect(fieldsFor(lamp, [100, 100, 100], files).description).toContain('Die Maße stammen');
  });
});
