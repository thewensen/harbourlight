"""Build assets/hero/currawong.glb: an original character made from MakeHuman's CC0 body, suit and hair,
plus a tailed coat, scarf and goggles modelled here.

Usage: python tools/build_hero.py <makehuman_repo>/makehuman/data <makehuman_assets>/data assets/hero/currawong.glb
Needs: numpy pillow
"""
import io
import json
import math
import struct
import sys
from collections import defaultdict

import numpy as np
from PIL import Image

KEEP = {"root": "hips", "spine04": "spine", "spine02": "chest", "neck01": "neck", "head": "head"}
for s in "LR":
    KEEP |= {f"clavicle.{s}": f"clavicle{s}", f"upperarm01.{s}": f"arm{s}", f"lowerarm01.{s}": f"forearm{s}", f"wrist.{s}": f"hand{s}",
             f"upperleg01.{s}": f"thigh{s}", f"lowerleg01.{s}": f"shin{s}", f"foot.{s}": f"foot{s}", f"toe1-1.{s}": f"toe{s}"}


def read_obj(path):
    v, vt, faces, group = [], [], [], ""
    for line in open(path):
        t = line.split()
        if not t:
            continue
        if t[0] == "v":
            v.append([float(x) for x in t[1:4]])
        elif t[0] == "vt":
            vt.append([float(x) for x in t[1:3]])
        elif t[0] == "g":
            group = t[1]
        elif t[0] == "f":
            faces.append((group, [tuple(int(x) - 1 for x in c.split("/")[:2]) for c in t[1:]]))
    return np.array(v), np.array(vt), faces


def rot(axis, angle):
    x, y, z = axis / np.linalg.norm(axis)
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


class Body:
    def __init__(self, root):
        self.v, self.vt, self.faces = read_obj(f"{root}/3dobjs/base.obj")
        t = f"{root}/targets/macrodetails/"
        mix = {"caucasian-male-young": 0.5, "asian-male-young": 0.5,
               "universal-male-young-averagemuscle-averageweight": 0.45, "universal-male-young-maxmuscle-averageweight": 0.35,
               "universal-male-young-averagemuscle-minweight": 0.2, "proportions/male-young-averagemuscle-averageweight-idealproportions": 0.8}
        for name, w in mix.items():
            for line in open(f"{t}{name}.target"):
                p = line.split()
                if len(p) == 4 and p[0].isdigit():
                    self.v[int(p[0])] += w * np.array([float(x) for x in p[1:]])
        skel = json.load(open(f"{root}/rigs/default.mhskel"))
        self.bones, self.joints = skel["bones"], skel["joints"]
        weights = json.load(open(f"{root}/rigs/default_weights.mhw"))["weights"]
        self.raw = defaultdict(dict)
        for bone, pairs in weights.items():
            for i, w in pairs:
                self.raw[i][bone] = w
        self.curl_fingers()

    def head(self, bone):
        return self.v[self.joints[self.bones[bone]["head"]]].mean(axis=0)

    def curl_fingers(self):
        """Relax the flat hands of the modelling pose."""
        for s in "LR":
            wrist, index, little, middle = (self.head(b + "." + s) for b in ("wrist", "finger2-1", "finger5-1", "finger3-1"))
            across = little - index
            sign = 1 if s == "L" else -1
            for f in range(2, 6):
                for k, deg in ((3, 24), (2, 32), (1, 20 + 4 * f)):  # tip first, so each joint is still at rest
                    pivot = self.head(f"finger{f}-{k}.{s}")
                    names = {f"finger{f}-{j}.{s}" for j in range(k, 4)}
                    r = rot(across * sign, math.radians(deg) * self.curl_sign(s, wrist, middle, across * sign))
                    self.turn(names, pivot, r)

    def curl_sign(self, s, wrist, middle, axis):
        out = np.cross(axis, middle - wrist)
        inward = np.array([-1 if s == "L" else 1, -0.6, 0])  # palms face the thighs
        return 1 if out @ inward > 0 else -1

    def turn(self, names, pivot, r):
        for i, ws in self.raw.items():
            w = sum(v for b, v in ws.items() if b in names)
            if w > 0:
                self.v[i] = (1 - w) * self.v[i] + w * (pivot + r @ (self.v[i] - pivot))
        for b in names:
            for key in ("head", "tail"):
                for i in self.joints[self.bones[b][key]]:
                    if i not in self.raw:
                        self.v[i] = pivot + r @ (self.v[i] - pivot)

    def kept(self, bone):
        while bone not in KEEP:
            bone = self.bones[bone]["parent"]
        return KEEP[bone]

    def weights(self, i):
        out = defaultdict(float)
        for b, w in self.raw.get(i, {}).items():
            out[self.kept(b)] += w
        return out or {"hips": 1.0}


