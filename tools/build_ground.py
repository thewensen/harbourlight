"""Turn Geoscience Australia's bare-ground survey into data/ground.json: the hills, cliffs, retaining walls and stairs the game's city stands on.

Usage: python tools/build_ground.py <cache_dir> <ga5m.npz> data/ground.json   (needs: numpy scipy pyproj shapely pyarrow scikit-image)
<ga5m.npz> comes from tools/fetch_ground.py. Reads the outlines of roads and buildings from data/city.json.
Heights are int16 centimetres above the game's zero, which is SEA metres above mean sea level.

The survey has one height every 5 m, so a sheer drop comes out as a ramp two or three samples wide. To get the drop back, the lines where the
ground breaks are taken from the mapped retaining walls and traced along the steepest ground. The heights are then smoothed on each side of
those lines but never across them. Tiles with a drop or a staircase are stored at half-metre detail, everything else every 8 m.
"""
import base64
import json
import sys

import numpy as np
import pyarrow.parquet as pq
import shapely
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.interpolate import griddata
from shapely.geometry import LineString, Polygon
from shapely.ops import linemerge, unary_union
from skimage.morphology import remove_small_objects, skeletonize

import build_city as city

SEA = 1.6  # the game's water sits this far below zero
PIT = (-262, 205, -112, 352)  # a building site that was a hole in the ground when the survey flew over
TILE, FINE = 8, 16  # a detailed tile is 8 m across, with 16 steps
STEEP, REACH = 0.5, 7  # what counts as a break in the ground, and how far the survey smears it


# Barangaroo's headland was built in 2015, after the survey. Its shape is traced from the mapped walls and paths; its top meets the bridges to Merriman Street,
# and the heights between are estimates. Points are [x, z, height].
HEADLAND = [[-783, -1308, 1.3], [-800, -1294, 1.3], [-806, -1274, 1.5], [-809, -1246, 2.5], [-807, -1202, 3.5], [-799, -1170, 3.5], [-801, -1140, 3.5], [-805, -1122, 3.5], [-822, -1098, 3.5], [-827, -1072, 3.5], [-822, -1042, 3.5], [-804, -1008, 3.5],
            [-788, -990, 3.5], [-766, -977, 3.5], [-740, -983, 3.5], [-720, -990.5, 3], [-718.4, -1042, 11.5], [-715, -1060, 15.3], [-684, -1060, 15.3], [-681, -1100, 15.8], [-681, -1138, 15.6], [-690, -1152, 15], [-712, -1138, 15.5], [-725, -1152, 15], [-728, -1182, 10.5], [-726, -1202, 8],
            [-706, -1232, 4.5], [-690, -1235, 2.5], [-687, -1241, 2], [-690, -1256, 1.6], [-712, -1268, 1.4], [-746, -1280, 1.3], [-774, -1294, 1.3]]
CONTOURS = [([[-786, -1234], [-789, -1226], [-780, -1176], [-780, -1162], [-782, -1136], [-792, -1112], [-806, -1086], [-806, -1068], [-798, -1044], [-782, -1026], [-770, -1008], [-752, -1000], [-736, -1012]], 7), ([[-784, -1222], [-774, -1192]], 8), ([[-768, -1162], [-770, -1138], [-780, -1112], [-791, -1086], [-791, -1064], [-784, -1046], [-766, -1034], [-754, -1030], [-738, -1042]], 11.5),
            ([[-752, -1158], [-762, -1130], [-778, -1096], [-770, -1074], [-778, -1050], [-760, -1042], [-730, -1050], [-720, -1062], [-724, -1090], [-712, -1106], [-712, -1136], [-728, -1152], [-752, -1158]], 15.5), ([[-745, -1100], [-745, -1070]], 16), ([[-782, -1242], [-740, -1243], [-706, -1236]], 5)]


def outlines(rows):
    out = []
    for r in rows:
        q = [np.array(k, float).reshape(-1, 2) / 10 for k in r]
        out.append(shapely.make_valid(Polygon(q[0], q[1:])))
    return out


def lines_of(g):
    for l in shapely.get_parts(g):
        if l.geom_type == "Polygon":
            yield LineString(l.exterior.coords)
        elif l.geom_type == "LineString" and l.length > 0:
            yield l


