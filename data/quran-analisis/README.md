# Análisis palabra por palabra del Qur’an

`<n>.json`: el análisis completo de la sura *n*, una entrada por aleya. Por aleya: transliteración, traducción
propia, resumen sintáctico, tafsir con lectura sunní y chií y dudas. Por palabra: significado literal y en
contexto, raíz y su sentido, lema, categoría, morfología, segmentos, iʿrāb (árabe y español) y notas.
Formato exacto en `herramientas/ESPECIFICACION.md`.

**Metodología** (de dónde sale cada dato, niveles de confianza A/B/C, reglas y cómo cotejar): `METODOLOGIA.md`; la misma nota está en el vault Islam, `11 Lectura del Corán/Palabra por palabra/Metodología del análisis palabra por palabra.md`.

Hechas: **suras 1 a 29** (3.409 aleyas, 51.995 palabras). La app las usa a través de
`scripts/prepare-diccionario.py` (ver `docs/diccionario.md`): el lector muestra el análisis completo y el
Diccionario sus palabras. **El tafsir no se publica en la app** hasta cotejarlo (`--con-tafsir`).

## Procedencia

- Texto árabe (campo `ar`): copiado sin cambios de `public/quran/quran-uthmani.txt` (Tanzil). No se generó ni
  corrigió con IA.
- Raíz, lema, categoría y rasgos morfológicos: **Quranic Arabic Corpus 0.4** (Kais Dukes, GNU GPL),
  https://corpus.quran.com, copia en `data/quran-morfologia/`. Sus condiciones piden citar la fuente y enlazar a
  corpus.quran.com (la app lo hace en el Diccionario y en «Fuentes»).
- Iʿrāb, traducción, notas y tafsir: elaborados por agentes de IA (analistas y revisores adversariales) sobre esa
  base. **No son una fuente**: las referencias de tafsir y de lecturas (qirāʾāt) están marcadas «referencia sin
  cotejar» salvo cuando se cotejaron en línea, y cada aleya lista sus dudas. Donde el corpus discrepa del análisis
  clásico se conserva el dato del corpus y se explica en `nota`.
- Alineación con el texto del lector: el corpus trata «بَعْدَ مَا» (2:181, 8:6, 13:37) como una palabra; la basmala
  que Tanzil antepone a la aleya 1 (todas las suras salvo 1 y 9) no se cuenta y se analiza en 1:1.

## Cómo se hace una tanda

Decisión del usuario (30/12/2026): cada tanda empieza en la siguiente sura y suma suras hasta llegar a 200 aleyas o
superarlas. Carpeta de trabajo: `/tmp/coran-analisis` (variable `TRABAJO` para cambiarla); necesita
`ESPECIFICACION.md` y `validar.py` copiados ahí, porque los agentes los leen de esa carpeta.

1. **Base:** `python3 herramientas/base_sura.py <n>` por cada sura → `base/<n>-<aaa>.json`.
2. **Colmena:** el flujo `herramientas/colmena.js` (herramienta Workflow de Claude Code) recibe los tramos
   (`{desde, hasta, palabras}`, unas 600 palabras y no más de ~90 aleyas cada uno, sin mezclar suras). Cada analista escribe
   `salida/<n>-<aaa>.json` y lo valida; un revisor adversarial por cada par de tramos (o por tramo, si el par pasa de 90 aleyas) corrige iʿrāb, fuentes
   dudosas, transliteración y tafsir faltante.
3. **Validar y normalizar:** `python3 herramientas/validar.py` y `python3 herramientas/normalizar.py salida/<n>-*.json`.
4. **Integrar:** agregar la sura a `NOM` en `herramientas/generar.py` y correr `python3 herramientas/generar.py
   <vault Islam> <repo>`. Escribe las notas del vault (`11 Lectura del Corán/Palabra por palabra/<Sura>/`, el
   índice de la sura y `10 Árabe/Raíces del análisis palabra por palabra.md`) y `data/quran-analisis/<n>.json`.
   Agregar el índice nuevo a «Vocabulario» en `10 Árabe/Árabe.md`.
5. **App:** sumar la sura a `SURAS_DICCIONARIO` (`src/lib/diccionario.ts`) y correr
   `python3 scripts/prepare-diccionario.py`. Los ids de las palabras ya publicadas no cambian (se comprueba
   comparando el índice anterior con el nuevo).

## Registro de tandas

