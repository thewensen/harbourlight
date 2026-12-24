// The shapes and paintwork of cars, buses, trams and ferries. The bodies are smooth lofts; windows, lamps, doors, grilles and seams are
// drawn on them by the shaders, in metres on the vehicle itself (x to its left, y up, z forward), so they stay sharp from any distance.
import * as THREE from 'three';
import { env, lit } from './sky.js';
import { MIRROR } from './surface.js';

const PART = { body: 0, wheel: 1, rubber: 2, metal: 3, dark: 4, panel: 5 };

/** Collects lofts, boxes and wheels into one indexed mesh. tag: a spot on the part (or its shade), then which part it is. */
class Kit {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; }

  /** A skin over rows of points, each row running from the middle of the floor round the left side to the middle of the roof; the right side mirrors it. */
  loft(rows, part = PART.body, tag = [0, 0], mirror = true) {
    const R = rows.length, C = rows[0].length, n = Array.from({ length: R * C }, () => [0, 0, 0]), at = (r, c) => rows[r][c], tris = [], mid = rows.flat().reduce((m, q) => [m[0] + (mirror ? 0 : q[0] / (R * C)), m[1] + q[1] / (R * C), m[2] + q[2] / (R * C)], [0, 0, 0]);
    let vote = 0;
    for (let r = 0; r + 1 < R; r++) for (let c = 0; c + 1 < C; c++) for (const t of [[[r, c], [r, c + 1], [r + 1, c + 1]], [[r, c], [r + 1, c + 1], [r + 1, c]]]) {
      const [a, b, d] = t.map(([x, y]) => at(x, y)), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]), k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...k); if (l < 1e-9) continue;
      const ids = t.map(([x, y]) => x * C + y); tris.push(ids); vote += k[0] * (a[0] + b[0] + d[0] - 3 * mid[0]) + k[1] * (a[1] + b[1] + d[1] - 3 * mid[1]) + k[2] * (a[2] + b[2] + d[2] - 3 * mid[2]);
      for (const id of ids) for (let j = 0; j < 3; j++) n[id][j] += k[j];
    }
    if (vote < 0) { for (const t of tris) t.reverse(); for (const v of n) for (let j = 0; j < 3; j++) v[j] *= -1; } // facing outwards
    const share = new Map(); rows.flat().forEach((q, id) => { const key = q.map((v) => v.toFixed(3)).join(), s = share.get(key); if (s) { for (let j = 0; j < 3; j++) s[j] += n[id][j]; n[id] = s; } else share.set(key, n[id]); }); // corners in one place get one direction
    for (const m of mirror ? [1, -1] : [1]) {
      const base = this.p.length / 3;
      rows.flat().forEach((q, id) => { const v = n[id].slice(); if (mirror && Math.abs(q[0]) < 1e-4) v[0] = 0; const l = Math.hypot(...v) || 1; this.p.push(q[0] * m, q[1], q[2]); this.n.push((v[0] / l) * m, v[1] / l, v[2] / l); this.t.push(...tag, part); });
      for (const [a, b, c] of tris) this.i.push(...(m > 0 ? [a, b, c] : [a, c, b]).map((v) => v + base));
    }
    return this;
  }

  /** Four corners seen from outside, with the way they face. */
  quad(q, n, part, tag) {
    const base = this.p.length / 3, [a, b, c] = q, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], good = k[0] * n[0] + k[1] * n[1] + k[2] * n[2] > 0;
    q.forEach((v) => { this.p.push(...v); this.n.push(...n); this.t.push(...tag, part); }); this.i.push(...(good ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((v) => v + base)); return this;
  }

  /** A box with its base at y; shade is how light it is. */
  box(x, y, z, w, h, d, shade = 0.03, part = PART.dark) {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2], t = [shade, 0];
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], part, t).quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], part, t).quad([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], part, t);
    return this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], part, t).quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], part, t).quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], part, t);
  }

  /** x: the outer face. The spokes are drawn by the shader, so that they can turn. */
  wheel(x, z, r, side, wide = 0.21) {
    const N = 22, base = this.p.length / 3, rows = [[x - side * wide, r * 0.8, -side, 0], [x - side * (wide - 0.02), r * 0.97, -side * 0.6, 0.8], [x - side * (wide - 0.05), r, 0, 1], [x - side * 0.05, r, 0, 1], [x - side * 0.015, r * 0.97, side * 0.6, 0.8]]; // tyre
    for (const [X, q, nx, nr] of rows) for (let k = 0; k <= N; k++) { const a = (k / N) * Math.PI * 2, l = Math.hypot(nx, nr); this.p.push(X, r + Math.sin(a) * q, z + Math.cos(a) * q); this.n.push(nx / l, (Math.sin(a) * nr) / l, (Math.cos(a) * nr) / l); this.t.push(a, X, PART.rubber); }
    for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k < N; k++) { const a = base + j * (N + 1) + k, b = a + N + 1; this.i.push(...(side > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
    const c = this.p.length / 3; this.p.push(x - side * 0.03, r, z); this.n.push(side, 0, 0); this.t.push(0, 0, PART.wheel);
    for (let k = 0; k <= N; k++) { const a = (k / N) * Math.PI * 2; this.p.push(x - side * 0.012, r + Math.sin(a) * r * 0.975, z + Math.cos(a) * r * 0.975); this.n.push(side, 0, 0); this.t.push(Math.cos(a) * 0.975, Math.sin(a) * 0.975, PART.wheel); if (k) this.i.push(...(side > 0 ? [c, c + k + 1, c + k] : [c, c + k, c + k + 1])); }
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n, (v) => Math.round(v * 127)), 3, true)); g.setAttribute('tag', new THREE.Float32BufferAttribute(this.t, 3)); g.setIndex(this.i); return g;
  }
}

/** Straight lines through points [z, value], with the corners rounded off. */
const curve = (pts, round = 0.12) => {
  const f = (z) => { if (z <= pts[0][0]) return pts[0][1]; for (let i = 0; i + 1 < pts.length; i++) if (z <= pts[i + 1][0]) { const [a, u] = pts[i], [b, v] = pts[i + 1]; return u + ((v - u) * (z - a)) / (b - a); } return pts.at(-1)[1]; };
  return (z) => { let s = 0; for (let k = -3; k <= 3; k++) s += f(z + (k / 3) * round) * (4 - Math.abs(k)); return s / 16; };
};

// ---------- cars ----------

