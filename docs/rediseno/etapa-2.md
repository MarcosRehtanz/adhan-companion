# Rediseño, etapa 2: Hoy y Registro (uso diario)

Referencia visual: `docs/maquetas/rediseno/01-sistema-y-hoy.html` (partes B y C). Diagnóstico y plan: `docs/maquetas/rediseno/README.md` (P1, P2, P3 y P8). Esta etapa usa los tokens y componentes base de la etapa 1 (`.boton`, `.aviso`, `.franja`, `.etiqueta`, `.cargando`, `.esqueleto`) y agrega los propios del uso diario en `src/styles/diario.css`.

## Archivos

| Archivo | Qué tiene |
|---|---|
| `src/components/Today.tsx` | Hoy: franja, tarjeta principal con estados, rezos de hoy, Qibla y Palabra del día, aviso Deshacer. |
| `src/components/PrayerRegister.tsx` | Registro: racha (antes en `App.tsx`), calendario «Corregir días anteriores» con leyenda y detalle del día. |
| `src/components/FilaRezo.tsx` | Fila de rezo común a Hoy y Registro, `estadoDelRezo` y `rezoPendiente`. |
| `src/components/HojaConfirmacion.tsx` | Confirmación destructiva: hoja inferior en el celular, diálogo en la ventana ancha. |
| `src/components/AcompanarRezo.tsx` | «Terminar» pide confirmación. |
| `src/styles/diario.css` | Estilos de todo lo anterior (chrome80: sin `:has()`, `:is()`, `color-mix`, `inset`, container queries ni media queries de rango; `gap` solo en grid). |

`App.tsx` solo cambió en dos líneas: Today recibe `pausedUntil` y `racha`, y Registro pasa a ser `<PrayerRegister … stats statsLoading statsError onRetryStats />`. El aviso de pausa que `App.tsx` ponía encima de Hoy se quitó: ahora es la franja de Hoy, para poder aplicar la prioridad. En `App.css` se borraron solo reglas exclusivas de Hoy, Registro y el calendario civil que dejaron de usarse (`.proximo*`, `.tarjeta-ramadan`, `.ramadan-cabecera/badge/cuenta/hito`, `.rezo-ahora`, `.lista-rezos`, `.marca` vieja, `.cal-*`, `.seg-*`, `.racha*`, `.aviso-pausa`, `.aviso-permisos*`, `.fila-enlace`, `.icono-fila`, `.nota-lista`, `.arabic-inline-hoy`). `.arco-*` (SunPath) sigue en `App.css`.

## Fila de rezo (`FilaRezo`)

Fuente de verdad: las marcas confirmadas por el core (`schedule.marked` en Hoy, `get_marked` en Registro) y la regla de horario de `scheduler::check_mark_time`, reflejada por `prayerReached`.

Estado base (`estadoDelRezo`):

| Estado | Cuándo | Se ve | Acción |
|---|---|---|---|
| `rezado` | Marcado en el registro | Círculo relleno con el **acento** y ✓, «Rezado» | Desmarcar (Hoy: con Deshacer; Registro: con confirmación) |
| `curso` | Rezo de hoy en curso sin marcar (Fajr solo hasta la salida del sol) | Anillo de acento, «Ahora · tocá para marcar» | Marcar |
| `pasado` | Llegó su horario, o es un día anterior, y no está marcado | Anillo `--oro` (punto de pendiente), «Sin marcar» en `--atencion` | Marcar |
| `siguiente` | Próximo rezo de hoy | Sin círculo, etiqueta «Siguiente», hora en 600 | Ninguna (deshabilitada) |
| `no` | Todavía no es la hora | Círculo punteado, «Todavía no es la hora» | Ninguna |
| `consultando` | Hoy sin horarios conocidos, o el registro del mes sin leer | Círculo punteado, «Consultando el horario…» / «Consultando el registro…» | Ninguna |

Estados de operación, encima del base:

- **Guardando**: el pedido salió y el core no respondió. Spinner dentro del círculo y «Guardando…»/«Desmarcando…». Todas las demás filas se bloquean (`bloqueada`), así no hay dos escrituras a la vez.
- **Error**: el último pedido sobre ese rezo falló. La fila conserva el estado confirmado, el círculo pasa a `--error` y dice «No se guardó · tocá para reintentar». El detalle va en un `.aviso--error` del bloque que hizo el pedido.

Nunca se pinta el estado nuevo antes de que `mark_prayed` responda. Cada pedido manda `marcar: <estado deseado>`. Si el core ya lo tenía (vista atrasada), confirma sin escribir, en vez de invertir la marca.

## Hoy

Orden fijo: **franja → tarjeta principal → rezos de hoy → Qibla y Palabra del día**. Desde `min-width: 1000px` (escritorio, no Android), la tarjeta y los rezos van en dos columnas.

Objetivo comprobado con capturas: en 360×640 se ven al menos 2 filas de rezos sin desplazar, con franja de permisos + tarjeta «Ahora» y con franja de pausa + tarjeta «Próximo rezo» (el caso más alto).

### Franja (una sola línea, la más grave)

1. **Avisos de Android** (`android_alert_status`, consultado al abrir y al volver a la app): consulta fallida («No se pudo comprobar los avisos»), falta el permiso de alarmas o de notificaciones, avisos desactivados o problema al programar. Es un `.aviso--atencion` con `role="alert"` y «Revisar», que lleva a «Adhan y avisos». El detalle va oculto para lectores de pantalla. Un fallo de consulta no cuenta como «todo en orden» (`alertsError`).
2. **Pausa** (`follow_up.paused_until` del config confirmado, vigente si `hoy < paused_until`): «Sin avisos hasta el sábado 2 · Ver», neutra, con BellOff y `role="status"`. Mantiene el tono delicado: nada de rojo ni ámbar.

El error de horarios no se repite en la franja, porque vive en la tarjeta. Con permisos y pausa a la vez, la franja muestra los permisos y la pausa queda como etiqueta «En pausa» dentro de la tarjeta. La etiqueta aparece siempre que hay pausa.

### Tarjeta principal

Por prioridad:

| Estado | Condición | Contenido | Acciones |
|---|---|---|---|
| Error | `scheduleError` | `.aviso--error` con el detalle y «Lo que ya marcaste no se perdió» | [Reintentar] (llama a `get_schedule`), [Ubicación y cálculo] |
| Calculando | sin `schedule` | `.cargando` + esqueleto (nunca «sin próximos» ni «0 de 5») | — |
| A · Ahora | `rezoPendiente` ≠ null | Etiqueta «Ahora», nombre y árabe, «desde HH:MM · todavía sin marcar», «Después: X HH:MM · faltan …», y la línea de Ramadán si está activo | [Marcar X] primario; [Rezar con guía] si existe la guía |
| C · Ramadán | Ramadán activo y antes del iftar | «Ramadán ›» (abre sus ajustes), fase como etiqueta (Suhur / Imsak neutras, Ayunando con acento), `countdown_label` del core, cuenta grande, «Imsak · Fajr · Iftar» y «Próximo rezo: …» | — |
| B · Próximo | hay `next` | «Próximo rezo» / «· mañana», nombre a `--t-display` en `--acento-profundo`, árabe en `--oro-texto`, hora y cuenta, y recorrido del sol. En Ramadán después del iftar suma la etiqueta oro «Ayuno cumplido» y la línea de horarios | — |
| Sin próximos | sin `next` | `.aviso--info` | [Ubicación y cálculo] |

En A, la marca sigue esta secuencia: [Marcar X] → «Guardando…» con spinner, con todo bloqueado → confirmado (la tarjeta pasa a B o a C) | error. El error aparece en la misma tarjeta, compacto, y [Marcar X] es el reintento. Desaparecen las tarjetas sueltas de Ramadán y de «Ya es la hora».

El recorrido del sol se achicó (`viewBox` 342×84) y de noche el arco baja apenas del horizonte, así los puntos no tapan las horas de los extremos. La etiqueta del próximo rezo se alinea a la derecha cerca del borde.

### Rezos de hoy

