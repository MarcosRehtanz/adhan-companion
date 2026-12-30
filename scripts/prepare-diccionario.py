#!/usr/bin/env python3
"""Arma los datos del Diccionario de Adhani.

Dos niveles (decisión del usuario del 30/12/2026):
- **Análisis completo** desde data/quran-analisis/<sura>.json (hoy Al-Fātiḥa y Al-Baqara): `sura-<n>.json`
  con significado en contexto, iʿrāb y sintaxis, e `indice.json` (lemas, raíces y apariciones).
- **Nivel de diccionario** para el resto, sin IA: `lexico/<n>.json` con el lema, la raíz y la morfología de cada
  palabra según el Quranic Arabic Corpus (data/quran-morfologia/), y el significado del índice cuando el lema ya
  está analizado.

`tok` da, para cada token del texto Tanzil que muestra el lector (split por espacios), el `n` de su palabra del
corpus; null en marcas de pausa; -1…-4 en la basmala antepuesta a la aleya 1 (se analiza con 1:1).
El tafsir solo se incluye con --con-tafsir (publicarlo recién cuando esté cotejado).
Uso: python3 scripts/prepare-diccionario.py [--con-tafsir]
"""
import collections, json, pathlib, re, sys, unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'quran-analisis'
MORF = ROOT / 'data' / 'quran-morfologia' / 'quran-morphology.txt'
OUT = ROOT / 'public' / 'quran' / 'diccionario'
CON_TAFSIR = '--con-tafsir' in sys.argv
BASMALA = ''  # se completa con 1:1 del propio archivo

def es_marca(tok):
    return all(unicodedata.category(c)[0] in 'MPS' for c in tok)

def norm_ar(t):
    """Árabe sin vocales ni tatwīl, alif unificado. La alif daga cuenta como alif (كتٰب → كتاب)."""
    t = t.replace('ٰ', 'ا')
    t = ''.join(c for c in unicodedata.normalize('NFC', t) if unicodedata.category(c) != 'Mn')
    for a, b in (('ٱ', 'ا'), ('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه'), ('ؤ', 'و'), ('ئ', 'ي'), ('ـ', '')):
        t = t.replace(a, b)
    return t.replace('ء', '').replace(' ', '')

def norm_la(t):
    t = unicodedata.normalize('NFD', t.lower())
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return re.sub(r"[ʿʾ'’\-\s.,;:«»()]", '', t)

def norm_raiz(r):
    """La hamza de la raíz se escribe ء sin importar su soporte (أ ل ه = ء ل ه)."""
    if not r:
        return None
    for a in 'أإؤئآ':
        r = r.replace(a, 'ء')
    return r

CATEGORIAS = (('verbo', 'verbo'), ('propio', 'nombre propio'), ('participio', 'participio'), ('adjetivo', 'adjetivo'),
              ('masdar', 'sustantivo'), ('maṣdar', 'sustantivo'), ('sustantivo', 'sustantivo'), ('demostrativo', 'demostrativo'),
              ('relativo', 'pronombre relativo'), ('interrogativ', 'interrogativo'), ('condicional', 'condicional'),
              ('pronombre', 'pronombre'), ('preposición', 'preposición'), ('conjunción', 'conjunción'), ('negativ', 'negación'),
              ('partícula', 'partícula'), ('nombre', 'sustantivo'))

def categoria(c):
    """Categoría del núcleo de la palabra (lo que va antes de «+»), en un vocabulario cerrado."""
    nucleo = c.split('+')[0].strip().lower()
    for clave, valor in CATEGORIAS:
        if clave in nucleo:
            return valor
    return nucleo or 'otra'

def texto_lector():
    lineas = {}
    for l in (ROOT / 'public' / 'quran' / 'quran-uthmani.txt').read_text(encoding='utf-8').splitlines():
        p = l.split('|', 2)
        if len(p) == 3 and p[0].isdigit():
            lineas[(int(p[0]), int(p[1]))] = p[2]
    return lineas

