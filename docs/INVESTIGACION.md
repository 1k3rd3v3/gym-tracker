# Investigación: tecnología, diseño y planificación deportiva

Diciembre de 2026. Para cada tema: qué dice la evidencia o qué hace la tecnología de referencia, y qué se ha aplicado en Gym Tracker. Las fuentes están al final de cada apartado.

## 1. Tecnología similar de vanguardia (visión y biomecánica con el móvil)

### OpenCap (Stanford)
- Calcula ángulos articulares y fuerzas musculoesqueléticas a partir de vídeo de móvil. Combina:
  - estimación de pose,
  - aprendizaje profundo para pasar a 3D,
  - simulación física con modelos musculoesqueléticos.
- En un estudio de campo con 100 personas, un clínico obtuvo la dinámica del movimiento 25 veces más rápido que en laboratorio y por menos del 1 % del coste (Uhlrich et al., *PLOS Computational Biology*, 2023).
- Su sucesor, **OpenCap Monocular**, usa un solo móvil fijo. Se ha validado frente a captura con marcadores y plataformas de fuerza en marcha, sentadilla y levantarse de una silla. Es un preprint de 2026 sin revisión por pares.
- **Para Gym Tracker:** la tendencia de la investigación va hacia un solo móvil, que es nuestro enfoque. No se puede ejecutar OpenSim en el navegador, así que aproximamos la dinámica con:
  - masas segmentarias de Winter,
  - F = m·(g + a),
  - comprobaciones físicas (impulso y trabajo).

  Un modelo musculoesquelético completo queda como trabajo futuro.

### Sports2D y Pose2Sim (código abierto)
- **Sports2D** calcula ángulos articulares y segmentarios en 2D a partir de vídeo o webcam, con RTMPose (a través de RTMLib). Tiene un modo ligero más rápido y menos preciso.
- **Pose2Sim** es la versión 3D con varias cámaras y cinemática inversa en OpenSim.
- Sus autores advierten que los ángulos solo son tan buenos como la estimación de pose (Pagnon y Kim, *JOSS*, 2024).
- **Para Gym Tracker:**
  - Mantenemos MediaPipe, que corre en el móvil sin servidor.
  - Reforzamos la medida con fusión imagen + 3D, huesos rígidos, Kalman/RTS y la mano como punto de la carga.
  - RTMPose vía ONNX Runtime Web es una alternativa a evaluar.

### Ultralytics «AI Gym»
- Cuenta repeticiones con el ángulo de tres puntos clave entre dos umbrales fijos (por defecto 145° arriba y 90° abajo).
- **Para Gym Tracker:** nuestro contador usa la posición de la carga con histéresis adaptada al recorrido, la velocidad y el ruido medido. No depende de ángulos fijos, se adapta a cada ejercicio y persona, y además da velocidad, tempo y potencia.

### RepNet (Google Research y DeepMind)
- Cuenta repeticiones de cualquier acción sin saber cuál es, con una matriz de autosimilitud temporal.
- Publicó Countix, un conjunto de datos de conteo real unas 90 veces mayor que el anterior (Dwibedi et al., *CVPR* 2020).
- **Para Gym Tracker:** la autosimilitud entre repeticiones serviría para validar el conteo y detectar repeticiones parciales. Queda como mejora futura.

### MediaPipe en un *worker*
- Google indica que `detect()` y `detectForVideo()` son síncronos y bloquean la interfaz, y recomienda ejecutarlos en un *Web Worker*.
- **Aplicado:**
  - El modelo de pose corre en un worker; los fotogramas se envían como `ImageBitmap` transferido, sin copia.
  - La figura se dibuja a 60 Hz en el hilo principal.
  - Si el navegador no lo soporta, vuelve solo al hilo principal.

### ¿Cuánto se puede fiar uno de la velocidad medida con el móvil?
- Un estudio de 2024 en *PLOS ONE* comparó tres apps (Metric VBT, Qwik VBT y My Lift) con Vicon y un transductor lineal en sentadilla, banca y peso muerto. Concluye que pueden ser tan válidas como un transductor para la velocidad media concéntrica; la mejor fue Qwik VBT.
- Otro estudio de 2024 (*PeerJ*) encontró límites de acuerdo amplios y un sesgo proporcional en Metric VBT.
- Una revisión sistemática concluye que las apps de móvil sirven para el entrenamiento y el campo, pero no para investigación de alta precisión.
- **Para Gym Tracker:**
  - La precisión de cada serie se muestra con honestidad.
  - Las decisiones usan sobre todo cambios relativos, como la pérdida de velocidad.
  - La velocidad de fallo se personaliza.
  - La medida se valida con pruebas físicas automáticas.

