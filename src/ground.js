// The lie of the land: heights from Geoscience Australia's bare-ground survey, and tools to lay shapes over them.
const read = (g) => {
  const b = Uint8Array.from(atob(g.d), (c) => c.charCodeAt(0));
  return { ...g, d: Float32Array.from(new Int16Array(b.buffer), (v) => v / 100) };
};

function sample({ x: x0, z: z0, step, w, h, d }, x, z) {
  const u = Math.min(w - 1.001, Math.max(0, (x - x0) / step)), v = Math.min(h - 1.001, Math.max(0, (z - z0) / step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * w + i;
  return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 1] * a) * b;
}

let core = null, far = null;

/** Metres above the game's zero at a point. Fine detail in the city blends into a coarser grid around it. */
export function height(x, z) {
  if (!core) return 0;
  const edge = Math.min(x - core.x, z - core.z, core.x + (core.w - 1) * core.step - x, core.z + (core.h - 1) * core.step - z);
  if (edge >= 60) return sample(core, x, z);
  const f = sample(far, x, z);
  return edge <= 0 ? f : f + (sample(core, x, z) - f) * (edge / 60);
}

export function setGround(json) { core = read(json.core); far = read(json.far); return core; }

/** Which way is up from the ground at a point. */
export function slope(x, z, e = 3) {
  const nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), l = Math.hypot(nx, nz, 2 * e);
  return [nx / l, (2 * e) / l, nz / l];
}

/**
 * Lay a flat shape over the hills. Long edges are split only where the ground bends away from them, and the choice
 * depends on nothing but the edge, so neighbouring triangles always split alike and no cracks open.
 * Points below `keep` stay where they are (the foot of a sea wall).
 */
export function drape(shape, { tol = 0.05, longest = 60, keep = -1 } = {}) {
  const { p, n, c } = shape, out = { p: [], n: [], c: [] };
  const bends = (a, b) => {
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (d < 4) return false;
    if (d > longest) return true;
    const ha = height(a[0], a[2]), hb = height(b[0], b[2]);
    for (const t of d > 12 ? [0.25, 0.5, 0.75] : [0.5]) if (Math.abs(height(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) - ha - (hb - ha) * t) > tol) return true;
    return false;
  };
  const mid = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[2] <= b[2]) ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : mid(b, a));
  const lay = (t, normal, colour, depth) => {
    const [a, b, e] = t, s = depth > 14 ? [false, false, false] : [bends(a, b), bends(b, e), bends(e, a)], count = s[0] + s[1] + s[2], next = (q) => lay(q, normal, colour, depth + 1);
    if (!count) {
      for (const v of t) {
        const up = normal[1] > 0.95;
        out.p.push(v[0], v[1] > keep ? v[1] + height(v[0], v[2]) : v[1], v[2]);
        if (up) out.n.push(...slope(v[0], v[2])); else out.n.push(...normal);
        out.c.push(...colour);
      }
      return;
    }
    if (count === 3) { const x = mid(a, b), y = mid(b, e), z = mid(e, a); next([a, x, z]); next([x, b, y]); next([z, y, e]); next([x, y, z]); return; }
    const k = count === 1 ? s.indexOf(true) : (s.indexOf(false) + 1) % 3, [A, B, C] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], x = mid(A, B); // A-B splits; with two, B-C does as well
    if (count === 1) { next([A, x, C]); next([x, B, C]); } else { const y = mid(B, C); next([x, B, y]); next([A, x, y]); next([A, y, C]); }
  };
  for (let i = 0; i < p.length; i += 9) lay([p.slice(i, i + 3), p.slice(i + 3, i + 6), p.slice(i + 6, i + 9)], n.slice(i, i + 3), c.slice(i, i + 3), 0);
  shape.p = out.p; shape.n = out.n; shape.c = out.c;
  return shape;
}

const SHOP = 13.8; // metres of frontage that share one floor level

/**
 * Ground-floor levels along a wall. On a slope, shops step down the hill one frontage at a time.
 * Returns [from, to, level] with from/to as shares of the way from a to b, whichever end you start from.
 */
export function frontages(ax, az, bx, bz) {
  const flip = ax > bx || (ax === bx && az > bz), d = Math.hypot(bx - ax, bz - az);
  if (flip) return frontages(bx, bz, ax, az).map(([a, b, l]) => [1 - b, 1 - a, l]).reverse();
  const at = (t) => height(ax + (bx - ax) * t, az + (bz - az) * t), top = (a, b) => Math.max(...[0, 0.25, 0.5, 0.75, 1].map((k) => at(a + (b - a) * k)));
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k <= 8; k++) { const h = at(k / 8); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const n = hi - lo < 0.3 ? 1 : Math.max(1, Math.round(d / SHOP));
  return Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n, top(i / n, (i + 1) / n)]);
}
