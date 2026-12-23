// Darling Harbour: Pyrmont Bridge, the Maritime Museum and its ships, the convention centre, The Ribbon, and the park and playground.
// Positions and outlines come from OpenStreetMap. The bridge's spans, the sail roof's height and the towers' heights come from heritage listings
// and Wikipedia; smaller sizes are estimates. The fountains and play equipment are our own designs, not copies of the artworks there.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { deckHeight, scatter } from './city.js';
import { turned } from './heritage.js';
import { height } from './ground.js';
import { ringArea } from './world.js';
import { SHAPES } from './towers.js';
import { sites, PLAIN } from './site.js';

const WHITE = '#e9ecea', TIMBER = '#7d6f5c', STEEL = '#8c979b', GLASS = '#26333b', STONE = '#b9a27c', WATER = -1.6;
const mix = (a, b, t) => a + (b - a) * t;

// ---------- buildings whose walls or roofs an extruded outline can't give ----------

/** An outline cut into pieces no longer than `step`. */
export const cut = (pts, step) => pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step)); return Array.from({ length: n }, (_, k) => [mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]); });
/** The way out of an outline at each of its points. */
export const outward = (pts) => pts.map((p, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
export const push = (pts, out, by) => pts.map((p, i) => [p[0] + out[i][0] * by(i), p[1] + out[i][1] * by(i)]);
/** Solid slices following walls that lean. */
export const slices = (t, rows, n = 3) => { for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; t.solid(rows[k].pts.map((p, j) => [mix(p[0], rows[k + 1].pts[j][0], f), mix(p[1], rows[k + 1].pts[j][1], f)]), mix(rows[k].y, rows[k + 1].y, i / n), mix(rows[k].y, rows[k + 1].y, (i + 1) / n)); } };

Object.assign(SHAPES, {
  ribbon(t) { // a glass wave: the middle swells over the water, and the roof rolls down towards the west
    const pts = cut(t.ring, 7), out = outward(pts), xs = pts.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), at = (p) => (p[0] - x0) / (x1 - x0), roof = (p) => t.top - 26 * Math.max(0, 1 - at(p) / 0.42) ** 2, rows = [], swell = (i, f) => 4.2 * Math.sin(Math.PI * f) * Math.sin(Math.PI * at(pts[i])) - 1.2 * f;
    for (let k = 0; k <= 9; k++) { const f = k / 9; rows.push({ f, y: mix(t.foot, t.top, f), pts: push(pts, out, (i) => swell(i, f)) }); }
    const Y = (row) => (p) => mix(t.ground, roof(p), row.f);
    t.loft(rows.map((r, k) => ({ pts: r.pts, y: k ? Y(r) : t.foot }))); const last = rows.at(-1); t.cap(last.pts, Y(last), '#c9cfd0');
    for (const r of [rows[2], rows[5], last]) for (let i = 0; i < pts.length; i++) { const p = r.pts[i], q = r.pts[(i + 1) % pts.length], y = Y(r); t.s.color('#e3e7e6'); const o = out[i], I = [p[0], 0, 9, t.seed], a = [p[0] + o[0] * 0.5, y(p), p[1] + o[1] * 0.5], b = [q[0] + o[0] * 0.5, y(q), q[1] + o[1] * 0.5], up = (v, h, d = 0) => [v[0] - o[0] * d, v[1] + h, v[2] - o[1] * d]; t.s.quad(up(a, -0.4), up(b, -0.4), up(b, 1), up(a, 1), [o[0], 0, o[1]], [I, I, I, I]).quad(up(a, 1), up(b, 1), up(b, 1, 0.6), up(a, 1, 0.6), [0, 1, 0], [I, I, I, I]); }
    for (let k = 0; k < 9; k++) for (let h = 0; h < 14; h++) { // solid in columns, because the roof slopes
      const lo = x0 - 5 + ((x1 - x0 + 10) * h) / 14, hi = x0 - 5 + ((x1 - x0 + 10) * (h + 1)) / 14, m = push(pts, out, (i) => Math.max(swell(i, k / 9), swell(i, (k + 1) / 9)) + 0.5), part = clip(clip(m, lo, 1), hi, -1); if (part.length < 3) continue;
      const r = Math.min(roof([Math.max(lo, x0), 0]), roof([Math.min(hi, x1), 0])); t.solid(part, k ? mix(t.ground, r, k / 9) : t.foot, mix(t.ground, r, (k + 1) / 9));
    }
    relief(t, last.pts, Y(last), 30);
  },

  facets(t) { // the convention centre: a glass front folded like cut crystal
    const pts = cut(t.ring, 13), out = outward(pts), levels = [[t.foot, 0], [t.ground + 6, 0], [t.ground + 14, 1], [t.ground + 23, -1], [t.top, 0.4]], s = t.s;
    const rows = levels.map(([y, k], n) => ({ y, pts: push(pts, out, (i) => (k ? ((i + n) % 2 ? 1.7 : -0.7) * Math.abs(k) : 0)) }));
    for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, A = rows[k], B = rows[k + 1], P = [[...A.pts[i], A.y], [...A.pts[j], A.y], [...B.pts[j], B.y], [...B.pts[i], B.y]].map(([x, z, y]) => [x, y, z]), l = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]), I = [[0, P[0][1]], [l, P[1][1]], [l, P[2][1]], [0, P[3][1]]].map(([u, y]) => [u + i * 13, y - t.ground, k ? t.kind + 0.25 : t.kind, t.seed]);
      s.color(k ? ['#c9d8dc', '#b4c8cf', '#dbe5e6'][(i * 7 + k * 5) % 3] : '#c9d8dc');
      for (const f of (i + k) % 2 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) { const [a, b, c] = f.map((m) => new THREE.Vector3(...P[m])), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); if (n.x * out[i][0] + n.z * out[i][1] < 0) n.negate(); s.tri(...f.map((m) => P[m]), n.toArray(), f.map((m) => I[m])); }
    }
    slices(t, rows); t.cap(rows.at(-1).pts, t.top, '#b9bdbb'); t.block(t.about(t.ring, 0.62), t.top, t.top + 4.5, 9, '#c6cbca', '#a9adab');
  },

  harbourside(t) { // a stepped, planted base with a tall apartment tower
    const back = push(t.ring, outward(t.ring), () => -7), lawn = '#5c7440'; t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.ground + 13, pts: t.ring }]).cap(t.ring, t.ground + 13, lawn).solid(t.ring, t.foot, t.ground + 13); t.block(back, t.ground + 13, t.top, t.kind + 0.25, t.hex, lawn);
    const [x, z] = [-966, 505], a = 0.12, R = Array.from({ length: 32 }, (_, i) => { const q = (i / 32) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), u = Math.sign(c) * Math.abs(c) ** 0.55 * 15, v = Math.sign(s) * Math.abs(s) ** 0.55 * 25; return [x + u * Math.cos(a) - v * Math.sin(a), z + u * Math.sin(a) + v * Math.cos(a)]; }), pts = ringArea(R.flat()) > 0 ? R : R.reverse();
    t.block(pts, t.top, t.ground + 152, 22.25, '#e2ddd0'); t.block(t.about(pts, 0.8, 0, 0, 0, [x, z]), t.ground + 152, t.ground + 160, 10.25, '#b9bdbb');
  },

  museum(t) { // the Maritime Museum: white metal roofs that fill like sails, 25 m high on the west and low by the water
    t.loft([{ y: t.foot, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top, '#d5dad9').solid(t.ring, t.foot, t.top);
    const span = (z) => { const x = []; t.ring.forEach((p, i) => { const q = t.ring[(i + 1) % t.ring.length]; if (p[1] > z !== q[1] > z) x.push(p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); }); return [Math.min(...x), Math.max(...x)]; };
    [[137, 163, 21], [165, 193, 25.5], [195, 225, 24], [227, 252, 18]].forEach(([z0, z1, high], k) => {
      const ends = [z0 + 1, (z0 + z1) / 2, z1 - 1].map(span), a = Math.max(...ends.map((e) => e[0])) + 0.5, b = Math.min(...ends.map((e) => e[1])) - (k % 2 ? 1 : 6), n = 12, y = (f) => t.ground + mix(high, 7.4, f) + Math.sin(f * Math.PI) * (high * 0.17), P = (f, z) => [mix(a, b, f), y(f), z], s = t.s, from = s.p.length, I = (q) => [q[0] + q[2], q[1], 9, t.seed];
      for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { // ribs of corrugated metal
        const f = i / n, g = (i + 1) / n, zA = mix(z0, z1, j / 8), zB = mix(z0, z1, (j + 1) / 8), q = [P(f, zA), P(f, zB), P(g, zB), P(g, zA)], e = [y(f) - y(g), b - a, 0]; s.color(j % 2 ? '#eef1ef' : '#dde2e1').quad(...q, [e[0] / 20, 1, 0], q.map(I));
      }
      t.world.addRelief(s.p.slice(from), { base: t.top - 0.5 });
      for (const [z, m] of [[z0, -1], [z1, 1]]) for (let i = 0; i < n; i++) { const q = [[mix(a, b, i / n), t.top, z], [mix(a, b, (i + 1) / n), t.top, z], P((i + 1) / n, z), P(i / n, z)]; s.color('#c3cfd2').quad(...q, [0, 0, m], q.map((v) => [v[0], v[1] - t.ground, 10.25, t.seed])); }
      const w = [[a, t.top, z0], [a, t.top, z1], P(0, z1), P(0, z0)]; s.color('#e3e6e5').quad(...w, [-1, 0, 0], w.map((v) => [v[2], v[1] - t.ground, 10.25, t.seed]));
      for (const z of [z0, z1]) t.bar([a, y(0) + 0.2, z], [mix(a, b, 0.25), y(0.25) + 0.2, z], 0.18, '#f4f5f3');
    });
  },
});

