import { formatMoney, type Command, type Product } from '@interior-studio/core';
import { useCallback, useState } from 'react';
import { useLoaded } from '@/app/use-loaded';
import {
  productFor,
  useProjectPlace,
  variantColors,
  type ProductRecord,
} from '@/modules/library/project-library';
import { usePlan } from '@/modules/plan/plan-state';
import { Button } from '@/ui/button';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import type { DefinitionChanges } from './BodyForm';

export type Assign = (
  changes: Pick<DefinitionChanges, 'productId' | 'color' | 'colors'>,
  product?: Extract<Command, { type: 'updateDefinition' }>['product'],
) => string | undefined;

interface Props {
  productId: string;
  /** Wie der Artikel gerade dargestellt wird. Danach richtet sich, was eine Ausführung ändert. */
  kind: 'box' | 'model' | 'other';
  disabled: boolean;
  assign: Assign;
}

/** Der Artikel hinter einem Möbel oder einer Leuchte. Die Ausführung lässt sich hier wechseln. */
export function ArticleForm({ productId, ...props }: Props) {
  const { document } = usePlan();
  const product = document.entities.products[productId];
  return product ? <Article key={product.sourceId} product={product} {...props} /> : null;
}

function Article({
  product,
  kind,
  disabled,
  assign,
}: Omit<Props, 'productId'> & { product: Product }) {
  const { session } = usePlan();
  const place = useProjectPlace();
  const [error, setError] = useState<string>();
  const { sourceId, variantId } = product;
  // Ein Artikel aus einer anderen Bibliothek bleibt, wie er ist.
  const own = place !== undefined && product.orgId === place.orgId;
  const load = useCallback(async (): Promise<ProductRecord | null> => {
    const query = { ids: [sourceId], limit: 1, offset: 0 };
    return (await place!.register.find('product', query)).records[0] ?? null;
  }, [place, sourceId]);
  const { data: record } = useLoaded(
    own ? `${place.id} ${sourceId}` : undefined,
    own ? load : undefined,
  );
  const variants = record?.fields.variants ?? [];
  const choose = (next: string | undefined) => {
    const { document } = session.getState().history;
    const { id, product: data } = productFor(document, record!, next, place?.orgId);
    setError(assign({ productId: id, ...variantColors(record!.fields, next, kind) }, data));
  };
  return (
    <fieldset className="grid justify-items-start gap-2">
      <legend className="mb-1 font-medium">Artikel</legend>
      <p className="wrap-anywhere" data-testid="article">
        {[
          product.name,
          product.manufacturer,
          product.articleNumber,
          product.salesPrice === undefined
            ? 'ohne Preis'
            : formatMoney(Math.round(product.salesPrice * 100)),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {variants.length > 0 ? (
        <label className="flex flex-wrap items-center gap-2">
          Ausführung
          <NativeSelect
            size="sm"
            value={variantId ?? ''}
            disabled={disabled}
            onChange={(event) => choose(event.target.value || undefined)}
          >
            <NativeSelectOption value="">Ohne Ausführung</NativeSelectOption>
            {variants.every(({ id }) => id !== variantId) && variantId !== undefined && (
              <NativeSelectOption value={variantId}>{product.variant}</NativeSelectOption>
            )}
            {variants.map(({ id, name }) => (
              <NativeSelectOption key={id} value={id}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ) : (
        product.variant && <p className="text-muted-foreground">Ausführung: {product.variant}</p>
      )}
      <Button
        variant="outline"
        size="xs"
        disabled={disabled}
        title="Das Möbel bleibt stehen, im Angebot fehlt danach sein Preis"
        onClick={() => setError(assign({ productId: null }))}
      >
        Artikel lösen
      </Button>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
