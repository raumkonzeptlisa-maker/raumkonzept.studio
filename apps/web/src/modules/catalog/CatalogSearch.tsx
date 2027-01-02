import { CatalogError, loadCatalog, previewUrl } from '@interior-studio/io';
import { useDeferredValue, useMemo, useState } from 'react';
import { libraryHref } from '@/app/route';
import { RECORDS_MOVED, useLoaded } from '@/app/use-loaded';
import { registerFailure } from '@/modules/clients/places';
import { DecimalField } from '@/modules/library/DecimalField';
import type { LibraryPlace } from '@/modules/library/places';
import type { ProductRecord } from '@/modules/library/project-library';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/ui/native-select';
import { setConsent, useConsent } from './consent';
import { categoriesOf, offersFrom, searchOffers, type Offer } from './search';

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const sizeLabel = (size: readonly number[]) =>
  `${size.map((value) => number.format(value)).join(' × ')} mm`;
const SIDES = ['Breite bis, in mm', 'Tiefe bis, in mm', 'Höhe bis, in mm'] as const;

const PROBLEMS: Record<CatalogError['code'], string> = {
  unreachable:
    'Poly Haven ist nicht erreichbar. Bitte die Internetverbindung prüfen. Schon übernommene Möbel sind davon nicht betroffen.',
  unavailable: 'Poly Haven antwortet gerade nicht. Bitte später noch einmal versuchen.',
  unexpected:
    'Poly Haven hat anders geantwortet als erwartet. Zur Sicherheit wurde nichts übernommen.',
  'too-large': 'Poly Haven hat mehr Daten geschickt als erlaubt. Es wurde nichts übernommen.',
};
const catalogFailure = (error: unknown): string | undefined =>
  error instanceof CatalogError ? PROBLEMS[error.code] : undefined;

let known: Offer[] | undefined;
/** Die Liste bleibt im Speicher, bis die App schließt. Nur ein Fehlschlag fragt erneut. */
async function loadOffers(): Promise<Offer[]> {
  try {
    return (known ??= offersFrom(await loadCatalog()));
  } catch (error) {
    throw new Error(catalogFailure(error) ?? PROBLEMS.unexpected, { cause: error });
  }
}

interface Props {
  place: LibraryPlace;
  /** Stellt den übernommenen Artikel gleich auf. Liefert den Grund, falls das nicht geht. */
  onTaken?: ((record: ProductRecord) => Promise<string | undefined>) | undefined;
}

/** Sucht freie Möbel bei Poly Haven und übernimmt sie in die Bibliothek. */
export function CatalogSearch(props: Props) {
  return useConsent() ? <Results {...props} /> : <Consent />;
}

function Consent() {
  return (
    <div className="grid max-w-prose justify-items-start gap-3">
      <p>
        Die Möbelsuche zeigt freie 3D-Modelle der Sammlung Poly Haven (polyhaven.com). Dafür
        verbindet sich die App mit deren Servern.
      </p>
      <ul className="grid list-disc gap-1 pl-5">
        <li>Poly Haven erfährt die Internetadresse dieses Geräts und den Namen dieser App.</li>
        <li>
          Poly Haven erfährt auch, welche Bilder geladen und welche Modelle übernommen werden.
        </li>
        <li>Der Suchtext, Projekte und Kundendaten gehen nicht hinaus.</li>
      </ul>
      <p className="text-muted-foreground">
        Die Zustimmung gilt für dieses Gerät und lässt sich auf der Seite „Möbel suchen“ jederzeit
        zurücknehmen.
      </p>
      <Button onClick={() => setConsent(true)}>Zustimmen und suchen</Button>
    </div>
  );
}