/** The part of an outline on one side of x = at. */
function clip(pts, at, side) { const o = []; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], a = (p[0] - at) * side >= 0, b = (q[0] - at) * side >= 0; if (a) o.push(p); if (a !== b) { const f = (at - p[0]) / (q[0] - p[0]); o.push([at, mix(p[1], q[1], f)]); } }); return o; }
/** A sloping roof you can stand on. */
function relief(t, pts, y, below) { const flat = pts.map((p) => new THREE.Vector2(...p)), tri = THREE.ShapeUtils.triangulateShape(flat, []).flat().flatMap((i) => [pts[i][0], y(pts[i]), pts[i][1]]); t.world.addRelief(tri, { base: Math.min(...pts.map(y)) - below }); }

// ---------- Pyrmont Bridge ----------

const PIVOT = [-850.6, 331.7], AXIS = 78.54, SWING = [-34.4, 34.4], ENDS = [-134.6, 235];
const PIERS = [-110.2, -85, -60.5, 57.4, 81.7, 107.1, 132.3, 157.1, 182.2, 207.5]; // stone and timber trestles, from the map

function bridge(site) {
  const f = site(...PIVOT, AXIS), top = (u) => { const [x, z] = f.xz(u, 0); return deckHeight(x, z, 6.5) + 0.05; }, W = 8.5, PLANK = '#8b8478', IRON = '#5d6b70', PALE = '#cfc9b8';
  for (let u = ENDS[0]; u < ENDS[1] - 0.1; u += 6.16) { // deck, with a kerb and a railing on each side
    const e = Math.min(ENDS[1], u + 6.16), a = top(u), b = top(e), m = (u + e) / 2, P = (q, y, v) => f.P(q, y, v), moving = m > SWING[0] && m < SWING[1];
    f.put(PLAIN, (s) => {
      for (let k = 0; k < 4; k++) { const v0 = mix(-W, W, k / 4), v1 = mix(-W, W, (k + 1) / 4); s.color(k === 0 || k === 3 ? '#a39b8c' : PLANK, 0.98 + ((Math.round(m * 7) + k * 3) % 3) * 0.02).quad(P(u, a, v0), P(e, b, v0), P(e, b, v1), P(u, a, v1), [0, 1, 0]); }
      s.color(moving ? '#4d5a5f' : '#5b5245').quad(P(u, a - 0.6, -W), P(e, b - 0.6, -W), P(e, b - 0.6, W), P(u, a - 0.6, W), [0, -1, 0]);
      for (const v of [-W, W]) { const n = f.N(0, 0, Math.sign(v)); s.color(moving ? IRON : PALE).quad(P(u, a - 0.6, v), P(e, b - 0.6, v), P(e, b + 0.2, v), P(u, a + 0.2, v), n); }
      for (const v of [-W + 0.15, W - 0.15]) { const n = f.N(0, 0, 1); s.color(PALE); for (const h of [0.5, 0.82, 1.12]) s.quad(P(u, a + h - 0.035, v), P(e, b + h - 0.035, v), P(e, b + h + 0.035, v), P(u, a + h + 0.035, v), n); for (let k = 0; k < 3; k++) { const q = mix(u, e, k / 3), y = mix(a, b, k / 3); s.quad(P(q - 0.06, y, v), P(q + 0.06, y, v), P(q + 0.06, y + 1.2, v), P(q - 0.06, y + 1.2, v), n); } }
    });
    for (const v of [-W + 0.1, W - 0.1]) f.solid(m, v, e - u + 0.1, 0.25, Math.min(a, b) - 1.7, Math.max(a, b) + 1.15);
  }
  // timber trusses under the approach spans, standing on trestles with stone feet
  const spans = (list) => { for (let i = 0; i + 1 < list.length; i++) { const a = list[i], b = list[i + 1], n = Math.max(2, Math.round((b - a) / 6)), l = (b - a) / n; for (const v of [-7.6, -2.6, 2.6, 7.6]) { const y = top((a + b) / 2) - 0.75, d = 2.7; f.box((a + b) / 2, y - 0.3, v, b - a, 0.4, 0.4, TIMBER).box((a + b) / 2, y - d, v, b - a, 0.4, 0.4, TIMBER); if (Math.abs(v) < 5) continue; for (let k = 0; k < n; k++) { const u = a + k * l; f.strut([u, y - d, v], [u, y, v], 0.28, STEEL).strut([u, k % 2 ? y - d : y, v], [u + l, k % 2 ? y : y - d, v], 0.36, TIMBER); } f.solid((a + b) / 2, v, b - a, 0.4, y - d, y); } } };
  spans([ENDS[0], ...PIERS.slice(0, 3), SWING[0]]); spans([SWING[1], ...PIERS.slice(3), ENDS[1]]);
  for (const u of PIERS) { const y = top(u) - 3.4; for (const v of [-8, -4, 0, 4, 8]) f.box(u, WATER - 3, v, 0.6, y - WATER + 3, 0.6, TIMBER); f.box(u, y - 0.4, 0, 0.8, 0.5, 18.4, TIMBER).strut([u, WATER + 0.4, -8], [u, y - 0.5, 8], 0.35, TIMBER).strut([u, WATER + 0.4, 8], [u, y - 0.5, -8], 0.35, TIMBER).solid(u, 0, 0.8, 18.4, WATER - 3, y); }
  for (const u of [SWING[0], SWING[1]]) { const y = top(u); f.box(u, WATER - 3, 0, 4, y - 3.5 - WATER + 3, 20, STONE, 7).box(u, y - 3.6, 0, 4.6, 0.7, 20.8, '#cdb892', 7).solid(u, 0, 4.2, 20.2, WATER - 3, y - 2.9); for (const v of [-9.6, 9.6]) f.box(u, y - 2.9, v, 3, 4.6, 1.8, STONE, 7).box(u, y + 1.7, v, 3.5, 0.4, 2.3, '#cdb892').pinnacle(u, v, y + 2.1, 0.7, 1.5, '#cdb892').solid(u, v, 3, 1.8, y - 2.9, y + 2.1); }
  // the steel swing span turns on a round stone pier; its girders deepen towards the middle
  const [px, pz] = PIVOT, y = top(0), deep = (u) => 1.6 + 3.1 * (1 - Math.abs(u) / 34.4) ** 1.2;
  f.put(7, (s) => turned(s, px, WATER - 3, pz, [[6.8, 0, STONE], [6.8, y - deep(0) - WATER + 1.2], [7.3, y - deep(0) - WATER + 1.2, '#cdb892'], [7.3, y - deep(0) - WATER + 2], [0.1, y - deep(0) - WATER + 2]], 28), WATER - 3);
  f.put(PLAIN, (s) => turned(s, px, y - deep(0) - 1, pz, [[5.6, 0, '#4a5559'], [5.6, 1]], 28));
  for (const v of [-7.4, 7.4]) for (let k = -12; k < 12; k++) { const a = (k / 12) * 34, b = ((k + 1) / 12) * 34, A = y - 0.7, d = (u) => A - deep(u); f.strut([a, d(a), v], [b, d(b), v], 0.42, IRON).strut([a, A, v], [a, d(a), v], 0.26, IRON).strut(k < 0 ? [a, A, v] : [a, d(a), v], k < 0 ? [b, d(b), v] : [b, A, v], 0.24, IRON); f.solid((a + b) / 2, v, b - a, 0.45, Math.min(d(a), d(b)), A); }
  for (let k = -5; k <= 5; k++) f.box(k * 6, y - 1.2, 0, 0.3, 0.6, 15, IRON);
  // the driver's cabin stands on legs at the south edge, over the pivot
  const c = -5.6, Y = y + 3.4; for (const u of [-2.2, 2.2]) for (const v of [-1.7, 1.7]) f.box(u, y, c + v, 0.26, 3.4, 0.26, IRON).solid(u, c + v, 0.3, 0.3, y, Y);
  f.box(0, Y, c, 5.6, 0.25, 4.6, '#6c7a7e').box(0, Y + 0.25, c, 4.8, 1, 3.8, '#efe9d6').box(0, Y + 1.25, c, 4.5, 1.2, 3.5, GLASS).box(0, Y + 2.45, c, 4.9, 0.3, 3.9, '#efe9d6').solid(0, c, 5.4, 4.4, Y, Y + 2.75).roof(0, c, 5.8, 4.8, Y + 2.7, 1.5, { hip: 1.8, hex: '#6b4a40' }); for (const u of [-2.3, -0.8, 0.8, 2.3]) for (const v of [-1.8, 1.8]) f.box(u, Y + 1.25, c + v, 0.14, 1.2, 0.14, '#efe9d6'); f.strut([2.7, y, c + 2.6], [-2, Y + 0.2, c + 2.6], 0.3, IRON);
  // flag masts along both sides
  const hues = ['#2f6f8f', '#d9a441', '#3f8a6b', '#c65b43']; let n = 0;
  for (let u = ENDS[0] + 12; u < ENDS[1] - 8; u += 24.6) for (const v of [-W + 0.5, W - 0.5]) { if (Math.abs(u) < 7 && v < 0) continue; const h = top(u), [x, z] = f.xz(u, v); f.world.addPost(x, z, 0.1, 9); f.put(PLAIN, (s) => { turned(s, x, h, z, [[0.13, 0, WHITE], [0.06, 8.6]], 5); s.color(hues[n++ % 4]); for (let k = 0; k < 4; k++) { const w = (i) => Math.sin(i * 1.7 + u) * 0.16; s.quad(f.P(u + k * 0.55, h + 7.2, v + w(k)), f.P(u + k * 0.55 + 0.55, h + 7.2, v + w(k + 1)), f.P(u + k * 0.55 + 0.55, h + 8.4, v + w(k + 1)), f.P(u + k * 0.55, h + 8.4, v + w(k)), f.N(0, 0, 1)); } }); }
}

