"""Hang the clothes on Eddie: cloth from build_outfits.py is laid over his standing body and simulated, so it falls, stacks and creases like cloth."""
import numba
import numpy as np
from scipy.spatial import cKDTree

from build_outfits import unit, vertex_normals


def weld(p, tri):
    """Join corners that share a place. Returns points, triangles, and which point each old corner became."""
    _, first, ids = np.unique(np.round(p, 5), axis=0, return_index=True, return_inverse=True)
    ids = ids.ravel()
    t = ids[tri]
    return p[first], t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])], ids


def split(p, tri):
    """Every triangle in four; the old points come first."""
    e = np.sort(np.stack([tri, np.roll(tri, -1, 1)], -1).reshape(-1, 2), 1)
    edges, at = np.unique(e, axis=0, return_inverse=True)
    at = at.reshape(-1, 3) + len(p)
    a, b, c = tri.T
    x, y, z = at.T
    return edges, np.vstack([np.stack(q, 1) for q in ((a, x, z), (x, b, y), (z, y, c), (x, y, z))])


def smoother(n, tri):
    links = np.vstack([tri[:, [i, j]] for i in range(3) for j in range(3) if i != j])
    links = np.unique(links, axis=0)
    count = np.maximum(np.bincount(links[:, 0], minlength=n), 1)

    def once(a, k):
        t = np.stack([np.bincount(links[:, 0], a[links[:, 1], i], n) for i in range(a.shape[1])], 1)
        return a + (t / count[:, None] - a) * k
    return once


def rims(tri):
    e = np.sort(np.stack([tri, np.roll(tri, -1, 1)], -1).reshape(-1, 2), 1)
    edges, n = np.unique(e, axis=0, return_counts=True)
    return edges[n == 1]


@numba.njit(cache=True, fastmath=True)
def _links(x, inv, pairs, rest, soft, squash, dt2):
    """Pull or push pairs of points towards their distance apart. soft: give when stretched; squash: give when pressed together."""
    for k in range(len(pairs)):
        i, j = pairs[k, 0], pairs[k, 1]
        w = inv[i] + inv[j]
        if w == 0:
            continue
        a, b, c = x[i, 0] - x[j, 0], x[i, 1] - x[j, 1], x[i, 2] - x[j, 2]
        d = np.sqrt(a * a + b * b + c * c) + 1e-12
        e = d - rest[k]
        m = -e / (w + (soft if e > 0 else squash) / dt2) / d
        x[i, 0] += a * m * inv[i]; x[i, 1] += b * m * inv[i]; x[i, 2] += c * m * inv[i]
        x[j, 0] -= a * m * inv[j]; x[j, 1] -= b * m * inv[j]; x[j, 2] -= c * m * inv[j]


@numba.njit(cache=True, fastmath=True)
def _solid(x, old, inv, at, out, gap, rub):
    """Keep points outside a surface given by the nearest place on it (at) and its direction (out)."""
    for i in range(len(x)):
        if inv[i] == 0:
            continue
        d = (x[i, 0] - at[i, 0]) * out[i, 0] + (x[i, 1] - at[i, 1]) * out[i, 1] + (x[i, 2] - at[i, 2]) * out[i, 2] - gap[i]
        if d < 0:
            for c in range(3):
                x[i, c] -= d * out[i, c]
            for c in range(3):  # and drag along it
                x[i, c] += (old[i, c] - x[i, c]) * rub


