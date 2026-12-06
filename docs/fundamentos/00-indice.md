# Fundamentos del proyecto «Hora solar»

Esta es la base documental del proyecto. Cada documento recoge la evidencia de un ámbito con referencias verificables. Las afirmaciones discutidas o no replicadas se señalan explícitamente. La bibliografía completa en formato BibTeX está en [`../referencias.bib`](../referencias.bib).

| N.º | Documento | Pregunta que responde |
|---|---|---|
| 1 | [Fundamentos astronómicos](01-astronomia.md) | ¿Qué es exactamente la hora del meridiano local y cómo se calcula? |
| 2 | [Fundamentos cronobiológicos](02-cronobiologia.md) | ¿Por qué importa al cuerpo humano que el reloj se aleje del Sol? |
| 3 | [Antecedentes históricos](03-historia.md) | ¿Cómo y por qué abandonamos la hora solar? |
| 4 | [Tecnología: GPS, NTP y la hora calculada](04-tecnologia-gps.md) | ¿Qué ha cambiado para que la hora solar vuelva a ser viable? |
| 5 | [Propuesta: hora solar aparente con GPS](05-propuesta.md) | ¿Qué hora proponemos, cómo nos coordinaríamos y qué exige? |

## Tesis de trabajo

1. **Astronomía.** La hora solar local es una función continua y exacta de la longitud (4 min/°) y del instante. La hora aparente añade la ecuación del tiempo (−14 a +16 min).
2. **Cronobiología.** El reloj humano se sincroniza con la luz solar, sobre todo la matinal, y no con el reloj civil. Separar la hora social de la solar produce jet lag social y menos sueño. El cambio estacional tiene costes agudos medibles. Las sociedades científicas del sueño y de los ritmos biológicos recomiendan la hora estándar permanente.
3. **Historia.** Los husos horarios nacieron para resolver un problema de cálculo y coordinación del siglo XIX (ferrocarril, telégrafo). Su desplazamiento posterior respecto a la longitud, como el de España en 1940 o el de China en 1949, fue una decisión política.
4. **Tecnología.** Hoy cualquier dispositivo conoce su posición (~5 m) y la hora UTC (ns por GNSS, ms por NTP). Puede calcular la hora solar local con error menor de un segundo y convertir automáticamente entre lugares. La objeción técnica a la hora solar ha desaparecido. Queda la social: la convención compartida.
5. **Propuesta.** Hora solar aparente local como hora civil, calculada por cada dispositivo. Las citas se fijan en la hora del lugar de encuentro y los horarios conservan sus números, como recomienda la cronobiología.

## Requisitos que se derivan para la web

- Mostrar en **cualquier punto del globo** la hora solar media y aparente, la hora legal y su diferencia (§1.3, §2.8).
- Calcular **diferencias entre dos puntos**: solar (4 min · Δλ), legal (diferencia de desfases) y la «anomalía» entre ambas.
- Mostrar la **línea día/noche y los crepúsculos** a partir del punto subsolar (§1.4), y el **meridiano subsolar**, donde son exactamente las 12:00 solares.
- Distinguir **hora media y aparente** y documentar la precisión del cálculo (§4.2.1).

## Criterios de calidad de las fuentes

- Se priorizan artículos revisados por pares, normas oficiales (BOE, Directivas, resoluciones de la CGPM/BIPM) y documentos técnicos de organismos (NOAA, GPS.gov, USNO, ESA).
- Las cifras procedentes de notas de prensa se marcan como tales o se sustituyen por la fuente primaria.
- Los resultados con réplicas fallidas o críticas publicadas se señalan (p. ej. Gu et al., 2017; Fritz et al., 2020).
- Las cifras del modelo propio no se escriben a mano en el informe: se calculan en vivo con el mismo código que el explorador.