def along(l, gap):
    """Points every `gap` metres or less, corners kept, with the direction to the left of travel."""
    p = np.array(shapely.segmentize(l, gap).coords)[:, :2]
    d = np.diff(p, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None] + 1e-9
    t = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]])
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9
    return p, np.stack([t[:, 1], -t[:, 0]], 1)


def trace(raw, box, step=2.0):
    """Centre lines of the steepest ground, for cliffs that aren't mapped as walls."""
    X, Z = np.meshgrid(np.arange(box[0], box[2], step), np.arange(box[1], box[3], step))
    gz, gx = np.gradient(gaussian_filter(raw(X, Z), 1.2), step)
    thin = skeletonize(remove_small_objects(np.hypot(gx, gz) > STEEP, max_size=12))
    spots, parts = {tuple(p) for p in np.argwhere(thin)}, []
    for j, i in spots:
        for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
            if (j + dj, i + di) in spots and not (di and dj and ((j + dj, i) in spots or (j, i + di) in spots)):
                parts.append(LineString([(box[0] + i * step, box[1] + j * step), (box[0] + (i + di) * step, box[1] + (j + dj) * step)]))
    out = []
    for l in lines_of(linemerge(unary_union(parts))):
        if l.length > 10:
            p = np.array(l.coords)
            for _ in range(4):
                p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
            out.append(LineString(p).simplify(0.5))
    return out


def smooth(v, weight, across, down, reach, rounds=400):
    """Smooth heights over about `reach` metres on a 1 m grid without mixing the two sides of a break. across and down are 0 where one lies between neighbours."""
    k = reach * reach
    def pull(u):
        r = weight * u
        a = (u[:, 1:] - u[:, :-1]) * across * k
        b = (u[1:] - u[:-1]) * down * k
        r[:, :-1] -= a; r[:, 1:] += a; r[:-1] -= b; r[1:] += b
        return r
    scale = weight.copy()
    scale[:, :-1] += across * k; scale[:, 1:] += across * k; scale[:-1] += down * k; scale[1:] += down * k
    u = v.copy()
    r = weight * v - pull(u); z = r / scale; p = z.copy(); rz = float((r * z).sum())
    for n in range(rounds): # conjugate gradients
        q = pull(p); a = rz / float((p * q).sum()); u += a * p; r -= a * q
        if n % 20 == 0 and np.abs(a * p).max() < 0.002:
            break
        z = r / scale; new = float((r * z).sum()); p = z + (new / rz) * p; rz = new
    print("smoothed in", n, "rounds")
    return u


