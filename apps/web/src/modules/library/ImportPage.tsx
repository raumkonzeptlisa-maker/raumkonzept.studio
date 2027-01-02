import { without } from './without';
import {
  guessMapping,
  IMPORT_COLUMNS,
  readProducts,
  type ImportColumn,
  type ImportMapping,
} from '@interior-studio/core';
import { readCsv, type Table } from '@interior-studio/io';
import { ChevronLeftIcon, FileUpIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { libraryHref } from '@/app/route';
import { registerFailure } from '@/modules/clients/places';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { importProducts, type ImportSummary } from './import-products';
import { COLUMN_LABELS, IMPORT_PROBLEMS } from './labels';
import { priceLabel } from './ProductList';
import type { LibraryPlace } from './places';

const COLUMNS = Object.keys(IMPORT_COLUMNS) as ImportColumn[];
const LIMIT = 20 * 2 ** 20;
type LengthUnit = 1 | 10 | 1000;

export function ImportPage({ place }: { place: LibraryPlace }) {
  const [table, setTable] = useState<Table & { name: string }>();
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>(1);
  const [progress, setProgress] = useState<number>();
  const [summary, setSummary] = useState<ImportSummary>();
  const [error, setError] = useState<string>();
  const withPurchase = place.can('purchase', 'edit');
  const columns = COLUMNS.filter(
    (column) => withPurchase || (column !== 'purchasePrice' && column !== 'supplier'),
  );

  const open = async (file: File) => {
    setError(undefined);
    setSummary(undefined);
    setTable(undefined);
    if (file.size > LIMIT) return setError('Die Tabelle ist größer als 20 MB.');
    const read = readCsv(new Uint8Array(await file.arrayBuffer()));
    const [header] = read.rows;
    if (!header || read.rows.length < 2 || read.rows.some((row) => row.join('').includes('\0')))
      return setError('Nötig ist eine CSV-Datei mit Überschriften und mindestens einer Zeile.');
    const guess = guessMapping(header);
    if (!withPurchase) {
      delete guess.purchasePrice;
      delete guess.supplier;
    }
    setMapping(guess);
    const sizes = header.filter((_, index) =>
      [guess.width, guess.depth, guess.height].includes(index),
    );
    setLengthUnit(sizes.some((cell) => /\bcm\b/i.test(cell)) ? 10 : 1);
    setTable({ ...read, name: file.name });
  };
  const result = useMemo(
    () =>
      table && mapping.name !== undefined
        ? readProducts(table.rows.slice(1), mapping, lengthUnit)
        : undefined,
    [table, mapping, lengthUnit],
  );
  const start = async () => {
    if (!result) return;
    setError(undefined);
    setProgress(0);
    try {
      setSummary(await importProducts(place.register, result.products, withPurchase, setProgress));
      setTable(undefined);
    } catch (reason) {
      setError(
        `${registerFailure(reason)} Der Import ist abgebrochen. Ein neuer Versuch macht dort weiter, ohne Artikel mit Nummer doppelt anzulegen.`,
      );
    } finally {
      setProgress(undefined);
    }
  };
  const busy = progress !== undefined;
  const rows = new Set(result?.problems.map(({ row }) => row));

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <a href={libraryHref(place.id)}>
          <ChevronLeftIcon /> Alle Artikel
        </a>
      </Button>
      <h2 className="text-xl font-semibold">Artikel aus einer Tabelle importieren</h2>
      <p className="max-w-prose text-muted-foreground">
        Möglich sind CSV-Dateien, wie sie Excel, Numbers und Händler ausgeben. Artikel mit derselben
        Nummer vom selben Hersteller werden ergänzt, alle anderen neu angelegt. Ziel: {place.label}
      </p>
      <Button asChild variant="outline" className="justify-self-start">
        <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ring">
          <FileUpIcon /> {table ? 'Andere Tabelle wählen' : 'Tabelle wählen'}
          <input
            type="file"
            accept=".csv,.txt,.tsv"
            className="sr-only"
            disabled={busy}
            data-testid="import-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void open(file);
            }}
          />
        </label>
      </Button>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {summary && (
        <p role="status">
          Fertig: {summary.added} neu, {summary.changed} geändert, {summary.same} unverändert.
        </p>
      )}
      {table && (
        <>
          <section aria-label="Zuordnung" className="grid gap-3">
            <h3 className="font-medium">
              {table.name}: Welche Spalte enthält was? Ohne Spalte bleibt ein Feld unverändert.
            </h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
              {columns.map((column) => (
                <Field key={column} label={COLUMN_LABELS[column]}>
                  {(control) => (
                    <NativeSelect
                      value={mapping[column] ?? ''}
                      disabled={busy}
                      onChange={(event) => {
                        const others: ImportMapping = without(mapping, column);
                        const { value } = event.target;
                        setMapping(value === '' ? others : { ...others, [column]: Number(value) });
                      }}
                      {...control}
                    >
                      <NativeSelectOption value="">–</NativeSelectOption>
                      {table.rows[0]!.map((cell, index) => (
                        <NativeSelectOption key={index} value={index}>
                          {cell.trim() || `Spalte ${index + 1}`}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              ))}
              <Field label="Maße stehen in">
                {(control) => (
                  <NativeSelect
                    value={lengthUnit}
                    disabled={busy}
                    onChange={(event) => setLengthUnit(Number(event.target.value) as LengthUnit)}
                    {...control}
                  >
                    <NativeSelectOption value={1}>mm</NativeSelectOption>
                    <NativeSelectOption value={10}>cm</NativeSelectOption>
                    <NativeSelectOption value={1000}>m</NativeSelectOption>
                  </NativeSelect>
                )}
              </Field>
            </div>
          </section>
          {!result && <p role="status">Bitte die Spalte mit dem Namen wählen.</p>}
          {result && (
            <>
              {result.products.length > 0 && (
                <section aria-label="Vorschau" className="grid gap-2">
                  <h3 className="font-medium">So kommen die ersten Zeilen an</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="border-b text-xs text-muted-foreground">
                        <tr>
                          <th className="py-1 font-medium">Name</th>
                          <th className="font-medium">Hersteller</th>
                          <th className="font-medium">Nummer</th>
                          <th className="font-medium">Maße in mm</th>
                          <th className="text-right font-medium">Verkauf</th>
                          {withPurchase && <th className="text-right font-medium">Einkauf</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {result.products.slice(0, 5).map(({ row, fields, purchase }) => (
                          <tr key={row}>
                            <td className="py-1 pr-3">{fields.name}</td>
                            <td className="pr-3">{fields.manufacturer}</td>
                            <td className="pr-3">{fields.articleNumber}</td>
                            <td className="pr-3">{fields.size?.join(' × ')}</td>
                            <td className="text-right whitespace-nowrap">
                              {priceLabel({
                                salesPrice: fields.salesPrice ?? null,
                                unit: fields.unit ?? 'piece',
                              })}
                            </td>
                            {withPurchase && (
                              <td className="text-right whitespace-nowrap">
                                {priceLabel({ salesPrice: purchase?.price ?? null, unit: 'piece' })}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              {rows.size > 0 && (
                <section aria-label="Fehler in der Tabelle" className="grid gap-1">
                  <h3 className="font-medium">
                    {rows.size === 1 ? 'Eine Zeile wird' : `${rows.size} Zeilen werden`} nicht
                    übernommen
                  </h3>
                  <ul className="text-muted-foreground">
                    {result.problems.slice(0, 20).map(({ row, column, value }, index) => (
                      <li key={index}>
                        Zeile {row}: {IMPORT_PROBLEMS[column]} {value.slice(0, 80)}
                      </li>
                    ))}
                    {result.problems.length > 20 && (
                      <li>… und {result.problems.length - 20} weitere Hinweise</li>
                    )}
                  </ul>
                </section>
              )}
              <div className="flex items-center gap-3">
                <Button
                  disabled={busy || result.products.length === 0}
                  onClick={() => void start()}
                >
                  {result.products.length} Artikel importieren
                </Button>
                {busy && (
                  <span role="status" className="tabular-nums">
                    {progress} von {result.products.length}
                  </span>
                )}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
