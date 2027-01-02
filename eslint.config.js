import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { schichtenRegeln } from './tools/schichten.js';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-web/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'apps/desktop/src-tauri/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  schichtenRegeln,
  {
    // Der Selbsttest läuft teils in Node, teils im Programmfenster. TypeScript prüft ihn nicht.
    files: ['apps/desktop/selbsttest/*.js'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'clearTimeout',
          'crypto',
          'DataTransfer',
          'document',
          'Event',
          'fetch',
          'File',
          'DOMException',
          'HTMLCanvasElement',
          'HTMLInputElement',
          'IDBObjectStore',
          'KeyboardEvent',
          'localStorage',
          'location',
          'navigator',
          'performance',
          'setTimeout',
          'TextEncoder',
          'window',
        ].map((name) => [name, 'readonly']),
      ),
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
);
