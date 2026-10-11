import os, hashlib, json, zipfile, re, sys
roots = {
 'uploads': '/root/.claude/uploads',
 'scope': '/mnt/user-data/outputs/scope',
}
rows = []
def add(origin, path, size, h, kind):
    rows.append(dict(origin=origin, path=path, size=size, sha256=h, ext=os.path.splitext(path)[1].lower().lstrip('.'), kind=kind))
for origin, root in roots.items():
    for dp, dn, fn in os.walk(root):
        for f in fn:
            p = os.path.join(dp, f)
            try: b = open(p,'rb').read()
            except Exception: continue
            add(origin, p, len(b), hashlib.sha256(b).hexdigest(), 'file')
            if f.endswith('.zip'):
                try:
                    z = zipfile.ZipFile(p)
                    for zi in z.infolist():
                        if zi.is_dir(): continue
                        d = z.read(zi.filename)
                        add(origin, p+'!'+zi.filename, len(d), hashlib.sha256(d).hexdigest(), 'zip-member')
                except Exception as e: print('zip fail', p, e, file=sys.stderr)
json.dump(rows, open('manifest.json','w'))
print(len(rows), 'entries;', sum(1 for r in rows if r['kind']=='zip-member'), 'inside zips')
from collections import Counter
print(Counter(r['origin'] for r in rows)); print(Counter(r['ext'] for r in rows).most_common(10))
