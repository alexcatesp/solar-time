import './styles.css';
import { solarEvents, sunParams, julianDay, meanSolarOffset } from './astro/solar';
import { formatUtcOffset, tzOffsetMinutes, zoneRegime } from './time/zones';
import { SCENARIOS, SCENARIO_BY_ID, type ScenarioId } from './model/scenarios';
import { annualSeries, dayRow, summarize, type AnnualMetrics, type Schedule } from './model/metrics';
import { loadCities, shiftHistogram, worldScenarioMetrics, type City, type WorldScenarioMetrics } from './model/world';
import { WorldMap, noonShift, type HoverInfo } from './map/worldmap';
import { renderAnnualChart } from './charts/annual';
import { renderHistogram } from './charts/histogram';
import { clock, deltaScale, duration, fmt1, fmtCoord, fmtDate, fmtInt, fmtPct, signedDuration } from './ui/format';
import { initTheme } from './ui/theme';

interface SelectedPlace {
  name: string;
  detail: string;
  lat: number;
  lon: number;
  tz: string;
}

interface State {
  dayMs: number;
  scenario: ScenarioId;
  useEot: boolean;
  schedule: Schedule;
  place: SelectedPlace;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const COUNTRY = new Intl.DisplayNames(['es'], { type: 'region' });
const countryName = (cc: string) => {
  try {
    return COUNTRY.of(cc) ?? cc;
  } catch {
    return cc;
  }
};

const EXAMPLES: { label: string; lat: number; lon: number; tz: string; name: string; detail: string }[] = [
  { label: 'A Coruña', name: 'A Coruña', detail: 'España', lat: 43.371, lon: -8.396, tz: 'Europe/Madrid' },
  { label: 'Madrid', name: 'Madrid', detail: 'España', lat: 40.4168, lon: -3.7038, tz: 'Europe/Madrid' },
  { label: 'Barcelona', name: 'Barcelona', detail: 'España', lat: 41.3888, lon: 2.159, tz: 'Europe/Madrid' },
  { label: 'Las Palmas', name: 'Las Palmas de Gran Canaria', detail: 'España', lat: 28.1, lon: -15.413, tz: 'Atlantic/Canary' },
  { label: 'Kashgar (China)', name: 'Kashgar', detail: 'China', lat: 39.4704, lon: 75.9898, tz: 'Asia/Shanghai' },
  { label: 'Reikiavik', name: 'Reikiavik', detail: 'Islandia', lat: 64.1355, lon: -21.8954, tz: 'Atlantic/Reykjavik' },
  { label: 'Varsovia', name: 'Varsovia', detail: 'Polonia', lat: 52.2297, lon: 21.0122, tz: 'Europe/Warsaw' },
  { label: 'Ciudad de México', name: 'Ciudad de México', detail: 'México', lat: 19.4326, lon: -99.1332, tz: 'America/Mexico_City' },
  { label: 'Nueva York', name: 'Nueva York', detail: 'Estados Unidos', lat: 40.7128, lon: -74.006, tz: 'America/New_York' },
  { label: 'Sídney', name: 'Sídney', detail: 'Australia', lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' },
];

// ---------- Estado inicial (con soporte de enlace compartible en el hash) ----------

function todayUtc(): number {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
}

function parseHash(): Partial<State> {
  const p = new URLSearchParams(location.hash.slice(1));
  const out: Partial<State> = {};
  const d = p.get('d');
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) out.dayMs = Date.parse(`${d}T00:00:00Z`);
  const s = p.get('s') as ScenarioId | null;
  if (s && s in SCENARIO_BY_ID) out.scenario = s;
  if (p.get('eot') === '0') out.useEot = false;
  const lat = Number(p.get('lat')), lon = Number(p.get('lon')), tz = p.get('tz');
  if (Number.isFinite(lat) && Number.isFinite(lon) && tz && p.get('lat') !== null) {
    out.place = { lat, lon, tz, name: p.get('n') ?? fmtCoord(lat, lon), detail: p.get('c') ?? '' };
  }
  return out;
}

const fromHash = parseHash();
const state: State = {
  dayMs: fromHash.dayMs ?? todayUtc(),
  scenario: fromHash.scenario ?? 'actual',
  useEot: fromHash.useEot ?? true,
  schedule: { wake: 420, sleep: 1380, evening: 1080 },
  place: fromHash.place ?? { ...EXAMPLES[1] },
};

function writeHash() {
  const p = new URLSearchParams({
    d: new Date(state.dayMs).toISOString().slice(0, 10),
    s: state.scenario,
    lat: state.place.lat.toFixed(4),
    lon: state.place.lon.toFixed(4),
    tz: state.place.tz,
    n: state.place.name,
    c: state.place.detail,
  });
  if (!state.useEot) p.set('eot', '0');
  history.replaceState(null, '', `#${p}`);
}

// ---------- Controles ----------

const dateInput = $<HTMLInputElement>('date');
const doyInput = $<HTMLInputElement>('doy');
const scenarioSelect = $<HTMLSelectElement>('scenario');
const eotInput = $<HTMLInputElement>('use-eot');

for (const s of SCENARIOS) {
  const o = document.createElement('option');
  o.value = s.id;
  o.textContent = s.name;
  o.title = s.description;
  scenarioSelect.appendChild(o);
}

const year = () => new Date(state.dayMs).getUTCFullYear();
const doyOf = (ms: number) => Math.round((ms - Date.UTC(new Date(ms).getUTCFullYear(), 0, 1)) / 86_400_000);

function syncControls() {
  dateInput.value = new Date(state.dayMs).toISOString().slice(0, 10);
  doyInput.value = String(doyOf(state.dayMs));
  scenarioSelect.value = state.scenario;
  eotInput.checked = state.useEot;
}

const toMin = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + (m || 0);
};

