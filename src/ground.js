// The lie of the land: heights from Geoscience Australia's bare-ground survey, and tools to lay shapes over them.
// Most of it is a coarse grid. Squares with a cliff, a retaining wall or a staircase have a much finer one.
const read = (g) => {
  const b = Uint8Array.from(atob(g.d), (c) => c.charCodeAt(0));
  return { ...g, d: Float32Array.from(new Int16Array(b.buffer), (v) => v / 100) };
};

function sample({ x: x0, z: z0, step, w, h, d }, x, z) {
  const u = Math.min(w - 1.001, Math.max(0, (x - x0) / step)), v = Math.min(h - 1.001, Math.max(0, (z - z0) / step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * w + i;
  return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 1] * a) * b;
}

let core = null, far = null, fine = null; // fine: { n steps a side, at: which patch each coarse square uses (0 for none), gap: metres to the nearest patch, d: heights }

function detail(x, z) {
  const u = (x - core.x) / core.step, v = (z - core.z) / core.step, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= core.w - 1 || j >= core.h - 1) return sample(core, x, z);
  const patch = fine?.at[j * core.w + i]; if (!patch) return sample(core, x, z);
  const n = fine.n, a = (u - i) * n, b = (v - j) * n, p = Math.min(n - 1, Math.floor(a)), q = Math.min(n - 1, Math.floor(b)), k = (patch - 1) * (n + 1) * (n + 1) + q * (n + 1) + p, s = a - p, t = b - q, d = fine.d;
  return (d[k] * (1 - s) + d[k + 1] * s) * (1 - t) + (d[k + n + 1] * (1 - s) + d[k + n + 2] * s) * t;
}

/** Metres (roughly) to the nearest square with a cliff, wall or staircase in it; 0 inside one. */
function gap(x, z) {
  if (!fine) return 99;
  const i = Math.floor((x - core.x) / core.step), j = Math.floor((z - core.z) / core.step);
  return i < 0 || j < 0 || i >= core.w || j >= core.h ? 99 : fine.gap[j * core.w + i];
}

/** Cliffs, walls and stairs to build, as [kind, x, z, low, high, ...] and [width, bottom, top, x, z, ...] in centimetres. */
export const breaks = { walls: [], stairs: [] };

/** Whether the ground jumps by more than `rise` within r metres of a point. */
export function steep(x, z, r = 0.6, rise = 0.55) {
  if (gap(x, z) > 0) return false;
  let lo = Infinity, hi = -Infinity;
  for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const h = height(x + a, z + b); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return hi - lo > rise;
}

/** Metres above the game's zero at a point. Fine detail in the city blends into a coarser grid around it. */
export function height(x, z) {
  if (!core) return 0;
  const edge = Math.min(x - core.x, z - core.z, core.x + (core.w - 1) * core.step - x, core.z + (core.h - 1) * core.step - z);
  if (edge >= 60) return detail(x, z);
  const f = sample(far, x, z);
  return edge <= 0 ? f : f + (detail(x, z) - f) * (edge / 60);
}

export function setGround(json) {
  core = read(json.core); far = read(json.far);
  const { w, h, step } = core, at = new Uint16Array(w * h), near = new Uint8Array(w * h).fill(99);
  json.fine.at.forEach((k, i) => { at[k] = i + 1; near[k] = 0; });
  for (const [from, to, by] of [[0, w * h, 1], [w * h - 1, -1, -1]]) for (let k = from; k !== to; k += by) { // squares away, counted in two sweeps
    for (const o of [1, w - 1, w, w + 1]) { const q = k - o * by; if (q >= 0 && q < w * h && Math.abs((q % w) - (k % w)) < 2) near[k] = Math.min(near[k], near[q] + 1); }
  }
  fine = { n: json.fine.n, at, gap: near.map((v) => Math.min(99, Math.max(0, v - 1) * step + (v ? 1 : 0))), d: read(json.fine).d };
  Object.assign(breaks, { walls: json.walls, stairs: json.stairs });
  return core;
}

/** Which way is up from the ground at a point. */
export function slope(x, z, e = gap(x, z) ? 3 : 0.7) {
  const nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), l = Math.hypot(nx, nz, 2 * e);
  return [nx / l, (2 * e) / l, nz / l];
}

/**
 * Lay a flat shape over the hills. Long edges are split only where the ground bends away from them, and the choice
 * depends on nothing but the edge, so neighbouring triangles always split alike and no cracks open.
 * Near a cliff, edges shorter than `least` are left whole.
 * Points below `keep` stay where they are (the foot of a sea wall). Faces too steep to be paving go to the function `cliff`,
 * if there is one.
 */
export function drape(shape, { tol = 0.05, longest = 60, keep = -1, least = 1.4, cliff } = {}) {
  const { p, n, c } = shape, out = { p: [], n: [], c: [] };
  const bends = (a, b) => {
    if (a[0] > b[0] || (a[0] === b[0] && a[2] > b[2])) [a, b] = [b, a];
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]), at = (t, f) => f(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t); if (d < least) return false;
    let near = 99; for (let i = 0, k = Math.ceil(d / 6); i <= k; i++) near = Math.min(near, at(i / k, gap));
    if (near > 0 && d < 4) return false;
    if (d > longest || d > 11 + near * 2) return true;
    const ha = height(a[0], a[2]), hb = height(b[0], b[2]), k = near > 0 ? (d > 12 ? 4 : 2) : Math.max(2, Math.ceil(d / 0.6));
    for (let i = 1; i < k; i++) if (Math.abs(at(i / k, height) - ha - ((hb - ha) * i) / k) > (near > 0 ? tol : Math.max(tol, 0.15))) return true;
    return false;
  };
  const mid = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[2] <= b[2]) ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : mid(b, a));
  const lay = (t, normal, colour, depth) => {
    const [a, b, e] = t, s = depth > 18 ? [false, false, false] : [bends(a, b), bends(b, e), bends(e, a)], count = s[0] + s[1] + s[2], next = (q) => lay(q, normal, colour, depth + 1);
    if (!count) {
      const up = normal[1] > 0.95, q = t.map((v) => [v[0], v[1] > keep ? v[1] + height(v[0], v[2]) : v[1], v[2]]);
      if (up && cliff && Math.max(q[0][1], q[1][1], q[2][1]) - Math.min(q[0][1], q[1][1], q[2][1]) > 0.25) {
        const [u, v] = [1, 2].map((i) => [0, 1, 2].map((k) => q[i][k] - q[0][k])), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...f);
        if (Math.abs(f[1]) < l * 0.6) { cliff(q); return; }
      }
      for (const v of q) { out.p.push(...v); out.n.push(...(up ? slope(v[0], v[2]) : normal)); out.c.push(...colour); }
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