def esqueleto(t):
    """Solo las letras, sin alif ni hamza: compara un token del lector con una palabra del corpus."""
    t = ''.join(c for c in t if unicodedata.category(c) == 'Lo')
    for x, y in (('ى', 'ي'), ('ة', 'ه'), ('ؤ', 'و'), ('ئ', 'ي')):
        t = t.replace(x, y)
    return re.sub('[اٱأإآء]', '', t)

def es_basmala(toks):
    return [esqueleto(t) for t in toks[:4]] == [esqueleto(t) for t in BASMALA.split()]

def tokens(s, a, texto, palabras):
    """Para cada token del lector, el `n` (1…) de su palabra del corpus; None en marcas de pausa; -1…-4 en la
    basmala antepuesta a la aleya 1. Varios tokens pueden formar una palabra («بَعْدَ مَا» en 2:181, 8:6, 13:37)."""
    toks = texto.split()
    res, i, j = [], 0, 0
    if a == 1 and s != 1 and es_basmala(toks):
        res, toks = [-1, -2, -3, -4], toks[4:]
    while j < len(toks):
        t = toks[j]
        if es_marca(t):
            res.append(None); j += 1; continue
        if i >= len(palabras):
            raise SystemExit(f'{s}:{a}: sobran tokens')
        w = esqueleto(palabras[i])
        if esqueleto(t) != w and j + 1 < len(toks):
            k, acc = j + 1, esqueleto(t)
            while k < len(toks) and len(acc) < len(w):
                if not es_marca(toks[k]): acc += esqueleto(toks[k])
                k += 1
            if acc == w:
                res.extend(None if es_marca(toks[x]) else i + 1 for x in range(j, k))
                j, i = k, i + 1
                continue
        res.append(i + 1); j += 1; i += 1
    if i != len(palabras):
        raise SystemExit(f'{s}:{a}: tokens {i} != palabras {len(palabras)}')
    return res

# --- Nivel de diccionario: morfología del corpus en español ---------------------------------------------
PARTICULAS = {
    'P': 'preposición', 'CONJ': 'conjunción coordinante', 'REM': 'partícula de reanudación', 'NEG': 'partícula negativa',
    'PRO': 'partícula de prohibición', 'INTG': 'partícula interrogativa', 'EMPH': 'lām de énfasis', 'SUB': 'partícula subordinante',
    'RES': 'partícula restrictiva', 'EXP': 'partícula de excepción', 'COND': 'partícula condicional', 'CERT': 'partícula de certeza (qad)',
    'VOC': 'partícula vocativa', 'RSLT': 'fāʾ de resultado', 'PRP': 'lām de finalidad', 'CIRC': 'wāw circunstancial',
    'SUP': 'partícula suplementaria', 'PREV': 'partícula preventiva', 'FUT': 'partícula de futuro (sa-)', 'RET': 'partícula de retracción',
    'ANS': 'partícula de respuesta', 'EXL': 'partícula explicativa', 'AMD': 'partícula de enmienda', 'INC': 'partícula incoativa',
    'INT': 'partícula explicativa (an)', 'EXH': 'partícula de exhortación', 'SUR': 'partícula de sorpresa', 'AVR': 'partícula de rechazo',
    'CAUS': 'fāʾ causal', 'EQ': 'partícula de equivalencia', 'COM': 'wāw de compañía', 'ATT': 'partícula de atención',
    'DET': 'artículo determinado (al-)', 'INL': 'letras aisladas', 'ADDR': 'kāf de alocución', 'DIST': 'lām de distancia',
    'ACC': 'partícula de la familia de inna', 'NV': 'nombre verbal',
}
NOMINALES = (('PN', 'nombre propio'), ('ADJ', 'adjetivo'), ('ACT_PCPL', 'participio activo'), ('PASS_PCPL', 'participio pasivo'),
             ('VN', 'maṣdar (sustantivo verbal)'), ('PRON', 'pronombre'), ('DEM', 'demostrativo'), ('REL', 'pronombre relativo'),
             ('T', 'adverbio de tiempo'), ('LOC', 'adverbio de lugar'))
