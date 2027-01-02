import {
  labelPoint,
  newId,
  sunPosition,
  type Command,
  type LevelPlan,
  type Lighting,
} from '@interior-studio/core';

/** Berlin am Nachmittag: eine brauchbare Annahme, bis jemand Ort und Zeit einstellt. */
export const defaultLighting = (now: Date): Lighting => {
  const at = new Date(now);
  at.setHours(15, 0, 0, 0);
  return {
    mode: 'neutral',
    latitude: 52.52,
    longitude: 13.405,
    north: 0,
    at: at.toISOString(),
    exposure: 0,
  };
};

export const PLACES: Record<string, [number, number]> = {
  Berlin: [52.52, 13.405],
  Bern: [46.948, 7.447],
  Frankfurt: [50.11, 8.682],
  Hamburg: [53.551, 9.994],
  Köln: [50.938, 6.96],
  Leipzig: [51.34, 12.373],
  München: [48.137, 11.575],
  Stuttgart: [48.776, 9.183],
  Wien: [48.208, 16.373],
  Zürich: [47.377, 8.541],
};

const DIRECTIONS = [
  'Norden',
  'Nordosten',
  'Osten',
  'Südosten',
  'Süden',
  'Südwesten',
  'Westen',
  'Nordwesten',
];

export function describeSun({ at, latitude, longitude }: Lighting): string {
  const { altitude, azimuth } = sunPosition(new Date(at), latitude, longitude);
  if (altitude <= 0) return 'Die Sonne steht unter dem Horizont. Es leuchten nur die Leuchten.';
  const direction = DIRECTIONS[Math.round(azimuth / 45) % 8]!;
  return `Die Sonne steht im ${direction}, ${Math.round(altitude)} Grad hoch.`;
}

/** Zeitpunkt für ein Eingabefeld, in der Zeitzone dieses Geräts. */
export function localTime(at: string): string {
  const date = new Date(at);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

/** Eine Leuchte unter der Decke, in der Mitte des gewählten oder ersten Raums. */
export function addLightCommand(
  plan: LevelPlan,
  roomId: string | undefined,
  kind: 'lamp' | 'spot',
): Extract<Command, { type: 'addLight' }> {
  const region =
    plan.rooms.find(({ room, region }) => region && room.id === roomId)?.region ?? plan.regions[0];
  const [x, y] = region ? labelPoint(region) : [0, 0];
  const taken = plan.lights.filter(({ position }) => position[1] === Math.round(y)).length;
  return {
    type: 'addLight',
    id: newId(),
    light: {
      levelId: plan.level.id,
      name: `${kind === 'lamp' ? 'Leuchte' : 'Strahler'} ${plan.lights.length + 1}`,
      kind,
      position: [
        Math.round(x) + taken * 300,
        Math.round(y),
        Math.max(0, plan.level.height - (kind === 'lamp' ? 400 : 50)),
      ],
      lumens: kind === 'lamp' ? 1500 : 600,
      kelvin: 2700,
      beam: 60,
    },
  };
}
