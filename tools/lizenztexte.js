/**
 * Schreibt die Lizenztexte aller ausgelieferten Pakete in eine Datei:
 *   node tools/lizenztexte.js <Zieldatei> (im Ordner der App ausführen)
 * Baut Tauri gerade die Desktop-App, kommen die Rust-Pakete des Zielsystems dazu.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { cargoMetadata, fremdePakete } from './lizenzen.js';

/** Nur für Node, nie Teil der App. */
const NICHT_DABEI = /^@napi-rs\//;
const TEXTE = /^(licen[sc]e|copying|notice|source|.*(lgpl|exception))/i;
/** Hier legen Pakete die Lizenzen mitgelieferter Fremdteile ab. */
const ORDNER = ['.', 'wasm', 'dist'];
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Alle Lizenztexte eines Pakets, jeder nur einmal. */
export function texteVon(ordner) {
  const texte = ORDNER.map((teil) => path.join(ordner, teil))
    .filter((ort) => existsSync(ort))
    .flatMap((ort) =>
      readdirSync(ort, { withFileTypes: true })
        .filter((eintrag) => eintrag.isFile() && TEXTE.test(eintrag.name))
        .filter(({ name }) => !/\.(js|ts|map|json|wasm|mjs)$/i.test(name))
        .map(({ name }) => readFileSync(path.join(ort, name), 'utf8').trim()),
    );
  return [...new Set(texte)];
}

/** `bericht` ist die Ausgabe von `pnpm licenses list --json`. */
export function zusammengestellt(bericht, lies = texteVon) {
  const pakete = Object.entries(bericht)
    .flatMap(([lizenz, liste]) => liste.map((paket) => ({ ...paket, lizenz })))
    .filter(({ name }) => !NICHT_DABEI.test(name))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  return pakete.map(({ name, versions, lizenz, author, homepage, paths }) => {
    let texte = paths.flatMap((ordner) => lies(ordner));
    if (texte.length === 0) {
      // Ein Paket ohne Text braucht eine bewusste Entscheidung. Für MIT steht der Wortlaut fest.
      if (lizenz !== 'MIT') throw new Error(`${name}: kein Lizenztext für ${lizenz}`);
      texte = [`MIT License\n\nCopyright (c) ${author ?? name}\n\n${MIT}`];
    }
    const kopf = [`${name} ${versions.join(', ')}`, lizenz, homepage].filter(Boolean).join('\n');
    return `${kopf}\n\n${[...new Set(texte)].join('\n\n')}`;
  });
}

/**
 * Diese Pakete bringen keinen Text mit. Er steht wortgleich in einem anderen: beim ersten in dem aus
 * derselben Quelle, beim zweiten ist es die unveränderte MPL 2.0.
 */
const TEXT_AUS = new Map([
  ['alloc-stdlib', 'alloc-no-stdlib'],
  ['selectors', 'cssparser'],
]);

/**
 * Rust-Pakete aus `cargo metadata`. Viele teilen sich denselben Text, darum steht jeder nur einmal
 * und darüber, für welche Pakete er gilt.
 */
export function zusammengestelltRust(metadaten, lies = texteVon) {
  const pakete = fremdePakete(metadaten).sort((a, b) => (a.name < b.name ? -1 : 1));
  const eigene = (paket) => lies(path.dirname(paket.manifest_path));
  const gruppen = new Map();
  for (const paket of pakete) {
    let texte = eigene(paket);
    const anderes = pakete.find(({ name }) => name === TEXT_AUS.get(paket.name));
    if (texte.length === 0 && anderes) texte = eigene(anderes);
    if (texte.length === 0) {
      if (!/\bMIT\b/.test(paket.license) || / AND /.test(paket.license))
        throw new Error(`${paket.name}: kein Lizenztext für ${paket.license}`);
      const wer = paket.authors.length > 0 ? paket.authors.join(', ') : `Autoren von ${paket.name}`;
      texte = [`MIT License\n\nCopyright (c) ${wer}\n\n${MIT}`];
    }
    const zeile = `${paket.name} ${paket.version} (${paket.license})`;
    for (const text of texte) gruppen.set(text, [...(gruppen.get(text) ?? []), zeile]);
  }
  return [...gruppen].map(([text, zeilen]) => `${zeilen.join('\n')}\n\n${text}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argumente = ['licenses', 'list', '--prod', '--json'];
  const bericht = JSON.parse(
    execFileSync('pnpm', argumente, {
      encoding: 'utf8',
      maxBuffer: 2 ** 28,
      // Unter Windows ist pnpm ein Skript.
      shell: process.platform === 'win32',
    }),
  );
  const abschnitte = zusammengestellt(bericht);
  if (abschnitte.length === 0) throw new Error('Keine Pakete gefunden.');
  let anzahl = `${abschnitte.length} Paketen`;
  // Setzt Tauri, während es die Oberfläche für ein Programm baut.
  const ziel = process.env.TAURI_ENV_TARGET_TRIPLE;
  if (ziel) {
    const metadaten = cargoMetadata(ziel);
    abschnitte.push(...zusammengestelltRust(metadaten));
    anzahl += ` und ${fremdePakete(metadaten).length} Rust-Paketen`;
  }
  const trenner = `\n\n${'='.repeat(80)}\n\n`;
  writeFileSync(process.argv[2], `${abschnitte.join(trenner)}\n`);
  process.stdout.write(`Lizenztexte von ${anzahl} geschrieben.\n`);
}
