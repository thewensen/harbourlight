"""Build assets/hero/hero.glb and assets/outfits/*.glb: Eddie as he stands, with his clothes hung on him.

The clothes are cut and painted by build_outfits.py for a stiff modelling pose. Here they are laid over a standing body (figure.py),
fall and crease as real cloth (drape.py), and are shaded where little light gets in.

Usage: python tools/build_outfits.py <makehuman>/makehuman/data <flat folder> [id ...]
       python tools/build_figure.py <makehuman>/makehuman/data <flat folder> assets [id ...]      ("grey" is the hero himself)
Needs: numpy pillow scipy numba bpy meshoptimizer. Run tools/stamp.py afterwards, tools/outfits.cjs for the pictures in the workbench and tools/title.cjs for the start screen.
"""
import ctypes
import json
import struct
import sys
import time
from pathlib import Path

import meshoptimizer
import numpy as np
from scipy.spatial import cKDTree

from build_outfits import BONES, ramp, unit, vertex_normals
from drape import clear, closer, finer, rims, simulate, smoother, unfold, weld
from face import darker, hair, skin_picture, wider
from figure import HALVES, SIDES, Figure, read_glb

ALL = BONES + ["fingers" + s for s in SIDES] + list(HALVES)
AT = {b: i for i, b in enumerate(ALL)}
# How each piece of cloth is cut and hung, inner pieces first. fit: how much of its room round the body is left. long: spare length. wide: spare width in metres.
# bend: how easily it folds. band: how deep the stiff edge is. pin: which edges are sewn down. over: worn over a shirt that must not come through.
SOFT = dict(fit=0.3, long=0.045, wide=0.0, bend=1.2e-6, band=0.035, pin=("neck", "cuff", "hem"))
LEGS = dict(fit=0.7, long=0.035, wide=0.002, bend=1e-6, band=0.02, pin=("waist", "ankle"))
HANG = {
    "grey": [LEGS | dict(fit=0.75, long=0.03, bend=7e-7), SOFT | dict(fit=0.45, long=0.05, bend=1.6e-6, band=0.045)],
    "paddys": [LEGS | dict(fit=0.9, long=0.05, wide=0.004, bend=1.6e-6), SOFT | dict(fit=0.4, long=0.06, bend=2e-6)],
    "bondi": [LEGS | dict(fit=0.7), SOFT | dict(fit=0.6, long=0.01, pin=("neck", "hem")), SOFT | dict(fit=0.7, long=0.02, wide=0.003, bend=8e-7, band=0.012, pin=("neck", "front"))],
    "racer": [LEGS | dict(fit=0.6, long=0.02), SOFT | dict(fit=0.5, long=0.03, bend=2e-6, band=0.02, pin=("neck", "hem"))],
    "buster": [SOFT | dict(fit=0.45, long=0.035, wide=0.0, bend=4e-7, pin=("neck", "cuff"))],
    "blacktie": [LEGS | dict(fit=0.6, long=0.03, bend=6e-7), None, SOFT | dict(fit=0.55, long=0.02, bend=3e-7, pin=("neck", "cuff", "front", "hem"))],
    "rigger": [SOFT | dict(fit=0.6, long=0.03, pin=("neck", "cuff", "hem")), LEGS | dict(fit=0.75, long=0.035, bend=6e-7, pin=("top",), over=True)],
    "jumper": [SOFT | dict(fit=0.6, long=0.045, bend=5e-7, band=0.04)],
    "rivets": [SOFT | dict(fit=0.6, long=0.025, bend=3e-7, pin=("neck", "cuff", "front"))],
}


