// Hand-modelled landmarks that plain building outlines can't describe.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { ringArea } from './world.js';
import { height } from './ground.js';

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
    const w = 13 * k, box = [[-w, -50 * k], [w, -50 * k], [w, 55 * k], [-w, 55 * k]].flatMap(([x, z]) => { const p = at(x, 0, z); return [p[0], p[2]]; });
    world.addPrism([box], top, top + 22);
  }
  const at = hall(-46, 0.07);
  sail(sails, at, { s: -56, side: 0, h: 16, len: 18, half: 8, face: -1 }); sail(sails, at, { s: -42, side: 0, h: 18, len: 20, half: 8, face: 1 });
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
  const bar = (a, b, w) => { // square steel member between two points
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
      if (i === N) continue;
      bar(at(d, side, low(t)), at(d2, side, low(t2)), 0.95); bar(at(d, side, high(t)), at(d2, side, high(t2)), 0.8);
      if (i < N / 2) bar(at(d, side, high(t)), at(d2, side, low(t2)), 0.4); else bar(at(d, side, low(t)), at(d2, side, high(t2)), 0.4);
    }
    bar(at(d, -15, high(t)), at(d, 15, high(t)), 0.4);
    if (low(t) > deck + 9 || low(t) < deck - 4) bar(at(d, -15, low(t)), at(d, 15, low(t)), 0.4);
    if (i < N) bar(at(d, i % 2 ? 15 : -15, high(t)), at(d2, i % 2 ? -15 : 15, high(t2)), 0.3);
  }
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

function sydneyTower(data, scene) {
  const [x, z] = data.marks.tower.map((v) => v / 10), s = new Shape();
  const ring = (y0, r0, y1, r1, hex, n = 20) => {
    s.color(hex);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, m = (a + b) / 2;
      const P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      s.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), new THREE.Vector3(Math.cos(m), (r0 - r1) / Math.max(1, y1 - y0), Math.sin(m)).normalize().toArray());
    }
  };
  ring(0, 3.4, 246, 3.4, '#c9c2b4');
  ring(243, 4, 250, 13.5, '#b98d3a'); ring(250, 13.5, 253, 14, '#3a3328'); ring(253, 14, 258, 14, '#d9a944'); ring(258, 14, 260, 13.6, '#3a3328');
  ring(260, 13.6, 265, 12.6, '#d9a944'); ring(265, 12.6, 267, 12, '#3a3328'); ring(267, 12, 272, 9, '#c89a3c'); ring(272, 9, 274, 3, '#8d7a56');
  ring(274, 3, 283, 2.4, '#d8d2c6'); ring(283, 1, 309, 0.3, '#d8d2c6');
  for (let i = 0; i < 28; i++) { // stay cables
    const a = (i / 28) * Math.PI * 2, b = a + 1.6, w = 0.14;
    const P = [x + Math.cos(a) * 13, 244, z + Math.sin(a) * 13], Q = [x + Math.cos(b) * 9, 52, z + Math.sin(b) * 9];
    s.color('#8c8778').quad(P, [P[0] + w, P[1], P[2] + w], [Q[0] + w, Q[1], Q[2] + w], Q);
  }
  const o = new THREE.Mesh(s.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  o.position.y = height(x, z); o.castShadow = true;
  scene.add(o);
}

export function buildLandmarks(data, world, scene) {
  operaHouse(data, world, scene);
  harbourBridge(world, scene);
  sydneyTower(data, scene);
}
