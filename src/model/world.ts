import { solarEvents } from '../astro/solar';
import { isValidTimeZone } from '../time/zones';
import { dayMetrics, yearDays, type DayRow, type Schedule } from './metrics';
import { SCENARIOS, type Place, type ScenarioId } from './scenarios';

export interface City extends Place {
  name: string;
  country: string;
  population: number;
}

interface CitiesFile {
  source: string;
  timezones: string[];
  cities: [string, string, number, number, number, number][];
}

let citiesPromise: Promise<City[]> | undefined;

/** Carga el conjunto de ciudades (GeoNames, población ≥ 50 000). */
export function loadCities(): Promise<City[]> {
  citiesPromise ??= import('../data/cities.json').then((mod) => {
    const f = (mod.default ?? mod) as unknown as CitiesFile;
    return f.cities
      .map(([name, country, lat, lon, population, tzi]) => ({ name, country, lat, lon, population, tz: f.timezones[tzi] }))
      .filter((c) => isValidTimeZone(c.tz));
  });
  return citiesPromise;
}

export interface Bin {
  x0: number;
  x1: number;
  value: number;
}

/**
 * Distribución de la población por desfase del mediodía solar (reloj − 12:00) en un día.
 * Los extremos acumulan lo que queda fuera de ±`range` minutos.
 */
export function shiftHistogram(
  cities: City[],
  scenario: ScenarioId,
  dayMs: number,
  useEot: boolean,
  binWidth = 15,
  range = 180,
): { bins: Bin[]; total: number; shifts: Float64Array } {
  const s = SCENARIOS.find((x) => x.id === scenario)!;
  const n = (2 * range) / binWidth;
  const bins: Bin[] = Array.from({ length: n }, (_, i) => ({ x0: -range + i * binWidth, x1: -range + (i + 1) * binWidth, value: 0 }));
  const shifts = new Float64Array(cities.length);
  let total = 0;
  cities.forEach((c, i) => {
    const ev = solarEvents(dayMs, c.lat, c.lon);
    const offset = s.offset(c, dayMs, ev);
    // Sin EoT: se compara con el mediodía medio (12:00 de hora solar media).
    const noonUtc = useEot ? ev.noonUtc : 720 - 4 * c.lon;
    const shift = noonUtc + offset - 720;
    shifts[i] = shift;
    const k = Math.max(0, Math.min(n - 1, Math.floor((shift + range) / binWidth)));
    bins[k].value += c.population;
    total += c.population;
  });
  return { bins, total, shifts };
}

export interface WorldScenarioMetrics {
  id: ScenarioId;
  /** Medias ponderadas por población, por persona y año. */
  meanAbsShift: number;
  darkWakingHours: number;
  lightSleepingHours: number;
  eveningLightHours: number;
  lateSunriseDays: number;
  /** Fracción de población con al menos un cambio de hora al año. */
  shareWithChanges: number;
}

/**
 * Métricas anuales ponderadas por población para todos los escenarios.
 * Muestrea el año cada `step` días y devuelve el control al navegador cada
 * cierto número de ciudades para no bloquear la interfaz.
 */
export async function worldScenarioMetrics(
  cities: City[],
  year: number,
  schedule: Schedule,
  step = 7,
  onProgress?: (p: number) => void,
): Promise<WorldScenarioMetrics[]> {
  const days = yearDays(year, step);
  const acc = SCENARIOS.map((s) => ({ id: s.id, abs: 0, dark: 0, light: 0, eve: 0, late: 0, changes: 0 }));
  let W = 0;
  for (let ci = 0; ci < cities.length; ci++) {
    const c = cities[ci];
    const w = c.population;
    W += w;
    const evs = days.map((d) => solarEvents(d, c.lat, c.lon));
    SCENARIOS.forEach((s, si) => {
      let abs = 0, dark = 0, light = 0, eve = 0, late = 0;
      let prev = NaN, changed = false;
      for (let k = 0; k < days.length; k++) {
        const ev = evs[k];
        const offset = s.offset(c, days[k], ev);
        const row: DayRow = {
          dayMs: days[k],
          offset,
          sunrise: ev.sunriseUtc + offset,
          noon: ev.noonUtc + offset,
          sunset: ev.sunsetUtc + offset,
          dayLength: ev.dayLength,
          polar: ev.polar,
        };
        abs += Math.abs(row.noon - 720);
        const m = dayMetrics(row, schedule);
        dark += m.darkWaking;
        light += m.lightSleeping;
        eve += m.eveningLight;
        if (m.lateSunrise) late++;
        if (Number.isFinite(prev) && Math.abs(offset - prev) >= 30) changed = true;
        prev = offset;
      }
      const a = acc[si];
      a.abs += (w * abs) / days.length;
      a.dark += (w * dark * step) / 60;
      a.light += (w * light * step) / 60;
      a.eve += (w * eve * step) / 60;
      a.late += w * late * step;
      if (changed) a.changes += w;
    });
    if (ci % 400 === 399) {
      onProgress?.(ci / cities.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  onProgress?.(1);
  return acc.map((a) => ({
    id: a.id,
    meanAbsShift: a.abs / W,
    darkWakingHours: a.dark / W,
    lightSleepingHours: a.light / W,
    eveningLightHours: a.eve / W,
    lateSunriseDays: a.late / W,
    shareWithChanges: a.changes / W,
  }));
}
