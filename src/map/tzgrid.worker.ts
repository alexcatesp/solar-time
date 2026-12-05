/// <reference lib="webworker" />
/**
 * Rejilla de zonas horarias IANA: para cada celda (centro) se consulta tz-lookup.
 * Se calcula una sola vez en segundo plano; el color depende luego solo de la
 * fecha y del escenario, que se aplican en el hilo principal.
 */
import tzlookup from 'tz-lookup';

export interface GridRequest {
  res: number;
  latMin: number;
  latMax: number;
}

export interface GridResult {
  type: 'done';
  w: number;
  h: number;
  res: number;
  latMin: number;
  latMax: number;
  names: string[];
  grid: Uint16Array;
}

self.onmessage = (e: MessageEvent<GridRequest>) => {
  const { res, latMin, latMax } = e.data;
  const w = Math.round(360 / res);
  const h = Math.round((latMax - latMin) / res);
  const grid = new Uint16Array(w * h);
  const names: string[] = [];
  const index = new Map<string, number>();
  for (let r = 0; r < h; r++) {
    const lat = latMax - (r + 0.5) * res;
    for (let c = 0; c < w; c++) {
      const lon = -180 + (c + 0.5) * res;
      let tz: string;
      try {
        tz = tzlookup(lat, lon);
      } catch {
        tz = 'Etc/UTC';
      }
      let i = index.get(tz);
      if (i === undefined) {
        i = names.length;
        names.push(tz);
        index.set(tz, i);
      }
      grid[r * w + c] = i;
    }
    if (r % 40 === 0) (self as unknown as Worker).postMessage({ type: 'progress', value: r / h });
  }
  const msg: GridResult = { type: 'done', w, h, res, latMin, latMax, names, grid };
  (self as unknown as Worker).postMessage(msg, [grid.buffer]);
};
