# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Draws the sign-in page's background image with Pillow from a fixed stream of SHA-256 numbers, so every run gives the same picture. The font and the output file come from the command line (npm run design:login-plate passes them).
# @module design/make
# @remarks
# Data handled: none; it draws shapes and one line of text.
# Access: run by a developer with npm run design:login-plate; writes the one file given with --out.
import argparse
import hashlib

from PIL import Image, ImageDraw, ImageFont

args = argparse.ArgumentParser(description=__doc__)
args.add_argument("--font", required=True, help="DM Mono font file")
args.add_argument("--out", required=True, help="PNG file to write")
opt = args.parse_args()

# A fixed stream of numbers in [0, 1) from SHA-256 of "412:<n>", so every run draws the same picture.
# hashlib is the standard library's hash; Python's random module is for simulations, and code scanners flag it.
noise = iter(
    int.from_bytes(hashlib.sha256(b"412:%d" % n).digest()[:8], "big") / 2**64
    for n in range(10**6)
)
W, H = 1120, 1600
S = 2
im = Image.new("RGB", (W * S, H * S), (21, 30, 34))
d = ImageDraw.Draw(im)
ink = (44, 110, 122)
dim = (32, 60, 68)
warn = (214, 150, 60)
mx, my = 96, 120
cols, rows = 22, 44
gx = (W - 2 * mx) / (cols - 1)
gy = (H - 2 * my - 120) / (rows - 1)
for r in range(rows):
    for c in range(cols):
        x = mx + c * gx
        y = my + r * gy
        drift = (c / cols) * 1.2
        off = drift + (next(noise) * 0.3 - 0.15)
        out = next(noise) < 0.025
        if out:
            off = (1 if next(noise) < 0.5 else -1) * (4.5 + next(noise) * 2.5)
        col = warn if out else (ink if (r + c) % 7 else dim)
        L = 11
        d.line(
            [(x * S, (y - L) * S), (x * S, (y + L - 8) * S)],
            fill=dim if not out else dim,
            width=S * 1,
        )
        d.line(
            [((x + off) * S, (y - L + 8) * S), ((x + off) * S, (y + L) * S)],
            fill=col,
            width=S * 1,
        )
f = ImageFont.truetype(opt.font, 11 * S)
d.text(
    (mx * S, (H - 96) * S),
    "PLATE 04 — EW / QC — OFFSET IN UNITS, n = 968",
    font=f,
    fill=(120, 150, 156),
)
d.text(
    (mx * S, (H - 76) * S),
    "Most agree. A few do not.",
    font=f,
    fill=(120, 150, 156),
)
im = im.resize((W, H), Image.LANCZOS)
im.save(opt.out, optimize=True)