// ---------- ships ----------

/** A hull along u, bow at +u. at: [share of the length from the stern, half beam at the deck, half beam at the water, deck height above the water, how far the stem rakes back at the water]. */
function hull(f, L, at, hex, deck, boot = '#5a2f2a') {
  const P = (k, w, h, e) => f.P((at[k][0] - 0.5) * L - (at[k][4] ?? 0) * Math.max(0, 1 - h / at[k][3]), WATER + h, e * w);
  f.put(PLAIN, (s) => {
    for (let k = 0; k + 1 < at.length; k++) for (const e of [1, -1]) { const n = f.N((at[k][1] - at[k + 1][1]) / ((at[k + 1][0] - at[k][0]) * L), 0, e), [a, b] = [at[k], at[k + 1]]; s.color(boot).quad(P(k, a[2], -1.5, e), P(k + 1, b[2], -1.5, e), P(k + 1, b[2], 0.5, e), P(k, a[2], 0.5, e), n).color(hex).quad(P(k, a[2], 0.5, e), P(k + 1, b[2], 0.5, e), P(k + 1, b[1], b[3], e), P(k, a[1], a[3], e), n); }
    const a = at[0]; s.color(hex).quad(P(0, a[2], -1.5, -1), P(0, a[2], -1.5, 1), P(0, a[1], a[3], 1), P(0, a[1], a[3], -1), f.N(-1, 0, 0));
  });
  f.put(PLAIN, (s) => { s.color(deck); for (let k = 0; k + 1 < at.length; k++) s.quad(P(k, at[k][1], at[k][3], -1), P(k + 1, at[k + 1][1], at[k + 1][3], -1), P(k + 1, at[k + 1][1], at[k + 1][3], 1), P(k, at[k][1], at[k][3], 1), [0, 1, 0]); }, WATER - 1.5);
  return (u) => { const t = u / L + 0.5; for (let k = 0; k + 1 < at.length; k++) if (t <= at[k + 1][0]) return WATER + mix(at[k][3], at[k + 1][3], (t - at[k][0]) / (at[k + 1][0] - at[k][0])); return WATER + at.at(-1)[3]; };
}
const mast = (f, u, v, y, h, r, hex) => { const [x, z] = f.xz(u, v); f.put(PLAIN, (s) => turned(s, x, y, z, [[r, 0, hex], [r * 0.45, h]], 7)); return f.solid(u, v, r * 1.6, r * 1.6, y, y + h); };
const block = (f, u, y, v, l, h, w, hex) => f.box(u, y, v, l, h, w, hex).solid(u, v, l, w, y, y + h);