/** deck: height of bonnet, belt and boot along the car; roof: the glasshouse above it (glass: where its lines start, [windscreen foot, roof front, roof rear, rear screen foot]). */
function car({ nose, tail, w, deck, roof, glass, wheels, r, tall, pillar, doors, lamp, tailLamp, kind, plan = 0.16, keel = 0.2 }) {
  const kit = new Kit(), D = curve(deck, 0.1), H = curve(roof, 0.1), rows = [], N = 46;
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = tail + (nose - tail) * (t - Math.sin(t * Math.PI * 2) * 0.09), e = Math.min(z - tail, nose - z), end = Math.max(0, 1 - e / 0.55), fore = z > 0; // more slices near the ends
    const W = w * (1 - plan * end ** 2.6), top = D(z) - 0.1 * Math.max(0, 1 - e / 0.12) ** 2, g = Math.max(0, H(z) - top), low = keel + (fore ? 0.05 : 0.1) * end ** 2, y = (k) => low + (top - low) * k, hood = 0.05 * (1 - Math.min(1, g / 0.3)), up = (x, k) => [W * x, top + g * k + hood * (1 - x * x) + 0.02 * k * (1 - x * x), z];
    rows.push([[0, low, z], [W * 0.84, low, z], [W * 0.95, low + 0.05, z], [W * 0.985, y(0.3), z], [W, y(0.55), z], [W * 0.998, y(0.74), z], [W * 0.985, y(0.9), z], [W * 0.955, y(0.985), z], up(0.915, 0.02), up(0.87, 0.3), up(0.82, 0.62), up(0.775, 0.86), up(0.71, 0.955), up(0.55, 0.99), up(0.28, 1), up(0, 1)]);
  }
  for (const [k, row] of [[0, rows[0]], [N, rows[N]]]) { const s = k ? 1 : -1, mid = (row[1][1] + row.at(-1)[1]) / 2, face = [0.985, 0.94, 0.85, 0.55, 0].map((q, j) => row.map(([x, y, z]) => [x * q, mid + (y - mid) * (1 - (1 - q) * 0.8), z + s * [0.016, 0.04, 0.062, 0.082, 0.088][j]])); if (k) rows.push(...face); else rows.unshift(...face.reverse()); }
  kit.loft(rows);
  for (const z of wheels) { kit.box(0, keel, z, w * 1.2, 0.95 - keel, r * 2 + 0.2, 0.003); for (const side of [1, -1]) kit.wheel(side * (w - 0.012), z, r, side); }
  for (const side of [1, -1]) { // mirrors, on the front of the side windows
    const [x, y, z] = [side * (w + 0.09), D(glass[0] - 0.4) + 0.085, glass[0] - 0.42], ring = Array.from({ length: 13 }, (_, k) => (k / 12) * Math.PI * 2); kit.loft([[-0.05, 0], [-0.05, 0.95], [0.02, 1], [0.08, 0.7], [0.1, 0]].map(([dz, k]) => ring.map((a) => [x + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.55 * 0.1 * k, y + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.55 * 0.062 * k, z + dz])), PART.panel, [0, 0], false).box(side * (w - 0.01), y - 0.05, z + 0.02, 0.16, 0.03, 0.05);
  }
  kit.box(0, keel - 0.04, 0, w * 1.5, 0.06, (nose - tail) * 0.8, 0.005);
  const belt = D(pillar), slope = (D(glass[0] - 0.3) - D(glass[3] + 0.4)) / (glass[0] - glass[3] - 0.7);
  return { length: nose - tail, width: w * 2, geometry: kit.geometry(), kind: 'car', shape: [[w, belt - slope * pillar, slope, tall], glass, [...wheels, r + 0.055, r], [pillar, ...doors, kind], [nose, tail, lamp, tailLamp]].map((v) => new THREE.Vector4(...v)) };
}

const CARS = [
  car({ kind: 0, nose: 2.32, tail: -2.32, w: 0.91, r: 0.335, wheels: [-1.38, 1.42], tall: 1.45, lamp: 0.66, tailLamp: 0.83, pillar: -0.02, doors: [1.02, -1.02], glass: [1.3, 0.42, -0.72, -1.72],
    deck: [[-2.32, 0.9], [-2.2, 1.0], [-1.6, 1.02], [0, 0.97], [1.2, 0.95], [1.9, 0.82], [2.32, 0.68]], roof: [[-1.78, 0.98], [-0.8, 1.38], [-0.3, 1.45], [0.1, 1.45], [0.46, 1.39], [1.36, 0.93]] }),
  car({ kind: 1, nose: 2.3, tail: -2.3, w: 0.94, r: 0.375, wheels: [-1.36, 1.4], tall: 1.68, lamp: 0.8, tailLamp: 0.98, pillar: -0.06, doors: [1.0, -1.05], keel: 0.27, glass: [1.24, 0.42, -1.72, -2.16],
    deck: [[-2.3, 1.02], [-2.1, 1.1], [0, 1.06], [1.15, 1.06], [1.9, 0.97], [2.3, 0.82]], roof: [[-2.22, 1.06], [-1.85, 1.56], [-1.2, 1.66], [-0.2, 1.68], [0.44, 1.61], [1.3, 1.04]] }),
  car({ kind: 1, nose: 2.02, tail: -1.98, w: 0.87, r: 0.315, wheels: [-1.22, 1.3], tall: 1.48, lamp: 0.68, tailLamp: 0.88, pillar: -0.08, doors: [0.92, -0.98], glass: [1.2, 0.38, -1.4, -1.86],
    deck: [[-1.98, 0.9], [-1.8, 0.99], [0, 0.95], [1.1, 0.94], [1.7, 0.82], [2.02, 0.68]], roof: [[-1.92, 0.95], [-1.5, 1.36], [-0.9, 1.46], [-0.1, 1.48], [0.4, 1.42], [1.26, 0.92]] }),
  car({ kind: 2, nose: 2.55, tail: -2.6, w: 0.97, r: 0.345, wheels: [-1.5, 1.62], tall: 1.96, lamp: 0.78, tailLamp: 1.05, pillar: 0.5, doors: [1.5, -0.75], keel: 0.24, plan: 0.09, glass: [1.92, 1.2, -2.5, -2.58],
    deck: [[-2.6, 1.08], [0, 1.1], [1.8, 1.08], [2.3, 0.94], [2.55, 0.76]], roof: [[-2.6, 1.9], [-2.3, 1.95], [0.6, 1.96], [1.2, 1.88], [1.98, 1.06]] }),
];

// ---------- buses and trams ----------

/** A long rounded box. ends: [z, how far the sides draw in, height] towards each end. */
function hull(kit, { w, floor, top, rows, corner = 0.2, lean = 0.02 }) {
  kit.loft(rows.map(([z, k = 1, h = top, lift = 0]) => { const W = w * k, low = floor + lift, c = Math.min(corner, (h - low) * 0.3, W * 0.5), arc = [0, 1, 2, 3, 4].map((i) => { const a = (i / 4) * Math.PI * 0.5; return [W * (1 - lean) - c * (1 - Math.cos(a)), h - c * (1 - Math.sin(a)), z]; }); return [[0, low, z], [W * 0.94, low, z], [W * 0.99, low + 0.06, z], [W, low + (h - low) * 0.3, z], [W * 0.995, low + (h - low) * 0.6, z], ...arc, [W * 0.4, h + 0.025, z], [0, h + 0.035, z]]; }));
  return kit;
}
const closed = (z, k, h, s) => [[z, k * 0.97, h - 0.03, 0.03], [z + s * 0.04, k * 0.9, h - 0.12, 0.08], [z + s * 0.05, k * 0.5, h - 0.8, 0.35], [z + s * 0.05, 0, h - 1.3, 0.6]];

