import { beforeAll, describe, expect, it } from 'vitest';
import { modelFailure } from '../src/modules/model/model-errors';
import { acceptOpened, openModelFiles } from '../src/modules/model/model-source';

beforeAll(() => {
  // Der Schreiber für GLB nutzt diese Browserfunktion, die Node nicht hat.
  class Reader {
    result: unknown;
    onloadend?: () => void;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((result) => {
        this.result = result;
        this.onloadend?.();
      });
    }
  }
  Object.assign(globalThis, { FileReader: Reader, self: globalThis });
});

const WEDGE = 'v 0 0 0\nv 1 0 0\nv 0 2 0\nv 0 0 0.5\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n';
const open = async (name: string, content: string) => openModelFiles([new File([content], name)]);

describe('Modell aus Dateien', () => {
  it('fragt bei OBJ nach Einheit und Lage und gibt danach ein GLB mit Maßen', async () => {
    const source = await open('Keil.alt.obj', WEDGE);
    if (!('opened' in source)) throw new Error('OBJ nennt keine Einheit.');
    expect(source.opened.name).toBe('Keil.alt.obj');
    const ready = await acceptOpened(source.opened, { unit: 10, up: 'z' });
    expect(ready.name).toBe('Keil.alt');
    expect(ready.size.map((value) => Math.round(value))).toEqual([10, 20, 5]);

    // Das Ergebnis ist ohne weitere Frage wieder lesbar.
    const again = await openModelFiles([new File([ready.content], 'Keil.glb')]);
    expect('ready' in again && again.ready.size.map((value) => Math.round(value))).toEqual([
      10, 20, 5,
    ]);
  });

  it('nennt die Gründe, wenn nichts Brauchbares dabei ist', async () => {
    const reason = (name: string, content: string) => open(name, content).catch(modelFailure);
    expect(await reason('Stuhl.skp', 'abc')).toContain('Darin ist kein Modell.');
    expect(await reason('Kaputt.glb', 'abc')).toBe('Das ist keine GLB-Datei.');
    expect(await reason('Leer.obj', '')).toBe('Das Modell enthält keine Körper.');
  });
});
