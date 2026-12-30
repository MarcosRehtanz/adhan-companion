#!/usr/bin/env python3
"""Arma los datos del Diccionario de Adhani desde data/quran-analisis/<sura>.json.

Salida en public/quran/diccionario/: `indice.json` (lemas, raíces y apariciones) y `sura-<n>.json`
(análisis de cada palabra por aleya, con `tok`: la palabra del corpus que corresponde a cada token
del texto Tanzil que muestra el lector; null en marcas de pausa y en la basmala antepuesta a 2:1).
El tafsir solo se incluye con --con-tafsir (decisión del usuario del 30/12/2026: publicarlo recién
cuando esté cotejado). Uso: python3 scripts/prepare-diccionario.py [--con-tafsir]
"""
import collections, json, pathlib, re, sys, unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'quran-analisis'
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

def tokens(s, a, texto, palabras):
    """Para cada token del lector (split por espacios), el `n` de la palabra del corpus o None."""
    toks = texto.split()
    res, i = [], 0
    if (s, a) == (2, 1) and toks[:4] == BASMALA.split():
        res, toks = [None] * 4, toks[4:]
    for t in toks:
        if es_marca(t):
            res.append(None); continue
        if i >= len(palabras):
            raise SystemExit(f'{s}:{a}: sobran tokens')
        w = palabras[i]['ar']
        res.append(palabras[i]['n'])
        if ' ' in w:  # 2:181 «بَعْدَ مَا»: dos tokens, una palabra
            partes = w.split()
            if t == partes[0]:
                continue
        i += 1
    if i != len(palabras):
        raise SystemExit(f'{s}:{a}: tokens {i} != palabras {len(palabras)}')
    return res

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
                                    'tr': collections.Counter(), 'tr_simple': collections.Counter(), 'oc': [], 'buscar': set()}
                    orden.append(clave)
                L = lemas[clave]
                L['cat'][categoria(p['categoria'])] += 1
                if p.get('raiz_sentido'): L['rs'][p['raiz_sentido']] += 1
                (L['lit_simple'] if len(p.get('segmentos') or []) <= 1 else L['lit'])[p['literal']] += 1
                L['tr'][p['translit']] += 1
                if len(p.get('segmentos') or []) <= 1: L['tr_simple'][p['translit']] += 1
                L['oc'].append([s, a, p['n'], p['ar'], p['literal']])
                L['buscar'].update({norm_ar(p['ar']), norm_la(p['translit'])})
                ws.append({'n': p['n'], 'ar': p['ar'], 'tr': p['translit'], 'lit': p['literal'], 'ctx': p['contexto'],
                           'lema': L['id'], 'raiz': raiz, 'rs': p.get('raiz_sentido'), 'cat': p['categoria'],
                           'morf': p['morfologia'], 'seg': [[g.get('ar', ''), g.get('funcion', '')] for g in p.get('segmentos') or []],
                           'irab': [p['irab']['ar'], p['irab']['es']], 'nota': p.get('nota') or None})
            aya = {'tok': tokens(s, a, texto[(s, a)], x['palabras']), 'sint': x['irab_aya'], 'w': ws}
            if CON_TAFSIR and x.get('tafsir'):
                aya['tafsir'] = x['tafsir']
            ayas[str(a)] = aya
        (OUT / f'sura-{s}.json').write_text(json.dumps({'sura': s, 'ayas': ayas}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    raices = collections.defaultdict(lambda: {'sentido': collections.Counter(), 'lemas': []})
    lista = []
    for clave in orden:
        L = lemas[clave]
        glosas = [g for g, _ in (L['lit_simple'] + L['lit']).most_common()]
        es = (L['lit_simple'].most_common(1) or L['lit'].most_common(1))[0][0]
        sentidos = [g for g in glosas if g != es][:3]
        L['buscar'].update({norm_ar(L['ar'])} | {norm_la(g) for g in glosas[:6]})
        if L['raiz']:
            L['buscar'].add(L['raiz'].replace(' ', ''))
            R = raices[L['raiz']]; R['sentido'].update(L['rs']); R['lemas'].append(L['id'])
        lista.append({'id': L['id'], 'ar': L['ar'], 'raiz': L['raiz'], 'cat': [c for c, _ in L['cat'].most_common()],
                      'es': es, 'sentidos': sentidos, 'tr': (L['tr_simple'].most_common(1) or L['tr'].most_common(1))[0][0], 'n': len(L['oc']),
                      'oc': L['oc'], 'buscar': ' '.join(sorted(k for k in L['buscar'] if k))})
    indice = {'version': 1, 'suras': sorted({o[0] for L in lista for o in L['oc']}), 'tafsir': CON_TAFSIR,
              'fuente': {'morfologia': 'Quranic Arabic Corpus 0.4 (Kais Dukes, GNU GPL) — https://corpus.quran.com',
                         'texto': 'Tanzil Uthmani', 'analisis': 'Iʿrāb, traducciones y notas elaborados con ayuda de IA y revisados (29/12/2026); ver data/quran-analisis/README.md'},
              'lemas': lista,
              'raices': {r: {'sentido': v['sentido'].most_common(1)[0][0] if v['sentido'] else '', 'lemas': v['lemas']} for r, v in raices.items()}}
    (OUT / 'indice.json').write_text(json.dumps(indice, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for p in sorted(OUT.glob('*.json')):
        print(f'{p.name}: {p.stat().st_size // 1024} KB')
    print(f'{len(lista)} lemas, {len(raices)} raíces, tafsir={"sí" if CON_TAFSIR else "no"}')

main()