CATEGORIA_CORTA = {'nombre propio': 'nombre propio', 'adjetivo': 'adjetivo', 'participio activo': 'participio', 'participio pasivo': 'participio',
                   'maṣdar (sustantivo verbal)': 'sustantivo', 'pronombre': 'pronombre', 'demostrativo': 'demostrativo',
                   'pronombre relativo': 'pronombre relativo', 'adverbio de tiempo': 'adverbio', 'adverbio de lugar': 'adverbio'}
ROMANOS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
CASOS = {'NOM': 'nominativo', 'ACC': 'acusativo', 'GEN': 'genitivo'}
MODOS = {'IND': 'indicativo', 'SUBJ': 'subjuntivo', 'JUS': 'yusivo'}

def png(tags):
    """Persona, género y número: «3.ª m. pl.», «masc. sg.»…"""
    for t in tags:
        m = re.fullmatch(r'([123])?([MF])?([SDP])?', t)
        if m and t:
            per, gen, num = m.groups()
            partes = []
            if per: partes.append(f'{per}.ª')
            if gen: partes.append(('m.' if per else 'masc.') if gen == 'M' else ('f.' if per else 'fem.'))
            if num: partes.append({'S': 'sg.', 'D': 'dual', 'P': 'pl.'}[num])
            return ' '.join(partes)
    return ''

def leer_segmento(rasgos):
    tags = [t for t in rasgos.split('|') if t and not t.startswith(('ROOT:', 'LEM:'))]
    d = {'tags': tags}
    for t in rasgos.split('|'):
        if t.startswith('ROOT:'): d['raiz'] = t[5:]
        if t.startswith('LEM:'): d['lema'] = t[4:]
    return d

def etiqueta_particula(tags):
    fam = next((t[4:] for t in tags if t.startswith('FAM:')), None)
    base = next((PARTICULAS[t] for t in tags if t in PARTICULAS), 'partícula')
    return base + (f' (de la familia de {fam})' if fam else '')

def describir(pos, tags):
    """(categoría corta, morfología en español) del núcleo de la palabra."""
    if pos == 'V':
        tipo = 'perfecto' if 'PERF' in tags else 'imperativo' if 'IMPV' in tags else 'imperfecto'
        vf = next((int(t[3:]) for t in tags if t.startswith('VF:')), 0)
        modo = next((MODOS.get(t[5:], '') for t in tags if t.startswith('MOOD:')), '')
        fam = next((t[4:] for t in tags if t.startswith('FAM:')), None)
        partes = [f'verbo {tipo}', f'forma {ROMANOS[vf]}' if vf else '', png(tags), modo, 'voz pasiva' if 'PASS' in tags else 'voz activa',
                  f'de la familia de {fam}' if fam else '']
        return 'verbo', ', '.join(p for p in partes if p)
    if pos == 'N':
        base = next((v for k, v in NOMINALES if k in tags), 'sustantivo')
        vf = next((int(t[3:]) for t in tags if t.startswith('VF:')), 0)
        partes = [base, f'forma {ROMANOS[vf]}' if vf > 1 else '', png(tags), next((CASOS[t] for t in tags if t in CASOS), ''),
                  'indeterminado' if 'INDEF' in tags else '']
        return CATEGORIA_CORTA.get(base, 'sustantivo'), ', '.join(p for p in partes if p)
    return 'partícula', etiqueta_particula(tags)

def etiqueta_afijo(seg):
    tags = seg['tags']
    if 'PRON' in tags and 'SUFF' in tags:
        return f'pronombre sufijo, {png(tags)}'.rstrip(', ')
    return etiqueta_particula(tags)

def leer_corpus():
    palabras = collections.defaultdict(lambda: collections.defaultdict(list))
    for l in MORF.read_text(encoding='utf-8').splitlines():
        p = l.split('\t')
        if len(p) < 4 or not p[0][0].isdigit():
            continue
        s, a, w, _ = map(int, p[0].split(':'))
        seg = leer_segmento(p[3]); seg['ar'] = p[1]; seg['pos'] = p[2]
        palabras[(s, a)][w].append(seg)
    return palabras

