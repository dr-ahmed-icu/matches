#!/usr/bin/env python3
"""Draw the launcher icon: a football on the app's green."""
import math, pathlib
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)
GREEN = (8, 53, 42, 255)
CREAM = (246, 241, 229, 255)
DARK = (10, 38, 31, 255)


def pentagon(cx, cy, r, rot=0.0):
    return [(cx + r * math.cos(rot + i * 2 * math.pi / 5),
             cy + r * math.sin(rot + i * 2 * math.pi / 5)) for i in range(5)]


def draw(size, pad_ratio=0.0):
    S = size * 4  # supersample
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S, S], radius=int(S * 0.22), fill=GREEN)
    c = S / 2
    R = S * (0.34 - pad_ratio * 0.34)
    d.ellipse([c - R, c - R, c + R, c + R], fill=CREAM)
    # centre pentagon + five around it, the classic ball pattern
    pr = R * 0.36
    d.polygon(pentagon(c, c, pr, -math.pi / 2), fill=DARK)
    for i in range(5):
        a = -math.pi / 2 + i * 2 * math.pi / 5
        px, py = c + R * 0.72 * math.cos(a), c + R * 0.72 * math.sin(a)
        d.polygon(pentagon(px, py, R * 0.30, a + math.pi / 2), fill=DARK)
    # seams
    for i in range(5):
        a = -math.pi / 2 + i * 2 * math.pi / 5
        d.line([c + pr * 0.9 * math.cos(a), c + pr * 0.9 * math.sin(a),
                c + R * 0.95 * math.cos(a), c + R * 0.95 * math.sin(a)], fill=DARK, width=max(2, int(S * 0.006)))
    return img.resize((size, size), Image.LANCZOS)


draw(192).save(OUT / "icon-192.png")
draw(512).save(OUT / "icon-512.png")
draw(512, pad_ratio=0.28).save(OUT / "icon-maskable-512.png")
print("icons written")
