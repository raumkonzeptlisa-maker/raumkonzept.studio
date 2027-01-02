import { without } from './without';
import {
  newId,
  productFieldsSchema,
  sameFields,
  UNITS,
  type ProductFields,
  type Purchase,
  type RecordFile,
} from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import type { MeshSetup } from '@interior-studio/render/mesh-file';
import { BoxIcon, ImageIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { registerFailure } from '@/modules/clients/places';
import type { OpenedMesh } from '@/modules/model/MeshImportDialog';
import { MODEL_ACCEPT } from '@/modules/model/model-accept';
import type { ReadyModel } from '@/modules/model/model-source';
import { fileFailure, hasPreview } from '@/modules/projects/files';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import { ContentImage } from './ContentImage';
import { DecimalField } from './DecimalField';
import { UNIT_LABELS } from './labels';
import { LightSection } from './LightSection';
import { useLibraryModelParts } from './model-parts';

interface Props {
  register: RecordRegister;
  fields: ProductFields;
  /** Fehlt, wenn die Person Einkaufspreise nicht sehen darf. */
  purchase: Purchase | undefined;
  submitLabel: string;
  readOnly: boolean;
  onSubmit: (fields: ProductFields, purchase: Purchase | undefined) => Promise<void>;
  onEdit: () => void;
  extra?: ReactNode;
}

const MeshImportDialog = lazy(async () => ({
  default: (await import('@/modules/model/MeshImportDialog')).MeshImportDialog,
}));

const DEFAULT_SURFACE = { color: '#b8a88f', roughness: 0.8, metalness: 0, image: null };
const PROBLEMS: Record<string, string> = {
  name: 'Ein Name ist nötig.',
  link: 'Ein Link beginnt mit https:// oder http://.',
  size: 'Nötig sind alle drei Maße, von 1 bis 100.000 mm.',
  license: 'Bitte angeben, woher Bild oder Modell stammen und was damit erlaubt ist.',
  variants: 'Jede Ausführung braucht einen Namen und einen lesbaren Preis.',
  surface: 'Die Maße des Bildes sind nicht lesbar.',
  salesPrice: 'Der Preis ist nicht lesbar.',
  light: 'Die Angaben zum Licht sind unvollständig oder zu groß.',
};

const withoutPart = ({ modelPart: _, ...fields }: ProductFields): ProductFields => fields;

export function ProductForm(props: Props) {
  const { register, submitLabel, readOnly, onSubmit, onEdit, extra } = props;
  const [fields, setFields] = useState(props.fields);
  const [purchase, setPurchase] = useState(props.purchase);
  // Drei einzelne Werte, denn beim Tippen fehlen zeitweise welche.
  const [size, setSize] = useState<(number | null)[]>(props.fields.size ?? [null, null, null]);
  const [opened, setOpened] = useState<OpenedMesh>();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const change = (changes: Partial<ProductFields>) => {
    setFields((before) => ({ ...before, ...changes }));
    onEdit();
  };
  const changePurchase = (changes: Partial<Purchase>) => {
    setPurchase((before) => before && { ...before, ...changes });
    onEdit();
  };
  const changeVariant = (id: string, changes: Partial<ProductFields['variants'][number]>) =>
    change({
      variants: fields.variants.map((variant) =>
        variant.id === id ? { ...variant, ...changes } : variant,
      ),
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const whole = size.some((value) => value !== null) ? size : null;
    const result = productFieldsSchema.safeParse({ ...fields, size: whole });
    const prices = [purchase?.price ?? null, ...Object.values(purchase?.variants ?? {})];
    const found: Record<string, string> = {};
    if (!result.success)
      for (const { path } of result.error.issues) {
        const key = String(path[0]);
        found[key] = PROBLEMS[key] ?? 'Ein Text ist zu lang.';
      }
    if (prices.some((price) => Number.isNaN(price))) found.purchase = PROBLEMS.salesPrice!;
    setErrors(found);
    if (!result.success || Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const known = new Set(result.data.variants.map(({ id }) => id));
      const own = purchase && {
        ...purchase,
        supplier: purchase.supplier.trim(),
        variants: Object.fromEntries(
          Object.entries(purchase.variants).filter(([id]) => known.has(id)),
        ),
      };
      await onSubmit(result.data, own && !sameFields(own, props.purchase) ? own : undefined);
    } catch (error) {
      setErrors({ form: registerFailure(error) });
    } finally {
      setBusy(false);
    }
  };

  const keep = async (kind: 'image' | 'model', name: string, content: Blob) => {
    const file: RecordFile = {
      sha256: await register.upload(content),
      size: content.size,
      name: name.slice(-200),
    };
    change({ [kind]: file });
    // Ein anderes Modell hat andere Teile.
    if (kind === 'model') setFields(withoutPart);
  };
  const keepModel = async ({ name, content, size: measured }: ReadyModel) => {
    await keep('model', `${name}.glb`, content);
    if (size.every((value) => value === null))
      setSize(measured.map((value) => Math.max(1, Math.round(value))));
  };
  /** Die Meldungen zu Modellen brauchen die 3D-Bibliothek. Sie lädt nur, wer ein Modell wählt. */
  const attempt = async (kind: 'image' | 'model', action: () => Promise<void>) => {
    setBusy(true);
    setErrors({});
    try {
      await action();
    } catch (error) {
      const describe =
        kind === 'image'
          ? fileFailure
          : (await import('@/modules/model/model-errors')).modelFailure;
      setErrors({ files: describe(error) });
    } finally {
      setBusy(false);
    }
  };
  const attach = (kind: 'image' | 'model', event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    const [file] = files;
    if (!file) return;
    void attempt(kind, async () => {
      if (kind === 'model') {
        const { openModelFiles } = await import('@/modules/model/model-source');
        const source = await openModelFiles(files);
        if ('opened' in source) setOpened(source.opened);
        else await keepModel(source.ready);
        return;
      }
      if (!hasPreview(file.name)) throw new Error('Möglich sind Bilder als JPG, PNG oder WebP.');
      const bitmap = await createImageBitmap(file).catch(() => undefined);
      if (!bitmap) throw new Error('Die Bilddatei ist beschädigt.');
      bitmap.close();
      await keep('image', file.name, file);
    });
  };
  const acceptMesh = (mesh: OpenedMesh, setup: MeshSetup) =>
    void attempt('model', async () => {
      const { acceptOpened } = await import('@/modules/model/model-source');
      await keepModel(await acceptOpened(mesh, setup));
      setOpened(undefined);
    });

  const text = (
    key: 'name' | 'manufacturer' | 'articleNumber' | 'category' | 'link' | 'license',
    label: string,
    maxLength = 200,
    type = 'text',
  ) => (
    <Field label={label} error={errors[key]}>
      {(control) => (
        <Input
          type={type}
          maxLength={maxLength}
          autoComplete="off"
          readOnly={readOnly}
          value={fields[key]}
          onChange={(event) => change({ [key]: event.target.value })}
          {...control}
        />
      )}
    </Field>
  );
  const { surface, image, model, modelPart, variants } = fields;
  const colored = variants.some(({ color }) => color !== '');
  const parts = useLibraryModelParts(register, colored ? model : null);
  const grid = 'grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4';

  return (
    <>
      <form noValidate className="grid max-w-4xl gap-6" onSubmit={(event) => void submit(event)}>
        <div className={grid}>
          {text('name', 'Name')}
          {text('manufacturer', 'Hersteller')}
          {text('articleNumber', 'Artikelnummer', 100)}
          {text('category', 'Kategorie', 100)}
          {text('link', 'Link zum Produkt', 2000, 'url')}
        </div>
        <div className={grid}>
          <Field label="Einheit">
            {(control) => (
              <NativeSelect
                value={fields.unit}
                disabled={readOnly}
                onChange={(event) => change({ unit: event.target.value as ProductFields['unit'] })}
                {...control}
              >
                {UNITS.map((unit) => (
                  <NativeSelectOption key={unit} value={unit}>
                    {UNIT_LABELS[unit]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </Field>
          <DecimalField
            label="Verkaufspreis netto in €"
            value={fields.salesPrice}
            money
            disabled={readOnly}
            onChange={(salesPrice) => change({ salesPrice })}
          />
          {purchase && (
            <>
              <DecimalField
                label="Einkaufspreis netto in €"
                value={purchase.price}
                money
                disabled={readOnly}
                onChange={(price) => changePurchase({ price })}
              />
              <Field label="Lieferant">
                {(control) => (
                  <Input
                    maxLength={200}
                    autoComplete="off"
                    readOnly={readOnly}
                    value={purchase.supplier}
                    onChange={(event) => changePurchase({ supplier: event.target.value })}
                    {...control}
                  />
                )}
              </Field>
            </>
          )}
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">Maße in mm</legend>
          <div className={grid}>
            {['Breite', 'Tiefe', 'Höhe'].map((label, axis) => (
              <DecimalField
                key={label}
                label={label}
                value={size[axis] ?? null}
                min={1}
                max={100_000}
                disabled={readOnly}
                onChange={(value) => {
                  setSize((before) => before.map((old, index) => (index === axis ? value : old)));
                  onEdit();
                }}
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Mit Maßen lässt sich der Artikel im Grundriss und im Modell aufstellen.
          </p>
        </fieldset>

        <fieldset className="grid justify-items-start gap-3">
          <legend className="mb-2 font-medium">Ausführungen</legend>
          {variants.length > 0 && (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-2xl text-left">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="font-medium">Name</th>
                    <th className="font-medium">Artikelnummer</th>
                    <th className="font-medium">Farbe</th>
                    <th className="font-medium">Verkaufspreis in €</th>
                    {purchase && <th className="font-medium">Einkaufspreis in €</th>}
                    <td />
                  </tr>
                </thead>
                <tbody>
                  {variants.map((variant, index) => {
                    const nth = `der Ausführung ${index + 1}`;
                    return (
                      <tr key={variant.id}>
                        <td className="py-1 pr-2">
                          <Input
                            aria-label={`Name ${nth}`}
                            maxLength={200}
                            readOnly={readOnly}
                            value={variant.name}
                            onChange={(event) =>
                              changeVariant(variant.id, { name: event.target.value })
                            }
                          />
                        </td>
                        <td className="pr-2">
                          <Input
                            aria-label={`Artikelnummer ${nth}`}
                            maxLength={100}
                            readOnly={readOnly}
                            value={variant.articleNumber}
                            onChange={(event) =>
                              changeVariant(variant.id, { articleNumber: event.target.value })
                            }
                          />
                        </td>
                        <td className="pr-2">
                          <span className="flex items-center gap-1">
                            <input
                              type="color"
                              aria-label={`Farbe ${nth}`}
                              disabled={readOnly}
                              className="h-7 w-10 rounded border border-input bg-transparent"
                              value={variant.color || '#ffffff'}
                              onChange={(event) =>
                                changeVariant(variant.id, { color: event.target.value })
                              }
                            />
                            {variant.color === '' ? (
                              <span className="text-xs text-muted-foreground">keine</span>
                            ) : (
                              !readOnly && (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => changeVariant(variant.id, { color: '' })}
                                >
                                  ohne
                                </Button>
                              )
                            )}
                          </span>
                        </td>
                        <td className="w-32 pr-2">
                          <DecimalField
                            bare
                            money
                            label={`Verkaufspreis ${nth}`}
                            placeholder="wie oben"
                            value={variant.salesPrice}
                            disabled={readOnly}
                            onChange={(salesPrice) => changeVariant(variant.id, { salesPrice })}
                          />
                        </td>
                        {purchase && (
                          <td className="w-32 pr-2">
                            <DecimalField
                              bare
                              money
                              label={`Einkaufspreis ${nth}`}
                              placeholder="wie oben"
                              value={purchase.variants[variant.id] ?? null}
                              disabled={readOnly}
                              onChange={(price) => {
                                const others = without(purchase.variants, variant.id);
                                changePurchase({
                                  variants:
                                    price === null ? others : { ...others, [variant.id]: price },
                                });
                              }}
                            />
                          </td>
                        )}
                        <td>
                          {!readOnly && (
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              aria-label={`${variant.name || `Ausführung ${index + 1}`} entfernen`}
                              onClick={() =>
                                change({ variants: variants.filter(({ id }) => id !== variant.id) })
                              }
                            >
                              <Trash2Icon />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {variants.length === 0 && readOnly && <p className="text-muted-foreground">Keine</p>}
          {!readOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={variants.length >= 200}
              onClick={() =>
                change({
                  variants: [
                    ...variants,
                    { id: newId(), name: '', articleNumber: '', color: '', salesPrice: null },
                  ],
                })
              }
            >
              <PlusIcon /> Ausführung hinzufügen
            </Button>
          )}
          {errors.variants && <p className="text-xs text-destructive">{errors.variants}</p>}
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className="mb-2 font-medium">Bild, Modell und Oberfläche</legend>
          {image && (
            <ContentImage
              register={register}
              sha256={image.sha256}
              alt={`Bild zu ${fields.name}`}
              className="max-h-56 max-w-sm rounded-md border object-contain"
            />
          )}
          <div className="flex flex-wrap items-center gap-3">
            {(['image', 'model'] as const).map((kind) => {
              const file = fields[kind];
              const label = kind === 'image' ? 'Bild' : '3D-Modell';
              return (
                <span key={kind} className="flex items-center gap-2">
                  {!readOnly && (
                    <Button asChild variant="outline" size="sm">
                      <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ring">
                        {kind === 'image' ? <ImageIcon /> : <BoxIcon />}
                        {file ? `${label} ersetzen` : `${label} wählen`}
                        <input
                          type="file"
                          className="sr-only"
                          disabled={busy}
                          data-testid={`product-${kind}`}
                          accept={kind === 'image' ? '.jpg,.jpeg,.png,.webp' : MODEL_ACCEPT}
                          multiple={kind === 'model'}
                          onChange={(event) => attach(kind, event)}
                        />
                      </label>
                    </Button>
                  )}
                  {file && <span className="text-muted-foreground wrap-anywhere">{file.name}</span>}
                  {file && !readOnly && (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`${label} entfernen`}
                      onClick={() => {
                        change({
                          [kind]: null,
                          ...(kind === 'image' &&
                            surface && { surface: { ...surface, image: null } }),
                        });
                        if (kind === 'model') setFields(withoutPart);
                      }}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </span>
              );
            })}
          </div>
          {!readOnly && (
            <p className="text-xs text-muted-foreground">
              3D-Modelle aus GLB, GLTF, OBJ, STL, FBX, DAE, 3DS oder STEP. Zugehörige Bilder und
              Materialdateien bitte zusammen mit dem Modell auswählen.
            </p>
          )}
          {errors.files && !opened && (
            <p role="alert" className="text-destructive">
              {errors.files}
            </p>
          )}
          {model && colored && parts && parts.length > 0 && (
            <Field label="Teil des Modells mit der Farbe der Ausführung">
              {(control) => (
                <NativeSelect
                  value={modelPart ?? ''}
                  disabled={readOnly}
                  onChange={(event) =>
                    event.target.value
                      ? change({ modelPart: event.target.value })
                      : (change({}), setFields(withoutPart))
                  }
                  {...control}
                >
                  <NativeSelectOption value="">keines, Farben wie in der Datei</NativeSelectOption>
                  {parts.map((name) => (
                    <NativeSelectOption key={name} value={name}>
                      {name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            </Field>
          )}
          {(image ?? model) &&
            text('license', 'Herkunft und Nutzungsrecht von Bild und Modell', 500)}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={surface !== null}
              disabled={readOnly}
              onChange={(event) =>
                change({ surface: event.target.checked ? DEFAULT_SURFACE : null })
              }
            />
            Ist eine Oberfläche für Böden, Wände oder Möbel
          </label>
          {surface && (
            <div className={grid}>
              <Field label="Farbe">
                {(control) => (
                  <input
                    type="color"
                    disabled={readOnly}
                    className="h-8 w-14 rounded border border-input bg-transparent"
                    value={surface.color}
                    onChange={(event) =>
                      change({ surface: { ...surface, color: event.target.value } })
                    }
                    {...control}
                  />
                )}
              </Field>
              {(
                [
                  ['Glanz in %', 100 - surface.roughness * 100, 'roughness'],
                  ['Metall in %', surface.metalness * 100, 'metalness'],
                ] as const
              ).map(([label, value, key]) => (
                <DecimalField
                  key={key}
                  label={label}
                  value={Number.isNaN(value) ? NaN : Math.round(value)}
                  max={100}
                  required
                  disabled={readOnly}
                  onChange={(percent) => {
                    const share = (percent ?? 0) / 100;
                    change({
                      surface: { ...surface, [key]: key === 'roughness' ? 1 - share : share },
                    });
                  }}
                />
              ))}
              {image && (
                <label className="flex items-center gap-2 self-end pb-1.5">
                  <input
                    type="checkbox"
                    checked={surface.image !== null}
                    disabled={readOnly}
                    onChange={(event) =>
                      change({
                        surface: { ...surface, image: event.target.checked ? [1000, 1000] : null },
                      })
                    }
                  />
                  Das Bild zeigt die Oberfläche
                </label>
              )}
              {surface.image?.map((value, axis) => (
                <DecimalField
                  key={axis}
                  label={`${axis ? 'Höhe' : 'Breite'} des Bildes in Wirklichkeit, in mm`}
                  value={value}
                  min={1}
                  max={100_000}
                  required
                  disabled={readOnly}
                  onChange={(next) => {
                    const sides = [...surface.image!] as [number, number];
                    sides[axis] = next ?? NaN;
                    change({ surface: { ...surface, image: sides } });
                  }}
                />
              ))}
            </div>
          )}
        </fieldset>

        <LightSection
          light={fields.light ?? null}
          height={size[2] ?? null}
          error={errors.light}
          readOnly={readOnly}
          onChange={(light) => change({ light })}
        />

        <Field label="Beschreibung">
          {(control) => (
            <Textarea
              maxLength={5000}
              readOnly={readOnly}
              value={fields.description}
              onChange={(event) => change({ description: event.target.value })}
              {...control}
            />
          )}
        </Field>
        {(errors.form ?? Object.keys(errors).length > 0) && (
          <p role="alert" className="text-destructive">
            {errors.form ??
              (errors.size || errors.surface || errors.salesPrice || errors.purchase
                ? [errors.size, errors.surface, errors.salesPrice ?? errors.purchase]
                    .filter(Boolean)
                    .join(' ')
                : 'Bitte die markierten Angaben prüfen.')}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!readOnly && (
            <Button type="submit" disabled={busy}>
              {submitLabel}
            </Button>
          )}
          {extra}
        </div>
      </form>
      {/* Steht außerhalb, denn der Dialog hat ein eigenes Formular. */}
      {opened && (
        <Suspense>
          <MeshImportDialog
            opened={opened}
            busy={busy}
            error={errors.files}
            submitLabel="Übernehmen"
            onClose={() => setOpened(undefined)}
            onAccept={acceptMesh}
          />
        </Suspense>
      )}
    </>
  );
}
