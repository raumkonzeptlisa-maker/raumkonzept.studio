import {
  collisionsOf,
  drawPlan,
  EMPTY_PRODUCT,
  exampleCosts,
  execute,
  newCalculation,
  newId,
  offerOf,
  openDocument,
  planOfLevel,
  productFieldsSchema,
  quoteFrom,
  startHistory,
  validateDocument,
  type History,
  type ProductFields,
} from '@interior-studio/core';
import { quoteSheets, writePdf } from '@interior-studio/io';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { findFurniture } from '../src/modules/model/furniture-search';
import { nameOf } from '../src/modules/plan/ElementsPanel';
import { sampleFlat } from '../src/modules/projects/sample-flat';
import {
  definitionOf,
  elevationOf,
  productFor,
  variantColors,
  type ProductRecord,
} from '../src/modules/library/project-library';

const AT = '2027-01-02T09:00:00.000Z';
const flat = () => sampleFlat({ number: '2027-001', at: AT });
const levelOf = (document: ReturnType<typeof flat>) => Object.keys(document.entities.levels)[0]!;

describe('Musterwohnung', () => {
  const document = flat();
  const plan = planOfLevel(document, levelOf(document))!;

  it('hat vier geschlossene Räume und ist gültig', () => {
    expect(validateDocument(document)).toEqual([]);
    expect(plan.problems).toEqual([]);
    expect(plan.unassigned).toEqual([]);
    expect(plan.rooms.map(({ room, state }) => [room.name, state])).toEqual([
      ['Wohnen und Kochen', 'closed'],
      ['Schlafen', 'closed'],
      ['Flur', 'closed'],
      ['Bad', 'closed'],
    ]);
  });

  it('nichts steht ineinander', () => {
    const hits = collisionsOf(plan).map(({ id, other }) => [nameOf(plan, id), nameOf(plan, other)]);
    expect(hits).toEqual([]);
  });

  it('übersteht Speichern und Öffnen, lässt sich ändern und ergibt Plan und Angebot', () => {
    const opened = openDocument(JSON.parse(JSON.stringify(document)));
    expect(opened).toMatchObject({ status: 'ok', unknownFeatures: [], document });
    const sofa = plan.bodies.find(({ definition }) => definition.name === 'Sofa')!;
    const changed = execute(
      startHistory(document),
      {
        type: 'updatePlacement',
        id: sofa.placement.id,
        changes: { position: [3000, 3000, 0], rotation: 0 },
      },
      AT,
    );
    expect(validateDocument(changed.document)).toEqual([]);
    expect(drawPlan(changed.document, levelOf(document), 50).length).toBeGreaterThan(300);
    const offer = offerOf(document, newCalculation(document.projectId), undefined);
    const find = (text: string) => offer.lines.find((line) => line.text.startsWith(text));
    expect(find('Sofa')).toMatchObject({ quantity: 1, price: 1890 });
    expect(find('Parkett')).toMatchObject({ unit: 'm2' });
    expect(find('Stuhl')).toMatchObject({ problem: 'no-price' });
  });

  it('ergibt mit Kalkulationswerten und eigenen Preisen ein Angebot als PDF', async () => {
    const costs = exampleCosts(newId);
    const empty = newCalculation(document.projectId);
    const open = offerOf(document, empty, costs).lines.filter(({ problem }) => problem);
    const lines = Object.fromEntries(open.map(({ key }) => [key, { price: 100 }]));
    const offer = offerOf(document, { ...empty, lines }, costs);
    expect(offer.complete).toBe(true);
    const quote = quoteFrom(offer, {
      projectId: document.projectId,
      number: 'AN-2027-001',
      date: '2027-01-02',
      recipient: 'Kim Beispiel',
      sender: null,
      project: '2027-001 Musterwohnung',
      tax: 19,
    });
    const { bytes, replaced } = writePdf(quoteSheets(quote), { title: 'x', at: new Date(AT) });
    expect(replaced).toEqual([]);
    const pdf = await getDocument({ data: bytes.slice() }).promise;
    let text = '';
    for (let page = 1; page <= pdf.numPages; page += 1) {
      const { items } = await (await pdf.getPage(page)).getTextContent();
      text += items.flatMap((item) => ('str' in item ? [item.str] : [])).join(' ');
    }
    for (const word of ['Sofa', 'Stuhl', 'Stehleuchte', 'Parkett', 'Waschtisch'])
      expect(text).toContain(word);
  });
});

