import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/index';

// Sollwerte aus dem Standard FIPS 180-4 (Beispiele „abc“ und leere Eingabe).
describe('sha256Hex', () => {
  it('liefert die veröffentlichten Sollwerte', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(await sha256Hex(new Uint8Array())).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('berücksichtigt bei einem Ausschnitt nur dessen Inhalt', async () => {
    const whole = new TextEncoder().encode('xabcx');
    expect(await sha256Hex(whole.subarray(1, 4))).toBe(
      await sha256Hex(new TextEncoder().encode('abc')),
    );
  });
});
