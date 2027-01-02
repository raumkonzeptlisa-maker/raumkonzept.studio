import {
  formatMoney,
  newId,
  nextQuoteNumber,
  nextQuoteVersion,
  quoteFrom,
  recordSchemas,
  type Quote,
  type QuoteStatus,
  type StoredRecord,
} from '@interior-studio/core';
import { quoteSheets, safeFileName, writePdf } from '@interior-studio/io';
import { ChevronLeftIcon, FileDownIcon, PlusIcon } from 'lucide-react';
import { useCallback, useState, type FormEvent } from 'react';
import { libraryHref } from '@/app/route';
import { messageOf } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';
import { registerFailure } from '@/modules/clients/places';
import { findAll } from '@/modules/library/registers';
import type { LibraryPlace } from '@/modules/library/places';
import { useProjectPlace } from '@/modules/library/project-library';
import { localDay } from '@/modules/planning/agenda';
import { commitDrafts } from '@/modules/projects/drafts';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { Textarea } from '@/ui/textarea';
import { day, describeProblem, QUOTE_STATUS_LABELS } from './cost-labels';
import { calculationQueue, readOffer } from './use-calculation';

/** `left`: liegt nur auf diesem Gerät, obwohl das Projekt im Studio ist. */
type QuoteRecord = StoredRecord<'quote'> & { left?: boolean };