function Results({ place, onTaken }: Props) {
  const { data, failure, refresh } = useLoaded('catalog', loadOffers);
  const [text, setText] = useState('');
  const [category, setCategory] = useState('');
  const [limits, setLimits] = useState<(number | null)[]>([null, null, null]);
  const query = useDeferredValue(
    useMemo(() => ({ text, category, limits }), [text, category, limits]),
  );
  const groups = useMemo(() => data && categoriesOf(data), [data]);
  const found = useMemo(() => data && searchOffers(data, query), [data, query]);

  return (
    <div className="grid content-start gap-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-3">
        <div className="col-span-2">
          <Field label="Suche">
            {(control) => (
              <Input
                type="search"
                placeholder="Zum Beispiel Couchtisch oder Holz"
                maxLength={200}
                value={text}
                onChange={(event) => setText(event.target.value)}
                {...control}
              />
            )}
          </Field>
        </div>
        <Field label="Kategorie">
          {(control) => (
            <NativeSelect
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              {...control}
            >
              <NativeSelectOption value="">Alle Kategorien</NativeSelectOption>
              {groups?.map(({ group, count, categories }) => (
                <NativeSelectOptGroup key={group} label={group}>
                  <NativeSelectOption value={group}>
                    {group} gesamt ({count})
                  </NativeSelectOption>
                  {categories
                    .filter(({ label }) => label !== group)
                    .map(({ label, count: own }) => (
                      <NativeSelectOption key={label} value={label}>
                        {label} ({own})
                      </NativeSelectOption>
                    ))}
                </NativeSelectOptGroup>
              ))}
            </NativeSelect>
          )}
        </Field>
        {SIDES.map((label, axis) => (
          <DecimalField
            key={label}
            label={label}
            value={limits[axis] ?? null}
            max={100_000}
            onChange={(value) =>
              setLimits(limits.map((limit, index) => (index === axis ? value : limit)))
            }
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <span role="status" className="tabular-nums">
          {found ? `${number.format(found.length)} Treffer` : !failure && 'Sammlung wird geladen …'}
        </span>
        <span>Modelle von Poly Haven, frei nutzbar (CC0)</span>
        <Button variant="link" size="sm" className="px-0" onClick={() => setConsent(false)}>
          Zustimmung zurücknehmen
        </Button>
      </div>
      {failure !== undefined && !data && (
        <div className="grid justify-items-start gap-3">
          <p role="alert">{failure}</p>
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            Noch einmal versuchen
          </Button>
        </div>
      )}
      {found?.length === 0 && (
        <p className="max-w-prose">
          Kein Modell passt dazu. Schlichte Möbel mit freien Maßen gibt es im Modell unter „Möbel“.
        </p>
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-3">
        {found?.map((offer) => (
          <OfferCard key={offer.id} offer={offer} place={place} onTaken={onTaken} />
        ))}
      </ul>
    </div>
  );
}

function OfferCard({ offer, place, onTaken }: Props & { offer: Offer }) {
  const [progress, setProgress] = useState<number>();
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [record, setRecord] = useState<ProductRecord>();
  const busy = progress !== undefined;
  const label = busy
    ? `Lädt … ${Math.round(progress * 100)} %`
    : onTaken
      ? 'Übernehmen und aufstellen'
      : 'In die Bibliothek übernehmen';

  const take = async () => {
    setProgress(0);
    setNotice(undefined);
    try {
      // Der Leser für Modelle ist groß und lädt erst, wenn jemand etwas übernimmt.
      const { takeOver } = await import('./take-over');
      const taken = await takeOver(place.register, offer, setProgress);
      setRecord(taken.record);
      // Die Liste im Panel „Bibliothek“ soll den neuen Artikel gleich zeigen.
      window.dispatchEvent(new Event(RECORDS_MOVED));
      const problem = await onTaken?.(taken.record);
      const text = onTaken
        ? 'Aufgestellt und in der Bibliothek.'
        : taken.known
          ? 'Ist schon in der Bibliothek.'
          : 'In die Bibliothek übernommen.';
      setNotice(problem ? { error: true, text: problem } : { error: false, text });
    } catch (error) {
      setNotice({ error: true, text: catalogFailure(error) ?? (await describe(error)) });
    } finally {
      setProgress(undefined);
    }
  };

  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)] content-start gap-2 rounded-md border p-3"
      data-testid="catalog-offer"
    >
      <img
        src={previewUrl(offer.id, 256)}
        alt=""
        loading="lazy"
        width={256}
        height={256}
        className="aspect-square w-full rounded bg-surface object-contain"
      />
      <div>
        <p className="font-medium wrap-anywhere">{offer.title}</p>
        <p className="text-muted-foreground">{offer.kind.label}</p>
        <p className="tabular-nums" title="Breite × Tiefe × Höhe">
          {sizeLabel(offer.size)}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        aria-label={`${offer.title}: ${label}`}
        onClick={() => void take()}
      >
        {label}
      </Button>
      {notice && (
        <p
          role={notice.error ? 'alert' : 'status'}
          className={notice.error ? 'text-destructive' : ''}
        >
          {notice.text}{' '}
          {record && !onTaken && (
            <a href={libraryHref(place.id, record.id)} className="underline">
              Artikel ansehen
            </a>
          )}
        </p>
      )}
    </li>
  );
}

async function describe(error: unknown): Promise<string> {
  const { ModelError } = await import('@interior-studio/render/model');
  if (!(error instanceof ModelError)) return registerFailure(error);
  return (await import('@/modules/model/model-errors')).modelFailure(error);
}
