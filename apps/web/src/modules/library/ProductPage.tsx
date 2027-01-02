import {
  EMPTY_PRODUCT,
  EMPTY_PURCHASE,
  newId,
  sameFields,
  type ProductFields,
  type Purchase,
  type StoredRecord,
} from '@interior-studio/core';
import { ChevronLeftIcon } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { formatDateTime } from '@/app/format';
import { libraryHref, replaceRouteFrom } from '@/app/route';
import { API_ERRORS } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';
import { isConflict, registerFailure } from '@/modules/clients/places';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/notice';
import { ProductForm } from './ProductForm';
import type { LibraryPlace } from './places';

interface Loaded {
  product: StoredRecord<'product'> | undefined;
  purchase: StoredRecord<'purchase'> | undefined;
}

/** Ein Artikel zum Ansehen und Ändern. Ohne `id` ein neuer. */
export function ProductPage({ place, id }: { place: LibraryPlace; id: string | undefined }) {
  const { register } = place;
  const withPurchase = place.can('purchase', 'read');
  const load = useCallback(async (): Promise<Loaded> => {
    if (id === undefined) return { product: undefined, purchase: undefined };
    const query = { ids: [id], limit: 1, offset: 0 };
    const [products, purchases] = await Promise.all([
      register.find('product', query),
      withPurchase ? register.find('purchase', query) : undefined,
    ]);
    return { product: products.records[0], purchase: purchases?.records[0] };
  }, [register, id, withPurchase]);
  const { data, failure, refresh } = useLoaded(`${place.id} ${id}`, load);
  // Die Fassung, auf der das Formular beruht. Solange jemand tippt, tauscht sie niemand aus.
  const [base, setBase] = useState<Loaded>();
  const [edited, setEdited] = useState(false);
  const reached = useRef<number>(undefined);
  const [round, setRound] = useState(0);
  const [asking, setAsking] = useState(false);
  const [newProduct] = useState(newId);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string; fresh?: true }>();
  if (data && !edited && base !== data) {
    const same =
      base?.product?.version === data.product?.version &&
      base?.purchase?.version === data.purchase?.version;
    setBase(data);
    if (!same) setRound(round + 1);
  }
  const back = (
    <Button asChild variant="ghost" size="sm" className="justify-self-start">
      <a href={libraryHref(place.id)}>
        <ChevronLeftIcon /> Alle Artikel
      </a>
    </Button>
  );
  if (!base) return failure === undefined ? null : <p role="alert">{failure}</p>;
  const { product } = base;
  if (id !== undefined && !product)
    return (
      <>
        {back}
        <p role="alert">{API_ERRORS['not-found']}</p>
      </>
    );
  const canEdit = place.can('product', 'edit') && !product?.archived;

  const save = async (fields: ProductFields, purchase: Purchase | undefined) => {
    setNotice(undefined);
    const target = id ?? newProduct;
    try {
      const version = reached.current ?? product?.version ?? 0;
      await register.save('product', [{ id: target, version, fields }]);
      // Scheitert gleich der Einkaufspreis, beginnt der nächste Versuch bei dieser Fassung.
      reached.current = version + (reached.current || sameFields(fields, product?.fields) ? 0 : 1);
      if (purchase)
        await register.save('purchase', [
          { id: target, version: base.purchase?.version ?? 0, fields: purchase },
        ]);
    } catch (error) {
      if (isConflict(error) && id !== undefined) {
        setNotice({ kind: 'error', text: registerFailure(error), fresh: true });
        return;
      }
      throw error;
    }
    reached.current = undefined;
    setEdited(false);
    if (id === undefined)
      return replaceRouteFrom(libraryHref(place.id, 'neu'), libraryHref(place.id, target));
    await refresh();
    setNotice({
      kind: 'info',
      text: sameFields(fields, product?.fields)
        ? 'Gespeichert.'
        : 'Gespeichert. Projekte behalten ihre Fassung und bieten die neue an.',
    });
  };
  const run = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      setNotice({ kind: 'error', text: registerFailure(error) });
    }
  };

  return (
    <>
      {back}
      <div className="grid gap-1">
        <h2 className="text-xl font-semibold wrap-anywhere">
          {product ? product.fields.name : 'Artikel anlegen'}
        </h2>
        <p className="text-muted-foreground">
          Bibliothek: {place.label}
          {product && ` · geändert am ${formatDateTime(product.updatedAt)}`}
          {product?.archived && ' · archiviert'}
        </p>
      </div>
      {notice && (
        <Notice
          kind={notice.kind}
          onClose={() => setNotice(undefined)}
          actions={
            notice.fresh && (
              <Button
                size="sm"
                onClick={() => {
                  reached.current = undefined;
                  setEdited(false);
                  setNotice(undefined);
                  void refresh();
                }}
              >
                Neuen Stand laden
              </Button>
            )
          }
        >
          {notice.text}
          {notice.fresh && ' Beim Laden geht die eigene Eingabe verloren.'}
        </Notice>
      )}
      <ProductForm
        key={round}
        register={register}
        fields={product?.fields ?? EMPTY_PRODUCT}
        purchase={withPurchase ? (base.purchase?.fields ?? EMPTY_PURCHASE) : undefined}
        submitLabel={product ? 'Speichern' : 'Artikel anlegen'}
        readOnly={!canEdit}
        onSubmit={save}
        onEdit={() => setEdited(true)}
        extra={
          <>
            {product && place.can('product', 'edit') && (
              <Button
                type="button"
                variant="outline"
                disabled={edited}
                onClick={() =>
                  void run(async () => {
                    await register.archive(
                      'product',
                      product.id,
                      product.version,
                      !product.archived,
                    );
                    await refresh();
                  })
                }
              >
                {product.archived ? 'Aus dem Archiv holen' : 'Archivieren'}
              </Button>
            )}
            {product?.archived && place.can('product', 'remove') && (
              <Button type="button" variant="outline" onClick={() => setAsking(true)}>
                Endgültig löschen
              </Button>
            )}
          </>
        }
      />
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{product?.fields.name} endgültig löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Gelöscht werden auch Ausführungen, Preise, Bild und Modell in dieser Bibliothek.
              Projekte behalten ihre Kopie. Das lässt sich nicht rückgängig machen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void run(async () => {
                  if (!product) return;
                  await register.remove('product', product.id, product.version);
                  replaceRouteFrom(libraryHref(place.id, product.id), libraryHref(place.id));
                })
              }
            >
              Endgültig löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