Cabecera «Rezos de hoy · n de 5», o «★ Día completo · 5 de 5» con la barra en `--oro`. Con racha mayor que 0 aparece la etiqueta oro «Racha N días ›», que lleva a Registro (viene de `get_stats`; App la relee después de cada marca). Debajo, las cinco `FilaRezo` y «Corregir días anteriores ›». Sin `schedule` hay cinco filas de esqueleto con el mismo alto. Con error de horarios la lista no se muestra: sin horario no se puede marcar, y lo desconocido no se pinta como vacío.

### Desmarcar con Deshacer

```
rezado ──toque──▶ guardando (todo bloqueado)
   ├─ core confirma ─▶ «Sin marcar» + aviso «X desmarcado · Deshacer» (5 s)
   │                     ├─ vence / navegar / schedule nuevo con X marcado / cambio de día ─▶ cerrado
   │                     └─ Deshacer ─▶ «Restaurando X…» (no vence, todo bloqueado)
   │                                     ├─ core confirma ─▶ cerrado, X rezado
   │                                     └─ error ─▶ «No se pudo restaurar X» [Reintentar] [✕]
   └─ error ─▶ sigue rezado; fila con «No se pudo desmarcar» y aviso en la lista
```

- El aviso aparece **solo después** de que `mark_prayed` confirmó el desmarcado. Deshacer pide el estado contrario (`marcar: true`) para la misma fecha y rezo.
- `confirmado` guarda lo que el core ya confirmó hasta que llega el `schedule` nuevo (`onMarked` → `get_schedule`), así la fila no vuelve un instante al estado viejo. Se descarta en cuanto llega cualquier `schedule`.
- Un error se descarta si el `schedule` nuevo ya tiene el estado pedido, por ejemplo si se marcó desde el tray, un widget o el sync.
- Posición: fijo sobre la barra inferior en el celular (`bottom: 76px` + área segura) y abajo a la izquierda del contenido en escritorio.

### Qibla y Palabra del día

Hay dos tarjetas chicas en una grilla de 2. Qibla muestra «Calculando…», «Sin calcular» si hubo error, o «112° · este». La Palabra del día va en Amiri `--ar-inline` y `--oro-texto`. Las dos abren su pantalla.

## Registro

Columna única en el celular. Desde `min-width: 1000px` en escritorio hay dos columnas: racha + calendario | detalle del día.

### Racha (tarjeta)

Fuente: `get_stats` (App la consulta, la relee con `schedule_changed` y la pasa por props).

| Estado | Se ve |
|---|---|
| Consultando (sin `stats`) | `.cargando` «Consultando estadísticas…» + esqueleto |
| Actualizando (con `stats`) | La cifra queda; spinner chico al lado, que no desplaza nada |
| Listo | Cifra en `--acento-profundo`, «días seguidos» / «día seguido» / «Sin racha», mejor racha, tira de los últimos 7 días y totales |
| Error | «—» (nunca 0), «Sin datos hasta poder leer el registro» y `.aviso--error` con Reintentar |

La tira de 7 días hace su propia consulta (`get_marked` del mes de hoy y, si la semana lo cruza, del anterior) y se relee con los mismos eventos y después de cada marca. Los puntos significan: completo (relleno), parcial (claro con borde), hoy sin completar (punteado) y sin registro (contorno). Mientras consulta muestra un esqueleto. Si la consulta falla, muestra «No se pudo leer la última semana» y no la dibuja como vacía.

### Calendario «Corregir días anteriores»

Fuente: `get_marked(month)`. Las respuestas de otro mes se descartan (`seq`).