def main(cache, dem, out):
    d = np.load(dem)
    h, e0, n0 = d["h"].astype(np.float32), float(d["e0"]), float(d["n0"])
    hole = np.isnan(h)
    h = h[tuple(distance_transform_edt(hole, return_distances=False, return_indices=True))]  # carry the shore under the water
    to_grid = Transformer.from_crs("EPSG:4326", "EPSG:28356", always_xy=True)

    def survey(X, Z, blur=0):
        E, N = to_grid.transform(city.ORIGIN[0] + X / city.KX, city.ORIGIN[1] - Z / city.KZ)
        return map_coordinates(gaussian_filter(h, blur / 5) if blur else h, [(n0 - N) / 5 - 0.5, (E - e0) / 5 - 0.5], order=1, mode="nearest") - SEA

    m = 120
    x0, z0 = np.floor(city.x0 - m), np.floor(city.z0 - m)
    w, n = int((city.x1 + m - x0) / TILE) + 1, int((city.z1 + m - z0) / TILE) + 1
    X, Z = np.meshgrid(x0 + np.arange((w - 1) * TILE + 1), z0 + np.arange((n - 1) * TILE + 1))
    R = survey(X, Z).astype(np.float64)

    town = json.load(open(out.replace("ground.json", "city.json")))
    road = unary_union(outlines(town["road"])).buffer(0.5)
    blds = unary_union([p for p, b in zip(outlines([b["r"] for b in town["buildings"]]), town["buildings"]) if b["b"] == 0])
    land = unary_union(outlines(town["land"]))
    area = shapely.box(city.x0, city.z0, city.x1, city.z1)
    rows = lambda name: [(r, shapely.transform(shapely.from_wkb(r["geometry"]), lambda a: np.array([city.to_xy(*p)[:2] for p in a]))) for r in pq.read_table(f"{cache}/{name}.pq").to_pylist()]

    known = np.array([p for ring in [HEADLAND + HEADLAND[:1]] for a, b in zip(ring, ring[1:]) for p in np.linspace(a, b, 8)] + [[*q, y] for c, y in CONTOURS for q in np.array(shapely.segmentize(LineString(c), 4).coords)])
    head = Polygon([p[:2] for p in HEADLAND]); new = shapely.contains_xy(head, X, Z); R[new] = griddata(known[:, :2], known[:, 2], (X[new], Z[new]))
    R[np.isnan(R)] = 2

    # ---------- where the ground breaks ----------
    pit = shapely.box(*PIT)
    def drop(l, reach=REACH - 1):
        p, s = along(l, 2)
        return survey(*(p + s * reach).T) - survey(*(p - s * reach).T)
    built, breaks = [], []
    for r, g in rows("infra"):
        if r["class"] in ("retaining_wall", "wall"):
            for l in lines_of(g.intersection(area.intersection(land))):
                if l.length > 4 and np.median(np.abs(drop(l))) > 0.9:
                    built.append(l)
    built = [l for l in built if not head.buffer(3).contains(l)]
    near = unary_union(built).buffer(5)
    for l in trace(survey, (city.x0, city.z0, city.x1, city.z1)):
        for k in lines_of(l.intersection(land.difference(near).difference(pit).difference(head.buffer(4)))):
            if k.length < 8 or np.median(np.abs(drop(k))) < 2:
                continue
            p = np.array(k.coords)
            inside = shapely.contains_xy(road, p)
            if inside.any(): # a road keeps its full width: the cliff starts at its edge
                q = [np.array(road.boundary.interpolate(road.boundary.project(shapely.Point(a))).coords[0]) if i else a for a, i in zip(p, inside)]
                k = LineString(q)
            breaks.append(k)
    breaks.append(LineString(head.exterior.coords))
    print("walls", len(built), round(sum(l.length for l in built)), "m; cliffs", len(breaks), round(sum(l.length for l in breaks)), "m")
    lines = [(l, 0) for l in built] + [(l, 1) for l in breaks]
    tree = shapely.STRtree([shapely.LineString(s) for l, _ in lines for s in zip(l.coords[:-1], l.coords[1:])])

    def cut(ax, az, bx, bz): # does a break lie between two points?
        hit = np.zeros(ax.size, bool)
        s = shapely.linestrings(np.stack([np.stack([ax.ravel(), az.ravel()], 1), np.stack([bx.ravel(), bz.ravel()], 1)], 1))
        hit[tree.query(s, predicate="intersects")[0]] = True
        return hit.reshape(ax.shape)

    every = unary_union([l for l, _ in lines])
    close = np.zeros(X.shape, bool)
    for l, _ in lines: # only cells near a line need testing
        a = l.bounds; i0, i1, j0, j1 = int(a[0] - x0) - 12, int(a[2] - x0) + 13, int(a[1] - z0) - 12, int(a[3] - z0) + 13
        i0, j0 = max(i0, 0), max(j0, 0); s = np.s_[j0:j1, i0:i1]
        close[s] |= shapely.dwithin(shapely.points(X[s], Z[s]), l, REACH)
    across, down = np.ones((X.shape[0], X.shape[1] - 1)), np.ones((X.shape[0] - 1, X.shape[1]))
    k = close[:, 1:] | close[:, :-1]; across[k] = ~cut(X[:, :-1][k], Z[:, :-1][k], X[:, 1:][k], Z[:, 1:][k])
    k = close[1:] | close[:-1]; down[k] = ~cut(X[:-1][k], Z[:-1][k], X[1:][k], Z[1:][k])
    weight = np.ones(X.shape); weight[close] = 0.02 # smeared by the survey, so lean on what lies further off
    shapely.prepare(blds); weight[shapely.contains_xy(blds, X, Z)] *= 0.05 # guessed under buildings
    weight[(X > PIT[0]) & (X < PIT[2]) & (Z > PIT[1]) & (Z < PIT[3])] = 1e-5
    weight[shapely.dwithin(shapely.points(X, Z), head, 10)] = 1 # these heights are drawn, not smeared
    H = np.maximum(smooth(R, weight, across, down, 9), 0)
    opera = next(b["g"] for b in city.load(cache, "building") if b["name"] == "Sydney Opera House").buffer(12) # modelled with its own podium
    inside = shapely.contains_xy(opera, X, Z); H[inside] = np.minimum(H[inside], 1.5)
    base = H[::TILE, ::TILE]

    def level(x, z): # heights between the 1 m points, never averaged across a break
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)); u, v = np.clip(x - x0, 0, X.shape[1] - 1.001), np.clip(z - z0, 0, X.shape[0] - 1.001); i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
        best, total = np.zeros(x.shape), np.zeros(x.shape); edge = close[j, i] | close[j + 1, i + 1]
        for dj, di, f in ((0, 0, (1 - a) * (1 - b)), (0, 1, a * (1 - b)), (1, 0, (1 - a) * b), (1, 1, a * b)):
            ok = np.ones(x.shape, bool)
            if edge.any():
                ok[edge] = ~cut(x[edge], z[edge], x0 + (i + di)[edge].astype(float), z0 + (j + dj)[edge].astype(float))
            f = (f + 1e-6) * np.where(ok, 1, 1e-6); best += f * H[j + dj, i + di]; total += f
        return best / total

    # ---------- stairs ----------
    stairs = []
    for r, g in rows("seg"):
        if r["class"] != "steps" or g.geom_type != "LineString" or not area.contains(g) or any((q.get("value") or 0) != 0 for q in r["level_rules"] or []) or any("is_tunnel" in (f["values"] or []) or "is_indoor" in (f["values"] or []) for f in r["road_flags"] or []):
            continue
        if g.length < 1 or g.intersection(blds).length > 0.4 * g.length or not land.contains(g):
            continue
        p = np.array(g.coords)[:, :2]
        ends = []
        for a, b in ((p[0], p[1]), (p[-1], p[-2])):
            t = (a - b) / np.linalg.norm(a - b); ends.append(a + t * 0.8)
        lo, hi = level(*np.array(ends).T)
        rise = abs(hi - lo)
        if rise < 0.6:
            continue
        if rise / g.length > 0.8: # the mapped line stops short of a flight this steep: start it further out
            low, more = (0 if lo < hi else -1), rise / 0.8 - g.length
            if more > 5:
                continue
            p[low] += (p[0] - p[1] if low == 0 else p[-1] - p[-2]) / np.linalg.norm(p[0] - p[1] if low == 0 else p[-1] - p[-2]) * more
        name = (r["names"] or {}).get("primary"); wide = next((q["value"] for q in r["width_rules"] or [] if q.get("value")), 3.0 if name else 2.4)
        stairs.append({"g": LineString(p), "lo": float(lo), "hi": float(hi), "w": float(min(8, max(1.6, wide))), "n": name})
    print("stairs", len(stairs), "steepest", max(abs(s["hi"] - s["lo"]) / s["g"].length for s in stairs), sorted({s["n"] for s in stairs if s["n"]}))
    flights = shapely.STRtree([s["g"] for s in stairs])

    def carve(x, z, y): # the ground lies just under the treads
        pts = shapely.points(x, z)
        for q, k in zip(*flights.query(pts, predicate="dwithin", distance=5)):
            s = stairs[k]
            d, long = s["g"].project(pts[q]), s["g"].length
            if 0 < d < long and s["g"].distance(pts[q]) <= s["w"] / 2 + 0.3:
                y[q] = s["lo"] + (s["hi"] - s["lo"]) * d / long - 0.3 * min(1, d * 2, (long - d) * 2)
        return y

    # ---------- detailed tiles ----------
    want = {}
    zone = unary_union([every.buffer(1)] + [s["g"].buffer(s["w"] / 2 + 1) for s in stairs]); shapely.prepare(zone)
    for j in range(n - 1):
        for i in range(w - 1):
            a, b = x0 + i * TILE, z0 + j * TILE
            crossed = zone.intersects(shapely.box(a, b, a + TILE, b + TILE))
            if crossed or close[j * TILE:(j + 1) * TILE + 1, i * TILE:(i + 1) * TILE + 1].any():
                q = np.array([[base[j, i], base[j, i + 1]], [base[j + 1, i], base[j + 1, i + 1]]]); s = np.linspace(0, 1, TILE + 1)
                flat = np.outer(1 - s, (1 - s) * q[0, 0] + s * q[0, 1]) + np.outer(s, (1 - s) * q[1, 0] + s * q[1, 1])
                if crossed or np.abs(flat - H[j * TILE:(j + 1) * TILE + 1, i * TILE:(i + 1) * TILE + 1]).max() > 0.12:
                    want[(i, j)] = True
    keys = sorted(want, key=lambda k: (k[1], k[0])); s = np.arange(FINE + 1) * TILE / FINE
    gx = np.array([x0 + i * TILE + np.tile(s, FINE + 1) for i, j in keys]); gz = np.array([z0 + j * TILE + np.repeat(s, FINE + 1) for i, j in keys])
    T = carve(gx.ravel(), gz.ravel(), level(gx.ravel(), gz.ravel())).reshape(len(keys), FINE + 1, FINE + 1)
    edge = s / TILE
    for k, (i, j) in enumerate(keys): # meet the coarse grid exactly where there is no detailed neighbour
        q = lambda a, b: base[b, a]
        if (i, j - 1) not in want: T[k, 0] = q(i, j) * (1 - edge) + q(i + 1, j) * edge
        if (i, j + 1) not in want: T[k, -1] = q(i, j + 1) * (1 - edge) + q(i + 1, j + 1) * edge
        if (i - 1, j) not in want: T[k, :, 0] = q(i, j) * (1 - edge) + q(i, j + 1) * edge
        if (i + 1, j) not in want: T[k, :, -1] = q(i + 1, j) * (1 - edge) + q(i + 1, j + 1) * edge
    print("tiles", len(keys))

    # ---------- walls to build along the breaks ----------
    walls, gone = [], unary_union([blds.buffer(0.2),] + [s["g"].buffer(s["w"] / 2 + 0.7, cap_style="flat") for s in stairs])
    for l, kind in lines:
        for part in lines_of(l.difference(gone)):
            if part.length < 0.8:
                continue
            p, side = along(part, 3 if kind == 0 else 2.5)
            a, b = level(*(p + side * 1.1).T), level(*(p - side * 1.1).T)
            if np.median(a - b) < 0: # keep the high ground on the left
                p, a, b = p[::-1], b[::-1], a[::-1]
            lo, hi = np.minimum(a, b), np.maximum(a, b)
            for run in np.split(np.arange(len(p)), np.flatnonzero(np.diff((a - b > 0.45).astype(int))) + 1): # drop the stretches that have no step
                if a[run[0]] - b[run[0]] > 0.45 and len(run) > 1:
                    walls.append([kind] + [int(round(v)) for q in run for v in (p[q, 0] * 100, p[q, 1] * 100, lo[q] * 100, hi[q] * 100)])
    print("wall pieces", len(walls), "tallest", max(max(w[4::4][i] - w[3::4][i] for i in range(len(w) // 4)) for w in walls) / 100)

    pack = lambda v: base64.b64encode(np.round(v * 100).astype("<i2").tobytes()).decode()
    X2, Z2 = np.meshgrid(np.arange(-2700, 2851, 40), np.arange(-3500, 2751, 40)); f = np.maximum(survey(X2, Z2, 25), 0)
    json.dump({"core": {"x": float(x0), "z": float(z0), "step": TILE, "w": w, "h": n, "d": pack(base)}, "far": {"x": -2700, "z": -3500, "step": 40, "w": X2.shape[1], "h": X2.shape[0], "d": pack(f)},
               "fine": {"n": FINE, "at": [int(j * w + i) for i, j in keys], "d": pack(T)}, "walls": walls,
               "stairs": [[int(round(s["w"] * 100)), int(round(s["lo"] * 100)), int(round(s["hi"] * 100))] + [int(round(v * 100)) for q in s["g"].coords for v in q[:2]] for s in stairs]}, open(out, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:4])
