import { ASSISTANT_KINDS, DECISIONS, ROLES } from '@interior-studio/contracts';
import {
  PROJECT_STATUS,
  TASK_STATUS,
  type ProjectFile,
  type RecordFields,
  type RecordKind,
  type Show,
  type ShownQuote,
} from '@interior-studio/core';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  date,
  foreignKey,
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

/**
 * Aufgaben und Termine des Studios. Die Verweise auf Kunden und Mitglieder stehen von Hand in
 * `migrations/0003_planung.sql`: Beim Löschen wird nur der Verweis leer, und das kann Drizzle bei
 * zusammengesetzten Schlüsseln nicht ausdrücken.
 */
const entry = () => ({
  orgId: orgId(),
  id: uuid('id').notNull(),
  version: integer('version').notNull().default(1),
  title: text('title').notNull(),
  notes: text('notes').notNull(),
  clientId: uuid('client_id'),
  projectId: uuid('project_id'),
  createdBy: uuid('created_by'),
  createdAt,
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const task = pgTable(
  'task',
  {
    ...entry(),
    status: text('status', { enum: TASK_STATUS }).notNull(),
    dueOn: date('due_on'),
    assigneeId: uuid('assignee_id'),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.id] }),
    index().on(table.orgId, table.clientId),
    check('task_status_check', sql`${table.status} IN ('open', 'doing', 'done')`),
  ],
);

export const appointment = pgTable(
  'appointment',
  {
    ...entry(),
    location: text('location').notNull(),
    /** Ganztägig gelten die Tage, sonst die Zeitpunkte. */
    allDay: boolean('all_day').notNull(),
    startOn: date('start_on'),
    endOn: date('end_on'),
    startAt: timestamp('start_at', { withTimezone: true }),
    endAt: timestamp('end_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.id] }),
    index().on(table.orgId, table.clientId),
    check(
      'appointment_time_check',
      sql`CASE WHEN ${table.allDay}
        THEN num_nonnulls(${table.startOn}, ${table.endOn}) = 2 AND ${table.startOn} <= ${table.endOn}
          AND num_nonnulls(${table.startAt}, ${table.endAt}) = 0
        ELSE num_nonnulls(${table.startAt}, ${table.endAt}) = 2 AND ${table.startAt} <= ${table.endAt}
          AND num_nonnulls(${table.startOn}, ${table.endOn}) = 0 END`,
    ),
  ],
);

/** Inhalte von Dokumenten und Dateien, je Studio nur einmal. Die Bytes liegen im Dateispeicher. */
export const blob = pgTable(
  'blob',
  {
    orgId: orgId(),
    sha256: char('sha256', { length: 64 }).notNull(),
    size: integer('size').notNull(),
    createdAt,
  },
  (table) => [primaryKey({ columns: [table.orgId, table.sha256] })],
);

/** Übersicht der Projekte. Alle Angaben stammen aus dem Dokument des aktuellen Stands. */
export const project = pgTable(
  'project',
  {
    orgId: orgId(),
    id: uuid('id').notNull(),
    revision: integer('revision').notNull(),
    number: text('number').notNull(),
    title: text('title').notNull(),
    status: text('status', { enum: PROJECT_STATUS }).notNull(),
    statusBeforeArchive: text('status_before_archive', { enum: PROJECT_STATUS }),
    client: jsonb('client').$type<ProjectClient>(),
    createdAt,
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.orgId, table.id] })],
);
interface ProjectClient {
  name: string;
  company?: string;
  orgId?: string;
  orgClientId?: string;
}

/** Unveränderliche Speicherstände. Der Vorgänger ist immer der nächstkleinere vorhandene. */
export const projectRevision = pgTable(
  'project_revision',
  {
    orgId: orgId(),
    projectId: uuid('project_id').notNull(),
    revision: integer('revision').notNull(),
    document: char('document', { length: 64 }).notNull(),
    files: jsonb('files').$type<ProjectFile[]>().notNull(),
    /** Der Kunde aus dem Verzeichnis des Studios, dessen Kopie in diesem Stand steckt. */
    clientId: uuid('client_id'),
    /** Wurde bei einem Konflikt überschrieben und bleibt deshalb immer erhalten. */
    kept: boolean('kept').notNull().default(false),
    createdBy: uuid('created_by'),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.projectId, table.revision] }),
    foreignKey({
      columns: [table.orgId, table.projectId],
      foreignColumns: [project.orgId, project.id],
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.document],
      foreignColumns: [blob.orgId, blob.sha256],
    }),
  ],
);

