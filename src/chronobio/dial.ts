/**
 * Esfera de ChronoBio: 24 h en hora solar aparente, mediodía arriba y medianoche
 * abajo. El Sol recorre la esfera de izquierda a derecha por arriba. Genera el SVG
 * como texto; los colores salen de variables CSS para seguir el tema.
 */
import { clock, signedDuration } from '../ui/format';
import type { Moment, SkyDay, Threshold } from './sky';

export type DualMode = 'anillo' | 'centro' | 'agujas';

export interface DialModel {
  mode: DualMode;
  /** Hora solar aparente y hora legal actuales (min). */
  solarNow: number;
  legalNow: number;
  /** Hora legal − hora solar aparente (min). */
  diff: number;
  sky: SkyDay;
  moment: Moment;
  sleep: { start: number; end: number };
  /** Intervalos con la Luna sobre el horizonte, en hora solar (min, pueden pasar de 1440). */
  moonAbove: [number, number][];
  moonUp: boolean;
  phase: { fraction: number; waxing: boolean };
  /** Hemisferio sur: la parte iluminada de la Luna se ve al revés. */
  south: boolean;
}

const C = 200;
const R = { legalNum: 189, legalTick: [175, 180], skyOut: 171, skyIn: 139, tick: [132, 137], moon: 126, sleepOut: 118, sleepIn: 107 } as const;
const f = (x: number) => x.toFixed(2);
const mod = (x: number) => ((x % 1440) + 1440) % 1440;

const theta = (t: number) => ((t / 60 - 12) * 15 * Math.PI) / 180;
export function point(t: number, r: number): [number, number] {
  return [C + r * Math.sin(theta(t)), C - r * Math.cos(theta(t))];
}

/** Sector anular de t1 a t2 en sentido horario (hora creciente). */
function sector(t1: number, t2: number, rIn: number, rOut: number, cls: string): string {
  let span = mod(t2 - t1);
  if (span === 0 || t2 - t1 >= 1440) span = 1440;
  if (span >= 1439.9) {
    return `<path class="${cls}" fill-rule="evenodd" d="M${C},${C - rOut} a${rOut},${rOut} 0 1 1 0,${2 * rOut} a${rOut},${rOut} 0 1 1 0,${-2 * rOut} Z M${C},${C - rIn} a${rIn},${rIn} 0 1 0 0,${2 * rIn} a${rIn},${rIn} 0 1 0 0,${-2 * rIn} Z"/>`;
  }
  const large = span > 720 ? 1 : 0;
  const [x1, y1] = point(t1, rOut);
  const [x2, y2] = point(t1 + span, rOut);
  const [x3, y3] = point(t1 + span, rIn);
  const [x4, y4] = point(t1, rIn);
  return `<path class="${cls}" d="M${f(x1)},${f(y1)} A${rOut},${rOut} 0 ${large} 1 ${f(x2)},${f(y2)} L${f(x3)},${f(y3)} A${rIn},${rIn} 0 ${large} 0 ${f(x4)},${f(y4)} Z"/>`;
}

function arc(t1: number, t2: number, r: number, cls: string): string {
  const span = Math.min(1439.9, Math.max(0, t2 - t1));
  if (span <= 0) return '';
  const [x1, y1] = point(t1, r);
  const [x2, y2] = point(t1 + span, r);
  return `<path class="${cls}" d="M${f(x1)},${f(y1)} A${r},${r} 0 ${span > 720 ? 1 : 0} 1 ${f(x2)},${f(y2)}"/>`;
}

