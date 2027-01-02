import { foldText } from '@interior-studio/core';
import type { CatalogModel } from '@interior-studio/io';
import { CATEGORIES, GROUPS, NAMES, TAGS, type Category } from './words';

/** Ein Modell der Sammlung, das die App anbietet. */
export interface Offer extends CatalogModel {
  /** Deutscher Name. */
  title: string;
  kind: Category;
  /** Hauptwörter: Die Suche findet sie auch mitten im Wort. */
  nouns: string[];
  /** Eigenschaften und englische Wörter: Hier zählt nur der Anfang. */
  traits: string[];
}

export function categoryOf(path: string): Category | undefined {
  let found: Category | undefined;
  for (const category of CATEGORIES)
    if (
      (path === category.path || path.startsWith(`${category.path}/`)) &&
      category.path.length > (found?.path.length ?? 0)
    )
      found = category;
  return found;
}

const isNoun = (word: string): boolean => /^\p{Lu}/u.test(word);
const wordsOf = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Nur was in die Innenplanung gehört, mit deutschen Namen und in deren Reihenfolge. */
export function offersFrom(models: readonly CatalogModel[]): Offer[] {
  return models
    .flatMap((model) => {
      const kind = categoryOf(model.category);
      if (!kind) return [];
      const title = Object.hasOwn(NAMES, model.id)
        ? NAMES[model.id]!
        : `${kind.one} „${model.name}“`;
      const english = new Set(
        [model.name, model.category, ...model.tags]
          .flatMap(wordsOf)
          .map((word) => word.toLowerCase()),
      );
      const translated = [...english].flatMap((word) =>
        Object.hasOwn(TAGS, word) ? wordsOf(TAGS[word]!) : [],
      );
      const german = [title, kind.label, kind.one, kind.group, kind.also ?? ''].flatMap(wordsOf);
      const all = [...german, ...translated];
      return [
        {
          ...model,
          title,
          kind,
          nouns: all.filter(isNoun).map(foldText),
          traits: [...all.filter((word) => !isNoun(word)).map(foldText), ...english],
        },
      ];
    })
    .sort(
      (a, b) =>
        GROUPS.indexOf(a.kind.group) - GROUPS.indexOf(b.kind.group) ||
        a.kind.label.localeCompare(b.kind.label, 'de') ||
        a.title.localeCompare(b.title, 'de', { numeric: true }),
    );
}

/** Ohne Endung, damit „Stühle“ den „Stuhl“ und „modernes“ das Wort „modern“ findet. */
function stem(word: string): string {
  const short = word.replace(/(en|er|es|em|e|n|s)$/, '');
  return short.length >= 4 ? short : word;
}

/** Wie gut ein Wort passt: 0 und 1 im Namen, 2 bei Kategorie oder Eigenschaft, sonst nicht. */
function fit({ title, name, nouns, traits }: Offer, word: string): number | undefined {
  const root = stem(word);
  const starts = (own: string) => own.startsWith(root);
  const contains = (own: string) =>
    (root.length >= 3 && own.endsWith(root)) || (root.length >= 4 && own.includes(root));
  const named = wordsOf(title);
  if (named.map(foldText).some(starts)) return 0;
  if (named.filter(isNoun).map(foldText).some(contains)) return 1;
  if (wordsOf(foldText(name)).some(starts)) return 1;
  return traits.some(starts) || nouns.some((own) => starts(own) || contains(own)) ? 2 : undefined;
}

export interface OfferQuery {
  text: string;
  /** Kategorie, Gruppe oder leer für alles. */
  category: string;
  /** Größte Breite, Tiefe und Höhe in Millimetern. */
  limits: readonly (number | null)[];
}

/**
 * Alle Wörter müssen passen. Zuerst kommen die, deren Name passt. Der Suchtext verlässt die App
 * nicht.
 */
export function searchOffers(
  offers: readonly Offer[],
  { text, category, limits }: OfferQuery,
): Offer[] {
  const words = wordsOf(foldText(text));
  return offers
    .filter(
      ({ kind, size }) =>
        (category === '' || kind.label === category || kind.group === category) &&
        // Gezeigt werden ganze Millimeter, also wird auch damit verglichen.
        size.every((value, axis) => {
          const limit = limits[axis] ?? null;
          return limit === null || Number.isNaN(limit) || Math.round(value) <= limit;
        }),
    )
    .flatMap((offer) => {
      const fits = words.map((word) => fit(offer, word));
      if (fits.includes(undefined)) return [];
      return [{ offer, rank: fits.reduce<number>((sum, value) => sum + (value ?? 0), 0) }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ offer }) => offer);
}

/** Die Auswahl der Kategorien mit Anzahl, nach Gruppen. */
export function categoriesOf(offers: readonly Offer[]) {
  return GROUPS.map((group) => {
    const own = offers.filter(({ kind }) => kind.group === group);
    const labels = [...new Set(own.map(({ kind }) => kind.label))];
    return {
      group,
      count: own.length,
      categories: labels.map((label) => ({
        label,
        count: own.filter(({ kind }) => kind.label === label).length,
      })),
    };
  }).filter(({ count }) => count > 0);
}
