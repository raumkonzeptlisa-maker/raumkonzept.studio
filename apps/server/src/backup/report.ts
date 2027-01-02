import type { BackupResult } from './backup';
import type { RestoreResult } from './restore';

const contents = (count: number) => (count === 1 ? '1 Inhalt' : `${count} Inhalte`);

export const describeBackup = (result: BackupResult): string =>
  [
    `Gesichert: ${result.file}`,
    `${result.rows} Datensätze, ${contents(result.contents)}, davon ${result.copied} neu.`,
    ...(result.removed > 0 ? [`Abgelaufene Sicherungen entfernt: ${result.removed}.`] : []),
    ...(result.damaged > 0
      ? [`ACHTUNG: ${contents(result.damaged)} fehlen im Dateispeicher oder sind beschädigt.`]
      : []),
  ].join('\n');

export const describeRestore = (result: RestoreResult): string =>
  [
    `Stand vom ${result.createdAt}: ${result.rows} Datensätze, ${contents(result.contents)}.`,
    ...(result.damaged > 0
      ? [`ACHTUNG: ${contents(result.damaged)} fehlen in der Sicherung oder sind beschädigt.`]
      : []),
    ...(result.sameAuthSecret
      ? []
      : ['ACHTUNG: AUTH_SECRET ist ein anderes. Zweite Faktoren funktionieren damit nicht.']),
  ].join('\n');
