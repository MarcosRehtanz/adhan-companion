# Análisis palabra por palabra (Al-Fātiḥa y Al-Baqara)

`1.json` y `2.json`: una entrada por aleya (7 + 286, 6.145 palabras) con transliteración, traducción propia,
y por palabra: significado literal y en contexto, raíz y su sentido, lema, categoría, morfología, segmentos,
iʿrāb (árabe y español) y notas; por aleya, resumen sintáctico, tafsir con lectura sunní y chií, y dudas.
Formato exacto en `herramientas/ESPECIFICACION.md`.

**Todavía no se empaqueta en la app** (no está en `public/`): queda acá hasta integrarlo en el lector.

## Procedencia

- Texto árabe (campo `ar`): copiado sin cambios de `public/quran/quran-uthmani.txt` (Tanzil). No se generó ni corrigió con IA.
- Raíz, lema, categoría y rasgos morfológicos: **Quranic Arabic Corpus 0.4** (Kais Dukes, GNU GPL), https://corpus.quran.com, vía la conversión a escritura árabe de https://github.com/mustafa0x/quran-morphology. Sus condiciones piden citar la fuente y enlazar a corpus.quran.com. Revisar la compatibilidad de la GPL antes de distribuirlo dentro de la app (código MIT).
- Iʿrāb, traducción, notas y tafsir: elaborados el 29/12/2026 por agentes de IA (10 analistas y 5 revisores adversariales) sobre esa base. **No son una fuente**: las referencias de tafsir y de qirāʾāt están marcadas «referencia sin cotejar» salvo cuando se cotejaron en línea, y cada aleya lista sus dudas. Donde el corpus discrepa del análisis clásico se conserva el dato del corpus y se explica en `nota`.
- Alineación: el corpus trata «بَعْدَ مَا» (2:181) como una palabra; el texto Tanzil antepone la basmala a 2:1 y no se cuenta.

## Regenerar

`herramientas/base.py` arma la base por aleya; `herramientas/validar.py` comprueba cada salida; `herramientas/generar.py <vault> <repo>` escribe las notas del vault Islam (`11 Lectura del Corán/Palabra por palabra/`, `10 Árabe/Raíces de Al-Fatiha y Al-Baqara.md`) y estos JSON.
