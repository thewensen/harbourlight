// Martin Place, Pitt Street Mall and Circular Quay: the pieces plain building outlines can't describe.
// Positions come from OpenStreetMap; materials and sizes from heritage listings and City of Sydney design documents.
// Public artworks are left out on purpose, and every sign is generic.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { mesh, scatter } from './city.js';
import { height, drape } from './ground.js';
import { frame, turned, stage, clock, pitched, prism } from './heritage.js';

const STEEL = '#e4e7e6', TEAL = '#2f6f78', BRONZE = '#5d4a33';

/** A building front from a to b, seen from outside: P(along, out, y). */
function front([ax, az], [bx, bz], out) {
  const d = Math.hypot(bx - ax, bz - az), t = [(bx - ax) / d, (bz - az) / d], n = t[1] * out[0] - t[0] * out[1] > 0 ? [t[1], -t[0]] : [-t[1], t[0]];
  return { d, n: [n[0], 0, n[1]], turn: Math.atan2(n[0], n[1]), P: (u, o, y) => [ax + t[0] * u + n[0] * o, y, az + t[1] * u + n[1] * o] };
}

/** A row of classical columns standing on a ledge, with a beam across the top. */
function colonnade(s, f, from, to, n, y0, y1, r, stone, trim) {
  const mid = f.P((from + to) / 2, r * 0.9, 0), wide = to - from + r * 4;
  s.color(trim).box(mid[0], y0 - 0.9, mid[2], wide, 0.9, r * 3.2, f.turn).box(mid[0], y1, mid[2], wide, 1.5, r * 3, f.turn).box(mid[0], y1 + 1.5, mid[2], wide + 0.8, 0.5, r * 4, f.turn);
  for (let i = 0; i < n; i++) {
    const [x, , z] = f.P(from + ((to - from) * i) / (n - 1), r * 0.9, 0);
    turned(s, x, y0, z, [[r * 1.25, 0, trim], [r * 1.25, 0.4], [r, 0.6, stone], [r * 0.86, y1 - y0 - 1], [r * 1.2, y1 - y0 - 0.7, trim], [r * 1.2, y1 - y0]], 10);
  }
}

function sign(lines, w, h, ground, ink) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = Math.round((512 * h) / w) * lines.length;
  const k = c.height / lines.length; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.fillStyle = ground; g.fillRect(0, i * k, 512, k); g.fillStyle = ink; g.font = `700 ${k * 0.62}px system-ui, sans-serif`; g.fillText(l, 256, (i + 0.53) * k, 490); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function boards(list, map, rows, scene) { // [centre, right direction, facing direction, width, height, row]
  const p = [], n = [], uv = [];
  for (const [c, r, f, w, h, row] of list) for (const k of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.push(c[0] + (r[0] * k[0] * w) / 2, c[1] + (k[1] * h) / 2, c[2] + (r[2] * k[0] * w) / 2); n.push(...f); uv.push((k[0] + 1) / 2, 1 - (row + (1 - k[1]) / 2) / rows); }
  const g = new THREE.BufferGeometry(); for (const [k, v, m] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, m));
  scene.add(new THREE.Mesh(g, lit(new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.35, side: THREE.DoubleSide }))));
}

// ---------- Martin Place ----------

