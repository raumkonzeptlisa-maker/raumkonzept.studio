import type { BodyLight } from '../document/schema';
import { count, FRONT_EDGE, JOINERY, mm, rule, type Rule, type Template } from './templates';

/** Maße und Lage als Formeln, in der Reihenfolge Breite, Tiefe, Höhe. */
type Triple = Rule['origin'];

/** Ein gekauftes Teil: Es gehört weder in den Zuschnitt noch in die Kalkulation für Möbel nach Maß. */
const piece = (
  key: string,
  label: string,
  slot: string,
  number: Rule['count'],
  origin: Triple,
  size: Triple,
  more: Pick<Rule, 'shape' | 'radius' | 'hole' | 'drawn'> = {},
): Rule => ({ ...rule(key, label, slot, number, origin, size), board: false, ...more });
const drawn = { drawn: true } as const;
const round = { shape: 'cylinder' } as const;
const soft = (radius: number) => ({ shape: 'rounded', radius }) as const;
const derived = (label: string, value: string) => ({
  label,
  value,
  unit: 'mm' as const,
  derived: true,
});

/** Vier Ecken im Kreis: links vorn, rechts vorn, links hinten, rechts hinten. */
const corners = (inset: string, thick: string): [string, string] => [
  `${inset} + (i % 2) * (breite - 2 * ${inset} - ${thick})`,
  `${inset} + abrunden(i / 2) * (tiefe - 2 * ${inset} - ${thick})`,
];

const seating = (name: string, width: number, seats: number): Template => ({
  name,
  size: [width, seats > 1 ? 950 : 850, 820],
  parameters: {
    sitze: count('Sitze', seats),
    sitzhöhe: mm('Sitzhöhe', 430),
    polster: mm('Dicke der Sitzkissen', 160),
    armlehne: mm('Breite der Armlehnen', 150),
    armhöhe: mm('Höhe der Armlehnen', 580),
    lehne: mm('Dicke der Rückenlehne', 220),
    fuß: mm('Höhe der Füße', 100),
    unterkante: derived('Höhe unter den Kissen', 'sitzhöhe - polster'),
    sitzbreite: derived('Breite je Sitz', '(breite - 2 * armlehne) / sitze'),
  },
  rules: [
    piece('fuß', 'Fuß', 'metall', 4, [...corners('60', '40'), 0], [40, 40, 'fuß'], round),
    piece(
      'gestell',
      'Gestell',
      'bezug',
      1,
      [0, 0, 'fuß'],
      ['breite', 'tiefe', 'unterkante - fuß'],
      { ...soft(20), ...drawn },
    ),
    piece(
      'armlehne',
      'Armlehne',
      'bezug',
      2,
      ['i * (breite - armlehne)', 0, 'unterkante'],
      ['armlehne', 'tiefe', 'armhöhe - unterkante'],
      { ...soft(45), ...drawn },
    ),
    piece(
      'rücken',
      'Rückenlehne',
      'bezug',
      1,
      ['armlehne', 'tiefe - lehne', 'unterkante'],
      ['breite - 2 * armlehne', 'lehne', 'höhe - unterkante'],
      { ...soft(60), ...drawn },
    ),
    piece(
      'sitzkissen',
      'Sitzkissen',
      'kissen',
      'sitze',
      ['armlehne + i * sitzbreite', 0, 'unterkante'],
      ['sitzbreite', 'tiefe - lehne', 'polster'],
      { ...soft(45), ...drawn },
    ),
  ],
});

/**
 * Kastenmöbel mit Türen, auf Wunsch mit Sockel. `open` lässt den Oberboden weg, damit eine Spüle
 * von oben hineinpasst. `hanging` zeigt es im Plan gestrichelt.
 */
