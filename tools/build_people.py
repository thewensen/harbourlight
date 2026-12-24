"""Build assets/people.json and assets/people.webp: passers-by (two levels of detail each) from MakeHuman's CC0 bodies, clothes, hair and skins.

Usage: python tools/build_people.py <makehuman_repo>/makehuman/data <makehuman_assets>/data assets/people.json assets/people.webp
Needs numpy, Pillow, scipy and fast_simplification.
Cloth, skin and hair are stored grey, with 0.5 as the middle, because their colours are chosen in the game. The picture's alpha says how much of that colour to take, and cuts out the hair.
"""
import base64
import json
import math
import sys

import fast_simplification
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from build_hero import KEEP, Body, fit, from_faces

SKIN, TOP, BOTTOM, HAIR, SHOE, EYE = range(6)
MALE = lambda weight, *races: {**{f"{r}-male-young": 1 / len(races) for r in races}, "universal-male-young-averagemuscle-averageweight": 1 - weight, "universal-male-young-averagemuscle-maxweight": weight}
FEMALE = lambda weight, *races: {**{f"{r}-female-young": 1 / len(races) for r in races}, "universal-female-young-averagemuscle-averageweight": 1 - weight, "universal-female-young-averagemuscle-minweight": weight,
                                 "proportions/female-young-averagemuscle-averageweight-idealproportions": 0.5}
MAN, WOMAN = "young_caucasian_male/young_lightskinned_male_diffuse", "young_caucasian_female/young_lightskinned_female_diffuse"


def jeans_under_shirt(u, v):
    """The two trouser legs in male_casualsuit03's picture, which the sleeves and collar nearly touch."""
    return not (v > 0.588 - 0.11 * max(u - 0.54, 0) or (u > 0.79 and v > 0.2) or (u < 0.125 and v > 0.265) or (u < 0.145 and v > 0.4) or (0.43 < u < 0.476 and v > 0.29))


KINDS = [  # name, body, height, clothes, which cloth is the lower garment (None: all one colour), whether the top keeps its pattern, hair, shoes, skin
    ("man", MALE(0.25, "caucasian", "asian"), 1.77, "male_casualsuit06", lambda u, v: v > 0.5, False, "short04", "shoes02", "young_asian_male/young_lightskinned_male_diffuse3"),
    ("suit", MALE(0.1, "caucasian"), 1.8, "male_elegantsuit01", None, True, "short02", "shoes04", MAN),
    ("woman", FEMALE(0.3, "caucasian", "asian"), 1.66, "female_casualsuit01", lambda u, v: v > 0.47 and u < 0.73, False, "ponytail01", "shoes04", "young_asian_female/young_lightskinned_female_diffuse3"),
    ("office", FEMALE(0.5, "asian"), 1.68, "female_elegantsuit01", lambda u, v: v < 0.55 and u < 0.78, True, "bob01", "shoes03", "young_asian_female/young_lightskinned_female_diffuse3"),
    ("shirt", MALE(0.35, "african"), 1.82, "male_casualsuit03", jeans_under_shirt, True, "short02", "shoes01", "young_african_male/young_darkskinned_male_diffuse"),
    ("relaxed", FEMALE(0.1, "caucasian"), 1.71, "female_casualsuit02", lambda u, v: v > 0.36 and u < 0.71, False, "braid01", "shoes05", WOMAN),
]
CELL = 512
FACE = (0.62, 0.12, 0.99, 0.72)  # the head's part of the skin picture: left, top, right, bottom
EYES = (0, 0, 1, 1)
BROWS = ("eyebrow001", "eyebrow004", "eyebrow010", "eyebrow012", "eyebrow008", "eyebrow011")
SLOTS = {"cloth": (0, 0, 336, 336), "face": (336, 0, 512, 336), "hair": (0, 336, 176, 512), "skin": (176, 336, 352, 512), "shoe": (352, 336, 448, 432), "eye": (352, 432, 432, 512)}


def grey(im):
    return np.asarray(im)[..., :3].astype(np.float32) @ np.float32([0.3, 0.5, 0.2]) / 255


def linear(a):
    return np.power(np.clip(a, 0, 1), 2.2)


