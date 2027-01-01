# Metodología del análisis palabra por palabra

Cómo se reúne y se elabora la información del análisis palabra por palabra del Qur’an que usan Adhani (lector y
Diccionario) y el vault Islam. Vigente desde el 29/12/2026. El proceso práctico (comandos, tandas) está en
`README.md`; esta nota explica **de dónde sale cada dato y cuánto se puede confiar en él**.

## 1. Qué se busca

Para cada palabra del Qur’an: qué dice (literal y en su aleya), de qué raíz y palabra de diccionario viene, cómo
está formada y qué función cumple en la oración (iʿrāb). Para cada aleya: una traducción coherente con ese análisis,
su sintaxis y, cuando hay una discusión conocida, las lecturas de tafsir sunní y chií. El resultado es material
de **estudio**, no una fuente: sirve para leer el texto árabe con comprensión y para saber qué consultar.

## 2. Fuentes de partida

| Fuente | Qué aporta | Cómo se usa |
|---|---|---|
| **Texto árabe de Tanzil** (Uthmani 1.1, transmisión Ḥafṣ, numeración de El Cairo), `public/quran/quran-uthmani.txt` | La palabra tal como la muestra el lector | Se copia sin cambios. Nunca se genera ni se corrige con IA. |
| **Quranic Arabic Corpus 0.4** (Kais Dukes, Universidad de Leeds; GNU GPL; https://corpus.quran.com), `data/quran-morfologia/` | Segmentación de cada palabra, categoría, raíz, lema, persona, género, número, caso, modo, voz y forma verbal | Es la base verificable. Sus datos se conservan aunque el análisis discrepe (ver §5). |
| **Traducción de Raúl González Bórnez** (es.bornez, Tanzil) | Referencia de lectura para los agentes | No se copia: la traducción del análisis es propia y debe seguir el iʿrāb. |

El texto de Tanzil y el corpus se **alinean** automáticamente comparando las letras de cada palabra
(`scripts/prepare-diccionario.py`, función `tokens`). Dos casos especiales: la basmala que Tanzil antepone a la
aleya 1 de cada sura (salvo 1 y 9) no se cuenta y remite a 1:1, y «بَعْدَ مَا» (2:181, 8:6, 13:37) es una sola
palabra en el corpus.

## 3. Quién elabora qué

El trabajo lo hacen **agentes de IA** (modelo de lenguaje Claude) organizados en una «colmena»:

1. **Analistas.** Cada uno toma un tramo de unas 600 palabras y no más de ~90 aleyas, sin mezclar suras. Con la
   base del corpus delante, escribe aleya por aleya el análisis completo siguiendo `herramientas/ESPECIFICACION.md`
   y lo comprueba con el validador.
2. **Revisores adversariales.** Uno por cada uno o dos tramos (como máximo ~90 aleyas). Su consigna es **encontrar y
   corregir errores, no aprobar**, en este orden: iʿrāb incoherente con el corpus o con la sintaxis; afirmaciones de
   tafsir o de fuentes que parezcan inventadas; transliteración y traducciones que contradigan el análisis; aleyas
   con discusión conocida sin entrada de tafsir.
3. **Controles automáticos.** `validar.py` exige que cada aleya tenga todas sus palabras, en el orden y con la forma
   árabe de la base, y todos los campos llenos. `normalizar.py` unifica el estilo (artículo, hamza inicial, «Allāh»).
4. **Revisión extra** cuando un revisor quedó con demasiado material o encontró muy poco (así pasó en 15–16).

Origen de cada campo:

| Campo | Origen | Nivel de confianza (§4) |
|---|---|---|
| Forma árabe | Tanzil | A |
| Raíz, lema, categoría, morfología, partes | Quranic Arabic Corpus, con etiquetas en español | A (con errores conocidos del corpus, §5) |
| Transliteración | Agente, con las reglas del vault | B |
| Significado literal y en la aleya, traducción | Agente | B |
| Iʿrāb (árabe y español), sintaxis de la aleya | Agente, coherente con el corpus | B |
| Notas (lecturas, tajwīd, discrepancias) | Agente | B; las atribuciones de lecturas a lectores concretos, C |
| Tafsir sunní y chií | Agente, **de memoria** | C |

## 4. Niveles de confianza

- **A — Fuente verificable.** El texto árabe y la anotación morfológica del corpus. Se pueden comprobar línea por
  línea contra Tanzil y corpus.quran.com.
- **B — Elaborado y revisado.** Traducción, iʿrāb, sentido en la aleya y notas gramaticales. Los escribe un agente
  y los revisa otro agente buscando errores; los controles automáticos garantizan la coherencia con la base. Es un
  análisis cuidadoso pero **sin verificación humana**: puede tener errores y no sustituye a un iʿrāb publicado.
- **C — Sin cotejar.** Las entradas de tafsir, las atribuciones de lecturas (qirāʾāt) a lectores concretos y las
  referencias a hadices. Los agentes las redactan **desde el conocimiento del modelo** sobre las obras clásicas
  (al-Ṭabarī, Ibn Kathīr, al-Qurṭubī, al-Rāzī; al-Ṭabarsī, al-Ṭabāṭabāʾī, al-Qummī, al-ʿAyyāshī…), **sin abrir
  esas obras**. Por eso se marcan «referencia sin cotejar». De 1.572 entradas de tafsir de las suras 1–16, solo
  una está marcada «cotejada» (11:17); hubo además una comprobación puntual en línea en 4:47 (el relato de Kaʿb
  al-Aḥbār en Ibn Kathīr), que quedó anotada en sus dudas.

Las palabras cuyo análisis quedó dudoso llevan «por verificar» (149 en las suras 1–16) y cada aleya lista sus
**dudas**.

## 5. Reglas que siguen los agentes

- **Del corpus no se aparta.** Si la sintaxis contradice una etiqueta del corpus (un caso, un modo, un lema
  truncado), se conserva el dato del corpus en la morfología, se da el iʿrāb clásico y se explica la diferencia en
  la nota y en dudas.
- **No inventar.** Ninguna cita textual, número de hadiz, página o volumen sin haberlo comprobado; ninguna diferencia
  de escuela que no exista. Un hadiz se cita por colección y libro, sin número, si no se cotejó (regla de la nota
  «Fuentes fiables» del vault).
- **Escuelas.** Las lecturas sunní y chií se presentan con su autor y etiquetadas, sin presentar ninguna como «el
  islam»; si no hay diferencia real, se dice.
- **Formas del vault.** Numeración de El Cairo; «Muhammad» (nunca «Mahoma»); «Allāh»; transliteración con ā ī ū,
  ḥ ṣ ḍ ṭ ẓ, ʿ y ʾ.
- **Tafsir solo donde hay algo que discutir** (abrogación, fiqh, kalām, lecturas, letras aisladas), no en cada aleya.

## 6. Qué llega a cada lugar

- **App (Adhani):** todo menos el tafsir. El lector muestra el análisis de cada palabra; el Diccionario sus
  palabras y raíces. Al pie se citan el Quranic Arabic Corpus y el aviso de que el análisis se elaboró con ayuda de
  IA. El tafsir se agrega recién cuando esté cotejado (`prepare-diccionario.py --con-tafsir`).
- **Vault Islam:** todo, incluido el tafsir marcado «referencia sin cotejar» y la sección «Por verificar» de cada
  aleya.
- **Suras sin análisis completo:** en la app, una ficha de diccionario generada **sin IA** desde el corpus (raíz,
  lema, morfología) con el significado de la palabra si ya se analizó en otra sura.

## 7. Cómo cotejar

Para pasar una entrada de C a cotejada:

1. Abrir la obra citada: tafsir en altafsir.com, shamela.io o quran.com; hadiz en sunnah.com o dorar.net; lecturas
   en Ibn al-Jazarī, *al-Nashr*, o Ibn Mujāhid, *Kitāb al-sabʿa*.
2. Comprobar que el autor dice lo que se le atribuye, con la localización (sura y aleya en el tafsir; libro y número
   en el hadiz).
3. Corregir el texto si hace falta y cambiar `verificacion` a «cotejado», con la edición o la URL en `fuentes`.

La lista de puntos prioritarios por sura está en `README.md` («Por cotejar»).

## 8. Límites

- Los revisores son el mismo tipo de modelo que los analistas: la revisión adversarial reduce errores, pero no es
  una revisión independiente humana.
- El corpus tiene errores conocidos (lemas cortados, algunos casos y modos); se señalan, no se corrigen.
- Quedan diferencias de estilo entre suras: «Shayṭān» y «Satanás», «Qurʾān» y «Corán», el pronombre sufijo
  transliterado largo o breve (*bihī* / *bihi*). También los nombres de profetas, en español o en árabe («Moisés» / «Dāwūd»).
- Nada de esto reemplaza a un especialista ni a las obras originales.
