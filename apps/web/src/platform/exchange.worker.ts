import { ExchangeError, readDxf } from '@interior-studio/io';
import occtWasm from 'occt-wasm/dist/occt-wasm.wasm?url';
import ifcWasm from 'web-ifc/web-ifc.wasm?url';

/** Liest fremde Dateien abseits der Oberfläche. Die großen Leser lädt erst der erste Gebrauch. */
export interface ExchangeJob {
  kind: 'dxf' | 'ifc' | 'step';
  file: Blob;
}
export type ExchangeAnswer<T> = { result: T } | { code: ExchangeError['code'] };

async function read({ kind, file }: ExchangeJob): Promise<unknown> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  switch (kind) {
    case 'dxf':
      return readDxf(bytes);
    case 'ifc': {
      const { readIfc } = await import('@interior-studio/io/ifc-read');
      return readIfc(bytes, new URL(ifcWasm, self.location.origin).href);
    }
    case 'step': {
      const { readStep } = await import('@interior-studio/io/step-read');
      return readStep(bytes, { wasm: new URL(occtWasm, self.location.origin).href });
    }
  }
}

self.onmessage = async ({ data }: MessageEvent<ExchangeJob>) => {
  try {
    self.postMessage({ result: await read(data) });
  } catch (error) {
    console.error(error);
    self.postMessage({ code: error instanceof ExchangeError ? error.code : 'damaged' });
  }
};
