# Análisis palabra por palabra — Al-Fātiḥa y Al-Baqara

Base: `base/<sura>-<aya>.json` (una por aleya). Trae el texto uthmani (Tanzil, el mismo de Adhani),
la traducción de Bornez (solo referencia, no copiarla como propia) y, por palabra, los segmentos del
**Quranic Arabic Corpus 0.4** (corpus.quran.com, GPL): `forma`, `pos` y `rasgos`
(ROOT, LEM, persona/género/número, caso, forma verbal `(II)`, `PERF`/`IMPF`/`IMPV`, `PASS`, modo `MOOD:SUBJ/JUS`, etc.).
La numeración de palabras `n` es la del corpus y NO se cambia (2:181 «بَعْدَ مَا» es una palabra).

Salida: `salida/<sura>-<aya>.json` (mismo nombre que la base), UTF-8, JSON válido. Todo en español.
Verificá con `python3 -I /tmp/coran-analisis/validar.py salida/<archivo>` (o sin argumentos para todo).

```json
{
  "sura": 2, "aya": 255,
  "translit": "transliteración de la aleya completa",
  "traduccion": "traducción propia, literal pero legible, coherente con el análisis",
  "palabras": [
    {
      "n": 1,
      "ar": "copiado de la base",
      "translit": "ʾallāhu",
      "literal": "significado literal de la palabra (con sus prefijos/sufijos)",
      "contexto": "sentido en esta aleya",
      "raiz": "ء ل ه" ,            // letras separadas por espacio; null si no tiene (partículas, pronombres)
      "raiz_sentido": "campo semántico de la raíz",  // null si raiz es null
      "lema": "اللَّه",
      "categoria": "sustantivo propio | sustantivo | adjetivo | verbo | pronombre | partícula | ...",
      "morfologia": "p. ej. «verbo imperfecto, forma X (istafʿala), 1.ª pl., indicativo, voz activa»",
      "segmentos": [ { "ar": "وَ", "funcion": "conjunción coordinante (wāw al-ʿaṭf)" } ],
      "irab": {
        "ar": "iʿrāb clásico breve en árabe, p. ej. «مبتدأ مرفوع وعلامة رفعه الضمة»",
        "es": "lo mismo explicado en español: función sintáctica, caso/modo y su marca"
      },
      "nota": "opcional: peso teológico, lectura (qirāʾa) distinta, tajwīd relevante; null si no hay",
      "verificacion": "corpus | corpus+fuente | por verificar"
    }
  ],
  "irab_aya": "resumen sintáctico de la aleya (oraciones, núcleo y complementos), en español",
  "tafsir": [
    {
      "tema": "punto donde el sentido se discute o difiere",
      "sunni": "lectura sunní con su autor (al-Ṭabarī, Ibn Kathīr, al-Qurṭubī, al-Rāzī…)",
      "chii": "lectura chií con su autor (al-Ṭabarsī, Majmaʿ al-bayān; al-Ṭabāṭabāʾī, al-Mīzān; al-Qummī…); o «sin diferencia relevante»",
      "fuentes": ["obra y lugar si se conoce"],
      "verificacion": "cotejado | referencia sin cotejar"
    }
  ],
  "dudas": ["lo que no pudiste resolver con seguridad"]
}
```

Reglas (vienen del vault Islam: «todo debe estar justificado»):
- Raíz, lema, categoría y rasgos salen del corpus. Si discrepás del corpus, mantené el dato del corpus y explicá la discrepancia en `nota` y `dudas`.
- El iʿrāb es tuyo: debe ser coherente con los rasgos del corpus (caso GEN → majrūr, etc.). Donde haya dos análisis clásicos aceptados, mencionálos.
- Tafsir: solo donde haya algo real que discutir (no inventar diferencias). Etiquetar explícitamente sunní y chií sin presentar ninguno como «el islam». Nunca inventar números de hadiz ni citas textuales; si no lo cotejaste en línea, `"verificacion": "referencia sin cotejar"`. Sin páginas ni volúmenes inventados.
- Aleyas largas: al menos una entrada de tafsir si hay discusión conocida (abrogación, fiqh, kalām, qirāʾāt); aleyas sin discusión pueden llevar `tafsir: []`.
- Transliteración del vault: ā ī ū, ḥ ṣ ḍ ṭ ẓ, ʿ (ʿayn), ʾ (hamza), sh, th, dh, gh, kh; artículo asimilado (ar-raḥmān, ash-shams), «Allāh».
- Artículo: en la palabra suelta, forma plena («al-kitāba», «ar-raḥīmi», «allāhu»); en la transliteración de la aleya, unido con espacio («dhālika l-kitābu», «ʿala n-nāsi»), con guion solo tras los prefijos de una letra («wa-l-ʾarḍi», «bi-ṣ-ṣabri»).
- Nombres: «Muhammad» (nunca «Mahoma»), «Allāh» (nunca «Dios»); numeración de El Cairo.
- Verbos defectivos con wāw de plural («خَلَوْا», «رَأَوْا»): «مبني على الضم المقدر على الألف المحذوفة…» como análisis uniforme.
- `n` contiguos desde 1, misma cantidad y mismo `ar` que la base.