def raiz_espaciada(r):
    return norm_raiz(' '.join(r)) if r else None

def limpiar_glosa(g):
    """Significado de diccionario sin el artículo indefinido ni el «de» del estado constructo («Señor de» → «Señor»)."""
    g = re.sub(r'^(un|una|unos|unas|el|la|los|las) ', '', g.strip())
    return re.sub(r' de$', '', g)

PEGADOS_INICIO = {'y', 'pues', 'entonces', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'nuestro', 'nuestra', 'nuestros', 'nuestras',
                  'vuestro', 'vuestra', 'vuestros', 'vuestras', 'a', 'al', 'de', 'del', 'para', 'en', 'con', 'por', 'el', 'la', 'los', 'las',
                  'un', 'una', 'unos', 'unas', 'oh', '¡oh'}
PEGADOS_FIN = {'de', 'nuestro', 'nuestra', 'vuestro', 'vuestra', 'suyo', 'suya', 'mío', 'mía', 'tuyo', 'tuya', 'ellos', 'ellas',
               'él', 'ella', 'vosotros', 'nosotros', 'mí', 'ti', 'sí', 'les', 'le', 'lo', 'la', 'los', 'las', 'nos', 'os', 'me', 'te'}

def nucleo_glosa(g):
    """La glosa sin lo que aportan prefijos y sufijos («y su Señor» → «Señor»), para elegir el significado de diccionario."""
    t = limpiar_glosa(g).split()
    while len(t) > 1 and t[0].lower() in PEGADOS_INICIO: t = t[1:]
    while len(t) > 1 and t[-1].lower().strip('.,;:') in PEGADOS_FIN: t = t[:-1]
    return ' '.join(t)

def transliteracion(L, es):
    """La transliteración de las apariciones cuya glosa da el significado elegido (así «Señor» no lleva la del plural)."""
    simples, todas = collections.Counter(), collections.Counter()
    for (g, t, sola), k in L['pares'].items():
        if nucleo_glosa(g) == es or limpiar_glosa(g) == es:
            (simples if sola else todas)[t] += k
    return (simples.most_common(1) or todas.most_common(1) or L['tr_simple'].most_common(1) or L['tr'].most_common(1))[0][0]

