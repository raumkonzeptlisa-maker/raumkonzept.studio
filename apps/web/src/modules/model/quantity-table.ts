import {
  partListOf,
  quantitiesOf,
  type ProjectDocument,
  type Quantity,
} from '@interior-studio/core';
import type { Cell } from '@interior-studio/io';
import { SLOT_LABELS } from './FurnitureForm';

const KINDS: Record<Quantity['kind'], string> = {
  floor: 'Boden',
  wall: 'Wand',
  board: 'Platte',
  piece: 'Stück',
  volume: 'Körper',
};

export interface QuantityLine {
  key: string;
  kind: string;
  label: string;
  detail: string;
  material: string;
  amount: number;
  unit: 'm²' | 'm³' | 'Stück';
}

/** Mengen mit den Namen, unter denen sie in der App stehen. */
export function quantityLines(document: ProjectDocument): QuantityLine[] {
  const { materials, levels } = document.entities;
  const several = Object.keys(levels).length > 1;
  return quantitiesOf(document).map((row) => ({
    key: row.key,
    kind: KINDS[row.kind],
    label: several ? `${row.label} (${levels[row.levelId]!.name})` : row.label,
    detail: row.slot
      ? `${SLOT_LABELS[row.slot] ?? row.slot}, ${String(row.thickness).replace('.', ',')} mm`
      : '',
    material: (row.materialId && materials[row.materialId]?.name) || '',
    ...(row.kind === 'piece'
      ? { amount: row.amount, unit: 'Stück' as const }
      : row.kind === 'volume'
        ? { amount: Math.round(row.amount / 1e5) / 1e4, unit: 'm³' as const }
        : { amount: Math.round(row.amount / 1e4) / 100, unit: 'm²' as const }),
  }));
}

export const quantityRows = (document: ProjectDocument): Cell[][] => [
  ['Art', 'Bezeichnung', 'Angabe', 'Material', 'Menge', 'Einheit'],
  ...quantityLines(document).map(({ kind, label, detail, material, amount, unit }) => [
    kind,
    label,
    detail,
    material,
    amount,
    unit,
  ]),
];

export const partRows = (document: ProjectDocument): Cell[][] => [
  ['Möbel', 'Teil', 'Anzahl', 'Länge mm', 'Breite mm', 'Dicke mm', 'Material'],
  ...partListOf(document).map(({ furniture, label, count, size, materialId }) => [
    furniture,
    label,
    count,
    ...size,
    (materialId && document.entities.materials[materialId]?.name) || '',
  ]),
];
