// Hand-modelled landmarks that plain building outlines can't describe.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { operaHouse } from './opera.js';
import { height } from './ground.js';
import { Stone } from './cliffs.js';
import { turned } from './heritage.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const BRIDGE = { x: -3.4, z: -1436.7, dx: 0.47, dz: -0.8827, length: 503, deck: 52 }; // from the middle of the south pylons, along the road

const APPROACH = 490, roadAt = (d) => BRIDGE.deck + 0.0255 * Math.min(0, d + 20); // the southern approach runs dead straight, falling to meet the streets

/** Whether a mapped road at this place and height is really part of the wide southern approach, which is built here as one. */
export function onApproach(x, z, y) {
  const { dx, dz } = BRIDGE, u = x - BRIDGE.x, v = z - BRIDGE.z, d = u * dx + v * dz, o = v * dx - u * dz; return d < -4 && d > -APPROACH && Math.abs(o) < 24 && y > 37;
}

/** The Harbour Bridge at its published sizes: a 503 m arch of 28 panels, 134 m above the sea at its crown, trusses 18 m deep there and 57 m at the ends, and a deck 48.8 m wide. */
function harbourBridge(world, scene) {
  const { x, z, dx, dz, length: L, deck } = BRIDGE, turn = Math.atan2(dx, dz), SPRING = 15; // the arch starts at the foot of the pylons
  const flat = (s, side, y) => [x + dx * s - dz * side, y, z + dz * s + dx * side], at = (s, side, y) => flat(s + SPRING, side, y); // side is positive to the east
  const s = new Shape(), steel = '#6d767a', dark = '#565e62', far = L + SPRING * 2;
  const chords = [[], []], bar = (a, b, w, deep = w) => { // steel member between two points, half w across and half deep
    const A = V(...a), B = V(...b), d = B.clone().sub(A).normalize(), u = d.clone().cross(Math.abs(d.y) > 0.95 ? V(dx, 0, dz) : V(0, 1, 0)).normalize(), v = u.clone().cross(d);
    const c = (P, i, j) => P.clone().addScaledVector(u, i * w).addScaledVector(v, j * deep).toArray();
    for (const [i, j, k, l, n] of [[-1, -1, 1, -1, v.clone().negate()], [1, -1, 1, 1, u], [1, 1, -1, 1, v], [-1, 1, -1, -1, u.clone().negate()]])
      s.quad(c(A, i, j), c(A, k, l), c(B, k, l), c(B, i, j), n.toArray());
  };
  const N = 28, low = (t) => 8 + 106.4 * 4 * t * (1 - t), high = (t) => 65 + 67.4 * Math.pow(4 * t * (1 - t), 0.92);
  for (let i = 0; i <= N; i++) {
    const t = i / N, t2 = (i + 1) / N, d = t * L, d2 = t2 * L; s.color(steel);
    for (const side of [-15, 15]) {
      bar(at(d, side, low(t)), at(d, side, high(t)), i % N ? 0.42 : 0.8, i % N ? 0.6 : 0.9);
      if (low(t) > deck + 3) for (const o of [-0.45, 0.45]) bar(at(d, side + o, low(t)), at(d, side + o, deck), 0.13); // paired hangers
      { const q = at(d, side, 0); world.addPrism([[q[0] - 0.5, q[2] - 0.5, q[0] + 0.5, q[2] - 0.5, q[0] + 0.5, q[2] + 0.5, q[0] - 0.5, q[2] + 0.5]], low(t), high(t)); }
      if (i === N) continue;
      const from = s.p.length;
      bar(at(d, side, low(t)), at(d2, side, low(t2)), 0.7, 1.2); const mark = s.p.length; bar(at(d, side, high(t)), at(d2, side, high(t2)), 0.7, 0.8); chords[0].push(...s.p.slice(from, mark)); chords[1].push(...s.p.slice(mark));
      if (i < N / 2) bar(at(d, side, high(t)), at(d2, side, low(t2)), 0.35, 0.5); else bar(at(d, side, low(t)), at(d2, side, high(t2)), 0.35, 0.5);
      s.color(dark); if (i % 2 === 0) for (const o of [-0.75, 0.75]) bar(at(d, side + o, high(t) + 1.7), at(Math.min(L, d2 + L / N), side + o, high(Math.min(1, t2 + 1 / N)) + 1.7), 0.05); s.color(steel); // handrails of the climb over the top
    }
    bar(at(d, -15, high(t)), at(d, 15, high(t)), 0.35, 0.5); s.color(dark);
    if (low(t) > deck + 9 || low(t) < deck - 4) { bar(at(d, -15, low(t)), at(d, 15, low(t)), 0.4, 0.6); if (i < N && (low(t2) > deck + 9 || low(t2) < deck - 4)) for (const m of [1, -1]) bar(at(d, 15 * m, low(t)), at(d2, -15 * m, low(t2)), 0.22); }
    if (i < N) { for (const m of [1, -1]) bar(at(d, 15 * m, high(t)), at(d2, -15 * m, high(t2)), 0.22); bar(at(d, -24, deck - 2.2), at(d, 24, deck - 2.2), 0.35, 1.4); } // cross-bracing above, a girder under the road at every hanger
  }
  for (const c of chords) world.addRelief(c);
  const span = (a, b, o, w, y, h, hex) => { const p = flat((a + b) / 2, o, 0); s.color(hex).box(p[0], y, p[2], w, h, b - a, turn); }, END = far + 380;
  span(-20, END, 0, 48.8, deck - 1.6, 1.2, steel); span(-20, END, 0, 48, deck - 0.4, 0.4, '#4b4c50'); for (const o of [-24, 24]) span(-20, END, o, 0.7, deck - 3.4, 3.4, steel);
  // west to east: cycleway, two railway tracks, eight lanes, footway
  span(-20, END, -19, 8, deck, 0.05, '#6a625a'); for (const o of [-20.9, -17.1]) for (const g of [-0.72, 0.72]) span(-20, END, o + g, 0.08, deck + 0.05, 0.14, '#8c8883'); span(-20, END, 22.4, 2.8, deck, 0.16, '#8d8a84'); span(-20, END, -23.4, 1.3, deck, 0.16, '#8d8a84');
  for (let k = -6; k < far; k += 12) for (const o of [-9.6, -6.2, -3, 0.2, 3.4, 6.6, 9.8]) { const p = flat(k, o, 0); s.color(o === 0.2 ? '#cdb66a' : '#d9d6cc').box(p[0], deck + 0.01, p[2], 0.14, 0.02, 4, turn); }
  for (const o of [-24.1, 24.1, -22.6, 20.9, -14.2, 14.2]) for (const h of o * o > 210 ? [0.5, 0.95, 1.4] : [0.55, 0.95]) span(-18, far + 18, o, 0.07, deck + h, 0.07, dark);
  for (let k = -18; k < far + 18; k += 4.5) for (const o of [-24.1, 24.1, -22.6, 20.9]) { const p = flat(k, o, 0); s.color(dark).box(p[0], deck, p[2], 0.1, 1.45, 0.1, turn); }
  for (let k = 8; k < far; k += 36) for (const o of [-13.6, 13.6]) { const p = flat(k, o, 0); s.color(dark).box(p[0], deck, p[2], 0.2, 9, 0.2, turn); const q = flat(k, o * 0.88, 0); s.box(q[0], deck + 9, q[2], 3.4, 0.14, 0.2, turn).color('#fff1d8', 3).box(q[0], deck + 8.9, q[2], 0.8, 0.1, 0.3, turn); }
  for (let k = far + 45; k < END; k += 55) for (const o of [-15, 15]) { const p = flat(k, o, 0); s.color('#a39a8a').box(p[0], 0, p[2], 9, deck - 3, 5, turn, 0.85); }
  // two flags over the crown
  for (const [o, hex] of [[-9, '#1d2f6f'], [9, '#1f1a17']]) { const p = at(L / 2, o, high(0.5)), f = (u, y) => [p[0] + dx * u * 0.4 - dz * u, p[1] + y, p[2] + dz * u * 0.4 + dx * u]; s.color('#d8d8d4').box(p[0], p[1], p[2], 0.16, 13, 0.16, turn); if (o < 0) s.color(hex).quad(f(0, 9.4), f(6, 9.2), f(6, 12.6), f(0, 12.8), null); else s.color(hex).quad(f(0, 11.1), f(6, 10.9), f(6, 12.6), f(0, 12.8), null).color('#c1121f').quad(f(0, 9.4), f(6, 9.2), f(6, 10.9), f(0, 11.1), null); }
  const o = new THREE.Mesh(s.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'bridge')); o.castShadow = o.receiveShadow = true; o.name = 'harbour bridge'; scene.add(o);
  pylons(world, scene, flat, far, deck); approach(world, scene, flat);
  const a = flat(-22, 0, 0), b = flat(far, 0, 0); world.addDeck(a[0], deck, a[2], b[0], deck, b[2], 48);
  const rail = (d0, d1, o0, o1) => [flat(d0, o0, 0), flat(d1, o0, 0), flat(d1, o1, 0), flat(d0, o1, 0)].flatMap((p) => [p[0], p[2]]);
  world.addPrism([rail(-10, far, -24.6, -23.9)], deck - 2, deck + 6); world.addPrism([rail(-10, far, 23.9, 24.6)], deck - 2, deck + 6); world.addPrism([rail(far - 1, far, -24, 24)], deck - 2, deck + 6);
}

