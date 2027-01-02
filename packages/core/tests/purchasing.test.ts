import { describe, expect, it } from 'vitest';
import {
  createDocument,
  deliveryOf,
  exampleCosts,
  execute,
  FURNITURE_TEMPLATES,
  keysOf,
  lineCost,
  marginOf,
  mayRemove,
  mayReplace,
  needsOf,
  newActuals,
  newCalculation,
  newId,
  nextOrderNumber,
  offerOf,
  ordersFrom,
  recordSchemas,
  reviewOf,
  startHistory,
  type Command,
  type Order,
  type Purchase,
  type Quote,
} from '../src/index';

const AT = '2027-01-02T09:00:00.000Z';
const [project, level, source, product, cabinet, variant] = Array.from({ length: 6 }, newId) as [
  string,
  string,
  string,
  string,
  string,
  string,
];
const rules = { ...exampleCosts(newId), example: false };
const sofa = {
  sourceId: source,
  rev: 1,
  variantId: variant,
  name: 'Sofa',
  manufacturer: 'Beispiel',
  articleNumber: 'S-1',
  category: '',
  variant: 'grün',
  unit: 'piece' as const,
  link: '',
  salesPrice: 1900,
};
const body = (definition: object, definitionId: string, extra = {}): Command =>
  ({
    type: 'addBody',
    id: newId(),
    definitionId,
    definition,
    levelId: level,
    position: [0, 0, 0],
    rotation: 0,
    ...extra,
  }) as Command;
