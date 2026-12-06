import './styles.css';
import { scaleLinear, scaleUtc } from 'd3-scale';
import { line } from 'd3-shape';
import { julianDay, meanSolarOffset, sunParams, utcDay } from './astro/solar';
import { zoneRegime } from './time/zones';
import { SCENARIOS, SCENARIO_BY_ID } from './model/scenarios';
import { DEFAULT_SCHEDULE, annualSeries, summarize } from './model/metrics';
import { loadCities, shiftHistogram, worldScenarioMetrics } from './model/world';
import { renderAnnualChart } from './charts/annual';
import { renderHistogram } from './charts/histogram';
import { clock, duration, fmt1, fmtDate, fmtInt, fmtPct, signedDuration } from './ui/format';
import { initTheme } from './ui/theme';

const YEAR = new Date().getFullYear();

function setK(k: string, v: string) {
  document.querySelectorAll<HTMLElement>(`[data-k="${k}"]`).forEach((e) => (e.textContent = v));
}

const minSec = (min: number) => {
  const sign = min < 0 ? '−' : '+';
  const a = Math.abs(min);
  const m = Math.floor(a);
  const s = Math.round((a - m) * 60);
  return `${sign}${m} min ${String(s).padStart(2, '0')} s`;
};

// ---------- §2: ecuación del tiempo ----------

const days = Array.from({ length: 365 }, (_, d) => Date.UTC(YEAR, 0, 1 + d));
const eot = days.map((d) => sunParams(julianDay(d + 43_200_000)).eot);

function staticFigures() {
  setK('year', String(YEAR));
  let iMin = 0, iMax = 0;
  eot.forEach((v, i) => {
    if (v < eot[iMin]) iMin = i;
    if (v > eot[iMax]) iMax = i;
  });
  setK('eot-min', minSec(eot[iMin]));
  setK('eot-max', minSec(eot[iMax]));
  setK('eot-min-date', fmtDate(days[iMin]));
  setK('eot-max-date', fmtDate(days[iMax]));
  // Duración del día solar aparente = 24 h − variación diaria de la EoT.
  const lengths = eot.slice(1).map((v, i) => 86_400 - (v - eot[i]) * 60);
  const fmtLen = (s: number) => `24 h ${s >= 86_400 ? '+' : '−'} ${fmt1(Math.abs(s - 86_400))} s`;
  setK('day-min', fmtLen(Math.min(...lengths)));
  setK('day-max', fmtLen(Math.max(...lengths)));

  const kmPerDeg = (lat: number) => 111.32 * Math.cos((lat * Math.PI) / 180);
  setK('km-per-deg', fmt1(kmPerDeg(40)));
  setK('s-per-km', fmt1(240 / kmPerDeg(40.4)));
  setK('s-per-km-eq', fmt1(240 / kmPerDeg(0)));

  const madrid = { lat: 40.4168, lon: -3.7038, tz: 'Europe/Madrid' };
  const coruna = { lat: 43.371, lon: -8.396, tz: 'Europe/Madrid' };
  const dev = (p: typeof madrid) => signedDuration(zoneRegime(p.tz, YEAR).standard - meanSolarOffset(p.lon));
  setK('dev-madrid', dev(madrid));
  setK('dev-coruna', dev(coruna));
  setK('coruna-max', clock(summarize(annualSeries(coruna, SCENARIO_BY_ID.actual, YEAR), DEFAULT_SCHEDULE).maxNoon));
}

