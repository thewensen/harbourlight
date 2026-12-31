"""The patterns: what each outfit is made of. Used by build_outfits.py."""
import numpy as np

from build_outfits import ARM_L, ARM_R, BONES, LEG_L, LEG_R, TORSO, Outfit, Shell, bump, linear, noise, ramp, rgb, ridges, unit

SKULL, CHEST = np.array([0, 1.695, 0.052]), {"chest": 1.0}
least = lambda *a: np.minimum.reduce(np.broadcast_arrays(*a))


# ---------- shared cutting ----------


def top(cuff=0.03, hem=0.925, neck=0.0, front=None):
    """Keep the trunk and arms: sleeves end `cuff` metres before the wrist, the trunk ends at height `hem`."""
    def keep(f):
        trunk = f["y"] - hem
        if front is not None:
            trunk = np.minimum(trunk, front(f))
        return least(np.where(f["arm"] > 0.5, f["cuff"] - cuff, trunk), f["neck"] - neck)
    return keep


def legs(hem=0.1, waist=1.0):
    return lambda f: np.where(f["arm"] > 0.5, -1.0, least(waist - f["y"], np.where((f["leg"] > 0.6) & (f["y"] < 0.8), f["y"] - hem, 1.0)))


def creases(sleeve=1.0, body=1.0, hem=0.925, cuff=0.03, leg=0.0, foot=0.1):
    def folds(f, p):
        arm, x, y, z = f["arm"] > 0.5, f["x"], f["y"], f["z"]
        edge = np.where(arm, f["cuff"] - cuff, y - hem)
        h = 0.007 * ridges(edge * 62 + 0.8 * np.sin(f["arm_a"] * 2), x * 16 + z * 11) * bump(edge, 0.07, 0.05) * np.where(arm, sleeve, body)
        h += np.where(arm, 0.0085 * sleeve * ridges(f["arm_k"] * 70 + 0.9 * np.sin(f["arm_a"]), z * 30) * bump(f["arm_k"], 0, 0.085), 0)
        pit = np.minimum(*(np.linalg.norm(p - q, axis=1) for q in ([0.206, 1.33, 0.017], [-0.206, 1.33, 0.017])))
        h += 0.007 * max(sleeve, body) * ridges(pit * 55, y * 9 + z * 14) * bump(pit, 0.06, 0.1)
        h += 0.0032 * body * ridges(x * 21 + y * 15, y * 11 + x * 5) * ~arm
        if leg:
            on = (f["leg"] > 0.5) & (y < 0.86)
            l = 0.007 * ridges(f["leg_k"] * 58 + 1.2 * np.sin(f["leg_a"] + 1), z * 20) * bump(f["leg_k"], 0.02, 0.09) + 0.008 * ridges((y - foot) * 66 + np.sin(f["leg_a"] * 2), x * 18 + z * 14) * bump(y - foot, 0.05, 0.07)
            l += 0.006 * ridges(y * 40 + abs(x) * 60, z * 18) * bump(y, 0.84, 0.05) + 0.0022 * ridges(f["leg_a"] * 3 + y * 9, y * 13)
            h = np.where(on, l * leg, h)
        return h
    return folds


def laces(out, color, n=4, z0=0.155, z1=0.085, half=0.022, puff=0.004):
    """Laces across the top of the shoes."""
    kit = out.kit
    p, w, tri, nn, _ = kit.own["shoes"]
    shoe = Shell(kit, p, p + nn * puff, nn, w, np.ones(len(p)), tri)
    for k in (1, -1):
        mine = p[p[:, 0] * k > 0]
        for i in range(n):
            z = z0 + (z1 - z0) * i / (n - 1)
            near = mine[np.abs(mine[:, 2] - z) < 0.012]
            mid = near[near[:, 1] > near[:, 1].max() - 0.008][:, 0].mean()
            out.parts.strap("linen", shoe, [[mid - half, near[:, 1].max() - 0.004, z], [mid, near[:, 1].max() + 0.004, z + 0.004], [mid + half, near[:, 1].max() - 0.004, z]], 0.008, color, 0.003, 0.001, 0.006, spread=0.01)


def hangs(shell):
    """The trunk, not the arms."""
    return shell.w[:, [BONES.index(b + s) for b in ("arm", "forearm", "hand") for s in "LR"]].sum(1) < 0.3


def strip(d, half, soft=0.0015):
    """1 within `half` metres of a line, with a clean edge."""
    return np.clip((half - np.abs(d)) / soft + 0.5, 0, 1)


def side_line(c):
    """Distance from the side seams of the trunk, and from the outside of the limbs."""
    d = np.abs(((c.turn - 0.25 + 0.5) % 1) - 0.5) * 1.0
    e = np.abs(((c.turn - 0.75 + 0.5) % 1) - 0.5) * 1.0
    return np.minimum(d, e)


def outside(c):
    """How far round from the outer line of an arm or leg, in metres. Arms: the outside; legs: the side stripe."""
    a = np.where(c.x > 0, 0.75, 0.25)
    leg = np.abs(((c.turn - a + 0.5) % 1) - 0.5) * 0.5
    arm = np.abs(((c.turn + 0.5) % 1) - 0.5) * 0.36
    return np.where(c.isl >= LEG_L, leg, arm)


# ---------- shared sewing ----------


def neck_row(profile, gap=0.0, n=64, sink=0.062, shape=None):
    """Rows round the neck. profile: [(out, up)]. gap: how much is left open at the front, in radians each side."""
    a = np.linspace(gap, 2 * np.pi - gap, n + 1)
    if not gap:
        a = a[:-1]
    rows = []
    for k, (o, h) in enumerate(profile):
        ahead = ((1 + np.cos(a)) / 2) ** 1.5
        oo, hh = (o, h) if shape is None else shape(k, a, o, h)
        rows.append(np.stack([np.sin(a) * oo * 1.08, 1.528 + hh - sink * ahead, 0.022 + np.cos(a) * oo], 1))
    return rows


def collar(out, color, gap=0.25, stand=0.035, fall=0.05, spread=0.04, point=0.03, kind="trim", back=1.0):
    """A shirt or coat collar: stands up, turns over, and comes to points at the front."""
    def shape(k, a, o, h):
        front = np.exp(-((np.minimum(a, 2 * np.pi - a) - gap) / 0.45) ** 2)
        t = max(0, k - 3) / 5
        small = back + (1 - back) * front  # how much of the fold is left behind the neck
        return np.where(o > 0.078, 0.078 + (o - 0.078) * small, o) + front * t * point * 0.7, np.where(t > 0, stand + (h - stand) * small, h) - front * t * point
    prof = [(0.066, -0.035), (0.068, 0), (0.07, stand * 0.8), (0.073, stand), (0.078, stand * 0.9), (0.078 + spread * 0.35, stand - fall * 0.35), (0.078 + spread * 0.7, stand - fall * 0.7), (0.078 + spread, stand - fall), (0.076 + spread, stand - fall - 0.004)]
    out.parts.loft(kind, neck_row(prof, gap, shape=shape), {"neck": 0.25, "chest": 0.75}, color)


def band(limb, side, s, n=18):
    """Points round an arm or leg, s metres along it, for a strap to follow."""
    k = 1 if side == "L" else -1
    chain = {"arm": ([0.206, 1.421, 0.017], [0.373, 1.228, 0.014], [0.508, 1.1, 0.204]), "leg": ([0.111, 0.958, -0.01], [0.152, 0.526, 0.026], [0.197, 0.089, 0.014])}[limb]
    a, b, c = (np.array(q) * [k, 1, 1] for q in chain)
    l = np.linalg.norm(b - a)
    d = unit(b - a) if s < l else unit(c - b)
    at = a + d * s if s < l else b + d * (s - l)
    x = unit(np.cross(d, [0, 0.2, 1]))
    y = np.cross(d, x)
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)[:, None]
    return at + (np.cos(t) * x + np.sin(t) * y) * (0.07 if limb == "arm" else 0.1)


def waist(y, n=28, r=(0.17, 0.13), z=0.02):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([np.sin(t) * r[0], np.full(n, y), np.cos(t) * r[1] + z], 1)


def dome(rx, rz, up, base, lift=0.0, tilt=0.0, power=0.8, rows=14, n=40, z=0.0, ridge=None):
    """The crown of a hat: rows from the top down to the band. tilt raises the front."""
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    out = []
    for e in np.linspace(np.pi / 2 - 0.02, 0, rows):
        r, h = np.cos(e) ** power, np.sin(e) ** power
        p = np.stack([np.sin(t) * rx * r, np.full(n, base + up * h), np.cos(t) * rz * r + 0.052 + z], 1)
        p[:, 1] += tilt * np.cos(t) * r * (1 - h * 0.6)
        if ridge is not None:
            p[:, 1] += ridge(t, r)
        out.append(p)
    return out


def shoes(out, color="#222222", sole="#111111", sole_y=0.026, kind="gloss", paint=None, puff=0.0, low=False):
    """The hero's own shoes in another finish, cut cleanly where the sole starts."""
    kit = out.kit
    p, w, tri, n, _ = kit.own["shoes"]
    for lower in (True, False):
        half = Shell(kit, p, p + n * puff, n, w, np.ones(len(p)), tri, (sole_y - p[:, 1]) * (1 if lower else -1))
        if low and not lower:  # below the ankle
            half.cut(0.1 + 0.45 * np.maximum(0, half.p[:, 2]) - half.p[:, 1])
        c = np.tile(linear(sole if lower else color), (len(half.p), 1))
        out.parts.add(kind, half.p, half.w, c if lower or not paint else paint(half.p, half.n, c), half.tri)


# ---------- the outfits ----------


