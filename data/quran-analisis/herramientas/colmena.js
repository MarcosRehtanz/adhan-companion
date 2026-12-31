export const meta = {
  name: 'coran-palabra-por-palabra',
  description: 'Análisis gramatical a fondo de cada palabra de Al-Fātiḥa y Al-Baqara, con revisión adversarial por tramos',
  phases: [
    { title: 'Análisis', detail: '10 analistas, ~615 palabras cada uno' },
    { title: 'Revisión', detail: '5 revisores, dos tramos cada uno' },
  ],
}
const pad = n => String(n).padStart(3, '0')
const lista = (d, h) => { const r = []; const [s1, a1] = d.split('-').map(Number); const [s2, a2] = h.split('-').map(Number)
  for (let s = s1; s <= s2; s++) { const ini = s === s1 ? a1 : 1; const fin = s === s2 ? a2 : (s === 1 ? 7 : 286); for (let a = ini; a <= fin; a++) r.push(s + '-' + pad(a)) } return r }
const T = args.tramos.map(t => ({ ...t, ayas: lista(t.desde, t.hasta), palabras: t.palabras }))
const DIR = '/tmp/coran-analisis'
const RES = { type: 'object', properties: {
  ayas_escritas: { type: 'array', items: { type: 'string' } },
  palabras: { type: 'number' },
  validador: { type: 'string' },
  dudas: { type: 'array', items: { type: 'string' } } }, required: ['ayas_escritas', 'palabras', 'validador', 'dudas'] }
const REV = { type: 'object', properties: {
  archivos_revisados: { type: 'number' },
  correcciones: { type: 'array', items: { type: 'string' } },
  pendientes: { type: 'array', items: { type: 'string' } },
  validador: { type: 'string' } }, required: ['archivos_revisados', 'correcciones', 'pendientes', 'validador'] }

const analista = (t, i) => agent(
`Sos un especialista en gramática árabe coránica (naḥw, ṣarf, iʿrāb) y en tafsir sunní y chií, y escribís en español.
Trabajo: el análisis palabra por palabra de las aleyas ${t.desde} a ${t.hasta} (${t.ayas.length} aleyas, ${t.palabras} palabras).
Leé primero ${DIR}/ESPECIFICACION.md: define el formato exacto, las reglas de fuentes y el validador.
Entrada: ${DIR}/base/<archivo>.json para cada uno de estos archivos: ${t.ayas.join(', ')}.
Salida: un archivo ${DIR}/salida/<mismo nombre>.json por aleya. Escribí aleya por aleya (no acumules todo para el final) y corré el validador sobre cada archivo apenas lo escribas; corregí hasta que no dé errores.
Si un archivo de salida ya existe y valida, no lo rehagas (puede ser una reanudación).
Sé riguroso: los datos morfológicos son los del corpus; el iʿrāb, la traducción y las notas son tu trabajo y deben ser coherentes con ellos. No inventes citas, números de hadiz, páginas ni diferencias de escuela. Lo que no sepas con seguridad va a «dudas» o se marca «referencia sin cotejar».
Podés usar WebFetch con moderación (por ejemplo corpus.quran.com o páginas de tafsir) para cotejar un punto dudoso; si lo cotejaste, marcá «cotejado» con la URL en fuentes.
No toques ningún otro archivo. Al terminar devolvé las aleyas escritas, el total de palabras, la última línea del validador sobre tus archivos y tus dudas principales (breves).`,
  { label: `análisis ${t.desde}–${t.hasta}`, phase: 'Análisis', schema: RES })

const revisor = (par, idx) => agent(
`Sos revisor adversarial de un análisis gramatical palabra por palabra del Corán (en español). Tu trabajo es encontrar y CORREGIR errores, no aprobar.
Leé ${DIR}/ESPECIFICACION.md. Revisá los archivos ${DIR}/salida/ de estas aleyas: ${par.flatMap(t => t.ayas).join(', ')}, comparando cada uno con su ${DIR}/base/.
Prioridades:
1. iʿrāb incoherente con los rasgos del corpus (caso, modo, voz, forma verbal), funciones sintácticas mal asignadas (mubtadaʾ/khabar, fāʿil/mafʿūl, ḥāl, tamyīz, naʿt, badal, idāfa, jawāb al-sharṭ), marcas de caso equivocadas (fatḥa/ḍamma/kasra, yāʾ/wāw del plural, nūn de los cinco verbos).
2. Afirmaciones de tafsir o de fuentes que parezcan inventadas: citas literales, números de hadiz, páginas, atribuciones dudosas a un autor, diferencias sunní/chií exageradas o falsas. Si no podés sostenerlas, suavizalas, quitalas o marcá «referencia sin cotejar». Podés cotejar con WebFetch puntos concretos.
3. Transliteración inconsistente con la regla del vault y traducciones que contradigan el análisis.
4. Aleyas con discusión conocida (abrogación, fiqh del ayuno, hajj, divorcio, usura, deuda, qibla, Āyat al-Kursī, letras aisladas) sin entrada de tafsir.
Editá los archivos en el lugar y corré python3 -I ${DIR}/validar.py sobre ellos al final. Si falta un archivo de salida, escribilo vos con el mismo formato.
Devolvé cuántos archivos revisaste, la lista de correcciones relevantes (breves, con aleya:palabra), lo que quedó pendiente y la última línea del validador.`,
  { label: `revisión ${par[0].desde}–${par[par.length - 1].hasta}`, phase: 'Revisión', schema: REV })

// Un revisor por par de tramos, salvo que el par pase de 90 aleyas (suras de aleyas cortas): entonces uno por tramo.
const pares = []
for (let i = 0; i < T.length;) {
  if (i + 1 < T.length && T[i].ayas.length + T[i + 1].ayas.length <= 90) { pares.push([T[i], T[i + 1]]); i += 2 }
  else { pares.push([T[i]]); i += 1 }
}
const out = await pipeline(pares,
  (par, _o, i) => parallel(par.map((t, j) => () => analista(t, i * 2 + j))),
  (an, par, i) => revisor(par, i).then(r => ({ analisis: an, revision: r })))
return out
