## Rediseño de Adhani: diagnóstico consolidado

### Comprobaciones en el código

- **Confirmado.** La barra inferior tiene 5 pestañas y el orden es Hoy, Registro, **Árabe**, Qur’an, Más (`src/App.tsx:47-53`). En la barra lateral, Qur’an va antes que Árabe coránico. El comentario de `App.tsx:43` y AGENTS.md todavía hablan de 4 pestañas.
- **Confirmado.** `popstate` fuerza `"mas"` (`App.tsx:117`), `back()` hace `setPage("mas")` (`:415`) y `section` resalta «Más» en cualquier subpantalla (`:422`).
- **Confirmado.** «Widgets de inicio» se muestra sin la condición `isAndroid` (`App.tsx:484`).
- **Confirmado.** Hay 32 `font-weight: 650` y Poppins se carga solo en 400/500/600/700. La clase `primary-button` no existe en `App.css`.
- **Confirmado.** La landing usa esmeralda `#059669`, dorado `#d97706` y beige `#f3ecdd`/`#fcfbf8`, con un oscuro «obsidiana» verde. La app usa `#0e6f63`, `--bg #f4f2ee` y un oscuro gris azulado `#171b20`. Muestreé el dorado del logo (`website/assets/logo.png`) entre `#B08030` y `#D0A050`. El ícono es la estrella sobre `#0E6F63` (`scripts/gen-android-icons.py`). `--oro: #f4d06f` no se parece a la marca.
- **Confirmado.** `status` solo se limpia al guardar, al editar o con «Cerrar» (`App.tsx:193, 387, 391, 572`). Al navegar no se limpia, así que «Cambios guardados.» sigue visible en otras páginas.
- **Corregido (lente diario).** `.arabic-inline-hoy` **sí** tiene CSS (`App.css:1093`: Amiri Quran 17px en `--acento`). Lo único pendiente es su tamaño y su color. No se trata como clase fantasma.
- **Matizado (lente config).** `gap` en flexbox exige Chromium 84, pero `App.css` ya lo usa unas 181 veces, también en flex (`.brand`, `.nav-main`). Prohibirlo solo en lo nuevo no tiene sentido. Lo que sí hay que hacer es **leer `navigator.userAgent` en el J7** antes de la etapa 1. Si el WebView es menor a 84, hay que migrar a márgenes todo el sistema, no solo los componentes nuevos. Las maquetas pueden usar `gap` en grid sin problema.
- **Contexto paralelo.** El cambio en curso de `QuranAudio.tsx` agrega «Al escuchar» (Toda la sura / Solo la aleya) como un **tercer** editor con Editar/Guardar/Cancelar, separado de Volumen y Velocidad. Ese cambio no se toca. El rediseño propone unirlos más adelante (etapa 4).

### Contradicciones resueltas

1. **Pestañas (4 o 5).** Navegación y Qur’an prefieren 4. La recomendación es **4 pestañas: Hoy, Registro, Qur’an y Más**. Qur’an pasa a tener un control segmentado **Leer | Aprender**, y Árabe se sigue abriendo desde la tarjeta de Hoy. Esto revierte una decisión de v0.2.0, así que **lo tiene que aprobar el usuario**. Si quiere conservar 5, el orden pasa a ser Hoy, Registro, Qur’an, Árabe, Más en los dos marcos, y Árabe sale de la lista de Más.
2. **Dónde van Guardar y Cancelar.** Navegación los ponía en la barra superior del celular; Config, en una barra fija dentro de la tarjeta. Gana la **barra `.pref-acciones` fija abajo dentro de la tarjeta, igual en los dos marcos**. Queda junto al campo, sobre el teclado cuando la vista se reduce, y se ve igual en escritorio. En el celular, la barra inferior se oculta mientras se edita. El pie global solo muestra «Edición sin guardar · Volver».
3. **Paleta.** La lente sistema propone alinear la landing a la app. Así se hace: la fuente única es **petróleo `#0E6F63` + dorado del logo**, y la crema sale de la landing. La landing se corrige en otro encargo (no se toca `website/` ahora).
4. **Éxito y acento.** Si el éxito fuera igual al acento, con el acento Rosa «Rezado» se vería rosa. Por eso `--exito` tiene un verde propio, apenas distinto del petróleo, y la marca de un rezo cumplido usa el **acento**. Es una elección del usuario, no un semáforo. `--exito` queda para los mensajes.
5. **Opciones de recitación.** Siguen la regla general (un solo **Editar** con borrador para volumen, velocidad y alcance). No se amplía la excepción del panel «Lectura» sin que el usuario lo decida.
6. **Desmarcar un rezo.** En Hoy se usa aviso con **Deshacer** (después de que el core confirma). En Registro, para días pasados, una **hoja de confirmación**.

