import { describe, expect, it } from 'vitest';
import { eventTimes, momentAt, skyDay } from './sky';

const MADRID = 40.4168;
const noonUtc = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 12);

describe('momentos solares', () => {
  it('Madrid, 7 dic 2026: orto 07:18 y ocaso 16:42 en hora solar aparente', () => {
    const sky = skyDay(MADRID, noonUtc(2026, 12, 7));
    const { start, end } = eventTimes(sky, 'sunrise');
    expect(start).toBeCloseTo(7 * 60 + 18, -0.5);
    expect(end).toBeCloseTo(16 * 60 + 42, -0.5);
  });
  it('a las 09:12 es «Mañana», 1 h 54 min tras el orto', () => {
    const m = momentAt(9 * 60 + 12, skyDay(MADRID, noonUtc(2026, 12, 7)));
    expect(m.id).toBe('manana');
    expect(m.detail).toBe('1 h 54 min tras el orto');
  });
  it('recorre los momentos en orden a lo largo del día', () => {
    const sky = skyDay(MADRID, noonUtc(2026, 3, 20));
    const ids = [60, 5 * 60, 5 * 60 + 45, 9 * 60, 12 * 60, 15 * 60, 18 * 60 + 15, 19 * 60, 23 * 60].map((t) => momentAt(t, sky).id);
    expect(ids).toEqual(['noche', 'alba', 'aurora', 'manana', 'mediodia', 'tarde', 'anochecer', 'crepusculo', 'noche']);
  });
  it('Tromsø: noche polar en diciembre y día polar en junio', () => {
    expect(momentAt(720, skyDay(69.65, noonUtc(2026, 12, 21))).id).toBe('noche-polar');
    expect(momentAt(0, skyDay(69.65, noonUtc(2026, 6, 21))).id).toBe('dia-polar');
  });
});
