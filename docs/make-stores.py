# Builds public/stores.js from docs/stores.txt. Each line: name|domain|w, m or b (women, men, both).
import os
at=os.path.dirname(os.path.abspath(__file__));logos=os.path.join(at,'../public/logos')
key=lambda n:''.join(c for c in n.lower() if c.isalnum())
have={os.path.splitext(f)[0]:f for f in os.listdir(logos)}
rows=[l.rstrip().split('|') for l in open(os.path.join(at,'stores.txt'),encoding='utf8') if l.strip()]
q=lambda s:"'"+s.replace("'","\\'")+"'"
with open(os.path.join(at,'../public/stores.js'),'w',encoding='utf8') as f:
    f.write('// Made by docs/make-stores.py\nexport const STORES = [\n')
    for n,d,g,*_ in rows: f.write(f"  {{ n: {q(n)}, d: {q(d)}, g: '{g}'"+(f", l: {q(have[key(n)])}" if key(n) in have else '')+' },\n')
    f.write('];\n')
print(len(rows),'stores,',sum(key(r[0]) in have for r in rows),'logos')
