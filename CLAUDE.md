# CLAUDE.md — solar-time

Proyecto de investigación y divulgación con rigor técnico sobre la hora solar frente a la hora legal, de alcance mundial. Entregables: una web interactiva (explorador) y un informe técnico con cifras calculadas en vivo. Todo el texto de la interfaz y del informe está en español.

## Stack

Vite 8 + TypeScript 5.9, sin framework. d3 modular (`d3-geo`, `d3-scale`, `d3-shape`, `d3-interpolate`, `d3-color`), `topojson-client`, `world-atlas`, `tz-lookup`, `astronomy-engine` (Luna). Pruebas con Vitest. TypeScript 7 no se descarga del registro (403), así que la versión queda fijada en `~5.9`.

## Estructura

- `src/astro/sunclock.ts`: hora solar media y aparente en un instante, punto subsolar, altura del Sol, crepúsculos, diferencias entre dos puntos y distancia ortodrómica.
- `src/astro/solar.ts`: algoritmos NOAA/Meeus (EoT, declinación, mediodía, orto y ocaso, día y noche polar). Los tiempos van en minutos UTC desde las 00:00 UTC de `dayMs`; la longitud es positiva al este.
- `src/time/zones.ts`: desfase de la hora legal con `Intl` (IANA), con caché por zona y hora; `zoneRegime` da la hora estándar y la de verano como mínimo y máximo del desfase de enero y julio.
- `src/model/scenarios.ts`: los seis escenarios (`actual`, `standard`, `summer`, `natural`, `mean`, `apparent`).
- `src/model/metrics.ts`: series anuales y métricas (oscuridad en vigilia, luz durante el sueño, luz de tarde, días con orto tras levantarse, cambios de hora).
- `src/model/world.ts`: carga de ciudades, histograma por desfase y métricas mundiales ponderadas por población (muestreo semanal y cesión del hilo cada 400 ciudades).
- `src/map/globe.ts`: globo en canvas con proyección ortográfica de d3. La rejilla de zonas de 0,25° (−90° a 90°) se calcula una vez en un Web Worker con tz-lookup. Cada fotograma rellena dos rásteres, el océano y la tierra, con la noche ya aplicada. Para ello invierte la proyección a mano con `invertOrthographic`, que tiene una prueba contra d3. Después dibuja la costa de 110m al girar y la de 50m en reposo. Mientras se interactúa, el ráster baja a media resolución.
- `src/charts/`: gráfica anual (SVG) e histograma, con tooltip. Si el escenario no es el actual, la gráfica anual superpone en discontinua el orto, el mediodía y el ocaso con la hora legal actual (mismo color por fenómeno; el trazo distingue el escenario).
- `src/main.ts`: explorador (estado, URL, controles). El punto A es el lugar analizado (`state.place`) y el B es el de comparación (`state.placeB`). El instante del globo es la fecha elegida más la hora UTC actual (`live`) o la fijada (`tod`). `src/report.ts`: rellena las cifras `data-k` de `informe.html` y dibuja sus figuras.
- `chronobio/index.html` y `src/chronobio/`: **ChronoBio**, PWA de reloj de momentos (en `…/solar-time/chronobio/`). Necesita la ubicación por GPS y no funciona sin ella (decisión del usuario). `sky.ts` da los momentos solares en hora solar aparente (alba, aurora, mañana, mediodía, tarde, anochecer, crepúsculo, noche y los casos polares). `sleep.ts` es el modelo orientativo de sueño: ancla natural a medianoche solar + 1 h 45 min, más el 50 % del desvío del cronotipo (MSFsc del MCTQ frente a 04:00 solar) y ±10 min según la estación. Sus parámetros y fuentes están en la cabecera. `dial.ts` genera la esfera SVG con tres modos de hora legal (anillo, dos lecturas, dos agujas). `main.ts` lleva el GPS, las preferencias en `localStorage`, el tema y los avisos (temporizadores locales y `showNotification` del service worker). Los archivos de la PWA (`manifest.webmanifest`, `sw.js` e iconos) están en `public/chronobio/`.
- `src/astro/moon.ts`: salidas, puestas y fase de la Luna con `astronomy-engine`. Hay pruebas contra la luna llena y la luna nueva de los eclipses de 2026.
- `src/fundamentos.ts` y `src/docs/bibtex.ts`: página `fundamentos.html`, que renderiza con `marked` los Markdown de `docs/fundamentos/` (importados con `?raw`) y la bibliografía `docs/referencias.bib`.
- `public/bocetos/reloj-cronobiologico.svg`: boceto del «reloj de momentos» (esfera de 24 h en hora solar aparente con los momentos solares y la noche biológica), incrustado en el documento 5 de Fundamentos. Lo generó un script fuera del repositorio; los datos son de Madrid.
- `docs/fundamentos/`: base documental (astronomía, cronobiología, historia y tecnología). `docs/referencias.bib` es la fuente única de referencias.
- `src/data/cities.json`: generado con `scripts/build-cities.mjs` a partir de GeoNames (`data-raw/` está en `.gitignore`).

