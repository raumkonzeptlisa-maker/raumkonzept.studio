import {
  newId,
  productCopy,
  type BodyLight,
  type DefinitionData,
  type Material,
  type ProductFields,
  type ProjectDocument,
  type StoredRecord,
} from '@interior-studio/core';
import type { ProjectStore, RecordRegister } from '@interior-studio/io';
import { useOpenProject } from '@/modules/projects/project-context';
import { useLibraryPlaces } from './places';

export type ProductRecord = StoredRecord<'product'>;

/** Die Bibliothek eines Projekts: die des Studios, in dem es liegt, sonst die auf diesem Gerät. */
export function useProjectPlace() {
  const { store, studio } = useOpenProject();
  const places = useLibraryPlaces(store.records);
  return studio ? places.find(({ id }) => id === studio.orgId) : places[0];
}

/** Dieselbe Fassung liegt vielleicht schon im Projekt. Dann genügt ein Verweis. */
export function productFor(
  document: ProjectDocument,
  record: ProductRecord,
  variantId: string | undefined,
  orgId: string | undefined,
) {
  const data = productCopy(record, variantId, orgId);
  const known = Object.values(document.entities.products).find(
    (product) =>
      product.sourceId === data.sourceId &&
      product.rev === data.rev &&
      product.variantId === data.variantId,
  );
  const id = known?.id ?? newId();
  return { id, ...(!known && { product: { id, data } }) };
}

/** Kopiert Bild oder Modell in das Projekt, damit es ohne die Bibliothek vollständig bleibt. */
export async function copyContent(
  store: ProjectStore,
  projectId: string,
  register: RecordRegister,
  file: NonNullable<ProductFields['image']>,
): Promise<string> {
  const known = (await store.files.list(projectId)).some(({ sha256 }) => sha256 === file.sha256);
  if (!known) await store.files.add(projectId, file.name, await register.download(file.sha256));
  return file.sha256;
}

const NEUTRAL = '#b9b2a6';

/** Der Körper eines Artikels: sein Modell, sonst ein Quader in seinen Maßen. */
export function definitionOf(
  fields: ProductFields,
  variantId: string | undefined,
  productId: string,
): DefinitionData | undefined {
  const { name, size, model, modelPart, variants } = fields;
  if (!size) return undefined;
  const color = variants.find(({ id }) => id === variantId)?.color;
  const light = lightOf(fields);
  const common = { name, productId, size, ...(light && { light }) };
  return model
    ? {
        kind: 'model',
        ...common,
        sha256: model.sha256,
        ...(modelPart && color && { colors: { [modelPart]: color } }),
      }
    : { kind: 'box', ...common, color: color || NEUTRAL };
}

/** Was eine andere Ausführung am Aussehen ändert. */
export function variantColors(
  { modelPart, variants }: ProductFields,
  variantId: string | undefined,
  kind: 'box' | 'model' | 'other',
): { color?: string; colors?: Record<string, string | null> } {
  const color = variants.find(({ id }) => id === variantId)?.color;
  if (kind === 'box') return { color: color || NEUTRAL };
  return kind === 'model' && modelPart ? { colors: { [modelPart]: color || null } } : {};
}

/** Das Licht eines Artikels, wie es am Körper steht. */
export function lightOf({ light }: ProductFields): BodyLight | undefined {
  if (!light) return undefined;
  const { kind, lumens, kelvin, beam, height } = light;
  return { kind, lumens, kelvin, beam, height };
}

/** In welcher Höhe ein Artikel aufgestellt wird. */
export const elevationOf = ({ light, size }: ProductFields, ceiling: number): number =>
  light?.mount === 'ceiling' && size ? Math.max(0, ceiling - size[2]) : 0;

type MaterialData = Omit<Material, 'id' | 'type' | 'createdAt' | 'updatedAt'>;
export function materialOf(
  { name, surface, image, variants }: ProductFields,
  variantId: string | undefined,
  productId: string,
): MaterialData | undefined {
  if (!surface) return undefined;
  const variant = variants.find(({ id }) => id === variantId);
  const { roughness, metalness } = surface;
  return {
    name: variant ? `${name} ${variant.name}` : name,
    productId,
    color: variant?.color || surface.color,
    roughness,
    metalness,
    // Das Bild zeigt den Artikel selbst. Eine Ausführung mit eigener Farbe sähe damit falsch aus.
    ...(surface.image &&
      image &&
      !variant?.color && {
        image: { sha256: image.sha256, width: surface.image[0], height: surface.image[1] },
      }),
  };
}