const BUS = (() => {
  const kit = new Kit(), top = 3.02; hull(kit, { w: 1.25, floor: 0.3, top, rows: [...closed(-5.98, 0.95, top, -1).reverse(), [-5.9, 0.98], [-5.7, 1], ...[-4, -2, 0, 2, 4].map((z) => [z]), [5.45, 1], [5.72, 0.985, 3], [5.88, 0.955, 2.96], ...closed(5.96, 0.92, 2.9, 1)] });
  for (const z of [-3.3, 3.45]) for (const side of [1, -1]) kit.wheel(side * 1.235, z, 0.49, side, 0.3);
  kit.box(0, 3.02, -2.6, 1.9, 0.2, 3.2, 0.55, PART.panel).box(0, 3.02, 2.2, 1.7, 0.16, 1.9, 0.55, PART.panel).box(0, 0.24, 0, 2.2, 0.08, 10, 0.005);
  for (const side of [1, -1]) kit.box(side * 1.42, 2.62, 5.98, 0.42, 0.05, 0.06).box(side * 1.6, 2.02, 6.0, 0.2, 0.6, 0.1);
  return { length: 12, width: 2.5, bus: true, geometry: kit.geometry(), kind: 'bus', shape: [new THREE.Vector4(-3.3, 3.45, 0.56, 0.49)] };
})();
export const MODELS = [CARS[0], CARS[1], BUS, CARS[2], CARS[3]];

/** A five-part low-floor tram: a cab for each end, and a middle section. */
export function tramParts() {
  const make = (cab) => {
    const kit = new Kit(), top = 3.3, end = [[-3.22, 0.985, 3.27], [-3.28, 0.9, 3.2], [-3.29, 0, 1.8, 1.4]].reverse();
    hull(kit, { w: 1.32, floor: 0.12, top, corner: 0.28, lean: 0.035, rows: cab ? [...end, [-3], [-1], [1], [1.7, 0.995, 3.29], [2.1, 0.975, 3.2], [2.45, 0.945, 2.98], [2.75, 0.905, 2.6], [3.02, 0.85, 2.12], [3.22, 0.79, 1.7], [3.36, 0.73, 1.38, 0.02], [3.44, 0.64, 1.18, 0.06], [3.48, 0.5, 1.02, 0.14], [3.5, 0.28, 0.88, 0.26], [3.505, 0, 0.72, 0.42]] : [...end, [-3], [-1], [1], [3], ...end.map(([z, ...r]) => [-z, ...r]).reverse()] });
    kit.box(0, 3.3, cab ? -1 : 0, 1.9, 0.34, cab ? 3.6 : 5.2, 0.4, PART.metal).box(0, 0.35, -3.4, 2.3, 2.7, 0.4, -1); if (!cab) kit.box(0, 0.35, 3.4, 2.3, 2.7, 0.4, -1); // the folding walkway between two parts
    return { geometry: kit.geometry(), kind: 'tram', shape: [new THREE.Vector4(cab ? 1 : 0, 0, 0, 0)] };
  };
  return [make(true), make(false)];
}

// ---------- ferries ----------

/** A double-ended green and cream harbour ferry, 42 m long. */
export function ferry() {
  const kit = new Kit(), L = 21, wide = (z, w = 4.75) => w * Math.max(0, 1 - Math.abs(z / L) ** 3.4) ** 0.62, zs = Array.from({ length: 41 }, (_, i) => -L + (i / 40) * 2 * L), sheer = (z) => 1.35 + 0.75 * Math.abs(z / L) ** 2.4;
  kit.loft(zs.map((z) => { const W = wide(z), y = sheer(z); return [[0, -1.6, z * 0.93], [W * 0.62, -1.5, z * 0.93], [W * 0.86, -0.7, z * 0.95], [W * 0.95, 0.2, z * 0.98], [W, y - 0.5, z], [W + 0.09 * Math.min(1, W), y - 0.42, z], [W + 0.09 * Math.min(1, W), y - 0.26, z], [W, y - 0.2, z], [W, y + 0.16, z], [Math.max(0, W - 0.12), y + 0.16, z], [Math.max(0, W - 0.12), y, z], [0, y + 0.02, z]]; }), PART.body, [1, 0]);
  const house = (half, w, y0, y1, tag, e = 4) => { const rim = (y, out = 0) => { const o = []; for (let i = 0; i <= 44; i++) { const a = (i / 44) * Math.PI; o.push([(w + out) * Math.min(1, Math.abs(Math.sin(a)) ** (2 / e)), y, -(half + out) * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** (2 / e)]); } return o; }; kit.loft([rim(y0), rim(y0 + 0.02), rim(y1 - 0.02), rim(y1)], PART.body, tag); return rim; };
  const slab = (half, w, y, h, tag, e = 4) => { const rim = house(half, w, y, y + h, tag, e); for (const [k, q] of [[1, y + h], [-1, y]]) { const o = rim(q); for (let i = 0; i + 1 < o.length; i++) for (const m of [1, -1]) kit.quad([[0, q, o[i][2]], [o[i][0] * m, q, o[i][2]], [o[i + 1][0] * m, q, o[i + 1][2]], [0, q, o[i + 1][2]]], [0, k, 0], PART.body, tag); } };
  house(15.4, 4.15, 1.4, 4.1, [2, 1.4]); slab(17.2, 4.6, 4.1, 0.24, [3, 0]); house(12.6, 3.75, 4.34, 6.75, [2, 4.34]); slab(14, 4.25, 6.75, 0.2, [3, 0]);
  const rail = (path, y, h = 1) => { for (let i = 0; i + 1 < path.length; i++) { const [a, b] = [path[i], path[i + 1]], n = [0, 1, 0]; for (const [q, t] of [[y(a) + h, 0.05], [y(a) + h * 0.66, 0.025], [y(a) + h * 0.33, 0.025]]) { const d = y(b) - y(a); for (const m of [1, -1]) kit.quad([[a[0] * m, q, a[1]], [b[0] * m, q + d, b[1]], [b[0] * m, q + d + t, b[1]], [a[0] * m, q + t, a[1]]], [m, 0, 0], PART.panel, [0.7, 0]); } for (const m of [1, -1]) kit.box(a[0] * m, y(a), a[1], 0.05, h, 0.05, 0.7, PART.panel); } };
  for (const s of [1, -1]) { rail([15.6, 16.8, 18, 19, 20, 20.6].map((z) => [Math.max(0.02, wide(z) - 0.1), z * s]), (q) => sheer(q[1]) + 0.1); rail([[4.1, 12.6 * s], [4.1, 14.2 * s], [3.4, 16.2 * s], [1.8, 16.9 * s], [0.02, 17 * s]], () => 4.34); }
  for (const s of [1, -1]) { const y = 6.95, o = 9.8 * s, n = 24, ring = (r, Y, k = 1) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * 1.75 * r, Y, o + Math.sin(a) * 1.9 * r * k]; }); kit.loft([ring(1, y), ring(1, y + 0.02), ring(0.98, y + 2.1), ring(0.98, y + 2.12)], PART.body, [4, y], false).loft([ring(1.2, y + 2.1), ring(1.24, y + 2.16), ring(1.2, y + 2.28), ring(0.6, y + 2.42), ring(0, y + 2.45)], PART.body, [5, 0], false); }
  const pipe = (z, r0, r1, y0, y1, tag, lean = 0) => { const ring = (r, y, k) => Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return [Math.cos(a) * r, y, z + Math.sin(a) * r * 1.25 + lean * k]; }); kit.loft([ring(r0, y0, 0), ring((r0 + r1) / 2, (y0 + y1) / 2, 0.5), ring(r1, y1, 1), ring(r1 * 0.8, y1, 1), ring(0, y1 - 0.2, 1)], PART.body, tag, false); };
  pipe(0, 1.05, 0.95, 6.95, 10.6, [6, 10.6]); pipe(6, 0.08, 0.05, 6.9, 13.6, [3, 0]); pipe(-6, 0.08, 0.05, 6.9, 13.6, [3, 0]); kit.box(0, 11.6, 6, 1.7, 0.12, 0.3, 0.7, PART.panel).box(0, 12.6, -6, 0.9, 0.06, 0.06, 0.7, PART.panel);
  for (const z of [-3.6, 3.6]) for (const m of [1, -1]) kit.box(m * 2.6, 6.95, z, 1, 0.55, 2.2, 0.75, PART.panel); // lifejacket lockers
  return { geometry: kit.geometry(), kind: 'ferry', shape: [new THREE.Vector4()] };
}

