import type {
  AssistantAnswer,
  AssistantKind,
  ConceptAnswer,
  ImageAnswer,
  ProductsAnswer,
} from '@interior-studio/contracts';
import { ASSISTANT_IMAGE, ASSISTANT_TEXT } from '@interior-studio/contracts';
import { formatMoney, newId, type Command } from '@interior-studio/core';
import { SendIcon } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { attempt } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';
import { readProjectImage, useProjectImages } from '@/modules/boards/use-images';
import { RunNotice } from '@/modules/costs/RunNotice';
import { useRun } from '@/modules/costs/use-run';
import { DecimalField } from '@/modules/library/DecimalField';
import { ProductCard } from '@/modules/library/LibraryPanel';
import { priceLabel } from '@/modules/library/ProductList';
import { copyContent, useProjectPlace } from '@/modules/library/project-library';
import { findAll } from '@/modules/library/registers';
import { toJpeg } from '@/modules/presentations/build-show';
import { groupFiles, hasPreview } from '@/modules/projects/files';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import { boardOf, piecesOf, placePieces, roomChoices, roomFacts } from './concept';
import { dollars, useAssistant } from './use-assistant';

const KINDS: Record<AssistantKind, string> = {
  concept: 'Raum einrichten',
  products: 'Artikel finden',
  image: 'Bild auswerten',
};

interface Given {
  result: AssistantAnswer;
  /** Worum es ging, damit die Antwort dazu passt, auch wenn das Formular sich ändert. */
  roomId?: string;
  sha256?: string;
}
/** Antworten kosten Geld. Sie bleiben, bis das Fenster schließt, auch wenn das Panel verschwindet. */
const given = new Map<string, Given>();

/** Vorschläge eines KI-Anbieters. Ins Projekt kommt nur, was jemand hier übernimmt (ADR-0029). */
export function AssistantPanel() {
  const { studio, document } = useOpenProject();
  const assistant = useAssistant();
  const { ready, failure, state, provider } = assistant;
  if (!ready || !provider || !state)
    return (
      <p className="p-4 text-muted-foreground">
        {!studio
          ? 'Den KI-Assistenten gibt es nur für Projekte in einem Studio.'
          : (failure ??
            (state
              ? 'Der KI-Assistent ist in diesem Studio ausgeschaltet.'
              : 'Der KI-Assistent braucht eine Verbindung zum Studio und das passende Recht.'))}
      </p>
    );
  return <Assistant key={document.projectId} assistant={assistant} provider={provider.name} />;
}