| Fecha | Suras | Aleyas | Palabras | Agentes | Puntos corregidos por los revisores |
|---|---|---|---|---|---|
| 29/12/2026 | 1 Al-Fātiḥa, 2 Al-Baqara | 293 | 6.145 | 10 analistas + 5 revisores | 46 |
| 30/12/2026 | 3 Āl ʿImrān | 200 | 3.481 | 6 + 3 | 25 |
| 30/12/2026 | 4 An-Nisāʾ, 5 Al-Māʾida | 296 | 6.551 | 11 + 6 | 47 |
| 30/12/2026 | 6 Al-Anʿām, 7 Al-Aʿrāf | 371 | 6.370 | 11 + 6 | 49 |
| 30/12/2026 | 8 Al-Anfāl, 9 At-Tawba | 204 | 3.731 | 7 + 4 | 41 |
| 30/12/2026 | 10 Yūnus, 11 Hūd | 232 | 3.750 | 7 + 4 | 27 |
| 30/12/2026 | 12 Yūsuf, 13 Ar-Raʿd, 14 Ibrāhīm | 206 | 3.460 | 7 + 4 | 30 |
| 30/12/2026 | 15 Al-Ḥijr, 16 An-Naḥl | 227 | 2.499 | 4 + 2, más 2 revisores extra | 14 + 15 |
| 30/12/2026 | 17 Al-Isrāʾ, 18 Al-Kahf | 221 | 3.135 | 6 + 3 | 26 |
| 31/12/2026 | 19 Maryam, 20 Ṭā Hā | 233 | 2.296 | 4 + 4 | 24 |
| 31/12/2026 | 21 Al-Anbiyāʾ, 22 Al-Ḥajj, 23 Al-Muʾminūn | 308 | 3.493 | 6 + 5 | 32 |
| 31/12/2026 | 24 An-Nūr, 25 Al-Furqān, 26 Ash-Shuʿarāʾ | 368 | 3.527 | 7 + 6 | 114 |
| 31/12/2026 | 27 An-Naml, 28 Al-Qaṣaṣ, 29 Al-ʿAnkabūt | 250 | 3.557 | 7 + 5 | 51 |

Todas pasan `validar.py` sin errores. En 15–16 un revisor quedó con 147 aleyas y encontró casi nada; una segunda revisión encontró 15 puntos más (entre ellos 154 marcas de caso completadas). Desde entonces ningún revisor pasa de ~90 aleyas. Un «punto» puede agrupar varias palabras corregidas del mismo tipo.

## Por cotejar (prioridad)

Casi todo el tafsir y las atribuciones de lecturas siguen como «referencia sin cotejar» (lo único cotejado en
línea: 4:47, el relato de Kaʿb al-Aḥbār en Ibn Kathīr). Los puntos más sensibles, con diferencia real entre
escuelas o fuentes concretas:

- **Sura 2:** 2:3 (el Mahdī), 2:30–37 (Ahl al-Bayt, el árbol, Iblīs), abrogaciones (2:106, 2:180, 2:240).
- **Sura 3:** 3:7 (los «arraigados en el conocimiento»), 3:28 (taqiyya), 3:31, 3:61 (la mubāhala), 3:33.
- **Sura 4:** 4:11 (taʿṣīb y radd), 4:24 (mutʿa), 4:34, 4:43 (tayammum), 4:59 (ulū l-amr), 4:64 (tawassul).
- **Sura 5:** 5:3 (el día en que se completó la religión), 5:6 (ablución), 5:55 y 5:67 (wilāya, Ghadīr).
- **Sura 6:** 6:2 (los dos plazos, badāʾ), 6:26 (Abū Ṭālib), 6:66–70 (abrogación).
- **Sura 7:** 7:172 (el pacto primordial), 7:175 (identidad de Balʿam), 7:199 (abrogaciones).
- **Sura 8:** 8:1 (los anfāl), 8:32 (al-Ḥārith b. al-Nuʿmān), 8:33, 8:41 (khums), 8:60, 8:67.
- **Sura 9:** 9:5 y 9:29 (combate, jizya), 9:40 (la cueva), 9:100.
- **Sura 10:** 10:2 (qadam ṣidq y la wilāya), 10:15 (abrogación del Qurʾān por la Sunna), 10:26 (la visión de Allāh), 10:58, 10:64.
- **Sura 11:** 11:17 (quién es «el testigo»), 11:45–46 (el hijo de Nūḥ e infalibilidad), 11:73 (alcance de «ahl al-bayt»), 11:86 («baqiyyatu llāh»), 11:114 (qué oraciones designa).
- **Sura 12:** 12:24 (el «hamm» de Yūsuf y la ʿiṣma), 12:42, 12:52–53 (quién habla), 12:70.
- **Sura 13:** 13:7 (el «hādī» de cada pueblo), 13:39 (lo que se borra y se confirma), 13:43 (quién tiene el conocimiento del Libro).
- **Sura 14:** 14:24 (la palabra y el árbol buenos), 14:27, 14:28 (quiénes cambiaron la gracia de Allāh).
- **Sura 15:** 15:41 («ʿalayya» / «ʿaliyyun»), 15:47 (el rencor entre creyentes), 15:75 (los mutawassimūn), 15:87 (las siete mathānī), abrogaciones (15:3, 15:85, 15:94).
- **Sura 16:** 16:1 y 16:38 (el Qāʾim, la rajʿa), 16:16 (las señales y la estrella), 16:43 (ahl al-dhikr), 16:8 (carne de caballo), 16:101 (naskh).
- **Sura 17:** 17:1 (al-Aqṣā), 17:4–5 (las dos corrupciones y los «siervos»), 17:26 (Fadak), 17:33, 17:60 (la visión y el árbol maldito), 17:71 (el «imām» de cada gente), 17:85 (el rūḥ).
- **Sura 18:** 18:21 (el oratorio sobre la cueva), 18:50 (si Iblīs era ángel), 18:65 (al-Khaḍir), 18:82 (si al-Khaḍir obró por mandato), 18:83 (Dhū l-Qarnayn).
- **Sura 19:** 19:6 (la herencia de Zakariyyā y Fadak), 19:7, 19:26 (el ayuno del silencio), 19:42 (el padre de Ibrāhīm), 19:50 y 19:96 (aplicaciones a ʿAlī), 19:87.
- **Sura 20:** 20:5 (el istiwāʾ), 20:29–32 (el visir de Mūsā y el hadiz de la posición de Hārūn), 20:124, 20:132 (a quién se refiere «tu familia»).
- **Sura 21:** 21:7 (ahl al-dhikr), 21:28 (la intercesión), 21:47 (las balanzas), 21:52 (si ʾĀzar era padre o tío de Ibrāhīm), 21:87 (la falta de Yūnus), 21:105.
- **Sura 22:** 22:19 (los «dos adversarios»), 22:52 (el relato de las «gharānīq»), 22:78.
- **Sura 23:** 23:5–7 (y el matrimonio temporal), 23:14 («el mejor de los creadores»).
- **Sura 24:** 24:2 (el castigo de la zinā y el rajm), 24:4–5 (testimonio del qadhf y arrepentimiento), 24:11 (el «ifk» contra ʿĀʾisha), 24:31 (alcance del cubrimiento), 24:35 (la «luz» y la negación de semejanza corpórea), 24:55 (la promesa de sucesión), 24:58–59 (abrogación).
- **Sura 25:** 25:21 (la petición de ver a Allāh), 25:32 (revelación gradual), 25:59 (el istiwāʾ), 25:68–70 (excepción del arrepentimiento y cambio de maldades en bondades).
- **Sura 26:** 26:193 (el «rūḥ al-amīn»), 26:214 (la parentela más cercana), 26:224–227 (censura a los poetas y excepción).
- **Sura 27:** 27:40 (quién tenía el conocimiento del Libro), 27:44, 27:65, 27:82 (la bestia de la tierra).
- **Sura 28:** 28:5 (los oprimidos y los herederos), 28:48 (los «dos magos»), 28:56 (la guía y Abū Ṭālib), 28:88.
- **Sura 29:** 29:1–2, 29:46 (abrogación y gente del Libro), 29:58–59.

Cada aleya del vault tiene su sección «Por verificar» con el detalle; en estos JSON, el campo `dudas`.

## Estilo pendiente de decidir

- «Shayṭān» y «Satanás» conviven en las traducciones y notas.
- «Qurʾān» (456) y «Corán» (124) también.
- El pronombre sufijo se translitera a veces largo y a veces breve (*bihī* / *bihi*).
- Nombres de profetas: unas veces en español («Moisés», «Noé») y otras en árabe («Dāwūd», «Ādam»).