dateInput.addEventListener('change', () => {
  const t = Date.parse(`${dateInput.value}T00:00:00Z`);
  if (Number.isFinite(t)) setState({ dayMs: t });
});
doyInput.addEventListener('input', () => {
  setState({ dayMs: Date.UTC(year(), 0, 1) + Number(doyInput.value) * 86_400_000 }, { light: true });
});
doyInput.addEventListener('change', () => setState({}, {}));
scenarioSelect.addEventListener('change', () => setState({ scenario: scenarioSelect.value as ScenarioId }));
eotInput.addEventListener('change', () => setState({ useEot: eotInput.checked }));
for (const id of ['wake', 'sleep', 'evening'] as const) {
  $<HTMLInputElement>(id).addEventListener('change', () => {
    const wake = toMin($<HTMLInputElement>('wake').value);
    const sleep = toMin($<HTMLInputElement>('sleep').value);
    const evening = toMin($<HTMLInputElement>('evening').value);
    if (!(sleep > wake) || !(evening >= wake && evening <= sleep)) {
      $<HTMLInputElement>(id).setCustomValidity('La hora de acostarse debe ser posterior a la de levantarse y la tarde debe caer entre ambas.');
      $<HTMLInputElement>(id).reportValidity();
      return;
    }
    $<HTMLInputElement>(id).setCustomValidity('');
    setState({ schedule: { wake, sleep, evening } }, { world: true });
  });
}

// ---------- Mapa ----------

const mapHost = $('map');
const mapTip = document.createElement('div');
mapTip.className = 'tooltip';
mapTip.hidden = true;
mapHost.appendChild(mapTip);

