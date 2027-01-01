/* Prüft das gebaute Programm: node selbsttest/run.js <Programmdatei> */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline';
import { setTimeout as warte } from 'node:timers/promises';

const programm = process.argv[2];
if (!programm) throw new Error('Aufruf: node selbsttest/run.js <Programmdatei>');
const STARTS = 10;
const ABSTUERZE = 5;
const ordner = mkdtempSync(path.join(tmpdir(), 'istudio-selbsttest-'));
for (const name of ['direkt', 'dialog']) mkdirSync(path.join(ordner, name));
mkdirSync(path.join(ordner, 'gesperrt'), { mode: 0o555 });
const schreibe = (text) => process.stdout.write(`${text}\n`);

/** Startet das Programm. `beiZeile` sieht jede Meldung und darf es hart beenden. */
async function starte(schritt, beiZeile = () => {}) {
  const kind = spawn(programm, [], {
    env: {
      ...process.env,
      SELBSTTEST_SCHRITT: schritt,
      SELBSTTEST_ORDNER: ordner,
      SELBSTTEST_SKRIPT: path.join(import.meta.dirname, 'ablauf.js'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const frist = setTimeout(() => kind.kill('SIGKILL'), 60_000);
  const zeilen = [];
  createInterface({ input: kind.stdout }).on('line', (zeile) => {
    zeilen.push(zeile);
    beiZeile(zeile, kind);
  });
  const code = await new Promise((fertig) => kind.on('close', fertig));
  clearTimeout(frist);
  return { code, zeilen };
}

function erwarte(bedingung, text) {
  if (!bedingung) throw new Error(text);
}

/** Im Unterordner muss genau eine lesbare Projektdatei mit dem erwarteten Namen liegen. */
function pruefeExport(unterordner) {
  const dateien = readdirSync(path.join(ordner, unterordner));
  erwarte(dateien.length === 1, `Erwartet war eine Datei, gefunden: ${dateien.join(', ')}`);
  const name = dateien[0].normalize('NFC');
  erwarte(/^\d{4}-\d{3,} Desktop Küche\.istudio$/.test(name), `Falscher Name: ${name}`);
  const inhalt = readFileSync(path.join(ordner, unterordner, dateien[0]));
  erwarte(inhalt.subarray(0, 2).toString() === 'PK', 'Die exportierte Datei ist kein ZIP');
  schreibe(`ok exportierte Datei (${unterordner}): ${name}, ${inhalt.length} Byte`);
}

try {
  const zeiten = [];
  for (let i = 1; i <= STARTS; i++) {
    const beginn = performance.now();
    const start = await starte('start', () => zeiten.push(Math.round(performance.now() - beginn)));
    erwarte(start.code === 0 && start.zeilen[0] === 'bereit', `Start ${i}: ${start.zeilen}`);
  }
  schreibe(`ok ${STARTS} Starts, bedienbar nach ${zeiten.join(', ')} ms`);

  const ablauf = await starte('ablauf', schreibe);
  erwarte(ablauf.code === 0, `Ablauf endete mit ${ablauf.code}`);
  erwarte(ablauf.zeilen.at(-1)?.startsWith('ok Eingabe begonnen'), 'Ablauf ist unvollständig');

  pruefeExport('direkt');
  for (const name of ['dialog', 'gesperrt']) {
    erwarte(readdirSync(path.join(ordner, name)).length === 0, `Unerwartete Datei in ${name}`);
  }

  const danach = await starte('nach-dem-schliessen', schreibe);
  erwarte(danach.code === 0, 'Nach dem Schließen fehlt die Eingabe');

  const speicherfehler = await starte('speicherfehler', schreibe);
  erwarte(speicherfehler.code === 0, 'Prüfung der Rückfrage fehlgeschlagen');
  const verworfen = await starte('nach-dem-speicherfehler', schreibe);
  erwarte(verworfen.code === 0, 'Nach der Rückfrage stimmt der Stand nicht');

  for (let i = 1; i <= ABSTUERZE; i++) {
    let bestaetigt = 0;
    await starte('schreiben', (zeile, kind) => {
      const nummer = /^bestätigt (\d+)$/.exec(zeile)?.[1];
      if (!nummer) return schreibe(zeile);
      bestaetigt = Number(nummer);
      if (bestaetigt === 3 + i * 4) kind.kill('SIGKILL');
    });
    erwarte(bestaetigt > 0, 'Es wurde nichts geschrieben');
    await warte(500);
    const { zeilen } = await starte('nach-dem-absturz');
    const stand = Number(/^wiederhergestellt (\d+)$/.exec(zeilen.at(-1) ?? '')?.[1]);
    erwarte(stand >= bestaetigt, `Absturz ${i}: bestätigt ${bestaetigt}, gefunden ${zeilen}`);
    schreibe(`ok Absturz ${i}: bestätigt ${bestaetigt}, wiederhergestellt ${stand}`);
  }
  schreibe('Selbsttest bestanden.');
} catch (error) {
  schreibe(`Selbsttest fehlgeschlagen: ${error.message}`);
  process.exitCode = 1;
}