def lexico(texto, lemas, orden, analizadas):
    """Escribe lexico/<n>.json para las suras sin análisis completo y devuelve las apariciones de cada lema
    analizado en todo el Corán. Lemas nuevos: sin significado propio (se muestra el sentido de la raíz si se conoce)."""
    corpus = leer_corpus()
    sentido_raiz = collections.defaultdict(collections.Counter)
    for L in lemas.values():
        if L['raiz']: sentido_raiz[L['raiz']].update(L['rs'])
    glosa = {}
    for clave in orden:
        L = lemas[clave]
        nucleos, simples = collections.Counter(), collections.Counter()
        for g, k in (L['lit_simple'] + L['lit']).items(): nucleos[nucleo_glosa(g)] += k
        for g, k in (L['lit_simple'] or L['lit']).items(): simples[limpiar_glosa(g)] += k
        g0 = (nucleos if L['raiz'] else simples).most_common(1)[0][0]
        glosa[clave] = (g0, transliteracion(L, g0))
        continue
        glosa[clave] = ((nucleos if L['raiz'] else simples).most_common(1)[0][0],
                        (L['tr_simple'].most_common(1) or L['tr'].most_common(1))[0][0])
    por_lema = {k[0]: k for k in orden}  # respaldo si la raíz no coincide
    nq = collections.Counter()
    nuevos = {}
    (OUT / 'lexico').mkdir(exist_ok=True)
    for old in (OUT / 'lexico').glob('*.json'):
        old.unlink()
    sin_basmala = 0
    for s in range(1, 115):
        ayas, usados, tabla = {}, {}, {}
        def et(txt):
            if txt not in tabla: tabla[txt] = len(tabla)
            return tabla[txt]
        a = 1
        while (s, a) in texto:
            ws = corpus[(s, a)]
            formas = [''.join(g['ar'] for g in ws[n]) for n in sorted(ws)]
            filas = []
            for n in sorted(ws):
                segs = ws[n]
                nucleo = next((g for g in segs if 'PREF' not in g['tags'] and 'SUFF' not in g['tags']), segs[0])
                raiz = raiz_espaciada(nucleo.get('raiz'))
                lema_ar = nucleo.get('lema') or nucleo['ar']
                clave = (lema_ar, raiz or '')
                if clave not in lemas and lema_ar in por_lema and not raiz:
                    clave = por_lema[lema_ar]
                nq[clave] += 1
                cat, morf = describir(nucleo['pos'], nucleo['tags'])
                if clave in lemas:
                    L = lemas[clave]; lid = L['id']
                    if lid not in usados: usados[lid] = [L['ar'], L['raiz'], (sentido_raiz[L['raiz']].most_common(1) or [('', 0)])[0][0] if L['raiz'] else '', cat, *glosa[clave], 1]
                else:
                    if clave not in nuevos: nuevos[clave] = 100000 + len(nuevos)
                    lid = nuevos[clave]
                    if lid not in usados: usados[lid] = [lema_ar, raiz, (sentido_raiz[raiz].most_common(1) or [('', 0)])[0][0] if raiz else '', cat, None, None, 0]
                partes = [[g['ar'], et(etiqueta_afijo(g) if g is not nucleo else morf)] for g in segs] if len(segs) > 1 else []
                filas.append([lid, et(morf), partes])
            if s not in analizadas:
                ayas[str(a)] = {'tok': tokens(s, a, texto[(s, a)], formas), 'w': filas}
                if a == 1 and s not in (1, 9) and ayas[str(a)]['tok'][:1] != [-1]: sin_basmala += 1
            a += 1
        if s in analizadas:
            continue
        datos = {'sura': s, 'lemas': {str(k): v for k, v in usados.items()}, 'et': list(tabla), 'ayas': ayas}
        (OUT / 'lexico' / f'{s}.json').write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    if sin_basmala:
        raise SystemExit(f'{sin_basmala} suras sin basmala reconocida')
    print(f'nivel de diccionario: {len(nuevos)} lemas sin análisis todavía')
    return nq

