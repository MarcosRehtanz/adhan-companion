"""Genera las notas del vault y el JSON del repo a partir de salida/. Uso: generar.py <vault> <repo>"""
import json,glob,os,sys,collections,re
D=os.environ.get('TRABAJO','/tmp/coran-analisis')  # carpeta de trabajo con base/ y salida/
V,R=sys.argv[1],sys.argv[2]
NOM={1:("Al-Fatiha","La Apertura",7),2:("Al-Baqara","La vaca",286),3:("Al-Imran","La familia de ʿImrān",200),4:("An-Nisa","Las mujeres",176),5:("Al-Maida","La mesa servida",120),6:("Al-Anam","El ganado",165),7:("Al-Araf","Los lugares elevados",206),8:("Al-Anfal","El botín",75),9:("At-Tawba","El arrepentimiento",129),10:("Yunus","Jonás",109),11:("Hud","Hūd",123),12:("Yusuf","José",111),13:("Ar-Rad","El trueno",43),14:("Ibrahim","Abraham",52),15:("Al-Hijr","Al-Ḥijr",99),16:("An-Nahl","Las abejas",128),17:("Al-Isra","El viaje nocturno",111),18:("Al-Kahf","La caverna",110),19:("Maryam","María",98),20:("Ta-Ha","Ṭā Hā",135),21:("Al-Anbiya","Los profetas",112),22:("Al-Hajj","La peregrinación",78),23:("Al-Muminun","Los creyentes",118),24:("An-Nur","La Luz",64),25:("Al-Furqan","El Discernimiento",77),26:("Ash-Shuara","Los Poetas",227),27:("An-Naml","Las hormigas",93),28:("Al-Qasas","El relato",88),29:("Al-Ankabut","La araña",69)}
VOC="Raíces del análisis palabra por palabra"
def nota_sura(s):
  """Enlace a la nota de lectura de la sura si existe en el vault; si no, al cuaderno de lectura."""
  n=NOM[s][0]
  return f'[[{s}. {n}|{n}]]' if os.path.exists(f'{V}/11 Lectura del Corán/{s}. {n}.md') else '[[Lectura del Corán]]' 
FU_QAC="Quranic Arabic Corpus 0.4 (Kais Dukes, GPL; https://corpus.quran.com) — raíz, lema y morfología"
FU_TXT="Texto uthmani de Tanzil 1.0.2 (CC BY-ND), numeración de El Cairo"
def cargar():
  d={}
  for f in glob.glob(D+'/salida/*.json'):
    x=json.load(open(f,encoding='utf-8'))
    for p in x['palabras']: p['raiz']=nr(p['raiz'])
    d[(x['sura'],x['aya'])]=x
  return d
def nr(r):
  if not r: return r
  for a in 'أإؤئآ': r=r.replace(a,'ء')
  return r