def buster(kit, path):
    """Southerly buster: a bright yellow storm coat with the hood up, and gumboots."""
    o = Outfit(kit, ["hoodie", "cord", "shoes", "jeans"])
    Y, D = "#f2b90f", "#c98f06"
    coat = kit.shell(top(0.035, 0.93, 0.0), lambda f: np.where(f["arm"] > 0.5, 0.016 + 0.01 * ramp(0.3, 0, f["cuff"]), 0.024 + 0.018 * ramp(1.25, 1.0, f["y"])), creases(1.15, 0.8, 0.8, 0.035), 9)
    coat.skirt(0.27, 0.085)
    coat.settle(ramp(1.06, 0.98, coat.p[:, 1]) * ramp(0.76, 0.84, coat.p[:, 1]) * (np.abs(coat.p[:, 0]) < 0.24) * hangs(coat), 30)
    o.sew(coat, True)
    # the hood, up
    n, rows = 48, []
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for b in np.linspace(0, 1, 22):
        r = np.sqrt(max(0, 1 - max(0, (b - 0.35) / 0.65) ** 2.2))
        snug = 0.84 + 0.16 * min(1, b * 3.5)
        x, y = np.sin(t) * 0.108 * snug * r, np.cos(t) * (0.128 + 0.016 * np.maximum(0, -np.cos(t))) * (0.93 + 0.07 * min(1, b * 4)) * r
        peak, chin = np.maximum(0, np.cos(t)) ** 2, np.maximum(0, -np.cos(t)) ** 2
        z = 0.142 - b * 0.255 + peak * 0.03 * (1 - b) - chin * 0.05 * (1 - b)
        rows.append(np.stack([x, 1.692 + y - 0.035 * b ** 3 + 0.005 * np.sin(b * 17 + np.sin(t) * 3) + 0.004 * bump(np.sin(t), 0, 0.12) * np.cos(t), z], 1))
    o.parts.loft("wax", [rows[2] * [0.96, 1, 1] - [0, 0.006, 0], rows[0] * [0.96, 1, 1]] + rows, {"head": 1}, Y, closed=True)
    o.parts.loft("wax", neck_row([(0.08, 0.12), (0.087, 0.08), (0.092, 0.04), (0.098, 0.01), (0.11, -0.02), (0.12, -0.05), (0.115, -0.07)], 0, sink=0.045, shape=lambda k, a, r, h: (r * (0.92 - 0.1 * np.cos(a)), h - 0.03 * (k < 2) * (1 + np.cos(a)) / 2) if k < 4 else (r * (0.92 - 0.24 * np.maximum(0, np.cos(a)) + 0.02), h)), {"neck": 0.5, "chest": 0.5}, Y, closed=True)
    # storm flap, poppers and pocket flaps
    o.parts.strap("wax", coat, [[0.012, y, 0.16] for y in (1.42, 1.3, 1.2, 1.1, 1.0, 0.95)], 0.062, lambda s, u: D if abs(u) > 0.95 else Y, 0.005)
    for y in (1.38, 1.27, 1.16, 1.05, 0.955):
        o.parts.button("metal", coat, [0.012, y, 0.17], 0.0085, "#d8d8d2", 0.012)
    for s in (1, -1):
        o.parts.strap("wax", coat, [[s * 0.075, 0.985, 0.15], [s * 0.115, 0.98, 0.13], [s * 0.15, 0.975, 0.09]], 0.048, lambda q, u: D if u > 0.9 else Y, 0.006)
    o.jeans(0.26)
    boots(o, "#1e4a3c", "#d9d2bd", 0.34, True)

    def paint(c):
        c.fill(Y)
        c.grain(0.09, 0.03)
        c.fill("#d99f0a", 0.5 * ramp(0.72, 0.64, c.y) * (c.isl == TORSO))
        c.line(np.where(c.isl == TORSO, side_line(c), 1), 0.004, 0.75, 0.002)
        c.line(np.where(c.isl != TORSO, c.f["cuff"] - 0.06, 1), 0.004, 0.75, 0.002)
        c.line(np.where((c.isl == TORSO) & (c.z < 0.01), c.y - 1.31, 1), 0.006, 0.7, 0.003)
        band = np.where(c.isl == TORSO, strip(c.y - 1.12, 0.02), strip(c.f["cuff"] - 0.13, 0.02))
        c.fill("#dfe3e2", band)
        c.h += band * 0.0006
    o.save(path, [(paint, {"rough": 0.32})], wax={"rough": 0.32}, metal={"rough": 0.3, "metal": 0.7}, rubber={"rough": 0.38})


def boots(o, color, sole, height, wide):
    """Boots: the hero's shoes, thicker, with a shaft."""
    kit = o.kit
    shoes(o, color=color, sole=sole, sole_y=0.03, kind="rubber", puff=0.004)
    shaft = kit.shell(lambda f: np.where(f["arm"] > 0.5, -1.0, least(height - f["y"], f["y"] - 0.07)), lambda f: (0.016) + (0.026 if wide else 0.008) * ramp(0.12, 0.3, f["y"]), lambda f, p: 0.003 * ridges(f["y"] * 60, f["leg_a"] * 2) * bump(f["y"], 0.13, 0.05), 6).hem(0.004, 0.03)
    o.parts.add("rubber", shaft.p, shaft.w, linear(color) * np.where(shaft.p[:, 1:2] > height - 0.02, 1.5, 1.0), shaft.tri)
    return shaft


OUTFITS = {"buster": buster}


def shell_suit(kit, path):
    """Saturday at Paddy's: a crinkly 90s tracksuit in three colours, a bucket hat and big white trainers."""
    o = Outfit(kit, ["hoodie", "cord", "jeans", "shoes"], (1.755, 1.70))
    TEAL, PURPLE, PINK, WHITE = "#0f9c9a", "#4a2c86", "#e8508a", "#efeee8"
    pants = o.sew(kit.shell(legs(0.075, 0.99), lambda f: 0.014 + 0.018 * ramp(0.75, 0.3, f["y"]) * ramp(0.085, 0.16, f["y"]), creases(leg=1.2, foot=0.075), 6))
    jacket = o.sew(kit.shell(top(0.035, 0.935, -0.01), lambda f: np.where(f["arm"] > 0.5, 0.008 + 0.022 * ramp(0.02, 0.1, f["cuff"] - 0.035) * ramp(0.62, 0.3, f["cuff"]) + 0.006, 0.012 + 0.024 * ramp(0.0, 0.08, f["y"] - 0.935) * ramp(1.45, 1.1, f["y"]) + 0.006 * ramp(1.2, 1.0, f["y"])), creases(1.5, 1.7, 0.935, 0.035), 6))
    o.parts.loft("shiny", neck_row([(0.092, -0.045), (0.082, -0.01), (0.078, 0.025), (0.077, 0.05), (0.074, 0.054), (0.071, 0.04), (0.069, 0.0)], 0.16), {"neck": 0.4, "chest": 0.6}, PURPLE)
    o.parts.strap("metal", jacket, [[0, y, 0.17] for y in (1.475, 1.43, 1.35, 1.25, 1.15, 1.05, 0.96)], 0.011, "#c9c9c4", 0.003)
    o.parts.tube("metal", [[0, 1.432, 0.128], [0, 1.42, 0.139], [0, 1.405, 0.145]], 0.0035, CHEST, "#dcdcd6")
    # bucket hat
    crown = dome(0.091, 0.113, 0.074, 1.728, power=0.58, rows=12, tilt=0.012, z=-0.006)
    brim = [np.stack([np.sin(t) * (0.09 + b * 0.055), np.full(40, 1.728 - 0.042 * b ** 0.9) + 0.012 * np.cos(t) + 0.004 * np.sin(t * 3) * b, np.cos(t) * (0.112 + b * 0.055) + 0.046], 1) for t in [np.linspace(0, 2 * np.pi, 40, endpoint=False)] for b in (0, 0.2, 0.4, 0.6, 0.8, 1, 1.0, 0.8, 0.5, 0.0)]
    for r in brim[6:]:
        r[:, 1] -= 0.004
    rows = np.array(crown + brim)
    c = np.tile(linear(TEAL), (len(rows), 40, 1))
    c[len(crown) - 2:len(crown)] = linear(PURPLE)
    c[len(crown) + 5:len(crown) + 7] = linear(PINK)
    o.parts.loft("knit", rows, {"head": 1}, c, closed=True, face=np.vstack([unit(r - [0, 1.70, 0.05]) for r in rows]))

    def trainers(p, n, c):
        c[(p[:, 1] > 0.05) & (np.abs(n[:, 0]) > 0.5) & (p[:, 2] < 0.1)] = linear(TEAL)
        c[(p[:, 1] > 0.075) & (p[:, 2] < 0.0)] = linear(PURPLE)
        return c
    shoes(o, WHITE, "#f7f6f2", 0.034, "rubber", trainers, 0.005)
    laces(o, PINK, puff=0.005)

    def nylon(c):
        c.h -= 0.0009 * np.abs(noise(c.P + 3, 0.014)) + 0.001 * np.abs(noise(c.P * [1, 0.6, 1], 0.026)) ** 0.7
        c.color *= (1 + 0.04 * noise(c.P + 9, 0.02))[..., None]

    def paint_pants(c):
        c.fill(PURPLE)
        d = outside(c)
        c.fill(TEAL, (c.isl >= LEG_L) * strip(d, 0.045))
        c.fill(WHITE, (c.isl >= LEG_L) * strip(np.abs(d) - 0.05, 0.005))
        c.line(np.where(c.isl >= LEG_L, c.y - 0.125, 1), 0.004)
        nylon(c)

    def paint_top(c):
        c.fill(TEAL)
        slope = np.where(c.isl == TORSO, c.y - 1.24 - 0.55 * np.abs(c.x) * np.where(c.z > 0.01, 1, 0.4), c.f["arm_s"] * -1 + 0.17)
        c.fill(PURPLE, np.clip(slope / 0.0015 + 0.5, 0, 1))
        c.fill(PINK, strip(slope + 0.024, 0.026))
        c.fill(WHITE, strip(slope + 0.054, 0.005))
        c.line(slope, 0.003)
        rib = np.where(c.isl == TORSO, 0.98 - c.y, 0.075 - c.f["cuff"])
        c.fill(PURPLE, np.clip(rib / 0.0015, 0, 1))
        c.h += 0.0012 * np.sin(c.turn * 2 * np.pi * np.where(c.isl == TORSO, 170, 48)) * (rib > 0)
        c.line(np.where((c.isl == TORSO) & (np.abs(c.x) > 0.075) & (np.abs(c.x) < 0.14) & (c.z > 0), (c.y - 1.06) - (np.abs(c.x) - 0.1) * 1.4, 1), 0.005, 0.55)
        nylon(c)
    o.save(path, [(paint_pants, {"rough": 0.42}), (paint_top, {"rough": 0.42})], shiny={"rough": 0.42}, metal={"rough": 0.3, "metal": 0.8}, knit={"rough": 0.9}, linen={"rough": 0.95}, rubber={"rough": 0.5})


