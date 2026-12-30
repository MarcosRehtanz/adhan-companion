"""Base por aleya de una sura para la colmena: texto Tanzil del lector, traducción de Bornez (referencia) y segmentos
del Quranic Arabic Corpus, alineados con el mismo `tokens()` de scripts/prepare-diccionario.py.
Uso: python3 base_sura.py <sura> [carpeta de trabajo, por defecto /tmp/coran-analisis] → <trabajo>/base/<s>-<aaa>.json"""
import json,sys,collections,pathlib
R=pathlib.Path(__file__).resolve().parents[3]
src=(R/'scripts/prepare-diccionario.py').read_text().replace('\nmain()\n','\n')
ns={'__name__':'pd','__file__':str(R/'scripts/prepare-diccionario.py')}; exec(compile(src,'pd','exec'),ns)
S=int(sys.argv[1]); out=pathlib.Path(sys.argv[2] if len(sys.argv)>2 else '/tmp/coran-analisis')/'base'; out.mkdir(parents=True,exist_ok=True)
texto=ns['texto_lector'](); ns['BASMALA']=texto[(1,1)]
seg=collections.defaultdict(list)
for l in (R/'data/quran-morfologia/quran-morphology.txt').read_text(encoding='utf-8').splitlines():
    p=l.split('\t')
    if len(p)<4 or not p[0][0].isdigit(): continue
    s,a,w,k=map(int,p[0].split(':'))
    if s==S: seg[(a,w)].append({"forma":p[1],"pos":p[2],"rasgos":p[3]})
es={}
for l in (R/'public/quran/es.bornez.txt').read_text(encoding='utf-8').splitlines():
    p=l.split('|',2)
    if len(p)==3 and p[0]==str(S): es[int(p[1])]=p[2]
tot=0; a=1
while (S,a) in texto:
    n=max(w for (A,w) in seg if A==a)
    formas=[''.join(g['forma'] for g in seg[(a,i)]) for i in range(1,n+1)]
    tok=ns['tokens'](S,a,texto[(S,a)],formas)
    toks=texto[(S,a)].split()
    ar={}
    for t,x in zip(toks,tok):
        if x and x>0: ar[x]=(ar[x]+' '+t) if x in ar else t
    pal=[{"n":i,"ar":ar[i],"segmentos":seg[(a,i)]} for i in range(1,n+1)]
    d={"sura":S,"aya":a,"texto":texto[(S,a)],"traduccion_bornez":es.get(a),"palabras":pal}
    if a==1 and S not in (1,9): d["nota_texto"]="El texto Tanzil antepone la basmala a la aleya 1; no se cuenta (numeración de El Cairo) y se analiza en 1:1."
    json.dump(d,open(out/f"{S}-{a:03d}.json","w"),ensure_ascii=False,indent=1); tot+=n; a+=1
print('aleyas',a-1,'palabras',tot)
