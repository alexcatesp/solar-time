# 1. Fundamentos astronómicos de la hora solar

> **Objetivo.** Definir con precisión qué es la «hora del meridiano local», de qué depende y cómo se calcula. Es la base de todos los cálculos del proyecto (`src/astro/solar.ts`, `src/astro/sunclock.ts`).

## 1.1 El día solar y el día sidéreo

La Tierra gira sobre su eje una vez cada **día sidéreo**, unos 86 164,1 s (23 h 56 min 4 s) medidos respecto a las estrellas lejanas. Mientras gira, también avanza aproximadamente 1° al día en su órbita. Por eso tiene que girar algo más de una vuelta para que el Sol vuelva a cruzar el mismo meridiano. Ese intervalo es el **día solar**, de 24 h en promedio.

- El **meridiano local** de un punto es el semicírculo que une los polos pasando por ese punto.
- El **mediodía solar** (o *culminación*, o *tránsito*) es el instante en que el centro del Sol cruza el meridiano local. En ese momento alcanza su altura máxima y la sombra de un gnomon vertical apunta exactamente al norte (o al sur en el hemisferio austral).
- Lo que el usuario llama **«hora del meridiano local»** es una hora en la que las 12:00 coinciden con ese instante, en cada punto.

## 1.2 Hora solar aparente y hora solar media

| Escala | Definición | Propiedades |
|---|---|---|
| **Hora solar aparente local** (*LAT*, *local apparent time*) | Ángulo horario del Sol verdadero + 12 h | Es la hora de un reloj de sol. Las 12:00 son siempre el mediodía real. Los días no duran exactamente 24 h. |
| **Hora solar media local** (*LMT*, *local mean time*) | Ángulo horario de un «Sol medio» ficticio que recorre el ecuador celeste a velocidad uniforme + 12 h | Días de 24 h exactas. El Sol verdadero culmina a las 12:00 ± la ecuación del tiempo. |

La diferencia entre las dos es la **ecuación del tiempo (EoT)**:

```
EoT = hora solar aparente − hora solar media
```

Esta convención de signo, la usual en la literatura anglosajona y la del NOAA, hace la EoT positiva cuando el reloj de sol va adelantado.

### 1.2.1 Origen físico de la ecuación del tiempo

La EoT es la suma de dos efectos aproximadamente sinusoidales (Hughes, Yallop y Hohenkerk, 1989; Meeus, 1998):

1. **Excentricidad de la órbita** (e ≈ 0,0167). Por la segunda ley de Kepler, la Tierra avanza más deprisa cerca del perihelio (principios de enero) que del afelio (principios de julio). El Sol aparente se desplaza por la eclíptica a velocidad variable, con un término de periodo anual y amplitud de unos ±7,7 min.
2. **Oblicuidad de la eclíptica** (ε ≈ 23,44°). Aunque el Sol avanzara a velocidad uniforme por la eclíptica, su proyección sobre el ecuador celeste, que es lo que mide la ascensión recta y por tanto la hora, avanzaría más deprisa en los solsticios y más despacio en los equinoccios. El término resultante tiene periodo semestral y amplitud de unos ±9,9 min.

La suma produce una curva con dos máximos y dos mínimos. En el año de referencia del proyecto (2026), los extremos calculados son **−14 min 14 s el 11 de febrero** y **+16 min 30 s el 3 de noviembre**. La duración del día solar aparente oscila entre unas 24 h − 21 s y 24 h + 30 s. La EoT también explica la forma de 8 del **analema**, la figura que dibuja el Sol si se fotografía a la misma hora media todos los días del año.

### 1.2.2 Fórmula usada en el proyecto

Seguimos el algoritmo de la NOAA, derivado de Meeus (1998, cap. 25 y 28):

```
T   = (JD − 2451545,0) / 36525                       (siglos julianos desde J2000.0)
L₀  = 280,46646 + 36000,76983·T + 0,0003032·T²        (longitud media del Sol)
M   = 357,52911 + 35999,05029·T − 0,0001537·T²        (anomalía media)
e   = 0,016708634 − 0,000042037·T − 0,0000001267·T²  (excentricidad)
ε   = oblicuidad corregida por nutación (≈ 23,44°)
y   = tan²(ε/2)
EoT = 4·[ y·sin 2L₀ − 2e·sin M + 4e·y·sin M·cos 2L₀ − ½y²·sin 4L₀ − 5⁄4·e²·sin 2M ]   (min; ángulos en rad → grados)
```

La precisión es mejor que 1 minuto en orto, ocaso y tránsito para los años 1800–2100 y latitudes inferiores a ±72°. Las pruebas automáticas del proyecto lo comparan con efemérides publicadas (Londres, Madrid, Greenwich, Tromsø).

## 1.3 Longitud y hora: «tantas horas como meridianos»

La Tierra gira 360° en 24 h de tiempo solar medio, es decir, **15° por hora o 4 minutos por grado**. Para un punto de longitud λ (positiva al este):

```
Hora solar media local     = UTC + 4 min · λ
Hora solar aparente local  = UTC + 4 min · λ + EoT
Mediodía solar (en UTC)    = 12:00 − 4 min · λ − EoT
Hora legal del mediodía    = Mediodía solar (UTC) + desfase legal de la zona
```

Consecuencias:

- **La hora solar es una función continua de la longitud.** No hay un número finito de horas locales: cada meridiano tiene la suya.
- **No depende de la latitud.** Todos los puntos de un mismo meridiano comparten hora solar, desde el polo norte hasta el polo sur. La latitud solo determina la duración del día y la altura del Sol.
- **Escala en distancia.** Un grado de longitud mide 111,32 km · cos φ. A 40° N (Madrid) son unos 85,3 km, así que **1 km hacia el este adelanta la hora solar unos 2,8 s**. En el ecuador son 2,2 s/km, y la cifra crece hacia los polos.
- **Diferencia entre dos puntos A y B**: `Δt_solar = 4 min · (λ_B − λ_A)`, llevada al intervalo (−12 h, +12 h]. Es exactamente la misma para la hora media y para la aparente, porque la EoT es igual para todo el planeta en un mismo instante.

