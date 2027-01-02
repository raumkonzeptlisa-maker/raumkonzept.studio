import {
  appointmentFieldsSchema,
  entrySchema,
  FILE_LIMITS,
  PROJECT_STATUS,
  projectFileSchema,
  recordSchema,
  recordSchemas,
  shownQuoteSchema,
  showSchema,
  taskFieldsSchema,
  type AppointmentFields,
  type RecordFields,
  type RecordKind,
  type TaskFields,
} from '@interior-studio/core';
import { z } from 'zod';
import { ROLES } from './permissions';

const role = z.enum(ROLES);
const name = z.string().trim().min(1).max(200);
const email = z.email().max(254).toLowerCase();

/** Das Passwort braucht Länge statt Sonderzeichen. */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
const password = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

export const meSchema = z.object({
  user: z.object({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    secondFactor: z.boolean(),
  }),
  memberships: z.array(
    z.object({
      orgId: z.uuid(),
      orgName: z.string(),
      role,
      canSeePurchasing: z.boolean(),
    }),
  ),
});
export type Me = z.infer<typeof meSchema>;

/** Fragt ab, ob es einen Server gibt und ob jemand angemeldet ist, ohne dass etwas fehlschlägt. */
export const sessionSchema = z.object({ signedIn: z.boolean() });

export const membersSchema = z.object({
  members: z.array(
    z.object({
      userId: z.uuid(),
      name: z.string(),
      email: z.string(),
      role,
      canSeePurchasing: z.boolean(),
    }),
  ),
  /** Leer für alle, die nicht einladen dürfen. */
  invitations: z.array(
    z.object({ id: z.uuid(), email: z.string(), role, expiresAt: z.iso.datetime() }),
  ),
});
export type Members = z.infer<typeof membersSchema>;

export const updateOrgSchema = z.strictObject({ name });
/** Der Name muss zur Bestätigung wiederholt werden. */
export const deleteOrgSchema = z.strictObject({ confirmName: z.string() });
export const updateMemberSchema = z
  .strictObject({ role: role.optional(), canSeePurchasing: z.boolean().optional() })
  .refine((value) => Object.values(value).some((entry) => entry !== undefined));
export type UpdateMember = z.infer<typeof updateMemberSchema>;
export const inviteSchema = z.strictObject({ email, role });
export type Invite = z.infer<typeof inviteSchema>;

export const signInSchema = z.strictObject({
  email,
  password: z.string().min(1).max(PASSWORD_MAX),
});
/** Bei `true` fehlt noch der zweite Faktor, angemeldet ist noch niemand. */
export const signInResultSchema = z.object({ secondFactor: z.boolean() });
export const codeSchema = z.strictObject({ code: z.string().trim().min(6).max(20) });
export const currentPasswordSchema = z.strictObject({
  password: z.string().min(1).max(PASSWORD_MAX),
});
export const backupCodesSchema = z.object({ backupCodes: z.array(z.string()) });
export const secondFactorSetupSchema = backupCodesSchema.extend({ totpUri: z.string() });
export type SecondFactorSetup = z.infer<typeof secondFactorSetupSchema>;
export const requestResetSchema = z.strictObject({ email });
export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1).max(200),
  newPassword: password,
});
export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(PASSWORD_MAX),
  newPassword: password,
});

const token = z.string().min(20).max(200);
export const invitationTokenSchema = z.strictObject({ token });
/** `account` fehlt, wenn die eingeladene Person schon ein Konto hat und angemeldet ist. */
export const acceptInvitationSchema = z.strictObject({
  token,
  account: z.strictObject({ name, password }).optional(),
});
export type AcceptInvitation = z.infer<typeof acceptInvitationSchema>;
export const invitationPreviewSchema = z.object({
  orgName: z.string(),
  email: z.string(),
  role,
  hasAccount: z.boolean(),
});
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

const textUpTo = (length: number) => z.string().trim().max(length);

/** Angaben zu einem Kunden. Nur der Name ist Pflicht, was fehlt, ist leer. */
export const clientFieldsSchema = z.strictObject({
  kind: z.enum(['private', 'business']),
  name,
  company: textUpTo(200),
  address: z.strictObject({
    street: textUpTo(200),
    zip: textUpTo(20),
    city: textUpTo(100),
    country: textUpTo(100),
  }),
  email: z.union([z.literal(''), z.string().trim().pipe(z.email().max(254))]),
  phone: textUpTo(50),
  notes: textUpTo(5000),
});
export type ClientFields = z.infer<typeof clientFieldsSchema>;