def bondi(kit, path):
    """Bondi to Bronte: an open shirt printed with banksias, a singlet, board shorts, thongs, a towel and zinc on the nose."""
    o = Outfit(kit, ["hoodie", "cord", "jeans", "shoes", "skin"])
    shorts = o.sew(kit.shell(legs(0.54, 0.985), lambda f: 0.012 + 0.032 * ramp(0.9, 0.56, f["y"]), creases(leg=0.7, foot=0.54), 5, 1))
    vest = o.sew(kit.shell(lambda f: least(f["y"] - 0.93, 0.4 - f["arm"], f["neck"] - 0.075 + 0.05 * (f["z"] < 0)), lambda f: 0.006 + 0.004 * ramp(1.2, 1, f["y"]), None, 3, 1))
    shirt = o.sew(kit.shell(top(0.345, 0.895, 0.005, lambda f: np.where(f["z"] > 0.02, np.abs(f["x"]) - 0.045 - 0.035 * ramp(1.3, 0.95, f["y"]), 1)), lambda f: np.where(f["arm"] > 0.5, 0.02 + 0.016 * ramp(0.5, 0.36, f["cuff"]), 0.02 + 0.022 * ramp(1.3, 0.95, f["y"])), creases(0.6, 1.0, 0.895, 0.345), 9))
    collar(o, "#f3e3c4", 0.62, 0.02, 0.05, 0.05, 0.04, "linen", back=0.25)
    # towel round the neck
    path3 = [[0.105, 1.12, 0.17], [0.1, 1.22, 0.17], [0.092, 1.34, 0.15], [0.09, 1.44, 0.1], [0.095, 1.5, 0.03], [0.07, 1.5, -0.05], [0, 1.49, -0.08], [-0.07, 1.5, -0.05], [-0.095, 1.5, 0.03], [-0.09, 1.44, 0.1], [-0.092, 1.34, 0.15], [-0.1, 1.24, 0.17], [-0.105, 1.18, 0.17]]
    stripes = lambda s, u: "#f6f1e4" if (s * 100) % 9 < 5.4 else "#e2583e" if (s * 100) % 18 < 9 else "#1f8a94"
    o.parts.strap("linen", shirt, path3, 0.085, stripes, 0.01, 0.006, 0.008, spread=0.03)
    # thongs, feet and skin
    o.skin(lambda f, w: (f["arm"] > 0.4) | (f["y"] > 1.3) | (f["y"] < 0.62) | ((f["y"] > 1.2) & (f["z"] > 0)))
    thongs(o, "#e9c23b", "#1f8a94")
    nose = kit_patch(kit, [0, 1.664, 0.185], 0.024)
    o.parts.add("linen", nose[0], nose[1], "#f7f7f2", nose[2])

    def paint_shorts(c):
        c.fill("#12465a")
        w = 0.03 * np.sin(c.turn * 2 * np.pi * 2 + 0.6)
        for at, col in ((0.66, "#e2583e"), (0.695, "#f0b23c"), (0.73, "#f3e3c4")):
            c.fill(col, (c.isl >= LEG_L) * strip(c.y - at - w, 0.0178))
        c.line(np.where(c.isl >= LEG_L, c.y - 0.565, 1), 0.003, 0.8, 0.001)
        c.fill("#f3e3c4", (c.isl == TORSO) * strip(c.y - 0.965, 0.02))
        c.twill(0.004, 0.0002, 0.03)

    def paint_vest(c):
        c.fill("#eeece6")
        c.h += 0.0006 * np.sin(c.turn * 2 * np.pi * 190)
        c.grain(0.06, 0.02)

    def paint_shirt(c):
        c.fill("#f3e3c4")
        rng = np.random.default_rng(3)
        pts = shirt.rest[rng.permutation(len(shirt.rest))]
        spots = []
        for p in pts:  # evenly scattered, none too close
            if all(np.linalg.norm(p - q) > 0.074 for q in spots):
                spots.append(p)
        for i, p in enumerate(spots):
            n = shirt.n[np.argmin(np.linalg.norm(shirt.rest - p, axis=1))]
            u = unit(np.cross([0, 1, 0.001], n))
            v = np.cross(n, u)
            a0 = rng.uniform(-0.7, 0.7)
            u, v = u * np.cos(a0) + v * np.sin(a0), v * np.cos(a0) - u * np.sin(a0)
            d = c.P - p
            near = np.linalg.norm(d, axis=-1) < 0.06
            X, Y = d @ u, d @ v
            for k in (-3, -2, -1, 1, 2, 3):  # saw-toothed leaves round the flower
                a = k * 0.5
                lx, ly = X * np.cos(a) - (Y + 0.012) * np.sin(a), X * np.sin(a) + (Y + 0.012) * np.cos(a)
                wide = 0.0052 * np.sin(np.clip(ly / 0.05, 0, 1) * np.pi) ** 0.6 * (1 + 0.35 * np.sign(np.sin(ly * 1100)))
                c.fill("#2f6b4c" if k % 2 else "#4d8a5b", near * (ly > 0) * (ly < 0.05) * strip(lx, wide, 0.0012))
                c.fill("#a9c98f", near * (ly > 0) * (ly < 0.045) * strip(lx, 0.0006, 0.0008))
            cone = (X / 0.0135) ** 2 + ((Y - 0.012) / 0.03) ** 2  # the flower: a fat upright brush
            col = ("#e2583e", "#f0a72e")[i % 2]
            c.fill(col, near * np.clip((1 - cone) * 6, 0, 1))
            c.fill("#fbe08a", near * np.clip((1 - cone) * 6, 0, 1) * (np.sin(X * 1500 + Y * 900) > 0.35) * (np.sin(Y * 1300 - X * 700) > 0.0))
        c.grain(0.05, 0.02)
        c.twill(0.003, 0.0001, 0.02)
    o.save(path, [(paint_shorts, {"rough": 0.75}), (paint_vest, {"rough": 0.95, "size": 256}), (paint_shirt, {"rough": 0.85})], linen={"rough": 0.95}, rubber={"rough": 0.6})


def kit_patch(kit, at, r):
    """A thin layer over the skin near a point."""
    faces = [[v for v, _ in f] for g, f in kit.body.faces if g == "body"]
    ids = np.array(faces)
    c = kit.v[ids].mean(1) - at
    ids = ids[(np.abs(c[:, 0]) < r * 0.5) & (np.abs(c[:, 1]) < r) & (c[:, 2] > -r)]
    used, q = np.unique(ids, return_inverse=True)
    q = q.reshape(-1, 4)
    tri = np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    from build_outfits import vertex_normals
    p = kit.v[used]
    return p + vertex_normals(p, tri) * 0.0009, kit.weights(used), tri


def thongs(o, sole, strap):
    """Rubber thongs: a sole the shape of the foot, and a strap between the toes."""
    kit = o.kit
    feet = np.array([v for v in np.unique([v for g, f in kit.body.faces if g == "body" for v, _ in f]) if kit.v[v][1] < 0.06])
    P = kit.v[feet]
    for k in (1, -1):
        p = P[P[:, 0] * k > 0]
        zs = np.linspace(p[:, 2].min() - 0.004, p[:, 2].max() + 0.004, 26)
        left, right = [], []
        for z in zs:
            near = p[np.abs(p[:, 2] - np.clip(z, p[:, 2].min() + 0.012, p[:, 2].max() - 0.012)) < 0.014]
            m, h = (near[:, 0].min() + near[:, 0].max()) / 2, (near[:, 0].max() - near[:, 0].min()) / 2 + 0.006
            end = min(z - zs[0], zs[-1] - z)
            h *= np.sqrt(np.clip(1 - (1 - min(1, end / 0.035)) ** 2, 0.0, 1))
            left.append(m - h); right.append(m + h)
        smooth = lambda a: np.convolve(np.pad(a, 2, "edge"), np.ones(5) / 5, "valid")
        left, right = smooth(left), smooth(right)
        low = p[:, 1].min()
        w = np.zeros((len(zs), len(BONES)))
        s = "L" if k > 0 else "R"
        toe = ramp(0.1, 0.17, zs)
        w[:, BONES.index("foot" + s)], w[:, BONES.index("toe" + s)] = 1 - toe, toe
        ring = [(0.0, low - 0.017), (0.94, low - 0.017), (1.0, low - 0.012), (1.0, low - 0.002), (0.95, low + 0.002), (0.0, low + 0.002)]
        rows = np.array([[[(a + b) / 2 + (b - a) / 2 * e * g, y, z] for g in (1, -1) for e, y in (ring if g > 0 else ring[::-1])] for a, b, z in zip(left, right, zs)])
        dark = np.array([[linear(strap) if y < low - 0.008 else linear(sole) for g in (1, -1) for e, y in (ring if g > 0 else ring[::-1])] for _ in zs])
        o.parts.loft("rubber", rows, np.repeat(w, 12, 0), dark, closed=True)
        # the strap: from between the toes to each side
        top_y = lambda x, z: max([q[1] for q in p if abs(q[0] - x) < 0.012 and abs(q[2] - z) < 0.014] + [low + 0.02])
        mid = lambda z: (np.interp(z, zs, left) + np.interp(z, zs, right)) / 2
        z0 = zs[-1] - 0.05
        x0 = mid(z0) - k * 0.018
        for end in (left, right):
            line = [[x0, low + 0.008, z0 + 0.002], [x0, top_y(x0, z0) + 0.006, z0 - 0.008]]
            for t in (0.3, 0.6, 0.85):
                z = z0 - t * 0.1
                x = x0 + (np.interp(z, zs, end) - x0) * t
                line.append([x, top_y(x, z) + 0.004, z])
            line.append([np.interp(z0 - 0.1, zs, end), low + 0.002, z0 - 0.1])
            from build_outfits import curve
            c = curve(np.array(line), 0.008)
            t = ramp(0.1, 0.17, c[:, 2])
            ws = np.zeros((len(c), len(BONES)))
            ws[:, BONES.index("foot" + s)], ws[:, BONES.index("toe" + s)] = 1 - t, t
            o.parts.tube("rubber", c, np.linspace(0.0035, 0.006, len(c)), ws, strap)


