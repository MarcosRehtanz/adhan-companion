# Rediseño · Etapa 4: Qur’an y Árabe coránico

Implementada el 29/12/2026 sobre la etapa 1 (tokens y componentes base). Referencias: [diagnóstico y plan](../maquetas/rediseno/README.md) (P1, P2, P6 y «Plan por etapas → Etapa 4») y la maqueta [`02-quran-y-arabe.html`](../maquetas/rediseno/02-quran-y-arabe.html). Solo cambia la interfaz: el core, los comandos y los archivos (`quran-reader.json`, `quran-audio.json`, `arabe.progreso.v1`) no cambian.

Fuera de esta etapa: el segmentado **Leer | Aprender** y la navegación de pestañas (`App.tsx`), y ocultar la barra de la app al desplazarse.

## Archivos

- `src/components/QuranReader.tsx`: barra superior de una fila, menú ⋯, capa inferior única y pastillas.
- `src/components/QuranAudio.tsx`: `useQuranAudio` (suma `exec`, que devuelve el error, `commandError` y `clearError`), `MiniPlayer` y `RecitationOptions`.
- `src/lib/quran-audio-state.ts`: `sessionView` (estado de la sesión) y `listenSummary`, junto a `downloadView`.
- `src/components/ArabicLearning.tsx`: portada, segmentado, flashcard con frente y dorso, tokens de marca.
- `src/styles/quran-arabe.css`: todas las reglas `quran-*` y `arabic-*` (salen de `App.css`, salvo `.arabic-inline-hoy`, que usa Hoy). Se importa desde el lector y desde Árabe.

## Lector: capa inferior

En el borde inferior hay como máximo una barra (`#quran-player-slot`, fuera del área desplazable). No se apilan barra de aleya, reproductor y otra barra.

| Estado | Fuente de verdad | Se ve | Acciones válidas | Sale a |
| --- | --- | --- | --- | --- |
| nada | sin selección abierta; `sessionView` = `none` | solo la barra de la app | tocar una aleya, ⋯, عA | aleya, palabra |
| aleya (solo árabe) | `barOpen` local, no persiste | fila de 52 px: referencia · Escuchar · Marcar · Continuar aquí · ✕ | las de la aleya; ✕ o Esc | base, palabra, confirmación |
| confirmación | `switchTo` local + sesión del core en otra aleya | «¿Cambiar la recitación de X a Y?» · **Seguir escuchando** (foco) · Cambiar | Seguir (descarta), Cambiar (`play`) | aleya; se descarta sola a los 8 s, al elegir otra aleya o si termina la escucha |
| palabra | `glossaryWord` local | ficha del glosario | Pronunciación, Guardar para repasar, ✕ o Esc | aleya (o base con traducción) |
| recitación | `sessionView(state, commandError)` | minirreproductor | según la fase (abajo) | nada al terminar o detener |

- **Base:** recitación si el core informa una sesión (o un error de escucha); si no, nada. Aleya y palabra son temporales sobre la base; ✕ vuelve a ella.
- **Con traducción** las acciones de la aleya van dentro de su bloque, debajo de la traducción (la confirmación también). La capa solo muestra la palabra o la recitación.
- Seguir la recitación mueve la selección pero **no abre** la barra de la aleya. Navegar a otra sura la cierra.
- Marcar y Continuar aquí cambian solo con la respuesta del core; si falla, el aviso de estado lo dice y la vista conserva lo confirmado. Si la aleya ya es el punto, el botón dice «Es tu punto» y está deshabilitado. Con 1000 marcadores, «Marcar» queda deshabilitado con la causa en el título (el core también lo valida).
- Esc: con un panel, menú, opciones, «Lectura» o modo enfoque abiertos, los cierra primero; si no, palabra → aleya → base.

### Minirreproductor (`sessionView`)

| Fase del core | Línea | Acciones |
| --- | --- | --- |
| `playing` | Recitando · Parhizgar (· velocidad) | Pausar · Siguiente (deshabilitado en la última aleya) · Opciones |
| `loading` | Cargando la aleya… | Pausar y Siguiente deshabilitados · Opciones |
| `paused` (`interrupted` si lo pausó un aviso de rezo) | En pausa / Pausada por un aviso de rezo | Reanudar · Detener · Opciones |
| `error` con aleya | el error (`role="alert"`) | Reintentar · Cerrar (`stop`) · Opciones |
| comando fallido sin sesión | el error | Cerrar (limpia el error) · Opciones |
| `stopped`, `finished` o sin consultar | — (capa libre) | — |

Mientras un comando está en vuelo (`busy`), los botones se deshabilitan y el ícono gira; el core también rechaza comandos incompatibles. Un error de comando con la sesión activa se muestra en la misma fila y no cambia el estado. En Android, sin permiso de notificaciones, una línea de atención con **Permitir** encabeza la capa.

### Pastilla flotante

Una sola, sobre la capa: **Seguir la recitación · 2:9** (seguimiento suspendido con la aleya que suena en pantalla) tiene prioridad; si no, **Ir al punto 2:5** (punto de esta sura fuera de la vista) o **Retomar 36:12** (punto de otra sura), solo sin sesión de escucha. Se mide al desplazarse.

## Opciones de recitación