class Mesh:
    """Triangles of one material, with skin weights by bone name."""
    def __init__(self):
        self.p, self.uv, self.c, self.w, self.tri = [], [], [], [], []

    def add(self, p, uv, w, c=(1, 1, 1)):
        self.p.append(p); self.uv.append(uv); self.w.append(w); self.c.append(c)
        return len(self.p) - 1

    def grid(self, rows, closed=False):
        for a, b in zip(rows, rows[1:]):
            n = len(a)
            for i in range(n if closed else n - 1):
                j = (i + 1) % n
                self.tri += [(a[i], b[i], b[j]), (a[i], b[j], a[j])]

    def normals(self):
        p, t = np.array(self.p), np.array(self.tri)
        n = np.zeros_like(p)
        f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        weld = {}
        ids = np.array([weld.setdefault(tuple(np.round(q, 4)), i) for i, q in enumerate(p)])  # smooth over UV seams
        for k in range(3):
            np.add.at(n, ids[t[:, k]], f)
        n = n[ids]
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def from_faces(faces, pos, vt, weights):
    m, seen = Mesh(), {}
    for corners in faces:
        ids = []
        for v, t in corners:
            if (v, t) not in seen:
                seen[v, t] = m.add(pos[v], (vt[t][0], 1 - vt[t][1]), weights(v))
            ids.append(seen[v, t])
        m.tri += [(ids[0], ids[i], ids[i + 1]) for i in range(1, len(ids) - 1)]
    return m