export function QuotesPanel() {
  const { document, session, studio, store } = useOpenProject();
  const place = useProjectPlace();
  const { projectId } = document;
  const load = useCallback(async (): Promise<QuoteRecord[]> => {
    const quotes = await findAll(place!.register, 'quote', { project: projectId });
    const known = new Set(quotes.map(({ id }) => id));
    // Was nicht ins Studio konnte, weil dort schon ein anderes Angebot dieselbe Nummer trägt.
    const left = place!.orgId
      ? (await findAll(store.records, 'quote', { project: projectId })).filter(
          ({ id }) => !known.has(id),
        )
      : [];
    return [...quotes, ...left.map((quote) => ({ ...quote, left: true }))].sort((a, b) =>
      b.fields.number.localeCompare(a.fields.number, 'de', { numeric: true }),
    );
  }, [place, projectId, store]);
  const {
    data: quotes,
    failure,
    refresh,
  } = useLoaded(place && `${place.id} ${projectId}`, place && load);
  const [open, setOpen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string; sender?: true }>();

  if (!place || !quotes) {
    if (place && failure === undefined) return null;
    return (
      <p className="p-4 text-muted-foreground">
        {failure !== undefined && `${failure} `}
        {studio && 'Die Angebote dieses Projekts liegen im Studio und brauchen eine Verbindung.'}
      </p>
    );
  }
  const { register } = place;
  const canEdit = place.can('quote', 'edit') && session.editable;
  const canCreate = canEdit && place.can('calculation', 'read');
  const run = async (action: () => Promise<void | string>) => {
    setBusy(true);
    setNotice(undefined);
    try {
      const text = await action();
      if (text) setNotice({ error: false, text });
    } catch (error) {
      setNotice({
        error: true,
        text: registerFailure(error),
        ...(error instanceof SenderMissing && { sender: true }),
      });
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  /** Rechnet mit dem letzten Stand von Projekt, Kalkulation und Absender. */
  const calculate = async (number: string, recipient: string): Promise<Quote> => {
    commitDrafts();
    await calculationQueue(async () => undefined);
    const now = session.getState().history.document;
    const { offer, tax } = await readOffer(place, now);
    const faulty = offer.lines.filter((line) => !line.omitted && line.problem);
    if (faulty.length > 0)
      throw new Error(
        `Noch kein Angebot möglich. ${faulty[0]!.text}: ${describeProblem(faulty[0]!)}${faulty.length > 1 ? ` Dazu kommen ${faulty.length - 1} weitere Zeilen.` : ''}`,
      );
    if (!offer.complete)
      throw new Error('In der Kalkulation steht noch nichts, was sich anbieten lässt.');
    const sender = (await register.find('sender', { limit: 1, offset: 0 })).records[0]?.fields;
    if (!sender) throw new SenderMissing();
    const { number: projectNumber, title } = projectOf(now);
    return quoteFrom(offer, {
      projectId,
      number,
      date: localDay(new Date()),
      recipient,
      sender,
      project: `${projectNumber} ${title}`.slice(0, 300),
      tax,
    });
  };
  const create = (from?: QuoteRecord) =>
    run(async () => {
      const numbers = (await findAll(register, 'quote')).map(({ fields }) => fields.number);
      const number = from
        ? nextQuoteVersion(from.fields.number, numbers)
        : nextQuoteNumber(numbers, new Date().getFullYear());
      const { clientId } = projectOf(document);
      const client = clientId === undefined ? undefined : document.entities.clients[clientId];
      const address = client?.address;
      const fields = await calculate(
        number,
        from?.fields.recipient ??
          [
            client?.company,
            client?.name,
            address?.street,
            [address?.zip, address?.city].filter(Boolean).join(' '),
            address?.country,
          ]
            .filter(Boolean)
            .join('\n'),
      );
      const id = newId();
      await register.save('quote', [
        {
          id,
          version: 0,
          fields: from ? { ...fields, intro: from.fields.intro, terms: from.fields.terms } : fields,
        },
      ]);
      setOpen(id);
    });

  const selected = quotes.find(({ id }) => id === open);
  return (
    <div className="grid content-start gap-3 p-4">
      {notice && (
        <p
          role={notice.error ? 'alert' : 'status'}
          className={notice.error ? 'text-destructive' : ''}
        >
          {notice.text}{' '}
          {notice.sender && (
            <a href={libraryHref(place.id, 'absender')} className="underline">
              Absender anlegen
            </a>
          )}
        </p>
      )}
      {selected ? (
        <QuoteDetail
          key={`${selected.id} ${selected.version}`}
          record={selected}
          place={place}
          quotes={quotes}
          canEdit={canEdit && !selected.left}
          canCreate={canCreate}
          busy={busy}
          run={run}
          calculate={calculate}
          onNewVersion={() => void create(selected)}
          onClose={() => setOpen(undefined)}
        />
      ) : (
        <>
          {quotes.length === 0 && <p className="text-muted-foreground">Noch keine Angebote.</p>}
          <ul className="grid gap-1">
            {quotes.map(({ id, fields, left }) => (
              <li key={id}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto w-full justify-between py-1.5"
                  onClick={() => setOpen(id)}
                >
                  <span className="text-left">
                    {fields.number}
                    <span className="block text-xs text-muted-foreground">
                      {day(fields.date)}, {QUOTE_STATUS_LABELS[fields.status]}
                      {left && ', nur auf diesem Gerät'}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatMoney(fields.gross)}</span>
                </Button>
              </li>
            ))}
          </ul>
          {canCreate && (
            <Button
              size="sm"
              variant="outline"
              className="justify-self-start"
              disabled={busy}
              onClick={() => void create()}
            >
              <PlusIcon /> Angebot aus der Kalkulation
            </Button>
          )}
          {canEdit && !canCreate && (
            <p className="text-muted-foreground">
              Neue Angebote entstehen aus der Kalkulation. Dafür braucht es das Recht auf
              Einkaufspreise.
            </p>
          )}
        </>
      )}
    </div>
  );
}

class SenderMissing extends Error {
  constructor() {
    super('Für Angebote fehlt noch der Absender.');
  }
}

interface DetailProps {
  record: QuoteRecord;
  place: LibraryPlace;
  quotes: QuoteRecord[];
  canEdit: boolean;
  canCreate: boolean;
  busy: boolean;
  run: (action: () => Promise<void | string>) => Promise<void>;
  calculate: (number: string, recipient: string) => Promise<Quote>;
  onNewVersion: () => void;
  onClose: () => void;
}

function QuoteDetail(props: DetailProps) {
  const { record, place, quotes, canEdit, canCreate, busy, run, calculate } = props;
  const { fields, id, version } = record;
  const [draft, setDraft] = useState(fields);
  const [error, setError] = useState<string>();
  const [asking, setAsking] = useState<'send' | 'delete'>();
  const isDraft = fields.status === 'draft';
  const editable = isDraft && canEdit;
  const dirty = draft !== fields;
  const { register } = place;

  const checked = (): Quote | undefined => {
    const result = recordSchemas.quote.safeParse(draft);
    const problem = !result.success
      ? 'Bitte Datum und Texte prüfen.'
      : result.data.validUntil < result.data.date
        ? 'Die Gültigkeit endet vor dem Datum des Angebots.'
        : undefined;
    setError(problem);
    return problem === undefined ? result.data : undefined;
  };
  const save = (event?: FormEvent) => {
    event?.preventDefault();
    const next = checked();
    if (next)
      void run(async () => {
        await register.save('quote', [{ id, version, fields: next }]);
        return 'Gespeichert.';
      });
  };
  const setStatus = (status: QuoteStatus) => {
    const next = checked();
    if (!next) return;
    if (status === 'sent' && next.recipient === '')
      return setError('Vor dem Verschicken braucht das Angebot einen Empfänger.');
    void run(async () => {
      const base = /^(AN-\d+-\d+)/.exec(next.number)?.[1];
      // Mit der neuen Fassung gilt die alte nicht mehr. Beides gelingt zusammen oder gar nicht.
      const replaced =
        status === 'sent'
          ? quotes.filter(
              (other) =>
                other.id !== id &&
                other.fields.status === 'sent' &&
                base !== undefined &&
                /^(AN-\d+-\d+)/.exec(other.fields.number)?.[1] === base,
            )
          : [];
      await register.save('quote', [
        { id, version, fields: { ...next, status } },
        ...replaced.map((other) => ({
          id: other.id,
          version: other.version,
          fields: { ...other.fields, status: 'replaced' as const },
        })),
      ]);
    });
  };
  const savePdf = async () => {
    const next = checked();
    if (!next) return;
    try {
      const title = `Angebot ${next.number}${isDraft ? ' Entwurf' : ''}`;
      const { bytes, replaced } = writePdf(quoteSheets(next), { title, at: new Date() });
      const file = new Blob([bytes], { type: 'application/pdf' });
      await saveFile(safeFileName(title, '.pdf'), file);
      if (replaced.length > 0)
        setError(
          `Diese Zeichen kennt das PDF nicht und zeigt sie vereinfacht: ${replaced.join(' ')}`,
        );
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const date = (key: 'date' | 'validUntil', label: string) => (
    <Field label={label}>
      {(control) => (
        <Input
          type="date"
          value={draft[key]}
          disabled={!editable}
          onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
          {...control}
        />
      )}
    </Field>
  );
  const long = (key: 'recipient' | 'intro' | 'terms', label: string, maxLength: number) => (
    <Field label={label}>
      {(control) => (
        <Textarea
          value={draft[key]}
          maxLength={maxLength}
          readOnly={!editable}
          onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
          {...control}
        />
      )}
    </Field>
  );

  return (
    <form noValidate className="grid gap-3" onSubmit={save} data-testid="quote">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="justify-self-start"
        onClick={props.onClose}
      >
        <ChevronLeftIcon /> Alle Angebote
      </Button>
      <h3 className="text-base font-semibold">
        {fields.number}{' '}
        <span className="font-normal text-muted-foreground">
          {QUOTE_STATUS_LABELS[fields.status]}
        </span>
      </h3>
      {record.left && (
        <p className="text-warning">
          Dieses Angebot liegt nur auf diesem Gerät: Im Studio trägt schon ein anderes die Nummer{' '}
          {fields.number}.
        </p>
      )}
      {!isDraft && (
        <p className="text-muted-foreground">
          Seit dem Verschicken unveränderlich. Änderungen kommen in eine neue Fassung.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {date('date', 'Datum')}
        {date('validUntil', 'Gültig bis')}
      </div>
      {long('recipient', 'Empfänger', 1000)}
      {long('intro', 'Einleitung', 2000)}
      <table className="w-full text-left">
        <tbody className="divide-y">
          {fields.lines.map((line, index) => (
            <tr key={index} className="align-top">
              <td className="py-1 pr-2 wrap-anywhere">{line.text}</td>
              <td className="py-1 text-right whitespace-nowrap tabular-nums">
                {formatMoney(line.net)}
              </td>
            </tr>
          ))}
          <tr>
            <td className="py-1">Umsatzsteuer {fields.tax.toLocaleString('de-DE')} %</td>
            <td className="text-right tabular-nums">{formatMoney(fields.taxAmount)}</td>
          </tr>
          <tr className="font-semibold">
            <td className="py-1">Gesamt</td>
            <td className="text-right tabular-nums">{formatMoney(fields.gross)}</td>
          </tr>
        </tbody>
      </table>
      {long('terms', 'Bedingungen', 5000)}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button type="submit" size="sm" disabled={busy || !dirty}>
            Speichern
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={() => void savePdf()}>
          <FileDownIcon /> PDF speichern
        </Button>
        {editable && canCreate && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            title="Übernimmt den letzten Stand der Kalkulation. Datum und Texte bleiben."
            onClick={() =>
              void run(async () => {
                const next = await calculate(draft.number, draft.recipient);
                const { date, validUntil, intro, terms } = draft;
                await register.save('quote', [
                  { id, version, fields: { ...next, date, validUntil, intro, terms } },
                ]);
                return 'Neu berechnet.';
              })
            }
          >
            Neu berechnen
          </Button>
        )}
        {editable && asking === undefined && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setAsking('send')}
            >
              Als verschickt festhalten
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setAsking('delete')}
            >
              Entwurf löschen
            </Button>
          </>
        )}
        {canEdit && fields.status === 'sent' && (
          <>
            {(['accepted', 'rejected'] as const).map((status) => (
              <Button
                key={status}
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setStatus(status)}
              >
                {QUOTE_STATUS_LABELS[status]}
              </Button>
            ))}
          </>
        )}
        {canCreate && !isDraft && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={props.onNewVersion}
          >
            Neue Fassung
          </Button>
        )}
      </div>
      {asking && (
        <div role="group" aria-label="Rückfrage" className="grid gap-2 rounded-md border p-3">
          <p>
            {asking === 'send'
              ? 'Danach ändert sich dieses Angebot nicht mehr. Die App verschickt nichts selbst: Das PDF geht auf dem gewohnten Weg hinaus.'
              : 'Der Entwurf verschwindet endgültig. Seine Nummer wird wieder frei.'}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => {
                setAsking(undefined);
                if (asking === 'send') setStatus('sent');
                else
                  void run(async () => {
                    await register.remove('quote', id, version);
                    props.onClose();
                  });
              }}
            >
              {asking === 'send' ? 'Festhalten' : 'Löschen'}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAsking(undefined)}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
