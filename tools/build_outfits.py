"""Build assets/outfits/<id>.glb: the clothes Eddie can earn, each a set of its own on the hero's skeleton.
Everything is cut, sewn and painted here, on MakeHuman's CC0 body. What each one means in the game is in src/outfits.js.

Usage: python tools/build_outfits.py <makehuman_repo>/makehuman/data assets/outfits [id ...]
Needs: numpy pillow. Run tools/stamp.py afterwards, and tools/outfits.cjs for the pictures in the workbench.
Measures are metres on the standing hero: feet at 0, waist about 1.0, neck 1.5, crown 1.8; +x is the hero's left, +z the front.
"""
import io
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from build_hero import KEEP, Body

BONES = [KEEP[b] for b in KEEP]
SIZE_M, FLOOR = 0.10459842607841263, -8.343887246744686  # how build_hero.py scales the body
TORSO, ARM_L, ARM_R, LEG_L, LEG_R = range(5)
ISLANDS = {TORSO: (0, 0, 1, 0.44), ARM_L: (0, 0.45, 0.5, 0.27), ARM_R: (0.5, 0.45, 0.5, 0.27), LEG_L: (0, 0.73, 0.5, 0.27), LEG_R: (0.5, 0.73, 0.5, 0.27)}


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, at, width):
    return np.exp(-(((x - at) / width) ** 2))


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def linear(h):
    c = rgb(h) if isinstance(h, str) else np.asarray(h, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def ridges(a, b, sharp=0.55):
    """Soft valleys between rounded ridges, as cloth gathers."""
    return np.abs(np.sin(a + 1.7 * np.sin(b))) ** sharp - 0.68


GRAIN = np.random.default_rng(5).normal(size=(64, 64, 64)).astype(np.float32)


def noise(p, size):
    """Smooth random values, about -1 to 1, that change over `size` metres."""
    q = p / size + 1000
    i = np.floor(q).astype(int)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2])
        k = (i + o) % 64
        out = out + np.prod(np.where(o, f, 1 - f), axis=-1) * GRAIN[k[..., 0], k[..., 1], k[..., 2]]
    return out


def vertex_normals(p, tri):
    n, f = np.zeros_like(p), np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
    _, ids = np.unique(np.round(p, 5), axis=0, return_inverse=True)  # smooth over seams
    ids = ids.ravel()
    for k in range(3):
        np.add.at(n, ids[tri[:, k]], f)
    return unit(n[ids])


