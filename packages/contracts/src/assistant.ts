import { z } from 'zod';

/** KI-Assistent (ADR-0029). Alles, was hinausgeht, steht in `askAssistantSchema`. */

/** In ganzen US-Cent, denn so rechnen die Anbieter ab. */
const cents = z.int().min(0).max(1_000_000);

/** Ob ein Anbieter eingerichtet ist und ob das Studio ihm zugestimmt hat. */
export const assistantStateSchema = z.object({
  /** Fehlt, wenn auf diesem Server kein Anbieter eingerichtet ist. */
  provider: z.object({ name: z.string(), model: z.string() }).optional(),
  enabled: z.boolean(),
  /** Obergrenze je Kalendermonat (UTC). */
  limitCents: cents,
  spentCents: z.number().min(0),
});
export type AssistantState = z.infer<typeof assistantStateSchema>;

export const updateAssistantSchema = z.union([
  z.strictObject({
    enabled: z.literal(true),
    limitCents: cents.min(1),
    /** Der Anbieter, dem zugestimmt wird. Ein anderer braucht eine neue Zustimmung. */
    provider: z.string().min(1).max(100),
  }),
  z.strictObject({ enabled: z.literal(false) }),
]);

export const ASSISTANT_TEXT = 2000;
/** Zeichen in Base64. Zusammen mit dem Rest bleibt die Anfrage unter einem Megabyte. */
export const ASSISTANT_IMAGE = 900_000;
const text = z.string().trim().min(3).max(ASSISTANT_TEXT);
const budget = z.number().min(1).max(100_000_000).optional();
const mm = z.number().min(1).max(1_000_000);

/** Nur Maße. Name, Nummer und Notizen des Raums bleiben hier, darin kann ein Kunde stehen. */
export const assistantRoomSchema = z.strictObject({
  width: mm,
  depth: mm,
  height: mm,
  /** Quadratmeter. */
  area: z.number().min(0.01).max(1_000_000),
  doors: z.int().min(0).max(1000),
  windows: z.int().min(0).max(1000),
});
export type AssistantRoom = z.infer<typeof assistantRoomSchema>;

export const askAssistantSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('image'),
    /** JPEG, in der App neu geschrieben und damit ohne Aufnahmeort. */
    image: z.base64().min(100).max(ASSISTANT_IMAGE),
  }),
  z.strictObject({ kind: z.literal('products'), text, budget }),
  z.strictObject({ kind: z.literal('concept'), text, budget, room: assistantRoomSchema }),
]);
export type AskAssistant = z.infer<typeof askAssistantSchema>;
export const ASSISTANT_KINDS = ['image', 'products', 'concept'] as const;
export type AssistantKind = (typeof ASSISTANT_KINDS)[number];

const short = z.string().trim().max(200);
const long = z.string().trim().max(2000);
const colors = z
  .array(z.strictObject({ name: short, color: z.string().regex(/^#[0-9a-f]{6}$/) }))
  .max(8);

/** Was der Anbieter antworten darf. Alles andere verwirft der Server. */
export const imageAnswerSchema = z.strictObject({
  style: short,
  summary: long,
  colors,
  materials: z.array(short).max(12),
  /** Suchworte für die eigene Bibliothek. */
  search: z.array(short).max(12),
});
export const productsAnswerSchema = z.strictObject({
  products: z.array(z.strictObject({ id: z.string().max(100), reason: short })).max(12),
});
export const conceptAnswerSchema = z.strictObject({
  title: short,
  idea: long,
  colors,
  items: z
    .array(
      z.strictObject({
        id: z.string().max(100),
        quantity: z.int().min(1).max(20),
        at: z.enum(['wall', 'middle']),
        reason: short,
      }),
    )
    .max(20),
});

const sources = {
  /** So viele Artikel der Bibliothek kannte der Anbieter bei dieser Frage, von so vielen. */
  offered: z.int().min(0),
  total: z.int().min(0),
  /** Vorschläge ohne Artikel in der Bibliothek. Sie sind schon aussortiert. */
  dropped: z.int().min(0),
};
export const assistantAnswerSchema = z.object({
  costCents: z.number().min(0),
  answer: z.discriminatedUnion('kind', [
    imageAnswerSchema.extend({ kind: z.literal('image') }),
    productsAnswerSchema.extend({ kind: z.literal('products'), ...sources }),
    conceptAnswerSchema.extend({ kind: z.literal('concept'), ...sources }),
  ]),
});
export type AssistantAnswer = z.infer<typeof assistantAnswerSchema>;
type AnswerOf<K extends AssistantKind> = Extract<AssistantAnswer['answer'], { kind: K }>;
export type ImageAnswer = AnswerOf<'image'>;
export type ProductsAnswer = AnswerOf<'products'>;
export type ConceptAnswer = AnswerOf<'concept'>;
