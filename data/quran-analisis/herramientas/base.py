import json,sys,collections,unicodedata
morf,texto,tr,out=sys.argv[1:5]
seg=collections.defaultdict(list)
for l in open(morf,encoding='utf-8'):
    p=l.rstrip('\n').split('\t')
    if len(p)<4: continue
    s,a,w,k=map(int,p[0].split(':'))
    if s>2: break
    seg[(s,a,w)].append({"forma":p[1],"pos":p[2],"rasgos":p[3]})
es={}
for l in open(tr,encoding='utf-8'):
    p=l.rstrip('\n').split('|',2)
    if len(p)==3 and p[0] in('1','2'): es[(int(p[0]),int(p[1]))]=p[2]
malos=0
for l in open(texto,encoding='utf-8'):
    p=l.rstrip('\n').split('|',2)
    if len(p)<3 or p[0] not in ('1','2'): continue
    s,a=int(p[0]),int(p[1])
    toks=[t for t in p[2].split() if not all(unicodedata.category(c)[0] in 'MP' or c in '۞۩' or unicodedata.category(c)=='So' for c in t)]
    n=max(w for (S,A,w) in seg if S==s and A==a)
    if n!=len(toks): malos+=1; print('desalineada',s,a,n,len(toks),file=sys.stderr)
    pal=[{"n":i+1,"ar":toks[i] if i<len(toks) else None,"segmentos":seg[(s,a,i+1)]} for i in range(n)]
    json.dump({"sura":s,"aya":a,"texto":p[2],"traduccion_bornez":es.get((s,a)),"palabras":pal},open(f"{out}/{s}-{a:03d}.json","w"),ensure_ascii=False,indent=1)
print('malas',malos)
