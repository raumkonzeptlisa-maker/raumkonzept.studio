import {
  cuttingOf,
  DEFAULT_CUTTING,
  type BoardPlan,
  type BoardSettings,
  type CuttingGroup,
  type CuttingSettings,
} from '@interior-studio/core';
import {
  cuttingSheets,
  describeEdges,
  safeFileName,
  writeCsv,
  writePdf,
  type Cell,
} from '@interior-studio/io';
import { DownloadIcon, FileDownIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { attempt, messageOf } from '@/app/texts';
import { CellInput } from '@/modules/costs/CellInput';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { SLOT_LABELS } from './FurnitureForm';

const mm = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const share = (value: number) => `${Math.round(value * 100)} %`;

/** Zuschnittliste und Aufteilung der Platten für alle Möbel nach Maß. */
export function CuttingPanel() {
  const { document, session } = useOpenProject();
  const [error, setError] = useState<string>();
  const settings = document.settings.cutting ?? DEFAULT_CUTTING;
  const groups = useMemo(() => cuttingOf(document, settings), [document, settings]);
  const nameOf = ({ materialId, slot }: CuttingGroup) =>
    (materialId && document.entities.materials[materialId]?.name) || SLOT_LABELS[slot] || slot;
  const change = (changes: Partial<CuttingSettings>) =>
    setError(
      attempt(() => session.execute({ type: 'setCutting', cutting: { ...settings, ...changes } })),
    );
  const changeBoard = (group: CuttingGroup, changes: Partial<BoardSettings>) =>
    change({ boards: { ...settings.boards, [group.key]: { ...group.board, ...changes } } });

  if (groups.length === 0)
    return (
      <p className="p-4 text-muted-foreground">
        Noch nichts zuzuschneiden. Die Liste entsteht aus Möbeln nach Maß im Modell.
      </p>
    );
  const { number, title } = projectOf(document);
  const save = (extension: '.csv' | '.pdf') => {
    setError(undefined);
    const name = `${number} ${title} Zuschnitt`;
    const content =
      extension === '.csv'
        ? writeCsv(cuttingRows(groups, nameOf))
        : writePdf(cuttingSheets(groups, `${number} ${title}`, nameOf), {
            title: name,
            at: new Date(),
          }).bytes;
    saveFile(safeFileName(name, extension), new Blob([content])).catch((reason: unknown) =>
      setError(messageOf(reason)),
    );
  };
  const disabled = !session.editable;
  const setting = (key: 'kerf' | 'trim' | 'edge', label: string, max: number) => (
    <label className="flex items-center justify-between gap-2">
      {label}
      <span>
        <CellInput
          label={label}
          value={settings[key]}
          max={max}
          disabled={disabled}
          onChange={(value) => change({ [key]: value ?? 0 })}
        />
      </span>
    </label>
  );

  return (
    <div className="grid content-start gap-4 p-4">
      <div className="grid gap-1.5">
        {setting('kerf', 'Sägeblatt mm', 20)}
        {setting('trim', 'Besäumen ringsum mm', 100)}
        {setting('edge', 'Kantenmaterial abziehen mm', 10)}
      </div>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => save('.csv')}>
          <DownloadIcon /> Zuschnittliste als Tabelle
        </Button>
        <Button size="sm" variant="outline" onClick={() => save('.pdf')}>
          <FileDownIcon /> Zuschnittplan als PDF
        </Button>
      </div>
      {groups.map((group) => {
        const name = `${nameOf(group)}, ${mm(group.thickness)} mm`;
        const { board, plans, parts, tooLarge } = group;
        return (
          <section key={group.key} aria-label={name} className="grid gap-2 border-t pt-3">
            <h2 className="font-medium">{name}</h2>
            <div className="flex flex-wrap items-center gap-2">
              Platte
              <span>
                <CellInput
                  label={`Plattenlänge, ${name}`}
                  value={board.length}
                  min={100}
                  max={10_000}
                  disabled={disabled}
                  onChange={(length) => length && changeBoard(group, { length })}
                />
              </span>
              ×
              <span>
                <CellInput
                  label={`Plattenbreite, ${name}`}
                  value={board.width}
                  min={100}
                  max={10_000}
                  disabled={disabled}
                  onChange={(width) => width && changeBoard(group, { width })}
                />
              </span>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={board.grain}
                  disabled={disabled}
                  onChange={(event) => changeBoard(group, { grain: event.target.checked })}
                />
                Maserung längs
              </label>
            </div>
            <p data-testid="cutting-result">
              {plans.length} {plans.length === 1 ? 'Platte' : 'Platten'}, zu {share(group.used)}{' '}
              genutzt. Kantenmaterial {mm(group.edging)} m.
            </p>
            {tooLarge.length > 0 && (
              <p role="alert" className="text-destructive">
                Passt auf keine Platte: Nr. {tooLarge.join(', ')}
              </p>
            )}
            <Boards plans={plans} board={board} name={name} />
            <Positions parts={parts} />
          </section>
        );
      })}
      <p className="text-muted-foreground">
        Alle Schnitte laufen von Kante zu Kante. Die Aufteilung ist gut, aber nicht beweisbar die
        sparsamste. Vor dem Zuschnitt bitte die Maße prüfen.
      </p>
    </div>
  );
}