function martinPlace(data, world, scene, mats) {
  const s = new Shape(), glass = new Shape(), axis = [0.994, 0.1092], turn = Math.atan2(...axis);
  const at = (x, side = 0) => { const z = 5.5 + (x + 125) * 0.1099; return [x - axis[1] * side, z + axis[0] * side]; }; // on the centre line, side metres to the south
  const solid = (x, side, l, w, y0, y1) => { const [cx, cz] = at(x, side); prism(world, frame([cx * 10, cz * 10, l * 10, w * 10, (turn * 180) / Math.PI]), 0, 0, l, w, y0, y1); };

  { // war memorial: a plain granite altar on two steps, with flagpoles
    const [x, z] = at(-125), y = height(x, z);
    s.color('#a7a29c').box(x, y - 0.6, z, 5.2, 0.75, 10, turn).box(x, y + 0.15, z, 4.2, 0.16, 8.6, turn).color('#b4afa8').box(x, y + 0.31, z, 2.7, 1.5, 5.6, turn, 0.97).box(x, y + 1.81, z, 3, 0.28, 6, turn);
    for (const e of [-1, 1]) { const [px, pz] = at(-125 + e * 6.6); s.color('#a7a29c').box(px, y - 0.6, pz, 1.1, 1.35, 1.1, turn); turned(s, px, y + 0.7, pz, [[0.09, 0, '#dcdcd8'], [0.05, 11], [0.1, 11.02, '#c9a24a'], [0.02, 11.25]], 6); }
    solid(-125, 0, 6, 3, y - 1, y + 2.1); solid(-125, 0, 10, 5.2, y - 1, y + 0.15);
    for (const e of [-1, 1]) { const [px, pz] = at(-125 + e * 6.6); world.addPost(px, pz, 0.55, 1); }
  }
  { // fountain at the Pitt Street end: two pools with a wall of falling water
    const [x, z] = at(-56), y = height(x, z);
    for (const [dx, h, w] of [[-3.2, 0.5, 15], [1.2, 1.5, 12]]) {
      const [px, pz] = at(-56 + dx); s.color('#6f6a68').box(px, y - 1, pz, w, h + 1, 4.4, turn); solid(-56 + dx, 0, 4.4, w, y - 1, y + h);
      glass.color('#8fc3cf').box(px, y + h - 0.02, pz, w - 0.7, 0.06, 3.7, turn);
    }
    const [fx, fz] = at(-57.05); glass.color('#d3ebef').box(fx, y + 0.5, fz, 11, 1.02, 0.08, turn);
  }
  for (let i = 0; i < 4; i++) { // stepped granite seats looking back to the fountain
    const X = -44 + i * 1.7, [x, z] = at(X), y = height(x, z); s.color(i % 2 ? '#a19c96' : '#938e89').box(x, y - 0.8, z, 15, 1.2 + i * 0.38, 1.7, turn); solid(X, 0, 1.7, 15, y - 1, y + 0.4 + i * 0.38);
    s.color('#8a6644').box(x, y + 0.4 + i * 0.38, z, 9, 0.06, 0.7, turn);
  }
  for (const [X, side] of [[78, 7], [92, -7], [140, 11]]) { // glazed ways down to the station
    const [x, z] = at(X, side), y = height(x, z), f = frame([x * 10, z * 10, 90, 38, (turn * 180) / Math.PI]), P = (u, v, h) => { const [a, b] = f.xz(u, v); return [a, y + h, b]; };
    s.color('#17191c').quad(P(-4.4, -1.8, 0.06), P(4.4, -1.8, 0.06), P(4.4, 1.8, 0.06), P(-4.4, 1.8, 0.06), [0, 1, 0]);
    for (let i = 0; i < 12; i++) s.color(i % 2 ? '#33363a' : '#55585c').quad(P(-4.2 + i * 0.35, -1.7, 0.08), P(-3.9 + i * 0.35, -1.7, 0.08), P(-3.9 + i * 0.35, 1.7, 0.08), P(-4.2 + i * 0.35, 1.7, 0.08), [0, 1, 0]);
    for (const v of [-1.85, 1.85]) glass.color('#a9c4c9').quad(P(-4.5, v, -0.3), P(4.5, v, -0.3), P(4.5, v, 2.9), P(-4.5, v, 2.9));
    glass.quad(P(4.5, -1.85, -0.3), P(4.5, 1.85, -0.3), P(4.5, 1.85, 2.9), P(4.5, -1.85, 2.9));
    s.color('#3f4448').box(x, y + 2.9, z, 4.4, 0.16, 10, turn); for (const u of [-4.5, 0, 4.5]) for (const v of [-1.85, 1.85]) { const q = P(u, v, 0); s.box(q[0], y - 0.3, q[2], 0.1, 3.2, 0.1, turn); }
    solid(X, side, 9.2, 3.9, y - 1, y + 3);
  }
  // giant columns, attics and corner towers of the banks
  const bank = front([-71, 25], [-8, 32], [0, -1]), b0 = Math.max(height(-71, 25), height(-8, 32)), stone = '#cdb28f', pale = '#dcc7a6';
  const first = s.p.length; colonnade(s, bank, 10, 53, 10, b0 + 10.5, b0 + 36, 0.95, pale, '#d6bd98');
  const savings = front([62, 7], [106, 12], [0, 1]), v0 = Math.max(height(62, 7), height(106, 12)), pink = '#cfb0a3';
  colonnade(s, savings, 8.5, 35.5, 8, v0 + 11, v0 + 36, 0.95, pink, '#d8bbad'); const fronts = s.p.slice(first);
  { const m = savings.P(savings.d / 2, 0.35, 0); s.color('#6e4540').box(m[0], v0 - 1.5, m[2], savings.d - 4, 11, 0.5, savings.turn); s.color('#241d1a'); for (const u of [-9, -3, 3, 9]) { const q = savings.P(savings.d / 2 + u, 0.62, 0); s.box(q[0], v0, q[2], 3, 8, 0.06, savings.turn); } }
  const roof = (name) => world.roofs[name] ?? 0, yS = roof('50 Martin Place');
  let from = s.p.length;
  if (yS) for (let i = 0; i < 6; i++) for (let j = 0; j < 24; j++) { // glass dome, a flattened oval
    const Q = (a, b) => { const t = (a / 6) * 1.5708, p = (b / 24) * 6.2832; return [87 + Math.cos(t) * Math.cos(p) * 10, yS + 0.3 + Math.sin(t) * 6.5, -21 + Math.cos(t) * Math.sin(p) * 15]; }, q = [Q(i, j), Q(i, j + 1), Q(i + 1, j + 1), Q(i + 1, j)], m = [q[0][0] - 87, 4, q[0][2] + 21], l = Math.hypot(...m);
    s.color((i + j) % 2 ? '#87a5b0' : '#7593a0').quad(...q, m.map((v) => v / l));
  }
  if (yS) world.addRelief(s.p.slice(from), { base: yS, above: yS });
  const yM = roof('MLC Building');
  if (yM) { // stepped corner tower
    from = s.p.length;
    const [x, z] = [37.5, 0.2], a = 0.11; s.color('#c9a877').box(x, yM - 1, z, 9.5, 9, 9.5, a).box(x, yM + 8, z, 8, 6, 8, a).color('#d9bd90').box(x, yM + 14, z, 8.6, 0.7, 8.6, a).box(x, yM + 14.7, z, 5, 2.4, 5, a, 0.8);
    for (let q = 0; q < 4; q++) for (const u of [-2.4, 0, 2.4]) { const t = a + (q * Math.PI) / 2; s.color('#4a4034').box(x + u * Math.cos(t) + 4.76 * Math.sin(t), yM + 1, z - u * Math.sin(t) + 4.76 * Math.cos(t), 1.1, 6, 0.06, t); }
    world.addRelief(s.p.slice(from), { base: yM - 1, above: yM });
  }
  world.addRelief(fronts);
  mesh(s, mats.solid, scene, { cast: true }); mesh(glass, mats.glass, scene, { order: 5 });

  // outdoor tables under umbrellas
  const set = new Shape(), spots = [];
  turned(set, 0, 0, 0, [[0.3, 0, '#3a3d40'], [0.3, 0.05], [0.03, 0.06], [0.03, 2.35, '#6b5138'], [1.45, 2.3, '#efe9dc'], [0.05, 2.85]], 8);
  turned(set, 0, 0.7, 0, [[0.42, 0, '#8a6644'], [0.42, 0.04], [0, 0.041]], 10);
  for (let k = 0; k < 3; k++) { const a = k * 2.09 + 0.4; set.color('#2f3336').box(Math.sin(a) * 0.85, 0, Math.cos(a) * 0.85, 0.42, 0.45, 0.42, a).box(Math.sin(a) * 1.04, 0.45, Math.cos(a) * 1.04, 0.42, 0.42, 0.05, a); }
  for (const [from, to, side] of [[-160, -100, -9.5], [-20, 38, -9.5], [66, 104, -10], [212, 252, 10]]) for (let X = from; X <= to; X += 5.4) for (const o of [0, 1.9 * Math.sign(-side)]) { const [x, z] = at(X + (o ? 1.8 : 0), side + o * 1.6); if (world.kind(x, z) === 'path' && !world.isSolid(x, z)) { spots.push({ x, z, turn: X }); world.addPost(x, z, 0.45, 0.8); } }
  scatter(scene, set.geometry(), mats.solid, spots, { reach: 260 });
}

