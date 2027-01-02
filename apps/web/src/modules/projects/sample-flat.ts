import {
  createDocument,
  execute,
  FURNITURE_TEMPLATES,
  mountingHeight,
  newId,
  startHistory,
  type Command,
  type ProductData,
  type ProjectDocument,
  type TemplateId,
  type Vec2,
} from '@interior-studio/core';
import { furnitureFrom } from '@/modules/model/furniture-search';

const HEIGHT = 2500;
const OUTER = 300;
const INNER = 115;

interface Options {
  number: string;
  at: string;
}

/**
 * Musterwohnung zum Ausprobieren: vier eingerichtete Räume mit Materialien, Licht und einem
 * Blickpunkt. Sie entsteht aus denselben Befehlen wie jede eigene Planung. Artikel und Preise darin
 * sind erfunden und so benannt.
 */
export function sampleFlat({ number, at }: Options): ProjectDocument {
  const document = createDocument({ id: newId(), number, title: 'Musterwohnung', at });
  let history = startHistory(document);
  const run = (command: Command) => {
    history = execute(history, command, at);
  };
  const levelId = newId();
  run({ type: 'addLevel', id: levelId, name: 'Wohnung', elevation: 0, height: HEIGHT });

  const wall = (start: Vec2, end: Vec2, thickness: number) => ({
    id: newId(),
    start,
    end,
    thickness,
  });
  // Wände treffen sich nur an ihren Enden, darum sind die langen an jeder Einmündung geteilt.
  const south = wall([0, 0], [6000, 0], OUTER);
  const southBedroom = wall([6000, 0], [10_000, 0], OUTER);
  const entrance = wall([10_000, 3600], [10_000, 5000], OUTER);
  const northBath = wall([10_000, 8000], [6000, 8000], OUTER);
  const west = wall([0, 8000], [0, 0], OUTER);
  const livingToHall = wall([6000, 3600], [6000, 5000], INNER);
  const hallToBedroom = wall([6000, 3600], [10_000, 3600], INNER);
  const hallToBath = wall([6000, 5000], [10_000, 5000], INNER);
  run({
    type: 'addWalls',
    levelId,
    walls: [
      south,
      southBedroom,
      wall([10_000, 0], [10_000, 3600], OUTER),
      entrance,
      wall([10_000, 5000], [10_000, 8000], OUTER),
      northBath,
      wall([6000, 8000], [0, 8000], OUTER),
      west,
      wall([6000, 0], [6000, 3600], INNER),
      livingToHall,
      wall([6000, 5000], [6000, 8000], INNER),
      hallToBedroom,
      hallToBath,
    ],
  });

  const open = (
    wallId: string,
    kind: 'door' | 'window',
    offset: number,
    [width, height, sill]: [number, number, number],
    opensTo: 'left' | 'right' = 'left',
  ) =>
    run({
      type: 'addOpening',
      id: newId(),
      opening: {
        wallId,
        kind,
        offset,
        width,
        height,
        sill,
        ...(kind === 'door' && { hinge: 'start' as const, opensTo }),
      },
    });
  open(entrance.id, 'door', 200, [1000, 2100, 0]);
  open(livingToHall.id, 'door', 250, [900, 2010, 0]);
  open(hallToBedroom.id, 'door', 1200, [860, 2010, 0], 'right');
  open(hallToBath.id, 'door', 1900, [860, 2010, 0]);
  open(south.id, 'window', 1500, [3000, 2200, 50]);
  open(southBedroom.id, 'window', 1200, [1600, 1300, 900]);
  open(west.id, 'window', 2000, [1800, 1300, 900]);
  open(northBath.id, 'window', 500, [1000, 700, 1400]);

  const product = (name: string, unit: ProductData['unit'], salesPrice: number, variant = '') => ({
    id: newId(),
    data: {
      sourceId: newId(),
      rev: 1,
      name: `${name} (Beispiel)`,
      manufacturer: '',
      articleNumber: '',
      category: '',
      variant,
      unit,
      link: '',
      salesPrice,
    } satisfies ProductData,
  });
  const material = (
    name: string,
    color: string,
    roughness: number,
    article?: ReturnType<typeof product>,
  ) => {
    const id = newId();
    run({
      type: 'addMaterial',
      id,
      material: {
        name,
        color,
        roughness,
        metalness: 0,
        ...(article && { productId: article.id }),
      },
      ...(article && { product: article }),
    });
    return id;
  };
  const parquet = material('Eiche, geölt', '#b58f63', 0.55, product('Parkett Eiche', 'm2', 65));
  const tiles = material('Feinsteinzeug, grau', '#b9b6af', 0.3, product('Bodenfliese', 'm2', 48));
  const paint = material('Wandfarbe, warmweiß', '#f3efe6', 0.95);
  const linen = material('Leinen, salbei', '#8f9a86', 0.95);
  const front = material('Front, tiefgrün', '#3f5448', 0.6);
  const stone = material('Arbeitsplatte, hell', '#d8d2c6', 0.35);

  run({
    type: 'updateWalls',
    ids: Object.keys(history.document.entities.walls),
    changes: { materialId: paint },
  });

  const room = (name: string, inside: Vec2, floorMaterialId: string) => {
    const id = newId();
    run({ type: 'addRoom', id, levelId, name, at: inside });
    run({
      type: 'updateRoom',
      id,
      changes: { floorMaterialId },
    });
  };
  room('Wohnen und Kochen', [3000, 3000], parquet);
  room('Schlafen', [8000, 1800], parquet);
  room('Flur', [8000, 4300], parquet);
  room('Bad', [8000, 6500], tiles);

  interface Setup {
    rotation?: number;
    size?: [number, number, number];
    parameters?: Record<string, number>;
    materials?: Record<string, string>;
    article?: ReturnType<typeof product>;
    z?: number;
  }
  /** Stellt ein Möbel auf. Jede weitere Stelle bekommt eine Kopie. */
  const put = (id: TemplateId, at: Vec2 | Vec2[], setup: Setup = {}) => {
    const [first, ...others] = (Array.isArray(at[0]) ? at : [at]) as [Vec2, ...Vec2[]];
    const { rotation = 0, size, parameters, materials, article } = setup;
    const z = setup.z ?? mountingHeight(id, HEIGHT);
    const [placementId, definitionId] = [newId(), newId()];
    run({
      type: 'addBody',
      id: placementId,
      definitionId,
      definition: {
        ...furnitureFrom(id),
        ...(size && { size }),
        ...(article && { productId: article.id }),
      } as ReturnType<typeof furnitureFrom>,
      ...(article && { product: article }),
      levelId,
      position: [...first, z],
      rotation,
    });
    if (parameters || materials)
      run({
        type: 'updateDefinition',
        id: definitionId,
        changes: { ...(parameters && { parameters }), ...(materials && { materials }) },
      });
    for (const [x, y] of others)
      run({ type: 'repeatBody', id: newId(), placementId, position: [x, y, z] });
  };

  // Küchenzeile an der oberen Wand, von links nach rechts.
  const back = 8000 - OUTER / 2;
  const green = { front };
  put('tallCabinet', [450, back - 300], { materials: green });
  put(
    'baseCabinet',
    [1050, 2250, 2850, 3450].map((x): Vec2 => [x, back - 300]),
    { materials: green },
  );
  put('sinkCabinet', [1650, back - 300], { materials: green });
  put('worktopCutout', [1650, back - 310], {
    size: [1800, 620, 40],
    materials: { arbeitsplatte: stone },
  });
  put('worktopCutout', [3150, back - 310], {
    size: [1200, 620, 40],
    parameters: { links: 30 },
    materials: { arbeitsplatte: stone },
  });
  put('sink', [1650, back - 310]);
  put('hob', [2850, back - 310]);
  put(
    'wallCabinet',
    [1050, 1650, 2250, 2850, 3450].map((x): Vec2 => [x, back - 180]),
    { materials: green },
  );
  put('fridge', [4050, back - 325]);

  put('table', [2600, 5300]);
  put('chair', [
    [2150, 5860],
    [3050, 5860],
  ]);
  put(
    'chair',
    [
      [2150, 4740],
      [3050, 4740],
    ],
    { rotation: 180 },
  );
  put('pendant', [2600, 5300], { article: product('Pendelleuchte', 'piece', 240) });
  put('rug', [4150, 1900], { rotation: 270 });
  put('sofa', [5942.5 - 475, 1900], {
    rotation: 270,
    materials: { bezug: linen },
    article: product('Sofa', 'piece', 1890, 'Leinen, salbei'),
  });
  put('coffeeTable', [4150, 1900], { rotation: 270 });
  put('armchair', [2700, 1900], { rotation: 90, materials: { bezug: linen } });
  put('sideboard', [150 + 210, 2300], { rotation: 90 });
  put('floorLamp', [5600, 3250]);

  put('bed', [9850 - 1060, 1850], { rotation: 270, materials: { bezug: linen } });
  put(
    'nightstand',
    [
      [9650, 695],
      [9650, 3005],
    ],
    { rotation: 270 },
  );
  put(
    'tableLamp',
    [
      [9650, 695],
      [9650, 3005],
    ],
    { z: FURNITURE_TEMPLATES.nightstand.size[2] },
  );
  put('cabinet', [6057.5 + 300, 1300], { rotation: 90, size: [2000, 600, 2300] });

  put('ceilingSpot', [
    [7100, 4300],
    [8900, 4300],
    [7400, 6300],
    [9000, 6300],
  ]);

  put('shower', [6057.5 + 450, back - 450]);
  put('toilet', [7420, back - 270]);
  put('bathtub', [9850 - 850, back - 375]);
  put('washbasin', [9850 - 240, 6100], { rotation: 270 });
  put('vanity', [9850 - 230, 6100], { rotation: 270, materials: green });
  put('mirrorCabinet', [9850 - 75, 6100], { rotation: 270 });

  run({
    type: 'addView',
    id: newId(),
    view: {
      name: 'Blick ins Wohnzimmer',
      levelId,
      camera: { position: [700, 6700, 1600], target: [4600, 1500, 800], fov: 60 },
    },
  });
  return history.document;
}
