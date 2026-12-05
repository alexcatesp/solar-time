// Genera src/data/cities.json a partir de GeoNames cities15000 (CC BY 4.0).
// Uso: descargar https://download.geonames.org/export/dump/cities15000.zip en
// data-raw/geonames/, descomprimir y ejecutar `npm run data:cities`.
import { readFileSync, writeFileSync } from 'node:fs';

const MIN_POP = Number(process.env.MIN_POP ?? 50000);
const src = readFileSync('data-raw/geonames/cities15000.txt', 'utf8');
// Códigos que son barrios, ruinas o lugares abandonados: se excluyen para no
// contar dos veces la población ni incluir lugares sin habitantes.
const EXCLUDE = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

const tzIndex = new Map();
const rows = [];
let total = 0;
for (const line of src.split('\n')) {
  if (!line) continue;
  const f = line.split('\t');
  const code = f[7];
  const pop = Number(f[14]);
  const tz = f[17];
  if (EXCLUDE.has(code) || !tz || !(pop >= MIN_POP)) continue;
  if (!tzIndex.has(tz)) tzIndex.set(tz, tzIndex.size);
  const lat = Math.round(Number(f[4]) * 1000) / 1000;
  const lon = Math.round(Number(f[5]) * 1000) / 1000;
  rows.push([f[1], f[8], lat, lon, pop, tzIndex.get(tz)]);
  total += pop;
}
rows.sort((a, b) => b[4] - a[4]);
const out = {
  source: 'GeoNames cities15000 (https://www.geonames.org, CC BY 4.0)',
  generated: new Date().toISOString().slice(0, 10),
  minPopulation: MIN_POP,
  fields: ['name', 'country', 'lat', 'lon', 'population', 'tz'],
  timezones: [...tzIndex.keys()],
  cities: rows,
};
writeFileSync('src/data/cities.json', JSON.stringify(out));
console.log(`${rows.length} ciudades, ${tzIndex.size} zonas, población total ${(total / 1e9).toFixed(3)} mil millones`);
