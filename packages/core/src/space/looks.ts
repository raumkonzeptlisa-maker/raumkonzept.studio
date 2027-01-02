import type { BodyPlan } from './plan';
import type { Solid, SolidKind } from './solids';
import type { Material } from '../document/schema';

/** Farben, solange kein Material zugewiesen ist. Ansicht und Dateien zeigen dieselben. */
export const SOLID_COLORS: Record<Exclude<SolidKind, 'body'>, string> = {
  wall: '#e9e6e0',
  floor: '#b8a48c',
  ceiling: '#f4f2ee',
  glass: '#a9c8d8',
  door: '#d8cdbd',
};
export const MISSING_COLOR = '#9a9a9a';
/** Farben der Plätze am Möbel. */
export const SLOT_COLORS: Record<string, string> = {
  korpus: '#d8cdbb',
  front: '#f1ede6',
  rückwand: '#c7bba8',
  kasten: '#e3d6bf',
};

export function colorOf(
  { kind, slot, materialId }: Pick<Solid, 'kind' | 'slot' | 'materialId'>,
  body: BodyPlan | undefined,
  materials: Readonly<Record<string, Material>> = {},
): string {
  if (materialId !== undefined && Object.hasOwn(materials, materialId))
    return materials[materialId]!.color;
  if (kind !== 'body') return SOLID_COLORS[kind];
  if (body && 'color' in body.definition) return body.definition.color;
  return (slot !== undefined ? SLOT_COLORS[slot] : undefined) ?? MISSING_COLOR;
}
