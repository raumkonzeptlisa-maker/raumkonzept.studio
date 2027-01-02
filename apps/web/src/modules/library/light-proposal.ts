import type { ProductFields } from '@interior-studio/core';

export type ProductLight = NonNullable<ProductFields['light']>;

/** Ein erster Vorschlag für warmes Licht. `height` ist die Höhe des Artikels in Millimetern. */
export const proposedLight = (
  height: number | null,
  mount: ProductLight['mount'] = 'floor',
): ProductLight => ({
  kind: 'lamp',
  lumens: 800,
  kelvin: 2700,
  beam: 60,
  // Stehende Leuchten strahlen weit oben, hängende weit unten.
  height: Math.round((height ?? 0) * (mount === 'floor' ? 0.85 : 0.25)),
  mount,
});