/**
 * Artikel, Preise, Kalkulationen, Angebote und weitere Verzeichnisse. Die Form der Angaben prüft
 * der Kern, hier stehen nur die Spalten zum Finden. Der Verweis aufs Projekt löscht mit.
 */
export const record = pgTable(
  'record',
  {
    orgId: orgId(),
    kind: text('kind').$type<RecordKind>().notNull(),
    id: uuid('id').notNull(),
    version: integer('version').notNull().default(1),
    archived: boolean('archived').notNull().default(false),
    fields: jsonb('fields').$type<RecordFields[RecordKind]>().notNull(),
    search: text('search').notNull(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    article: text('article'),
    /** Was je Art nur einmal vorkommen darf, zum Beispiel eine Angebotsnummer. */
    uniqueKey: text('unique_key'),
    projectId: uuid('project_id'),
    /** Fingerabdrücke von Bildern und Modellen. */
    files: jsonb('files').$type<string[]>().notNull().default([]),
    createdAt,
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.kind, table.id] }),
    uniqueIndex().on(table.orgId, table.kind, table.uniqueKey),
    index().on(table.orgId, table.kind, table.name, table.id),
    index().on(table.orgId, table.kind, table.article),
    index().on(table.orgId, table.projectId),
    foreignKey({
      columns: [table.orgId, table.projectId],
      foreignColumns: [project.orgId, project.id],
    }).onDelete('cascade'),
  ],
);

/** Link für Auftraggeber mit allem, was er zeigt. Steht fest, auch wenn sich das Projekt ändert. */
export const clientShare = pgTable(
  'client_share',
  {
    orgId: orgId(),
    id: uuid('id').notNull(),
    projectId: uuid('project_id').notNull(),
    /** Fingerabdruck des Schlüssels. Der Schlüssel selbst steht nur im Link. */
    tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
    show: jsonb('show').$type<Show>().notNull(),
    quoteId: uuid('quote_id'),
    quote: jsonb('quote').$type<ShownQuote>(),
    files: jsonb('files').$type<string[]>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdBy: uuid('created_by'),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.id] }),
    index().on(table.orgId, table.projectId),
    foreignKey({
      columns: [table.orgId, table.projectId],
      foreignColumns: [project.orgId, project.id],
    }).onDelete('cascade'),
  ],
);

/** Nur anfügen: Eine Freigabe lässt sich nicht nachträglich ändern. */
export const shareAnswer = pgTable(
  'share_answer',
  {
    orgId: orgId(),
    id: uuid('id').notNull(),
    shareId: uuid('share_id').notNull(),
    subject: text('subject').notNull(),
    decision: text('decision', { enum: DECISIONS }).notNull(),
    name: text('name').notNull(),
    comment: text('comment').notNull(),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.id] }),
    index().on(table.orgId, table.shareId),
    foreignKey({
      columns: [table.orgId, table.shareId],
      foreignColumns: [clientShare.orgId, clientShare.id],
    }).onDelete('cascade'),
    check('share_answer_decision_check', sql`${table.decision} IN ('approved', 'changes')`),
  ],
);

/** Zustimmung des Studios zum KI-Anbieter und die Obergrenze. */
export const assistantSetting = pgTable('assistant_setting', {
  orgId: orgId().primaryKey(),
  /** Der Anbieter, dem zugestimmt wurde. Ohne ihn ist der Assistent aus. */
  provider: text('provider'),
  limitCents: integer('limit_cents').notNull(),
  changedBy: uuid('changed_by'),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
});

/** Kosten je Frage. Inhalte von Fragen und Antworten stehen hier nicht. */
export const assistantUse = pgTable(
  'assistant_use',
  {
    orgId: orgId(),
    id: uuid('id').notNull(),
    userId: uuid('user_id'),
    kind: text('kind', { enum: ASSISTANT_KINDS }).notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    /** Millionstel US-Dollar. Bei `open` der höchstmögliche Betrag. */
    cost: bigint('cost', { mode: 'number' }).notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    state: text('state', { enum: ['open', 'done', 'failed'] }).notNull(),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.id] }),
    index().on(table.orgId, table.createdAt),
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
