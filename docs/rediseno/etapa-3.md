# Rediseño, etapa 3: navegación y Configuración

Implementa la etapa 3 de `docs/maquetas/rediseno/README.md` («Papel y petróleo») con la maqueta
`docs/maquetas/rediseno/03-navegacion-y-configuracion.html` como referencia. Este documento registra los
estados y transiciones de cada apartado tocado, como pide la regla de AGENTS.md. Integrarlo en AGENTS.md,
`docs/estados-interfaz.md` y el README de maquetas queda para quien consolide las etapas.

Archivos: `src/App.tsx`, `src/styles/navegacion-config.css` (nuevo), `src/components/TarjetaPref.tsx`
(nuevo), `src/components/estadoMas.ts` (nuevo), `NumberInput.tsx`, `AndroidAlerts.tsx`,
`PrayerAlertsSettings.tsx`, `PauseAlerts.tsx`, `AppearanceSettings.tsx`, `RamadanSettings.tsx`,
`WidgetSettings.tsx`, `IslamicCalendar.tsx`. En `src/App.css` solo se borraron reglas sin uso (pie global,
`.lista-opciones`, `.aviso-pausa`, `.pausa-fila`, `.offsets`, ubicación por botones, checklist y banners de
avisos de Android, `.campo-imsak`, `.ramadan-referencia`).

## Navegación

**Decisión del usuario:** 4 pestañas en el celular (Hoy, Registro, Qur’an y Más). Árabe coránico deja de
ser pestaña y vive dentro de Qur’an con el control segmentado **Leer | Aprender**; sigue teniendo acceso
directo desde la tarjeta de Hoy («Palabra del día» abre Qur’an › Aprender).

Marcos:
- **Celular** (Android y ventanas de hasta 720 px): barra inferior Hoy · Registro · Qur’an · Más.
- **Escritorio:** barra lateral Hoy, Registro, Qur’an; grupo «Práctica» (Guía del rezo, Qibla, Calendario
  islámico); Configuración abajo, con un punto dorado solo si Actualizaciones confirmó una versión nueva.

Fuente de verdad: `pila` en `App.tsx`, la raíz (pestaña o ítem de la barra) seguida de las subpantallas
abiertas desde ella. La raíz es la sección resaltada; el penúltimo elemento es el origen de «Volver».

| Acción | Transición |
|---|---|
| Tocar una pestaña o un ítem de la barra (`irA`) | `pila = [raíz]` |
| Abrir desde el contenido (`abrir`: Hoy, Más, avisos) | se apila sobre la página actual; la raíz no cambia |
| `abrir("arabe")` | Qur’an con el segmento Aprender |
| Flecha «Volver» o atrás de Android | se quita la última página |
| Guardando (`saveLock`) | navegación deshabilitada; un atrás de Android se revierte con `pushState` |
| Reinicio de la app | Hoy (la pila no se persiste) |

- Qibla abierta desde Hoy resalta Hoy y vuelve con «Volver a Hoy»; desde Más vuelve con «‹ Más»
  («‹ Configuración» en escritorio). En escritorio la Qibla del grupo «Práctica» es raíz y no tiene flecha.
- En el celular, Guía, Qibla y Calendario no son raíces: `normalizar` las presenta como subpantallas de Más
  (también si la ventana se angosta con una de ellas abierta).
- Historial: cada subpantalla del celular es una entrada con `history.state.adhaniDepth`; `histDepth` cuenta
  las entradas propias. Subir de nivel hace `pushState`, bajar hace `history.go(-n)`; `popstate` recorta la
  pila a esa profundidad. Así el atrás de Android vuelve al origen y nunca saca de la app antes de tiempo.
- Al navegar se limpian `status` y `mensajeBloque`. El borrador abierto y su mensaje se conservan.

### Qur’an: Leer | Aprender

El segmentado vive en `App.tsx`, en la barra superior: en Leer comparte la barra con el portal del lector
(colores `--lectura-*`, fila propia en el celular); en Aprender es la barra. El interior de `QuranReader` y
`ArabicLearning` no cambia. Estados: `quranModo` = leer | aprender, se conserva al volver a la pestaña.
«Abrir en el Qur’an» desde Aprender fija `quranPedido` y pasa a Leer en esa aleya; el pedido se descarta al
salir de Leer (otra página o Aprender), para que volver abra el punto de lectura y no otra vez esa aleya.

### Más / Configuración

Grupos declarados como datos (`grupos` en `App.tsx`), no por índice:
- **Práctica** (solo celular): Guía del rezo, Qibla, Calendario islámico, Árabe coránico.
- **Rezos y avisos:** Ubicación y cálculo, Adhan y avisos, Pausa de avisos, Modo Ramadán.
- **Aplicación:** Apariencia, Widgets de inicio (solo Android), Inicio automático (solo escritorio),
  Respaldo y sincronización (solo con credencial de Google), Actualizaciones, Acerca de.

