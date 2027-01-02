import type { RecordKind } from '@interior-studio/core';

/** Rollen in einem Studio. Auftraggeber haben keine, sie bekommen einen Link (ADR-0028). */
export const ROLES = ['owner', 'admin', 'designer', 'contributor'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Einzige Stelle für Rechte. Der Server setzt sie durch, die Oberfläche blendet danach nur aus.
 *   member.manage:    einladen, entfernen, Rollen ändern, außer bei Inhabern
 *   owner.manage:     dasselbe auch für Inhaber, also auch die Inhaberschaft übergeben
 *   purchasing.grant: das Recht auf Einkaufspreise vergeben
 *   client.edit:      Kunden anlegen, ändern und archivieren
 *   client.delete:    archivierte Kunden endgültig löschen
 *   planning.read:    Aufgaben und Termine sehen
 *   task.create:      Aufgaben anlegen und die eigenen pflegen, siehe canEditTask
 *   task.edit:        alle Aufgaben ändern und löschen
 *   appointment.edit: Termine anlegen, ändern und löschen
 *   project.read:     Projekte sehen, öffnen und ihre Dateien laden
 *   project.edit:     Projekte ins Studio legen und neue Stände speichern
 *   project.delete:   archivierte Projekte endgültig löschen
 *   catalog.edit:     Artikel anlegen, ändern, importieren und archivieren
 *   catalog.delete:   archivierte Artikel endgültig löschen
 *   assistant.use:    Fragen an den KI-Assistenten stellen, das kostet Geld
 */
const PERMISSIONS = {
  'org.read': ['owner', 'admin', 'designer', 'contributor'],
  'org.update': ['owner', 'admin'],
  'org.delete': ['owner'],
  'member.manage': ['owner', 'admin'],
  'owner.manage': ['owner'],
  'purchasing.grant': ['owner'],
  'client.read': ['owner', 'admin', 'designer', 'contributor'],
  'client.edit': ['owner', 'admin', 'designer'],
  'client.delete': ['owner', 'admin'],
  'planning.read': ['owner', 'admin', 'designer', 'contributor'],
  'task.create': ['owner', 'admin', 'designer', 'contributor'],
  'task.edit': ['owner', 'admin', 'designer'],
  'appointment.edit': ['owner', 'admin', 'designer'],
  'project.read': ['owner', 'admin', 'designer', 'contributor'],
  'project.edit': ['owner', 'admin', 'designer'],
  'project.delete': ['owner', 'admin'],
  'catalog.read': ['owner', 'admin', 'designer', 'contributor'],
  'catalog.edit': ['owner', 'admin', 'designer'],
  'catalog.delete': ['owner', 'admin'],
  'assistant.use': ['owner', 'admin', 'designer'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const can = (role: Role, permission: Permission): boolean =>
  (PERMISSIONS[permission] as readonly Role[]).includes(role);

/** Darf diese Rolle ein Mitglied oder eine Einladung mit der Zielrolle verwalten? */
export const canManageRole = (role: Role, target: Role): boolean =>
  can(role, target === 'owner' ? 'owner.manage' : 'member.manage');

interface OwnedTask {
  createdBy?: string | null | undefined;
  assigneeId?: string | null | undefined;
}
/** Ohne `task.edit` nur, was man selbst angelegt hat oder wofür man zuständig ist. */
export const canEditTask = (role: Role, userId: string, task: OwnedTask): boolean =>
  can(role, 'task.edit') || task.createdBy === userId || task.assigneeId === userId;
export const canDeleteTask = (role: Role, userId: string, task: OwnedTask): boolean =>
  can(role, 'task.edit') || task.createdBy === userId;

/** Wer andere verwalten darf, braucht einen zweiten Faktor. */
export const needsSecondFactor = (role: Role): boolean => can(role, 'member.manage');

interface RecordAccess {
  read: Permission;
  edit: Permission;
  remove: Permission;
  /** Zusätzlich braucht es das Recht auf Einkaufspreise. Es gilt auch fürs Lesen. */
  purchasing: boolean;
}
const project = { read: 'project.read', edit: 'project.edit', remove: 'project.edit' } as const;
/** Wer welches Verzeichnis sehen und ändern darf. */
export const RECORD_ACCESS: Record<RecordKind, RecordAccess> = {
  product: {
    read: 'catalog.read',
    edit: 'catalog.edit',
    remove: 'catalog.delete',
    purchasing: false,
  },
  purchase: {
    read: 'catalog.read',
    edit: 'catalog.edit',
    remove: 'catalog.edit',
    purchasing: true,
  },
  sender: { read: 'project.read', edit: 'org.update', remove: 'org.update', purchasing: false },
  costs: { ...project, purchasing: true },
  calculation: { ...project, purchasing: true },
  quote: { ...project, purchasing: false },
  order: { ...project, purchasing: true },
  actuals: { ...project, purchasing: true },
};

export const canUseRecord = (
  { role, canSeePurchasing }: { role: Role; canSeePurchasing: boolean },
  kind: RecordKind,
  action: 'read' | 'edit' | 'remove',
): boolean => {
  const access = RECORD_ACCESS[kind];
  return can(role, access[action]) && (canSeePurchasing || !access.purchasing);
};
