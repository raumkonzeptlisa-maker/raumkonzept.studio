import type { ExchangeError } from '@interior-studio/io';
import {
  CommandError,
  FormulaError,
  type Command,
  type CommandErrorCode,
  type Opening,
  type PlanLayer,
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
  'Die Datei enthält nichts aus dem Kundenfeld und keine Aufgaben, Termine, Dateien, Präsentationen, Kalkulationen, Angebote und Bestellungen. Titel, Räume und Notizen prüft die App nicht.';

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
  'content-missing': 'Auf dem Server fehlt ein Teil der Dateien. Bitte noch einmal versuchen.',
  'catalog-empty': 'In der Bibliothek des Studios ist dafür kein passender Artikel.',
  'assistant-off': 'Der KI-Assistent ist in diesem Studio ausgeschaltet.',
  'assistant-limit':
    'Dafür reicht das Monatslimit nicht mehr. Vor jeder Frage zählt ihr höchstmöglicher Preis.',
  'assistant-refused': 'Der Anbieter hat diese Frage abgelehnt. Bitte anders formulieren.',
  'assistant-failed':
    'Vom Anbieter kam keine brauchbare Antwort. Bitte später noch einmal versuchen.',
  'invitation-invalid': 'Diese Einladung ist abgelaufen, zurückgezogen oder schon benutzt.',
  'share-invalid': 'Dieser Link ist abgelaufen oder wurde zurückgezogen.',
  'invalid-credentials': 'E-Mail-Adresse oder Passwort stimmt nicht.',
  'invalid-code': 'Dieser Code stimmt nicht.',
  'sign-in-expired': 'Diese Anmeldung ist abgelaufen. Bitte von vorn beginnen.',
  'reset-invalid': 'Dieser Link ist abgelaufen oder schon benutzt.',
  'sign-in-required': 'Zu dieser Adresse gibt es schon ein Konto. Bitte damit anmelden.',
  'too-many-requests': 'Zu viele Versuche. Bitte ein paar Minuten warten.',
  internal: 'Auf dem Server ist ein Fehler aufgetreten. Bitte später erneut versuchen.',
  offline: 'Der Server ist nicht erreichbar.',
};

export const COMMAND_ERRORS: Record<CommandErrorCode, string> = {
  exists: 'Dieses Objekt gibt es schon.',
  'not-found': 'Dieses Objekt gibt es nicht mehr.',
  'in-use': 'Nicht möglich: Dazu gehören noch Räume, Möbel oder andere Objekte.',
  'missing-reference': 'Ein Verweis zeigt ins Leere.',
  invalid: 'Dieser Wert ist nicht zulässig.',
  'hash-conflict': 'Die Produktrevision passt nicht zum Projekt.',
  'no-region': 'Hier umschließen die Wände keine Fläche.',
  'region-taken': 'Diese Fläche gehört schon zu einem anderen Raum.',
  shape: 'Diese Form geht nicht: Der Körper wäre offen oder leer.',
  formula: 'Mit diesem Wert geht das Möbel nicht auf.',
};

/** Nennt die Formel oder Regel, an der es liegt. */
function describeCommandError(error: CommandError): string {
  const { cause } = error;
  if (!(cause instanceof FormulaError)) return COMMAND_ERRORS[error.code];
  const { code, detail } = cause;
  if (code === 'unknown') return `„${detail}“ gibt es bei diesem Möbel nicht.`;
  if (code === 'cycle') return `Die Formeln beziehen sich im Kreis aufeinander: ${detail}`;
  if (code === 'syntax') return `Die Formel ist bei „${detail}“ nicht lesbar.`;
  return `${COMMAND_ERRORS.formula} Es scheitert an: ${detail}`;
}

/** Führt eine Änderung aus und liefert bei Ablehnung den Text für die Oberfläche. */
export function attempt(action: () => void): string | undefined {
  try {
    action();
    return undefined;
  } catch (error) {
    if (error instanceof CommandError) return describeCommandError(error);
    throw error;
  }
}

export const OPENING_LABELS: Record<Opening['kind'], string> = {
  door: 'Tür',
  window: 'Fenster',
  passage: 'Durchgang',
};
export const LAYER_LABELS: Record<PlanLayer, string> = {
  walls: 'Wände',
  openings: 'Öffnungen',
  rooms: 'Räume',
  furniture: 'Einrichtung',
  lights: 'Leuchten',
  dimensions: 'Maße',
};