Cada fila muestra su estado real (`ValorFila` en `estadoMas.ts`): **consultando** (spinner y
«Consultando…»), **valor** (con punto dorado si hay algo nuevo) o **error** (texto en `--error`). Un error de
lectura nunca se muestra como «Sin…». Los valores del config se leen en el render; inicio automático,
respaldo y actualizaciones se consultan al abrir Más (y una vez al arrancar, para el punto de la barra
lateral) con número de secuencia para descartar respuestas viejas. Una fila cuyo bloque tiene un borrador
dice «● Edición sin guardar». Los códigos del config se muestran con nombre legible (MWL → Liga Musulmana
Mundial, Shafi → Shafi’i, MiddleOfNight → Mitad de la noche).

## Configuración

### Tarjeta de preferencia (`TarjetaPref`)

Reemplaza `.panel` + pie global. Lee el estado de edición de `EdicionCtx` (lo provee App); la lógica de
guardado (`saveLock`, `editGeneration`, `conBloque`, el sync durante una edición) sigue en App sin cambios
de fondo.

| Estado | Cabecera | Cuerpo | Barra `.pref-acciones` |
|---|---|---|---|
| lectura | título + «✎ Editar» | `.pref-fila` (rótulo/valor) y `<details>` «Cómo funciona» | — |
| guardado (4 s) | etiqueta «✓ Guardado» + Editar | lectura | — |
| bloqueada | título, sin Editar | lectura atenuada + «Terminá de editar «X» para cambiar esto · Ir a la edición» | — |
| editando sin cambios | título | campos | «Sin cambios» · Cancelar · Guardar (deshabilitado) |
| editando con cambios | título | campos | «● Cambios sin guardar» · Cancelar · Guardar |
| ocupada (GPS o IP en curso) | título | campos | Guardar deshabilitado |
| guardando | título | campos (página deshabilitada) | «Guardando…», todo deshabilitado |
| error al guardar | título | borrador intacto | `.aviso--error` con el motivo · Cancelar · Reintentar |
| guardado con operación posterior fallida | lectura | aviso de error en la tarjeta | — |
| aviso del sync durante la edición | título | campos | `.aviso--info` («tu edición se conserva» / «al guardar se reemplazan») |

- La barra es `position: sticky; bottom: 0` dentro de la tarjeta, igual en los dos marcos. En el celular,
  `.App-root.editando` oculta la barra inferior mientras la página del borrador está a la vista.
- El único pie global es el chip «● Edición sin guardar · X · Volver», visible cuando el borrador quedó en
  otra página; «Volver» lleva a la página del bloque.
- «Adhan y avisos» se separó en dos bloques: `adhan` (sonido por rezo y volumen) y `preaviso` (preaviso y
  recordatorio). `conBloque` tiene un caso para cada uno; la pausa sigue fuera de todo borrador.
- `status` queda solo para mensajes que no pertenecen a una tarjeta (p. ej. no se pudo leer la
  configuración sincronizada), arriba de la página y se limpia al navegar.

### Ubicación como flujo

Estados de la edición: **elegir método** (tres opciones, ninguna desplegada) → **método elegido** (solo ese
se despliega):
- GPS: listo → midiendo (Guardar deshabilitado) → medido (resultado con precisión) | error en línea.
- Google Maps: los estados de `GoogleMapsLocationPicker` (leyendo, punto, error).
- Coordenadas: `NumberInput` con unidad «°» y rango visible.

«O sugerir por la conexión» (IP) es un enlace secundario: consultando → resultado | error en línea. El
**resultado** (ciudad, coordenadas, precisión o «sugerencia por la conexión») se muestra como
`.aviso--exito` antes de guardar, solo si las coordenadas cambiaron. «Nombre que se muestra» es editable.
La **zona horaria** es de solo lectura; el aviso de atención aparece solo si su desplazamiento actual
difiere del de la zona del sistema (se comparan horas, no nombres). Las respuestas de GPS/IP de una edición
cancelada se descartan con `editGeneration`. Los mensajes de GPS/IP ya no van al pie: quedan junto al botón.

### Adhan y avisos

- **Android, `AndroidAlerts`** (fuente: `android_alert_status`), ordenado por gravedad: permisos solo si
  falta alguno (un `.aviso--atencion` con «Permitir» por permiso); error de programación con «Reintentar»;
  interruptor de los avisos como acción inmediata (activos con «Próximo: …» / desactivados / «Aplicando…»);
  ahorro de batería solo si está optimizado; la prueba y «Actualizar estado» plegados en «Comprobar el
  aviso». Se conservan la secuencia de consultas, el lock de mutaciones y los errores separados de consulta
  y de acción.
