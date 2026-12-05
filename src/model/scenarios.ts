import { meanSolarOffset, type SolarEvents } from '../astro/solar';
import { tzOffsetMinutes, zoneRegime } from '../time/zones';

export interface Place {
  lat: number;
  lon: number;
  /** Zona IANA (p. ej. "Europe/Madrid"). */
  tz: string;
}

export type ScenarioId = 'actual' | 'standard' | 'summer' | 'natural' | 'mean' | 'apparent';

export interface Scenario {
  id: ScenarioId;
  name: string;
  short: string;
  description: string;
  /**
   * Desfase del reloj respecto a UTC (minutos) en un lugar y un día.
   * `ev` son los fenómenos solares de ese día (necesarios para la hora aparente
   * y para fijar el instante en que se evalúa la regla de horario de verano).
   */
  offset(place: Place, dayMs: number, ev: SolarEvents): number;
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'actual',
    name: 'Hora legal actual',
    short: 'Actual',
    description:
      'La hora oficial vigente en cada zona IANA, con su cambio estacional si lo tiene (p. ej. UTC+1 / UTC+2 en España peninsular).',
    offset: (p, dayMs, ev) => tzOffsetMinutes(p.tz, dayMs + ev.noonUtc * 60_000),
  },
  {
    id: 'standard',
    name: 'Hora estándar permanente',
    short: 'Invierno fijo',
    description: 'Se suprime el cambio y se mantiene todo el año la hora de invierno de cada zona.',
    offset: (p, dayMs) => zoneRegime(p.tz, new Date(dayMs).getUTCFullYear()).standard,
  },
  {
    id: 'summer',
    name: 'Hora de verano permanente',
    short: 'Verano fijo',
    description: 'Se suprime el cambio y se mantiene todo el año la hora de verano de cada zona.',
    offset: (p, dayMs) => zoneRegime(p.tz, new Date(dayMs).getUTCFullYear()).summer,
  },
  {
    id: 'natural',
    name: 'Husos naturales de 15°',
    short: 'Huso natural',
    description:
      'Cada lugar usa el huso horario teórico que le corresponde por longitud: UTC + redondeo(longitud / 15°) horas, sin cambio estacional.',
    offset: (p) => naturalZoneOffset(p.lon),
  },
  {
    id: 'mean',
    name: 'Hora solar media local',
    short: 'Solar media',
    description:
      'Hora media local (LMT): UTC + 4 min por grado de longitud. Días de 24 h exactas; el Sol cruza el meridiano a las 12:00 ± la ecuación del tiempo (−14 a +16 min).',
    offset: (p) => meanSolarOffset(p.lon),
  },
  {
    id: 'apparent',
    name: 'Hora solar aparente local',
    short: 'Solar aparente',
    description:
      'Hora del reloj de sol: el mediodía es exactamente el paso del Sol por el meridiano local. La duración del "día de reloj" varía hasta ±30 s.',
    offset: (p, _dayMs, ev) => meanSolarOffset(p.lon) + ev.eot,
  },
];

export const SCENARIO_BY_ID = Object.fromEntries(SCENARIOS.map((s) => [s.id, s])) as Record<ScenarioId, Scenario>;

/** Huso teórico de 15° centrado en un múltiplo de 15° de longitud. */
export function naturalZoneOffset(lon: number): number {
  return 60 * Math.round(lon / 15);
}
