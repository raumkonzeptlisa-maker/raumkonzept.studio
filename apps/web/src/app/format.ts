const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

export const formatMm = (mm: number): string => number.format(mm);
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

/**
 * Liest ein Maß in deutscher Schreibweise. „2.500“ sind zweitausendfünfhundert, „2,5“ und „2.5“
 * sind zweieinhalb Millimeter. Alles andere ist ungültig, es wird nicht geraten.
 */
export function parseMm(text: string): number | undefined {
  const compact = text.replace(/\s/g, '').replace(/mm$/, '').replace('−', '-');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(compact)) {
    return Number(compact.replaceAll('.', '').replace(',', '.'));
  }
  return /^-?\d+([.,]\d+)?$/.test(compact) ? Number(compact.replace(',', '.')) : undefined;
}
