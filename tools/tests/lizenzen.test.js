import { describe, expect, it } from 'vitest';
import { ausCargo, istErlaubt, unerlaubte } from '../lizenzen.js';

describe('Lizenzprüfung', () => {
  it.each([
    'MIT',
    'Apache-2.0',
    '(MIT OR GPL-3.0)',
    'MIT AND ISC',
    'GPL-3.0/MIT',
    '(GPL-3.0 OR MIT) AND Unicode-3.0',
    'Apache-2.0 WITH LLVM-exception OR GPL-3.0',
    '(MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0',
  ])('erlaubt %s', (lizenz) => {
    expect(istErlaubt(lizenz)).toBe(true);
  });

  it.each([
    'GPL-3.0',
    'AGPL-3.0-only',
    'MIT AND GPL-3.0',
    '(MIT OR ISC) AND GPL-3.0',
    '(MIT',
    'GPL-3.0 WITH LLVM-exception',
    'Apache-2.0 WITH andere-Ausnahme',
    'LGPL-2.1-only',
    'GPL-3.0 WITH OCCT-exception-1.0',
    'Unknown',
    '',
  ])('lehnt „%s“ ab', (lizenz) => {
    expect(istErlaubt(lizenz)).toBe(false);
  });

  it('nennt das betroffene Paket', () => {
    const bericht = { MIT: [{ name: 'gut' }], 'GPL-3.0': [{ name: 'schlecht' }] };
    expect(unerlaubte(bericht)).toEqual(['schlecht: GPL-3.0']);
  });

  it('liest benutzte Rust-Pakete und lässt das eigene weg', () => {
    const bericht = ausCargo({
      packages: [
        { id: 'a', name: 'gut', license: 'MIT', source: 'registry' },
        { id: 'b', name: 'ohne', license: null, source: 'registry' },
        { id: 'c', name: 'unbenutzt', license: 'GPL-3.0', source: 'registry' },
        { id: 'd', name: 'eigenes', license: null, source: null },
      ],
      resolve: { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'd' }] },
    });
    expect(unerlaubte(bericht)).toEqual(['ohne: unbekannt']);
  });
});
