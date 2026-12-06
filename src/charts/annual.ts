import { scaleLinear, scaleUtc } from 'd3-scale';
import { area, line } from 'd3-shape';
import type { DayRow, Schedule } from '../model/metrics';
import { clock, fmtDate, signedDuration } from '../ui/format';
import { formatUtcOffset as formatOffset } from '../time/zones';

const NS = 'http://www.w3.org/2000/svg';
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

export interface AnnualChartData {
  rows: DayRow[];
  /** Serie de referencia (hora legal actual): orto, mediodía y ocaso en línea discontinua. */
  reference?: DayRow[];
  schedule: Schedule;
  scenarioLabel: string;
}

/**
 * Gráfica anual de orto, mediodía solar y ocaso en hora de reloj, con la franja de
 * luz diurna y el horario de vigilia de referencia. Incluye cruceta y tooltip.
 */
export function renderAnnualChart(host: HTMLElement, data: AnnualChartData): void {
  host.innerHTML = '';
  const width = Math.max(320, host.clientWidth);
  const height = 340;
  const m = { top: 16, right: 16, bottom: 30, left: 48 };
  const { rows, schedule } = data;
  const x = scaleUtc()
    .domain([rows[0].dayMs, rows[rows.length - 1].dayMs])
    .range([m.left, width - m.right]);
  const y = scaleLinear().domain([0, 1440]).range([height - m.bottom, m.top]);
  const clampY = (v: number) => y(Math.max(0, Math.min(1440, v)));

  const svg = svgEl('svg', { width, height, viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img' });
  svg.setAttribute('aria-label', `Orto, mediodía solar y ocaso a lo largo del año (${data.scenarioLabel}). Los valores están en la tabla de escenarios.`);

  // Rejilla horizontal cada 3 h.
  const gGrid = svgEl('g', { class: 'grid' });
  for (let h = 0; h <= 24; h += 3) {
    const yy = y(h * 60);
    gGrid.appendChild(svgEl('line', { x1: m.left, x2: width - m.right, y1: yy, y2: yy }));
    const t = svgEl('text', { x: m.left - 8, y: yy, class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' });
    t.textContent = `${String(h).padStart(2, '0')}:00`;
    gGrid.appendChild(t);
  }
  svg.appendChild(gGrid);

  // Horario de vigilia de referencia.
  const awake = svgEl('rect', {
    x: m.left,
    width: width - m.left - m.right,
    y: y(schedule.sleep),
    height: y(schedule.wake) - y(schedule.sleep),
    class: 'awake-band',
  });
  svg.appendChild(awake);

  // Franja de luz diurna.
  const dayArea = area<DayRow>()
    .defined((d) => d.polar !== 'night')
    .x((d) => x(d.dayMs))
    .y0((d) => (d.polar === 'day' ? y(0) : clampY(d.sunrise)))
    .y1((d) => (d.polar === 'day' ? y(1440) : clampY(d.sunset)));
  svg.appendChild(svgEl('path', { d: dayArea(rows) ?? '', class: 'daylight' }));

  const lineOf = (acc: (d: DayRow) => number, defined = (d: DayRow) => d.polar === null) =>
    line<DayRow>()
      .defined((d) => defined(d) && Number.isFinite(acc(d)))
      .x((d) => x(d.dayMs))
      .y((d) => clampY(acc(d)));

  const ref = data.reference;
  if (ref) {
    svg.appendChild(svgEl('path', { d: lineOf((d) => d.sunrise)(ref) ?? '', class: 'line ref sunrise' }));
    svg.appendChild(svgEl('path', { d: lineOf((d) => d.sunset)(ref) ?? '', class: 'line ref sunset' }));
    svg.appendChild(svgEl('path', { d: lineOf((d) => d.noon, () => true)(ref) ?? '', class: 'line ref noon' }));
  }
  svg.appendChild(svgEl('path', { d: lineOf((d) => d.sunrise)(rows) ?? '', class: 'line sunrise' }));
  svg.appendChild(svgEl('path', { d: lineOf((d) => d.sunset)(rows) ?? '', class: 'line sunset' }));
  svg.appendChild(svgEl('path', { d: lineOf((d) => d.noon, () => true)(rows) ?? '', class: 'line noon' }));

  // Línea de las 12:00.
  svg.appendChild(svgEl('line', { x1: m.left, x2: width - m.right, y1: y(720), y2: y(720), class: 'baseline-noon' }));

  // Eje X: meses.
  const gx = svgEl('g', { class: 'axis' });
  gx.appendChild(svgEl('line', { x1: m.left, x2: width - m.right, y1: height - m.bottom, y2: height - m.bottom }));
  const year = new Date(rows[0].dayMs).getUTCFullYear();
  for (let mo = 0; mo < 12; mo++) {
    const xx = x(Date.UTC(year, mo, 15));
    const t = svgEl('text', { x: xx, y: height - m.bottom + 18, class: 'tick', 'text-anchor': 'middle' });
    t.textContent = MONTHS[mo];
    gx.appendChild(t);
  }
  svg.appendChild(gx);

  // Etiquetas directas selectivas (extremo derecho).
  const last = rows[Math.floor(rows.length * 0.97)];
  const label = (v: number, text: string, cls: string) => {
    if (!Number.isFinite(v)) return;
    const t = svgEl('text', { x: width - m.right - 4, y: clampY(v) - 6, class: `direct ${cls}`, 'text-anchor': 'end' });
    t.textContent = text;
    svg.appendChild(t);
  };
  if (last.polar === null) {
    label(last.sunset, 'Ocaso', 'sunset');
    label(last.sunrise, 'Orto', 'sunrise');
  }
  label(last.noon, 'Mediodía solar', 'noon');
  // Etiquetas de la hora legal en el extremo izquierdo, para no chocar con las del escenario.
  if (ref) {
    const first = ref[Math.floor(ref.length * 0.03)];
    const lab = (v: number, text: string) => {
      if (!Number.isFinite(v)) return;
      const t = svgEl('text', { x: m.left + 4, y: clampY(v) - 6, class: 'direct ref-label' });
      t.textContent = text;
      svg.appendChild(t);
    };
    if (first.polar === null) {
      lab(first.sunrise, 'Orto legal');
      lab(first.sunset, 'Ocaso legal');
    }
    lab(first.noon, 'Mediodía legal');
  }

  // Cruceta + tooltip.
  const cross = svgEl('line', { y1: m.top, y2: height - m.bottom, class: 'crosshair', visibility: 'hidden' });
  svg.appendChild(cross);
  const dots = ['sunrise', 'noon', 'sunset'].map((c) => {
    const d = svgEl('circle', { r: 4, class: `dot ${c}`, visibility: 'hidden' });
    svg.appendChild(d);
    return d;
  });
  const hit = svgEl('rect', { x: m.left, y: m.top, width: width - m.left - m.right, height: height - m.top - m.bottom, fill: 'transparent' });
  svg.appendChild(hit);
  host.appendChild(svg);

  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.hidden = true;
  host.appendChild(tip);

  const show = (clientX: number) => {
    const r = svg.getBoundingClientRect();
    const px = clientX - r.left;
    const t = x.invert(px).getTime();
    let i = Math.round((t - rows[0].dayMs) / ((rows[1].dayMs - rows[0].dayMs) || 86_400_000));
    i = Math.max(0, Math.min(rows.length - 1, i));
    const d = rows[i];
    const xx = x(d.dayMs);
    cross.setAttribute('x1', String(xx));
    cross.setAttribute('x2', String(xx));
    cross.setAttribute('visibility', 'visible');
    [d.sunrise, d.noon, d.sunset].forEach((v, k) => {
      const ok = Number.isFinite(v) && (k === 1 || d.polar === null);
      dots[k].setAttribute('visibility', ok ? 'visible' : 'hidden');
      if (ok) {
        dots[k].setAttribute('cx', String(xx));
        dots[k].setAttribute('cy', String(clampY(v)));
      }
    });
    const polarTxt = d.polar === 'day' ? 'Día polar (el Sol no se pone)' : d.polar === 'night' ? 'Noche polar (el Sol no sale)' : '';
    const r0 = ref?.[i];
    const refTxt = r0
      ? `<div class="tip-ref"><div class="muted">Hora legal actual (${formatOffset(r0.offset)})</div>
        ${polarTxt ? '' : `<div>Orto <b>${clock(r0.sunrise)}</b> · ocaso <b>${clock(r0.sunset)}</b></div>`}
        <div>Mediodía <b>${clock(r0.noon)}</b> · diferencia ${signedDuration(r0.offset - d.offset)}</div></div>`
      : '';
    tip.innerHTML = `
      <strong>${fmtDate(d.dayMs)}</strong>
      ${polarTxt ? `<div>${polarTxt}</div>` : `<div><span class="sw sunrise"></span>Orto <b>${clock(d.sunrise)}</b></div>`}
      <div><span class="sw noon"></span>Mediodía solar <b>${clock(d.noon)}</b> <span class="muted">(${signedDuration(d.noon - 720)})</span></div>
      ${polarTxt ? '' : `<div><span class="sw sunset"></span>Ocaso <b>${clock(d.sunset)}</b></div>`}
      <div class="muted">${data.scenarioLabel}: ${formatOffset(d.offset)}</div>${refTxt}`;
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = `${xx + 12 + tw > width ? xx - tw - 12 : xx + 12}px`;
    tip.style.top = `${m.top + 4}px`;
  };
  const hide = () => {
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
  };
  hit.addEventListener('mousemove', (e) => show(e.clientX));
  hit.addEventListener('mouseleave', hide);
  hit.addEventListener('touchmove', (e) => show(e.touches[0].clientX), { passive: true });
}
