import { describe, expect, it } from 'vitest';
import { solarEvents, utcDay } from '../astro/solar';
import { formatUtcOffset, parseGmtOffset, tzOffsetMinutes, zoneRegime } from '../time/zones';
import { DEFAULT_SCHEDULE, annualSeries, dayRow, summarize } from './metrics';
import { SCENARIO_BY_ID, naturalZoneOffset } from './scenarios';

const madrid = { lat: 40.4168, lon: -3.7038, tz: 'Europe/Madrid' };

describe('zonas horarias (Intl/IANA)', () => {
  it('analiza desfases GMT', () => {
    expect(parseGmtOffset('GMT+05:45')).toBe(345);
    expect(parseGmtOffset('GMT-03:00')).toBe(-180);
    expect(parseGmtOffset('GMT')).toBe(0);
  });

  it('obtiene desfases reales, con y sin horario de verano', () => {
    expect(tzOffsetMinutes('Europe/Madrid', Date.UTC(2026, 0, 15, 12))).toBe(60);
    expect(tzOffsetMinutes('Europe/Madrid', Date.UTC(2026, 6, 15, 12))).toBe(120);
    expect(tzOffsetMinutes('Asia/Kathmandu', Date.UTC(2026, 6, 15, 12))).toBe(345);
    expect(zoneRegime('Australia/Sydney', 2026)).toEqual({ standard: 600, summer: 660, observesDst: true });
    expect(zoneRegime('America/Sao_Paulo', 2026).observesDst).toBe(false);
  });

  it('formatea desfases', () => {
    expect(formatUtcOffset(-150)).toBe('UTC−02:30');
    expect(formatUtcOffset(0)).toBe('UTC±00:00');
  });
});

describe('escenarios', () => {
  const day = utcDay(2026, 2, 11);
  const ev = solarEvents(day, madrid.lat, madrid.lon);

  it('hora solar aparente: el Sol cruza el meridiano exactamente a las 12:00', () => {
    expect(dayRow(madrid, SCENARIO_BY_ID.apparent, day, ev).noon).toBeCloseTo(720, 6);
  });

  it('hora solar media: el mediodía se desvía la ecuación del tiempo', () => {
    const r = dayRow(madrid, SCENARIO_BY_ID.mean, day, ev);
    expect(r.noon - 720).toBeCloseTo(-ev.eot, 6);
    expect(r.noon - 720).toBeGreaterThan(14); // 11-feb: el Sol "llega tarde" ~14 min
  });

  it('husos naturales: múltiplos de 15° de longitud', () => {
    expect(naturalZoneOffset(-3.7)).toBe(-0);
    expect(naturalZoneOffset(-8.4)).toBe(-60);
    expect(naturalZoneOffset(116.4)).toBe(480);
  });

  it('Madrid en invierno: el mediodía solar cae hacia las 13:29 de reloj el 11 de febrero', () => {
    const r = dayRow(madrid, SCENARIO_BY_ID.actual, day, ev);
    expect(r.noon).toBeGreaterThan(13 * 60 + 27);
    expect(r.noon).toBeLessThan(13 * 60 + 31);
  });

  it('cuenta dos cambios de hora al año en Madrid con la hora actual y ninguno con hora fija', () => {
    const s = DEFAULT_SCHEDULE;
    expect(summarize(annualSeries(madrid, SCENARIO_BY_ID.actual, 2026), s).clockChanges).toBe(2);
    expect(summarize(annualSeries(madrid, SCENARIO_BY_ID.standard, 2026), s).clockChanges).toBe(0);
    expect(summarize(annualSeries(madrid, SCENARIO_BY_ID.apparent, 2026), s).clockChanges).toBe(0);
  });

  it('el horario de verano permanente añade luz de tarde y oscuridad matinal respecto al de invierno', () => {
    const s = DEFAULT_SCHEDULE;
    const w = summarize(annualSeries(madrid, SCENARIO_BY_ID.standard, 2026), s);
    const v = summarize(annualSeries(madrid, SCENARIO_BY_ID.summer, 2026), s);
    expect(v.eveningLightHours).toBeGreaterThan(w.eveningLightHours);
    expect(v.lateSunriseDays).toBeGreaterThan(w.lateSunriseDays);
  });
});