- **Fila «Pausa de avisos»** con su valor, que abre la pantalla de la pausa.
- **Sonido por rezo** (borrador): lectura con el modo de cada rezo y el volumen; en edición, selects y
  «Probar» por rezo. «Probar» existe solo en edición. La barra «Aviso sonoro en reproducción · Detener» se
  ve solo mientras el core confirma que suena (en edición también si no puede confirmarlo); ya no se muestra
  «No hay un aviso sonoro activo». Cancelar detiene una prueba en curso.
- **Preaviso y recordatorio** (borrador): steppers con unidad y rango; con el recordatorio apagado el campo
  de minutos se oculta.

### Pausa de avisos (acción inmediata, `PauseAlerts`)

consultando (día desconocido) → activa | pausada. activa → pausando («Pausando los avisos por N días…», el
chip elegido marcado y todo deshabilitado) → pausada | error («Nada cambió»). pausada («Vuelven el jueves 31
(faltan 2 días)») → reanudando → activa | error. Botones rápidos 1, 3 y 7 días; «Otro…» abre un mini
formulario local (1–60 días, sin borrador). Se conserva la relectura de `get_config` tras un error para no
contradecir el archivo. Ya no se bloquea durante una edición: al responder, App adopta `paused_until` sin
pisar el borrador abierto (ni su instantánea). En Hoy, la pausa es una franja «Sin Adhan hasta el … · Ver»
que abre la pausa con «Volver a Hoy».

### Resto de los apartados

- **Ramadán:** switch como parte del borrador; con el modo apagado se ocultan imsak y avisos; la referencia
  del ayuno va en `<details>`.
- **Apariencia:** tema con chips y acento con muestras; «Restablecer predeterminados» solo si difiere.
- **Widgets (solo Android):** intervalo con radios y reloj con switch.
- **Calendario islámico:** el criterio de ajuste pasa a `TarjetaPref` con chips −2…+2; la grilla muestra la
  vista previa.

### NumberInput

El contrato de búfer no cambia (vacío e intermedios permitidos mientras está en foco; saneamiento,
`fallback` y recorte al blur o Enter). Se agregan, opcionales: `unidad` (sufijo dentro del campo),
`mostrarRango` («Entre 5 y 120 min.»), `ayuda` y `stepper` (− y + de 44 px que suman `step` y ajustan al
rango en el acto; cada uno se deshabilita en su límite). Aviso de recorte: tras el blur, si el valor quedó
fuera de rango o vacío, «Se ajustó a 120, el máximo.» / «Quedó vacío: se usó 15.»; se retira al enfocar o
escribir. Sin esas props renderiza solo el `<input>` como antes. Con `stepper` no se envuelve en `<label>`
(los botones serían el control etiquetado): se usa `id` + `htmlFor`. En la grilla de ajustes por rezo
(5 campos angostos) el texto del recorte no entra: queda el borde de atención y la ayuda común con el rango;
en el celular también se oculta el sufijo «min» de cada campo.

## Verificación

- `npx tsc --noEmit -p .` y `pnpm build` sin errores; el CSS compilado no tiene `:has()`, `:is()`,
  `color-mix`, `inset`, container queries ni media queries de rango (`build.target`/`cssTarget` siguen en
  chrome80).
- Capturas con el core simulado (Playwright, 360×740 y 1280×800, claro y oscuro, escritorio y Android):
  navegación, Leer | Aprender, Más con grupos, barra lateral, lectura, edición, error al guardar, guardado,
  bloqueo, chip de borrador, avisos, pausa, Ramadán y apariencia.

## Pendiente

- Revisión nativa en WebKitGTK, Windows y el J7 (WebView: `position: sticky` de `.pref-acciones` con el
  teclado abierto, `history.go(-n)` con el atrás de Android).
- `.estado-hero` para Respaldo y Actualizaciones (maqueta, secciones 9 y 10): esta etapa solo los lleva al
  estilo de tarjeta; su lógica y su texto quedan como estaban.
- Widgets: la galería «Agregar a inicio» de la maqueta (sección 12) necesita un comando nativo nuevo.
- Valor de «Adhan y avisos» en Más según el estado real de las alarmas de Android (hoy refleja el config).
- Revisar con el vault de Islam los nombres legibles de métodos y reglas de latitud alta.
- Integrar este documento en AGENTS.md (navegación de 4 pestañas), `docs/estados-interfaz.md` y el README de
  maquetas.
