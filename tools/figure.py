"""Eddie's body as he really stands: narrower shoulders, arms hanging, loose hands. Everything he wears is moved along with it.
Used by drape.py. Measures are metres on the standing hero, as in build_outfits.py.
"""
import json
import math
import struct

import numpy as np
from scipy.spatial import cKDTree

from build_hero import KEEP, Body
from build_outfits import BONES, FLOOR, SIZE_M, ramp, unit

SIDES = "LR"
# Joints that bend a lot get a second bone that turns half as far, so skin and cloth keep their thickness. Read by src/pose.js.
HALVES = {f"{n}Half{s}": (f"{n}{s}") for n in ("arm", "forearm", "thigh", "shin") for s in SIDES}
FACE = {  # an older, leaner face than before
    "../head/head-fat-decr": 0.45, "../head/head-oval": 0.3, "../head/head-age-incr": 0.18, "../cheek/l-cheek-volume-decr": 0.45, "../cheek/r-cheek-volume-decr": 0.45, "../cheek/l-cheek-bones-incr": 0.4, "../cheek/r-cheek-bones-incr": 0.4,
    "../chin/chin-width-incr": 0.2, "../chin/chin-prominent-incr": 0.35, "../chin/chin-bones-incr": 0.3, "../nose/nose-point-width-decr": 0.3, "../nose/nose-hump-incr": 0.25, "../nose/nose-scale-depth-incr": 0.2,
    "../forehead/forehead-temple-incr": 0.2, "../mouth/mouth-scale-horiz-incr": 0.25, "../mouth/mouth-lowerlip-volume-decr": 0.25, "../mouth/mouth-angles-up": 0.2,
    "../eyes/l-eye-height2-decr": 0.3, "../eyes/r-eye-height2-decr": 0.3, "../eyebrows/eyebrows-trans-down": 0.25,
    "../neck/neck-scale-horiz-decr": 0.15, "../torso/torso-muscle-pectoral-decr": 0.3}


def turn(axis, deg):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k


def between(a, b):
    """The shortest turn that takes direction a to direction b."""
    a, b = unit(np.asarray(a, float)), unit(np.asarray(b, float))
    v = np.cross(a, b)
    return turn(v, math.degrees(math.atan2(np.linalg.norm(v), a @ b))) if np.linalg.norm(v) > 1e-9 else np.eye(3)


def warp(p):
    """The build: shoulders drawn in, a slimmer trunk and upper arms. From the modelling pose, to the modelling pose."""
    p = np.array(p, float)
    x, y, z = p.T.copy()
    s, a = np.sign(x), np.abs(x)
    high = np.maximum(ramp(1.12, 1.38, y), ramp(0.2, 0.27, a)) * ramp(1.66, 1.5, y)
    p[:, 0] = s * (a - 0.026 * ramp(0.05, 0.2, a) * high - 0.006 * ramp(0.05, 0.16, a) * ramp(0.95, 1.1, y) * (1 - high))
    p[:, 1] -= 0.008 * ramp(0.1, 0.2, a) * ramp(1.3, 1.42, y)  # and sloping a little
    return p