### Diagnóstico priorizado (por impacto en el uso diario)

**P1. En el celular, la acción principal queda fuera de la vista.**
- *Hoy:* el aviso de pausa, el de permisos, el próximo rezo, Ramadán y «Ya es la hora» se apilan antes de «Rezos de hoy». En 360×640 los rezos no aparecen sin desplazar.
- *Lector:* barra superior en 2 filas (unos 74 px), pie de aleya (unos 120 px), reproductor en 2 filas (unos 106 px) y barra inferior (64 px). En «Solo árabe» quedan unas 3 líneas de Amiri.
- *Edición:* el pie global se apila sobre la barra inferior y deja unos 350 px para editar.

**P2. Toques accidentales con efecto destructivo.** Es el mismo problema que el usuario señaló en la escucha.
- Desmarcar un rezo es un solo toque.
- «Terminar» del acompañamiento sale sin confirmar.
- «Escuchar aleya» de Árabe corta la recitación sin preguntar, sin mostrar «cargando» y sin manejar errores.
- Las tarjetas de repaso se califican antes de darlas vuelta.

**P3. Los estados se manejan en la lógica pero no se ven en pantalla.** Hay 26 `role="alert"`, casi todos `<p>` sin estilo, y cinco estilos de error/éxito. Los avisos de Android usan hexadecimales de Tailwind que no siguen el acento. No hay un componente de carga ni de esqueleto, así que «consultando» se confunde con «vacío». Los mensajes de GPS/IP aparecen en el pie, lejos de los botones que los produjeron.

**P4. Hoy y Configuración parecen dos apps distintas.** Hoy (tarjetas de 20 px, 15-17 px) contra `.panel` (radio 12, rótulos de 10,5 px, `read-grid` con valores en inglés como «MiddleOfNight» o «Shafi»). A eso se suman 37 tamaños de fuente, 18 radios, 6 botones primarios, 6 sistemas de badge, 5 dorados y el peso 650, que no existe en la fuente.

**P5. La arquitectura creció por acumulación.**
- La lista de Más mezcla contenido (Guía, Árabe, Qibla, Calendario) con ajustes, en grupos «Rezo»/«Aplicación» definidos por índice.
- Volver desde un acceso de Hoy lleva a Más.
- Muchas filas muestran texto fijo de marketing en vez de su estado.
- Widgets aparece en escritorio.
- La pausa queda al fondo de «Adhan y avisos».

**P6. Escuchar tiene dos puntos de entrada y opciones en otra superficie.** El ▶ de la aleya y el ▶ del reproductor hacen lo mismo. Las opciones se despliegan hacia arriba (40-45vh) con `--tarjeta`, y Volumen, Velocidad y «Al escuchar» son tres editores separados. La barra de la aleya en «Solo árabe» aparece sin que se toque ninguna aleya y no se puede cerrar.

**P7. Densidad y lenguaje de Configuración.**
- «Adhan y avisos» en Android mide unos 2.500-3.000 px.
- «Probar» aparece en el modo lectura.
- «No hay un aviso sonoro activo» está siempre visible.
- La ubicación ofrece tres métodos con el mismo peso.
- NumberInput no muestra la unidad ni el rango, y recorta el valor en silencio.
- Hay entre 1 y 3 notas por tarjeta, en 10,5 px.

**P8. Accesibilidad visual.**
- `--borde` llega a 1,2-1,34:1 en controles; un círculo de rezo sin marcar casi no se ve al sol.
- `--oro #f4d06f` llega a 1,49:1.
- `#16a34a` y `#d97706` no alcanzan AA en texto chico.
- El foco por `box-shadow` se pierde en `.cal-cell.sel`.
- Hoy y la selección del calendario se ven iguales, y no hay leyenda.

**P9. Marca.** La app y la landing no comparten paleta. El oscuro de la app no tiene el tinte verde de la marca ni del lector «Noche».

### Lo que hay que conservar

- La superficie de lectura Papel/Noche con el dorado reservado para la cartela y ۝. Es el modelo para todo el sistema.
- El SunPath y la tarjeta del próximo rezo con su nombre en Amiri.
- El marcado solo después de que confirma el core, con bloqueo de doble toque.
- La lista `.lista-opciones` con su valor actual y `.guia-chip` con `aria-pressed`.
- El panel «Lectura» como globo u hoja sin velo.
- Los estados de descarga.
- La máquina de guardado (`saveLock`, `editGeneration`).
- NumberInput con búfer.
- Mínimo de 44 px táctiles, inputs de 16 px en el celular, `prefers-reduced-motion`.
- CSS sin `:has()`, container queries, `color-mix`, `:is` ni `inset`.
- El tono delicado de la pausa.

## Principios de la dirección

