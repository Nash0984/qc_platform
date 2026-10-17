import glob
import random

from PIL import Image, ImageDraw, ImageFont

random.seed(412)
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
        off = drift + random.uniform(-0.15, 0.15)
        out = random.random() < 0.025
        if out:
            off = random.choice([-1, 1]) * random.uniform(4.5, 7)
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
fp = glob.glob(
    "/root/.claude/skills/synced/*/canvas-design/canvas-fonts/DMMono-Regular.ttf"
)[0]
f = ImageFont.truetype(fp, 11 * S)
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
im.save("/home/claude/qc-platform/web/public/login-plate.png", optimize=True)
