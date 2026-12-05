# CLAUDE.md — solar-time

Proyecto de investigación y divulgación con rigor técnico sobre la hora solar frente a la hora legal, de alcance mundial. Entregables: una web interactiva (explorador) y un informe técnico con cifras calculadas en vivo. Todo el texto de la interfaz y del informe está en español.

## Stack

Vite 8 + TypeScript 5.9, sin framework. d3 modular (`d3-geo`, `d3-scale`, `d3-shape`, `d3-interpolate`, `d3-color`), `topojson-client`, `world-atlas`, `tz-lookup`. Pruebas con Vitest. TypeScript 7 no se descarga del registro (403), así que la versión queda fijada en `~5.9`.

## Estructura

- `src/astro/solar.ts`: algoritmos NOAA/Meeus (EoT, declinación, mediodía, orto y ocaso, día y noche polar). Los tiempos van en minutos UTC desde las 00:00 UTC de `dayMs`; la longitud es positiva al este.
- `src/time/zones.ts`: desfase de la hora legal con `Intl` (IANA), con caché por zona y hora; `zoneRegime` da la hora estándar y la de verano como mínimo y máximo del desfase de enero y julio.
- `src/model/scenarios.ts`: los seis escenarios (`actual`, `standard`, `summer`, `natural`, `mean`, `apparent`).
- `src/model/metrics.ts`: series anuales y métricas (oscuridad en vigilia, luz durante el sueño, luz de tarde, días con orto tras levantarse, cambios de hora).
- `src/model/world.ts`: carga de ciudades, histograma por desfase y métricas mundiales ponderadas por población (muestreo semanal y cesión del hilo cada 400 ciudades).
- `src/map/`: mapa en canvas de proyección equirrectangular (la longitud es lineal, igual que la hora solar). La rejilla de zonas de 0,25° se calcula una vez en un Web Worker con tz-lookup; el color se recalcula en el hilo principal.
- `src/charts/`: gráfica anual (SVG) e histograma, con tooltip.
- `src/main.ts`: explorador (estado, URL, controles). `src/report.ts`: rellena las cifras `data-k` de `informe.html` y dibuja sus figuras.
- `src/data/cities.json`: generado con `scripts/build-cities.mjs` a partir de GeoNames (`data-raw/` está en `.gitignore`).

## Convenciones

- **Escala de color del mapa**: divergente azul ↔ rojo con punto medio gris. Rojo = el Sol culmina después de las 12:00 (reloj adelantado).
- **Colores de las líneas**: orto en naranja, mediodía en azul y ocaso en aguamarina. Son las tres primeras ranuras de la paleta, validadas para daltonismo (todos los pares). No usar violeta junto al azul: falla la validación.
- **Cifras del informe**: toda cifra derivada del modelo debe ser un `<span class="live" data-k="…">` que rellene `report.ts`, nunca un número escrito a mano. Los datos bibliográficos sí son texto fijo, verificado con fuentes.
- **Hallazgo del modelo que el texto debe respetar**: con un horario fijo de 07:00 a 23:00, la hora de verano minimiza la oscuridad durante la vigilia y las horas solares la maximizan. La hora solar solo gana en las métricas de luz matinal y de alineamiento.
- **Signo menos tipográfico** (−) en las cifras mostradas (`fmt1`, `signedDuration`).
- **Codificación**: los archivos van en UTF-8. En Windows, Python escribe por defecto en cp1252; usar siempre `encoding='utf-8'`.

## Comandos

`npm run dev` · `npm test` · `npm run build` · `npm run data:cities`
