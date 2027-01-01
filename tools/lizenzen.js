import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Erlaubte Lizenzen. Jede Erweiterung ist eine bewusste Entscheidung (ADR-0011). */
const ERLAUBT = new Set([
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'MIT',
  'MPL-2.0',
  'Unicode-3.0',
  'Zlib',
]);

/** Versteht SPDX-Ausdrücke mit Klammern: bei OR genügt eine Seite, bei AND braucht es beide. */
export function istErlaubt(ausdruck) {
  // Ältere Rust-Pakete schreiben „MIT/Apache-2.0“ statt OR.
  const teile = ausdruck.replaceAll('/', ' OR ').match(/[()]|[^\s()]+/g) ?? [];
  const oder = () => {
    let ergebnis = und();
    while (teile[0] === 'OR') {
      teile.shift();
      // Zuerst lesen, dann verknüpfen: sonst bliebe die rechte Seite ungelesen.
      const rechts = und();
      ergebnis = ergebnis || rechts;
    }
    return ergebnis;
  };
  const und = () => {
    let ergebnis = einzeln();
    while (teile[0] === 'AND') {
      teile.shift();
      const rechts = einzeln();
      ergebnis = ergebnis && rechts;
    }
    return ergebnis;
  };
  const einzeln = () => {
    const teil = teile.shift();
    if (teil !== '(') {
      if (teile[0] !== 'WITH') return ERLAUBT.has(teil);
      teile.shift();
      // Diese Ausnahme gewährt nur zusätzliche Rechte. Andere sind nicht geprüft.
      return teile.shift() === 'LLVM-exception' && ERLAUBT.has(teil);
    }
    const ergebnis = oder();
    return teile.shift() === ')' && ergebnis;
  };
  return oder() && teile.length === 0;
}

/** Erwartet die Ausgabe von `pnpm licenses list --json`. */
export function unerlaubte(bericht) {
  return Object.entries(bericht)
    .filter(([lizenz]) => !istErlaubt(lizenz))
    .flatMap(([lizenz, pakete]) => pakete.map((paket) => `${paket.name}: ${lizenz}`));
}

/** Bringt die Ausgabe von `cargo metadata` in dieselbe Form. Das eigene Paket zählt nicht mit. */
export function ausCargo({ packages, resolve }) {
  const benutzt = new Set(resolve.nodes.map((knoten) => knoten.id));
  const fremd = packages.filter((paket) => benutzt.has(paket.id) && paket.source !== null);
  return Object.groupBy(fremd, (paket) => paket.license ?? 'unbekannt');
}

const ZIELE = ['x86_64-pc-windows-msvc', 'x86_64-apple-darwin', 'aarch64-apple-darwin'];

function berichte(rust) {
  const lies = (programm, argumente) =>
    JSON.parse(execFileSync(programm, argumente, { encoding: 'utf8', maxBuffer: 2 ** 28 }));
  if (!rust) return [lies('pnpm', ['-r', 'licenses', 'list', '--json'])];
  const fest = ['metadata', '--locked', '--format-version', '1', '--filter-platform'];
  const ort = ['--manifest-path', 'apps/desktop/src-tauri/Cargo.toml'];
  return ZIELE.map((ziel) => ausCargo(lies('cargo', [...fest, ziel, ...ort])));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const bericht of berichte(process.argv.includes('--rust'))) {
    const anzahl = Object.values(bericht).flat().length;
    const probleme = unerlaubte(bericht);
    if (anzahl === 0) probleme.push('Keine Pakete gefunden. Wurde `pnpm install` ausgeführt?');
    if (probleme.length > 0) {
      process.stderr.write(`Lizenzprüfung fehlgeschlagen:\n${probleme.join('\n')}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write(`${anzahl} Pakete geprüft, alle Lizenzen erlaubt.\n`);
    }
  }
}