def follow(q, before, after, reach=0.045):
    """Move things sewn onto cloth along with it, each keeping its own shape."""
    d, i = cKDTree(before).query(q, 24)
    w = np.exp(-(((d - d[:, :1]) / 0.014) ** 2))
    w /= w.sum(1, keepdims=True)
    a, b = before[i], after[i]
    ca, cb = np.einsum("ij,ijk->ik", w, a), np.einsum("ij,ijk->ik", w, b)
    h = np.einsum("ij,ijk,ijl->ikl", w, a - ca[:, None], b - cb[:, None]) + np.eye(3) * 1e-6
    u, _, vt = np.linalg.svd(h)
    s = np.sign(np.linalg.det(np.einsum("ikl,ilm->ikm", u, vt)))
    vt[:, 2] *= s[:, None]
    r = np.einsum("ikl,ilm->ikm", u, vt).transpose(0, 2, 1)
    to = np.einsum("ikl,il->ik", r, q - ca) + cb
    k = ramp(reach * 1.6, reach, d[:, 0])[:, None]
    return q + (to - q) * k


def turned_in(p, tri):
    """Which points belong to the two rows that hem() adds at a cut edge: they were added last, so they are the ones an edge away from the open side."""
    e = np.sort(np.stack([tri, np.roll(tri, -1, 1)], -1).reshape(-1, 2), 1)
    last = np.zeros(len(p), bool)
    last[rims(tri)] = True
    near = np.zeros(len(p), bool)
    near[e[last[e].any(1)]] = True
    return last | near


def edges_held(p, w, tri, band, pin):
    """0 to 1: how firmly each point of a piece is sewn down."""
    arm = w[:, [BONES.index(b + s) for b in ("arm", "forearm", "hand") for s in SIDES]].sum(1)
    e = np.unique(rims(tri))
    kind = np.where(arm[e] > 0.5, "cuff", np.where(p[e, 1] > 1.37, "neck", np.where(p[e, 1] < 0.7, "ankle", "hem")))
    if "waist" in pin:
        kind[p[e, 1] > 0.9] = "waist"
    if "top" in pin:
        kind[p[e, 1] > 0.9] = "top"
    front = (np.abs(p[e, 0]) < 0.13) & (p[e, 2] > 0.05) & (arm[e] < 0.3) & (p[e, 1] > p[:, 1].min() + 0.04) & (kind != "ankle")
    if "front" in pin:
        kind[front] = "front"
    hold = np.zeros(len(p))
    for k in pin:
        r = p[e[kind == k]]
        if len(r):
            d = cKDTree(r).query(p)[0]
            deep = {"neck": 0.012, "front": 0.012, "ankle": 0.02, "top": 0.05}.get(k, band)
            hold = np.maximum(hold, np.clip(1 - (d - deep) / 0.012, 0, 1) * {"front": 0.6, "ankle": 0.5}.get(k, 1))
    return hold


def groups(p, w):
    """Sleeves, trunk and legs, which rest against each other but never pass through."""
    part = lambda *n: w[:, [BONES.index(b + s) for b in n for s in SIDES]].sum(1)
    side = np.where(p[:, 0] > 0, 1, 2)
    return np.where(part("arm", "forearm", "hand") > 0.55, side, np.where((part("thigh", "shin", "foot") > 0.85) & (p[:, 1] < 0.8), side + 2, 0))