class Figure:
    def __init__(self, root, mix=None):
        self.old = Body(root)
        plain = self.old.v.copy()
        self.body = b = Body.__new__(Body)
        b.curl_fingers = lambda: None
        b.__init__(root)
        flat = b.v.copy()
        t = f"{root}/targets/macrodetails/"
        for name, w in (FACE if mix is None else mix).items():
            for line in open(f"{t}{name}.target"):
                q = line.split()
                if len(q) == 4 and q[0].isdigit():
                    b.v[int(q[0])] += w * np.array([float(k) for k in q[1:]])
        self.shift = (b.v - flat) * SIZE_M  # what the face targets changed, for hair, brows and eyes
        m = lambda v: (v - [0, FLOOR, 0]) * SIZE_M
        self.start = m(plain)  # the body everything was made for
        self.names = list(b.bones)
        at = {n: i for i, n in enumerate(self.names)}
        self.w = np.zeros((len(b.v), len(self.names)))
        for i, ws in b.raw.items():
            for n, k in ws.items():
                self.w[i, at[n]] = k
        loose = self.w.sum(1) == 0
        self.w[loose, at["root"]] = 1
        self.w /= self.w.sum(1, keepdims=True)
        self.bind = warp(m(b.v))
        head = {n: warp(m(b.v[b.joints[b.bones[n]["head"]]]).mean(0)[None])[0] for n in self.names}
        tail = {n: warp(m(b.v[b.joints[b.bones[n]["tail"]]]).mean(0)[None])[0] for n in self.names}
        self.pose(head, tail)
        self.v = self.apply(self.bind, self.w)
        # which of the full set of bones make up each of the game's
        self.kept = np.array([BONES.index(b.kept(n)) for n in self.names])
        used = np.unique([v for g, f in b.faces if g in ("body", "helper-tights") for v, _ in f])
        self.near = used, cKDTree(warp(self.start[used]))
        inv = {v: k for k, v in KEEP.items()}
        self.j = {n: self.place(inv[n], head[inv[n]]) for n in BONES}
        for s in SIDES:
            self.j["fingers" + s] = np.mean([self.place(f"finger{f}-1.{s}", head[f"finger{f}-1.{s}"]) for f in range(2, 6)], 0)
        for h, of in HALVES.items():
            self.j[h] = self.j[of]
        self.parent = {KEEP[k]: None if k == "root" else b.kept(b.bones[k]["parent"]) for k in KEEP}
        self.parent |= {"fingers" + s: "hand" + s for s in SIDES} | {h: self.parent[of] for h, of in HALVES.items()}
        self.fingers = {s: [i for i, n in enumerate(self.names) if n.startswith("finger") and n[6] in "2345" and n.endswith("." + s)] for s in SIDES}

    def pose(self, head, tail):
        """Rotations about each joint that bring the modelling pose to an easy stance."""
        R = {}
        for s, k in (("L", 1), ("R", -1)):
            down = lambda deg: turn([0, 0, -k], deg)
            a, b, c = head[f"upperarm01.{s}"], head[f"lowerarm01.{s}"], head[f"wrist.{s}"]
            R[f"clavicle.{s}"], R[f"shoulder01.{s}"] = down(2), down(6)
            sofar = R[f"clavicle.{s}"] @ R[f"shoulder01.{s}"]
            want = unit(np.array([k * 0.15, -1, -0.07]))
            upper = between(sofar @ (b - a), want)
            R[f"upperarm01.{s}"] = sofar.T @ upper @ sofar
            whole = upper @ sofar
            fore = between(whole @ (c - b), np.array([k * 0.03, -1, 0.3]))
            R[f"lowerarm01.{s}"] = whole.T @ fore @ whole
            whole = fore @ whole
            # turn the forearm so the palm faces the thigh, thumb ahead
            axis = unit(whole @ (c - b))
            across = unit(whole @ (head[f"finger5-1.{s}"] - head[f"finger2-1.{s}"]))
            across -= axis * (across @ axis)
            goal = np.array([-k * 0.35, 0, -1.0])
            goal -= axis * (goal @ axis)
            deg = math.degrees(math.atan2(np.cross(unit(across), unit(goal)) @ axis, unit(across) @ unit(goal)))
            self.twist = deg
            R[f"lowerarm02.{s}"] = whole.T @ turn(axis, deg * 0.5) @ whole
            whole = turn(axis, deg * 0.5) @ whole
            tw = turn(axis, deg * 0.5) @ whole
            hand = between(tw @ (head[f"finger3-1.{s}"] - c), axis + np.array([-k * 0.1, -0.12, -0.02]))
            R[f"wrist.{s}"] = whole.T @ hand @ tw
            whole = hand @ tw
            flat = unit(head[f"finger5-1.{s}"] - head[f"finger2-1.{s}"])
            ahead = unit(head[f"finger3-1.{s}"] - c)
            palm = np.cross(flat, ahead) * k  # which way the palm looks, in the modelling pose
            sign = 1 if np.cross(flat, ahead) @ palm > 0 else -1
            for f, (p, q, r) in {2: (14, 26, 14), 3: (20, 32, 18), 4: (26, 36, 20), 5: (30, 36, 20)}.items():
                for n, deg in ((1, p), (2, q), (3, r)):
                    R[f"finger{f}-{n}.{s}"] = turn(flat * sign, deg * self.curl)
            thumb = unit(head[f"finger1-3.{s}"] - head[f"finger1-1.{s}"])
            R[f"finger1-1.{s}"] = between(thumb, unit(thumb + 0.45 * ahead + 0.25 * palm * self.curl))
            R[f"finger1-2.{s}"] = turn(np.cross(thumb, unit(ahead + palm * self.curl)), 10)
            R[f"finger1-3.{s}"] = turn(np.cross(thumb, unit(ahead + palm * self.curl)), 16)
        self.m = {}
        bones = self.body.bones
        for n in self.names:
            self.chain(n, R, head, bones)
        self.head0, self.tail0 = head, tail

    curl = 1

    def chain(self, n, R, head, bones):
        if n in self.m:
            return self.m[n]
        up = bones[n]["parent"]
        P = self.chain(up, R, head, bones) if up else np.eye(4)
        L = np.eye(4)
        r = R.get(n, np.eye(3))
        L[:3, :3], L[:3, 3] = r, head[n] - r @ head[n]
        self.m[n] = P @ L
        return self.m[n]

    def place(self, bone, p):
        return (self.m[bone] @ np.append(p, 1))[:3]

    def matrices(self, w):
        M = np.array([self.m[n] for n in self.names])
        return np.einsum("ij,jkl->ikl", w, M)

    def apply(self, p, w):
        return np.einsum("ikl,il->ik", self.matrices(w), np.hstack([p, np.ones((len(p), 1))]))[:, :3]

    def spread(self, p, w):
        """Weights over the full set of bones for a point of clothing, from its weights over the game's bones and the body beside it."""
        used, tree = self.near
        d, i = tree.query(p, 6)
        k = np.exp(-((d - d[:, :1]) / 0.012) ** 2)
        k /= k.sum(1, keepdims=True)
        near = np.einsum("ij,ijk->ik", k, self.w[used[i]])
        out = np.zeros((len(p), len(self.names)))
        inv = {v: k for k, v in KEEP.items()}
        for b in range(len(BONES)):
            mine = np.flatnonzero(self.kept == b)
            part = near[:, mine]
            total = part.sum(1, keepdims=True)
            part = np.where(total > 1e-3, part / np.maximum(total, 1e-9), 0)
            out[:, mine] += part * w[:, b:b + 1]
            out[:, self.names.index(inv[BONES[b]])] += (w[:, b] * (total[:, 0] <= 1e-3))
        return out

    def dress(self, p, w, head_moves=False):
        """Bring points of clothing, made for the modelling pose, to how he stands."""
        q = warp(p)
        return self.apply(q, self.spread(q, w))


