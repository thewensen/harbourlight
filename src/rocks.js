// The Rocks and Millers Point: rows of terrace houses with iron-lace verandahs, and the quarter's best-known stone and brick landmarks.
// Which outline is a house, which side is its front and which row it belongs to is worked out in tools/build_city.py (terraces).
// Forms and materials come from the NSW heritage listings; the lace pattern is our own.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { mesh } from './city.js';
import { height } from './ground.js';
import { turned } from './heritage.js';
import { PAINT, PLAIN, BLOCKS, BRICKS, sites, wallAt } from './site.js';

const { trim: TRIM, slate: SLATE, copper: COPPER } = PAINT, IRON = ['#7b8084', '#80503f', '#6d7468', '#8f9294', '#5d5650'], LACE = ['#f1ece0', '#33443a', '#e9e2d0', '#2f3338', '#d9d4c6'];

/** Cast-iron lace: a balustrade in the lower half, a frieze with a fringe in the upper half. One tile is 1.2 m wide. */
function laceTexture() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 256; g.strokeStyle = '#fff'; g.lineCap = 'round';
  const line = (w, ...p) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }, ring = (x, y, r, w = 5, a = 0, b = 6.3) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  line(12, 0, 136, 256, 136); line(8, 0, 160, 256, 160); line(12, 0, 249, 256, 249); // balustrade
  for (const x of [0, 64, 128, 192, 256]) { line(7, x, 136, x, 250); ring(x + 32, 204, 17); ring(x + 32, 204, 5, 6); for (const e of [1, -1]) { ring(x + 32, 204 + e * 32, 11, 5); ring(x + 32 + e * 25, 178, 7, 5); ring(x + 32 + e * 25, 231, 7, 5); } }
  line(12, 0, 7, 256, 7); line(7, 0, 58, 256, 58); // frieze
  for (let x = 0; x <= 256; x += 64) { ring(x, 33, 17); ring(x + 32, 33, 13); ring(x + 32, 33, 3, 6); ring(x + 32, 60, 29, 7, 0, 3.15); ring(x, 62, 10, 5, 0, 3.15); line(6, x + 32, 60, x + 32, 88); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function house(site, lace, world, { v: [mx, mz, w10, d10, deg, porch, look, row], top, levels, hex, brick, door }) {
  const f = site(mx / 10, mz / 10, deg), w = w10 / 10, d = d10 / 10, pick = (list, k = 1) => list[(row * 7 * k + row) % list.length], g = f.ground(0, 0.4), kind = brick ? BRICKS : PLAIN, sheet = pick(IRON, 3); // v points at the street
  if (look === 1) { // a parapet with a low pediment hides the roof
    f.roof(0, -d / 2 - 0.1, w - 0.1, d - 0.4, top - 0.05, 1.5, { hex: sheet, wall: hex, kind });
    f.box(0, top - 0.02, -0.16, w, 0.95, 0.32, hex, kind).box(0, top + 0.93, -0.12, w, 0.14, 0.5, TRIM).box(0, top - 0.24, 0.04, w, 0.2, 0.36, TRIM).solid(0, -0.14, w, 0.4, top - 0.3, top + 1.07);
    f.put(PLAIN, (s) => s.color(hex).tri(f.P(-w * 0.28, top + 1.05, 0), f.P(w * 0.28, top + 1.05, 0), f.P(0, top + 1.05 + w * 0.11, 0), f.N(0, 0, 1)));
  } else {
    const h = d * 0.27; f.roof(0, -d / 2 + 0.1, w, d + 0.5, top - 0.1, h, { hex: row % 3 ? sheet : SLATE, wall: hex, kind });
    if (row % 2 && w < 9) { const y = top + h * 0.28, z = -d * 0.2; f.box(0, y - 0.3, z - 0.5, 1.3, 1.6, 1.7, '#e6dfcf').side(0, z - 0.5).roof(0, 0, 2.1, 1.7, y + 1.3, 0.6, { hex: SLATE, wall: '#e6dfcf', kind: PLAIN }); f.opening(0, z + 0.36, 0, 1, y + 0.1, 0.8, 1.05, 'square', { rim: null }); f.solid(0, z - 0.5, 1.3, 1.7, y - 0.6, y + 1.3); }
  }
  const cu = -w / 2 + 0.45, cz = -d * 0.62; f.box(cu, top - 0.2, cz, 0.62, 3.1, 1.3, brick ? hex : row % 2 ? '#9a6b57' : hex, brick || row % 2 ? BRICKS : PLAIN).box(cu, top + 2.75, cz, 0.78, 0.2, 1.46, TRIM).solid(cu, cz, 0.62, 1.3, top - 0.6, top + 2.95);
  if (door) { // it takes the place of the first ground-floor window
    const u = -w / 2 + w / (2 * Math.max(1, Math.round(w / 2.5))), foot = f.ground(u, 0.5) + 0.05, head = [1, 0].map((k) => top - 0.8 - 3.7 * (levels - k) + 2.95).find((y) => y - foot > 2 && y - foot < 5) ?? foot + 2.5;
    f.opening(u, 0, 0, 1, foot, 1.05, head - foot, 'square', { hex: '#39424a', rim: TRIM, bars: null }).opening(u, 0.03, 0, 1, foot, 0.95, Math.min(2.1, head - foot - 0.1), 'square', { hex: pick(['#5a2f2a', '#2f463c', '#2e3a52', '#4a3a2c', '#6d6a5e'], 5), rim: null, bars: null });
  }
  if (!look || !porch || levels < 2) return;
  const deep = porch === 2 ? 1.5 : 0.95, edge = deep - 0.08, line = (k) => top - 0.8 - 3.7 * (levels - k), floor = line(1), roof = line(2) - 0.35, iron = pick(LACE, 2), n = w > 6.5 ? 3 : w > 4.6 ? 2 : 1, L = w - 0.06; // lines: where each storey starts
  if (floor - g < 2.4) return; // on a slope the first floor can be at street level
  f.box(0, floor - 0.24, deep / 2, L, 0.24, deep, '#cfc8b8').solid(0, deep / 2, L, deep, floor - 0.26, floor);
  f.put(PLAIN, (s) => { const P = (u, y, v) => f.P(u, y, v), A = 0.55; s.color(sheet).quad(P(-w / 2, roof, deep + 0.12), P(w / 2, roof, deep + 0.12), P(w / 2, roof + A, 0), P(-w / 2, roof + A, 0), f.N(0, deep, A)); }, roof - 0.12);
  for (let i = 0; i <= n; i++) {
    const u = -L / 2 + 0.05 + (i * (L - 0.1)) / n, from = porch === 2 ? Math.min(f.ground(u, edge), g) - 0.2 : floor; f.box(u, from, edge, 0.1, roof - from, 0.1, iron);
    if (porch === 2) f.solid(u, edge, 0.12, 0.12, from, floor);
  }
  f.solid(0, edge, L, 0.1, floor, floor + 1);
  const panel = (u0, v0, u1, v1, y, h, frieze) => { const l = Math.max(1, Math.round((Math.hypot(u1 - u0, v1 - v0) / 1.2) * 4) / 4), [a, b] = frieze ? [0.63, 1] : [0, 0.49]; lace.color(iron).quad(f.P(u0, y, v0), f.P(u1, y, v1), f.P(u1, y + h, v1), f.P(u0, y + h, v0), v0 === v1 ? f.N(0, 0, 1) : f.N(u0, 0, 0), [[0, a], [l, a], [l, b], [0, b]]); };
  panel(-L / 2, edge, L / 2, edge, floor, 1, false); panel(-L / 2, edge, L / 2, edge, roof - 0.62, 0.62, true); if (porch === 2) panel(-L / 2, edge, L / 2, edge, floor - 0.86, 0.62, true);
  for (const e of [1, -1]) panel((e * L) / 2, 0, (e * L) / 2, edge, floor, 1, false);
}

/** Campbell's Stores: eleven gabled bays on the water, sandstone below and brick above. */
function campbells(site, y) {
  const f = site(-10, -1157, 27.2), bay = 89.7 / 11;
  for (let i = 0; i < 11; i++) { const t = f.side(-44.85 + (i + 0.5) * bay, 0); t.roof(0, 0, 16.8, bay, y - 0.05, 3.5, { wall: '#94705f', kind: BRICKS }); for (const e of [1, -1]) { t.gable(e * 8.3, 0, bay, y - 0.05, 3.5, { foot: false, thick: 0.25 }); t.opening(e * 8.42, 0, e, 0, y + 0.5, 1, 1.5, 'round', { bars: null }); } }
}

/** The ASN Co building: a row of brick stores under curved Dutch gables, with a square lookout tower over the quay. */
function asn(site, y) {
  const brick = '#8d6a5a', steps = [[-1092.8, 12.8, 31.6, 9.5], [-1082, 6.9, 30, 12.6], [-1070.2, 3, 28.3, 10.4], [-1060, -0.5, 26.8, 10], [-1048.8, -4.2, 25.2, 11]];
  steps.forEach(([z, x0, x1, w], i) => {
    const f = site((x0 + x1) / 2, z, 98), l = x1 - x0; f.roof(0, 0, l - 1.4, w - 0.6, y, 4.2, { wall: brick, kind: BRICKS });
    for (const e of [1, -1]) { // u runs east here
      const u = e * (l / 2 - 0.5), W = w / 2 - 0.3, half = [[W, 0], [W, 1.2], [W * 0.86, 1.3], [W * 0.72, 1.9], [W * 0.62, 2.9], [W * 0.6, 3.4], [W * 0.42, 3.5], [W * 0.38, 4.3], [W * 0.3, 5], [W * 0.16, 5.5], [0, 5.7]];
      f.put(BRICKS, (s) => { s.color(brick); for (let k = 0; k + 1 < half.length; k++) { const [a, h] = half[k], [b, j] = half[k + 1]; if (j === h) continue; for (const o of [0.25, -0.25]) s.quad(f.P(u + o, y + h, -a), f.P(u + o, y + h, a), f.P(u + o, y + j, b), f.P(u + o, y + j, -b), f.N(o, 0, 0)); } }, y - 0.4);
      f.put(PLAIN, (s) => { s.color(TRIM); for (let k = 0; k + 1 < half.length; k++) for (const m of [1, -1]) { const [a, h] = half[k], [b, j] = half[k + 1]; s.quad(f.P(u - 0.36, y + h + 0.06, m * (a + 0.05)), f.P(u + 0.36, y + h + 0.06, m * (a + 0.05)), f.P(u + 0.36, y + j + 0.06, m * (b + 0.05)), f.P(u - 0.36, y + j + 0.06, m * (b + 0.05)), f.N(0, a - b + 0.01, m * (j - h))); } }, y - 0.4);
      f.opening(u + e * 0.26, 0, e, 0, y + 0.9, 1.3, 2.4, 'round');
    }
  });
  const t = site(9, -1070, 98); t.box(0, y - 0.5, 0, 6, 9.5, 6, brick, BRICKS).solid(0, 0, 6, 6, y - 0.5, y + 9).box(0, y + 8.6, 0, 6.8, 0.5, 6.8, TRIM);
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const k of [-1.4, 1.4]) t.opening(i * 3 + j * k, j * 3 + i * k, i, j, y + 5, 1.2, 3, 'round');
  const [x, z] = t.xz(0, 0); t.put(PLAIN, (s) => turned(s, x, y + 9, z, [[4.7, 0, COPPER], [3.6, 1.6], [1.9, 5], [1.7, 5.1, TRIM], [1.7, 6.2], [0.1, 8.4, COPPER], [0.03, 10.5]], 4, 0.7854 - t.a), y + 8.8);
}