function destroyer(f) { // 119 m, grey: two gun houses forward, one aft, two raked funnels and lattice masts
  const G = '#a7b1b5', D = '#7c878b', y = hull(f, 118, [[0, 4.6, 4.2, 4], [0.1, 5.8, 5.2, 4], [0.45, 6.4, 6.2, 4.2], [0.62, 6.2, 5.7, 4.4], [0.621, 6.2, 5.7, 6.7], [0.8, 4.7, 3.4, 7.1], [0.92, 2.6, 1.3, 7.8], [1, 0.15, 0.1, 8.6, 7]], G, '#6c777a', '#3b3a3b');
  const gun = (u, h, e) => { block(f, u, h, 0, 5.4, 2.5, 4.4, G); for (const v of [-0.7, 0.7]) f.strut([u + e * 2.4, h + 1.5, v], [u + e * 8.2, h + 2.5, v], 0.26, D); };
  gun(37, y(37), 1); block(f, 27, y(27), 0, 9, 2.6, 7, G); gun(28.5, y(27) + 2.6, 1); gun(-40, y(-40), -1);
  block(f, 13, y(13), 0, 18, 3, 9.4, G); block(f, 16, y(13) + 3, 0, 11, 2.7, 8, G); block(f, 17.5, y(13) + 5.7, 0, 7, 2.3, 6.6, G); f.box(20.9, y(13) + 6.5, 0, 0.3, 0.8, 5.8, GLASS); block(f, 15, y(13) + 8, 0, 3, 2, 3, D);
  for (const [u, h] of [[1, 9.5], [-14, 8]]) { f.box(u, y(u), 0, 5.6, h, 3.6, G).box(u, y(u) + h, 0, 5.9, 0.9, 3.9, '#2f3436').solid(u, 0, 5.8, 3.8, y(u), y(u) + h + 0.9); }
  block(f, -7, y(-7), 0, 30, 2.5, 7.4, G); block(f, -25, y(-25), 0, 13, 2.8, 7, G); block(f, -24, y(-25) + 2.8, 0, 5, 1.8, 4, D);
  for (const [u, h] of [[8.5, 25], [-9, 17]]) { const b = y(u) + 3; for (const [a, v] of [[-1.7, -1.5], [-1.7, 1.5], [1.7, 0]]) f.strut([u + a, b, v], [u + a * 0.15, b + h, v * 0.15], 0.3, G); for (let k = 1; k < 5; k++) { const q = 1 - k / 5.8; f.box(u, b + (h * k) / 5.8, 0, 3.2 * q, 0.16, 2.8 * q, D); } f.box(u, b + h * 0.7, 0, 0.3, 0.3, 8, G).box(u, b + h, 0, 1, 0.5, 4.2, D).solid(u, 0, 2, 2, b, b + h); }
  for (const u of [-3, 7]) for (const v of [-4.6, 4.6]) { block(f, u, y(u) + 2.9, v, 6.4, 1, 1.9, '#d6dbd9'); }
  rails(f, 118, y, [[-0.5, 4.5], [-0.4, 5.7], [-0.05, 6.3], [0.12, 6.1]]); rails(f, 118, y, [[0.122, 6.1], [0.3, 4.6], [0.42, 2.5], [0.49, 0.5]]);
}

function rails(f, L, y, line) { for (let i = 0; i + 1 < line.length; i++) for (const e of [1, -1]) { const [a, b] = [line[i], line[i + 1]], U = a[0] * L, V = b[0] * L; for (const h of [0.55, 1]) f.strut([U, y(U + 0.01) + h, e * a[1]], [V, y(V) + h, e * b[1]], 0.06, '#c8cfd0'); const n = Math.round((V - U) / 4); for (let k = 0; k < n; k++) { const t = k / n; f.strut([mix(U, V, t), y(mix(U, V, t) + 0.01), e * mix(a[1], b[1], t)], [mix(U, V, t), y(mix(U, V, t) + 0.01) + 1, e * mix(a[1], b[1], t)], 0.06, '#c8cfd0'); } } }

function submarine(f) { // 90 m, black, with a tall narrow fin
  const HEX = '#25282b', n = 26, L = 90, r = (t) => 4.1 * Math.min(1, (t / 0.24) ** 0.6, ((1 - t) / 0.13) ** 0.5), y = WATER - 0.9;
  f.put(PLAIN, (s) => { s.color(HEX); for (let i = 0; i < n; i++) for (let j = 0; j < 10; j++) { const P = (k, m) => { const R = r(Math.max(0.002, Math.min(0.998, k / n))), a = (m / 10) * Math.PI; return f.P((k / n - 0.5) * L, y + Math.sin(a) * R, Math.cos(a) * R); }, m = ((j + 0.5) / 10) * Math.PI; s.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), f.N(0, Math.sin(m), Math.cos(m))); } }, y - 1);
  block(f, 0, y + 3.6, 0, 64, 1.2, 3.2, '#1f2224'); f.box(4, y + 4.8, 0, 13, 6.4, 1.9, HEX).box(4, y + 11.2, 0, 11.5, 0.5, 1.5, '#33383b').solid(4, 0, 13, 1.9, y + 4.8, y + 11.6); for (const [u, h] of [[7, 3.4], [5.4, 4.6], [3, 2.6], [1.5, 3]]) mast(f, u, 0, y + 11.6, h, 0.2, '#5b6469');
  f.box(-43, y + 1, 0, 3.4, 5.6, 0.4, HEX); f.box(39, y + 3.2, 0, 2.4, 0.3, 11, HEX); for (let u = -28; u < 30; u += 4) for (const e of [1, -1]) f.strut([u, y + 4.8, e * 1.5], [u, y + 5.8, e * 1.5], 0.06, '#aeb6b8'); for (const e of [1, -1]) f.strut([-30, y + 5.8, e * 1.5], [30, y + 5.8, e * 1.5], 0.05, '#aeb6b8');
}

