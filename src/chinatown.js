// Chinatown and the southern end of town: the two gates and lanterns of Dixon Street, Paddy's Markets, Mark Foys, Christ Church
// St Laurence, Railway Square, The Exchange, the Chau Chak Wing building and One Central Park. Outlines, places and storeys come from
// OpenStreetMap; looks come from heritage listings and written descriptions, with sizes estimated where those give none.
import * as THREE from 'three';
import { sites, cap, lantern, PLAIN, BRICKS, BLOCKS, PAINT } from './site.js';
import { church } from './civic.js';
import { clock, turned } from './heritage.js';
import { SHAPES } from './towers.js';
import { cut, outward, push, slices } from './darling.js';
import { height } from './ground.js';
import { lit } from './sky.js';

const GREEN = '#2f7a55', GLAZE = '#3f9468', RED = '#a8271d', GOLD = '#e0b34a', TEAL = '#2b6f78', MARBLE = '#dedad0', TRIM = PAINT.trim, COPPER = PAINT.copper;

Object.assign(SHAPES, {
  folded(t) { // the business school: brick walls that crease and billow like a paper bag, with square windows pushed out of them
    const pts = cut(t.ring, 6), out = outward(pts), H = t.top - t.foot, n = 13, wave = (i, k) => (k === 0 ? 0 : 1.15 * Math.sin(i * 1.05 + Math.sin(k * 0.7) * 1.6) * Math.sin((Math.PI * k) / n + 0.35) + 0.5 * Math.sin(i * 2.3 + k * 0.9));
    const rows = Array.from({ length: n + 1 }, (_, k) => ({ y: t.foot + (H * k) / n, pts: push(pts, out, (i) => wave(i, k)) })); t.loft(rows, 8, t.hex); slices(t, rows, 1); t.cap(rows[n].pts, t.top, '#8f8a80'); t.block(t.about(t.ring, 0.5), t.top, t.top + 4, 9, '#a89878');
    for (let k = 1; k < n; k++) for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, l = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]); if (l < 3.4) continue; const mid = [0, 1].map((q) => (rows[k].pts[i][q] + rows[k].pts[j][q] + rows[k + 1].pts[i][q] + rows[k + 1].pts[j][q]) / 4), o = out[i], e = [(pts[j][0] - pts[i][0]) / l, (pts[j][1] - pts[i][1]) / l], y = (rows[k].y + rows[k + 1].y) / 2 - 1;
      const P = (u, h, d) => [mid[0] + e[0] * u + o[0] * d, y + h, mid[1] + e[1] * u + o[1] * d], I = (q) => [q[0] + q[2], q[1], 9, t.seed], quad = (hex, a, b, c, d, m) => t.s.color(hex).quad(a, b, c, d, m, [a, b, c, d].map(I)), D = 0.75, W = 0.95, T = 2, N = [o[0], 0, o[1]], E = [e[0], 0, e[1]];
      quad('#c8b08c', P(-W, T, -0.6), P(W, T, -0.6), P(W, T, D), P(-W, T, D), [0, 1, 0]); for (const s of [1, -1]) quad('#b99a70', P(s * W, 0, -0.6), P(s * W, 0, D), P(s * W, T, D), P(s * W, T, -0.6), E.map((v) => v * s)); quad('#d9d6cc', P(-W, 0, D), P(W, 0, D), P(W, T, D), P(-W, T, D), N); quad('#1c262c', P(-W + 0.14, 0.14, D + 0.03), P(W - 0.14, 0.14, D + 0.03), P(W - 0.14, T - 0.14, D + 0.03), P(-W + 0.14, T - 0.14, D + 0.03), N);
    }
  },
  wound(t) { // The Exchange: a round building wound about with loose ribbons of timber
    t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top, '#7a7469').solid(t.ring, t.foot, t.top); const [x, z] = t.mid, R = Math.max(...t.ring.map((p) => Math.hypot(p[0] - x, p[1] - z))) + 0.7, n = 44, strands = 30;
    for (let k = 0; k < strands; k++) for (let i = 0; i < n; i++) {
      const at = (j) => { const a = (j / n) * Math.PI * 2, r = R + 0.35 * Math.sin(a * 3 + k * 1.7), y = t.ground + 4.4 + ((t.top - t.ground - 3.2) * k) / strands + 1.15 * Math.sin(a * 2 + k * 0.9) + 0.7 * Math.sin(a * 5 - k * 2.1); return [x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }, a = at(i), b = at(i + 1), P = (q, h) => [q[0], q[1] + h, q[2]], I = (q) => [q[0] + q[2], q[1], 9, t.seed], q = [P(a, 0), P(b, 0), P(b, 0.36), P(a, 0.36)];
      for (const s of [1, -1]) t.s.color(['#c39a63', '#b48a56', '#d0ab78'][(k + (i >> 3)) % 3], s > 0 ? 1 : 0.6).quad(...q, [a[3] * s, 0, a[4] * s], q.map(I));
    }
  },
});

