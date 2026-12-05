/**
 * Globo terráqueo en proyección ortográfica (canvas 2D).
 *
 * Capas, de abajo arriba:
 *  1. Océano y tierra coloreados con el desfase «mediodía solar − 12:00 de reloj»
 *     (rejilla de zonas IANA de 0,25°, calculada en un Web Worker), recortados
 *     por la línea de costa de Natural Earth.
 *  2. Sombreado de noche por niveles de crepúsculo, calculado píxel a píxel a
 *     partir del punto subsolar (docs/fundamentos/01-astronomia.md §1.4).
 *  3. Retícula de 15°, fronteras, meridiano subsolar (12:00 solares aparentes),
 *     horas solares medias de cada meridiano, puntos A y B y su ortodrómica.
 *
 * La inversa de la proyección se calcula a mano (mismas fórmulas que d3-geo)
 * para poder recorrer cientos de miles de píxeles por fotograma.
 */
import { geoGraticule, geoOrthographic, geoPath, geoDistance, type GeoProjection } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { rgb } from 'd3-color';
import { meanSolarTime, subsolarPoint } from '../astro/sunclock';
import { julianDay, sunParams } from '../astro/solar';
import { tzOffsetMinutes, zoneRegime } from '../time/zones';
import { naturalZoneOffset, type ScenarioId } from '../model/scenarios';
import { clock, deltaScale, isDark } from '../ui/format';
import type { GridResult } from './tzgrid.worker';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const RES = 0.25;
const ZOOM_MIN = 1;
const ZOOM_MAX = 12;

export interface GlobePoint {
  lat: number;
  lon: number;
  label: string;
}

export interface GlobeState {
  /** Día (00:00 UTC) para el color del desfase del mediodía. */
  dayMs: number;
  /** Instante (ms) para el terminador, el punto subsolar y las horas de los meridianos. */
  instant: number;
  scenario: ScenarioId;
  /** Si es true, el desfase incluye la ecuación del tiempo del día (paso real del Sol). */
  useEot: boolean;
  night: boolean;
  a?: GlobePoint;
  b?: GlobePoint;
}

export interface GlobeHover {
  lat: number;
  lon: number;
  tz: string;
  ocean: boolean;
  x: number;
  y: number;
}

/**
 * Desfase (minutos) del mediodía solar respecto a las 12:00 de reloj, por zona y
 * longitud. Positivo = el Sol culmina después de las 12:00 (reloj adelantado).
 */
export function noonShift(
  tz: string,
  lon: number,
  s: { dayMs: number; scenario: ScenarioId; useEot: boolean },
  eot: number,
): number {
  let offset: number;
  const year = new Date(s.dayMs).getUTCFullYear();
  switch (s.scenario) {
    case 'actual':
      offset = tzOffsetMinutes(tz, s.dayMs + 12 * 3_600_000);
      break;
    case 'standard':
      offset = zoneRegime(tz, year).standard;
      break;
    case 'summer':
      offset = zoneRegime(tz, year).summer;
      break;
    case 'natural':
      offset = naturalZoneOffset(lon);
      break;
    case 'mean':
      offset = 4 * lon;
      break;
    case 'apparent':
      offset = 4 * lon + eot;
      break;
  }
  return offset - 4 * lon - (s.useEot ? eot : 0);
}

/**
 * Inversa de la proyección ortográfica de d3 con `rotate([λ0, φ0])` (γ = 0).
 * `x`, `y` normalizados al radio del globo (y hacia arriba). Devuelve null fuera del disco.
 */
export function invertOrthographic(x: number, y: number, rotate: [number, number]): [number, number] | null {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const cc = Math.sqrt(1 - r2);
  const cp = Math.cos(rotate[1] * RAD), sp = Math.sin(rotate[1] * RAD);
  const X = cc * cp + y * sp;
  const Z = y * cp - cc * sp;
  let lon = Math.atan2(x, X) * DEG - rotate[0];
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return [lon, Math.asin(Math.max(-1, Math.min(1, Z))) * DEG];
}