function tallShip(f) { // an 18th-century bark: three masts, sails furled on the yards
  const WOOD = '#8a5c34', L = 33, y = hull(f, L, [[0, 2.9, 2.3, 6.2], [0.08, 3.7, 3.5, 5.8], [0.3, 4.4, 4.5, 4.1], [0.65, 4.4, 4.4, 3.9], [0.86, 3.5, 2.9, 4.6], [0.96, 1.6, 0.9, 5.2], [1, 0.2, 0.1, 5.5, 2]], WOOD, '#b99b6d', '#d8d2c0');
  for (const e of [1, -1]) for (const [a, b, h, w, hex] of [[-16, -3, 0.5, 0.35, '#c8a24a'], [-3, 12, 0.5, 0.35, '#c8a24a'], [-15, 13, -1.2, 0.35, '#2f2a26']]) { const at = (u) => Math.min(4.46, u > 5 ? mix(4.5, 2.4, (u - 5) / 9) : u < -8 ? mix(4.46, 3.3, (-8 - u) / 7) : 4.46); f.strut([a, y(a) + h, e * at(a)], [(a + b) / 2, y((a + b) / 2) + h, e * at((a + b) / 2)], w, hex).strut([(a + b) / 2, y((a + b) / 2) + h, e * at((a + b) / 2)], [b, y(b) + h, e * at(b)], w, hex); }
  block(f, -12, y(-12), 0, 5, 1.3, 5, '#a5784a'); for (let k = -2; k <= 2; k++) f.box(-16.56, y(-16.4) - 1.9, k * 1, 0.12, 1.2, 0.7, '#d9c58c'); block(f, 0, y(0), 0, 3, 0.7, 2.4, '#a5784a');
  f.strut([15.5, y(15) + 0.4, 0], [26, y(15) + 5, 0], 0.45, WOOD); const SPAR = '#9d7440', ROPE = '#4b4238';
  for (const [u, h, w] of [[9, 25, 14], [-2, 28, 15.5], [-11.5, 20, 9]]) { const b = y(u); mast(f, u, 0, b, h, 0.36, SPAR); for (const [k, q] of [[0.4, 1], [0.64, 0.78], [0.84, 0.55]]) { const Y = b + h * k; f.box(u + 0.5, Y, 0, 0.26, 0.26, w * q, SPAR).box(u + 0.5, Y + 0.24, 0, 0.55, 0.5, w * q * 0.86, '#ded5bd').solid(u + 0.5, 0, 0.6, w * q, Y, Y + 0.7); } f.box(u, b + h * 0.46, 0, 2, 0.18, 2.6, SPAR); for (const e of [1, -1]) for (const d of [-2.2, -1, 0.2]) f.strut([u + d, b + 0.6, e * 4.2 * (u > 6 ? 0.9 : 1)], [u, b + h * 0.46, e * 1.1], 0.06, ROPE).strut([u + d * 0.4, b + h * 0.46, e * 1.2], [u, b + h * 0.82, 0], 0.05, ROPE); }
  f.strut([26, y(15) + 5, 0], [9, y(9) + 22, 0], 0.05, ROPE).strut([19, y(15) + 2, 0], [9, y(9) + 12, 0], 0.05, ROPE).strut([9, y(9) + 23, 0], [-2, y(0) + 16, 0], 0.05, ROPE).strut([-2, y(0) + 26, 0], [-11.5, y(-11) + 11, 0], 0.05, ROPE).strut([-12, y(-12) + 4, 0], [-18.5, y(-16) + 6, 0], 0.22, SPAR);
}

function patrolBoat(f) { const G = '#a7b1b5', y = hull(f, 32, [[0, 2.7, 2.4, 2], [0.4, 3, 2.7, 2.2], [0.75, 2.6, 1.9, 2.9], [1, 0.15, 0.1, 4, 3.4]], G, '#6c777a', '#3b3a3b'); block(f, 0, y(0), 0, 12, 2.2, 4.2, G); block(f, 3, y(0) + 2.2, 0, 5, 1.9, 3.6, G); f.box(5.4, y(0) + 3, 0, 0.3, 0.7, 3.2, GLASS); mast(f, 0, 0, y(0) + 2.2, 8, 0.16, G); block(f, 10.5, y(10.5), 0, 2, 1.3, 1.8, G); }

function lighthouse(site) { // a white iron tower with a red dome
  const x = -926.8, z = 129.2, g = height(x, z), f = site(x, z, 0); f.put(PLAIN, (s) => turned(s, x, g - 0.5, z, [[3.4, 0, '#c9c4b6'], [3.4, 1], [2.75, 1, '#f1f2ee'], [1.75, 13.6], [2.7, 13.8, '#8e2f27'], [2.7, 14.1], [1.5, 14.1, '#f1f2ee'], [1.5, 15.1], [1.4, 15.1, '#9cc0c6'], [1.4, 17], [1.75, 17, '#8e2f27'], [1.5, 17.7], [0.8, 18.5], [0.2, 18.9], [0.08, 20]], 18));
  for (let k = 0; k < 6; k++) f.solid(0, 0, 4.6 - k * 0.35, 4.6 - k * 0.35, g - 0.5 + k * 2.3, g + 1.9 + k * 2.3); f.solid(0, 0, 4.4, 4.4, g + 13.2, g + 13.6).solid(0, 0, 2.6, 2.6, g + 13.6, g + 18); const n = 14;
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, S = (q, h) => [Math.cos(q) * 2.6, g + h, Math.sin(q) * 2.6]; f.strut(S(a, 13.6), S(a, 14.7), 0.07, WHITE).strut(S(a, 14.7), S(b, 14.7), 0.08, WHITE); }
  for (const k of [4, 8]) f.box(0, g + k, 2.6 - k * 0.09, 0.7, 1.1, 0.25, GLASS); f.box(0, g + 0.6, 2.75, 1.1, 2.1, 0.3, '#8e2f27');
}

// ---------- waterfront roofs ----------

function waterfront(site, world) {
  const roofAt = (x, z) => world.floorAt(x, z, 60) ?? 0;
  const shell = (f, L, W, y, h, hex, n = 10) => { const P = (u, a) => f.P(u, y + Math.sin(a) * h, -Math.cos(a) * W * 0.5); f.put(PLAIN, (s) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, m = (a + b) / 2; for (let k = 0; k < Math.round(L / 6); k++) { const u = -L / 2 + (k * L) / Math.round(L / 6), v = u + L / Math.round(L / 6); s.color(hex, k % 2 ? 1 : 0.93).quad(P(u, a), P(v, a), P(v, b), P(u, b), f.N(0, Math.sin(m) / h, -Math.cos(m) / (W / 2))); } } }, y - 0.3); f.put(PLAIN, (s) => { s.color('#9fb4ba'); for (const e of [1, -1]) for (let i = 1; i + 1 < n; i++) s.tri(P((e * L) / 2, 0), P((e * L) / 2, (i / n) * Math.PI), P((e * L) / 2, ((i + 1) / n) * Math.PI), f.N(e, 0, 0)); }); };
  { // the aquarium: long white vaults behind the wharf
    const base = site(-738, 250, 67.2), y = roofAt(-700, 262); if (y > 6) for (const [u, v, l, w] of [[64, 9.5, 108, 14], [58, 25, 86, 13]]) { const [x, z] = base.xz(u, v); shell(site(x, z, 67.2), l, w, y, 4.4, '#eef1ef'); }
  }
  for (const [x, z, deg, l, w] of [[-646.5, 459, 168, 30, 17], [-659, 536, 168, 26, 13], [-668, 566, 168, 22, 13]]) { const y = roofAt(x, z); if (y > 8) shell(site(x, z, deg), l, w, y, 3, '#aeb9bb'); }
  for (const [x, z] of [[-626.4, 425.8], [-651, 428.9]]) { const y = roofAt(x, z), f = site(x, z, 0); if (y > 8) f.put(PLAIN, (s) => turned(s, x, y, z, [[12.6, 0, '#9aa7a9'], [12.4, 0.5], [9, 2.1, '#aeb9bb'], [3, 3.3], [3, 4.5, '#cfe0e3'], [3.4, 4.5, '#9aa7a9'], [0.1, 5.8]], 24), y - 0.3); }
  { // the lawn and paths on top of the exhibition halls
    const f = site(-888, 857, 78.5), y = roofAt(-905, 880); if (y > 15) for (const [u, v, l, w] of [[-10, 38, 70, 16], [-10, 12, 70, 12], [22, -26, 34, 30]]) f.box(u, y - 0.3, v, l, 0.42, w, '#5f7a3a');
  }
}