/** A tiled roof in the Chinese manner: hipped, hollow in its slopes, with corners that turn up. u along the ridge. */
function tiled(f, u, v, l, w, y, h, lift = 0.55) {
  const N = 6, L = l / 2, W = w / 2, dip = (t) => h * (0.35 * t + 0.65 * t * t), pt = (a, b, t) => [a, b, t], from = [];
  f.put(PLAIN, (s) => {
    const start = s.p.length, P = (a, b, k) => f.P(u + a, y + k, v + b), up = (c) => lift * Math.abs(c) ** 3.2; // c: -1..1 along an eave
    for (const e of [1, -1]) for (let i = 0; i < N; i++) for (let j = 0; j < 14; j++) {
      const t0 = i / N, t1 = (i + 1) / N, c0 = j / 7 - 1, c1 = (j + 1) / 7 - 1, X = (c, t) => c * (L - (W * 0.62) * t), side = [[c0, t0], [c1, t0], [c1, t1], [c0, t1]].map(([c, t]) => P(X(c, t), e * W * (1 - t), dip(t) + up(c) * (1 - t) ** 2)); s.color(j % 2 ? GREEN : GLAZE).quad(...side, f.N(0, W, e * h));
      const Z = (c, t) => c * W * (1 - t), end = [[c0, t0], [c1, t0], [c1, t1], [c0, t1]].map(([c, t]) => P(e * (L - W * 0.62 * t), Z(c, t), dip(t) + up(c) * (1 - t) ** 2)); if (j % 2 === 0 || i < N - 1) s.color(j % 2 ? GREEN : GLAZE).quad(...end, f.N(e * h, W, 0));
    }
    from.push(...s.p.slice(start)); s.color('#7a3a24'); for (const e of [1, -1]) for (let j = 0; j < 14; j++) { const c0 = j / 7 - 1, c1 = (j + 1) / 7 - 1; s.quad(P(c0 * L, e * W, up(c0) - 0.02), P(c1 * L, e * W, up(c1) - 0.02), P(c1 * L * 0.9, e * W * 0.35, -0.04), P(c0 * L * 0.9, e * W * 0.35, -0.04), f.N(0, -1, 0)); s.color(GOLD).quad(P(c0 * L, e * W, up(c0) - 0.12), P(c1 * L, e * W, up(c1) - 0.12), P(c1 * L, e * W, up(c1) + 0.02), P(c0 * L, e * W, up(c0) + 0.02), f.N(0, 0, e)).color('#7a3a24'); }
  });
  f.world.addRelief(from, { base: y - 0.2, cell: 0.25 }); const R = L - W * 0.62; f.box(u, y + h - 0.05, v, R * 2 + 0.3, 0.3, 0.26, GREEN); for (const e of [1, -1]) f.strut([u + e * R, y + h + 0.1, v], [u + e * (R + 0.45), y + h + 0.75, v], 0.2, GREEN);
}