describe('Ausführungen eines Artikels', () => {
  const [green, blue, plain] = [newId(), newId(), newId()] as [string, string, string];
  const file = { sha256: 'b'.repeat(64), size: 10, name: 'sessel.glb' };
  const fields: ProductFields = {
    ...EMPTY_PRODUCT,
    name: 'Sessel Ava',
    articleNumber: 'A',
    size: [800, 800, 900],
    salesPrice: 100,
    model: file,
    modelPart: 'Stoff',
    variants: [
      { id: green, name: 'Grün', articleNumber: 'A-1', color: '#00aa00', salesPrice: 110 },
      { id: blue, name: 'Blau', articleNumber: 'A-2', color: '#0000aa', salesPrice: 120 },
      { id: plain, name: 'Natur', articleNumber: 'A-3', color: '', salesPrice: null },
    ],
  };
  const record = { id: newId(), version: 1, fields } as ProductRecord;
  const levelId = newId();
  const empty = (): History => {
    const document = flat();
    return execute(
      startHistory(document),
      { type: 'addLevel', id: levelId, name: 'Oben', elevation: 2800, height: 2500 },
      AT,
    );
  };
  const definitionId = newId();
  const place = (history: History, variantId: string) => {
    const { id, product } = productFor(history.document, record, variantId, undefined);
    return execute(
      history,
      {
        type: 'addBody',
        id: newId(),
        definitionId,
        definition: definitionOf(fields, variantId, id)!,
        levelId,
        position: [0, 0, 0],
        rotation: 0,
        ...(product && { product }),
      },
      AT,
    );
  };
  const line = (history: History) =>
    offerOf(history.document, newCalculation(history.document.projectId), undefined).lines.find(
      ({ text }) => text === 'Sessel Ava',
    );

  it('drei Ausführungen zeigen drei Farben, Nummern und Preise, auch beim Wechseln', () => {
    let history = place(empty(), green);
    const state = () => ({
      colors: (history.document.entities.definitions[definitionId] as { colors?: object }).colors,
      detail: line(history)!.detail,
      price: line(history)!.price,
    });
    const count = Object.keys(history.document.entities.products).length;
    expect(state()).toEqual({
      colors: { Stoff: '#00aa00' },
      detail: expect.stringContaining('A-1, Grün'),
      price: 110,
    });
    const choose = (variantId: string) => {
      const { id, product } = productFor(history.document, record, variantId, undefined);
      history = execute(
        history,
        {
          type: 'updateDefinition',
          id: definitionId,
          changes: { productId: id, ...variantColors(fields, variantId, 'model') },
          ...(product && { product }),
        },
        AT,
      );
    };
    choose(blue);
    expect(state()).toEqual({
      colors: { Stoff: '#0000aa' },
      detail: expect.stringContaining('A-2, Blau'),
      price: 120,
    });
    choose(plain);
    expect(state()).toEqual({
      colors: undefined,
      detail: expect.stringContaining('A-3, Natur'),
      price: 100,
    });
    // Der vorige Artikel bleibt nicht als Rest im Projekt.
    expect(Object.keys(history.document.entities.products)).toHaveLength(count);
  });

  it('ein Artikel ohne diese Angaben verhält sich wie bisher', () => {
    const old = structuredClone(fields);
    delete old.modelPart;
    const licensed = { ...old, license: 'eigenes Modell' };
    expect(productFieldsSchema.parse(licensed)).toEqual(licensed);
    expect(definitionOf(old, green, 'x')).toEqual({
      kind: 'model',
      name: 'Sessel Ava',
      productId: 'x',
      size: [800, 800, 900],
      sha256: file.sha256,
    });
    expect(variantColors(old, green, 'model')).toEqual({});
    expect(elevationOf(old, 2500)).toBe(0);
  });

  it('eine Leuchte aus der Bibliothek bringt ihr Licht mit und hängt an der Decke', () => {
    const light = { kind: 'lamp', lumens: 900, kelvin: 3000, beam: 60, height: 80 } as const;
    const lamp = productFieldsSchema.parse({
      ...fields,
      model: null,
      size: [400, 400, 700],
      light: { ...light, mount: 'ceiling' },
    });
    expect(definitionOf(lamp, undefined, 'x')).toMatchObject({ kind: 'box', light });
    expect(elevationOf(lamp, 2500)).toBe(1800);
    expect(productFieldsSchema.safeParse({ ...lamp, light: { ...light, lumens: 0 } }).success).toBe(
      false,
    );
  });
});

it('das Möbelmenü findet auch andere Wörter für dasselbe Möbel', () => {
  const found = (text: string) => findFurniture(text).flatMap(({ ids }) => ids);
  expect(found('couch')).toEqual(['sofa', 'coffeeTable']);
  expect(found('oberschrank')).toEqual(['wallCabinet']);
  expect(found('Bad')).toContain('shower');
  expect(found('raumschiff')).toEqual([]);
  expect(findFurniture('').map(({ label }) => label)).toEqual([
    'Wohnen',
    'Schlafen',
    'Küche',
    'Bad',
    'Leuchten',
  ]);
});
