// George Street's own pieces: light-rail stops, street shelters, and the roofs and towers of its sandstone landmarks.
// Sizes come from OpenStreetMap outlines, heritage listings and the stop designers' published notes, not from traced imagery.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { mesh } from './city.js';
import { height, drape } from './ground.js';
import { ringArea } from './world.js';

const STONE = '#c4a676', TRIM = '#d3b98d', COPPER = '#6f9c88', SLATE = '#4b525b', BRONZE = '#674730';

/** Local frame for a long shape [x, z, length, width, degrees]: u runs along it, v across. */
export function frame([x, z, l, w, deg]) {
  const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), cx = x / 10, cz = z / 10;
  return { cx, cz, l: l / 10, w: w / 10, a, xz: (u, v) => [cx + s * u + c * v, cz + c * u - s * v] };
}

export const prism = (world, f, u, v, l, w, y0, y1) => world.addPrism([[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => f.xz(u + (a * l) / 2, v + (b * w) / 2))], y0, y1);

/** Surface of revolution from [radius, height] pairs. */
export function turned(s, x, y, z, profile, n = 16, twist = 0) {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, h0, hex] = profile[i], [r1, h1] = profile[i + 1], k = Math.hypot(r1 - r0, h1 - h0) || 1;
    if (hex) s.color(hex);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.2832 + twist, b = ((j + 1) / n) * 6.2832 + twist, m = (a + b) / 2, P = (t, r, h) => [x + Math.cos(t) * r, y + h, z + Math.sin(t) * r];
      s.quad(P(a, r0, h0), P(b, r0, h0), P(b, r1, h1), P(a, r1, h1), [(Math.cos(m) * (h1 - h0)) / k, (r0 - r1) / k + 1e-4, (Math.sin(m) * (h1 - h0)) / k]);
    }
  }
}

const dome = (r, h, base, hex, steps = 7, bulge = 1) => Array.from({ length: steps + 1 }, (_, i) => { const t = (i / steps) * 1.5; return [r * Math.cos(t) ** bulge, base + h * Math.sin(t), i ? undefined : hex]; });

function cupola(s, x, y, z, r, k = 1) { // eight-sided stone drum, small copper dome, finial
  turned(s, x, y, z, [[r * 1.05, 0, TRIM], [r * 1.05, 0.5 * k], [r * 0.86, 0.5 * k, STONE], [r * 0.86, 3.2 * k], [r * 1.12, 3.2 * k, TRIM], [r * 1.12, 3.7 * k], [r, 3.7 * k, COPPER], ...dome(r, r * 1.25, 3.7 * k, COPPER, 5)], 8, 0.39);
  s.color('#3a3630'); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + 0.785; s.box(x + Math.sin(a) * r * 0.8, y + 0.9 * k, z + Math.cos(a) * r * 0.8, r * 0.34, 1.9 * k, 0.12, a); }
  turned(s, x, y + 3.7 * k + r * 1.24, z, [[0.22, 0, COPPER], [0.09, 0.9], [0.02, 1.9]], 6);
}

/** A square stone tower stage with corner piers, a cornice, and arched openings on each face. */
export function stage(s, x, y, z, w, h, turn, { arches = 0, hex = STONE, open = '#2b2722' } = {}) {
  s.color(hex).box(x, y, z, w, h, w, turn);
  const c = Math.cos(turn), n = Math.sin(turn), put = (u, v) => [x + u * c + v * n, z - u * n + v * c];
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [px, pz] = put(i * w * 0.46, j * w * 0.46); s.color(TRIM).box(px, y, pz, w * 0.17, h, w * 0.17, turn); }
  s.color(TRIM).box(x, y + h - 0.35, z, w * 1.12, 0.6, w * 1.12, turn);
  if (!arches) return;
  const aw = (w * 0.72) / arches, r = aw * 0.33, foot = y + h * 0.16, spring = y + h * 0.82 - r - 0.4;
  for (let q = 0; q < 4; q++) for (let k = 0; k < arches; k++) {
    const a = turn + (q * Math.PI) / 2, C = Math.cos(a), N = Math.sin(a), u = (k - (arches - 1) / 2) * aw, P = (du, h2) => [x + (u + du) * C + w * 0.506 * N, h2, z - (u + du) * N + w * 0.506 * C];
    s.color(open).quad(P(-r, foot), P(r, foot), P(r, spring), P(-r, spring), [N, 0, C]);
    for (let i = 0; i < 8; i++) { const p = (i / 8) * Math.PI, o = ((i + 1) / 8) * Math.PI; s.tri(P(0, spring), P(Math.cos(p) * r, spring + Math.sin(p) * r), P(Math.cos(o) * r, spring + Math.sin(o) * r), [N, 0, C]); }
  }
}

