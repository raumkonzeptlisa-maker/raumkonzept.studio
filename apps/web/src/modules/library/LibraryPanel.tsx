import { newId, type LevelPlan } from '@interior-studio/core';
import { FileError } from '@interior-studio/io';
import { ArmchairIcon, LinkIcon, PaintRollerIcon, ImagePlusIcon } from 'lucide-react';
import { useState } from 'react';
import { libraryHref } from '@/app/route';
import { attempt } from '@/app/texts';
import { registerFailure } from '@/modules/clients/places';
import { addToBoard, useActiveBoard } from '@/modules/boards/board-state';
import { CatalogDialog } from '@/modules/catalog/CatalogDialog';
import { useAddBody } from '@/modules/model/AddBox';
import { usePlan } from '@/modules/plan/plan-state';
import type { Selection } from '@/modules/plan/tools';
import { fileFailure } from '@/modules/projects/files';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { ContentImage } from './ContentImage';
import type { LibraryPlace } from './places';
import { priceLabel, useProducts } from './ProductList';
import {
  copyContent,
  definitionOf,
  elevationOf,
  lightOf,
  materialOf,
  productFor,
  useProjectPlace,
  variantColors,
  type ProductRecord,
} from './project-library';

/** Sucht in der Bibliothek und holt Artikel in das Projekt. */
export function LibraryPanel() {
  const { studio } = useOpenProject();
  const { session, plan } = usePlan();
  const place = useProjectPlace();
  const [text, setText] = useState('');
  const { data, failure, showMore } = useProducts(place, { text, category: '', archived: false });
  if (!place || (!data && failure !== undefined))
    return (
      <p className="p-4 text-muted-foreground">
        {failure !== undefined && `${failure} `}
        {studio && 'Die Bibliothek dieses Projekts liegt im Studio und braucht eine Verbindung.'}
      </p>
    );
  return (
    <div className="grid content-start gap-3 p-4">
      <Input
        type="search"
        aria-label="In der Bibliothek suchen"
        placeholder="Name, Hersteller oder Nummer"
        maxLength={200}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {place.can('product', 'edit') &&
        (plan && session.editable ? (
          <PlacingSearch place={place} plan={plan} />
        ) : (
          <CatalogDialog place={place} />
        ))}
      {data?.total === 0 && (
        <p className="text-muted-foreground">
          {text.trim() === '' ? 'Die Bibliothek ist noch leer.' : 'Kein Artikel passt dazu.'}{' '}
          <a href={libraryHref(place.id)} className="underline">
            Bibliothek öffnen
          </a>
        </p>
      )}
      <ul className="grid gap-3">
        {data?.records.map((record) => (
          <ProductCard key={record.id} place={place} record={record} />
        ))}
      </ul>
      {data && data.records.length < data.total && (
        <Button variant="outline" size="sm" className="justify-self-start" onClick={showMore}>
          Weitere anzeigen
        </Button>
      )}
    </div>
  );
}

/** Die Möbelsuche stellt einen Fund gleich auf, sofern die Ebene es zulässt. */
function PlacingSearch({ place, plan }: { place: LibraryPlace; plan: LevelPlan }) {
  const { add, blocked } = useAddBody(plan);
  const prepare = usePreparedBody(place);
  return (
    <CatalogDialog
      place={place}
      onTaken={async (record) => {
        if (blocked) return `In die Bibliothek übernommen, aber nicht aufgestellt. ${blocked}`;
        const { definition, product, elevation } = await prepare(record, undefined, plan);
        return attempt(() => add(definition, product, elevation));
      }}
    />
  );
}

