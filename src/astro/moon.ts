/**
 * Luna: salidas, puestas y fase, con astronomy-engine (Cross, MIT), que modela la
 * paralaje, el semidiámetro y la refracción estándar en el horizonte.
 */
import { Body, Equator, Horizon, Illumination, MakeTime, MoonPhase, Observer, SearchMoonPhase, SearchRiseSet } from 'astronomy-engine';

const DAY = 86_400_000;

export interface MoonDay {
  /** Instantes (ms) de salida y puesta dentro de [t0, t0 + 24 h), en orden. */
  events: { type: 'rise' | 'set'; ms: number }[];
  /** ¿Está la Luna sobre el horizonte al empezar la ventana? */
  upAtStart: boolean;
  /** Intervalos (ms) con la Luna sobre el horizonte dentro de la ventana. */
  above: [number, number][];
}

export function moonAltitude(ms: number, lat: number, lon: number): number {
  const obs = new Observer(lat, lon, 0);
  const t = MakeTime(new Date(ms));
  const eq = Equator(Body.Moon, t, obs, true, true);
  return Horizon(t, obs, eq.ra, eq.dec, 'normal').altitude;
}

/** Salidas y puestas de la Luna en las 24 h que empiezan en `t0`. */
export function moonDay(t0: number, lat: number, lon: number): MoonDay {
  const obs = new Observer(lat, lon, 0);
  const end = t0 + DAY;
  const events: MoonDay['events'] = [];
  for (const [dir, type] of [[+1, 'rise'], [-1, 'set']] as const) {
    let from = t0;
    // Como mucho hay dos sucesos del mismo tipo en un día.
    for (let i = 0; i < 2; i++) {
      const r = SearchRiseSet(Body.Moon, obs, dir, MakeTime(new Date(from)), (end - from) / DAY);
      if (!r) break;
      const ms = r.date.getTime();
      if (ms >= end) break;
      events.push({ type, ms });
      from = ms + 60_000;
    }
  }
  events.sort((a, b) => a.ms - b.ms);
  // El estado inicial es el contrario del primer suceso; sin sucesos, se mide la altura.
  const upAtStart = events.length ? events[0].type === 'set' : moonAltitude(t0, lat, lon) > 0;
  const above: [number, number][] = [];
  let up = upAtStart;
  let since = t0;
  for (const e of events) {
    if (e.type === 'set' && up) above.push([since, e.ms]);
    if (e.type === 'rise') since = e.ms;
    up = e.type === 'rise';
  }
  if (up) above.push([since, end]);
  return { events, upAtStart, above };
}

/** Próximo suceso de un tipo a partir de `from` (busca hasta 2 días). */
export function nextMoonEvent(from: number, lat: number, lon: number, type: 'rise' | 'set'): number | null {
  const r = SearchRiseSet(Body.Moon, new Observer(lat, lon, 0), type === 'rise' ? +1 : -1, MakeTime(new Date(from)), 2);
  return r ? r.date.getTime() : null;
}

export type PhaseName =
  | 'Luna nueva'
  | 'Creciente'
  | 'Cuarto creciente'
  | 'Gibosa creciente'
  | 'Luna llena'
  | 'Gibosa menguante'
  | 'Cuarto menguante'
  | 'Menguante';

export interface MoonPhaseInfo {
  /** Longitud de fase: 0 = nueva, 90 = cuarto creciente, 180 = llena, 270 = cuarto menguante. */
  angle: number;
  /** Fracción iluminada del disco (0–1). */
  fraction: number;
  waxing: boolean;
  name: PhaseName;
}

export function phaseName(angle: number): PhaseName {
  const a = ((angle % 360) + 360) % 360;
  if (a < 11.25 || a >= 348.75) return 'Luna nueva';
  if (a < 78.75) return 'Creciente';
  if (a < 101.25) return 'Cuarto creciente';
  if (a < 168.75) return 'Gibosa creciente';
  if (a < 191.25) return 'Luna llena';
  if (a < 258.75) return 'Gibosa menguante';
  if (a < 281.25) return 'Cuarto menguante';
  return 'Menguante';
}

export function moonPhase(ms: number): MoonPhaseInfo {
  const date = new Date(ms);
  const angle = MoonPhase(date);
  const fraction = Illumination(Body.Moon, date).phase_fraction;
  return { angle, fraction, waxing: angle < 180, name: phaseName(angle) };
}

/** Próxima luna nueva y llena a partir de `ms`. */
export function nextPhases(ms: number): { newMoon: number | null; fullMoon: number | null } {
  const at = (lon: number) => SearchMoonPhase(lon, new Date(ms), 40)?.date.getTime() ?? null;
  return { newMoon: at(0), fullMoon: at(180) };
}
