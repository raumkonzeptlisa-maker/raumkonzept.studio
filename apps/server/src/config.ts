import { z } from 'zod';

const isLocal = (url: string) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

const configSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(4180),
  /** Adresse, unter der die App im Browser läuft. Der Server liegt dort unter `/api`. */
  PUBLIC_URL: z
    .url({ protocol: /^https?$/ })
    .transform((url) => new URL(url).origin)
    .refine((url) => url.startsWith('https:') || isLocal(url), 'braucht https'),
  DATABASE_APP_URL: z.string().min(1),
  DATABASE_AUTH_URL: z.string().min(1),
  /** Unterschreibt Cookies und verschlüsselt die Geheimnisse der zweiten Faktoren. */
  AUTH_SECRET: z.string().min(32),
  /** E-Mails landen als Dateien hier. Ein Versandanbieter steht noch nicht fest. */
  MAIL_FOLDER: z.string().min(1),
  /** Inhalte der Projekte. Ein S3-Speicher ersetzt den Ordner, sobald ein Anbieter feststeht. */
  FILES_FOLDER: z.string().min(1),
});
export type Config = z.infer<typeof configSchema>;

type Environment = Record<string, string | undefined>;

/** Meldet nur Namen und Grund, nie den Wert: Er könnte ein Passwort sein. */
export function parseSettings<T extends z.ZodType>(schema: T, env: Environment): z.output<T> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Einstellungen des Servers fehlen oder sind ungültig.\n${problems.join('\n')}`);
}

export const readConfig = (env: Environment): Config => parseSettings(configSchema, env);