function cupboard(
  name: string,
  size: [number, number, number],
  {
    plinth = 0,
    shelves = 1,
    doors = 1,
    open = false,
    hanging = false,
  }: {
    plinth?: number;
    shelves?: number;
    doors?: number;
    open?: boolean;
    hanging?: boolean;
  },
): Template {
  const sign = hanging ? drawn : {};
  return {
    name,
    size,
    parameters: {
      felder: count('Türen', doors),
      böden: count('Einlegeböden', shelves),
      sockel: mm('Höhe des Sockels', plinth),
      sockelrücksprung: mm('Rücksprung des Sockels', 50),
      platte: mm('Plattendicke', 19),
      frontdicke: mm('Frontdicke', 19),
      fuge: mm('Fuge', 3),
      rückwanddicke: mm('Dicke der Rückwand', 8),
      bodenrücksprung: mm('Rücksprung der Einlegeböden', 20),
      korpustiefe: derived('Korpustiefe', 'tiefe - frontdicke - rückwanddicke'),
      innenbreite: derived('Lichte Breite', 'breite - 2 * platte'),
      frontbreite: derived('Frontbreite', '(breite - (felder + 1) * fuge) / felder'),
    },
    rules: [
      rule(
        'seite',
        'Seite',
        'korpus',
        2,
        ['i * (breite - platte)', 'frontdicke', 'sockel'],
        ['platte', 'korpustiefe', 'höhe - sockel'],
        FRONT_EDGE,
      ),
      {
        ...rule(
          'unterboden',
          'Unterboden',
          'korpus',
          1,
          ['platte', 'frontdicke', 'sockel'],
          ['innenbreite', 'korpustiefe', 'platte'],
          FRONT_EDGE,
        ),
        ...sign,
      },
      open
        ? rule(
            'querleiste',
            'Querleiste hinten',
            'korpus',
            1,
            ['platte', 'tiefe - rückwanddicke - platte', 'höhe - 100'],
            ['innenbreite', 'platte', 100],
          )
        : rule(
            'oberboden',
            'Oberboden',
            'korpus',
            1,
            ['platte', 'frontdicke', 'höhe - platte'],
            ['innenbreite', 'korpustiefe', 'platte'],
            FRONT_EDGE,
          ),
      ...(open
        ? []
        : [
            rule(
              'einlegeboden',
              'Einlegeboden',
              'korpus',
              'böden',
              [
                'platte + 1',
                'frontdicke',
                'sockel + platte + (i + 1) * (höhe - sockel - 2 * platte) / (böden + 1)',
              ],
              ['innenbreite - 2', 'korpustiefe - bodenrücksprung', 'platte'],
              FRONT_EDGE,
            ),
          ]),
      rule(
        'rückwand',
        'Rückwand',
        'rückwand',
        1,
        [0, 'tiefe - rückwanddicke', 'sockel'],
        ['breite', 'rückwanddicke', 'höhe - sockel'],
      ),
      {
        ...rule(
          'front',
          'Tür',
          'front',
          'felder',
          ['fuge + i * (frontbreite + fuge)', 0, 'sockel + fuge'],
          ['frontbreite', 'frontdicke', 'höhe - sockel - 2 * fuge'],
        ),
        ...sign,
      },
      rule(
        'sockel',
        'Sockelblende',
        'sockel',
        'wenn(sockel > 0; 1; 0)',
        [0, 'sockelrücksprung', 0],
        ['breite', 'platte', 'sockel'],
      ),
    ],
  };
}

const worktop = (name: string, width: number, cutout: number): Template => ({
  name,
  size: [width, 620, 40],
  parameters: {
    ausschnitt: mm('Breite des Ausschnitts', cutout),
    ausschnitttiefe: mm('Tiefe des Ausschnitts', 470),
    links: mm('Ausschnitt ab links', '(breite - ausschnitt) / 2'),
    vorn: mm('Ausschnitt ab vorn', '(tiefe - ausschnitttiefe) / 2'),
  },
  rules: [
    {
      ...rule(
        'arbeitsplatte',
        'Arbeitsplatte',
        'arbeitsplatte',
        1,
        [0, 0, 0],
        ['breite', 'tiefe', 'höhe'],
        { long: 1, short: 2 },
      ),
      hole: ['links', 'vorn', 'ausschnitt', 'ausschnitttiefe'],
      ...drawn,
    },
  ],
});