/** The Garrison Church: a buttressed sandstone nave under one steep slate roof. */
function garrison(site, y) {
  const f = site(-328, -1003.9, 82.2), hex = '#bda47c', L = 32, W = 15.6, rise = 8.4;
  f.roof(0, 0, L - 0.4, W + 0.8, y - 0.1, rise, { wall: hex }).gable(-L / 2 + 0.3, 0, W + 0.8, y - 0.1, rise, { foot: false }).gable(L / 2 - 0.3, 0, W + 0.8, y - 0.1, rise, { foot: false });
  for (const e of [1, -1]) for (let i = 0; i < 6; i++) {
    const u = -13 + i * 5.2, hit = wallAt(f, u, e * 9, e, 3), glass = wallAt(f, u + 2.6, e * 9, e, 3);
    if (hit !== null) { const g = f.ground(u, hit + e); f.box(u, g - 0.5, hit + e * 0.45, 0.9, y - g - 0.7, 1.1, hex, BLOCKS).solid(u, hit + e * 0.45, 0.9, 1.1, g - 0.5, y - 1.2); if (i === 0 || i === 5) f.pinnacle(u, hit + e * 0.2, y - 1.2, 0.55, 4.6); }
    if (glass !== null && i < 5) f.opening(u + 2.6, glass, 0, e, f.ground(u + 2.6, glass + e) + 2, 2, 4.6, 'pointed', { bars: TRIM });
  }
  for (const e of [1, -1]) { const u = e * (L / 2 - 0.15), g = f.ground(u + e, 0); f.opening(u + e * 0.06, 0, e, 0, y - 1.5, 3.6, 7.2, 'pointed', { bars: TRIM }); if (e < 0) f.opening(-L / 2 - 0.25, 0, -1, 0, g, 1.8, 3.4, 'pointed', { hex: '#4a2f1e', bars: null }); }
  f.box(L / 2 - 0.5, y + rise - 0.6, 0, 1.2, 2.6, 1.6, hex, BLOCKS); f.pinnacle(L / 2 - 0.5, 0, y + rise + 2, 0.8, 2); f.box(-L / 2 + 0.3, y + rise, 0, 0.2, 1.7, 0.25, TRIM).box(-L / 2 + 0.3, y + rise + 0.95, 0, 0.2, 0.25, 1, TRIM);
}

