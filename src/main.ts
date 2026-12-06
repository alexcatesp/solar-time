import './styles.css';
import { solarEvents, sunParams, julianDay, meanSolarOffset } from './astro/solar';
import { formatUtcOffset, tzOffsetMinutes, zoneRegime } from './time/zones';
import { SCENARIOS, SCENARIO_BY_ID, type ScenarioId } from './model/scenarios';
import { annualSeries, dayRow, summarize, type AnnualMetrics, type Schedule } from './model/metrics';
import { loadCities, shiftHistogram, worldScenarioMetrics, type City, type WorldScenarioMetrics } from './model/world';
import { Globe, NIGHT_ALPHA, noonShift, type GlobeHover } from './map/globe';
import { apparentSolarTime, haversineKm, meanSolarTime, solarDifference, utcMinutes, wrapDiff } from './astro/sunclock';
import { renderAnnualChart } from './charts/annual';
import { renderHistogram } from './charts/histogram';
import { clock, clockSec, deltaScale, duration, fmt1, fmtCoord, fmtDate, fmtInt, fmtPct, isDark, signedDuration, signedHms } from './ui/format';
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
  /** Punto A: el lugar que se analiza en detalle. */
  place: SelectedPlace;
  /** Punto B: lugar de comparación (opcional). */
  placeB?: SelectedPlace;
  /** Punto que fija el próximo clic en el globo. */
  slot: 'A' | 'B';
  /** Si es true, el instante sigue al reloj del sistema; si no, `tod` (min UTC). */
  live: boolean;
  tod: number;
  night: boolean;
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
  const readPlace = (suffix: string): SelectedPlace | undefined => {
    const lat = Number(p.get(`lat${suffix}`)), lon = Number(p.get(`lon${suffix}`)), tz = p.get(`tz${suffix}`);
    if (p.get(`lat${suffix}`) === null || !Number.isFinite(lat) || !Number.isFinite(lon) || !tz) return undefined;
    return { lat, lon, tz, name: p.get(`n${suffix}`) ?? fmtCoord(lat, lon), detail: p.get(`c${suffix}`) ?? '' };
  };
  out.place = readPlace('');
  out.placeB = readPlace('2');
  const t = p.get('t');
  if (t && /^\d{2}:\d{2}$/.test(t)) {
    out.live = false;
    out.tod = Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  }
  if (p.get('night') === '0') out.night = false;
  return out;
}

const fromHash = parseHash();
const state: State = {
  dayMs: fromHash.dayMs ?? todayUtc(),
  scenario: fromHash.scenario ?? 'actual',
  useEot: fromHash.useEot ?? true,
  schedule: { wake: 420, sleep: 1380, evening: 1080 },
  place: fromHash.place ?? { ...EXAMPLES[1] },
  placeB: fromHash.placeB,
  slot: 'B',
  live: fromHash.live ?? true,
  tod: fromHash.tod ?? Math.floor(utcMinutes(Date.now())),
  night: fromHash.night ?? true,
};

/** Instante que representa el globo: la fecha elegida y la hora UTC (actual o fijada). */
function instant(): number {
  return state.dayMs + (state.live ? utcMinutes(Date.now()) : state.tod) * 60_000;
}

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
  if (state.placeB) {
    const b = state.placeB;
    p.set('lat2', b.lat.toFixed(4));
    p.set('lon2', b.lon.toFixed(4));
    p.set('tz2', b.tz);
    p.set('n2', b.name);
    p.set('c2', b.detail);
  }
  if (!state.live) p.set('t', clock(state.tod));
  if (!state.night) p.set('night', '0');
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
  $<HTMLInputElement>('show-night').checked = state.night;
  $('slot-a').setAttribute('aria-pressed', String(state.slot === 'A'));
  $('slot-b').setAttribute('aria-pressed', String(state.slot === 'B'));
  $('now-btn').setAttribute('aria-pressed', String(state.live));
  $<HTMLInputElement>('search-pt').placeholder = `Buscar ciudad para el punto ${state.slot}`;
  syncTod();
}

