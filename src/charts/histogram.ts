import { scaleLinear } from 'd3-scale';
import { deltaScale, fmtInt, signedDuration } from '../ui/format';

const NS = 'http://www.w3.org/2000/svg';

export interface Bin {
  /** Límite inferior del intervalo (minutos de desfase). */
  x0: number;
  x1: number;
  /** Población en el intervalo. */
  value: number;
}

/**
 * Histograma de población urbana por desfase del mediodía solar. El color de cada
 * barra usa la misma escala divergente que el mapa (codifica polaridad, no rango).
 */
export function renderHistogram(host: HTMLElement, bins: Bin[], total: number): void {
  host.innerHTML = '';
  const width = Math.max(320, host.clientWidth);
  const height = 260;
  const m = { top: 12, right: 12, bottom: 40, left: 56 };
  const x = scaleLinear().domain([bins[0].x0, bins[bins.length - 1].x1]).range([m.left, width - m.right]);
  const maxV = Math.max(...bins.map((b) => b.value), 1);
  const y = scaleLinear().domain([0, maxV]).nice().range([height - m.bottom, m.top]);
  const color = deltaScale();

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Histograma de la población urbana según el desfase entre el mediodía solar y las 12:00 de reloj.');

  const mk = (tag: string, attrs: Record<string, string | number>, text?: string) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text) e.textContent = text;
    svg.appendChild(e);
    return e;
  };

  for (const t of y.ticks(4)) {
    mk('line', { x1: m.left, x2: width - m.right, y1: y(t), y2: y(t), class: 'gridline' });
    mk('text', { x: m.left - 8, y: y(t), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, t === 0 ? '0' : `${fmtInt(t / 1e6)} M`);
  }
  mk('line', { x1: m.left, x2: width - m.right, y1: y(0), y2: y(0), class: 'axisline' });
  for (let v = bins[0].x0; v <= bins[bins.length - 1].x1; v += 60) {
    mk('text', { x: x(v), y: height - m.bottom + 16, class: 'tick', 'text-anchor': 'middle' }, v === 0 ? '12:00' : `${v > 0 ? '+' : '−'}${Math.abs(v / 60)} h`);
  }
  mk('text', { x: (m.left + width - m.right) / 2, y: height - 4, class: 'axis-title', 'text-anchor': 'middle' }, 'Desfase del mediodía solar respecto a las 12:00 de reloj');

  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.hidden = true;

  const gap = 2;
  for (const b of bins) {
    const x0 = x(b.x0) + gap / 2;
    const w = Math.max(1, x(b.x1) - x(b.x0) - gap);
    const h = y(0) - y(b.value);
    if (b.value > 0) {
      // Barra con extremo superior redondeado (4px) anclada a la línea base.
      const r = Math.min(4, w / 2, h);
      const top = y(b.value);
      mk('path', {
        d: `M${x0},${y(0)}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + w - r}Q${x0 + w},${top} ${x0 + w},${top + r}V${y(0)}Z`,
        fill: color((b.x0 + b.x1) / 2),
        class: 'bar',
      });
    }
    const hit = mk('rect', { x: x(b.x0), y: m.top, width: x(b.x1) - x(b.x0), height: height - m.top - m.bottom, fill: 'transparent' });
    hit.addEventListener('mousemove', () => {
      const lo = b.x0 === bins[0].x0 ? `≤ ${signedDuration(b.x1)}` : b.x1 === bins[bins.length - 1].x1 ? `≥ ${signedDuration(b.x0)}` : `${signedDuration(b.x0)} a ${signedDuration(b.x1)}`;
      tip.innerHTML = `<strong>${lo}</strong><div>${fmtInt(b.value)} habitantes</div><div class="muted">${((b.value / total) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} % de la población analizada</div>`;
      tip.hidden = false;
      const cx = x(b.x1) + 8;
      tip.style.left = `${cx + tip.offsetWidth > width ? x(b.x0) - tip.offsetWidth - 8 : cx}px`;
      tip.style.top = `${m.top}px`;
    });
    hit.addEventListener('mouseleave', () => (tip.hidden = true));
  }
  host.appendChild(svg);
  host.appendChild(tip);
}
