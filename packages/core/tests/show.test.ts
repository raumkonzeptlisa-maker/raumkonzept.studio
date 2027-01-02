import { expect, it } from 'vitest';
import {
  createDocument,
  execute,
  newId,
  showOf,
  showSchema,
  shownQuote,
  shownQuoteSchema,
  startHistory,
  undo,
  withoutClients,
  type Command,
  type Quote,
} from '../src/index';

const AT = '2027-01-02T09:00:00.000Z';
const [project, level, source, product, board, presentation, text, picture, list] = Array.from(
  { length: 9 },
  newId,
) as [string, string, string, string, string, string, string, string, string];
const SHA = 'a'.repeat(64);

const start = () =>
  startHistory(createDocument({ id: project, number: '2027-001', title: 'Haus', at: AT }));
const run = (commands: Command[], history = start()) =>
  commands.reduce((before, command) => execute(before, command, AT), history);
const sofa: Command = {
  type: 'addBody',
  id: newId(),
  definitionId: newId(),
  definition: {
    kind: 'box',
    name: 'Sofa',
    productId: product,
    size: [2000, 900, 800],
    color: '#808080',
  },
  levelId: level,
  position: [0, 0, 0],
  rotation: 0,
  product: {
    id: product,
    data: {
      sourceId: source,
      rev: 1,
      name: 'Sofa',
      manufacturer: 'Beispiel',
      articleNumber: 'S-1',
      category: '',
      variant: 'grün',
      unit: 'piece',
      link: '',
      salesPrice: 1900,
    },
  },
} as Command;
const show: Command = {
  type: 'addPresentation',
  id: presentation,
  presentation: {
    title: 'Entwurf für Kim',
    intro: 'Guten Tag',
    items: [
      { id: text, kind: 'text', title: 'Idee', text: 'Ruhig und hell.', approval: false },
      { id: picture, kind: 'board', boardId: board, title: 'Farben', text: '', approval: true },
      { id: list, kind: 'products', title: 'Artikel', text: '', approval: true },
    ],
  },
};
const base: Command[] = [
  { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
  sofa,
  { type: 'addBoard', id: board, board: { title: 'Farben', background: '#ffffff', items: [] } },
  show,
];

it('zeigt Artikel mit Menge und nirgends einen Preis', async () => {
  const { document } = run(base);
  const built = await showOf(
    document,
    document.entities.presentations[presentation]!,
    undefined,
    async () => ({ sha256: SHA, width: 800, height: 600 }),
  );
  expect(showSchema.parse(built)).toEqual(built);
  expect(built.pages.map(({ kind }) => kind)).toEqual(['text', 'image', 'products']);
  expect(built.pages[2]!.products).toEqual([
    expect.objectContaining({ name: 'Sofa', quantity: 1, unit: 'piece' }),
  ]);
  expect(JSON.stringify(built)).not.toMatch(/price|cost|1900/i);
  const page = { ...built.pages[2]!, purchasePrice: 1100 };
  expect(showSchema.safeParse({ ...built, pages: [page] }).success).toBe(false);
});

it('behält eine Seite mit ihrem Text, wenn das Bild fehlt', async () => {
  const { document } = run(base);
  const built = await showOf(
    document,
    document.entities.presentations[presentation]!,
    null,
    async () => undefined,
  );
  expect(built.pages[1]).toEqual({
    id: picture,
    kind: 'image',
    title: 'Farben',
    text: '',
    approval: true,
  });
});

it('nimmt aus einem Angebot nur mit, was darauf steht', () => {
  const quote = {
    projectId: project,
    number: 'AN-2027-001',
    status: 'sent',
    date: '2027-01-02',
    validUntil: '2027-02-01',
    recipient: 'Kim Muster',
    intro: '',
    terms: '',
    notes: 'Marge 31 %',
    lines: [
      { text: 'Sofa', detail: '', quantity: 1, unit: 'piece', price: 1900, net: 190_000, cost: 1 },
    ],
    tax: 19,
    net: 190_000,
    taxAmount: 36_100,
    gross: 226_100,
  } as unknown as Quote;
  const shown = shownQuote(quote);
  expect(shownQuoteSchema.parse(shown)).toEqual(shown);
  expect(JSON.stringify(shown)).not.toMatch(/Marge|Kim|cost/);
});

it('entfernt mit einem Moodboard auch dessen Seite, und Rückgängig bringt beides zurück', () => {
  const before = run(base);
  const after = run([{ type: 'removeBoard', id: board }], before);
  const items = (history: typeof before) =>
    history.document.entities.presentations[presentation]!.items.map(({ id }) => id);
  expect(items(after)).toEqual([text, list]);
  expect(items(undo(after))).toEqual([text, picture, list]);
});

it('gibt Präsentationen ohne Kundendaten nicht weiter', () => {
  const stripped = withoutClients(run(base).document);
  expect(stripped.entities.presentations).toEqual({});
  expect(JSON.stringify(stripped)).not.toContain('Kim');
});
