import type { Point3 } from '../document/schema';

export interface SunPosition {
  /** Höhe über dem Horizont in Grad, nachts negativ. */
  altitude: number;
  /** Himmelsrichtung in Grad: 0 ist Norden, 90 Osten. */
  azimuth: number;
}

const RAD = Math.PI / 180;

/**
 * Sonnenstand nach dem Verfahren der NOAA, für Jahre um 2000 bis 2050 auf wenige Hundertstelgrad.
 * Die Lichtbrechung der Luft bleibt außen vor, sie zählt nur knapp über dem Horizont.
 */
export function sunPosition(at: Date, latitude: number, longitude: number): SunPosition {
  const days = at.getTime() / 86_400_000 - 10_957.5;
  const century = days / 36_525;
  const mean = (280.46646 + century * (36_000.76983 + century * 0.0003032)) % 360;
  const anomaly = (357.52911 + century * (35_999.05029 - 0.0001537 * century)) * RAD;
  const center =
    Math.sin(anomaly) * (1.914602 - century * 0.004817) +
    Math.sin(2 * anomaly) * 0.019993 +
    Math.sin(3 * anomaly) * 0.000289;
  const node = (125.04 - 1934.136 * century) * RAD;
  const ecliptic = (mean + center - 0.00569 - 0.00478 * Math.sin(node)) * RAD;
  const tilt = (23.439291 - century * 0.0130042 + 0.00256 * Math.cos(node)) * RAD;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const sidereal = (280.46061837 + 360.98564736629 * days + longitude) * RAD;
  const hour = sidereal - ascension;
  const phi = latitude * RAD;
  const altitude = Math.asin(
    Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hour),
  );
  const azimuth = Math.atan2(
    -Math.sin(hour),
    Math.tan(declination) * Math.cos(phi) - Math.sin(phi) * Math.cos(hour),
  );
  return { altitude: altitude / RAD, azimuth: (azimuth / RAD + 360) % 360 };
}

/**
 * Richtung vom Plan zur Sonne. `north` sagt, um wie viel Grad Norden im Uhrzeigersinn von „oben“
 * auf dem Plan abweicht.
 */
export function sunDirection({ altitude, azimuth }: SunPosition, north: number): Point3 {
  const turn = (azimuth + north) * RAD;
  const flat = Math.cos(altitude * RAD);
  return [Math.sin(turn) * flat, Math.cos(turn) * flat, Math.sin(altitude * RAD)];
}

/** Beleuchtungsstärke bei klarem Himmel in Lux: Sonne senkrecht zum Strahl, Himmel waagerecht. */
export function daylight({ altitude }: SunPosition): { sun: number; sky: number } {
  const height = Math.sin(altitude * RAD);
  if (altitude <= 0) {
    // Dämmerung: vom Sonnenuntergang bis zur Nacht nimmt das Licht gleichmäßig in Stufen ab.
    return { sun: 0, sky: 800 * Math.exp(altitude * 0.9) };
  }
  return { sun: 128_000 * Math.exp(-0.21 / height), sky: 800 + 15_500 * Math.sqrt(height) };
}

/** Farbe eines Temperaturstrahlers als lineare Anteile, der stärkste ist 1. */
export function colorOfKelvin(kelvin: number): Point3 {
  // Näherung von Krystek (1985) für den Farbort, danach Umrechnung nach sRGB.
  const t = Math.min(15_000, Math.max(1000, kelvin));
  const u =
    (0.860117757 + 1.54118254e-4 * t + 1.28641212e-7 * t * t) /
    (1 + 8.42420235e-4 * t + 7.08145163e-7 * t * t);
  const v =
    (0.317398726 + 4.22806245e-5 * t + 4.20481691e-8 * t * t) /
    (1 - 2.89741816e-5 * t + 1.61456053e-7 * t * t);
  const x = (3 * u) / (2 * u - 8 * v + 4);
  const y = (2 * v) / (2 * u - 8 * v + 4);
  const [X, Z] = [x / y, (1 - x - y) / y];
  const rgb = [
    3.2404542 * X - 1.5371385 - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 + 0.041556 * Z,
    0.0556434 * X - 0.2040259 + 1.0572252 * Z,
  ].map((value) => Math.max(0, value));
  const strongest = Math.max(...rgb);
  return rgb.map((value) => value / strongest) as Point3;
}