// ---------- paint and glass ----------

const COMMON = /* glsl */ `
varying vec3 vP, vO, vTag; varying vec4 vState; uniform vec4 uShape[5];
float coat = 0., px = .001; vec3 lamp = vec3(0.); bool hollow = false; // coat: how strongly it mirrors at a right angle; hollow: the inside, seen through a wheel arch
float slab2(vec2 p, vec2 c, vec2 h, float r) { vec2 d = abs(p - c) - h + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
float ink(float d) { return smoothstep(px, -px, d); }
float seam(float d, float w) { float s = max(w, px * .8); return smoothstep(s + px * .6, s - px * .6, abs(d)) * min(1., w / (px * .8)); }
float glyph(vec2 p, float k) { // one figure or letter, three dots by five
  if (p.x < 0. || p.y < 0. || p.x >= 3. || p.y >= 5.) return 0.;
  const int font[18] = int[18](31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695, 31015, 29847, 29842, 23186, 11245, 31609, 23407, 18727);
  return float((font[int(k)] >> int(12. + 2. - floor(p.x) - 3. * (4. - floor(p.y)))) & 1);
}
/** A yellow number plate, p from its middle, 37 by 11 cm. */
vec3 plate(vec2 p, float seed) {
  float ink1 = 0., k = floor((p.x + .162) / .054); vec2 q = vec2(p.x + .162 - k * .054, p.y + .036) / vec2(.0145, .0145);
  if (px < .02 && k >= 0. && k < 6.) ink1 = glyph(q, floor(hash(vec2(seed * 91., k)) * (k < 2. || k > 4. ? 7. : 10.) + (k < 2. || k > 4. ? 10. : 0.))); else ink1 = .35 * step(abs(p.y), .036) * step(abs(p.x), .16);
  return mix(vec3(.78, .56, .06), vec3(.02), ink1);
}
`;

