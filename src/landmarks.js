// Hand-modelled landmarks that plain building outlines can't describe.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { ringArea } from './world.js';
import { height } from './ground.js';
import { turned } from './heritage.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** One sail: two curved triangles cut from a sphere, meeting along a ridge. */
function sail(shape, at, { s, side, h, len, half, face }) {
  const A = V(0, 1.5, s - face * len * 0.5), B = V(0, h, s + face * len * 0.5), F = V(half, 0, s + face * len * 0.08);
  const R = h * 1.25, ab = B.clone().sub(A), af = F.clone().sub(A), n = ab.clone().cross(af);
  const mid = n.clone().cross(ab).multiplyScalar(af.lengthSq()).add(af.clone().cross(n).multiplyScalar(ab.lengthSq())).divideScalar(2 * n.lengthSq());
  const lift = Math.sqrt(Math.max(0, R * R - mid.lengthSq())), unit = n.normalize();
  const c1 = A.clone().add(mid).addScaledVector(unit, lift), c2 = A.clone().add(mid).addScaledVector(unit, -lift), C = c1.y < c2.y ? c1 : c2;
  const C0 = V(0, C.y, C.z), r0 = A.distanceTo(C0), radius = A.distanceTo(C), N = 12;
  const ridge = (t) => C0.clone().addScaledVector(A.clone().lerp(B, t).sub(C0).normalize(), r0);
  for (const mirror of [1, -1]) {
    const P = (t, k) => { const p = C.clone().addScaledVector(F.clone().lerp(ridge(t), k).sub(C).normalize(), radius); return at(p.x * mirror + side, p.y, p.z); };
    const ctr = at(C.x * mirror + side, C.y, C.z);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const q = [P(i / N, j / N), P((i + 1) / N, j / N), P((i + 1) / N, (j + 1) / N), P(i / N, (j + 1) / N)];
      const nn = [0, 1, 2].map((k) => (q[0][k] + q[2][k]) / 2 - ctr[k]), l = Math.hypot(...nn);
      shape.color(i % 2 ? '#fbf6ea' : '#efe8d8').quad(...q, nn.map((v) => v / l));
    }
  }
  // bronze glass set back inside the open mouth
  const rim = (k, mirror) => { const p = C.clone().addScaledVector(F.clone().lerp(ridge(1), k).sub(C).normalize(), radius); return at(p.x * mirror * 0.93 + side, p.y * 0.95, p.z - face * len * 0.16); };
  for (let j = 0; j < N; j++) shape.color(j % 2 ? '#4a3d33' : '#6d5a45').quad(rim(j / N, 1), rim((j + 1) / N, 1), rim((j + 1) / N, -1), rim(j / N, -1));
}

function operaHouse(data, world, scene) {
  const base = new Shape().color('#b89a80'), sails = new Shape(), top = 7;
  for (const ring of data.marks.opera) {
    const r = [ring.map((v) => v / 10)];
    if (Math.abs(ringArea(r[0])) < 400) continue;
    base.walls(r, 0, top, ringArea).flat(r, top);
    world.addPrism(r, 0, top);
  }
  const cx = 541, cz = -1150;
  // z runs north along each hall; the halls splay slightly apart
  const hall = (x0, lean) => (x, y, z) => { const c = Math.cos(lean), s = Math.sin(lean); return [cx + x0 + x * c + z * s, top + y, cz + x * s - z * c]; };
  for (const [x0, lean, k] of [[-24, 0.07, 1], [25, 0.2, 0.86]]) {
    const at = hall(x0, lean);
    for (const q of [
      { s: -44, h: 33, len: 34, half: 15, face: -1 }, { s: -10, h: 54, len: 44, half: 20, face: 1 },
      { s: 20, h: 40, len: 38, half: 17, face: 1 }, { s: 46, h: 27, len: 30, half: 13, face: 1 },
    ]) sail(sails, at, { ...q, side: 0, h: q.h * k, len: q.len * k, half: q.half * k, s: q.s * k });
  }
  const at = hall(-46, 0.07);
  sail(sails, at, { s: -56, side: 0, h: 16, len: 18, half: 8, face: -1 }); sail(sails, at, { s: -42, side: 0, h: 18, len: 20, half: 8, face: 1 });
  world.addRelief(sails.p, { base: top, cell: 0.75 });
  // the monumental steps on the south side
  for (let i = 0; i < 17; i++) {
    const h = top - 0.4 * (i + 1), z = cz + 62 + i * 1.6, x = cx - 8;
    base.color(i % 2 ? '#c4a88e' : '#b39579').box(x, 0, z, 84, h, 1.6);
    world.addPrism([[x - 42, z - 0.8, x + 42, z - 0.8, x + 42, z + 0.8, x - 42, z + 0.8]], 0, h);
  }
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  for (const s of [base, sails]) { const o = new THREE.Mesh(s.geometry(), mat); o.castShadow = o.receiveShadow = true; scene.add(o); }
}

