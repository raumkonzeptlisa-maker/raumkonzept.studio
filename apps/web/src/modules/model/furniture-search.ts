import {
  FURNITURE_GROUPS,
  FURNITURE_TEMPLATES,
  searchWords,
  type DefinitionData,
  type TemplateId,
} from '@interior-studio/core';

/** Das Möbel bekommt eine eigene Kopie der Vorlage und lässt sich danach frei ändern. */
export const furnitureFrom = (id: TemplateId): DefinitionData => ({
  ...(structuredClone(FURNITURE_TEMPLATES[id]) as Omit<
    Extract<DefinitionData, { kind: 'furniture' }>,
    'kind'
  >),
  kind: 'furniture',
});

/** Andere Wörter für dasselbe Möbel. */
const ALSO: Partial<Record<TemplateId, string>> = {
  sofa: 'Couch Polster',
  armchair: 'Polster',
  table: 'Esstisch Schreibtisch',
  cabinet: 'Kleiderschrank',
  drawers: 'Schubladen',
  bed: 'Doppelbett Matratze',
  wallCabinet: 'Oberschrank',
  tallCabinet: 'Vorratsschrank',
  hob: 'Herd',
  sink: 'Spülbecken',
  appliance: 'Waschmaschine Spülmaschine Backofen Herd',
  washbasin: 'Waschbecken',
  toilet: 'Toilette',
  bathtub: 'Wanne',
  floorLamp: 'Lampe Stehlampe',
  tableLamp: 'Lampe Tischlampe',
  pendant: 'Lampe Hängelampe',
  ceilingSpot: 'Lampe Spot Deckenlampe',
};

/** Gruppen, in denen noch etwas zur Suche passt. */
export function findFurniture(text: string) {
  const words = searchWords(text);
  return FURNITURE_GROUPS.map(({ label, ids }) => ({
    label,
    ids: ids.filter((id) => {
      const known = searchWords(`${FURNITURE_TEMPLATES[id].name} ${label} ${ALSO[id] ?? ''}`);
      return words.every((word) => known.some((own) => own.includes(word)));
    }),
  })).filter(({ ids }) => ids.length > 0);
}
