import { ROLES } from '@interior-studio/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth-schema';

/**
 * Fachtabellen. Jede trägt `org_id` und die Zeilensperre aus `migrations/0001_sperre.sql`.
 * `tests/isolation.test.ts` schlägt fehl, wenn einer neuen Tabelle die Sperre fehlt.
 */
const createdAt = timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const roleList = sql.raw(ROLES.map((role) => `'${role}'`).join(', '));

export const organization = pgTable('organization', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  country: char('country', { length: 2 }).notNull().default('DE'),
  currency: char('currency', { length: 3 }).notNull().default('EUR'),
  createdAt,
});

const orgId = () =>
  uuid('org_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' });

export const membership = pgTable(
  'membership',
  {
    orgId: orgId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id),
    role: text('role', { enum: ROLES }).notNull(),
    canSeePurchasing: boolean('can_see_purchasing').notNull().default(false),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.userId] }),
    index().on(table.userId),
    check('membership_role_check', sql`${table.role} IN (${roleList})`),
  ],
);

export const invitation = pgTable(
  'invitation',
  {
    id: uuid('id').primaryKey(),
    orgId: orgId(),
    email: text('email').notNull(),
    role: text('role', { enum: ROLES }).notNull(),
    /** Fingerabdruck des Schlüssels. Der Schlüssel selbst steht nur im verschickten Link. */
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    invitedBy: uuid('invited_by').references(() => user.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt,
  },
  (table) => [
    uniqueIndex().on(table.orgId, table.email),
    check('invitation_role_check', sql`${table.role} IN (${roleList})`),
  ],
);

/** Kundenverzeichnis des Studios. Leere Angaben stehen als leerer Text darin. */
export const client = pgTable(
  'client',
  {
    orgId: orgId(),
    id: uuid('id').notNull(),
    /** Zählt mit jeder Änderung und verrät gleichzeitiges Bearbeiten. */
    version: integer('version').notNull().default(1),
    archived: boolean('archived').notNull().default(false),
    kind: text('kind', { enum: ['private', 'business'] }).notNull(),
    name: text('name').notNull(),
    company: text('company').notNull(),
    street: text('street').notNull(),
    zip: text('zip').notNull(),
    city: text('city').notNull(),
    country: text('country').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    notes: text('notes').notNull(),
    createdAt,
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Mit dem Studio im Schlüssel verrät eine Kennung nie, dass es sie anderswo schon gibt.
    primaryKey({ columns: [table.orgId, table.id] }),
    check('client_kind_check', sql`${table.kind} IN ('private', 'business')`),
  ],
);

/** Nur anfügen: Das Konto des Servers darf hier weder ändern noch löschen. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey(),
    orgId: orgId(),
    /** Fehlt bei Befehlen, die direkt auf dem Server liefen. */
    userId: uuid('user_id').references(() => user.id),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    action: text('action').notNull(),
    changes: jsonb('changes').notNull().default({}),
    createdAt,
  },
  (table) => [index().on(table.orgId, table.entityType, table.entityId, table.createdAt)],
);

/** Name und Adresse der eigenen Person und der Mitglieder des aktuellen Studios. */
export const appUser = pgView('app_user', {
  id: uuid('id').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
}).existing();
