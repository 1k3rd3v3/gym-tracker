# Gym Tracker

App web instalable (PWA) de **hipertrofia** para atletas avanzados que entrenan con **mancuernas y banco**, solo con el móvil.

- **Diseño:** cristal esmerilado redondeado y monocromo, con el rojo solo para avisos, y accesible. Se instala en Android, iPhone y ordenador, y sincroniza el móvil con el ordenador.

**[Abrir la app](https://1k3rd3v3.github.io/gym-tracker/)** · [La ciencia detrás](docs/CIENCIA.md) · [Investigación: tecnología, diseño y planificación](docs/INVESTIGACION.md)

## Qué hace
- **Hoy:** el entreno del día ya ajustado a tu fatiga, más asistencia de 30 días, volumen de 8 semanas, reps diarias, fatiga por tejido, predictor de mesetas, peso y objetivo de 100 kg en press banca.
- **Fatiga por tejido:** separa tres compartimentos que se calibran con tus sensaciones:
  - sistema nervioso,
  - daño muscular local por músculo,
  - estrés articular y tendinoso por articulación, con detección de picos de carga.

  Con ellos ajusta las series, el RIR, la carga y las variantes de las próximas sesiones.
- **Predictor de mesetas:** analiza 6 semanas de fuerza, volumen e intensidad con una tendencia con curvatura, un modelo fitness–fatiga ajustado a ti y varias señales. Predice cuándo te estancarás y programa la descarga.
- **Cámara (visión artificial):** te ves en vivo con la figura de MediaPipe Pose encima (o solo la figura, si lo prefieres); la imagen no se guarda ni sale del móvil. En 3 pasos (colócate con una guía, haz la serie, revisa el resultado):
  - mide el recorrido y la velocidad de cada repetición fusionando la imagen y el 3D, con filtro de Kalman y suavizado RTS, escala por tus segmentos y huesos rígidos,
  - en tiempo real: detecta la fase (bajando, estiramiento, subiendo, arriba) y colorea la figura, marca el tempo de la bajada y la profundidad, y avisa si bajas demasiado rápido o te quedas corto,
  - calcula fuerza y potencia de cada repetición (F = m·(g + a) con la masa de la carga y de tus segmentos según Winter) y el RPE automático (10 − RIR estimado por la velocidad),
  - guarda los datos de cada repetición (velocidades, recorrido, tempos, fuerza, potencia, fallos) y los exporta en CSV,
  - analiza la técnica de cada repetición (balanceo, impulso de piernas, asimetría, recorrido parcial, bajada rápida, rebote, rodillas hacia dentro),
  - detecta el ejercicio y aprende cómo haces tú cada uno,
  - guía la colocación del móvil con una regla de nivel y comprobaciones de encuadre, vista y luz, y registra su ángulo y posición,
  - autorregula por velocidad: te dice cuándo parar o bajar el peso, con matices.
- **Curvas de fuerza:** detecta en qué punto del movimiento fallas, ya sea con la cámara o marcándolo a mano, y te propone variantes biomecánicas para esa zona.
- **Plan:** tu semana día a día (hecho, hoy, previsto, descanso), tu bloque con qué cambia esta semana y cuándo toca descarga, tu objetivo y tu rutina; el detalle, a un toque.
- **Análisis:** cuatro secciones: progreso, recuperación (con la carga sRPE, monotonía y strain), técnica e historial.
- **Fluidez:** el modelo de pose corre en un worker (la interfaz no se bloquea), transiciones entre pantallas, entrada escalonada, hojas que se cierran arrastrando; todo respeta «Reducir movimiento».
- **Entreno:**
  - modo a pantalla completa con calentamiento, superseries y descanso,
  - carga por filtro de Kalman serie a serie,
  - mesociclos autorregulados,
  - plan de 12 semanas hacia los 100 kg,
  - editor de rutina.
- **Sincronización:** a través de un repositorio privado de GitHub que es solo tuyo. Para vincular otro dispositivo basta con escanear un QR. Funciona sin conexión.

## Estructura
```
js/science/   modelos puros: perfiles biomecánicos, fatiga, mesetas, VBT, curvas
js/vision/    geometría 3D, repeticiones, detector de ejercicio, colocación, sesión de cámara
js/sync.js    sincronización con GitHub (fusión por registro, lápidas, reintentos)
js/*.js       interfaz: hoy, entreno, análisis, perfil, cámara
vendor/       Chart.js, MediaPipe Tasks Vision 1.2.3 + modelos de pose, generador de QR
tests/        pruebas del motor, de la visión y de la sincronización
```

## Desarrollo
```bash
python3 -m http.server 8000      # abre http://localhost:8000 (el service worker solo con ?sw)
npm test                         # motor científico, visión y coherencia biomecánica/física (38 pruebas)
GT_TOKEN=$(gh auth token) node tests/sync.e2e.mjs   # sincronización real en una carpeta temporal
```
En el navegador, `await import("/tests/harness-camara.js").then((m) => m.run("squat"))` recorre la cámara completa con una figura sintética.
Al publicar cambios, sube `VERSION` en `sw.js`.