function radial(t: number, r1: number, r2: number, cls: string): string {
  const [x1, y1] = point(t, r1);
  const [x2, y2] = point(t, r2);
  return `<line class="${cls}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
}

/** Disco lunar con la parte iluminada (fracción) en el lado correcto. */
export function moonGlyph(cx: number, cy: number, r: number, fraction: number, waxing: boolean, south: boolean): string {
  const k = Math.abs(1 - 2 * fraction) * r;
  const sweep = fraction > 0.5 ? 1 : 0;
  const lit = `M0,${-r} A${r},${r} 0 0 1 0,${r} A${f(k)},${r} 0 0 ${sweep} 0,${-r} Z`;
  // Por defecto, iluminada a la derecha (creciente en el hemisferio norte).
  const flip = waxing !== south ? 1 : -1;
  return `<g transform="translate(${f(cx)},${f(cy)}) scale(${flip},1)"><circle class="moon-dark" r="${r}"/><path class="moon-lit" d="${lit}"/><circle class="moon-edge" r="${r}"/></g>`;
}

const SKY_LAYERS: [Threshold, string][] = [
  ['astronomical', 'sky-astro'],
  ['nautical', 'sky-naut'],
  ['civil', 'sky-civil'],
  ['sunrise', 'sky-day'],
];

export function renderDial(m: DialModel): string {
  const parts: string[] = [];
  parts.push(`<defs><filter id="glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="3"/></filter></defs>`);
  parts.push(`<circle class="face" cx="${C}" cy="${C}" r="198"/>`);

  // Anillo del cielo: capas anidadas alrededor del mediodía.
  parts.push(sector(0, 1440, R.skyIn, R.skyOut, 'sky-night'));
  for (const [k, cls] of SKY_LAYERS) {
    const h = m.sky.half[k];
    if (h > 0) parts.push(sector(720 - h, 720 + h, R.skyIn, R.skyOut, cls));
  }

  // Marcas de hora solar (discretas).
  for (let h = 0; h < 24; h++) {
    const major = h % 6 === 0;
    parts.push(radial(h * 60, major ? R.tick[0] - 2 : R.tick[0], R.tick[1], major ? 'tick major' : 'tick'));
  }

  // Orto, mediodía y ocaso.
  const sr = m.sky.half.sunrise;
  const marks: [number, string][] = [[720, 'noon']];
  if (sr > 0 && sr < 720) marks.push([720 - sr, 'sunrise'], [720 + sr, 'sunset']);
  for (const [t, cls] of marks) {
    parts.push(radial(t, R.skyIn - 1, R.skyOut + 1, 'mark-halo'));
    parts.push(radial(t, R.skyIn - 1, R.skyOut + 1, `mark ${cls}`));
  }

  // Hora legal: anillo exterior girado según el desfase.
  if (m.mode === 'anillo') {
    for (let h = 0; h < 24; h++) {
      const t = h * 60 - m.diff;
      parts.push(radial(t, R.legalTick[0], h % 3 === 0 ? R.legalTick[1] + 1 : R.legalTick[1], h % 3 === 0 ? 'legal-tick major' : 'legal-tick'));
      if (h % 3 === 0) {
        const [x, y] = point(t, R.legalNum + 1);
        parts.push(`<text class="legal-num" x="${f(x)}" y="${f(y)}" dy="0.35em" text-anchor="middle">${h}</text>`);
      }
    }
  }

  // Modo agujas: números de una esfera de 24 h corriente para leer las dos agujas.
  if (m.mode === 'agujas') {
    for (const h of [0, 6, 12, 18]) {
      const [x, y] = point(h * 60, R.legalNum + 1);
      parts.push(`<text class="legal-num" x="${f(x)}" y="${f(y)}" dy="0.35em" text-anchor="middle">${h}</text>`);
    }
  }

  // Luna sobre el horizonte.
  for (const [a, b] of m.moonAbove) parts.push(arc(a, b, R.moon, 'moon-ring'));

  // Ventana de sueño.
  parts.push(sector(m.sleep.start, m.sleep.end, R.sleepIn, R.sleepOut, 'sleep'));
  // Rótulos dentro de la banda, a lo largo del arco y siempre legibles (de izquierda a derecha).
  {
    const span = mod(m.sleep.end - m.sleep.start);
    const mid = m.sleep.start + span / 2;
    const lower = Math.cos(theta(mid)) < 0;
    const r = (R.sleepIn + R.sleepOut) / 2;
    const [a, b] = lower ? [m.sleep.start + span, m.sleep.start] : [m.sleep.start, m.sleep.start + span];
    const [x1, y1] = point(a, r);
    const [x2, y2] = point(b, r);
    parts.push(`<path id="sleep-path" fill="none" d="M${f(x1)},${f(y1)} A${r},${r} 0 ${span > 720 ? 1 : 0} ${lower ? 0 : 1} ${f(x2)},${f(y2)}"/>`);
    const [first, last] = lower ? ['despertar', 'dormir'] : ['dormir', 'despertar'];
    parts.push(`<text class="sleep-label" dy="0.35em"><textPath href="#sleep-path" startOffset="3%">${first}</textPath></text>`);
    parts.push(`<text class="sleep-label" dy="0.35em"><textPath href="#sleep-path" startOffset="97%" text-anchor="end">${last}</textPath></text>`);
  }

  // Modo agujas: sobre la misma esfera de 24 h, la aguja legal apunta a la hora
  // legal y va adelantada (o retrasada) respecto al Sol tanto como el desfase.
  if (m.mode === 'agujas') {
    parts.push(radial(m.legalNow, R.sleepOut + 4, R.skyOut + 12, 'hand-legal'));
    const [x, y] = point(m.legalNow, R.skyOut + 20);
    parts.push(`<text class="hand-legal-label" x="${f(x)}" y="${f(y)}" dy="0.35em" text-anchor="middle">legal</text>`);
    parts.push(radial(m.solarNow, R.sleepOut + 4, R.skyIn + 6, 'hand-solar'));
  }

  // Sol en su posición actual.
  const [sx, sy] = point(m.solarNow, (R.skyIn + R.skyOut) / 2);
  parts.push(`<circle class="sun-glow" cx="${f(sx)}" cy="${f(sy)}" r="13" filter="url(#glow)"/>`);
  parts.push(`<circle class="sun" cx="${f(sx)}" cy="${f(sy)}" r="10"/>`);

  // Luna en su posición actual, si está sobre el horizonte.
  if (m.moonUp) {
    const [mx, my] = point(m.solarNow, R.moon);
    parts.push(moonGlyph(mx, my, 6, m.phase.fraction, m.phase.waxing, m.south));
  }

  // Centro.
  const pct = `${Math.round(m.phase.fraction * 100)} %`;
  parts.push(`<g class="center">`);
  parts.push(moonGlyph(C - 16, 132, 7, m.phase.fraction, m.phase.waxing, m.south));
  parts.push(`<text class="c-small" x="${C - 4}" y="132" dy="0.35em">${pct}</text>`);
  parts.push(`<text class="c-moment" x="${C}" y="170" text-anchor="middle">${m.moment.label}</text>`);
  parts.push(`<text class="c-detail" x="${C}" y="190" text-anchor="middle">${m.moment.detail}</text>`);
  if (m.moment.extra) parts.push(`<text class="c-extra" x="${C}" y="206" text-anchor="middle">${m.moment.extra}</text>`);
  if (m.mode === 'centro') {
    parts.push(`<text class="c-cap" x="${C - 36}" y="228" text-anchor="middle">SOLAR</text>`);
    parts.push(`<text class="c-cap" x="${C + 36}" y="228" text-anchor="middle">LEGAL</text>`);
    parts.push(`<text class="c-time" x="${C - 36}" y="250" text-anchor="middle">${clock(m.solarNow)}</text>`);
    parts.push(`<text class="c-time" x="${C + 36}" y="250" text-anchor="middle">${clock(m.legalNow)}</text>`);
    parts.push(`<text class="c-extra" x="${C}" y="268" text-anchor="middle">legal ${signedDuration(m.diff)}</text>`);
  } else {
    parts.push(`<text class="c-time" x="${C}" y="240" text-anchor="middle">${clock(m.solarNow)}<tspan class="c-unit"> solar</tspan></text>`);
    parts.push(`<text class="c-extra" x="${C}" y="258" text-anchor="middle">${clock(m.legalNow)} legal · ${signedDuration(m.diff)}</text>`);
  }
  parts.push(`</g>`);
  return parts.join('');
}
