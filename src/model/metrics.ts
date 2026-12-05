import { solarEvents, type SolarEvents } from '../astro/solar';
import type { Place, Scenario } from './scenarios';

/** Horario social de referencia, en minutos de reloj (0–1440). */
export interface Schedule {
  /** Hora de levantarse (p. ej. 420 = 07:00). */
  wake: number;
  /** Hora de acostarse (p. ej. 1380 = 23:00). Debe ser > wake. */
  sleep: number;
  /** Inicio de la "tarde de ocio" (p. ej. 1080 = 18:00). */
  evening: number;
}

export const DEFAULT_SCHEDULE: Schedule = { wake: 7 * 60, sleep: 23 * 60, evening: 18 * 60 };

export interface DayRow {
  dayMs: number;
  /** Desfase del reloj respecto a UTC ese día (minutos). */
  offset: number;
  /** Hora de reloj (minutos) del orto, del paso por el meridiano y del ocaso. */
  sunrise: number;
  noon: number;
  sunset: number;
  dayLength: number;
  polar: SolarEvents['polar'];
}

export function dayRow(place: Place, scenario: Scenario, dayMs: number, ev = solarEvents(dayMs, place.lat, place.lon)): DayRow {
  const offset = scenario.offset(place, dayMs, ev);
  return {
    dayMs,
    offset,
    sunrise: ev.sunriseUtc + offset,
    noon: ev.noonUtc + offset,
    sunset: ev.sunsetUtc + offset,
    dayLength: ev.dayLength,
    polar: ev.polar,
  };
}

/** Días (medianoche UTC) de un año civil, cada `step` días. */
export function yearDays(year: number, step = 1): number[] {
  const out: number[] = [];
  const end = Date.UTC(year + 1, 0, 1);
  for (let t = Date.UTC(year, 0, 1); t < end; t += step * 86_400_000) out.push(t);
  return out;
}

export function annualSeries(place: Place, scenario: Scenario, year: number, step = 1): DayRow[] {
  return yearDays(year, step).map((d) => dayRow(place, scenario, d));
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Intervalo de luz diurna en minutos de reloj ([0,0] en noche polar). */
function daylight(r: DayRow): [number, number] {
  if (r.polar === 'day') return [-Infinity, Infinity];
  if (r.polar === 'night') return [0, 0];
  return [r.sunrise, r.sunset];
}

export interface DayMetrics {
  /** Minutos de oscuridad durante la vigilia [wake, sleep]. */
  darkWaking: number;
  /** Minutos de luz mientras se duerme. */
  lightSleeping: number;
  /** Minutos de luz entre `evening` y `sleep`. */
  eveningLight: number;
  /** ¿Amanece después de la hora de levantarse? */
  lateSunrise: boolean;
}

export function dayMetrics(r: DayRow, s: Schedule): DayMetrics {
  const [d0, d1] = daylight(r);
  const awake = s.sleep - s.wake;
  const lightAwake = overlap(d0, d1, s.wake, s.sleep);
  return {
    darkWaking: awake - lightAwake,
    lightSleeping: Math.max(0, r.dayLength - lightAwake),
    eveningLight: overlap(d0, d1, s.evening, s.sleep),
    lateSunrise: r.polar === 'night' || (r.polar === null && r.sunrise > s.wake),
  };
}

export interface AnnualMetrics {
  /** Media del desfase "mediodía solar de reloj − 12:00" (minutos). */
  meanNoonShift: number;
  /** Media del valor absoluto de ese desfase (minutos). */
  meanAbsNoonShift: number;
  minNoon: number;
  maxNoon: number;
  latestSunrise: number;
  earliestSunset: number;
  /** Horas al año. */
  darkWakingHours: number;
  lightSleepingHours: number;
  eveningLightHours: number;
  /** Días al año con orto posterior a la hora de levantarse. */
  lateSunriseDays: number;
  /** Número de cambios de hora en el año. */
  clockChanges: number;
}

/** Resume una serie anual. Si la serie está muestreada cada `step` días, escala los totales. */
export function summarize(rows: DayRow[], s: Schedule, step = 1): AnnualMetrics {
  let sumShift = 0, sumAbs = 0, minNoon = Infinity, maxNoon = -Infinity;
  let latestSunrise = -Infinity, earliestSunset = Infinity;
  let dark = 0, lightSleep = 0, evening = 0, late = 0, changes = 0;
  rows.forEach((r, i) => {
    const shift = r.noon - 720;
    sumShift += shift;
    sumAbs += Math.abs(shift);
    minNoon = Math.min(minNoon, r.noon);
    maxNoon = Math.max(maxNoon, r.noon);
    if (r.polar === null) {
      latestSunrise = Math.max(latestSunrise, r.sunrise);
      earliestSunset = Math.min(earliestSunset, r.sunset);
    }
    const m = dayMetrics(r, s);
    dark += m.darkWaking;
    lightSleep += m.lightSleeping;
    evening += m.eveningLight;
    if (m.lateSunrise) late++;
    // Un "cambio de hora" es un salto entero de al menos 30 min entre días consecutivos
    // (la hora aparente varía segundos al día y no cuenta).
    if (i > 0 && Math.abs(r.offset - rows[i - 1].offset) >= 30) changes++;
  });
  const n = rows.length;
  return {
    meanNoonShift: sumShift / n,
    meanAbsNoonShift: sumAbs / n,
    minNoon,
    maxNoon,
    latestSunrise,
    earliestSunset,
    darkWakingHours: (dark * step) / 60,
    lightSleepingHours: (lightSleep * step) / 60,
    eveningLightHours: (evening * step) / 60,
    lateSunriseDays: late * step,
    clockChanges: changes,
  };
}
