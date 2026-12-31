"""Build tools/source/hero.glb: the first Eddie, whose shoes, eyes, brows and skin picture build_figure.py still uses. Its body code is shared with the other tools.
The body, jeans, shoes and hair are MakeHuman's CC0 assets; the hoodie is modelled here.

Usage: python tools/build_hero.py <makehuman_repo>/makehuman/data <makehuman_assets>/data tools/source/hero.glb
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
    def __init__(self, root, mix=None):
        self.v, self.vt, self.faces = read_obj(f"{root}/3dobjs/base.obj")
        t = f"{root}/targets/macrodetails/"
        mix = mix or {"caucasian-male-young": 0.5, "asian-male-young": 0.5,
               "universal-male-young-averagemuscle-averageweight": 0.85, "universal-male-young-averagemuscle-minweight": 0.15, "proportions/male-young-averagemuscle-averageweight-idealproportions": 0.45,
               "../chin/chin-width-decr": 0.25, "../chin/chin-prominent-decr": 0.3, "../nose/nose-point-width-incr": 0.35, "../cheek/l-cheek-volume-incr": 0.35, "../cheek/r-cheek-volume-incr": 0.35}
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


def fit(body, folder, name, wanted=None):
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
    keep = [f for _, f in faces if not wanted or all(wanted(vt[t]) for _, t in f)]
    return from_faces(keep, np.array(pos), vt, lambda i: ws[i]), hidden


def hoodie(body, to_m, joints):
    """A loose sweatshirt grown from MakeHuman's close-fitting 'tights' layer, with cuffs, pocket and a lowered hood."""
    waist, neck = joints["thighL"][1] - 0.035, joints["neck"]

    def arm(v):
        w = body.weights(v)
        return sum(k for b, k in w.items() if b.startswith(("arm", "forearm", "hand"))) / sum(w.values())

    faces = []
    for g, f in body.faces:
        ids = [v for v, _ in f]
        if g == "helper-tights":
            y = [to_m(body.v[v])[1] for v in ids]
            if (max(y) > waist or min(map(arm, ids)) > 0.5) and min(y) < neck[1] - 0.03:
                faces.append(ids)
    index = {v: i for i, v in enumerate(dict.fromkeys(v for f in faces for v in f))}
    pos = [to_m(body.v[v]) for v in index]
    wts = [dict(body.weights(v)) for v in index]
    arms = [arm(v) for v in index]
    for i, q in enumerate(pos):
        if arms[i] < 0.5:
            q[1] = max(q[1], waist)
    quads = [[index[v] for v in f] for f in faces]
    for _ in range(2):  # split each face in four, twice, for smoother folds
        mids, new = {}, []

        def midpoint(ids):
            key = tuple(sorted(ids))
            if key not in mids:
                mids[key] = len(pos)
                pos.append(np.mean([pos[i] for i in ids], axis=0))
                arms.append(np.mean([arms[i] for i in ids]))
                w = defaultdict(float)
                for i in ids:
                    for b, k in wts[i].items():
                        w[b] += k / len(ids)
                wts.append(w)
            return mids[key]
        for q in quads:
            c = midpoint(q)
            e = [midpoint((q[i], q[(i + 1) % len(q)])) for i in range(len(q))]
            new += [[q[i], e[i], c, e[i - 1]] for i in range(len(q))]
        quads = new
    P, arms = np.array(pos), np.array(arms)
    links = np.array([(q[i], q[(i + 1) % 4]) for q in quads for i in range(4)])
    links = np.vstack([links, links[:, ::-1]])
    count = np.maximum(np.bincount(links[:, 0], minlength=len(P)), 1)[:, None]

    def relax(a, times, k=0.5):
        for _ in range(times):
            t = np.zeros_like(a)
            np.add.at(t, links[:, 0], a[links[:, 1]])
            a = a * (1 - k) + t / count * k
        return a

    def normals(a):
        n = np.zeros_like(a)
        for q in np.array(quads)[:, [[0, 1, 2], [0, 2, 3]]].reshape(-1, 3)[None]:
            f = np.cross(a[q[:, 1]] - a[q[:, 0]], a[q[:, 2]] - a[q[:, 0]])
            for k in range(3):
                np.add.at(n, q[:, k], f)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    N = relax(normals(P), 4)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    wrist = {s: joints["hand" + s] for s in "LR"}
    elbow = {s: joints["forearm" + s] for s in "LR"}
    side = np.where(P[:, 0] > 0, "L", "R")
    along = {s: (elbow[s] - wrist[s]) / np.linalg.norm(elbow[s] - wrist[s]) for s in "LR"}
    to_cuff = np.array([(p - wrist[s]) @ along[s] for p, s in zip(P, side)])
    to_cuff -= to_cuff[arms > 0.5].min()
    to_elbow = np.array([np.linalg.norm(p - elbow[s]) for p, s in zip(P, side)])
    edge = np.where(arms > 0.5, to_cuff, P[:, 1] - waist)  # distance up from the cuff or hem
    edge = np.maximum(edge, 0)
    ramp = np.clip((edge - 0.045) / 0.035, 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    loose = np.where(arms > 0.5, 0.017, 0.024 + 0.014 * np.clip((1.25 - P[:, 1]) / 0.25, 0, 1)) + 0.012 * np.exp(-((edge - 0.1) / 0.05) ** 2)
    collar = np.clip((neck[1] - 0.0 - P[:, 1]) / 0.1, 0.25, 1)
    out = P + N * ((0.009 + (loose - 0.009) * ramp) * collar)[:, None]
    out = relax(out, 7)
    out = np.where((arms > 0.5)[:, None], P + N * 0.006 + (out - P - N * 0.006) * ramp[:, None], out)  # snug cuffs
    gap = np.sum((out - P) * N, axis=1)
    out += N * np.maximum(0.006 - gap, 0)[:, None]
    x, y, z = P.T

    def folds(a, b, sharp=0.55):
        """Soft valleys between rounded ridges, as cloth gathers."""
        return np.abs(np.sin(a + 1.7 * np.sin(b))) ** sharp - 0.68

    sleeve = arms > 0.5
    round_arm = np.arctan2(z - np.where(P[:, 0] > 0, elbow["L"][2], elbow["R"][2]), y - np.where(P[:, 0] > 0, elbow["L"][1], elbow["R"][1]))
    gather = np.exp(-((edge - 0.11) / 0.06) ** 2)  # cloth piling up above the cuffs and hem
    creases = 0.008 * folds(edge * 62 + 0.8 * np.sin(round_arm * 2), x * 16 + z * 11) * gather
    creases += np.where(sleeve, 0.0085 * folds(to_elbow * 74 + 0.9 * np.sin(round_arm + 0.6), z * 30) * np.exp(-((to_elbow - 0.02) / 0.085) ** 2), 0)
    armpit = np.minimum(*(np.linalg.norm(P - (joints["arm" + s] + [0, -0.09, 0]), axis=1) for s in "LR"))
    creases += 0.0075 * folds(armpit * 55, y * 9 + z * 14) * np.exp(-((armpit - 0.06) / 0.1) ** 2)  # pulled from under the arms
    creases += 0.0035 * folds(x * 21 + y * 15, y * 11 + x * 5) * ~sleeve
    creases = relax(creases[:, None], 1, 0.35)[:, 0]
    out += N * (creases * ramp)[:, None]
    dip = creases * ramp
    shade = np.clip(1 + 26 * np.minimum(dip, 0.004) + 8 * (dip - relax(dip[:, None], 6)[:, 0]) / 0.004 * 0.03, 0.72, 1.08)  # less light in the valleys
    shade *= 1 - 0.28 * np.exp(-((armpit - 0.02) / 0.06) ** 2)
    if True:
        hem = (arms < 0.5) & (P[:, 1] < waist + 0.004)
        out[hem, 1] = waist

    mesh = Mesh()
    for i in range(len(out)):
        rib = 0.86 if edge[i] < 0.05 else shade[i]
        mesh.add(out[i], ((out[i][0] + 0.7 * out[i][2]) * 5, out[i][1] * 5), wts[i], (rib, rib, rib))
    for q in quads:
        mesh.tri += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]

    front = out[(arms < 0.4) & (N[:, 2] > 0.2)]

    def surface(px, py, spread=0.02):
        d = np.hypot(front[:, 0] - px, front[:, 1] - py)
        w = np.exp(-((d / spread) ** 2)) + 1e-12
        return float((front[:, 2] * w).sum() / w.sum())

    # kangaroo pocket
    rows, base = [], waist + 0.06
    for j in range(15):
        t = j / 14
        half = 0.15 - 0.055 * smooth(0.25, 1, t)
        row = []
        for i in range(29):
            u = i / 28 * 2 - 1
            px, py = u * half, base + 0.19 * t
            rim = min(1, min(1 - abs(u), 1 - t, t + 0.3) / 0.06)
            seam = 0.72 if 0.02 < min(1 - abs(u), 1 - t) < 0.09 else 1.0
            row.append(mesh.add(np.array([px, py, surface(px, py) + 0.001 + 0.009 * rim ** 0.5]), ((px + 0.3) * 5, py * 5), {"hips": 0.5 * (1 - t), "spine": 0.5 + 0.5 * t}, (seam,) * 3))
        rows.append(row)
    mesh.grid(rows)

    # hood, folded down behind the neck
    rows, cz = [], neck[2] + 0.012
    for i in range(97):
        a = 2 * math.pi * i / 96
        back = (1 - math.cos(a)) / 2
        b2, wob = back ** 1.6, math.sin(a * 5 + 1) * 0.004 + math.sin(a * 9) * 0.003 * back
        r = 0.066 + 0.008 * back
        profile = [(r, -0.03), (r + 0.002, 0.02 + 0.02 * back), (r + 0.012, 0.042 + 0.03 * back), (r + 0.026 + 0.012 * b2, 0.047 + 0.033 * back), (r + 0.04 + 0.03 * b2, 0.036 + 0.022 * back),
                   (r + 0.05 + 0.05 * b2, 0.012 - 0.012 * b2), (r + 0.052 + 0.058 * b2, -0.02 - 0.06 * b2), (r + 0.045 + 0.046 * b2, -0.048 - 0.105 * b2), (r + 0.03 + 0.02 * b2, -0.06 - 0.125 * b2), (r + 0.01, -0.06 - 0.11 * b2)]
        ahead = (1 - back) ** 1.5
        profile = [(r + (o - r) * (1 - 0.5 * ahead) + 0.004 * ahead, h * (1 - 0.45 * ahead)) for o, h in profile]
        dense = []
        for k in range(28):
            f = k / 27 * (len(profile) - 1)
            j = min(int(f), len(profile) - 2)
            p0, p1, p2, p3 = (np.array(profile[min(max(j + o, 0), len(profile) - 1)]) for o in (-1, 0, 1, 2))
            t = f - j
            dense.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        row = []
        for k, (o, h) in enumerate(dense):
            fold = 1 + 0.06 * math.sin(k * 0.75 + a * 3) * back
            q = np.array([math.sin(a) * (o * fold + wob) * 1.08, neck[1] + h - 0.062 * ahead - 0.02 * math.exp(-((math.sin(a) / 0.22) ** 2)) * (math.cos(a) > 0) + wob, cz + math.cos(a) * (o * fold + wob)])
            row.append(mesh.add(q, (a * 1.2, k / 27), {"neck": 0.25, "chest": 0.75}, (0.78,) * 3 if k < 5 else (1,) * 3))
        rows.append(row)
    mesh.grid(rows)

    # drawstrings
    cord = Mesh()
    for sgn, length in ((1, 0.17), (-1, 0.15)):
        rows = []
        for j in range(16):
            t = j / 15
            px, py = sgn * (0.034 + 0.008 * math.sin(t * 4)), neck[1] - 0.075 - length * t
            c = np.array([px, py, max(surface(px, py, 0.015) + 0.007, cz + 0.115 * (1 - t) ** 3)])
            rad = 0.0036 if j < 14 else 0.005
            rows.append([cord.add(c + [math.cos(k) * rad, 0, math.sin(k) * rad], (0, t), {"chest": 1.0}, (0.72, 0.7, 0.66)) for k in np.linspace(0, 2 * math.pi, 7)])
        cord.grid(rows)
    return mesh, cord


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def main(mh, assets, out):
    body = Body(mh)
    jeans, _ = fit(body, f"{assets}/clothes/male_casualsuit04", "male_casualsuit04", lambda uv: uv[1] < 0.6)
    shoes, _ = fit(body, f"{assets}/clothes/shoes02", "shoes02")
    hair, _ = fit(body, f"{assets}/hair/short01", "short01")
    brows, _ = fit(body, f"{assets}/eyebrows/eyebrow001", "eyebrow001")
    lashes, _ = fit(body, f"{assets}/eyelashes/eyelashes01", "eyelashes01")
    eyes, _ = fit(body, f"{assets}/eyes/low-poly", "low-poly")

    floor = min(p[1] for p in shoes.p)
    size = 1.8 / (max(p[1] for p in hair.p) - floor)

    def to_m(p):
        return (np.array(p) - [0, floor, 0]) * size

    joints = {KEEP[b]: to_m(body.head(b)) for b in KEEP}
    parent = {KEEP[b]: None if b == "root" else body.kept(body.bones[b]["parent"]) for b in KEEP}

    def shown(face):  # only skin that the clothes leave bare
        ids = [v for v, _ in face]
        c = np.mean([to_m(body.v[v]) for v in ids], axis=0)
        hand = np.mean([body.weights(v).get("handL", 0) + body.weights(v).get("handR", 0) for v in ids])
        cuff = min(np.linalg.norm(c - joints["handL"]), np.linalg.norm(c - joints["handR"])) < 0.045
        return hand > 0.4 or cuff or (c[1] > joints["neck"][1] - 0.13 and abs(c[0]) < 0.1)

    skin = from_faces([f for g, f in body.faces if g == "body" and shown(f)], body.v, body.vt, body.weights)
    for m in (jeans, shoes, hair, brows, lashes, eyes, skin):
        m.p = [to_m(p) for p in m.p]
    top, cord = hoodie(body, to_m, joints)

    def texture(path, size, fmt="JPEG", edit=None):
        im = Image.open(path)
        im = im.convert("RGBA" if fmt == "PNG" else "RGB").resize((size, size), Image.LANCZOS)
        if edit:
            im = edit(im)
        b = io.BytesIO()
        im.save(b, fmt, quality=88)
        return b.getvalue(), "image/" + fmt.lower()

    def fleece(n=256):
        """Tiling normal map for brushed cotton: fine vertical knit under soft fuzz."""
        rng = np.random.default_rng(4)
        f = np.fft.fftfreq(n) * n
        r = np.hypot(*np.meshgrid(f, f))
        fuzz = np.fft.ifft2(np.fft.fft2(rng.normal(size=(n, n))) * np.exp(-((r / 45) ** 2))).real
        x = np.arange(n) / n * 2 * math.pi
        h = fuzz / fuzz.std() * 0.35 + 0.22 * np.sin(x * 48)
        v = np.dstack([np.roll(h, 1, 1) - np.roll(h, -1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0), np.full_like(h, 1.7)])
        v /= np.linalg.norm(v, axis=2, keepdims=True)
        b = io.BytesIO()
        Image.fromarray(((v * 0.5 + 0.5) * 255).astype(np.uint8)).save(b, "PNG")
        return b.getvalue(), "image/png"

    def marl(n=512):
        """Heather-grey cotton: flecks of light and dark yarn."""
        rng = np.random.default_rng(9)
        flecks = Image.fromarray(rng.integers(0, 255, (n // 4, n), np.uint8)).resize((n, n), Image.BICUBIC)
        a = 0.36 + (np.asarray(flecks) / 255 - 0.5) * 0.13
        b = io.BytesIO()
        Image.fromarray((np.dstack([a, a * 1.015, a * 1.05]) * 255).astype(np.uint8)).save(b, "JPEG", quality=85)
        return b.getvalue(), "image/jpeg"

    def tone(gain, tint, contrast=1.0, colour=0.0):
        def edit(im):
            a = np.asarray(im).astype(np.float32) / 255
            rgb, lum = a[..., :3], a[..., :3].mean(axis=2, keepdims=True)
            rgb = (0.4 + (lum - 0.4) * contrast) * np.array(tint) * (1 - colour) + (0.4 + (rgb - 0.4) * contrast) * colour
            return Image.fromarray((np.clip(np.dstack([rgb * gain, a[..., 3:]]), 0, 1) * 255).astype(np.uint8))
        return edit

    def strands(colour, strength):
        """One plain hair colour, with the picture's own soft edges."""
        def edit(im):
            a = np.asarray(im)[..., 3:].astype(np.float32) * strength
            return Image.fromarray(np.dstack([np.full(a.shape[:2] + (3,), colour, np.uint8), a.astype(np.uint8)]))
        return edit

    c, h, e = f"{assets}/clothes/male_casualsuit04/male_casualsuit04", f"{assets}/hair/short01/short01", f"{assets}/eyebrows/eyebrow001/eyebrow001"
    materials = [
        ("skin", skin, dict(map=texture(f"{assets}/skins/young_asian_male/young_lightskinned_male_diffuse3.png", 2048, edit=tone(1.0, (1.06, 1.0, 0.95), 1.12, 0.78)), rough=0.5)),
        ("hoodie", top, dict(map=marl(), normal=fleece(), rough=0.95, double=True)), ("cord", cord, dict(rough=0.9)),
        ("jeans", jeans, dict(map=texture(c + "_diffuse.png", 1024, edit=tone(0.72, (1, 1, 1), 0.7, 1.0)), normal=texture(c + "_normal.png", 1024), rough=0.9, double=True)),
        ("shoes", shoes, dict(map=texture(f"{assets}/clothes/shoes02/shoes02_diffuse.png", 512, edit=tone(1.35, (1, 0.98, 0.94), 0.7)), rough=0.7)),
        ("hair", hair, dict(map=texture(h + "_diffuse.png", 1024, "PNG", edit=tone(1.9, (1.0, 0.78, 0.6), 1.0)), rough=0.6, cut=0.35, double=True)),
        ("brows", brows, dict(map=texture(e + ".png", 512, "PNG", edit=strands((66, 45, 32), 0.8)), rough=0.9, soft=True)),
        ("lashes", lashes, dict(map=texture(f"{assets}/eyelashes/eyelashes01/eyelashes01.png", 256, "PNG", edit=strands((48, 34, 26), 0.6)), rough=0.9, soft=True, double=True)),
        ("eyes", eyes, dict(map=texture(f"{assets}/eyes/materials/brownlight_eye.png", 512, edit=tone(1.2, (1, 0.95, 0.9), 1.0, 0.75)), rough=0.12)),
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
        if "soft" in o:
            mat["alphaMode"] = "BLEND"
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
    doc = {"asset": {"version": "2.0", "copyright": "Body, jeans, shoes and hair: MakeHuman, CC0"}, "scene": 0, "scenes": [{"nodes": [0, len(nodes)]}],
           "nodes": nodes + [{"name": "Hero", "mesh": 0, "skin": 0}], "meshes": [{"primitives": prims}],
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