/** Niveles de sombra (seno de la altura solar → opacidad). */
const SIN_DAY = Math.sin(-0.833 * RAD);
const SIN_CIVIL = Math.sin(-6 * RAD);
const SIN_NAUT = Math.sin(-12 * RAD);
const SIN_ASTRO = Math.sin(-18 * RAD);
export const NIGHT_ALPHA = { civil: 0.2, nautical: 0.33, astronomical: 0.45, night: 0.55 } as const;

type Topo = Topology<{ countries: GeometryCollection; land: GeometryCollection }>;

interface Vectors {
  land: GeoJSON.FeatureCollection | GeoJSON.Feature;
  borders: GeoJSON.MultiLineString;
}

export class Globe {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private oceanLayer = document.createElement('canvas');
  private landLayer = document.createElement('canvas');
  private grid?: GridResult;
  private coarse?: Vectors;
  private fine?: Vectors;
  private projection: GeoProjection = geoOrthographic().clipAngle(90).precision(0.3);
  private width = 0;
  private height = 0;
  private rot: [number, number] = [3.7, -38];
  private zoom = 1;
  private state?: GlobeState;
  private rasterKey = '';
  private interacting = false;
  private settleT = 0;
  private anim = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private drag?: { x: number; y: number; rot: [number, number]; t: number; moved: boolean; pinch?: { d: number; zoom: number } };

  constructor(
    private container: HTMLElement,
    private callbacks: {
      onHover: (h: GlobeHover | null) => void;
      onClick: (h: GlobeHover) => void;
      onProgress: (p: number) => void;
      onView?: () => void;
    },
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'globe-canvas';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute(
      'aria-label',
      'Globo terráqueo con el desfase entre el mediodía solar y las 12:00 de la hora legal, la línea día-noche y los puntos A y B. Arrastra o usa las flechas para girarlo; rueda, pellizco o las teclas + y − para acercar; Intro fija el punto activo en el centro. El panel lateral ofrece las mismas cifras en texto.',
    );
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(container);
    this.bindEvents();
  }