def spread(rgba, uv, tri, window):
    """Fill everything the mesh doesn't use with the nearest used colour, so nothing bleeds in at the edges."""
    h, w = rgba.shape[:2]
    mask = Image.new("L", (w, h))
    draw = ImageDraw.Draw(mask)
    p = (uv - [window[0], window[1]]) / [window[2] - window[0], window[3] - window[1]] * [w, h]
    for t in tri:
        draw.polygon([tuple(p[i]) for i in t], fill=255)
    m = np.asarray(mask) > 0
    if not m.any():
        return rgba
    at = distance_transform_edt(~m, return_indices=True)[1]
    return rgba[at[0], at[1]]


def islands(uv, tri):
    n = len(uv)
    e = np.vstack([tri[:, [0, 1]], tri[:, [1, 2]]])
    return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]


def simpler(p, uv, w, tri, target):
    """Fewer triangles, keeping the picture in place: each corner looks up its spot on the original surface, within one piece of the pattern."""
    weld, ids = np.unique(np.round(p, 5), axis=0, return_inverse=True)
    ids = ids.reshape(-1)
    t = ids[tri]
    good = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    t, src = t[good], tri[good]
    v, f = fast_simplification.simplify(weld.astype(np.float32), t.astype(np.int32), 1 - target / len(t), agg=3) if len(t) > target else (weld, t)
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v, dtype=float)
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    piece = islands(uv, src)
    mid = p[src].mean(1)
    out_side = np.cross(p[src[:, 1]] - p[src[:, 0]], p[src[:, 2]] - p[src[:, 0]])
    out_side /= np.maximum(np.linalg.norm(out_side, axis=1, keepdims=True), 1e-12)
    dist, near = cKDTree(mid).query(v[f].mean(1), k=min(6, len(mid)))
    fn = face / np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    facing = np.einsum("ijk,ik->ij", out_side[near], fn)
    best = near[np.arange(len(f)), np.argmin(dist + 0.05 * (1 - facing), axis=1)]
    home = piece[src[best][:, 0]]
    P, N, U, W, F, seen = [], [], [], [], [], {}
    for k in np.unique(home):
        own = src[piece[src[:, 0]] == k]
        tree, a, b, c = cKDTree(p[own].mean(1)), p[own[:, 0]], p[own[:, 1]], p[own[:, 2]]
        for q in np.nonzero(home == k)[0]:
            tri3 = []
            for i in f[q]:
                if (i, k) not in seen:
                    cand = np.atleast_1d(tree.query(v[i], k=min(8, len(own)))[1])
                    e0, e1, d = b[cand] - a[cand], c[cand] - a[cand], v[i] - a[cand]
                    d00, d01, d11, d20, d21 = (np.einsum("ij,ij->i", x, y) for x, y in ((e0, e0), (e0, e1), (e1, e1), (d, e0), (d, e1)))
                    den = np.maximum(d00 * d11 - d01 * d01, 1e-14)
                    bary = np.stack([1 - (d11 * d20 - d01 * d21 + d00 * d21 - d01 * d20) / den, (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den], 1)
                    inside = np.clip(bary, 0, 1)
                    inside /= np.maximum(inside.sum(1, keepdims=True), 1e-9)
                    at = np.einsum("ij,ijk->ik", inside, p[own[cand]])
                    g = np.argmin(np.linalg.norm(at - v[i], axis=1))
                    seen[i, k] = len(P)
                    P.append(v[i]); N.append(n[i]); U.append(inside[g] @ uv[own[cand[g]]]); W.append(inside[g] @ w[own[cand[g]]])
                tri3.append(seen[i, k])
            F.append(tri3)
    return np.array(P), np.array(N), np.array(U), np.array(W), np.array(F)


def cloth_picture(folder, suit, lower, pattern, size):
    a = np.asarray(Image.open(f"{folder}/{suit}_diffuse.png").convert("RGB").resize((size, size), Image.LANCZOS))
    lum = linear(grey(a))
    v, u = np.mgrid[0:size, 0:size] / size
    low = np.vectorize(lower)(u, v) if lower else np.zeros((size, size), bool)
    fold = np.zeros((size, size), np.float32)
    try:
        n = np.asarray(Image.open(f"{folder}/{suit}_normal.png").convert("RGB").resize((size, size), Image.LANCZOS)).astype(np.float32) / 127.5 - 1
        fold = n[..., 1] * 0.75 + n[..., 0] * 0.35  # light from above and a little to one side, painted in
    except FileNotFoundError:
        pass
    out = np.zeros_like(lum)
    for part in (low, ~low):
        if part.any():
            keep = pattern or part is low
            used = lum[part & (lum > 0.004)]
            middle = np.median(used) if len(used) else 0.1
            out[part] = np.clip(np.maximum(lum / max(middle, 0.004), 0) ** 0.65, 0.4, 1.6)[part] if keep else 1
    rng = np.random.default_rng(3)
    weave = gaussian_filter(rng.normal(size=(size, size)), 0.8)
    out = out * np.clip(1 + fold * 1.3, 0.35, 1.7) * (1 + 0.05 * weave / weave.std())
    take = np.ones_like(out)
    white = (lum > 0.3) & (suit == "male_elegantsuit01")
    out[white], take[white] = 0.62, 0
    return np.dstack([out * 0.5] * 3), take


def skin_picture(im, window, size, middle):
    """Skin keeps its own reds and shadows, measured against the middle of the cheeks."""
    w, h = im.size
    a = linear(np.asarray(im.crop([int(window[0] * w), int(window[1] * h), int(window[2] * w), int(window[3] * h)]).resize(size, Image.LANCZOS)).astype(np.float32) / 255)
    r = (a / middle) ** 0.8
    return np.clip(r * 0.5, 0, 1), np.ones(r.shape[:2], np.float32)


def draw_brows(rgb, body, folder, name, bare):
    """Paint the eyebrows into the face, by finding where each point of MakeHuman's eyebrow strips touches the skin."""
    mesh, _ = fit(body, f"{folder}/{name}", name)
    p, uv, tri = np.array(mesh.p), np.array(mesh.uv) % 1.0, np.array(mesh.tri)
    skin_p, skin_uv, skin_tri = np.array(bare.p), np.array(bare.uv) % 1.0, np.array(bare.tri)
    skin_tri = skin_tri[skin_uv[skin_tri][:, :, 0].min(1) > FACE[0]]
    alpha = np.asarray(Image.open(f"{folder}/{name}/{name}.png").convert("RGBA"))[..., 3] / 255
    n = 48
    a, b = (g.ravel() for g in np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n))
    s = np.stack([a, b, 1 - a - b], 1)[a + b < 1]
    at, t = (np.einsum("sk,tkd->tsd", s, v[tri]).reshape(-1, v.shape[1]) for v in (p, uv))
    ink = alpha[np.minimum((t[:, 1] * alpha.shape[0]).astype(int), alpha.shape[0] - 1), np.minimum((t[:, 0] * alpha.shape[1]).astype(int), alpha.shape[1] - 1)]
    corner = skin_p[skin_tri]
    near = cKDTree(corner.mean(1)).query(at, k=12)[1]
    c0, e0, e1 = corner[near, 0], corner[near, 1] - corner[near, 0], corner[near, 2] - corner[near, 0]
    d = at[:, None] - c0
    d00, d01, d11, d20, d21 = (np.einsum("ijk,ijk->ij", x, y) for x, y in ((e0, e0), (e0, e1), (e1, e1), (d, e0), (d, e1)))
    den = np.maximum(d00 * d11 - d01 * d01, 1e-14)
    k1, k2 = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
    k = np.clip(np.stack([1 - k1 - k2, k1, k2], 2), 0, 1)
    k /= k.sum(2, keepdims=True)
    best = np.argmin(np.linalg.norm(np.einsum("ijk,ijkl->ijl", k, corner[near]) - at[:, None], axis=2), axis=1)
    row = np.arange(len(at))
    spot = np.einsum("ij,ijk->ik", k[row, best], skin_uv[skin_tri[near[row, best]]])
    h, w = rgb.shape[:2]
    x, y = ((spot[:, i] - FACE[i]) / (FACE[i + 2] - FACE[i]) * (w, h)[i] for i in (0, 1))
    ok = (x >= 0) & (x < w) & (y >= 0) & (y < h)
    x, y, ink = x[ok].astype(int), y[ok].astype(int), ink[ok]
    total, count = np.zeros((h, w)), np.zeros((h, w))
    np.add.at(total, (y, x), ink)
    np.add.at(count, (y, x), 1)
    cover = np.clip(gaussian_filter(total, 0.5) / np.maximum(gaussian_filter(count, 0.5), 0.3) * 1.25, 0, 0.85)[..., None]
    return rgb * (1 - cover) + np.array([0.07, 0.05, 0.04]) * cover