interface AssistantProps {
  assistant: ReturnType<typeof useAssistant>;
  provider: string;
}
function Assistant({ assistant, provider }: AssistantProps) {
  const { document, store, session } = useOpenProject();
  const { projectId } = document;
  const { state, ask, refresh } = assistant;
  const { busy, notice, run } = useRun(refresh);
  const [kind, setKind] = useState<AssistantKind>('concept');
  const [text, setText] = useState('');
  const [budget, setBudget] = useState<number | null>(null);
  const [roomId, setRoomId] = useState<string>();
  const [sha256, setSha256] = useState<string>();
  const [answer, setAnswer] = useState(given.get(projectId));
  const rooms = useMemo(() => roomChoices(document), [document]);
  const room = rooms.find((choice) => choice.roomId === roomId) ?? rooms[0];
  const loadFiles = useCallback(() => {
    void session;
    return store.files.list(projectId);
  }, [store, projectId, session]);
  const { data: files } = useLoaded(projectId, loadFiles);
  const pictures = useMemo(
    () =>
      groupFiles(files ?? [])
        .map(({ latest }) => latest)
        .filter(({ name }) => hasPreview(name)),
    [files],
  );
  const picture = pictures.find((file) => file.sha256 === sha256) ?? pictures[0];
  const preview = useProjectImages(kind === 'image' && picture ? [picture.sha256] : []);

  const send = () =>
    run(async () => {
      const keep = (next: Given) => {
        given.set(projectId, next);
        setAnswer(next);
      };
      if (kind === 'image') {
        const content = picture && (await readProjectImage(store.files, projectId, picture.sha256));
        const image = content && (await smallJpeg(content));
        if (!image) throw new Error('Dieses Bild fehlt oder lässt sich nicht lesen.');
        keep({ result: await ask({ kind, image }), sha256: picture.sha256 });
        return;
      }
      const limit = budget === null ? {} : { budget };
      if (kind === 'products') return keep({ result: await ask({ kind, text, ...limit }) });
      if (!room) return;
      const facts = roomFacts(room);
      keep({ result: await ask({ kind, text, room: facts, ...limit }), roomId: room.roomId });
    });
  const possible =
    kind === 'image'
      ? picture !== undefined
      : text.trim().length >= 3 &&
        !Number.isNaN(budget) &&
        (kind === 'products' || room !== undefined);

  return (
    <div className="grid content-start gap-4 p-4">
      <div role="group" aria-label="Aufgabe" className="flex flex-wrap gap-1">
        {(Object.keys(KINDS) as AssistantKind[]).map((option) => (
          <Button
            key={option}
            size="sm"
            variant={option === kind ? 'default' : 'outline'}
            aria-pressed={option === kind}
            onClick={() => setKind(option)}
          >
            {KINDS[option]}
          </Button>
        ))}
      </div>

      {kind === 'concept' &&
        (room ? (
          <Field label="Raum">
            {(control) => (
              <NativeSelect
                {...control}
                value={room.roomId}
                onChange={(event) => setRoomId(event.target.value)}
              >
                {rooms.map((choice) => (
                  <NativeSelectOption key={choice.roomId} value={choice.roomId}>
                    {choice.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : (
          <p>Dafür braucht es einen Raum mit geschlossenen Wänden im Grundriss.</p>
        ))}
      {kind === 'image' &&
        (picture ? (
          <>
            <Field label="Bild aus den Projektdateien">
              {(control) => (
                <NativeSelect
                  {...control}
                  value={picture.sha256}
                  onChange={(event) => setSha256(event.target.value)}
                >
                  {pictures.map((file) => (
                    <NativeSelectOption key={file.id} value={file.sha256}>
                      {file.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            </Field>
            {preview.get(picture.sha256) && (
              <img
                src={preview.get(picture.sha256)!}
                alt={`Vorschau von ${picture.name}`}
                className="max-h-40 rounded border"
              />
            )}
          </>
        ) : (
          <p>Dafür braucht es ein Bild im Panel „Dateien“: JPG, PNG oder WebP.</p>
        ))}
      {kind !== 'image' && (
        <>
          <Field label={kind === 'concept' ? 'Nutzung und Wünsche' : 'Was wird gesucht?'}>
            {(control) => (
              <Textarea
                {...control}
                value={text}
                maxLength={ASSISTANT_TEXT}
                placeholder={
                  kind === 'concept'
                    ? 'Wohnzimmer für zwei Personen, ruhig, viel Holz'
                    : 'Sofa für zwei Personen, schmaler als 2 m'
                }
                onChange={(event) => setText(event.target.value)}
              />
            )}
          </Field>
          <DecimalField
            label="Budget netto in € (freiwillig)"
            value={budget}
            onChange={setBudget}
            min={1}
            max={100_000_000}
            money
          />
        </>
      )}

      <div className="grid gap-1 rounded-md border p-3" data-testid="assistant-sends">
        <p className="font-medium">Das geht an {provider}</p>
        {kind === 'image' ? (
          <p>
            Dieses Bild, verkleinert und ohne Aufnahmeort. Bitte keine Bilder senden, auf denen
            Personen oder Adressen zu erkennen sind.
          </p>
        ) : (
          <p>
            Der Text{budget !== null && ', das Budget'}
            {kind === 'concept' && ', die Maße des Raums mit der Zahl seiner Türen und Fenster'} und
            bis zu 150 Artikel der Studiobibliothek mit Name, Kategorie, Beschreibung, Maßen und
            Verkaufspreis. Nicht dabei sind Kunde, Projekt, Raumname und Einkaufspreise. Bitte auch
            im Text keine Namen nennen.
          </p>
        )}
      </div>
      <RunNotice notice={notice} />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" disabled={busy || !possible} onClick={() => void send()}>
          <SendIcon /> {busy ? 'Antwort kommt …' : `An ${provider} senden`}
        </Button>
        <span className="text-muted-foreground">
          Diesen Monat: {dollars(state!.spentCents)} von {dollars(state!.limitCents)}
        </span>
      </div>

      {answer && (
        <section
          key={JSON.stringify(answer.result)}
          aria-label="Vorschlag"
          className="grid gap-3 border-t pt-4"
          data-testid="assistant-answer"
        >
          <p className="text-xs text-muted-foreground">
            Vorschlag einer KI, er kann falsch sein. Kosten: {dollars(answer.result.costCents)}
          </p>
          <Answer
            given={answer}
            onSearch={(words) => {
              setKind('products');
              setText(words);
            }}
          />
        </section>
      )}
    </div>
  );
}

function Answer({ given, onSearch }: { given: Given; onSearch: (words: string) => void }) {
  const { answer } = given.result;
  if (answer.kind === 'image')
    return <ImageResult answer={answer} sha256={given.sha256} onSearch={onSearch} />;
  if (answer.kind === 'products') return <ProductsResult answer={answer} />;
  return <ConceptResult answer={answer} roomId={given.roomId} />;
}

/** Übernimmt einen Vorschlag und sagt, was daraus geworden ist. */
function useApply() {
  const { session } = useOpenProject();
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const apply = (command: Command, done?: string) => {
    const problem = attempt(() => session.execute(command));
    setNotice(
      problem
        ? { error: true, text: problem }
        : done === undefined
          ? undefined
          : { error: false, text: done },
    );
  };
  return { apply, notice, setNotice, disabled: !session.editable };
}

function Colors({ colors }: { colors: ImageAnswer['colors'] }) {
  return (
    <ul aria-label="Farben" className="flex flex-wrap gap-3">
      {colors.map(({ name, color }, i) => (
        <li key={i} className="flex items-center gap-2">
          <span className="size-6 rounded border" style={{ background: color }} />
          {name}
        </li>
      ))}
    </ul>
  );
}

interface ImageResultProps {
  answer: ImageAnswer;
  sha256: string | undefined;
  onSearch: (words: string) => void;
}
function ImageResult({ answer, sha256, onSearch }: ImageResultProps) {
  const { apply, notice, disabled } = useApply();
  const { style, summary, colors, materials, search } = answer;
  return (
    <>
      <h2 className="font-medium">{style}</h2>
      <p className="whitespace-pre-line">{summary}</p>
      <Colors colors={colors} />
      {materials.length > 0 && <p>Materialien: {materials.join(', ')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() =>
            apply(
              boardOf(style, colors, materials, sha256),
              'Liegt als neues Moodboard im Projekt.',
            )
          }
        >
          Als Moodboard anlegen
        </Button>
        {search.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => onSearch(search.join(', '))}>
            Dazu Artikel finden
          </Button>
        )}
      </div>
      <RunNotice notice={notice} />
    </>
  );
}

/** Die vorgeschlagenen Artikel, frisch aus der eigenen Bibliothek gelesen. */
function useRecords(ids: string[]) {
  const place = useProjectPlace();
  const key = ids.join(' ');
  const load = useCallback(
    async () =>
      key === ''
        ? []
        : findAll(place!.register, 'product', { ids: key.split(' '), archived: false }),
    [place, key],
  );
  const { data, failure } = useLoaded(place && `${place.id} ${key}`, place && load);
  return { place, records: data, failure };
}

function Source({ answer }: { answer: ProductsAnswer | ConceptAnswer }) {
  const { offered, total, dropped } = answer;
  const sized = answer.kind === 'concept' ? ' mit Maßen' : '';
  const all =
    total === 1 ? `stand nur ein Artikel${sized}` : `standen alle ${total} Artikel${sized}`;
  return (
    <p className="text-xs text-muted-foreground">
      {offered < total
        ? `Zur Wahl standen ${offered} von ${total} Artikeln, die passendsten nach ihren Wörtern.`
        : `Zur Wahl ${all}.`}
      {dropped > 0 &&
        ` ${dropped === 1 ? 'Ein Vorschlag' : `${dropped} Vorschläge`} ohne Artikel in der Bibliothek ${dropped === 1 ? 'fehlt' : 'fehlen'} hier.`}
    </p>
  );
}

function ProductsResult({ answer }: { answer: ProductsAnswer }) {
  const { place, records, failure } = useRecords(answer.products.map(({ id }) => id));
  if (!place || !records) return <p>{failure}</p>;
  return (
    <>
      <Source answer={answer} />
      {answer.products.length === 0 && <p>In der Bibliothek passt nichts dazu.</p>}
      <ul className="grid gap-4">
        {answer.products.map(({ id, reason }) => {
          const record = records.find((candidate) => candidate.id === id);
          return (
            record && (
              <li key={id} className="grid gap-2">
                <p>{reason}</p>
                <ul>
                  <ProductCard place={place} record={record} />
                </ul>
              </li>
            )
          );
        })}
      </ul>
    </>
  );
}

function ConceptResult({ answer, roomId }: { answer: ConceptAnswer; roomId: string | undefined }) {
  const { document, session, store, changed } = useOpenProject();
  const { place, records, failure } = useRecords(answer.items.map(({ id }) => id));
  const { apply, notice, setNotice, disabled } = useApply();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [placedIds, setPlacedIds] = useState<string[]>([]);
  // Nach „Rückgängig“ lässt sich der Vorschlag noch einmal aufstellen.
  const standing = placedIds.filter((id) => document.entities.placements[id]).length;
  const placed = standing > 0;
  const { title, idea, colors, items } = answer;
  const room = useMemo(
    () => roomChoices(document).find((choice) => choice.roomId === roomId),
    [document, roomId],
  );
  const pieces = useMemo(
    () => (records && room ? piecesOf(answer, records, room, skipped) : []),
    [answer, records, room, skipped],
  );
  const chosen = pieces.filter(({ spot }) => spot);
  const prices = chosen.map(({ record }) => record.fields.salesPrice);
  const sum = prices.reduce<number>((total, price) => total + Math.round((price ?? 0) * 100), 0);

  const placeAll = async () => {
    setBusy(true);
    try {
      for (const { record } of chosen)
        if (record.fields.model)
          await copyContent(store, document.projectId, place!.register, record.fields.model);
      changed();
      // Beim Kopieren kann sich das Projekt geändert haben. Der Platz wird darum neu gesucht.
      const now = session.getState().history.document;
      const current = roomChoices(now).find((choice) => choice.roomId === roomId);
      if (!current) return setNotice({ error: true, text: 'Diesen Raum gibt es nicht mehr.' });
      const fresh = piecesOf(answer, records!, current, skipped);
      const { command, ids } = placePieces(now, current.plan.level.id, fresh, place!.orgId);
      apply(command);
      setPlacedIds(ids);
    } catch {
      setNotice({ error: true, text: 'Ein Modell ließ sich nicht aus der Bibliothek laden.' });
    } finally {
      setBusy(false);
    }
  };
  const toPresentation = () => {
    const [first] = Object.values(document.entities.presentations);
    const page = {
      id: newId(),
      kind: 'text' as const,
      title,
      text: idea,
      approval: false,
    };
    apply(
      first
        ? {
            type: 'updatePresentation',
            id: first.id,
            changes: { items: [...first.items, page] },
          }
        : {
            type: 'addPresentation',
            id: newId(),
            presentation: { title: title || 'Präsentation', intro: '', items: [page] },
          },
      `Steht als neue Seite in der Präsentation${first ? ` „${first.title}“` : ''}.`,
    );
  };

  let furniture: ReactNode;
  if (!room) furniture = <p>Den Raum zu diesem Vorschlag gibt es nicht mehr.</p>;
  else if (!records) furniture = failure && <p role="alert">{failure}</p>;
  else if (items.length === 0) furniture = <p>In der Bibliothek passt kein Möbel dazu.</p>;
  else
    furniture = (
      <>
        <ul aria-label="Möbel" className="divide-y border-y">
          {pieces.map(({ key, record, reason, spot }) => (
            <li key={key} className="flex gap-3 py-2">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 accent-primary"
                aria-label={`${record.fields.name} aufstellen`}
                checked={!skipped.has(key)}
                disabled={placed}
                onChange={(event) => {
                  const next = new Set(skipped);
                  if (event.target.checked) next.delete(key);
                  else next.add(key);
                  setSkipped(next);
                }}
              />
              <div className="min-w-0 flex-1">
                <p className="flex justify-between gap-2">
                  <span className="font-medium wrap-anywhere">{record.fields.name}</span>
                  <span className="tabular-nums">{priceLabel(record.fields)}</span>
                </p>
                {reason !== '' && <p className="text-muted-foreground">{reason}</p>}
                {!spot && !skipped.has(key) && !placed && (
                  <p className="text-warning">Kein freier Platz im Raum, wird weggelassen.</p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {placed && (
          <p role="status">
            {standing === 1 ? 'Ein Möbel steht' : `${standing} Möbel stehen`} jetzt im Raum. Mit
            „Rückgängig“ verschwindet alles wieder.
          </p>
        )}
        {!placed && chosen.length > 0 && (
          <>
            <p>
              Zusammen {formatMoney(sum)} netto
              {prices.includes(null) && ', ohne Artikel mit fehlendem Preis'}. Den Platz sucht die
              App: ohne Überschneidung, Türen bleiben frei.
            </p>
            <Button
              size="sm"
              className="justify-self-start"
              disabled={disabled || busy}
              onClick={() => void placeAll()}
            >
              {chosen.length === 1 ? 'Ein Möbel aufstellen' : `${chosen.length} Möbel aufstellen`}
            </Button>
          </>
        )}
      </>
    );

  return (
    <>
      <h2 className="font-medium">{title}</h2>
      <p className="whitespace-pre-line">{idea}</p>
      <Colors colors={colors} />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => apply(boardOf(title, colors, []), 'Liegt als neues Moodboard im Projekt.')}
        >
          Als Moodboard anlegen
        </Button>
        <Button size="sm" variant="outline" disabled={disabled} onClick={toPresentation}>
          Text in die Präsentation
        </Button>
      </div>
      <Source answer={answer} />
      {furniture}
      <RunNotice notice={notice} />
    </>
  );
}

/** Klein genug für eine Frage, im Notfall noch kleiner. */
async function smallJpeg(picture: Blob): Promise<string | undefined> {
  for (const longest of [1200, 800, 500]) {
    const jpeg = await toJpeg(picture, longest);
    if (!jpeg) return undefined;
    const bytes = new Uint8Array(await jpeg.content.arrayBuffer());
    let binary = '';
    for (let at = 0; at < bytes.length; at += 8192)
      binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
    const base64 = btoa(binary);
    if (base64.length <= ASSISTANT_IMAGE) return base64;
  }
  return undefined;
}