export const clientsSchema = z.object({
  clients: z.array(
    z.object({
      id: z.uuid(),
      version: z.int().positive(),
      archived: z.boolean(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
      fields: clientFieldsSchema,
    }),
  ),
});
export type Clients = z.infer<typeof clientsSchema>;

/** Die Kennung vergibt die App, damit eine wiederholte Anfrage keinen zweiten Kunden anlegt. */
export const createClientSchema = z.strictObject({ id: z.uuidv7(), fields: clientFieldsSchema });
const version = z.int().positive();
/** `version` ist die Fassung, auf der die Änderung beruht. Passt sie nicht, gilt `conflict`. */
export const updateClientSchema = z.union([
  z.strictObject({ version, fields: clientFieldsSchema }),
  z.strictObject({ version, archived: z.boolean() }),
]);
export type UpdateClient = z.infer<typeof updateClientSchema>;
export const deleteClientSchema = z.strictObject({ version });

export const tasksSchema = z.object({ tasks: z.array(entrySchema(taskFieldsSchema)) });
export const appointmentsSchema = z.object({
  appointments: z.array(entrySchema(appointmentFieldsSchema)),
});
export const createTaskSchema = z.strictObject({ id: z.uuidv7(), fields: taskFieldsSchema });
export const updateTaskSchema = z.strictObject({ version, fields: taskFieldsSchema });
export const createAppointmentSchema = z.strictObject({
  id: z.uuidv7(),
  fields: appointmentFieldsSchema,
});
export const updateAppointmentSchema = z.strictObject({ version, fields: appointmentFieldsSchema });
export const deleteEntrySchema = z.strictObject({ version });
export type { AppointmentFields, TaskFields };

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const revision = z.int().positive();

/** Was die Übersicht zu einem Projekt im Studio zeigt, ohne das Dokument zu laden. */
export const studioProjectSchema = z.object({
  id: z.uuid(),
  revision,
  number: z.string(),
  title: z.string(),
  status: z.enum(PROJECT_STATUS),
  statusBeforeArchive: z.enum(PROJECT_STATUS).exclude(['archived']).optional(),
  updatedAt: z.iso.datetime(),
  client: z
    .object({
      name: z.string(),
      company: z.string().optional(),
      orgId: z.uuid().optional(),
      orgClientId: z.uuid().optional(),
    })
    .optional(),
});
export const studioProjectsSchema = z.object({ projects: z.array(studioProjectSchema) });
export type StudioProject = z.infer<typeof studioProjectSchema>;

/** Ein Speicherstand: das Dokument als Fingerabdruck und die Liste der Dateien. */
export const projectStateSchema = z.object({
  revision,
  document: hash,
  files: z.array(projectFileSchema),
});
export type ProjectState = z.infer<typeof projectStateSchema>;
/**
 * `base` ist der Stand, auf dem dieser beruht, 0 beim ersten. Gibt es einen neueren, gilt
 * `conflict`. `overwrite` bewahrt den Vorgänger dauerhaft in den früheren Ständen auf.
 */
export const commitSchema = z.strictObject({
  base: z.int().min(0),
  document: hash,
  files: z.array(projectFileSchema).max(FILE_LIMITS.count),
  overwrite: z.boolean().optional(),
});
export type Commit = z.infer<typeof commitSchema>;
export const committedSchema = z.object({ revision });
export const deleteProjectSchema = z.strictObject({ revision });

export const revisionsSchema = z.object({
  revisions: z.array(
    z.object({
      revision,
      createdAt: z.iso.datetime(),
      /** Fehlt, wenn die Person das Studio verlassen hat. */
      author: z.string().optional(),
    }),
  ),
});
export type Revisions = z.infer<typeof revisionsSchema>;

/** Fragt, welche Inhalte der Server noch nicht hat. */
export const askMissingSchema = z.strictObject({
  hashes: z.array(hash).max(FILE_LIMITS.count + 1),
});
export const missingSchema = z.object({ missing: z.array(hash) });
/** Größe eines einzelnen Inhalts, auch eines Dokuments. */
export const CONTENT_LIMIT = FILE_LIMITS.file;

/** So viele Einträge nimmt oder liefert eine Anfrage. */
export const RECORD_BATCH = 500;
export const findRecordsSchema = z.strictObject({
  text: z.string().max(200).optional(),
  category: z.string().max(100).optional(),
  project: z.uuid().optional(),
  ids: z.array(z.uuid()).max(RECORD_BATCH).optional(),
  /** Siehe `articleKey` im Kern. */
  articles: z.array(z.string().max(400)).max(RECORD_BATCH).optional(),
  archived: z.boolean().optional(),
  limit: z.int().min(1).max(RECORD_BATCH),
  offset: z.int().min(0).max(1_000_000),
});
export const foundRecordsSchema = <K extends RecordKind>(kind: K) =>
  z.object({ records: z.array(recordSchema(kind)), total: z.int().min(0) });
export const categoriesSchema = z.object({
  categories: z.array(z.object({ name: z.string(), count: z.int() })),
});
/** `version` ist 0 bei neuen Einträgen, sonst die Fassung, auf der die Änderung beruht. */
export const saveRecordsSchema = <K extends RecordKind>(kind: K) =>
  z.strictObject({
    records: z
      .array(
        z.strictObject({
          id: z.uuid(),
          version: z.int().min(0),
          fields: recordSchemas[kind] as unknown as z.ZodType<RecordFields[K]>,
        }),
      )
      .min(1)
      .max(RECORD_BATCH),
  });
export const archiveRecordSchema = z.strictObject({ version, archived: z.boolean() });

/** So lange gilt ein Link für Auftraggeber höchstens. */
export const SHARE_DAYS = 365;
const days = z.int().min(1).max(SHARE_DAYS);
const shareToken = z.string().min(1).max(200);
/** Das Angebot wird nur genannt. Was darauf steht, liest der Server selbst. */
export const createShareSchema = z.strictObject({
  show: showSchema,
  quoteId: z.uuid().optional(),
  days,
});
export type CreateShare = z.infer<typeof createShareSchema>;
export const renewShareSchema = z.strictObject({ days });
/** Der Link steht nur in dieser einen Antwort. Gespeichert wird sein Fingerabdruck. */
export const shareLinkSchema = z.object({ link: z.string() });

export const DECISIONS = ['approved', 'changes'] as const;
export type Decision = (typeof DECISIONS)[number];
const shareAnswerSchema = z.object({
  id: z.uuid(),
  /** Kennung einer Seite oder `quote`. */
  subject: z.string(),
  decision: z.enum(DECISIONS),
  name: z.string(),
  comment: z.string(),
  createdAt: z.iso.datetime(),
});
export type ShareAnswer = z.infer<typeof shareAnswerSchema>;
export const sharesSchema = z.object({
  shares: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      createdAt: z.iso.datetime(),
      expiresAt: z.iso.datetime(),
      revoked: z.boolean(),
      pages: z.array(z.object({ id: z.uuid(), title: z.string(), approval: z.boolean() })),
      quote: z.object({ id: z.uuid(), number: z.string() }).optional(),
      answers: z.array(shareAnswerSchema),
    }),
  ),
});
export type ShareSummary = z.infer<typeof sharesSchema>['shares'][number];

