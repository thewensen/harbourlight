"""Eddie's hair, laid strand by strand in small cards, and the picture of his skin. Used by build_figure.py."""
import io

import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

from build_outfits import bump, noise, ramp, unit, vertex_normals
from drape import finer, weld

MIDDLE = np.array([0, 1.69, 0.05])
LINE = np.array([(0, 1.752), (0.35, 1.751), (0.7, 1.743), (0.95, 1.727), (1.12, 1.698), (1.22, 1.668), (1.42, 1.668), (1.55, 1.715), (1.85, 1.712), (2.1, 1.66), (2.45, 1.625), (np.pi, 1.61)])  # how low the hair comes, going round from the front


def darker(picture, colour, much):
    """Thicker, darker brows."""
    a = np.asarray(Image.open(io.BytesIO(picture[0])).convert("RGBA"), float)[..., 3]
    b = io.BytesIO()
    Image.fromarray(np.dstack([np.full(a.shape + (3,), colour, float), np.clip(a * much, 0, 255)]).astype(np.uint8)).save(b, "PNG")
    return b.getvalue(), "image/png"


def round_(p):
    return np.abs(np.arctan2(p[:, 0], p[:, 2] - 0.045))


def above(p):
    """Metres above the hairline."""
    return p[:, 1] - np.interp(round_(p), LINE[:, 0], LINE[:, 1])


def strands(size=512, seed=3):
    """Four tufts side by side: thick at the root, ragged at the tip."""
    rng, k = np.random.default_rng(seed), 4
    im = Image.new("LA", (size * k, size * k), (120, 0))
    d = ImageDraw.Draw(im)
    w = size * k / 4
    for c in range(4):
        for i in range([150, 125, 95, 60][c]):
            x, lean, bend = rng.uniform(0.14, 0.86), rng.normal(0, 0.07), rng.normal(0, 0.12)
            tip = 1 - abs(rng.normal(0, 0.2)) - 0.03
            start = rng.uniform(0, 0.06)
            t = np.linspace(start, max(tip, 0.4), 14)
            u = x + (0.5 - x) * 0.45 * t ** 1.5 * (c > 0) + lean * t + bend * t * t * 0.5
            wide = rng.uniform(1.3, 3.0) * k * (1 - 0.8 * ((t - start) / (t[-1] - start)) ** 2.2)
            tone = int(np.clip(rng.normal(140, 38), 40, 250))
            u = np.clip(u, 0.06, 0.94)
            for a in range(13):
                d.line([(c * w + u[a] * w, t[a] * size * k), (c * w + u[a + 1] * w, t[a + 1] * size * k)], fill=(int(tone * (0.72 + 0.35 * t[a])), 255), width=max(1, int(wide[a])))
    a = np.asarray(im, float)
    s = a.reshape(size, k, size, k, 2)
    alpha = s[..., 1].mean((1, 3))
    tone = (s[..., 0] * s[..., 1]).sum((1, 3)) / np.maximum(s[..., 1].sum((1, 3)), 1)
    tone = np.where(alpha > 8, tone, 128)[..., None] / 140
    rgb = np.clip(np.array([84, 62, 46]) * (0.3 + 0.7 * tone), 0, 255)
    out = np.dstack([rgb, np.clip(alpha * 1.2, 0, 255)]).astype(np.uint8)
    b = io.BytesIO()
    Image.fromarray(out).save(b, "PNG", optimize=True)
    return b.getvalue(), "image/png"


