import { describe, expect, it } from 'vitest';
import { moonDay, moonPhase, nextPhases, phaseName } from './moon';

const H = 3_600_000;

describe('Luna', () => {
  it('luna llena del eclipse total del 3 de marzo de 2026 (≈ 11:38 UTC)', () => {
    const { fullMoon } = nextPhases(Date.UTC(2026, 1, 25));
    expect(Math.abs(fullMoon! - Date.UTC(2026, 2, 3, 11, 38))).toBeLessThan(2 * H);
  });
  it('luna nueva del eclipse anular del 17 de febrero de 2026 (≈ 12:01 UTC)', () => {
    const { newMoon } = nextPhases(Date.UTC(2026, 1, 10));
    expect(Math.abs(newMoon! - Date.UTC(2026, 1, 17, 12, 1))).toBeLessThan(2 * H);
  });
  it('fase y nombre', () => {
    const p = moonPhase(Date.UTC(2026, 2, 3, 11, 38));
    expect(p.name).toBe('Luna llena');
    expect(p.fraction).toBeGreaterThan(0.99);
    expect(phaseName(90)).toBe('Cuarto creciente');
    expect(phaseName(355)).toBe('Luna nueva');
  });
  it('la luna llena sale cerca del ocaso (Madrid, 3 mar 2026, ocaso ≈ 18:15 UTC)', () => {
    const d = moonDay(Date.UTC(2026, 2, 3, 12), 40.4168, -3.7038);
    const rise = d.events.find((e) => e.type === 'rise');
    expect(rise).toBeDefined();
    expect(Math.abs(rise!.ms - Date.UTC(2026, 2, 3, 18, 15))).toBeLessThan(1.5 * H);
    // Intervalos coherentes: dentro de la ventana y ordenados.
    for (const [a, b] of d.above) expect(b).toBeGreaterThan(a);
  });
});
