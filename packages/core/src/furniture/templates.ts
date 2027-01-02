import type { Furniture } from './parts';

type Template = Pick<Furniture, 'name' | 'size' | 'parameters' | 'rules'>;
type Rule = Furniture['rules'][number];
const mm = (label: string, value: number) => ({ label, value, unit: 'mm' as const });
const count = (label: string, value: number) => ({ label, value, unit: 'count' as const });
const rule = (
  key: string,
  label: string,
  slot: string,
  number: Rule['count'],
  origin: Rule['origin'],
  size: Rule['size'],
  edges?: Rule['edges'],
): Rule => ({ key, label, slot, count: number, origin, size, ...(edges && { edges }) });
/** Nur die Vorderkante bekommt einen Anleimer. */
const FRONT_EDGE = { long: 1, short: 0 };

/** Korpus aus Seiten, Zwischenwänden, Böden und Rückwand, für alle Kastenmöbel gleich. */
const corpus = (depth: string, front: string): Rule[] => [
  rule(
    'seite',
    'Seite',
    'korpus',
    2,
    ['i * (breite - platte)', front, 0],
    ['platte', depth, 'höhe'],
    FRONT_EDGE,
  ),
  rule(
    'zwischenwand',
    'Zwischenwand',
    'korpus',
    'felder - 1',
    ['platte + (i + 1) * feldbreite + i * platte', front, 'platte'],
    ['platte', depth, 'höhe - 2 * platte'],
    FRONT_EDGE,
  ),
  rule(
    'oberboden',
    'Oberboden',
    'korpus',
    'felder',
    ['platte + i * (feldbreite + platte)', front, 'höhe - platte'],
    ['feldbreite', depth, 'platte'],
    FRONT_EDGE,
  ),
  rule(
    'unterboden',
    'Unterboden',
    'korpus',
    'felder',
    ['platte + i * (feldbreite + platte)', front, 0],
    ['feldbreite', depth, 'platte'],
    FRONT_EDGE,
  ),
];
const back = (depth: string, front: string): Rule =>
  rule(
    'rückwand',
    'Rückwand',
    'rückwand',
    'rückwandteile',
    ['i * breite / rückwandteile', `${front} + ${depth}`, 0],
    ['breite / rückwandteile', 'rückwanddicke', 'höhe'],
  );
const shelves = (depth: string, front: string, recess: string): Rule =>
  rule(
    'einlegeboden',
    'Einlegeboden',
    'korpus',
    'felder * böden',
    [
      'platte + abrunden(i / böden) * (feldbreite + platte) + bodenspiel / 2',
      front,
      'platte + (i % böden + 1) * (höhe - 2 * platte) / (böden + 1)',
    ],
    ['feldbreite - bodenspiel', `${depth} - ${recess}`, 'platte'],
    FRONT_EDGE,
  );
const fieldWidth = {
  label: 'Lichte Feldbreite',
  value: '(breite - (felder + 1) * platte) / felder',
  unit: 'mm' as const,
  derived: true,
};