/** The road from the city: steel spans on pairs of granite-faced piers, then a solid viaduct. */
function approach(world, scene, flat) {
  const s = new Shape(), stone = new Stone(), steel = '#6d767a', dark = '#565e62', granite = '#a89d8b', P = (d, o, y = 0) => flat(d, o, roadAt(d) + y), step = 23;
  const strip = (a, b, o0, o1, y, hex, n = [0, 1, 0]) => s.color(hex).quad(P(a, o0, y), P(a, o1, y), P(b, o1, y), P(b, o0, y), n), side = (a, b, o, y0, y1, hex) => s.color(hex).quad(P(a, o, y0), P(b, o, y0), P(b, o, y1), P(a, o, y1), [-BRIDGE.dz * Math.sign(o), 0, BRIDGE.dx * Math.sign(o)]);
  const rod = (a, b, w) => { const A = V(...a), B = V(...b), d = B.clone().sub(A).normalize(), n = V(-BRIDGE.dz, 0, BRIDGE.dx), v = n.clone().cross(d); for (const k of [-1, 1]) { const c = (Q, i) => Q.clone().addScaledVector(n, k * w).addScaledVector(v, i * w).toArray(); s.quad(c(A, -1), c(B, -1), c(B, 1), c(A, 1), n.clone().multiplyScalar(k).toArray()); const e = (Q, i) => Q.clone().addScaledVector(v, k * w).addScaledVector(n, i * w).toArray(); s.quad(e(A, -1), e(B, -1), e(B, 1), e(A, 1), v.clone().multiplyScalar(k).toArray()); } };
  for (let k = 0, d = -20; d > -APPROACH; d -= step, k++) {
    const e = Math.max(-APPROACH, d - step), steelwork = d > -245; strip(d, e, -24, 24, 0, '#4b4c50'); strip(d, e, -24, 24, -1.6, dark, [0, -1, 0]); for (const o of [-24, 24]) { side(d, e, o, -3, 0.2, steelwork ? steel : '#b5aa97'); side(d, e, o * 0.985, -3, 0.2, dark); }
    strip(d, e, -23, -15, 0.05, '#6a625a'); for (const o of [-20.9, -17.1]) for (const g of [-0.72, 0.72]) strip(d, e, o + g - 0.04, o + g + 0.04, 0.19, '#8c8883'); strip(d, e, 21, 23.8, 0.16, '#8d8a84');
    for (let q = d; q > e + 3; q -= 12) for (const o of [-9.6, -6.2, -3, 0.2, 3.4, 6.6, 9.8]) strip(q, q - 4, o - 0.07, o + 0.07, 0.03, o === 0.2 ? '#cdb66a' : '#d9d6cc');
    for (const o of [-24, 24, 20.9]) for (const h of [0.5, 0.95, 1.4]) { s.color(dark); rod(P(d, o, h), P(e, o, h), 0.035); } for (let q = d; q > e; q -= 4.6) for (const o of [-24, 24, 20.9]) { const p = P(q, o); s.color(dark).box(p[0], p[1], p[2], 0.1, 1.45, 0.1); }
    if (steelwork) for (const o of [-18, 18]) { s.color(steel); const m = (d + e) / 2, deep = -8.5; rod(P(d, o, deep), P(e, o, deep), 0.45); rod(P(d, o, -2), P(d, o, deep), 0.3); rod(P(m, o, -2), P(m, o, deep), 0.25); rod(P(d, o, deep), P(m, o, -2), 0.3); rod(P(m, o, -2), P(e, o, deep), 0.3); }
    const pier = (o, w, l, drop) => { const g = height(P(d, o)[0], P(d, o)[2]) - 1, y = roadAt(d) - drop; if (y - g < 2.5) return; const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], lo = c.map(([i, j]) => flat(d + (j * l) / 2, o + (i * w) / 2, g)), hi = c.map(([i, j]) => flat(d + j * l * 0.43, o + i * w * 0.46, y)), mid = flat(d, o, 0);
      for (let i = 0; i < 4; i++) { const q = (i + 1) % 4, u = [(lo[i][0] + lo[q][0]) / 2 - mid[0], 0, (lo[i][2] + lo[q][2]) / 2 - mid[2]], n = Math.hypot(u[0], u[2]); stone.face([lo[i], lo[q], hi[q], hi[i]], [u[0] / n, 0, u[2] / n], 0, granite); } stone.face(hi, [0, 1, 0], 2, granite); world.addPrism([lo.flatMap((q) => [q[0], q[2]])], g, y); };
    const clear = (o) => world.kind(P(d, o)[0], P(d, o)[2]) === 'path' && !world.isSolid(P(d, o)[0], P(d, o)[2]); // no pier in a road or a building
    if (k && (!steelwork || k % 2 === 0)) for (const o of steelwork ? [-18, 18] : [-19, -6, 6, 19]) if (clear(o)) pier(o, steelwork ? 9 : 5, steelwork ? 6 : 2.6, steelwork ? 8.6 : 1.6);
    const a = P(d, 0), b = P(e, 0); world.addDeck(a[0], a[1], a[2], b[0], b[1], b[2], 48);
    for (const o of [-24.2, 24.2]) world.addPrism([[P(d, o - 0.3), P(e, o - 0.3), P(e, o + 0.3), P(d, o + 0.3)].flatMap((p) => [p[0], p[2]])], roadAt(e) - 3, roadAt(d) + 1.1);
  }
  const o = new THREE.Mesh(s.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'bridge')); o.castShadow = o.receiveShadow = true; o.name = 'bridge approach'; scene.add(o); stone.build(scene);
}