/** So viele Platten stehen zuerst da. Hunderte Zeichnungen auf einmal halten die App auf. */
const FIRST_BOARDS = 12;

interface BoardsProps {
  plans: readonly BoardPlan[];
  board: BoardSettings;
  name: string;
}
function Boards({ plans, board, name }: BoardsProps) {
  const [all, setAll] = useState(false);
  return (
    <>
      {plans.slice(0, all ? undefined : FIRST_BOARDS).map((plan, index) => (
        <BoardDrawing
          key={index}
          plan={plan}
          board={board}
          label={`${name}, Platte ${index + 1} von ${plans.length}`}
        />
      ))}
      {!all && plans.length > FIRST_BOARDS && (
        <Button
          size="sm"
          variant="outline"
          className="justify-self-start"
          onClick={() => setAll(true)}
        >
          Alle {plans.length} Platten zeigen
        </Button>
      )}
    </>
  );
}

function Positions({ parts }: Pick<CuttingGroup, 'parts'>) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer">{parts.length} Positionen</summary>
      {open && (
        <table className="mt-1 w-full text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="font-medium">Nr.</th>
              <th className="font-medium">Teil</th>
              <th className="text-right font-medium">Anzahl</th>
              <th className="text-right font-medium">Zuschnitt mm</th>
            </tr>
          </thead>
          <tbody>
            {parts.map((part) => (
              <tr key={part.position} className="border-t align-top">
                <td className="py-1 pr-2">{part.position}</td>
                <td className="py-1">
                  {part.furniture}, {part.label}
                  {part.edges && (
                    <span className="block text-xs text-muted-foreground">
                      Kanten: {describeEdges(part.edges)}
                    </span>
                  )}
                </td>
                <td className="py-1 text-right tabular-nums">{part.count}</td>
                <td className="py-1 text-right whitespace-nowrap tabular-nums">
                  {part.cut.map(mm).join(' × ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}

interface DrawingProps {
  plan: BoardPlan;
  board: BoardSettings;
  label: string;
}
function BoardDrawing({ plan, board: { length, width }, label }: DrawingProps) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${length} ${width}`}
      className="w-full border bg-muted"
      data-testid="board-plan"
    >
      {plan.parts.map((part, index) => {
        // Der Nullpunkt der Platte liegt unten links, der des Bildes oben links.
        const [x, y] = [part.x, width - part.y - part.width];
        const upright = part.length < part.width;
        const size = Math.min(70, Math.min(part.length, part.width) * 0.6);
        const [cx, cy] = [x + part.length / 2, y + part.width / 2];
        return (
          <g key={index}>
            <rect
              x={x}
              y={y}
              width={part.length}
              height={part.width}
              className="fill-background stroke-foreground"
              strokeWidth={Math.max(length, width) / 500}
            />
            <text
              x={cx}
              y={cy}
              fontSize={size}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-foreground"
              {...(upright && { transform: `rotate(-90 ${cx} ${cy})` })}
            >
              {part.position}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const cuttingRows = (
  groups: readonly CuttingGroup[],
  nameOf: (group: CuttingGroup) => string,
): Cell[][] => [
  [
    'Nr.',
    'Material',
    'Dicke mm',
    'Möbel',
    'Teil',
    'Anzahl',
    'Länge Zuschnitt mm',
    'Breite Zuschnitt mm',
    'Länge fertig mm',
    'Breite fertig mm',
    'Kanten lang',
    'Kanten kurz',
    'Maserung',
  ],
  ...groups.flatMap((group) =>
    group.parts.map((part) => [
      part.position,
      nameOf(group),
      group.thickness,
      part.furniture,
      part.label,
      part.count,
      ...part.cut,
      ...part.finished,
      part.edges?.long ?? 0,
      part.edges?.short ?? 0,
      group.board.grain ? 'längs' : 'nein',
    ]),
  ),
];
