/**
 * Geld als ganze Cent, Preise mit höchstens vier Stellen hinter dem Komma. Gerechnet wird mit
 * ganzen Zahlen, damit kein Betrag an der Gleitkommarechnung um einen Cent kippt.
 */
export type Cents = number;

/** Kaufmännisch gerundet: ab der Hälfte vom Nullpunkt weg. */
function divide(value: bigint, by: bigint): number {
  const half = by / 2n;
  return Number(value < 0n ? -((-value + half) / by) : (value + half) / by);
}
const scaled = (value: number, factor: number): bigint => BigInt(Math.round(value * factor));

/** Menge (auf sechs Stellen) mal Preis in Euro. */
export const amountOf = (quantity: number, price: number): Cents =>
  divide(scaled(quantity, 1e6) * scaled(price, 1e4), 100_000_000n);

/** Anteil in Prozent, mit höchstens zwei Stellen. */
export const percentOf = (cents: Cents, percent: number): Cents =>
  divide(BigInt(cents) * scaled(percent, 100), 10_000n);

/** Lohn für volle Minuten. */
export const wageOf = (minutes: number, hourlyRate: number): Cents =>
  divide(BigInt(minutes) * scaled(hourlyRate, 1e4), 6_000n);

/** Menge samt Verschnitt, auf sechs Stellen. */
export const withWaste = (quantity: number, percent: number): number =>
  divide(scaled(quantity, 1e6) * (10_000n + scaled(percent, 100)), 10_000n) / 1e6;

const euros = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2 });
export const formatMoney = (cents: Cents): string => `${euros.format(cents / 100)} €`;

/**
 * Liest „1.234,50“. Ein einzelner Punkt gilt als Komma, außer in einem Preis wie „1.899“: Dort
 * trennt er die Tausender, denn Preise mit drei Nachkommastellen schreibt so niemand.
 */
export function parseDecimal(text: string, thousands = false): number | undefined {
  // „499,-“ und „499,–“ heißen glatte 499.
  const written = text.replace(/[\s€]/g, '');
  const plain = written.replace(/,[-–]+$/, '');
  const grouped = thousands || plain !== written;
  const normal = plain.includes(',')
    ? plain.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')
    : /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(plain) && plain.split('.').length > (grouped ? 1 : 2)
      ? plain.replaceAll('.', '')
      : plain;
  return /^-?\d+(\.\d+)?$/.test(normal) ? Number(normal) : undefined;
}
