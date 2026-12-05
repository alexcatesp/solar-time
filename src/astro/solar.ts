/**
 * Cálculos de posición solar según los algoritmos de la NOAA (Global Monitoring
 * Laboratory, "Solar Calculator"), basados en J. Meeus, *Astronomical
 * Algorithms* (2.ª ed., 1998). Precisión típica: < 1 min para orto, ocaso y
 * mediodía solar entre ±72° de latitud en los años 1800–2100.
 *
 * Convenciones:
 *  - Longitud positiva hacia el este, latitud positiva hacia el norte (grados).
 *  - Todos los instantes se expresan en minutos UTC contados desde las 00:00 UTC
 *    del día considerado (`dayMs` = milisegundos Unix de esa medianoche UTC).
 *  - Ecuación del tiempo (EoT) = hora solar aparente − hora solar media, en
 *    minutos. Positiva cuando el reloj de sol va adelantado (p. ej. noviembre).
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const MIN_PER_DAY = 1440;
const MS_PER_MIN = 60_000;

/** Altura aparente del centro del Sol en el orto/ocaso: refracción (34′) + semidiámetro (16′). */
export const SUNRISE_ALTITUDE = -0.833;

export function julianDay(ms: number): number {
  return ms / 86_400_000 + 2_440_587.5;
}

export interface SunParams {
  /** Ecuación del tiempo, en minutos. */
  eot: number;
  /** Declinación solar, en grados. */
  decl: number;
}

/** Ecuación del tiempo y declinación para un día juliano. */
export function sunParams(jd: number): SunParams {
  const T = (jd - 2_451_545) / 36_525;
  const L0 = mod360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const Mr = M * RAD;
  const C =
    Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * Mr) * 0.000289;
  const trueLong = L0 + C;
  const omega = (125.04 - 1934.136 * T) * RAD;
  const appLong = trueLong - 0.00569 - 0.00478 * Math.sin(omega);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * RAD;
  const decl = Math.asin(Math.sin(eps) * Math.sin(appLong * RAD)) * DEG;
  const y = Math.tan(eps / 2) ** 2;
  const L0r = L0 * RAD;
  const eotRad =
    y * Math.sin(2 * L0r) -
    2 * e * Math.sin(Mr) +
    4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r) -
    0.5 * y * y * Math.sin(4 * L0r) -
    1.25 * e * e * Math.sin(2 * Mr);
  return { eot: 4 * eotRad * DEG, decl };
}

/**
 * Ángulo horario (grados) del Sol a una altura dada. Devuelve 0 si el Sol no
 * alcanza esa altura (noche polar) y 180 si no baja de ella (día polar).
 */
export function hourAngle(lat: number, decl: number, altitude = SUNRISE_ALTITUDE): number {
  const phi = lat * RAD;
  const d = decl * RAD;
  const cosH = (Math.sin(altitude * RAD) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d));
  if (cosH >= 1) return 0;
  if (cosH <= -1) return 180;
  return Math.acos(cosH) * DEG;
}

export type Polar = 'day' | 'night' | null;

export interface SolarEvents {
  /** Paso del Sol por el meridiano local (mediodía solar aparente), minutos UTC. */
  noonUtc: number;
  /** Orto, minutos UTC (NaN en día o noche polar). */
  sunriseUtc: number;
  /** Ocaso, minutos UTC (NaN en día o noche polar). */
  sunsetUtc: number;
  /** Duración del día (Sol por encima de −0,833°), minutos. */
  dayLength: number;
  /** Ecuación del tiempo en el mediodía solar, minutos. */
  eot: number;
  /** Declinación en el mediodía solar, grados. */
  decl: number;
  polar: Polar;
}

/** Medianoche UTC (ms) de un día civil dado. `month` empieza en 1. */
export function utcDay(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day);
}

/** Mediodía solar (paso por el meridiano), orto y ocaso para un día y un lugar. */
export function solarEvents(dayMs: number, lat: number, lon: number): SolarEvents {
  // Mediodía solar: iteramos porque la EoT depende del instante en que se evalúa.
  let noon = 720 - 4 * lon;
  let p = sunParams(julianDay(dayMs + noon * MS_PER_MIN));
  noon = 720 - 4 * lon - p.eot;
  p = sunParams(julianDay(dayMs + noon * MS_PER_MIN));
  noon = 720 - 4 * lon - p.eot;

  const ha0 = hourAngle(lat, p.decl);
  if (ha0 === 0 || ha0 === 180) {
    const polar: Polar = ha0 === 0 ? 'night' : 'day';
    return {
      noonUtc: noon,
      sunriseUtc: NaN,
      sunsetUtc: NaN,
      dayLength: polar === 'day' ? MIN_PER_DAY : 0,
      eot: p.eot,
      decl: p.decl,
      polar,
    };
  }
  // Refinamos orto y ocaso evaluando la declinación en su propio instante.
  const refine = (sign: -1 | 1): number => {
    let t = noon + sign * 4 * ha0;
    const q = sunParams(julianDay(dayMs + t * MS_PER_MIN));
    const ha = hourAngle(lat, q.decl);
    const n = 720 - 4 * lon - q.eot;
    t = n + sign * 4 * ha;
    return t;
  };
  const sunriseUtc = refine(-1);
  const sunsetUtc = refine(1);
  return {
    noonUtc: noon,
    sunriseUtc,
    sunsetUtc,
    dayLength: sunsetUtc - sunriseUtc,
    eot: p.eot,
    decl: p.decl,
    polar: null,
  };
}

/** Desfase de la hora solar media local respecto a UTC (minutos): 4 min por grado. */
export function meanSolarOffset(lon: number): number {
  return 4 * lon;
}

function mod360(x: number): number {
  return ((x % 360) + 360) % 360;
}