def fit(body, folder, name):
    """Fit a MakeHuman clothing or hair mesh to the shaped body. Returns (mesh, hidden body vertices)."""
    _, vt, faces = read_obj(f"{folder}/{name}.obj")
    scale, refs, hidden, mode = np.ones(3), [], set(), None
    for line in open(f"{folder}/{name}.mhclo"):
        t = line.split()
        if not t or t[0].startswith("#"):
            continue
        if t[0] in ("x_scale", "y_scale", "z_scale"):
            k = "xyz".index(t[0][0])
            scale[k] = abs(body.v[int(t[1])][k] - body.v[int(t[2])][k]) / float(t[3])
        elif t[0] in ("verts", "delete_verts"):
            mode = t[0]
        elif mode == "verts" and (t[0].isdigit()):
            refs.append((int(t[0]),) if len(t) == 1 else (*map(int, t[:3]), *map(float, t[3:9])))
        elif mode == "delete_verts":
            for m in range(len(t)):
                if t[m] == "-":
                    hidden.update(range(int(t[m - 1]), int(t[m + 1]) + 1))
                elif t[m].isdigit():
                    hidden.add(int(t[m]))
    pos, ws = [], []
    for r in refs:
        if len(r) == 1:
            pos.append(body.v[r[0]]); ws.append(body.weights(r[0]))
            continue
        d = np.array(r[6:9]) * scale if len(r) >= 9 else 0
        pos.append(sum(w * body.v[i] for i, w in zip(r[:3], r[3:6])) + d)
        mix = defaultdict(float)
        for i, w in zip(r[:3], r[3:6]):
            for b, bw in body.weights(i).items():
                mix[b] += max(w, 0) * bw
        ws.append(mix)
    return from_faces([f for _, f in faces], np.array(pos), vt, lambda i: ws[i]), hidden


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def main(mh, assets, out):
    body = Body(mh)
    suit, hidden = fit(body, f"{assets}/clothes/male_elegantsuit01", "male_elegantsuit01")
    hair, _ = fit(body, f"{assets}/hair/short04", "short04")
    brows, _ = fit(body, f"{assets}/eyebrows/eyebrow001", "eyebrow001")
    eyes, _ = fit(body, f"{assets}/eyes/low-poly", "low-poly")
    shoes, inside = fit(body, f"{assets}/clothes/shoes02", "shoes02")
    hidden |= inside
    skin = from_faces([f for g, f in body.faces if g == "body" and not all(v in hidden for v, _ in f)], body.v, body.vt, body.weights)

    floor = min(p[1] for p in shoes.p)
    size = 1.8 / (max(p[1] for p in hair.p) - floor)
    to_m = lambda p: (np.array(p) - [0, floor, 0]) * size
    for m in (suit, shoes, hair, brows, eyes, skin):
        m.p = [to_m(p) for p in m.p]
    joints = {KEEP[b]: to_m(body.head(b)) for b in KEEP}
    parent = {"hips": None}
    for b in KEEP:
        if b != "root":
            parent[KEEP[b]] = body.kept(body.bones[b]["parent"])

    suitp, headp = np.array(suit.p), np.array([p for p in hair.p] + [p for p in skin.p if p[1] > joints["head"][1]])

    def radius(points, centre, y, a, band=0.025, window=0.35):
        """How far a set of points reaches from a vertical axis in direction a (0 is forward, +x is the left hand)."""
        q = points[abs(points[:, 1] - y) < band] - [centre[0], 0, centre[1]]
        ang = np.arctan2(q[:, 0], q[:, 2])
        near = abs(np.angle(np.exp(1j * (ang - a)))) < window
        return np.max(np.hypot(q[near, 0], q[near, 2])) if near.any() else 0.0

    # --- coat tails: a skirt from the waist, split at the back, ending in white-tipped feathers
    torso = suitp[np.array([sum(v for b, v in w.items() if b.startswith(("arm", "forearm", "hand"))) < 0.3 for w in suit.w])]
    cloth, leather, scarf, metal, lens = Mesh(), Mesh(), Mesh(), Mesh(), Mesh()
    waist, centre = joints["spine"][1] + 0.035, (0.0, float(np.median(torso[abs(torso[:, 1] - joints["spine"][1]) < 0.05][:, 2])))
    LINKS, LENGTH = 4, 0.84
    chains = {}
    base = {}
    for k in range(73):
        a = 2 * math.pi * k / 72
        reach, rows = 0, []
        for j in range(17):
            y = waist - 0.4 * j / 16
            reach = max(reach, radius(torso, centre, y, a))
            rows.append(reach)
        base[k] = rows
    base = {k: np.mean([base[(k + d) % 72] for d in range(-3, 4)], axis=0) for k in base}

    def skirt(a, t):
        """Point on the coat at angle a, t from 0 (waist) to 1 (longest hem)."""
        k = a / (2 * math.pi) * 72
        lo, f = int(k) % 72, k % 1
        row = min(15.999, t * LENGTH / 0.4 * 16)
        r = sum(w * (base[c][int(row)] * (1 - row % 1) + base[c][int(row) + 1] * (row % 1)) for c, w in ((lo, 1 - f), ((lo + 1) % 72, f)))
        fold = 0.011 * t * math.sin(a * 7 + 0.6) + 0.006 * t * math.sin(a * 17 + 1)
        r += 0.01 + 0.03 * t ** 1.5 + fold
        return np.array([centre[0] + math.sin(a) * r, waist - LENGTH * t, centre[1] + math.cos(a) * r])

    for side, sgn in (("L", 1), ("R", -1)):
        centres = [math.radians(d) for d in (92, 130, 164)]
        for c, a in enumerate(centres):
            for l in range(LINKS):
                name = f"coat{side}{c}_{l}"
                joints[name] = skirt(sgn * a % (2 * math.pi), l / LINKS)
                parent[name] = "hips" if l == 0 else f"coat{side}{c}_{l - 1}"
        N, M, rows = 75, 30, []
        for j in range(M + 1):
            row = []
            for i in range(N + 1):
                a = math.radians(78 + 14 * (j / M) ** 1.5 + (184 - 78 - 14 * (j / M) ** 1.5) * i / N)
                feather = abs(((i / N * 5) % 1) - 0.5) * 2
                hem = 0.62 + 0.38 * smooth(85, 165, math.degrees(a)) - 0.075 * feather ** 1.6
                t = j / M * hem
                p = skirt(sgn * a % (2 * math.pi), t)
                w = defaultdict(float)
                ci = np.interp(a, centres, [0, 1, 2]); li = min(LINKS - 1e-6, t * LINKS)
                for c, cw in ((int(min(1, ci)), 1 - (ci - int(min(1, ci)))), (int(min(1, ci)) + 1, ci - int(min(1, ci)))):
                    b, f = int(li), smooth(0.25, 1, li % 1) * 0
                    w[f"coat{side}{c}_{b}"] += cw
                    prev = smooth(0.5, 0, li % 1) * 0.5
                    if prev:
                        up = f"coat{side}{c}_{b - 1}" if b else "hips"
                        w[f"coat{side}{c}_{b}"] -= cw * prev; w[up] += cw * prev
                tip = smooth(0.93, 1.02, j / M - 0.09 * feather ** 1.4 + 0.012 * math.sin(i * 2.4))
                shade = 0.8 + 0.2 * (1 - feather)
                col = np.array([0.022, 0.026, 0.038]) * shade * (1 - tip) + np.array([0.8, 0.78, 0.72]) * tip * shade
                row.append(cloth.add(p, (a * 2.4, t * 5), w, tuple(col)))
            rows.append(row)
        cloth.grid(rows)

    def band(mesh, points, a0, a1, n, y, h, gap, centre, w, col, tilt=0.0, bulge=0.004):
        rows = []
        prof = [(-0.5, 0), (-0.42, 1), (0.42, 1), (0.5, 0)]
        for v, b in prof:
            row = []
            for i in range(n + 1):
                a = a0 + (a1 - a0) * i / n
                yy = y + tilt * math.cos(a)
                r = np.mean([radius(points, centre, yy, a + d, 0.03, 0.3) for d in (-0.15, 0, 0.15)]) + gap + b * bulge
                row.append(mesh.add(np.array([centre[0] + math.sin(a) * r, yy + v * h, centre[1] + math.cos(a) * r]), (a * 3, v), w, col))
            rows.append(row)
        mesh.grid(rows)

    band(leather, torso, 0, 2 * math.pi, 60, waist + 0.0, 0.034, 0.008, centre, {"hips": 0.5, "spine": 0.5}, (0.035, 0.022, 0.016))
    bx = radius(torso, centre, waist, 0) + centre[1] + 0.022
    for w, h, z in ((0.032, 0.026, bx),):
        ids = [metal.add(np.array([x * w, waist + y * h, z]), (0, 0), {"hips": 0.5, "spine": 0.5}, (0.5, 0.38, 0.22)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        metal.tri += [(ids[0], ids[1], ids[2]), (ids[0], ids[2], ids[3])]

    # --- scarf: two loose wraps and two trailing ends
    neck = joints["neck"]
    nc = (0.0, neck[2] + 0.012)
    TEAL = np.array([0.006, 0.12, 0.115])
    nbody = np.array(skin.p)
    for wrap, (dy, r0, size, lean) in enumerate(((0.0, 0.088, 0.027, 0.04), (0.036, 0.079, 0.024, 0.026))):
        rows = []
        for i in range(73):
            a = 2 * math.pi * i / 72
            fold = 0.006 * math.sin(a * 5 + wrap * 2) + 0.004 * math.sin(a * 11 + 1)
            c = np.array([nc[0] + math.sin(a) * (r0 + fold), neck[1] + dy - lean * math.cos(a) + fold, nc[1] + math.cos(a) * (r0 + fold) * 1.02])
            row = []
            for k in range(29):
                b = 2 * math.pi * k / 28
                crease = 1 + 0.16 * math.sin(b * 5 + a * 2 + wrap) + 0.09 * math.sin(b * 9 - a * 4)
                o, u = math.cos(b) * size * 0.8 * crease, math.sin(b) * size * 1.12 * crease
                row.append(scarf.add(c + np.array([math.sin(a) * o, u, math.cos(a) * o]), (a * 1.6, k / 28 * 1.2), {"neck": 0.35, "chest": 0.65}, tuple(TEAL * (0.8 + 0.2 * crease))))
            rows.append(row)
        scarf.grid(rows)
    for n, (x, length, lead) in enumerate(((-0.055, 0.6, 0.0), (0.0, 0.46, 0.012))):
        top = np.array([x, neck[1] + 0.02, nc[1] - 0.1 - lead])
        drop = [min(top[2], centre[1] - radius(torso, centre, top[1] - length * j / 20, math.pi) - 0.02 - lead) for j in range(21)]
        drop = [min(drop[: j + 1]) for j in range(21)]
        for l in range(4):
            joints[f"scarf{n}_{l}"] = np.array([x, top[1] - length * l / 4, drop[l * 5]])
            parent[f"scarf{n}_{l}"] = "chest" if l == 0 else f"scarf{n}_{l - 1}"
        rows = []
        for j in range(21):
            t = j / 20
            row = []
            for i in range(9):
                u = i / 8 * 2 - 1
                width = 0.038 + 0.03 * smooth(0, 0.6, t)
                p = np.array([x + u * width, top[1] - length * t, drop[j] + 0.008 * math.sin(u * 5 + t * 4) * (0.4 + t)])
                li = min(3.999, t * 4)
                back = 0.5 * smooth(0.5, 0, li % 1)
                w = {f"scarf{n}_{int(li)}": 1 - back}
                w[f"scarf{n}_{int(li) - 1}" if int(li) else "chest"] = back
                stripe = 0.86 < t < 0.93
                row.append(scarf.add(p, (u * 0.45, t * 4), w, (0.75, 0.4, 0.05) if stripe else tuple(TEAL * (0.85 + 0.15 * math.cos(u * 5 + t * 4)))))
            rows.append(row)
        scarf.grid(rows)

    # --- goggles over the eyes
    eyep = np.array(eyes.p)
    head_w = {"head": 1.0}
    for sgn in (1, -1):
        e = eyep[eyep[:, 0] * sgn > 0]
        c = np.array([e[:, 0].mean(), e[:, 1].mean() + 0.001, e[:, 2].max() + 0.004])
        facing = np.array([0.3 * sgn, 0.0, 1.0]); facing /= np.linalg.norm(facing)
        right = np.cross([0, 1, 0], facing); up = np.cross(facing, right)

        def disc(mesh, profile, col, n=28):
            rows = []
            for r, d in profile:
                rows.append([mesh.add(c + right * math.cos(q) * r * 1.08 + up * math.sin(q) * r * 0.94 + facing * d, (q, d), head_w, col) for q in np.linspace(0, 2 * math.pi, n + 1)])
            mesh.grid(rows)
        disc(leather, [(0.0265, -0.024), (0.0275, -0.006), (0.026, 0.003)], (0.06, 0.035, 0.025))
        disc(metal, [(0.026, 0.001), (0.0268, 0.005), (0.025, 0.0082), (0.0228, 0.0076), (0.022, 0.005)], (0.5, 0.36, 0.2))
        disc(lens, [(0.0226, 0.006), (0.017, 0.0078), (0.009, 0.0092), (0.0001, 0.0096)], (0.9, 0.36, 0.03))
    ey, ez = eyep[:, 1].mean(), eyep[:, 2].max()
    hc = (0.0, float(np.mean([headp[:, 2].min(), headp[:, 2].max()])))
    band(leather, headp, 0.62, 2 * math.pi - 0.62, 60, ey + 0.004, 0.02, 0.003, hc, head_w, (0.03, 0.02, 0.016))
    ids = [metal.add(np.array([x, ey + y, ez + 0.012 - abs(x) * 0.1]), (0, 0), head_w, (0.5, 0.36, 0.2)) for y in (-0.004, 0.004) for x in (-0.009, 0, 0.009)]
    metal.grid([ids[3:], ids[:3]])

    def texture(path, size, fmt="JPEG", edit=None):
        im = Image.open(path)
        im = im.convert("RGBA" if fmt == "PNG" else "RGB").resize((size, size), Image.LANCZOS)
        if edit:
            im = edit(im)
        b = io.BytesIO()
        im.save(b, fmt, quality=88)
        return b.getvalue(), "image/" + fmt.lower()

    def recolour(im):
        """Turn the brown suit, white shirt and tie into one blue-black outfit."""
        a = np.asarray(im).astype(np.float32) / 255
        lum = a.mean(axis=2, keepdims=True)
        lum = np.where(lum > 0.2, 0.085 + 0.03 * (lum - 0.2), lum)
        return Image.fromarray((np.clip(lum * [1.0, 1.06, 1.24] * 1.15, 0, 1) * 255).astype(np.uint8))

    def weave(kind, n=256):
        """Tiling normal map for woven or knitted cloth."""
        y, x = np.mgrid[0:n, 0:n] / n * 2 * math.pi
        rng = np.random.default_rng(4).normal(size=(n, n)) * 0.15
        h = np.sin(x * 32 + y * 32) * 0.6 + np.sin(x * 32 - y * 16) * 0.2 if kind == "twill" else np.abs(np.sin(x * 12 + 0.9 * np.sin(y * 24))) * 1.6
        h = h + rng
        dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
        v = np.dstack([-dx, dy, np.full_like(h, 1.6)])
        v = v / np.linalg.norm(v, axis=2, keepdims=True)
        b = io.BytesIO()
        Image.fromarray(((v * 0.5 + 0.5) * 255).astype(np.uint8)).save(b, "PNG")
        return b.getvalue(), "image/png"

    c, h, e = f"{assets}/clothes/male_elegantsuit01/male_elegantsuit01", f"{assets}/hair/short04/short04", f"{assets}/eyebrows/eyebrow001/eyebrow001"
    materials = [
        ("skin", skin, dict(map=texture(f"{assets}/skins/young_asian_male/young_lightskinned_male_diffuse3.png", 2048), rough=0.55)),
        ("suit", suit, dict(map=texture(c + "_diffuse.png", 1024, edit=recolour), rough=0.85)),
        ("shoes", shoes, dict(map=texture(f"{assets}/clothes/shoes02/shoes02_diffuse.png", 512), rough=0.5)),
        ("hair", hair, dict(map=texture(h + "_diffuse.png", 1024, "PNG"), rough=0.5, cut=0.35, double=True)),
        ("brows", brows, dict(map=texture(e + ".png", 256, "PNG"), rough=0.8, cut=0.3)),
        ("eyes", eyes, dict(map=texture(f"{assets}/eyes/materials/brown_eye.png", 256), rough=0.1)),
        ("cloth", cloth, dict(normal=weave("twill"), rough=0.85, double=True)), ("scarf", scarf, dict(normal=weave("knit"), rough=0.95, double=True)),
        ("leather", leather, dict(rough=0.5, double=True)), ("metal", metal, dict(rough=0.3, metal=1.0, double=True)), ("lens", lens, dict(rough=0.05, double=True)),
    ]
    write_glb(out, joints, parent, materials)
    print("height", max(p[1] for p in hair.p), "triangles", sum(len(m.tri) for _, m, _ in materials), "bones", len(joints))


def write_glb(path, joints, parent, materials):
    names = [b for b in joints]
    order = []
    while len(order) < len(names):  # parents before children
        order += [b for b in names if b not in order and (parent[b] is None or parent[b] in order)]
    index = {b: i for i, b in enumerate(order)}
    blob, views, accessors, images, textures, mats, prims = bytearray(), [], [], [], [], [], []

    def view(data):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)})
        blob.extend(data)
        return len(views) - 1

    def accessor(a, kind, comp, box=False):
        d = {"bufferView": view(a.tobytes()), "componentType": comp, "count": len(a), "type": kind}
        if box:
            d |= {"min": a.min(axis=0).tolist(), "max": a.max(axis=0).tolist()}
        accessors.append(d)
        return len(accessors) - 1

    def tex(t):
        images.append({"bufferView": view(t[0]), "mimeType": t[1]})
        textures.append({"source": len(images) - 1})
        return {"index": len(textures) - 1}

    for name, m, o in materials:
        ids, ws = np.zeros((len(m.p), 4), np.uint8), np.zeros((len(m.p), 4), np.float32)
        for i, w in enumerate(m.w):
            top = sorted(w.items(), key=lambda t: -t[1])[:4]
            total = sum(v for _, v in top) or 1
            for k, (b, v) in enumerate(top):
                ids[i, k], ws[i, k] = index[b], v / total
        prims.append({"material": len(mats), "indices": accessor(np.array(m.tri, np.uint32).ravel(), "SCALAR", 5125), "attributes": {
            "POSITION": accessor(np.array(m.p, np.float32), "VEC3", 5126, True), "NORMAL": accessor(m.normals().astype(np.float32), "VEC3", 5126),
            "TEXCOORD_0": accessor(np.array(m.uv, np.float32), "VEC2", 5126), "COLOR_0": accessor(np.array(m.c, np.float32), "VEC3", 5126),
            "JOINTS_0": accessor(ids, "VEC4", 5121), "WEIGHTS_0": accessor(ws, "VEC4", 5126)}})
        pbr = {"roughnessFactor": o["rough"], "metallicFactor": o.get("metal", 0.0)}
        mat = {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": o.get("double", False)}
        if "map" in o:
            pbr["baseColorTexture"] = tex(o["map"])
        if "normal" in o:
            mat["normalTexture"] = tex(o["normal"])
        if "cut" in o:
            mat |= {"alphaMode": "MASK", "alphaCutoff": o["cut"]}
        mats.append(mat)
    nodes = []
    for b in order:
        at = joints[b] - (joints[parent[b]] if parent[b] else 0)
        n = {"name": b, "translation": [float(v) for v in at]}
        kids = [index[k] for k in order if parent[k] == b]
        if kids:
            n["children"] = kids
        nodes.append(n)
    inv = np.array([np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [*(-joints[b]), 1]]).ravel() for b in order], np.float32)
    doc = {"asset": {"version": "2.0", "copyright": "Body, suit and hair: MakeHuman, CC0"}, "scene": 0, "scenes": [{"nodes": [0, len(nodes)]}],
           "nodes": nodes + [{"name": "Currawong", "mesh": 0, "skin": 0}], "meshes": [{"primitives": prims}],
           "skins": [{"joints": list(range(len(order))), "inverseBindMatrices": accessor(inv, "MAT4", 5126), "skeleton": 0}],
           "materials": mats, "textures": textures, "images": images, "accessors": accessors, "bufferViews": views}
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"] = [{"byteLength": len(blob)}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob)


if __name__ == "__main__":
    main(*sys.argv[1:4])