/** Sound shell, carousel, garden pavilions, playground and fountains. */
function park(site, world) {
  const g = (x, z) => height(x, z);
  { // carousel: striped tent over a ring of simple horses
    const x = -763.5, z = 745, y = g(x, z), f = site(x, z, 0), n = 16, R = 8, ring = (i, r, h) => { const a = (i / n) * 6.2832; return [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r]; };
    f.put(PLAIN, (s) => { for (let i = 0; i < n; i++) { const m = ((i + 0.5) / n) * 6.2832, N = [Math.cos(m), 1.6, Math.sin(m)]; s.color(i % 2 ? '#a8372f' : '#f0e6cf').quad(ring(i, R + 0.5, 4.6), ring(i + 1, R + 0.5, 4.6), ring(i + 1, 1.2, 8.2), ring(i, 1.2, 8.2), N); s.color(i % 2 ? '#f0e6cf' : '#c79a3b').quad(ring(i, R + 0.5, 3.8), ring(i + 1, R + 0.5, 3.8), ring(i + 1, R + 0.5, 4.6), ring(i, R + 0.5, 4.6), [N[0], 0, N[2]]); } }, y + 3.8);
    f.put(PLAIN, (s) => turned(s, x, y - 0.6, z, [[R, 0, '#7b5a3a'], [R, 0.95], [0.1, 0.96, '#a07b50']], 20), y - 0.6); f.put(PLAIN, (s) => { turned(s, x, y, z, [[1.5, 0, '#d9c186'], [1.5, 4.4]], 12); turned(s, x, y + 8.1, z, [[1.3, 0, '#c79a3b'], [0.5, 1.2], [0.05, 2.6]], 8); }); world.addPost(x, z, 1.5, 9);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, r = i % 2 ? 6.7 : 4.6, h = y + 1 + (i % 3) * 0.25, k = site(x + Math.cos(a) * r, z + Math.sin(a) * r, -(a * 180) / Math.PI), C = ['#efe8da', '#5b4334', '#a98658'][i % 3]; k.box(0, y + 0.3, 0, 0.07, 3.8, 0.07, '#d3b04f').box(0, h, 0, 1.3, 0.5, 0.4, C).box(0.62, h + 0.35, 0, 0.32, 0.75, 0.28, C).box(0.85, h + 0.85, 0, 0.55, 0.26, 0.24, C); for (const e of [-0.45, 0.45]) for (const w of [-0.12, 0.12]) k.box(e, h - 0.55, w, 0.11, 0.56, 0.11, C); }
  }
  { // sound shell at the edge of the green, open to the north-west
    const f = site(-672, 936, 138), y = g(-672, 936); f.box(0, y - 0.8, -1, 24, 1.9, 13, '#6e7072').solid(0, -1, 24, 13, y - 0.8, y + 1.1); const n = 12, P = (i, d) => { const a = (i / n) * Math.PI; return f.P(-Math.cos(a) * 13, y + 0.4 + Math.sin(a) * (d ? 8.4 : 11), d ? -8 : 7); };
    f.put(PLAIN, (s) => { for (let i = 0; i < n; i++) { const m = ((i + 0.5) / n) * Math.PI; s.color(i % 2 ? '#e8ebe9' : '#dadfdd').quad(P(i, 0), P(i + 1, 0), P(i + 1, 1), P(i, 1), f.N(-Math.cos(m), Math.sin(m), 0)); s.color('#4a4f52').tri(f.P(0, y + 0.4, -8), P(i, 1), P(i + 1, 1), f.N(0, 0, 1)); } });
    for (let i = 0; i < n; i++) { const a = -Math.cos((i / n) * Math.PI) * 13, b = -Math.cos(((i + 1) / n) * Math.PI) * 13, h = Math.sin(((i + 0.5) / n) * Math.PI); f.solid((a + b) / 2, -0.5, Math.abs(b - a), 15, y + 0.4 + h * 9.2, y + 0.4 + h * 10.2); } f.solid(0, -8.1, 24, 0.3, y, y + 7);
  }
  // Chinese garden: open timber pavilions with upswept tiled roofs
  const pavilion = (x, z, deg, w, h, hex, tiers = 1) => { const f = site(x, z, deg), y = g(x, z), RED = '#7c2f25'; f.box(0, y - 0.6, 0, w + 1.2, 1, w + 1.2, '#a9a294').solid(0, 0, w + 1.2, w + 1.2, y - 0.6, y + 0.4); for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) f.column((a * w) / 2.3, (b * w) / 2.3, y + 0.4, h, 0.16, RED, 7);
    for (let t = 0; t < tiers; t++) { const W = (w / 2 + 1.3) * (t ? 0.62 : 1), Y = y + 0.4 + h + t * 3, n = 5, top = t === tiers - 1 ? 0.05 : 0.42, R = (k) => W * mix(1, top, k), H = (k, c) => Y + 2.6 * k ** 1.6 * (t ? 1.15 : 1) + c * (1 - k) ** 3 * 0.9;  f.put(PLAIN, (s) => { for (let q = 0; q < 4; q++) { const s1 = Math.sin((q * Math.PI) / 2), c1 = Math.cos((q * Math.PI) / 2); for (let k = 0; k < n; k++) for (const e of [-1, 1]) { const P = (m, side) => { const r = R(m / n), u = r, v = side ? r * e : 0; return f.P(u * c1 - v * s1, H(m / n, side), u * s1 + v * c1); }; s.color(hex, k % 2 ? 1 : 0.92).quad(P(k, 0), P(k, 1), P(k + 1, 1), P(k + 1, 0), f.N(c1 * 0.6, 1, s1 * 0.6)); } } }, Y - 0.3); if (t + 1 < tiers) f.box(0, Y + 1.6, 0, w * 0.55, 1.9, w * 0.55, RED); f.box(0, Y - 0.35, 0, W * 1.5, 0.35, W * 1.5, RED); }
    f.pinnacle(0, 0, y + 0.4 + h + (tiers - 1) * 3 + 2.5, 0.3, 1.3, '#d0a63e'); };
  pavilion(-638, 987, 28, 8, 3.8, '#c7963a', 2); pavilion(-620, 963, 45, 5, 3, '#6d7a4c'); pavilion(-607, 967.5, 0, 3.6, 2.8, '#6d7a4c'); pavilion(-572, 975, 28, 3.4, 2.8, '#6d7a4c'); pavilion(-594, 988, 8, 4.4, 2.8, '#6d7a4c');
  // playground: rope pyramids, a slide tower, swings, soft mounds
  const PLAY = ['#d98a2f', '#2f7f9a', '#7f9a3c', '#c24f3c'];
  const pad = (x, z, r, hex) => { const y = g(x, z); site(x, z, 0).put(PLAIN, (s) => turned(s, x, y - 0.5, z, [[r, 0, hex], [r, 0.58], [r - 0.2, 0.62], [0.05, 0.63]], 26), y - 0.5); };
  pad(-742, 803, 11, '#b9875a'); pad(-722, 815, 10, '#5f8f9c'); pad(-738, 829, 8, '#93a45c');
  for (const [x, z, r, h] of [[-742, 803, 7.5, 9.5], [-722, 816, 5, 6.5]]) { const y = g(x, z) + 0.1, f = site(x, z, 0); mast(f, 0, 0, y, h, 0.2, '#d5dadb'); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832, A = (q, t) => [Math.sin(q) * r * (1 - t), y + 0.3 + h * 0.96 * t, Math.cos(q) * r * (1 - t)]; f.strut(A(a, 0), A(a, 1), 0.1, '#a23b2e'); for (let k = 1; k < 7; k++) f.strut(A(a, k / 7.5), A(b, k / 7.5), 0.06, '#a23b2e'); f.strut([A(a, 0.5)[0], A(a, 0.5)[1], A(a, 0.5)[2]], A(b, 0.13), 0.05, '#a23b2e'); } }
  { const x = -737, z = 829, y = g(x, z) + 0.1, f = site(x, z, 30); for (const u of [-1.4, 1.4]) for (const v of [-1.4, 1.4]) f.box(u, y, v, 0.24, 6.2, 0.24, '#8a6a45').solid(u, v, 0.26, 0.26, y, y + 6); f.box(0, y + 3.2, 0, 3.4, 0.2, 3.4, '#8a6a45').solid(0, 0, 3.4, 3.4, y + 3, y + 3.4).roof(0, 0, 4, 4, y + 6, 1.7, { hip: 1.7, hex: PLAY[0] }); for (const [k, v] of [[0, PLAY[1]], [1, PLAY[3]]]) { const e = k ? -1 : 1; f.put(PLAIN, (s) => { s.color(v); for (let i = 0; i < 6; i++) { const U = (t) => e * (1.7 + t * 5.6), Y = (t) => y + 0.35 + 3 * (1 - t) ** 1.5, a = i / 6, b = (i + 1) / 6; for (const q of [-0.45, 0.45]) s.quad(f.P(U(a), Y(a), q), f.P(U(b), Y(b), q), f.P(U(b), Y(b) + 0.35, q), f.P(U(a), Y(a) + 0.35, q), f.N(0, 0, 1)); s.quad(f.P(U(a), Y(a), -0.45), f.P(U(b), Y(b), -0.45), f.P(U(b), Y(b), 0.45), f.P(U(a), Y(a), 0.45), [0, 1, 0]); } }, y - 0.2); } }
  { const x = -716, z = 829, y = g(x, z), f = site(x, z, 25); for (const u of [-4.5, 0, 4.5]) f.strut([u, y, -1.3], [u, y + 3.2, 0], 0.16, PLAY[1]).strut([u, y, 1.3], [u, y + 3.2, 0], 0.16, PLAY[1]).solid(u, 0, 0.3, 0.6, y, y + 3.1); f.strut([-4.5, y + 3.2, 0], [4.5, y + 3.2, 0], 0.16, PLAY[1]); for (const u of [-3, -1.5, 1.5, 3]) { for (const e of [-0.22, 0.22]) f.strut([u + e, y + 3.1, 0], [u + e, y + 0.55, 0.3], 0.035, '#555'); f.box(u, y + 0.5, 0.3, 0.5, 0.06, 0.24, '#333'); } }
}

