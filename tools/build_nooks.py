"""Add the shade at the foot of walls to assets/tex/skyvis.png, as its alpha. Run after build_city.py: python3 tools/build_nooks.py"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
city, path = json.load(open(os.path.join(ROOT, "data/city.json"))), os.path.join(ROOT, "assets/tex/skyvis.png")
sky = Image.open(path).convert("RGB")
(w, h), (x0, z0, x1, z1), FINE = sky.size, city["bounds"], 4
mask = Image.new("L", (w * FINE, h * FINE))
draw = ImageDraw.Draw(mask)
for b in city["buildings"]:
    if b["b"] <= 0:
        for k, ring in enumerate(b["r"]):
            draw.polygon([((x - x0) / (x1 - x0) * w * FINE, (z - z0) / (z1 - z0) * h * FINE) for x, z in zip(ring[::2], ring[1::2])], fill=0 if k else 255)
wall = gaussian_filter(np.asarray(mask).astype(np.float32) / 255, 1.5 / 2 * FINE)  # about a metre and a half
small = wall.reshape(h, FINE, w, FINE).mean((1, 3))
shade = 255 * (1 - 0.5 * np.clip(small * 1.7, 0, 1))  # never near 0, where a browser could lose the colour
Image.merge("RGBA", (*sky.split(), Image.fromarray(shade.astype(np.uint8)))).save(path, optimize=True)
