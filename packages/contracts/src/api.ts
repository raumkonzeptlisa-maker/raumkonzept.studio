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
  'invitation-invalid',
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
