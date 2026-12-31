# Diccionario y análisis de palabras

Qur’an › **Diccionario** y la capa de palabra del lector. Análisis completo por ahora en las suras **1 a 26** (de Al-Fātiḥa a Ash-Shuʿarāʾ: 48.438 palabras,
3712 lemas, 1363 raíces; suras 3–26 sumadas entre el 30 y el 31/12/2026). Tandas: desde la siguiente sura hasta sumar 200 aleyas o más. Decisión del usuario del 30/12/2026: tercer segmento de Qur’an
(Leer | Aprender | Diccionario), con el análisis tocando cualquier palabra en el lector y **sin tafsir** hasta
cotejarlo.

## Datos

- Origen: `data/quran-analisis/<sura>.json` (ver su README y `METODOLOGIA.md`: procedencia, licencia, cómo se elaboró y cuánto confiar en cada dato).
  Raíz, lema y morfología del **Quranic Arabic Corpus 0.4** (GPL; citar y enlazar https://corpus.quran.com).
  Iʿrāb, significados y notas elaborados con agentes de IA y revisados; no son una fuente.
- `python3 scripts/prepare-diccionario.py` genera `public/quran/diccionario/`:
  - `indice.json` (~3,0 MB): lemas (forma, raíz, categorías normalizadas, significado más frecuente, otros
    sentidos, transliteración, apariciones `[sura, aya, n, forma, literal]` y claves de búsqueda) y raíces.
  - `sura-<n>.json` (bajo demanda): por aleya, `tok` (para cada token del texto del lector, el `n` de su palabra o
    null en marcas de pausa y en la basmala que Tanzil antepone a 2:1; «بَعْدَ مَا» de 2:181 ocupa dos tokens),
    la sintaxis de la aleya y el análisis de cada palabra.
  - `--con-tafsir` incluye el tafsir de cada aleya (la interfaz ya lo muestra plegado, con «Referencias sin
    cotejar»). No publicarlo sin cotejar.
- Normalización: la hamza de la raíz se escribe ء (أ ل ه = ء ل ه); la categoría es la del núcleo de la palabra en
  un vocabulario cerrado. Búsqueda: árabe sin vocales con alif unificado (la alif daga cuenta como alif), o latino
  sin tildes, ʿ/ʾ ni guiones; `normalizarArabe`/`normalizarLatino` de `src/lib/diccionario.ts` replican el script.
- Para sumar una sura: seguir «Cómo se hace una tanda» en `data/quran-analisis/README.md` (base, colmena,
  validación, vault) y después agregarla a `SURAS_DICCIONARIO`
  (`cargarIndice` rechaza un índice que no coincida).

## Nivel de diccionario (todas las suras)

Decisión del usuario del 30/12/2026: además del análisis completo, **cualquier palabra de cualquier sura** se puede
tocar en el lector. Sin IA: `scripts/prepare-diccionario.py` lee `data/quran-morfologia/quran-morphology.txt`
(Quranic Arabic Corpus 0.4) y escribe `public/quran/diccionario/lexico/<n>.json` para las suras sin análisis completo
(~2,7 MB en total; se carga solo la sura abierta).

- Por palabra: lema, raíz, categoría, morfología y partes, con etiquetas en español generadas desde los rasgos del
  corpus (`describir`, `etiqueta_afijo`) y deduplicadas en la tabla `et` de cada sura.
- Significado: el del lema en el Diccionario si ya está analizado (≈94 % de las palabras de las suras 27–114); si no,
  el sentido de su raíz cuando se conoce; si no, «Significado todavía no preparado». No hay iʿrāb ni sentido en la
  aleya: la ficha lo aclara.
- Basmala: el texto de Tanzil antepone la basmala a la aleya 1 de cada sura (salvo 1 y 9); sus tokens llevan
  `tok` -1…-4 y el lector muestra el análisis de 1:1 (carga `sura-1.json`, 20 KB).
- Alineación: `tokens()` compara esqueletos de letras; une tokens que el corpus trata como una palabra
  («بَعْدَ مَا» en 2:181, 8:6 y 13:37) y falla si una aleya no cuadra.
- El índice suma `nq`: apariciones de cada lema en todo el Qur’an.

## Estados

Ver los comentarios de `src/components/Diccionario.tsx` y de `QuranReader.tsx` (`word`, `analysis`):

- Índice: cargando → listo | error con Reintentar. Error ≠ «sin resultados».
- Búsqueda local en vivo; consulta vacía muestra todo por frecuencia; sin coincidencias, estado vacío con la consulta.
- Fichas en una pila interna (inicio → palabra → raíz…) con «Volver»; un pedido del lector abre la ficha.
- Aparición desplegada: carga la sura bajo demanda, con error y Reintentar; descarta respuestas de otra aparición.
- Lector: cada sura carga su archivo (análisis completo o nivel de diccionario) y 1:1 para la basmala; mientras carga o si falló, siguen tocables las palabras del
  glosario. El error se informa una vez y se reintenta al tocar otra aleya. La capa de palabra navega a la palabra
  anterior/siguiente y se cierra con ✕, Esc o al cambiar de aleya.

Solo lectura: no hay persistencia ni ediciones. La pronunciación usa `play_arabic_word` como el glosario.
