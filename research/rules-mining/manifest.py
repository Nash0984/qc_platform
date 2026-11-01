# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Writes manifest.json with the path, size and SHA-256 of every uploaded research file, including each file inside an uploaded zip.
# @module research/rules-mining/manifest
# @remarks
# Data handled: none read; it hashes files without parsing their contents.
# Access: run by hand during research; reads the folders it is given and writes manifest.json in the current folder.
"""Writes manifest.json: path, size and SHA-256 of every uploaded file, and of every member inside uploaded zips.

Usage: python3 -I research/rules-mining/manifest.py ROOT [ROOT ...].
"""

import hashlib
import json
import os
import sys
import zipfile
from collections import Counter

if len(sys.argv) < 2:
    sys.exit("usage: manifest.py ROOT [ROOT ...]")
roots = {os.path.basename(r.rstrip("/")): r for r in sys.argv[1:]}
rows = []


def add(origin, path, size, h, kind):
    """Append one manifest row for a file or archive member."""
    ext = os.path.splitext(path)[1].lower().lstrip(".")
    rows.append(
        dict(origin=origin, path=path, size=size, sha256=h, ext=ext, kind=kind)
    )


for origin, root in roots.items():
    for dp, _dirs, fn in os.walk(root):
        for f in fn:
            p = os.path.join(dp, f)
            try:
                with open(p, "rb") as fh:
                    b = fh.read()
            except OSError:
                continue
            add(origin, p, len(b), hashlib.sha256(b).hexdigest(), "file")
            if f.endswith(".zip"):
                try:
                    with zipfile.ZipFile(p) as z:
                        for zi in z.infolist():
                            if zi.is_dir():
                                continue
                            d = z.read(zi.filename)
                            add(
                                origin,
                                p + "!" + zi.filename,
                                len(d),
                                hashlib.sha256(d).hexdigest(),
                                "zip-member",
                            )
                except (zipfile.BadZipFile, OSError) as e:
                    print("zip fail", p, e, file=sys.stderr)
with open("manifest.json", "w") as fh:
    json.dump(rows, fh)
print(
    len(rows),
    "entries;",
    sum(1 for r in rows if r["kind"] == "zip-member"),
    "inside zips",
)
print(Counter(r["origin"] for r in rows))
print(Counter(r["ext"] for r in rows).most_common(10))