1. **Una sola marca:** petróleo y dorado sobre crema. El dorado es ornamento y logro, nunca alarma.
2. **Lo sagrado manda.** El texto del Qur’an, los nombres árabes y la cuenta del rezo tienen la mayor jerarquía. La interfaz se retira (menos bordes y menos capas).
3. **Una capa a la vez.** En cada borde de la pantalla hay como máximo una barra contextual, con estados explícitos.
4. **Cada estado tiene su forma visual.** Hay componentes para consultando, vacío, en curso, éxito, parcial y error. Nunca un `<p>` sin clase.
5. **Lo destructivo es consciente.** Se confirma o se puede deshacer, y siempre después de que confirma el core.
6. **La lectura de cada preferencia se ve como la lista de Más.** Se editan en una tarjeta con barra Cancelar/Guardar propia. Las acciones inmediatas tienen su propia forma («Se aplica al instante»).
7. **Una función, un lugar y un nombre.** La jerarquía es la misma en los dos marcos y la vuelta respeta el origen.
8. **chrome80 como contrato:** `max-width`/`min-width` clásicos, `sticky`, `appearance:none` y transforms. Nada de `:has()`, container queries, `color-mix` ni `inset`.

## Plan por etapas

- **Etapa 0. Comprobación (sin código).** Leer el userAgent del WebView en el J7 para decidir sobre `gap` en flex. El usuario decide 4 o 5 pestañas y el vocabulario «Punto de lectura» o «Continuar aquí».
- **Etapa 1. Tokens y componentes base.** Va en `App.css` y `AppearanceSettings`, después de que se fusione el trabajo del lector:
  - tokens de color, tipografía, espaciado, radio y sombra;
  - `--acento-profundo` y `--sobre-acento` en cada paleta;
  - `.boton*`, `.aviso*`, `.etiqueta`, `.chip`, `.segmentado`, `.fila`, `.cargando` y `.esqueleto`;
  - foco con `outline`;
  - `--borde-control`;
  - reemplazar los hexadecimales de Tailwind y los `style={}` inline;
  - definir o eliminar las clases fantasma.

  Cambia poco visualmente y no toca ninguna lógica.
- **Etapa 2. Hoy y Registro (uso diario).**
  - Tarjeta principal con estados (próximo / rezo en curso / Ramadán / en pausa) y franjas de una línea.
  - Cinco estados de fila.
  - Deshacer al desmarcar.
  - Calendario con relleno por estado y leyenda.
  - Racha en una tarjeta.
  - Fila de rezo común a Hoy y Registro.
  - Confirmación en «Terminar».
- **Etapa 3. Navegación y Configuración.**
  - Vuelta según el origen.
  - Grupos como datos (Práctica / Rezos y avisos / Aplicación).
  - Filas que muestran su estado.
  - Widgets solo en Android.
  - Pausa con fila propia y botones rápidos.
  - Tarjeta de preferencia con `.pref-acciones`, que reemplaza el pie global.
  - Avisos de Android reordenados según su estado.
  - Ubicación como flujo.
  - NumberInput con sufijo, ayuda y stepper.
  - Mensajes en línea y `status` que se limpia al navegar.
- **Etapa 4. Qur’an y Árabe.**
  - Barra única inferior con estados (nada → aleya → palabra → recitación).
  - Minirreproductor de una fila.
  - Opciones en globo u hoja con un solo editor «Escucha».
  - Barra superior de una fila en el celular.
  - Glosario sobre `--lectura-*`.
  - Interlineado 2,2.
  - Árabe con tokens de marca, la tarjeta que se da vuelta antes de calificar y «Palabra de hoy» con jerarquía.
  - Si se aprueba, Leer | Aprender.
- **Etapa 5. Marca externa.** Alinear `website/style.css` a petróleo `#0E6F63`, dorado y crema, y publicar un `tokens.css` compartido. Actualizar AGENTS.md, `docs/maquetas/movil/README.md` y `docs/propuesta-arquitectura-informacion.md`.

En cada etapa, cada apartado documenta sus estados antes que sus acciones, como pide la regla de AGENTS.md.

## Dirección de diseño

## Dirección de diseño de Adhani: «Papel y petróleo»

Una app serena, cálida y de lectura, que se sienta pariente del lector Papel/Noche y de la estrella dorada del logo. Pocos bordes, superficies crema, el petróleo para la acción y el dorado solo para el ornamento y los logros.

---
### 1. Paleta (tokens en `:root` y `:root[data-theme="dark"]`)

**Marca:** petróleo `#0E6F63` y dorado del logo, muestreado entre `#B08030` y `#D0A050` (referencia `#C49A45`).

