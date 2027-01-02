import {
  newCalculation,
  offerOf,
  sameFields,
  type Calculation,
  type ProjectDocument,
  type StoredRecord,
} from '@interior-studio/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createQueue } from '@/app/queue';
import { isConflict, registerFailure } from '@/modules/clients/places';
import type { LibraryPlace } from '@/modules/library/places';
import { useSingle } from '@/modules/library/use-single';

/** Eine Reihe für alle Ansichten, damit ein Angebot erst nach der letzten Änderung entsteht. */
export const calculationQueue = createQueue();

/** Kalkulation eines Projekts. Jede Änderung ist sofort zu sehen und wird dahinter gespeichert. */
export function useCalculation(place: LibraryPlace | undefined, document: ProjectDocument) {
  const { projectId } = document;
  const stored = useSingle(place, 'calculation', projectId);
  const costs = useSingle(place, 'costs');
  const [own, setOwn] = useState<Calculation>();
  const [error, setError] = useState<string>();
  const version = useRef(0);
  const saved = useRef<Calculation>(undefined);
  const pending = useRef(0);
  const { record } = stored;
  const empty = useMemo(() => newCalculation(projectId), [projectId]);
  useEffect(() => {
    if (pending.current > 0) return;
    version.current = record?.version ?? 0;
    saved.current = record?.fields;
  }, [record]);
  const calculation = own ?? record?.fields ?? empty;
  const latest = useRef(calculation);
  useEffect(() => {
    latest.current = calculation;
  });

  const change = (update: (before: Calculation) => Calculation) => {
    const next = update(latest.current);
    latest.current = next;
    setOwn(next);
    setError(undefined);
    pending.current += 1;
    void calculationQueue(async () => {
      try {
        if (sameFields(saved.current, next)) return;
        await place!.register.save('calculation', [
          { id: projectId, version: version.current, fields: next },
        ]);
        version.current += 1;
        saved.current = next;
      } catch (reason) {
        setError(
          isConflict(reason)
            ? 'Inzwischen hat jemand anderes diese Kalkulation geändert. Hier steht jetzt der neue Stand, die letzte Eingabe wurde nicht gespeichert.'
            : `Nicht gespeichert: ${registerFailure(reason)}`,
        );
        if (!isConflict(reason)) return;
        const fresh = (await place!.register
          .find('calculation', { project: projectId, limit: 1, offset: 0 })
          .catch(() => undefined)) as { records: StoredRecord<'calculation'>[] } | undefined;
        version.current = fresh?.records[0]?.version ?? 0;
        saved.current = fresh?.records[0]?.fields;
        latest.current = saved.current ?? empty;
        setOwn(latest.current);
      } finally {
        pending.current -= 1;
        // Danach gilt wieder, was gespeichert ist, auch aus anderen Fenstern.
        if (pending.current === 0 && sameFields(saved.current, latest.current)) {
          await stored.refresh();
          if (pending.current === 0) setOwn(undefined);
        }
      }
    });
  };
  const rules = costs.record?.fields;
  const offer = useMemo(
    () => offerOf(document, calculation, rules),
    [document, calculation, rules],
  );
  return {
    calculation,
    offer,
    rules,
    change,
    loaded: stored.loaded && (costs.loaded || costs.failure !== undefined),
    failure: stored.failure,
    error,
  };
}

/** Frisch gelesen, für ein neues Angebot. */
export async function readOffer(place: LibraryPlace, document: ProjectDocument) {
  const query = { limit: 1, offset: 0 };
  const [calculations, costs] = await Promise.all([
    place.register.find('calculation', { ...query, project: document.projectId }),
    place.register.find('costs', query),
  ]);
  const calculation = calculations.records[0]?.fields ?? newCalculation(document.projectId);
  return {
    offer: offerOf(document, calculation, costs.records[0]?.fields),
    tax: calculation.tax,
  };
}