/** One of the Dixon Street gates, on a frame whose u runs across the street. */
function gate(f, w) {
  const g = Math.max(...[-w / 2, 0, w / 2].map((u) => f.ground(u, 0))), mid = w * 0.23, edge = w / 2 - 0.3, low = 4.5, high = 5.7;
  for (const u of [-edge, -mid, mid, edge]) {
    const top = Math.abs(u) > mid + 0.1 ? low : high, b = f.ground(u, 0); f.box(u, b - 0.6, 0, 0.6, top - b + g + 0.6, 0.6, RED).box(u, b - 0.6, 0, 1, 1.5, 1.5, MARBLE).solid(u, 0, 1, 1.5, b - 1, b + 0.9).solid(u, 0, 0.6, 0.6, b, g + top); f.box(u, g + top - 0.65, 0, 0.72, 0.18, 0.72, GOLD);
    for (const e of [1, -1]) f.strut([u, b + 0.9, e * 0.7], [u, b + 2.4, e * 0.3], 0.16, RED);
  }
  const bay = (u, l, y, board) => { // beam, painted panel, lattice, brackets
    f.box(u, y - 0.9, 0, l, 0.34, 0.42, RED).box(u, y - 0.56, 0, l, 0.6, 0.24, TEAL).box(u, y + 0.04, 0, l, 0.3, 0.44, RED).solid(u, 0, l, 0.44, y - 0.9, y + 0.34); for (const e of [1, -1]) { for (let k = 0, n = Math.round(l / 0.7); k < n; k++) f.box(u - l / 2 + ((k + 0.5) * l) / n, y - 0.42, e * 0.14, 0.34, 0.32, 0.05, k % 2 ? GOLD : '#3c8f6a'); f.box(u, y - 0.58, e * 0.2, l, 0.05, 0.06, GOLD); }
    for (let k = 0, n = Math.max(3, Math.round(l / 0.6)); k <= n; k++) { const x = u - l / 2 + (k * l) / n; f.box(x, y + 0.32, 0, 0.22, 0.24, 0.9, k % 2 ? GREEN : RED).box(x, y + 0.54, 0, 0.22, 0.22, 1.5, k % 2 ? TEAL : GOLD); }
    if (board) for (const e of [1, -1]) f.box(u, y - 0.86, e * 0.34, 2.5, 1.02, 0.12, GOLD).box(u, y - 0.78, e * 0.41, 2.3, 0.86, 0.04, '#13362a');
  };
  bay(0, mid * 2, g + high, true); for (const e of [1, -1]) bay((e * (mid + edge)) / 2, edge - mid, g + low);
  tiled(f, 0, 0, mid * 2 + 1.9, 3, g + high + 0.72, 1.15); f.box(0, g + high + 1.4, 0, mid * 2 - 0.3, 0.75, 0.8, RED); tiled(f, 0, 0, mid * 2 + 0.7, 2.2, g + high + 2.05, 1.05); for (const e of [1, -1]) tiled(f, e * ((mid + edge) / 2 + 0.25), 0, edge - mid + 1.1, 2.5, g + low + 0.72, 0.95, 0.4);
  for (const e of [1, -1]) lion(f, e * mid, 1.7, f.ground(e * mid, 1.7));
  return [f.P(0, g + high - 0.35, 0.46), f.P(0, g + high - 0.35, -0.46)];
}

/** A guardian lion, our own simple carving, on a plinth. */
function lion(f, u, v, g) {
  f.box(u, g - 0.4, v, 0.9, 1.05, 1.1, MARBLE).solid(u, v, 0.9, 1.1, g - 0.5, g + 1.7); const [x, z] = f.xz(u, v), at = (dv, y, r, hex, k = 1) => { const [a, b] = f.xz(u, v + dv); f.put(PLAIN, (s) => turned(s, a, g + y, b, Array.from({ length: 7 }, (_, i) => { const t = -1.45 + (i / 6) * 2.9; return [Math.cos(t) * r, Math.sin(t) * r * k, i ? undefined : hex]; }), 9)); };
  at(-0.12, 1.05, 0.36, '#3c8f6a', 1.15); at(0.12, 1.45, 0.32, GOLD); at(0.2, 1.5, 0.24, '#3c8f6a'); at(0.36, 1.4, 0.13, '#e9dfc8'); for (const e of [1, -1]) f.box(u + e * 0.17, g + 0.6, v + 0.28, 0.16, 0.6, 0.18, '#3c8f6a').box(u + e * 0.1, g + 1.52, v + 0.42, 0.06, 0.06, 0.05, '#17120c');
}

