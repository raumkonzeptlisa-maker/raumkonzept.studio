/* Prüft das gebaute Programm: node selbsttest/run.js <Programmdatei> */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { setTimeout as warte } from 'node:timers/promises';

const programm = process.argv[2];
if (!programm) throw new Error('Aufruf: node selbsttest/run.js <Programmdatei>');
const STARTS = 10;
const ABSTUERZE = 5;
/** Der große Ablauf rechnet auch ein Bild. Ohne Grafikkarte dauert allein das über eine Minute. */
const FRIST_MS = { ablauf: 300_000 };
const ordner = mkdtempSync(path.join(tmpdir(), 'istudio-selbsttest-'));
for (const name of ['direkt', 'dialog', 'ohne-kunden', 'dateien', 'plan', 'modell', 'angebot'])
  mkdirSync(path.join(ordner, name));
mkdirSync(path.join(ordner, 'gesperrt'), { mode: 0o555 });
const schreibe = (text) => process.stdout.write(`${text}\n`);

/** Startet das Programm. `beiZeile` sieht jede Meldung und darf es hart beenden. */
async function starte(schritt, beiZeile = () => {}, zugang = {}) {
  const kind = spawn(programm, [], {
    env: {
      ...process.env,
      SELBSTTEST_SCHRITT: schritt,
      SELBSTTEST_ORDNER: ordner,
      SELBSTTEST_SKRIPT: path.join(import.meta.dirname, 'ablauf.js'),
      SELBSTTEST_ZUGANG: JSON.stringify(zugang),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const zeilen = [];
  const dauer = FRIST_MS[schritt] ?? 60_000;
  const frist = setTimeout(() => {
    schreibe(`Nach ${dauer / 1000} s abgebrochen, zuletzt: ${zeilen.at(-1) ?? 'keine Meldung'}`);
    kind.kill('SIGKILL');
  }, dauer);
  createInterface({ input: kind.stdout }).on('line', (zeile) => {
    zeilen.push(zeile);
    beiZeile(zeile, kind);
  });
  const code = await new Promise((fertig) => kind.on('close', fertig));
  clearTimeout(frist);
  return { code, zeilen };
}

/** Muss beim Bauen als ISTUDIO_SERVER_URL gesetzt gewesen sein. */
const SERVER = 'http://127.0.0.1:4199';
const SERVER_ORDNER = path.join(import.meta.dirname, '../../server');

/** Startet den echten Server mit leerer Datenbank und legt ein Konto an, wie es ein Browser tut. */
async function starteServer() {
  const daten = path.join(ordner, 'server');
  const kind = spawn(process.execPath, ['--import', 'tsx', 'scripts/dev.ts'], {
    cwd: SERVER_ORDNER,
    env: {
      ...process.env,
      DEV_FOLDER: daten,
      PORT: '4199',
      PUBLIC_URL: SERVER,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const ende = new Promise((fertig) => kind.on('close', fertig));
  const beenden = async () => {
    kind.kill('SIGTERM');
    await ende;
  };
  try {
    for (let i = 0; ; i++) {
      const bereit = await fetch(`${SERVER}/api/health`).then(
        (antwort) => antwort.ok,
        () => false,
      );
      if (bereit) break;
      erwarte(i < 120 && kind.exitCode === null, 'Der Server startet nicht');
      await warte(500);
    }
    const zugang = { email: 'desktop@test.invalid', passwort: randomBytes(12).toString('hex') };
    const ausgabe = execFileSync(
      process.execPath,
      [
        `--env-file=${path.join(daten, 'umgebung.env')}`,
        '--import',
        'tsx',
        'src/cli.ts',
        'studio-anlegen',
        'Desktop Studio',
        zugang.email,
      ],
      { cwd: SERVER_ORDNER, encoding: 'utf8' },
    );
    const antwort = await fetch(`${SERVER}/api/invitations/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: SERVER },
      body: JSON.stringify({
        token: /einladung\/(\S+)/.exec(ausgabe)?.[1],
        account: { name: 'Kim Desktop', password: zugang.passwort },
      }),
    });
    erwarte(antwort.status === 204, `Konto nicht angelegt: ${antwort.status}`);
    return { zugang, beenden };
  } catch (error) {
    await beenden();
    throw error;
  }
}

function erwarte(bedingung, text) {
  if (!bedingung) throw new Error(text);
}

/** Der ganze lesbare Inhalt der Datei, unabhängig vom Code der App gelesen. */
function entpacke(zip) {
  let text = '';
  for (let ort = 0; zip.readUInt32LE(ort) === 0x04034b50;) {
    const gepackt = zip.readUInt16LE(ort + 8) !== 0;
    const anfang = ort + 30 + zip.readUInt16LE(ort + 26) + zip.readUInt16LE(ort + 28);
    ort = anfang + zip.readUInt32LE(ort + 18);
    const daten = zip.subarray(anfang, ort);
    text += (gepackt ? inflateRawSync(daten) : daten).toString();
  }
  return text;
}

/** Im Plan 1:50 müssen die 4,20 m des Raums genau 84 mm messen. */
function pruefePlan() {
  const [name, ...weitere] = readdirSync(path.join(ordner, 'plan'));
  erwarte(name?.endsWith('1-50.pdf') && weitere.length === 0, `Plan fehlt: ${name}`);
  const pdf = readFileSync(path.join(ordner, 'plan', name));
  const kopf = /\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/.exec(pdf.toString('latin1'));
  erwarte(pdf.subarray(0, 5).toString() === '%PDF-' && kopf, 'Plan ist kein PDF');
  const anfang = kopf.index + kopf[0].length;
  const inhalt = inflateSync(pdf.subarray(anfang, anfang + Number(kopf[1]))).toString('latin1');
  const laengen = [...inhalt.matchAll(/([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S/g)].map(
    (linie) => {
      const [x1, y1, x2, y2] = linie.slice(1).map((wert) => (Number(wert) / 72) * 25.4);
      return Math.hypot(x2 - x1, y2 - y1);
    },
  );
  erwarte(
    laengen.filter((laenge) => Math.abs(laenge - 84) < 0.01).length === 2,
    'Der Plan ist nicht maßstäblich',
  );
  schreibe('ok Plan-PDF ist maßstäblich');
}

/** Die ausgegebene GLB-Datei muss Wände, Quader, Tafel und deren Bild enthalten. */
function pruefeModell() {
  const [name, ...weitere] = readdirSync(path.join(ordner, 'modell'));
  erwarte(name?.endsWith('.glb') && weitere.length === 0, `Modell fehlt: ${name}`);
  const glb = readFileSync(path.join(ordner, 'modell', name));
  erwarte(glb.subarray(0, 4).toString() === 'glTF', 'Modell ist kein GLB');
  const inhalt = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const namen = inhalt.nodes.map((knoten) => knoten.name);
  for (const teil of ['Wand 1', 'Quader', 'Tafel'])
    erwarte(namen.includes(teil), `Im Modell fehlt ${teil}`);
  erwarte(inhalt.images?.length === 1, 'Im Modell fehlt das Bild');
  schreibe('ok Modell als GLB mit Wänden, Körpern und Bild');
}

/** Angebot als PDF und Moodboard als Bild, beide mit Inhalt. */
function pruefeAngebot() {
  const dateien = readdirSync(path.join(ordner, 'angebot'));
  const lies = (endung) => {
    const name = dateien.find((datei) => datei.endsWith(endung));
    erwarte(name, `Keine Datei ${endung}, gefunden: ${dateien.join(', ')}`);
    return readFileSync(path.join(ordner, 'angebot', name));
  };
  const pdf = lies('.pdf');
  erwarte(pdf.subarray(0, 5).toString() === '%PDF-', 'Das Angebot ist kein PDF');
  const bild = lies('.png');
  erwarte(bild.readUInt32BE(16) === 2560, 'Das Moodboard ist nicht 2560 Pixel breit');
  schreibe(`ok Angebot und Moodboard gesichert: ${dateien.join(', ')}`);
}

/** Im Unterordner muss genau eine lesbare Projektdatei mit dem erwarteten Namen liegen. */
function pruefeExport(unterordner, { zusatz = '', mitKunde }) {
  const dateien = readdirSync(path.join(ordner, unterordner));
  erwarte(dateien.length === 1, `Erwartet war eine Datei, gefunden: ${dateien.join(', ')}`);
  const name = dateien[0].normalize('NFC');
  const ende = ` Desktop Küche${zusatz}.istudio`;
  erwarte(/^\d{4}-\d{3,}$/.test(name.replace(ende, '')), `Falscher Name: ${name}`);
  const inhalt = readFileSync(path.join(ordner, unterordner, dateien[0]));
  erwarte(inhalt.subarray(0, 2).toString() === 'PK', 'Die exportierte Datei ist kein ZIP');
  const text = entpacke(inhalt);
  erwarte(text.includes('Raum 1'), 'In der Datei fehlt der Raum');
  for (const angabe of ['Kim Selbsttest', 'Musterstadt', 'Fliesen', 'Aufmaß', 'Foto.png']) {
    erwarte(text.includes(angabe) === mitKunde, `Kundendaten in ${name}: ${!mitKunde}`);
  }
  schreibe(`ok exportierte Datei (${unterordner}): ${name}, ${inhalt.length} Byte`);
}

function pruefeDateien() {
  const lies = (name) => {
    const dateien = readdirSync(path.join(ordner, 'dateien'));
    const datei = dateien.find((eintrag) => eintrag.normalize('NFC') === name);
    erwarte(datei, `${name} fehlt, gefunden: ${dateien.join(', ')}`);
    return readFileSync(path.join(ordner, 'dateien', datei));
  };
  erwarte(lies('Foto.png').subarray(1, 4).toString() === 'PNG', 'Das Foto ist beschädigt');
  const kalender = lies('Aufmaß vor Ort.ics').toString();
  erwarte(kalender.includes('SUMMARY:Aufmaß vor Ort\r\n'), 'Falsche Kalenderdatei');
  schreibe('ok gesicherte Datei und Kalenderdatei sind lesbar');
}

async function pruefeAnmeldung() {
  const server = await starteServer();
  try {
    for (const schritt of ['anmeldung', 'nach-der-anmeldung', 'nach-dem-abmelden']) {
      const { code, zeilen } = await starte(schritt, schreibe, server.zugang);
      erwarte(code === 0, `${schritt} fehlgeschlagen`);
      const verraten = zeilen.some((zeile) => zeile.includes(server.zugang.passwort));
      erwarte(!verraten, 'Passwort in der Ausgabe');
    }
  } finally {
    await server.beenden();
  }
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
  erwarte(ablauf.code === 0, `Ablauf endete mit ${ablauf.code} nach: ${ablauf.zeilen.at(-1)}`);
  erwarte(ablauf.zeilen.at(-1)?.startsWith('ok Eingabe begonnen'), 'Ablauf ist unvollständig');

  pruefeExport('direkt', { mitKunde: true });
  pruefeExport('ohne-kunden', { zusatz: ' (ohne Kundendaten)', mitKunde: false });
  pruefeDateien();
  pruefePlan();
  pruefeModell();
  pruefeAngebot();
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
  // Bis hierher lief alles ohne Server und ohne Konto.
  if (process.platform === 'win32') {
    // PostgreSQL startet dort nicht mit Administratorrechten, und die haben die Rechner der CI.
    schreibe('NICHT GEPRÜFT: Anmeldung unter Windows (ADR-0018)');
  } else {
    await pruefeAnmeldung();
  }
  schreibe('Selbsttest bestanden.');
} catch (error) {
  schreibe(`Selbsttest fehlgeschlagen: ${error.message}`);
  // Als Anmerkung zeigt GitHub die Ursache auch ohne Anmeldung.
  if (process.env.GITHUB_ACTIONS)
    schreibe(`::error title=Selbsttest::${error.message.replace(/[%\r\n]+/g, ' ')}`);
  process.exitCode = 1;
}
