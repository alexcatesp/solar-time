import { describe, expect, it } from 'vitest';
import { MSF_REFERENCE_SOLAR, chronotypeShift, msfsc, seasonFactor, sleepWindow } from './sleep';

describe('modelo de sueño', () => {
  it('MSF sin datos laborables y cruzando la medianoche', () => {
    expect(msfsc({ freeOnset: 23 * 60, freeWake: 7 * 60 })).toBeCloseTo(180);
  });
  it('MSFsc corrige la deuda de sueño (Roenneberg)', () => {
    // Libres 00:00–09:00 (9 h); laborables 23:30–07:00 (7,5 h); 5 días.
    expect(msfsc({ freeOnset: 0, freeWake: 540, workOnset: 1410, workWake: 420, workDays: 5 })).toBeCloseTo(237.86, 1);
  });
  it('el cronotipo desplaza a medias y con límite', () => {
    expect(chronotypeShift(null)).toBe(0);
    expect(chronotypeShift(MSF_REFERENCE_SOLAR)).toBe(0);
    expect(chronotypeShift(MSF_REFERENCE_SOLAR + 120)).toBe(60);
    expect(chronotypeShift(MSF_REFERENCE_SOLAR - 60)).toBe(-30);
    expect(chronotypeShift(MSF_REFERENCE_SOLAR + 600)).toBe(120);
  });
  it('factor estacional: +1 en invierno, −1 en verano, 0 en el ecuador', () => {
    expect(seasonFactor(40.4, -23.44)).toBeCloseTo(1);
    expect(seasonFactor(40.4, 23.44)).toBeCloseTo(-1);
    expect(seasonFactor(-33.9, 23.44)).toBeCloseTo(1);
    expect(seasonFactor(0, 20)).toBe(0);
  });
  it('ventana por defecto en el equinoccio: 21:45–05:45 solar', () => {
    const w = sleepWindow({ lat: 40.4, decl: 0, msfscSolar: null });
    expect(w.start).toBeCloseTo(21 * 60 + 45, 0);
    expect(w.end).toBeCloseTo(5 * 60 + 45, 0);
  });
});
