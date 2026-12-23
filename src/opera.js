// The Sydney Opera House. The plan of every shell, the podium and the steps comes from OpenStreetMap; each shell is cut from one sphere of radius
// 75.2 m, as the real ones are, and the tallest reaches 67 m above the sea. The other peaks aren't published, so those are estimates.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { GRAIN } from './surface.js';
import { ringArea } from './world.js';

const R = 75.2, UPPER = 12, LOWER = 8.6, FORECOURT = 2.1, TILE = 0, GRANITE = 1, GLASS = 2, RIB = 3;
const SHELLS = { // low end of the ridge, peak, two feet (all x, z), then the height of the ridge's low end and of the peak
  A1: [524.2, -1153.3, 522.8, -1114.6, 508.2, -1129.9, 538.4, -1128.7, 22.4, 45.4],
  A2: [524.2, -1153.7, 525.8, -1196.7, 500.3, -1179.1, 549.8, -1177.2, 22.4, 65.4],
  A3: [526.1, -1190.6, 526.3, -1214.4, 498.8, -1201.1, 553.0, -1199.2, 32.4, 53.4],
  A4: [526.1, -1210.0, 527.2, -1238.7, 502.8, -1221.4, 550.6, -1219.8, 26.4, 40.4],
  B1: [565.6, -1152.4, 553.3, -1125.8, 547.9, -1140.4, 568.0, -1131.3, 20.4, 38.4],
  B2: [565.8, -1153.0, 580.0, -1184.7, 556.9, -1179.9, 591.8, -1164.1, 20.4, 54.9],
  B3: [578.3, -1180.9, 585.9, -1197.6, 561.7, -1194.4, 599.8, -1177.0, 28.4, 45.4],
  B4: [584.4, -1193.9, 593.8, -1214.7, 570.6, -1207.4, 604.8, -1193.7, 23.4, 35.4],
  C1: [499.2, -1111.9, 502.7, -1127.0, 490.1, -1120.2, 510.9, -1115.4, 15.4, 22.4],
  C2: [499.2, -1111.9, 492.9, -1085.6, 483.0, -1105.7, 510.3, -1100.6, 15.4, 25.9],
};
const PODIUM = [
  [UPPER, [498.4, -1183.8, 482.9, -1118.3, 510.6, -1112.5, 529.6, -1107.8, 531.2, -1115.1, 578.6, -1104.3, 592.9, -1163.7, 602.3, -1176.9, 609.1, -1205.5, 605.7, -1209.3, 598.1, -1214.2, 588.4, -1218.4, 574.2, -1220.4, 559.3, -1200.8, 554.8, -1202, 552.9, -1216.1, 556.4, -1216.5, 553.8, -1235.6, 545.7, -1238.5, 535.5, -1240.9, 522.5, -1241.7, 503.5, -1239, 499.3, -1237.6, 495, -1219, 500.2, -1217.9, 495.4, -1199.6]],
  [LOWER, [473.9, -1081.2, 557.7, -1061.5, 563.4, -1084, 572.8, -1081.8, 578.6, -1104.3, 531.2, -1115.1, 529.6, -1107.8, 510.6, -1112.5, 482.9, -1118.3]],
];
const STEPS = [ // foot of the flight, left and right, then its top, left and right
  [[469.9, -1064.2], [553.6, -1044.4], [473.9, -1081.2], [557.7, -1061.5], FORECOURT, LOWER, 44], // the Monumental Steps
  [[540.6, -1101.1], [575.6, -1092.8], [543.7, -1112.2], [578.6, -1104.3], LOWER, UPPER, 22],
  [[508.6, -1102.9], [527.7, -1098.5], [510.6, -1112.5], [529.6, -1107.8], LOWER, UPPER, 22],
];

