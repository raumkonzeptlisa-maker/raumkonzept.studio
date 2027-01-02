/** Node kennt keinen FileReader, der Schreiber für GLB braucht ihn. */
export function addFileReader(): void {
  // Three.js schreibt über diese Browserfunktion, die Node nicht hat.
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
}
