# 4. La ventaja tecnológica actual: GPS, NTP y la hora calculada

> **Objetivo.** Explicar por qué la objeción histórica a la hora solar local (no se puede saber ni coordinar) ha dejado de ser técnica, y qué límites quedan.

## 4.1 La objeción histórica

En el siglo XIX, la hora local tenía dos problemas prácticos:

1. **Conocerla** exigía observar el Sol (meridianas, relojes de sol) o recibir señales horarias por telégrafo, y corregirla por la longitud.
2. **Convertirla** entre lugares exigía saber la longitud de cada sitio y hacer cálculos. Con horarios de tren entre decenas de ciudades, eso era inmanejable.

Los husos horarios resolvieron ambos problemas con una aproximación: todo el mundo en una franja comparte la misma hora y entre franjas hay diferencias enteras de una hora (§3.3).

## 4.2 Qué aporta el GPS (y los GNSS en general)

Los sistemas globales de navegación por satélite (GPS, Galileo, GLONASS, BeiDou) son, en esencia, **relojes atómicos en órbita**. Un receptor resuelve simultáneamente su **posición** y la **hora**.

| Magnitud | Valor de referencia | Fuente |
|---|---|---|
| Época de la escala GPS | 00:00 UTC del 6-ene-1980 | USNO; ESA Navipedia |
| Relación con UTC | La escala GPS no incorpora segundos intercalares: GPS − UTC = **18 s** desde el 1-ene-2017. El desfase se emite en el mensaje de navegación | USNO |
| Exactitud de la transferencia de tiempo (SPS, solo señal) | Del orden de **≤ 30–40 ns (95 %)** respecto a UTC(USNO), según la edición y el documento | GPS SPS Performance Standard (5.ª ed., 2020); GPS.gov |
| Exactitud de posición de un *smartphone* a cielo abierto | Del orden de **~5 m** (radio, típico) | GPS.gov, *GPS Accuracy* |
| Sincronización por red (NTP) | Del orden de **milisegundos** en la mayor parte de Internet | Mills (1991) |

### 4.2.1 Presupuesto de error de la hora solar calculada en un dispositivo

| Fuente de error | Magnitud | Efecto en la hora solar local |
|---|---|---|
| Hora UTC del receptor GNSS | ~ 10⁻⁸ s | Despreciable |
| Hora UTC por NTP | ~ 10⁻³ – 10⁻¹ s | Despreciable para uso civil |
| Posición este-oeste (±5 m a 40° N) | ±5,9·10⁻⁵ ° de longitud | **±0,014 s** |
| Diferencia UT1 − UTC | < 0,9 s hasta 2027; crecerá lentamente con el UTC continuo | < 1 s durante décadas |
| Algoritmo de la EoT (NOAA/Meeus) | < 1 min en orto y ocaso; segundos en la EoT | Segundos (solo para la hora aparente) |

**Conclusión.** Cualquier teléfono móvil puede calcular hoy la **hora solar media local con una precisión de fracciones de segundo** y la **hora solar aparente con error de segundos**. Le basta su posición y su reloj, con la fórmula `UTC + 4 min·λ (+ EoT)`. Con un horario de tren o una cita en hora solar del destino, el dispositivo puede convertirla a la hora del usuario. Desaparece así la carga cognitiva que justificó los husos.

## 4.3 La infraestructura de la hora legal

La hora legal que muestran los dispositivos no viene del satélite, sino de una base de datos:

- **Base de datos IANA de zonas horarias** (tz database, *zoneinfo*). La mantienen voluntarios y codifica las reglas legales de cada región desde 1970, incluidos los cambios de huso y de horario de verano. Los sistemas operativos y los navegadores la incorporan (`Intl.DateTimeFormat` en JavaScript, que usa este proyecto).
- Cada cambio legislativo exige actualizar la base de datos y distribuirla a miles de millones de dispositivos. Los cambios con poca antelación generan errores conocidos: alarmas, transportes, facturación.
- **Asignar una zona a una coordenada** exige polígonos de fronteras horarias. El proyecto usa `tz-lookup`, una aproximación compacta, y GeoNames para las ciudades.

**Comparación.** La **hora solar local no necesita base de datos legal**: es una función pura de la longitud y del instante. En complejidad informática es *más simple* que la hora legal.

## 4.4 Escenarios de implantación tecnológica

1. **Reloj dual (informativo).** El dispositivo muestra la hora legal y la hora solar local. Coste nulo y valor divulgativo. Es lo que hace el globo del explorador.
2. **Agenda en hora solar.** Los eventos locales (apertura de comercios, colegios) se publican en hora solar del lugar y cada dispositivo los convierte. Es viable técnicamente, pero exige cambios culturales y normativos.
3. **Husos naturales con hora fija.** Mantienen la convención de horas enteras, pero alineadas con la longitud. Es el paso intermedio de menor coste (ver informe, §8).

## 4.5 Límites y riesgos

- **Dependencia de GNSS.** Las señales GNSS son débiles y vulnerables a interferencias (*jamming*) y suplantación (*spoofing*). Las infraestructuras críticas (redes eléctricas, telecomunicaciones, finanzas) ya dependen del tiempo GNSS y mantienen respaldos (relojes locales, redes terrestres de distribución de tiempo). Para la hora solar civil bastaría una posición aproximada: un error de 1 km produce solo unos 3 s.
- **En interiores** no hay señal GNSS, pero la posición aproximada por red y la hora por NTP bastan.
- **Coordinación humana.** La tecnología resuelve la conversión, no la costumbre. Decir «quedamos a las 10» entre ciudades separadas 300 km este-oeste implicaría una diferencia de unos 14 min en hora solar. El problema ya no es técnico, sino de convención social.
- **Fin de los segundos intercalares (2027).** Simplifica la informática de la hora (UTC continuo) y no afecta a la hora solar civil (§1.5).

## Referencias

- BIPM (2026). *Resolution 5 of the 28th CGPM: continuity of UTC*. https://www.bipm.org/en/cgpm-2026/resolution-5
- European Space Agency. *Navipedia: Time References in GNSS*. https://gssc.esa.int/navipedia/index.php/Time_References_in_GNSS
- GPS.gov. *GPS Accuracy*. https://www.gps.gov/systems/gps/performance/accuracy/
- Mills, D. L. (1991). Internet time synchronization: the Network Time Protocol. *IEEE Transactions on Communications*, 39(10), 1482–1493.
- U.S. Department of Defense (2020). *Global Positioning System Standard Positioning Service Performance Standard* (5.ª ed.). https://www.gps.gov/technical/ps/2020-SPS-performance-standard.pdf
- U.S. Naval Observatory. *USNO GPS Time Transfer*. https://www.cnmoc.usff.navy.mil/Our-Commands/United-States-Naval-Observatory/Precise-Time-Department/Global-Positioning-System/USNO-GPS-Time-Transfer/
- IANA. *Time Zone Database*. https://www.iana.org/time-zones