/** Red paper lanterns on wires across the street. */
function lanterns(site, world, line) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az), f = site(ax, az, (Math.atan2(bx - ax, bz - az) * 180) / Math.PI);
    for (let u = 9; u < l - 5; u += 13) {
      const reach = [1, -1].map((e) => { for (let v = 2; v < 11; v += 0.25) if (world.isSolid(...f.xz(u, v * e), f.ground(u, 0) + 6.6)) return v * e; return null; }); if (reach.includes(null)) continue;
      const y = f.ground(u, 0) + 7, sag = (t) => y - 0.9 * Math.sin(Math.PI * t), V = (t) => reach[1] + (reach[0] - reach[1]) * t; for (let k = 0; k < 6; k++) f.strut([u, sag(k / 6), V(k / 6)], [u, sag((k + 1) / 6), V((k + 1) / 6)], 0.03, '#2a2623');
      for (let k = 1; k < 6; k++) { const [x, z] = f.xz(u, V(k / 6)), h = sag(k / 6); f.put(PLAIN, (s) => { turned(s, x, h - 0.72, z, [[0.14, -0.02, GOLD], [0.14, 0.05], [0.3, 0.12, '#d2281d'], [0.4, 0.32], [0.3, 0.52], [0.14, 0.58, GOLD], [0.14, 0.66]], 9); s.color(GOLD).box(x, h - 1.05, z, 0.05, 0.34, 0.05); }); }
    }
  }
}

/** The words over each gate: simply "Chinatown". The real gates carry older mottoes. */
function boards(scene, places) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192; const g = c.getContext('2d'); g.fillStyle = '#13362a'; g.fillRect(0, 0, 512, 192); g.fillStyle = '#f0c65c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 140px "Songti SC", "Noto Serif CJK SC", SimSun, serif'; g.fillText('唐人街', 256, 102, 460);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const material = lit(new THREE.MeshLambertMaterial({ map }));
  for (const [p, turn] of places) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.8), material); m.position.set(...p); m.rotation.y = turn; scene.add(m); }
}

const outlineAt = (data, x, z, over = 0) => { let best = null; for (const b of data.buildings) { const r = b.r[0], q = Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2] / 10, r[i * 2 + 1] / 10]); if (b.t < over) continue; let inside = false; q.forEach((p, i) => { const o = q[(i + 1) % q.length]; if (p[1] > z !== o[1] > z && x < ((o[0] - p[0]) * (z - p[1])) / (o[1] - p[1]) + p[0]) inside = !inside; }); if (inside && (!best || b.t > best.t)) best = { q, t: b.t }; } return best; };

