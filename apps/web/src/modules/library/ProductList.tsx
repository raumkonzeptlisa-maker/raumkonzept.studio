import { formatMoney, type StoredRecord } from '@interior-studio/core';
import { SearchIcon } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useState } from 'react';
import { libraryHref } from '@/app/route';
import { useLoaded } from '@/app/use-loaded';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { UNIT_LABELS } from './labels';
import type { LibraryPlace } from './places';

const PAGE = 50;
const number = new Intl.NumberFormat('de-DE');

/** Wartet eine kurze Tipppause ab, damit nicht jeder Buchstabe eine Suche auslöst. */
export function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 200);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** Artikel einer Bibliothek, seitenweise. */
export function useProducts(
  place: LibraryPlace | undefined,
  query: { text: string; category: string; archived: boolean },
) {
  const text = useSettled(query.text);
  const { category, archived } = query;
  const key = place && JSON.stringify([place.id, text, category, archived]);
  const [more, setMore] = useState({ key, pages: 1 });
  const pages = more.key === key ? more.pages : 1;
  const load = useCallback(async () => {
    const records: StoredRecord<'product'>[] = [];
    let total = 0;
    for (let page = 0; page < pages; page += 1) {
      const found = await place!.register.find('product', {
        ...(text.trim() && { text }),
        ...(category && { category }),
        archived,
        limit: PAGE,
        offset: page * PAGE,
      });
      records.push(...found.records);
      total = found.total;
    }
    return { records, total };
  }, [place, text, category, archived, pages]);
  const loaded = useLoaded(key, place && load);
  return { ...loaded, showMore: () => setMore({ key, pages: pages + 1 }) };
}

export function ProductList({ place, places }: { place: LibraryPlace; places: LibraryPlace[] }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState('');
  const [archived, setArchived] = useState(false);
  const { data, failure, showMore } = useProducts(place, { text, category, archived });
  const loadCategories = useCallback(() => place.register.categories('product'), [place]);
  const categories = useLoaded(`${place.id} categories`, loadCategories);
  const shown = useDeferredValue(data);
  const empty = text.trim() === '' && category === '' && !archived && data?.total === 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl font-semibold">Bibliothek</h2>
        {places.length > 1 ? (
          <NativeSelect
            aria-label="Ort der Bibliothek"
            value={place.id}
            onChange={(event) => (window.location.hash = libraryHref(event.target.value))}
          >
            {places.map(({ id, label }) => (
              <NativeSelectOption key={id} value={id}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-muted-foreground">{place.label}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Artikel suchen"
          placeholder="Name, Hersteller, Nummer oder Ausführung"
          className="w-80"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {(categories.data?.length ?? 0) > 0 && (
          <NativeSelect
            aria-label="Kategorie"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <NativeSelectOption value="">Alle Kategorien</NativeSelectOption>
            {categories.data
              ?.filter(({ name }) => name !== '')
              .map(({ name, count }) => (
                <NativeSelectOption key={name} value={name}>
                  {name} ({number.format(count)})
                </NativeSelectOption>
              ))}
          </NativeSelect>
        )}
        <NativeSelect
          aria-label="Archivierte anzeigen"
          value={String(archived)}
          onChange={(event) => setArchived(event.target.value === 'true')}
        >
          <NativeSelectOption value="false">Ohne archivierte</NativeSelectOption>
          <NativeSelectOption value="true">Nur archivierte</NativeSelectOption>
        </NativeSelect>
        <span role="status" className="text-muted-foreground tabular-nums">
          {data && `${number.format(data.total)} Artikel`}
        </span>
        {place.can('product', 'edit') && (
          <Button asChild size="sm" variant="outline" className="ml-auto">
            <a href={libraryHref(place.id, 'suchen')}>
              <SearchIcon /> Möbel suchen
            </a>
          </Button>
        )}
      </div>
      {failure !== undefined && <p role="alert">{failure}</p>}
      {empty && (
        <p className="max-w-prose text-base text-muted-foreground">
          Noch keine Artikel. Sie lassen sich einzeln anlegen oder aus einer Tabelle importieren,
          zum Beispiel aus der Preisliste eines Händlers. Freie 3D-Modelle gibt es unter „Möbel
          suchen“.
        </p>
      )}
      {!empty && data?.total === 0 && (
        <p className="text-base text-muted-foreground">Kein Artikel passt zu Suche und Filter.</p>
      )}
      {shown && shown.records.length > 0 && (
        <table className="w-full text-left">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Name</th>
              <th className="font-medium">Hersteller</th>
              <th className="font-medium">Artikelnummer</th>
              <th className="font-medium">Kategorie</th>
              <th className="text-right font-medium">Verkaufspreis netto</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.records.map(({ id, fields }) => (
              <tr key={id} className="hover:bg-muted/60">
                <td className="py-2 pr-4 wrap-anywhere">
                  <a
                    href={libraryHref(place.id, id)}
                    className="rounded-sm text-base font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {fields.name}
                  </a>
                </td>
                <td className="pr-4 text-muted-foreground wrap-anywhere">{fields.manufacturer}</td>
                <td className="pr-4 text-muted-foreground wrap-anywhere">{fields.articleNumber}</td>
                <td className="pr-4 text-muted-foreground wrap-anywhere">{fields.category}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{priceLabel(fields)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && data.records.length < data.total && (
        <Button variant="outline" size="sm" className="justify-self-start" onClick={showMore}>
          Weitere anzeigen
        </Button>
      )}
      {place.orgId === undefined && (
        <p className="max-w-prose text-xs text-muted-foreground">
          Diese Bibliothek liegt nur auf diesem Gerät und hat noch keine eigene Sicherung.
        </p>
      )}
    </>
  );
}

export const priceLabel = ({
  salesPrice,
  unit,
}: Pick<StoredRecord<'product'>['fields'], 'salesPrice' | 'unit'>): string =>
  salesPrice === null
    ? 'ohne Preis'
    : `${formatMoney(Math.round(salesPrice * 100))}${unit === 'piece' ? '' : ` / ${UNIT_LABELS[unit]}`}`;