export function clock(s, x, y, z, w, r, turn) {
  for (let q = 0; q < 4; q++) {
    const a = turn + (q * Math.PI) / 2, C = Math.cos(a), N = Math.sin(a), P = (u, v, o) => [x + u * C + (w / 2 + o) * N, y + v, z - u * N + (w / 2 + o) * C];
    for (const [k, o, hex] of [[1.14, 0.1, '#5b5042'], [1, 0.14, '#efe9d8']]) { s.color(hex, 1); for (let i = 0; i < 24; i++) { const p = (i / 24) * 6.2832, e = ((i + 1) / 24) * 6.2832; s.tri(P(0, 0, o), P(Math.cos(p) * r * k, Math.sin(p) * r * k, o), P(Math.cos(e) * r * k, Math.sin(e) * r * k, o), [N, 0, C]); } }
    s.color('#1b1a18'); for (const [t, l, b] of [[0.9, 0.62, 0.09], [2.5, 0.85, 0.06]]) { const d = [Math.cos(t), Math.sin(t)], e = [-d[1] * b * r, d[0] * b * r]; s.tri(P(e[0], e[1], 0.17), P(-e[0], -e[1], 0.17), P(d[0] * l * r, d[1] * l * r, 0.17), [N, 0, C]); }
  }
}

/** Hipped or gabled roof over a rectangle in a frame. */
export function pitched(s, f, u, v, l, w, y, h, hip = 0) {
  const P = (a, b, k) => { const [x, z] = f.xz(u + a, v + b); return [x, y + k, z]; }, L = l / 2, W = w / 2, R = L - hip;
  s.quad(P(-L, -W, 0), P(L, -W, 0), P(R, 0, h), P(-R, 0, h)); s.quad(P(L, W, 0), P(-L, W, 0), P(-R, 0, h), P(R, 0, h));
  for (const e of [1, -1]) s.tri(P(e * L, -W, 0), P(e * L, W, 0), P(e * R, 0, h));
}

/** Stone balustrade and cornice around the top of a rectangular block. */
function parapet(s, world, f, y, inset = 0) {
  const l = f.l - inset * 2, w = f.w - inset * 2;
  for (const [u, v, a, b] of [[0, w / 2, l + 0.8, 0.8], [0, -w / 2, l + 0.8, 0.8], [l / 2, 0, 0.8, w], [-l / 2, 0, 0.8, w]]) { const [x, z] = f.xz(u, v); prism(world, f, u, v, a, 0.5 * b, y - 0.5, y + 1.33); s.color(TRIM).box(x, y - 0.5, z, b, 0.55, a, f.a).color(STONE).box(x, y + 0.05, z, b * 0.45, 1.1, a - 0.4, f.a).color(TRIM).box(x, y + 1.15, z, b * 0.6, 0.18, a - 0.3, f.a); }
}

/** The same along the building's real outline, for one that isn't a plain rectangle. */
function parapetAlong(s, world, ring, y) {
  const n = ring.length;
  for (let i = 0; i < n; i += 2) {
    const ax = ring[i] / 10, az = ring[i + 1] / 10, bx = ring[(i + 2) % n] / 10, bz = ring[(i + 3) % n] / 10, d = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2, a = Math.atan2(bx - ax, bz - az); if (d < 0.6) continue;
    s.color(TRIM).box(x, y - 0.5, z, 0.8, 0.55, d + 0.8, a).color(STONE).box(x, y + 0.05, z, 0.36, 1.1, d + 0.3, a).color(TRIM).box(x, y + 1.15, z, 0.48, 0.18, d + 0.4, a);
    const u = Math.sin(a), c = Math.cos(a), L = d / 2 + 0.2; world.addPrism([[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([k, m]) => [x + u * k * L + c * m * 0.2, z + c * k * L - u * m * 0.2])], y - 0.5, y + 1.33);
  }
}

