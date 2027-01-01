import { describe, expect, it } from 'vitest';
import { metersToMm, mmToMeters } from '../src/index';

describe('Längen', () => {
  it('rechnet Millimeter in Meter um und zurück', () => {
    expect(mmToMeters(4200)).toBe(4.2);
    expect(metersToMm(3.6)).toBe(3600);
    expect(mmToMeters(-250)).toBe(-0.25);
  });

  it('bleibt beim Hin- und Rückweg unter einem Millionstel Millimeter genau', () => {
    for (const mm of [0, 0.1, 19, 2895, 10_000.1, 10_000_000.1]) {
      expect(Math.abs(metersToMm(mmToMeters(mm)) - mm)).toBeLessThan(1e-6);
    }
  });

  it('weist ungültige Zahlen ab, statt sie weiterzugeben', () => {
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(() => mmToMeters(value)).toThrow(RangeError);
      expect(() => metersToMm(value)).toThrow(RangeError);
    }
  });
});
