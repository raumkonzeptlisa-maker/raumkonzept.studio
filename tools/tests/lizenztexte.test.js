import { describe, expect, it } from 'vitest';
import { zusammengestellt, zusammengestelltRust } from '../lizenztexte.js';

const paket = (name) => ({ name, versions: ['1.0.0'], paths: [name], author: 'Jemand' });

describe('Lizenztexte', () => {
  it('nennt jedes Paket mit seinem Text und lässt reine Node-Teile weg', () => {
    const bericht = { MIT: [paket('b'), paket('@napi-rs/x')], 'MPL-2.0': [paket('a')] };
    const texte = zusammengestellt(bericht, (ordner) => [`Text von ${ordner}`]);
    expect(texte).toEqual(['a 1.0.0\nMPL-2.0\n\nText von a', 'b 1.0.0\nMIT\n\nText von b']);
  });
  it('ergänzt nur bei MIT einen fehlenden Text', () => {
    expect(zusammengestellt({ MIT: [paket('a')] }, () => [])[0]).toContain('Copyright (c) Jemand');
    expect(() => zusammengestellt({ 'MPL-2.0': [paket('a')] }, () => [])).toThrow('a: kein');
  });
  it('schreibt einen Text für mehrere Rust-Pakete nur einmal', () => {
    const rust = (name, license = 'MIT OR Apache-2.0') => ({
      ...{ id: name, name, license, version: '1.0.0', authors: [], source: 'crates.io' },
      manifest_path: `${name}/Cargo.toml`,
    });
    const bericht = (...packages) => ({ packages, resolve: { nodes: packages } });
    const gleich = zusammengestelltRust(bericht(rust('b'), rust('a')), () => ['Text']);
    expect(gleich).toEqual(['a 1.0.0 (MIT OR Apache-2.0)\nb 1.0.0 (MIT OR Apache-2.0)\n\nText']);
    const ohne = zusammengestelltRust(bericht(rust('a')), () => []);
    expect(ohne[0]).toContain('Copyright (c) Autoren von a');
    const mpl = [rust('selectors', 'MPL-2.0'), rust('cssparser', 'MPL-2.0')];
    const geliehen = (ordner) => (ordner === 'cssparser' ? ['MPL'] : []);
    expect(zusammengestelltRust(bericht(...mpl), geliehen)).toHaveLength(1);
    expect(() => zusammengestelltRust(bericht(mpl[0]), geliehen)).toThrow('selectors: kein');
  });
});
