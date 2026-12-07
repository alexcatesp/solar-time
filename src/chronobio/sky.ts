/**
 * Momentos solares del día en hora solar aparente local (minutos desde la
 * medianoche solar; el mediodía es siempre 720). Base de la esfera de ChronoBio.
 */
import { SUNRISE_ALTITUDE, hourAngle, julianDay, sunParams } from '../astro/solar';
import { duration } from '../ui/format';

export const ALTITUDES = { sunrise: SUNRISE_ALTITUDE, civil: -6, nautical: -12, astronomical: -18 } as const;
export type Threshold = keyof typeof ALTITUDES;

export interface SkyDay {
  /** Declinación del Sol (°). */
  decl: number;
  /** Ecuación del tiempo (min). */
  eot: number;
  /** Altura del Sol en la culminación (°). */
  noonAltitude: number;
  /**
   * Semiarco en minutos para cada umbral: el Sol está por encima del umbral entre
   * 720 − semiarco y 720 + semiarco. 0 = nunca lo alcanza; 720 = nunca baja de él.
   */
  half: Record<Threshold, number>;
}

export function skyDay(lat: number, ms: number): SkyDay {
  const { decl, eot } = sunParams(julianDay(ms));
  const half = {} as Record<Threshold, number>;
  for (const k of Object.keys(ALTITUDES) as Threshold[]) half[k] = hourAngle(lat, decl, ALTITUDES[k]) * 4;
  const noonAltitude = 90 - Math.abs(lat - decl);
  return { decl, eot, noonAltitude, half };
}

/** Hora solar del inicio (mañana) y del fin (tarde) de un umbral; NaN si no ocurre. */
export function eventTimes(sky: SkyDay, k: Threshold): { start: number; end: number } {
  const h = sky.half[k];
  if (h <= 0 || h >= 720) return { start: NaN, end: NaN };
  return { start: 720 - h, end: 720 + h };
}

export type MomentId = 'noche' | 'alba' | 'aurora' | 'manana' | 'mediodia' | 'tarde' | 'anochecer' | 'crepusculo' | 'dia-polar' | 'noche-polar';

export const MOMENT_LABEL: Record<MomentId, string> = {
  noche: 'Noche',
  alba: 'Alba',
  aurora: 'Aurora',
  manana: 'Mañana',
  mediodia: 'Mediodía',
  tarde: 'Tarde',
  anochecer: 'Anochecer',
  crepusculo: 'Crepúsculo',
  'dia-polar': 'Día polar',
  'noche-polar': 'Noche polar',
};

export interface Moment {
  id: MomentId;
  label: string;
  /** Relación con el momento clave más cercano: «1 h 54 min tras el orto». */
  detail: string;
  /** Dato complementario: luz que queda, altura del Sol… */
  extra: string;
}

/** Margen alrededor de la culminación que se llama «mediodía» (min). */
export const NOON_SPAN = 30;

const fwd = (from: number, to: number) => (((to - from) % 1440) + 1440) % 1440;

/** Momento del día para una hora solar aparente `t` (min) y un día solar. */
export function momentAt(t: number, sky: SkyDay): Moment {
  const { half } = sky;
  const d = t - 720;
  const a = Math.abs(d);
  const morning = d < 0;
  const sunrise = 720 - half.sunrise;
  const sunset = 720 + half.sunrise;
  const mk = (id: MomentId, detail: string, extra = ''): Moment => ({ id, label: MOMENT_LABEL[id], detail, extra });

  if (half.sunrise >= 720) return mk('dia-polar', 'el Sol no se pone hoy', `${Math.round(sky.noonAltitude)}° al mediodía`);
  if (half.sunrise <= 0) {
    return mk('noche-polar', 'el Sol no sale hoy', a < half.civil ? 'luz de crepúsculo civil' : a < half.astronomical ? 'cielo de crepúsculo' : '');
  }
  const light = half.sunrise > 0 ? `quedan ${duration(sunset - t)} de luz` : '';
  if (a <= NOON_SPAN && half.sunrise > a) return mk('mediodia', `Sol a ${Math.round(sky.noonAltitude)}° de altura`, light);
  if (a < half.sunrise) {
    return morning ? mk('manana', `${duration(t - sunrise)} tras el orto`, light) : mk('tarde', `${duration(sunset - t)} para el ocaso`, `${duration(t - 720)} tras el mediodía`);
  }
  if (a < half.civil) {
    return morning ? mk('aurora', `${duration(sunrise - t)} para el orto`) : mk('anochecer', `${duration(t - sunset)} tras el ocaso`);
  }
  if (a < half.astronomical) {
    return morning ? mk('alba', `${duration(sunrise - t)} para el orto`) : mk('crepusculo', `${duration(720 + half.astronomical - t)} para la noche cerrada`);
  }
  // Noche cerrada: cuenta hasta el alba siguiente (o el orto si no hay noche astronómica).
  const next = half.astronomical < 720 ? 720 - half.astronomical : sunrise;
  return mk('noche', `${duration(fwd(t, next))} para el alba`, half.sunrise > 0 ? `orto en ${duration(fwd(t, sunrise))}` : '');
}


/** Duración del día (min) por encima del horizonte aparente. */
export function dayLength(sky: SkyDay): number {
  return 2 * sky.half.sunrise;
}