Fuentes:
- [OpenCap (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10586693)
- [Stanford News](https://news.stanford.edu/stories/2023/10/sophisticated-human-biomechanics-smartphone-video)
- [OpenCap Monocular (arXiv)](https://arxiv.org/abs/2603.24733)
- [Sports2D (GitHub)](https://www.github.com/davidpagnon/Sports2D)
- [Pose2Sim (PyPI)](https://pypi.org/project/pose2sim/)
- [Sports2D (JOSS)](https://www.theoj.org/joss-papers/joss.06849/10.21105.joss.06849.pdf)
- [Ultralytics: workouts monitoring](https://docs.ultralytics.com/guides/workouts-monitoring)
- [Ultralytics: referencia de AIGym](https://docs.ultralytics.com/reference/solutions/ai_gym)
- [RepNet (arXiv)](https://arxiv.org/abs/2006.15418v1)
- [RepNet (blog de Google Research)](https://research.google/blog/repnet-counting-repetitions-in-videos/)
- [MediaPipe Pose Landmarker para la web](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js)
- [Apps de VBT en móvil (PLOS ONE 2024, PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC11575817)
- [Metric VBT (PeerJ 2024)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11283170/)

## 2. Diseño y experiencia de uso

### Rozamiento al registrar
- En los gestores de entrenamiento el punto débil es registrar series, ejercicios y pesos. Los estudios de usabilidad informales de Lyfta y Fitbit piden hacer el registro más rápido.
- **Aplicado:**
  - Serie hecha de un toque, con peso, repeticiones y RIR ya rellenos.
  - Barra fija en la zona del pulgar.
  - La cámara se abre directamente tras la primera vez y la serie se cierra sola.
  - Los detalles se pliegan (divulgación progresiva).

### No interrumpir el recorrido
- El análisis de Apple Fitness+ defiende añadir fricción solo cuando aporta un beneficio demostrable.
- **Aplicado:** la única pregunta nueva, el RPE de la sesión al terminar, viene preseleccionada con la media de tus series y sirve para calcular la carga.

### Movimiento
- **Apple HIG:** minimizar animaciones con «Reducir movimiento» y apoyar la respuesta visual con hápticos.
- **Material:** aceleración y deceleración asimétricas.
- **Reglas habituales:** 100–150 ms para micro-respuestas y unos 250–380 ms para capas como hojas o modales.
- **View Transitions:** desde octubre de 2025 son *Baseline* (Safari 18, Firefox 144, Chrome/Edge 111).
- **Aplicado:**
  - transición entre pantallas;
  - entrada escalonada de tarjetas;
  - números que cuentan hacia arriba;
  - respuesta al pulsar (escala 0,96);
  - hojas con curva tipo iOS que se cierran arrastrando;
  - repetición que «salta» en la cámara;
  - serie anotada con animación;
  - todo desactivado con «Reducir movimiento».

Fuentes:
- [Lyfta, estudio de usabilidad](https://www.skillshare.com/projects/772615)
- [Fitbit, estudio de usabilidad](https://prototypr.io/news/fitbit-a-usability-case-study)
- [Apple Fitness+, análisis UX (TechCrunch)](https://techcrunch.com/2021/10/12/apple-fitness-ux-teardown-3-key-takeaways-on-how-not-to-interrupt-the-user-journey)
- [Apple HIG: Motion](https://developer.apple.com/design/human-interface-guidelines/motion.md)
- [Material: duración y curvas](https://m1.material.io/motion/duration-easing.html)
- [View Transitions como Baseline (web.dev)](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available.md.txt)
- [View Transitions en 2025 (Chrome)](https://developer.chrome.com/blog/view-transitions-in-2025)

## 3. Planificación deportiva (más allá del software)

### ¿Periodizar sirve para ganar músculo?
- Con el volumen igualado, periodizar el volumen y la intensidad no cambia la hipertrofia (efecto 0,13, no significativo). Sí da una pequeña ventaja de fuerza en 1RM (Moesgaard et al., *Sports Medicine*, 2022).
- Lineal y ondulante dan una hipertrofia parecida: d = −0,02 en 13 estudios (Grgic et al., *PeerJ*, 2017).
- **Implicación:** para hipertrofia lo que manda es el volumen, el esfuerzo y la progresión. La periodización tiene sentido para objetivos de fuerza, como el plan de 12 semanas hacia los 100 kg en banca.

### Volumen
- Más series semanales dan más hipertrofia, con relación dosis-respuesta (Schoenfeld et al., 2017).
- Un metaanálisis de 2024, aún en preprint (Pelland et al.), concluye que:
  - contar las series de músculos secundarios como fracción es lo que mejor predice la hipertrofia;
  - la fuerza muestra rendimientos decrecientes más marcados que la hipertrofia.
- **Aplicado:** las series de músculos secundarios cuentan media; el mesociclo sube o baja el volumen según responde tu fuerza.

### Frecuencia
- Con el volumen igualado no hay una diferencia apreciable (Schoenfeld et al., 2019).
- Un metaanálisis anterior (2016) favorecía dos veces por semana. Los resultados chocan, así que manda la preferencia y la logística, siempre que el volumen semanal se cumpla.

### Esfuerzo y autorregulación
- Pérdidas de velocidad altas (> 20–25 %) favorecen la hipertrofia; las bajas favorecen el salto y el sprint, y la fuerza no cambia (Hickmott et al., 2022; Jukic y Castilla, 2022).
- **Aplicado:** cortes de pérdida de velocidad del 42–50 % para hipertrofia, personalizables.

### Descargas
- Un consenso Delphi internacional (Bell et al., 2023) la define como un periodo de menor estrés de entrenamiento para reducir la fatiga fisiológica y psicológica, favorecer la recuperación y preparar lo siguiente.
- En entrevistas a entrenadores, la descarga suele durar 5–7 días y hacerse cada 4–6 semanas, con mucha variación.
- Los atletas suelen mantener los mismos ejercicios (2024).
- **Aplicado:**
  - descarga de una semana, como muy tarde a las 6 semanas, o antes si la fuerza retrocede o el predictor anticipa una meseta;
  - mitad de series y 2 repeticiones más en reserva;
  - mismos ejercicios.

### Control de la carga
- El método sRPE de Foster (RPE de la sesión × minutos) es válido y fiable en muchos deportes; una revisión de 36 estudios lo confirma (Haddad et al., 2017).
- La monotonía (media diaria ÷ desviación típica) y el strain (carga semanal × monotonía) altos se han asociado a enfermedad y peor rendimiento.
- **Aplicado:**
  - RPE de la sesión al terminar;
  - carga semanal comparada con tu habitual, con monotonía y strain, en Análisis › Recuperación y en el Plan;
  - se suma a la fatiga por tejido y al predictor de mesetas.

### Cardio y pesas
- El entrenamiento concurrente no compromete la hipertrofia ni la fuerza máxima (metaanálisis en *Sports Medicine*, 2022).
- Un metaanálisis anterior vio que podía frenar algo la fuerza del tren inferior en personas entrenadas.

### Plantilla práctica para un atleta avanzado con mancuernas
1. **Bloques de 4–6 semanas.**
   - 10–20 series duras por músculo y semana, contando media serie para los secundarios.
   - RIR 0–3, o cortes de pérdida de velocidad > 25 %.
   - Ejercicios en posición alargada.
2. **Progresión:** doble progresión o carga por serie; el volumen sube solo en los músculos que siguen progresando.
3. **Descarga:** 5–7 días al final del bloque, o antes si la fuerza cae, el predictor anticipa una meseta o la carga sRPE y la monotonía suben a la vez.
4. **Rotación de variantes:** en la descarga, sobre todo si la curva de fuerza marca una zona débil concreta.
5. **Frecuencia:** 2 o más días por músculo si te ayuda a repartir el volumen; si se cumple el volumen, la frecuencia exacta importa poco.
6. **Control:** fuerza estimada (Kalman), carga sRPE, fatiga por tejido y técnica medida con la cámara.

Fuentes:
- [Periodización y hipertrofia (PubMed)](https://pubmed.ncbi.nlm.nih.gov/35044672/)
- [Lineal frente a ondulante (Grgic 2017, PeerJ)](https://peerj.com/articles/3695)
- [Volumen (Pelland, preprint en SportRxiv)](https://sportrxiv.org/index.php/server/preprint/view/460)
- [Volumen, dosis-respuesta (Sports Medicine)](https://link.springer.com/article/10.1007/s40279-024-02006-3)
- [Frecuencia y hipertrofia (PubMed)](https://pubmed.ncbi.nlm.nih.gov/30236847/)
- [Frecuencia, metaanálisis de 2016 (PubMed)](https://pubmed.ncbi.nlm.nih.gov/27102172/)
- [Autorregulación (Hickmott 2022, PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8762534)
- [Pérdida de velocidad (Jukic y Castilla, PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9807551)
- [Consenso Delphi sobre descargas (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/)
- [sRPE (Haddad 2017, Frontiers)](https://www.frontiersin.org/articles/10.3389/fnins.2017.00612/full)
- [Entrenamiento concurrente (Sports Medicine)](https://link.springer.com/article/10.1007/s40279-021-01587-7)

## 4. Qué ha cambiado en la app por esta investigación
- El modelo de pose corre en un *worker*: la interfaz ya no se bloquea mientras analiza.
- La cámara es más simple:
  - se abre directamente (la ayuda queda en «?»);
  - en la colocación solo muestra lo que falta, con un anillo de progreso;
  - el resultado empieza con un veredicto claro y el detalle va plegado.
- Animaciones y fluidez en toda la app, siempre respetando «Reducir movimiento».
- Carga sRPE con monotonía y strain, y RPE de la sesión al terminar.
- Este informe y el resumen en Perfil › La ciencia detrás.

## 5. Próximos pasos posibles
- Probar RTMPose (ONNX Runtime Web) frente a MediaPipe con vídeos reales.
- Validar el conteo con autosimilitud entre repeticiones, al estilo de RepNet.
- Dinámica inversa sencilla para estimar los momentos en cada articulación, al estilo de OpenCap.
- Validación propia: comparar la velocidad de la app con un encoder lineal en tus ejercicios.