**Claro**
| Token | Hex | Uso |
|---|---|---|
| `--bg` | `#F6F1E7` | fondo crema (antes `#f4f2ee`) |
| `--tarjeta` | `#FFFDF9` | tarjetas, hojas y barras |
| `--elevada` | `#EFE8DA` | chips, campos en lectura, celdas (reemplaza `--chip`) |
| `--borde` | `#E6DDCC` | solo decorativo: separadores de lista |
| `--borde-control` | `#9A8F7C` | contorno de inputs, `.marca`, checks y seg-check (≥3:1) |
| `--texto` | `#1F1D18` | |
| `--texto-suave` | `#5A5347` | rótulos y ayuda |
| `--texto-tenue` | `#6F675A` | metadatos (≥4,5:1 sobre `--bg`) |
| `--acento` / `--acento-solido` | `#0E6F63` | acción, selección, rezado |
| `--acento-profundo` | `#0B4F47` | titulares grandes (próximo rezo, racha); reemplaza `--sidebar` fuera de la barra |
| `--acento-claro` | `#E3F0EB` | fondo de info, selección suave |
| `--sobre-acento` | `#FFFFFF` | texto sobre el acento |
| `--sidebar` | `#0F4A43` | solo la barra lateral |
| `--oro` | `#A88130` | ornamento e indicador no textual (≥3:1): día completo, «guardada», racha, punto de pendiente |
| `--oro-texto` | `#7F611E` | texto dorado (≥4,5:1) |
| `--oro-claro` | `#F4EAD2` | fondo de logro |
| `--sol` | `#C49A45` | arco del SunPath y estrella (decorativo) |
| `--exito` / `--exito-fondo` / `--exito-borde` | `#2E7D4F` / `#E6F2EA` / `#9CCBAE` | |
| `--atencion` / `--atencion-fondo` / `--atencion-borde` | `#8A5A00` / `#FBF0D9` / `#E2C27A` | derivado del dorado, no del ámbar de Tailwind |
| `--error` / `--error-fondo` / `--error-borde` | `#B42318` / `#FBEAE8` / `#F0B8B1` | |

**Oscuro (con tinte verde, de la familia de «Noche»)**
- Superficies: `--bg #0F1716`, `--tarjeta #16211F`, `--elevada #1C2A27`.
- Bordes: `--borde #2B3A37`, `--borde-control #5F7570`.
- Texto: `--texto #ECE8DF`, `--texto-suave #B9B2A5`, `--texto-tenue #9A9486`.
- Acento: se conservan `bright`/`darkWash` de cada paleta. Para el verde, `--acento #4FBFAE`, `--acento-claro #173A35`, `--sobre-acento #062521`, `--acento-profundo #CFEDE6`.
- Dorados: `--oro #D9B45A`, `--oro-texto #E2C276`, `--oro-claro #2E2817`.
- Estados: `--exito #6FCF97`/fondo `#14302A`; `--atencion #E8B65A`/fondo `#2F2614`; `--error #F08A7E`/fondo `#341A18`.

**Acentos de Apariencia.** Cada paleta de `palettes` suma `profundo` y `sobre`. El acento «Ámbar» se reconsidera porque compite con el dorado de marca: proponer al usuario retirarlo o renombrarlo «Terracota» con un tono más rojizo.

**Lector.** Los `--lectura-*` (Papel/Noche) no cambian. `--lectura-ornamento` pasa a derivar de `--oro`/`--sol` y todo lo que aparece dentro del lector (glosario, barra de aleya, minirreproductor, hojas) usa `--lectura-superficie`, `--lectura-borde` y `--lectura-ar`.

---
### 2. Tipografía

**Familias.** Poppins (400/500/600; el 700 solo para cifras grandes) y Amiri Quran para todo el árabe. `font-weight: 650` se elimina.

| Token | Escritorio | Celular | Uso |
|---|---|---|---|
| `--t-xs` | 12 | 12 | etiquetas y metadatos (nada por debajo de 12) |
| `--t-sm` | 13 | 13 | ayuda y rótulos de fila |
| `--t-base` | 14 | 15 | texto y valores |
| `--t-md` | 16 | 16 | títulos de fila e inputs (16 en el celular evita el zoom) |
| `--t-lg` | 19 | 19 | títulos de tarjeta y de pantalla |
| `--t-xl` | 24 | 24 | cuentas regresivas y cifras de racha |
| `--t-display` | 44 | 40 | nombre del próximo rezo |

**Pesos.** 400 texto, 500 rótulos y navegación, 600 títulos y botones.

**Árabe.**
- `--ar-inline` 20: nombre del rezo, palabra del día.
- `--ar-lector` 30 en el celular y 34 en escritorio, con `line-height` 2,2 en el celular y 2,4 en escritorio.
- `--ar-tarjeta` 44: flashcard.
- `--ar-display` 120: acompañamiento.

Las cifras van siempre con `tabular-nums`.

---
### 3. Espaciado, radios y sombras