/** Was der Link zeigt. Ein Feld für Einkaufspreise, Kosten oder Margen gibt es hier nicht. */
export const openShareSchema = z.strictObject({ token: shareToken });
export const sharedSchema = z.strictObject({
  show: showSchema,
  quote: shownQuoteSchema.optional(),
  expiresAt: z.iso.datetime(),
  answers: z.array(shareAnswerSchema),
});
export type Shared = z.infer<typeof sharedSchema>;
export const shareFileSchema = z.strictObject({ token: shareToken, sha256: hash });
export const answerShareSchema = z
  .strictObject({
    token: shareToken,
    subject: z.union([z.literal('quote'), z.uuid()]),
    decision: z.enum(DECISIONS),
    name,
    comment: z.string().trim().max(5000),
  })
  .refine(({ decision, comment }) => decision === 'approved' || comment !== '', {
    path: ['comment'],
  });
export type AnswerShare = z.infer<typeof answerShareSchema>;

/** Gründe einer Ablehnung. Die Texte dazu stehen in der App. */
export const ERROR_CODES = [
  'invalid-input',
  'not-signed-in',
  'forbidden',
  'second-factor-required',
  'not-found',
  'last-owner',
  'already-member',
  'name-mismatch',
  'conflict',
  'content-missing',
  'catalog-empty',
  'assistant-off',
  'assistant-limit',
  'assistant-refused',
  'assistant-failed',
  'invitation-invalid',
  'share-invalid',
  'invalid-credentials',
  'invalid-code',
  'sign-in-expired',
  'reset-invalid',
  'sign-in-required',
  'too-many-requests',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const errorSchema = z.object({ error: z.enum(ERROR_CODES) });
