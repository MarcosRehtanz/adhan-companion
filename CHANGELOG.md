# Changelog

Todos los cambios notables de este proyecto se documentarán en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/) y este proyecto se adhiere a [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Agregado
- Análisis completo palabra por palabra de las **suras 4 a 9** (An-Nisāʾ, Al-Māʾida, Al-Anʿām, Al-Aʿrāf, Al-Anfāl y At-Tawba: 871 aleyas, 16.652 palabras) con sentido en la aleya, iʿrāb y sintaxis. El Diccionario pasa a 2466 palabras y 1016 raíces; la ficha de diccionario de las suras 10–114 trae significado en el 91,3 % de las palabras.
- La transliteración de cada palabra del Diccionario sale de la forma que da su significado («رَبّ» = «Señor», *rabbi*).

### En desarrollo
- Conexión MQTT con el nodo de hardware ESP32.

---

## [v0.2.6] - 2026-12-30

### Agregado
- Análisis completo palabra por palabra de **Āl ʿImrān** (sura 3, 200 aleyas, 3.481 palabras): sentido en la aleya, iʿrāb y sintaxis en el lector; el Diccionario pasa a 1442 palabras y 697 raíces.

---

## [v0.2.5] - 2026-12-30

### Agregado
- Lector: **todas las suras** tienen sus palabras tocables. Fuera de Al-Fātiḥa y Al-Baqara se muestra una ficha de diccionario (significado del lema cuando ya está en el Diccionario, raíz, categoría, morfología y partes según el Quranic Arabic Corpus). La basmala de cada sura muestra el análisis de 1:1.
- Diccionario: cada palabra indica cuántas veces aparece en todo el Qur’an.

---

## [v0.2.4] - 2026-12-30

### Agregado
- **Diccionario** en Qur’an (Leer | Aprender | Diccionario): búsqueda en árabe, transliteración o español; fichas por palabra y por raíz con todas sus apariciones y el análisis de cada una. Cubre Al-Fātiḥa y Al-Baqara (1154 palabras, 587 raíces).
- Lector: en Al-Fātiḥa y Al-Baqara, cada palabra está subrayada y un toque muestra su análisis (significado, raíz, morfología, iʿrāb y sintaxis de la aleya), con «Ver en el diccionario».

---

## [v0.2.3] - 2026-12-29

### Añadido
- **Rediseño completo** de la app y la landing: paleta petróleo + dorado, navegación de 4 pestañas (Árabe dentro de Qur’an como Leer | Aprender), Hoy por estado, Registro con leyenda, Configuración en tarjetas.
- **Lector del Qur’an:** en «Solo árabe» la traducción ya no aparece; la aleya tocada muestra una barra compacta con su referencia y sus acciones.
- **Escucha consciente:** con una recitación en curso, escuchar otra aleya pide confirmación; la aleya que suena ofrece Pausar/Reanudar. «Escuchar aleya» de Árabe coránico también pregunta antes de cortar la recitación.
- **Opción «Al escuchar»:** toda la sura o solo la aleya elegida (escritorio y Android).

### Corregido
- Ícono de Android con el logo de Adhani (seguía la luna creciente anterior).
- Un Asr o Isha marcado «unido» ya no se desmarca al llegar su horario; marcar pide el estado explícito y una vista atrasada no invierte la marca.
- El sync ya no puede subir un registro vacío si el local no se puede leer; resolver un conflicto no pisa cambios hechos mientras esperaba.
- Rezos después de medianoche (latitudes altas): próximo rezo, marcado y Adhan correctos; horarios sin «HH:60».
- La pausa ya no registra rezos como «perdidos» al recalcular.
- Un sync en segundo plano ya no borra una edición abierta de la configuración.
- Estados de interfaz: pausa, avisos de Android, respaldo de Google, registro, actualizaciones, guía y Árabe coránico (consulta, error y reintento explícitos).
- Modo Ramadán en Android: los avisos de imsak/iftar se muestran como solo de escritorio.

### Seguridad
- CSP activa en el WebView; nombre de muecín validado; el `.deb` se verifica de nuevo dentro del paso con privilegios y la AppImage se verifica contra `SHA256SUMS`.
- El refresh token de Google queda excluido de los respaldos de Android.
- Actions de CI fijadas por SHA y Dependabot para mantenerlas.

- Ver [notas completas de la versión v0.2.3](docs/releases/v0.2.3.md).

---

## [v0.2.2] - 2026-12-14

### Corregido
- **Logotipo sin fondo blanco en escritorio:** eliminación del recuadro y fondo blanco residual en `.logo` (`src/App.css`) para integrar el isotipo transparente de Adhani sobre la barra lateral.
- Ver [notas completas de la versión v0.2.2](docs/releases/v0.2.2.md).

---

## [v0.2.1] - 2026-12-07

### Añadido
- **APK universal para Android (`Adhan-Companion_0.2.1_android-universal.apk`):** ensamblado, alineado (`zipalign`) y firmado con soporte conjunto `arm64-v8a` + `armeabi-v7a` en GitHub Releases, manteniendo los APK individuales en `android-update.json` para el actualizador interno.
- **Identidad visual «Adhani» y nuevo logo:** nombre visible actualizado en escritorio y Android (conservando identificadores y rutas de datos), corrección geométrica de la letra **A** del isotipo y regeneración de todos los iconos de la aplicación y la landing page.
- Ver [notas completas de la versión v0.2.1](docs/releases/v0.2.1.md).

---

## [v0.2.0] - 2026-11-29

### Añadido
- **Módulo «Árabe coránico» (Aprender el vocabulario del Sagrado Corán):**
  - **Ubicación:** disponible en **Más → Árabe coránico** (Android y pantallas compactas de hasta 720 px) y en **Configuración → Árabe coránico** (escritorio).
  - **Palabra del día:** término determinista diario con caligrafía, transliteración fonética, significado en español, referencia coránica, pronunciación de voz y guardado en favoritos.
  - **Ruta de estudio por niveles:** alfabeto árabe de 28 letras con valores fonéticos, signos de vocalización (*harakat* y *tanwin*), niveles de vocabulario estructurado (Salat/rezo diario, palabras más frecuentes del Corán y expresiones litúrgicas) con barras de progreso y conteo de términos aprendidos.
  - **Sistema de repaso con Flashcards:** tarjetas interactivas con giro animado 3D frente/dorso, autoevaluación («Aún aprendiendo», «Casi dominado», «¡Lo sé bien!»), racha diaria y persistencia local sin conexión.
- **Integración interactiva con el Lector del Qur’an:**
  - Tokenización y detección de vocabulario clave en el texto sagrado con resaltado visual.
  - Glosario contextual interactivo al tocar una palabra en cualquier aleya (con significado, audio y guardado en favoritos).
  - Navegación bidireccional inmediata («Abrir en el Qur’an») desde la palabra del día o la ruta de estudio hasta la aleya correspondiente en el lector con scroll automático.
- **Tarjeta de estudio destacada en «Hoy»:**
  - Pantalla principal con tarjeta de la palabra árabe del día y botón directo a la sección de aprendizaje.
- **Tipografía moderna Poppins (100% offline):**
  - Incorporación de la familia tipográfica *Poppins* (400, 500, 600, 700) en formato WOFF2 local para toda la interfaz en español.
- Ver [notas completas de la versión v0.2.0](docs/releases/v0.2.0.md).

---

## [v0.1.27] - 2026-11-27

### Corregido
- **Blindaje del sistema de avisos y alarmas en Android:**
  - **Notificación persistente (no se auto-destruye):** al finalizar el audio del rezo (o tras el tono discreto de 10 s), la notificación ya no se borra con `STOP_FOREGROUND_REMOVE`. Permanece en la bandeja del sistema hasta que el usuario la marque o descarte, evitando que el aviso desaparezca si el usuario no tenía el teléfono en la mano en esos 10 segundos.
  - **Nuevo canal prioritario con sonido y vibración (`prayer_v2`):** creación del canal con `IMPORTANCE_HIGH`, sonido de alarma del sistema y patrón háptico doble (`[0, 600, 250, 600, 250, 600]`). Reemplaza el canal silenciado anterior que dependía únicamente de la reproducción en segundo plano.
  - **Motor de vibración nativo (`Vibrator` / `VibratorManager`):** vibración física sincronizada con la reproducción del tono o Adhan, garantizando alerta incluso con el volumen multimedia bajo o el teléfono silenciado.
  - **Cumplimiento estricto de Android 14+ / SDK 36:** especificación de `FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK` en `startForeground` de `PrayerAudioService` y `QuranAudioService`, previniendo excepciones `MissingForegroundServiceTypeException` o abortos en segundo plano.
  - **Doble seguro (Fallback garantizado):** captura de excepciones al arrancar servicios en segundo plano (`startForegroundService`); ante cualquier bloqueo de ahorro de energía de Xiaomi/MIUI o Android, se emite inmediatamente una notificación de alta prioridad con sonido y vibración.
  - **Tolerancia temporal a microsegundos de reloj:** ampliación de la ventana de entrega en `PrayerAlarms.deliver()` (`diff >= -30000L`) para tolerar despertares anticipados de la CPU o jitter sin descartar el aviso.
  - **Nuevo asistente visual de permisos y botón de prueba («🔔 Probar aviso y sonido ahora»):** rediseño completo de `AndroidAlerts.tsx` con lista de verificación clara (Notificaciones, Alarmas exactas y Batería Xiaomi/Samsung), feedback en vivo y botón para verificar en 3 segundos el sonido, vibración y notificación fija.
  - **Tarjeta de advertencia destacada en «Hoy» (`Today.tsx`):** aviso visual en la pantalla principal si faltan permisos del sistema o los avisos están desactivados, con botón directo de resolución en un toque.
- **Regla de entradas numéricas y edición fluida (`NumberInput`):** corrección en el input de días de pausa de avisos (menstruación o viajes), adelanto de Imsak, preavisos, recordatorios y coordenadas donde no se permitía borrar el número completo al estar en foco (quedando trabado en `1` o `0`). Se incorpora el componente reutilizable `NumberInput` con búfer de texto local y saneamiento/ajuste de límites en `onBlur`.

---

## [v0.1.26] - 2026-11-15

### Añadido
- **Ganchos personalizados en el instalador y desinstalador de Windows (NSIS):** incorporación de `src-tauri/windows/hooks.nsh` con la macro `KillAdhanCompanion` ejecutada en `.onInit` y `un.onInit` (`taskkill /F /IM ... /T`), resolviendo de raíz el bloqueo *"Failed to kill Adhan Companion"* al actualizar o desinstalar la app tray-first en Windows.
- **Suite de verificación de ciclo de vida en CI:** nuevo paso automatizado en `.github/workflows/release.yml` sobre runners reales `windows-2025-vs2026` que valida instalación limpia, actualización sobre proceso activo y desinstalación completa sin dejar residuos.
- Ver [notas completas de la versión v0.1.26](docs/releases/v0.1.26.md).

---

## [v0.1.25] - 2026-11-14

### Añadido
- **Reloj en tiempo real (`TextClock`) en widgets de Android:** integración del reloj del sistema en las cabeceras de los widgets 4×2 y 4×1 con cero impacto en la batería.
- **Actualización automática periódica y configurable:** nueva estructura `WidgetConfig` con intervalos de 1 min, 5 min, 15 min o inteligente, y alarmas RTC exactas con `AlarmManager`.
- **Nuevo panel «Widgets de inicio»:** pantalla en configuración para personalizar frecuencia y visualización del reloj con persistencia y sincronización.
- **Previsualizaciones en el selector de widgets:** recursos PNG en todas las densidades de pantalla (`mdpi` a `xxxhdpi`) y `previewLayout`.
- **Corrección de recorte vertical en Android:** pesos flexibles (`layout_weight="1"`) y espaciados optimizados para evitar cortes en pantallas compactas.
- Ver [notas completas de la versión v0.1.25](docs/releases/v0.1.25.md).

---

## [v0.1.24] - 2026-11-13

### Añadido
- **Ubicación de alta precisión por GPS nativo en Android y desktop:** lectura directa de coordenadas geográficas mediante APIs nativas de geolocalización.
- **Geocodificación inversa automática:** resolución del nombre de localidad sin requerir servicios de pago de terceros.
- Ver [notas completas de la versión v0.1.24](docs/releases/v0.1.24.md).

---

## [v0.1.23] - 2026-11-13

### Añadido
- **Widgets solares nativos para la pantalla de inicio en Android:** widget completo (4×2) con representación del arco solar y tiempos restantes, y widget compacto (4×1).
- **Logotipo oficial integrado:** incorporación de la identidad visual oficial en lanzadores y sistema operativo.
- Ver [notas completas de la versión v0.1.23](docs/releases/v0.1.23.md).

---

## [v0.1.22] - 2026-11-12

### Corregido
- **Flujo de autenticación OAuth en Android:** corrección de verificación de certificados raíz con `webpki-roots`, estabilización del intercambio de tokens y eliminación del bucle de redirección en navegadores móviles.
- Ver [notas completas de la versión v0.1.22](docs/releases/v0.1.22.md).

---

## [v0.1.21] - 2026-11-09

### Corregido
- Robustez en la autorización de Google Drive en Android 14 (validación de parámetro `state` y gestión de intents de retorno).
- Ver [notas completas de la versión v0.1.21](docs/releases/v0.1.21.md).

---

## [v0.1.20] - 2026-11-08

### Añadido
- **Sincronización automática periódica en segundo plano con Google Drive:** respaldo diferido con guard atómico `EnVuelo` y debounce de 90 segundos entre plataformas.
- Ver [notas completas de la versión v0.1.20](docs/releases/v0.1.20.md).

---

## [v0.1.19] - 2026-11-02

### Mejorado
- Unificación del esquema de credenciales OAuth de Google Drive entre Android y escritorio mediante `build.rs`.
- Ver [notas completas de la versión v0.1.19](docs/releases/v0.1.19.md).

---

## [v0.1.18] - 2026-11-02

### Añadido
- **Respaldo y sincronización con Google Drive en Android (Wave 2):** módulo central desacoplado `sync_core.rs` (1.476 líneas) con fusión en tres vías de configuración, unión append-only del registro de rezos por timestamp y respaldo en `appDataFolder`.
- Ver [notas completas de la versión v0.1.18](docs/releases/v0.1.18.md).

---

## [v0.1.17] - 2026-10-27

### Añadido
- **Consentimiento de permisos guiado en Android:** interfaz explicativa para permisos de notificaciones y alarmas exactas (`SCHEDULE_EXACT_ALARM`).
- Ver [notas completas de la versión v0.1.17](docs/releases/v0.1.17.md).

---

## [v0.1.16] - 2026-10-25

### Añadido
- **Seguimiento y acompañamiento de rezos:**
  - Recordatorio «¿Ya rezaste X?» configurable de 5 a 120 minutos tras el inicio del rezo si no ha sido marcado.
  - Pausa de avisos temporal de 1 a 60 días para viajes o circunstancias personales.
  - Guía completa de la salat con fórmulas en árabe, transliteración y traducción al español.
- Ver [notas completas de la versión v0.1.16](docs/releases/v0.1.16.md).

---

## [v0.1.15] - 2026-10-22

### Mejorado
- Optimización de latencia: el marcado de rezos responde de forma inmediata en la interfaz mientras se confirma la persistencia en el core.
- Ver [notas completas de la versión v0.1.15](docs/releases/v0.1.15.md).

---

## [v0.1.14] - 2026-10-21

### Añadido
- Nuevo panel de lectura en el lector del Qur'an con ajuste de tamaño tipográfico e idioma (árabe, español o ambos).
- Ver [notas completas de la versión v0.1.14](docs/releases/v0.1.14.md).

---

## [v0.1.13] - 2026-10-21

### Mejorado
- Rediseño responsivo unificado para pantallas táctiles de escritorio y dispositivos móviles: barra inferior en pantallas de hasta 720px y barra lateral en escritorio.
- Ver [notas completas de la versión v0.1.13](docs/releases/v0.1.13.md).

---

## [v0.1.12] - 2026-10-21

### Añadido
- Actualizador integrado desde la interfaz para Windows (ejecución de setup con `/P /UPDATE /R`) y Linux (`pkexec apt-get install` verificando `SHA256SUMS`).
- Ver [notas completas de la versión v0.1.12](docs/releases/v0.1.12.md).

---

## [v0.1.11] - 2026-10-21

### Añadido
- Recitación del Qur'an de Shahriar Parhizgar en Android con servicio en segundo plano `QuranPlayer.kt`, control de notificaciones y detención previa a la llamada al Adhan.
- Ver [notas completas de la versión v0.1.11](docs/releases/v0.1.11.md).

---

## [v0.1.10] - 2026-10-20

### Corregido
- Resolución de enlaces cortos de Google Maps en Android sin requerir curl.
- Mayor precisión del pin respecto al centro del mapa.
- Presentación oficial de la versión para Android.
- Ver [notas completas de la versión v0.1.10](docs/releases/v0.1.10.md).

---

## [v0.1.9] - 2026-10-20

### Añadido
- Recitación de Parhizgar para Linux y Windows con descarga de suras sin conexión.
- Publicación de los primeros APKs oficiales ARMv7 y ARM64 firmados en modo release.
- Ver [notas completas de la versión v0.1.9](docs/releases/v0.1.9.md).

---

## [v0.1.8] - 2026-10-18

### Añadido
- Próximo rezo nocturno: avance continuo hacia el Fajr del día siguiente tras Isha.
- Importación de ubicación por enlaces de Google Maps.
- Avisos discretos por rezo (adhan o tonos breves).
- Calendario islámico tabular con ajuste de fecha hijri.
- Lector del Corán offline con traducción al español y fuentes árabes.
- Ver [notas completas de la versión v0.1.8](docs/releases/v0.1.8.md).

---

## [v0.1.7] - 2026-10-18

### Añadido
- Rediseño de la interfaz en secciones: Hoy, Horarios, Adhan y avisos, Registro y Sistema.
- Primer instalador empaquetado para Windows (NSIS).
- Ver [notas completas de la versión v0.1.7](docs/releases/v0.1.7.md).

[Unreleased]: https://github.com/MarcosRehtanz/adhan-companion/compare/v0.1.26...HEAD
[v0.1.26]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.26
[v0.1.25]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.25
[v0.1.24]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.24
[v0.1.23]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.23
[v0.1.22]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.22
[v0.1.21]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.21
[v0.1.20]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.20
[v0.1.19]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.19
[v0.1.18]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.18
[v0.1.17]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.17
[v0.1.16]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.16
[v0.1.15]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.15
[v0.1.14]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.14
[v0.1.13]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.13
[v0.1.12]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.12
[v0.1.11]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.11
[v0.1.10]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.10
[v0.1.9]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.9
[v0.1.8]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.8
[v0.1.7]: https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v0.1.7