function syncTod() {
  const t = state.live ? utcMinutes(Date.now()) : state.tod;
  const range = $<HTMLInputElement>('tod');
  if (document.activeElement !== range) range.value = String(Math.floor(t));
  $('tod-label').textContent = `${clock(Math.floor(t))} UTC${state.live ? ' · ahora' : ''}`;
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

function setSchedule(wake: number, sleep: number, evening: number) {
  $<HTMLInputElement>('wake').value = clock(wake);
  $<HTMLInputElement>('sleep').value = clock(sleep);
  $<HTMLInputElement>('evening').value = clock(evening);
  for (const id of ['wake', 'sleep', 'evening']) $<HTMLInputElement>(id).setCustomValidity('');
  setState({ schedule: { wake, sleep, evening } }, { world: true });
}
$('sched-early').addEventListener('click', () => setSchedule(360, 1320, 1020));
$('sched-reset').addEventListener('click', () => setSchedule(420, 1380, 1080));

// ---------- Globo ----------

const globeHost = $('globe');
const mapTip = document.createElement('div');
mapTip.className = 'tooltip';
mapTip.hidden = true;
globeHost.appendChild(mapTip);

function placeFromPoint(h: { lat: number; lon: number; tz: string; ocean: boolean }): SelectedPlace {
  const near = nearestCity(h.lat, h.lon);
  if (near && near.d < 40) {
    return { name: near.city.name, detail: countryName(near.city.country), lat: near.city.lat, lon: near.city.lon, tz: near.city.tz };
  }
  const detail = h.ocean ? `océano · hora náutica ${h.tz.replace('Etc/', '')}` : near ? `cerca de ${near.city.name} (${countryName(near.city.country)})` : '';
  return { name: fmtCoord(h.lat, h.lon), detail, lat: h.lat, lon: h.lon, tz: h.tz };
}

function setPoint(slot: 'A' | 'B', p: SelectedPlace) {
  if (slot === 'A') setState({ place: p, slot: 'B' });
  else setState({ placeB: p });
}

const globe = new Globe(globeHost, {
  onProgress: (p) => ($('map-status').textContent = `Calculando zonas horarias… ${Math.round(p * 100)} %`),
  onHover: (h) => showMapTip(h),
  onClick: (h) => setPoint(state.slot, placeFromPoint(h)),
});

/** Desfase de reloj (min) del escenario elegido en un lugar e instante. */
function scenarioOffsetAt(p: SelectedPlace, t: number): number {
  if (state.scenario === 'actual') return tzOffsetMinutes(p.tz, t);
  // La hora aparente usa la ecuación del tiempo del propio instante, no la del mediodía.
  if (state.scenario === 'apparent') return 4 * p.lon + sunParams(julianDay(t)).eot;
  const day = t - (((t % 86_400_000) + 86_400_000) % 86_400_000);
  return SCENARIO_BY_ID[state.scenario].offset(p, day, solarEvents(day, p.lat, p.lon));
}

function showMapTip(h: GlobeHover | null) {
  if (!h) {
    mapTip.hidden = true;
    return;
  }
  const t = instant();
  const utc = utcMinutes(t);
  const off = tzOffsetMinutes(h.tz, t);
  const mean = meanSolarTime(t, h.lon);
  const app = apparentSolarTime(t, h.lon);
  const legal = utc + off;
  const eot = sunParams(julianDay(state.dayMs + 43_200_000)).eot;
  const shift = noonShift(h.tz, h.lon, { dayMs: state.dayMs, scenario: state.scenario, useEot: state.useEot }, eot);
  mapTip.innerHTML = `
    <strong>${fmtCoord(h.lat, h.lon)}</strong>
    <div class="muted">${h.ocean ? `Océano · hora náutica ${h.tz.replace('Etc/', '')}` : `${h.tz} · ${formatUtcOffset(off)}`}</div>
    <div>Hora legal <b>${clock(legal)}</b> · solar media <b>${clock(mean)}</b> · aparente <b>${clock(app)}</b></div>
    <div>Reloj − Sol: <b>${signedDuration(wrapDiff(legal - app))}</b></div>
    <div class="muted">${SCENARIO_BY_ID[state.scenario].short}: el Sol culmina a las ${clock(720 + shift)} de reloj</div>
    <div class="muted">Clic: fijar punto ${state.slot}</div>`;
  mapTip.hidden = false;
  const w = globeHost.clientWidth;
  mapTip.style.left = `${h.x + 14 + mapTip.offsetWidth > w ? h.x - mapTip.offsetWidth - 14 : h.x + 14}px`;
  mapTip.style.top = `${Math.max(0, h.y - 10)}px`;
}

function renderGlobe() {
  globe.render({
    dayMs: state.dayMs,
    instant: instant(),
    scenario: state.scenario,
    useEot: state.useEot,
    night: state.night,
    a: { lat: state.place.lat, lon: state.place.lon, label: state.place.name },
    b: state.placeB && { lat: state.placeB.lat, lon: state.placeB.lon, label: state.placeB.name },
  });
}

function pointCard(slot: 'A' | 'B', p: SelectedPlace | undefined, t: number): string {
  if (!p) {
    return `<div class="pt pt-empty"><div class="pt-head"><span class="badge">${slot}</span><div><strong>Sin fijar</strong>
      <div class="muted">Haz clic en el globo o busca una ciudad para fijar el punto ${slot} y comparar su hora con la de A.</div></div></div></div>`;
  }
  const utc = utcMinutes(t);
  const off = tzOffsetMinutes(p.tz, t);
  const legal = utc + off;
  const mean = meanSolarTime(t, p.lon);
  const app = apparentSolarTime(t, p.lon);
  const day = t - (((t % 86_400_000) + 86_400_000) % 86_400_000);
  const ev = solarEvents(day, p.lat, p.lon);
  const scen = state.scenario === 'actual' ? '' : `<dt>Hora con «${SCENARIO_BY_ID[state.scenario].short}»</dt><dd>${clockSec(utc + scenarioOffsetAt(p, t))}</dd>`;
  return `<div class="pt">
    <div class="pt-head"><span class="badge">${slot}</span><div><strong>${p.name}</strong>
      <div class="muted">${p.detail ? `${p.detail} · ` : ''}${fmtCoord(p.lat, p.lon)}</div></div></div>
    <dl class="rows">
      <dt>Hora legal</dt><dd>${clockSec(legal)} <small>${formatUtcOffset(off)}</small></dd>
      ${scen}
      <dt>Hora solar media</dt><dd>${clockSec(mean)}</dd>
      <dt>Hora solar aparente</dt><dd>${clockSec(app)}</dd>
      <dt>Reloj − Sol (aparente)</dt><dd>${signedHms(wrapDiff(legal - app))}</dd>
      <dt>Mediodía solar (hora legal)</dt><dd>${clock(ev.noonUtc + tzOffsetMinutes(p.tz, day + ev.noonUtc * 60_000))}</dd>
    </dl>
    <div class="pt-actions">
      <button type="button" class="chip" data-center="${slot}">Centrar en el globo</button>
      ${slot === 'A' ? '<a class="chip" href="#lugar">Análisis anual ↓</a>' : '<button type="button" class="chip" data-swap>Analizar B</button><button type="button" class="chip" data-clear>Quitar B</button>'}
    </div>
  </div>`;
}

function renderPanel() {
  const t = instant();
  const a = state.place, b = state.placeB;
  let cmp = '';
  if (b) {
    const solar = solarDifference(a.lon, b.lon);
    const legal = wrapDiff(tzOffsetMinutes(b.tz, t) - tzOffsetMinutes(a.tz, t));
    const mismatch = wrapDiff(legal - solar);
    const km = haversineKm(a, b);
    const bAtNoonA = 720 + solar;
    cmp = `<div class="cmp">
      <h3>Diferencias B − A</h3>
      <dl class="rows">
        <dt>Hora solar</dt><dd>${signedHms(solar)}</dd>
        <dt class="sub">Δλ (4 min por grado)</dt><dd class="sub">${fmt1(wrapDiff(4 * (b.lon - a.lon)) / 4)}°</dd>
        <dt>Hora legal</dt><dd>${signedHms(legal)}</dd>
        <dt>Desajuste legal − solar</dt><dd>${signedHms(mismatch)}</dd>
        <dt>Distancia ortodrómica</dt><dd>${fmtInt(km)} km</dd>
      </dl>
      <p class="muted small">Cuando en A son las 12:00 solares, en B son las ${clock(bAtNoonA)} solares.
      ${Math.abs(mismatch) < 0.5 ? 'La diferencia legal coincide con la solar.' : `Respecto a A, los relojes de B van ${duration(mismatch)} ${mismatch > 0 ? 'más adelantados' : 'más atrasados'} de lo que dicta la diferencia de longitud.`}</p>
    </div>`;
  }
  $('points-panel').innerHTML = pointCard('A', a, t) + pointCard('B', b, t) + cmp;
}

$('points-panel').addEventListener('click', (e) => {
  const tgt = (e.target as HTMLElement).closest('button');
  if (!tgt) return;
  if (tgt.dataset.center) {
    const p = tgt.dataset.center === 'A' ? state.place : state.placeB;
    if (p) globe.centerOn(p.lat, p.lon);
  } else if (tgt.hasAttribute('data-clear')) {
    setState({ placeB: undefined, slot: 'B' });
  } else if (tgt.hasAttribute('data-swap') && state.placeB) {
    setState({ place: state.placeB, placeB: state.place });
  }
});

$('slot-a').addEventListener('click', () => setState({ slot: 'A' }, { light: true }));
$('slot-b').addEventListener('click', () => setState({ slot: 'B' }, { light: true }));
$('tod').addEventListener('input', () => setState({ live: false, tod: Number($<HTMLInputElement>('tod').value) }, { light: true }));
$('now-btn').addEventListener('click', () => setState({ live: true }, { light: true }));
$('show-night').addEventListener('change', () => setState({ night: $<HTMLInputElement>('show-night').checked }, { light: true }));
$('zoom-in').addEventListener('click', () => globe.zoomBy(1.4));
$('zoom-out').addEventListener('click', () => globe.zoomBy(1 / 1.4));
$('globe-reset').addEventListener('click', () => globe.centerOn(state.place.lat, state.place.lon, 1));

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

  // Sombra de noche: mezcla del color del océano con el azul nocturno.
  const dark = isDark();
  const base = dark ? [74, 74, 74] : [239, 239, 239];
  const nightC = dark ? [2, 4, 10] : [12, 20, 44];
  const mix = (a: number) => `rgb(${base.map((v, i) => Math.round(v * (1 - a) + nightC[i] * a)).join(',')})`;
  const keys = document.createElement('div');
  keys.className = 'legend-keys';
  keys.innerHTML =
    [
      ['Día', 0],
      ['Crepúsculo civil', NIGHT_ALPHA.civil],
      ['Náutico', NIGHT_ALPHA.nautical],
      ['Astronómico', NIGHT_ALPHA.astronomical],
      ['Noche', NIGHT_ALPHA.night],
    ]
      .map(([l, a]) => `<span><span class="key-sw" style="background:${mix(a as number)}"></span>${l}</span>`)
      .join('') +
    '<span><span class="key-line"></span>12:00 solar aparente</span>' +
    '<span><span class="key-line dash"></span>00:00 solar</span>' +
    '<span><span class="key-sun"></span>Sol en el cénit</span>' +
    '<span><span class="key-line ab"></span>Ortodrómica A–B</span>';
  host.appendChild(keys);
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

// Buscadores (combobox): el de la sección «Lugar» fija A; el del panel, el punto activo.
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
function attachSearch(input: HTMLInputElement, list: HTMLUListElement, onPick: (c: City) => void) {
  let matches: City[] = [];
  let active = -1;
  const render = () => {
    list.innerHTML = '';
    matches.forEach((c, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      li.innerHTML = `${c.name} <small>${countryName(c.country)} · ${fmtInt(c.population)} hab.</small>`;
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pick(c);
      });
      list.appendChild(li);
    });
    list.hidden = matches.length === 0;
    input.setAttribute('aria-expanded', String(!list.hidden));
  };
  const pick = (c: City) => {
    input.value = '';
    matches = [];
    render();
    onPick(c);
  };
  input.addEventListener('input', () => {
    const q = norm(input.value.trim());
    active = -1;
    matches = q.length < 2 ? [] : cities.filter((c) => norm(c.name).startsWith(q)).slice(0, 8);
    if (q.length >= 3 && matches.length < 8) {
      for (const c of cities) {
        if (matches.length >= 8) break;
        if (!matches.includes(c) && norm(c.name).includes(q)) matches.push(c);
      }
    }
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') active = Math.min(matches.length - 1, active + 1);
    else if (e.key === 'ArrowUp') active = Math.max(0, active - 1);
    else if (e.key === 'Enter' && matches.length) return pick(matches[Math.max(0, active)]);
    else if (e.key === 'Escape') matches = [];
    else return;
    e.preventDefault();
    render();
  });
  input.addEventListener('blur', () => setTimeout(() => ((matches = []), render()), 100));
}
const cityPlace = (c: City): SelectedPlace => ({ name: c.name, detail: countryName(c.country), lat: c.lat, lon: c.lon, tz: c.tz });
attachSearch($<HTMLInputElement>('search'), $<HTMLUListElement>('search-list'), (c) => setState({ place: cityPlace(c) }));
attachSearch($<HTMLInputElement>('search-pt'), $<HTMLUListElement>('search-pt-list'), (c) => {
  const slot = state.slot;
  setPoint(slot, cityPlace(c));
  globe.centerOn(c.lat, c.lon);
});