**Espaciado en base 4.** `--e-1 4`, `--e-2 8`, `--e-3 12`, `--e-4 16`, `--e-5 24`, `--e-6 32`.
- Padding de tarjeta: 16 en el celular, 20 en escritorio.
- Separación entre tarjetas: 12 en el celular, 16 en escritorio.
- Márgenes de página: 16 en el celular y 32 en escritorio.

**Radios.**
- `--r-sm 8`: campos, botones y celdas del calendario.
- `--r-md 12`: chips cuadrados, globos y avisos.
- `--r-lg 20`: tarjetas y hojas inferiores (las esquinas de arriba).
- `--r-full`: etiquetas, chips de selección y las píldoras de Acompañar.

**Sombras.**
- `--sombra-1`: `0 1px 2px rgba(31,29,24,.06), 0 1px 1px rgba(31,29,24,.04)`, para tarjetas en claro (que además se distinguen por el fondo y no llevan borde).
- `--sombra-2`: `0 6px 18px rgba(31,29,24,.12)`, para globos, glosario y minirreproductor.
- `--sombra-3`: `0 18px 48px rgba(31,29,24,.22)`, para hojas y diálogos.

En oscuro, las sombras usan `rgba(0,0,0,.4/.5/.6)` y las tarjetas llevan un borde de 1 px `--borde`.

**Foco.** `outline: 2px solid var(--acento); outline-offset: 2px` en `button`, `a`, `summary`, `[tabindex]`, `input`, `select` y `.quran-aya`. No usar `box-shadow` para el foco.

---
### 4. Componentes base (sin `:has()`; las variantes van por clase)

- **`.boton`**: alto 40 en escritorio y 44 en el celular, radio `--r-sm`, 600, padding 0 16, ícono de 18 a la izquierda. Un solo `:disabled { opacity:.45; cursor:default }`.
  - `--primario`: fondo `--acento-solido`, texto `--sobre-acento`. Uno por tarjeta y estado.
  - `--secundario`: borde 1 px y texto `--acento`, sin fondo. Reemplaza edit, secondary y test.
  - `--texto`: el link-button actual.
  - `--peligro`: texto `--error` y borde `--error-borde`. Para «Eliminar audio», «Desvincular» y «Desmarcar».
  - `--icono`: cuadrado de 44.
  - `.guardar` y `.test` quedan como alias mientras se migra.
- **`.aviso`** (`--info|--exito|--atencion|--error`): fondo del estado, borde izquierdo de 3 px en el color del estado, radio `--r-md`, ícono de lucide de 18, título en 600, texto en `--t-sm`, acción opcional `.boton--texto` a la derecha («Reintentar», «Revisar permisos»). `role="alert"` solo para error y atención; `role="status"` para el resto. Tiene una variante **`.franja`** de una línea (40-48 px) para Hoy.
- **`.cargando`**: spinner de 16 px con texto en `--texto-suave`. **`.esqueleto`**: 2 o 3 barras en `--elevada` con pulso, que se desactiva con reduced-motion. Distinguen «consultando» de «vacío».
- **`.etiqueta`**: badge no interactivo, `--r-full`, 12/500, padding 2 10. Variantes: neutra, acento, éxito, atención, error y oro.
- **`.chip`**: seleccionable, alto 36 en escritorio y 44 en el celular, `--r-full`, con `aria-pressed`. Activo: fondo `--acento-claro`, borde y texto en acento, con un check.
- **`.segmentado`**: un único control de pestañas, fondo `--elevada` y segmento activo `--tarjeta` + `--sombra-1`. Reemplaza `.arabic-tabs` y `.arabic-subtab`.
- **`.fila`** (heredera de `.lista-opciones`): alto mínimo 52, ícono de 24 opcional, rótulo en `--t-md`, valor en `--t-sm` `--texto-suave` a la derecha o debajo si tiene más de 24 caracteres, chevron. Variantes:
  - `.fila-switch`: switch hecho con un checkbox `appearance:none` de 44×26.
  - `.accion-inmediata`: con verbo o switch y la nota «Se aplica al instante».
  - `.pref-fila`: par rótulo/valor de solo lectura.
- **`.tarjeta-pref`** (reemplaza `.panel`): radio `--r-lg`, `--sombra-1`, sin borde en claro. La cabecera lleva el título en `--t-lg` y a la derecha `✎ Editar` (`.boton--texto`, siempre con el mismo texto) o la etiqueta «✓ Guardado» durante 4 s.
  - **Lectura:** lista de `.pref-fila`, de 4 a 5 como máximo, más un `<details>` «Detalles».
  - **Edición:** borde de 2 px en `--acento` y, como último hijo, **`.pref-acciones`** `position:sticky; bottom:0` con fondo `--tarjeta` y borde superior. A la izquierda el estado («Sin cambios», «● Cambios sin guardar» con el punto en `--oro`, «Guardando…», o el error con `.aviso--error` compacto); a la derecha [Cancelar] secundario y [Guardar] primario, siempre visible y deshabilitado sin cambios. En el celular, `.App-root.editando` oculta la barra inferior y aplica `env(safe-area-inset-bottom)`.
  - **Bloqueada por otra edición:** en vez de un botón gris, la línea «Terminá de editar «X» para cambiar esto · Ir a la edición».