// ---------- Pitt Street Mall ----------

function mall(data, world, scene, mats) {
  const s = new Shape(), glow = new Shape(), at = (z, side) => [-82.97 - 0.0454 * z + side, z + 0.0454 * side], turn = -0.0454;
  for (let z = 168; z < 352; z += 12.5) { // light ribbon hung from bowstring cables tied to both sides
    const g = height(...at(z, 0)), P = (u, y) => { const [x, w] = at(z, u); return [x, g + y, w]; }, n = 8;
    for (let i = 0; i < n; i++) { const a = -10 + (i * 20) / n, b = a + 20 / n, sag = (u, k) => 9.4 + k * (1 - (u / 10) ** 2); for (const k of [-0.9, 0.55]) { const p = P(a, sag(a, k)), q = P(b, sag(b, k)); s.color('#8f9498').quad([p[0], p[1] - 0.025, p[2]], [q[0], q[1] - 0.025, q[2]], [q[0], q[1] + 0.025, q[2]], [p[0], p[1] + 0.025, p[2]], [0, 0, 1]); } if (i) { const p = P(a, sag(a, -0.9)); s.box(p[0], p[1], p[2], 0.04, sag(a, 0.55) - sag(a, -0.9), 0.04, 0); } }
  }
  for (let z = 166, i = 0; z < 352; z += 2.6, i++) { const [x, w] = at(z, i % 2 ? 0.45 : -0.45), y = height(x, w) + 8.35; s.color('#9aa0a3').box(x, y + 0.1, w, 0.16, 0.07, 2.1, turn); glow.color('#fff0d6', 2.2).box(x, y, w, 0.11, 0.1, 2, turn); }
  mesh(s, mats.solid, scene); mesh(glow, lit(new THREE.MeshBasicMaterial({ vertexColors: true })), scene, { receive: false });
  const bench = new Shape(); // cast bronze seat on a black granite plinth, with timber slats
  bench.color('#26272a').box(0, 0, 0, 0.5, 0.3, 2.2).color(BRONZE).box(0, 0.3, 0, 0.66, 0.1, 2.7); bench.color('#9a7048'); for (const x of [-0.22, 0, 0.22]) bench.box(x, 0.4, 0, 0.17, 0.05, 2.5);
  const spots = []; for (let z = 178; z < 348; z += 11.5) for (const side of [-3.6, 3.6]) { const [x, w] = at(z + side, side); if (data.trees.every(([a, b]) => Math.hypot(a / 10 - x, b / 10 - w) > 1.6)) { spots.push({ x, z: w, turn: turn }); prism(world, frame([x * 10, w * 10, 26, 6, 177.4]), 0, 0, 2.6, 0.6, height(x, w) - 1, height(x, w) + 0.45); } }
  scatter(scene, bench.geometry(), mats.solid, spots, { reach: 220 });
}

