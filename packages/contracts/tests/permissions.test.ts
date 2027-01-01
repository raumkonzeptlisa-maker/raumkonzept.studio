import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, can, canManageRole, needsSecondFactor, ROLES } from '../src/index';

/** Abgeschrieben aus Abschnitt 3 der Pläne für 2.1 und 2.2, nicht aus dem Code. */
const EXPECTED = {
  'org.read': [true, true, true, true],
  'org.update': [true, true, false, false],
  'org.delete': [true, false, false, false],
  'member.manage': [true, true, false, false],
  'owner.manage': [true, false, false, false],
  'purchasing.grant': [true, false, false, false],
  'client.read': [true, true, true, true],
  'client.edit': [true, true, true, false],
  'client.delete': [true, true, false, false],
};

describe('Rechtetabelle', () => {
  it('kennt genau die geplanten Rechte', () => {
    expect([...ALL_PERMISSIONS].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(ALL_PERMISSIONS)('%s', (permission) => {
    expect(ROLES.map((role) => can(role, permission))).toEqual(EXPECTED[permission]);
  });

  it('lässt nur Inhaber andere Inhaber verwalten', () => {
    expect(ROLES.map((role) => canManageRole(role, 'owner'))).toEqual([true, false, false, false]);
    expect(ROLES.map((role) => canManageRole(role, 'admin'))).toEqual([true, true, false, false]);
  });

  it('verlangt den zweiten Faktor von Inhaber und Verwaltung', () => {
    expect(ROLES.filter(needsSecondFactor)).toEqual(['owner', 'admin']);
  });
});