class Kit:
    """The hero's body and the close-fitting layer that every garment is grown from."""

    def __init__(self, root):
        self.body = b = Body(root)
        inv = {v: k for k, v in KEEP.items()}
        self.to_m = lambda p: (np.asarray(p) - [0, FLOOR, 0]) * SIZE_M
        self.j = {n: self.to_m(b.head(inv[n])) for n in BONES}
        self.parent = {KEEP[k]: None if k == "root" else b.kept(b.bones[k]["parent"]) for k in KEEP}
        self.v = self.to_m(b.v)
        faces = [[v for v, _ in f] for g, f in b.faces if g == "helper-tights"]
        used = sorted({v for f in faces for v in f})
        index = {v: i for i, v in enumerate(used)}
        self.levels = [(self.v[used], self.weights(used), np.array([[index[v] for v in f] for f in faces]))]
        for _ in range(2):
            self.levels.append(self.split(*self.levels[-1]))

        d = (Path(__file__).parent.parent / "assets/hero/hero.glb").read_bytes()  # shoes and jeans are the hero's own
        n = struct.unpack("<I", d[12:16])[0]
        doc, data = json.loads(d[20:20 + n]), d[28 + n:]

        def read(i, k):
            a = doc["accessors"][i]
            kind = {5121: np.uint8, 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
            return np.frombuffer(data, kind, a["count"] * k, doc["bufferViews"][a["bufferView"]]["byteOffset"] + a.get("byteOffset", 0)).reshape(-1, k)
        names = [doc["nodes"][k]["name"] for k in doc["skins"][0]["joints"]]
        self.own = {}
        for prim in doc["meshes"][0]["primitives"]:
            name = doc["materials"][prim["material"]]["name"]
            if name in ("shoes", "jeans"):
                at = prim["attributes"]
                p, tri = read(at["POSITION"], 3).astype(float), read(prim["indices"], 1).reshape(-1, 3)
                w = np.zeros((len(p), len(BONES)))
                for ids, ws in zip(read(at["JOINTS_0"], 4).T, read(at["WEIGHTS_0"], 4).T):
                    np.add.at(w, (np.arange(len(w)), np.array([BONES.index(names[k]) for k in ids])), ws)
                self.own[name] = p, w / w.sum(1, keepdims=True), tri, vertex_normals(p, tri), read(at["TEXCOORD_0"], 2)

    def weights(self, ids):
        w = np.zeros((len(ids), len(BONES)))
        for i, v in enumerate(ids):
            for b, k in self.body.weights(v).items():
                w[i, BONES.index(b)] += k
        return w / w.sum(axis=1, keepdims=True)

    @staticmethod
    def split(p, w, quads):
        """Each face in four."""
        n, e = len(p), np.sort(np.stack([quads, np.roll(quads, -1, 1)], -1).reshape(-1, 2), axis=1)
        edges, at = np.unique(e, axis=0, return_inverse=True)
        at = at.reshape(-1, 4) + n
        mid = np.arange(len(quads)) + n + len(edges)
        grow = lambda a: np.vstack([a, a[edges].mean(1), a[quads].mean(1)])
        return grow(p), grow(w), np.vstack([np.stack([quads[:, i], at[:, i], mid, at[:, i - 1]], 1) for i in range(4)])

    def fields(self, p, w):
        """Where each point is, in terms a tailor would use."""
        part = lambda *names: w[:, [BONES.index(n + s) for n in names for s in "LR"]].sum(1)
        f = {"arm": part("arm", "forearm", "hand"), "leg": part("thigh", "shin", "foot", "toe"), "x": p[:, 0], "y": p[:, 1], "z": p[:, 2]}
        for name, chain in (("arm", ("arm", "forearm", "hand")), ("leg", ("thigh", "shin", "foot"))):
            side = np.where(p[:, 0:1] > 0, 1.0, -1.0)
            q = p * np.hstack([side, np.ones((len(p), 2))])  # both sides on the left
            a, b, c = (self.j[n + "L"] for n in chain)
            if name == "arm":
                c = c + unit(c - b) * 0.02
            l1, l2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
            d1, d2 = (b - a) / l1, (c - b) / l2
            s = np.where(((q - b) @ d1 + (q - b) @ d2) < 0, (q - a) @ d1, l1 + (q - b) @ d2)
            k = ramp(-0.06, 0.06, s - l1)[:, None]
            axis = unit(d1 * (1 - k) + d2 * k)
            on = np.where((s < l1)[:, None], a + d1 * s[:, None], b + d2 * (s - l1)[:, None])
            r = q - on
            r -= axis * np.sum(r * axis, 1, keepdims=True)
            ahead = unit(np.array([0, 0.0, 1]) - axis * axis[:, 2:3]) if name == "leg" else unit(np.array([0.8, 0.6, 0]) - axis * (axis @ [0.8, 0.6, 0])[:, None])  # the seams run down the inside
            f[name + "_s"], f[name + "_r"] = s, np.linalg.norm(r, axis=1)
            f[name + "_a"] = np.arctan2(np.sum(r * np.cross(axis, ahead), 1), np.sum(r * ahead, 1)) * side[:, 0]
            f[name + "_l"] = np.full(len(p), l1 + l2)
            f[name + "_k"] = s - l1  # from the elbow or knee
        f["cuff"] = f["arm_l"] - f["arm_s"]
        f["turn"] = np.arctan2(p[:, 0], p[:, 2] - 0.02)
        f["neck"] = 1.512 - p[:, 1] - 0.42 * (p[:, 2] - 0.01) + 0.35 * np.abs(p[:, 0])  # below a round neckline
        return f

    def shell(self, keep, loose, folds=None, smooth=7, level=2, snug=None):
        """Cloth grown from the body. keep(f): metres inside the cut, negative outside. loose(f): how far off the body. folds(f, cloth): extra height."""
        P, W, quads = self.levels[level]
        F = self.fields(P, W)
        s = keep(F)
        quads = quads[(s[quads] > 0).any(1)]
        used, quads = np.unique(quads, return_inverse=True)
        quads = quads.reshape(-1, 4)
        P, W, s, F = P[used], W[used], s[used], {k: v[used] for k, v in F.items()}
        tri = np.vstack([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
        links = np.vstack([np.stack([quads[:, i], np.roll(quads, -1, 1)[:, i]], 1) for i in range(4)])
        links = np.vstack([links, links[:, ::-1]])
        count = np.maximum(np.bincount(links[:, 0], minlength=len(P)), 1)[:, None]

        def relax(a, times, k=0.5):
            for _ in range(times):
                t = np.zeros_like(a)
                np.add.at(t, links[:, 0], a[links[:, 1]])
                a = a * (1 - k) + t / count * k
            return a
        N = unit(relax(vertex_normals(P, tri), 4))
        off = np.broadcast_to(loose(F), len(P))
        out = relax(P + N * off[:, None], smooth)
        gap = np.sum((out - P) * N, axis=1)
        out += N * np.maximum(np.minimum(off, 0.006) - gap, 0)[:, None]
        shade = np.ones(len(P))
        if folds:
            h = relax(folds(F, P)[:, None], 1, 0.35)[:, 0]
            out += N * h[:, None]
            shade = np.clip(1 + 24 * np.minimum(h, 0.004) + 60 * (h - relax(h[:, None], 6)[:, 0]), 0.68, 1.08)
        return Shell(self, P, out, N, W, shade, tri, s)


class Shell:
    def __init__(self, kit, rest, out, normal, w, shade, tri, s=None):
        self.kit, self.rest, self.p, self.n, self.w, self.shade, self.tri = kit, rest, out, normal, w, shade, tri
        if s is not None:
            self.cut(s)

    def cut(self, s):
        """Cut along s = 0, keeping where it is positive."""
        s = np.where(np.abs(s) < 1e-6, 1e-6, s)
        inside = s[self.tri] > 0
        n = inside.sum(1)
        keep, pairs, at, tris = [self.tri[n == 3]], [], {}, []

        def edge(a, b):
            key = (a, b) if a < b else (b, a)
            if key not in at:
                at[key] = len(s) + len(pairs)
                pairs.append(key)
            return at[key]
        for t, i in zip(self.tri[(n == 1) | (n == 2)], inside[(n == 1) | (n == 2)]):
            k = int(np.argmax(i)) if i.sum() == 1 else int(np.argmin(i))
            a, b, c = int(t[k]), int(t[(k + 1) % 3]), int(t[(k + 2) % 3])
            if i.sum() == 1:
                tris.append((a, edge(a, b), edge(a, c)))
            else:
                e, f = edge(a, b), edge(a, c)
                tris += [(e, b, c), (e, c, f)]
        if pairs:
            q = np.array(pairs)
            k = (s[q[:, 0]] / (s[q[:, 0]] - s[q[:, 1]]))
            for name in ("rest", "p", "n", "w", "shade"):
                a = getattr(self, name)
                m = k if a.ndim == 1 else k[:, None]
                setattr(self, name, np.concatenate([a, a[q[:, 0]] * (1 - m) + a[q[:, 1]] * m]))
            keep.append(np.array(tris))
        self.tri = np.vstack(keep).astype(int)
        self.tidy()

    def tidy(self):
        used, tri = np.unique(self.tri, return_inverse=True)
        self.tri = tri.reshape(-1, 3)
        for name in ("rest", "p", "n", "w", "shade"):
            setattr(self, name, getattr(self, name)[used])

    def rims(self):
        e = np.sort(np.stack([self.tri, np.roll(self.tri, -1, 1)], -1).reshape(-1, 2), axis=1)
        edges, n = np.unique(e, axis=0, return_counts=True)
        return edges[n == 1]

    def add(self, **more):
        first = len(self.p)
        for name in ("rest", "p", "n", "w", "shade"):
            setattr(self, name, np.concatenate([getattr(self, name), more[name]]))
        self.tri = np.vstack([self.tri, more["tri"]])
        return first

    def skirt(self, length, flare, rows=22, follow=0.85, wave=0.012, split=True):
        """Carry a coat on below its cut edge, down past the hips. It parts at the front and back, so each half goes with its own leg."""
        rim = self.rims()
        low = self.p[:, 1].min()
        ids = np.unique(rim[(self.p[rim][:, :, 1] < low + 0.03).all(1)])
        links = {i: [] for i in ids}
        for i, j in rim:
            if i in links and j in links:
                links[i].append(j); links[j].append(i)
        middle = [i for i in ids if abs(self.rest[i, 0]) < 1e-4]
        back, front = min(middle, key=lambda i: self.p[i, 2]), max(middle, key=lambda i: self.p[i, 2])
        loop, last = [back], None  # once round the edge, from the middle of the back
        while len(loop) < 2 or loop[-1] != back:
            step = next(i for i in links[loop[-1]] if i != last)
            last = loop[-1]
            loop.append(step)
        ids = np.array(loop[:-1])
        k = int(np.flatnonzero(ids == front)[0])
        halves = [ids[:k + 1], np.concatenate([ids[k:], ids[:1]])] if split else [np.concatenate([ids, ids[:1]])]  # the back seam is the first point
        for half in halves:
            top, m = self.p[half], len(half)
            th = np.arctan2(top[:, 0], top[:, 2] - 0.02)
            side = 1 if th[m // 2] > 0 else -1
            out = np.stack([np.sin(th), np.zeros(m), np.cos(th)], 1)
            left = BONES.index("thighL" if side > 0 else "thighR")
            P, W, S, R = [], [], [], []
            for r in range(1, rows + 1):
                t = r / rows
                drape = wave * t * np.sin(th * 7 + 0.6) + wave * 0.6 * t * np.sin(th * 13 + 2)
                P.append(top + out * (flare * t ** 1.15 + drape)[:, None] - [0, length * t, 0])
                over = follow * ramp(0, 0.55, t)
                w = self.w[half] * (1 - over)
                both = 0.5 * (1 - ramp(0.0, 0.10, np.abs(top[:, 0]))) * (1 - ramp(0.1, 0.8, t))
                w[:, left] += over * (1 - both)
                w[:, BONES.index("thighR" if side > 0 else "thighL")] += over * both
                W.append(w)
                S.append(np.clip(1 + (drape - np.roll(drape, 2)) * 5, 0.75, 1.05))
                R.append(self.rest[half] - [0, length * t, 0] + out * flare * t)
            first = len(self.p)
            g = np.vstack([half, first + np.arange(rows * m).reshape(rows, m)])
            tri = np.vstack([np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:]], -1).reshape(-1, 3), np.stack([g[:-1, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 3)])
            self.add(rest=np.vstack(R), p=np.vstack(P), n=np.tile(out, (rows, 1)), w=np.vstack(W), shade=np.concatenate(S), tri=tri)
        return self

    def settle(self, much, times=10):
        """Even out the cloth where much (0 to 1 for every point) says so, so it hangs instead of clinging."""
        _, ids = np.unique(np.round(self.p, 5), axis=0, return_inverse=True)
        t = ids.ravel()[self.tri]
        m = ids.max() + 1
        links = np.vstack([t[:, [i, j]] for i in range(3) for j in range(3) if i != j])
        count = np.maximum(np.bincount(links[:, 0], minlength=m), 1)[:, None]
        q, k = np.zeros((m, 3)), np.zeros((m, 1))
        q[ids.ravel()], k[ids.ravel(), 0] = self.p, much
        for _ in range(times):
            s = np.zeros_like(q)
            np.add.at(s, links[:, 0], q[links[:, 1]])
            q += (s / count - q) * 0.6 * k
        self.p = q[ids.ravel()]
        return self

    def hem(self, thick=0.006, back=0.008):
        """Turn every cut edge in, so cloth has a thickness."""
        e = self.rims()
        ids, at = np.unique(e, return_inverse=True)
        at = at.reshape(-1, 2)

        def even(a, times):  # smooth values along the edge
            for _ in range(times):
                t, n = np.zeros_like(a), np.zeros(len(a))
                for i, j in ((0, 1), (1, 0)):
                    np.add.at(t, at[:, i], a[at[:, j]])
                    np.add.at(n, at[:, i], 1)
                a = (a + t / n[:, None]) / 2
            return a
        self.p[ids] = even(self.p[ids], 2)
        N = vertex_normals(self.p, self.tri)
        turn = unit(even(N[ids], 8))
        near = np.zeros_like(self.p)
        n = np.zeros(len(self.p))
        for k in range(3):
            for m in (1, 2):
                np.add.at(near, self.tri[:, k], self.p[self.tri[:, (k + m) % 3]])
                np.add.at(n, self.tri[:, k], 1)
        inward = near[ids] / np.maximum(n[ids], 1)[:, None] - self.p[ids]
        inward = unit(even(unit(inward - turn * np.sum(inward * turn, 1, keepdims=True)), 12))
        where = np.full(len(self.p), -1)
        where[ids] = np.arange(len(ids))
        a = self.p[ids] - turn * thick
        b = a + inward * back - turn * thick
        first, m = len(self.p), len(ids)
        tri = []
        for i, j in e:
            x, y = where[i], where[j]
            tri += [(i, j, first + y), (i, first + y, first + x), (first + x, first + y, first + m + y), (first + x, first + m + y, first + m + x)]
        self.add(rest=np.tile(self.rest[ids], (2, 1)), p=np.vstack([a, b]), n=np.tile(self.n[ids], (2, 1)), w=np.tile(self.w[ids], (2, 1)), shade=np.concatenate([self.shade[ids] * 0.75, self.shade[ids] * 0.5]), tri=np.array(tri))
        return self

    def copy(self):
        return Shell(self.kit, self.rest, self.p, self.n, self.w, self.shade, self.tri)

    def near(self, q, spread=0.012):
        """The outside of the cloth nearest to some points: place, direction and weights."""
        q = np.atleast_2d(q)
        P, N, W = np.zeros_like(q), np.zeros_like(q), np.zeros((len(q), self.w.shape[1]))
        normal = vertex_normals(self.p, self.tri)
        for i, a in enumerate(q):
            for _ in range(2):
                d = np.linalg.norm(self.p - a, axis=1)
                k = np.exp(-(((d - d.min()) / spread) ** 2))
                k[d > d.min() + spread * 2.5] = 0
                k /= k.sum()
                n = unit(k @ normal)
                c = k @ self.p
                a = a - n * ((a - c) @ n)
            P[i], N[i], W[i] = a, n, k @ self.w
        return P, N, W / W.sum(1, keepdims=True)


class Parts:
    """Things sewn, buckled or laced on: one coloured mesh for each kind of surface."""

    def __init__(self, kit):
        self.kit, self.m = kit, {}

    def add(self, kind, p, w, color, tri):
        m = self.m.setdefault(kind, {"p": [], "w": [], "c": [], "t": [], "n": 0})
        p = np.asarray(p, float).reshape(-1, 3)
        w = self.kit_w(w, len(p))
        c = linear(color) if isinstance(color, str) else np.asarray(color, float)
        m["p"].append(p); m["w"].append(w); m["c"].append(np.broadcast_to(c, (len(p), 3))); m["t"].append(np.asarray(tri).reshape(-1, 3) + m["n"])
        m["n"] += len(p)

    def kit_w(self, w, n):
        if isinstance(w, dict):
            row = np.zeros(len(BONES))
            for b, k in w.items():
                row[BONES.index(b)] = k
            w = row / row.sum()
        return np.broadcast_to(w, (n, len(BONES))) if np.ndim(w) == 1 else np.asarray(w).reshape(n, -1)

    def loft(self, kind, rows, w, color, closed=False, face=None):
        """A sheet through rows of points. color and w may be given for every point. It faces away from its middle, or the way `face` says."""
        g = np.asarray(rows, float)
        r, n = g.shape[:2]
        i = np.arange(r * n).reshape(r, n)
        if closed:
            i = np.hstack([i, i[:, :1]])
        a, b, c, d = i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]
        t = np.vstack([np.stack(q, -1).reshape(-1, 3) for q in ((a, b, c), (a, c, d))])
        q = g.reshape(-1, 3)
        n = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
        c = q[t].mean(1)
        away = face[t].mean(1) if face is not None else c - (g.mean(1)[t[:, 0] // n_cols(g)] if closed else q.mean(0))
        self.add(kind, g, w, color if isinstance(color, str) else np.asarray(color).reshape(-1, 3), t[:, ::-1] if np.sum(n * away) < 0 else t)

    def ball(self, kind, at, size, w, color, turn=None, rows=10, cols=16):
        a, b = np.meshgrid(np.linspace(0, 2 * np.pi, cols, endpoint=False), np.linspace(0, np.pi, rows))
        p = np.stack([np.sin(b) * np.sin(a), np.cos(b), np.sin(b) * np.cos(a)], -1) * size
        self.loft(kind, (p if turn is None else p @ turn.T) + at, w, color, closed=True)

    def button(self, kind, shell, at, r, color, deep=0.004, holes=False):
        P, N, W = shell.near(at)
        n = N[0]
        x = unit(np.cross([0, 1, 0.01], n))
        y = np.cross(n, x)
        a = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        ring = lambda k, h: P[0] + n * h + (np.cos(a)[:, None] * x + np.sin(a)[:, None] * y) * r * k
        self.loft(kind, [ring(1, 0), ring(1.02, deep * 0.7), ring(0.86, deep), ring(0.62, deep * 0.72), ring(0.01, deep * 0.72)], W[0], color, closed=True, face=np.tile(n, (70, 1)))

    def tube(self, kind, path, r, w, color, n=8):
        p = np.asarray(path, float)
        t = unit(np.gradient(p, axis=0))
        x = unit(np.cross(t, [0.13, 0.31, 0.94]))
        y = np.cross(t, x)
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        rad = np.broadcast_to(r, len(p))
        rows = p[:, None] + (np.cos(a)[None, :, None] * x[:, None] + np.sin(a)[None, :, None] * y[:, None]) * rad[:, None, None]
        self.loft(kind, rows, np.repeat(w, n, 0) if np.ndim(w) == 2 else w, color, closed=True)

    def strap(self, kind, shell, path, width, color, thick=0.004, lift=0.001, step=0.012, closed=False, edge=None, w=None, spread=0.012):
        """A band laid over the cloth along a path. color: one, or a function of (length along, -1..1 across). Returns the middle line."""
        q = np.asarray(path, float)
        if closed:
            q = np.vstack([q, q[:1]])
        q = curve(q, step, closed)
        P, N, W = shell.near(q, spread)
        for _ in range(2):  # a strap bridges small folds
            P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
            N[1:-1] = unit(N[:-2] + 2 * N[1:-1] + N[2:])
        if closed:
            P[-1], N[-1], W[-1] = P[0], N[0], W[0]
        if w is not None:
            W = self.kit_w(w, len(P))
        T = unit(np.gradient(P, axis=0))
        if closed:
            T[0] = T[-1] = unit(P[1] - P[-2])
        across = unit(np.cross(N, T))
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        us = [-1, -1, -0.8, -0.4, 0, 0.4, 0.8, 1, 1]
        hs = [0, 0.6, 1, 1, 1, 1, 1, 0.6, 0]
        wide = np.broadcast_to(width, len(P)) if np.ndim(width) == 0 else np.interp(s / s[-1], np.linspace(0, 1, len(width)), width)
        rows, cols = [], []
        for i in range(len(P)):
            mid = P[i] + across[i] * np.array(us)[:, None] * wide[i] / 2
            if width_big(wide[i]):  # a wide band follows the cloth right across
                a, b, _ = shell.near(mid, spread)
                mid = mid + N[i] * np.maximum(np.sum((a - mid) * N[i], 1), -0.01)[:, None]
            rows.append(mid + N[i] * (lift + np.array(hs) * thick)[:, None])
            cols.append([linear(color) if isinstance(color, str) else linear(color(s[i], u)) for u in us])
        self.loft(kind, rows, np.repeat(W, len(us), 0), np.array(cols), face=np.repeat(N, len(us), 0))
        return P, N, W


def n_cols(g):
    return g.shape[1]


def width_big(w):
    return w > 0.05


def curve(q, step, closed=False):
    """A smooth line through some points."""
    n, out = len(q), []
    at = (lambda i: q[i % (n - 1)]) if closed else (lambda i: q[min(max(i, 0), n - 1)])
    for i in range(n - 1):
        a, b, c, d = at(i - 1), q[i], q[i + 1], at(i + 2)
        for t in np.linspace(0, 1, max(2, int(np.linalg.norm(c - b) / step) + 1), endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [q[-1]])


# ---------- painting ----------


class Canvas:
    """The cloth laid flat: for every dot of the picture, where on the body it is."""

    def __init__(self, kit, shell, size=1024):
        self.kit, self.size = kit, size
        F = kit.fields(shell.rest, shell.w)
        t = shell.tri
        arm, leg = F["arm"][t].mean(1) > 0.5, (F["leg"][t].mean(1) > 0.6) & (shell.rest[t][:, :, 1].mean(1) < 0.84)
        if getattr(shell, "coat", False):
            leg[:] = False
        x = shell.rest[t][:, :, 0].mean(1)
        isl = np.where(arm, np.where(x > 0, ARM_L, ARM_R), np.where(leg, np.where(x > 0, LEG_L, LEG_R), TORSO))
        # how far along the cloth each point of the trunk is, following its shape
        body = np.unique(t[isl == TORSO]) if (isl == TORSO).any() else np.array([0])
        y0, y1 = shell.rest[body, 1].min(), shell.rest[body, 1].max()
        ang = np.stack([F["turn"], F["arm_a"], F["arm_a"], F["leg_a"], F["leg_a"]])
        r = np.hypot(shell.rest[:, 0], shell.rest[:, 2] - 0.02)
        ab, yb = np.linspace(-np.pi, np.pi, 73), np.linspace(y0, y1, 90)
        table = np.zeros((90, 73))
        for i, y in enumerate(yb):
            for k, a in enumerate(ab):
                d = np.hypot(np.angle(np.exp(1j * (F["turn"][body] - a))) * 0.15, shell.rest[body, 1] - y)
                g = np.exp(-(((d - d.min()) / 0.012) ** 2))
                table[i, k] = (g * r[body]).sum() / g.sum()
        run = np.concatenate([np.zeros((1, 73)), np.cumsum(np.hypot(np.diff(table, axis=0), np.diff(yb)[:, None]), 0)])
        run /= run[-1].max()
        fy, fa = np.interp(shell.rest[:, 1], yb, np.arange(90)), np.interp(F["turn"], ab, np.arange(73))
        i, k = np.minimum(fy.astype(int), 88), np.minimum(fa.astype(int), 71)
        u, v = fy - i, fa - k
        along = run[i, k] * (1 - u) * (1 - v) + run[i + 1, k] * u * (1 - v) + run[i, k + 1] * (1 - u) * v + run[i + 1, k + 1] * u * v
        arm_s, leg_s = 1 - np.clip((F["arm_s"] + 0.09) / (F["arm_l"] + 0.13), 0, 1), 1 - np.clip((F["leg_s"] - 0.02) / (F["leg_l"] + 0.03), 0, 1)
        ln = np.stack([along, arm_s, arm_s, leg_s, leg_s])
        # corners get a place in the picture for each piece of cloth they belong to
        a = ang[isl[:, None], t]
        wide = a.max(1) - a.min(1) > np.pi
        over = wide[:, None] & (a < 0)
        key = t * 10 + isl[:, None] * 2 + over
        keys, tri = np.unique(key, return_inverse=True)
        tri = tri.reshape(-1, 3)
        vert, piece, late = keys // 10, keys % 10 // 2, keys % 2
        A = ang[piece, vert] + late * 2 * np.pi
        A, L = np.minimum(A, np.pi * 1.16), ln[piece, vert]
        box = np.array([ISLANDS[i] for i in range(5)])[piece]
        U = (A + np.pi) / (2 * np.pi * 1.08) * (box[:, 2] - 8 / self.size) + box[:, 0] + 4 / self.size
        V = (1 - L) * (box[:, 3] - 8 / self.size) + box[:, 1] + 4 / self.size
        across = (A + np.pi) / (2 * np.pi * 1.08)
        limb = piece > 0  # limbs lie on their side
        U = np.where(limb, box[:, 0] + 4 / self.size + (1 - L) * (box[:, 2] - 8 / self.size), U)
        V = np.where(limb, box[:, 1] + 4 / self.size + across * (box[:, 3] - 8 / self.size), V)
        self.uv, self.vert, self.tri = np.stack([U, V], 1), vert, tri
        # draw the triangles into the picture
        rest = shell.rest[vert]
        N = shell.n[vert]
        info = np.hstack([rest, N, A[:, None], piece[:, None], shell.w[vert]])
        img = np.zeros((self.size, self.size, info.shape[1]), np.float32)
        done = np.zeros((self.size, self.size), bool)
        px = self.uv * self.size - 0.5
        for tr in tri:
            q = px[tr]
            lo, hi = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0), np.minimum(np.ceil(q.max(0)).astype(int) + 2, self.size)
            (ax, ay), (bx, by), (cx, cy) = q
            det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(det) < 1e-9 or (hi - lo).max() > 300:
                continue
            X, Y = np.arange(lo[0], hi[0])[None], np.arange(lo[1], hi[1])[:, None]
            la = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / det
            lb = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / det
            m = (la > -0.02) & (lb > -0.02) & (la + lb < 1.02)
            if m.any():
                la, lb = la[m], lb[m]
                sub = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
                img[sub][m] = la[:, None] * info[tr[0]] + lb[:, None] * info[tr[1]] + (1 - la - lb)[:, None] * info[tr[2]]
                done[sub] |= m
        self.done = done
        for _ in range(6):  # let the edges run over, so smaller copies stay clean
            grow = np.zeros_like(done)
            for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
                s, near = np.roll(done, d, ax), np.roll(img, d, ax)
                m = s & ~done & ~grow
                img[m] = near[m]
                grow |= m
            done = done | grow
        self.full = done
        self.P, self.N, self.isl = img[..., :3], img[..., 3:6], np.round(img[..., 7]).astype(int)
        self.a = img[..., 6]
        w = img[..., 8:].reshape(-1, len(BONES))
        self.f = {k: v.reshape(self.size, self.size) for k, v in kit.fields(self.P.reshape(-1, 3).astype(float), np.maximum(w, 0)).items()}
        self.turn = (np.where(self.isl == TORSO, self.f["turn"], np.where(self.isl < 3, self.f["arm_a"], self.f["leg_a"])) / (2 * np.pi)) % 1  # 0 to 1 round the body or limb
        self.down = np.where(self.isl == TORSO, 1.6 - self.P[..., 1], np.where(self.isl < 3, self.f["arm_s"], self.f["leg_s"]))
        self.round = np.where(self.isl == TORSO, 1.0, np.where(self.isl < 3, 0.36, 0.5))  # rough length round it
        self.color = np.ones((self.size, self.size, 3))
        self.h = np.zeros((self.size, self.size))

    @property
    def x(self): return self.P[..., 0]
    @property
    def y(self): return self.P[..., 1]
    @property
    def z(self): return self.P[..., 2]

    def fill(self, color, where=True):
        c = rgb(color) if isinstance(color, str) else color
        m = np.clip(np.broadcast_to(np.asarray(where, float), (self.size, self.size)), 0, 1)[..., None]
        self.color = self.color * (1 - m) + c * m

    def line(self, d, width=0.004, dark=0.75, deep=0.0012, stitch=0):
        """A sewn line where d (metres) is 0, with a row of stitches beside it if asked."""
        self.color *= (1 - (1 - dark) * bump(d, 0, width * 0.5))[..., None]
        self.h -= deep * bump(d, 0, width * 0.6)
        if stitch:
            on = np.sin(self.down * 900 + self.turn * self.round * 900) > -0.3
            for s in (-1, 1):
                self.color += (0.12 * bump(d, s * stitch, 0.0011) * on)[..., None]

    def grain(self, size, amount, deep=0.0):
        g = noise(self.P, size)
        self.color *= (1 + g * amount)[..., None]
        self.h += g * deep

    def twill(self, size=0.004, deep=0.0003, amount=0.05):
        g = np.sin((self.turn * self.round + self.down) * 2 * np.pi / size)
        self.color *= (1 + g * amount)[..., None]
        self.h += g * deep

    def pictures(self, quality=86):
        n = self.P
        px = lambda ax: np.clip(np.linalg.norm(np.roll(n, -1, ax) - np.roll(n, 1, ax), axis=-1) / 2, 0.0006, 0.004)
        ok = self.done & np.roll(self.done, 1, 0) & np.roll(self.done, -1, 0) & np.roll(self.done, 1, 1) & np.roll(self.done, -1, 1)
        dx = (np.roll(self.h, -1, 1) - np.roll(self.h, 1, 1)) / 2 / px(1) * ok
        dy = (np.roll(self.h, -1, 0) - np.roll(self.h, 1, 0)) / 2 / px(0) * ok
        v = unit(np.dstack([-np.clip(dx, -1.5, 1.5), np.clip(dy, -1.5, 1.5), np.ones_like(dx)]))
        mean = self.color[self.full].mean(0)
        c = np.where(self.full[..., None], self.color, mean)
        out = []
        for a in (c, v * 0.5 + 0.5):
            b = io.BytesIO()
            Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(b, "JPEG", quality=quality, subsampling=0)
            out.append((b.getvalue(), "image/jpeg"))
        return out


# ---------- writing ----------


def write(path, kit, prims, meta):
    """prims: [(material, positions, normals, uv or None, colours, weights, triangles, options)]. Numbers are packed small."""
    order = []
    while len(order) < len(BONES):
        order += [b for b in BONES if b not in order and (kit.parent[b] is None or kit.parent[b] in order)]
    index = {b: i for i, b in enumerate(order)}
    swap = np.array([index[b] for b in BONES])
    blob, views, acc, images, textures, mats, out = bytearray(), [], [], [], [], [], []

    def view(data, stride=None, kind=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)} | ({"byteStride": stride} if stride else {}) | ({"target": kind} if kind else {}))
        blob.extend(data)
        return len(views) - 1

    def put(a, kind, comp, stride, norm=False, box=False):
        acc.append({"bufferView": view(a.tobytes(), stride, 34962), "componentType": comp, "count": len(a), "type": kind} | ({"normalized": True} if norm else {}) | ({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if box else {}))
        return len(acc) - 1
    pad = lambda a: np.hstack([a, np.zeros((len(a), 1), a.dtype)])
    total = 0
    for name, p, n, uv, c, w, tri, o in prims:
        top = np.argsort(-w, axis=1)[:, :4]
        k = np.take_along_axis(w, top, 1)
        k = np.round(k / k.sum(1, keepdims=True) * 255).astype(int)
        k[:, 0] += 255 - k.sum(1)
        ids = np.where(k > 0, swap[top], 0).astype(np.uint8)
        at = {"POSITION": put(p.astype(np.float32), "VEC3", 5126, 12, box=True), "NORMAL": put(pad(np.round(n * 127).astype(np.int8)), "VEC3", 5120, 4, True),
              "COLOR_0": put(pad(np.round(np.clip(c, 0, 1) * 255).astype(np.uint8)), "VEC3", 5121, 4, True), "JOINTS_0": put(ids, "VEC4", 5121, 4), "WEIGHTS_0": put(k.astype(np.uint8), "VEC4", 5121, 4, True)}
        if uv is not None:
            at["TEXCOORD_0"] = put(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), "VEC2", 5123, 4, True)
        small = len(p) < 65535
        idx = np.asarray(tri, np.uint16 if small else np.uint32).ravel()
        acc.append({"bufferView": view(idx.tobytes(), None, 34963), "componentType": 5123 if small else 5125, "count": len(idx), "type": "SCALAR"})
        out.append({"material": len(mats), "indices": len(acc) - 1, "attributes": at})
        pbr = {"roughnessFactor": o.get("rough", 0.9), "metallicFactor": o.get("metal", 0.0)}
        mat = {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": o.get("double", True)}
        for key, pic in (("map", o.get("map")), ("normal", o.get("normal"))):
            if pic:
                images.append({"bufferView": view(pic[0]), "mimeType": pic[1]})
                textures.append({"source": len(images) - 1})
                if key == "map":
                    pbr["baseColorTexture"] = {"index": len(textures) - 1}
                else:
                    mat["normalTexture"] = {"index": len(textures) - 1}
        mats.append(mat)
        total += len(tri)
    nodes = []
    for b in order:
        n = {"name": b, "translation": [float(v) for v in kit.j[b] - (kit.j[kit.parent[b]] if kit.parent[b] else 0)]}
        kids = [index[k] for k in order if kit.parent[k] == b]
        nodes.append(n | ({"children": kids} if kids else {}))
    inv = np.array([np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [*(-kit.j[b]), 1]]).ravel() for b in order], np.float32)
    acc.append({"bufferView": view(inv.tobytes()), "componentType": 5126, "count": len(inv), "type": "MAT4"})
    doc = {"asset": {"version": "2.0", "copyright": "Clothes: original, on MakeHuman's CC0 body"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "scene": 0, "scenes": [{"nodes": [0, len(nodes)], "extras": meta}],
           "nodes": nodes + [{"name": "Outfit", "mesh": 0, "skin": 0}], "meshes": [{"primitives": out}], "skins": [{"joints": list(range(len(order))), "inverseBindMatrices": len(acc) - 1, "skeleton": 0}],
           "materials": mats, "textures": textures, "images": images, "accessors": acc, "bufferViews": views}
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"] = [{"byteLength": len(blob)}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob)
    print(Path(path).stem, "triangles", total, "size", round((len(js) + len(blob)) / 1e6, 2), "MB")


class Outfit:
    """Collects the pieces of one outfit. hide: the hero's own meshes it replaces. brim: hair above this height (front, back) goes under a hat."""

    def __init__(self, kit, hide, brim=None):
        self.kit, self.hide, self.brim, self.cloth, self.parts, self.extra = kit, hide, brim, [], Parts(kit), []

    def sew(self, shell, coat=False):
        shell.coat = coat
        self.cloth.append(shell)
        return shell

    def skin(self, keep):
        """Bare skin where keep(centre, weights) says so. It uses the hero's own skin picture."""
        b, kit = self.kit.body, self.kit
        faces = [f for g, f in b.faces if g == "body"]
        ids = np.array([[v for v, _ in f] for f in faces])
        used = np.unique(ids)
        W = np.zeros((len(kit.v), len(BONES)))
        W[used] = kit.weights(used)
        c, w = kit.v[ids].mean(1), W[ids].mean(1)
        F = kit.fields(c, w)
        ok = keep(F, w)
        seen, p, uv, tri = {}, [], [], []
        for f, o in zip(faces, ok):
            if not o:
                continue
            q = [seen.setdefault(c, len(seen)) for c in f]
            tri += [(q[0], q[i], q[i + 1]) for i in range(1, len(q) - 1)]
        v = np.array([k[0] for k in seen])
        t = np.array([k[1] for k in seen])
        P, tri = kit.v[v], np.array(tri)
        self.extra.append(("skin", P, vertex_normals(P, tri), np.stack([b.vt[t][:, 0], 1 - b.vt[t][:, 1]], 1), np.ones((len(P), 3)), W[v], tri, {"double": False, "rough": 0.5}))

    def jeans(self, above):
        """The hero's own jeans, tucked into boots."""
        p, w, tri, n, uv = self.kit.own["jeans"]
        tri = tri[(p[tri][:, :, 1] > above).any(1)]
        self.extra.append(("jeans", p, n, uv, np.ones((len(p), 3)), w, tri, {}))

    def save(self, path, looks, **kinds):
        """looks: one function per piece of cloth that paints its canvas, with its options. kinds: options for each kind of part."""
        prims = []
        for i, (shell, (paint, opts)) in enumerate(zip(self.cloth, looks)):
            shell.hem()
            c = Canvas(self.kit, shell, opts.pop("size", 1024))
            paint(c)
            colour, normal = c.pictures()
            n = vertex_normals(shell.p, shell.tri)
            sh = np.clip(shell.shade[c.vert], 0, 1)
            prims.append((f"cloth{i or ''}", shell.p[c.vert], n[c.vert], c.uv, np.repeat(linear_shade(sh)[:, None], 3, 1), shell.w[c.vert], c.tri, dict(map=colour, normal=normal) | opts))
        prims += self.extra
        for kind, m in self.parts.m.items():
            p, w, c, t = np.vstack(m["p"]), np.vstack(m["w"]), np.vstack(m["c"]), np.vstack(m["t"])
            prims.append((kind, p, vertex_normals(p, t), None, c, w, t, kinds.get(kind, {})))
        write(path, self.kit, prims, {"hide": self.hide} | ({"brim": self.brim} if self.brim else {}))


def linear_shade(s):
    return s ** 1.3


if __name__ == "__main__":
    from outfits import OUTFITS
    root, out, *only = sys.argv[1:]
    kit = Kit(root)
    Path(out).mkdir(parents=True, exist_ok=True)
    for name, make in OUTFITS.items():
        if not only or name in only:
            make(kit, f"{out}/{name}.glb")