const CAR = /* glsl */ `
float side_(vec2 q) { // inside the side windows, seen from the side: q is (z, y)
  vec4 a = uShape[0], g = uShape[1]; float belt = a.y + a.z * q.x, t = (q.y - belt) / (a.w - belt), van = step(1.5, uShape[3].w);
  float fore = mix(g.x, g.y, t) - .12 - q.x, aft = van > .5 ? q.x - (uShape[3].x + .06) : q.x - (mix(g.w, g.z, t) + .13), slope = (g.x - g.y) / (a.w - belt);
  return max(max(belt + .045 - q.y, q.y - (a.w - .125)), max(-fore / sqrt(1. + slope * slope), -aft * .8));
}
/** What shows through a window: seats, and daylight from the far side. p: where the ray enters, r: its way. */
vec3 cabin(vec3 p, vec3 r) {
  vec4 a = uShape[0]; vec3 c = vec3(.012, .013, .014); float belt = a.y + .02;
  float tx = (a.x * .84 * sign(r.x) - p.x) / (abs(r.x) < 1e-3 ? 1e-3 : r.x), tb = r.y < -1e-3 ? (belt - .25 - p.y) / r.y : 1e3; vec3 h = p + r * min(tx, 6.);
  if (tx < tb && side_(h.zy) < 0. && h.y < a.w) c = mix(uHorizon, vec3(.5), .4) * mix(.05, .015, uNight);
  for (int i = 0; i < 2; i++) { float at = i == 0 ? uShape[3].x - .1 : uShape[3].x - .95, t = (at - p.z) / (abs(r.z) < 1e-3 ? 1e-3 : r.z); vec3 s = p + r * t; if (t < 0. || t > 5. || uShape[3].w > 1.5 && i == 1) continue; // two rows of seats with head rests
    float d = min(slab2(vec2(abs(s.x) - .37, s.y), vec2(0., belt - .1), vec2(.22, .2), .07), slab2(vec2(abs(s.x) - .37, s.y), vec2(0., belt + .2), vec2(.12, .075), .05)); c = mix(c, vec3(.028, .027, .026), smoothstep(.02, -.02, d)); }
  return c;
}
void paintwork(inout vec3 col, vec3 ray) {
  vec4 a = uShape[0], g = uShape[1], wh = uShape[2], dr = uShape[3], en = uShape[4]; vec3 p = vP, n = normalize(vO); float ax = abs(p.x), seed = floor(vState.w * 997. + .5) / 997., van = step(1.5, dr.w), suv = step(.5, dr.w) * (1. - van), belt = a.y + a.z * p.z;
  float arch = min(length(p.zy - vec2(wh.x, wh.w)), length(p.zy - vec2(wh.y, wh.w))) - wh.z; if (ax > a.x * .55 && arch < 0. && p.y < belt) discard;
  if (hollow) return;
  coat = .05; bool front = p.z > en.x - .62 && p.y < belt + .02, rear = p.z < en.y + (van > .5 ? .06 : .4); vec3 black = vec3(.012);
  float glass = 0., flank = step(.35, abs(n.x));
  // seams, sills and handles along the side
  if (flank > .5 && !front || abs(n.x) > .8) {
    float d1 = p.z - dr.y + .12 * smoothstep(.6, .25, p.y), d2 = p.z - dr.x, d3 = p.z - dr.z - .05, body = step(.3, p.y) * step(p.y, belt + .03), line = max(max(seam(d1, .004), seam(d2, .004)), max(seam(d3, .004) * step(.09, arch), seam(arch - .09, .004) * step(0., d3) * step(p.z, dr.x)) * step(dr.w, 1.5)) * body;
    line = max(line, seam(p.y - .3, .004) * step(dr.z, p.z) * step(p.z, dr.y)); col *= 1. - .82 * line;
    float grip = slab2(p.zy, vec2(dr.x + .2, belt - .13), vec2(.1, .014), .012); grip = min(grip, slab2(p.zy, vec2(dr.z + .2, belt - .13), vec2(.1, .014), .012)); col *= 1. - .5 * smoothstep(.022, .0, grip + .008) * step(p.y, belt - .125); col = mix(col, col * 1.25 + .02, ink(grip));
    col *= 1. - .16 * smoothstep(.05, 0., abs(p.y - belt + .19)) * step(p.y, belt - .19); // the crease under the handles
    float low = mix(.275, .33, suv); col = mix(col, black, ink(p.y - low) * .95); coat *= 1. - .8 * ink(p.y - low);
    if (suv > .5 && p.y < belt - .15) { float clad = ink(arch - .055); col = mix(col, black * 1.6, clad); coat *= 1. - .8 * clad; }
  }
  // glass
  float s = side_(p.zy), t = (p.y - belt) / (a.w - belt);
  if (abs(n.x) > .5 && p.y > belt - .02) { float trim_ = ink(s - .02); col = mix(col, black, trim_); glass = ink(s) * (1. - ink(abs(p.z - dr.x) - .05)); if (dr.w < 1.5) glass *= 1. - ink(abs(p.z - dr.z + .1) - .025); }
  if (p.y > belt - .05 && abs(n.x) < .75) {
    float wide_ = ax - a.x * mix(.885, .74, t) + .03, high = max(belt + .02 - p.y, p.y - a.w + .055), w1 = max(wide_, high) * step(.12, n.z) + step(n.z, .12) * 9., w2 = max(wide_ + .03, high + .03 + .28 * van) * step(.12, -n.z) + step(-n.z, .12) * 9.; if (van > .5) w2 = max(w2, .035 - ax); w1 = max(w1, p.z - g.x - .02); w2 = max(w2, g.w - p.z - .02); // not the lips of the bonnet and boot, which also rise above the sills
    float d = min(w1, w2); col = mix(col, black, ink(d - .03)); glass = max(glass, ink(d)); if (d > 0. && d < .05) coat = .05;
    if (w1 < 0.) { float wipe = min(abs(p.y - belt - .05 - (p.x + .5) * .1), abs(p.y - belt - .05 - (p.x - .1) * .1)); glass *= 1. - ink(wipe - .009) * step(p.y, belt + .13); }
  }
  // bonnet and boot lid
  if (n.y > .5 && p.z > g.x - .02) { float k = (p.z - g.x) / (en.x - g.x); col *= 1. - .8 * max(seam(ax - a.x * mix(.83, .74, k), .004), seam(p.z - en.x + .2 + ax * ax * .12, .004) * step(ax, a.x * .76)); if (p.z < g.x + .1 && ax < a.x * .74) { col = mix(col, black, .9); coat = .01; } }
  if (front && n.z > .08) {
    float lift = (ax - a.x * .7) * .22, lampD = slab2(vec2(ax, p.y - lift), vec2(a.x * .74, en.z), vec2(a.x * .235, .058 + .012 * suv), .04), grille = slab2(vec2(ax, p.y), vec2(0., en.z - .035), vec2(a.x * .4, .062 + .03 * suv), .03), intake = slab2(vec2(ax, p.y), vec2(0., .34 + .06 * suv), vec2(a.x * .6, .065), .04), vent = slab2(vec2(ax, p.y), vec2(a.x * .84, .4 + .05 * suv), vec2(.05, .075), .03);
    float holes = min(min(grille, intake), vent) + step(n.z, .45) * 9.; grille += step(n.z, .45) * 9.; float slats = .3 + .7 * step(.45, fract(p.y / .028)); if (px > .02) slats = .65; col = mix(col, vec3(.02) * slats, ink(holes)); coat *= 1. - ink(holes); col = mix(col, vec3(.3), seam(grille, .007) * .8);
    col *= 1. - .7 * seam(p.y - (en.z - .17), .003) * step(ax, a.x * .95) * step(0., grille); // top of the bumper
    float in_ = ink(lampD); if (in_ > 0.) { vec2 q = vec2(ax - a.x * .7, p.y - lift - en.z); float eye = min(length(q) - .038, length(q - vec2(.105, 0.)) - .034), brow = abs(q.y - .042) - .008; col = mix(col, vec3(.05) + .5 * ink(eye + .012), in_); lamp += in_ * (vec3(1., .98, .92) * (ink(brow) * mix(.9, 2.4, uNight) + ink(eye + .008) * mix(.12, 9., uNight))); coat = mix(coat, .1, in_); }
    float pl = slab2(p.xy, vec2(0., .47 + .06 * suv), vec2(.186, .055), .01); if (pl < 0.) { col = plate(p.xy - vec2(0., .47 + .06 * suv), seed); coat = .02; }
  }
  if (rear) {
    float tall_ = suv + van, d = tall_ > .5 ? slab2(vec2(ax, p.y), vec2(a.x * .87, en.w), vec2(a.x * .13, .1 + .1 * van), .04) : slab2(vec2(ax, p.y - (ax - a.x * .7) * .1), vec2(a.x * .76, en.w), vec2(a.x * .25, .052), .035); d = max(d, p.z - en.y - .3);
    float in_ = ink(d) * step(p.y, belt + .1); vec2 q = vec2(ax - a.x * .87, p.y - en.w); float strip = ink(abs(tall_ > .5 ? q.x + .02 : q.y) - .016), clear_ = ink(slab2(q, tall_ > .5 ? vec2(0., -.075) : vec2(-.23, 0.), vec2(.05, .03), .01));
    col = mix(col, mix(vec3(.22, .006, .006), vec3(.35), clear_), in_); lamp += in_ * vec3(1., .02, .01) * (1. - clear_) * (strip * (mix(.12, 1.6, uNight) + vState.y * 2.2) + .05 + vState.y * .5); coat = mix(coat, .08, in_);
    if (n.z < -.2) { float py = tall_ > .5 ? .74 : .62, pl = slab2(p.xy, vec2(0., py), vec2(.186, .055), .01), nook = slab2(p.xy, vec2(0., py + .02), vec2(.28, .1), .03); col *= 1. - .35 * ink(nook); if (pl < 0.) { col = plate(p.xy * vec2(-1., 1.) - vec2(0., py), seed); coat = .02; lamp += col * uNight * .5; }
      col *= 1. - .75 * seam(p.y - py + .15, .004); col = mix(col, black, ink(p.y - .4 - .05 * tall_) * .95); if (van > .5) col *= 1. - .8 * seam(p.x, .005); float refl = slab2(vec2(ax, p.y), vec2(a.x * .72, .45 + .05 * tall_), vec2(.09, .014), .01); col = mix(col, vec3(.3, .01, .01), ink(refl)); }
  }
  if (glass > 0.) { vec3 seen = cabin(p, ray); col = mix(col, vec3(0.), glass); lamp += glass * seen; coat = mix(coat, .085, glass); }
}
`;