OUTFITS |= {"paddys": shell_suit, "bondi": bondi}


def racer(kit, path):
    """Topside's fastest: a hooped jersey, a cap with the peak turned up, a satchel, cut-off shorts and long striped socks."""
    o = Outfit(kit, ["hoodie", "cord", "jeans", "shoes", "skin"], (1.762, 1.70))
    GREEN, CREAM, INK, BAG = "#1d6b50", "#efe6d2", "#2b2f36", "#d8622a"
    shorts = o.sew(kit.shell(legs(0.565, 0.985), lambda f: 0.01 + 0.016 * ramp(0.9, 0.58, f["y"]), creases(leg=0.8, foot=0.565), 5, 1))
    jersey = o.sew(kit.shell(top(0.34, 0.93, -0.006), lambda f: np.where(f["arm"] > 0.5, 0.011, 0.012 + 0.008 * ramp(1.3, 1.0, f["y"])), creases(0.5, 0.7, 0.93, 0.34), 5))
    o.skin(lambda f, w: (f["arm"] > 0.4) | (f["y"] > 1.38) | (f["y"] < 0.66) & (f["y"] > 0.3))
    socks = kit.shell(lambda f: np.where(f["arm"] > 0.5, -1.0, least(0.42 - f["y"], f["y"] - 0.05)), lambda f: 0.003 + 0.003 * ramp(0.12, 0.2, f["y"]), None, 2, 1).hem(0.003, 0.01)
    for lo, hi, col in ((0, 0.33, CREAM), (0.33, 0.352, GREEN), (0.352, 0.37, CREAM), (0.37, 0.392, BAG), (0.392, 9, CREAM)):
        part = socks.copy()
        part.cut(part.p[:, 1] - lo)
        part.cut(hi - part.p[:, 1])
        o.parts.add("linen", part.p, part.w, linear(col), part.tri)
    shoes(o, INK, "#efe6d2", 0.026, "rubber", puff=0.006, low=True)
    laces(o, CREAM, puff=0.006)
    # the cap
    crown = dome(0.087, 0.108, 0.086, 1.722, power=0.72, rows=14, tilt=0.016, z=-0.004)
    band_ = [np.stack([crown[-1][:, 0] * k, crown[-1][:, 1] - d, (crown[-1][:, 2] - 0.05) * k + 0.05], 1) for k, d in ((1.012, 0.0), (1.012, 0.016), (0.985, 0.016), (0.97, 0))]
    rows = np.array(crown + band_)
    t = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    c = np.tile(linear(CREAM), (len(rows), 40, 1))
    c[len(crown):] = linear(INK)
    stripe = np.abs(rows[:, :, 0]) < 0.017
    c[:len(crown)][stripe[:len(crown)]] = linear(GREEN)
    o.parts.loft("linen", rows, {"head": 1}, c, closed=True)
    peak = []
    for b in np.linspace(0, 1, 7):  # turned up, the way couriers wear it
        a = np.linspace(-0.95, 0.95, 21)
        long = np.cos(a / 0.95 * np.pi / 2) ** 0.6
        peak.append(np.stack([np.sin(a) * 0.09, 1.722 + 0.012 * np.cos(a) - 0.008 + b * long * 0.048, 0.049 + np.cos(a) * 0.112 + b * long * 0.024], 1))
    flip = [r + [0, 0.002, -0.003] for r in peak[::-1]]
    face = lambda rs, k: np.vstack([np.tile([0, -0.5 * k, 1.0 * k], (21, 1)) for _ in rs])
    o.parts.loft("linen", peak, {"head": 1}, np.tile(linear(GREEN), (7, 21, 1)), face=face(peak, 1))
    o.parts.loft("linen", flip, {"head": 1}, np.tile(linear(CREAM), (7, 21, 1)), face=face(flip, -1))
    # the satchel: low on the back, so a parcel still fits above it
    strap = [[-0.13, 1.02, -0.1], [-0.17, 1.1, 0.0], [-0.12, 1.2, 0.13], [-0.02, 1.32, 0.16], [0.06, 1.41, 0.12], [0.112, 1.475, 0.02], [0.112, 1.42, -0.08], [0.1, 1.28, -0.12], [0.11, 1.12, -0.12], [0.11, 1.05, -0.12]]
    P, N, W = o.parts.strap("leather", jersey, strap, 0.034, lambda s, u: "#2b2f36" if abs(u) < 0.9 else "#15171b", 0.004, 0.004, spread=0.02)
    o.parts.ball("metal", P[len(P) // 3] + N[len(P) // 3] * 0.008, [0.022, 0.017, 0.006], W[len(P) // 3], "#b9bcc0")
    satchel(o, jersey, [0.0, 1.0, -0.15], (0.32, 0.2, 0.085), BAG, INK, CREAM)

    def paint_shorts(c):
        c.fill("#3b4250")
        c.twill(0.009, 0.0002, 0.03)
        c.grain(0.05, 0.05)
        c.line(np.where(c.isl >= LEG_L, c.y - 0.59, 1), 0.003, 0.7, 0.001, 0.004)
        c.line(np.where(c.isl >= LEG_L, outside(c), 1), 0.003, 0.7, 0.001, 0.004)

    def paint(c):
        c.fill(CREAM)
        for at in (1.30, 1.225, 1.15):
            c.fill(GREEN if at != 1.225 else INK, np.where(c.isl == TORSO, strip(c.y - at, 0.024), 0))
        c.fill(INK, np.where(c.isl != TORSO, np.clip((0.375 - c.f["cuff"]) / 0.0015, 0, 1), 0))
        c.fill(GREEN, np.where(c.isl != TORSO, strip(c.f["cuff"] - 0.4, 0.012), 0))
        c.fill(INK, np.where(c.isl == TORSO, np.clip((0.96 - c.y) / 0.0015, 0, 1), 0))
        c.fill(INK, np.clip((0.012 - c.f["neck"]) / 0.0015, 0, 1))
        c.h += 0.0004 * np.sin(c.turn * 2 * np.pi * 220)
        c.grain(0.05, 0.03)
        c.line(np.where(c.isl == TORSO, side_line(c), 1), 0.003, 0.8)
        for k in (-1, 1):
            c.line(np.where((c.isl == TORSO) & (c.z < 0) & (c.y < 1.14), c.x - k * 0.05, 1), 0.003, 0.8)
    o.save(path, [(paint_shorts, {"rough": 0.9, "size": 512}), (paint, {"rough": 0.85})], linen={"rough": 0.9}, rubber={"rough": 0.45}, leather={"rough": 0.6}, metal={"rough": 0.35, "metal": 0.8})


def satchel(o, shell, at, size, color, flap, badge):
    """A courier's bag against the back."""
    (w, h, d), P = size, None
    p, n, W = shell.near(np.array(at))
    c, back = p[0] - [0, 0, 0.004], np.array([0, 0, -1.0])
    t = np.linspace(0, 2 * np.pi, 44, endpoint=False)
    soft = lambda a, k: np.sign(a) * np.abs(a) ** k
    rows = []
    for z, s in ((0, 0.9), (0.0, 0.97), (0.2, 1.0), (0.75, 1.0), (0.95, 0.95), (1.0, 0.86), (1.0, 0.0)):
        rows.append(np.stack([c[0] + soft(np.sin(t), 0.35) * w / 2 * s, c[1] + soft(np.cos(t), 0.35) * h / 2 * s - 0.012 * z * (np.cos(t) < 0), c[2] - z * d - 0.0 * t], 1))
    curve_ = lambda r: r + np.stack([np.zeros(len(r)), np.zeros(len(r)), 0.9 * r[:, 0] ** 2 * 1.6], 1)  # wraps round the back
    o.parts.loft("leather", [curve_(r) for r in rows], W[0], color, closed=True)
    u, v = np.meshgrid(np.linspace(-1, 1, 25), np.linspace(0, 1, 16))
    y = c[1] + h / 2 + 0.006 - np.maximum(0, v - 0.35) / 0.65 * h * 0.62
    z = c[2] - np.minimum(1, v / 0.35) * (d + 0.004) - 0.005 * (v > 0.3)
    edge = 1 - 0.06 * ramp(0.85, 1, v)
    g = np.stack([c[0] + u * w / 2 * 1.03 * edge, y - 0.006 * (np.abs(u) > 0.97), z], -1)
    g = np.array([curve_(r) for r in g])
    col = np.where((np.abs(np.abs(u) - 0.55) < 0.06)[..., None], linear(badge), linear(flap))
    o.parts.loft("leather", g, W[0], col, face=np.tile([0, 0.3, -1.0], (g.shape[0] * g.shape[1], 1)))


def black_tie(kit, path):
    """Opening night: a dinner suit, for the sails of the Opera House."""
    o = Outfit(kit, ["hoodie", "cord", "jeans", "shoes"])
    BLACK, SATIN, WHITE = "#17181d", "#0b0b0e", "#f3f1ec"
    pants = o.sew(kit.shell(legs(0.07, 0.99), lambda f: 0.012 + 0.018 * ramp(0.8, 0.12, f["y"]), creases(leg=0.6, foot=0.07), 8, 1))
    shirt = o.sew(kit.shell(lambda f: least(np.where(f["arm"] > 0.5, np.minimum(f["cuff"] - 0.022, 0.12 - f["cuff"]), least(f["y"] - 1.0, 0.11 - np.abs(f["x"]), f["z"] - 0.02)), f["neck"] + 0.005), lambda f: np.where(f["arm"] > 0.5, 0.009, 0.007), None, 4, 1))
    vee = lambda f: np.where(f["z"] > 0.0, np.abs(f["x"]) - 0.082 * ramp(1.09, 1.4, f["y"]) - 0.045 * ramp(1.01, 0.9, f["y"]) - 0.0, 1)
    jacket = o.sew(kit.shell(top(0.045, 0.86, 0.005, vee), lambda f: np.where(f["arm"] > 0.5, 0.014 + 0.004 * ramp(0.3, 0.05, f["cuff"]), 0.017 + 0.012 * ramp(1.02, 0.88, f["y"]) + 0.006 * bump(f["y"], 1.42, 0.05)), creases(0.75, 0.3, 0.86, 0.045), 12))
    jacket.settle(ramp(1.02, 0.95, jacket.p[:, 1]) * (jacket.p[:, 2] < 0.03) * hangs(jacket), 24)
    lapels(o, jacket, SATIN)
    collar(o, SATIN, 1.4, 0.03, 0.05, 0.022, 0.0, "satin")
    collar(o, WHITE, 0.2, 0.04, 0.038, 0.012, 0.018, "linen", back=0.1)
    # bow tie
    neck = np.array([0, 1.462, 0.121])
    for k in (1, -1):
        t = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        rows = [np.stack([np.full(20, neck[0] + k * x), neck[1] + np.cos(t) * hh + 0.0015 * np.sin(t * 5) * (x > 0.01), neck[2] + np.sin(t) * dd + 0.004 - x * x * 5], 1) for x, hh, dd in ((0.004, 0.006, 0.006), (0.012, 0.011, 0.009), (0.026, 0.019, 0.010), (0.042, 0.024, 0.008), (0.05, 0.024, 0.006), (0.051, 0.02, 0.002))]
        o.parts.loft("satin", rows, {"neck": 0.35, "chest": 0.65}, SATIN, closed=True)
    o.parts.ball("satin", neck + [0, 0, 0.006], [0.0085, 0.0105, 0.009], {"neck": 0.35, "chest": 0.65}, SATIN)
    for y in (1.4, 1.34, 1.28, 1.22):
        o.parts.button("satin", shirt, [0, y, 0.16], 0.0048, "#101014", 0.004)
    o.parts.button("satin", jacket, [0.012, 1.035, 0.16], 0.0085, "#101014", 0.006)
    for s in (1, -1):
        for i in range(3):
            q = band("arm", "L" if s > 0 else "R", 0.445 - i * 0.017)
            o.parts.button("satin", jacket, q[2], 0.0055, "#101014", 0.004)
    # a white handkerchief
    P, N, W = jacket.near([0.128, 1.295, 0.12])
    for dx, up in ((-0.012, 0.018), (0.0, 0.026), (0.012, 0.017)):
        b = P[0] + N[0] * 0.003 + np.array([dx, 0, 0])
        o.parts.loft("linen", [[b + [-0.009, -0.004, 0], b + [0, -0.004, 0.002], b + [0.009, -0.004, 0]], [b + [-0.004, up * 0.6, 0], b + [0, up * 0.6, 0.002], b + [0.004, up * 0.6, 0]], [b + [-0.0004, up, 0], b + [0, up, 0], b + [0.0004, up, 0]]], W[0], WHITE, face=np.tile(N[0], (9, 1)))
    shoes(o, "#0d0d10", "#0a0a0c", 0.02, "gloss", low=True)
    laces(o, "#17171b", 3, puff=0.0)

    def wool(c):
        c.fill(BLACK)
        c.twill(0.0028, 0.0001, 0.05)
        c.grain(0.04, 0.04)

    def paint_pants(c):
        wool(c)
        c.fill("#050507", (c.isl >= LEG_L) * strip(outside(c), 0.011))

    def paint_shirt(c):
        c.fill(WHITE)
        pleat = (c.isl == TORSO) * (np.abs(c.x) > 0.016)
        c.h += pleat * 0.0016 * (((np.abs(c.x) / 0.011) % 1))
        c.color *= (1 - 0.12 * pleat * bump((np.abs(c.x) / 0.011) % 1, 0.02, 0.12))[..., None]

    def paint_jacket(c):
        wool(c)
        t = c.isl == TORSO
        c.line(np.where(t & (c.z < 0), c.x, 1), 0.003, 0.6)
        c.line(np.where(t & (c.z < 0.02), np.abs(np.abs(c.x) - 0.095 - 0.03 * ramp(1.1, 1.4, c.y)), 1), 0.003, 0.6)
        flap = t & (c.z > 0) & (np.abs(c.x) > 0.075) & (np.abs(c.x) < 0.165)
        c.line(np.where(flap, c.y - 1.0, 1), 0.007, 0.4, 0.002)
        c.line(np.where(t & (c.x > 0.066) & (c.x < 0.13) & (c.z > 0), c.y - 1.295 - 0.12 * (c.x - 0.095), 1), 0.009, 0.4, 0.002)
    o.save(path, [(paint_pants, {"rough": 0.85, "size": 512}), (paint_shirt, {"rough": 0.8, "size": 512}), (paint_jacket, {"rough": 0.8})], satin={"rough": 0.28}, linen={"rough": 0.85}, gloss={"rough": 0.14})


def lapels(o, jacket, color, kind="satin", wide=0.062, low=1.085, high=1.465, inner=None):
    """Lapels folded back along the opening of a jacket."""
    inner = inner or (lambda y: 0.082 * ramp(1.09, 1.4, y))
    for k in (1, -1):
        rows, norms, ws = [], [], []
        for y in np.linspace(low, high, 30):
            t = (y - low) / (high - low)
            w = wide * np.sin(np.clip(t * 1.12, 0, 1) * np.pi / 2) ** 0.8 * (1 - 0.55 * ramp(0.86, 1.0, t)) + 0.001
            x = inner(y) - 0.004 + np.linspace(0, 1, 9) * w
            drop = -np.linspace(0, 1, 9) * 0.02 * ramp(0.7, 1, t)
            P, N, W = jacket.near(np.stack([k * x, y + drop, np.full(9, 0.15) - 0.12 * ramp(1.36, 1.5, y)], 1), 0.018)
            puff = np.array([0.0, 0.006, 0.0075, 0.007, 0.0062, 0.0056, 0.005, 0.0045, 0.0])
            rows.append(P + N * puff[:, None]); norms.append(N); ws.append(W)
        o.parts.loft(kind, rows, np.vstack(ws), color, face=np.vstack(norms))


OUTFITS |= {"racer": racer, "blacktie": black_tie}


def rigger(kit, path):
    """Nell's work gear from the bridge: bib and brace over a rolled-up drill shirt, a tool belt, a coil of rope and a scuffed hard hat."""
    o = Outfit(kit, ["hoodie", "cord", "jeans", "shoes", "skin"], (1.755, 1.715))
    NAVY, KHAKI, TAN, BRASS, HAT = "#2b3a52", "#b79a68", "#8a5a30", "#c99a45", "#e6b422"
    shirt = o.sew(kit.shell(lambda f: least(top(0.215, 0.98, 0.004)(f), np.where((f["z"] > 0.03) & (f["arm"] < 0.5), np.abs(f["x"]) - 0.034 * ramp(1.37, 1.48, f["y"]) + 0.0001, 1)), lambda f: np.where(f["arm"] > 0.5, 0.017, 0.013), creases(1.0, 0.8, 0.98, 0.215), 7))
    high = lambda f: 1.05 + 0.27 * ramp(0.2, 0.115, np.abs(f["x"])) * (f["z"] > 0) + 0.1 * ramp(0.16, 0.03, np.abs(f["x"])) * (f["z"] <= 0)
    bib = o.sew(kit.shell(lambda f: np.where(f["arm"] > 0.4, -1.0, least(high(f) - f["y"], np.where((f["leg"] > 0.6) & (f["y"] < 0.8), f["y"] - 0.085, 1))), lambda f: 0.022 + 0.012 * ramp(0.8, 0.2, f["y"]) + 0.004 * ramp(0.95, 1.1, f["y"]), creases(body=0.3, hem=0.5, leg=1.0, foot=0.085), 6, 1))
    o.skin(lambda f, w: (f["arm"] > 0.4) | (f["y"] > 1.36))
    collar(o, KHAKI, 0.42, 0.03, 0.05, 0.04, 0.035, "linen")
    for side in "LR":  # rolled sleeves
        for s, r in ((0.268, 0.024), (0.288, 0.026)):
            o.parts.strap("linen", shirt, band("arm", side, s), r, lambda q, u: np.array([0.78, 0.66, 0.46]) * (1 - 0.18 * (u > 0.7)), 0.009, 0.001, 0.02, closed=True, spread=0.02)
    for k in (1, -1):  # braces, crossed at the back
        P, N, W = o.parts.strap("denim", shirt, [[k * 0.082, 1.315, 0.15], [k * 0.088, 1.4, 0.13], [k * 0.092, 1.475, 0.04], [k * 0.08, 1.45, -0.06], [k * 0.03, 1.32, -0.12], [-k * 0.03, 1.16, -0.12], [-k * 0.05, 1.09, -0.11]], 0.032, lambda q, u: NAVY if abs(u) < 0.95 else "#1b2536", 0.004, 0.006, spread=0.02)
        for dy, r in ((1.318, 0.0085),):
            o.parts.button("brass", bib, [k * 0.084, 1.292, 0.16], r, BRASS, 0.007)
        o.parts.strap("brass", bib, [[k * 0.084 - 0.02, 1.312, 0.16], [k * 0.084, 1.312, 0.16], [k * 0.084 + 0.02, 1.312, 0.16]], 0.007, BRASS, 0.006, 0.006)
    # tool belt, pouches, hammer loop and a coil of rope
    P, N, W = o.parts.strap("leather", bib, waist(0.985), 0.05, lambda q, u: TAN if abs(u) < 0.9 else "#5d3a1e", 0.007, 0.006, 0.02, closed=True, spread=0.045)
    o.parts.strap("brass", bib, [[-0.026, 0.99, 0.17], [-0.026, 0.965, 0.17]], 0.007, BRASS, 0.007, 0.01)
    o.parts.strap("brass", bib, [[0.026, 0.99, 0.17], [0.026, 0.965, 0.17]], 0.007, BRASS, 0.007, 0.01)
    for k in (-1, 1):
        o.parts.strap("brass", bib, [[-0.026, 0.978 + k * 0.022, 0.17], [0, 0.978 + k * 0.022, 0.17], [0.026, 0.978 + k * 0.022, 0.17]], 0.007, BRASS, 0.007, 0.01)
    pouch(o, bib, [0.17, 0.93, 0.07], (0.105, 0.13, 0.045), TAN)
    pouch(o, bib, [0.12, 0.92, -0.1], (0.1, 0.12, 0.04), "#74481f")
    q, n, w = bib.near([0.17, 0.96, 0.08])
    for dx, l, col, r in ((0.02, 0.06, "#b33a2b", 0.009), (-0.018, 0.075, "#c8ccd0", 0.0055)):  # a screwdriver and a spanner sticking out
        a = q[0] + n[0] * 0.024 + np.array([n[0][2], 0, -n[0][0]]) * dx
        o.parts.tube("trim", [a, a + [0, l * 0.5, 0], a + [0, l, 0], a + [0, l + 0.002, 0]], [r, r, r * 1.1, 0.0005], w[0], col)
    rope = np.linspace(0, 2 * np.pi * 6, 150)
    c, n, w = bib.near([-0.185, 0.90, 0.02])
    side_ = unit(np.array([-n[0][2], 0, n[0][0]]))
    ring = c[0] + n[0] * 0.004 + np.sin(rope)[:, None] * side_ * 0.062 + np.cos(rope)[:, None] * np.array([0, 0.095, 0]) + n[0] * (0.012 * np.sin(rope * 0.31) + 0.012)[:, None] + np.array([0, -0.0, 0])
    o.parts.tube("linen", ring, 0.0068, w[0], "#d9c79c", 6)
    top_ = c[0] + np.array([0, 0.095, 0]) + n[0] * 0.016
    o.parts.ball("leather", top_ - [0, 0.0, 0], [0.024, 0.02, 0.028], w[0], TAN)
    # the hard hat
    t = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    crown = dome(0.108, 0.128, 0.108, 1.716, power=0.7, rows=18, tilt=0.012, z=-0.004, ridge=lambda a, r: 0.006 * bump(np.abs(np.sin(a) * r), 0, 0.10) + 0.004 * bump(np.abs(np.sin(a) * r), 0.42, 0.08))
    rim = [np.stack([np.sin(t) * (0.108 + b), 1.716 - d + 0.012 * np.cos(t), np.cos(t) * (0.128 + b + 0.032 * np.maximum(0, np.cos(t)) ** 2 * (b > 0.005)) + 0.048], 1) for b, d in ((0.004, 0.002), (0.014, 0.005), (0.016, 0.008), (0.012, 0.01), (0.0, 0.008), (-0.006, 0.0))]
    rows = np.array(crown + rim)
    scuff = noise(rows, 0.03) + noise(rows + 5, 0.012) * 0.7
    col = np.where((scuff > 1.35)[..., None], linear("#8d7a45"), linear(HAT))
    o.parts.loft("hard", rows, {"head": 1}, col, closed=True)
    o.parts.tube("leather", [[-0.083, 1.70, 0.075], [-0.08, 1.64, 0.085], [-0.055, 1.592, 0.115], [0, 1.578, 0.14], [0.055, 1.592, 0.115], [0.08, 1.64, 0.085], [0.083, 1.70, 0.075]], 0.0028, {"head": 1}, "#2a2522")
    shoes(o, "#8f5d33", "#2a211b", 0.032, "leather", puff=0.004)
    laces(o, "#e0cf9f", 4)

    def drill(c):
        c.fill(KHAKI)
        c.twill(0.004, 0.0003, 0.05)
        c.grain(0.08, 0.05)
        c.line(np.where((c.isl == TORSO) & (c.z > 0), np.abs(np.abs(c.x) - 0.018), 1), 0.003, 0.7)

    def denim(c):
        c.fill(NAVY)
        c.twill(0.0035, 0.0003, 0.09)
        c.grain(0.07, 0.07)
        c.grain(0.012, 0.035)
        knee = (c.isl >= LEG_L) * bump(c.f["leg_k"], 0.0, 0.1) * bump(((c.turn + 0.5) % 1) - 0.5, 0, 0.17)
        c.fill("#6d7f97", 0.45 * knee * np.clip(0.8 + 0.4 * noise(c.P, 0.02), 0, 1))
        c.fill("#5a4030", 0.35 * np.clip(noise(c.P + 11, 0.05) - 1.1, 0, 1))
        t = c.isl == TORSO
        sew = dict(width=0.003, dark=0.6, deep=0.001, stitch=0.0035)
        c.line(np.where(c.isl >= LEG_L, outside(c), 1), **sew)
        chest = t & (c.z > 0) & (c.y > 1.1)
        pocket = np.maximum(np.abs(c.x) - 0.062, np.abs(c.y - 1.21) - 0.05)
        c.line(np.where(chest, pocket, 1), **sew)
        c.line(np.where(chest & (pocket < 0), c.x + 0.022, 1), **sew)
        c.line(np.where(t & (c.z > 0) & (c.y < 1.08), np.where(c.y > 0.86, c.x, 1), 1), **sew)
        patch = np.maximum(np.abs((((c.turn + 0.5) % 1) - 0.5) * 0.5) - 0.066, np.abs(c.f["leg_k"] + 0.01) - 0.1)
        c.line(np.where(c.isl >= LEG_L, patch, 1), **sew)
    o.save(path, [(drill, {"rough": 0.92}), (denim, {"rough": 0.9})], linen={"rough": 0.92}, denim={"rough": 0.9}, leather={"rough": 0.62}, brass={"rough": 0.32, "metal": 0.85}, trim={"rough": 0.4}, hard={"rough": 0.38})


def pouch(o, shell, at, size, color):
    """A leather pouch hanging from the belt."""
    (w, h, d), (p, n, W) = size, shell.near(at)
    n = unit(n[0] * [1, 0, 1])
    x = np.array([n[2], 0, -n[0]])
    t = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    soft = lambda a: np.sign(a) * np.abs(a) ** 0.4
    ring = lambda s, z: p[0] + x * (soft(np.sin(t)) * w / 2 * s)[:, None] + np.array([0, 1, 0]) * (soft(np.cos(t)) * h / 2 * s)[:, None] + n * z
    o.parts.loft("leather", [ring(0.96, -0.012), ring(1, 0.004), ring(1, d * 0.7), ring(0.93, d), ring(0.02, d * 1.04)], W[0], color, closed=True)
    u, v = np.meshgrid(np.linspace(-1, 1, 13), np.linspace(0, 1, 9))
    g = p[0] + x * (u * w / 2 * 1.04)[..., None] + np.array([0, 1, 0]) * (h / 2 + 0.004 - np.maximum(0, v - 0.4) / 0.6 * h * (0.5 - 0.1 * u * u))[..., None] + n * (np.minimum(1, v / 0.4) * (d + 0.005))[..., None]
    o.parts.loft("leather", g, W[0], linear(color) * 0.75, face=np.tile(n + [0, 0.4, 0], (g.shape[0] * g.shape[1], 1)))
    o.parts.ball("brass", p[0] + n * (d + 0.008) - [0, 0.012, 0], [0.006, 0.006, 0.006], W[0], "#c99a45")


def jumper(kit, path):
    """The thank-you jumper: knitted by the people Eddie helped, with a row of Harbour Bridges and a wattle border, and a bobble hat to match."""
    o = Outfit(kit, ["hoodie", "cord"], (1.765, 1.71))
    OAT, GREEN, WATTLE, RUST = "#e4d6ba", "#28513f", "#eab526", "#a8482c"
    knit = o.sew(kit.shell(top(0.03, 0.915, 0.0), lambda f: np.where(f["arm"] > 0.5, 0.012 + 0.012 * ramp(0.03, 0.11, f["cuff"]), 0.015 + 0.02 * ramp(0.915, 1.0, f["y"]) * ramp(1.4, 1.1, f["y"]) + 0.004), creases(1.1, 0.9, 0.915, 0.03), 9))
    a = np.linspace(0, 2 * np.pi, 160, endpoint=False)
    rib = lambda o_, h, sink, k: np.stack([np.sin(a) * (o_ + 0.0022 * k * np.sign(np.sin(a * 40))) * 1.08, 1.528 + h - sink * ((1 + np.cos(a)) / 2) ** 1.5, 0.022 + np.cos(a) * (o_ + 0.0022 * k * np.sign(np.sin(a * 40)))], 1)
    prof = [(0.083, -0.05), (0.08, -0.02), (0.076, 0.012), (0.075, 0.034), (0.08, 0.044), (0.088, 0.04), (0.092, 0.022), (0.092, 0.0), (0.09, -0.016), (0.084, -0.018)]
    o.parts.loft("knit", [rib(r, h, 0.05, i > 1) for i, (r, h) in enumerate(prof)], {"neck": 0.45, "chest": 0.55}, GREEN, closed=True)
    # the hat
    t = np.linspace(0, 2 * np.pi, 96, endpoint=False)
    crown = dome(0.093, 0.113, 0.098, 1.735, power=0.78, rows=16, n=96, tilt=0.014, z=-0.006)
    crown = [r + unit(r - [0, 1.70, 0.05]) * (0.0016 * np.sign(np.sin(t * 24)))[:, None] for r in crown]
    cuff = [np.stack([np.sin(t) * (0.093 + b + 0.0018 * np.sign(np.sin(t * 24))), 1.735 + d + 0.014 * np.cos(t), np.cos(t) * (0.113 + b + 0.0018 * np.sign(np.sin(t * 24))) + 0.046], 1) for b, d in ((0.005, 0.022), (0.009, 0.02), (0.010, 0.0), (0.009, -0.022), (0.004, -0.027), (-0.004, -0.02))]
    rows = np.array(crown + cuff)
    c = np.tile(linear(GREEN), (len(rows), 96, 1))
    c[len(crown) - 6:len(crown) - 3] = linear(OAT)
    c[len(crown):] = linear(WATTLE)
    o.parts.loft("knit", rows, {"head": 1}, c, closed=True)
    u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 40, endpoint=False), np.linspace(0, np.pi, 22))
    d = np.stack([np.sin(v) * np.sin(u), np.cos(v), np.sin(v) * np.cos(u)], -1)
    fluff = 0.034 + 0.0045 * np.sin(u * 17 + v * 31) * np.sin(v * 23) + 0.0025 * noise(d, 0.2)
    fluff[[0, -1]] = 0.034
    o.parts.loft("knit", d * fluff[..., None] + [0, 1.855, 0.036], {"head": 1}, np.clip(linear(WATTLE) * (1 + 0.25 * np.sin(u * 17 + v * 31))[..., None], 0, 1), closed=True)
    BRIDGE = np.zeros((14, 40), int)
    for i in range(40):
        x = i - 20
        if abs(x) <= 14:
            arch = 3 + 8.5 * (1 - (x / 14) ** 2)
            BRIDGE[int(round(arch)), i] = 1
            if abs(x) < 13:
                BRIDGE[int(round(arch)) - 1, i] = abs(x) > 6
            if x % 3 == 0:
                BRIDGE[3:int(round(arch)), i] = 1
        BRIDGE[2:4, i] = 1
        if 14 < abs(x) <= 16:
            BRIDGE[0:8, i] = 1

    def paint(c):
        wide = np.where(c.isl == TORSO, 120, 48)  # stitches round
        high = 0.0078
        up = np.where(c.isl == TORSO, c.y - 0.915, c.f["cuff"] - 0.03) / high
        s = c.turn * wide
        v = up + 0.55 * np.abs((s % 1) - 0.5) * 2 - 0.25  # each stitch is a small V
        i, j = np.floor(s).astype(int), np.floor(v).astype(int)
        c.fill(OAT)
        t = c.isl == TORSO

        def row(at, motif, color, ground=None, shift=0):
            m = np.array(motif)[::-1]
            on = (j >= at) & (j < at + len(m))
            if ground:
                c.fill(ground, on)
            c.fill(color, on & (m[np.clip(j - at, 0, len(m) - 1), (i + shift) % m.shape[1]] > 0))
        for at, where in ((14, True), (44, t)):
            pass
        body = np.where(t, j, -99)
        keep = j
        j = body
        peerie = [[1, 0, 0, 0], [0, 1, 0, 1], [0, 0, 1, 0]]
        ball = [[0, 0, 1, 1, 0, 0], [0, 1, 1, 1, 1, 0], [0, 1, 1, 1, 1, 0], [0, 0, 1, 1, 0, 0]]
        row(14, peerie, RUST)
        row(20, ball, WATTLE)
        row(20, [[1, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 1]], GREEN)
        row(27, peerie[::-1], RUST)
        c.fill(GREEN, (j >= 33) & (j < 53))
        row(33, [[1, 0], [0, 1]], OAT, GREEN)
        row(36, BRIDGE[::-1], OAT, GREEN, 20)
        row(51, [[1, 0], [0, 1]], OAT, GREEN)
        row(55, ball, WATTLE)
        row(55, [[1, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 1]], GREEN)
        row(61, peerie, RUST)
        j = np.where(t, -99, keep)
        row(12, peerie, RUST)
        row(17, ball, WATTLE)
        row(23, peerie[::-1], RUST)
        c.fill(GREEN, (j >= 28) & (j < 34))
        row(30, [[1, 0], [0, 1]], OAT, GREEN)
        edge = keep < 8  # ribbed cuffs and hem
        c.fill(GREEN, edge)
        f = np.abs((s % 1) - 0.5) * 2
        c.h += np.where(edge, 0.0022 * np.sign(np.sin(c.turn * wide * np.pi)), 0.0016 * np.sqrt(np.clip(1 - (2 * (v % 1) - 1) ** 2, 0, 1)) - 0.0012 * (f > 0.86) - 0.0007 * (f < 0.12))
        c.color *= np.where(edge, 0.9 + 0.1 * np.sign(np.sin(c.turn * wide * np.pi)), 0.82 + 0.18 * np.sqrt(np.clip(1 - (2 * (v % 1) - 1) ** 2, 0, 1)) - 0.1 * (f > 0.86))[..., None]
        c.grain(0.006, 0.03)
    o.save(path, [(paint, {"rough": 0.97})], knit={"rough": 0.97})