- **`.campo-numero`** (sobre NumberInput, la regla de búfer no cambia): sufijo de unidad dentro del campo, ayuda automática «Entre 5 y 120 min», aviso de recorte tras el blur («Se ajustó a 120, el máximo»). Variante `--stepper` con − y + de 44. Para valores con signo, `type="text"` + `inputMode="decimal"` y un botón ±.
- **`.hoja`** (celular) y **`.globo`** (escritorio, junto a su botón): sin velo para las preferencias de lectura y con velo para las confirmaciones. Esquinas `--r-lg`, `--sombra-3`, asa de 4×36. Las confirmaciones ponen el foco en la acción segura («Seguir con 2:7», «Seguir rezando», «Cancelar»).
- **`.deshacer`**: aviso inferior de 5 s sobre la barra de navegación, con «Fajr desmarcado · Deshacer». Aparece solo después de la confirmación del core; Deshacer tiene sus propios estados «Restaurando…» y error.
- **`.estado-hero`**: ícono de 32, una frase de estado en `--t-md`/600, la acción principal de ese estado y luego `<details>` con las `.pref-fila`. Para Respaldo, Actualizaciones y la descarga de una sura.
- **`.marca`** (círculo de rezo de 24 con área de 44). Estados:
  - rezado: relleno `--acento` con ✓ en `--sobre-acento`;
  - en curso: anillo de 2 px `--acento` y «Ahora · tocá para marcar»;
  - pasado sin marcar: anillo `--atencion-borde` y «Sin marcar»;
  - siguiente: sin círculo, con la hora en 600 y la etiqueta «Siguiente»;
  - todavía no: punteado `--borde-control`, deshabilitado;
  - guardando: spinner dentro del círculo.

---
### 5. Patrones de pantalla

**Hoy** (orden fijo; objetivo comprobable: en 360×640 se ven al menos 2 rezos sin desplazar, en cualquier estado)
1. Cabecera: fecha civil · hijri (enlaza al calendario) · ciudad.
2. Una sola `.franja`, la más grave: permisos (atención) > error de horarios > pausa (neutra con BellOff, «Sin Adhan hasta el jueves 31 · Ver»).
3. **Tarjeta principal** con estados:
   - **A, rezo en curso sin marcar:** «Ahora: Asr · desde 16:40», [Marcar Asr] primario, [Rezar con guía] secundario, y «Después: Maghrib 19:42 · faltan 2 h 3 min».
   - **B, próximo:** el diseño actual, con el nombre a 44, el árabe en Amiri dorado (`--oro-texto`) y la cuenta.
   - **C, Ramadán activo:** la cuenta pasa a iftar o imsak, una línea «Imsak 04:52 · Iftar 20:12» y la etiqueta Suhur (neutra) / Ayunando (acento) / Iftar cumplido (oro). El próximo rezo baja a una línea secundaria.
   - **En pausa:** etiqueta BellOff dentro de la tarjeta.
   - También: calculando (esqueleto), error con Reintentar, y sin próximos.

   El SunPath baja a unos 70 px cuando la tarjeta tiene contenido extra. Desaparecen `.rezo-ahora` y la tarjeta de Ramadán como tarjetas sueltas.
4. **Rezos de hoy:** cabecera «3 de 5» + `.etiqueta` «Racha 6 días ›» que lleva a Registro; filas con `.marca`; con 5 de 5, «Día completo» con estrella `--oro` y la barra en dorado.
5. Secundarios en una grilla de 2: Qibla y Palabra del día (árabe en `--ar-inline` y `--oro-texto`).

En escritorio, desde `min-width: 1000px`, dos columnas: tarjeta principal | rezos de hoy, y los secundarios abajo.

**Registro.** Tarjeta de racha (cifra `--t-xl` en `--acento-profundo`, «días seguidos» y tira de 7 puntos); el indicador de actualización va como ícono y no desplaza nada.
- Calendario titulado «Corregir días anteriores», con el mes completo («Diciembre 2026»).
- Celdas: completo con relleno `--acento` y número en `--sobre-acento`; parcial con fondo `--acento-claro` y «3/5» en 10 px debajo del número; vacío pasado sin relleno; futuro en texto tenue.
- Hoy: punto inferior. Selección: borde de 2 px `--acento-profundo`.
- Leyenda: ● Completo ◐ Parcial ○ Sin registro.
- El detalle del día usa la misma fila de rezo que Hoy. Desmarcar un día pasado abre una hoja de confirmación.