/** Kopiert das Modell eines Artikels in das Projekt und liefert, was zum Aufstellen nötig ist. */
function usePreparedBody(place: LibraryPlace) {
  const { session, document, store, changed } = usePlan();
  return async (record: ProductRecord, variantId: string | undefined, plan: LevelPlan) => {
    const { fields } = record;
    if (fields.model) {
      await copyContent(store, document.projectId, place.register, fields.model);
      changed();
    }
    // Beim Kopieren kann sich das Projekt geändert haben, darum der neueste Stand.
    const now = session.getState().history.document;
    const { id, product } = productFor(now, record, variantId, place.orgId);
    return {
      definition: definitionOf(fields, variantId, id)!,
      product,
      elevation: elevationOf(fields, plan.level.height),
    };
  };
}

export function ProductCard({ place, record }: { place: LibraryPlace; record: ProductRecord }) {
  const { session, document, store, changed, plan, selection } = usePlan();
  const board = useActiveBoard();
  const prepare = usePreparedBody(place);
  const [variantId, setVariantId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const { fields } = record;
  const { image, variants } = fields;
  const disabled = busy || !session.editable;
  const target = plan && targetOf(plan, selection);

  const run = async (action: () => Promise<string | undefined>, done: string) => {
    setBusy(true);
    setNotice(undefined);
    try {
      const problem = await action();
      setNotice(problem ? { error: true, text: problem } : { error: false, text: done });
    } catch (error) {
      const text = error instanceof FileError ? fileFailure(error) : registerFailure(error);
      setNotice({ error: true, text });
    } finally {
      setBusy(false);
    }
  };
  /** Nach dem Kopieren einer Datei kann sich das Projekt geändert haben, darum der neueste Stand. */
  const current = () =>
    productFor(session.getState().history.document, record, variantId, place.orgId);
  const copy = async (file: typeof image) => {
    if (!file) return;
    await copyContent(store, document.projectId, place.register, file);
    changed();
  };
  const assign = () => {
    const { id, product } = current();
    const light = lightOf(fields);
    const added = product && { product };
    if (target!.light) {
      const changes = {
        productId: id,
        ...(light && {
          kind: light.kind,
          lumens: light.lumens,
          kelvin: light.kelvin,
          beam: light.beam,
        }),
      };
      session.execute({ type: 'updateLight', id: target!.id, changes, ...added });
      return;
    }
    // Die eigene Form bleibt. Ein Modell zeigt die Farbe der Ausführung nur, wenn es seines ist.
    const colors =
      target!.sha256 === undefined || target!.sha256 === fields.model?.sha256
        ? variantColors(fields, variantId, target!.kind)
        : {};
    const changes = { productId: id, ...(light && { light }), ...colors };
    session.execute({ type: 'updateDefinition', id: target!.id, changes, ...added });
  };
  const addMaterial = () =>
    run(async () => {
      await copy(fields.surface?.image ? image : null);
      const { id, product } = current();
      const material = materialOf(fields, variantId, id)!;
      if (
        Object.values(session.getState().history.document.entities.materials).some(
          ({ productId }) => productId === id,
        )
      )
        return 'Dieses Material gibt es im Projekt schon.';
      return attempt(() =>
        session.execute({ type: 'addMaterial', id: newId(), material, product }),
      );
    }, 'Als Material angelegt. Zuweisen lässt es sich in den Eigenschaften.');

  return (
    <li className="grid gap-2 border-b pb-3" data-testid="product-card">
      <div className="flex gap-3">
        {image && (
          <ContentImage
            register={place.register}
            sha256={image.sha256}
            alt=""
            className="size-14 shrink-0 rounded border object-cover"
          />
        )}
        <div className="min-w-0">
          <p className="font-medium wrap-anywhere">{fields.name}</p>
          <p className="text-muted-foreground wrap-anywhere">
            {[fields.manufacturer, fields.articleNumber].filter(Boolean).join(', ')}
          </p>
          <p className="tabular-nums">
            {priceLabel({
              ...fields,
              salesPrice:
                variants.find(({ id }) => id === variantId)?.salesPrice ?? fields.salesPrice,
            })}
          </p>
        </div>
      </div>
      {variants.length > 0 && (
        <NativeSelect
          size="sm"
          aria-label={`Ausführung von ${fields.name}`}
          value={variantId ?? ''}
          onChange={(event) => setVariantId(event.target.value || undefined)}
        >
          <NativeSelectOption value="">Ohne Ausführung</NativeSelectOption>
          {variants.map(({ id, name }) => (
            <NativeSelectOption key={id} value={id}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
      <div className="flex flex-wrap gap-1">
        {plan && fields.size && (
          <PlaceButton
            disabled={disabled}
            prepare={() => prepare(record, variantId, plan)}
            run={run}
          />
        )}
        {target && (
          <Button
            size="xs"
            variant="outline"
            disabled={disabled}
            title={`Gibt „${target.name}“ Nummer und Preis dieses Artikels`}
            onClick={() =>
              void run(
                () => Promise.resolve(attempt(() => assign())),
                `„${target.name}“ gehört jetzt zu diesem Artikel.`,
              )
            }
          >
            <LinkIcon />{' '}
            {target.light ? 'Der gewählten Leuchte zuordnen' : 'Dem gewählten Möbel zuordnen'}
          </Button>
        )}
        {fields.surface && (
          <Button
            size="xs"
            variant="outline"
            disabled={disabled}
            onClick={() => void addMaterial()}
          >
            <PaintRollerIcon /> Als Material
          </Button>
        )}
        {board && image && (
          <Button
            size="xs"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              void run(async () => {
                await copy(image);
                const { id, product } = current();
                return addToBoard(
                  session,
                  board.id,
                  { kind: 'image', sha256: image.sha256, productId: id },
                  product,
                );
              }, `Liegt auf „${board.title}“.`)
            }
          >
            <ImagePlusIcon /> Aufs Moodboard
          </Button>
        )}
      </div>
      {!fields.size && !fields.surface && (
        <p className="text-xs text-muted-foreground">
          Zum Aufstellen fehlen die Maße in der Bibliothek.
        </p>
      )}
      {notice && (
        <p
          role={notice.error ? 'alert' : 'status'}
          className={notice.error ? 'text-destructive' : ''}
        >
          {notice.text}
        </p>
      )}
    </li>
  );
}

/** Was gerade ausgewählt ist und einen Artikel bekommen kann. */
function targetOf(plan: LevelPlan, selection: Selection | undefined) {
  const [id, second] = selection?.ids ?? [];
  if (id === undefined || second !== undefined) return undefined;
  if (selection!.layer === 'lights') {
    const light = plan.lights.find((item) => item.id === id);
    return light && { light: true, id, name: light.name, kind: 'other' as const };
  }
  const definition = plan.bodies.find(({ placement }) => placement.id === id)?.definition;
  if (!definition || definition.kind === 'mesh') return undefined;
  return {
    light: false,
    id: definition.id,
    name: definition.name,
    kind: definition.kind === 'furniture' ? ('other' as const) : definition.kind,
    ...(definition.kind === 'model' && { sha256: definition.sha256 }),
  };
}

type Add = ReturnType<typeof useAddBody>['add'];
interface PlaceButtonProps {
  disabled: boolean;
  prepare: () => Promise<{
    definition: Parameters<Add>[0];
    product: Parameters<Add>[1];
    elevation: number;
  }>;
  run: (action: () => Promise<string | undefined>, done: string) => Promise<void>;
}
function PlaceButton({ disabled, prepare, run }: PlaceButtonProps) {
  const { plan } = usePlan();
  const { add, blocked, disabled: locked } = useAddBody(plan!);
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={disabled || locked}
      title={blocked}
      onClick={() =>
        void run(async () => {
          const { definition, product, elevation } = await prepare();
          return attempt(() => add(definition, product, elevation));
        }, `Aufgestellt in ${plan!.level.name}.`)
      }
    >
      <ArmchairIcon /> Aufstellen
    </Button>
  );
}