/** Vorlagen. Ein Möbel übernimmt ihre Regeln als Kopie und bleibt so für immer gleich. */
export const FURNITURE_TEMPLATES = {
  cabinet: {
    name: 'Schrank',
    size: [2895, 580, 2400],
    parameters: {
      felder: count('Felder', 4),
      böden: count('Einlegeböden je Feld', 5),
      untenhöhe: mm('Höhe der unteren Front', 1400),
      platte: mm('Plattendicke', 19),
      frontdicke: mm('Frontdicke', 19),
      fuge: mm('Fuge', 3),
      rückwanddicke: mm('Dicke der Rückwand', 8),
      rückwandteile: count('Teile der Rückwand', 3),
      bodenrücksprung: mm('Rücksprung der Einlegeböden', 33),
      bodenspiel: mm('Spiel der Einlegeböden', 2),
      feldbreite: fieldWidth,
      korpustiefe: {
        label: 'Korpustiefe',
        value: 'tiefe - frontdicke - rückwanddicke',
        unit: 'mm',
        derived: true,
      },
      frontbreite: {
        label: 'Frontbreite',
        value: '(breite - (felder + 1) * fuge) / felder',
        unit: 'mm',
        derived: true,
      },
    },
    rules: [
      ...corpus('korpustiefe', 'frontdicke'),
      shelves('korpustiefe', 'frontdicke', 'bodenrücksprung'),
      back('korpustiefe', 'frontdicke'),
      rule(
        'front-unten',
        'Front unten',
        'front',
        'felder',
        ['fuge + i * (frontbreite + fuge)', 0, 'fuge'],
        ['frontbreite', 'frontdicke', 'untenhöhe'],
      ),
      rule(
        'front-oben',
        'Front oben',
        'front',
        'felder',
        ['fuge + i * (frontbreite + fuge)', 0, '2 * fuge + untenhöhe'],
        ['frontbreite', 'frontdicke', 'höhe - untenhöhe - 3 * fuge'],
      ),
    ],
  },
  shelf: {
    name: 'Regal',
    size: [1200, 320, 2000],
    parameters: {
      felder: count('Felder', 2),
      böden: count('Böden je Feld', 4),
      platte: mm('Plattendicke', 19),
      rückwanddicke: mm('Dicke der Rückwand', 8),
      rückwandteile: count('Teile der Rückwand', 1),
      bodenspiel: mm('Spiel der Böden', 2),
      feldbreite: fieldWidth,
      korpustiefe: {
        label: 'Korpustiefe',
        value: 'tiefe - rückwanddicke',
        unit: 'mm',
        derived: true,
      },
    },
    rules: [
      ...corpus('korpustiefe', '0'),
      shelves('korpustiefe', '0', '0'),
      back('korpustiefe', '0'),
    ],
  },
  drawers: {
    name: 'Kommode',
    size: [1000, 480, 900],
    parameters: {
      felder: count('Spalten', 1),
      schubladen: count('Schubladen je Spalte', 4),
      platte: mm('Plattendicke', 19),
      frontdicke: mm('Frontdicke', 19),
      fuge: mm('Fuge', 3),
      rückwanddicke: mm('Dicke der Rückwand', 8),
      rückwandteile: count('Teile der Rückwand', 1),
      kasten: mm('Plattendicke der Kästen', 12),
      auszug: mm('Platz je Auszug', 13),
      kastenrücksprung: mm('Abstand der Kästen zur Rückwand', 20),
      feldbreite: fieldWidth,
      korpustiefe: {
        label: 'Korpustiefe',
        value: 'tiefe - frontdicke - rückwanddicke',
        unit: 'mm',
        derived: true,
      },
      frontbreite: {
        label: 'Frontbreite',
        value: '(breite - (felder + 1) * fuge) / felder',
        unit: 'mm',
        derived: true,
      },
      fronthöhe: {
        label: 'Fronthöhe',
        value: '(höhe - (schubladen + 1) * fuge) / schubladen',
        unit: 'mm',
        derived: true,
      },
      kastenbreite: {
        label: 'Kastenbreite',
        value: 'feldbreite - 2 * auszug',
        unit: 'mm',
        derived: true,
      },
      kastentiefe: {
        label: 'Kastentiefe',
        value: 'korpustiefe - kastenrücksprung',
        unit: 'mm',
        derived: true,
      },
      teilung: {
        label: 'Lichte Höhe je Schublade',
        value: '(höhe - 2 * platte) / schubladen',
        unit: 'mm',
        derived: true,
      },
      kastenhöhe: {
        label: 'Kastenhöhe',
        value: 'teilung - 40',
        unit: 'mm',
        derived: true,
      },
    },
    rules: [
      ...corpus('korpustiefe', 'frontdicke'),
      back('korpustiefe', 'frontdicke'),
      rule(
        'front',
        'Schubladenfront',
        'front',
        'felder * schubladen',
        [
          'fuge + abrunden(i / schubladen) * (frontbreite + fuge)',
          0,
          'fuge + (i % schubladen) * (fronthöhe + fuge)',
        ],
        ['frontbreite', 'frontdicke', 'fronthöhe'],
      ),
      rule(
        'kastenseite',
        'Kastenseite',
        'kasten',
        '2 * felder * schubladen',
        [
          'platte + auszug + abrunden(i / 2 / schubladen) * (feldbreite + platte) + (i % 2) * (kastenbreite - kasten)',
          'frontdicke',
          'platte + 20 + (abrunden(i / 2) % schubladen) * teilung',
        ],
        ['kasten', 'kastentiefe', 'kastenhöhe'],
      ),
      rule(
        'kastenstück',
        'Kastenvorder- und -hinterstück',
        'kasten',
        '2 * felder * schubladen',
        [
          'platte + auszug + kasten + abrunden(i / 2 / schubladen) * (feldbreite + platte)',
          'frontdicke + (i % 2) * (kastentiefe - kasten)',
          'platte + 20 + (abrunden(i / 2) % schubladen) * teilung',
        ],
        ['kastenbreite - 2 * kasten', 'kasten', 'kastenhöhe'],
      ),
      rule(
        'kastenboden',
        'Kastenboden',
        'kasten',
        'felder * schubladen',
        [
          'platte + auszug + kasten + abrunden(i / schubladen) * (feldbreite + platte)',
          'frontdicke + kasten',
          'platte + 20 + (i % schubladen) * teilung',
        ],
        ['kastenbreite - 2 * kasten', 'kastentiefe - 2 * kasten', 'kasten'],
      ),
    ],
  },
  table: {
    name: 'Tisch',
    size: [1800, 900, 750],
    parameters: {
      platte: mm('Plattendicke', 30),
      bein: mm('Beinstärke', 70),
      überstand: mm('Überstand der Platte', 40),
      zarge: mm('Höhe der Zarge', 80),
      zargendicke: mm('Dicke der Zarge', 22),
    },
    rules: [
      rule(
        'platte',
        'Tischplatte',
        'front',
        1,
        [0, 0, 'höhe - platte'],
        ['breite', 'tiefe', 'platte'],
      ),
      rule(
        'bein',
        'Bein',
        'korpus',
        4,
        [
          'überstand + (i % 2) * (breite - 2 * überstand - bein)',
          'überstand + abrunden(i / 2) * (tiefe - 2 * überstand - bein)',
          0,
        ],
        ['bein', 'bein', 'höhe - platte'],
      ),
      rule(
        'längszarge',
        'Längszarge',
        'korpus',
        2,
        [
          'überstand + bein',
          'überstand + (bein - zargendicke) / 2 + i * (tiefe - 2 * überstand - bein)',
          'höhe - platte - zarge',
        ],
        ['breite - 2 * (überstand + bein)', 'zargendicke', 'zarge'],
      ),
      rule(
        'querzarge',
        'Querzarge',
        'korpus',
        2,
        [
          'überstand + (bein - zargendicke) / 2 + i * (breite - 2 * überstand - bein)',
          'überstand + bein',
          'höhe - platte - zarge',
        ],
        ['zargendicke', 'tiefe - 2 * (überstand + bein)', 'zarge'],
      ),
    ],
  },
} satisfies Record<string, Template>;
export type TemplateId = keyof typeof FURNITURE_TEMPLATES;