/** Round stone pools with jets; the water shines like the harbour's. */
function fountains(site, scene) {
  const spots = [];
  const pool = (x, z, r, jets, ring) => { const y = height(x, z), f = site(x, z, 0); f.put(PLAIN, (s) => turned(s, x, y - 0.6, z, [[r + 0.7, 0, '#8f8778'], [r + 0.7, 1], [r, 1, '#a59c8a'], [r, 0.8]], 36), y - 0.6); f.put(PLAIN, (s) => turned(s, x, y - 0.05, z, [[r, 0.25, '#4f7f88'], [r * 0.6, 0.26, '#5f929a'], [0.05, 0.27]], 36)); for (let i = 0; i < jets; i++) { const a = (i / jets) * 6.2832; spots.push({ x: x + Math.cos(a) * r * ring, z: z + Math.sin(a) * r * ring, size: 0.7 + (i % 3) * 0.2, y: 0.2 }); } };
  pool(-878, 628, 9.5, 12, 0.62); pool(-666, 494, 3.2, 5, 0.4);
  for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) spots.push({ x: -752 + i * 2.6 + k * 0.8, z: 846 + k * 3 - i * 0.6, size: 0.4 + ((i * 3 + k) % 4) * 0.13 }); // splash jets set in the paving
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); g.lineCap = 'round'; // a plume: streaks that rise together and fall apart
  for (let i = 0; i < 70; i++) { const e = i % 2 ? 1 : -1, w = ((i * 37) % 70) / 70, x = 32 + e * w * 27, top = 6 + w * w * 46 + (i % 5) * 2; g.strokeStyle = `rgba(240,248,250,${0.1 + ((i * 13) % 10) / 55})`; g.lineWidth = 1 + (i % 3); g.beginPath(); g.moveTo(32 + e * w * 3, 127); g.quadraticCurveTo(32 + e * w * 5, top - 10, x, top + 18 + w * 50 + (i % 7) * 3); g.stroke(); }
  const t = new THREE.CanvasTexture(c), at = [], uv = []; t.colorSpace = THREE.SRGBColorSpace; for (let k = 0; k < 3; k++) { const x = Math.cos((k * Math.PI) / 3) * 0.65, z = Math.sin((k * Math.PI) / 3) * 0.65; at.push(-x, 0, -z, x, 0, z, x, 2.7, z, -x, 0, -z, x, 2.7, z, -x, 2.7, -z); uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); }
  const jet = new THREE.BufferGeometry(); jet.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); jet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); jet.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  scatter(scene, jet, lit(new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide })), spots, { reach: 260, cast: false });
}

function frond() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.lineCap = 'round';
  for (let i = 0; i < 46; i++) for (const e of [1, -1]) { const x = 8 + i * 5, l = 58 * Math.min(1, i / 7 + 0.25) * Math.min(1, (50 - i) / 14); g.strokeStyle = `hsl(${78 + (i * 7) % 16} 36% ${25 + (i * 11) % 13}%)`; g.lineWidth = 4; g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + 9, 64 + e * l * 0.5, x + 17, 64 + e * l); g.stroke(); }
  g.strokeStyle = '#7d8a49'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 64); g.lineTo(240, 64); g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Cabbage palms along the water, and yachts in the marina. */
