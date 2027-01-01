import { PASSWORD_MAX, PASSWORD_MIN } from '@interior-studio/contracts';
import { newId } from '@interior-studio/core';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Config } from '../../config';
import * as authSchema from '../../db/auth-schema';
import { describeError, logError } from '../../log';
import type { Mailer } from '../../mailer';

export const CLIENT_IP_HEADER = 'x-istudio-client-ip';

/** Better Auth mit nur einem Zusatz. Warum, steht in ADR-0017. */
export function createAuth(config: Config, mailer: Mailer) {
  const pool = new pg.Pool({ connectionString: config.DATABASE_AUTH_URL });
  pool.on('error', (error) => logError('Datenbankverbindung', error));
  const auth = betterAuth({
    appName: 'INTERIOR STUDIO',
    baseURL: config.PUBLIC_URL,
    basePath: '/api/auth',
    secret: config.AUTH_SECRET,
    trustedOrigins: [config.PUBLIC_URL],
    database: drizzleAdapter(drizzle(pool, { schema: authSchema }), {
      provider: 'pg',
      schema: authSchema,
      transaction: true,
    }),
    emailAndPassword: {
      enabled: true,
      // Konten entstehen nur über Einladungen.
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, token }) =>
        mailer.send({
          to: user.email,
          subject: 'Passwort zurücksetzen',
          text: `Hier ein neues Passwort festlegen:\n${config.PUBLIC_URL}/#/passwort/${token}\n\nDer Link gilt eine Stunde. Ohne eigene Anfrage diese Nachricht einfach ignorieren.`,
        }),
    },
    plugins: [twoFactor({ issuer: 'INTERIOR STUDIO' })],
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        // Ein Büro teilt sich meist eine Netzwerkadresse, deshalb nicht knapper.
        '/sign-in/email': { window: 60, max: 20 },
        '/two-factor/*': { window: 60, max: 10 },
        '/change-password': { window: 60, max: 10 },
        '/reset-password': { window: 60, max: 10 },
        '/request-password-reset': { window: 300, max: 10 },
      },
    },
    advanced: {
      database: { generateId: () => newId() },
      cookiePrefix: 'istudio',
      useSecureCookies: config.PUBLIC_URL.startsWith('https:'),
      defaultCookieAttributes: { sameSite: 'strict', httpOnly: true },
      // Setzt der Server selbst, siehe IdentityService. Angaben von außen zählen nicht.
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      // Sonst verriete die Antwortzeit, ob zu einer Adresse eine E-Mail verschickt wurde.
      backgroundTasks: {
        handler: (task) => void task.catch((error: unknown) => logError('E-Mail', error)),
      },
    },
    telemetry: { enabled: false },
    logger: {
      level: 'error',
      log: (_level, message, ...details) =>
        console.error(
          'Anmeldung:',
          message,
          ...details.filter((entry) => entry instanceof Error).map(describeError),
        ),
    },
  });
  return { auth, close: () => pool.end() };
}
export type Auth = ReturnType<typeof createAuth>;