function queenVictoria(s, world, f, y, cupolas) {
  parapet(s, world, f, y);
  s.color('#6e757a'); const [cx, cz] = f.xz(0, 0); s.box(cx, y, cz, f.w - 2, 0.3, f.l - 2, f.a);
  for (const e of [1, -1]) { // glazed barrel roof either side of the dome, and raised end pavilions
    const from = 12, to = f.l / 2 - 14, P = (u, t) => { const [x, z] = f.xz(e * u, Math.cos(t) * 5.4); return [x, y + 0.3 + Math.sin(t) * 4.2, z]; };
    for (let u = from; u < to - 1; u += (to - from) / 14) for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI, o = ((i + 1) / 8) * Math.PI, m = (t + o) / 2, side = f.xz(0, Math.cos(m)); s.color(i % 2 ? '#7f97a3' : '#8ea5af').quad(P(u, t), P(u + (to - from) / 14 - 0.18, t), P(u + (to - from) / 14 - 0.18, o), P(u, o), [side[0] - cx, Math.sin(m), side[1] - cz]); }
    for (const v of [1, -1]) { const [x, z] = f.xz(e * (f.l / 2 - 5.2), v * (f.w / 2 - 5.2)); stage(s, x, y - 0.2, z, 9.4, 5.2, f.a, { arches: 3 }); }
  }
  for (const [x, z] of cupolas) { const u = (x / 10 - cx) * Math.sin(f.a) + (z / 10 - cz) * Math.cos(f.a); cupola(s, x / 10, y + (Math.abs(u) > f.l / 2 - 11 ? 5.2 : 0), z / 10, 2.3, 1.05); }
  // central dome: 19 m across, 60 m from the street to the top of its cupola
  turned(s, cx, y, cz, [[10.6, 0, STONE], [10.6, 3.5], [11, 3.5, TRIM], [11, 4.2], [9.4, 4.2, STONE], [9.4, 11], [10.3, 11, TRIM], [10.3, 11.9], [9.5, 11.9, COPPER], ...dome(9.5, 14, 11.9, COPPER, 10)], 32);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; s.color('#4a5c66').box(cx + Math.sin(a) * 9.36, y + 5.4, cz + Math.cos(a) * 9.36, 1.7, 4.2, 0.2, a).color(TRIM).box(cx + Math.sin(a + 0.196) * 9.6, y + 4.2, cz + Math.cos(a + 0.196) * 9.6, 0.7, 6.8, 0.7, a + 0.196); }
  for (let i = 0; i < 16; i++) for (let k = 0; k < 9; k++) { // ribs
    const a = (i / 16) * 6.2832, q = (t) => [Math.cos(t) * 9.56, y + 11.9 + Math.sin(t) * 14.05], [r0, h0] = q((k / 10) * 1.5), [r1, h1] = q(((k + 1) / 10) * 1.5), P = (r, h, o) => [cx + Math.sin(a) * r + Math.cos(a) * o, h, cz + Math.cos(a) * r - Math.sin(a) * o];
    s.color('#5f8b78').quad(P(r0, h0 + 0.06, -0.14), P(r0, h0 + 0.06, 0.14), P(r1, h1 + 0.06, 0.12), P(r1, h1 + 0.06, -0.12), [Math.sin(a), 0.8, Math.cos(a)]);
  }
  cupola(s, cx, y + 25.6, cz, 1.9, 1.5);
}

