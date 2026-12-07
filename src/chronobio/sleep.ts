/**
 * Modelo orientativo de ventana de sueño de ChronoBio. No es una recomendación
 * clínica: no existe una fórmula validada que dé la hora de dormir a partir del
 * Sol y del cronotipo. Los parámetros están a la vista y documentados.
 *
 * 1. Ancla natural. Con luz natural, la noche biológica se centra cerca de la
 *    medianoche solar (Stothard et al., 2017) y el sueño queda algo después: en
 *    sociedades sin electricidad empieza unas 3,3 h tras el ocaso y acaba antes del
 *    orto (Yetish et al., 2015). Con luz eléctrica, el punto medio del sueño en días
 *    libres en Europa central ronda las 04:00 de hora solar (Kantermann et al., 2007,
 *    fig. 1, lectura aproximada), y la luz natural adelanta el reloj unas 2 h
 *    (Wright et al., 2013; Stothard et al., 2017). De ahí NATURAL_ANCHOR ≈ 01:45.
 * 2. Cronotipo. El punto medio del sueño en días libres corregido (MSFsc, MCTQ;
 *    Roenneberg) desplaza el centro, pero solo a medias (CHRONO_WEIGHT): con luz
 *    natural los cronotipos se acercan entre sí (Wright et al., 2013).
 * 3. Estación. Unos 20 min más de sueño en invierno que en verano (Kantermann et
 *    al., 2007), repartidos en ±SEASON_HALF_RANGE según la duración de la noche.
 */
import { hourAngle } from '../astro/solar';

/** Centro natural del sueño, minutos tras la medianoche solar (01:45). */
export const NATURAL_ANCHOR = 105;
/** Punto medio de referencia del sueño en días libres con luz eléctrica, en hora solar (04:00). */
export const MSF_REFERENCE_SOLAR = 240;
/** Fracción del desvío de cronotipo que se aplica. */
export const CHRONO_WEIGHT = 0.5;
/** Límite del desplazamiento por cronotipo (min). */
export const CHRONO_LIMIT = 120;
/** Semiamplitud del ajuste estacional de la duración (min). */
export const SEASON_HALF_RANGE = 10;
export const DEFAULT_DURATION = 480;

const mod = (x: number) => ((x % 1440) + 1440) % 1440;
/** Diferencia circular a − b en (−720, 720]. */
const circ = (a: number, b: number) => {
  const d = mod(a - b);
  return d > 720 ? d - 1440 : d;
};

export interface ChronotypeAnswers {
  /** Hora (reloj legal, min) a la que te duermes los días libres. */
  freeOnset: number;
  /** Hora a la que te despiertas los días libres, sin despertador. */
  freeWake: number;
  /** Lo mismo en días laborables (opcional, para corregir la deuda de sueño). */
  workOnset?: number;
  workWake?: number;
  /** Días laborables por semana. */
  workDays?: number;
}

/**
 * Punto medio del sueño en días libres corregido por deuda de sueño (MSFsc), en
 * minutos de reloj legal, módulo 24 h.
 */
export function msfsc(a: ChronotypeAnswers): number {
  const sdf = mod(a.freeWake - a.freeOnset);
  const msf = a.freeOnset + sdf / 2;
  if (a.workOnset == null || a.workWake == null) return mod(msf);
  const sdw = mod(a.workWake - a.workOnset);
  const wd = a.workDays ?? 5;
  const sdweek = (sdw * wd + sdf * (7 - wd)) / 7;
  return mod(sdf > sdw ? msf - (sdf - sdweek) / 2 : msf);
}

/** Desplazamiento del centro del sueño por cronotipo (min), dado el MSFsc en hora solar. */
export function chronotypeShift(msfscSolar: number | null): number {
  if (msfscSolar == null || !Number.isFinite(msfscSolar)) return 0;
  const s = CHRONO_WEIGHT * circ(msfscSolar, MSF_REFERENCE_SOLAR);
  return Math.max(-CHRONO_LIMIT, Math.min(CHRONO_LIMIT, s));
}

/**
 * Factor estacional en [−1, 1]: +1 en la noche más larga del año en esa latitud,
 * −1 en la más corta, 0 en los equinoccios o en el ecuador.
 */
export function seasonFactor(lat: number, decl: number): number {
  const longest = 1440 - 8 * hourAngle(lat, lat >= 0 ? -23.44 : 23.44);
  const now = 1440 - 8 * hourAngle(lat, decl);
  const span = longest - 720;
  // Cerca del ecuador la noche apenas cambia: sin ajuste estacional.
  if (Math.abs(span) < 10) return 0;
  return Math.max(-1, Math.min(1, (now - 720) / span));
}

export interface SleepWindow {
  /** Centro, inicio y fin en hora solar aparente (min, módulo 24 h). */
  center: number;
  start: number;
  end: number;
  duration: number;
  /** Componentes, para explicarlos en la interfaz. */
  shift: number;
  seasonal: number;
}

export function sleepWindow(opts: { lat: number; decl: number; msfscSolar: number | null; duration?: number }): SleepWindow {
  const shift = chronotypeShift(opts.msfscSolar);
  const seasonal = SEASON_HALF_RANGE * seasonFactor(opts.lat, opts.decl);
  const dur = (opts.duration ?? DEFAULT_DURATION) + seasonal;
  const center = mod(NATURAL_ANCHOR + shift);
  return { center, start: mod(center - dur / 2), end: mod(center + dur / 2), duration: dur, shift, seasonal };
}