def main():
    global BASMALA
    texto = texto_lector()
    BASMALA = texto[(1, 1)]
    OUT.mkdir(parents=True, exist_ok=True)
    lemas = {}
    orden = []
    for f in sorted(SRC.glob('[0-9]*.json'), key=lambda p: int(p.stem)):
        datos = json.loads(f.read_text(encoding='utf-8'))
        s = datos['sura']
        ayas = {}
        for x in datos['ayas']:
            a = x['aya']
            ws = []
            for p in x['palabras']:
                raiz = norm_raiz(p['raiz'])
                clave = (p['lema'], raiz or '')
                if clave not in lemas:
                    lemas[clave] = {'id': len(orden) + 1, 'ar': p['lema'], 'raiz': raiz, 'rs': collections.Counter(),
                                    'cat': collections.Counter(), 'lit_simple': collections.Counter(), 'lit': collections.Counter(),
                                    'tr': collections.Counter(), 'tr_simple': collections.Counter(), 'pares': collections.Counter(), 'oc': [], 'buscar': set()}
                    orden.append(clave)
                L = lemas[clave]
                L['cat'][categoria(p['categoria'])] += 1
                if p.get('raiz_sentido'): L['rs'][p['raiz_sentido']] += 1
                (L['lit_simple'] if len(p.get('segmentos') or []) <= 1 else L['lit'])[p['literal']] += 1
                L['tr'][p['translit']] += 1
                L['pares'][(p['literal'], p['translit'], len(p.get('segmentos') or []) <= 1)] += 1
                if len(p.get('segmentos') or []) <= 1: L['tr_simple'][p['translit']] += 1
                L['oc'].append([s, a, p['n'], p['ar'], p['literal']])
                L['buscar'].update({norm_ar(p['ar']), norm_la(p['translit'])})
                ws.append({'n': p['n'], 'ar': p['ar'], 'tr': p['translit'], 'lit': p['literal'], 'ctx': p['contexto'],
                           'lema': L['id'], 'raiz': raiz, 'rs': p.get('raiz_sentido'), 'cat': p['categoria'],
                           'morf': p['morfologia'], 'seg': [[g.get('ar', ''), g.get('funcion', '')] for g in p.get('segmentos') or []],
                           'irab': [p['irab']['ar'], p['irab']['es']], 'nota': p.get('nota') or None})
            aya = {'tok': tokens(s, a, texto[(s, a)], [p['ar'] for p in x['palabras']]), 'sint': x['irab_aya'], 'w': ws}
            if CON_TAFSIR and x.get('tafsir'):
                aya['tafsir'] = x['tafsir']
            ayas[str(a)] = aya
        (OUT / f'sura-{s}.json').write_text(json.dumps({'sura': s, 'ayas': ayas}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    analizadas = {int(f.stem) for f in SRC.glob('[0-9]*.json')}
    nq = lexico(texto, lemas, orden, analizadas)
    raices = collections.defaultdict(lambda: {'sentido': collections.Counter(), 'lemas': []})
    lista = []
    for clave in orden:
        L = lemas[clave]
        # Las glosas se cuentan sin artículo ni «de» del constructo: «Señor de», «el Señor» y «Señor» suman juntas.
        simples, todas = collections.Counter(), collections.Counter()
        for g, k in L['lit_simple'].items(): simples[limpiar_glosa(g)] += k
        for g, k in (L['lit_simple'] + L['lit']).items(): todas[limpiar_glosa(g)] += k
        glosas = [g for g, _ in todas.most_common()]
        # Con raíz (sustantivos, verbos…): el núcleo de todas las glosas. Partículas y pronombres: su glosa suelta.
        nucleos = collections.Counter()
        for g, k in (L['lit_simple'] + L['lit']).items(): nucleos[nucleo_glosa(g)] += k
        es = nucleos.most_common(1)[0][0] if L['raiz'] else (simples.most_common(1) or todas.most_common(1))[0][0]
        sentidos = [g for g in glosas if g != es][:3]
        L['buscar'].update({norm_ar(L['ar'])} | {norm_la(g) for g in glosas[:6]})
        if L['raiz']:
            L['buscar'].add(L['raiz'].replace(' ', ''))
            R = raices[L['raiz']]; R['sentido'].update(L['rs']); R['lemas'].append(L['id'])
        lista.append({'id': L['id'], 'ar': L['ar'], 'raiz': L['raiz'], 'cat': [c for c, _ in L['cat'].most_common()],
                      'es': es, 'sentidos': sentidos, 'tr': transliteracion(L, es), 'n': len(L['oc']), 'nq': nq.get(clave, len(L['oc'])),
                      'oc': L['oc'], 'buscar': ' '.join(sorted(k for k in L['buscar'] if k))})
    indice = {'version': 1, 'suras': sorted({o[0] for L in lista for o in L['oc']}), 'tafsir': CON_TAFSIR,
              'fuente': {'morfologia': 'Quranic Arabic Corpus 0.4 (Kais Dukes, GNU GPL) — https://corpus.quran.com',
                         'texto': 'Tanzil Uthmani', 'analisis': 'Iʿrāb, traducciones y notas elaborados con ayuda de IA y revisados (29/12/2026); ver data/quran-analisis/README.md'},
              'lemas': lista,
              'raices': {r: {'sentido': v['sentido'].most_common(1)[0][0] if v['sentido'] else '', 'lemas': v['lemas']} for r, v in raices.items()}}
    (OUT / 'indice.json').write_text(json.dumps(indice, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for p in sorted(OUT.glob('*.json')):
        print(f'{p.name}: {p.stat().st_size // 1024} KB')
    lex = sorted((OUT / 'lexico').glob('*.json'))
    print(f'lexico/: {len(lex)} suras, {sum(p.stat().st_size for p in lex) // 1024} KB')
    print(f'{len(lista)} lemas, {len(raices)} raíces, tafsir={"sí" if CON_TAFSIR else "no"}')

main()
