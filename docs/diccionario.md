# Diccionario y análisis de palabras

Qur’an › **Diccionario** y la capa de palabra del lector. Cubren por ahora **Al-Fātiḥa y Al-Baqara**
(6.145 palabras, 1154 lemas, 587 raíces). Decisión del usuario del 30/12/2026: tercer segmento de Qur’an
(Leer | Aprender | Diccionario), con el análisis tocando cualquier palabra en el lector y **sin tafsir** hasta
cotejarlo.

## Datos

- Origen: `data/quran-analisis/<sura>.json` (ver su README: procedencia, licencia y cómo se elaboró).
  Raíz, lema y morfología del **Quranic Arabic Corpus 0.4** (GPL; citar y enlazar https://corpus.quran.com).
  Iʿrāb, significados y notas elaborados con agentes de IA y revisados; no son una fuente.
- `python3 scripts/prepare-diccionario.py` genera `public/quran/diccionario/`:
  - `indice.json` (~550 KB): lemas (forma, raíz, categorías normalizadas, significado más frecuente, otros
    sentidos, transliteración, apariciones `[sura, aya, n, forma, literal]` y claves de búsqueda) y raíces.
  - `sura-<n>.json` (bajo demanda): por aleya, `tok` (para cada token del texto del lector, el `n` de su palabra o
    null en marcas de pausa y en la basmala que Tanzil antepone a 2:1; «بَعْدَ مَا» de 2:181 ocupa dos tokens),
    la sintaxis de la aleya y el análisis de cada palabra.
  - `--con-tafsir` incluye el tafsir de cada aleya (la interfaz ya lo muestra plegado, con «Referencias sin
    cotejar»). No publicarlo sin cotejar.
- Normalización: la hamza de la raíz se escribe ء (أ ل ه = ء ل ه); la categoría es la del núcleo de la palabra en
  un vocabulario cerrado. Búsqueda: árabe sin vocales con alif unificado (la alif daga cuenta como alif), o latino
  sin tildes, ʿ/ʾ ni guiones; `normalizarArabe`/`normalizarLatino` de `src/lib/diccionario.ts` replican el script.
- Para sumar una sura: análisis en `data/quran-analisis/`, regenerar y agregarla a `SURAS_DICCIONARIO`
  (`cargarIndice` rechaza un índice que no coincida).

## Estados

Ver los comentarios de `src/components/Diccionario.tsx` y de `QuranReader.tsx` (`word`, `analysis`):

- Índice: cargando → listo | error con Reintentar. Error ≠ «sin resultados».
- Búsqueda local en vivo; consulta vacía muestra todo por frecuencia; sin coincidencias, estado vacío con la consulta.
- Fichas en una pila interna (inicio → palabra → raíz…) con «Volver»; un pedido del lector abre la ficha.
- Aparición desplegada: carga la sura bajo demanda, con error y Reintentar; descarta respuestas de otra aparición.
- Lector: la sura con análisis carga su archivo; mientras carga o si falló, siguen tocables las palabras del
  glosario. El error se informa una vez y se reintenta al tocar otra aleya. La capa de palabra navega a la palabra
  anterior/siguiente y se cierra con ✕, Esc o al cambiar de aleya.

Solo lectura: no hay persistencia ni ediciones. La pronunciación usa `play_arabic_word` como el glosario.