### 1.3.1 La hora legal como aproximación escalonada

Los husos horarios teóricos son franjas de 15° centradas en múltiplos de 15° de longitud. Dentro de un huso ideal, la hora legal se separa de la solar media como mucho ±30 min. En la práctica, los husos siguen fronteras políticas y muchos están desplazados. España peninsular, a unos 4° O de media, usa UTC+1, el huso centrado en 15° E. Con el horario de verano el desfase crece una hora más. El explorador cuantifica estos desfases para cualquier punto del globo.

## 1.4 Duración del día, orto y ocaso

El orto y el ocaso se definen cuando el centro del Sol está a **h₀ = −0,833°** de altura: 34′ de refracción atmosférica media en el horizonte más 16′ de semidiámetro solar. El ángulo horario del orto u ocaso es:

```
cos H₀ = (sin h₀ − sin φ · sin δ) / (cos φ · cos δ)
orto  = mediodía − 4 min · H₀
ocaso = mediodía + 4 min · H₀
```

Aquí δ es la **declinación solar** (±23,44° en los solsticios). Si |cos H₀| > 1 hay día polar o noche polar.

| Crepúsculo | Altura del Sol | Uso |
|---|---|---|
| Civil | 0° a −6° | Se puede hacer vida al aire libre sin luz artificial |
| Náutico | −6° a −12° | El horizonte marino aún es visible |
| Astronómico | −12° a −18° | El cielo aún no está completamente oscuro |

El globo del explorador sombrea la noche con estos tres niveles, a partir de la **posición subsolar**: el punto donde el Sol está en el cénit en un instante dado.

```
latitud subsolar  = δ
longitud subsolar = (720 − minutos UTC − EoT) / 4   [grados]
altura del Sol en (φ, λ):  sin h = sin φ · sin δ + cos φ · cos δ · cos(λ − λ_subsolar)
```

El meridiano subsolar es el lugar exacto donde **en ese instante son las 12:00 de hora solar aparente**.

## 1.5 Escalas de tiempo físicas: UT1, TAI, UTC

La hora civil moderna ya no se basa directamente en el Sol, sino en relojes atómicos:

- **UT1** (tiempo universal) es una medida de la rotación real de la Tierra. La mantiene el IERS a partir de observaciones de VLBI. Es, en esencia, la hora solar media de Greenwich. La rotación terrestre no es uniforme: tiene un frenado de marea a largo plazo y fluctuaciones irregulares.
- **TAI** (tiempo atómico internacional) se basa en el segundo del SI, definido desde 1967 por la transición hiperfina del cesio-133 (9 192 631 770 periodos).
- **UTC** (tiempo universal coordinado) avanza al ritmo del TAI, pero desde 1972 se mantenía a menos de 0,9 s de UT1 insertando **segundos intercalares**. A finales de 2026, UTC = TAI − 37 s.
- **Fin de los segundos intercalares.** La 27.ª CGPM (2022, Resolución 4) pidió ampliar la tolerancia |UT1 − UTC| antes de 2035. La **28.ª CGPM (15 de octubre de 2026, Resolución 5)** adoptó un UTC continuo, **efectivo el 20 de mayo de 2027**, con un máximo de |UT1 − UTC| de **3 600 s (1 hora)**. Eso garantiza la continuidad de UTC durante varios siglos (BIPM, 2026).

**Implicación para el proyecto.** La hora solar local se calcula estrictamente a partir de UT1. Usar UTC introduce hoy un error menor de 1 s, que es irrelevante para la vida civil. Con el UTC continuo, la diferencia UT1 − UTC crecerá lentamente, del orden de un minuto en un siglo según las proyecciones de la CCTF. Durante décadas seguirá siendo despreciable frente a las decenas de minutos que separan hoy la hora legal de la solar.

## 1.6 Resumen de magnitudes clave

| Magnitud | Valor |
|---|---|
| Velocidad angular de la hora solar | 15°/h = 4 min/° |
| Desfase máximo dentro de un huso ideal de 15° | ±30 min (± EoT) |
| Rango de la ecuación del tiempo | ≈ −14,2 a +16,5 min |
| Variación del día solar aparente | ≈ −21 s a +30 s respecto a 24 h |
| Sensibilidad espacial a 40° de latitud | ≈ 2,8 s por km este-oeste |
| Tolerancia |UT1 − UTC| desde 20-may-2027 | ≤ 3 600 s |

## Referencias

- BIPM (2022). *Resolution 4 of the 27th CGPM: On the use and future development of UTC*. https://www.bipm.org/en/cgpm-2022/resolution-4
- BIPM (2026). *Resolution 5 of the 28th CGPM (2026): continuity of UTC*. https://www.bipm.org/en/cgpm-2026/resolution-5
- Hughes, D. W., Yallop, B. D. y Hohenkerk, C. Y. (1989). The equation of time. *Monthly Notices of the Royal Astronomical Society*, 238(4), 1529–1535. doi:10.1093/mnras/238.4.1529. Da la EoT en función del tiempo universal con una precisión de unos 3 s para ±30 siglos.
- Meeus, J. (1998). *Astronomical Algorithms* (2.ª ed.). Willmann-Bell.
- NOAA Global Monitoring Laboratory. *NOAA Solar Calculator* y hoja de cálculo asociada. https://gml.noaa.gov/grad/solcalc/