def esc(t): return (t or '').replace('|','\\|').replace('\n',' ')
def nota_aya(x,base):
  s,a=x['sura'],x['aya']; n,_,tot=NOM[s]
  L=[]
  fu=[FU_QAC,FU_TXT]
  for t in x.get('tafsir',[]):
    for f in t.get('fuentes',[]):
      if f not in fu: fu.append(f)
  L+=['---',f'title: "{n} {a}"','estado: desarrollada',f'etiquetas: ["corán", "palabra-por-palabra", "sura-{s}"]','fuentes:']
  L+=[f'  - {json.dumps(f,ensure_ascii=False)}' for f in [f"Corán {s}:{a}"]+fu]
  L+=['---','',f'# {n} {a}','',f'**Corán {s}:{a}** · {nota_sura(s)} · [[{n} palabra por palabra|Índice de la sura]]']
  nav=[]
  if a>1: nav.append(f'← [[{n} {a-1}]]')
  if a<tot: nav.append(f'[[{n} {a+1}]] →')
  if nav: L.append(' · '.join(nav))
  L+=['','## Texto','',' '.join(base['texto'].split()[4:]) if a==1 and s not in (1,9) and base.get('nota_texto') else base['texto'],'',f"*{x['translit']}*",'',x['traduccion'],'']
  L+=['## Palabras','','| # | Árabe | Transliteración | Significado | Raíz | Categoría |','|---|---|---|---|---|---|']
  for p in x['palabras']:
    r=f"[[{VOC}#{p['raiz']}\\|{p['raiz']}]]" if p.get('raiz') else '—'
    L.append(f"| {p['n']} | {esc(p['ar'])} | *{esc(p['translit'])}* | {esc(p['literal'])} | {r} | {esc(p['categoria'])} |")
  L+=['','## Análisis de cada palabra','']
  for p in x['palabras']:
    L+=[f"### {p['n']}. {p['ar']} — *{p['translit']}*",'']
    L.append(f"- **Literal:** {p['literal']}")
    L.append(f"- **En esta aleya:** {p['contexto']}")
    if p.get('raiz'): L.append(f"- **Raíz:** {p['raiz']} — {p.get('raiz_sentido') or ''}")
    L.append(f"- **Lema:** {p['lema']} · **Categoría:** {p['categoria']}")
    L.append(f"- **Morfología:** {p['morfologia']}")
    sg=p.get('segmentos') or []
    if len(sg)>1 or sg: L.append('- **Segmentos:** '+' + '.join(f"{g.get('ar','')} ({g.get('funcion','')})" for g in sg))
    L.append(f"- **Iʿrāb:** {p['irab']['ar']}")
    L.append(f"  - {p['irab']['es']}")
    if p.get('nota'): L.append(f"- **Nota:** {p['nota']}")
    if p.get('verificacion')=='por verificar': L.append('- *Por verificar.*')
    L.append('')
  L+=['## Sintaxis de la aleya','',x['irab_aya'],'']
  if x.get('tafsir'):
    L+=['## Tafsir','']
    for t in x['tafsir']:
      L+=[f"### {t['tema']}",'',f"- **Lectura sunní:** {t['sunni']}",f"- **Lectura chií:** {t['chii']}"]
      if t.get('verificacion')!='cotejado': L.append('- *Referencias sin cotejar.*')
      L.append('')
  if x.get('dudas'):
    L+=['## Por verificar','']+[f'- {q}' for q in x['dudas']]+['']
  L+=['## Fuentes','',f'- Corán {s}:{a}']+[f'- {f}' for f in fu]
  return '\n'.join(L)+'\n'