def rivet_coat(kit, path):
    """The bridge coat: a long dark greatcoat with sixteen brass rivets on it, one for each that Nell hid, lined in jacaranda."""
    o = Outfit(kit, ["hoodie", "cord", "shoes"])
    WOOL, PURPLE, BRASS = "#22304a", "#7b56c0", "#d39c3c"
    vee = lambda f: np.where(f["z"] > 0.0, np.abs(f["x"] + 0.0) - 0.075 * ramp(1.24, 1.42, f["y"]), 1)
    under = kit.shell(lambda f: least(np.where(f["arm"] > 0.5, -1.0, f["y"] - 1.2), 0.13 - np.abs(f["x"]), f["z"], f["neck"] - 0.004), lambda f: 0.008, None, 3, 1)
    o.parts.add("linen", under.p, under.w, linear("#d8d2c4"), under.tri)
    coat = kit.shell(top(0.03, 0.93, 0.004, vee), lambda f: np.where(f["arm"] > 0.5, 0.017 + 0.007 * ramp(0.35, 0.03, f["cuff"]), 0.021 + 0.013 * ramp(1.1, 0.95, f["y"])), creases(0.8, 0.35, 0.8, 0.03), 11)
    coat.skirt(0.37, 0.1, 26, 0.88, 0.016)
    coat.settle(ramp(1.05, 0.98, coat.p[:, 1]) * ramp(0.72, 0.84, coat.p[:, 1]) * (np.abs(coat.p[:, 0]) < 0.25) * hangs(coat), 30)
    o.sew(coat, True)
    # the lining shows when the skirts fly
    low = coat.copy()
    low.cut(np.where(hangs(low), 0.95 - low.p[:, 1], -1.0))
    from build_outfits import vertex_normals
    n = vertex_normals(low.p, low.tri)
    o.parts.add("satin", low.p - n * 0.009, low.w, linear(PURPLE), low.tri[:, ::-1])
    lapels(o, coat, "#1a2438", "wool", 0.085, 1.235, 1.47, lambda y: 0.075 * ramp(1.24, 1.42, y))
    prof = [(0.09, -0.035), (0.092, 0.0), (0.096, 0.035), (0.102, 0.068), (0.107, 0.074), (0.111, 0.066), (0.108, 0.03), (0.106, 0.0), (0.108, -0.03)]  # turned up
    o.parts.loft("wool", neck_row(prof, 0.82, shape=lambda k, a, r, h: (r + 0.02 * bump(np.minimum(a, 2 * np.pi - a), 0.82, 0.35) * (h > 0.02), h)), {"neck": 0.35, "chest": 0.65}, WOOL)
    # scarf, wound once with an end hanging
    wrap = [(0.076, -0.03), (0.09, -0.028), (0.099, -0.01), (0.1, 0.012), (0.093, 0.034), (0.08, 0.042), (0.07, 0.034)]
    o.parts.loft("scarf", neck_row(wrap, 0, 72, 0.045, lambda k, a, r, h: (r + 0.0035 * np.sin(k * 2.2 + a * 3) - 0.004 * np.cos(a) * (k < 5) - 0.014 * np.maximum(0, -np.cos(a)) * (r > 0.085), h + 0.004 * np.sin(a * 4 + k))), {"neck": 0.5, "chest": 0.5}, PURPLE, closed=True)
    o.parts.strap("scarf", coat, [[0.02, 1.47, 0.12], [0.034, 1.42, 0.15], [0.038, 1.34, 0.17], [0.036, 1.24, 0.175]], 0.062, lambda s, u: PURPLE if not 0.17 < s < 0.2 else "#e9e2f2", 0.007, 0.007, spread=0.03)
    # sixteen rivets: eight down the front, one on each shoulder, two on each cuff, two on the back belt
    o.parts.strap("wool", coat, [[-0.1, 1.06, -0.12], [0, 1.06, -0.14], [0.1, 1.06, -0.12]], 0.045, "#1a2438", 0.005, 0.002, spread=0.02)
    spots = [[k * 0.066, y, 0.16] for y in (1.2, 1.115, 1.03, 0.945) for k in (1, -1)] + [[k * 0.12, 1.49, 0.01] for k in (1, -1)] + [[k * 0.075, 1.06, -0.13] for k in (1, -1)]
    for side in "LR":
        ring = band("arm", side, 0.452)
        spots += [ring[2], ring[5]]
    for p in spots:
        P, N, W = coat.near(p)
        P, N = P[0] + N[0] * (0.005 if p[2] < -0.1 else 0), N[0]
        x = unit(np.cross([0.1, 1, 0.01], N))
        y = np.cross(N, x)
        a = np.linspace(0, 2 * np.pi, 18, endpoint=False)
        r = 0.0135
        rows = [P + N * h * r + (np.cos(a)[:, None] * x + np.sin(a)[:, None] * y) * r * k for k, h in ((1.12, -0.1), (1.12, 0.12), (1.0, 0.16), (0.92, 0.4), (0.7, 0.62), (0.4, 0.74), (0.02, 0.78))]
        o.parts.loft("brass", rows, W[0], BRASS, closed=True, face=np.tile(N, (18 * 7, 1)))
    assert len(spots) == 16
    shoes(o, "#3a2418", "#17100c", 0.03, "leather", puff=0.003)
    laces(o, "#c9a86a", 4, puff=0.003)

    def paint(c):
        c.fill(WOOL)
        c.twill(0.004, 0.0003, 0.05)
        c.grain(0.03, 0.05)
        c.grain(0.006, 0.05, 0.0002)
        t = c.isl == TORSO
        sew = dict(width=0.004, dark=0.5, deep=0.0016)
        c.line(np.where(t & (c.z > 0) & (c.y < 1.25), c.x - 0.09, 1), **sew)
        c.line(np.where(t & (c.z < 0), c.x, 1), **sew)
        c.line(np.where(t & (c.z < 0.02), np.abs(np.abs(c.x) - 0.1 - 0.03 * ramp(1.1, 1.4, c.y)), 1), **sew)
        c.line(np.where(~t, c.f["cuff"] - 0.105, 1), **sew)
        flap = t & (c.z > 0) & (np.abs(c.x) > 0.095) & (np.abs(c.x) < 0.18)
        c.line(np.where(flap, c.y - 0.93, 1), **sew)
        c.line(np.where(flap, c.y - 0.88, 1), **sew)
    o.save(path, [(paint, {"rough": 0.93})], wool={"rough": 0.93}, satin={"rough": 0.4}, scarf={"rough": 0.9}, linen={"rough": 0.9}, brass={"rough": 0.24, "metal": 0.9}, leather={"rough": 0.5})


