/**
 * Fehlertexte für das Protokoll. Datenbankfehler tragen die Werte der Abfrage im Text, also auch
 * Adressen und Schlüssel. Deshalb zählt bei ihnen nur die Ursache.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'Unbekannter Fehler';
  return error.cause instanceof Error
    ? describeError(error.cause)
    : `${error.name}: ${error.message}`;
}

export const logError = (context: string, error: unknown): void =>
  console.error(`${context}: ${describeError(error)}`);
