# Hora solar

Explorador interactivo e informe técnico sobre la **hora solar frente a la hora legal**. ¿Qué pasaría si las 12:00 fueran el instante en que el Sol cruza el meridiano local? ¿Qué aporta realmente el cambio de hora estacional?

## Qué incluye

- **Explorador** (`index.html`)
  - Mapa mundial del desfase entre el mediodía solar y las 12:00 de reloj, para cualquier fecha y escenario.
  - Análisis de cualquier lugar: relojes en vivo (hora legal, solar media y solar aparente), gráfica anual de orto, mediodía y ocaso en hora de reloj, y tabla comparativa de escenarios.
  - Análisis de la población urbana mundial (11 579 ciudades de 50 000 habitantes o más): histograma por desfase y métricas anuales por escenario.
  - Estado compartible en la URL (`#d=…&s=…&lat=…`) y tema claro u oscuro.
- **Informe** (`informe.html`): fundamentos astronómicos, historia, ventajas e inconvenientes, evidencia económica y sanitaria sobre el cambio de hora, resultados del modelo, propuestas, metodología y referencias. Las cifras del informe se **calculan en vivo** con el mismo código que el explorador.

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

Para regenerar el conjunto de ciudades, descarga `cities15000.zip` de GeoNames en `data-raw/geonames/`, descomprímelo y ejecuta `npm run data:cities`. El umbral de población se cambia con `MIN_POP`.

## Fuentes y créditos

- Cálculos solares: algoritmos de la NOAA (Meeus, *Astronomical Algorithms*).
- Zonas horarias: base de datos IANA del navegador (`Intl`) y [tz-lookup](https://github.com/darkskyapp/tz-lookup).
- Ciudades: [GeoNames](https://www.geonames.org) (CC BY 4.0).
- Cartografía: [Natural Earth](https://www.naturalearthdata.com) vía `world-atlas`.

Las referencias bibliográficas completas están en el informe.
