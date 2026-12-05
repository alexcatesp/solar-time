import { describe, expect, it } from 'vitest';
import {
  apparentSolarTime,
  haversineKm,
  illumination,
  meanSolarTime,
  secondsPerKmEast,
  solarAltitude,
  solarDifference,
  subsolarPoint,
  wrapDiff,
} from './sunclock';
import { solarEvents, utcDay } from './solar';

describe('hora solar local en un instante', () => {
  it('a las 12:00 UTC la hora solar media de Greenwich es 12:00 y la de 15° E, 13:00', () => {
    const t = Date.UTC(2026, 2, 1, 12);
    expect(meanSolarTime(t, 0)).toBeCloseTo(720, 9);
    expect(meanSolarTime(t, 15)).toBeCloseTo(780, 9);
    expect(meanSolarTime(t, -180)).toBeCloseTo(0, 9);
  });

  it('la hora aparente es la media más la ecuación del tiempo', () => {
    const t = Date.UTC(2026, 10, 3, 12);
    expect(apparentSolarTime(t, 0, 16.5) - meanSolarTime(t, 0)).toBeCloseTo(16.5, 9);
  });

  it('en el mediodía solar calculado, la hora aparente local es 12:00', () => {
    const lon = -3.7038;
    const day = utcDay(2026, 2, 11);
    const ev = solarEvents(day, 40.4168, lon);
    expect(Math.abs(apparentSolarTime(day + ev.noonUtc * 60_000, lon) - 720)).toBeLessThan(0.05);
  });
});

describe('diferencias entre dos puntos', () => {
  it('Madrid–Barcelona: unos 23 min de hora solar', () => {
    expect(solarDifference(-3.7038, 2.159)).toBeCloseTo(23.45, 1);
  });

  it('se normaliza a (−12 h, +12 h] al cruzar el antimeridiano', () => {
    expect(solarDifference(170, -170)).toBeCloseTo(80, 9);
    expect(solarDifference(-170, 170)).toBeCloseTo(-80, 9);
    expect(wrapDiff(720)).toBe(720);
    expect(wrapDiff(-720)).toBe(720);
  });

  it('distancia Madrid–Nueva York ≈ 5 770 km', () => {
    const d = haversineKm({ lat: 40.4168, lon: -3.7038 }, { lat: 40.7128, lon: -74.006 });
    expect(Math.abs(d - 5770)).toBeLessThan(15);
  });

  it('a 40° de latitud, 1 km hacia el este adelanta el Sol unos 2,8 s', () => {
    expect(secondsPerKmEast(40)).toBeCloseTo(2.82, 1);
    expect(secondsPerKmEast(0)).toBeCloseTo(2.16, 1);
  });
});

describe('punto subsolar y terminador', () => {
  it('el meridiano subsolar es el del mediodía aparente', () => {
    const t = Date.UTC(2026, 1, 11, 9, 30);
    const s = subsolarPoint(t);
    expect(Math.abs(apparentSolarTime(t, s.lon) - 720)).toBeLessThan(1e-6);
  });

  it('en el solsticio de junio la latitud subsolar es ~+23,4°', () => {
    expect(subsolarPoint(Date.UTC(2026, 5, 21, 12)).lat).toBeCloseTo(23.44, 1);
  });

  it('la altura es 90° en el punto subsolar y −90° en el antípoda', () => {
    const s = subsolarPoint(Date.UTC(2026, 3, 1, 15));
    expect(solarAltitude(s.lat, s.lon, s)).toBeCloseTo(90, 6);
    expect(solarAltitude(-s.lat, s.lon + 180, s)).toBeCloseTo(-90, 6);
  });

  it('coincide con el orto calculado por solarEvents (altura −0,833°)', () => {
    const lat = 51.5, lon = -0.13, day = utcDay(2026, 3, 20);
    const ev = solarEvents(day, lat, lon);
    const t = day + ev.sunriseUtc * 60_000;
    expect(solarAltitude(lat, lon, subsolarPoint(t))).toBeCloseTo(-0.833, 1);
  });

  it('clasifica crepúsculos por altura', () => {
    expect(illumination(10)).toBe('day');
    expect(illumination(-3)).toBe('civil');
    expect(illumination(-9)).toBe('nautical');
    expect(illumination(-15)).toBe('astronomical');
    expect(illumination(-30)).toBe('night');
  });
});
