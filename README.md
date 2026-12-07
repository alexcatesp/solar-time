# Hora solar

Web publicada: <https://alexcatesp.github.io/solar-time/>

Explorador interactivo e informe técnico sobre la **hora solar frente a la hora legal**. ¿Qué pasaría si las 12:00 fueran el instante en que el Sol cruza el meridiano local? ¿Qué aporta realmente el cambio de hora estacional?

## Qué incluye

- **Explorador** (`index.html`)
  - Globo terráqueo (proyección ortográfica, giro y zoom con ratón, táctil o teclado) con el desfase entre el mediodía solar y las 12:00 de reloj, la noche y los crepúsculos, el meridiano de las 12:00 solares y la hora solar media de cada meridiano.
  - Puntos A y B: para cada uno, hora legal, hora solar media y aparente y adelanto del reloj sobre el Sol en el instante elegido (en vivo o fijado con el control «Instante»); entre ambos, diferencia de hora solar (4 min por grado), diferencia de hora legal, desajuste entre las dos y distancia ortodrómica.
  - Análisis de cualquier lugar: relojes en vivo (hora legal, solar media y solar aparente), gráfica anual de orto, mediodía y ocaso en hora de reloj (con la hora legal actual superpuesta en discontinua al elegir otro escenario), y tabla comparativa de escenarios.
  - Análisis de la población urbana mundial (11 579 ciudades de 50 000 habitantes o más): histograma por desfase y métricas anuales por escenario.
  - Estado compartible en la URL (`#d=…&s=…&lat=…&lat2=…&t=…`) y tema claro u oscuro.
- **Informe** (`informe.html`): fundamentos astronómicos, historia, ventajas e inconvenientes, evidencia económica y sanitaria sobre el cambio de hora, resultados del modelo, la propuesta del proyecto (hora solar aparente local calculada con GPS, con el mediodía a las 12:00 y los horarios sin adelantar, como recomienda la cronobiología; tabla de Madrid con lo que se gana y se pierde), metodología y referencias. Las cifras del informe se **calculan en vivo** con el mismo código que el explorador.
- **ChronoBio** (`chronobio/`): aplicación web instalable (PWA) con un reloj de momentos. La esfera de 24 h va en hora solar aparente y muestra el estado del cielo, el orto, el mediodía y el ocaso. También muestra la hora legal, de tres formas a elegir (anillo legal, dos lecturas o dos agujas), y la Luna con su salida, su puesta y su fase. Incluye una ventana de sueño orientativa según la cronobiología, ajustable con un cuestionario breve de cronotipo. Usa el GPS del dispositivo (sin ubicación no funciona), tiene tema oscuro y claro, avisos de dormir y despertar, y funciona sin conexión tras la primera visita.
- **Fundamentos** (`fundamentos.html`): base documental con fuentes verificadas sobre astronomía, cronobiología (incluida la variación estacional del reloj biológico), antecedentes históricos, tecnología (GPS, NTP, UTC) y la propuesta del proyecto, con el boceto de un «reloj de momentos» (`public/bocetos/reloj-cronobiologico.svg`). Se genera a partir de `docs/fundamentos/*.md` y de la bibliografía `docs/referencias.bib`, que es la fuente única de referencias.

## Escenarios

| Id | Escenario | Desfase del reloj respecto a UTC |
|---|---|---|
| `actual` | Hora legal actual | Reglas IANA reales, con horario de verano |
| `standard` | Hora estándar permanente | Menor desfase del año de la zona |
| `summer` | Hora de verano permanente | Mayor desfase del año de la zona |
| `natural` | Husos naturales de 15° | `60 · round(lon/15)` min |
| `mean` | Hora solar media local | `4 · lon` min |
| `apparent` | Hora solar aparente local | `4 · lon + EoT` min |

## Uso

```bash
npm install
npm run dev        # servidor de desarrollo (Vite)
npm test           # pruebas (Vitest)
npm run build      # comprobación de tipos y compilación a dist/
```

Cada `push` a `main` ejecuta las pruebas, compila y publica `dist/` en GitHub Pages (`.github/workflows/deploy.yml`).

Para regenerar el conjunto de ciudades, descarga `cities15000.zip` de GeoNames en `data-raw/geonames/`, descomprímelo y ejecuta `npm run data:cities`. El umbral de población se cambia con `MIN_POP`.

## Fuentes y créditos

- Cálculos solares: algoritmos de la NOAA (Meeus, *Astronomical Algorithms*).
- Zonas horarias: base de datos IANA del navegador (`Intl`) y [tz-lookup](https://github.com/darkskyapp/tz-lookup).
- Ciudades: [GeoNames](https://www.geonames.org) (CC BY 4.0).
- Cartografía: [Natural Earth](https://www.naturalearthdata.com) vía `world-atlas`.

Las referencias bibliográficas completas están en `docs/referencias.bib` y en la página Fundamentos.