def main(mh, assets, out, picture):
    kinds, sheet = [], np.zeros((CELL * 2, CELL * 3, 4), np.float32)
    for number, (name, mix, height, suit, lower, pattern, hair_name, shoe_name, skin) in enumerate(KINDS):
        body, cloth, slot = Body(mh, mix), f"{assets}/clothes/{suit}", {}
        dressed, hidden = fit(body, cloth, suit)
        hair, _ = fit(body, f"{assets}/hair/{hair_name}", hair_name)
        eyes, _ = fit(body, f"{assets}/eyes/low-poly", "low-poly")
        parts = [(dressed, "cloth", TOP, 2300), (hair, "hair", HAIR, 750), (eyes, "eye", EYE, 90)]
        if shoe_name:
            shoes, gone = fit(body, f"{assets}/clothes/{shoe_name}", shoe_name)
            hidden = hidden | gone
            parts.append((shoes, "shoe", SHOE, 320))
        bare = from_faces([f for g, f in body.faces if g == "body" and not all(v in hidden for v, _ in f)], body.v, body.vt, body.weights)
        parts.append((bare, "skin", SKIN, 0))

        pts = np.concatenate([np.array(p[0].p) for p in parts])
        floor, size = pts[:, 1].min(), height / np.ptp(pts[:, 1])
        joint = {KEEP[b]: (body.head(b) - [0, floor, 0]) * size for b in KEEP}
        hang = {}
        for s in "LR":  # bring the arms down to the sides
            d = joint["forearm" + s] - joint["arm" + s]
            hang[s] = (math.atan2(abs(d[0]), -d[1]) - 0.09) * (-1 if s == "L" else 1)
        kind = {"name": name, "joints": [round(float(v), 4) for v in (*joint["thighL"][1:], *joint["shinL"][1:], *joint["armL"][1:], *joint["forearmL"][1:])], "lods": []}

        im = Image.open(f"{assets}/skins/{skin}.png").convert("RGB")
        small = linear(np.asarray(im.resize((256, 256), Image.LANCZOS)).astype(np.float32) / 255)
        middle = np.median(small[60:110, 60:150].reshape(-1, 3), 0)  # the chest, which has no shadows

        ready = []
        for mesh, where, part, target in parts:
            p, uv, tri = (np.array(mesh.p) - [0, floor, 0]) * size, np.array(mesh.uv) % 1.0, np.array(mesh.tri)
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
            if where == "hair":
                alpha = np.asarray(Image.open(f"{assets}/hair/{hair_name}/{hair_name}_diffuse.png").convert("RGBA").resize((512, 512)))[..., 3] / 255
                a = alpha[np.minimum((uv[:, 1] * 512).astype(int), 511), np.minimum((uv[:, 0] * 512).astype(int), 511)]
                tri = tri[a[tri].max(axis=1) > 0.3]
            mids = uv[tri].mean(1)
            if where == "cloth":
                low = np.array([bool(lower and lower(*m)) for m in mids])
                if name == "office":
                    legs = np.zeros(len(p), bool)
                    legs[tri[low]] = True
                    w[legs, :2] *= 0.45  # a skirt moves less than the legs in it
                ready.append((p, uv, w, tri[~low], "cloth", TOP, 1350 if low.any() else target))
                if low.any():
                    ready.append((p, uv, w, tri[low], "cloth", BOTTOM, 850))
            elif where == "skin":
                head = (mids[:, 0] > FACE[0]) & (mids[:, 1] > FACE[1]) & (mids[:, 1] < FACE[3]) & (uv[tri].min(1)[:, 0] > FACE[0])
                ready.append((p, uv, w, tri, "skin", SKIN, 2200))  # in one go, or gaps open where the head meets the neck
                heads = tri[head]
            else:
                ready.append((p, uv, w, tri, where, part, target))

        # the pictures
        ox, oy = number % 3 * CELL, number // 3 * CELL
        for where, (x0, y0, x1, y1) in SLOTS.items():
            use = [(uv, heads if where == "face" else tri) for _, uv, _, tri, wh, _, _ in ready if wh == ("skin" if where == "face" else where)]
            if not use:
                continue
            window, shape = {"face": FACE, "eye": EYES}.get(where, (0, 0, 1, 1)), (x1 - x0, y1 - y0)
            if where == "cloth":
                rgb, take = cloth_picture(cloth, suit, lower, pattern, shape[0])
            elif where in ("face", "skin"):
                rgb, take = skin_picture(im, window, shape, middle)
                if where == "face":
                    rgb = draw_brows(rgb, body, f"{assets}/eyebrows", BROWS[number], bare)
            elif where == "eye":
                e = Image.open(f"{assets}/eyes/materials/{['brown', 'blue', 'brownlight', 'brown', 'brown', 'green'][number]}_eye.png").convert("RGB")
                rgb = linear(np.asarray(e.crop([int(v * e.width) for v in window]).resize(shape, Image.LANCZOS)).astype(np.float32) / 255) * 0.75
                take = np.zeros(shape[::-1], np.float32)
            elif where == "shoe":
                rgb = linear(np.asarray(Image.open(f"{assets}/clothes/{shoe_name}/{shoe_name}_diffuse.png").convert("RGB").resize(shape, Image.LANCZOS)).astype(np.float32) / 255) * 0.9 + 0.01
                rgb = rgb * 0.55 + rgb.mean(axis=2, keepdims=True) * 0.45
                take = np.zeros(shape[::-1], np.float32)
            else:
                h = np.asarray(Image.open(f"{assets}/hair/{hair_name}/{hair_name}_diffuse.png").convert("RGBA").resize(shape, Image.LANCZOS))
                lum, a = linear(grey(h)), h[..., 3].astype(np.float32) / 255
                lum = np.clip(lum / max(np.median(lum[a > 0.6]), 0.003), 0.3, 2.2) ** 0.55
                sheet[oy + y0:oy + y1, ox + x0:ox + x1] = np.dstack([lum * 0.5] * 3 + [np.minimum(a * 1.3, 1)])
                continue
            rgba = np.dstack([rgb, 0.5 + 0.5 * take])
            sheet[oy + y0:oy + y1, ox + x0:ox + x1] = spread(rgba, np.concatenate([u for u, _ in use]), np.concatenate([t + (0 if k == 0 else len(use[0][0]) * k) for k, (_, t) in enumerate(use)]), window)

        for share in (1, 0.22):
            P, N, W, U, F, T, base = [], [], [], [], [], [], 0
            for p, uv, w, tri, where, part, target in ready:
                v, n, u, wt, f = simpler(p, uv, w, tri, max(int(target * share), 8))
                place = lambda q, slot, win: np.clip((q - win[:2]) / np.subtract(win[2:], win[:2]), 0.01, 0.99) * np.subtract(slot[2:], slot[:2]) + slot[:2] + [ox, oy]
                spot = place(u, SLOTS[where], (0, 0, 1, 1))
                if where == "skin":  # the head has its own, larger picture, so corners on its edge are needed twice
                    q = u[f]
                    head = (q[..., 0].min(1) > FACE[0]) & (q[..., 1].min(1) > FACE[1]) & (q[..., 1].max(1) < FACE[3])
                    own, again = np.unique(f[head], return_inverse=True)
                    f[head] = again.reshape(-1, 3) + len(v)
                    spot = np.concatenate([spot, place(u[own], SLOTS["face"], FACE)])
                    v, n, wt = (np.concatenate([a, a[own]]) for a in (v, n, wt))
                    kept, f = np.unique(f, return_inverse=True)
                    f, v, n, wt, spot = f.reshape(-1, 3), v[kept], n[kept], wt[kept], spot[kept]
                u = spot
                T.append(f + base)
                base += len(v)
                P.append(v); N.append(n); W.append(wt); U.append(u / [CELL * 3, CELL * 2]); F.append(np.full(len(v), part))
            pack = lambda a, t: base64.b64encode(np.ascontiguousarray(np.round(a)).astype(t).tobytes()).decode()
            kind["lods"].append({"p": pack(np.concatenate(P) * 1000, "<i2"), "n": pack(np.concatenate(N) * 127, "i1"), "w": pack(np.clip(np.concatenate(W), 0, 1) * 255, "u1"), "u": pack(np.concatenate(U) * 65535, "<u2"), "f": pack(np.concatenate(F), "u1"), "i": pack(np.concatenate(T), "<u2")})
            print(name, "vertices", base, "triangles", sum(map(len, T)))
        kinds.append(kind)
    json.dump(kinds, open(out, "w"), separators=(",", ":"))
    sheet[..., :3] = np.power(np.clip(sheet[..., :3], 0, 1), 1 / 2.2)
    Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)).save(picture, quality=88, exact=True, method=6)


if __name__ == "__main__":
    main(*sys.argv[1:5])
