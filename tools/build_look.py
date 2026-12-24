"""Make the photo textures for skies, shop interiors, leaves and lawn from CC0 originals.

python3 -I tools/build_look.py <folder of originals>   writes assets/tex/{sky_golden,sky_day,rooms,grass,grass_n}.jpg and leaves.webp

Originals, all CC0. Poly Haven, 2K .hdr: kloppenheim_06_puresky, kloofendal_48d_partly_cloudy_puresky, comfy_cafe, decor_shop, witsand_woolshop,
warm_bar, warm_restaurant, gear_store, entrance_hall. ambientCG, 1K JPG: LeafSet010, LeafSet029 (_Color, _Opacity), Grass001 (_Color, _NormalGL).
"""
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "tex")


def radiance(name):
    """Read a run-length encoded Radiance picture as linear floats."""
    data = open(os.path.join(SRC, name + ".hdr"), "rb").read()
    i = data.index(b"\n\n") + 2
    j = data.index(b"\n", i)
    size = data[i:j].split()
    h, w, a, i = int(size[1]), int(size[3]), np.frombuffer(data, np.uint8), j + 1
    out = np.empty((h, w, 4), np.uint8)
    for y in range(h):
        i += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(a[i])
                i += 1
                if n > 128:
                    out[y, x:x + n - 128, c] = a[i]
                    i, x = i + 1, x + n - 128
                else:
                    out[y, x:x + n, c] = a[i:i + n]
                    i, x = i + n, x + n
    return (out[..., :3] + 0.5).astype(np.float32) * np.ldexp(np.float32(1), out[..., 3].astype(int) - 136)[..., None]


def picture(linear, most):
    """Linear light up to `most`, stored as its square root."""
    return Image.fromarray((np.clip(linear / most, 0, 1) ** 0.5 * 255 + 0.5).astype(np.uint8))


def skies():
    for name, out, scale in [("kloppenheim_06_puresky", "sky_golden", 1.0), ("kloofendal_48d_partly_cloudy_puresky", "sky_day", 1.6)]:
        a = radiance(name)
        lum = a @ np.float32([0.2126, 0.7152, 0.0722])
        y, x = np.unravel_index(lum.argmax(), lum.shape)
        a = np.roll(a[:512], 1024 - x, 1) * scale  # the sun goes to the middle; below the horizon isn't needed
        print(out, "sun", round(90 - y / 1024 * 180, 1), "degrees up; horizon", a[486:508].mean((0, 1)).round(2), "zenith", a[:170].mean((0, 1)).round(2))
        picture(a, 4).save(os.path.join(OUT, out + ".jpg"), quality=90)


# name, where to look (0..1 round the panorama), colour balance
ROOMS = [("comfy_cafe", 0.22, (1.05, 1, 0.92)), ("decor_shop", 0.47, (1, 1, 0.95)), ("witsand_woolshop", 0.36, (1, 1, 1)), ("warm_restaurant", 0.5, (0.95, 1, 1.15)), ("gear_store", 0.62, (0.95, 1, 1.2)), ("entrance_hall", 0.2, (0.95, 1, 1.12))]
ROOM = (512, 384)  # covers 160 by 120 degrees


def rooms():
    strip = Image.new("RGB", (ROOM[0], ROOM[1] * len(ROOMS)))
    for k, (name, turn, balance) in enumerate(ROOMS):
        a = radiance(name)
        h, w = a.shape[:2]
        a = np.roll(a, round((0.5 - turn) * w), 1)[round(h / 6):round(h * 5 / 6), round(w * (0.5 - 80 / 360)):round(w * (0.5 + 80 / 360))] * np.float32(balance)
        a *= 0.42 / np.exp(np.log(a.mean(2) + 0.02).mean())  # same middle brightness for all
        a = a / (1 + a / 6)
        strip.paste(picture(a, 3).resize(ROOM, Image.LANCZOS), (0, ROOM[1] * k))
    strip.save(os.path.join(OUT, "rooms.jpg"), quality=88)