const BUS_GLSL = /* glsl */ `
/** Rows of seats and heads behind a long window, lit from the ceiling after dark. */
vec3 saloon(vec3 p, vec3 r, float floor_, float half_, float seed) {
  float t = (half_ * .45 * sign(r.x) * -1. * -1. - p.x) / (abs(r.x) < .05 ? .05 * sign(r.x + 1e-5) : r.x); if (t < 0.) t = 1.; vec3 h = p + r * min(t, 4.); vec3 c = vec3(.012, .013, .014) + mix(uHorizon, vec3(.6), .5) * mix(.022, 0., uNight) * smoothstep(floor_ + .5, floor_ + 1.4, h.y);
  float cell = floor(h.z / .82), who = hash(vec2(cell, seed * 31. + sign(r.x))); vec2 q = vec2(fract(h.z / .82) * .82 - .41, h.y - floor_ - .55);
  float tall = .74 + .2 * fract(who * 7.), seat = min(slab2(q, vec2(-.2, .2), vec2(.06, .42), .05), slab2(q, vec2(-.02, -.1), vec2(.22, .08), .05)), head = min(length((q - vec2(.02 + .08 * fract(who * 13.), tall)) * vec2(1.15, 1.)) - .105, slab2(q, vec2(.0, tall - .5), vec2(.2, .34), .16)); float warm = uNight * .55;
  c += warm * vec3(1., .93, .8) * (.35 + .65 * smoothstep(floor_ + .6, floor_ + 2.2, h.y)); c = mix(c, vec3(.012, .025, .045) + warm * vec3(.05, .1, .2), smoothstep(.02, -.02, seat)); if (who > .5) c = mix(c, mix(vec3(.03, .022, .018), vec3(.018, .022, .03), fract(who * 5.)) * (1. + 3. * warm), smoothstep(.02, -.02, head));
  float pole = abs(q.x + .36) - .017; c = mix(c, vec3(.2, .15, .012) * (.4 + warm), smoothstep(.015, 0., pole) * .8); return c;
}
void paintwork(inout vec3 col, vec3 ray) {
  vec3 p = vP, n = normalize(vO); float ax = abs(p.x), seed = floor(vState.w * 997. + .5) / 997.; vec4 wh = uShape[0]; float arch = min(length(p.zy - vec2(wh.x, wh.w)), length(p.zy - vec2(wh.y, wh.w))) - wh.z; if (ax > .8 && arch < 0. && p.y < 1.2) discard;
  if (hollow) return;
  coat = .045; vec3 white = vec3(.72, .74, .75), blue = vec3(.012, .15, .34), black = vec3(.012); float glass = 0., wave = p.z + 2.6 - p.y * .9; col = mix(white, vec3(.05, .42, .66), ink(wave - .35)); col = mix(col, blue, ink(wave)); // blue sweeps up over the back
  col = mix(col, blue, ink(p.y - .62) * step(p.z, 5.6)); col *= 1. - .06 * smoothstep(1., .3, p.y);
  if (abs(n.x) > .55) {
    float band = slab2(p.zy, vec2(.05, 1.95), vec2(5.5, .7), .12); col = mix(col, black, ink(band)); float cell = p.z / 1.52 + .5, f = (fract(cell) - .5) * 1.52; glass = ink(band + .035) * (1. - ink(abs(abs(f) - .76) - .02)); glass *= 1. - .8 * seam(p.y - 2.28, .012) * step(.5, hash(vec2(floor(cell), 4.)));
    if (p.x > 0.) for (int i = 0; i < 2; i++) { float at = i == 0 ? 4.88 : .35, wide_ = i == 0 ? .58 : .66, d = slab2(p.zy, vec2(at, 1.46), vec2(wide_, 1.1), .05); if (d < .03) { col = black; float leaf = abs(abs(p.z - at) - wide_ * .5) - wide_ * .5 + .055; glass = ink(max(d + .055, leaf)) * (1. - ink(abs(p.y - 1.05) - .02)); col = mix(col, vec3(.6, .42, .02), seam(abs(p.z - at) - .075, .012) * step(.75, p.y) * step(p.y, 1.75)); } }
    col *= 1. - .6 * max(seam(p.y - .62, .004), seam(f - .76, .004) * step(p.y, 1.22)); col *= 1. - .4 * ink(slab2(p.zy, vec2(-5.1, .95), vec2(.42, .18), .02)) * step(.5, fract(p.y / .05)); if (arch < .05) { col = mix(col, black, ink(arch - .035)); }
    float sideLamp = slab2(p.zy, vec2(floor(p.z / 2.) * 2. + 1., .7), vec2(.05, .018), .01); col = mix(col, vec3(.7, .25, .01), ink(sideLamp)); lamp += ink(sideLamp) * vec3(1., .4, .02) * uNight;
  } else if (n.z > .3) {
    float d = slab2(vec2(ax, p.y), vec2(0., 1.98), vec2(1.13, .9), .2); col = mix(col, black, ink(d)); glass = ink(max(d + .05, p.y - 2.42)); float wipe = min(abs(p.x * .35 + p.y - 1.42), abs(p.x * .35 + p.y - 1.12)); glass *= 1. - .9 * ink(wipe - .014) * step(ax, .9) * step(p.y, 1.75);
    vec2 q = (vec2(p.x + .98, p.y - 2.5)) / .045; float on = 0., k = floor(q.x / 4.), word = k < 3. ? floor(hash(vec2(seed * 17., k)) * 9.) + 1. : k == 5. ? 10. : k == 6. ? 11. : k == 7. ? 12. : k == 8. ? 13. : -1.; if (word >= 0. && k >= 0.) on = glyph(vec2(q.x - k * 4., q.y), word); if (px > .03) on = step(0., q.y) * step(q.y, 5.) * step(abs(p.x), .9) * .4; lamp += on * vec3(1., .52, .06) * mix(.75, 1.5, uNight);
    float eye = min(length(vec2(ax - .93, p.y - .72)) - .085, length(vec2(ax - .7, p.y - .72)) - .07), pod = slab2(vec2(ax, p.y), vec2(.83, .72), vec2(.27, .12), .1); col = mix(col, vec3(.06), ink(pod)); col = mix(col, vec3(.55), ink(eye)); lamp += ink(eye + .02) * vec3(1., .97, .9) * mix(.35, 8., uNight); col *= 1. - .6 * ink(slab2(p.xy, vec2(0., .5), vec2(.7, .07), .03)) * step(.4, fract(p.y / .035)); float pl = slab2(p.xy, vec2(0., .72), vec2(.186, .055), .01); if (pl < 0.) col = plate(p.xy - vec2(0., .72), seed);
  } else if (n.z < -.3) {
    float d = slab2(vec2(ax, p.y), vec2(0., 2.18), vec2(.95, .42), .12); col = mix(col, black, ink(d)); glass = ink(d + .05) * .8; float slats = ink(slab2(p.xy, vec2(0., 1.12), vec2(.85, .32), .04)); col = mix(col, col * (.25 + .5 * step(.5, fract(p.y / .055))), slats); float tail_ = ink(slab2(vec2(ax, p.y), vec2(1.07, 1.15), vec2(.055, .3), .03)); col = mix(col, vec3(.25, .008, .008), tail_); lamp += tail_ * vec3(1., .02, .01) * (mix(.1, 1.3, uNight) + vState.y * 1.8) * step(.25, fract(p.y / .2));
    float pl = slab2(p.xy, vec2(0., .62), vec2(.186, .055), .01); if (pl < 0.) col = plate(p.xy * vec2(-1., 1.) - vec2(0., .62), seed); col = mix(col, black, ink(p.y - .48));
  }
  if (n.y > .75) { col = white * .8; coat = .02; }
  if (glass > 0.) { col = mix(col, vec3(0.), glass); lamp += glass * saloon(p, ray, .4, 1.25, seed); coat = mix(coat, .075, glass); }
}
`;