const LOOK = /* glsl */ `void opera(inout vec3 col, vec3 view, vec3 n) {
  float kind = floor(vPart.z + .5); vec2 p = vPart.xy, fw = fwidth(p); vec3 w = vRay + cameraPosition; float far = smoothstep(.25, .7, fw.x);
  if (kind < .5) { // lids of glossy white tiles, edged with matte cream ones in a row of chevrons up every rib
    float rib = abs(fract(p.x) - .5), edge = smoothstep(.41 - fw.x, .41 + fw.x, rib), v = p.y / 2.3 + (.5 - rib) * 1.5, joint = 1. - cover(v, .8, fwidth(v)), cream = max(edge, joint * (1. - smoothstep(.3, 1., fwidth(v))));
    float seam = smoothstep(fw.x * 1.2 + .012, 0., .5 - rib) * (1. - far);
    vec2 t = fract(w.xz * 6.) - .5; col = mix(vec3(.9, .885, .84), vec3(.74, .68, .56), cream * .8) * (1. - .35 * seam) * (.96 + .06 * noise(w.xz * .3 + w.y * .2));
    vec3 r = reflect(view, n); shine = skyColor(normalize(vec3(r.x, abs(r.y) + .05, r.z))) * (.05 + .5 * pow(1. - max(dot(-view, n), 0.), 4.)) * (1. - cream * .7) + uSunColor * pow(max(dot(r, uSun), 0.), 60.) * .5 * (1. - cream) * (1. - uNight); return;
  }
  if (kind < 1.5) { // pink granite panels
    float up = abs(n.y); vec2 g = up > .5 ? w.xz / vec2(1.8) : p / vec2(1.25, 30.), f2 = fwidth(g); float slab = cover(g.x, .985, f2.x) * cover(g.y, .985, f2.y);
    vec3 t = texel((up > .5 ? w.xz : p) / 3.1, 1.); col = col * (.72 + .28 * dot(t, vec3(.33)) / .09) * mix(.6, 1., slab) * (.9 + .16 * hash(floor(g))) * (.92 + .16 * noise(w.xz * .2)); return;
  }
  if (kind < 2.5) { // topaz glass between bronze mullions
    float bar = 1. - cover(p.x / 1.35, .9, fw.x / 1.35), cross = 1. - cover(p.y / 2.6, .95, fw.y / 2.6); vec3 r = reflect(view, n); float f = .12 + .8 * pow(1. - abs(dot(view, n)), 4.);
    vec3 inside = mix(vec3(.1, .062, .03), vec3(.95, .55, .22), uNight * (.55 + .45 * noise(p * .3))) * (.6 + .5 * hash(floor(p / vec2(1.35, 2.6))));
    float b = max(bar, cross); shine = (skyColor(normalize(vec3(r.x, abs(r.y) + .03, r.z))) * f * mix(vec3(1.), vec3(1., .82, .6), .5) + inside * mix(.35, .8, uNight)) * (1. - b); col = vec3(.12, .085, .055) * b; return;
  }
  col *= .72 + .28 * cover(p.x, .8, fw.x); // concrete ribs under the shells
}`;