  async load(): Promise<void> {
    const coarse = (await import('world-atlas/countries-110m.json')) as unknown as { default?: Topo } & Topo;
    this.coarse = toVectors(coarse.default ?? coarse);
    this.resize();
    const gridP = new Promise<GridResult>((resolve) => {
      const worker = new Worker(new URL('./tzgrid.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        if (e.data.type === 'progress') this.callbacks.onProgress(e.data.value);
        else {
          worker.terminate();
          resolve(e.data as GridResult);
        }
      };
      worker.postMessage({ res: RES, latMin: -90, latMax: 90 });
    });
    const fineP = import('world-atlas/countries-50m.json').then((m) => {
      const t = m as unknown as { default?: Topo } & Topo;
      this.fine = toVectors(t.default ?? t);
    });
    [this.grid] = await Promise.all([gridP, fineP]);
    this.rasterKey = '';
    if (this.state) this.render(this.state);
  }

  /** Zona IANA en unas coordenadas según la rejilla (undefined si aún no está lista). */
  tzAt(lat: number, lon: number): string | undefined {
    const g = this.grid;
    if (!g) return undefined;
    const c = Math.min(g.w - 1, Math.max(0, Math.floor((lon + 180) / g.res)));
    const r = Math.min(g.h - 1, Math.max(0, Math.floor((g.latMax - lat) / g.res)));
    return g.names[g.grid[r * g.w + c]];
  }

  get ready(): boolean {
    return !!this.grid;
  }

  /** Centro actual de la vista [lon, lat]. */
  get center(): [number, number] {
    return [-this.rot[0], -this.rot[1]];
  }

  render(state: GlobeState): void {
    this.state = state;
    this.draw();
  }

  redraw(): void {
    this.rasterKey = '';
    this.draw();
  }

  /** Gira el globo hasta centrar un punto (animado). */
  centerOn(lat: number, lon: number, zoom = this.zoom): void {
    cancelAnimationFrame(this.anim);
    const from = [...this.rot] as [number, number];
    const fromZ = this.zoom;
    let dl = -lon - from[0];
    dl = ((((dl + 180) % 360) + 360) % 360) - 180;
    const to: [number, number] = [from[0] + dl, Math.max(-90, Math.min(90, -lat))];
    const t0 = performance.now();
    const dur = 650;
    const step = (t: number) => {
      const u = Math.min(1, (t - t0) / dur);
      const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
      this.rot = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      this.zoom = fromZ + (zoom - fromZ) * e;
      this.interacting = u < 1;
      this.draw();
      if (u < 1) this.anim = requestAnimationFrame(step);
      else this.callbacks.onView?.();
    };
    this.anim = requestAnimationFrame(step);
  }

  zoomBy(f: number): void {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * f));
    this.interactive();
  }

  reset(): void {
    this.centerOn(38, -3.7, 1);
  }

  // ---------------------------------------------------------------- tamaño

  private resize(): void {
    const w = Math.floor(this.container.clientWidth);
    if (!w) return;
    const h = Math.round(Math.max(320, Math.min(w, 640, window.innerHeight * 0.78)));
    if (w === this.width && h === this.height) return;
    const dpr = window.devicePixelRatio || 1;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.rasterKey = '';
    this.draw();
  }

  private get radius(): number {
    return (Math.min(this.width, this.height) / 2 - 14) * this.zoom;
  }

  // ---------------------------------------------------------------- dibujo

  private draw(): void {
    if (!this.width || !this.coarse) return;
    const r = this.radius;
    this.projection.scale(r).translate([this.width / 2, this.height / 2]).rotate([this.rot[0], this.rot[1], 0]);
    const s = this.state;
    const ctx = this.ctx;
    const dark = isDark();
    const css = getComputedStyle(this.container);
    const ink = css.getPropertyValue('--text-primary').trim() || (dark ? '#efefef' : '#191919');
    const surface = css.getPropertyValue('--surface-1').trim() || (dark ? '#191919' : '#ffffff');
    const noonColor = css.getPropertyValue('--noon').trim() || '#257de0';
    const vec = this.interacting || !this.fine ? this.coarse : this.fine;
    const path = geoPath(this.projection, ctx);

    ctx.clearRect(0, 0, this.width, this.height);

    if (s && this.grid) this.paintRaster(s, dark, css);

    // Esfera base (si la rejilla aún no está lista, solo el océano).
    if (!this.grid || !s) {
      ctx.beginPath();
      path({ type: 'Sphere' });
      ctx.fillStyle = css.getPropertyValue('--map-ocean').trim() || '#e6ebf0';
      ctx.fill();
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.oceanLayer, 0, 0, this.width, this.height);
    }

    ctx.beginPath();
    path(geoGraticule().step([15, 15])());
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(25,25,25,0.10)';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    path(vec.land);
    if (this.grid && s) {
      ctx.clip();
      ctx.drawImage(this.landLayer, 0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = dark ? '#3a3a3a' : '#d6d6d6';
      ctx.fill();
    }
    ctx.restore();

    ctx.beginPath();
    path(vec.borders);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(25,25,25,0.35)';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    if (s) {
      const sub = subsolarPoint(s.instant);
      // Meridiano de las 12:00 solares aparentes (pasa por el punto subsolar).
      ctx.beginPath();
      path({ type: 'LineString', coordinates: [[sub.lon, -89.9], [sub.lon, 0], [sub.lon, 89.9]] });
      ctx.strokeStyle = noonColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Medianoche solar (meridiano opuesto), discontinua.
      ctx.beginPath();
      path({ type: 'LineString', coordinates: [[sub.lon + 180, -89.9], [sub.lon + 180, 0], [sub.lon + 180, 89.9]] });
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.45)' : 'rgba(25,25,25,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);

      this.drawMeridianClocks(s, ink, surface, sub.lon);
      this.drawSun(sub, surface);

      if (s.a && s.b) {
        ctx.beginPath();
        path({ type: 'LineString', coordinates: [[s.a.lon, s.a.lat], [s.b.lon, s.b.lat]] });
        ctx.strokeStyle = surface;
        ctx.lineWidth = 4.5;
        ctx.stroke();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (s.a) this.drawMarker(s.a, 'A', ink, surface);
      if (s.b) this.drawMarker(s.b, 'B', ink, surface);
    }

    ctx.beginPath();
    path({ type: 'Sphere' });
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.3)' : 'rgba(25,25,25,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private visible(lon: number, lat: number, margin = 0): boolean {
    return geoDistance([lon, lat], this.center) < Math.PI / 2 - margin;
  }

  private drawMarker(p: GlobePoint, letter: string, ink: string, surface: string): void {
    if (!this.visible(p.lon, p.lat)) return;
    const xy = this.projection([p.lon, p.lat]);
    if (!xy) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(xy[0], xy[1], 5.5, 0, 2 * Math.PI);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = surface;
    ctx.stroke();
    // Etiqueta: letra en una pastilla + nombre.
    ctx.font = '600 12px system-ui, sans-serif';
    const text = `${letter} · ${p.label}`;
    const tw = ctx.measureText(text).width;
    const bx = Math.min(this.width - tw - 14, xy[0] + 9);
    const by = xy[1] - 22;
    ctx.fillStyle = surface;
    ctx.globalAlpha = 0.92;
    roundRect(ctx, bx, by, tw + 10, 18, 4);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(text, bx + 5, by + 13);
  }

  private drawSun(sub: { lat: number; lon: number }, surface: string): void {
    if (!this.visible(sub.lon, sub.lat)) return;
    const xy = this.projection([sub.lon, sub.lat]);
    if (!xy) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(xy[0], xy[1]);
    ctx.strokeStyle = '#f2a600';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, 2 * Math.PI);
    ctx.fillStyle = '#f2a600';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = surface;
    ctx.stroke();
    ctx.restore();
  }

  /** Hora solar media de cada meridiano múltiplo de 15°, en una fila bajo el centro de la vista. */
  private drawMeridianClocks(s: GlobeState, ink: string, surface: string, subLon: number): void {
    const ctx = this.ctx;
    const clat = this.center[1];
    const labelLat = Math.max(-72, Math.min(72, clat - 32 / Math.sqrt(this.zoom)));
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const items: { x: number; y: number; t: string; noon: boolean }[] = [];
    for (let m = -180; m < 180; m += 15) {
      if (!this.visible(m, labelLat, 0.35)) continue;
      const xy = this.projection([m, labelLat]);
      if (!xy) continue;
      const d = Math.abs(((m - subLon + 540) % 360) - 180);
      items.push({ x: xy[0], y: xy[1], t: clock(meanSolarTime(s.instant, m)), noon: d < 7.5 });
    }
    // Evita solapes: descarta etiquetas a menos de 40 px de la anterior aceptada.
    items.sort((a, b) => a.x - b.x);
    let lastX = -Infinity;
    for (const it of items) {
      if (it.x - lastX < 40) continue;
      lastX = it.x;
      ctx.strokeStyle = surface;
      ctx.lineWidth = 3.5;
      ctx.strokeText(it.t, it.x, it.y + 4);
      ctx.fillStyle = ink;
      ctx.fillText(it.t, it.x, it.y + 4);
    }
    ctx.textAlign = 'start';
  }

  /** Rellena las capas de océano y tierra (con el sombreado nocturno ya aplicado). */
  private paintRaster(s: GlobeState, dark: boolean, css: CSSStyleDeclaration): void {
    const g = this.grid!;
    const dpr = window.devicePixelRatio || 1;
    const q = this.interacting ? Math.min(dpr, 1) * 0.5 : Math.min(dpr, 2);
    const RW = Math.ceil(this.width * q), RH = Math.ceil(this.height * q);
    const instantKey = s.night ? Math.floor(s.instant / 60_000) : 0;
    const key = [RW, RH, this.rot[0].toFixed(3), this.rot[1].toFixed(3), this.zoom.toFixed(4), s.dayMs, s.scenario, s.useEot, s.night, instantKey, dark].join('|');
    if (key === this.rasterKey) return;
    this.rasterKey = key;

    for (const c of [this.oceanLayer, this.landLayer]) {
      if (c.width !== RW || c.height !== RH) {
        c.width = RW;
        c.height = RH;
      }
    }
    const octx = this.oceanLayer.getContext('2d')!;
    const lctx = this.landLayer.getContext('2d')!;
    const oimg = octx.createImageData(RW, RH);
    const limg = lctx.createImageData(RW, RH);
    const od = oimg.data, ld = limg.data;

    // Tabla de colores del desfase, de −720 a +720 min.
    const scale = deltaScale(dark);
    const lut = new Uint8ClampedArray(1441 * 3);
    for (let i = 0; i <= 1440; i++) {
      const c = rgb(scale(i - 720));
      lut[i * 3] = c.r;
      lut[i * 3 + 1] = c.g;
      lut[i * 3 + 2] = c.b;
    }
    const oc = rgb(css.getPropertyValue('--map-ocean').trim() || (dark ? '#12171c' : '#e6ebf0'));
    const nightC = dark ? [2, 4, 10] : [12, 20, 44];
    const eot = sunParams(julianDay(s.dayMs + 12 * 3_600_000)).eot;
    const offsetByTz = g.names.map((tz) => noonShift(tz, 0, s, eot));
    const lonDependent = s.scenario === 'natural' || s.scenario === 'mean' || s.scenario === 'apparent';

    const sub = subsolarPoint(s.instant);
    const dl = this.rot[0] * RAD;
    const cp = Math.cos(this.rot[1] * RAD), sp = Math.sin(this.rot[1] * RAD);
    const sLat = sub.lat * RAD, sLon = sub.lon * RAD + dl;
    const Sx = Math.cos(sLat) * Math.cos(sLon), Sy = Math.cos(sLat) * Math.sin(sLon), Sz = Math.sin(sLat);

    const k = this.radius, tx = this.width / 2, ty = this.height / 2;
    const invRes = 1 / g.res;
    const night = s.night;
    for (let j = 0; j < RH; j++) {
      const y = (ty - (j + 0.5) / q) / k;
      if (y > 1 || y < -1) continue;
      for (let i = 0; i < RW; i++) {
        const x = ((i + 0.5) / q - tx) / k;
        const r2 = x * x + y * y;
        if (r2 > 1) continue;
        const cc = Math.sqrt(1 - r2);
        const X = cc * cp + y * sp;
        const Z = y * cp - cc * sp;
        const lat = Math.asin(Z > 1 ? 1 : Z < -1 ? -1 : Z) * DEG;
        let lon = Math.atan2(x, X) * DEG - this.rot[0];
        lon = lon - 360 * Math.floor((lon + 180) / 360);

        let a = 0;
        if (night) {
          const sinAlt = X * Sx + x * Sy + Z * Sz;
          a = sinAlt > SIN_DAY ? 0 : sinAlt > SIN_CIVIL ? NIGHT_ALPHA.civil : sinAlt > SIN_NAUT ? NIGHT_ALPHA.nautical : sinAlt > SIN_ASTRO ? NIGHT_ALPHA.astronomical : NIGHT_ALPHA.night;
        }
        const b = 1 - a;
        const p = (j * RW + i) * 4;
        od[p] = oc.r * b + nightC[0] * a;
        od[p + 1] = oc.g * b + nightC[1] * a;
        od[p + 2] = oc.b * b + nightC[2] * a;
        od[p + 3] = 255;

        let c = Math.floor((lon + 180) * invRes);
        if (c >= g.w) c = g.w - 1;
        let r = Math.floor((g.latMax - lat) * invRes);
        if (r < 0) r = 0;
        else if (r >= g.h) r = g.h - 1;
        const t = g.grid[r * g.w + c];
        const d = lonDependent ? noonShift(g.names[t], lon, s, eot) : offsetByTz[t] - 4 * lon;
        let li = Math.round(d) + 720;
        li = li < 0 ? 0 : li > 1440 ? 1440 : li;
        ld[p] = lut[li * 3] * b + nightC[0] * a;
        ld[p + 1] = lut[li * 3 + 1] * b + nightC[1] * a;
        ld[p + 2] = lut[li * 3 + 2] * b + nightC[2] * a;
        ld[p + 3] = 255;
      }
    }
    octx.putImageData(oimg, 0, 0);
    lctx.putImageData(limg, 0, 0);
  }

  // ---------------------------------------------------------------- interacción

  private interactive(): void {
    this.interacting = true;
    this.draw();
    clearTimeout(this.settleT);
    this.settleT = window.setTimeout(() => {
      this.interacting = false;
      this.draw();
      this.callbacks.onView?.();
    }, 160);
  }

  private pick(clientX: number, clientY: number): GlobeHover | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const k = this.radius;
    const ll = invertOrthographic((x - this.width / 2) / k, (this.height / 2 - y) / k, this.rot);
    if (!ll) return null;
    const [lon, lat] = ll;
    const tz = this.tzAt(lat, lon);
    if (!tz) return null;
    return { lat, lon, tz, ocean: tz.startsWith('Etc/'), x, y };
  }

  private bindEvents(): void {
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cancelAnimationFrame(this.anim);
      if (this.pointers.size === 2) {
        const [p1, p2] = [...this.pointers.values()];
        this.drag = { x: e.clientX, y: e.clientY, rot: [...this.rot] as [number, number], t: performance.now(), moved: true, pinch: { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), zoom: this.zoom } };
      } else {
        this.drag = { x: e.clientX, y: e.clientY, rot: [...this.rot] as [number, number], t: performance.now(), moved: false };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const d = this.drag;
      if (!d) {
        this.callbacks.onHover(this.pick(e.clientX, e.clientY));
        return;
      }
      if (d.pinch && this.pointers.size === 2) {
        const [p1, p2] = [...this.pointers.values()];
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, (d.pinch.zoom * dist) / d.pinch.d));
        this.interactive();
        return;
      }
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      this.callbacks.onHover(null);
      const k = this.radius;
      this.rot = [d.rot[0] + (dx / k) * DEG, Math.max(-90, Math.min(90, d.rot[1] - (dy / k) * DEG))];
      this.interactive();
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      const d = this.drag;
      if (d && !d.moved && e.type === 'pointerup') {
        const h = this.pick(e.clientX, e.clientY);
        if (h) this.callbacks.onClick(h);
      }
      if (this.pointers.size === 0) this.drag = undefined;
      else if (d?.pinch) {
        const [p] = [...this.pointers.values()];
        this.drag = { x: p.x, y: p.y, rot: [...this.rot] as [number, number], t: performance.now(), moved: true };
      }
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => {
      if (!this.drag) this.callbacks.onHover(null);
    });
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    cv.addEventListener('keydown', (e) => {
      const stepDeg = 10 / this.zoom;
      switch (e.key) {
        case 'ArrowLeft':
          this.rot = [this.rot[0] + stepDeg, this.rot[1]];
          break;
        case 'ArrowRight':
          this.rot = [this.rot[0] - stepDeg, this.rot[1]];
          break;
        case 'ArrowUp':
          this.rot = [this.rot[0], Math.max(-90, this.rot[1] - stepDeg)];
          break;
        case 'ArrowDown':
          this.rot = [this.rot[0], Math.min(90, this.rot[1] + stepDeg)];
          break;
        case '+':
        case '=':
          this.zoomBy(1.25);
          e.preventDefault();
          return;
        case '-':
          this.zoomBy(0.8);
          e.preventDefault();
          return;
        case 'Enter': {
          const [lon, lat] = this.center;
          const tz = this.tzAt(lat, lon);
          if (tz) this.callbacks.onClick({ lat, lon, tz, ocean: tz.startsWith('Etc/'), x: this.width / 2, y: this.height / 2 });
          e.preventDefault();
          return;
        }
        default:
          return;
      }
      e.preventDefault();
      this.interactive();
    });
  }
}

function toVectors(topo: Topo): Vectors {
  return {
    land: feature(topo, topo.objects.land),
    borders: mesh(topo, topo.objects.countries, (a, b) => a !== b),
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