const TRAM_GLSL = BUS_GLSL.slice(0, BUS_GLSL.indexOf('void paintwork')) + /* glsl */ `
void paintwork(inout vec3 col, vec3 ray) {
  if (hollow) return;
  vec3 p = vP, n = normalize(vO); float ax = abs(p.x), cab = uShape[0].x, seed = floor(vP.z) * 0. + .37; coat = .05; vec3 silver = vec3(.52, .54, .56), red = vec3(.42, .012, .02), black = vec3(.012); float glass = 0.; col = silver;
  float nose = cab * step(1.75, p.z); if (cab > .5) col = mix(col, red, ink(1.35 - p.z - (p.y - 1.) * .75) * step(p.y, 3.4));
  col = mix(col, vec3(.06, .065, .07), ink(2.93 - p.y) * step(abs(n.y), .8)); // roof fairing
  if (abs(n.x) > .5 && nose < .5 || abs(n.x) > .72) {
    float len = cab > .5 ? slab2(p.zy, vec2(-.75, 1.9), vec2(2.42, .88), .1) : slab2(p.zy, vec2(0., 1.9), vec2(3.05, .88), .1); col = mix(col, black, ink(len)); float f = (fract(p.z / 1.5 + .5) - .5) * 1.5; glass = ink(len + .04) * (1. - ink(abs(abs(f) - .75) - .012));
    float at = cab > .5 ? -1.5 : 0., d = slab2(p.zy, vec2(at, 1.46), vec2(.68, 1.2), .06); if (d < .02) { col = mix(red, silver, .0); float leaf = abs(abs(p.z - at) - .34) - .34 + .07; col = mix(col, black, ink(min(-(d + .03), .02 - abs(p.z - at)) + .03)); glass = ink(max(d + .1, leaf)); float knob = ink(length(p.zy - vec2(at + .55, 1.12)) - .03); lamp += knob * vec3(.1, .9, .2); }
    if (cab > .5) { float w = max(slab2(p.zy, vec2(2.1, 2.05), vec2(.55, .55), .1), p.z - 2.95 + (p.y - 1.5) * .7); col = mix(col, black, ink(w)); glass = max(glass, ink(w + .04)); }
    col *= 1. - .6 * max(seam(p.y - .42, .005), max(seam(p.y - .95, .004), seam(f - .75, .004) * step(p.y, .95)));
  }
  if (nose > .5 && n.z > .12) {
    float high = p.y - 1.28, d = max(ax - 1.13 + max(0., p.y - 2.) * .22, -high); col = mix(col, black, ink(max(d, p.y - 3.02))); glass = max(glass * step(.6, abs(n.x)), ink(max(d + .07, p.y - 2.55))); glass *= 1. - .9 * ink(abs(p.x * .9 + p.y - 1.75) - .015) * step(p.y, 2.1) * step(1.36, p.y);
    vec2 q = vec2(p.x + .6, p.y - 2.62) / .05; float k = floor(q.x / 4.), word = k == 0. ? 17. : k == 1. ? 3. : k == 3. ? 10. : k == 4. ? 11. : k == 5. ? 12. : k == 6. ? 13. : -1.; lamp += (word >= 0. && k >= 0. ? glyph(vec2(q.x - k * 4., q.y), word) : 0.) * vec3(1., .55, .08) * mix(.8, 1.4, uNight);
    float eye = slab2(vec2(ax, p.y - (ax - .6) * .25), vec2(.62, .98), vec2(.2, .035), .03); col = mix(col, vec3(.05), ink(eye - .03)); lamp += ink(eye) * vec3(1., .98, .93) * mix(1.1, 7., uNight); col *= 1. - .6 * seam(p.y - .55, .006); col = mix(col, vec3(.03), ink(slab2(p.xy, vec2(0., .4), vec2(.35, .09), .03)));
  }
  if (n.y > .8) { col = vec3(.3); coat = .01; } if (p.y < .3) { col = mix(col, vec3(.03), .8); coat = .01; }
  if (glass > 0.) { col = mix(col, vec3(0.), glass); lamp += glass * saloon(p, ray, .35, 1.32, seed); coat = mix(coat, .08, glass); }
}
`;

const FERRY_GLSL = /* glsl */ `
void paintwork(inout vec3 col, vec3 ray) {
  if (hollow) { col = vec3(.02); return; }
  vec3 p = vP, n = normalize(vO), cream = vec3(.72, .6, .36), green = vec3(.012, .1, .05); float kind = floor(vTag.x + .5), y0 = vTag.y, glass = 0.; coat = .03; col = cream; float grime = noise(vec2(p.z * 1.7, p.y * .35)) * .5 + noise(p.zy * .4) * .5;
  if (kind < 1.5) { // hull
    float y = 1.35 + .75 * pow(abs(p.z / 21.), 2.4); col = mix(green, cream, step(y - .48, p.y)); col = mix(col, vec3(.55, .5, .4), step(y - .23, p.y) * step(p.y, y - .02)); if (p.y < -.95) col = vec3(.16, .03, .02); col = mix(col, vec3(.65), seam(p.y + .92, .05)); if (n.y > .8) { col = vec3(.24, .2, .15) * (.75 + .3 * step(.04, fract(p.x / .14))); coat = .01; } col *= .75 + .35 * grime;
  } else if (kind < 2.5) { // cabin sides with a row of windows
    vec2 q = vec2(abs(n.x) > .6 ? p.z : p.x * 1.2, p.y - y0); float cell = (fract(q.x / 1.42 + .5) - .5) * 1.42, d = slab2(vec2(cell, q.y), vec2(0., 1.52), vec2(.55, .52), .12), door = slab2(vec2(p.z - 7.1 * sign(p.z), q.y), vec2(0., 1.1), vec2(.6, 1.02), .06) + step(abs(n.x), .6) * 9.;
    col = mix(col, vec3(.62, .52, .32), ink(d - .06)); col = mix(col, vec3(.02), ink(d)); glass = ink(d + .02) * (1. - ink(abs(q.y - 1.72) - .014)); if (door < .05) { col = mix(green * 1.4, vec3(.02), ink(door + .1)); glass = 0.; col = mix(col, cream, seam(door, .02)); }
    col = mix(col, green * 1.3, ink(q.y - .62)); col = mix(col, vec3(.7, .6, .4), seam(q.y - .66, .03)); col *= .82 + .25 * grime; float ring = abs(length(vec2(abs(p.z) - 9.9, q.y - .95)) - .27) - .08; if (abs(n.x) > .6) { vec2 e = vec2(abs(p.z) - 9.9, q.y - .95); col = mix(col, mix(vec3(.75, .16, .02), vec3(.75), step(.75, abs(cos(atan(e.y, e.x) * 2.)))), ink(ring)); if (ring < 0.) glass = 0.; }
  } else if (kind < 3.5) { col = n.y > .8 ? vec3(.3, .33, .3) : n.y < -.8 ? cream * .5 : vec3(.75, .68, .5); col *= .8 + .25 * grime; }
  else if (kind < 4.5) { float y = p.y - y0, a = atan(p.z - 9.8 * sign(p.z), p.x) * 9. / 3.14159; col = cream; float d = max(abs(y - 1.38) - .42, abs(fract(a) - .5) - .43); col = mix(col, vec3(.02), step(d, 0.)); glass = step(d, -.02); }
  else if (kind < 5.5) col = green * 1.2; else { col = p.y > y0 - .85 ? vec3(.015) : green * 1.2; col = mix(col, cream, step(abs(p.y - y0 + 1.15), .16)); }
  if (glass > 0.) { col = mix(col, vec3(0.), glass); lamp += glass * mix(vec3(.02, .025, .025), vec3(1., .78, .5) * (.35 + .4 * hash(vec2(floor(p.z / 1.42 + .5), y0))), uNight); coat = mix(coat, .08, glass); }
}
`;