export const BRIDGE = { x: -12, z: -1437, dx: 0.47, dz: -0.8827, length: 503, deck: 52 };

function harbourBridge(world, scene) {
  const { x, z, dx, dz, length: L, deck } = BRIDGE, turn = Math.atan2(dx, dz);
  const at = (s, side, y) => [x + dx * s - dz * side, y, z + dz * s + dx * side];
  const s = new Shape(), steel = '#59636a';
  const chords = [[], []], bar = (a, b, w) => { // square steel member between two points
    const A = V(...a), B = V(...b), d = B.clone().sub(A).normalize(), u = d.clone().cross(Math.abs(d.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), v = u.clone().cross(d);
    const c = (P, i, j) => P.clone().addScaledVector(u, i * w).addScaledVector(v, j * w).toArray();
    for (const [i, j, k, l, n] of [[-1, -1, 1, -1, v.clone().negate()], [1, -1, 1, 1, u], [1, 1, -1, 1, v], [-1, 1, -1, -1, u.clone().negate()]])
      s.quad(c(A, i, j), c(A, k, l), c(B, k, l), c(B, i, j), n.toArray());
  };
  s.color(steel);
  const N = 28, low = (t) => 12 + 104 * 4 * t * (1 - t), high = (t) => 69 + 65 * Math.pow(4 * t * (1 - t), 0.9);
  for (let i = 0; i <= N; i++) {
    const t = i / N, t2 = (i + 1) / N, d = t * L, d2 = t2 * L;
    for (const side of [-15, 15]) {
      bar(at(d, side, low(t)), at(d, side, high(t)), 0.5);
      if (Math.abs(low(t) - deck) > 3) bar(at(d, side, low(t)), at(d, side, deck), 0.35);
      { const q = at(d, side, 0); world.addPrism([[q[0] - 0.5, q[2] - 0.5, q[0] + 0.5, q[2] - 0.5, q[0] + 0.5, q[2] + 0.5, q[0] - 0.5, q[2] + 0.5]], low(t), high(t)); }
      if (i === N) continue;
      const from = s.p.length;
      bar(at(d, side, low(t)), at(d2, side, low(t2)), 0.95); const mark = s.p.length; bar(at(d, side, high(t)), at(d2, side, high(t2)), 0.8); chords[0].push(...s.p.slice(from, mark)); chords[1].push(...s.p.slice(mark));
      if (i < N / 2) bar(at(d, side, high(t)), at(d2, side, low(t2)), 0.4); else bar(at(d, side, low(t)), at(d2, side, high(t2)), 0.4);
    }
    bar(at(d, -15, high(t)), at(d, 15, high(t)), 0.4);
    if (low(t) > deck + 9 || low(t) < deck - 4) bar(at(d, -15, low(t)), at(d, 15, low(t)), 0.4);
    if (i < N) bar(at(d, i % 2 ? 15 : -15, high(t)), at(d2, i % 2 ? -15 : 15, high(t2)), 0.3);
  }
  for (const c of chords) world.addRelief(c);
  const mid = (a, b) => { const p = at((a + b) / 2, 0, 0); return [p[0], p[2]]; };
  const span = (a, b, w, y, h, hex) => { const [mx, mz] = mid(a, b); s.color(hex).box(mx, y, mz, w, h, b - a, turn); };
  span(-20, L + 380, 46, deck - 3, 2.6, steel); span(-20, L + 380, 44, deck - 0.4, 0.45, '#4d4e53');
  for (const o of [-22.6, 22.6]) { const p = at((L + 360) / 2, o, 0); s.color(steel).box(p[0], deck, p[2], 0.25, 1.5, L + 400, turn); }
  for (let k = -6; k < L; k += 18) for (const o of [-7, 0, 7]) { const p = at(k, o, 0); s.color('#d9d6cc').box(p[0], deck + 0.06, p[2], 0.2, 0.02, 6, turn); }
  for (let k = L + 60; k < L + 380; k += 55) { const [px, pz] = mid(k, k); s.color('#a99a82').box(px, 0, pz, 40, deck - 3, 5, turn); }
  for (const d of [-9, L + 9]) for (const side of [-28, 28]) { // granite pylons
    const p = at(d, side, 0);
    s.color('#b3a48c').box(p[0], 0, p[2], 13, 50, 21, turn, 0.94).box(p[0], 50, p[2], 11.4, 34, 17, turn, 0.88).color('#c2b49c').box(p[0], 84, p[2], 11.4, 2, 16.6, turn).box(p[0], 86, p[2], 8.4, 3, 12, turn, 0.8);
    const c = Math.cos(turn), q = Math.sin(turn);
    world.addPrism([[[-6.5, -10.5], [6.5, -10.5], [6.5, 10.5], [-6.5, 10.5]].flatMap(([u, v]) => [p[0] + u * c + v * q, p[2] - u * q + v * c])], 0, 86);
  }
  const a = at(-22, 0, 0), b = at(L, 0, 0);
  world.addDeck(a[0], deck, a[2], b[0], deck, b[2], 44);
  const rail = (d0, d1, o0, o1) => [at(d0, o0, 0), at(d1, o0, 0), at(d1, o1, 0), at(d0, o1, 0)].flatMap((p) => [p[0], p[2]]);
  world.addPrism([rail(-10, L, -23, -22.3)], deck - 2, deck + 6); world.addPrism([rail(-10, L, 22.3, 23)], deck - 2, deck + 6);
  world.addPrism([rail(L - 1, L, -23, 23)], deck - 2, deck + 6);
  const o = new THREE.Mesh(s.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true })));
  o.castShadow = o.receiveShadow = true;
  scene.add(o);
}

