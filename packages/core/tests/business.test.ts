import { describe, expect, it } from 'vitest';
import {
  amountOf,
  CostError,
  costFurniture,
  costValues,
  createDocument,
  exampleCosts,
  execute,
  FURNITURE_TEMPLATES,
  isMadeToMeasure,
  keysOf,
  mayRemove,
  mayReplace,
  newCalculation,
  newId,
  nextQuoteNumber,
  nextQuoteVersion,
  offerOf,
  parseDecimal,
  percentOf,
  recordSchemas,
  searchWords,
  startHistory,
  undo,
  validateDocument,
  wageOf,
  type Command,
  type CostRules,
  type Furniture,
  type History,
  type ProductData,
  type ProductFields,
  type Quote,
} from '../src/index';

const AT = '2027-01-02T09:00:00.000Z';
const run = (history: History, ...commands: Command[]) =>
  commands.reduce((all, command) => execute(all, command, AT), history);
const rules = { ...exampleCosts(newId), example: false } satisfies CostRules;
const cabinet = {
  ...structuredClone(FURNITURE_TEMPLATES.cabinet),
  kind: 'furniture',
  type: 'definition',
  id: newId(),
  createdAt: AT,
  updatedAt: AT,
} as Furniture;

describe('Geld', () => {
  it('rundet kaufmännisch und ohne Gleitkommafehler', () => {
    expect(amountOf(1, 1.005)).toBe(101);
    expect(amountOf(3, 0.1)).toBe(30);
    expect(amountOf(1, -0.125)).toBe(-13);
    expect(amountOf(1_000_000, 9_999_999.9999)).toBe(999_999_999_990_000);
    expect(percentOf(50, 1)).toBe(1);
    expect(percentOf(49, 1)).toBe(0);
    expect(wageOf(1, 28)).toBe(47);
  });

  it('liest deutsche und englische Schreibweise', () => {
    expect(
      ['1.234,50', '1234.5', '12,5 €', '1.234.567', '0,1234', '-5'].map((text) =>
        parseDecimal(text),
      ),
    ).toEqual([1234.5, 1234.5, 12.5, 1234567, 0.1234, -5]);
    expect(['', 'x', '1,2,3', '12-', '1..2'].map((text) => parseDecimal(text))).toEqual(
      Array(5).fill(undefined),
    );
  });
});

describe('Referenzkalkulation (Spezifikation v0.4.1, Anhang D)', () => {
  it('zählt Flächen, Kanten und Beschläge', () => {
    const values = costValues(cabinet, 1);
    expect(values).toMatchObject({
      teile: 44,
      kanten: 31.446,
      fläche_korpus: 16.928958,
      fläche_rückwand: 6.948,
      fläche_front: 6.88608,
    });
  });

  it('ergibt auf den Cent 2.860,65 € brutto', () => {
    const cost = costFurniture(cabinet, 1, rules);
    expect(cost.materials.map((line) => line.cost)).toEqual([
      27256, 3821, 12340, 37873, 3113, 5760, 1440, 3600, 960, 1120, 800,
    ]);
    expect(cost.work.map(({ minutes }) => minutes)).toEqual([88, 48, 96, 180, 30, 64, 480, 240]);
    expect(cost).toMatchObject({
      material: 98083,
      labour: 57213,
      materialOverhead: 7847,
      labourOverhead: 51492,
      cost: 214635,
      profit: 25756,
      net: 240391,
    });
    expect(percentOf(cost.net, 19)).toBe(45674);
    expect(cost.net + percentOf(cost.net, 19)).toBe(286065);
  });

  it('dieselben Regeln gehen bei jeder Vorlage auf', () => {
    for (const template of Object.values(FURNITURE_TEMPLATES)) {
      if (!isMadeToMeasure(template as Pick<Furniture, 'rules'>)) continue;
      const furniture = { ...cabinet, ...structuredClone(template) } as Furniture;
      expect(costFurniture(furniture, 2, rules).net).toBeGreaterThan(0);
    }
  });

  it('nennt die Zeile ohne Preis oder mit fehlerhafter Formel', () => {
    const [first, ...rest] = rules.materials;
    const without = { ...rules, materials: [{ ...first!, price: null }, ...rest] };
    expect(() => costFurniture(cabinet, 1, without)).toThrow(
      new CostError('no-price', first!.label),
    );
    const broken = { ...rules, work: [{ ...rules.work[0]!, minutes: 'breit * 2' }] };
    expect(() => costFurniture(cabinet, 1, broken)).toThrow('formula: Zuschnitt');
  });
});