function townHall(s, world, f, y, data, tower) {
  parapetAlong(s, world, data.buildings.find((b) => b.n === 'Sydney Town Hall' && b.s === 4).r[0], y);
  s.color(SLATE); pitched(s, f, 0, 0, f.l * 0.62, 25, y + 0.2, 7, 5);
  const [fx, fz] = f.xz(0, 0), east = f.xz(1, 0)[0] > fx ? 1 : -1; // George Street is on the east
  for (const [u, half] of [[35.4, 23], [-4.6, 27.6]]) for (const v of [1, -1]) { // square-domed pavilions over the front corners and the middle of each side, where the walls stand forward
    const [x, z] = f.xz(east * u, v * (half - 5.2)); stage(s, x, y - 0.3, z, 9.2, 3.6, f.a, { arches: 3 });
    turned(s, x, y + 3.3, z, [[6.3, 0, SLATE], [6, 2.4], [5.1, 4.8], [3.4, 6.6], [1.9, 7.2], [1.9, 7.2, TRIM], [1.9, 7.9], [0.1, 8]], 4, 0.7854 - f.a);
  }
  const [x, z] = tower ? [tower[0] / 10, tower[1] / 10] : f.xz(east * (f.l / 2 - 13), 0), g = height(x, z);
  stage(s, x, y - 1, z, 11, g + 25 - y + 1, f.a, { arches: 2 }); stage(s, x, g + 25, z, 9.4, 9, f.a, { arches: 1 }); stage(s, x, g + 34, z, 8.4, 7.4, f.a); clock(s, x, g + 37.4, z, 8.4, 2.1, f.a);
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) turned(s, x + i * 4.1, g + 41.4, z + j * 4.1, [[0.75, 0, TRIM], [0.6, 1.8], [0.05, 3.6]], 8);
  turned(s, x, g + 41.4, z, [[4.1, 0, TRIM], [4.1, 0.8], [3.6, 0.8, SLATE], ...dome(3.9, 6.5, 0.8, SLATE, 7, 0.8), [1.1, 7.2, TRIM], [1.1, 9.8], [1.4, 9.8], [1.1, 10.3, SLATE], [0.15, 12.6], [0.05, 15.6]], 12);
  // portico and stairs to George Street
  const gate = (u, v) => f.xz(east * (f.l / 2 + u), v), [gx, gz] = gate(2.4, 0), low = Math.min(height(...gate(6, 0)), height(gx, gz));
  for (let v = -7.5; v <= 7.6; v += 3) { const [px, pz] = gate(4.2, v); turned(s, px, low - 0.2, pz, [[0.62, 0, TRIM], [0.62, 0.5], [0.46, 0.6, STONE], [0.4, 6.1], [0.62, 6.3, TRIM], [0.62, 6.8]], 12); world.addPost(px, pz, 0.45, 6); }
  s.color(TRIM).box(gx, low + 6.6, gz, 17.5, 1.1, 5.6, f.a).color(STONE).box(gx, low + 7.7, gz, 16.6, 0.9, 4.8, f.a); prism(world, f, east * (f.l / 2 + 2.4), 0, 5.6, 17.5, low + 6.6, low + 8.6);
}

function postOffice(s, world, f, y) {
  parapet(s, world, f, y);
  s.color(SLATE); pitched(s, f, 0, 0, f.l - 8, f.w - 8, y + 0.2, 6, 8);
  const north = f.xz(0, 1)[1] < f.cz ? 1 : -1, [x, z] = f.xz(0, north * (f.w / 2 - 5.2)), g = height(x, z); // the tower stands over Martin Place
  stage(s, x, y - 1, z, 10.4, g + 33 - y + 1, f.a, { arches: 2 }); stage(s, x, g + 33, z, 9, 10, f.a, { arches: 2 }); stage(s, x, g + 43, z, 8.2, 7.6, f.a); clock(s, x, g + 46.6, z, 8.2, 2.2, f.a);
  stage(s, x, g + 50.6, z, 6.6, 7, f.a, { arches: 1 });
  turned(s, x, g + 57.6, z, [[4.6, 0, COPPER], [4.2, 1.6], [2.8, 4], [1.3, 5.6], [1.3, 5.6, TRIM], [1.3, 8], [1.6, 8.1, COPPER], [0.2, 11], [0.05, 15.4]], 8, 0.39);
  for (const e of [1, -1]) { const [px, pz] = f.xz(e * (f.l / 2 - 6), north * (f.w / 2 - 6)); stage(s, px, y - 0.3, pz, 11, 3.4, f.a, { arches: 3 }); s.color(SLATE); turned(s, px, y + 3.1, pz, [[7.2, 0, SLATE], [5, 5], [5, 5.01], [0.1, 5.3]], 4, 0.7854 - f.a); }
}

