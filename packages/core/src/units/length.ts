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
