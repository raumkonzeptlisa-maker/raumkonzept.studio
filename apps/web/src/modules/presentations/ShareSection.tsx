import {
  shareLinkSchema,
  sharesSchema,
  type Decision,
  type ShareSummary,
} from '@interior-studio/contracts';
import { CopyIcon, LinkIcon } from 'lucide-react';
import { useCallback, useState } from 'react';
import { api } from '@/app/api';
import { formatDateTime } from '@/app/format';
import { useLoaded } from '@/app/use-loaded';
import { RunNotice } from '@/modules/costs/RunNotice';
import { useRun } from '@/modules/costs/use-run';
import { useProjectPlace } from '@/modules/library/project-library';
import { findAll } from '@/modules/library/registers';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import type { BuiltShow } from './build-show';

export const DECISION_LABELS: Record<Decision, string> = {
  approved: 'Freigegeben',
  changes: 'Änderungswunsch',
};
const PERIODS = [7, 14, 30, 90];

/** Links für Auftraggeber. Sie gibt es nur für Projekte im Studio, denn dort liegt der Server. */
export function ShareSection({ build }: { build: () => Promise<BuiltShow> }) {
  const { document, studio } = useOpenProject();
  const place = useProjectPlace();
  const { projectId } = document;
  const orgId = studio && place?.orgId;
  const load = useCallback(async () => {
    const path = `orgs/${orgId}/projects/${projectId}/shares`;
    const [{ shares }, quotes] = await Promise.all([
      api.get(path, sharesSchema),
      findAll(place!.register, 'quote', { project: projectId }),
    ]);
    return { shares, quotes: quotes.filter(({ fields }) => fields.status === 'sent') };
  }, [orgId, place, projectId]);
  const { data, failure, refresh } = useLoaded(
    orgId && `${orgId} ${projectId}`,
    orgId ? load : undefined,
  );
  const { busy, notice, run, setNotice } = useRun(refresh);
  const [quoteId, setQuoteId] = useState('');
  const [days, setDays] = useState(30);
  const [link, setLink] = useState<string>();

  const heading = <h2 className="font-medium">Link für den Auftraggeber</h2>;
  if (!orgId || !place)
    return (
      <section aria-label="Link" className="grid gap-1 border-t pt-4">
        {heading}
        <p className="text-muted-foreground">
          Einen Link gibt es, sobald das Projekt in einem Studio liegt.
        </p>
      </section>
    );
  if (!data)
    return (
      <section aria-label="Link" className="grid gap-1 border-t pt-4">
        {heading}
        {failure !== undefined && <p role="alert">{failure}</p>}
      </section>
    );
  const canEdit = studio.canEdit;
  const create = () =>
    run(async () => {
      setLink(undefined);
      const { show, images, missing } = await build();
      if (show.pages.length === 0 && quoteId === '')
        throw new Error('Für einen Link braucht es mindestens eine Seite oder ein Angebot.');
      if (missing.length > 0)
        throw new Error(`Hier fehlt das Bild: ${missing.join(', ')}. Es entstand kein Link.`);
      for (const { content } of images.values()) await place.register.upload(content);
      const body = { show, days, ...(quoteId && { quoteId }) };
      const path = `orgs/${orgId}/projects/${projectId}/shares`;
      setLink((await api.ask(path, body, shareLinkSchema)).link);
    });
  const renew = (id: string) =>
    run(async () => {
      setLink(undefined);
      const path = `orgs/${orgId}/shares/${id}/link`;
      setLink((await api.ask(path, { days }, shareLinkSchema)).link);
    });

  return (
    <section aria-label="Link" className="grid gap-3 border-t pt-4">
      {heading}
      <p className="text-muted-foreground">
        Wer den Link hat, sieht diese Präsentation im jetzigen Stand und kann Seiten freigeben.
        Einkaufspreise, Kosten und Margen sind dort nicht enthalten. Spätere Änderungen am Projekt
        erscheinen nicht.
      </p>
      <RunNotice notice={notice} />
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            size="sm"
            aria-label="Angebot mitschicken"
            value={quoteId}
            onChange={(event) => setQuoteId(event.target.value)}
          >
            <NativeSelectOption value="">Ohne Angebot</NativeSelectOption>
            {data.quotes.map(({ id, fields }) => (
              <NativeSelectOption key={id} value={id}>
                Mit Angebot {fields.number}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            size="sm"
            aria-label="Gültigkeit des Links"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            {PERIODS.map((period) => (
              <NativeSelectOption key={period} value={period}>
                {period} Tage gültig
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button size="sm" disabled={busy} onClick={() => void create()}>
            <LinkIcon /> Link erstellen
          </Button>
        </div>
      )}
      {link !== undefined && (
        <div role="status" className="grid gap-2 rounded-md border p-3">
          <p>
            Dieser Link erscheint nur jetzt. Die App verschickt ihn nicht, bitte selbst weitergeben.
          </p>
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label="Link"
              value={link}
              data-testid="share-link"
              onFocus={(event) => event.target.select()}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(link).then(
                  () => setNotice({ error: false, text: 'Link kopiert.' }),
                  () =>
                    setNotice({
                      error: true,
                      text: 'Kopieren ging nicht. Bitte den Link markieren.',
                    }),
                )
              }
            >
              <CopyIcon /> Kopieren
            </Button>
          </div>
        </div>
      )}
      <ul className="grid gap-3">
        {data.shares.map((share) => (
          <ShareItem
            key={share.id}
            share={share}
            canEdit={canEdit}
            busy={busy}
            onRenew={() => void renew(share.id)}
            onRevoke={() => void run(() => api.remove(`orgs/${orgId}/shares/${share.id}`))}
          />
        ))}
      </ul>
    </section>
  );
}

interface ItemProps {
  share: ShareSummary;
  canEdit: boolean;
  busy: boolean;
  onRenew: () => void;
  onRevoke: () => void;
}
function ShareItem({ share, canEdit, busy, onRenew, onRevoke }: ItemProps) {
  const { title, pages, quote, answers, createdAt, expiresAt, revoked } = share;
  const expired = new Date(expiresAt) <= new Date();
  const subjectOf = (subject: string) => {
    if (subject === 'quote') return `Angebot ${quote?.number ?? ''}`;
    const at = pages.findIndex(({ id }) => id === subject);
    return pages[at]?.title || `Seite ${at + 1}`;
  };
  return (
    <li className="grid gap-2 rounded-md border p-3" data-testid="share">
      <p>
        <span className="font-medium wrap-anywhere">{title}</span>
        {quote && `, mit Angebot ${quote.number}`}
        <span className="block text-xs text-muted-foreground">
          Erstellt {formatDateTime(createdAt)}.{' '}
          {revoked
            ? 'Zurückgezogen.'
            : expired
              ? 'Abgelaufen.'
              : `Gültig bis ${formatDateTime(expiresAt)}.`}
        </span>
      </p>
      {answers.length === 0 ? (
        <p className="text-muted-foreground">Noch keine Antwort.</p>
      ) : (
        <ul className="grid gap-1">
          {answers.map((answer) => (
            <li key={answer.id} className="wrap-anywhere">
              <span className={answer.decision === 'changes' ? 'text-warning' : undefined}>
                {DECISION_LABELS[answer.decision]}
              </span>
              : {subjectOf(answer.subject)}, {answer.name}, {formatDateTime(answer.createdAt)}
              {answer.comment !== '' && (
                <span className="block whitespace-pre-line text-muted-foreground">
                  {answer.comment}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {quote && answers.some((a) => a.subject === 'quote' && a.decision === 'approved') && (
        <p className="text-muted-foreground">
          Angenommen wird ein Angebot im Panel „Angebote“. Erst damit zählt es als Erlös.
        </p>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            title="Der bisherige Link gilt dann nicht mehr. Die Antworten bleiben."
            onClick={onRenew}
          >
            Neuer Link
          </Button>
          {!revoked && !expired && (
            <Button size="xs" variant="outline" disabled={busy} onClick={onRevoke}>
              Zurückziehen
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
