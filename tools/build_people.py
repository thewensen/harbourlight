"""Build assets/people.json: light passers-by (two levels of detail each) from MakeHuman's CC0 bodies and clothes.

Usage: python tools/build_people.py <makehuman_repo>/makehuman/data <makehuman_assets>/data assets/people.json
Needs numpy, Pillow, scipy and fast_simplification. Colours are chosen in the game, so each vertex only stores its part and shade.
"""
import base64
import json
import math
import sys

import fast_simplification
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

from build_hero import KEEP, Body, fit, from_faces

SKIN, TOP, BOTTOM, HAIR, SHOE, WHITE = range(6)
MALE = lambda weight: {"caucasian-male-young": 0.5, "asian-male-young": 0.5, "universal-male-young-averagemuscle-averageweight": 1 - weight, "universal-male-young-averagemuscle-maxweight": weight}
FEMALE = lambda weight: {"caucasian-female-young": 0.5, "asian-female-young": 0.5, "universal-female-young-averagemuscle-averageweight": 1 - weight, "universal-female-young-averagemuscle-minweight": weight,
                         "proportions/female-young-averagemuscle-averageweight-idealproportions": 0.5}
KINDS = [  # name, body, height, clothes, texture v above which cloth is the lower garment, hair, shoes, skin
    ("man", MALE(0.25), 1.77, "male_casualsuit04", 0.6, "short04", "shoes02", "young_asian_male/young_lightskinned_male_diffuse3.png"),
    ("suit", MALE(0.1), 1.8, "male_elegantsuit01", 0.53, "short02", None, "young_asian_male/young_lightskinned_male_diffuse3.png"),
    ("woman", FEMALE(0.3), 1.66, "female_casualsuit01", 0.57, "ponytail01", "shoes04", "young_asian_female/young_lightskinned_female_diffuse3.png"),
    ("office", FEMALE(0.5), 1.68, "female_elegantsuit01", None, "bob01", "shoes03", "young_asian_female/young_lightskinned_female_diffuse3.png"),
]


def shades(mesh, path):
    im = Image.open(path).convert("RGBA")
    im = np.asarray(im.resize((512, 512), Image.LANCZOS)).astype(float) / 255
    uv = np.array(mesh.uv) % 1
    px = im[np.minimum((uv[:, 1] * 512).astype(int), 511), np.minimum((uv[:, 0] * 512).astype(int), 511)]
    return px[:, :3] @ [0.3, 0.5, 0.2], px[:, 3]