/** Sydney Observatory: two copper domes, and the tower whose ball drops at one o'clock. */
function observatory(site, y) {
  const f = site(-435, -873.5, 90), stone = '#c8ae80';
  for (const [x, z, r] of [[-448.2, -888.3, 2.9], [-448.3, -875, 3.2]]) {
    const g = height(x, z), c = y + 1.2; f.put(PLAIN, (s) => turned(s, x, g - 0.5, z, [[r, 0, stone], [r, c - g], [r * 1.12, c - g + 0.1, TRIM], [r * 1.12, c - g + 0.6], [r, c - g + 0.65, COPPER], [r * 0.93, c - g + 0.65 + r * 0.37], [r * 0.7, c - g + 0.65 + r * 0.72], [r * 0.38, c - g + 0.65 + r * 0.93], [0.02, c - g + 0.65 + r]], 16), g - 0.5);
  }
  const x = -435.2, z = -873.4, base = height(x, z), top = base + 17; // the map's part of the tower stops lower
  const t = site(x, z, 90); t.box(0, base - 0.5, 0, 5.9, top - base + 0.5, 6, stone, BLOCKS).solid(0, 0, 5.9, 6, base - 0.5, top);
  for (const h of [4.3, 8.4, 12.6]) t.box(0, base + h, 0, 6.15, 0.3, 6.25, TRIM); t.box(0, top - 0.3, 0, 6.9, 0.45, 7, TRIM);
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { for (const h of [9.2, 13.3]) t.opening(i * 2.95, j * 3, i, j, base + h, 1.2, 2.5, 'round'); }
  for (const e of [1, -1]) { t.box(0, top + 0.15, e * 3.1, 6.4, 0.9, 0.3, TRIM).box(e * 3.05, top + 0.15, 0, 0.3, 0.9, 6.4, TRIM).solid(0, e * 3.1, 6.4, 0.3, top, top + 1.05).solid(e * 3.05, 0, 0.3, 6.4, top, top + 1.05); }
  t.box(0, top, 0, 0.18, 6.5, 0.18, '#e9e4d8').box(0, top + 5, 0, 1.6, 0.1, 0.1, '#e9e4d8'); t.put(PLAIN, (s) => turned(s, x, top + 1.7, z, [[0.05, 0, '#2c2a28'], [0.55, 0.25], [0.8, 0.8], [0.55, 1.35], [0.05, 1.6]], 12), top + 0.1);
}

export function buildRocks(data, world, scene) {
  const lace = new Shape(2);
  sites(world, scene, (raise) => {
    raise('Campbells Stores', campbells); raise('ASN CO Building', asn); raise('Garrison Church', garrison); raise('Sydney Observatory', observatory);
    const blocks = new Map(); for (const h of world.terraces ?? []) { const id = Math.floor(h.v[0] / 1500) + ',' + Math.floor(h.v[1] / 1500); blocks.set(id, [...(blocks.get(id) ?? []), h]); } // one mesh for each 150 m square
    for (const list of blocks.values()) raise(null, (site) => list.forEach((h) => house(site, lace, world, h)));
  });
  if (lace.empty) return;
  const o = mesh(lace, lit(new THREE.MeshLambertMaterial({ map: laceTexture(), vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide }), 'lace'), scene, { cast: true });
  o.geometry.setAttribute('uv', o.geometry.getAttribute('info')); o.geometry.deleteAttribute('info');
}
