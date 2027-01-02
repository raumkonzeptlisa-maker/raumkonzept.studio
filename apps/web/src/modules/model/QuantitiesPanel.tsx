import { safeFileName, writeCsv, type Cell } from '@interior-studio/io';
import { DownloadIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { messageOf } from '@/app/texts';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { partRows, quantityLines, quantityRows } from './quantity-table';

const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });

export function QuantitiesPanel() {
  const { document } = useOpenProject();
  const [error, setError] = useState<string>();
  const lines = useMemo(() => quantityLines(document), [document]);
  const parts = useMemo(() => partRows(document), [document]);
  if (lines.length === 0)
    return (
      <p className="p-4 text-muted-foreground">
        Noch nichts zu zählen. Mengen entstehen aus gezeichneten Räumen und aufgestellten Möbeln.
      </p>
    );
  const save = (name: string, rows: Cell[][]) => {
    const { number, title } = projectOf(document);
    setError(undefined);
    saveFile(safeFileName(`${number} ${title} ${name}`, '.csv'), new Blob([writeCsv(rows)])).catch(
      (reason: unknown) => setError(messageOf(reason)),
    );
  };
  return (
    <div className="grid content-start gap-3 p-4">
      <table className="w-full text-left" data-testid="quantities">
        <thead>
          <tr>
            <th className="font-medium">Was</th>
            <th className="font-medium">Material</th>
            <th className="text-right font-medium">Menge</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ key, kind, label, detail, material, amount, unit }) => (
            <tr key={key} className="border-t align-top">
              <td className="py-1">
                {kind} {label}
                {detail && <span className="block text-muted-foreground">{detail}</span>}
              </td>
              <td className="py-1">{material || '–'}</td>
              <td className="py-1 text-right whitespace-nowrap tabular-nums">
                {format.format(amount)} {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground">
        Wände zählen innen ohne Öffnungen und Leibungen. Verschnitt ist nicht enthalten.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => save('Mengen', quantityRows(document))}>
          <DownloadIcon /> Mengen als Tabelle
        </Button>
        {parts.length > 1 && (
          <Button variant="outline" size="sm" onClick={() => save('Stückliste', parts)}>
            <DownloadIcon /> Stückliste als Tabelle
          </Button>
        )}
      </div>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
