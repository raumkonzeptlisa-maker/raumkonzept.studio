import type { CostRules } from './records';

/**
 * Beispielregeln mit den Testwerten der Spezifikation v0.4.1. Die App kennzeichnet sie und macht
 * daraus kein Angebot, bis jemand eigene Werte bestätigt.
 */
export function exampleCosts(newId: () => string): CostRules {
  const hinges = (key: string, height: string) =>
    `anzahl_${key} * wenn(${height} <= 900; 2; wenn(${height} <= 1600; 3; wenn(${height} <= 2000; 4; 5)))`;
  const doors = 'wenn(anzahl_front_unten > 0;';
  const allHinges = `${doors} ${hinges('front_unten', 'untenhöhe')} + ${hinges('front_oben', '(höhe - untenhöhe - 3 * fuge)')}; 0)`;
  const shelves = 'anzahl_einlegeboden';
  const material = (
    label: string,
    amount: string,
    unit: CostRules['materials'][number]['unit'],
    price: number,
    waste = 0,
  ) => ({ id: newId(), label, amount, unit, price, waste });
  const work = (label: string, group: CostRules['work'][number]['group'], minutes: string) => ({
    id: newId(),
    label,
    group,
    minutes,
  });
  return {
    example: true,
    rates: { workshop: 28, site: 28, planning: 28 },
    materialOverhead: 8,
    labourOverhead: 90,
    profit: 12,
    materials: [
      material('Korpusplatte', 'fläche_korpus', 'm2', 14, 15),
      material('Rückwand', 'fläche_rückwand', 'm2', 5, 10),
      material('Frontplatte', 'fläche_front', 'm2', 16, 12),
      material('Lackierung der Fronten', 'fläche_front', 'm2', 55),
      material('Kante', 'kanten', 'm', 0.9, 10),
      material('Topfscharniere', allHinges, 'piece', 2.4),
      material('Montageplatten', allHinges, 'piece', 0.6),
      material('Griffe', 'anzahl_front_unten + anzahl_front_oben + anzahl_front', 'piece', 4.5),
      material('Fachbodenträger', `4 * ${shelves}`, 'piece', 0.12),
      material('Korpusverbinder', '4 * (anzahl_oberboden + anzahl_unterboden)', 'piece', 0.35),
      material('Kleinteile', '1', 'flat', 8),
    ],
    work: [
      work('Zuschnitt', 'workshop', '2 * teile'),
      work('Kanten anleimen', 'workshop', '1,5 * kanten'),
      work('Bohren', 'workshop', `1,5 * ${allHinges} + 3 * ${shelves}`),
      work('Korpus montieren', 'workshop', '45 * anzahl_oberboden'),
      work('Rückwand montieren', 'workshop', '10 * anzahl_rückwand'),
      work(
        'Fronten montieren',
        'workshop',
        '8 * (anzahl_front_unten + anzahl_front_oben + anzahl_front)',
      ),
      work('Montage vor Ort', 'site', '480'),
      work('Planung, Aufmaß und Arbeitsvorbereitung', 'planning', '240'),
    ],
  };
}