function eotChart() {
  const host = document.getElementById('fig-eot')!;
  host.innerHTML = '';
  const width = Math.max(300, host.clientWidth);
  const height = 220;
  const m = { top: 12, right: 12, bottom: 28, left: 52 };
  const x = scaleUtc().domain([days[0], days[days.length - 1]]).range([m.left, width - m.right]);
  const y = scaleLinear().domain([-16, 18]).range([height - m.bottom, m.top]);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Ecuación del tiempo a lo largo del año, en minutos.');
  const mk = (tag: string, a: Record<string, string | number>, text?: string) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
    if (text) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  for (const t of [-15, -10, -5, 0, 5, 10, 15]) {
    mk('line', { x1: m.left, x2: width - m.right, y1: y(t), y2: y(t), class: t === 0 ? 'axisline' : 'gridline' });
    mk('text', { x: m.left - 8, y: y(t), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(t)} min`);
  }
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  months.forEach((mo, i) => mk('text', { x: x(Date.UTC(YEAR, i, 15)), y: height - 8, class: 'tick', 'text-anchor': 'middle' }, mo));
  const path = line<number>().x((_, i) => x(days[i])).y((v) => y(v));
  mk('path', { d: path(eot) ?? '', class: 'line noon' });
  const cross = mk('line', { y1: m.top, y2: height - m.bottom, class: 'crosshair', visibility: 'hidden' });
  const dot = mk('circle', { r: 4, class: 'dot noon', visibility: 'hidden' });
  const hit = mk('rect', { x: m.left, y: m.top, width: width - m.left - m.right, height: height - m.top - m.bottom, fill: 'transparent' });
  host.appendChild(svg);
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.hidden = true;
  host.appendChild(tip);
  hit.addEventListener('mousemove', (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(days.length - 1, Math.round((x.invert((e as MouseEvent).clientX - r.left).getTime() - days[0]) / 86_400_000)));
    const xx = x(days[i]);
    cross.setAttribute('x1', String(xx));
    cross.setAttribute('x2', String(xx));
    cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', String(xx));
    dot.setAttribute('cy', String(y(eot[i])));
    dot.setAttribute('visibility', 'visible');
    tip.innerHTML = `<strong>${fmtDate(days[i])}</strong><div>EoT <b>${minSec(eot[i])}</b></div>`;
    tip.hidden = false;
    tip.style.left = `${xx + 12 + tip.offsetWidth > width ? xx - tip.offsetWidth - 12 : xx + 12}px`;
    tip.style.top = `${m.top}px`;
  });
  hit.addEventListener('mouseleave', () => {
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
  });
}

// ---------- §4: ciudades españolas ----------

const SPAIN = [
  { name: 'A Coruña', lat: 43.371, lon: -8.396, tz: 'Europe/Madrid' },
  { name: 'Vigo', lat: 42.2406, lon: -8.7207, tz: 'Europe/Madrid' },
  { name: 'Sevilla', lat: 37.3891, lon: -5.9845, tz: 'Europe/Madrid' },
  { name: 'Madrid', lat: 40.4168, lon: -3.7038, tz: 'Europe/Madrid' },
  { name: 'Valencia', lat: 39.4699, lon: -0.3763, tz: 'Europe/Madrid' },
  { name: 'Barcelona', lat: 41.3888, lon: 2.159, tz: 'Europe/Madrid' },
  { name: 'Palma', lat: 39.5696, lon: 2.6502, tz: 'Europe/Madrid' },
  { name: 'Mahón', lat: 39.8885, lon: 4.2658, tz: 'Europe/Madrid' },
  { name: 'Las Palmas de G. C.', lat: 28.1, lon: -15.413, tz: 'Atlantic/Canary' },
];

function spainTable() {
  const rows = SPAIN.map((c) => {
    const m = summarize(annualSeries(c, SCENARIO_BY_ID.actual, YEAR), DEFAULT_SCHEDULE);
    const std = zoneRegime(c.tz, YEAR).standard;
    return `<tr><td>${c.name}</td><td>${fmt1(Math.abs(c.lon))}° ${c.lon < 0 ? 'O' : 'E'}</td><td>${signedDuration(meanSolarOffset(c.lon))}</td><td>${clock(m.minNoon)}–${clock(m.maxNoon)}</td><td>${signedDuration(std - meanSolarOffset(c.lon))}</td></tr>`;
  });
  document.getElementById('tab-spain')!.innerHTML = `<table class="data"><thead><tr><th>Ciudad</th><th>Longitud</th><th>Hora solar media − UTC</th><th>Mediodía solar con la hora actual (rango anual)</th><th>Hora estándar − hora solar media</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function corunaFigure() {
  const coruna = { lat: 43.371, lon: -8.396, tz: 'Europe/Madrid' };
  renderAnnualChart(document.getElementById('fig-coruna')!, {
    rows: annualSeries(coruna, SCENARIO_BY_ID.mean, YEAR),
    reference: annualSeries(coruna, SCENARIO_BY_ID.actual, YEAR),
    schedule: DEFAULT_SCHEDULE,
    scenarioLabel: 'Hora solar media local, A Coruña',
  });
}

// ---------- §8: hora solar aparente con la actividad adelantada ----------

const shifted = (m: number) => ({ wake: DEFAULT_SCHEDULE.wake - m, sleep: DEFAULT_SCHEDULE.sleep - m, evening: DEFAULT_SCHEDULE.evening - m });

/** Tabla de Madrid: hora legal actual frente a hora solar aparente con distintos adelantos del horario social. */
function shiftTable() {
  const madrid = { lat: 40.4168, lon: -3.7038, tz: 'Europe/Madrid' };
  const legal = annualSeries(madrid, SCENARIO_BY_ID.actual, YEAR);
  const app = annualSeries(madrid, SCENARIO_BY_ID.apparent, YEAR);
  // Adelanto medio actual del reloj legal sobre el Sol en Madrid, redondeado a 5 min.
  const lead = legal.reduce((a, r, i) => a + (r.offset - app[i].offset), 0) / legal.length;
  const leadR = Math.round(lead / 5) * 5;
  const span = (m: number) => `${clock(DEFAULT_SCHEDULE.wake - m)}–${clock(DEFAULT_SCHEDULE.sleep - m)}`;
  const cases = [
    { name: 'Hora legal actual', sched: span(0), m: summarize(legal, DEFAULT_SCHEDULE) },
    { name: 'Solar aparente, mismo horario', sched: span(0), m: summarize(app, DEFAULT_SCHEDULE) },
    { name: 'Solar aparente, actividad adelantada 1 h', sched: span(60), m: summarize(app, shifted(60)) },
    { name: 'Solar aparente, actividad adelantada 1 h 30 min', sched: span(90), m: summarize(app, shifted(90)) },
    { name: `Solar aparente, adelantada ${duration(leadR)} (adelanto medio actual)`, sched: span(leadR), m: summarize(app, shifted(leadR)) },
  ];
  const rows = cases.map(
    (c) => `<tr><td>${c.name}</td><td>${c.sched}</td><td>${fmtInt(c.m.darkWakingHours)}</td><td>${fmtInt(c.m.lightSleepingHours)}</td><td>${fmtInt(c.m.eveningLightHours)}</td><td>${fmtInt(c.m.lateSunriseDays)}</td><td>${c.m.clockChanges}</td></tr>`,
  );
  document.getElementById('tab-shift')!.innerHTML = `<table class="data"><thead><tr><th>Escenario</th><th>Vigilia (hora del reloj)</th><th>Oscuridad en vigilia (h/año)</th><th>Luz durante el sueño (h/año)</th><th>Luz de tarde (h/año)</th><th>Días con orto tras levantarse</th><th>Cambios de hora</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const [act, app0, app60, , appLead] = cases.map((c) => c.m);
  setK('mad-lead', duration(lead));
  setK('mad-dark-actual', fmtInt(act.darkWakingHours));
  setK('mad-dark-app0', fmtInt(app0.darkWakingHours));
  setK('mad-dark-app60', fmtInt(app60.darkWakingHours));
  setK('mad-eve-actual', fmtInt(act.eveningLightHours));
  setK('mad-eve-app0', fmtInt(app0.eveningLightHours));
  setK('mad-eve-app60', fmtInt(app60.eveningLightHours));
  setK('mad-late-actual', fmtInt(act.lateSunriseDays));
  setK('mad-late-app60', fmtInt(app60.lateSunriseDays));
  setK('mad-dark-applead', fmtInt(appLead.darkWakingHours));
  setK('mad-late-applead', fmtInt(appLead.lateSunriseDays));
}

// ---------- §7: modelo mundial ----------

async function world() {
  const cities = await loadCities();
  const pop = cities.reduce((a, c) => a + c.population, 0);
  setK('n-cities', fmtInt(cities.length));
  setK('pop', `${fmtInt(pop / 1e6)} millones`);

  const solstice = utcDay(YEAR, 12, 21);
  setK('solstice-date', fmtDate(solstice));
  const drawHist = () => {
    const h = shiftHistogram(cities, 'actual', solstice, true);
    renderHistogram(document.getElementById('fig-hist')!, h.bins, h.total);
    return h;
  };
  const h = drawHist();
  const order = Array.from(h.shifts.keys()).sort((a, b) => h.shifts[a] - h.shifts[b]);
  let acc = 0, median = 0, after13 = 0;
  for (const i of order) {
    acc += cities[i].population;
    if (!median && acc >= h.total / 2) median = h.shifts[i];
  }
  cities.forEach((c, i) => h.shifts[i] > 60 && (after13 += c.population));
  setK('median-winter', `${clock(720 + median)} (${signedDuration(median)})`);
  setK('after13-winter', fmtPct(after13 / h.total));

  const res = await worldScenarioMetrics(cities, YEAR, DEFAULT_SCHEDULE, 7);
  const by = Object.fromEntries(res.map((r) => [r.id, r]));
  setK('abs-actual', duration(by.actual.meanAbsShift));
  setK('abs-natural', duration(by.natural.meanAbsShift));
  setK('eve-summer', fmtInt(by.summer.eveningLightHours));
  setK('eve-standard', fmtInt(by.standard.eveningLightHours));
  setK('late-summer', fmtInt(by.summer.lateSunriseDays));
  setK('late-standard', fmtInt(by.standard.lateSunriseDays));
  setK('late-apparent', fmtInt(by.apparent.lateSunriseDays));
  setK('dark-summer', fmtInt(by.summer.darkWakingHours));
  setK('dark-apparent', fmtInt(by.apparent.darkWakingHours));
  setK('dark-natural', fmtInt(by.natural.darkWakingHours));
  const rows = SCENARIOS.map((s) => {
    const r = by[s.id];
    return `<tr><td>${s.name}</td><td>${duration(r.meanAbsShift)}</td><td>${fmtInt(r.lateSunriseDays)}</td><td>${fmtInt(r.darkWakingHours)}</td><td>${fmtInt(r.lightSleepingHours)}</td><td>${fmtInt(r.eveningLightHours)}</td><td>${fmtPct(r.shareWithChanges)}</td></tr>`;
  });
  document.getElementById('tab-world')!.innerHTML = `<table class="data"><thead><tr><th>Escenario</th><th>Desfase medio |reloj − Sol|</th><th>Días con orto tras levantarse</th><th>Oscuridad en vigilia (h)</th><th>Luz durante el sueño (h)</th><th>Luz de tarde (h)</th><th>Población con cambios de hora</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  // §8: el mundo con hora solar aparente y la actividad adelantada 1 h.
  const res60 = await worldScenarioMetrics(cities, YEAR, shifted(60), 7);
  const app60 = res60.find((r) => r.id === 'apparent')!;
  setK('w-dark-actual', fmtInt(by.actual.darkWakingHours));
  setK('w-dark-app60', fmtInt(app60.darkWakingHours));
  setK('w-sleep-actual', fmtInt(by.actual.lightSleepingHours));
  setK('w-sleep-app60', fmtInt(app60.lightSleepingHours));
  setK('w-eve-actual', fmtInt(by.actual.eveningLightHours));
  setK('w-eve-app60', fmtInt(app60.eveningLightHours));
  return drawHist;
}

staticFigures();
eotChart();
spainTable();
shiftTable();
corunaFigure();
let redrawHist: (() => unknown) | undefined;
world().then((f) => (redrawHist = f));

const rerender = () => {
  eotChart();
  corunaFigure();
  redrawHist?.();
};
initTheme(rerender);
let t = 0;
window.addEventListener('resize', () => {
  clearTimeout(t);
  t = window.setTimeout(rerender, 150);
});
