import { describe, expect, it } from 'vitest';
import { solarEvents, sunParams, julianDay, utcDay } from './solar';

const hhmm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

describe('ecuación del tiempo y declinación', () => {
  it('J2000.0 tiene día juliano 2451545', () => {
    expect(julianDay(Date.UTC(2000, 0, 1, 12))).toBeCloseTo(2_451_545, 6);
  });

  it('alcanza su mínimo (~−14,2 min) a mediados de febrero y su máximo (~+16,4 min) a primeros de noviembre', () => {
    let min = { v: Infinity, d: 0 }, max = { v: -Infinity, d: 0 };
    for (let d = 0; d < 365; d++) {
      const ms = Date.UTC(2026, 0, 1 + d, 12);
      const { eot } = sunParams(julianDay(ms));
      if (eot < min.v) min = { v: eot, d: ms };
      if (eot > max.v) max = { v: eot, d: ms };
    }
    expect(min.v).toBeGreaterThan(-14.5);
    expect(min.v).toBeLessThan(-14.0);
    expect(new Date(min.d).getUTCMonth()).toBe(1); // febrero
    expect(max.v).toBeGreaterThan(16.3);
    expect(max.v).toBeLessThan(16.6);
    expect(new Date(max.d).getUTCMonth()).toBe(10); // noviembre
  });

  it('la declinación en el solsticio de junio es ~+23,44°', () => {
    expect(sunParams(julianDay(Date.UTC(2026, 5, 21, 12))).decl).toBeCloseTo(23.44, 1);
  });
});

describe('fenómenos solares (comparados con efemérides publicadas, tolerancia 2 min)', () => {
  it('Greenwich: mediodía solar del 21-jun ≈ 12:02 UTC', () => {
    const ev = solarEvents(utcDay(2026, 6, 21), 51.4769, 0);
    expect(Math.abs(ev.noonUtc - (12 * 60 + 1.8))).toBeLessThan(1);
  });

  it('Londres, 21-dic-2025: orto 08:03 y ocaso 15:53 UTC', () => {
    const ev = solarEvents(utcDay(2025, 12, 21), 51.5074, -0.1278);
    expect(Math.abs(ev.sunriseUtc - (8 * 60 + 3))).toBeLessThan(2);
    expect(Math.abs(ev.sunsetUtc - (15 * 60 + 53))).toBeLessThan(2);
  });

  it('Madrid, 21-jun-2026: orto 04:44 y ocaso 19:48 UTC (06:44 y 21:48 CEST)', () => {
    const ev = solarEvents(utcDay(2026, 6, 21), 40.4168, -3.7038);
    expect(Math.abs(ev.sunriseUtc - (4 * 60 + 44)), hhmm(ev.sunriseUtc)).toBeLessThan(2);
    expect(Math.abs(ev.sunsetUtc - (19 * 60 + 48)), hhmm(ev.sunsetUtc)).toBeLessThan(2);
  });

  it('Ecuador en el equinoccio: el día dura algo más de 12 h por la refracción', () => {
    const ev = solarEvents(utcDay(2026, 3, 20), 0, 0);
    expect(ev.dayLength).toBeGreaterThan(12 * 60 + 5);
    expect(ev.dayLength).toBeLessThan(12 * 60 + 9);
  });

  it('Tromsø: noche polar en diciembre y día polar en junio', () => {
    expect(solarEvents(utcDay(2026, 12, 21), 69.65, 18.96).polar).toBe('night');
    expect(solarEvents(utcDay(2026, 6, 21), 69.65, 18.96).polar).toBe('day');
  });

  it('cada grado hacia el oeste retrasa el mediodía solar 4 minutos', () => {
    const a = solarEvents(utcDay(2026, 4, 1), 40, 0).noonUtc;
    const b = solarEvents(utcDay(2026, 4, 1), 40, -1).noonUtc;
    expect(b - a).toBeCloseTo(4, 1);
  });
});
