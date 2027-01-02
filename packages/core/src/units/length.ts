/**
 * Längen sind im Dokument und im Kern immer Millimeter (ADR-0003).
 * Meter kommen nur in der 3D-Darstellung und in Formatadaptern vor.
 */
const MM_PER_METER = 1000;

export function mmToMeters(mm: number): number {
  return finite(mm) / MM_PER_METER;
}

export function metersToMm(meters: number): number {
  return finite(meters) * MM_PER_METER;
}

function finite(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`Ungültige Länge: ${value}`);
  return value;
}

export type LengthUnit = 'mm' | 'cm' | 'm';
const FACTOR: Record<LengthUnit, number> = { mm: 1, cm: 10, m: MM_PER_METER };

const number = (value: number, digits: number, fixed = false): string => {
  const text = value.toFixed(digits).replace('.', ',');
  const short = fixed || digits === 0 ? text : text.replace(/,?0+$/, '');
  return short === '-0' ? '0' : short;
};

/** So genau, wie es auf einen Plan gehört: ganze Millimeter, in Zentimetern mit einer Stelle. */
export function formatLength(mm: number, unit: LengthUnit): string {
  const value = finite(mm) / FACTOR[unit];
  if (unit === 'mm') return number(value, 0);
  if (unit === 'cm') return number(value, 1);
  // Meter mit zwei Stellen, die dritte nur bei Bedarf.
  return number(value, 3, true).replace(/0$/, '');
}

/** mm² als Quadratmeter mit zwei Stellen. */
export const formatArea = (squareMm: number): string =>
  `${number(Math.round(finite(squareMm) / 10_000) / 100, 2, true)} m²`;

/**
 * Liest eine Länge, wie man sie tippt: „4200“, „4,20 m“, „420cm“. Ohne Einheit gilt `unit`. Ein
 * Punkt vor genau drei Ziffern trennt Tausender, sonst Nachkommastellen.
 */
export function parseLength(text: string, unit: LengthUnit): number | undefined {
  const match = /^([+-]?)(\d[\d.]*(?:,\d+)?|,\d+)\s*(mm|cm|m)?$/i.exec(text.trim());
  if (!match) return undefined;
  const [, sign, digits = '', given] = match;
  const grouped = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(digits);
  const plain = (grouped ? digits.replaceAll('.', '') : digits).replace(',', '.');
  const value = Number(plain);
  if (!Number.isFinite(value)) return undefined;
  const factor = FACTOR[(given?.toLowerCase() as LengthUnit | undefined) ?? unit];
  // Auf einen Tausendstel Millimeter, damit 4,2 m nicht 4200,000000000001 ergibt.
  return (Math.round(value * factor * 1000) / 1000) * (sign === '-' ? -1 : 1);
}
