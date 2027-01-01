import {
  CommandError,
  type Command,
  type CommandErrorCode,
  type Problem,
  type Project,
} from '@interior-studio/core';
import type { ErrorCode, Role } from '@interior-studio/contracts';
import type { Theme } from '@/ui/theme';

/** Texte zu den Schlüsseln aus Kern und Speicher. Der Kern selbst kennt keine Sprache. */
export const STATUS_LABELS: Record<Project['status'], string> = {
  draft: 'Entwurf',
  offer: 'Angebot',
  ordered: 'Beauftragt',
  production: 'In Fertigung',
  installed: 'Montiert',
  archived: 'Archiviert',
};
export const STATUSES = Object.keys(STATUS_LABELS) as Project['status'][];

/** Der Status, mit dem ein archiviertes Projekt zurückkommt. Ältere Projekte kennen ihn nicht. */
export const restoredStatus = (project: Pick<Project, 'statusBeforeArchive'>): Project['status'] =>
  project.statusBeforeArchive ?? 'draft';

export const WITHOUT_CLIENT_HINT =
  'Die Datei enthält nichts aus dem Kundenfeld. Titel, Räume und Notizen prüft die App nicht.';

export const THEME_LABELS: Record<Theme, string> = {
  system: 'Wie das System',
  light: 'Hell',
  dark: 'Dunkel',
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Inhaber',
  admin: 'Verwaltung',
  designer: 'Gestaltung',
  contributor: 'Mitarbeit',
};

export const API_ERRORS: Record<ErrorCode | 'offline', string> = {
  'invalid-input': 'Diese Angaben sind nicht zulässig.',
  'not-signed-in': 'Die Anmeldung ist abgelaufen. Bitte neu anmelden.',
  forbidden: 'Dafür fehlt das Recht.',
  'second-factor-required': 'Dafür muss zuerst der zweite Faktor eingerichtet werden.',
  'not-found': 'Das gibt es nicht oder nicht mehr.',
  'last-owner': 'Ein Studio braucht mindestens eine Person als Inhaber.',
  'already-member': 'Diese Person gehört schon zum Studio.',
  'name-mismatch': 'Der Name stimmt nicht überein.',
  conflict: 'Inzwischen hat jemand anderes hier etwas geändert.',
  'invitation-invalid': 'Diese Einladung ist abgelaufen, zurückgezogen oder schon benutzt.',
  'invalid-credentials': 'E-Mail-Adresse oder Passwort stimmt nicht.',
  'invalid-code': 'Dieser Code stimmt nicht.',
  'sign-in-expired': 'Diese Anmeldung ist abgelaufen. Bitte von vorn beginnen.',
  'reset-invalid': 'Dieser Link ist abgelaufen oder schon benutzt.',
  'sign-in-required': 'Zu dieser Adresse gibt es schon ein Konto. Bitte damit anmelden.',
  'too-many-requests': 'Zu viele Versuche. Bitte ein paar Minuten warten.',
  internal: 'Auf dem Server ist ein Fehler aufgetreten. Bitte später erneut versuchen.',
  offline: 'Der Server ist nicht erreichbar.',
};

const COMMAND_ERRORS: Record<CommandErrorCode, string> = {
  exists: 'Dieses Objekt gibt es schon.',
  'not-found': 'Dieses Objekt gibt es nicht mehr.',
  'in-use': 'Nicht möglich: Dazu gehören noch Räume, Möbel oder andere Objekte.',
  'missing-reference': 'Ein Verweis zeigt ins Leere.',
  invalid: 'Dieser Wert ist nicht zulässig.',
  'hash-conflict': 'Die Produktrevision passt nicht zum Projekt.',
};

/** Führt eine Änderung aus und liefert bei Ablehnung den Text für die Oberfläche. */
export function attempt(action: () => void): string | undefined {
  try {
    action();
    return undefined;
  } catch (error) {
    if (error instanceof CommandError) return COMMAND_ERRORS[error.code];
    throw error;
  }
}

/** Kurzer Name eines Schritts für den Verlauf. */
export function describeCommand(command: Command): string {
  switch (command.type) {
    case 'updateProject': {
      const { status, title, number } = command.changes;
      if (status) return `Status: ${STATUS_LABELS[status]}`;
      if (title !== undefined) return `Titel: ${title}`;
      if (number !== undefined) return `Projektnummer: ${number}`;
      return 'Projektdaten geändert';
    }
    case 'setClient':
      return `Kunde: ${command.client.name}`;
    case 'removeClient':
      return 'Kunde entfernt';
    case 'addLevel':
      return `Geschoss angelegt: ${command.name}`;
    case 'updateLevel':
      return 'Geschoss geändert';
    case 'removeLevel':
      return 'Geschoss gelöscht';
    case 'addRoom':
      return `Raum angelegt: ${command.name}`;
    case 'updateRoom':
      return 'Raum geändert';
    case 'removeRoom':
      return 'Raum gelöscht';
    case 'placeProduct':
      return 'Möbel platziert';
    case 'updatePlacement':
      return 'Möbel geändert';
    case 'removePlacement':
      return 'Möbel gelöscht';
  }
}

/** Warum sich ein Projekt oder eine Datei nicht öffnen lässt. */
export type OpenFailure =
  | { status: 'invalid'; problems: Problem[] }
  | { status: 'too-new' | 'unsupported'; version: number }
  | {
      status:
        | 'not-found'
        | 'no-version'
        | 'not-istudio'
        | 'too-large'
        | 'unsafe-path'
        | 'damaged'
        | 'timeout';
    };

export function describeFailure(failure: OpenFailure): string {
  switch (failure.status) {
    case 'invalid': {
      const shown = failure.problems.slice(0, 3).map(({ path, detail }) => `${path} (${detail})`);
      const rest = failure.problems.length - shown.length;
      const more = rest > 0 ? ` und ${rest} weitere` : '';
      return `Das Projekt enthält Fehler und wurde nicht geöffnet: ${shown.join(', ')}${more}.`;
    }
    case 'too-new':
      return 'Das Projekt stammt aus einer neueren Programmversion. Bitte INTERIOR STUDIO aktualisieren.';
    case 'unsupported':
      return `Für die alte Dateiversion ${failure.version} fehlt die Umwandlung.`;
    case 'not-found':
      return 'Dieses Projekt ist auf diesem Gerät nicht gespeichert.';
    case 'no-version':
    case 'not-istudio':
      return 'Das ist keine gültige .istudio-Datei.';
    case 'too-large':
      return 'Die Datei überschreitet die zulässige Größe.';
    case 'unsafe-path':
      return 'Die Datei enthält unzulässige Pfade und wurde aus Sicherheitsgründen abgelehnt.';
    case 'damaged':
      return 'Die Datei ist beschädigt: Die Prüfsumme stimmt nicht.';
    case 'timeout':
      return 'Das Lesen der Datei dauert zu lange und wurde abgebrochen.';
  }
}

/** Warum sich eine Datei nicht schreiben ließ. Die Schlüssel vergibt `save.rs`. */
export function describeSaveFailure(code: string): string {
  switch (code) {
    case 'denied':
      return 'In diesen Ordner darf nicht geschrieben werden. Bitte einen anderen Ort wählen.';
    case 'not-found':
      return 'Der Ordner ist nicht mehr erreichbar. Bitte einen anderen Ort wählen.';
    case 'full':
      return 'Der Datenträger ist voll.';
    default:
      return `Die Datei ließ sich nicht schreiben (${code}).`;
  }
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