/** Wanne aus vier Wänden und einem Boden. `rear` ist die Tiefe der hinteren Wand. */
const basin = (slot: string, edge: string, rear: string, height: string, floor: string): Rule[] => [
  piece('rand-vorn', 'Rand vorn', slot, 1, [0, 0, 0], ['breite', edge, height], drawn),
  piece(
    'rand-hinten',
    'Rand hinten',
    slot,
    1,
    [0, `tiefe - ${rear}`, 0],
    ['breite', rear, height],
    drawn,
  ),
  piece(
    'rand-seite',
    'Rand seitlich',
    slot,
    2,
    [`i * (breite - ${edge})`, edge, 0],
    [edge, `tiefe - ${edge} - ${rear}`, height],
    drawn,
  ),
  piece(
    'wannenboden',
    'Boden',
    slot,
    1,
    [edge, edge, 0],
    [`breite - 2 * ${edge}`, `tiefe - ${edge} - ${rear}`, floor],
  ),
];

const appliance = (name: string, size: [number, number, number]): Template => ({
  name,
  size,
  parameters: { frontdicke: mm('Frontdicke', 20), griff: mm('Tiefe des Griffs', 25) },
  rules: [
    piece(
      'gehäuse',
      'Gehäuse',
      'gerät',
      1,
      [0, 'griff + frontdicke', 0],
      ['breite', 'tiefe - griff - frontdicke', 'höhe'],
      drawn,
    ),
    piece(
      'gerätefront',
      'Front',
      'front',
      1,
      [2, 'griff', 80],
      ['breite - 4', 'frontdicke', 'höhe - 82'],
      drawn,
    ),
    piece(
      'griff',
      'Griff',
      'metall',
      1,
      ['breite * 0,15', 0, 'höhe * 0,9'],
      ['breite * 0,7', 'griff', 15],
    ),
  ],
});

const warm = { kind: 'lamp', lumens: 800, kelvin: 2700, beam: 120 } as const;
const lamp = (template: Template, light: BodyLight): Template & { light: BodyLight } => ({
  ...template,
  light,
});
const shade = (bottom: string, height: string) =>
  piece('schirm', 'Schirm', 'schirm', 1, [0, 0, bottom], ['breite', 'tiefe', height], {
    ...round,
    ...drawn,
  });
/** Senkrecht in der Mitte. */
const middle = (key: string, label: string, diameter: string, from: string, height: string): Rule =>
  piece(
    key,
    label,
    'metall',
    1,
    [`(breite - ${diameter}) / 2`, `(tiefe - ${diameter}) / 2`, from],
    [diameter, diameter, height],
    round,
  );
const standing = (name: string, size: [number, number, number], shadeHeight: number) =>
  lamp(
    {
      name,
      size,
      parameters: {
        schirm: mm('Höhe des Schirms', shadeHeight),
        fuß: mm('Durchmesser des Fußes', size[0] * 0.65),
        stange: mm('Dicke der Stange', 20),
      },
      rules: [
        middle('lampenfuß', 'Fuß', 'fuß', '0', '20'),
        middle('stange', 'Stange', 'stange', '20', 'höhe - schirm - 20'),
        shade('höhe - schirm', 'schirm'),
      ],
    },
    { ...warm, height: size[2] - shadeHeight / 2 },
  );

