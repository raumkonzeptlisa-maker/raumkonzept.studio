export type Queue = <T>(action: () => Promise<T>) => Promise<T>;

/**
 * Führt Aktionen streng nacheinander aus. Ohne diese Reihe könnte eine langsame ältere Antwort
 * eine neuere überschreiben oder der Server zwei schnelle Änderungen vertauscht ausführen.
 */
export function createQueue(): Queue {
  let last: Promise<unknown> = Promise.resolve();
  return (action) => {
    const result = last.then(action);
    last = result.catch(() => undefined);
    return result;
  };
}