def hang(name, meshes, fig, solids):
    """Simulate the pieces of cloth of one outfit and take everything sewn onto them along. Adds 'q', where each point ends up."""
    cloth = [m for m in meshes if m["name"].startswith("cloth")]
    before, after, jeans = [], [], solids[2:]
    for m, cut in zip(cloth, HANG[name]):
        p, tri, ids = weld(m["q"], m["tri"])
        w = np.zeros((len(p), m["w"].shape[1]))
        w[ids] = m["w"]
        every, whole = p, tri
        inner = np.zeros(len(p), bool)  # the two rows turned in at each edge are put back afterwards
        inner[rims(tri)] = True
        inner[tri[inner[tri].any(1)]] = True
        outer = np.flatnonzero(~(inner & turned_in(p, tri)))
        renumber = np.full(len(p), -1)
        renumber[outer] = np.arange(len(outer))
        tri = renumber[tri[np.isin(tri, outer).all(1)]]
        p, w = p[outer], w[outer]
        start = p
        o = smoother(len(p), tri)
        for _ in range(12):
            p = o(o(p, 0.6), -0.62)
        if cut:
            e = np.unique(rims(tri))
            p = closer(p, tri, solids[0], cut["fit"])
            faces = vertex_normals(p, tri)
            hold = edges_held(p, w, tri, cut["band"], cut["pin"])
            shape = p * [1, 1 + cut["long"], 1] + vertex_normals(p, tri) * cut["wide"]
            p = simulate(p, tri, hold, solids, shape, bend=cut["bend"], apart=groups(p, w), thick=0.004)
            for _ in range(2):
                p = o(o(p, 0.5), -0.52)
            p = unfold(p, tri, faces, hold)
            for s in solids[2:] if cut.get("over") else jeans:
                p = clear(p, tri, s)
        put_back = np.setdiff1d(np.arange(len(every)), outer)
        whole_p = every.copy()
        whole_p[outer] = p
        if len(put_back):
            whole_p[put_back] = follow(every[put_back], start, p, 0.06)
        m["q"], m["ids"] = whole_p[ids], ids
        before.append(start); after.append(p)
        solids = solids + [finer(p, tri)]
    if before:
        a, b = np.vstack(before), np.vstack(after)
        for m in meshes:
            if m in cloth or m["name"] in ("skin", "hair", "brows", "lashes", "eyes", "shoes"):
                continue
            free = m["w"][:, BONES.index("head")] < 0.5
            m["q"][free] = follow(m["q"][free], a, b)
    return solids


