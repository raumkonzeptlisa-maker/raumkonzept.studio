import { assistantStateSchema, type AssistantState } from '@interior-studio/contracts';
import { useCallback, useState } from 'react';
import { api } from '@/app/api';
import { useLoaded } from '@/app/use-loaded';
import { RunNotice } from '@/modules/costs/RunNotice';
import { useRun } from '@/modules/costs/use-run';
import { DecimalField } from '@/modules/library/DecimalField';
import { Button } from '@/ui/button';
import { assistantPath, dollars } from './use-assistant';

/** Zustimmung und Monatslimit. Ohne eingerichteten Anbieter erscheint der Abschnitt nicht. */
export function AssistantSection({ orgId }: { orgId: string }) {
  const load = useCallback(() => api.get(assistantPath(orgId), assistantStateSchema), [orgId]);
  const { data, refresh } = useLoaded(orgId, load);
  if (!data?.provider) return null;
  return (
    <section className="grid gap-4" aria-labelledby="assistant">
      <h2 id="assistant" className="text-base font-semibold">
        KI-Assistent
      </h2>
      <Settings
        key={`${data.enabled} ${data.limitCents}`}
        orgId={orgId}
        state={data}
        provider={data.provider}
        refresh={refresh}
      />
    </section>
  );
}

interface Props {
  orgId: string;
  state: AssistantState;
  provider: NonNullable<AssistantState['provider']>;
  refresh: () => Promise<unknown>;
}
function Settings({ orgId, state, provider, refresh }: Props) {
  const { busy, notice, run } = useRun(refresh);
  const [limit, setLimit] = useState<number | null>(state.enabled ? state.limitCents / 100 : 20);
  const [agreed, setAgreed] = useState(state.enabled);
  const valid = limit !== null && !Number.isNaN(limit);
  const save = (body: object) => void run(() => api.put(assistantPath(orgId), body));
  return (
    <div className="grid max-w-prose gap-4">
      <p>
        Der Assistent schlägt Einrichtung, Artikel und Farben vor. Er rechnet nicht hier, sondern
        bei {provider.name} (Modell {provider.model}). Jede Frage kostet Geld.
      </p>
      <p>
        Hinaus gehen nur die Angaben, die vor jeder Frage genannt werden. Kundendaten,
        Einkaufspreise und Dateien sind nie von selbst dabei. Ohne diesen Schalter geht nichts
        hinaus.
      </p>
      {state.enabled && (
        <p role="status">
          Eingeschaltet. Diesen Monat ausgegeben: {dollars(state.spentCents)} von{' '}
          {dollars(state.limitCents)}.
        </p>
      )}
      <div className="max-w-sm">
        <DecimalField
          label="Höchstens je Monat in US-Dollar"
          value={limit}
          onChange={setLimit}
          min={0.01}
          max={10_000}
          required
          money
        />
      </div>
      {!state.enabled && (
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-primary"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          Das Studio hat mit {provider.name} einen Vertrag über die Verarbeitung von Daten und
          stimmt dem Senden zu.
        </label>
      )}
      <RunNotice notice={notice} />
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={busy || !valid || !agreed}
          onClick={() =>
            valid &&
            save({ enabled: true, limitCents: Math.round(limit * 100), provider: provider.name })
          }
        >
          {state.enabled ? 'Limit speichern' : 'Assistent einschalten'}
        </Button>
        {state.enabled && (
          <Button variant="outline" disabled={busy} onClick={() => save({ enabled: false })}>
            Ausschalten
          </Button>
        )}
      </div>
    </div>
  );
}