const sofa: ProductData = {
  sourceId: newId(),
  rev: 3,
  name: 'Sofa Linea',
  manufacturer: 'Muster',
  articleNumber: 'L-200',
  category: 'Sofa',
  variant: 'Stoff B',
  unit: 'piece',
  link: '',
  salesPrice: 1899.9,
};
const parquet: ProductData = {
  ...sofa,
  name: 'Parkett',
  variant: '',
  unit: 'm2',
  salesPrice: 64.5,
};

describe('Der verbindende Ablauf (Architektur 2.4)', () => {
  const [level, room, body, definition, product, floor, floorProduct] = Array.from(
    { length: 7 },
    newId,
  ) as [string, string, string, string, string, string, string];
  const corners = [
    [0, 0],
    [4000, 0],
    [4000, 3000],
    [0, 3000],
  ] as [number, number][];
  const house = run(
    startHistory(createDocument({ id: newId(), number: '1', title: 'T', at: AT })),
    { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
    {
      type: 'addWalls',
      levelId: level,
      walls: corners.map((start, i) => ({
        id: newId(),
        start,
        end: corners[(i + 1) % 4]!,
        thickness: 100,
      })),
      room: { id: room, name: 'Wohnzimmer', at: [1000, 1000] },
    },
  );
  const placed = run(house, {
    type: 'addBody',
    id: body,
    definitionId: definition,
    definition: {
      kind: 'box',
      name: 'Sofa Linea',
      size: [2000, 900, 800],
      color: '#808080',
      productId: product,
    },
    levelId: level,
    position: [2000, 1500, 0],
    rotation: 0,
    product: { id: product, data: sofa },
  });
  const calculation = newCalculation(house.document.projectId);

  it('ein aufgestelltes Sofa steht mit Ausführung, Raum und Preis im Angebot', () => {
    const offer = offerOf(placed.document, calculation, undefined);
    expect(offer.lines).toMatchObject([
      {
        text: 'Sofa Linea',
        detail: 'Muster, L-200, Stoff B · Wohnzimmer',
        quantity: 1,
        unit: 'piece',
        price: 1899.9,
        net: 189990,
      },
    ]);
    expect(offer).toMatchObject({ net: 189990, tax: 36098, gross: 226088, complete: true });
    const two = run(placed, {
      type: 'repeatBody',
      id: newId(),
      placementId: body,
      position: [1000, 1500, 0],
    });
    expect(offerOf(two.document, calculation, undefined).lines).toMatchObject([
      { quantity: 2, net: 379980 },
    ]);
  });

  it('gelöscht verschwindet es samt Artikel, Rückgängig bringt beides wieder', () => {
    const gone = run(placed, { type: 'removePlacement', id: body });
    expect(gone.document.entities.products).toEqual({});
    expect(offerOf(gone.document, calculation, undefined)).toMatchObject({
      lines: [],
      complete: false,
    });
    expect(undo(gone).document.entities).toEqual(placed.document.entities);
    expect(validateDocument(placed.document)).toEqual([]);
  });

  it('Bodenbelag zählt in Quadratmetern mit Verschnitt', () => {
    const laid = run(
      house,
      {
        type: 'addMaterial',
        id: floor,
        material: {
          name: 'Parkett',
          color: '#aa8855',
          roughness: 0.5,
          metalness: 0,
          productId: floorProduct,
        },
        product: { id: floorProduct, data: parquet },
      },
      { type: 'updateRoom', id: room, changes: { floorMaterialId: floor } },
    );
    const key = `product:${floorProduct}`;
    const area = 3.9 * 2.9;
    const offer = offerOf(laid.document, calculation, undefined);
    expect(offer.lines).toMatchObject([{ key, unit: 'm2', quantity: 11.31, net: 72950 }]);
    expect(area).toBeCloseTo(11.31, 6);
    const more = offerOf(
      laid.document,
      { ...calculation, lines: { [key]: { waste: 10, price: 50 } } },
      undefined,
    );
    expect(more.lines).toMatchObject([{ quantity: 12.44, price: 50, net: 62200 }]);
    const byPiece = run(laid, {
      type: 'updateProduct',
      id: floorProduct,
      product: { ...parquet, unit: 'piece' },
    });
    expect(offerOf(byPiece.document, calculation, undefined)).toMatchObject({
      lines: [{ problem: 'unit' }],
      complete: false,
    });
    const without = run(laid, { type: 'removeMaterial', id: floor });
    expect(without.document.entities.products).toEqual({});
  });

  it('Möbel brauchen Regeln, Beispielwerte sperren das Angebot', () => {
    const { name, size, parameters, rules: parts } = structuredClone(FURNITURE_TEMPLATES.cabinet);
    const furnished = run(house, {
      type: 'addBody',
      id: body,
      definitionId: definition,
      definition: { kind: 'furniture', name, size: size as never, parameters, rules: parts },
      levelId: level,
      position: [2000, 1500, 0],
      rotation: 0,
    }).document;
    const problem = (costs?: CostRules, lines = {}) =>
      offerOf(furnished, { ...calculation, lines }, costs).lines[0]?.problem;
    expect(problem()).toBe('no-rules');
    expect(problem({ ...rules, example: true })).toBe('example');
    expect(problem(undefined, { [`furniture:${definition}`]: { price: 3000 } })).toBeUndefined();
    expect(offerOf(furnished, calculation, rules)).toMatchObject({
      net: 240391,
      gross: 286065,
      complete: true,
    });
  });

  it('Nachlass und weggelassene Zeilen', () => {
    const extra = {
      id: newId(),
      text: 'Nachlass',
      quantity: 1,
      unit: 'flat' as const,
      price: -99.9,
    };
    const offer = offerOf(
      placed.document,
      { ...calculation, extra: [extra], lines: { [`product:${product}`]: { omitted: true } } },
      undefined,
    );
    expect(offer).toMatchObject({ net: -9990, tax: -1898, gross: -11888, complete: true });
  });

  it('eine neue Fassung des Artikels ändert Preis, Namen und Maße', () => {
    const next = run(placed, {
      type: 'updateProduct',
      id: product,
      product: { ...sofa, rev: 4, name: 'Sofa Linea II', salesPrice: 1950 },
      size: [2100, 900, 800],
    }).document;
    expect(next.entities.definitions[definition]).toMatchObject({
      name: 'Sofa Linea II',
      size: [2100, 900, 800],
    });
    expect(next.entities.products[product]).toMatchObject({ rev: 4, salesPrice: 1950 });
  });

  it('Moodboard hält Artikel fest, bis es sie nicht mehr zeigt', () => {
    const [id, item, own] = [newId(), newId(), newId()];
    const at = { id: item, x: 0, y: 0, width: 0.2, height: 0.1 };
    const shown = run(
      house,
      { type: 'addBoard', id, board: { title: 'Stimmung', background: '#ffffff', items: [] } },
      {
        type: 'updateBoard',
        id,
        changes: { items: [{ ...at, kind: 'text', text: 'Sofa', productId: own }] },
        product: { id: own, data: sofa },
      },
    );
    expect(validateDocument(shown.document)).toEqual([]);
    expect(Object.keys(shown.document.entities.products)).toEqual([own]);
    const cleared = run(shown, { type: 'updateBoard', id, changes: { items: [] } });
    expect(cleared.document.entities.products).toEqual({});
    expect(() =>
      run(shown, {
        type: 'updateBoard',
        id,
        changes: { items: [{ ...at, kind: 'text', productId: newId() }] },
      }),
    ).toThrow('missing-reference');
  });
});

describe('Verzeichnisse', () => {
  const product: ProductFields = {
    name: 'Söfa Größe L',
    manufacturer: 'Émile',
    articleNumber: 'X-1',
    category: 'Sofa',
    description: '',
    link: '',
    unit: 'piece',
    size: [2000, 900, 800],
    salesPrice: 10,
    variants: [],
    surface: null,
    image: null,
    model: null,
    license: '',
  };
  const quote: Quote = {
    projectId: newId(),
    number: 'AN-2027-001',
    status: 'sent',
    date: '2027-01-02',
    validUntil: '2027-02-01',
    recipient: '',
    sender: null,
    project: 'P',
    intro: '',
    terms: '',
    lines: [{ text: 'A', detail: '', quantity: 1, unit: 'flat', price: 1, net: 100 }],
    tax: 19,
    net: 100,
    taxAmount: 19,
    gross: 119,
  };

  it('findet ohne Rücksicht auf Umlaute, Akzente und Großschreibung', () => {
    const { search } = keysOf('product', product);
    for (const words of ['söfa', 'SOFA emile', 'grosse x-1', 'Größe'])
      expect(searchWords(words).every((word) => search.includes(word))).toBe(true);
  });

  it('prüft Preise, Lizenz und Summen', () => {
    const ok = (fields: object) =>
      recordSchemas.product.safeParse({ ...product, ...fields }).success;
    expect(ok({})).toBe(true);
    expect(ok({ salesPrice: 1.23456 })).toBe(false);
    expect(ok({ link: 'javascript:alert(1)' })).toBe(false);
    const image = { sha256: 'a'.repeat(64), size: 1, name: 'x.png' };
    expect(ok({ image })).toBe(false);
    expect(ok({ image, license: 'eigenes Foto' })).toBe(true);
    expect(recordSchemas.quote.safeParse(quote).success).toBe(true);
    expect(recordSchemas.quote.safeParse({ ...quote, net: 101, gross: 120 }).success).toBe(false);
    expect(recordSchemas.quote.safeParse({ ...quote, gross: 120 }).success).toBe(false);
  });

  it('ein verschicktes Angebot ändert nur noch seinen Status', () => {
    expect(mayReplace('quote', quote, { ...quote, status: 'accepted' })).toBe(true);
    expect(mayReplace('quote', quote, { ...quote, status: 'draft' })).toBe(false);
    expect(mayReplace('quote', quote, { ...quote, intro: 'neu' })).toBe(false);
    expect(mayReplace('quote', { ...quote, status: 'draft' }, { ...quote, intro: 'x' })).toBe(true);
    expect([mayRemove('quote', quote), mayRemove('quote', { ...quote, status: 'draft' })]).toEqual([
      false,
      true,
    ]);
  });

  it('zählt Angebotsnummern weiter', () => {
    expect(nextQuoteNumber([], 2027)).toBe('AN-2027-001');
    expect(nextQuoteNumber(['AN-2027-009-2', 'AN-2026-400'], 2027)).toBe('AN-2027-010');
    expect(nextQuoteVersion('AN-2027-009', ['AN-2027-009', 'AN-2027-009-2'])).toBe('AN-2027-009-3');
    expect(nextQuoteVersion('AN-2027-009-2', ['AN-2027-009-2'])).toBe('AN-2027-009-3');
  });
});