/** Vorlagen. Ein Möbel übernimmt ihre Regeln als Kopie und bleibt so für immer gleich. */
export const FURNITURE_TEMPLATES = {
  ...JOINERY,
  sofa: seating('Sofa', 2200, 3),
  armchair: seating('Sessel', 850, 1),
  chair: {
    name: 'Stuhl',
    size: [460, 520, 820],
    parameters: {
      sitzhöhe: mm('Sitzhöhe', 460),
      sitzdicke: mm('Dicke des Sitzes', 45),
      bein: mm('Beinstärke', 32),
      lehne: mm('Höhe der Lehne', 220),
    },
    rules: [
      piece(
        'bein',
        'Bein',
        'holz',
        4,
        ['(i % 2) * (breite - bein)', 'abrunden(i / 2) * (tiefe - bein)', 0],
        ['bein', 'bein', 'sitzhöhe - sitzdicke'],
      ),
      piece(
        'sitz',
        'Sitz',
        'bezug',
        1,
        [0, 0, 'sitzhöhe - sitzdicke'],
        ['breite', 'tiefe', 'sitzdicke'],
        { ...soft(20), ...drawn },
      ),
      piece(
        'lehnenstab',
        'Lehnenstab',
        'holz',
        2,
        ['i * (breite - bein)', 'tiefe - bein', 'sitzhöhe'],
        ['bein', 'bein', 'höhe - lehne - sitzhöhe'],
      ),
      piece(
        'rücken',
        'Lehne',
        'bezug',
        1,
        [0, 'tiefe - bein', 'höhe - lehne'],
        ['breite', 'bein', 'lehne'],
        { ...soft(14), ...drawn },
      ),
    ],
  },
  coffeeTable: {
    ...JOINERY.table,
    name: 'Couchtisch',
    size: [1100, 600, 400],
    parameters: {
      ...JOINERY.table.parameters,
      bein: mm('Beinstärke', 50),
      zarge: mm('Höhe der Zarge', 50),
    },
  },
  sideboard: cupboard('Sideboard', [1800, 420, 750], { doors: 4, plinth: 60 }),
  rug: {
    name: 'Teppich',
    size: [2400, 1700, 12],
    parameters: {},
    rules: [
      piece('teppich', 'Teppich', 'teppich', 1, [0, 0, 0], ['breite', 'tiefe', 'höhe'], drawn),
    ],
  },
  bed: {
    name: 'Bett',
    size: [1860, 2120, 1000],
    parameters: {
      matratzen: count('Matratzen', 1),
      kopfkissen: count('Kopfkissen', 2),
      rahmenhöhe: mm('Höhe des Rahmens', 300),
      rand: mm('Breite des Rands', 30),
      matratze: mm('Dicke der Matratze', 200),
      kopfteil: mm('Dicke des Kopfteils', 90),
      fuß: mm('Höhe der Füße', 80),
      liegelänge: derived('Liegelänge', 'tiefe - kopfteil - rand'),
      liegebreite: derived('Liegebreite', 'breite - 2 * rand'),
      oberkante: derived('Oberkante der Matratze', 'rahmenhöhe + matratze'),
    },
    rules: [
      piece('fuß', 'Fuß', 'metall', 4, [...corners('100', '50'), 0], [50, 50, 'fuß'], round),
      piece(
        'rahmen',
        'Rahmen',
        'bezug',
        1,
        [0, 0, 'fuß'],
        ['breite', 'tiefe - kopfteil', 'rahmenhöhe - fuß'],
        { ...soft(20), ...drawn },
      ),
      piece(
        'kopfteil',
        'Kopfteil',
        'bezug',
        1,
        [0, 'tiefe - kopfteil', 'fuß'],
        ['breite', 'kopfteil', 'höhe - fuß'],
        { ...soft(30), ...drawn },
      ),
      piece(
        'matratze',
        'Matratze',
        'matratze',
        'matratzen',
        ['rand + i * liegebreite / matratzen', 'rand', 'rahmenhöhe'],
        ['liegebreite / matratzen', 'liegelänge', 'matratze'],
        soft(50),
      ),
      piece(
        'decke',
        'Bettdecke',
        'decke',
        1,
        ['rand', 'rand', 'oberkante'],
        ['liegebreite', 'liegelänge * 0,65', 50],
        { ...soft(24), ...drawn },
      ),
      piece(
        'kopfkissen',
        'Kopfkissen',
        'matratze',
        'kopfkissen',
        [
          'rand + (i + 0,1) * liegebreite / kopfkissen',
          'tiefe - kopfteil - 10 - min(400; liegelänge * 0,3)',
          'oberkante',
        ],
        ['0,8 * liegebreite / kopfkissen', 'min(400; liegelänge * 0,3)', 110],
        { ...soft(54), ...drawn },
      ),
    ],
  },
  nightstand: {
    ...JOINERY.drawers,
    name: 'Nachttisch',
    size: [450, 400, 500],
    parameters: {
      ...JOINERY.drawers.parameters,
      schubladen: count('Schubladen je Spalte', 2),
    },
  },
  baseCabinet: cupboard('Unterschrank', [600, 600, 860], { plinth: 100 }),
  sinkCabinet: cupboard('Spülenschrank', [600, 600, 860], { plinth: 100, open: true }),
  tallCabinet: cupboard('Hochschrank', [600, 600, 2100], { plinth: 100, shelves: 5 }),
  wallCabinet: cupboard('Hängeschrank', [600, 360, 700], { hanging: true }),
  worktop: worktop('Arbeitsplatte', 2400, 0),
  worktopCutout: worktop('Arbeitsplatte mit Ausschnitt', 2400, 540),
  sink: {
    name: 'Spüle',
    size: [560, 500, 500],
    parameters: {
      becken: mm('Tiefe des Beckens', 200),
      hahnbreite: mm('Dicke der Armatur', 28),
    },
    rules: [
      piece(
        'beckenwand',
        'Beckenwand',
        'metall',
        2,
        [20, '50 + i * (tiefe - 110)', 0],
        ['breite - 40', 10, 'becken'],
      ),
      piece(
        'beckenseite',
        'Beckenseite',
        'metall',
        2,
        ['20 + i * (breite - 50)', 60, 0],
        [10, 'tiefe - 120', 'becken'],
      ),
      piece(
        'beckenboden',
        'Beckenboden',
        'metall',
        1,
        [30, 60, 0],
        ['breite - 60', 'tiefe - 120', 10],
      ),
      piece('rahmen', 'Rahmen', 'metall', 1, [0, 0, 'becken'], ['breite', 'tiefe', 5], {
        hole: [30, 60, 'breite - 60', 'tiefe - 120'],
        ...drawn,
      }),
      piece(
        'armatur',
        'Armatur',
        'metall',
        1,
        ['(breite - hahnbreite) / 2', 'tiefe - 45', 'becken + 5'],
        ['hahnbreite', 'hahnbreite', 'höhe - becken - 5'],
        { ...round, ...drawn },
      ),
      piece(
        'auslauf',
        'Auslauf',
        'metall',
        1,
        ['breite / 2 - 10', 'tiefe - 215', 'höhe - 20'],
        [20, 170, 20],
        drawn,
      ),
    ],
  },
  hob: {
    name: 'Kochfeld',
    size: [580, 510, 46],
    parameters: { platte: mm('Dicke der Glasplatte', 5) },
    rules: [
      piece(
        'einbau',
        'Einbauteil',
        'gerät',
        1,
        [20, 20, 0],
        ['breite - 40', 'tiefe - 40', 'höhe - platte - 1'],
      ),
      piece(
        'glasplatte',
        'Glasplatte',
        'gerät',
        1,
        [0, 0, 'höhe - platte - 1'],
        ['breite', 'tiefe', 'platte'],
        drawn,
      ),
      piece(
        'kochzone',
        'Kochzone',
        'metall',
        4,
        [
          'breite * (0,25 + 0,5 * (i % 2)) - min(breite; tiefe) * 0,17',
          'tiefe * (0,27 + 0,46 * abrunden(i / 2)) - min(breite; tiefe) * 0,17',
          'höhe - 1',
        ],
        ['min(breite; tiefe) * 0,34', 'min(breite; tiefe) * 0,34', 1],
        { ...round, ...drawn },
      ),
    ],
  },
  appliance: appliance('Standgerät', [600, 625, 850]),
  fridge: appliance('Kühlschrank', [600, 650, 1850]),
  washbasin: {
    name: 'Waschtisch',
    size: [800, 480, 320],
    parameters: {
      rand: mm('Breite des Rands', 35),
      ablage: mm('Tiefe der Ablage hinten', 100),
      keramik: mm('Höhe des Beckens', 160),
    },
    rules: [
      ...basin('keramik', 'rand', 'ablage', 'keramik', '40'),
      piece(
        'armatur',
        'Armatur',
        'metall',
        1,
        ['breite / 2 - 18', 'tiefe - 65', 'keramik'],
        [36, 36, 'höhe - keramik'],
        { ...round, ...drawn },
      ),
      piece(
        'auslauf',
        'Auslauf',
        'metall',
        1,
        ['breite / 2 - 11', 'tiefe - 185', 'höhe - 40'],
        [22, 120, 20],
        drawn,
      ),
    ],
  },
  vanity: cupboard('Waschtischunterschrank', [780, 460, 520], { doors: 2, shelves: 0 }),
  mirrorCabinet: {
    name: 'Spiegelschrank',
    size: [800, 150, 700],
    parameters: { türen: count('Türen', 2), frontdicke: mm('Frontdicke', 20) },
    rules: [
      piece(
        'gehäuse',
        'Gehäuse',
        'korpus',
        1,
        [0, 'frontdicke', 0],
        ['breite', 'tiefe - frontdicke', 'höhe'],
        drawn,
      ),
      piece(
        'spiegeltür',
        'Spiegeltür',
        'spiegel',
        'türen',
        ['i * breite / türen + 1', 0, 0],
        ['breite / türen - 2', 'frontdicke', 'höhe'],
        drawn,
      ),
    ],
  },
  toilet: {
    name: 'WC',
    size: [360, 540, 360],
    parameters: { deckel: mm('Dicke des Deckels', 25) },
    rules: [
      piece(
        'schüssel',
        'Schüssel',
        'keramik',
        1,
        [0, 0, 0],
        ['breite', 'tiefe * 0,8', 'höhe - deckel'],
        round,
      ),
      piece(
        'ansatz',
        'Ansatz',
        'keramik',
        1,
        ['breite * 0,05', 'tiefe * 0,4', 0],
        ['breite * 0,9', 'tiefe * 0,6', 'höhe - deckel - 1'],
      ),
      piece(
        'deckel',
        'Deckel',
        'keramik',
        1,
        [0, 0, 'höhe - deckel'],
        ['breite', 'tiefe * 0,8', 'deckel'],
        { ...round, ...drawn },
      ),
      piece(
        'deckelansatz',
        'Deckel hinten',
        'keramik',
        1,
        ['breite * 0,05', 'tiefe * 0,4', 'höhe - deckel'],
        ['breite * 0,9', 'tiefe * 0,6', 'deckel - 1'],
        drawn,
      ),
    ],
  },
  shower: {
    name: 'Dusche',
    size: [900, 900, 2100],
    parameters: {
      tasse: mm('Höhe der Duschtasse', 30),
      glasdicke: mm('Dicke der Glaswand', 8),
      kopf: mm('Durchmesser der Kopfbrause', 220),
    },
    rules: [
      piece(
        'duschtasse',
        'Duschtasse',
        'keramik',
        1,
        [0, 0, 0],
        ['breite', 'tiefe', 'tasse'],
        drawn,
      ),
      piece(
        'glaswand',
        'Glaswand',
        'glas',
        1,
        [0, 'glasdicke', 'tasse'],
        ['glasdicke', 'tiefe - glasdicke', 'höhe - tasse - 50'],
        drawn,
      ),
      piece(
        'glastür',
        'Glastür',
        'glas',
        1,
        [0, 0, 'tasse'],
        ['breite', 'glasdicke', 'höhe - tasse - 50'],
        drawn,
      ),
      piece(
        'stange',
        'Brausestange',
        'metall',
        1,
        ['breite / 2 - 12', 'tiefe - 40', 'höhe / 2'],
        [24, 24, 'höhe / 2 - 20'],
        round,
      ),
      piece(
        'kopfbrause',
        'Kopfbrause',
        'metall',
        1,
        ['(breite - kopf) / 2', 'tiefe - 20 - kopf', 'höhe - 20'],
        ['kopf', 'kopf', 20],
        { ...round, ...drawn },
      ),
    ],
  },
  bathtub: {
    name: 'Badewanne',
    size: [1700, 750, 570],
    parameters: { rand: mm('Breite des Rands', 60), boden: mm('Höhe des Bodens', 130) },
    rules: basin('keramik', 'rand', 'rand', 'höhe', 'boden'),
  },
  floorLamp: standing('Stehleuchte', [420, 420, 1600], 300),
  tableLamp: standing('Tischleuchte', [260, 260, 450], 180),
  pendant: lamp(
    {
      name: 'Pendelleuchte',
      size: [420, 420, 1000],
      parameters: {
        schirm: mm('Höhe des Schirms', 240),
        kabel: mm('Dicke des Kabels', 6),
        baldachin: mm('Durchmesser des Baldachins', 110),
      },
      rules: [
        shade('0', 'schirm'),
        middle('kabel', 'Kabel', 'kabel', 'schirm', 'höhe - schirm - 25'),
        middle('baldachin', 'Baldachin', 'baldachin', 'höhe - 25', '25'),
      ],
    },
    { ...warm, height: 120 },
  ),
  ceilingSpot: lamp(
    {
      name: 'Deckenstrahler',
      size: [90, 90, 110],
      parameters: {},
      rules: [
        piece('gehäuse', 'Gehäuse', 'metall', 1, [0, 0, 0], ['breite', 'tiefe', 'höhe'], {
          ...round,
          ...drawn,
        }),
      ],
    },
    { kind: 'spot', lumens: 600, kelvin: 3000, beam: 50, height: 0 },
  ),
} satisfies Record<string, Template & { light?: BodyLight }>;
export type TemplateId = keyof typeof FURNITURE_TEMPLATES;

