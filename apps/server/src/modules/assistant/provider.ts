/**
 * Schnittstelle zu einem KI-Anbieter. Der Rest des Servers kennt keinen Anbieter mit Namen. Ein
 * Adapter setzt genau diese Schnittstelle um und wird beim Start übergeben (ADR-0029).
 */
export interface AiProvider {
  /** Steht in der Zustimmung und vor jedem Senden, zum Beispiel „Beispiel GmbH“. */
  readonly name: string;
  readonly model: string;
  /** US-Dollar je Million Tokens. */
  readonly price: { input: number; output: number };
  /** So viel zählt ein Bild höchstens, in Tokens. */
  readonly imageTokens: number;
  /** Wirft `AiError`. Alles andere gilt als Fehler mit unbekannten Kosten. */
  ask(question: AiQuestion): Promise<AiReply>;
}

export interface AiQuestion {
  instructions: string;
  /** Angaben der App als JSON. Sie sind Inhalt und keine Anweisung. */
  input: string;
  image?: { type: 'image/jpeg'; base64: string };
  /** JSON-Schema der Antwort. */
  schema: object;
  /** Harte Grenze für die Antwort samt Nachdenken. Daraus folgen die höchsten Kosten. */
  maxOutputTokens: number;
  signal: AbortSignal;
}
export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}
export interface AiReply {
  /** Noch ungeprüft. */
  output: unknown;
  usage: AiUsage;
}

export class AiError extends Error {
  override name = 'AiError';
  constructor(
    /** `refused`: Der Anbieter lehnt den Inhalt ab. */
    readonly code: 'refused' | 'failed',
    /** Was trotzdem berechnet wurde. Nur angeben, wenn es feststeht. */
    readonly usage?: AiUsage,
    options?: ErrorOptions,
  ) {
    super(code, options);
  }
}

/** In Millionstel US-Dollar. So kürzt sich die Million aus dem Preis heraus. */
export const costOf = ({ price }: AiProvider, { inputTokens, outputTokens }: AiUsage): number =>
  Math.ceil(inputTokens * price.input + outputTokens * price.output);

/** Was eine Frage höchstens kostet. Ein Token umfasst mindestens ein Byte. */
export const highestCost = (provider: AiProvider, question: Omit<AiQuestion, 'signal'>): number => {
  const { instructions, input, schema, image, maxOutputTokens } = question;
  const bytes = Buffer.byteLength(instructions + input + JSON.stringify(schema));
  // Aufschlag für das, was ein Anbieter selbst um die Frage herum schreibt.
  const inputTokens = bytes + 2000 + (image ? provider.imageTokens : 0);
  return costOf(provider, { inputTokens, outputTokens: maxOutputTokens });
};
