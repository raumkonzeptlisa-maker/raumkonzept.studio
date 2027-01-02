import { z } from 'zod';
import { createApp } from './app';
import { backupSettings, createBackup } from './backup/backup';
import { describeBackup, describeRestore } from './backup/report';
import { checkBackup, restoreBackup, restoreSettings } from './backup/restore';
import { parseSettings, readConfig } from './config';
import { migrateDatabase } from './db/setup';
import { describeError } from './log';
import { IdentityService } from './modules/identity/identity.service';
import { InvitationsService } from './modules/orgs/invitations.service';

const USAGE = `Befehle:
  migrieren                                 Datenbank auf den neuesten Stand bringen (DATABASE_OWNER_URL)
  studio-anlegen <Name> <E-Mail>            Studio anlegen, liefert den Link für den ersten Inhaber
  zweiten-faktor-entfernen <E-Mail>         Rettung, wenn Gerät und Ersatzcodes verloren sind
  sichern                                   Datenbank und Dateien verschlüsselt sichern
  sicherung-pruefen <Datei>                 Sicherung samt allen Inhalten lesen, ohne etwas zu ändern
  wiederherstellen <Datei>                  in eine leere Datenbank und einen leeren Ordner einspielen`;

const email = (value: string | undefined) =>
  z.email('Ungültige E-Mail-Adresse').toLowerCase().parse(value);

async function withApp<T>(
  work: (services: { identity: IdentityService; invitations: InvitationsService }) => Promise<T>,
): Promise<T> {
  const { app } = await createApp(readConfig(process.env));
  await app.init();
  try {
    return await work({
      identity: app.get(IdentityService),
      invitations: app.get(InvitationsService),
    });
  } finally {
    await app.close();
  }
}

async function run([command, ...args]: string[]): Promise<string> {
  if (command === 'migrieren' && args.length === 0) {
    const url = process.env.DATABASE_OWNER_URL;
    if (!url) throw new Error('DATABASE_OWNER_URL fehlt.');
    await migrateDatabase(url);
    return 'Die Datenbank ist auf dem neuesten Stand.';
  }
  if (command === 'sichern' && args.length === 0) {
    const result = await createBackup(parseSettings(backupSettings, process.env));
    if (result.damaged > 0) process.exitCode = 1;
    return describeBackup(result);
  }
  if (command === 'sicherung-pruefen' && args.length === 1) {
    const settings = parseSettings(
      restoreSettings.pick({ BACKUP_KEY: true, AUTH_SECRET: true }),
      process.env,
    );
    const result = await checkBackup(args[0]!, settings);
    if (result.damaged > 0 || !result.sameAuthSecret) process.exitCode = 1;
    return describeRestore(result);
  }
  if (command === 'wiederherstellen' && args.length === 1) {
    const result = await restoreBackup(args[0]!, parseSettings(restoreSettings, process.env));
    if (result.damaged > 0 || !result.sameAuthSecret) process.exitCode = 1;
    return describeRestore(result);
  }
  if (command === 'studio-anlegen' && args.length === 2) {
    const name = z.string().trim().min(1).max(200).parse(args[0]);
    const address = email(args[1]);
    const link = await withApp(({ invitations }) => invitations.createOrg(name, address));
    return `Studio angelegt. Diesen Link nur an ${address} geben, er gilt 7 Tage:\n${link}`;
  }
  if (command === 'zweiten-faktor-entfernen' && args.length === 1) {
    const address = email(args[0]);
    return withApp(async ({ identity, invitations }) => {
      const userId = await identity.removeSecondFactor(address);
      if (!userId) throw new Error('Zu dieser Adresse gibt es kein Konto.');
      await invitations.auditRescue(userId);
      return 'Der zweite Faktor ist entfernt, alle Sitzungen sind beendet. Nach der Anmeldung neu einrichten.';
    });
  }
  throw new Error(USAGE);
}

try {
  console.log(await run(process.argv.slice(2)));
} catch (error) {
  const message = error instanceof z.ZodError ? error.issues[0]?.message : undefined;
  console.error(
    message ?? (error instanceof Error && !error.cause ? error.message : describeError(error)),
  );
  process.exitCode = 1;
}
