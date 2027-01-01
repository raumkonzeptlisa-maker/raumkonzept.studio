/** Rollen in einem Studio. Der Kundenzugang folgt mit Meilenstein 8.3. */
export const ROLES = ['owner', 'admin', 'designer', 'contributor'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Einzige Stelle für Rechte. Der Server setzt sie durch, die Oberfläche blendet danach nur aus.
 *   member.manage:    einladen, entfernen, Rollen ändern, außer bei Inhabern
 *   owner.manage:     dasselbe auch für Inhaber, also auch die Inhaberschaft übergeben
 *   purchasing.grant: das Recht auf Einkaufspreise vergeben
 *   client.edit:      Kunden anlegen, ändern und archivieren
 *   client.delete:    archivierte Kunden endgültig löschen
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
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const can = (role: Role, permission: Permission): boolean =>
  (PERMISSIONS[permission] as readonly Role[]).includes(role);

/** Darf diese Rolle ein Mitglied oder eine Einladung mit der Zielrolle verwalten? */
export const canManageRole = (role: Role, target: Role): boolean =>
  can(role, target === 'owner' ? 'owner.manage' : 'member.manage');

/** Wer andere verwalten darf, braucht einen zweiten Faktor. */
export const needsSecondFactor = (role: Role): boolean => can(role, 'member.manage');