const map = new WorldMap(mapHost, {
  onProgress: (p) => ($('map-status').textContent = `Calculando zonas horarias… ${Math.round(p * 100)} %`),
  onHover: (h) => showMapTip(h),
  onClick: (h) => {
    const near = nearestCity(h.lat, h.lon);
    setState({
      place: near && near.d < 40
        ? { name: near.city.name, detail: countryName(near.city.country), lat: near.city.lat, lon: near.city.lon, tz: near.city.tz }
        : { name: fmtCoord(h.lat, h.lon), detail: near ? `cerca de ${near.city.name} (${countryName(near.city.country)})` : '', lat: h.lat, lon: h.lon, tz: h.tz },
    });
    $('lugar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
});

function showMapTip(h: HoverInfo | null) {
  if (!h) {
    mapTip.hidden = true;
    return;
  }
  if (h.ocean) {
    mapTip.innerHTML = `<strong>${fmtCoord(h.lat, h.lon)}</strong><div class="muted">Océano (hora náutica ${h.tz.replace('Etc/', '')})</div>`;
  } else {
    const eot = sunParams(julianDay(state.dayMs + 43_200_000)).eot;
    const shift = noonShift(h.tz, h.lon, { dayMs: state.dayMs, scenario: state.scenario, useEot: state.useEot }, eot);
    const s = SCENARIO_BY_ID[state.scenario];
    const ev = solarEvents(state.dayMs, h.lat, h.lon);
    const off = s.offset({ lat: h.lat, lon: h.lon, tz: h.tz }, state.dayMs, ev);
    mapTip.innerHTML = `
      <strong>${fmtCoord(h.lat, h.lon)}</strong>
      <div class="muted">${h.tz} · reloj ${formatUtcOffset(off)}</div>
      <div>Mediodía solar a las <b>${clock(720 + shift)}</b></div>
      <div>${shift >= 0 ? 'Reloj adelantado' : 'Reloj atrasado'} <b>${duration(shift)}</b> respecto al Sol</div>`;
  }
  mapTip.hidden = false;
  const w = mapHost.clientWidth;
  mapTip.style.left = `${h.x + 14 + mapTip.offsetWidth > w ? h.x - mapTip.offsetWidth - 14 : h.x + 14}px`;
  mapTip.style.top = `${Math.max(0, h.y - 10)}px`;
}

function renderLegend() {
  const host = $('legend');
  host.innerHTML = '';
  const bar = document.createElement('div');
  bar.className = 'legend-bar';
  const c = document.createElement('canvas');
  c.width = 460;
  c.height = 12;
  const ctx = c.getContext('2d')!;
  const sc = deltaScale();
  for (let i = 0; i < c.width; i++) {
    ctx.fillStyle = sc(-180 + (360 * i) / (c.width - 1));
    ctx.fillRect(i, 0, 1, 12);
  }
  bar.appendChild(c);
  const ticks = document.createElement('div');
  ticks.className = 'legend-ticks';
  ticks.innerHTML = ['≤ −3 h', '−2 h', '−1 h', '12:00', '+1 h', '+2 h', '≥ +3 h'].map((t) => `<span>${t}</span>`).join('');
  bar.appendChild(ticks);
  const ends = document.createElement('div');
  ends.className = 'legend-ends';
  ends.innerHTML = '<span>← el Sol culmina antes de las 12:00</span><span>después de las 12:00 →</span>';
  bar.appendChild(ends);
  host.appendChild(bar);
}

// ---------- Ciudades ----------

let cities: City[] = [];
function nearestCity(lat: number, lon: number): { city: City; d: number } | undefined {
  let best: City | undefined, bd = Infinity;
  const cl = Math.cos((lat * Math.PI) / 180);
  for (const c of cities) {
    const dx = (c.lon - lon) * cl, dy = c.lat - lat;
    const d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best && { city: best, d: Math.sqrt(bd) * 111.2 };
}

// Buscador
const search = $<HTMLInputElement>('search');
const list = $<HTMLUListElement>('search-list');
let matches: City[] = [];
let active = -1;
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
function renderMatches() {
  list.innerHTML = '';
  matches.forEach((c, i) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === active));
    li.innerHTML = `${c.name} <small>${countryName(c.country)} · ${fmtInt(c.population)} hab.</small>`;
    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      pickCity(c);
    });
    list.appendChild(li);
  });
  list.hidden = matches.length === 0;
  search.setAttribute('aria-expanded', String(!list.hidden));
}
function pickCity(c: City) {
  search.value = '';
  matches = [];
  renderMatches();
  setState({ place: { name: c.name, detail: countryName(c.country), lat: c.lat, lon: c.lon, tz: c.tz } });
}
search.addEventListener('input', () => {
  const q = norm(search.value.trim());
  active = -1;
  matches = q.length < 2 ? [] : cities.filter((c) => norm(c.name).startsWith(q)).slice(0, 8);
  if (q.length >= 3 && matches.length < 8) {
    for (const c of cities) {
      if (matches.length >= 8) break;
      if (!matches.includes(c) && norm(c.name).includes(q)) matches.push(c);
    }
  }
  renderMatches();
});
search.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') active = Math.min(matches.length - 1, active + 1);
  else if (e.key === 'ArrowUp') active = Math.max(0, active - 1);
  else if (e.key === 'Enter' && matches.length) pickCity(matches[Math.max(0, active)]);
  else if (e.key === 'Escape') matches = [];
  else return;
  e.preventDefault();
  renderMatches();
});
search.addEventListener('blur', () => setTimeout(() => ((matches = []), renderMatches()), 100));