**Lector del Qur’an** (celular)
- **Barra superior de una fila:** [título ▾ con el nombre árabe pequeño debajo y «Aleya X de N» como subtítulo] … [عA] [⋯]. El progreso va como línea de 2 px en el borde inferior.
- **Una sola capa inferior** con estados: *nada* (solo la barra de la app, que se oculta al bajar y aparece al subir), *aleya seleccionada* (fila de 52 px: referencia + Escuchar · Marcar · Aquí voy, con rótulo de 11 px bajo el ícono y ✕), *palabra* (ficha del glosario que reemplaza a la fila), *recitación* (minirreproductor de una fila: referencia que suena · Pausar/Reanudar · Siguiente · ⋯).
- **La aleya es el único lugar para empezar a escuchar.** Si otra aleya está sonando, se abre una confirmación con el foco en «Seguir con 2:7».
- «Retomar» y «Seguir la recitación» van en la pastilla flotante.

**Opciones de recitación.** Hoja o globo sobre `--lectura-*`, con tres secciones:
- **Escucha:** resumen «Volumen 80 % · 1x · Toda la sura» y un solo Editar con borrador.
- **Sin conexión:** `.estado-hero` de la descarga.
- **Fuentes:** enlace al panel de fuentes.

**Árabe coránico**
- Colores de marca: racha en `--oro`, dominadas en acento, «A repasar» con contorno neutro y sin rojo.
- Flashcard con dos estados. Frente: palabra, altavoz y [Mostrar significado]. Dorso: significado, aleya y las tres calificaciones.
- «Palabra de hoy» con una línea de métricas y [Repasar] visible en la primera pantalla.

**Navegación**
- **Celular:** 4 pestañas, Hoy · Registro · Qur’an · Más (sujeto a la decisión del usuario).
- **Escritorio:** Hoy, Registro, Qur’an; luego el grupo «Práctica» (Guía del rezo, Qibla, Calendario islámico) separado; Configuración abajo.
- **Más:** grupos definidos como datos («Práctica», «Rezos y avisos», «Aplicación»), de 4 a 5 filas cada uno, con el valor de estado de cada fila y «Consultando…» mientras no responde el core.
- **Subpantallas:** guardan el origen. La flecha y el atrás de Android vuelven a él («Volver a Hoy»), y la barra resalta la pestaña de origen.

**Configuración**
- Toda subpantalla es un conjunto de `.tarjeta-pref` y `.accion-inmediata`.
- Los mensajes aparecen en el bloque que los produjo.
- `status` se limpia al navegar.

**Tono editorial.**
- Español rioplatense, como ya se usa.
- Una línea de ayuda por campo, solo si cambia la decisión.
- Las explicaciones largas van en `<details>` «Cómo funciona».
- Nada de jerga («core», «schema») en la interfaz.
- Los nombres de rezos y métodos se revisan con el vault de Islam.

## Maquetas

- `01-sistema-y-hoy.html`: sistema visual, Hoy y Registro.
- `02-quran-y-arabe.html`: lector, recitación y Árabe coránico.
- `03-navegacion-y-configuracion.html`: navegación y Configuración.

## Etapa 1 — implementada

**Hecho** (`src/App.css`, `AppearanceSettings.tsx` y cambios de marcado sin lógica):
- Tokens en `:root` y `:root[data-theme="dark"]`: paleta «Papel y petróleo» (crema, `--elevada`, `--borde` decorativo, `--borde-control`, dorados `--oro`/`--oro-texto`/`--oro-claro`/`--sol`, `--exito`/`--atencion`/`--error` con fondo y borde), escala `--t-*` y `--ar-*`, espaciado `--e-*`, radios `--r-sm|md|lg|full` y sombras `--sombra-1..3`. Ajustes respecto a la tabla para cumplir contraste: `--borde-control #8C8170` (≥3:1 también sobre `--bg` y `--elevada`) y `--exito #2B774B` (≥4,5:1 sobre `--exito-fondo`). En el celular (`max-width: 720px` y `.App-root.mobile`) cambian `--t-base`, `--t-display`, `--alto-control` y `--alto-chip`.
- Cada paleta de Apariencia suma `deep`/`darkDeep` (`--acento-profundo`) y `on`/`darkOn` (`--sobre-acento`). El Verde usa los valores de la maqueta (`bright #4FBFAE`, `darkWash #173A35`, `sidebar #0F4A43`).
- Componentes base: `.boton` (`--primario`, `--secundario`, `--texto`, `--peligro`, `--icono`, `--bloque`), `.aviso` (`--info`, `--exito`, `--atencion`, `--error`, `--neutra`, `--compacto`, `.franja`), `.etiqueta*`, `.chip`, `.segmentado`, `.lista`/`.fila`/`.switch`/`.pref-fila`, `.cargando` con `.spinner` y `.esqueleto`. El primario usa `--acento` + `--sobre-acento` (en oscuro, `--acento-solido` con texto oscuro no tendría contraste).
- Alias: `.secondary-button`, `.edit-button` y `button.test` → secundario; `.guardar` y `.primary-button` (antes sin definir) → primario; `.link-button` con tokens. Los `<p>`/`<div role="alert">` sin clase se ven como `.aviso--error` hasta migrar. Se definieron `aviso-inline`, `ramadan-referencia` y `campo-imsak`.
- Foco con `outline` en todos los controles (regla de `:focus-visible` aparte, que chrome80 descarta). `.cal-cell.sel` ya no usa el anillo de foco.
- Sin `font-weight: 650`; el 700 queda solo para cifras. Tamaños de fuente latinos reducidos a la escala (quedan en px solo las muestras del panel «Lectura» y los tamaños árabes del lector y de la guía). Radios reducidos a los cuatro tokens.
- Hexadecimales de Tailwind (avisos y badges de Android, Árabe, permisos) reemplazados por tokens. `style={}` triviales movidos a clases; quedan solo los dinámicos (anchos de progreso y muestras de color).
- `.lista-opciones`/`.marca`/`.seg-check`/inputs usan `--borde-control`; titulares grandes, `--acento-profundo`; el árabe del próximo rezo, `--oro-texto`.

