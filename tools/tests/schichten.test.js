import { fileURLToPath, URL } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { verstoss } from '../schichten.js';

const wurzel = fileURLToPath(new URL('../..', import.meta.url));

describe('Schichtenregeln', () => {
  it.each([
    ['packages/core/src/a.ts', 'react'],
    ['packages/core/src/a.ts', 'three'],
    ['packages/core/src/a.ts', 'node:fs'],
    ['packages/core/src/a.ts', 'fs'],
    ['packages/core/src/a.ts', '@interior-studio/io'],
    ['packages/core/src/a.ts', '../../io/src/hash'],
    ['packages/core/tests/a.test.ts', '../../io/src/hash'],
    ['packages/io/src/a.ts', 'react-dom/client'],
    ['packages/io/src/a.ts', '@interior-studio/render'],
    ['packages/render/src/a.ts', '@react-three/fiber'],
    ['packages/contracts/src/a.ts', '@interior-studio/io'],
    ['apps/web/src/a.tsx', '@interior-studio/server'],
    ['apps/web/src/a.tsx', '../../../packages/core/src/index'],
    ['apps/server/src/a.ts', '@interior-studio/web'],
    ['packages/core/src/a.ts', '../../../tests/fixtures/a.json'],
    ['packages/neu/src/a.ts', './b'],
  ])('%s darf „%s“ nicht importieren', (datei, ziel) => {
    expect(verstoss(datei, ziel)).toBeTypeOf('string');
  });

  it.each([
    ['packages/core/src/a.ts', './units/length'],
    ['packages/core/src/units/a.ts', '../index'],
    ['packages/core/tests/a.test.ts', 'vitest'],
    ['packages/core/tests/a.test.ts', '../../../tests/fixtures/a.json'],
    ['packages/io/src/a.ts', '@interior-studio/core'],
    ['packages/render/src/a.ts', 'three'],
    ['packages/contracts/src/a.ts', 'zod'],
    ['apps/web/src/a.tsx', 'react'],
    ['apps/web/src/a.tsx', '@interior-studio/render'],
    ['apps/server/src/a.ts', '@interior-studio/contracts'],
  ])('%s darf „%s“ importieren', (datei, ziel) => {
    expect(verstoss(datei, ziel)).toBeUndefined();
  });

  it('ist in der echten ESLint-Konfiguration für jede Importform aktiv', async () => {
    const eslint = new ESLint({ cwd: wurzel });
    const code = [
      "import 'react';",
      "export { a } from 'react';",
      "export * from 'react';",
      "export const b = import('react');",
      "export type C = import('react').ReactNode;",
    ].join('\n');
    const [ergebnis] = await eslint.lintText(code, { filePath: 'packages/core/src/verstoss.ts' });
    const zeilen = ergebnis.messages
      .filter((meldung) => meldung.ruleId === 'schichten/importe')
      .map((meldung) => meldung.line);
    expect(zeilen).toEqual([1, 2, 3, 4, 5]);
    // ESLint samt TypeScript zu laden dauert auf einem ausgelasteten Rechner über 5 Sekunden.
  }, 30_000);
});
