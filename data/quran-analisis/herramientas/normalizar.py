"""Unifica el estilo de las salidas de la colmena antes de integrarlas (reglas de ESPECIFICACION.md):
artículo en forma plena en la palabra suelta («r-raḥīm» → «ar-raḥīm», «llāh» → «allāh»), hamza inicial marcada
cuando el árabe la escribe (أ إ آ → «ʾ…») y «Allāh» en lugar de «Dios». Informa «Mahoma» sin cambiarlo.
Uso: python3 normalizar.py <trabajo>/salida/<s>-*.json …"""
import json,re,sys
SOL='(?:l|t|th|d|dh|r|z|s|sh|ṣ|ḍ|ṭ|ẓ|n)'
cambios=0
for f in sys.argv[1:]:
    d=json.load(open(f,encoding='utf-8')); ch=False
    for p in d['palabras']:
        tr=p['translit']
        t2=re.sub('^('+SOL+')-',r'a\1-',tr); t2=re.sub('^llāh','allāh',t2)
        if p['ar'][:1] in 'أإآ' and t2[:1] in 'aiuāīū': t2='ʾ'+t2
        if t2!=tr: p['translit']=t2; ch=True
    for k in ('traduccion','irab_aya'):
        n=re.sub(r'\bDios\b','Allāh',d[k])
        if n!=d[k]: d[k]=n; ch=True
    for x in d.get('tafsir',[]):
        for k in ('tema','sunni','chii'):
            n=re.sub(r'\bDios\b','Allāh',x[k])
            if n!=x[k]: x[k]=n; ch=True
    if 'Mahoma' in json.dumps(d,ensure_ascii=False): print('revisar «Mahoma» en',f)
    if ch: json.dump(d,open(f,'w',encoding='utf-8'),ensure_ascii=False,indent=1); cambios+=1
print(f'{cambios} archivos normalizados de {len(sys.argv)-1}')
