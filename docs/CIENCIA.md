# La ciencia y los algoritmos de Gym Tracker

Objetivo: **maximizar la hipertrofia** de un atleta avanzado que entrena con mancuernas y banco, solo con el móvil.
Todo el motor son funciones puras en `js/science/` y `js/vision/`, probadas en Node con casos de respuesta conocida (`npm test`).

## 1. Qué hacen las apps líderes y qué mejora esta

| App | Qué hace | Qué se toma y qué se mejora aquí |
|---|---|---|
| RP Hypertrophy | Ajusta las series semanales con tus sensaciones: bombeo, agujetas y carga ([ayuda de RP](https://hypertrophy.zendesk.com/hc/en-us/articles/14605661323671)) | Se usa la misma idea, pero la fatiga se separa por tejido (sistema nervioso, músculo y articulación) y se calibra con tus datos |
| Fitbod | % de recuperación por músculo ([ayuda de Fitbod](https://help.fitbod.me/hc/en-us/articles/360006269014-Muscle-Recovery)) | Aquí el daño muscular tiene una curva con pico a ~20 h, se añade fatiga neuromuscular, carga articular y detección de picos de carga |
| JuggernautAI | Autorregulación por RPE | La carga sale de un filtro de Kalman serie a serie; la cámara puede estimar el RIR por la pérdida de velocidad |
| Metric VBT | Velocidad de barra con la cámara ([Metric](https://metric.coach/articles/introducing-real-time-feedback); [validación](https://peerj.com/articles/17789)) | La figura 3D mide la mancuerna o el cuerpo, el recorrido, la colocación del móvil y en qué punto del movimiento frenas |
| Hevy y Strong | Registro rápido | El registro es igual de rápido y además sincroniza el móvil y el ordenador sin un servidor de terceros |

## 2. Hipertrofia: palancas con más evidencia
- **Proximidad al fallo.** La hipertrofia aumenta cuanto más cerca del fallo se termina la serie; la fuerza depende menos de ello ([Robinson et al. 2024](https://rke.abertay.ac.uk/en/publications/exploring-the-dose-response-relationship-between-estimated-resist/); [Refalo 2023](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9935748/)). Por defecto se trabaja a RIR 0–2.
- **Volumen.** Hay una relación dosis-respuesta con rendimientos decrecientes ([Schoenfeld 2017](https://pubmed.ncbi.nlm.nih.gov/27433992/); [Pelland et al. 2024](https://sportrxiv.org/index.php/server/preprint/view/460)). Las series de músculos secundarios cuentan como 0,5.
- **Músculo largo.** El entrenamiento con el músculo estirado y las parciales en posición alargada dan igual o más hipertrofia ([revisión de 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12869050); [Stronger by Science](https://www.strongerbyscience.com/stretch-mediated-hypertrophy/)).
- **Descanso** de más de 60–90 s: beneficio pequeño ([Singer 2024](https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full)).
- **Descarga** de 1 semana: no resta hipertrofia ([Coleman 2024](https://peerj.com/articles/16777)).
- **Pérdida de velocidad.** Con umbrales mayores de ~25 % hay algo más de hipertrofia ([revisión VL 2023](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9807551/)).

## 3. Fuerza y carga (`js/algo.js`)
1. Se calcula el 1RM estimado de cada serie con la tabla RIR/RPE de Tuchscherer: %1RM = f(reps + RIR).
2. Un filtro de Kalman, con nivel y tendencia amortiguada, procesa las sesiones. El ruido de medida crece con las reps y con el RIR.
3. Ajuste serie a serie: actualización bayesiana con 2 % de fatiga por serie y un umbral de medio escalón para no cambiar de mancuerna a cada serie.

## 4. Fatiga por tejido (`js/science/fatigue.js`)
Para cada serie, con I = %1RM implícito y E = e^(−0,4·RIR):

- **Sistema nervioso:** `snc · (I/0,75)² · (0,35 + 0,65E)`. Decae como e^(−t/26 h) ([Morán-Navarro 2017](https://pubmed.ncbi.nlm.nih.gov/28965198/); [Pareja-Blanco 2020](https://pubmed.ncbi.nlm.nih.gov/30036284/)).
- **Músculo** (por grupo, reparto 1 / 0,5): `daño · √(reps/10) · (0,3 + 0,7E) · novedad`. La novedad es 1 + 0,6·e^(−n/2), donde n es el número de veces que hiciste el ejercicio en las últimas 6 semanas (efecto de la serie repetida).
  Su núcleo temporal es `0,6·e^(−t/6h) + (t/20h)·e^(1 − t/20h)`: fatiga aguda más un daño con pico a ~20 h que se resuelve a las 72–96 h.
- **Articulación:** `coef_j · (I/0,75)^1,5 · √(reps/8)`. Decae como e^(−t/40 h); la síntesis de colágeno sigue elevada unas 72 h ([Miller 2005](https://pmc.ncbi.nlm.nih.gov/articles/PMC1474228)).
  Además se compara la carga aguda (7 días) con la crónica (28 días): un pico ≥ 1,5× indica riesgo.

Cada ejercicio tiene un perfil en `profiles.js` con su demanda neural, su susceptibilidad al daño (sesgo de estiramiento), el estrés de cada una de las 7 articulaciones y su curva de exigencia.

**Ajustes en la siguiente sesión:**

| Condición | Ajuste |
|---|---|
| Músculo ≥ 60 % | −1 serie |
| Músculo ≥ 85 % | −2 series y una variante con menos estiramiento |
| Sistema nervioso ≥ 50 % (solo compuestos) | RIR +1 y −2,5 % de carga |
| Sistema nervioso ≥ 75 % (solo compuestos) | RIR +1, −5 % de carga y −1 serie |
| Articulación ≥ 65 % o pico de carga | −10 % de carga, +3 reps y una variante más amable con esa articulación |

**Calibración:** las agujetas, las molestias y la energía (o la velocidad de la primera rep frente a tu perfil carga–velocidad) ajustan una ganancia individual por compartimento. El paso es multiplicativo y la ganancia se limita a 0,5–2.

## 5. Predictor de mesetas (`js/science/plateau.js`)
- **A. Tendencia.** Regresión cuadrática ponderada sobre ln(1RM semanal del Kalman) en 6 semanas, con un prior suave en la curvatura. La pendiente es tu ritmo. La meseta es la semana en que la pendiente cae de 0,1 %/sem.
  La incertidumbre se propaga por Monte Carlo y da la probabilidad de estancarte en 1, 2, 3 y 4 semanas.
- **B. Fitness–fatiga** ([Banister en entrenamiento de fuerza](https://link.springer.com/article/10.1007/s12283-020-00337-8)). p = p0 + k1·F − k2·G, con τ1 = 35 d y τ2 = 8 d. El impulso es la dosis muscular diaria. Con τ fijos el ajuste es lineal (con regularización ridge y k ≥ 0).
  Se simulan 28 días: seguir igual frente a descargar ya.
- **C. Señales.**
  - El volumen sube sin que suba la fuerza.
  - El RIR baja cada vez más.
  - La intensidad relativa es más alta para el mismo 1RM.
  - La fatiga neuromuscular de la semana es alta.
  - Pasan 3 semanas sin récord.
- **Decisión.** La descarga se programa si la pide el ejercicio objetivo o la mitad de los principales. Se guarda en los datos sincronizados y se puede cancelar o adelantar.

## 6. Visión artificial (`js/vision/`)
- **Pose.** MediaPipe Pose Landmarker 1.2.3, modelo «full», funciona en el móvil ([documentación](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js)). Da 33 puntos 3D en metros centrados en la cadera. La imagen **se ve solo en tu pantalla** (con la figura encima, o solo la figura) y **no se guarda ni se envía**.
- **Vertical real.** Se usa la gravedad del acelerómetro (DeviceMotion), que no tiene bloqueo de cardán con el móvil en vertical. La regla de nivel indica la inclinación y el giro.
- **Escala.** Se estima la estatura con el muslo y la pierna (≈ 49 % de la estatura, Drillis y Contini) y se compara con tu altura.
- **Medida híbrida imagen + 3D (`measure.js`).** Los puntos de la imagen son mucho más precisos en el plano de la cámara que la profundidad 3D estimada. Con cámara lejana (proyección débil) cada segmento mide lo mismo en 3D que en la imagen salvo un factor: la mediana de esos cocientes da los metros por unidad de imagen, corregidos por tu altura y por la profundidad del lado medido. La altura del punto seguido se mide en el sistema fijo de la cámara y se fusiona con la 3D con pesos inversos a su ruido, que se mide mientras estás quieto antes de la serie (MAD de la segunda diferencia). En las pruebas con ruido realista la imagen sale unas 3 veces menos ruidosa (≈ 3 mm frente a ≈ 9 mm).
- **Huesos rígidos.** La longitud de cada hueso se calibra (mediana) y en cada fotograma se respeta corrigiendo solo la profundidad del extremo: los ángulos articulares dejan de temblar.
- **Tiempo de captura.** Cada fotograma usa su instante de captura (`requestVideoFrameCallback`), no el momento en que se procesa: la velocidad depende directamente de ello.
- **Repeticiones (`reps.js`).** En vivo, filtro de Kalman de aceleración constante (posición, velocidad y aceleración, paso de tiempo variable) y picos con histéresis; el primer movimiento exige superar 4 veces el ruido medido. Al cerrar cada repetición, suavizado RTS (Rauch–Tung–Striebel) de todos sus fotogramas, que es el estimador óptimo con esos datos. De ahí salen el recorrido, la velocidad media concéntrica (MCV), la velocidad media propulsiva (MPV, hasta que la deceleración supera a la gravedad), el pico, los tiempos, el perfil de velocidad por posición (20 tramos, con un segundo suavizado más fino para no borrar la zona de frenada) y la incertidumbre de la medida. Con ruido de 1 cm a 30 fps el error medio de la MCV baja del ≈ 10 % (filtro anterior) al ≈ 4 %; con el ruido de la imagen, ≈ 2 %.
- **Técnica (`technique.js`).** Por repetición, con rangos robustos (percentiles 10–90): balanceo del tronco, impulso de piernas, asimetría izquierda/derecha (recorrido, altura final y retraso al cruzar la mitad del recorrido), recorrido parcial, bajada rápida (< 0,8 s), rebote abajo y rodillas hacia dentro en vista frontal. Un fallo de gravedad alta sustituye al consejo de velocidad si este no pide parar.
- **Colocación.** Se recomienda por patrón: vista lateral o frontal, móvil vertical u horizontal, altura y distancia. En vivo se comprueban el nivel, el encuadre (con el cuerpo visible entero), la vista detectada, que el móvil esté quieto y la luz (brillo medio de una miniatura de 32 × 18; la imagen no se guarda). Si el móvil no llega a ~14 fps con el modelo preciso, pasa solo al rápido durante la colocación. La colocación se guarda con cada serie.
- **Detección del ejercicio (`classify.js`).** Rasgos biomecánicos (inclinación del tronco, qué articulación se mueve, muñecas sobre la cabeza, zancada, simetría) puntuados con reglas suaves y combinados como un clasificador bayesiano: probabilidad previa por tu rutina de hoy × reglas × parecido con tus propias series confirmadas (vecinos más cercanos sobre un vector de 15 rasgos; hasta 24 ejemplos por patrón, sincronizados). Un votante temporal solo da resultado cuando es estable en ventanas sucesivas.

## 7. Autorregulación por velocidad (`js/science/vbt.js`)
- **Pérdida de velocidad.** VL = (mejor de las 3 primeras − última) / mejor.
- **RIR estimado.** Extrapolación con la pendiente de Theil–Sen hasta la velocidad mínima al fallo. Esa velocidad se personaliza con tus series a RIR 0, porque la relación velocidad–RIR es individual ([Jukic 2024](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10901726/); [PeerJ 2025](https://peerj.com/articles/19797)).
- **Precisión.** La velocidad con vídeo de móvil es válida pero menos precisa que un encoder ([apps de móvil frente a transductor](https://pmc.ncbi.nlm.nih.gov/articles/PMC11575817)). Por eso las decisiones pesan más los cambios relativos.
- **Consejos en vivo, con matices:**
  - Para si el recorrido cae un 20 %.
  - Avisa de un rebote que no es recuperación.
  - Avisa de una caída temprana, que puede deberse a la carga o al calentamiento.
  - Para por RIR o por el umbral de VL.
  - Avisa de una repetición lenta.
  - Avisa en las últimas reps.
- **Tras la serie:**
  - Sube un escalón si sobraban reps.
  - Baja un escalón si la velocidad cae antes de llegar al mínimo de reps.
  - Avisa de fatiga entre series si la primera rep es un 15 % más lenta que en la primera serie.
  - Da la disposición del día: tu velocidad con ese peso frente a tu perfil carga–velocidad.

## 8. Curvas de fuerza (`js/science/curves.js`)
- Con la velocidad por posición se calcula la aceleración, a = v·dv/dx. La fuerza relativa en cada punto es d(x)·(1 + a/g), donde d(x) es la curva de exigencia de la variante.
- La **zona de estancamiento** es el primer mínimo de velocidad tras el pico con reaceleración posterior, o un hundimiento de la aceleración antes del pico ([Martínez-Cava 2019](https://jssm.org/jssm-18-645.xml-Fulltext); [Kompf y Arandjelović 2016](https://link.springer.com/article/10.1007/s40279-016-0615-9)).
  Una rep que no completa el recorrido marca el fallo en el punto donde se paró. Sin cámara, puedes marcar a mano si fallaste abajo, en medio o arriba.
- **Interpretación.**
  - Si fallas donde la variante exige más, es lo esperable.
  - Si no, es una debilidad específica de ese ángulo.
  - Las variantes propuestas cargan justo esa zona: pausas, 1¼, parciales alargadas y variantes de la biblioteca.

## 9. Sincronización (`js/sync.js`)
- El repositorio privado `gym-tracker-data` guarda fragmentos JSON: kv, cuerpo, diario y sesiones por mes.
- La fusión es registro a registro: gana la versión más reciente, y los borrados viajan como lápidas.
- Si dos dispositivos suben a la vez, GitHub rechaza una subida (sha distinto); el dispositivo vuelve a bajar, fusiona y reintenta.
- Para vincular otro dispositivo se usa un QR o un código.
- La prueba de extremo a extremo está en `tests/sync.e2e.mjs`.
- El token es de grano fino, limitado a ese repositorio con permiso Contents ([plantillas de token](https://github.blog/changelog/2025-08-26-template-urls-for-fine-grained-pats-and-updated-permissions-ui)), y se guarda solo en cada dispositivo.

## 9 bis. Punto medido: la mano, no la muñeca
En los ejercicios con mancuernas el punto medido es el centro de la mano (muñeca, índice y meñique), que es donde está la carga. En un curl la mano describe un arco ~20 % mayor que la muñeca, así que medir la muñeca subestimaría la velocidad de la mancuerna. Si los dedos no se ven (visibilidad < 0,5) o el modelo los sitúa imposiblemente lejos de la muñeca, se usa la muñeca.

## 10. Fases en tiempo real, cinética y RPE (`js/vision/phases.js`, `js/science/kinetics.js`)
**Dirección de las fases.** Con pesos libres la resistencia es la gravedad. Por eso, en todos los patrones de la app:
- la fase concéntrica del músculo principal es la que sube la carga, es decir, aumenta su energía potencial;
- el punto más bajo de la trayectoria de la carga coincide con la posición alargada del músculo principal. Ejemplos: pecho en el press, bíceps con el codo extendido, glúteo y cuádriceps abajo en la sentadilla, isquios en el peso muerto rumano, gemelo en el estiramiento.

Excepción: en el curl femoral tumbado la carga solo sube hasta ~90° de flexión; más allá la gravedad deja de oponerse. Las pruebas comprueban esta relación con la cinemática de cada patrón.

**Estados en vivo:** bajando (azul), estiramiento (blanco), subiendo (rojo) y arriba (gris). Cómo se detectan:
- Hay dos umbrales de velocidad (entrar con el alto, salir con el bajo) y 60 ms de histéresis.
- El inicio de cada fase se fecha hacia atrás hasta donde la velocidad dejó de ser ~0, para medir la fase completa.
- La figura se dibuja a la frecuencia de la pantalla y se adelanta con la velocidad de los dos últimos fotogramas, hasta 50 ms, para compensar el retraso del modelo.

**Regulación:**
- **Tempo:** repeticiones de 0,5 a 8 s producen una hipertrofia parecida (Schoenfeld et al. 2015). El objetivo práctico es una bajada de ~2 s, con aviso si dura menos de 1 s, porque se pierde control y empeora la medida.
- **Intención:** la concéntrica se hace con intención máxima (González-Badillo et al. 2014).
- **Profundidad:** se marca al llegar al ≥ 92 % de tu mejor recorrido de la serie y se avisa si te quedas por debajo del 80 %. Fundamento: el recorrido completo y el trabajo en posición alargada dan igual o más hipertrofia (Pedrosa 2022; Maeo 2021, 2023; Wolf 2023).

**Fuerza y potencia.**
- Se calculan con la segunda ley de Newton en vertical: F = m·(g + a) y P = F·v, sobre la trayectoria suavizada. Es el método de los sistemas de velocidad (Sánchez-Medina et al. 2010; Samozino et al. 2008; García-Ramos 2018).
- **Masa del sistema** = carga + masa equivalente de los segmentos que se mueven con el punto medido. Usa las tablas de Winter (2009): masa de cada segmento y posición de su centro de masas. Cada segmento cuenta según cuánto sube su centro respecto al punto medido; así se conserva la energía potencial.
  - Ejemplo: en la sentadilla se mueve el 79 % del peso corporal. Cabeza, tronco y brazos suben enteros, y los muslos un 56,7 %.
- **Datos por repetición:** velocidad media y propulsiva (hasta que la deceleración supera a g), fuerza media, propulsiva y pico, y potencia media, propulsiva y pico.
- **Límites de cada fase:** donde la velocidad deja de distinguirse de 0. Se usan 2,5 desviaciones típicas del propio filtro, con un mínimo del 2 % del pico.
- **Extremos lentos:** se extrapolan con la aceleración en el punto de corte (τ ≈ 1,5·v/a). El impulso y el trabajo de esos tramos se cierran con la física: impulso m·g·τ ± m·v.
- **Comprobación de impulso:** entre dos reposos, la fuerza media de la fase debe ser m·g. La app lo calcula en cada repetición (`fRel`).

**Precisión en pruebas** (`tests/biomech.test.mjs`, 30 fps, ruido de 3 mm, trayectorias de mínimo jerk según Flash y Hogan 1985):

| Medida | Error medio |
|---|---|
| Duración de la excéntrica | ±0,12 s |
| Duración de la concéntrica | ±0,03 s |
| Pausa abajo | ±0,09 s |
| Fuerza media | ±0,6 % |
| Potencia media | ±3 % |
| Velocidad media | ±3 % |

Sin ruido, la fuerza pico coincide con la teórica (±4 %). Con arranques bruscos, poco fisiológicos, la velocidad media queda en ±8 %.

**RPE automático.** RPE = 10 − RIR, con la escala de RPE basada en repeticiones en reserva (Zourdos et al. 2016; Helms et al. 2016), redondeado a 0,5 y acotado entre 5 y 10.
- **Con cámara:** el RIR sale de la pérdida de velocidad y de la velocidad de fallo personal.
- **Sin cámara:** sale del RIR que anotas.

**Datos guardados.** Cada serie medida guarda, por repetición:
- velocidades (media, propulsiva y pico);
- recorrido en cm y en grados;
- tiempos de bajada, pausa y subida;
- fuerza y potencia (medias y picos);
- fallos técnicos.

Por serie guarda además la masa del sistema, el RIR y el RPE estimados, la calidad, la colocación del móvil y el ejercicio reconocido. Todo se sincroniza y se puede exportar en CSV (Perfil › Datos › Repeticiones medidas), una fila por repetición, para análisis o modelos futuros.
