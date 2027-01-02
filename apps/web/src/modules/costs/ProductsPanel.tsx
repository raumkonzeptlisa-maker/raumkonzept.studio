import { formatMoney, productCopy, sameFields, type ProductData } from '@interior-studio/core';
import { RefreshCwIcon } from 'lucide-react';
import { useCallback, useState } from 'react';
import { libraryHref } from '@/app/route';
import { attempt } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';
import { findAll } from '@/modules/library/registers';
import { useProjectPlace, type ProductRecord } from '@/modules/library/project-library';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';

/** Artikel, wie sie im Projekt festgehalten sind, und ob es in der Bibliothek neuere gibt. */
export function ProductsPanel() {
  const { document, session } = useOpenProject();
  const place = useProjectPlace();
  const [error, setError] = useState<string>();
  const products = Object.values(document.entities.products);
  const ids = [...new Set(products.map(({ sourceId }) => sourceId))].sort().join(' ');
  const load = useCallback(async () => {
    const all: ProductRecord[] = [];
    const list = ids.split(' ').filter(Boolean);
    for (let from = 0; from < list.length; from += 100)
      all.push(
        ...(await findAll(place!.register, 'product', { ids: list.slice(from, from + 100) })),
      );
    return new Map(all.map((record) => [record.id, record]));
  }, [place, ids]);
  const { data, failure } = useLoaded(place && `${place.id} ${ids}`, place && load);

  if (products.length === 0)
    return (
      <p className="p-4 text-muted-foreground">
        Noch keine Artikel. Im Panel „Bibliothek“ lassen sie sich aufstellen oder als Material
        übernehmen.
      </p>
    );
  return (
    <div className="grid content-start gap-3 p-4">
      {failure !== undefined && <p className="text-muted-foreground">{failure}</p>}
      <ul className="grid gap-3">
        {products.map((product) => {
          // Ein Artikel aus einer anderen Bibliothek bleibt, wie er ist.
          const own = product.orgId === place?.orgId;
          const record = own ? data?.get(product.sourceId) : undefined;
          const gone =
            product.variantId !== undefined &&
            record?.fields.variants.every(({ id }) => id !== product.variantId);
          const next =
            record && !gone ? productCopy(record, product.variantId, place?.orgId) : undefined;
          return (
            <li key={product.id} className="grid justify-items-start gap-1 border-b pb-3">
              <span className="font-medium wrap-anywhere">
                {record ? (
                  <a href={libraryHref(place!.id, record.id)} className="underline">
                    {product.name}
                  </a>
                ) : (
                  product.name
                )}
                {product.variant && `, ${product.variant}`}
              </span>
              <span className="text-muted-foreground wrap-anywhere">
                {[
                  product.manufacturer,
                  product.articleNumber,
                  product.salesPrice === undefined
                    ? 'ohne Preis'
                    : formatMoney(Math.round(product.salesPrice * 100)),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {data && !record && (
                <span className="text-muted-foreground">
                  {own
                    ? 'In der Bibliothek gibt es diesen Artikel nicht mehr. Das Projekt behält ihn.'
                    : 'Stammt aus einer anderen Bibliothek.'}
                </span>
              )}
              {gone && (
                <span className="text-muted-foreground">
                  Diese Ausführung gibt es in der Bibliothek nicht mehr.
                </span>
              )}
              {next && next.rev > product.rev && (
                <>
                  <span className="text-warning">{describeChange(product, next)}</span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!session.editable}
                    title="Ersetzt Namen, Nummer, Preis und Maße. Das lässt sich rückgängig machen."
                    onClick={() =>
                      setError(
                        attempt(() =>
                          session.execute({
                            type: 'updateProduct',
                            id: product.id,
                            product: next,
                            ...(record!.fields.size && { size: record!.fields.size }),
                          }),
                        ),
                      )
                    }
                  >
                    <RefreshCwIcon /> Neuere Fassung übernehmen
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function describeChange(before: ProductData, next: ProductData): string {
  const money = (price: number | undefined) =>
    price === undefined ? 'ohne Preis' : formatMoney(Math.round(price * 100));
  const changes = [
    before.salesPrice !== next.salesPrice &&
      `Preis ${money(before.salesPrice)} → ${money(next.salesPrice)}`,
    before.name !== next.name && `Name „${next.name}“`,
    before.unit !== next.unit && 'Einheit',
    !sameFields(before.articleNumber, next.articleNumber) && `Nummer ${next.articleNumber}`,
  ].filter(Boolean);
  return `In der Bibliothek geändert: ${changes.join(', ') || 'Maße, Beschreibung oder Bild'}`;
}