const material = () => lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'opera', (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 info; varying vec3 vPart; varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = info; vN = normal;');
  s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vPart; varying vec3 vN; vec3 shine = vec3(0.);\n${GRAIN}${LOOK}\nvoid main() {`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 v = normalize(vRay), n = normalize(vN); if (dot(n, v) > 0.) n = -n; opera(diffuseColor.rgb, v, n); }')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += shine;');
});

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (s, q, n, info) => { for (const k of [0, 1, 2, 0, 2, 3]) { s.p.push(...q[k].toArray()); s.n.push(...n[k].toArray()); s.c.push(...s.rgb); s.info.push(...info[k]); } };

/** Centre of the sphere of radius R through three points, on the side of `below`. */
function centre(a, b, c, below) {
  const u = b.clone().sub(a), v = c.clone().sub(a), n = u.clone().cross(v), l = n.lengthSq(), mid = n.clone().cross(u).multiplyScalar(v.lengthSq()).add(v.clone().cross(n).multiplyScalar(u.lengthSq())).divideScalar(2 * l), lift = Math.sqrt(Math.max(0, R * R - mid.lengthSq()));
  const one = a.clone().add(mid).addScaledVector(n.normalize(), lift), two = a.clone().add(mid).addScaledVector(n, -lift); return one.distanceTo(below) < two.distanceTo(below) ? one : two;
}

/** A piece of a sphere with three corners. `from` is where the ribs start; `edge(t)` runs along the far side. ribs: how many. */
function patch(s, C, from, edge, ribs, { N = 14, M = 14 } = {}) {
  const at = (t, k, r = R) => C.clone().addScaledVector(from.clone().lerp(edge(t), k).sub(C).normalize(), r), P = (t, k) => [at(t, k), at(t, k).sub(C).normalize()];
  s.color('#ffffff'); for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a / N, b / M]), g = c.map(([t, k]) => P(t, k)), reach = from.distanceTo(edge(0.5)); smooth(s, g.map((q) => q[0]), g.map((q) => q[1]), c.map(([t, k]) => [t * ribs, k * reach, TILE]));
  }
  s.color('#a59b8a'); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a / 8, b / 8]); smooth(s, c.map(([t, k]) => at(t, k, R - 1.1)), c.map(([t, k]) => at(t, k).sub(C).normalize().negate()), c.map(([t]) => [t * ribs * 2, 0, RIB])); }
  s.color('#e6dcc6'); for (const t of [0, 1]) for (let j = 0; j < M; j++) { const q = [at(t, j / M), at(t, (j + 1) / M), at(t, (j + 1) / M, R - 1.1), at(t, j / M, R - 1.1)], n = edge(1).sub(edge(0)).normalize().multiplyScalar(t ? 1 : -1); smooth(s, q, [n, n, n, n], q.map(() => [0.25, 0.5, TILE])); } // the thick rims
  return at;
}

function shell(s, name, floor) {
  const [qx, qz, px, pz, lx, lz, rx, rz, low, high] = SHELLS[name], len = Math.hypot(px - qx, pz - qz), d = [(px - qx) / len, (pz - qz) / len], along = (x, z) => (x - qx) * d[0] + (z - qz) * d[1], across = (x, z) => (x - qx) * -d[1] + (z - qz) * d[0];
  const world = (u, y, v) => V(qx + d[0] * u - d[1] * v, y, qz + d[1] * u + d[0] * v), foot = (along(lx, lz) + along(rx, rz)) / 2, half = (Math.abs(across(lx, lz)) + Math.abs(across(rx, rz))) / 2;
  const A = V(0, low, 0), B = V(len, high, 0), out = { foot: [], rim: [], floor }; // u, y, v
  for (const m of [1, -1]) {
    const F = V(foot, floor - 0.4, half * m), C = centre(A, B, F, V(foot, -30, -half * m)), C0 = V(C.x, C.y, 0), r0 = A.distanceTo(C0), ridge = (t) => C0.clone().addScaledVector(A.clone().lerp(B, t).sub(C0).normalize(), r0), W = (p) => world(p.x, p.y, p.z);
    const Cw = W(C), at = patch(s, Cw, W(F), (t) => W(ridge(t)), Math.round(len / 3.2)); out.foot.push(W(F)); out.rim.push((k) => at(1, k)); out.back ??= []; out.back.push((k) => at(0, k));
  }
  out.top = world(0, low, 0); out.dir = V(d[0], 0, d[1]); out.side = V(-d[1], 0, d[0]); return out;
}

/** Glass hung inside a mouth. flare: metres it leans out over the harbour at its foot. */
function glaze(s, a, flare = 0) {
  s.color('#ffffff'); const n = 12, set = a.dir.clone().multiplyScalar(-2.2), rim = (i) => (i <= n ? a.rim[0](i / n) : a.rim[1](2 - i / n)).add(set), mid = rim(n), widest = Math.abs(rim(0).sub(mid).dot(a.side));
  const column = (i) => { const top = rim(i), v = top.clone().sub(mid).dot(a.side), foot = V(mid.x, 0, mid.z).addScaledVector(a.side, v * (flare ? 1.08 : 1)), lean = Math.sqrt(Math.max(0, 1 - (v / widest) ** 2)), base = a.foot[0].clone().sub(mid).dot(a.dir);
    top.y -= 0.6; const waist = a.floor + 7.5; if (!flare) { foot.addScaledVector(a.dir, base + lean * -base * 0.72); foot.y = a.floor; return [top, top.clone().lerp(foot, 0.5), foot, v]; }
    foot.addScaledVector(a.dir, base * (1 - lean) + lean * flare); foot.y = a.floor; const knee = top.clone().addScaledVector(a.dir, -0.8 * lean); knee.y = Math.min(top.y, waist); return [top, knee, foot, v]; };
  for (let i = 0; i < n * 2; i++) { const p = column(i), q = column(i + 1); for (const k of [0, 1]) { const c = [p[k], q[k], q[k + 1], p[k + 1]], u = c[1].clone().sub(c[0]), w = c[3].clone().sub(c[0]), m = u.cross(w); if (m.length() < 0.01) m.copy(c[2]).sub(c[1]).cross(c[3].clone().sub(c[2])); if (m.lengthSq() < 1e-6) continue; m.normalize(); if (m.dot(a.dir) < 0) m.negate(); smooth(s, c, [m, m, m, m], [[p[3], c[0].y, GLASS], [q[3], c[1].y, GLASS], [q[3], c[2].y, GLASS], [p[3], c[3].y, GLASS]]); } }
}

/** The small shells that close the sides, between the feet of two big ones. */
function flank(s, a, b, meet, sideA, sideB) {
  const p = a.foot[sideA], q = b.foot[sideB], C = centre(p, q, meet, V((a.top.x + b.top.x) / 2, -40, (a.top.z + b.top.z) / 2));
  patch(s, C, meet, (t) => { const m = p.clone().lerp(q, t); m.y += 5 * Math.sin(Math.PI * t); return m; }, 4, { N: 8, M: 8 });
}

export function operaHouse(data, world, scene) {
  const sails = new Shape(3), snack = new Shape(3), base = new Shape(3), PINK = '#b3978a', PALE = '#bda597';
  const panel = (q, n, hex = PINK) => { const l = Math.hypot(n[0], n[2]), u = l > 0.1 ? [-n[2], n[0]] : [1, 0]; base.color(hex).quad(...q, n, q.map((v) => [v[0] * u[0] + v[2] * u[1], v[1], GRANITE])); };
  for (const [top, r] of PODIUM) {
    world.addPrism([r], 0, top); base.color(PALE).flat([r], top, [0, 0, GRANITE]); const sign = ringArea(r) > 0 ? 1 : -1;
    for (let i = 0; i < r.length; i += 2) {
      const [ax, az, bx, bz] = [r[i], r[i + 1], r[(i + 2) % r.length], r[(i + 3) % r.length]], d = Math.hypot(bx - ax, bz - az), n = [((bz - az) / d) * sign, 0, (-(bx - ax) / d) * sign], P = (x, z, y, o = 0) => [x + n[0] * o, y, z + n[2] * o];
      panel([P(ax, az, 0), P(bx, bz, 0), P(bx, bz, top), P(ax, az, top)], n);
      if (top === UPPER && d > 14) { base.color('#ffffff').quad(P(ax, az, 5.4, 0.06), P(bx, bz, 5.4, 0.06), P(bx, bz, 7, 0.06), P(ax, az, 7, 0.06), n, [[0, 0.2, GLASS], [d, 0.2, GLASS], [d, 1.8, GLASS], [0, 1.8, GLASS]]); panel([P(ax, az, 7.05, 0.4), P(bx, bz, 7.05, 0.4), P(bx, bz, 7.05), P(ax, az, 7.05)], [0, 1, 0]); panel([P(ax, az, 7.05, 0.4), P(bx, bz, 7.05, 0.4), P(bx, bz, 7.5, 0.4), P(ax, az, 7.5, 0.4)], n); } // ribbon windows under a stone hood
    }
  }
  for (const [a, b, c, d, y0, y1, n] of STEPS) for (let i = 0; i < n; i++) {
    const L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], [p, q, r, s] = [L(a, c, i / n), L(b, d, i / n), L(b, d, (i + 1) / n), L(a, c, (i + 1) / n)], y = y0 + ((y1 - y0) * (i + 1)) / n, rise = (y1 - y0) / n, len = Math.hypot(q[0] - p[0], q[1] - p[1]), m = [(p[1] - q[1]) / len, 0, (q[0] - p[0]) / len], v = (k, h) => [k[0], h, k[1]];
    panel([v(p, y), v(q, y), v(r, y), v(s, y)], [0, 1, 0], '#c2a99c'); panel([v(p, y - rise), v(q, y - rise), v(q, y), v(p, y)], m, '#94796c'); for (const [e, f, k] of [[p, s, -1], [q, r, 1]]) panel([v(e, y0 - 2), v(f, y0 - 2), v(f, y), v(e, y)], [((q[0] - p[0]) / len) * k, 0, ((q[1] - p[1]) / len) * k]);
    world.addPrism([[...p, ...q, ...r, ...s]], y0 - 1, y);
  }
  for (const hall of ['A', 'B']) {
    const [one, two, three, four] = [1, 2, 3, 4].map((k) => shell(sails, hall + k, UPPER));
    glaze(sails, one, 3); glaze(sails, two); glaze(sails, three); glaze(sails, four, hall === 'A' ? 9 : 7);
    for (const k of [0, 1]) { flank(sails, one, two, two.top.clone().add(V(0, -0.6, 0)), k, 1 - k); for (const [a, b] of [[two, three], [three, four]]) flank(sails, a, b, a.rim[k](0.5).addScaledVector(a.dir, -0.8), k, k); }
  }
  const [c, d] = ['C1', 'C2'].map((k) => shell(snack, k, LOWER)); for (const q of [c, d]) glaze(snack, q, 1.5); for (const k of [0, 1]) flank(snack, c, d, d.top.clone().add(V(0, -0.4, 0)), k, 1 - k); // the restaurant
  world.addRelief(sails.p, { base: UPPER, cell: 0.5 }); world.addRelief(snack.p, { base: LOWER, cell: 0.5 });
  const mat = material(); for (const s of [base, sails, snack]) { const o = new THREE.Mesh(s.geometry(), mat); o.castShadow = o.receiveShadow = true; o.name = 'opera house'; scene.add(o); }
}
