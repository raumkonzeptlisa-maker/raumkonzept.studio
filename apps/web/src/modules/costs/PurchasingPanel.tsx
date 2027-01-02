import {
  formatMoney,
  needsOf,
  newId,
  nextOrderNumber,
  ordersFrom,
  ordersOf,
  type Need,
} from '@interior-studio/core';
import { PlusIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { UNIT_LABELS } from '@/modules/library/labels';
import { useProjectPlace } from '@/modules/library/project-library';
import { findAll } from '@/modules/library/registers';
import { localDay } from '@/modules/planning/agenda';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { day, orderStatus } from './cost-labels';
import { OrderDetail } from './OrderDetail';
import { PurchasingHidden } from './PurchasingHidden';
import { RunNotice } from './RunNotice';
import { useCalculation } from './use-calculation';
import { useOrders } from './use-orders';
import { useRun } from './use-run';

const amount = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

/** Was noch zu kaufen ist, und alle Bestellungen des Projekts. */
export function PurchasingPanel() {
  const { document, session, studio } = useOpenProject();
  const place = useProjectPlace();
  const { offer, loaded } = useCalculation(place, document);
  const { data, failure, refresh } = useOrders(place, document);
  const { busy, notice, run } = useRun(refresh);
  const [open, setOpen] = useState<string>();
  /** Abgewählte Zeilen. So ist Neues von selbst dabei. */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  // Liste und Bestellung beginnen oben, auch wenn die Ansicht davor weit gerollt war.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => void top.current?.parentElement?.scrollTo(0, 0), [open]);
  const needs = useMemo(() => {
    if (!data) return [];
    const own = data.orders.filter(({ left }) => !left);
    return needsOf(document, offer, data.purchases, ordersOf(own));
  }, [data, document, offer]);

  if (place && !place.can('order', 'read')) return <PurchasingHidden what="Bestellungen" />;
  if (!place || !data || !loaded) {
    if (place && failure === undefined) return null;
    return (
      <p className="p-4 text-muted-foreground">
        {failure !== undefined && `${failure} `}
        {studio &&
          'Die Bestellungen dieses Projekts liegen im Studio und brauchen eine Verbindung.'}
      </p>
    );
  }
  const { register } = place;
  const canEdit = place.can('order', 'edit') && session.editable;
  const chosen = needs.filter((need) => need.open > 0 && !skipped.has(need.key));
  const surplus = needs.filter((need) => need.surplus > 0);
  const numbers = async () => (await findAll(register, 'order')).map(({ fields }) => fields.number);
  const create = () =>
    run(async () => {
      const taken = await numbers();
      const sender = (await register.find('sender', { limit: 1, offset: 0 })).records[0]?.fields;
      const { number, title } = projectOf(document);
      const now = new Date();
      const orders = ordersFrom(
        chosen,
        {
          projectId: document.projectId,
          date: localDay(now),
          project: `${number} ${title}`.slice(0, 300),
          sender: sender ?? null,
        },
        () => {
          const next = nextOrderNumber(taken, now.getFullYear());
          taken.push(next);
          return next;
        },
      );
      const records = orders.map((fields) => ({ id: newId(), version: 0, fields }));
      await register.save('order', records);
      if (records.length === 1) setOpen(records[0]!.id);
      return records.length === 1
        ? undefined
        : `${records.length} Entwürfe angelegt, je Lieferant einer.`;
    });
  const selected = data.orders.find(({ id }) => id === open);
  if (selected)
    return (
      <div ref={top} className="grid content-start gap-3 p-4">
        <RunNotice notice={notice} />
        <OrderDetail
          key={`${selected.id} ${selected.version}`}
          record={selected}
          place={place}
          canEdit={canEdit && !selected.left}
          busy={busy}
          run={run}
          onClose={() => setOpen(undefined)}
        />
      </div>
    );

  return (
    <div ref={top} className="grid content-start gap-4 p-4">
      <RunNotice notice={notice} />
      {surplus.length > 0 && (
        <div role="status" className="grid gap-1 rounded-md border border-warning p-3">
          <p className="font-medium">Mehr bestellt, als im Projekt vorgesehen ist</p>
          <ul className="list-disc pl-5">
            {surplus.map(({ key, text, surplus: count, unit }) => (
              <li key={key}>
                {text}: {amount.format(count)} {UNIT_LABELS[unit]} zu viel
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            Die Bestellung bleibt unverändert. Ob sie sich noch ändern lässt, weiß der Lieferant.
          </p>
        </div>
      )}
      <section aria-label="Bedarf" className="grid gap-2">
        <h2 className="font-medium">Bedarf</h2>
        {needs.length === 0 ? (
          <p className="text-muted-foreground">
            Noch nichts zu kaufen. Der Bedarf entsteht aus Artikeln im Projekt und aus dem Material
            für Möbel nach Maß.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left" data-testid="needs">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-medium">Was</th>
                  <th className="text-right font-medium">Bedarf</th>
                  <th className="text-right font-medium">Bestellt</th>
                  <th className="text-right font-medium">Geliefert</th>
                  <th className="text-right font-medium">Bestellen</th>
                </tr>
              </thead>
              <tbody>
                {needs.map((need) => (
                  <NeedRow
                    key={need.key}
                    need={need}
                    disabled={!canEdit || need.open === 0}
                    checked={need.open > 0 && !skipped.has(need.key)}
                    onToggle={() =>
                      setSkipped((before) => {
                        const next = new Set(before);
                        if (!next.delete(need.key)) next.add(need.key);
                        return next;
                      })
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canEdit && chosen.length > 0 && (
          <Button
            size="sm"
            className="justify-self-start"
            disabled={busy}
            onClick={() => void create()}
          >
            <PlusIcon /> Bestellung anlegen
          </Button>
        )}
      </section>

      <section aria-label="Bestellungen" className="grid gap-1">
        <h2 className="font-medium">Bestellungen</h2>
        {data.orders.length === 0 && <p className="text-muted-foreground">Noch keine.</p>}
        <ul className="grid gap-1">
          {data.orders.map(({ id, fields, left }) => (
            <li key={id}>
              <Button
                variant="ghost"
                size="sm"
                className="h-auto w-full justify-between py-1.5"
                onClick={() => setOpen(id)}
              >
                <span className="text-left">
                  {fields.number}, {fields.supplier}
                  <span className="block text-xs text-muted-foreground">
                    {day(fields.date)}, {orderStatus(fields)}
                    {fields.status === 'ordered' &&
                      fields.expectedOn &&
                      `, zugesagt für ${day(fields.expectedOn)}`}
                    {left && ', nur auf diesem Gerät'}
                  </span>
                </span>
                <span className="tabular-nums">{formatMoney(fields.net)}</span>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

interface RowProps {
  need: Need;
  disabled: boolean;
  checked: boolean;
  onToggle: () => void;
}
function NeedRow({ need, disabled, checked, onToggle }: RowProps) {
  const unit = UNIT_LABELS[need.unit];
  const cell = 'py-1.5 pr-3 text-right whitespace-nowrap tabular-nums';
  return (
    <tr className="border-b align-top">
      <td className="py-1.5 pr-3">
        <span className="font-medium wrap-anywhere">{need.text}</span>
        <span className="block text-muted-foreground wrap-anywhere">
          {[need.detail, need.articleNumber && `Art.-Nr. ${need.articleNumber}`, need.supplier]
            .filter(Boolean)
            .join(', ')}
        </span>
        {need.price === undefined ? (
          <span className="block text-warning">Einkaufspreis fehlt</span>
        ) : (
          <span className="block text-muted-foreground tabular-nums">
            {formatMoney(Math.round(need.price * 100))} netto{need.unit !== 'flat' && ` je ${unit}`}
          </span>
        )}
      </td>
      <td className={cell}>
        {amount.format(need.needed)} {unit}
      </td>
      <td className={cell}>
        {amount.format(need.ordered)}
        {need.drafted > 0 && (
          <span className="block text-xs text-muted-foreground">
            {amount.format(need.drafted)} im Entwurf
          </span>
        )}
      </td>
      <td className={cell}>{amount.format(need.received)}</td>
      <td className="py-1.5 text-right">
        <input
          type="checkbox"
          aria-label={`${need.text} bestellen`}
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
        />
      </td>
    </tr>
  );
}
