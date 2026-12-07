/**
 * ChronoBio: reloj de momentos solares (PWA). Lee la posición del GPS, calcula la
 * hora solar aparente, los momentos del día, la Luna y una ventana de sueño
 * orientativa, y lo muestra en una esfera de 24 h.
 */
import './chronobio.css';
import tzlookup from 'tz-lookup';
import { apparentSolarTime, utcMinutes } from '../astro/sunclock';
import { moonDay, moonPhase, nextMoonEvent, nextPhases } from '../astro/moon';
import { tzOffsetMinutes } from '../time/zones';
import { clock, duration, signedDuration } from '../ui/format';
import { renderDial, type DualMode } from './dial';
import { dayLength, eventTimes, momentAt, skyDay } from './sky';
import { CHRONO_WEIGHT, NATURAL_ANCHOR, msfsc, sleepWindow, type ChronotypeAnswers } from './sleep';

// ---------- Preferencias ----------

interface Prefs {
  mode: DualMode;
  theme: 'auto' | 'dark' | 'light';
  duration: number;
  chrono: { answers: ChronotypeAnswers; msfscSolar: number } | null;
  notify: boolean;
}
const KEY = 'chronobio:v1';
const DEFAULTS: Prefs = { mode: 'anillo', theme: 'auto', duration: 480, chrono: null, notify: false };
function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}
const prefs = loadPrefs();
const savePrefs = () => localStorage.setItem(KEY, JSON.stringify(prefs));