function cathedral(s, world, f, y, towers) {
  if (towers.length < 2) return;
  const [a, b] = towers.map(([x, z]) => [x / 10, z / 10]), along = [Math.sin(f.a), Math.cos(f.a)], across = [Math.cos(f.a), -Math.sin(f.a)], dir = Math.abs((b[0] - a[0]) * along[0] + (b[1] - a[1]) * along[1]) < 7 ? along : across;
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e = (f.cx - mid[0]) * dir[0] + (f.cz - mid[1]) * dir[1] > 0 ? 1 : -1, turn = Math.atan2(dir[0], dir[1]), L = 46;
  const nave = { xz: (u, v) => [mid[0] + dir[0] * e * (u + L / 2) + dir[1] * v, mid[1] + dir[1] * e * (u + L / 2) - dir[0] * v] };
  const [nx, nz] = nave.xz(0, 0); s.color(STONE).box(nx, y - 0.5, nz, 11, 5.5, L, turn); s.color(SLATE); pitched(s, nave, 0, 0, L + 0.6, 12, y + 5, 7); pitched(s, nave, 0, 0, L, 23, y, 3.4);
  for (const [x, z] of [a, b]) {
    const g = height(x, z); stage(s, x, y - 1, z, 5.8, g + 20 - y + 1, turn, { arches: 1 }); stage(s, x, g + 20, z, 5.4, 6.5, turn, { arches: 2 });
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) turned(s, x + i * 2.4, g + 26.4, z + j * 2.4, [[0.5, 0, TRIM], [0.42, 1.2], [0.03, 4.4]], 6);
  }
  for (let k = 0; k < 8; k++) for (const v of [-11.4, 11.4]) { const [x, z] = nave.xz(-L / 2 + 5 + k * 5.3, v); s.color(TRIM).box(x, y - 6, z, 0.9, 7.4, 0.9, turn); turned(s, x, y + 1.4, z, [[0.42, 0, TRIM], [0.03, 2.6]], 6); }
}

// ---------- stops and shelters ----------

