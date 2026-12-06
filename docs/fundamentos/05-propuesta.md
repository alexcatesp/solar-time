# 5. Propuesta: hora solar aparente calculada con GPS

> **Tesis del proyecto.** La hora civil de cada lugar debe ser su hora solar aparente: la de un reloj de sol, con las 12:00 en el paso del Sol por el meridiano local. Cada dispositivo la calcula a partir de UTC y de su posición, de modo que para el usuario es transparente. Los horarios sociales se fijan en la hora del lugar donde ocurren y se adelantan al menos una hora respecto a los actuales.

## 5.1 Definición operativa

```
hora civil(λ, t) = UTC(t) + 4 min · λ + EoT(t)
```

- **λ**: longitud del lugar (positiva al este). La aporta el GNSS del dispositivo (≈ 5 m de error) o, para un reloj fijo, una configuración única (§1.3).
- **UTC(t)**: la aportan el GNSS (≈ 10⁻⁸ s) o NTP (≈ 10⁻³ s) (§4.2).
- **EoT(t)**: la ecuación del tiempo en el instante t, entre −14 y +16,5 min, calculada con el algoritmo NOAA/Meeus (§1.2.2).

El error total es de fracciones de segundo (§4.2.1). UTC sigue siendo la escala técnica de coordinación: redes, aviación, mercados y registros informáticos ya funcionan en UTC. La propuesta cambia la hora que se **muestra a las personas** y con la que se **fijan los horarios sociales**.

## 5.2 Por qué la aparente y no la media

| Criterio | Aparente | Media |
|---|---|---|
| Mediodía | Siempre a las 12:00 | 12:00 ± EoT (hasta 16 min) |
| Coherencia con la luz natural | Exacta: el orto y el ocaso son simétricos respecto a las 12:00 | Asimétrica según la época del año |
| Duración del día de reloj | 24 h −21 s / +30 s | 24 h exactas |
| Coste para un dispositivo con GPS | Una función más (EoT) | Ninguno |

La objeción histórica a la hora aparente era que un reloj mecánico no puede cambiar de ritmo cada día (§3.2). Un dispositivo que calcula la hora no tiene esa limitación. Las duraciones (cronómetros, salarios por hora, plazos en horas) se siguen midiendo en segundos del SI. Solo cambia la etiqueta horaria de cada instante, y en un día la diferencia es como mucho de medio minuto.

## 5.3 Convenciones de coordinación

1. **Lugar de encuentro.** Una cita se expresa en la hora solar del lugar donde ocurre. Cada dispositivo la convierte a la hora de su usuario.
2. **Establecimientos.** Comercios, colegios y servicios publican su horario en la hora de su emplazamiento.
3. **Transporte.** Salidas en la hora del origen y llegadas en la del destino, la misma regla que la aviación aplica hoy entre husos.
4. **Actos a distancia.** Videollamadas, emisiones o cierres de mercado se fijan en UTC o en la hora del emisor, y se muestran en la hora local de cada participante.
5. **Plazos jurídicos.** Se fijan en la hora del lugar de la jurisdicción o en UTC, según disponga la norma.
6. **Relojes fijos.** Un reloj de pared o público se configura una vez con su longitud y lleva la EoT en una tabla, o se sincroniza por radio o NTP.
7. **Meridiano municipal (opcional).** Si una ciudad prefiere una sola hora, puede adoptar la de un meridiano de referencia, por ejemplo el del ayuntamiento. El error máximo es de unos 2 min en un área metropolitana grande (§1.3: ≈ 2,8 s/km a 40° N).

## 5.4 Qué resuelve

- **Supresión de los cambios de hora** y de sus costes agudos (§2.6), sin tener que elegir entre una hora fija de invierno o de verano.
- **Fin de las decisiones políticas sobre el huso** (§3.4, §3.6). La hora pasa a ser un dato físico del lugar.
- **Equidad geográfica.** Hoy, dentro de un huso, el oeste vive con el reloj más adelantado respecto al Sol, con menos sueño y salarios más bajos según Giuntella y Mazzonna (2019) (§2.5). Con hora solar, la misma hora corresponde a la misma posición del Sol en todas partes.
- **Alineamiento cronobiológico.** El reloj social coincide con el solar por construcción, más allá del criterio de ±30 min de Roenneberg, Winnebeck y Klerman (2019b) (§2.7).
- **Sencillez técnica.** Sin reglas legales por zona ni actualizaciones de la base de datos IANA para la hora civil (§4.3).