def main():
  d=cargar(); base={}
  for f in glob.glob(D+'/base/*.json'):
    b=json.load(open(f,encoding='utf-8')); base[(b['sura'],b['aya'])]=b
  falt=[k for k in base if k not in d]
  if falt: print('faltan',len(falt),sorted(falt)[:10])
  raices=collections.defaultdict(lambda:{'sentido':collections.Counter(),'lemas':collections.defaultdict(list)})
  hechas=[s for s in NOM if all((s,a) in d for a in range(1,NOM[s][2]+1))]
  for s in hechas:
    n,es,tot=NOM[s]
    carp=f'{V}/11 Lectura del Corán/Palabra por palabra/{n}'; os.makedirs(carp,exist_ok=True)
    for a in range(1,tot+1):
      x=d.get((s,a))
      if not x: continue
      open(f'{carp}/{n} {a}.md','w',encoding='utf-8').write(nota_aya(x,base[(s,a)]))
      for p in x['palabras']:
        if p.get('raiz'):
          r=raices[p['raiz']]; r['sentido'][p.get('raiz_sentido') or '']+=1
          r['lemas'][(p['lema'],p['categoria'])].append((s,a,p['literal']))
    idx=['---',f'title: "{n} palabra por palabra"','estado: desarrollada',f'etiquetas: ["corán", "palabra-por-palabra", "sura-{s}"]','fuentes:',f'  - "Corán {s}:1–{tot}"',f'  - "{FU_QAC}"','---','',f'# {n} palabra por palabra','',
      f'Análisis gramatical de cada palabra de la sura {s} ({es}): transliteración, significado, raíz, lema, morfología, iʿrāb, sintaxis de cada aleya y lecturas de tafsir sunní y chií. Nota de lectura: {nota_sura(s)}. Raíces: [[{VOC}]]. Cómo se hizo y cuánto confiar: [[Metodología del análisis palabra por palabra]].','',
      '> Morfología del Quranic Arabic Corpus; iʿrāb, traducción y tafsir elaborados con agentes y revisados, con las referencias de tafsir marcadas «sin cotejar» cuando no se verificaron en la fuente. Ver «Por verificar» en cada aleya.','','## Aleyas','']
    for a in range(1,tot+1):
      x=d.get((s,a))
      if x: idx.append(f"- [[{n} {a}|{s}:{a}]] — {x['traduccion'][:110]}{'…' if len(x['traduccion'])>110 else ''}")
    idx+=['','## Fuentes','',f'- Corán {s}:1–{tot}',f'- {FU_QAC}',f'- {FU_TXT}']
    open(f'{V}/11 Lectura del Corán/Palabra por palabra/{n} palabra por palabra.md','w',encoding='utf-8').write('\n'.join(idx)+'\n')
  # Vocabulario por raíz
  ar=lambda k:k
  nombres=[NOM[s][0] for s in hechas]
  lista=', '.join(nombres[:-1])+' y '+nombres[-1] if len(nombres)>1 else nombres[0]
  rangos='; '.join(f'{s}:1–{NOM[s][2]}' for s in hechas)
  V2=['---','tipo: idioma','estado: desarrollada','etiquetas: ["vocabulario", "raíces", "palabra-por-palabra"]','fuentes:',f'  - "{FU_QAC}"',f'  - "Corán {rangos}"','---','',f'# {VOC}','',
     f'> En una frase: todas las raíces de las suras analizadas palabra por palabra ({lista}), con sus lemas, su sentido y cada aleya donde aparecen.','','## Qué es','',
     f'Índice de {len(raices)} raíces generado del análisis palabra por palabra ('+', '.join(f'[[{NOM[s][0]} palabra por palabra]]' for s in hechas)+'). Ordenadas por cantidad de apariciones.','','## Raíces','']
  for r,v in sorted(raices.items(),key=lambda kv:-sum(len(l) for l in kv[1]['lemas'].values())):
    tot=sum(len(l) for l in v['lemas'].values()); sen=v['sentido'].most_common(1)[0][0]
    V2+=[f'### {r}','',f'{sen} · {tot} apariciones','']
    for (lema,cat),oc in sorted(v['lemas'].items(),key=lambda kv:-len(kv[1])):
      lig=', '.join(f"[[{NOM[s][0]} {a}|{s}:{a}]]" for s,a in sorted(set((s,a) for s,a,_ in oc)))
      V2.append(f"- **{lema}** ({cat}) — {oc[0][2]}: {lig}")
    V2.append('')
  V2+=['## Relaciones','','- Lectura: [[Lectura del Corán]], '+', '.join(nota_sura(s) for s in hechas if nota_sura(s)!='[[Lectura del Corán]]'),'- Índice: [[Árabe]]','','## Fuentes','',f'- {FU_QAC}',f'- Corán {rangos}']
  open(f'{V}/10 Árabe/{VOC}.md','w',encoding='utf-8').write('\n'.join(V2)+'\n')
  # La nota de metodología lista los índices de las suras hechas.
  met=f'{V}/11 Lectura del Corán/Palabra por palabra/Metodología del análisis palabra por palabra.md'
  if os.path.exists(met):
    t=open(met,encoding='utf-8').read()
    t=re.sub(r'^- Análisis por sura: .*$', '- Análisis por sura: '+', '.join(f'[[{NOM[s][0]} palabra por palabra]]' for s in hechas), t, flags=re.M)
    open(met,'w',encoding='utf-8').write(t)
  # JSON del repo
  out=f'{R}/data/quran-analisis'; os.makedirs(out,exist_ok=True)
  for s in hechas:
    ayas=[d[(s,a)] for a in range(1,NOM[s][2]+1) if (s,a) in d]
    json.dump({"sura":s,"fuente":{"morfologia":"Quranic Arabic Corpus 0.4 — https://corpus.quran.com (GPL)","texto":"Tanzil Uthmani 1.0.2"},"ayas":ayas},open(f'{out}/{s}.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
  print('raíces',len(raices),'ayas',len(d))
main()