function dress(world, scene) {
  const trunk = new Shape(); turned(trunk, 0, 0, 0, [[0.3, 0, '#7b7060'], [0.2, 1], [0.17, 8.4]], 7); turned(trunk, 0, 8.3, 0, [[0.2, 0, '#5c7a35'], [0.24, 0.6], [0.05, 1.3]], 6);
  const at = [], uv = [], up = [], shade = []; // fronds: a stem that arches over, with leaflets hanging from both sides
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4, k = i / 21, c = Math.cos(a), n = Math.sin(a), rise = 1.25 - k * 1.7, stem = (t) => [3.1 * t * (1 - 0.25 * Math.max(0, rise) * t), 9.1 + rise * 2 * t - 2.7 * t * t], P = (t, w) => { const [d, h] = stem(t); return [c * d - n * w, h - Math.abs(w) * 0.55, n * d + c * w]; }, light = 0.72 + ((i * 5) % 7) * 0.05;
    for (let j = 0; j < 4; j++) for (const e of [1, -1]) for (const [t, w] of [[j, 0], [j + 1, 0], [j + 1, e], [j, 0], [j + 1, e], [j, e]]) { at.push(...P(t / 4, w * 0.75)); uv.push(t / 4, 0.5 + w * 0.5); up.push(0, 1, 0); shade.push(light, light, light); }
  }
  const crown = new THREE.BufferGeometry(); for (const [name, list, size] of [['position', at, 3], ['uv', uv, 2], ['normal', up, 3], ['color', shade, 3]]) crown.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  const spots = [], line = (ax, az, bx, bz, gap) => { const l = Math.hypot(bx - ax, bz - az); for (let s = 0; s <= l; s += gap) { const x = mix(ax, bx, s / l), z = mix(az, bz, s / l), y = height(x, z); if (world.isSolid(x, z, y + 1) || world.kind(x, z) === 'road' || world.kind(x, z) === 'water') continue; spots.push({ x, z, y: -0.1, turn: s * 1.3, size: 0.92 + ((s * 7) % 10) / 40 }); world.addPost(x, z, 0.26, 9); } };
  line(-688, 440, -711, 548, 12); line(-716, 575, -725, 625, 12.5); line(-868, 590, -838, 668, 12); line(-742, 690, -752, 725, 12);
  scatter(scene, trunk.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true })), spots, { reach: 420 }); scatter(scene, crown, lit(new THREE.MeshLambertMaterial({ vertexColors: true, map: frond(), alphaTest: 0.4, side: THREE.DoubleSide })), spots, { reach: 420 });

  const boat = new Shape(), S = [[-4.6, 1.25, 0.95], [-1, 1.5, 1.05], [2.2, 1.15, 1.2], [4.8, 0.05, 1.4]];
  for (let i = 0; i < 3; i++) for (const e of [1, -1]) { const [a, b] = [S[i], S[i + 1]]; boat.color('#f2f3f0').quad([e * a[1] * 0.75, -0.5, a[0]], [e * b[1] * 0.6, -0.5, b[0]], [e * b[1], b[2], b[0]], [e * a[1], a[2], a[0]], [e, 0.1, 0.15]).color('#d9cfb8').quad([0, a[2], a[0]], [0, b[2], b[0]], [e * b[1], b[2], b[0]], [e * a[1], a[2], a[0]], [0, 1, 0]); }
  boat.color('#f2f3f0').quad([-0.93, -0.5, -4.6], [0.93, -0.5, -4.6], [1.25, 0.95, -4.6], [-1.25, 0.95, -4.6], [0, 0, -1]).box(0, 1, 0.3, 1.6, 0.62, 3.2, 0, 0.85).color('#2a363d').box(0, 1.2, 0.3, 1.52, 0.24, 2.9); boat.color('#d5dadb').box(0, 1.1, 1, 0.13, 11, 0.13).box(0, 2.2, -1.1, 0.1, 0.1, 4.2).color('#2f5d86').box(0, 2.28, -1.1, 0.26, 0.28, 3.8);
  const launch = new Shape(); for (const [i, e] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const [a, b] = [S[i], S[i + 1]]; launch.color(i ? '#f2f3f0' : '#e8ebe9').quad([e * a[1] * 0.8, -0.5, a[0]], [e * b[1] * 0.6, -0.5, b[0]], [e * b[1], b[2], b[0]], [e * a[1], a[2], a[0]], [e, 0.1, 0.15]).color('#cbb893').quad([0, a[2], a[0]], [0, b[2], b[0]], [e * b[1], b[2], b[0]], [e * a[1], a[2], a[0]], [0, 1, 0]); } launch.color('#f2f3f0').quad([-1, -0.5, -4.6], [1, -0.5, -4.6], [1.25, 0.95, -4.6], [-1.25, 0.95, -4.6], [0, 0, -1]).box(0, 1, 0, 2, 1.1, 4, 0, 0.84).color('#26333b').box(0, 1.35, 0.1, 1.9, 0.5, 3.9, 0, 0.9).color('#f2f3f0').box(0, 2.1, -0.4, 1.7, 0.7, 2, 0, 0.8);
  const berths = [[], []], a = new THREE.Vector2(-697, 402), dir = new THREE.Vector2(-24, 130).normalize(); let k = 0;
  for (let s = 6; s < 122; s += 6.1) for (const e of [1, -1]) { k++; if ((k * 7) % 9 < 2) continue; const x = a.x + dir.x * s - dir.y * e * 7.6, z = a.y + dir.y * s + dir.x * e * 7.6, turn = Math.atan2(-dir.y * e, dir.x * e); if (world.isSolid(x, z, 0) || world.kind(x, z) !== 'water') continue; berths[(k * 5) % 3 ? 0 : 1].push({ x, z, turn, y: WATER - height(x, z), size: 0.92 + (k % 4) * 0.05 }); const c = Math.cos(turn), n = Math.sin(turn); world.addPrism([[[-1.4, -4.5], [1.4, -4.5], [1.4, 2.5], [0, 4.6], [-1.4, 2.5]].flatMap(([p, q]) => [x + p * c + q * n, z - p * n + q * c])], WATER - 1, WATER + 1.1); }
  const paint = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); scatter(scene, boat.geometry(), paint, berths[0], { reach: 700 }); scatter(scene, launch.geometry(), paint, berths[1], { reach: 700 });
}

export function buildDarling(data, world, scene) {
  sites(world, scene, (raise) => {
    raise(null, (site) => bridge(site));
    raise(null, (site) => { destroyer(site(-876, 186, -46.2)); submarine(site(-893, 164, -46.2)); patrolBoat(site(-847.5, 125.5, 133.5)); });
    raise(null, (site) => { tallShip(site(-901.5, 97, -48)); lighthouse(site); });
    raise(null, (site) => waterfront(site, world));
    raise(null, (site) => { park(site, world); fountains(site, scene); });
  });
  dress(world, scene);
}