## 5.5 La condición: adelantar la actividad

El reloj no cambia la luz: la cambia la **posición del Sol a la que hacemos las cosas** (§2.8). En España la hora legal va por delante del Sol entre 1 h 15 min (invierno) y 2 h 15 min (verano) en Madrid. Si se adopta la hora solar sin tocar los horarios numéricos, toda la actividad se retrasa esa cantidad respecto al Sol, con menos luz de tarde y más luz durante el sueño.

La propuesta exige **adelantar los horarios sociales al menos una hora**, medidos en el nuevo reloj. El informe (§8.4, tabla 3) calcula en vivo, para Madrid, el efecto de adelantar 1 h, 1 h 30 min o lo mismo que hoy adelanta el reloj de media.

- Con un adelanto de 1 h, la luz de tarde y la luz durante el sueño quedan en valores intermedios entre los de hoy y los de la hora solar sin ajuste. Se conservan bastantes más mañanas con luz al levantarse que hoy.
- Si se adelanta lo mismo que hoy adelanta el reloj, la exposición a la luz es casi idéntica a la actual, pero sin cambios de hora y con el mismo horario todo el año.

La elección entre esos extremos es una decisión social explícita: cuánto valoramos la luz matinal frente a la de tarde. Hoy, en cambio, esa decisión está escondida en el huso. Las estaciones pueden atenderse con **horarios de actividad estacionales** (jornada intensiva, horarios de verano de comercios y servicios) sin tocar el reloj.

## 5.6 Costes, riesgos y cómo mitigarlos

| Coste o riesgo | Mitigación |
|---|---|
| Transición de los horarios sociales (el mayor coste) | Calendario coordinado por sectores (administración, educación, comercio, medios, transporte), con un periodo de convivencia |
| Comunicación oral entre lugares (Madrid–Barcelona: 23 min) | Regla del lugar de encuentro; conversión automática; expresiones del tipo «a las 10 de Barcelona» |
| Personas sin dispositivo conectado | Relojes fijos configurados por lugar y señales horarias públicas |
| Interferencia o suplantación de GNSS (§4.5) | Posición aproximada suficiente (1 km ≈ 3 s); hora por NTP o radio |
| Marco normativo europeo | La Directiva 2000/84/CE regula el horario de verano; la hora oficial es competencia de cada Estado. Exige cambiar la norma nacional y coordinarse con la UE |
| Software y sistemas heredados | Mantener UTC como hora interna (ya es la práctica) y calcular la hora solar en la capa de presentación |

## 5.7 Transición recomendada

1. **Hora fija todo el año del huso que corresponde por longitud**: UTC+0 en la península y Baleares, UTC−1 en Canarias. Suprime los cambios y deja el desfase medio en unos 15 min.
2. **Adelanto progresivo de los horarios sociales** mientras el reloj permanece fijo.
3. **Hora solar aparente con GPS** en los dispositivos, primero como información (reloj dual, como en el explorador del proyecto) y después como hora civil.

## Referencias

- Giuntella, O. y Mazzonna, F. (2019). Sunset time and the economic effects of social jetlag: evidence from US time zone borders. *Journal of Health Economics*, 65, 210–226.
- Mills, D. L. (1991). Internet time synchronization: the Network Time Protocol. *IEEE Transactions on Communications*, 39(10), 1482–1493.
- Roenneberg, T., Winnebeck, E. C. y Klerman, E. B. (2019). Daylight saving time and artificial time zones – a battle between biological and social times. *Frontiers in Physiology*, 10, 944.
- U.S. Department of Defense (2020). *GPS Standard Positioning Service Performance Standard* (5.ª ed.).
- Directiva 2000/84/CE del Parlamento Europeo y del Consejo, de 19 de enero de 2001, relativa a las disposiciones sobre la hora de verano.
