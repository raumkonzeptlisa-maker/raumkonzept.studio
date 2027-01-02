import type { AskAssistant, AssistantAnswer, AssistantState } from '@interior-studio/contracts';
import { EMPTY_PRODUCT, newId, type ProductFields } from '@interior-studio/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiError, type AiProvider, type AiQuestion } from '../src/modules/assistant/provider';
import { MAX_OFFERED } from '../src/modules/assistant/questions';
import { startServer } from './harness';

/** Ein Anbieter nur für den Test. Er merkt sich, was bei ihm ankommt. */
const asked: AiQuestion[] = [];
let respond: (question: AiQuestion) => unknown;
const usage = { inputTokens: 1000, outputTokens: 500 };
const ai: AiProvider = {
  name: 'Testanbieter',
  model: 'test-1',
  price: { input: 4, output: 20 },
  imageTokens: 5000,
  ask: async (question) => {
    asked.push(question);
    return { output: await respond(question), usage };
  },
};
/** 1000 Tokens zu 4 $ und 500 zu 20 $ je Million sind 1,4 Cent. */
const COST = 1.4;

let server: Awaited<ReturnType<typeof startServer>>;
let studio: Awaited<ReturnType<typeof server.createStudio>>;
let designer: typeof studio.owner;
let contributor: typeof studio.owner;
let sofa: string;
beforeAll(async () => {
  server = await startServer({ ai });
}, 60_000);
afterAll(() => server.stop());

const product = (fields: Partial<ProductFields>) => ({
  id: newId(),
  version: 0,
  fields: { ...EMPTY_PRODUCT, ...fields },
});
const save = async (kind: string, records: object[]) =>
  expect(
    (await studio.owner.send('PUT', `orgs/${studio.orgId}/records/${kind}`, { records })).status,
  ).toBe(204);
const path = () => `orgs/${studio.orgId}/assistant`;
const enable = (limitCents = 1000, person = studio.owner) =>
  person.send('PUT', path(), { enabled: true, limitCents, provider: 'Testanbieter' });
const ask = (body: AskAssistant, person = designer) =>
  person.send('POST', `${path()}/questions`, body);
const stateOf = async (): Promise<AssistantState> => (await designer.send('GET', path())).body;
const question: AskAssistant = { kind: 'products', text: 'Ein Sofa für zwei Personen' };

beforeEach(async () => {
  asked.length = 0;
  respond = () => ({ products: [] });
  studio = await server.createStudio();
  designer = await studio.add('designer');
  contributor = await studio.add('contributor');
  const entry = product({
    name: 'Sofa Linea',
    category: 'Sitzen',
    size: [2000, 900, 800],
    salesPrice: 1899,
  });
  sofa = entry.id;
  await save('product', [entry, product({ name: 'Lampe', category: 'Licht' })]);
  const purchase = { supplier: 'Geheimer Lieferant', price: 777.77, variants: {} };
  await save('purchase', [{ id: sofa, version: 0, fields: purchase }]);
}, 60_000);

describe('Zustimmung', () => {
  it('ist zuerst aus, und dann geht keine Frage hinaus', async () => {
    expect(await stateOf()).toEqual({
      provider: { name: 'Testanbieter', model: 'test-1' },
      enabled: false,
      limitCents: 0,
      spentCents: 0,
    });
    const refused = await ask(question);
    expect([refused.status, refused.text]).toEqual([409, '{"error":"assistant-off"}']);
    expect(asked).toEqual([]);
  });

  it('geben nur Inhaber und Verwaltung, und nur für den genannten Anbieter', async () => {
    expect((await enable(1000, designer)).status).toBe(403);
    const other = { enabled: true, limitCents: 1000, provider: 'Anderer' };
    expect((await studio.owner.send('PUT', path(), other)).status).toBe(409);
    expect((await enable()).status).toBe(204);
    expect((await stateOf()).enabled).toBe(true);
    expect((await ask(question, contributor)).status).toBe(403);
    expect((await ask(question)).status).toBe(200);
    expect((await studio.owner.send('PUT', path(), { enabled: false })).status).toBe(204);
    expect((await ask(question)).status).toBe(409);
    expect(asked).toHaveLength(1);
  });

  it('gilt nicht für ein fremdes Studio', async () => {
    await enable();
    const stranger = await server.createStudio();
    expect((await ask(question, stranger.owner)).status).toBe(404);
  });
});