const { name, size, parameters, rules: parts } = structuredClone(FURNITURE_TEMPLATES.cabinet);
const commands: Command[] = [
  { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
  body(
    { kind: 'box', name: 'Sofa', productId: product, size: [2000, 900, 800], color: '#808080' },
    newId(),
    { product: { id: product, data: sofa } },
  ),
  body({ kind: 'furniture', name, size, parameters, rules: parts }, cabinet),
];
const { document } = commands.reduce(
  (history, command) => execute(history, command, AT),
  startHistory(createDocument({ id: project, number: '2027-001', title: 'Haus', at: AT })),
);
const offer = offerOf(document, newCalculation(project), rules);
const purchases = new Map<string, Purchase>([
  [source, { supplier: 'Polster GmbH', price: 1000, variants: { [variant]: 1100 } }],
]);
const details = { projectId: project, date: '2027-01-02', project: '2027-001 Haus', sender: null };
const numberOf = (index: number) => nextOrderNumber(Array(index).fill('BE-2027-001'), 2027);
const sent = (order: Order, received = 0): Order => ({
  ...order,
  status: 'ordered',
  lines: order.lines.map((line) => ({ ...line, received })),
});

describe('Bedarf und Bestellung', () => {
  it('kennt Artikel mit dem Preis ihrer Ausführung und das Material der Möbel', () => {
    const needs = needsOf(document, offer, purchases, []);
    expect(needs[0]).toMatchObject({
      key: `product:${source}:${variant}`,
      supplier: 'Polster GmbH',
      needed: 1,
      open: 1,
      price: 1100,
    });
    const cost = offer.lines.find((line) => line.cost)!.cost!;
    const material = needs.filter((need) => need.source === 'material');
    expect(material).toHaveLength(cost.materials.length);
    expect(material.reduce((sum, need) => sum + need.cost!, 0)).toBe(cost.material);
    expect(needsOf(document, offer, new Map(), [])[0]!.price).toBeUndefined();
  });

  it('macht je Lieferant einen gültigen Entwurf und zählt ihn mit', () => {
    const orders = ordersFrom(needsOf(document, offer, purchases, []), details, numberOf);
    expect(orders.map(({ supplier, number }) => [supplier, number])).toEqual([
      ['Polster GmbH', 'BE-2027-001'],
      ['Lieferant noch offen', 'BE-2027-002'],
    ]);
    for (const order of orders) expect(recordSchemas.order.safeParse(order).success).toBe(true);
    expect(orders[0]!.net).toBe(110_000);
    const drafted = needsOf(document, offer, purchases, orders);
    expect(drafted.every(({ open, drafted: count }) => open === 0 && count > 0)).toBe(true);
    const ordered = needsOf(document, offer, purchases, [sent(orders[0]!, 1)]);
    expect(ordered[0]).toMatchObject({ open: 0, ordered: 1, received: 1, surplus: 0 });
  });

  it('warnt, wenn Bestelltes aus dem Projekt verschwindet, und lässt die Bestellung stehen', () => {
    const [order] = ordersFrom(needsOf(document, offer, purchases, []), details, numberOf);
    const placement = Object.values(document.entities.placements).find(
      ({ ref }) => 'definitionId' in ref && ref.definitionId !== cabinet,
    )!;
    const gone = execute(
      startHistory(document),
      { type: 'removePlacement', id: placement.id },
      AT,
    ).document;
    const less = offerOf(gone, newCalculation(project), rules);
    const needs = needsOf(gone, less, purchases, [sent(order!)]);
    expect(needs.find(({ key }) => key.startsWith('product:'))).toMatchObject({
      text: 'Sofa',
      needed: 0,
      surplus: 1,
      open: 0,
    });
    const cancelled = { ...order!, status: 'cancelled' as const };
    expect(needsOf(gone, less, purchases, [cancelled]).some(({ surplus }) => surplus > 0)).toBe(
      false,
    );
  });

  it('hält aufgerundete Platten nicht für zu viel, wohl aber ein Stück mehr', () => {
    const orders = ordersFrom(needsOf(document, offer, purchases, []), details, numberOf);
    const more = orders.map((order) => ({
      ...sent(order),
      lines: order.lines.map((line) => ({ ...line, quantity: line.quantity + 1 })),
    }));
    const needs = needsOf(document, offer, purchases, more);
    for (const { unit, surplus, text } of needs)
      expect(surplus, text).toBe(unit === 'piece' ? 1 : 0);
  });

  it('nach dem Bestellen ändern sich nur Lieferung, Termin und Notiz', () => {
    const [draft] = ordersFrom(needsOf(document, offer, purchases, []), details, numberOf);
    const order = sent(draft!);
    expect(mayReplace('order', draft!, { ...draft!, supplier: 'Andere' })).toBe(true);
    const later = { ...sent(draft!, 1), expectedOn: '2027-02-01', notes: 'Anruf' };
    expect(mayReplace('order', order, later)).toBe(true);
    expect(mayReplace('order', order, { ...order, status: 'cancelled' })).toBe(true);
    expect(mayReplace('order', order, { ...order, status: 'draft' })).toBe(false);
    expect(mayReplace('order', order, { ...order, supplier: 'Andere' })).toBe(false);
    const cheaper = order.lines.map((line) => ({ ...line, quantity: 2 }));
    expect(mayReplace('order', order, { ...order, lines: cheaper })).toBe(false);
    expect([mayRemove('order', draft!), mayRemove('order', order)]).toEqual([true, false]);
    expect(keysOf('order', order)).toMatchObject({
      project,
      unique: 'BE-2027-001',
      search: 'be-2027-001 polster gmbh',
    });
    expect([deliveryOf(order), deliveryOf(later)]).toEqual(['none', 'all']);
  });
});

describe('Nachkalkulation', () => {
  const cost = offer.lines.find((line) => line.cost)!.cost!;
  const actuals = newActuals(project);
  const review = (changes = {}) =>
    reviewOf({
      offer,
      needs: needsOf(document, offer, purchases, []),
      orders: [],
      quotes: [],
      actuals,
      ...changes,
    });

  it('stellt geplante und wirkliche Einzelkosten gegenüber', () => {
    const planned = review();
    expect(planned.planned).toBe(110_000 + cost.material + cost.labour);
    expect(planned).toMatchObject({ actual: 0, revenue: offer.net, revenueFrom: 'calculation' });
    expect(planned.plannedMargin).toBe(offer.net - planned.planned);
    const [order] = ordersFrom(needsOf(document, offer, purchases, []), details, numberOf);
    const entry = { id: newId(), date: '2027-01-05', text: 'Montage' };
    const entries = [
      { ...entry, kind: 'site' as const, minutes: 90, rate: 60, amount: 9000 },
      { ...entry, kind: 'other' as const, minutes: null, rate: null, amount: 2500 },
    ];
    expect(recordSchemas.actuals.safeParse({ ...actuals, entries }).success).toBe(true);
    const wrong = { ...actuals, entries: [{ ...entries[0], amount: 1 }] };
    expect(recordSchemas.actuals.safeParse(wrong).success).toBe(false);
    const done = review({
      orders: [sent(order!), order!],
      quotes: [{ status: 'accepted', net: 500_000 } as Quote, { status: 'sent', net: 1 } as Quote],
      actuals: { ...actuals, entries },
    });
    // Nur die verschickte Bestellung zählt, nicht der Entwurf.
    expect(done).toMatchObject({
      revenue: 500_000,
      actual: 110_000 + 9000 + 2500,
      actualMargin: 378_500,
    });
    expect(done.rows.find(({ kind }) => kind === 'site')).toMatchObject({ actualMinutes: 90 });
  });

  it('nennt fehlende Einkaufspreise, statt sie als null zu rechnen', () => {
    expect(review({ needs: needsOf(document, offer, new Map(), []) }).unpriced).toEqual(['Sofa']);
    const line = offer.lines.find(({ source }) => source === 'product')!;
    expect(lineCost(line, () => undefined)).toBeUndefined();
    expect(lineCost(line, () => 1100)).toBe(110_000);
    expect(marginOf(190_000, 110_000)).toBe(42.1);
    expect(marginOf(0, 5)).toBeUndefined();
  });
});
