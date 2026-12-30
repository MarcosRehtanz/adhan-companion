#!/usr/bin/env python3
"""Genera los íconos de Android (adaptativo + heredados) desde el logo de escritorio.

Uso: python3 scripts/gen-android-icons.py src-tauri/icons/icon.png src-tauri/gen/android/app/src/main/res
El fondo del adaptativo es el color `ic_launcher_background` (#0E6F63) de res/values.
"""
import sys
from PIL import Image, ImageDraw
SRC, RES = sys.argv[1], sys.argv[2]
BG = (0x0E, 0x6F, 0x63, 255)
DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
logo = Image.open(SRC).convert("RGBA")
logo = logo.crop(logo.getbbox())

def fit(size):
    w, h = logo.size
    k = size / max(w, h)
    return logo.resize((round(w * k), round(h * k)), Image.LANCZOS)

def paste_center(canvas, im):
    canvas.alpha_composite(im, ((canvas.width - im.width) // 2, (canvas.height - im.height) // 2))

def mask(size, kind, ss=4):
    m = Image.new("L", (size * ss, size * ss), 0)
    d = ImageDraw.Draw(m)
    if kind == "round":
        d.ellipse((0, 0, size * ss - 1, size * ss - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, size * ss - 1, size * ss - 1), radius=int(size * ss * 0.2), fill=255)
    return m.resize((size, size), Image.LANCZOS)

for name, k in DENS.items():
    d = f"{RES}/mipmap-{name}"
    # Adaptativo: 108 dp, zona segura 66 dp; la estrella ocupa ~64 dp para que los adornos no se corten con máscaras circulares.
    fg_size = round(108 * k)
    fg = Image.new("RGBA", (fg_size, fg_size), (0, 0, 0, 0))
    paste_center(fg, fit(round(64 * k)))
    fg.save(f"{d}/ic_launcher_foreground.png", optimize=True)
    # Heredados (Android < 8): 48 dp con fondo verde y el logo a ~85 %.
    size = round(48 * k)
    for kind, fname in (("square", "ic_launcher.png"), ("round", "ic_launcher_round.png")):
        tile = Image.new("RGBA", (size, size), BG)
        paste_center(tile, fit(round(size * (0.88 if kind == "square" else 0.82))))
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        out.paste(tile, (0, 0), mask(size, kind))
        out.save(f"{d}/{fname}", optimize=True)
print("ok")