/**
 * Sydney Tower, 309 m from street to tip, from its published sizes: a shaft 6.7 m across steadied by 56 cables, and a gold turret
 * 31 m across with four storeys of windows. The deck round its shoulders, at 268 m, can be landed on.
 */
function sydneyTower(data, world, scene) {
  const [x, z] = data.marks.tower.map((v) => v / 10), g = height(x, z), s = new Shape(), gold = '#d2a24a', deep = '#a87a30', pane = '#2a2c30', N = 48;
  const circle = (r, n = 24) => [Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, z + Math.sin((i / n) * 6.2832) * r]).flat()];
  turned(s, x, g, z, [[3.35, 0, '#cfc8b8'], [3.35, 236]], N);
  for (let y = 66; y < 232; y += 4.6) turned(s, x, g + y, z, [[3.35, 0, '#a9a294'], [3.42, 0.02], [3.42, 0.3], [3.35, 0.32]], N); // the shaft's stacked barrels
  for (let q = 0; q < 8; q++) { const a = (q / 8) * 6.2832; s.color('#8f8879').box(x + Math.sin(a) * 3.38, g + 60, z + Math.cos(a) * 3.38, 0.34, 176, 0.12, a); } // slits that let the wind through
  turned(s, x, g + 152, z, [[3.4, 0, '#8f8879'], [5.4, 0.3], [5.4, 1.1], [3.4, 1.4]], N);
  // turret: a flared soffit, gold bands between raked rings of glass, then the shoulder deck
  turned(s, x, g, z, [[3.4, 232, deep], [7, 235.5], [12.4, 240.5], [12.4, 240.5, gold], [13.4, 241.6], [13.4, 242.4]], N);
  let y = 242.4; for (const [r0, r1] of [[13.5, 14.5], [14.6, 15.3], [15.3, 15.3], [15.1, 14.5]]) { // four storeys
    turned(s, x, g, z, [[r0 - 0.25, y, pane], [r1 - 0.25, y + 3.1]], N); turned(s, x, g, z, [[r1 - 0.25, y + 3.1, gold], [r1 + 0.2, y + 3.2], [r1 + 0.2, y + 4.7], [r1 - 0.2, y + 4.9]], N);
    for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, P = (r, h, o) => [x + Math.cos(a) * r - Math.sin(a) * o, g + h, z + Math.sin(a) * r + Math.cos(a) * o]; s.color(deep).quad(P(r0, y, -0.09), P(r0, y, 0.09), P(r1, y + 3.1, 0.09), P(r1, y + 3.1, -0.09), [Math.cos(a), 0, Math.sin(a)]); }
    y += 5;
  }
  turned(s, x, g, z, [[14.6, 262.2, gold], [14.9, 263], [14.9, 267.2], [14.7, 268, deep], [8, 268]], N);
  turned(s, x, g, z, [[14.55, 268, '#8d9398'], [14.55, 269.15], [14.4, 269.15], [14.4, 268]], N); // deck rail
  turned(s, x, g, z, [[8, 268, gold], [8, 272.4], [8.3, 272.5, deep], [8.3, 273.2], [6.4, 273.2, '#e2dccd'], [6.4, 276.6], [5.8, 277], [1.5, 277]], N); // plant and the water tank that damps its sway
  for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832; s.color(deep).box(x + Math.sin(a) * 8.02, g + 268, z + Math.cos(a) * 8.02, 0.3, 4.4, 0.14, a); }
  turned(s, x, g, z, [[1.5, 277, '#dcd7cb'], [1.3, 285], [0.8, 285.2], [0.7, 296], [0.32, 296.2], [0.26, 305], [0.08, 305.1], [0.05, 309]], 12);
  s.color('#ff3a2a', 3).box(x, g + 304.4, z, 0.7, 0.7, 0.7);
  for (let i = 0; i < 56; i++) for (const w of [[0.09, 0], [0, 0.09]]) { // cables lean one way, then the other, drawing in to a waist
    const lean = i % 2 ? 1.5 : -1.5, a = (Math.floor(i / 2) / 28) * 6.2832, b = a + lean, P = [x + Math.cos(a) * 12.2, g + 240.4, z + Math.sin(a) * 12.2], Q = [x + Math.cos(b) * 8.6, g + 62, z + Math.sin(b) * 8.6];
    s.color('#8c8778').quad([P[0] - w[0], P[1], P[2] - w[1]], [P[0] + w[0], P[1], P[2] + w[1]], [Q[0] + w[0], Q[1], Q[2] + w[1]], [Q[0] - w[0], Q[1], Q[2] - w[1]], [Math.cos(a), 0, Math.sin(a)]);
  }
  world.addPrism(circle(3.4, 16), g, g + 241); for (const [r, y0, y1] of [[7, 234, 268], [12.4, 239, 268], [15.2, 241.6, 268], [14.6, 267, 268], [8.1, 268, 273.2], [6.4, 273.2, 277], [1.3, 277, 285], [0.7, 285, 296]]) world.addPrism(circle(r), g + y0, g + y1);
  { const o = circle(14.6)[0], i = circle(14.3)[0]; world.addPrism([o, i], g + 268, g + 269.15); }
  const o = new THREE.Mesh(s.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  o.name = 'sydney tower'; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o);
}

export function buildLandmarks(data, world, scene) {
  operaHouse(data, world, scene);
  harbourBridge(world, scene);
  sydneyTower(data, world, scene);
}