// ---------- Circular Quay ----------

function quay(data, world, scene, mats) {
  const s = new Shape(), glass = new Shape(), glow = new Shape(), numbers = [], names = ['Wharf 2', 'Wharf 3', 'Wharf 4', 'Wharf 5', 'Wharf 6'];
  for (const box of data.wharves) {
    const f = frame(box), afloat = f.cz < -750, eave = afloat ? 3.9 : 5, y = height(f.cx, f.cz), L = f.l / 2, W = f.w / 2, rise = f.w * 0.09, P = (u, v, h) => { const [x, z] = f.xz(u, v); return [x, y + h, z]; }, o = f.xz(0, 0), dir = (u, v) => { const q = f.xz(u, v); return [q[0] - o[0], q[1] - o[1]]; };
    const slope = (v0, v1, h0, h1, hex) => { const d = dir(0, Math.sign(v0 + v1)), k = [d[0] * 0.18, 1, d[1] * 0.18]; s.color(hex).quad(P(-L, v0, h0), P(L, v0, h0), P(L, v1, h1), P(-L, v1, h1), k); s.color('#cfd3d1').quad(P(-L, v0, h0 - 0.22), P(L, v0, h0 - 0.22), P(L, v1, h1 - 0.22), P(-L, v1, h1 - 0.22), [0, -1, 0]); };
    const from = s.p.length;
    for (const e of [-1, 1]) { // shallow gable with a raised, glazed lantern along the ridge
      slope(e * W, e * W * 0.22, eave, eave + rise, '#b7bfbf'); slope(e * W * 0.3, 0, eave + rise + 0.85, eave + rise + 1.15, '#c6cdcc');
      glass.color('#b8d3d8').quad(P(-L, e * W * 0.22, eave + rise), P(L, e * W * 0.22, eave + rise), P(L, e * W * 0.22, eave + rise + 0.85), P(-L, e * W * 0.22, eave + rise + 0.85));
      const d = dir(0, e); s.color(TEAL).quad(P(-L, e * W, eave - 0.45), P(L, e * W, eave - 0.45), P(L, e * W, eave + 0.05), P(-L, e * W, eave + 0.05), [d[0], 0, d[1]]);
      const g = dir(e, 0); s.color(TEAL).quad(P(e * L, -W, eave - 0.45), P(e * L, W, eave - 0.45), P(e * L, W, eave + 0.05), P(e * L, -W, eave + 0.05), [g[0], 0, g[1]]);
      s.color('#dfe3e1').tri(P(e * L, -W, eave), P(e * L, W, eave), P(e * L, 0, eave + rise + 1.1), [g[0], 0, g[1]]);
      glow.color('#ffeccd', 1.8).quad(P(-L + 1, e * W * 0.55, eave + rise * 0.4 - 0.2), P(L - 1, e * W * 0.55, eave + rise * 0.4 - 0.2), P(L - 1, e * W * 0.55 + 0.12, eave + rise * 0.4 - 0.2), P(-L + 1, e * W * 0.55 + 0.12, eave + rise * 0.4 - 0.2), [0, -1, 0]);
    }
    world.addRelief(s.p.slice(from), { cell: 1 });
    const n = Math.max(3, Math.round(f.l / 7.5));
    for (let i = 0; i < n; i++) for (const v of [-1, 1]) { const u = (i / (n - 1) - 0.5) * (f.l - 1.6), [x, z] = f.xz(u, v * (W - 0.7)); turned(s, x, y - 0.3, z, [[0.2, 0, '#8b9194'], [0.2, 0.7], [0.13, 0.7, STEEL], [0.13, eave - 0.1]], 8); world.addPost(x, z, 0.16, eave); }
    const land = f.xz(1, 0)[1] > f.xz(-1, 0)[1] ? 1 : -1, face = dir(land, 0);
    if (afloat) { for (const v of [-1, 1]) glass.color('#a9c4c9').quad(P(-L + 1, v * (W - 0.35), 0.1), P(L - 1, v * (W - 0.35), 0.1), P(L - 1, v * (W - 0.35), 1.3), P(-L + 1, v * (W - 0.35), 1.3)); continue; }
    const row = f.cx > 240 ? 0 : f.cx > 180 ? 1 : f.cx > 135 ? 2 : f.cx > 90 ? 3 : 4;
    if (f.l > 30) {
      numbers.push([P(land * (L + 0.04), 0, eave + 0.52), [-face[1] * -1, 0, face[0] * -1], [face[0], 0, face[1]], 4.4, 0.86, row]);
      for (let v = -W + 1.6; v < W - 1; v += 1.15) { const [x, z] = f.xz(land * (L - 5), v); s.color('#3b4a52').box(x, y, z, 0.22, 1.02, 1.3, f.a).color('#57c08a').box(x, y + 1.02, z, 0.14, 0.03, 0.3, f.a); }
    }
  }
  boards(numbers, sign(names, 4.4, 0.86, '#123b45', '#ffffff'), names.length, scene);

  // railway viaduct under the expressway: plate girders on round columns
  for (const line of data.viaduct) {
    let since = 13;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = line.slice(i, i + 4).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az), t = [(bx - ax) / d, (bz - az) / d], n = [-t[1], t[0]], Y = 7;
      if (d < 0.2) continue;
      const W = 2.7, P = (e, o, y) => [(e ? bx : ax) + n[0] * o, y, (e ? bz : az) + n[1] * o];
      world.addDeck(ax, Y, az, bx, Y, bz, W * 2);
      s.color('#5b5a57').quad(P(0, -W, Y), P(1, -W, Y), P(1, W, Y), P(0, W, Y), [0, 1, 0]).color('#7f7b74').quad(P(0, -W, Y - 0.9), P(1, -W, Y - 0.9), P(1, W, Y - 0.9), P(0, W, Y - 0.9), [0, -1, 0]);
      for (const o of [-W, W]) for (const k of [1, -1]) s.color('#6d7f7b').quad(P(0, o + k * 0.12, Y - 1.3), P(1, o + k * 0.12, Y - 1.3), P(1, o + k * 0.12, Y + 0.9), P(0, o + k * 0.12, Y + 0.9), [n[0] * k, 0, n[1] * k]).color('#5f706c').quad(P(0, o - 0.25, Y + 0.9), P(1, o - 0.25, Y + 0.9), P(1, o + 0.25, Y + 0.9), P(0, o + 0.25, Y + 0.9), [0, 1, 0]);
      for (const o of [-0.72, 0.72]) s.color('#a9a39b').quad(P(0, o - 0.05, Y + 0.08), P(1, o - 0.05, Y + 0.08), P(1, o + 0.05, Y + 0.08), P(0, o + 0.05, Y + 0.08), [0, 1, 0]);
      for (const o of [-W, W]) world.addPrism([[P(0, o - 0.25, 0), P(1, o - 0.25, 0), P(1, o + 0.25, 0), P(0, o + 0.25, 0)].flatMap((q) => [q[0], q[2]])], Y - 1.3, Y + 0.9);
      since += d;
      if (since > 26) { since = 0; const g = height(ax, az); if (Y - g > 3.4 && world.kind(ax, az) === 'path' && !world.isSolid(ax, az)) { turned(s, ax, g - 0.5, az, [[0.85, 0, '#a39d92'], [0.85, Y - g - 1.4], [1.25, Y - g - 1], [1.25, Y - g - 0.7]], 14); world.addPost(ax, az, 0.85, Y - g - 1); } }
    }
  }

  // promenade railing: iron posts and steel rails along the sea wall
  const rail = new Shape(), posts = [];
  for (const line of data.seawall) {
    let next = 0, run = 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = line.slice(i, i + 4).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az), n = [-(bz - az) / d, 0, (bx - ax) / d];
      if (d < 0.05) continue;
      for (const y of [0.42, 0.78, 1.1]) for (const k of [1, -1]) { const w = y > 1 ? 0.04 : 0.022; rail.color('#2f3b3a').quad([ax + n[0] * w * k, y - w, az + n[2] * w * k], [bx + n[0] * w * k, y - w, bz + n[2] * w * k], [bx + n[0] * w * k, y + w, bz + n[2] * w * k], [ax + n[0] * w * k, y + w, az + n[2] * w * k], [n[0] * k, 0.3, n[2] * k]); }
      for (; next < run + d; next += 2.4) posts.push({ x: ax + ((bx - ax) * (next - run)) / d, z: az + ((bz - az) * (next - run)) / d });
      run += d;
      const g = height((ax + bx) / 2, (az + bz) / 2), q = [n[0] * 0.12, n[2] * 0.12];
      world.addPrism([[ax - q[0], az - q[1], bx - q[0], bz - q[1], bx + q[0], bz + q[1], ax + q[0], az + q[1]]], g - 1, g + 1.1);
    }
  }
  const post = new Shape(); turned(post, 0, 0, 0, [[0.1, 0, '#2a3534'], [0.1, 0.12], [0.05, 0.2], [0.05, 1.05], [0.085, 1.12], [0.05, 1.2], [0, 1.25]], 6);
  mesh(drape(rail, { tol: 0.05 }), mats.solid, scene); scatter(scene, post.geometry(), mats.solid, posts, { reach: 220, cast: false });

  { // Customs House: columned centre, clock and tiled roof
    const y = world.roofs['Customs House'], f = front([132, -606], [159, -604], [0, -1]), g = height(146, -606);
    if (y) {
      const from = s.p.length;
      colonnade(s, f, 4, f.d - 4, 6, g + 6.2, g + 12.6, 0.42, '#d8bf94', '#dcc49b'); colonnade(s, f, 4, f.d - 4, 6, g + 15.2, g + 20, 0.36, '#d8bf94', '#dcc49b');
      const b = frame([1438, -5862, 420, 330, 87]); s.color('#9a5b45'); pitched(s, b, 0, 0, 42, 33, y + 0.6, 4.6, 12);
      const m = f.P(f.d / 2, -0.8, 0); stage(s, m[0], y - 0.6, m[2], 5.4, 5.2, f.turn, { hex: '#cdb084' }); clock(s, m[0], y + 2, m[2], 5.4, 1.35, f.turn);
      s.color('#d3b98d').box(144, y - 0.2, -607.5, 46, 0.9, 1.2, f.turn); world.addRelief(s.p.slice(from), { base: y - 0.6, above: y - 0.1 });
    }
  }
  { // the sandstone Museum of Contemporary Art, its clock tower, and the newer wing of stacked boxes
    const f = front([-20.5, -801], [-16.8, -844], [1, 0]), g = height(-14, -822), hex = '#c9a474', from = s.p.length;
    for (let i = 0; i <= 17; i++) { const [x, , z] = f.P((i / 17) * f.d, 0.3, 0); s.color(hex).box(x, g - 1, z, 0.9, 22.5, 1, f.turn); }
    const m = f.P(f.d / 2, 0.8, 0); s.color('#c09a6a').box(m[0], g - 1, m[2], 8.6, 32, 3.4, f.turn); stage(s, m[0] - 2.4, g + 31, m[2], 7.4, 4.5, f.turn, { hex }); clock(s, m[0] - 2.4, g + 33.2, m[2], 7.4, 1.6, f.turn); s.color(hex).box(m[0] - 2.4, g + 35.6, m[2], 4.6, 3.4, 4.6, f.turn, 0.9);
    s.color('#2b2520').box(m[0], g, m[2], 4.4, 5.6, 3.5, f.turn); turned(s, m[0] - 2.4, g + 39, m[2], [[0.06, 0, '#d8d8d4'], [0.04, 7]], 5);
    s.color('#94635c').box(...[-18, g - 1, -822.5], 1.6, 2.4, 43, 0.086); world.addRelief(s.p.slice(from), { base: g - 1 });
    for (const [x, z, w, d, y0, y1, c] of [[-20, -871, 38, 15, 0, 6.5, '#2a2a2c'], [-6, -884, 17, 16, 0, 12, '#e9e6df'], [-27, -870, 26, 14, 6.5, 14, '#e9e6df'], [-14, -876, 18, 17, 12, 18.5, '#33302e'], [-30, -872, 20, 14, 14, 21, '#5b463a'], [-12, -870, 15, 11, 18.5, 23.5, '#e9e6df']]) {
      const y = g + y0; s.color(c).box(x, y0 ? y : y - 2, z, w, y1 - y0 + (y0 ? 0 : 2), d, 0.086); const a = 0.086, S = Math.sin(a), C = Math.cos(a);
      world.addPrism([[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([i, j]) => { const u = (i * w) / 2, v = (j * d) / 2; return [x + u * C + v * S, z - u * S + v * C]; })], y0 ? y : y - 2, g + y1);
      s.color('#54646b').box(x + (w / 2) * C + 0.02, y + (y1 - y0) * 0.2, z - (w / 2) * S - d * 0.12, 0.08, (y1 - y0) * 0.42, d * 0.45, a);
    }
  }
  mesh(s, mats.solid, scene, { cast: true }); mesh(glass, mats.glass, scene, { order: 5 }); mesh(glow, lit(new THREE.MeshBasicMaterial({ vertexColors: true })), scene, { receive: false });
}

export function buildPlaces(data, world, scene) {
  const mats = { solid: lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), glass: lit(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }), 'plain') };
  martinPlace(data, world, scene, mats); mall(data, world, scene, mats); quay(data, world, scene, mats);
}
