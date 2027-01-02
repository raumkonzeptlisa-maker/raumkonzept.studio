import { safeFileName, writeCsv, type Cell } from '@interior-studio/io';
import { ChevronLeftIcon, DownloadIcon } from 'lucide-react';
import { useState } from 'react';
import { libraryHref } from '@/app/route';
import { API_ERRORS } from '@/app/texts';
import { RunNotice } from '@/modules/costs/RunNotice';
import { useRun } from '@/modules/costs/use-run';
import { localDay } from '@/modules/planning/agenda';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { lastMonth, orderRows, quoteRows } from './accounting';
import type { LibraryPlace } from './places';
import { findAll } from './registers';

/** Tabellen für die Buchhaltung über alle Projekte eines Orts. */
export function AccountingPage({ place }: { place: LibraryPlace }) {
  const [period, setPeriod] = useState(() => lastMonth(localDay(new Date())));
  const { busy, notice, run } = useRun(async () => undefined);
  const save = (what: string, read: () => Promise<Cell[][]>) =>
    void run(async () => {
      if (!period.from || !period.to || period.from > period.to)
        throw new Error('Bitte einen gültigen Zeitraum wählen.');
      const rows = await read();
      if (rows.length === 1) return 'In diesem Zeitraum gibt es nichts.';
      const name = `${what} ${period.from} bis ${period.to}`;
      const saved = await saveFile(safeFileName(name, '.csv'), new Blob([writeCsv(rows)]));
      const count = rows.length - 1;
      return saved ? `${count} ${count === 1 ? 'Zeile' : 'Zeilen'} gespeichert.` : undefined;
    });
  const date = (key: 'from' | 'to', label: string) => (
    <Field label={label}>
      {(control) => (
        <Input
          type="date"
          value={period[key]}
          onChange={(event) => setPeriod({ ...period, [key]: event.target.value })}
          {...control}
        />
      )}
    </Field>
  );
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <a href={libraryHref(place.id)}>
          <ChevronLeftIcon /> Alle Artikel
        </a>
      </Button>
      <h2 className="text-xl font-semibold">Tabellen für die Buchhaltung</h2>
      <p className="max-w-prose text-muted-foreground">
        Gilt für: {place.label}. Die Tabellen nennen Angebote und Bestellungen. Rechnungen schreibt
        INTERIOR STUDIO nicht: Sie entstehen im Programm der Buchhaltung.
      </p>
      <div className="grid max-w-md grid-cols-2 gap-3">
        {date('from', 'Von')}
        {date('to', 'Bis')}
      </div>
      <RunNotice notice={notice} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            save('Angebote', async () => quoteRows(await findAll(place.register, 'quote'), period))
          }
        >
          <DownloadIcon /> Angebote
        </Button>
        {place.can('order', 'read') && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              save('Bestellungen', async () =>
                orderRows(await findAll(place.register, 'order'), period),
              )
            }
          >
            <DownloadIcon /> Bestellungen
          </Button>
        )}
      </div>
      {!place.can('order', 'read') && (
        <p className="text-muted-foreground">Bestellungen: {API_ERRORS.forbidden}</p>
      )}
    </>
  );
}