**Pendiente:**
- `--lectura-*` sin cambios: `--lectura-ornamento` conserva su valor porque `--oro` claro (#A88130) baja a 3,1:1 sobre `--lectura-bg`.
- Migrar el marcado de cada apartado a `.boton`, `.aviso`, `.fila`, `.tarjeta-pref` y `.marca` nueva (etapas 2 a 4); `.arabic-tabs`/`.arabic-subtab` → `.segmentado` (etapa 4).
- Decisión del usuario sobre el acento «Ámbar» (compite con el dorado de marca).
- Revisión nativa en WebKitGTK, Windows y el J7.

## Etapa 5 — implementada

**Hecho** (solo `website/`):
- `website/tokens.css`: copia de los tokens de `src/App.css` (paleta Verde, claro y oscuro por `prefers-color-scheme`), tipografía `--fuente` (Poppins 400–700) y `--fuente-ar` (Amiri Quran), escalas `--t-*`/`--ar-*`, espaciado, radios y sombras. Lo cargan `index.html`, `privacidad.html` y `privacidad/index.html` antes de `style.css`. Si cambia un token en la app, cambiarlo también allí.
- Fuentes locales en `website/assets/fonts/` (las mismas woff2 de la app y `AmiriQuran.ttf` con su OFL). Se retiró Google Fonts y Playfair Display: los títulos van en Poppins 600.
- `style.css`: las variables de la landing son alias de los tokens (esmeralda, ámbar y «obsidiana» retirados). Petróleo para acción, selección y puntos del carrusel; dorado solo como ornamento (separador del hero, bismillah, ornamentos de la cita, marco del video y miniatura «play», árabe del próximo rezo). Las superficies siempre oscuras (header, hero con video, widget, terminal, modal) usan `--noche-*` con tinte petróleo. En oscuro, las bandas `tone-b` ya no se invierten a arena clara.
- Contraste AA: texto 4,6–15:1 en los dos temas; botón primario 6,1:1 (claro) y 7,3:1 (oscuro); CTA del hero 7,3:1; textos del hero ≥5:1 sobre el velo del video. El encabezado del escaparate y «Tocá para ver tu próximo rezo» pasaron a texto claro, porque están sobre el velo oscuro también en el tema claro.
- Foco: `outline` de 2 px en `--acento` (en `--noche-acento` sobre superficies oscuras); se quitó el anillo por `box-shadow` del campo manual.
- El selector de acento del escaparate usa las paletas de Apariencia (`solid` en claro y `bright` en oscuro).
- Correcciones de diseño: los botones de descarga ya no recortan el texto en dos líneas (altura mínima, no fija), el ﷽ entra en 390 px y, en una columna, las flechas del carrusel no tapan el título.
- Sin cambios en los textos, las URL de descarga, `releases.js` ni los videos.

**Pendiente:**
- Actualizar AGENTS.md, `docs/maquetas/movil/README.md` y `docs/propuesta-arquitectura-informacion.md` (fuera del alcance de esta pasada).
- Falta incluir la licencia OFL de Poppins junto a las woff2 (la app tampoco la incluye).
- `scripts/serve-website.mjs` sirve `.woff2`/`.ttf` como `application/octet-stream`. Chrome lo acepta; conviene sumar los tipos MIME.
- Revisión en Safari/Firefox y del foco con teclado en un navegador real. Las capturas headless no muestran `:focus-visible`.
