/**
 * Hora solar local en un instante dado y relaciones entre dos puntos.
 * Base: docs/fundamentos/01-astronomia.md (§1.3 y §1.4).
 *
 * Convenciones: longitudes en grados, positivas al este; tiempos en minutos.
 */
import { julianDay, sunParams } from './solar';

const RAD = Math.PI / 180;
const DAY_MIN = 1440;
/** Radio medio terrestre (IUGG), km. */
export const EARTH_RADIUS_KM = 6371.0088;

/** Minutos UTC transcurridos desde las 00:00 UTC del día de `ms`. */
export function utcMinutes(ms: number): number {
  return (((ms % 86_400_000) + 86_400_000) % 86_400_000) / 60_000;
}

/** Normaliza minutos de reloj a [0, 1440). */
export function wrapDay(min: number): number {
  return ((min % DAY_MIN) + DAY_MIN) % DAY_MIN;
}

/** Normaliza una diferencia horaria a (−720, 720]. */
export function wrapDiff(min: number): number {
  const w = wrapDay(min);
  return w > 720 ? w - DAY_MIN : w;
}

/** Hora solar media local (minutos desde medianoche local media). */
export function meanSolarTime(ms: number, lon: number): number {
  return wrapDay(utcMinutes(ms) + 4 * lon);
}

/** Hora solar aparente local (reloj de sol). `eot` en minutos; si no se da, se calcula. */
export function apparentSolarTime(ms: number, lon: number, eot = sunParams(julianDay(ms)).eot): number {
  return wrapDay(utcMinutes(ms) + 4 * lon + eot);
}

/** Diferencia de hora solar B − A (idéntica en hora media y aparente): 4 min por grado. */
export function solarDifference(lonA: number, lonB: number): number {
  return wrapDiff(4 * (lonB - lonA));
}

export interface Subsolar {
  lat: number;
  lon: number;
  /** Ecuación del tiempo (min) y declinación (°) en ese instante. */
  eot: number;
  decl: number;
}

/**
 * Punto subsolar: donde el Sol está en el cénit en el instante `ms`.
 * Su meridiano es exactamente el de las 12:00 de hora solar aparente.
 */
export function subsolarPoint(ms: number): Subsolar {
  const { eot, decl } = sunParams(julianDay(ms));
  const lon = wrapDiff(720 - utcMinutes(ms) - eot) / 4;
  return { lat: decl, lon, eot, decl };
}

/** Altura geométrica del Sol (°) sobre el horizonte en (lat, lon) dado el punto subsolar. */
export function solarAltitude(lat: number, lon: number, sub: Pick<Subsolar, 'lat' | 'lon'>): number {
  const s =
    Math.sin(lat * RAD) * Math.sin(sub.lat * RAD) +
    Math.cos(lat * RAD) * Math.cos(sub.lat * RAD) * Math.cos((lon - sub.lon) * RAD);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

export type Illumination = 'day' | 'civil' | 'nautical' | 'astronomical' | 'night';

/** Clasificación por altura del Sol: orto/ocaso a −0,833°, crepúsculos a −6°, −12° y −18°. */
export function illumination(altitude: number): Illumination {
  if (altitude > -0.833) return 'day';
  if (altitude > -6) return 'civil';
  if (altitude > -12) return 'nautical';
  if (altitude > -18) return 'astronomical';
  return 'night';
}

/** Distancia ortodrómica (fórmula del semiverseno), km. */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Segundos de hora solar por kilómetro recorrido hacia el este a una latitud dada. */
export function secondsPerKmEast(lat: number): number {
  const kmPerDeg = (2 * Math.PI * EARTH_RADIUS_KM) / 360 * Math.cos(lat * RAD);
  return kmPerDeg > 0 ? 240 / kmPerDeg : Infinity;
}
