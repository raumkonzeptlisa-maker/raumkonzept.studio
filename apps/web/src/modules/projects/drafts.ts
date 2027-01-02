import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Nach dieser Tipppause wird eine gültige Eingabe übernommen und damit gespeichert. */
const PAUSE = 800;

interface OpenDraft {
  commit: () => string | undefined;
  discard: () => void;
  /** Wahr vom ersten Zeichen bis zur Übernahme, auch wenn der Cursor danach im Feld bleibt. */
  pending: () => boolean;
}
const openDrafts = new Set<OpenDraft>();

/** Übernimmt alle begonnenen Eingaben, etwa vor dem Export oder beim Verlassen der Seite. */
export function commitDrafts(): void {
  for (const draft of openDrafts) draft.commit();
}

/** Wahr, solange irgendwo eine Eingabe begonnen und noch nicht übernommen ist. */
export const hasDrafts = (): boolean => [...openDrafts].some((draft) => draft.pending());

/**
 * Nach einem neuen Stand von außen: Was schon übernommen ist, zeigt wieder den gespeicherten Wert.
 * Sonst schriebe das Verlassen des Felds den alten Text über den neuen Stand.
 */
export function releaseDrafts(): void {
  for (const draft of openDrafts) if (!draft.pending()) draft.discard();
}

/** Felder zeigen danach wieder den gespeicherten Wert. */
export function discardDrafts(): void {
  for (const draft of openDrafts) draft.discard();
}

/**
 * Eingabefeld mit Zwischenstand. Übernommen wird nach einer Tipppause, mit der Eingabetaste und
 * beim Verlassen des Felds. So entsteht ein Schritt im Verlauf je Eingabe, nicht je Buchstabe.
 */
export function useDraft(value: string, commit: (text: string) => string | undefined) {
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();

  const pending = useRef(false);
  const latest = useRef({ text, commit });
  useLayoutEffect(() => {
    latest.current = { text, commit };
  });

  const [draft] = useState<OpenDraft>(() => ({
    commit: () => {
      const { text, commit } = latest.current;
      if (text === undefined) return undefined;
      const problem = commit(text);
      pending.current = false;
      setError(problem);
      return problem;
    },
    discard: () => {
      pending.current = false;
      latest.current.text = undefined;
      setText(undefined);
      setError(undefined);
    },
    pending: () => pending.current,
  }));

  useEffect(() => {
    if (text === undefined) return undefined;
    openDrafts.add(draft);
    const timer = setTimeout(draft.commit, PAUSE);
    return () => {
      clearTimeout(timer);
      openDrafts.delete(draft);
    };
  }, [text, draft]);

  // Wird das Panel geschlossen, darf eine begonnene Eingabe nicht verloren gehen.
  useEffect(() => () => void draft.commit(), [draft]);

  const finish = () => {
    if (draft.commit() === undefined) draft.discard();
  };
  return {
    error,
    input: {
      value: text ?? value,
      onChange: (event: { target: { value: string } }) => {
        pending.current = true;
        setText(event.target.value);
      },
      onBlur: finish,
      onKeyDown: (event: { key: string; currentTarget: Element }) => {
        if (event.key === 'Escape') draft.discard();
        if (event.key === 'Enter' && event.currentTarget.tagName === 'INPUT') finish();
      },
    },
  };
}