const examples = $('examples');
for (const ex of EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = ex.label;
  b.addEventListener('click', () => setState({ place: { name: ex.name, detail: ex.detail, lat: ex.lat, lon: ex.lon, tz: ex.tz } }));
  examples.appendChild(b);
}

// ---------- Relojes en vivo ----------

function tile(label: string, value: string, sub = '') {
  return `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

function renderLiveClocks() {
  const now = Date.now();
  const p = state.place;
  const off = tzOffsetMinutes(p.tz, now);
  const eot = sunParams(julianDay(now)).eot;
  const utcMin = (now % 86_400_000) / 60_000;
  const legal = utcMin + off;
  const mean = utcMin + meanSolarOffset(p.lon);
  const apparent = mean + eot;
  const fmtSec = (m: number) => {
    const s = ((Math.floor(m * 60) % 86_400) + 86_400) % 86_400;
    return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  $('live-clocks').innerHTML =
    tile(`Hora legal ahora · ${p.name}`, fmtSec(legal), `${p.tz} · ${formatUtcOffset(off)}`) +
    tile('Hora solar media local', fmtSec(mean), `UTC + 4 min × ${fmt1(p.lon)}°`) +
    tile('Hora solar aparente (reloj de sol)', fmtSec(apparent), `ecuación del tiempo hoy: ${signedDuration(eot)}`) +
    tile('Adelanto del reloj sobre el Sol', signedDuration(legal - apparent), 'hora legal − hora solar aparente');
}

// ---------- Lugar ----------

function renderPlace() {
  const p = state.place;
  const s = SCENARIO_BY_ID[state.scenario];
  $('place-name').textContent = p.name;
  const reg = zoneRegime(p.tz, year());
  $('place-meta').textContent = `${p.detail ? `${p.detail} · ` : ''}${fmtCoord(p.lat, p.lon)} · ${p.tz} (${formatUtcOffset(reg.standard)}${reg.observesDst ? ` / ${formatUtcOffset(reg.summer)} en verano` : ', sin cambio estacional'})`;

  const ev = solarEvents(state.dayMs, p.lat, p.lon);
  const r = dayRow(p, s, state.dayMs, ev);
  const shift = (state.useEot ? r.noon : 720 - 4 * p.lon + r.offset) - 720;
  $('place-tiles').innerHTML =
    tile(`Mediodía solar · ${fmtDate(state.dayMs)}`, clock(r.noon), `${s.short}: ${shift >= 0 ? 'reloj adelantado' : 'reloj atrasado'} ${duration(shift)}`) +
    tile('Orto', ev.polar ? '—' : clock(r.sunrise), ev.polar === 'night' ? 'Noche polar' : ev.polar === 'day' ? 'Día polar' : '') +
    tile('Ocaso', ev.polar ? '—' : clock(r.sunset), '') +
    tile('Duración del día', duration(ev.dayLength), `declinación solar ${fmt1(ev.decl)}°`) +
    tile('Desfase del huso respecto a la longitud', signedDuration(reg.standard - meanSolarOffset(p.lon)), `hora estándar − hora solar media (${fmt1(p.lon)}° × 4 min)`);

  const rows = annualSeries(p, s, year());
  const ref = state.scenario === 'actual' ? undefined : annualSeries(p, SCENARIO_BY_ID.actual, year());
  $('chart-scenario').textContent = s.name;
  $('ref-legend').hidden = !ref;
  renderAnnualChart($('annual-chart'), { rows, reference: ref, schedule: state.schedule, scenarioLabel: s.name });
  renderPlaceTable();
}

function bestMarks<T>(values: T[], key: (v: T) => number, mode: 'min' | 'max'): boolean[] {
  const ks = values.map(key);
  const target = mode === 'min' ? Math.min(...ks) : Math.max(...ks);
  return ks.map((k) => Math.abs(k - target) < 1e-6 || (Math.abs(target) > 1 && Math.abs(k - target) / Math.abs(target) < 0.005));
}

function renderTable<T>(
  host: HTMLElement,
  data: { id: ScenarioId; m: T }[],
  cols: { head: string; fmt: (m: T) => string; key?: (m: T) => number; best?: 'min' | 'max' }[],
) {
  const marks = cols.map((c) => (c.key && c.best ? bestMarks(data.map((d) => d.m), c.key, c.best) : data.map(() => false)));
  const head = `<thead><tr><th>Escenario</th>${cols.map((c) => `<th>${c.head}</th>`).join('')}</tr></thead>`;
  const body = data
    .map((d, i) => `<tr data-id="${d.id}" class="${d.id === state.scenario ? 'current' : ''}"><td>${SCENARIO_BY_ID[d.id].name}</td>${cols
      .map((c, j) => `<td class="${marks[j][i] ? 'best' : ''}">${c.fmt(d.m)}</td>`)
      .join('')}</tr>`)
    .join('');
  host.innerHTML = `<table class="data">${head}<tbody>${body}</tbody></table>`;
  host.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((tr) =>
    tr.addEventListener('click', () => setState({ scenario: tr.dataset.id as ScenarioId })),
  );
}

function renderPlaceTable() {
  const p = state.place;
  const data = SCENARIOS.map((s) => ({ id: s.id, m: summarize(annualSeries(p, s, year()), state.schedule) }));
  const polar = (v: number) => (Number.isFinite(v) ? clock(v) : '—');
  renderTable<AnnualMetrics>($('place-table'), data, [
    { head: 'Mediodía solar (rango de reloj)', fmt: (m) => `${clock(m.minNoon)}–${clock(m.maxNoon)}` },
    { head: 'Desfase medio |reloj − Sol|', fmt: (m) => duration(m.meanAbsNoonShift), key: (m) => m.meanAbsNoonShift, best: 'min' },
    { head: 'Orto más tardío', fmt: (m) => polar(m.latestSunrise), key: (m) => m.latestSunrise, best: 'min' },
    { head: 'Ocaso más temprano', fmt: (m) => polar(m.earliestSunset), key: (m) => m.earliestSunset, best: 'max' },
    { head: 'Días con orto tras levantarse', fmt: (m) => fmtInt(m.lateSunriseDays), key: (m) => m.lateSunriseDays, best: 'min' },
    { head: 'Oscuridad en vigilia (h/año)', fmt: (m) => fmtInt(m.darkWakingHours), key: (m) => m.darkWakingHours, best: 'min' },
    { head: 'Luz durante el sueño (h/año)', fmt: (m) => fmtInt(m.lightSleepingHours), key: (m) => m.lightSleepingHours, best: 'min' },
    { head: 'Luz de tarde (h/año)', fmt: (m) => fmtInt(m.eveningLightHours), key: (m) => m.eveningLightHours, best: 'max' },
    { head: 'Cambios de hora', fmt: (m) => String(m.clockChanges), key: (m) => m.clockChanges, best: 'min' },
  ]);
}

// ---------- Mundo ----------

let worldMetrics: WorldScenarioMetrics[] | undefined;
let worldKey = '';
let worldRun = 0;

function renderWorldDay() {
  if (!cities.length) return;
  const { bins, total, shifts } = shiftHistogram(cities, state.scenario, state.dayMs, state.useEot);
  renderHistogram($('histogram'), bins, total);
  let after13 = 0, before11 = 0, within30 = 0;
  const pairs: [number, number][] = [];
  cities.forEach((c, i) => {
    const sh = shifts[i];
    if (sh > 60) after13 += c.population;
    if (sh < -60) before11 += c.population;
    if (Math.abs(sh) <= 30) within30 += c.population;
    pairs.push([sh, c.population]);
  });
  pairs.sort((a, b) => a[0] - b[0]);
  let acc = 0, median = 0;
  for (const [sh, w] of pairs) {
    acc += w;
    if (acc >= total / 2) {
      median = sh;
      break;
    }
  }
  $('world-tiles').innerHTML =
    tile('Mediodía solar mediano', clock(720 + median), `${signedDuration(median)} respecto a las 12:00`) +
    tile('Sol después de las 13:00', fmtPct(after13 / total), 'reloj adelantado más de 1 h') +
    tile('Sol antes de las 11:00', fmtPct(before11 / total), 'reloj atrasado más de 1 h') +
    tile('Dentro de ±30 min', fmtPct(within30 / total), 'reloj y Sol casi alineados');
}

async function renderWorldYear() {
  if (!cities.length) return;
  const key = `${year()}|${state.schedule.wake}|${state.schedule.sleep}|${state.schedule.evening}`;
  if (key !== worldKey) {
    worldKey = key;
    const run = ++worldRun;
    $('world-table').innerHTML = '<span class="progress">Calculando escenarios para todas las ciudades… 0 %</span>';
    const res = await worldScenarioMetrics(cities, year(), state.schedule, 7, (p) => {
      if (run === worldRun) $('world-table').innerHTML = `<span class="progress">Calculando escenarios para todas las ciudades… ${Math.round(p * 100)} %</span>`;
    });
    if (run !== worldRun) return;
    worldMetrics = res;
  }
  if (!worldMetrics) return;
  renderTable<WorldScenarioMetrics>($('world-table'), worldMetrics.map((m) => ({ id: m.id, m })), [
    { head: 'Desfase medio |reloj − Sol|', fmt: (m) => duration(m.meanAbsShift), key: (m) => m.meanAbsShift, best: 'min' },
    { head: 'Días con orto tras levantarse', fmt: (m) => fmtInt(m.lateSunriseDays), key: (m) => m.lateSunriseDays, best: 'min' },
    { head: 'Oscuridad en vigilia (h)', fmt: (m) => fmtInt(m.darkWakingHours), key: (m) => m.darkWakingHours, best: 'min' },
    { head: 'Luz durante el sueño (h)', fmt: (m) => fmtInt(m.lightSleepingHours), key: (m) => m.lightSleepingHours, best: 'min' },
    { head: 'Luz de tarde (h)', fmt: (m) => fmtInt(m.eveningLightHours), key: (m) => m.eveningLightHours, best: 'max' },
    { head: 'Población con cambios de hora', fmt: (m) => fmtPct(m.shareWithChanges), key: (m) => m.shareWithChanges, best: 'min' },
  ]);
}

// ---------- Orquestación ----------

let raf = 0;
function setState(patch: Partial<State>, opts: { light?: boolean; world?: boolean } = {}) {
  Object.assign(state, patch);
  syncControls();
  writeHash();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    map.render({ dayMs: state.dayMs, scenario: state.scenario, useEot: state.useEot, selected: state.place });
    renderWorldDay();
    if (opts.light) return;
    renderPlace();
    renderLiveClocks();
    renderWorldYear();
  });
}

initTheme(() => {
  renderLegend();
  map.redraw();
  renderPlace();
  renderWorldDay();
});

syncControls();
renderLegend();
renderLiveClocks();
setInterval(renderLiveClocks, 1000);
renderPlace();

map.load().then(() => {
  $('map-status').remove();
  setState({});
});

loadCities().then((c) => {
  cities = c;
  $('n-cities').textContent = fmtInt(c.length);
  $('pop-cities').textContent = `${fmtInt(c.reduce((a, x) => a + x.population, 0) / 1e6)} millones`;
  renderWorldDay();
  renderWorldYear();
});

let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = window.setTimeout(() => {
    renderPlace();
    renderWorldDay();
  }, 150);
});