/** The loose parts every vehicle shares, then its own paintwork, then the mirror-like layer over all of it. */
const FINISH = /* glsl */ `
void vehicle(inout vec3 col, vec3 ray) {
  px = max(length(fwidth(vP)) * .6, 1e-4); hollow = !gl_FrontFacing; float part = floor(vTag.z + .5);
  if (part > .5) {
    if (part < 1.5) { // a wheel: tyre wall, alloy rim and spokes, which blur together at speed
      vec2 q = vTag.xy; float r = length(q), s = sin(vState.x), c = cos(vState.x), fast = smoothstep(3., 10., vState.z); q = mat2(c, s, -s, c) * q; float a = atan(q.y, q.x) / 6.28318 * 5., f = abs(fract(a) - .5) * 1.2566 * r, w = fwidth(r) + .004; bool big = uShape[0].z > .5 && uShape[0].z < .6;
      float spoke = big ? smoothstep(.0, .03, abs(length(q - normalize(q) * .42) - .0) - .0) * step(.1, abs(fract(a * 1.6) - .5)) : smoothstep(w, -w, abs(f - .085) - .045 + .03 * r); spoke = mix(spoke, big ? .8 : .42, fast); spoke = max(spoke, smoothstep(.17 + w, .17 - w, r)); spoke = max(spoke, smoothstep(.6 - w, .6 + w, r));
      float disc = smoothstep(.46 + w, .46 - w, r) * .1; vec3 metal = vec3(.42, .43, .45) * (.55 + .5 * smoothstep(.1, .66, r)); col = mix(vec3(.008 + disc), metal, spoke); coat = spoke * .16; float tyre = smoothstep(.67 - w, .67 + w, r); col = mix(col, vec3(.017) * (1. + .5 * smoothstep(.02, .0, abs(r - .82))), tyre); coat *= 1. - tyre; col *= 1. - .8 * smoothstep(.02 + w, .0, abs(r - .67));
    } else if (part < 2.5) col = vec3(.014) * (.7 + .6 * step(.35, fract(vTag.x * 12.)));
    else if (part < 3.5) { col = vec3(vTag.x); coat = .04; }
    else if (part < 4.5) { col = vTag.x < 0. ? vec3(.03) * (.4 + step(.5, fract(vP.z / .07))) : vec3(vTag.x); coat = vTag.x < 0. ? 0. : .02; }
    else { if (vTag.x > 0.) col = vec3(vTag.x) * vec3(1., .97, .9); coat = vTag.x > 0. && vTag.x < .01 ? 0. : .05; if (vTag.x <= 0. && vO.z < -.8) { col = vec3(.02); coat = .6; } }
    if (part < 3.5 && vTag.x < .01) coat = 0.; hollow = false; return;
  }
  paintwork(col, ray); if (hollow) { col = vec3(.004); coat = 0.; lamp = vec3(0.); }
}
`;

export function vehicleMaterial({ kind, shape }) {
  const mat = lit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'vehicle-' + kind, (s) => {
    s.uniforms.uShape = { value: [...shape, ...Array(5)].slice(0, 5).map((v) => v ?? new THREE.Vector4()) };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 tag; varying vec3 vP, vO, vTag; varying vec4 vState; varying vec3 vLook;
      #ifdef USE_INSTANCING
      attribute vec4 state;
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vP = position; vO = normal; vTag = tag; mat4 whole = modelMatrix;
      #ifdef USE_INSTANCING
      vState = state; whole = modelMatrix * instanceMatrix;
      #else
      vState = vec4(0.);
      #endif
      vLook = ((whole * vec4(position, 1.)).xyz - cameraPosition) * mat3(whole); // the view ray as the vehicle sees it`);
    const own = { car: CAR, bus: BUS_GLSL, tram: TRAM_GLSL, ferry: FERRY_GLSL }[kind];
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vLook;\n${MIRROR}\n${COMMON}\n${own}\n${FINISH}\nvoid main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvehicle(diffuseColor.rgb, normalize(vLook));')
      .replace('#include <opaque_fragment>', `{ // clear coat and glass
        vec3 v = normalize(vRay), n = inverseTransformDirection(normal, viewMatrix), r = reflect(v, n); vec3 at = vRay + cameraPosition; float open = skyVisible(at, vec3(0.)), f = coat + (coat > .001 ? (1. - coat) * .5 * pow(1. - max(dot(-v, n), 0.), 5.) : 0.);
        vec3 seen = r.y < 0. ? mix(uBounce * .22, uHorizon * .12, open) : mix(mirror(r, .13 + (at.x + at.z) * .004, 1.5) * mix(.55, 1., open), skyView(r) * mix(.45, 1., open), smoothstep(mix(.75, .25, open), 1., r.y));
        seen = min(seen, vec3(mix(.55, 1.6, open))); float sunlit = clamp(dot(reflectedLight.directDiffuse, vec3(1.)) / (dot(diffuseColor.rgb, vec3(1.)) + .004), 0., 1.);
        outgoingLight = outgoingLight * (1. - f) + seen * f + lamp + uSunColor * pow(max(dot(r, uSun), 0.), 350.) * step(.001, coat) * sunlit * 9. * (1. - uNight); }
      #include <opaque_fragment>`);
  });
  return mat;
}

/** Shade under a vehicle, and at night the light its lamps throw on the road ahead. */
export function underMaterial(half, wide, lamps) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uNight: env.uNight, uSize: { value: new THREE.Vector3(half, wide, lamps) } },
    vertexShader: 'varying vec2 vU; void main() { vU = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vU; uniform float uNight; uniform vec3 uSize; void main() {
      vec2 d = max(abs(vU) - uSize.yx + vec2(.35), 0.); float dark = .82 * smoothstep(.75, 0., length(d)), z = vU.y - uSize.x, a = abs(vU.x) - uSize.y * .62; vec3 pool = vec3(0.);
      if (uNight > .3 && z > 0. && uSize.z > 0.) pool = vec3(1., .9, .72) * uSize.z * exp(-a * a / (.35 + z * z * .05)) * smoothstep(0., 2., z) * exp(-z * .24) * smoothstep(13., 8., z);
      else if (uNight > .3 && z < -uSize.x * 2. && uSize.z > 0.) pool = vec3(.07, .002, .001) * exp((z + uSize.x * 2.) * 1.3) * exp(-a * a * 3.);
      gl_FragColor = vec4(pool * uNight, dark); if (dark + pool.r < .004) discard;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
export function underShape(half, wide) { const g = new THREE.PlaneGeometry(wide * 2 + 5, half * 2 + 15).rotateX(-Math.PI / 2).translate(0, 0, 5.5); return g; }