export function buildChinatown(data, world, scene) {
  const words = [];
  sites(world, scene, (raise) => {
    for (const [x, z, deg] of [[-491.6, 1140, 94.7], [-477, 1307, 95.6]]) raise(null, (site) => {
      const f = site(x, z, deg); let a = -5.5, b = 5.5; const y = f.ground(0, 0) + 5; for (let k = 0; k < 9; k += 0.1) if (world.isSolid(...f.xz(-k, 0), y)) { a = -k; break; } for (let k = 0; k < 9; k += 0.1) if (world.isSolid(...f.xz(k, 0), y)) { b = k; break; }
      const m = site(...f.xz((a + b) / 2, 0), deg), [p, q] = gate(m, Math.min(10.5, b - a - 1.6)); words.push([p, m.a + Math.PI / 2], [q, m.a - Math.PI / 2]);
    });
    raise(null, (site) => lanterns(site, world, [[-491, 1146], [-483, 1242], [-477.5, 1300]]));

    raise("Paddy's Markets", (site, y) => { // the old market hall's corner turret, and gables along its street fronts
      const o = outlineAt(data, -534, 1381), c = [-534, 1381]; const at = o.q.reduce((m, p) => (p[0] - p[1] > m[0] - m[1] ? p : m)), l = Math.hypot(at[0] - c[0], at[1] - c[1]), f = site(at[0] - ((at[0] - c[0]) / l) * 3.4, at[1] - ((at[1] - c[1]) / l) * 3.4, 80), g = f.ground(0, 0), [x, z] = f.xz(0, 0), hex = '#9c5f48';
      f.put(BRICKS, (s) => turned(s, x, 0, z, [[3.6, g - 1, hex], [3.6, y + 6.5]], 8, 0.39), g - 1); f.put(PLAIN, (s) => { for (const [r, h, k] of [[4, y - 0.4, 0.6], [4.1, y + 6.3, 0.7], [3.8, g + 5, 0.5]]) turned(s, x, h, z, [[r * 0.9, 0, TRIM], [r, 0.05], [r, k], [r * 0.9, k + 0.05]], 8, 0.39); });
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.39 + Math.PI / 8; f.opening(3.35 * Math.cos(a), 3.35 * Math.sin(a), Math.cos(a), Math.sin(a), y + 1.4, 1.3, 3.8, 'round'); }
      cap(f, 0, 0, y + 7, [[3.8, 0, COPPER], [3.5, 1.6], [2.6, 3.4], [1.4, 4.6], [1, 5, TRIM], [1, 6.6], [1.2, 6.7, COPPER], [0.5, 7.8], [0.06, 9.4]], 8, 0.39);
      o.q.forEach((p, i) => { const q = o.q[(i + 1) % o.q.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < 34) return; const e = site((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (Math.atan2(q[0] - p[0], q[1] - p[1]) * 180) / Math.PI), s = world.isSolid(...e.xz(0, 1.5), y - 3) ? 1 : -1; for (let k = 1; k * 30 < d; k++) e.side(-d / 2 + k * 30, s * 2).roof(0, 0, 4, 11, y - 0.1, 3, { hex: '#6b625a', wall: '#9c5f48', kind: BRICKS }).gable(-s * 2, 0, 11, y, 3).rose(-s * 2.05, 0, -s, 0, y + 1.1, 0.8); });
    });
    raise('Clock Tower', (site) => { const f = site(-616.4, 1464.1, 65), y = world.floorAt(-616.4, 1464.1, 60), w = 6.7, [x, z] = f.xz(0, 0); f.put(PLAIN, (s) => clock(s, x, y - 2.6, z, w, 1.5, f.a)); f.box(0, y - 0.3, 0, w + 1.1, 0.6, w + 1.1, TRIM); for (const i of [1, -1]) for (const j of [1, -1]) f.pinnacle(i * 3, j * 3, y + 0.2, 0.5, 2.2); cap(f, 0, 0, y + 0.3, [[4.4, 0, '#7a3f2e'], [3, 2.4], [0.1, 6.4]], 4, Math.PI / 4 - 0.02); lantern(f, 0, 0, y + 5.4, 0.7); });

    raise('Mark Foys Building', (site) => { for (const [x, z] of [[-37.7, 1057.5], [-5.3, 1061]]) { const f = site(x, z, 5.8), y = world.floorAt(x, z, 80), w = 8; f.box(0, y - 0.3, 0, w + 1.6, 0.5, w + 1.6, '#e9e5d6'); // cream piazza towers under green mansard caps
      cap(f, 0, 0, y + 0.1, [[6, 0, '#5f8f7c'], [5, 2.6], [4.2, 4.6], [3.4, 5.6], [3.4, 5.7, '#e0b34a'], [3.4, 6.1], [0.3, 6.3]], 4, Math.PI / 4 - f.a); f.strut([0, y + 6, 0], [0, y + 11, 0], 0.12, '#e8e6df'); for (const [nu, nv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.opening(nu * 3.75, nv * 3.75, nu, nv, y + 0.9, 1.5, 2.2, 'round', { off: 0.2 }); } });

    raise('Christ Church St Laurence', (site) => {
      const f = site(-403, 1616.4, 74), hex = '#bfa57a', y = f.ground(0, 0) + 10; church(f, 31, 16, y, 7, hex, { bays: 6, reach: 5 });
      const t = site(-424, 1608, 74), g = t.ground(0, 0), w = 6.4, top = g + 23; t.box(0, g - 1.5, 0, w, top - g + 1.5, w, hex, BLOCKS).solid(0, 0, w, w, g - 1.5, top); for (const h of [g + 8, g + 15, top - 0.4]) t.box(0, h, 0, w + 0.5, 0.45, w + 0.5, TRIM);
      for (const [nu, nv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) t.opening((nu * w) / 2, (nv * w) / 2, nu, nv, top - 6.4, 1.9, 5, 'pointed', { bars: TRIM }).opening((nu * w) / 2, (nv * w) / 2, nu, nv, g + 9.6, 1.2, 3.4, 'pointed', { bars: null });
      for (const i of [1, -1]) for (const j of [1, -1]) t.pinnacle(i * 2.8, j * 2.8, top, 0.6, 4); cap(t, 0, 0, top, [[3.3, 0, hex], [3, 1.6], [0.08, 19]], 8, 0.39);
    });
    raise('TAFE NSW Marcus Clark Building', (site) => { const [x, z] = [-566.5, 1750.2], f = site(x, z, 45), y = world.floorAt(x, z, 90); f.box(0, y - 0.4, 0, 8.4, 0.6, 8.4, TRIM); cap(f, 0, 0, y + 0.1, [[3.3, 0, '#a8755c'], [3.3, 2.6], [3.7, 2.7, TRIM], [3.7, 3.1], [3.2, 3.2, COPPER], [2.6, 4.6], [1.4, 5.6], [0.3, 6.1], [0.08, 9]], 8, 0.39); });
    raise('One Central Park', (site) => garden(site, data, world));
  });
  boards(scene, words);
}

/** One Central Park: planted walls up both sides of the tower, and a deck of mirrors held out near the top. */
function garden(site, data, world) {
  const { q, t } = outlineAt(data, -760, 1897, 100), LEAVES = ['#4f7a35', '#6b8f3f', '#3f6a33', '#7f9c4b'], base = height(-760, 1897), rand = (a, b) => { const v = Math.sin(a * 91.7 + b * 47.3) * 4371.3; return v - Math.floor(v); };
  q.forEach((p, i) => {
    const o = q[(i + 1) % q.length], l = Math.hypot(o[0] - p[0], o[1] - p[1]), f = site((p[0] + o[0]) / 2, (p[1] + o[1]) / 2, (Math.atan2(o[0] - p[0], o[1] - p[1]) * 180) / Math.PI), e = Math.sign((p[0] + o[0]) / 2 + 760 ? ((p[0] + o[0]) / 2 + 760) * f.cos - ((p[1] + o[1]) / 2 - 1897) * f.sin : 1);
    for (let y = base + 24; y < base + t - 4; y += 3.7) for (let u = -l / 2 + 0.8, k = 0; u < l / 2 - 1; k++) { const w = 1.2 + rand(k, y) * 2.6; if (rand(k + i * 7, y * 0.3) < (Math.abs(u) > l * 0.36 ? 0.85 : 0.42)) f.box(u + w / 2, y - 0.2, e * 0.28, w, 0.7 + rand(y, k) * 1.5, 0.62, LEAVES[Math.floor(rand(k * 3, y + i) * 4)]); u += w + rand(u, y) * 1.6; }
  });
  const f = site(-774, 1897, 270), y = base + 100; // u points west, towards the lower tower
  f.box(9, y, 0, 26, 0.5, 34, '#6c7478').solid(9, 0, 26, 34, y, y + 0.5); for (let v = -16; v <= 16; v += 8) f.strut([-4, y - 11, v], [20, y - 0.2, v], 0.45, '#8c9599').box(9, y - 0.9, v, 26, 0.9, 0.4, '#8c9599'); for (let u = -1; u < 21; u += 4.2) for (let v = -14.5; v < 16; v += 4.2) f.box(u, y - 1.35, v, 3.4, 0.12, 3.4, '#dbe6ea');
}