/** Granite-faced towers, 89 m high: a broad base up to the road, then a pair of tapering pylons each side of it. */
function pylons(world, scene, flat, far, deck) {
  const stone = new Stone(), granite = '#a89d8b', pale = '#bbb09d', shade = '#7d7466';
  const block = (d, o, w, l, y0, y1, hex, w1 = w, l1 = l) => { // w across the road, l along it; the top can be narrower
    const lo = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => flat(d + (j * l) / 2, o + (i * w) / 2, y0)), hi = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => flat(d + (j * l1) / 2, o + (i * w1) / 2, y1)), c = flat(d, o, 0);
    for (let i = 0; i < 4; i++) { const k = (i + 1) % 4, m = [(lo[i][0] + lo[k][0]) / 2 - c[0], 0, (lo[i][2] + lo[k][2]) / 2 - c[2]], n = Math.hypot(m[0], m[2]); stone.face([lo[i], lo[k], hi[k], hi[i]], [m[0] / n, 0, m[2] / n], 0, hex); } stone.face(hi, [0, 1, 0], 2, pale);
  };
  for (const [d, out] of [[0, -1], [far, 1]]) {
    block(d, 0, 58, 27, -2, 9, shade); block(d, 0, 56.5, 25.5, 9, deck - 6, granite, 55, 24.5); block(d, 0, 57, 26, deck - 6, deck - 3.6, pale);
    for (const o of [-20.5, -7, 7, 20.5]) for (const m of [-1, 1]) block(d + m * 12.5, o, 6.5, 1.6, 9, deck - 9, pale, 6.2, 1.4); // shallow piers on the faces of the base
    for (const side of [-1, 1]) {
      const o = side * 29.6, y = deck - 3.6, foot = (w, l) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([i, j]) => { const p = flat(d + (j * l) / 2, o + (i * w) / 2, 0); return [p[0], p[2]]; });
      block(d, o, 11.6, 25, 0, y, granite); block(d, o, 11.6, 25, y, 60, granite, 11.4, 24.6); block(d, o, 12.2, 25.4, 60, 61.6, pale); block(d, o, 10.4, 22.6, 61.6, 79, granite, 9.4, 20.8); block(d, o, 10.4, 21.8, 79, 80.6, pale); block(d, o, 8.8, 19.6, 80.6, 85.4, granite, 8.5, 19); block(d, o, 9.2, 19.8, 85.4, 86.2, pale); block(d, o, 6.4, 15, 86.2, 87.4, granite);
      for (const m of [-1, 1]) for (const c of [-1, 1]) { block(d + m * 10.6, o + c * 5.2, 1.7, 3, y, 78.6, pale, 1.5, 2.6); } // corner buttresses
      for (const c of [-1, 1]) for (const k of [-5, 0, 5]) { const p = flat(d + k, o + c * 5.28, 0), q = [flat(d + k - 0.7, o + c * 5.3, 65), flat(d + k + 0.7, o + c * 5.3, 65), flat(d + k + 0.7, o + c * 5.05, 76), flat(d + k - 0.7, o + c * 5.05, 76)], n = [p[0] - flat(d + k, o, 0)[0], 0, p[2] - flat(d + k, o, 0)[2]], l = Math.hypot(n[0], n[2]); stone.face(q, [n[0] / l, 0, n[2] / l], 3, '#2b2925'); } // tall slits
      for (const m of [-1, 1]) stone.face([flat(d + m * 11.35, o - 1.6, 65), flat(d + m * 11.35, o + 1.6, 65), flat(d + m * 10.7, o + 1.6, 75), flat(d + m * 10.7, o - 1.6, 75)], [flat(m, 0, 0)[0] - flat(0, 0, 0)[0], 0, flat(m, 0, 0)[2] - flat(0, 0, 0)[2]], 3, '#2b2925');
      world.addPrism([foot(11.6, 25)], 0, 61.6); world.addPrism([foot(9.9, 21.7)], 61.6, 80.6); world.addPrism([foot(8.8, 19.6)], 80.6, 86.2); world.addPrism([foot(6.4, 15)], 86.2, 87.4);
    }
    const base = [[-28, -12.7], [28, -12.7], [28, 12.7], [-28, 12.7]].flatMap(([i, j]) => { const p = flat(d + j, i, 0); return [p[0], p[2]]; }); world.addPrism([base], 0, deck - 3.6);
  }
  stone.build(scene);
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
  o.name = 'sydney tower'; o.castShadow = o.receiveShadow = true; scene.add(o);
}

export function buildLandmarks(data, world, scene) {
  operaHouse(data, world, scene);
  harbourBridge(world, scene);
  sydneyTower(data, world, scene);
}