def light(meshes, extra=(), samples=48):
    """How much of the sky each point sees, from 0 to 1, with everything else in the way."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine, s.cycles.samples, s.cycles.device = "CYCLES", samples, "CPU"
    s.world = bpy.data.worlds.new("sky")
    s.world.light_settings.distance = 0.35
    mat = bpy.data.materials.new("plain")
    obs = []
    for i, (p, tri) in enumerate([(m["q"], m["tri"]) for m in meshes] + list(extra)):
        me = bpy.data.meshes.new(f"m{i}")
        me.vertices.add(len(p)); me.vertices.foreach_set("co", np.asarray(p, np.float32).ravel())
        me.loops.add(len(tri) * 3); me.loops.foreach_set("vertex_index", np.asarray(tri, np.int32).ravel())
        me.polygons.add(len(tri)); me.polygons.foreach_set("loop_start", np.arange(len(tri), dtype=np.int32) * 3)
        me.update(calc_edges=True); me.shade_smooth()
        me.materials.append(mat)
        o = bpy.data.objects.new(f"m{i}", me)
        s.collection.objects.link(o)
        obs.append(o)
    for o, m in zip(obs, meshes):
        a = o.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
        o.data.color_attributes.active_color = a
        for x in obs:
            x.select_set(x is o)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        v = np.zeros(len(m["q"]) * 4, np.float32)
        o.data.color_attributes["ao"].data.foreach_get("color", v)
        v = v.reshape(-1, 4)[:, 0]
        _, ids = np.unique(np.round(m["q"], 5), axis=0, return_inverse=True)
        ids = ids.ravel()
        n = ids.max() + 1
        mean = np.bincount(ids, v, n) / np.bincount(ids, minlength=n)
        f = smoother(n, ids[m["tri"]])
        mean = f(f(mean[:, None], 0.5), 0.5)[:, 0]
        m["ao"] = np.clip(mean[ids], 0, 1)


def share(w):
    """Give joints that bend a lot to the bone that turns half as far: where two bones pull equally, it takes over."""
    for h, c in HALVES.items():
        s = c[-1]
        below = {"arm": ("arm", "forearm", "hand", "fingers"), "forearm": ("forearm", "hand", "fingers"), "thigh": ("thigh", "shin", "foot", "toe"), "shin": ("shin", "foot", "toe")}[c[:-1]]
        mine = [AT[b + s] for b in below] + [AT[k] for k, of in HALVES.items() if of[-1] == s and of[:-1] in below and k != h and of != c]
        d = w[:, mine].sum(1)
        u = w.sum(1) - d
        less = np.minimum(d, u)
        down, up = np.where(d > 1e-9, (d - less) / np.maximum(d, 1e-9), 0), np.where(u > 1e-9, (u - less) / np.maximum(u, 1e-9), 0)
        new = w * up[:, None]
        new[:, mine] = w[:, mine] * down[:, None]
        new[:, AT[h]] += 2 * less
        w = new
    return w / w.sum(1, keepdims=True)


def full(w, fingers=None):
    out = np.zeros((len(w), len(ALL)))
    out[:, :len(BONES)] = w
    if fingers is not None:
        for k, s in enumerate(SIDES):
            out[:, AT["fingers" + s]] = fingers[:, k]
            out[:, AT["hand" + s]] -= fingers[:, k]
    return share(np.maximum(out, 0))


def write(path, fig, prims, meta):
    """prims: dicts with name, q, n, uv, c, W (over ALL), tri, mat, map, normal. Numbers are packed small."""
    order = []
    while len(order) < len(ALL):
        order += [b for b in ALL if b not in order and (fig.parent[b] is None or fig.parent[b] in order)]
    index = {b: i for i, b in enumerate(order)}
    swap = np.array([index[b] for b in ALL])
    blob, views, acc, images, textures, mats, out, seen = bytearray(), [], [], [], [], [], [], {}

    def view(data, stride=None, kind=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)} | ({"byteStride": stride} if stride else {}) | ({"target": kind} if kind else {}))
        blob.extend(data)
        return len(views) - 1

    def put(a, kind, comp, stride, norm=False, box=False):
        acc.append({"bufferView": view(a.tobytes(), stride, 34962), "componentType": comp, "count": len(a), "type": kind} | ({"normalized": True} if norm else {}) | ({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if box else {}))
        return len(acc) - 1

    def tex(pic):
        if pic[0] not in seen:
            images.append({"bufferView": view(pic[0]), "mimeType": pic[1]})
            textures.append({"source": len(images) - 1})
            seen[pic[0]] = len(textures) - 1
        return {"index": seen[pic[0]]}
    pad = lambda a: np.hstack([a, np.zeros((len(a), 1), a.dtype)])
    total = 0
    for m in prims:
        top = np.argsort(-m["W"], axis=1)[:, :4]
        k = np.take_along_axis(m["W"], top, 1)
        k = np.round(k / k.sum(1, keepdims=True) * 255).astype(int)
        k[:, 0] += 255 - k.sum(1)
        ids = np.where(k > 0, swap[top], 0).astype(np.uint8)
        at = {"POSITION": put(m["q"].astype(np.float32), "VEC3", 5126, 12, box=True), "NORMAL": put(pad(np.round(m["n"] * 127).astype(np.int8)), "VEC3", 5120, 4, True),
              "COLOR_0": put(pad(np.round(np.clip(m["c"], 0, 1) * 255).astype(np.uint8)), "VEC3", 5121, 4, True), "JOINTS_0": put(ids, "VEC4", 5121, 4), "WEIGHTS_0": put(k.astype(np.uint8), "VEC4", 5121, 4, True)}
        if m["uv"] is not None:
            at["TEXCOORD_0"] = put(np.round(np.clip(m["uv"], 0, 1) * 65535).astype(np.uint16), "VEC2", 5123, 4, True)
        small = len(m["q"]) < 65535
        idx = np.asarray(m["tri"], np.uint16 if small else np.uint32).ravel()
        acc.append({"bufferView": view(idx.tobytes(), None, 34963), "componentType": 5123 if small else 5125, "count": len(idx), "type": "SCALAR"})
        out.append({"material": len(mats), "indices": len(acc) - 1, "attributes": at})
        o = m["mat"]
        pbr = {"roughnessFactor": o.get("rough", 0.9), "metallicFactor": o.get("metal", 0)}
        mat = {"name": m["name"], "pbrMetallicRoughness": pbr, "doubleSided": o.get("doubleSided", False)} | {k: o[k] for k in ("alphaMode", "alphaCutoff") if k in o}
        if m.get("map"):
            pbr["baseColorTexture"] = tex(m["map"])
        if m.get("normal"):
            mat["normalTexture"] = tex(m["normal"])
        mats.append(mat)
        total += len(m["tri"])
    nodes = []
    for b in order:
        n = {"name": b, "translation": [float(v) for v in fig.j[b] - (fig.j[fig.parent[b]] if fig.parent[b] else 0)]}
        kids = [index[k] for k in order if fig.parent[k] == b]
        nodes.append(n | ({"children": kids} if kids else {}))
    inv = np.array([np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [*(-fig.j[b]), 1]]).ravel() for b in order], np.float32)
    acc.append({"bufferView": view(inv.tobytes()), "componentType": 5126, "count": len(inv), "type": "MAT4"})
    doc = {"asset": {"version": "2.0", "copyright": "Body, shoes and eyes: MakeHuman, CC0. Clothes and hair: original"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "scene": 0, "scenes": [{"nodes": [0, len(nodes)], "extras": meta}],
           "nodes": nodes + [{"name": "Eddie", "mesh": 0, "skin": 0}], "meshes": [{"primitives": out}], "skins": [{"joints": list(range(len(order))), "inverseBindMatrices": len(acc) - 1, "skeleton": 0}],
           "materials": mats, "accessors": acc, "bufferViews": views} | ({"textures": textures, "images": images} if images else {})
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"] = [{"byteLength": len(blob)}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob)
    print(Path(path).stem, "triangles", total, "size", round((len(js) + len(blob)) / 1e6, 2), "MB", flush=True)


class Skin:
    """Parts of the body that show, with their place in the skin picture."""

    def __init__(self, fig):
        self.fig = fig
        self.faces = [f for g, f in fig.body.faces if g == "body"]
        self.kept = np.stack([fig.w[:, fig.kept == b].sum(1) for b in range(len(BONES))], 1)
        self.bent = np.stack([fig.w[:, fig.fingers[s]].sum(1) for s in SIDES], 1)

    def cut(self, keep):
        """keep: whether to use each face."""
        seen, tri = {}, []
        for f, k in zip(self.faces, keep):
            if k:
                q = [seen.setdefault(c, len(seen)) for c in f]
                tri += [(q[0], q[i], q[i + 1]) for i in range(1, len(q) - 1)]
        v, t = np.array(list(seen)).T
        vt = self.fig.body.vt[t]
        return {"name": "skin", "q": self.fig.v[v].copy(), "uv": wider(np.stack([vt[:, 0], 1 - vt[:, 1]], 1)), "c": np.ones((len(v), 3)), "w": self.kept[v], "bent": self.bent[v], "tri": np.array(tri), "mat": {"rough": 0.5}, "map": None, "normal": None}

    def like(self, m):
        """The same faces as a mesh made on the old body."""
        d, i = cKDTree(self.fig.start).query(m["p"])
        have = {tuple(sorted(t)) for t in i[m["tri"]].tolist()}
        ids = [[v for v, _ in f] for f in self.faces]
        return self.cut([tuple(sorted((f[0], f[1], f[2]))) in have for f in ids])


def finish(meshes, shade=0.85):
    for m in meshes:
        if m["name"] != "hair":
            m["n"] = vertex_normals(m["q"], m["tri"])
        m["W"] = full(m["w"], m.get("bent"))
        m["c"] = np.clip(m["c"], 0, 1) * ((0.3 + 0.7 * m["ao"][:, None]) ** shade if "ao" in m else 1)
        if len(m["tri"]) > 12000 and m["name"] not in ("skin", "hair"):
            lighter(m)
    return meshes


CUT = meshoptimizer.simplifier.lib.meshopt_simplifyWithAttributes  # the package leaves out what kinds of numbers it takes
P, N = ctypes.c_void_p, ctypes.c_size_t
CUT.argtypes, CUT.restype = [P, P, N, P, N, N, P, N, P, N, P, N, ctypes.c_float, ctypes.c_uint, P], N


def lighter(m, left=0.5):
    """Fewer triangles where cloth is flat; folds, seams and shading stay."""
    look = np.hstack([m["n"], m["c"], m["uv"] if m["uv"] is not None else np.zeros((len(m["q"]), 2))]).astype(np.float32)
    idx = np.asarray(m["tri"], np.uint32).ravel()
    out = np.zeros(len(idx), np.uint32)
    k = meshoptimizer.simplify_with_attributes(out, idx, np.ascontiguousarray(m["q"], np.float32), np.ascontiguousarray(look), np.array([0.5] * 3 + [0.35] * 3 + [1] * 2, np.float32), target_index_count=int(len(idx) * left) // 3 * 3, target_error=0.02)
    used, tri = np.unique(out[:k], return_inverse=True)
    for a in ("q", "n", "c", "uv", "W"):
        m[a] = m[a][used] if m[a] is not None else None
    m["tri"] = tri.reshape(-1, 3)


def plain(p, tri):
    p, tri, _ = weld(p, tri)
    return p, tri


def outfit(name, fig, skin, flat, out):
    t = time.time()
    meshes, notes = read_glb(f"{flat}/{name}.glb")
    body = plain(fig.v, np.array([(f[0][0], f[i][0], f[i + 1][0]) for f in skin.faces for i in range(1, len(f) - 1)]))
    hero, _ = read_glb(Path(__file__).parent / "source/hero.glb")
    shoes = next(m for m in hero if m["name"] == "shoes")
    shoes["q"] = fig.dress(shoes["p"], shoes["w"])
    for i, m in enumerate(meshes):
        meshes[i] = m = skin.like(m) if m["name"] == "skin" else m
        if "q" not in m:
            m["q"] = fig.dress(m["p"], m["w"])
        if m["name"].startswith("cloth"):
            m["c"] = np.ones_like(m["c"])  # shading comes from light()
    solids = [finer(*body), plain(shoes["q"], shoes["tri"])]
    if name != "grey" and "jeans" not in notes["hide"]:
        jeans = np.load(f"{flat}/jeans.npz")
        solids.append(finer(*plain(jeans["q"], jeans["tri"])))
    if name == "grey":
        return meshes, solids, hero, body
    meshes = [m for m in meshes if m["name"] != "jeans"] + ([under_boots(flat, solids[0])] if any(m["name"] == "jeans" for m in meshes) else [])
    hang(name, meshes, fig, solids)
    light(meshes, [body])
    write(f"{out}/outfits/{name}.glb", fig, finish(meshes), notes)
    print(name, round(time.time() - t), "s", flush=True)


def under_boots(flat, body):
    """Eddie's own jeans, as they hang on him, down to the top of his boots, and slimmer under his coat so they never come through it."""
    m = dict(np.load(f"{flat}/jeans.npz"))
    p, tri, ids = weld(m["q"], m["tri"])
    m["q"] = (p + (closer(p, tri, body, 0.1, -0.022) - p) * ramp(0.64, 0.74, p[:, 1:2]))[ids]
    y = m["q"][m["tri"]][:, :, 1]
    low = (y.max(1) > 0.27) & (y.min(1) < 0.88)
    used, tri = np.unique(m["tri"][low], return_inverse=True)
    return {k: m[k][used] for k in ("q", "uv", "w")} | {"name": "jeans", "tri": tri.reshape(-1, 3), "map": None, "normal": None, "c": np.ones((len(used), 3)), "mat": {"rough": 0.9}}


