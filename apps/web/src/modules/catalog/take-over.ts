import { articleKey, EMPTY_PRODUCT, newId, type ProductFields } from '@interior-studio/core';
import {
  CatalogError,
  catalogPage,
  loadModelFiles,
  loadPreview,
  type RecordRegister,
} from '@interior-studio/io';
import { sizeOf, type MeshFile, type MeshSetup } from '@interior-studio/render/mesh-file';
import { Color, Mesh, type MeshStandardMaterial } from 'three';
import { proposedLight } from '@/modules/library/light-proposal';
import type { ProductRecord } from '@/modules/library/project-library';
import { acceptOpened, openModelFiles } from '@/modules/model/model-source';
import type { Offer } from './search';

const SOURCE = 'Poly Haven';
type Size = readonly [number, number, number];

/** Höchstens ein Prozent Unterschied, bei kleinen Stücken zwei Millimeter. */
const near = (a: Size, b: Size) =>
  a.every((value, axis) => Math.abs(value - b[axis]!) <= Math.max(2, b[axis]! * 0.01));

/**
 * Einzelne Modelle liegen in anderer Einheit vor oder um 90 Grad gedreht. Es gilt die Angabe der
 * Sammlung, sofern das Modell dann in allen drei Maßen dazu passt. Sonst bleibt es, wie es ist.
 */
export function setupFor([width, depth, height]: Size, listed: Size): MeshSetup {
  for (const factor of [1, 0.1, 0.01, 10, 100]) {
    const [w, d, h] = [width * factor, depth * factor, height * factor];
    if (near([w, d, h], listed)) return { unit: 1000 * factor, up: 'y' };
    if (near([d, w, h], listed)) return { unit: 1000 * factor, up: 'y', turn: -90 };
  }
  return { unit: 1000, up: 'y' };
}

/**
 * Die Durchsicht von Glas steckt bei Poly Haven in einem eigenen Bild, das in der glTF-Datei fehlt.
 * Ohne Ausgleich verdeckt eine schwarze Scheibe das Bild im Rahmen oder die Lampe im Schirm.
 */
export function clearGlass({ object }: Pick<MeshFile, 'object'>): void {
  object.traverse((item) => {
    if (!(item instanceof Mesh)) return;
    const own = item.material as MeshStandardMaterial | MeshStandardMaterial[];
    for (const material of Array.isArray(own) ? own : [own]) {
      if (!/_glass$/i.test(material.name) || material.opacity < 1) continue;
      Object.assign(material, {
        color: new Color('#e6eef0'),
        map: null,
        roughnessMap: null,
        metalnessMap: null,
        roughness: 0.1,
        metalness: 0,
        opacity: 0.2,
      });
    }
  });
}

/** Woran sich ein schon übernommenes Modell wiedererkennen lässt. */
const identity = (id: string) => ({ manufacturer: SOURCE, articleNumber: id });

export function fieldsFor(
  offer: Offer,
  size: Size,
  files: Pick<ProductFields, 'image' | 'model'>,
): ProductFields {
  const { id, title, kind, name, authors, size: listed } = offer;
  const notes = [`3D-Modell „${name}“ aus der freien Sammlung ${SOURCE}.`];
  if (!near(size, listed))
    notes.push('Die Maße stammen aus dem Modell. Die Sammlung nennt andere.');
  if (kind.mount) notes.push('Die Werte zum Licht sind ein Vorschlag, keine Angabe der Quelle.');
  const by = authors.length > 0 ? `, Urheber: ${authors.join(', ')}` : '';
  return {
    ...EMPTY_PRODUCT,
    ...identity(id),
    ...files,
    name: title,
    category: kind.label,
    description: notes.join(' '),
    link: catalogPage(id),
    size: size.map((value) => Math.max(1, Math.round(value))) as ProductFields['size'],
    ...(kind.mount && { light: proposedLight(size[2], kind.mount) }),
    license: `CC0 1.0, frei nutzbar. 3D-Modell und Bild von ${SOURCE}${by}`.slice(0, 500),
  };
}

/** Der Artikel zu einem Modell, falls es schon jemand übernommen hat. */
async function existing(register: RecordRegister, id: string): Promise<ProductRecord | undefined> {
  const articles = [articleKey(identity(id))!];
  return (await register.find('product', { articles, limit: 1, offset: 0 })).records[0];
}

/**
 * Legt zu einem Modell der Sammlung einen Artikel mit eigener Kopie an. Ist es schon da, entsteht
 * kein zweiter, auch nicht aus dem Archiv.
 */
export async function takeOver(
  register: RecordRegister,
  offer: Offer,
  onProgress: (share: number) => void,
): Promise<{ record: ProductRecord; known: boolean }> {
  const before = await existing(register, offer.id);
  if (before) {
    if (!before.archived) return { record: before, known: true };
    await register.archive('product', before.id, before.version, false);
    return { record: (await existing(register, offer.id)) ?? before, known: true };
  }
  const [files, image] = await Promise.all([
    loadModelFiles(offer.id, onProgress),
    loadPreview(offer.id),
  ]);
  const source = await openModelFiles(files);
  if (!('opened' in source) || source.opened.file.missing.length > 0)
    throw new CatalogError('unexpected');
  const { opened } = source;
  clearGlass(opened.file);
  const setup = setupFor(sizeOf(opened.file, { unit: 1000, up: 'y' }), offer.size);
  const model = await acceptOpened(opened, setup);
  const [modelSha, imageSha] = await Promise.all([
    register.upload(model.content),
    register.upload(image),
  ]);
  const fields = fieldsFor(offer, model.size, {
    model: { sha256: modelSha, size: model.content.size, name: `${offer.id}.glb` },
    image: { sha256: imageSha, size: image.size, name: image.name },
  });
  await register.save('product', [{ id: newId(), version: 0, fields }]);
  const record = await existing(register, offer.id);
  if (!record) throw new Error('Der Artikel ließ sich nicht anlegen.');
  return { record, known: false };
}