// ---------- Utilidades ----------

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mod = (x: number) => ((x % 1440) + 1440) % 1440;
const circ = (x: number) => {
  const d = mod(x);
  return d > 720 ? d - 1440 : d;
};
const MIN = 60_000;
const dateFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const coord = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4).replace('.', ',')}° ${v >= 0 ? pos : neg}`;
const toMin = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s);
  return m ? +m[1] * 60 + +m[2] : null;
};
const toHHMM = (min: number | undefined) => (min == null ? '' : clock(min));

// ---------- Tema ----------

const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = prefs.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : prefs.theme;
  document.documentElement.dataset.theme = t;
}
dark.addEventListener('change', applyTheme);
applyTheme();

// ---------- Posición ----------

interface Fix {
  lat: number;
  lon: number;
  accuracy: number;
  at: number;
  tz: string;
}
let fix: Fix | null = null;
let watchId: number | null = null;

function startLocation() {
  const err = $('locate-error');
  err.textContent = '';
  if (!('geolocation' in navigator)) {
    err.textContent = 'Este navegador no ofrece geolocalización. ChronoBio no puede funcionar sin ubicación.';
    return;
  }
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(
    (p) => {
      const { latitude: lat, longitude: lon, accuracy } = p.coords;
      const moved = !fix || Math.abs(fix.lat - lat) > 0.01 || Math.abs(fix.lon - lon) > 0.01;
      fix = { lat, lon, accuracy, at: p.timestamp, tz: moved || !fix ? tzlookup(lat, lon) : fix.tz };
      if (moved) daily = null;
      $('locate').hidden = true;
      $('app').hidden = false;
      tick();
    },
    (e) => {
      if (fix) return; // Con una posición anterior seguimos funcionando; el aviso aparece en la tarjeta de lugar.
      $('locate').hidden = false;
      $('app').hidden = true;
      err.textContent =
        e.code === e.PERMISSION_DENIED
          ? 'Has denegado el permiso de ubicación. Actívalo en los ajustes del navegador para este sitio y vuelve a intentarlo.'
          : e.code === e.TIMEOUT
            ? 'El GPS no ha respondido a tiempo. Prueba al aire libre o cerca de una ventana.'
            : 'No se ha podido obtener la ubicación.';
    },
    { enableHighAccuracy: true, maximumAge: 60_000, timeout: 30_000 },
  );
}
$('locate-btn').addEventListener('click', startLocation);
navigator.permissions
  ?.query({ name: 'geolocation' as PermissionName })
  .then((s) => {
    if (s.state === 'granted') startLocation();
  })
  .catch(() => {});

// ---------- Cálculo ----------

/** Datos que cambian poco: se recalculan cada minuto o al moverse. */
let daily: {
  key: string;
  t0: number;
  sky: ReturnType<typeof skyDay>;
  moon: ReturnType<typeof moonDay>;
  phase: ReturnType<typeof moonPhase>;
  phases: ReturnType<typeof nextPhases>;
  nextRise: number | null;
  nextSet: number | null;
} | null = null;

function compute(now: number) {
  const f = fix!;
  const solarNow = apparentSolarTime(now, f.lon);
  const legalNow = mod(utcMinutes(now) + tzOffsetMinutes(f.tz, now));
  const diff = circ(legalNow - solarNow);
  const t0 = now - solarNow * MIN; // inicio del día solar en curso
  const key = `${f.lat.toFixed(3)},${f.lon.toFixed(3)},${Math.floor(now / MIN)}`;
  if (!daily || daily.key !== key) {
    const sameDay = daily && Math.abs(daily.t0 - t0) < 5 * MIN && daily.key.split(',').slice(0, 2).join() === key.split(',').slice(0, 2).join();
    daily = {
      key,
      t0,
      sky: skyDay(f.lat, now),
      moon: sameDay ? daily!.moon : moonDay(t0, f.lat, f.lon),
      phase: moonPhase(now),
      phases: sameDay ? daily!.phases : nextPhases(now),
      nextRise: nextMoonEvent(now, f.lat, f.lon, 'rise'),
      nextSet: nextMoonEvent(now, f.lat, f.lon, 'set'),
    };
  }
  const d = daily;
  const sleep = sleepWindow({ lat: f.lat, decl: d.sky.decl, msfscSolar: prefs.chrono?.msfscSolar ?? null, duration: prefs.duration });
  const moonAbove = d.moon.above.map(([a, b]) => [(a - d.t0) / MIN, (b - d.t0) / MIN] as [number, number]);
  const moonUp = d.moon.above.some(([a, b]) => now >= a && now < b);
  return { ...d, now, solarNow, legalNow, diff, t0, sleep, moonAbove, moonUp };
}
type State = ReturnType<typeof compute>;

// ---------- Presentación ----------

const both = (solar: number, diff: number) =>
  Number.isFinite(solar) ? `<b>${clock(solar + diff)}</b> <span class="cb-sub">${clock(solar)} solar</span>` : '<b>—</b>';
const atLegal = (ms: number) => clock(utcMinutes(ms) + tzOffsetMinutes(fix!.tz, ms));
const atSolar = (ms: number) => clock(apparentSolarTime(ms, fix!.lon));

function renderCards(s: State) {
  const sr = eventTimes(s.sky, 'sunrise');
  const civ = eventTimes(s.sky, 'civil');
  $('card-sun').innerHTML = `
    <h3><span class="dot sunrise"></span>Sol</h3>
    <dl>
      <dt>Alba civil</dt><dd>${both(civ.start, s.diff)}</dd>
      <dt>Orto</dt><dd>${both(sr.start, s.diff)}</dd>
      <dt>Mediodía</dt><dd>${both(720, s.diff)}</dd>
      <dt>Ocaso</dt><dd>${both(sr.end, s.diff)}</dd>
      <dt>Luz del día</dt><dd><b>${duration(dayLength(s.sky))}</b> <span class="cb-sub">altura máx. ${Math.round(s.sky.noonAltitude)}°</span></dd>
    </dl>`;

  const shift = s.sleep.shift;
  $('card-sleep').innerHTML = `
    <h3><span class="dot sleep"></span>Sueño <span class="cb-tag">orientativo</span></h3>
    <dl>
      <dt>Dormir</dt><dd>${both(s.sleep.start, s.diff)}</dd>
      <dt>Despertar</dt><dd>${both(s.sleep.end, s.diff)}</dd>
      <dt>Duración</dt><dd><b>${duration(s.sleep.duration)}</b> <span class="cb-sub">${s.sleep.seasonal ? `${signedDuration(s.sleep.seasonal)} por la estación` : 'sin ajuste estacional'}</span></dd>
    </dl>
    <p class="cb-small">Centro del sueño: medianoche solar ${signedDuration(NATURAL_ANCHOR)} (ancla natural)${
      prefs.chrono ? ` ${signedDuration(shift)} por tu cronotipo (se aplica el ${Math.round(CHRONO_WEIGHT * 100)} %)` : '; sin cronotipo, se supone uno intermedio'
    }. <button type="button" class="cb-link" data-open-settings>${prefs.chrono ? 'Cambiar cronotipo' : 'Indicar mi cronotipo'}</button></p>`;

  const p = s.phase;
  const nextFull = s.phases.fullMoon, nextNew = s.phases.newMoon;
  $('card-moon').innerHTML = `
    <h3><span class="dot moon"></span>Luna</h3>
    <dl>
      <dt>Fase</dt><dd><b>${p.name}</b> <span class="cb-sub">${Math.round(p.fraction * 100)} % iluminada</span></dd>
      <dt>${s.moonUp ? 'Se pone' : 'Sale'}</dt><dd>${nextEventHtml(s.moonUp ? s.nextSet : s.nextRise, s)}</dd>
      <dt>${s.moonUp ? 'Sale' : 'Se pone'}</dt><dd>${nextEventHtml(s.moonUp ? s.nextRise : s.nextSet, s)}</dd>
      <dt>Llena</dt><dd>${nextFull ? `<b>${shortDate.format(nextFull)}</b>` : '—'}</dd>
      <dt>Nueva</dt><dd>${nextNew ? `<b>${shortDate.format(nextNew)}</b>` : '—'}</dd>
    </dl>`;

  const f = fix!;
  const age = Math.round((s.now - f.at) / 1000);
  $('card-place').innerHTML = `
    <h3><span class="dot place"></span>Lugar</h3>
    <dl>
      <dt>Latitud</dt><dd><b>${coord(f.lat, 'N', 'S')}</b></dd>
      <dt>Longitud</dt><dd><b>${coord(f.lon, 'E', 'O')}</b></dd>
      <dt>Precisión</dt><dd><b>± ${Math.round(f.accuracy)} m</b> <span class="cb-sub">${age < 90 ? 'ahora' : `hace ${Math.round(age / 60)} min`}</span></dd>
      <dt>Zona legal</dt><dd><b>${f.tz.replace(/_/g, ' ')}</b></dd>
      <dt>Legal − solar</dt><dd><b>${signedDuration(s.diff)}</b> <span class="cb-sub">${s.diff > 0 ? 'el reloj va adelantado' : s.diff < 0 ? 'el reloj va retrasado' : 'en hora'}</span></dd>
    </dl>
    <p class="cb-small">${dateFmt.format(s.now)}</p>`;
}

/** Día civil (en la zona legal del lugar) de un instante, para decir «mañana». */
const legalDay = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: fix!.tz }).format(ms);

function nextEventHtml(ms: number | null, s: State): string {
  if (ms == null) return '—';
  const tomorrow = legalDay(ms) !== legalDay(s.now) ? ' <span class="cb-sub">mañana</span>' : '';
  return `<b>${atLegal(ms)}</b> <span class="cb-sub">${atSolar(ms)} solar</span>${tomorrow}`;
}

function renderModes() {
  document.querySelectorAll<HTMLButtonElement>('.cb-modes [data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === prefs.mode)));
}

let lastCards = 0;
function tick() {
  if (!fix) return;
  const now = Date.now();
  const s = compute(now);
  const moment = momentAt(s.solarNow, s.sky);
  const dial = $('dial') as unknown as SVGSVGElement;
  dial.innerHTML = renderDial({
    mode: prefs.mode,
    solarNow: s.solarNow,
    legalNow: s.legalNow,
    diff: s.diff,
    sky: s.sky,
    moment,
    sleep: s.sleep,
    moonAbove: s.moonAbove,
    moonUp: s.moonUp,
    phase: s.phase,
    south: fix.lat < 0,
  });
  $('dial-desc').textContent = `${moment.label}, ${moment.detail}. Hora solar ${clock(s.solarNow)}, hora legal ${clock(s.legalNow)}.`;
  if (now - lastCards > 15_000) {
    renderCards(s);
    lastCards = now;
    scheduleNotifications(s);
  }
}

document.querySelectorAll<HTMLButtonElement>('.cb-modes [data-mode]').forEach((b) =>
  b.addEventListener('click', () => {
    prefs.mode = b.dataset.mode as DualMode;
    savePrefs();
    renderModes();
    tick();
  }),
);
renderModes();
setInterval(tick, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    lastCards = 0;
    tick();
  }
});

// ---------- Ajustes ----------

const sheet = $<HTMLDialogElement>('settings');
const form = $<HTMLFormElement>('settings-form');
const field = <T extends HTMLInputElement | HTMLSelectElement>(name: string) => form.elements.namedItem(name) as T;

function openSettings() {
  (form.querySelector(`input[name="theme"][value="${prefs.theme}"]`) as HTMLInputElement).checked = true;
  field<HTMLSelectElement>('duration').value = String(prefs.duration);
  const a = prefs.chrono?.answers;
  field<HTMLInputElement>('freeOnset').value = toHHMM(a?.freeOnset);
  field<HTMLInputElement>('freeWake').value = toHHMM(a?.freeWake);
  field<HTMLInputElement>('workOnset').value = toHHMM(a?.workOnset);
  field<HTMLInputElement>('workWake').value = toHHMM(a?.workWake);
  field<HTMLInputElement>('workDays').value = String(a?.workDays ?? 5);
  field<HTMLInputElement>('notify').checked = prefs.notify;
  renderChronoStatus();
  sheet.showModal();
}
$('settings-btn').addEventListener('click', openSettings);
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-open-settings]')) openSettings();
});

form.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.name === 'theme') {
    prefs.theme = t.value as Prefs['theme'];
    applyTheme();
  } else if (t.name === 'duration') {
    prefs.duration = +t.value;
  } else if (t.name === 'notify') {
    void toggleNotify(t.checked);
    return;
  } else return;
  savePrefs();
  lastCards = 0;
  tick();
});

function renderChronoStatus() {
  const c = prefs.chrono;
  $('chrono-status').textContent = c
    ? `Punto medio de tu sueño en días libres (corregido): ${clock(c.msfscSolar)} en hora solar. La referencia de la población es las 04:00.`
    : 'Sin cronotipo guardado: se supone un cronotipo intermedio.';
}

$('chrono-save').addEventListener('click', () => {
  const freeOnset = toMin(field<HTMLInputElement>('freeOnset').value);
  const freeWake = toMin(field<HTMLInputElement>('freeWake').value);
  if (freeOnset == null || freeWake == null || !fix) {
    $('chrono-status').textContent = fix ? 'Indica al menos a qué hora te duermes y te despiertas los días libres.' : 'Hace falta la ubicación para pasar tus horas a hora solar.';
    return;
  }
  const workOnset = toMin(field<HTMLInputElement>('workOnset').value) ?? undefined;
  const workWake = toMin(field<HTMLInputElement>('workWake').value) ?? undefined;
  const workDays = Math.max(0, Math.min(7, +field<HTMLInputElement>('workDays').value || 5));
  const answers: ChronotypeAnswers = { freeOnset, freeWake, workOnset, workWake, workDays };
  // Las respuestas están en hora legal: se guardan en hora solar con el desfase actual.
  const s = compute(Date.now());
  prefs.chrono = { answers, msfscSolar: mod(msfsc(answers) - s.diff) };
  savePrefs();
  renderChronoStatus();
  lastCards = 0;
  tick();
});
$('chrono-clear').addEventListener('click', () => {
  prefs.chrono = null;
  savePrefs();
  renderChronoStatus();
  lastCards = 0;
  tick();
});

// ---------- Avisos ----------

const timers: number[] = [];
let scheduledKey = '';

async function toggleNotify(on: boolean) {
  if (on) {
    if (!('Notification' in window)) {
      $('notify-status').textContent = 'Este navegador no admite notificaciones. En iPhone, añade ChronoBio a la pantalla de inicio y ábrelo desde allí.';
      field<HTMLInputElement>('notify').checked = false;
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      $('notify-status').textContent = 'Permiso de notificaciones denegado.';
      field<HTMLInputElement>('notify').checked = false;
      on = false;
    }
  }
  prefs.notify = on;
  savePrefs();
  scheduledKey = '';
  lastCards = 0;
  tick();
}

async function notify(title: string, body: string, tag: string) {
  const opts: NotificationOptions = { body, tag, icon: './icons/icon-192.png', badge: './icons/icon-192.png' };
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) await reg.showNotification(title, opts);
  else new Notification(title, opts);
}

function scheduleNotifications(s: State) {
  if (!prefs.notify || !('Notification' in window) || Notification.permission !== 'granted') {
    timers.splice(0).forEach(clearTimeout);
    return;
  }
  const at = (solarMin: number) => {
    let ms = s.t0 + solarMin * MIN;
    while (ms <= s.now) ms += 1440 * MIN;
    return ms;
  };
  const events = [
    { ms: at(s.sleep.start), title: 'Hora de dormir', body: `Según tu ventana orientativa (${clock(s.sleep.start)} solar).`, tag: 'dormir' },
    { ms: at(s.sleep.end), title: 'Hora de despertar', body: `Busca luz natural pronto: el orto es a las ${clock(eventTimes(s.sky, 'sunrise').start + s.diff)}.`, tag: 'despertar' },
  ];
  const key = events.map((e) => Math.round(e.ms / MIN)).join();
  if (key === scheduledKey) return;
  scheduledKey = key;
  timers.splice(0).forEach(clearTimeout);
  for (const e of events) {
    const wait = e.ms - s.now;
    if (wait < 2 ** 31) timers.push(window.setTimeout(() => void notify(e.title, e.body, e.tag).then(() => (scheduledKey = '')), wait));
  }
}

$('notify-test').addEventListener('click', async () => {
  if (!('Notification' in window)) {
    $('notify-status').textContent = 'Este navegador no admite notificaciones.';
    return;
  }
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return;
  await notify('ChronoBio', 'Así se verán los avisos de dormir y despertar.', 'prueba');
});

// ---------- PWA ----------

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