def hair(fig, faces, seed=8):
    """A short back and sides, longer and pushed up on top."""
    rng = np.random.default_rng(seed)
    p, tri, _ = weld(fig.v, np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)]))
    tri = tri[p[tri][:, :, 1].min(1) > 1.55]
    used, tri = np.unique(tri, return_inverse=True)
    p, tri = finer(p[used], tri.reshape(-1, 3), 2)
    n = vertex_normals(p, tri)
    tree = cKDTree(p)
    mid = p[tri].mean(1)
    out = np.sum(vertex_normals(p, tri)[tri[:, 0]] * unit(mid - MIDDLE), 1) > 0.25  # not inside the ears or mouth
    ear = (np.abs(mid[:, 0]) > 0.076) & (np.abs(mid[:, 2] - 0.045) < 0.035) & (mid[:, 1] < 1.712)
    size = np.linalg.norm(np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]), axis=1) * out * ~ear
    P, UV, C, N, T = [], [], [], [], []

    def lay(count, long, lift, wide, edge, tone, column):
        """Lay a coat of tufts. edge: how far above the hairline it starts."""
        ok = size * (above(mid) > edge)
        pick = rng.choice(len(tri), count * 6, p=ok / ok.sum())
        r = np.sqrt(rng.random((len(pick), 2)))
        spots = p[tri[pick, 0]] * (1 - r[:, :1]) + p[tri[pick, 1]] * (r[:, :1] * (1 - r[:, 1:])) + p[tri[pick, 2]] * (r[:, :1] * r[:, 1:])
        taken = []
        gap = np.sqrt(ok.sum() / 2 / count) * 0.72
        far = np.full(len(spots), 9.0)
        for i in range(len(spots)):  # spread them evenly
            if far[i] > gap:
                taken.append(i)
                far = np.minimum(far, np.linalg.norm(spots - spots[i], axis=1))
            if len(taken) >= count:
                break
        for i in taken:
            q = spots[i]
            m = n[tree.query(q)[1]]
            az, high = np.arctan2(q[0], q[2] - 0.045), above(q[None])[0]
            top = ramp(0.35, 0.72, m[1]) * ramp(-0.035, 0.0, q[2]) if abs(az) > 1.5 else ramp(0.12, 0.55, m[1])
            front = bump(az, 0, 0.75) * ramp(0.05, 0.0, high) * (abs(az) < 1.3)
            down = np.array([0.0, -1, -0.25 if abs(az) < 2 else 0.0])
            over = np.array([0.42, 0.15, 0.75]) * (1 - front) + np.array([0.5, 0.75, 0.05]) * front
            flow = down * (1 - top) + over * top + rng.normal(0, 0.2, 3) * (0.5 + 0.45 * top)
            flow = unit(flow - m * (flow @ m))
            size_ = (0.017 + 0.036 * top + 0.012 * front * top) * rng.uniform(0.75, 1.2) * long * (0.65 + 0.35 * ramp(0, 0.02, high))
            up = lift * (0.12 + 0.26 * top + 0.3 * front * top) * rng.uniform(0.6, 1.35)
            w = wide * rng.uniform(0.8, 1.2) * (0.7 + 0.3 * top)
            steps = 5 if top > 0.3 else 4
            at, col, first = q - m * 0.0015, rng.integers(*column), len(P)
            across = unit(np.cross(m, flow) + m * rng.normal(0, 0.25))
            shade = tone * rng.uniform(0.82, 1.15)
            for s in range(steps):
                t = s / (steps - 1)
                k = tree.query(at)[1]
                h = (at - p[k]) @ n[k]
                if h < 0.0012 and s:
                    at = at + n[k] * (0.0012 - h)
                half = w * (0.5 - 0.12 * t)
                nn = unit(unit(at - MIDDLE + [0, 0.02, 0]) * 0.5 + m * 0.6 + flow * 0.25 * t)
                for e in (-1, 1):
                    P.append(at + across * half * e); UV.append(((col + 0.5 + e * 0.48) / 4, 0.015 + 0.97 * t)); N.append(unit(nn + across * e * 0.35))
                    C.append(shade * (0.5 + 0.5 * ramp(0, 0.6, t)))
                if s:
                    a = first + 2 * s
                    T.extend([(a - 2, a - 1, a + 1), (a - 2, a + 1, a)])
                go = unit(flow + m * up * (1 - 0.75 * t) - np.array([0, 0.35 * t * top, 0]))
                at = at + go * size_ / (steps - 1)
                kk = tree.query(at)[1]
                flow = unit(flow - n[kk] * (flow @ n[kk]) * 0.6)
    lay(900, 0.95, 0.2, 0.02, 0.0, 0.78, (0, 2))  # close to the head, to cover it
    lay(760, 1.15, 0.6, 0.017, -0.002, 0.95, (0, 3))
    lay(300, 1.25, 1.0, 0.014, 0.004, 1.1, (2, 4))  # loose ends that break the outline
    from build_outfits import BONES
    w = np.zeros((len(P), len(BONES)))
    w[:, BONES.index("head")] = 1
    return {"name": "hair", "q": np.array(P), "uv": np.array(UV), "c": np.repeat(np.array(C)[:, None], 3, 1) * 0.86, "n": np.array(N), "w": w, "tri": np.array(T), "map": strands(), "normal": None, "mat": {"rough": 0.62, "alphaMode": "MASK", "alphaCutoff": 0.32, "doubleSided": True}}


def wider(uv):
    """Give the head half of the skin picture, as it is what people look at."""
    u = uv[:, 0]
    return np.stack([np.where(u < 0.635, u * 0.5 / 0.635, 0.5 + (u - 0.635) * 0.5 / 0.365), uv[:, 1]], 1)