function nameBoards(names) {
  const c = document.createElement('canvas'), h = 96; c.width = 1024; c.height = h * names.length;
  const g = c.getContext('2d'); g.textBaseline = 'middle';
  names.forEach((n, i) => { g.fillStyle = '#14181c'; g.fillRect(0, i * h, 1024, h); g.fillStyle = '#e9b765'; g.fillRect(34, (i + 0.5) * h - 28, 36, 46); g.fillRect(28, (i + 0.5) * h + 24, 48, 5); g.fillStyle = '#14181c'; g.fillRect(40, (i + 0.5) * h - 20, 24, 18); g.fillStyle = '#fff'; g.font = '600 56px system-ui, sans-serif'; g.fillText(n, 108, (i + 0.53) * h, 900); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function stops(data, world, scene) {
  const deck = new Shape(), s = new Shape(), glass = new Shape(), lamp = new Shape(), names = [...new Set(data.stops.map((q) => q.n))], sign = { p: [], n: [], uv: [] }, UP = 0.28;
  for (const { p, s: box } of data.stops) {
    const ring = [p.map((v) => v / 10)], f = frame(box);
    deck.color('#5d5e61').flat(ring, UP).color('#8b8c8c').walls(ring, -0.3, UP, ringArea);
    for (const side of [1, -1]) for (const [v, w, hex] of [[f.w / 2 - 0.16, 0.24, '#b9bab6'], [f.w / 2 - 0.62, 0.3, '#b8983c']]) { // pale edge and yellow tactile strip
      const P = (u, o) => { const [x, z] = f.xz(u, side * (v + o)); return [x, UP + 0.012, z]; }, L = f.l / 2 - 3.5; deck.color(hex).quad(P(-L, -w / 2), P(L, -w / 2), P(L, w / 2), P(-L, w / 2), [0, 1, 0]);
    }
    world.addHollow(ring, -UP);
  }
  for (const box of data.bronze) {
    const f = frame(box), ends = [-1, 1].map((e) => height(...f.xz((e * f.l) / 2, 0))), level = (u) => ends[0] + (ends[1] - ends[0]) * (u / f.l + 0.5) + UP, P = (u, v, y) => { const [x, z] = f.xz(u, v); return [x, level(u) + y, z]; }, L = f.l / 2, W = Math.min(f.w / 2, 2.2);
    const near = data.stops.reduce((m, q) => (Math.hypot(q.s[0] - box[0], q.s[1] - box[1]) < Math.hypot(m.s[0] - box[0], m.s[1] - box[1]) ? q : m));
    // thin bronze canopy: flat top, tapered edge, pale soffit with a line of light
    const top = 3.42, lip = 3.2, up = [0, 1, 0], out = (v) => { const q = f.xz(0, v), o = f.xz(0, 0); return [q[0] - o[0], 0.2, q[1] - o[1]]; };
    s.color('#755238').quad(P(-L + 0.4, -W + 0.4, top), P(L - 0.4, -W + 0.4, top), P(L - 0.4, W - 0.4, top), P(-L + 0.4, W - 0.4, top), up);
    s.color(BRONZE); for (const v of [1, -1]) { s.quad(P(-L, v * W, lip), P(L, v * W, lip), P(L - 0.4, v * (W - 0.4), top), P(-L + 0.4, v * (W - 0.4), top), out(v)); s.quad(P(-L, v * W, lip - 0.14), P(L, v * W, lip - 0.14), P(L, v * W, lip), P(-L, v * W, lip), out(v)); }
    for (const e of [1, -1]) { const q = f.xz(e, 0), n = [q[0] - f.cx, 0.2, q[1] - f.cz]; s.quad(P(e * L, -W, lip), P(e * L, W, lip), P(e * (L - 0.4), W - 0.4, top), P(e * (L - 0.4), -W + 0.4, top), n).quad(P(e * L, -W, lip - 0.14), P(e * L, W, lip - 0.14), P(e * L, W, lip), P(e * L, -W, lip), n); }
    world.addRelief([[-L, -W, lip - 0.14], [L, -W, lip - 0.14], [L, W, lip - 0.14], [-L, -W, lip - 0.14], [L, W, lip - 0.14], [-L, W, lip - 0.14], [-L, -W, top], [L, -W, top], [L, W, top], [-L, -W, top], [L, W, top], [-L, W, top]].flatMap((q) => P(...q)));
    s.color('#cfc3ae').quad(P(-L, -W, lip - 0.14), P(L, -W, lip - 0.14), P(L, W, lip - 0.14), P(-L, W, lip - 0.14), [0, -1, 0]);
    for (const v of [-W * 0.45, W * 0.45]) lamp.color('#ffe7c4', 3).quad(P(-L + 1, v - 0.05, lip - 0.155), P(L - 1, v - 0.05, lip - 0.155), P(L - 1, v + 0.05, lip - 0.155), P(-L + 1, v + 0.05, lip - 0.155), [0, -1, 0]);
    const bays = Math.max(2, Math.round(f.l / 6)), cols = Array.from({ length: bays }, (_, i) => (i - (bays - 1) / 2) * (f.l / bays));
    for (const u of cols) { const [x, z] = f.xz(u, 0); s.color('#5f4029').box(x, level(u) - 0.3, z, 0.2, lip + 0.16, 0.34, f.a); world.addPost(x, z, 0.16, lip); }
    cols.slice(0, -1).forEach((u, i) => { // glass screens, benches and a name board between the columns
      const m = u + f.l / bays / 2, [x, z] = f.xz(m, 0), y = level(m), span = f.l / bays - 0.7;
      if (i % 2) { s.color('#4a3422').box(x, y, z, 0.5, 2.3, 0.9, f.a).color('#10151a').box(x, y + 1.0, z, 0.54, 0.9, 0.7, f.a); return; }
      glass.color('#9fb7bd').quad(P(m - span / 2, 0, 0.25), P(m + span / 2, 0, 0.25), P(m + span / 2, 0, 2.2), P(m - span / 2, 0, 2.2), out(1));
      for (const v of [-0.42, 0.42]) { const [bx, bz] = f.xz(m, v); s.color('#7a5a3c').box(bx, y + 0.4, bz, 0.46, 0.07, span - 0.8, f.a).color('#33363a'); for (const o of [-1, 1]) { const [lx, lz] = f.xz(m + (o * span) / 3.2, v); s.box(lx, y, lz, 0.4, 0.4, 0.06, f.a); } }
      const row = names.indexOf(near.n), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const side of [1, -1]) { const n = out(side), right = f.xz(1, 0), t = (right[0] - f.cx) * n[2] - (right[1] - f.cz) * n[0] > 0 ? 1 : -1; for (const k of [0, 1, 2, 0, 2, 3]) { sign.p.push(...P(m + q[k][0] * 1.6 * t, side * 0.04, 2.55 + q[k][1] * 0.15)); sign.n.push(n[0], 0, n[2]); sign.uv.push((q[k][0] + 1) / 2, 1 - (row + (1 - q[k][1]) / 2) / names.length); } }
    });
  }
  for (const box of data.shelters) { // bus shelters and other small covers
    const f = frame(box), y = height(f.cx, f.cz), big = f.l * f.w > 60, h = big ? 3.3 : 2.5;
    s.color(big ? '#5b6165' : '#33383b').box(f.cx, y + h, f.cz, f.w, 0.14, f.l, f.a); world.addPrism([[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => f.xz((a * f.l) / 2, (b * f.w) / 2))], y + h, y + h + 0.14, true);
    const n = Math.max(2, Math.round(f.l / (big ? 6 : 3)) + 1), rows = f.w > 3 ? [-1, 1] : [-1];
    for (let i = 0; i < n; i++) for (const r of rows) { const [x, z] = f.xz((i / (n - 1) - 0.5) * (f.l - 0.4), r * (f.w / 2 - 0.2)); s.color('#3b4043').box(x, height(x, z) - 0.2, z, 0.1, h + y - height(x, z) + 0.2, 0.1, f.a); world.addPost(x, z, 0.1, h); }
    if (!big && f.l > 2) { const P = (u, k) => { const [x, z] = f.xz(u, -f.w / 2 + 0.2); return [x, y + k, z]; }; glass.color('#9fb7bd').quad(P(-f.l / 2 + 0.3, 0.3), P(f.l / 2 - 0.3, 0.3), P(f.l / 2 - 0.3, 2.3), P(-f.l / 2 + 0.3, 2.3)); const [bx, bz] = f.xz(0, -f.w / 2 + 0.55); s.color('#7a5a3c').box(bx, y + 0.42, bz, 0.4, 0.06, f.l * 0.6, f.a).color('#33363a').box(bx, y, bz, 0.08, 0.42, f.l * 0.4, f.a); }
  }
  const solid = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh(drape(deck), solid, scene, { cast: false }); mesh(s, solid, scene, { cast: true }); mesh(lamp, lit(new THREE.MeshBasicMaterial({ vertexColors: true })), scene, { receive: false });
  mesh(glass, lit(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }), 'plain'), scene, { order: 5 });
  const g = new THREE.BufferGeometry(), map = nameBoards(names);
  for (const [k, v, n] of [['position', sign.p, 3], ['normal', sign.n, 3], ['uv', sign.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
  scene.add(new THREE.Mesh(g, lit(new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.4 }))));
}

export function buildHeritage(data, world, scene) {
  stops(data, world, scene);
  const s = new Shape(), { halls = {}, cupolas = [], clockTower, spires = [] } = data.marks;
  const roofs = { 'Queen Victoria Building': (f, y) => queenVictoria(s, world, f, y, cupolas), 'Sydney Town Hall': (f, y) => townHall(s, world, f, y, data, clockTower), 'Sydney General Post Office': (f, y) => postOffice(s, world, f, y), 'St Andrews Cathedral': (f, y) => cathedral(s, world, f, y, spires) };
  for (const [name, box] of Object.entries(halls)) { const y = world.roofs[name]; if (y) { const f = frame(box), from = s.p.length; roofs[name](f, y); world.addRelief(s.p.slice(from), { base: y - 0.5, above: y + 0.1 }); } }
  mesh(s, lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), scene, { cast: true });
}
