# Adhan Companion

Sitio web oficial: [marcosrehtanz.github.io/adhan-companion](https://marcosrehtanz.github.io/adhan-companion/) • [Política de Privacidad](https://marcosrehtanz.github.io/adhan-companion/privacidad)

App de escritorio **tray-first** para Linux y Windows: el tray es la app — horarios de los 5 rezos, preaviso + adhan asignado a cada rezo y marcado de rezos del día. Cálculo 100% local, sin backend.

## Estado

✅ **v0.2.7 para Linux, Windows y Android** — nuevo módulo «Árabe coránico» (palabra del día, alfabeto, harakat, vocabulario por niveles, flashcards mnemotécnicas con autoevaluación y racha de estudio), integración interactiva con el lector del Qur’an (resaltado de términos clave, glosario modal al toque y navegación bidireccional), tarjeta destacada en Hoy, tipografía moderna Poppins 100% offline, blindaje de alarmas en Android, ganchos NSIS para cierre automático en Windows, widgets nativos con reloj en vivo, ubicación GPS de alta precisión, respaldo y sincronización con Google Drive (Wave 2) y motor unificado. Descargas: `.deb`, `.AppImage`, instalador de Windows x64 y APK de Android en [Releases](https://github.com/MarcosRehtanz/adhan-companion/releases/latest). Ver [notas de la versión](docs/releases/v0.2.7.md) y [Changelog](CHANGELOG.md).

## Instalar (Ubuntu, sin toolchain)

```bash
# Descargá el .deb más reciente desde la página de Releases y luego:
sudo apt install "./Adhan.Companion_0.2.7_amd64.deb"
```

Queda como app nativa: tray en el menú, autostart, single-instance y config en `~/.config/adhan-companion/config.json`.

La AppImage está disponible como alternativa: darle permiso de ejecución y abrirla. La consulta y descarga de actualizaciones usa `curl` del sistema. El paquete `.deb` instala esa dependencia y la biblioteca ALSA necesaria para el audio.

## Windows

Descargá el instalador de Windows x64 (`*-setup.exe`) desde [GitHub Releases](https://github.com/MarcosRehtanz/adhan-companion/releases/latest) y ejecutalo. Se instala para el usuario actual. La configuración se guarda en `%APPDATA%\Adhan Companion\config.json`. El instalador gestiona WebView2 cuando falta; esa instalación requiere conexión a Internet.

## Publicar una release

GitHub Actions comprueba las versiones y las notas, ejecuta los tests del core en Ubuntu y Windows y compila los instaladores. Solo publica después de completar Linux, Windows y ambas arquitecturas Android: `.deb`, `.AppImage`, `*-setup.exe`, tres APK release firmados (ARM64, ARMv7 y universal), `android-update.json` y `SHA256SUMS` en el mismo release.

La ejecución manual (`workflow_dispatch`) permite validar los builds y descargar los artefactos sin publicar. El tag `vX.Y.Z` activa la publicación. Los pasos para preparar, validar y publicar están en [Publicar una release](docs/publicar-release.md).

## Qué hace hoy

- **Cálculo 100% local** de los 5 horarios con [PrayTimes C](https://github.com/crodesrepos/praytimes) compilado en el core Rust por FFI — sin red, mismo código que el firmware del nodo hermano ("Adhan Companion — Alarma de Salat", ESP32-S3).
- **Icono del tray** con estados (silenciado / día / próximo < 15 min / adhan sonando) y menú con countdown + horarios del día.
- **Preaviso + adhan real** con volumen propio; confirmás "ya recé" desde el tray o silenciás.
- **Adhan por rezo**: cada oración tiene una asignación fija de la colección Doha (Public Domain Mark 1.0), instalada con el `.deb`; se pueden añadir archivos WAV en la carpeta de usuario.
- **Seguimiento con calendario**: marcá los rezos del día (o de días pasados), registro append-only en `registro.jsonl`.
- **Modo Ramadán**: horarios de imsak e iftar en Hoy, con aviso de fin del suhur en la computadora (en Android, por ahora, sin aviso).
- Config: ubicación (sugerencia por IP con cadena de 3 proveedores), método (MWL/ISNA/Egypt/…), madhab, offsets, audio por rezo.
- 24/7 real: autostart, single-instance, recálculo a medianoche y al reanudar del sleep.

## Novedades de v0.2.7

- **Análisis palabra por palabra (suras 4 a 29):** análisis completo de las suras An-Nisāʾ a Al-ʿAnkabūt (2.916 aleyas, 42.369 palabras; suras 1 a 29 completas con 3.409 aleyas y 51.995 palabras) con sentido en la aleya, iʿrāb y sintaxis en el lector del Qur’an.
- **Diccionario y léxico ampliados:** el Diccionario pasa a **3.812 palabras** y **1.389 raíces**; las suras 30–114 cuentan con significado en el **94,2 %** de las palabras.

## Novedades de v0.2.1

- **Nueva identidad visual «Adhani» y logo unificado:** nombre visible actualizado a **Adhani** en escritorio y Android, corrección de la letra **A** del isotipo oficial y regeneración de todos los iconos multiplataforma.
- **APK universal para Android (`android-universal.apk`):** paquete único compatible con 64 bits (`arm64-v8a`) y 32 bits (`armeabi-v7a`), conectado al botón único de descarga en la landing page.

## Novedades de v0.2.0

- **Módulo integral de «Árabe coránico»:** sección completa para aprender el vocabulario del Sagrado Corán, con la palabra del día (audio, transliteración fonética y referencia coránica), ruta de aprendizaje estructurada (alfabeto de 28 letras, signos de vocalización y niveles temáticos con progreso porcentual) y sistema de tarjetas mnemotécnicas (Flashcards con animación 3D de giro, autoevaluación en 3 niveles, racha diaria y persistencia local sin conexión).
- **Integración profunda con el Lector del Qur’an:** detección automática y resaltado de palabras clave en el texto árabe de las aleyas, glosario interactivo al tocar cualquier término resaltado (con significado, audio y guardado en favoritos) y navegación bidireccional inmediata («Abrir en el Qur’an») desde la ruta de estudio hasta la aleya correspondiente con desplazamiento automático.
- **Tarjeta de estudio en «Hoy»:** acceso directo y visualización de la palabra del día desde la pantalla principal.
- **Tipografía moderna Poppins (100% offline):** toda la interfaz en español actualizada a la familia Poppins en formato WOFF2 local, sin dependencias externas ni telemetría, preservando la tipografía tradicional Uthmanic para los textos árabes.

## Novedades de v0.1.26

- **Ganchos personalizados en el instalador y desinstalador de Windows (NSIS):** incorporación de `src-tauri/windows/hooks.nsh` con la macro `KillAdhanCompanion` ejecutada en las fases previas a la instalación (`.onInit`) y desinstalación (`un.onInit`). Resuelve de raíz el bloqueo del instalador con el error *"Failed to kill Adhan Companion. Please close it first then try again"*, cerrando de forma limpia y forzada las instancias que se ejecutan en la bandeja del sistema antes de actualizar o desinstalar archivos.
- **Suite de verificación de ciclo de vida en CI (Windows Server):** nuevo paso automatizado en `.github/workflows/release.yml` sobre runners reales `windows-2025-vs2026` que comprueba instalación en limpio, inicio en segundo plano, actualización con proceso activo y desinstalación con eliminación total de archivos mientras la aplicación está en marcha.

## Novedades de v0.1.25

- **Reloj en tiempo real (`TextClock`) en widgets de Android:** integración del componente nativo `TextClock` en la cabecera del widget solar (4×2) y en la línea informativa del widget compacto (4×1), con cero consumo de batería (actualizado al segundo por el sistema operativo) y configurable con interruptor sí/no.
- **Actualización automática periódica y configurable:** nueva estructura `WidgetConfig` en core Rust con opciones de 1 minuto (tiempo real), 5 minutos (balanceado), 15 minutos (ahorro de batería) o inteligente (adaptativo), con alarmas RTC exactas y captura de eventos del sistema (`USER_PRESENT`, `DATE_CHANGED`, `TIME_SET`, `TIMEZONE_CHANGED`).
- **Previsualizaciones en el selector de widgets:** recursos PNG en todas las densidades de pantalla (`mdpi` a `xxxhdpi`) y `android:previewLayout` para Android 12+, mostrando la apariencia real en el selector de widgets.
- **Corrección de recorte vertical en pantallas reales:** distribución dinámica mediante pesos (`layout_weight="1"`) en el arco solar y espaciados optimizados para garantizar que la fila de los cinco rezos nunca se corte en cuadrículas 4×2 compactas.
- **Nuevo panel «Widgets de inicio»:** subpantalla de configuración en móvil y escritorio con modo lectura y edición para controlar frecuencia y reloj del teléfono, con persistencia y sincronización en Google Drive.

## Novedades de v0.1.24

- **Ubicación GPS de alta precisión:** botón nativo en Android con captura de coordenadas satelitales (±5 m), geocodificación inversa automática de la localidad en español con `android.location.Geocoder`, y geolocalización de alta precisión en escritorio.

## Novedades de v0.1.23

- Widgets nativos para la pantalla de inicio en Android: widget solar completo (4×2 / 4×3) con arco interactivo en vivo, horizonte punteado, salida (*Shuruq*), puesta (*Ghurub*), posición del sol en tiempo real, próximo rezo con cuenta regresiva y tira de los 5 rezos con chip activo; y widget compacto (4×1) con hora y cuenta regresiva.
- Local-first y apertura directa: renderizado eficiente mediante `RemoteViews` vinculado al cálculo local compartido de PrayTimes C, con apertura directa a la app al tocar cualquiera de los widgets.
- Logotipo oficial en Android: sustitución de iconos genéricos por el isotipo oficial en todos los mipmaps del sistema para launcher, dock y drawer, e integración visual en las cabeceras de «Hoy», «Más» y «Acerca de».

## Novedades de v0.1.22

- Corrección crítica de TLS / certificados en Android: integración de `webpki-root-certs` para llamadas HTTPS seguras y autónomas en el cliente HTTP de Android, evitando el colapso de Tokio al contactar a Google tras el login.
- Eliminación del estado colgado y del bucle con el navegador: el canje y almacenamiento del token ocurren de inmediato sin bloquearse en la espera.
- Sincronización y restauración verificadas en Android: compatibilidad y restauración total del historial y configuración desde Google Drive.

## Novedades de v0.1.21

- Corrección del error de sincronización de Google Drive en Android: solución definitiva al fallo de desajuste de `state` durante la vinculación OAuth.
- Descarte de callbacks desfasados y limpieza de Intent: el ciclo de espera descarta intentos previos residuales y limpia los datos de `MainActivity` para evitar bucles de descarte.
- Limpieza de fragmentos en el retorno del navegador: compatibilidad total con fragmentos `#` añadidos por Chrome y navegadores en Android 14.

## Novedades de v0.1.20

- Sincronización automática frecuente en segundo plano: sondeo periódico cada 15 minutos en segundo plano si la sesión está activa, tanto en escritorio como en Android.
- Sincronización al despertar y al enfocar: comprobación automática al reanudar del reposo (abrir la tapa de la laptop) y al enfocar la app en el teléfono, con protección contra consultas redundantes (mínimo 5 min).
- Subida rápida con *flush* inmediato: tiempo diferido de subida reducido de 90s a 15s tras marcar un rezo, con vaciado inmediato al minimizar o pasar la app a segundo plano.
- Refresco en vivo del calendario de rezos: actualización automática del historial en pantalla ante eventos de sincronización externa sin requerir intervención manual.

## Novedades de v0.1.19

- Unificación de credenciales OAuth de Google Drive: Android y escritorio comparten el mismo proyecto (`adhan-nurhan`), permitiendo sincronizar la misma copia de seguridad privada en `appDataFolder` sin errores de autorización.
- Sincronización multi-dispositivo fluida entre teléfono y computadora.

## Novedades de v0.1.18

- Respaldo y sincronización en Android (Wave 2): sincronización privada con Google Drive (`appDataFolder`) para sincronizar rezos, configuración y lector entre Linux, Windows y Android.
- Flujo OAuth nativo en Android con custom scheme seguro y tokens almacenados en el sandbox de la aplicación.
- Motor unificado `sync_core`: merge a 3 vías, resolución cronológica last-wins y subida diferida inteligente.

## Novedades de v0.1.17

- Consentimiento de permisos guiado en Android: «Activar avisos» guía paso a paso los permisos faltantes (notificaciones en Android 13+ o alarmas exactas en Android 12+) y completa la activación al volver.
- Estado y optimización de batería en Android: detección y acceso directo a los ajustes del sistema para evitar que el ahorro de batería retrase los avisos en dispositivos con gestión agresiva de energía.
- Preparación del sync en Android y credenciales OAuth embebidas en CI.

## Novedades de v0.1.16

- Seguimiento de los rezos: recordatorio «¿Ya rezaste…?» si un rezo sigue sin marcar y pausa de los avisos por días.
- Guía del rezo (ja'fari, según Sistani) con las fórmulas en árabe, transliteración y traducción, y «Rezar con guía»: pantalla completa que avanza con toques, contador de rakʿas o sensor de proximidad en Android.

## Novedades de v0.1.8

- Próximo rezo del día siguiente después de Isha, con fecha y cuenta regresiva correctas.
- [Ubicación mediante Google Maps](docs/ubicacion-google-maps.md): importar coordenadas o enlaces y revisar antes de guardar.
- [Avisos por rezo](docs/avisos-por-rezo.md): adhan, tres tonos discretos o solo notificación, con prueba y detención.
- [Calendario islámico](docs/calendario-islamico.md) tabular local, consulta mensual y ajuste manual de −2 a +2 días.
- Configuración → Apariencia: temas claro, oscuro o del sistema y cinco colores de acento.
- [Lector del Qur'an](docs/lector-quran.md): árabe y español offline, marcadores y punto de lectura. Su contenido tiene condiciones independientes, incluida la restricción no comercial de la traducción.

El lector se [revisó en la app nativa de Linux](docs/revision-lector-quran.md). La [recitación de Parhizgar en escritorio](docs/recitacion-quran.md) incluye controles por aleya, descargas por sura y prioridad de avisos. Ver la [revisión funcional de estados](docs/revision-estados-escritorio.md), el [RDD](docs/rdd-recitacion-quran.md) y el [roadmap](docs/roadmap.md). La revisión visual y auditiva en Windows requiere un equipo Windows.

## Novedades de v0.1.10

- Google Maps: enlaces cortos también en Android, sin curl.
- Ubicación: el pin preciso tiene prioridad sobre las coordenadas redondeadas en la ruta.
- Presentación oficial Android sin rótulos «experimental»; identidad y firma conservadas.

## Novedades de v0.1.9

- Recitación de Parhizgar para Linux y Windows y descarga de audio por sura.
- Estados, errores y reintentos confirmados por el core; ediciones en modo lectura con Editar, Guardar y Cancelar.
- Menú responsive lateral desde la izquierda. Sonidos y preavisos en **Configuración → Adhan y avisos**.
- APK oficiales ARMv7 y ARM64, sin depuración y firmados con la clave persistente existente.

### Android

Descargá el APK **Universal** (`android-universal.apk`, compatible con teléfonos de 64 y 32 bits) desde el [release oficial](https://github.com/MarcosRehtanz/adhan-companion/releases/latest); también se publican los APK separados (**ARM64** de 64 bits y **ARMv7** de 32 bits para modelos como Moto E14 o J7). Requiere Android 7.0/API 24 o superior. Instalalo sobre la app existente, sin desinstalar ni borrar datos. El nombre visible es Adhani; conserva el identificador técnico y la firma anteriores para preservar los datos y la compatibilidad de actualización.

**Configuración → Actualizaciones** busca, descarga y verifica el APK antes de abrir el instalador de Android; la instalación necesita confirmación del usuario. La compilación 10018 recibe el release mediante una prerelease puente compatible con su actualizador anterior. **Adhan, tonos y preavisos** usan alarmas y audio nativos, con activación y permisos. El J7/Android 8.1 comprobó la compilación anterior con pantalla apagada y ahorro de batería; no generalizar ese resultado a todos los dispositivos ni a este nuevo APK sin probarlo. El lector escrito del Qur’an está incluido; su recitación en Android sigue pendiente. Ver [detalles Android](docs/android-experimental.md).

## Stack

- **Core Rust** ([Tauri 2](https://v2.tauri.app/)): tray, scheduler, audio, FFI — corre siempre, independiente de la ventana.
- **Frontend React/TS**: configuración + dashboard del día en la webview.
- Distribución Linux: `.deb` y `AppImage`; Windows: instalador NSIS. El actualizador propio solo instala actualizaciones al ejecutar una AppImage; `.deb` y Windows se actualizan ejecutando el instalador del release.

## Desarrollo

```bash
pnpm install
pnpm tauri dev      # desarrollo (vite :1420 + hot-reload del core)
pnpm tauri build    # produce .deb + AppImage
pnpm release:check  # comprueba versiones y notas de publicación
# En Windows, desde PowerShell con Rust y Visual Studio C++ Build Tools:
pnpm tauri build --bundles nsis
```

Prerequisitos Linux: `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev pkg-config libasound2-dev` + toolchain Rust.

Si hay una versión instalada abierta, cerrala con **Salir** en su tray antes de iniciar `pnpm tauri dev`: la protección de instancia única puede enfocar esa versión anterior. Cerrar la ventana solo la oculta.

Para guías detalladas paso a paso en **Linux, Windows, macOS, Android e iOS**, arquitectura de estados, desarrollo del sitio web y checklist de Pull Requests, consultá la **[Guía de contribución (CONTRIBUTING.md)](CONTRIBUTING.md)**. El historial de versiones y cambios está en el **[Changelog (CHANGELOG.md)](CHANGELOG.md)**.

Las instrucciones para sesiones con agentes de código están en [AGENTS.md](AGENTS.md).

## Licencia

El código propio se distribuye bajo MIT — ver [LICENSE](LICENSE). El código C de PrayTimes incluido en `src-tauri/native/` declara GNU LGPL v3.0 y conserva su aviso de copyright; su licencia también se incluye en los recursos del paquete. Las grabaciones de audio tienen créditos y fuente en [`src-tauri/assets/muecin/CREDITS.md`](src-tauri/assets/muecin/CREDITS.md). El lector del Qur'an incluye recursos de terceros con condiciones independientes: texto árabe de Tanzil, traducción de Bórnez para uso no comercial, metadatos atribuidos a Tanzil y fuente Amiri Quran bajo SIL OFL 1.1. Ver [`public/quran/README.md`](public/quran/README.md) y los avisos completos incluidos.