def leaves(size=1024):
    """A flat spray of real leaves on twigs, darker further in."""
    rnd, cut = random.Random(4), []
    for name in ("LeafSet010", "LeafSet010", "LeafSet029"):
        colour, mask = Image.open(os.path.join(SRC, name + "_Color.jpg")).convert("RGB"), Image.open(os.path.join(SRC, name + "_Opacity.jpg")).convert("L")
        from scipy.ndimage import find_objects, label
        for box in find_objects(label(np.asarray(mask) > 128)[0]):
            if (box[0].stop - box[0].start) * (box[1].stop - box[1].start) < 15000:
                continue
            area = (box[1].start, box[0].start, box[1].stop, box[0].stop)
            a, m = np.asarray(colour.crop(area)).astype(np.float32), np.asarray(mask.crop(area)).astype(np.float32) / 255
            lum = a.mean(2, keepdims=True)
            a = (lum / lum[m > 0.5].mean()) ** 1.25 * np.float32([92, 112, 52]) * 0.8 + a / a[m > 0.5].mean(0) * np.float32([92, 112, 52]) * 0.2
            cut.append((np.clip(a, 0, 255), m))
    print(len(cut), "leaves")
    rgb, alpha = Image.new("RGB", (size, size), (58, 72, 32)), Image.new("L", (size, size), 0)
    draw, over = ImageDraw.Draw(rgb), ImageDraw.Draw(alpha)
    tips = []
    for k in range(30):
        a, x, y, bend = k / 30 * 6.283 * 3 + rnd.random() * 0.5, size / 2 + rnd.gauss(0, 60), size / 2 + rnd.gauss(0, 60), rnd.uniform(-0.12, 0.12)
        for s in range(rnd.randint(5, 8)):
            x2, y2 = x + math.cos(a) * size * 0.047, y + math.sin(a) * size * 0.047
            for d, fill in ((draw, (74, 62, 44)), (over, 255)):
                d.line([(x, y), (x2, y2)], fill=fill, width=max(2, 7 - s))
            x, y, a = x2, y2, a + bend + rnd.uniform(-0.12, 0.12)
            tips.append((x, y, a, s))
    todo = [(x + rnd.gauss(0, 14), y + rnd.gauss(0, 14), a + side * rnd.uniform(0.5, 1.3), s) for x, y, a, s in tips for side in (-1, 1)]
    rnd.shuffle(todo)
    for n, (x, y, a, s) in enumerate(todo):
        a0, m0 = cut[rnd.randrange(len(cut))]
        front, long = n / len(todo), rnd.uniform(62, 100) * (1 - 0.03 * s)
        light = (0.42 + 0.68 * front) * rnd.uniform(0.85, 1.15)
        warm = np.float32([1 + rnd.uniform(-0.06, 0.16), 1, 1 + rnd.uniform(-0.15, 0.1)])
        leaf = Image.fromarray(np.clip(a0 * light * warm, 0, 255).astype(np.uint8)).convert("RGBA")
        leaf.putalpha(Image.fromarray((m0 * 255).astype(np.uint8)))
        k = long / leaf.height
        leaf = leaf.resize((max(8, int(leaf.width * k * rnd.uniform(0.45, 1))), int(long)), Image.LANCZOS)
        leaf = leaf.rotate(-math.degrees(a) - 90, expand=True, resample=Image.BICUBIC)
        at = (int(x - leaf.width / 2), int(y - leaf.height / 2))
        shade = leaf.getchannel("A").filter(ImageFilter.GaussianBlur(5)).point(lambda v: int(v * 0.4))
        rgb.paste((14, 20, 8), (at[0] + 5, at[1] + 9), shade)  # a soft shadow on the leaves behind
        rgb.paste(leaf, at, leaf)
        alpha.paste(255, at, leaf.getchannel("A").point(lambda v: 255 if v > 110 else 0))
    c, m = np.asarray(rgb).copy(), np.asarray(alpha)
    c[m == 0] = c[m > 0].mean(0)  # no dark rim in the smaller copies
    print("covered", (m > 0).mean().round(2))
    Image.merge("RGBA", (*Image.fromarray(c).split(), alpha)).save(os.path.join(OUT, "leaves.webp"), quality=86, exact=True, method=6)


def lawn():
    Image.open(os.path.join(SRC, "Grass001_Color.jpg")).convert("RGB").save(os.path.join(OUT, "grass.jpg"), quality=84)
    Image.open(os.path.join(SRC, "Grass001_NormalGL.jpg")).convert("RGB").save(os.path.join(OUT, "grass_n.jpg"), quality=80)


skies(), rooms(), leaves(), lawn()