/** Kurzer Name eines Schritts für den Verlauf. */
export const EXCHANGE_ERRORS: Record<ExchangeError['code'], string> = {
  'wrong-format': 'Der Inhalt passt nicht zur Dateiendung oder ist nicht lesbar.',
  binary: 'Das ist ein binäres DXF. Bitte im anderen Programm als Text-DXF (ASCII) ausgeben.',
  damaged: 'Die Datei ist beschädigt oder unvollständig.',
  empty: 'In der Datei ist nichts, was sich darstellen lässt.',
  'too-large': 'Die Datei enthält mehr, als die App flüssig anzeigen kann.',
  timeout: 'Das Lesen hat zu lange gedauert und wurde abgebrochen.',
};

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
    case 'addWalls':
      if (command.room) return `Raum gezeichnet: ${command.room.name}`;
      return command.walls.length === 1
        ? 'Wand gezeichnet'
        : `${command.walls.length} Wände gezeichnet`;
    case 'updateWalls':
      return command.ids.length === 1 ? 'Wand geändert' : `${command.ids.length} Wände geändert`;
    case 'moveWall':
      return 'Wand verschoben';
    case 'moveCorner':
      return 'Wandende verschoben';
    case 'removeWalls':
      return command.ids.length === 1 ? 'Wand gelöscht' : `${command.ids.length} Wände gelöscht`;
    case 'addOpening':
      return `${OPENING_LABELS[command.opening.kind]} eingesetzt`;
    case 'updateOpening':
      return 'Öffnung geändert';
    case 'removeOpening':
      return 'Öffnung gelöscht';
    case 'addDimension':
      return 'Maß gesetzt';
    case 'updateDimension':
      return 'Maß verschoben';
    case 'removeDimension':
      return 'Maß gelöscht';
    case 'setLayer':
      return `Ebene geändert: ${LAYER_LABELS[command.layer]}`;
    case 'addBody':
      return `Aufgestellt: ${command.definition.name}`;
    case 'repeatBody':
      return 'Kopie aufgestellt';
    case 'updateDefinition':
      return 'Körper geändert';
    case 'separateBody':
      return 'Einzeln änderbar gemacht';
    case 'reshape':
      return 'Form geändert';
    case 'addLight':
      return `Leuchte aufgestellt: ${command.light.name}`;
    case 'updateLight':
      return 'Leuchte geändert';
    case 'removeLight':
      return 'Leuchte entfernt';
    case 'setLighting':
      return 'Licht eingestellt';
    case 'addMaterial':
      return `Material angelegt: ${command.material.name}`;
    case 'updateMaterial':
      return 'Material geändert';
    case 'addPresentation':
      return `Präsentation angelegt: ${command.presentation.title}`;
    case 'updatePresentation':
      return 'Präsentation geändert';
    case 'removePresentation':
      return 'Präsentation entfernt';
    case 'setCutting':
      return 'Zuschnitt eingestellt';
    case 'removeMaterial':
      return 'Material gelöscht';
    case 'updateProduct':
      return `Neuere Fassung übernommen: ${command.product.name}`;
    case 'addBoard':
      return `Moodboard angelegt: ${command.board.title}`;
    case 'updateBoard':
      return 'Moodboard geändert';
    case 'removeBoard':
      return 'Moodboard gelöscht';
    case 'addView':
      return `Ansicht gespeichert: ${command.view.name}`;
    case 'updateView':
      return 'Ansicht geändert';
    case 'removeView':
      return 'Ansicht gelöscht';
    case 'addUnderlay':
      return `Vorlage aufgenommen: ${command.underlay.name}`;
    case 'updateUnderlay':
      return 'Vorlage geändert';
    case 'removeUnderlay':
      return 'Vorlage entfernt';
    case 'together': {
      const levels = command.commands.filter(({ type }) => type === 'addLevel').length;
      if (levels > 0)
        return `Gebäude übernommen: ${levels} ${levels === 1 ? 'Geschoss' : 'Geschosse'}`;
      return command.commands[0] ? describeCommand(command.commands[0]) : 'Nichts geändert';
    }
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
      return 'Die Datei ist beschädigt oder unvollständig.';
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
    case 'type':
      return 'Diese Art von Datei speichert die App nicht.';
    default:
      return `Die Datei ließ sich nicht schreiben (${code}).`;
  }
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const count = (number: number, one: string, many: string) =>
  number === 0 ? [] : [`${number} ${number === 1 ? one : many}`];
const list = new Intl.ListFormat('de-DE');

/** Zum Beispiel „2 Aufgaben, 1 Termin und 3 Dateien“. Leer, wenn es nichts gibt. */
/** Wer die Datei weitergibt, soll wissen, dass die eigenen Kosten darin stehen. */
export const COSTS_HINT =
  'Die Datei enthält auch Kalkulation, Angebote, Bestellungen und Kosten. Zur Weitergabe an andere gibt es „Ohne Kundendaten exportieren“.';

export const describeAttachments = (attachments: {
  tasks?: readonly unknown[];
  appointments?: readonly unknown[];
  records?: readonly { kind: string }[];
  files?: readonly unknown[];
}): string =>
  list.format([
    ...count(attachments.tasks?.length ?? 0, 'Aufgabe', 'Aufgaben'),
    ...count(attachments.appointments?.length ?? 0, 'Termin', 'Termine'),
    ...count(
      attachments.records?.filter(({ kind }) => kind === 'quote').length ?? 0,
      'Angebot',
      'Angebote',
    ),
    ...count(
      attachments.records?.filter(({ kind }) => kind === 'order').length ?? 0,
      'Bestellung',
      'Bestellungen',
    ),
    ...count(attachments.files?.length ?? 0, 'Datei', 'Dateien'),
  ]);