describe('Was hinausgeht', () => {
  it('sind Text, Artikel und Maße, aber keine Einkaufspreise und Lieferanten', async () => {
    await enable();
    const room = { width: 5000, depth: 4000, height: 2500, area: 20, doors: 1, windows: 2 };
    respond = () => ({ title: 'T', idea: 'I', colors: [], items: [] });
    expect((await ask({ kind: 'concept', text: 'Wohnzimmer, ruhig', room })).status).toBe(200);
    const sent = JSON.parse(asked[0]!.input) as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(['budget', 'products', 'room', 'text']);
    // Die Lampe hat keine Maße und lässt sich nicht aufstellen.
    expect(sent.products).toEqual([
      {
        id: sofa,
        name: 'Sofa Linea',
        category: 'Sitzen',
        description: '',
        millimetres: [2000, 900, 800],
        price: 1899,
      },
    ]);
    const all = JSON.stringify(asked);
    for (const secret of ['777', 'Geheimer', studio.orgId, designer.email])
      expect(all).not.toContain(secret);
  });

  it('nimmt keine weiteren Angaben an, zum Beispiel einen Kundennamen', async () => {
    await enable();
    const more = { ...question, client: 'Kim Beispiel' } as AskAssistant;
    expect((await ask(more)).status).toBe(400);
    expect(asked).toEqual([]);
  });

  it('bietet bei vielen Artikeln die passenden an und sagt, wie viele es sind', async () => {
    await enable(5000);
    const filler = Array.from({ length: 300 }, (_, i) =>
      product({ name: `Teppich ${i}`, category: 'Boden' }),
    );
    await save('product', [...filler, product({ name: 'Zeder Hocker', category: 'Holz' })]);
    const result: AssistantAnswer = (await ask({ kind: 'products', text: 'Hocker, aus Holz!' }))
      .body;
    expect(result.answer).toMatchObject({ offered: MAX_OFFERED, total: 303 });
    const { products } = JSON.parse(asked[0]!.input) as { products: { name: string }[] };
    expect(products[0]!.name).toBe('Zeder Hocker');
    // Auch ohne Treffer ist jede Kategorie vertreten.
    expect(products.map(({ name }) => name)).toContain('Sofa Linea');
  });
});

describe('Antworten', () => {
  beforeEach(() => enable());

  it('enthalten nur Artikel aus der eigenen Bibliothek', async () => {
    const reason = 'passt';
    respond = () => ({
      products: [
        { id: 'erfunden', reason },
        { id: sofa, reason },
        { id: sofa, reason },
        { id: newId(), reason },
      ],
    });
    const { answer, costCents }: AssistantAnswer = (await ask(question)).body;
    expect(answer).toMatchObject({ products: [{ id: sofa, reason }], dropped: 3, total: 2 });
    expect(costCents).toBeCloseTo(COST);
  });

  it('in falscher Form verwirft der Server, zählt sie aber mit', async () => {
    respond = () => ({ products: 'viele' });
    const failed = await ask(question);
    expect([failed.status, failed.text]).toEqual([502, '{"error":"assistant-failed"}']);
    expect((await stateOf()).spentCents).toBeCloseTo(COST);
  });

  it('zu einem Bild brauchen keine Bibliothek', async () => {
    const colors = [{ name: 'Salbei', color: '#8f9c86' }];
    respond = () => ({ style: 'S', summary: 'Z', colors, materials: ['Holz'], search: ['Sofa'] });
    const image = Buffer.alloc(300, 7).toString('base64');
    const result: AssistantAnswer = (await ask({ kind: 'image', image })).body;
    expect(result.answer).toMatchObject({ kind: 'image', colors });
    expect(asked[0]).toMatchObject({ input: '{}', image: { base64: image } });
  });
});

describe('Kostenlimit', () => {
  it('zählt den höchstmöglichen Preis vorher und den wirklichen danach', async () => {
    await enable(20);
    expect((await ask(question)).status).toBe(200);
    expect((await stateOf()).spentCents).toBeCloseTo(COST);
    // 8000 Tokens Antwort zu 20 $ sind allein 16 Cent. Bei 15 Cent geht nichts hinaus.
    await enable(15);
    const refused = await ask(question);
    expect([refused.status, refused.text]).toEqual([409, '{"error":"assistant-limit"}']);
    expect(asked).toHaveLength(1);
  });

  it('hält auch gleichzeitigen Fragen stand', async () => {
    await enable(40);
    let release = () => {};
    const gate = new Promise<void>((done) => (release = done));
    respond = async () => {
      await gate;
      return { products: [] };
    };
    let refused = 0;
    const open = Array.from({ length: 6 }, async () => {
      const response = await ask(question);
      if (response.status === 409) refused += 1;
      return response;
    });
    // Die abgelehnten sind sofort da, die anderen warten auf den Anbieter.
    await expect.poll(() => refused, { timeout: 10_000 }).toBe(4);
    release();
    const codes = (await Promise.all(open)).map(({ status }) => status).sort();
    expect(codes).toEqual([200, 200, 409, 409, 409, 409]);
    expect(asked).toHaveLength(2);
    expect((await stateOf()).spentCents).toBeCloseTo(2 * COST);
  });

  it('lässt bei unklaren Kosten den höchsten Betrag stehen', async () => {
    await enable();
    respond = () => Promise.reject(new Error('Verbindung weg'));
    expect((await ask(question)).status).toBe(502);
    expect((await stateOf()).spentCents).toBeGreaterThan(16);
  });

  it('berechnet bei einer Ablehnung nur, was der Anbieter nennt', async () => {
    await enable();
    respond = () => Promise.reject(new AiError('refused', { inputTokens: 0, outputTokens: 0 }));
    const refused = await ask(question);
    expect([refused.status, refused.text]).toEqual([422, '{"error":"assistant-refused"}']);
    expect((await stateOf()).spentCents).toBe(0);
  });
});

it('ohne Anbieter gibt es den Assistenten nicht', async () => {
  const plain = await startServer();
  try {
    const { orgId, owner } = await plain.createStudio();
    const url = `orgs/${orgId}/assistant`;
    expect((await owner.send('GET', url)).body).toEqual({
      enabled: false,
      limitCents: 0,
      spentCents: 0,
    });
    const consent = { enabled: true, limitCents: 100, provider: 'Testanbieter' };
    expect((await owner.send('PUT', url, consent)).status).toBe(404);
    expect((await owner.send('POST', `${url}/questions`, question)).status).toBe(404);
  } finally {
    await plain.stop();
  }
}, 60_000);