def eddie(fig, skin, flat, out):
    """The hero himself: skin, face, hair, shoes, jeans and hoodie."""
    meshes, solids, hero, body = outfit("grey", fig, skin, flat, out)
    solids = hang("grey", meshes, fig, solids)
    jeans, cloth = (next(m for m in meshes if m["name"] == n) for n in ("cloth", "cloth1"))
    jeans["name"], cloth["name"] = "jeans", "hoodie"
    np.savez(f"{flat}/jeans.npz", **{k: jeans[k] for k in ("q", "uv", "w", "tri")})
    hood, cord = (next(m for m in meshes if m["name"] == n) for n in ("hood", "cord"))
    n = len(cloth["q"])  # one mesh for the whole hoodie; the hood and pocket use a plain corner of the picture
    hood["uv"] = np.tile([0.25, 0.87], (len(hood["q"]), 1))
    for k in ("q", "uv", "c", "w"):
        cloth[k] = np.vstack([cloth[k], hood[k]])
    cloth["tri"] = np.vstack([cloth["tri"], hood["tri"] + n])
    p, nk = fig.start, fig.j["neck"][1]
    hand = skin.kept[:, [BONES.index("handL"), BONES.index("handR")]].sum(1)
    wrists = [KIT["handL"], KIT["handR"]]

    def shows(f):
        ids = [v for v, _ in f]
        c = p[ids].mean(0)
        return hand[ids].mean() > 0.4 or min(np.linalg.norm(c - w) for w in wrists) < 0.045 or (c[1] > nk - 0.13 and abs(c[0]) < 0.1)
    bare = skin.cut([shows(f) for f in skin.faces])
    shoes, laces = (next(m for m in meshes if m["name"] == n) for n in ("shoes", "linen"))
    n = len(shoes["q"])
    for k in ("q", "c", "w"):
        shoes[k] = np.vstack([shoes[k], laces[k]])
    shoes["tri"] = np.vstack([shoes["tri"], laces["tri"] + n])
    parts = [bare, cloth, cord, jeans, shoes]
    used, tree = fig.near[0], cKDTree(fig.start[fig.near[0]])
    for m in hero:
        if m["name"] in ("brows", "lashes", "eyes"):
            d, i = tree.query(m["p"], 8)
            k = 1 / (d + 1e-3) ** 2
            m["q"] = fig.dress(m["p"] + np.einsum("ij,ijk->ik", k / k.sum(1, keepdims=True), fig.shift[used[i]]), m["w"])
            if m["name"] == "brows":
                m["map"] = darker(m["map"], (44, 31, 24), 1.4)
            parts.append(m)
    eye = next(m for m in parts if m["name"] == "eyes")["q"]
    mid = fig.v[(np.abs(fig.v[:, 0]) < 0.004) & (fig.v[:, 1] > 1.6) & (fig.v[:, 1] < 1.72)]
    fig.face = {"eye": np.array([0.033, eye[:, 1].mean(), eye[:, 2].max()]), "nose": mid[np.argmax(mid[:, 2])]}
    fig.face["mouth"] = fig.face["nose"] - [0, 0.03, 0]
    print({k: np.round(v, 3).tolist() for k, v in fig.face.items()})
    bare["map"] = skin_picture(fig, skin, next(m for m in hero if m["name"] == "skin")["map"])
    top = hair(fig, [[v for v, _ in f] for f in skin.faces])
    light([m for m in parts if m["name"] not in ("brows", "lashes", "eyes")], [(top["q"], top["tri"])])
    parts.append(top)
    write(f"{out}/hero/hero.glb", fig, finish(parts), {})


KIT = {"handL": np.array([0.508, 1.1, 0.204]), "handR": np.array([-0.508, 1.1, 0.204])}


def main(root, flat, out, *only):
    fig = Figure(root)
    skin = Skin(fig)
    for name in only or HANG:  # the hero first, as some outfits borrow his jeans
        if name == "grey":
            eddie(fig, skin, flat, out)
        else:
            outfit(name, fig, skin, flat, out)


if __name__ == "__main__":
    main(*sys.argv[1:])