Globo junto a su botón en escritorio (hacia abajo desde ⋯, hacia arriba desde el reproductor, con alto limitado al espacio libre) y hoja inferior en el celular. Sin velo, sobre `--lectura-*`. Esc, ✕ o tocar afuera lo cierran y el foco vuelve al botón.

**Escucha** (regla general de preferencias, no la excepción de «Lectura»):

| Estado | Se ve | Acciones |
| --- | --- | --- |
| consultando | «Consultando la escucha…» | Editar deshabilitado |
| lectura | «Volumen 80 % · 1x · Toda la sura» | Editar |
| edición | borrador (volumen, velocidad con 0,75–1,5x, «Al escuchar»); «Sin cambios» o «Cambios sin guardar» | Cancelar; Guardar solo con cambios |
| guardando | «Guardando…», todo deshabilitado | — |
| error | el borrador se conserva; la barra dice qué se guardó y qué falló | Cancelar; **Reintentar** |
| guardado | etiqueta «Guardado» 4 s, vuelve a lectura | Editar |

- Guardar envía en secuencia **solo lo que cambió** (`volume` → `quran_audio_set_speed` → `mode_sura`/`mode_aya`) con `exec(..., { quiet: true })`, para que el error no aparezca en el reproductor. Se detiene en el primer fallo. Reintentar compara contra el estado actual del core, así que no repite lo confirmado.
- El borrador (`listenEditor`) vive en el lector: cerrar el panel no lo descarta. El menú ⋯ lo señala con un punto dorado.
- Con una escucha en curso, una nota aclara que «Al escuchar» se aplica al terminar la aleya que suena y el volumen y la velocidad, enseguida (comportamiento de `quran_audio.rs`).

**Sin conexión:** `downloadView` decide la frase y las acciones (descargar, completar, reintentar, cancelar, eliminar, volver a consultar). Los errores de estas acciones se muestran en la sección. **Última escucha** solo aparece sin sesión.

## Barra superior

Una fila en los dos marcos. Celular (56 px): título (nombre, ▾, nombre árabe y «Aleya X de N») · عA · ⋯, con el progreso como línea de 2 px. Escritorio: suma ‹ ›, pista, Marcadores y Modo enfoque. ⋯ es un menú (`role="menu"`): en el celular Sura anterior/siguiente, Marcadores, Modo enfoque; en los dos, Opciones de recitación y Fuentes y condiciones.

## Árabe coránico

- **Subpestañas** → `.segmentado` (`role="tablist"`, `aria-selected`): Palabra · Ruta · Repaso. La subpestaña del alfabeto también.
- **Portada (Palabra de hoy):** etiqueta dorada «Palabra de hoy · N de M», íconos Pronunciación / Guardar (estrella dorada) / Ya la sé (acento), palabra a 44 px, transliteración, significado en 600, raíz, aleya de ejemplo con la palabra resaltada en `--oro-texto` y sus acciones. Debajo, una línea de métricas (dominadas en acento, racha en dorado, a repasar neutro), **[Repasar]** primario dentro de la primera pantalla (comprobado a 360×740) y una fila «Ruta de estudio» con su progreso.
- **Escuchar aleya:** `idle` → `checking` (consulta `quran_audio_status`) → `confirm` si hay una recitación del lector en otra aleya (foco en **Seguir escuchando**) → `loading` → `idle`; los errores quedan en la misma tarjeta.
- **Flashcard, dos estados:** *frente*: palabra, altavoz, «¿Qué significa?» y [Mostrar significado] (también tocando la tarjeta). **No hay calificaciones en el frente.** *Dorso*: significado, raíz, aleya y «¿Cómo te fue?» con A repasar (contorno neutro, sin rojo) · **Dudosa** (primario, foco inicial) · Dominada (secundario en acento). Calificar guarda en `localStorage` y pasa a la siguiente tarjeta por el frente, con el foco en [Mostrar significado]. Si guardar falla, el aviso con Reintentar queda arriba y el cambio se ve en memoria.
- Colores: solo tokens de marca. Letras aprendidas en acento; la seleccionada con borde de 2 px `--acento-profundo`. Sin rojo, verde de éxito ni celeste.

## Comprobación

`npx tsc --noEmit -p .` y `pnpm build` sin errores. Capturas con un sustituto del core (Playwright, Chrome headless) en 360×740 y 1280×800, claro y oscuro (lectura Papel y Noche): con traducción, glosario, solo árabe sin selección, aleya seleccionada, confirmación de cambio, recitación activa (solo árabe y con traducción a 1,25x), opciones en edición, opciones con error parcial («Se guardó el volumen. No se pudo guardar la velocidad…»), menú ⋯, y en Árabe la portada y la flashcard por el frente y por el dorso.

## Pendientes

- Revisión nativa en WebKitGTK, Windows y el J7 (interlineado 2,2 y la capa sobre la barra de la app).
- Atrás de Android para cerrar la capa (aleya/palabra) y las opciones: depende del historial de `App.tsx`.
- Ocultar la barra de la app al bajar y mostrarla al subir (`nav-oculta`), y el segmentado Leer | Aprender: `App.tsx`.
- «Ver en Árabe coránico» desde la ficha del glosario necesita navegar con origen (`App.tsx`).
