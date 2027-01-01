import { isBuiltin } from 'node:module';
import path from 'node:path';

const SCOPE = '@interior-studio/';
const REACT = ['react', 'react-dom', '@react-three'];

/**
 * Erlaubte Importe je Paket (docs/architektur/04-repository.md, Abschnitt 4.1).
 *   intern:      erlaubte Pakete aus diesem Repository
 *   nurExtern:   falls gesetzt, sind nur diese fremden Bibliotheken erlaubt
 *   nichtExtern: verbotene fremde Bibliotheken
 */
export const SCHICHTEN = {
  'packages/core': { intern: [], nurExtern: ['immer', 'uuid', 'zod'] },
  'packages/contracts': { intern: ['core'], nurExtern: ['zod'] },
  'packages/io': { intern: ['core'], nichtExtern: REACT },
  'packages/render': { intern: ['core'], nichtExtern: REACT },
  'apps/web': { intern: ['core', 'contracts', 'io', 'render'] },
  'apps/desktop': { intern: [] },
  'apps/server': { intern: ['core', 'contracts', 'io'] },
  'apps/worker': { intern: ['core', 'contracts', 'io'] },
};

/** Liefert den Grund, warum ein Import verboten ist, sonst undefined. */
export function verstoss(datei, ziel) {
  const teile = datei.split(path.sep).join('/').split('/');
  const paket = teile.slice(0, 2).join('/');
  const regel = SCHICHTEN[paket];
  if (!regel) return `Für ${paket} fehlt eine Schichtenregel in tools/schichten.js.`;

  if (ziel.startsWith('.')) {
    const aufgeloest = path.posix.join(path.posix.dirname(teile.join('/')), ziel);
    const testdaten = teile[2] === 'tests' && aufgeloest.startsWith('tests/fixtures/');
    if (!testdaten && aufgeloest !== paket && !aufgeloest.startsWith(`${paket}/`)) {
      return `Relativer Import verlässt ${paket}. Andere Pakete nur über ${SCOPE}… einbinden.`;
    }
    return undefined;
  }

  // Tests dürfen Testwerkzeuge nutzen. Die Regeln gelten für den ausgelieferten Code.
  if (teile[2] !== 'src') return undefined;

  if (ziel.startsWith(SCOPE)) {
    const name = ziel.slice(SCOPE.length).split('/')[0];
    return regel.intern.includes(name) ? undefined : `${paket} darf ${SCOPE}${name} nicht nutzen.`;
  }

  const passt = (name) => ziel === name || ziel.startsWith(`${name}/`);
  if (regel.nurExtern && (isBuiltin(ziel) || !regel.nurExtern.some(passt))) {
    return `${paket} darf „${ziel}“ nicht nutzen. Ausnahmen brauchen ein ADR.`;
  }
  return regel.nichtExtern?.some(passt) ? `${paket} darf „${ziel}“ nicht nutzen.` : undefined;
}

const importe = {
  meta: { type: 'problem', schema: [], messages: { verstoss: '{{grund}}' } },
  create(context) {
    const datei = path.relative(context.cwd, context.filename);
    const pruefe = (node, quelle) => {
      if (typeof quelle?.value !== 'string') return;
      const grund = verstoss(datei, quelle.value);
      if (grund) context.report({ node, messageId: 'verstoss', data: { grund } });
    };
    return {
      ImportDeclaration: (node) => pruefe(node, node.source),
      ExportNamedDeclaration: (node) => pruefe(node, node.source),
      ExportAllDeclaration: (node) => pruefe(node, node.source),
      ImportExpression: (node) => pruefe(node, node.source),
      TSImportType: (node) => pruefe(node, node.source ?? node.argument?.literal),
    };
  },
};

export const schichtenRegeln = {
  files: ['apps/**/*.{ts,tsx,js}', 'packages/**/*.{ts,tsx,js}'],
  plugins: { schichten: { rules: { importe } } },
  rules: { 'schichten/importe': 'error' },
};