def main(mh, assets, out):
    kinds = []
    for name, mix, height, suit, split, hair_name, shoe_name, skin in KINDS:
        body = Body(mh, mix)
        cloth = f"{assets}/clothes/{suit}"
        parts = []
        if split:
            top, hidden = fit(body, cloth, suit, lambda uv: uv[1] >= split)
            low, _ = fit(body, cloth, suit, lambda uv: uv[1] < split)
            parts += [(top, TOP, f"{cloth}/{suit}_diffuse.png", 1500), (low, BOTTOM, f"{cloth}/{suit}_diffuse.png", 900)]
        else:  # skirt and blouse: the skirt sits in the upper middle of the texture
            skirt = lambda uv: 0.45 < uv[1] < 0.84 and uv[0] < 0.79
            top, hidden = fit(body, cloth, suit, lambda uv: not skirt(uv))
            low, _ = fit(body, cloth, suit, skirt)
            parts += [(top, TOP, f"{cloth}/{suit}_diffuse.png", 1500), (low, BOTTOM, f"{cloth}/{suit}_diffuse.png", 500)]
        hair, _ = fit(body, f"{assets}/hair/{hair_name}", hair_name)
        parts.append((hair, HAIR, f"{assets}/hair/{hair_name}/{hair_name}_diffuse.png", 800))
        if shoe_name:
            shoes, gone = fit(body, f"{assets}/clothes/{shoe_name}", shoe_name)
            hidden = hidden | gone
            parts.append((shoes, SHOE, f"{assets}/clothes/{shoe_name}/{shoe_name}_diffuse.png", 300))
        bare = from_faces([f for g, f in body.faces if g == "body" and not all(v in hidden for v, _ in f)], body.v, body.vt, body.weights)
        parts.append((bare, SKIN, f"{assets}/skins/{skin}", 1900))

        pts = np.concatenate([np.array(p[0].p) for p in parts])
        floor, size = pts[:, 1].min(), height / np.ptp(pts[:, 1])
        joint = {KEEP[b]: (body.head(b) - [0, floor, 0]) * size for b in KEEP}
        hang = {}
        for s in "LR":  # bring the arms down to the sides
            d = joint["forearm" + s] - joint["arm" + s]
            hang[s] = (math.atan2(abs(d[0]), -d[1]) - 0.13) * (-1 if s == "L" else 1)
        kind = {"name": name, "joints": [round(float(v), 4) for v in (*joint["thighL"][1:], *joint["shinL"][1:], *joint["armL"][1:], *joint["forearmL"][1:])], "lods": []}

        dense = []
        for mesh, part, path, target in parts:
            p = (np.array(mesh.p) - [0, floor, 0]) * size
            w = np.zeros((len(p), 4))
            for i, ws in enumerate(mesh.w):
                total = sum(ws.values()) or 1
                for b, k in ws.items():
                    for j, starts in enumerate((("thigh", "shin", "foot", "toe"), ("shin", "foot", "toe"), ("arm", "forearm", "hand"), ("forearm", "hand"))):
                        if b.startswith(starts):
                            w[i, j] += k / total
            for s in "LR":
                side = (p[:, 0] > 0) == (s == "L")
                q, a = p - joint["arm" + s], hang[s]
                turned = np.stack([q[:, 0] * math.cos(a) - q[:, 1] * math.sin(a), q[:, 0] * math.sin(a) + q[:, 1] * math.cos(a), q[:, 2]], 1) + joint["arm" + s]
                p = np.where(side[:, None], p + (turned - p) * w[:, 2:3], p)
            if name == "office" and part == BOTTOM:
                w[:, :2] *= 0.45  # a skirt moves less than the legs in it
            shade, alpha = shades(mesh, path)
            tri = np.array(mesh.tri)
            if part == HAIR:
                tri = tri[alpha[tri].mean(axis=1) > 0.45]
            shade = np.clip(shade / max(np.median(shade), 0.02) * 0.62, 0, 1)
            flag = np.full(len(p), part)
            if part == TOP and name == "suit":
                bright = shades(mesh, path)[0] > 0.45
                flag[bright], shade[bright] = WHITE, 0.9
            dense.append((p, tri, w, shade, flag, target))

        for share in (1, 0.2):
            P, N, W, F, T = [], [], [], [], []
            for p, tri, w, shade, flag, target in dense:
                weld, ids = np.unique(np.round(p, 5), axis=0, return_inverse=True)
                t = ids.reshape(-1)[tri]
                t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
                want = int(target * share)
                v, f = fast_simplification.simplify(weld.astype(np.float32), t.astype(np.int32), 1 - want / len(t), agg=3) if len(t) > want else (weld, t)
                near = cKDTree(p).query(v)[1]
                n = np.zeros_like(v, dtype=float)
                face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
                for k in range(3):
                    np.add.at(n, f[:, k], face)
                n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
                T.append(f + sum(map(len, P)))
                P.append(v); N.append(n); W.append(w[near]); F.append(np.stack([flag[near], shade[near] * 255], 1))
            pack = lambda a, t: base64.b64encode(np.ascontiguousarray(np.round(a)).astype(t).tobytes()).decode()
            kind["lods"].append({"p": pack(np.concatenate(P) * 1000, "<i2"), "n": pack(np.concatenate(N) * 127, "i1"), "w": pack(np.concatenate(W) * 255, "u1"), "f": pack(np.concatenate(F), "u1"), "i": pack(np.concatenate(T), "<u2")})
            print(name, "vertices", sum(map(len, P)), "triangles", sum(map(len, T)))
        kinds.append(kind)
    json.dump(kinds, open(out, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:4])
