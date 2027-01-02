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
  bezug: '#a9a39a',
  kissen: '#c4b8a6',
  holz: '#b08a62',
  metall: '#b9bcbf',
  matratze: '#f2efe9',
  decke: '#dfe3e6',
  teppich: '#c9bfae',
  arbeitsplatte: '#8f8880',
  sockel: '#5b5753',
  keramik: '#f7f7f5',
  gerät: '#3c3f42',
  schirm: '#f0e6d2',
  spiegel: '#d5dde0',
  glas: '#cfe3ea',
};
/** Glatte Plätze. Alle anderen sind matt. */
const SLOT_SHINE: Record<string, { roughness: number; metalness: number }> = {
  metall: { roughness: 0.3, metalness: 0.9 },
  keramik: { roughness: 0.15, metalness: 0 },
  gerät: { roughness: 0.25, metalness: 0 },
  spiegel: { roughness: 0.03, metalness: 1 },
  glas: { roughness: 0.1, metalness: 0 },
};
/** Wie ein Bauteil ohne Material glänzt. */
export const shineOf = ({ kind, slot }: Pick<Solid, 'kind' | 'slot'>) =>
  (kind === 'body' && slot !== undefined ? SLOT_SHINE[slot] : undefined) ?? {
    roughness: kind === 'glass' ? 0.1 : 0.85,
    metalness: 0,
  };
/** Ob man hindurchsieht: Fenster und Glas an Möbeln, solange kein Material zugewiesen ist. */
export const isClear = ({ kind, slot, materialId }: Pick<Solid, 'kind' | 'slot' | 'materialId'>) =>
  kind === 'glass' || (kind === 'body' && slot === 'glas' && materialId === undefined);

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
