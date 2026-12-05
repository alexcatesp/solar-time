import { describe, expect, it } from 'vitest';
import { geoOrthographic } from 'd3-geo';
import { invertOrthographic } from './globe';

describe('inversa de la proyección ortográfica', () => {
  it('coincide con d3-geo para rotaciones y puntos arbitrarios', () => {
    const cases: [number, number][] = [[3.7, -38], [-120, 20], [0, 90], [170, -60], [-75, 0]];
    for (const rot of cases) {
      const proj = geoOrthographic().scale(1).translate([0, 0]).rotate(rot);
      for (const [x, y] of [[0, 0], [0.3, 0.2], [-0.7, 0.5], [0.1, -0.9], [0.6, -0.6]]) {
        const mine = invertOrthographic(x, y, rot)!;
        const ref = proj.invert!([x, -y])!; // d3: y de pantalla hacia abajo
        const dLon = ((mine[0] - ref[0] + 540) % 360) - 180;
        expect(Math.abs(dLon) * Math.cos((ref[1] * Math.PI) / 180)).toBeLessThan(1e-6);
        expect(mine[1]).toBeCloseTo(ref[1], 6);
      }
    }
  });

  it('devuelve null fuera del disco', () => {
    expect(invertOrthographic(0.8, 0.8, [0, 0])).toBeNull();
  });
});
