import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  can,
  canDeleteTask,
  canEditTask,
  canManageRole,
  canUseRecord,
  needsSecondFactor,
  ROLES,
} from '../src/index';

/** Abgeschrieben aus Abschnitt 3 der Pläne für 2.1 bis 2.4, nicht aus dem Code. */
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
  'planning.read': [true, true, true, true],
  'task.create': [true, true, true, true],
  'task.edit': [true, true, true, false],
  'appointment.edit': [true, true, true, false],
  'project.read': [true, true, true, true],
  'project.edit': [true, true, true, false],
  'project.delete': [true, true, false, false],
  'catalog.read': [true, true, true, true],
  'catalog.edit': [true, true, true, false],
  'catalog.delete': [true, true, false, false],
  'assistant.use': [true, true, true, false],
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

  it('erlaubt der Mitarbeit eigene und zugewiesene Aufgaben, löschen nur eigene', () => {
    const [me, other] = ['ich', 'andere'];
    const cells = [
      { createdBy: me, assigneeId: other },
      { createdBy: other, assigneeId: me },
      { createdBy: other, assigneeId: null },
      {},
    ];
    expect(cells.map((task) => canEditTask('contributor', me, task))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(cells.map((task) => canDeleteTask('contributor', me, task))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(cells.every((task) => canDeleteTask('designer', me, task))).toBe(true);
  });

  it('zeigt Einkauf und Kalkulation nur mit dem Recht auf Einkaufspreise', () => {
    const who = (kind: Parameters<typeof canUseRecord>[1], action: 'read' | 'edit' | 'remove') =>
      ROLES.flatMap((role) =>
        [false, true].map((canSeePurchasing) =>
          canUseRecord({ role, canSeePurchasing }, kind, action) ? 'x' : '-',
        ),
      ).join('');
    // Je Rolle erst ohne, dann mit dem Recht.
    expect(who('product', 'read')).toBe('xxxxxxxx');
    expect(who('product', 'edit')).toBe('xxxxxx--');
    for (const kind of ['purchase', 'costs', 'calculation', 'order', 'actuals'] as const) {
      expect(who(kind, 'read'), kind).toBe('-x-x-x-x');
      expect(who(kind, 'edit'), kind).toBe('-x-x-x--');
    }
    expect(who('quote', 'edit')).toBe('xxxxxx--');
    expect(who('sender', 'edit')).toBe('xxxx----');
  });

  it('verlangt den zweiten Faktor von Inhaber und Verwaltung', () => {
    expect(ROLES.filter(needsSecondFactor)).toEqual(['owner', 'admin']);
  });
});