# ---------- the game's files ----------


def read_glb(path):
    """Meshes of a hero or outfit file: [{name, p, n, uv, c, w (over BONES), tri, mat, map, normal}] and the file's notes."""
    d = open(path, "rb").read()
    n = struct.unpack("<I", d[12:16])[0]
    doc, data = json.loads(d[20:20 + n]), d[28 + n:]
    kinds = {5120: np.int8, 5121: np.uint8, 5123: "<u2", 5125: "<u4", 5126: "<f4"}

    def read(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        k, t = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]], np.dtype(kinds[a["componentType"]])
        step = v.get("byteStride", k * t.itemsize)
        raw = np.frombuffer(data, np.uint8, step * (a["count"] - 1) + k * t.itemsize, v["byteOffset"] + a.get("byteOffset", 0))
        rows = np.lib.stride_tricks.as_strided(raw, (a["count"], k * t.itemsize), (step, 1))
        out = np.frombuffer(rows.tobytes(), t).reshape(-1, k)
        return out / np.iinfo(t).max if a.get("normalized") else out.copy()

    def picture(t):
        if t is None:
            return None
        im = doc["images"][doc["textures"][t["index"]]["source"]]
        v = doc["bufferViews"][im["bufferView"]]
        return data[v["byteOffset"]:v["byteOffset"] + v["byteLength"]], im["mimeType"]
    names = [doc["nodes"][k]["name"] for k in doc["skins"][0]["joints"]]
    out = []
    for prim in doc["meshes"][0]["primitives"]:
        m, at = doc["materials"][prim["material"]], prim["attributes"]
        p = read(at["POSITION"]).astype(float)
        w = np.zeros((len(p), len(BONES)))
        for ids, ws in zip(read(at["JOINTS_0"]).T, read(at["WEIGHTS_0"]).T):
            np.add.at(w, (np.arange(len(w)), np.array([BONES.index(names[int(k)]) for k in ids])), ws)
        pbr = m["pbrMetallicRoughness"]
        out.append({"name": m["name"], "p": p, "n": read(at["NORMAL"])[:, :3].astype(float), "uv": read(at["TEXCOORD_0"]).astype(float) if "TEXCOORD_0" in at else None, "c": read(at["COLOR_0"])[:, :3].astype(float) if "COLOR_0" in at else np.ones((len(p), 3)),
                    "w": w / np.maximum(w.sum(1, keepdims=True), 1e-9), "tri": read(prim["indices"]).reshape(-1, 3).astype(int), "map": picture(pbr.get("baseColorTexture")), "normal": picture(m.get("normalTexture")),
                    "mat": {k: v for k, v in m.items() if k in ("alphaMode", "alphaCutoff", "doubleSided")} | {"rough": pbr.get("roughnessFactor", 1), "metal": pbr.get("metallicFactor", 0)}})
    return out, doc["scenes"][0].get("extras", {})
