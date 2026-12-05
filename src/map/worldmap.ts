import { geoEquirectangular, geoGraticule, geoPath, type GeoProjection } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { rgb } from 'd3-color';
import { sunParams, julianDay } from '../astro/solar';
import { tzOffsetMinutes, zoneRegime } from '../time/zones';
import { naturalZoneOffset, type ScenarioId } from '../model/scenarios';
import { deltaScale, isDark } from '../ui/format';
import type { GridResult } from './tzgrid.worker';

export const LAT_MIN = -58;
export const LAT_MAX = 80;
const RES = 0.25;

export interface MapState {
  dayMs: number;
  scenario: ScenarioId;
  /** Si es true, el desfase incluye la ecuación del tiempo del día (paso real del Sol). */
  useEot: boolean;
  selected?: { lat: number; lon: number };
}

export interface HoverInfo {
  lat: number;
  lon: number;
  tz: string;
  ocean: boolean;
  x: number;
  y: number;
}

/**
 * Desfase (minutos) del mediodía solar respecto a las 12:00 de reloj, por zona y
 * longitud. Positivo = el Sol culmina después de las 12:00.
 */
export function noonShift(tz: string, lon: number, s: MapState, eot: number): number {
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

export class WorldMap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private raster = document.createElement('canvas');
  private grid?: GridResult;
  private land?: GeoJSON.FeatureCollection | GeoJSON.Feature;
  private borders?: GeoJSON.MultiLineString;
  private projection: GeoProjection = geoEquirectangular();
  private width = 0;
  private height = 0;
  private state?: MapState;
  private resizeObs: ResizeObserver;

  constructor(
    private container: HTMLElement,
    private callbacks: {
      onHover: (h: HoverInfo | null) => void;
      onClick: (h: HoverInfo) => void;
      onProgress: (p: number) => void;
    },
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'map-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute(
      'aria-label',
      'Mapa mundial del desfase entre el mediodía solar y las 12:00 de la hora legal. La tabla y el histograma de esta página ofrecen los mismos datos en forma accesible.',
    );
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.canvas.addEventListener('mousemove', (e) => this.callbacks.onHover(this.pick(e)));
    this.canvas.addEventListener('mouseleave', () => this.callbacks.onHover(null));
    this.canvas.addEventListener('click', (e) => {
      const h = this.pick(e);
      if (h && !h.ocean) this.callbacks.onClick(h);
    });
  }

  async load(): Promise<void> {
    const [topoMod] = await Promise.all([import('world-atlas/countries-50m.json')]);
    const topo = (topoMod.default ?? topoMod) as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
    this.land = feature(topo, topo.objects.land);
    this.borders = mesh(topo, topo.objects.countries, (a, b) => a !== b);
    this.grid = await new Promise<GridResult>((resolve) => {
      const worker = new Worker(new URL('./tzgrid.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        if (e.data.type === 'progress') this.callbacks.onProgress(e.data.value);
        else {
          worker.terminate();
          resolve(e.data as GridResult);
        }
      };
      worker.postMessage({ res: RES, latMin: LAT_MIN, latMax: LAT_MAX });
    });
    this.resize();
  }

  /** Zona IANA en unas coordenadas según la rejilla (undefined si aún no está lista). */
  tzAt(lat: number, lon: number): string | undefined {
    const g = this.grid;
    if (!g || lat < g.latMin || lat >= g.latMax) return undefined;
    const c = Math.min(g.w - 1, Math.max(0, Math.floor((lon + 180) / g.res)));
    const r = Math.min(g.h - 1, Math.max(0, Math.floor((g.latMax - lat) / g.res)));
    return g.names[g.grid[r * g.w + c]];
  }

  render(state: MapState): void {
    this.state = state;
    if (!this.grid) return;
    this.paintRaster(state);
    this.draw();
  }

  private resize(): void {
    const w = Math.floor(this.container.clientWidth);
    if (!w || w === this.width) return;
    const dpr = window.devicePixelRatio || 1;
    this.width = w;
    this.height = Math.round((w * (LAT_MAX - LAT_MIN)) / 360);
    this.canvas.width = w * dpr;
    this.canvas.height = this.height * dpr;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = w / (2 * Math.PI);
    this.projection = geoEquirectangular()
      .scale(k)
      .translate([w / 2, (LAT_MAX * Math.PI) / 180 * k])
      .precision(0.2);
    if (this.state) this.draw();
  }

  private paintRaster(s: MapState): void {
    const g = this.grid!;
    this.raster.width = g.w;
    this.raster.height = g.h;
    const rctx = this.raster.getContext('2d')!;
    const img = rctx.createImageData(g.w, g.h);
    const eot = sunParams(julianDay(s.dayMs + 12 * 3_600_000)).eot;
    const scale = deltaScale();
    // Precalculamos colores por (zona, columna) solo cuando haga falta: la clave
    // es el desfase redondeado al minuto, de modo que la paleta se cachea.
    const colorCache = new Map<number, [number, number, number]>();
    const colorOf = (d: number) => {
      const k = Math.round(d);
      let c = colorCache.get(k);
      if (!c) {
        const v = rgb(scale(k));
        c = [v.r, v.g, v.b];
        colorCache.set(k, c);
      }
      return c;
    };
    const offsetByTz = g.names.map((tz) => noonShift(tz, 0, s, eot));
    const lonDependent = s.scenario === 'natural' || s.scenario === 'mean' || s.scenario === 'apparent';
    for (let c = 0; c < g.w; c++) {
      const lon = -180 + (c + 0.5) * g.res;
      for (let r = 0; r < g.h; r++) {
        const i = r * g.w + c;
        const t = g.grid[i];
        const d = lonDependent ? noonShift(g.names[t], lon, s, eot) : offsetByTz[t] - 4 * lon;
        const [R, G, B] = colorOf(d);
        const p = i * 4;
        img.data[p] = R;
        img.data[p + 1] = G;
        img.data[p + 2] = B;
        img.data[p + 3] = 255;
      }
    }
    rctx.putImageData(img, 0, 0);
  }

  private draw(): void {
    if (!this.grid || !this.land) return;
    const ctx = this.ctx;
    const dark = isDark();
    const css = getComputedStyle(this.container);
    const ocean = css.getPropertyValue('--map-ocean').trim() || (dark ? '#14181c' : '#e9eef3');
    const border = dark ? 'rgba(255,255,255,0.35)' : 'rgba(25,25,25,0.35)';
    const grat = dark ? 'rgba(255,255,255,0.10)' : 'rgba(25,25,25,0.10)';
    const path = geoPath(this.projection, ctx);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, this.width, this.height);

    // Meridianos centrales de los husos teóricos (cada 15°).
    ctx.beginPath();
    path(geoGraticule().step([15, 30]).extent([[-180, LAT_MIN], [180.01, LAT_MAX]])());
    ctx.strokeStyle = grat;
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    path(this.land);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.raster, 0, 0, this.width, this.height);
    ctx.restore();

    ctx.beginPath();
    path(this.borders!);
    ctx.strokeStyle = border;
    ctx.lineWidth = 0.5;
    ctx.stroke();

    const sel = this.state?.selected;
    if (sel) {
      const p = this.projection([sel.lon, sel.lat]);
      if (p) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 5, 0, 2 * Math.PI);
        ctx.fillStyle = dark ? '#efefef' : '#191919';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = dark ? '#191919' : '#ffffff';
        ctx.stroke();
      }
    }
  }

  private pick(e: MouseEvent): HoverInfo | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const ll = this.projection.invert?.([x, y]);
    if (!ll) return null;
    const [lon, lat] = ll;
    const tz = this.tzAt(lat, lon);
    if (!tz) return null;
    return { lat, lon, tz, ocean: tz.startsWith('Etc/'), x, y };
  }

  redraw(): void {
    if (this.state) this.render(this.state);
  }
}