def raster(uv, tri, info, size):
    """Draw values of points into the picture their uv lays them out in."""
    img, done = np.zeros((size, size, info.shape[1]), np.float32), np.zeros((size, size), bool)
    px = uv * size - 0.5
    for t in tri:
        q = px[t]
        lo, hi = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0), np.minimum(np.ceil(q.max(0)).astype(int) + 2, size)
        (ax, ay), (bx, by), (cx, cy) = q
        det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(det) < 1e-9:
            continue
        X, Y = np.arange(lo[0], hi[0])[None], np.arange(lo[1], hi[1])[:, None]
        a, b = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / det, ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / det
        m = (a > -0.03) & (b > -0.03) & (a + b < 1.03)
        s = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
        a, b = a[m][:, None], b[m][:, None]
        img[s][m] = a * info[t[0]] + b * info[t[1]] + (1 - a - b) * info[t[2]]
        done[s] |= m
    return img, done


def skin_picture(fig, skin, picture, size=2048):
    """MakeHuman's skin, warmer and less even, with the shadow of a beard and dark roots under the hair."""
    im = np.asarray(Image.open(io.BytesIO(picture[0])).convert("RGB"), float) / 255
    old = im.shape[0]
    u = (np.arange(size) + 0.5) / size
    u = np.where(u < 0.5, u * 0.635 / 0.5, 0.635 + (u - 0.5) * 0.365 / 0.5) * old - 0.5
    a = np.clip(np.floor(u).astype(int), 0, old - 2)
    f = np.clip(u - a, 0, 1)[None, :, None]
    im = im[:, a] * (1 - f) + im[:, a + 1] * f
    mesh = skin.cut([True] * len(skin.faces))
    info, on = raster(mesh["uv"], mesh["tri"], np.hstack([mesh["q"], vertex_normals(mesh["q"], mesh["tri"])]), size)
    P, N = info[..., :3].astype(float), info[..., 3:]
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    head = on & (y > 1.52)
    grey = im.mean(2, keepdims=True)
    im = grey + (im - grey) * 0.98
    im = np.clip(im, 0, 1) * np.array([0.97, 0.975, 0.965])
    im *= (1 + 0.03 * noise(P, 0.012) + 0.02 * noise(P + 5, 0.004))[..., None]

    def tint(colour, much):
        nonlocal im
        m = np.clip(much * on, 0, 1)[..., None]
        im = im * (1 - m) + im * np.array(colour) * m
    face = head & (N[..., 2] > -0.2)
    e = fig.face  # places on the face, in metres
    tint((1.05, 0.8, 0.74), 0.5 * face * np.maximum(bump(np.hypot(np.abs(x) - 0.038, y - e["nose"][1] - 0.004), 0, 0.02), bump(np.hypot(x, y - e["nose"][1]), 0, 0.014)))
    tint((1.04, 0.82, 0.78), 0.45 * head * (np.abs(x) > 0.074) * (np.abs(z - 0.045) < 0.035))
    low = ramp(e["nose"][1] - 0.012, e["nose"][1] - 0.022, y) * ramp(1.555, 1.585, y) * ramp(0.03, 0.055, z)
    lips = bump(y - e["mouth"][1], 0, 0.011) * bump(x, 0, 0.026)
    beard = low * (1 - 0.95 * np.clip(lips * 1.5, 0, 1)) * (0.8 + 0.3 * noise(P, 0.02))
    dots = np.clip(noise(P, 0.0011) * 0.9 + 0.35, 0, 1)
    tint((0.70, 0.71, 0.74), head * beard * (0.38 + 0.4 * dots))
    tint((0.86, 0.72, 0.72), head * np.clip(lips, 0, 1) * 0.35)
    tint((0.8, 0.72, 0.7), 0.5 * face * bump(np.hypot((np.abs(x) - 0.033) * 0.7, y - e["eye"][1] + 0.009), 0, 0.009))
    flat = P.reshape(-1, 3)
    over = above(flat).reshape(y.shape) + 0.0035 * noise(P, 0.003) + 0.002 * noise(P, 0.0012)
    ear = (np.abs(x) > 0.076) & (np.abs(z - 0.045) < 0.035) & (y < 1.712)
    roots = head * ramp(-0.004, 0.006, over) * ~ear
    im = im * (1 - 0.93 * roots[..., None]) + np.array([0.17, 0.115, 0.08]) * (0.93 * roots[..., None])
    b = io.BytesIO()
    Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(b, "JPEG", quality=88)
    return b.getvalue(), "image/jpeg"