const examples = $('examples');
for (const ex of EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = ex.label;
  b.addEventListener('click', () => {
    setState({ place: { name: ex.name, detail: ex.detail, lat: ex.lat, lon: ex.lon, tz: ex.tz } });
    globe.centerOn(ex.lat, ex.lon);
  });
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
  const fmtSec = clockSec;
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
    renderGlobe();
    renderPanel();
    if (opts.light) return;
    renderWorldDay();
    renderPlace();
    renderLiveClocks();
    renderWorldYear();
  });
}

initTheme(() => {
  renderLegend();
  globe.redraw();
  renderPlace();
  renderWorldDay();
});

syncControls();
renderLegend();
renderLiveClocks();
let lastMinute = -1;
setInterval(() => {
  renderLiveClocks();
  if (!state.live) return;
  renderPanel();
  syncTod();
  const m = Math.floor(Date.now() / 60_000);
  if (m !== lastMinute) {
    lastMinute = m;
    renderGlobe();
  }
}, 1000);
renderPlace();
renderPanel();

globe.load().then(() => {
  $('map-status').remove();
  globe.centerOn(state.place.lat, state.place.lon);
  setState({});
});

loadCities().then((c) => {
  cities = c;
  $('n-cities').textContent = fmtInt(c.length);
  $('pop-cities').textContent = `${fmtInt(c.reduce((a, x) => a + x.population, 0) / 1e6)} millones`;
  renderWorldDay();
  renderWorldYear();
  renderPanel();
});

let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = window.setTimeout(() => {
    renderPlace();
    renderWorldDay();
  }, 150);
});
