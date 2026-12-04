# Gym 100

App web instalable (PWA) para entrenar con **mancuernas y banco** hacia un objetivo de **100 kg en press de banca**.

- **Hoy**: el día de rutina sugerido, la carga de cada serie calculada, series de calentamiento, registro con botones grandes (− / +) y temporizador de descanso automático con vibración.
- **Autorregulación**: ajuste de carga según cómo llegas (sueño, energía, agujetas) y serie a serie según las repeticiones y el RIR reales.
- **Plan 100 kg**: bloque de 12 semanas (acumulación, intensificación, realización y test) con descargas, cargas recalculadas cada semana y fecha estimada de llegada con su rango.
- **Progreso**: 1RM estimado por semana, récords, volumen, series por músculo y detector de estancamiento con sugerencias.
- **Cuerpo**: peso de tendencia (media exponencial de 7 días), ritmo semanal con consejo, FFMI y medidas.
- **Datos propios**: todo se guarda en el móvil (IndexedDB) y funciona sin conexión. Se puede exportar o importar una copia (.json).

Sin dependencias de compilación: HTML, CSS y JavaScript (módulos ES). Chart.js y la fuente Montserrat van incluidos en el repositorio.

## Instalar en Android
Abre la web en Chrome y toca **⋮ › Instalar aplicación**, o usa **Más › Instalar la app** dentro de la propia app.

## Desarrollo
```bash
python3 -m http.server 8000
```
Abre http://localhost:8000. Al publicar cambios, sube el número de `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.