def simulate(p, tri, hold, solids, cut, seconds=1.6, stretch=2e-7, squash=6e-7, bend=2e-5, thick=0.004, rub=0.12, apart=None, seed=1):
    """Let cloth settle. hold: 0 to 1, how firmly each point is sewn in place. cut: the shape it was cut to, larger than the space it has.
    solids: [(points, triangles)] it rests on. bend: how easily it folds. apart: a group number for each point; groups (a sleeve, the trunk) keep off each other."""
    e = np.sort(np.stack([tri, np.roll(tri, -1, 1)], -1).reshape(-1, 2), 1)
    edges, at, n = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    far = np.roll(tri, -2, 1).ravel()  # the corner across from each edge
    order = np.argsort(at.ravel(), kind="stable")
    start = np.cumsum(n) - n
    two = start[n == 2]
    across = np.stack([far[order[two]], far[order[two + 1]]], 1)
    ring = [[] for _ in p]
    for a, b in edges:
        ring[a].append(b); ring[b].append(a)
    wide = []  # stiffness over a longer stretch makes folds the size of real ones
    for i, r in enumerate(ring):
        if len(r) < 5:
            continue
        d = unit(cut[r] - cut[i])
        c = d @ d.T
        for a in range(len(r)):
            b = int(np.argmin(c[a]))
            if c[a, b] < -0.8 and r[a] < r[b]:
                wide.append((r[a], r[b]))
    long = np.vstack([across, np.array(wide).reshape(-1, 2)]).astype(np.int64)
    rng = np.random.default_rng(seed)
    edges, long = edges[rng.permutation(len(edges))].astype(np.int64), long[rng.permutation(len(long))]
    size = lambda q: np.linalg.norm(cut[q[:, 0]] - cut[q[:, 1]], axis=1)
    r0, r1 = size(edges), size(long)
    dt = 1 / 60 / 12
    x, v = p.copy(), np.zeros_like(p)
    inv = np.where(hold >= 0.99, 0.0, 1.0)
    pull = np.clip(hold, 0, 1)[:, None] * 0.02
    q, N = [s[0] for s in solids], [vertex_normals(*s) for s in solids]
    for a in range(len(q)):  # what is already covered no longer counts
        for b in range(a + 1, len(q)):
            d, i = cKDTree(q[b]).query(q[a], distance_upper_bound=0.05)
            i = np.minimum(i, len(q[b]) - 1)
            bare = ~(np.isfinite(d) & (np.sum((q[b][i] - q[a]) * N[a], 1) > 0) & (np.sum(N[b][i] * N[a], 1) > 0.3))
            q[a], N[a] = q[a][bare], N[a][bare]
    q, N = np.vstack(q), np.vstack(N)
    tree = cKDTree(q)
    for f in range(int(seconds * 60)):
        d, i = tree.query(x, 4, workers=-1)
        w = 1 / (d + 1e-3) ** 2
        w /= w.sum(1, keepdims=True)
        base, out = np.einsum("ij,ijk->ik", w, q[i]), unit(np.einsum("ij,ijk->ik", w, N[i]))
        gap = np.where(d[:, 0] < 0.09, thick, -9.0)
        if apart is not None and f % 2 == 0:
            for a in np.unique(apart):
                me, other = np.flatnonzero(apart == a), np.flatnonzero(apart != a)
                dd, k = cKDTree(x[other]).query(x[me], distance_upper_bound=0.012, workers=-1)
                ok = np.isfinite(dd)
                me, k = me[ok], other[k[ok]]
                away = (apart_dir := x[me] - x[k]) / np.maximum(np.linalg.norm(apart_dir, axis=1, keepdims=True), 1e-6)
                x[me] += away * (np.maximum(0.006 - dd[ok], 0) * 0.25)[:, None] * inv[me][:, None]
        for _ in range(12):
            old = x.copy()
            v[:, 1] -= 9.81 * dt
            v *= 0.996
            x += v * dt * inv[:, None]
            x += (p - x) * pull
            _links(x, inv, edges, r0, stretch, squash, dt * dt)
            _links(x, inv, long, r1, bend, bend, dt * dt)
            _solid(x, old, inv, base, out, gap, rub)
            v = (x - old) / dt
            fast = np.linalg.norm(v, axis=1, keepdims=True)
            v *= np.minimum(1, 1.5 / np.maximum(fast, 1e-9))
    return x


def finer(p, tri, times=1):
    """The same body with rounder, smaller faces, so cloth doesn't show its corners."""
    for _ in range(times):
        n = len(p)
        edges, tri = split(p, tri)
        p = np.vstack([p, p[edges].mean(1)])
        o = smoother(len(p), tri)
        p = o(o(p, 0.5), -0.52)
    return p, tri


def unfold(p, tri, was, hold, times=40):
    """Smooth out cloth that has doubled over and gone through itself. was: the way each point faced before it fell. hold: sewn places stay."""
    o = smoother(len(p), tri)
    for _ in range(times):
        bad = ((np.sum(vertex_normals(p, tri) * was, 1) < 0) & (hold == 0)).astype(float)[:, None]
        if not bad.any():
            break
        for _ in range(4):
            bad = np.maximum(bad, np.minimum(1, o(bad, 1.0) * 1.6))
        p = p + (o(p, 0.7) - p) * bad * (1 - hold[:, None])
    return p


def clear(p, tri, solid, gap=0.004, times=8):
    """Bring out cloth that was pressed into what is worn under it, for example by a hand."""
    q, n = solid[0], vertex_normals(*solid)
    tree, o = cKDTree(q), smoother(len(p), tri)
    for k in range(times):
        d, i = tree.query(p, 6)
        w = 1 / (d + 2e-3) ** 2
        w /= w.sum(1, keepdims=True)
        base, out = np.einsum("ij,ijk->ik", w, q[i]), unit(np.einsum("ij,ijk->ik", w, n[i]))
        s = np.sum((p - base) * out, 1)
        move = out * np.where((s < gap) & (d[:, 0] < 0.07), gap - s, 0)[:, None]
        p = p + (o(move, 0.5) if k < times - 2 else move)
    return p


def closer(p, tri, solid, fit, least=0.006):
    """Take cloth in: its distance from the body becomes fit (one number, or one for every point) times what it was."""
    q, t = solid
    n = vertex_normals(q, t)
    d, i = cKDTree(q).query(p, 6)
    w = 1 / (d + 2e-3) ** 2
    w /= w.sum(1, keepdims=True)
    base, out = np.einsum("ij,ijk->ik", w, q[i]), unit(np.einsum("ij,ijk->ik", w, n[i]))
    far = np.sum((p - base) * out, 1)
    want = np.where(far > least, least + (far - least) * fit, far)
    move = np.where(d[:, 0] < 0.08, want - far, 0)
    o = smoother(len(p), tri)
    move = move[:, None]
    for _ in range(6):
        move = o(move, 0.6)
    return p + out * move