/** Nach Räumen sortiert, so zeigt sie das Menü. */
export const FURNITURE_GROUPS: readonly { label: string; ids: readonly TemplateId[] }[] = [
  {
    label: 'Wohnen',
    ids: ['sofa', 'armchair', 'chair', 'table', 'coffeeTable', 'sideboard', 'shelf', 'rug'],
  },
  { label: 'Schlafen', ids: ['bed', 'nightstand', 'cabinet', 'drawers'] },
  {
    label: 'Küche',
    ids: [
      'baseCabinet',
      'sinkCabinet',
      'tallCabinet',
      'wallCabinet',
      'worktop',
      'worktopCutout',
      'sink',
      'hob',
      'appliance',
      'fridge',
    ],
  },
  { label: 'Bad', ids: ['washbasin', 'vanity', 'mirrorCabinet', 'toilet', 'shower', 'bathtub'] },
  { label: 'Leuchten', ids: ['floorLamp', 'tableLamp', 'pendant', 'ceilingSpot'] },
];

const HEIGHTS: Partial<Record<TemplateId, number>> = {
  wallCabinet: 1450,
  worktop: 860,
  worktopCutout: 860,
  // Rahmen und Glasplatte liegen auf der Arbeitsplatte, der Rest hängt im Ausschnitt.
  sink: 700,
  hob: 860,
  washbasin: 700,
  vanity: 180,
  mirrorCabinet: 1150,
  toilet: 60,
};
const ON_CEILING: readonly TemplateId[] = ['pendant', 'ceilingSpot'];

/** In welcher Höhe ein Möbel üblicherweise hängt oder liegt. Alles andere steht auf dem Boden. */
export const mountingHeight = (id: TemplateId, ceiling: number): number =>
  ON_CEILING.includes(id)
    ? Math.max(0, ceiling - FURNITURE_TEMPLATES[id].size[2])
    : (HEIGHTS[id] ?? 0);
