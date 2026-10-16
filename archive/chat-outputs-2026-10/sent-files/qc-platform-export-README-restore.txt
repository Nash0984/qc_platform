QC PLATFORM: DURABLE COPY (made 2026-10-15 from commit 3d5de69, branch baseline-2026-10-11)

What is here
- qc-platform-source-part1.txt to part4.txt: every text file of the source tree, each between
  "===== FILE: path =====" and "===== END FILE: path =====" lines.
- qc-platform-history-log.txt: the commit list with files changed.
- qc-platform-history-patches-part1.txt to part4.txt: every commit's changes, oldest first. The patches leave out public/, package-lock.json and ml_pipeline/seeded_cases.csv (a 4 MB practice-data file, which is in the source parts).
- binary-files-not-included.txt: the tracked files that are not text (fonts, images, PDFs, spreadsheets). The federal reference PDFs are separate downloads on the page.
Left out because they are rebuilt or regenerated: node_modules, local databases, python caches.

Rebuild the source tree (Python 3), with all four source part files in the current folder:
  import re,os,glob
  for p in sorted(glob.glob("qc-platform-source-part*.txt")):
      t=open(p,encoding="utf-8",newline="").read()
      for m in re.finditer(r"\n===== FILE: (.+?) =====\n(.*?)\n===== END FILE: \1 =====\n",t,re.S):
          os.makedirs(os.path.dirname(m.group(1)) or ".",exist_ok=True); open(m.group(1),"w",encoding="utf-8",newline="").write(m.group(2))
Then: npm install; cd web && npm install; npm test. Put the federal PDFs in config/sources/raw.
History: the patches are text. To rebuild a git repository, create the tree above and commit it; the commit list is in qc-platform-history-log.txt.

Verified 2026-10-15: all 637 text files restore byte-identical to git at 3d5de69 (61 tracked binary files are not in the pack).
