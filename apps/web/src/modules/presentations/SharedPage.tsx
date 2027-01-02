import { sharedSchema, type Decision, type Shared } from '@interior-studio/contracts';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '@/app/api';
import { formatDateTime } from '@/app/format';
import { messageOf } from '@/app/texts';
import { localDay } from '@/modules/planning/agenda';
import { downloadShared } from '@/platform/server';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { Textarea } from '@/ui/textarea';
import { DECISION_LABELS } from './ShareSection';
import { ShowPageView, ShowQuote, ShowSender } from './ShowView';

/** Was Auftraggeber über den Link sehen. Ohne Konto und ohne Zugriff auf irgendetwas anderes. */
export function SharedPage({ token }: { token: string }) {
  const [shared, setShared] = useState<Shared>();
  const [failure, setFailure] = useState<string>();
  const [urls, setUrls] = useState<ReadonlyMap<string, string | null>>(new Map());
  /** Einmal eingetragen, gilt der Name für alle Seiten. */
  const [name, setName] = useState('');

  const refresh = useCallback(
    () =>
      api
        .ask('shared/open', { token }, sharedSchema)
        .then(setShared, (error: unknown) => setFailure(messageOf(error))),
    [token],
  );
  useEffect(() => void refresh(), [refresh]);
  const title = shared?.show.title;
  useEffect(() => {
    document.title = title ?? 'Präsentation';
  }, [title]);
  const pages = shared?.show.pages;
  const hashes = [...new Set(pages?.flatMap(({ image }) => image?.sha256 ?? []))].join(' ');
  useEffect(() => {
    let wanted = true;
    const created: string[] = [];
    void (async () => {
      for (const sha256 of hashes.split(' ').filter(Boolean)) {
        const content = await downloadShared(token, sha256).catch(() => undefined);
        if (!wanted) return;
        const url = content ? URL.createObjectURL(content) : null;
        if (url) created.push(url);
        setUrls((before) => new Map(before).set(sha256, url));
      }
    })();
    return () => {
      wanted = false;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [hashes, token]);

  if (failure !== undefined && !shared)
    return (
      <main className="grid h-full place-content-center gap-2 p-6 text-center">
        <h1 className="text-xl font-semibold">Präsentation</h1>
        <p role="alert">{failure}</p>
      </main>
    );
  if (!shared) return null;
  const { show, quote, answers } = shared;
  const answerFor = (subject: string, label: string, late = false) => (
    <AnswerForm
      subject={subject}
      label={label}
      late={late}
      token={token}
      name={name}
      onName={setName}
      answers={answers.filter((answer) => answer.subject === subject)}
      onDone={refresh}
    />
  );
  return (
    <div className="h-full overflow-auto">
      <main className="mx-auto grid max-w-4xl gap-12 px-5 py-10">
        <header className="grid gap-3">
          <h1 className="text-3xl font-semibold wrap-anywhere">{show.title}</h1>
          {show.intro !== '' && (
            <p className="max-w-prose whitespace-pre-line wrap-anywhere">{show.intro}</p>
          )}
        </header>
        {show.pages.map((page, index) => (
          <ShowPageView key={page.id} page={page} urlOf={(sha256) => urls.get(sha256)}>
            {page.approval && answerFor(page.id, page.title || `Seite ${index + 1}`)}
          </ShowPageView>
        ))}
        {quote && (
          <ShowQuote quote={quote}>
            {answerFor('quote', `Angebot ${quote.number}`, quote.validUntil < localDay(new Date()))}
          </ShowQuote>
        )}
        <footer className="grid gap-1 border-t pt-4">
          <ShowSender sender={show.sender} />
          <p className="text-sm text-muted-foreground">
            Dieser Link gilt bis {formatDateTime(shared.expiresAt)}. Antworten sehen das Studio und
            alle, die diesen Link haben.
          </p>
        </footer>
      </main>
    </div>
  );
}

interface AnswerProps {
  subject: string;
  label: string;
  /** Das Angebot gilt nicht mehr. */
  late: boolean;
  token: string;
  name: string;
  onName: (name: string) => void;
  answers: Shared['answers'];
  onDone: () => Promise<unknown>;
}
function AnswerForm(props: AnswerProps) {
  const { subject, label, late, token, name, onName, answers, onDone } = props;
  const [decision, setDecision] = useState<Decision>();
  const [comment, setComment] = useState('');
  /** Nach einer Freigabe bleibt nur noch der Änderungswunsch. Es zählt die letzte Antwort. */
  const approved = answers.at(-1)?.decision === 'approved';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return setError('Bitte den Namen eintragen.');
    if (decision === 'changes' && comment.trim() === '')
      return setError('Bitte schreiben, was sich ändern soll.');
    setBusy(true);
    setError(undefined);
    try {
      await api.post('shared/answer', { token, subject, decision, name, comment });
      setDecision(undefined);
      setComment('');
      await onDone();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return (
    <section aria-label={`Antwort: ${label}`} className="grid gap-3 rounded-md border p-4">
      {answers.length > 0 && (
        <ul className="grid gap-1">
          {answers.map((answer) => (
            <li key={answer.id} className="wrap-anywhere">
              {DECISION_LABELS[answer.decision]} von {answer.name},{' '}
              {formatDateTime(answer.createdAt)}
              {answer.comment !== '' && (
                <span className="block whitespace-pre-line text-muted-foreground">
                  {answer.comment}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {late && <p className="text-warning">Die Gültigkeit dieses Angebots ist abgelaufen.</p>}
      {decision === undefined ? (
        <div className="flex flex-wrap gap-2">
          {!late && !approved && <Button onClick={() => setDecision('approved')}>Freigeben</Button>}
          <Button variant="outline" onClick={() => setDecision('changes')}>
            Änderung wünschen
          </Button>
        </div>
      ) : (
        <form noValidate className="grid gap-3" onSubmit={(event) => void send(event)}>
          <p>
            {decision === 'approved'
              ? `${label} freigeben. Das Studio sieht die Freigabe mit Name und Zeitpunkt.`
              : `Änderung zu ${label}`}
          </p>
          <Field label="Name">
            {(control) => (
              <Input
                value={name}
                maxLength={200}
                autoComplete="name"
                onChange={(event) => onName(event.target.value)}
                {...control}
              />
            )}
          </Field>
          <Field
            label={decision === 'approved' ? 'Anmerkung (freiwillig)' : 'Was soll sich ändern?'}
          >
            {(control) => (
              <Textarea
                value={comment}
                maxLength={5000}
                onChange={(event) => setComment(event.target.value)}
                {...control}
              />
            )}
          </Field>
          {error !== undefined && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {decision === 'approved' ? 'Verbindlich freigeben' : 'Absenden'}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDecision(undefined)}>
              Abbrechen
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
