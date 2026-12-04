# Gym Tracker

App web instalable (PWA) para entrenar con **mancuernas y banco** hacia un objetivo de **100 kg en press de banca**. Diseño claro con rojo y modo oscuro (automático, claro u oscuro).

- **Inicio**: próximo entreno con la carga de cada ejercicio, semana, press banca, volumen, peso y estado del mesociclo.
- **Modo entreno** a pantalla completa: un ejercicio cada vez, calentamiento calculado, registro en línea con botones grandes, superseries, descanso automático con vibración y aviso, récords al momento y resumen al guardar.
- **Motor de carga**: 1RM estimado con la tabla RIR/RPE y un **filtro de Kalman** (nivel + tendencia) por ejercicio; la carga se recalcula serie a serie según las reps y el RIR reales, y según cómo llegas ese día.
- **Mesociclos autorregulados**: series por músculo que suben o bajan cada semana según el progreso, y descargas automáticas.
- **Plan 100 kg**: bloque de 12 semanas y proyección con rendimientos decrecientes, rango de fechas y probabilidad de llegar a tiempo.
- **Editor de rutina**: buscador de ejercicios con filtros, ficha con vista previa de la carga y del volumen, modelos de progresión (Auto RIR, doble progresión, Plan 100), superseries, arrastrar para ordenar, días y plantillas.
- **Progreso**: fuerza por ejercicio con banda de error, detector de estancamiento, volumen, cuerpo (tendencia de peso, FFMI, medidas) e historial con asistencia.
- **Datos propios**: todo se guarda en el móvil (IndexedDB) y funciona sin conexión. Copia exportable e importable (.json).

Sin dependencias de compilación: HTML, CSS y JavaScript (módulos ES). Chart.js y la fuente Plus Jakarta Sans van incluidos.

## Instalar en Android
Abre la web en Chrome y toca **⋮ › Instalar aplicación**, o usa **Más › Instalar en el móvil**.

## Desarrollo
```bash
python3 -m http.server 8000
```
Abre http://localhost:8000. En local el service worker solo se activa con `?sw`. Al publicar cambios, sube `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.
