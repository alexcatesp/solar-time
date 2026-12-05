/**
 * Desfase de la hora legal respecto a UTC usando la base de datos IANA que trae
 * el propio motor JavaScript (Intl). Así se respetan las reglas reales de
 * horario de verano de cada zona, incluidas las del hemisferio sur.
 */

const formatters = new Map<string, Intl.DateTimeFormat | null>();
const cache = new Map<string, number>();

function formatter(tz: string): Intl.DateTimeFormat | null {
  if (!formatters.has(tz)) {
    try {
      formatters.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }));
    } catch {
      formatters.set(tz, null);
    }
  }
  return formatters.get(tz) ?? null;
}

/** Analiza "GMT+05:45", "GMT-03:00" o "GMT" y devuelve minutos. */
export function parseGmtOffset(text: string): number {
  const m = /GMT(?:([+-])(\d{1,2})(?::?(\d{2}))?)?/.exec(text);
  if (!m || !m[1]) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** Desfase (minutos) de la hora legal de `tz` respecto a UTC en el instante `ms`. */
export function tzOffsetMinutes(tz: string, ms: number): number {
  const key = `${tz}|${Math.floor(ms / 3_600_000)}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const f = formatter(tz);
  let value = NaN;
  if (f) {
    const part = f.formatToParts(ms).find((p) => p.type === 'timeZoneName');
    value = part ? parseGmtOffset(part.value) : NaN;
  }
  if (cache.size > 200_000) cache.clear();
  cache.set(key, value);
  return value;
}

export function isValidTimeZone(tz: string): boolean {
  return formatter(tz) !== null;
}

export interface ZoneRegime {
  /** Desfase de invierno ("estándar"): el menor de los dos del año. */
  standard: number;
  /** Desfase de verano: el mayor de los dos del año. */
  summer: number;
  /** ¿Cambia la hora a lo largo del año? */
  observesDst: boolean;
}

const regimes = new Map<string, ZoneRegime>();

/**
 * Régimen anual de una zona, muestreado a mediados de enero y de julio.
 * Se toma el menor como hora estándar y el mayor como hora de verano, lo que
 * funciona en ambos hemisferios. (Casos atípicos como Irlanda, cuya hora
 * "estándar" legal es la de verano, o Marruecos, que retrasa la hora en
 * Ramadán, se tratan igualmente por mínimo y máximo.)
 */
export function zoneRegime(tz: string, year: number): ZoneRegime {
  const key = `${tz}|${year}`;
  let r = regimes.get(key);
  if (!r) {
    const jan = tzOffsetMinutes(tz, Date.UTC(year, 0, 15, 12));
    const jul = tzOffsetMinutes(tz, Date.UTC(year, 6, 15, 12));
    r = { standard: Math.min(jan, jul), summer: Math.max(jan, jul), observesDst: jan !== jul };
    regimes.set(key, r);
  }
  return r;
}

/** "UTC+05:45", "UTC−03:00", "UTC±00:00". */
export function formatUtcOffset(min: number): string {
  if (!Number.isFinite(min)) return '—';
  const sign = min > 0 ? '+' : min < 0 ? '−' : '±';
  const a = Math.abs(Math.round(min));
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