OUTFITS |= {"rigger": rigger, "jumper": jumper, "rivets": rivet_coat}


def grey(kit, path):
    """What Eddie always wears: a heavy grey hoodie and dark jeans. build_figure.py makes them part of the hero himself."""
    o = Outfit(kit, [])
    jeans = o.sew(kit.shell(legs(0.072, 1.0), lambda f: 0.007 + 0.016 * ramp(0.8, 0.25, f["y"]), None, 6))
    top_ = o.sew(kit.shell(top(0.012, 0.9, 0.0), lambda f: np.where(f["arm"] > 0.5, 0.006 + 0.014 * ramp(0.03, 0.09, f["cuff"]), 0.01 + 0.02 * ramp(0.9, 1.0, f["y"]) * ramp(1.45, 1.15, f["y"]) + 0.004), None, 7))
    # the hood, lying on the back
    n, neck = 80, np.array([0, 1.528, 0.022])
    rows = []
    for i in range(n):
        a = 2 * np.pi * i / n
        back = (1 - np.cos(a)) / 2
        b2, front = back ** 1.7, (1 - back) ** 1.6
        prof = np.array([(0.070, -0.045), (0.071, -0.01), (0.076, 0.022 + 0.026 * back), (0.088 + 0.01 * b2, 0.036 + 0.036 * back), (0.1 + 0.032 * b2, 0.028 + 0.03 * back), (0.108 + 0.058 * b2, 0.004 + 0.004 * back), (0.11 + 0.072 * b2, -0.03 - 0.05 * b2), (0.105 + 0.064 * b2, -0.052 - 0.11 * b2), (0.092 + 0.04 * b2, -0.062 - 0.15 * b2), (0.08, -0.06 - 0.15 * b2)])
        prof[:, 0] = 0.07 + (prof[:, 0] - 0.07) * (1 - 0.35 * front)
        t = np.linspace(0, len(prof) - 1, 30)
        r, h = (np.interp(t, range(len(prof)), prof[:, k]) for k in (0, 1))
        for _ in range(2):
            r[1:-1], h[1:-1] = (r[:-2] + 2 * r[1:-1] + r[2:]) / 4, (h[:-2] + 2 * h[1:-1] + h[2:]) / 4
        crease = 0.007 * back * np.sin(t * 1.5 + np.sin(a * 2) * 1.4) * bump(t, 6, 2.6) + 0.004 * np.sin(a * 7 + t * 0.5) * back * bump(t, 5, 3)
        point = 0.03 * front ** 2 * bump(np.sin(a), 0, 0.35)
        r = r + crease
        rows.append(np.stack([np.sin(a) * r * 1.1, neck[1] + h - 0.06 * front - point * ramp(1, 5, t), neck[2] + np.cos(a) * r * np.where(np.cos(a) < 0, 0.92, 1)], 1))
    rows = np.array(rows).transpose(1, 0, 2)
    shade = np.repeat((1 - 0.35 * bump(np.linspace(0, 9, 30), 0, 1.6) - 0.12 * bump(np.linspace(0, 9, 30), 2.6, 0.25))[:, None, None], n, 1) * np.ones(3)
    o.parts.loft("hood", rows, {"neck": 0.22, "chest": 0.78}, shade, closed=True)
    # pocket, with its own thickness
    u, v = np.meshgrid(np.linspace(-1, 1, 41), np.linspace(0, 1, 25))
    half = 0.155 - 0.062 * ramp(0.3, 1.0, v)
    flat = np.stack([u * half, 0.955 + 0.2 * v, np.full(u.shape, 0.16)], -1)
    P, N, W = top_.near(flat.reshape(-1, 3), 0.02)
    edge = np.minimum(np.minimum(1 - np.abs(u), 1.0) * half, np.minimum(v, 1 - v) * 0.2).ravel()
    lift = 0.0015 + 0.0075 * ramp(0, 0.012, edge) + 0.004 * np.sin(u.ravel() * 5 + v.ravel() * 7) * ramp(0, 0.05, edge)
    c = (1 - 0.28 * bump(edge, 0.009, 0.0022) - 0.2 * bump(edge, 0, 0.003))[:, None] * np.ones(3)
    o.parts.loft("hood", (P + N * lift[:, None]).reshape(*u.shape, 3), W, c, face=N)
    for k, l in ((1, 0.2), (-1, 0.17)):  # drawstrings
        path_ = [[k * 0.03, 1.452, 0.12], [k * 0.036, 1.43, 0.15], [k * 0.041, 1.38, 0.155], [k * (0.043 + 0.004 * k), 1.452 - l * 0.7, 0.16], [k * 0.042, 1.452 - l, 0.16]]
        from build_outfits import curve
        q = curve(np.array(path_), 0.01)
        p, m, w = top_.near(q[3:], 0.012)
        q[3:] = p + m * 0.005
        o.parts.tube("cord", q, np.where(np.arange(len(q)) > len(q) - 3, 0.0042, 0.0028), {"chest": 1}, "#cfcac0")
        o.parts.ball("cord", q[0] + [0, 0, 0.003], [0.007, 0.007, 0.003], {"chest": 1}, "#6d6f72")

    def runners(p, n, c):
        c[(p[:, 1] > 0.088) & (p[:, 2] < 0.035)] = linear("#23262b")
        c[(np.abs(n[:, 0]) > 0.45) & (np.abs(p[:, 2] - 0.05 - 0.5 * (p[:, 1] - 0.06)) < 0.011) & (p[:, 1] > 0.045)] = linear("#c9c4b6")
        c[(p[:, 2] < -0.045) & (p[:, 1] > 0.06)] = linear("#b5622c")
        return c
    shoes(o, "#43474e", "#d9d4c6", 0.034, "shoes", runners, 0.004)
    laces(o, "#e6e1d3", 5, puff=0.0095)

    def denim(c):
        c.fill("#232c3d")
        c.twill(0.0026, 0.00018, 0.1)
        c.grain(0.05, 0.05)
        c.grain(0.006, 0.07)
        front = bump(((c.turn + 0.5) % 1) - 0.5, 0, 0.13) * (c.isl >= LEG_L)
        worn = front * (0.55 * bump(c.f["leg_k"], -0.2, 0.17) + 0.6 * bump(c.f["leg_k"], 0.01, 0.07)) + 0.4 * (c.isl == TORSO) * bump(c.z, 0.13, 0.05)
        c.fill("#5b6d88", np.clip(worn * (0.75 + 0.35 * noise(c.P, 0.03)), 0, 0.75))
        c.fill("#4c5c76", 0.35 * np.clip(noise(c.P * [1, 0.25, 1] + 4, 0.012) - 0.3, 0, 1) * front)
        sew = dict(width=0.004, dark=0.55, deep=0.0014)
        gold = lambda d: c.fill("#8a6a3c", 0.75 * strip(np.abs(d) - 0.0045, 0.0007, 0.0006) * (np.sin(c.down * 1500) > -0.4))
        leg, t = c.isl >= LEG_L, c.isl == TORSO
        for d in (np.where(leg, outside(c), 1), np.where(leg, np.abs(((c.turn - np.where(c.x > 0, 0.25, 0.75) + 0.5) % 1) - 0.5) * 0.5, 1), np.where(t & (c.z > 0), np.where(c.y > 0.86, c.x - 0.004, 1), 1)):
            c.line(d, **sew)
            gold(d)
        for d in (np.where(leg, c.y - 0.098, 1), np.where(t, c.y - 0.965, 1)):
            c.line(d, **sew)
            gold(d)
        for k in (1, -1):  # front and back pockets
            d = np.where((c.z > 0) & (c.y < 0.965) & (c.x * k > 0.06) & (c.y > 0.85), np.hypot(c.x * k - 0.17, c.y - 0.965) - 0.085, 1)
            c.line(d, **sew)
            gold(d)
            q = np.maximum(np.abs(c.x * k - 0.085) - 0.058, np.maximum(c.y - 0.915, 0.8 + 0.25 * np.abs(c.x * k - 0.085) - c.y))
            d = np.where(c.z < -0.02, q, 1)
            c.line(d, **sew)
            gold(d)

    def fleece(c):
        c.fill("#7b7d83")
        c.color *= (1 + 0.05 * noise(c.P * [1, 0.35, 1], 0.0022) + 0.04 * noise(c.P + 7, 0.0035) + 0.03 * noise(c.P, 0.06))[..., None]
        t = c.isl == TORSO
        rib = np.where(t, 0.958 - c.y, 0.068 - c.f["cuff"])
        ribs = np.sin(c.turn * 2 * np.pi * np.where(t, 190, 46))
        on = np.clip(rib / 0.002, 0, 1)
        c.h += 0.0011 * ribs * on
        c.color *= (1 - on * (0.1 - 0.12 * ribs))[..., None]
        c.line(rib, 0.006, 0.6, 0.002)
        arm = np.where(t, 1, c.f["arm_s"] - 0.045)  # where the sleeves are set in
        c.line(arm, 0.004, 0.62, 0.0018, 0.004)
        c.line(np.where(~t, np.abs(((c.turn + 0.0) % 1) - 0.5) * 0.36, 1), 0.003, 0.75)
        c.line(np.where(t, side_line(c), 1), 0.003, 0.75, 0.001)
    o.save(path, [(denim, {"rough": 0.88}), (fleece, {"rough": 0.95})], hood={"rough": 0.95}, cord={"rough": 0.9}, shoes={"rough": 0.75}, linen={"rough": 0.9})


OUTFITS |= {"grey": grey}