| Estado | Se ve | Acciones |
|---|---|---|
| Consultando | «Consultando el registro…» y celdas en `--elevada` sin conteo | Elegir día (el detalle muestra «Consultando el registro…») |
| Listo | Celdas por estado **con relleno, no solo color**: completo (relleno acento, número en `--sobre-acento`), parcial (`--acento-claro` + «n/5»), sin registro (contorno), futuro (tenue, deshabilitado). Hoy: punto (en la esquina si la celda es parcial). Elegido: borde de 2 px `--acento-profundo` con anillo interior. El foco es `outline`, distinto de los dos. Leyenda debajo | Elegir día, mes anterior/siguiente (no pasa del mes actual), «Volver a hoy» |
| Vacío real | El core respondió sin marcas: celdas con contorno y `.aviso--info` «Todavía no hay rezos marcados en …» | Igual que listo |
| Error | `.aviso--error` «No se pudo leer el registro · Tus marcas no se borraron» con Reintentar y un marcador de lugar. **No se dibuja la grilla vacía** | Reintentar |

En el celular, al elegir un día, la vista se desplaza hasta el detalle.

### Detalle del día

Cabecera con la fecha larga («Domingo 27 de diciembre», «· hoy») y la cuenta, que con 5 de 5 es una etiqueta oro. Debajo, las cinco `FilaRezo`. Horarios: los de hoy salen de `schedule`, los de otro día de `get_schedule_for` («…» mientras consulta y error con «Reintentar horarios»).

- **Marcar** un rezo sin marcar es directo, porque no destruye nada: guardando → confirmado (el día adopta lo confirmado y el mes y la semana se releen sin ocultarse) | error («No se pudo marcar X · Sigue sin marcar», con la última lectura confirmada).
- **Desmarcar** abre la confirmación. Vale también para hoy dentro de Registro, por coherencia de la pantalla. Hoy, en cambio, usa Deshacer:

```
confirmar («¿Desmarcar Asr del 27/12?», foco en Cancelar)
  ├─ Cancelar / Escape / velo ─▶ cerrado, sin tocar el registro
  └─ Desmarcar ─▶ desmarcando (botones deshabilitados, fila con spinner, Escape y velo inactivos)
                   ├─ core confirma ─▶ cerrado, el día queda en n-1 de 5
                   └─ error ─▶ en la misma hoja: «No se pudo desmarcar · Asr sigue marcado el 27/12»,
                               la acción pasa a Reintentar y el foco vuelve a Cancelar
```

- **Hoy sin `schedule`** (`hoySinHorario`): no se sabe qué rezos llegaron a su horario, así que marcar queda bloqueado («Consultando el horario…» y una nota). Desmarcar sigue permitido, porque el core no lo limita.
- Durante cualquier escritura se bloquean las demás marcas, la navegación de meses y la elección de días.

## Acompañamiento: «Terminar»

```
rezando ──Terminar / Escape──▶ «¿Terminar el acompañamiento?» (foco en «Seguir rezando»)
   ├─ Seguir rezando / Escape / velo ─▶ rezando, en el mismo paso
   └─ Terminar ─▶ sale sin marcar (suelta la pantalla encendida y el sensor)
fin ──Escape / «Volver a la guía»──▶ sale sin preguntar (ya no hay nada que perder)
```

Mientras la confirmación está abierta, los toques en la pantalla y las teclas (espacio, Enter, flechas) no avanzan el rezo. La hoja vive dentro del `<dialog>` modal del acompañamiento: Escape lo maneja el `cancel` del diálogo (`escape={false}` en `HojaConfirmacion`).

## Capturas

Arnés de Playwright con el core simulado: `/tmp/etapa2/pw/shot.cjs`, con escenarios por JSON (pausa, marcando, error, Deshacer, restaurando, esqueleto, error de horarios, Ramadán, día completo, permisos de Android, Registro normal, hoja, desmarcando, error en la hoja, consultando, vacío y error de lectura). Las capturas quedan en `/tmp/etapa2/shots/`, en 360×740 (y 360×640 para el pliegue) y 1280×800, en claro y oscuro.

## Pendiente

- Revisión nativa en WebKitGTK, Windows y el J7, sobre todo el aviso Deshacer fijo, la hoja con el área segura y el `scrollIntoView` del detalle.
- La tarjeta C de Ramadán no muestra el número de día porque el core no lo expone. Podría salir del calendario islámico con su ajuste.
- Las capturas de la noche de Ramadán (fase Suhur) y de la franja con error de programación de Android no se tomaron. La lógica está, pero el arnés no simula esos instantes.
