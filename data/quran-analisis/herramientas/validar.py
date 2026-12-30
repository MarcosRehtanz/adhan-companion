import json,sys,glob,os
D=os.environ.get('TRABAJO','/tmp/coran-analisis')  # carpeta de trabajo con base/ y salida/
fs=sys.argv[1:] or sorted(glob.glob(D+'/salida/*.json'))
CAMPOS=["n","ar","translit","literal","contexto","raiz","raiz_sentido","lema","categoria","morfologia","segmentos","irab","nota","verificacion"]
mal=0
for f in fs:
  nom=os.path.basename(f); err=[]
  try: s=json.load(open(f,encoding='utf-8'))
  except Exception as e: print(nom,'JSON inválido',e); mal+=1; continue
  b=json.load(open(D+'/base/'+nom,encoding='utf-8'))
  for k in ["sura","aya","translit","traduccion","palabras","irab_aya","tafsir","dudas"]:
    if k not in s: err.append('falta '+k)
  P=s.get("palabras",[])
  if len(P)!=len(b["palabras"]): err.append(f'palabras {len(P)} != base {len(b["palabras"])}')
  for i,(p,q) in enumerate(zip(P,b["palabras"])):
    fal=[c for c in CAMPOS if c not in p]
    if fal: err.append(f'n{i+1} falta {fal}')
    if p.get("n")!=i+1: err.append(f'n{i+1} numeración {p.get("n")}')
    if p.get("ar")!=q["ar"]: err.append(f'n{i+1} ar distinto')
    ir=p.get("irab") or {}
    if not (isinstance(ir,dict) and ir.get("ar") and ir.get("es")): err.append(f'n{i+1} irab incompleto')
    for c in ["translit","literal","contexto","lema","categoria","morfologia"]:
      if not p.get(c): err.append(f'n{i+1} {c} vacío')
  for t in s.get("tafsir",[]):
    for c in ["tema","sunni","chii","fuentes","verificacion"]:
      if c not in t: err.append('tafsir falta '+c)
  if err: mal+=1; print(nom,'; '.join(err[:8]))
print(f'{len(fs)} archivos, {mal} con errores')