## Convenciones

- **Escala de color del mapa**: divergente azul ↔ rojo con punto medio gris. Rojo = el Sol culmina después de las 12:00 (reloj adelantado).
- **Colores de las líneas**: orto en naranja, mediodía en azul y ocaso en aguamarina. Son las tres primeras ranuras de la paleta, validadas para daltonismo (todos los pares). No usar violeta junto al azul: falla la validación. Tampoco hay cuarto color: con el magenta falla la validación frente a la aguamarina y el naranja. Por eso en ChronoBio el sueño y la Luna van en tonos neutros con rótulo directo.
- **Cifras del informe**: toda cifra derivada del modelo debe ser un `<span class="live" data-k="…">` que rellene `report.ts`, nunca un número escrito a mano. Los datos bibliográficos sí son texto fijo, verificado con fuentes.
- **Postura del proyecto** (decisión del usuario, 2026-12-07): lo que recomienda la cronobiología, llevado al límite con GPS. Se defiende la hora solar aparente local como hora civil, con el mediodía a las 12:00 y los horarios sin adelantar. Las citas se fijan en la hora del lugar de encuentro. Se acepta, y se dice con cifras, la pérdida de luz de tarde. Adelantar la actividad 1 h (equivale al mediodía a las 13:00) figura solo como alternativa descartada. El paso intermedio es el huso por longitud fijo todo el año. Ver `docs/fundamentos/05-propuesta.md` y el informe, §8.
- **Hallazgo del modelo que el texto debe respetar**: con un horario fijo de 07:00 a 23:00, la hora de verano minimiza la oscuridad durante la vigilia y las horas solares la maximizan. La hora solar solo gana en las métricas de luz matinal y de alineamiento. Si la vigilia se adelanta 1 h (06:00–22:00), la hora solar aparente queda en el mundo por debajo de la hora legal actual en oscuridad durante la vigilia. En Madrid no: hace falta adelantar lo mismo que hoy adelanta el reloj para igualarla. El texto no debe afirmar que la hora solar «da más luz» sin indicar el horario.
- **Fuentes**: toda afirmación de `docs/fundamentos/` lleva su referencia en `docs/referencias.bib`. Lo no contrastado con la fuente primaria se marca con `note = {verificar …}`, y la página lo muestra como pendiente. Los resultados discutidos o no replicados se señalan en el texto (Gu 2017 frente a Niu 2024; Fritz 2020).
- **Sombra nocturna del globo**: niveles por la altura del centro del Sol (−0,833°, −6°, −12° y −18°). Las opacidades están en `NIGHT_ALPHA`, que comparten el ráster y la leyenda.
- **Signo menos tipográfico** (−) en las cifras mostradas (`fmt1`, `signedDuration`, `signedHms`).
- **Codificación**: los archivos van en UTF-8. En Windows, Python escribe por defecto en cp1252; usar siempre `encoding='utf-8'`.

## Despliegue

Repositorio público `alexcatesp/solar-time`. GitHub Actions (`.github/workflows/deploy.yml`) prueba, compila y publica en Pages en cada `push` a `main`: <https://alexcatesp.github.io/solar-time/>. `base: './'` en Vite permite servir la web desde esa subruta.

## Comandos

`npm run dev` · `npm test` · `npm run build` · `npm run data:cities`
