import type { ImportColumn, ImportProblem, Unit, WorkGroup } from '@interior-studio/core';

export const UNIT_LABELS: Record<Unit, string> = {
  piece: 'Stück',
  m: 'm',
  m2: 'm²',
  h: 'Stunde',
  flat: 'pauschal',
};
export const WORK_LABELS: Record<WorkGroup, string> = {
  workshop: 'Werkstatt',
  site: 'Montage vor Ort',
  planning: 'Planung',
};
export const COLUMN_LABELS: Record<ImportColumn, string> = {
  name: 'Name',
  manufacturer: 'Hersteller',
  articleNumber: 'Artikelnummer',
  category: 'Kategorie',
  description: 'Beschreibung',
  unit: 'Einheit',
  width: 'Breite',
  depth: 'Tiefe',
  height: 'Höhe',
  salesPrice: 'Verkaufspreis netto',
  purchasePrice: 'Einkaufspreis netto',
  supplier: 'Lieferant',
  link: 'Link',
};
export const IMPORT_PROBLEMS: Record<ImportProblem, string> = {
  name: 'Der Name fehlt.',
  unit: 'Diese Einheit ist unbekannt:',
  size: 'Nicht alle drei Maße sind lesbar:',
  salesPrice: 'Der Verkaufspreis ist nicht lesbar:',
  purchasePrice: 'Der Einkaufspreis ist nicht lesbar:',
  link: 'Der Link beginnt nicht mit http:',
  twice: 'Diese Artikelnummer steht schon weiter oben:',
  length: 'Ein Text ist zu lang oder ein Link ungültig.',
};
