import { scaleLinear } from 'd3-scale';
import { interpolateLab } from 'd3-interpolate';

const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const fmtInt = (x: number) => nf0.format(x);
/** Una cifra decimal, con signo menos tipográfico (−). */
export const fmt1 = (x: number) => nf1.format(x).replace('-', '−');
export const fmtPct = (x: number) => `${nf1.format(x * 100)} %`;

/** Minutos de reloj → "HH:MM" (módulo 24 h). */
export function clock(min: number): string {
  if (!Number.isFinite(min)) return '—';
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Desfase en minutos → "+1 h 15 min", "−23 min", "0 min". */
export function signedDuration(min: number): string {
  if (!Number.isFinite(min)) return '—';
  const r = Math.round(min);
  if (r === 0) return '0 min';
  const sign = r > 0 ? '+' : '−';
  const a = Math.abs(r);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `${sign}${h ? `${h} h${m ? ' ' : ''}` : ''}${m || !h ? `${m} min` : ''}`;
}

/** Minutos de reloj → "HH:MM:SS" (módulo 24 h). */
export function clockSec(min: number): string {
  if (!Number.isFinite(min)) return '—';
  const s = ((Math.floor(min * 60) % 86_400) + 86_400) % 86_400;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Diferencia en minutos → "+1 h 12 min 30 s", "−23 min 05 s", "0 s" (con signo menos tipográfico). */
export function signedHms(min: number): string {
  if (!Number.isFinite(min)) return '—';
  const total = Math.round(min * 60);
  if (total === 0) return '0 s';
  const sign = total > 0 ? '+' : '−';
  const a = Math.abs(total);
  const h = Math.floor(a / 3600), m = Math.floor(a / 60) % 60, sec = a % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} h`);
  if (m || (h && sec)) parts.push(`${h ? String(m).padStart(2, '0') : m} min`);
  if (sec) parts.push(`${h || m ? String(sec).padStart(2, '0') : sec} s`);
  return sign + parts.join(' ');
}

export function duration(min: number): string {
  const s = signedDuration(min);
  return s.replace(/^[+−]/, '');
}

export function fmtCoord(lat: number, lon: number): string {
  const la = `${fmt1(Math.abs(lat)).replace(',', ',')}° ${lat >= 0 ? 'N' : 'S'}`;
  const lo = `${fmt1(Math.abs(lon))}° ${lon >= 0 ? 'E' : 'O'}`;
  return `${la}, ${lo}`;
}

const dateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateShort = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const fmtDate = (ms: number) => dateFmt.format(ms);
export const fmtDateShort = (ms: number) => dateShort.format(ms);

export function isDark(): boolean {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Escala divergente del desfase "mediodía solar de reloj − 12:00".
 * Azul: el Sol culmina antes de las 12:00 (reloj atrasado respecto al Sol).
 * Rojo: el Sol culmina después de las 12:00 (reloj adelantado respecto al Sol).
 * Punto medio gris neutro.
 */
export const DELTA_DOMAIN = [-180, -120, -60, -20, 0, 20, 60, 120, 180];
export function deltaScale(dark = isDark()) {
  const mid = dark ? '#4a4a4a' : '#efefef';
  return scaleLinear<string>()
    .domain(DELTA_DOMAIN)
    .range(['#0e3d7e', '#1b64be', '#519ced', '#b6d5f8', mid, '#f9c4ad', '#f18a59', '#dc3c3d', '#7f1d1d'])
    .interpolate(interpolateLab)
    .clamp(true);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}
