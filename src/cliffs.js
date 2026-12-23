// Where the ground breaks: sandstone cliffs, retaining walls with a parapet, and flights of stairs with handrails.
// The lines come from the map and the ground survey (see tools/build_ground.py); this builds what is seen and what is solid.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { GRAIN } from './surface.js';
import { breaks, slope } from './ground.js';

const GRID = 160, ASHLAR = 0, ROCK = 1, STEP = 2, METAL = 3;
const FRONT = 0.9, BACK = 0.7; // how far a wall reaches out on the low side and in under the high side, enough to cover the survey's half-metre steps

const STONE = /* glsl */ `void stone(inout vec3 col) {
  float kind = floor(vStone.z + .5); vec2 p = vStone.xy, fw = fwidth(p); float far = smoothstep(20., 110., length(vRay)); vec3 w = vRay + cameraPosition;
  if (kind > 2.5) { bump = vec3(0., 0., 1.); return; }
  if (kind > 1.5) { vec3 t = texel(p / 2.6, 3.); col *= dot(t, vec3(.33)) / .27 * (.8 + .35 * noise(w.xz * .8)); bump = texelNormal(p / 2.6, 3., .7); return; }
  if (kind < .5) { // squared blocks, darkened by a century of soot and damp
    vec2 uv = p / 2.2; vec3 t = texel(uv, 2.); vec2 id = floor(p / vec2(.9, .44));
    col *= t / vec3(.46, .36, .22) * (.6 + .16 * hash(id) + .3 * noise(p * vec2(.12, .4))); bump = texelNormal(uv, 2., 1.5);
    float damp = smoothstep(.45, .8, noise(vec2(p.x * .55, p.y * .07 + 3.))); col *= 1. - .5 * damp * smoothstep(0., 2., p.y);
    col = mix(col, col * vec3(.62, .72, .45), smoothstep(.55, .8, noise(p * vec2(.3, .22) + 9.)) * .6); return;
  }
  // bare Hawkesbury sandstone: thick uneven beds with soft seams between them, stained by rust, soot and damp
  float y = w.y + noise(vec2(p.x * .07, 2.)) * 2.2 + noise(vec2(p.x * .35, 5.)) * .3, bed = y / 1.5 + .35 * noise(vec2(floor(y / 1.5), 1.)), id = floor(bed), in_ = fract(bed);
  float fine = 1. - far, mottle = noise(p * .8) * .5 + noise(p * 2.7) * .3 + noise(p * 9.) * .2 * fine, lay = noise(vec2(p.x * .5 + id * 7., y * 5.)), pits = smoothstep(.68, .8, noise(p * vec2(3.1, 4.3) + id)) * fine;
  float seam = smoothstep(.09 + .06 * noise(vec2(p.x * .8, id)), 0., in_), joint = fract(p.x * .16 + hash(vec2(id, 7.)) + .03 * noise(vec2(y * 3., id))), split = smoothstep(.012 + fw.x * .16, .004, abs(joint - .5)) * (1. - far);
  vec3 c = mix(vec3(.47, .35, .21), vec3(.42, .24, .12), smoothstep(.4, .8, noise(vec2(p.x * .13, y * .45 + 4.))));
  c = mix(c, vec3(.17, .155, .135), smoothstep(.38, .72, noise(vec2(p.x * .45, w.y * .09 + 8.)) * .7 + mottle * .35)); // soot runs down from the top
  c = mix(c, vec3(.56, .46, .31), smoothstep(.62, .8, noise(p * vec2(.3, .5) + id * 3.)) * .7); // fresh stone where a slab has fallen
  float grit = dot(mix(texel(p / 2.3, 0.), texel(p.yx / 5.1, 0.), .5), vec3(.33)) / .11; // the grain of a photographed rough surface
  col = c * .62 * (.5 + .4 * mottle + .3 * lay) * mix(1., grit, .55) * (.8 + .4 * hash(vec2(id, 3.))) * (1. - .6 * max(seam, split)) * (1. - .22 * pits); col = mix(col, vec3(.035, .055, .015) * grit, smoothstep(.6, .85, noise(p * .5 + 20.)) * .6);
  float e = .05; vec2 g = vec2(noise((p + vec2(e, 0.)) * 2.7) - noise((p - vec2(e, 0.)) * 2.7), noise((p + vec2(0., e)) * vec2(2.7, 5.)) - noise((p - vec2(0., e)) * vec2(2.7, 5.)));
  bump = normalize(vec3((texelNormal(p / 2.3, 0., 2.2).xy - g * 1.8) * fine, 1.));
}`;

function stoneMaterial() {
  return lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'stone', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 info; varying vec3 vStone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = info;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vStone;\n${GRAIN}${STONE}\nvoid main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nstone(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 wn = inverseTransformDirection(normal, viewMatrix), T = normalize(abs(wn.y) > .9 ? vec3(1., 0., 0.) : vec3(-wn.z, 0., wn.x)), B = cross(wn, T); normal = normalize((viewMatrix * vec4(T * bump.x + B * bump.y + wn * bump.z, 0.)).xyz); }`);
  });
}

/** Collects stonework in squares, so what is out of view costs nothing. */
export class Stone {
  constructor() { this.tiles = new Map(); }

  at(x, z) {
    const id = Math.floor(x / GRID) + ',' + Math.floor(z / GRID);
    if (!this.tiles.has(id)) this.tiles.set(id, new Shape(3)); return this.tiles.get(id);
  }

  /** A flat face with its texture laid along it. */
  face(q, n, kind, hex, gain) {
    const s = this.at(q[0][0], q[0][2]).color(hex, gain), l = Math.hypot(n[0], n[2]), top = Math.abs(n[1]) > 0.8, u = top ? [1, 0] : [-n[2] / l, n[0] / l];
    const info = q.map((v) => [v[0] * u[0] + v[2] * u[1], top ? v[2] : v[1], kind]);
    if (q.length === 4) s.quad(...q, n, info); else s.tri(...q, n, info);
  }

  /** Ground too steep to be paved. */
  ground(q) {
    const s = this.at(q[0][0], q[0][2]).color('#ffffff'), n = q.map((v) => slope(v[0], v[2], 0.9)), from = s.n.length;
    s.tri(...q, null, q.map((v) => [v[0] * 0.8 + v[2] * 0.6, v[1], ROCK])); // texture runs diagonally across the map, so neighbouring faces always match
    if (s.n[from + 1] < 0) { const m = s.p.splice(-6); s.p.push(...m.slice(3), ...m.slice(0, 3)); const i = s.info.splice(-6); s.info.push(...i.slice(3), ...i.slice(0, 3)); n.splice(1, 2, n[2], n[1]); }
    n.forEach((v, i) => v.forEach((k, j) => { s.n[from + i * 3 + j] = k; }));
  }

  build(scene) {
    const mat = stoneMaterial();
    for (const s of this.tiles.values()) { const o = new THREE.Mesh(s.geometry(), mat); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.name = 'stone'; scene.add(o); }
  }
}

const rough = (a, b, c) => { // smooth random field, -1 to 1
  const h = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); }, [i, j, k] = [a, b, c].map(Math.floor), f = [a - i, b - j, c - k].map((v) => v * v * (3 - 2 * v)); let r = 0;
  for (let n = 0; n < 8; n++) { const [x, y, z] = [n & 1, (n >> 1) & 1, n >> 2]; r += h(i + x, j + y, k + z) * (x ? f[0] : 1 - f[0]) * (y ? f[1] : 1 - f[1]) * (z ? f[2] : 1 - f[2]); }
  return r * 2 - 1;
};

/** Points along a break with `out`, the level direction towards the low side, mitred at corners. */
function line(w) {
  const p = []; for (let i = 1; i < w.length; i += 4) { const q = { x: w[i] / 100, z: w[i + 1] / 100, lo: w[i + 2] / 100, hi: w[i + 3] / 100 }, l = p.at(-1); if (!l || Math.hypot(q.x - l.x, q.z - l.z) > 0.05) p.push(q); }
  p.forEach((q, i) => {
    const dir = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z); return [(b.z - a.z) / d, -(b.x - a.x) / d]; }, a = i ? dir(p[i - 1], q) : dir(q, p[1]), b = i < p.length - 1 ? dir(q, p[i + 1]) : a; // the high ground is on the left of travel, x east and z south
    let x = a[0] + b[0], z = a[1] + b[1]; const l = Math.hypot(x, z) || 1; x /= l; z /= l; const k = 1 / Math.max(0.6, x * a[0] + z * a[1]); q.ox = -x * k; q.oz = -z * k; q.s = i ? p[i - 1].s + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0;
  });
  return p;
}

const point = (q, d, y) => [q.x + q.ox * d, y, q.z + q.oz * d];

function wall(stone, world, w) {
  const p = line(w), rock = w[0] === 1; if (p.length < 2) return;
  const drop = Math.max(...p.map((q) => q.hi - q.lo)), rail = rock || drop < 1 ? 0 : 0.95, lip = rock ? 0.12 : 0.05;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1], solid = (d0, d1, y) => world.addPrism([[...[a, b].flatMap((q) => [q.x + q.ox * d0, q.z + q.oz * d0]), ...[b, a].flatMap((q) => [q.x + q.ox * d1, q.z + q.oz * d1])]], Math.min(a.lo, b.lo) - 2, y);
    const hi = (a.hi + b.hi) / 2; solid(rock ? 0.8 : FRONT, -BACK, hi + lip); if (rail) solid(FRONT, FRONT - 0.42, hi + rail);
    if (rock) continue;
    const l = Math.hypot(b.x - a.x, b.z - a.z), n = [(a.ox + b.ox) / 2, 0, (a.oz + b.oz) / 2], back = n.map((v) => -v), side = (q, sign) => [(sign * (b.x - a.x)) / l, 0, (sign * (b.z - a.z)) / l], hex = '#b79a70', cap = '#c9b18a';
    const f = (d, y0, y1, m, h = hex) => stone.face([point(a, d, y0(a)), point(b, d, y0(b)), point(b, d, y1(b)), point(a, d, y1(a))], m, ASHLAR, h), top = (d0, d1, y, h) => stone.face([point(a, d0, y(a)), point(b, d0, y(b)), point(b, d1, y(b)), point(a, d1, y(a))], [0, 1, 0], STEP, h);
    const foot = (q) => q.lo - 1.2, ledge = (q) => q.hi + lip, head = (q) => q.hi + rail - 0.14, crown = (q) => q.hi + rail, ends = (q, sign) => { stone.face([point(q, FRONT, foot(q)), point(q, -BACK, foot(q)), point(q, -BACK, ledge(q)), point(q, FRONT, ledge(q))], side(q, sign), ASHLAR, hex); if (rail) stone.face([point(q, FRONT, ledge(q)), point(q, FRONT - 0.42, ledge(q)), point(q, FRONT - 0.42, crown(q)), point(q, FRONT, crown(q))], side(q, sign), ASHLAR, hex); };
    if (!rail) { f(FRONT, foot, ledge, n); top(FRONT, -BACK, ledge, cap); } else {
      f(FRONT, foot, head, n); f(FRONT - 0.42, ledge, head, back); top(FRONT - 0.42, -BACK, ledge, '#a99a82'); // the strip of paving that covers the join
      f(FRONT + 0.07, head, crown, n, cap); f(FRONT - 0.49, head, crown, back, cap); top(FRONT + 0.07, FRONT - 0.49, crown, cap);
      stone.face([point(a, FRONT, head(a)), point(b, FRONT, head(b)), point(b, FRONT + 0.07, head(b)), point(a, FRONT + 0.07, head(a))], [0, -1, 0], STEP, cap);
    }
    if (i === 0) ends(a, -1); if (i === p.length - 2) ends(b, 1);
  }
  if (rock) crag(stone, p, lip);
}

/** A weathered rock face: a sheet of points pushed in and out by beds of harder and softer stone. */
function crag(stone, p, lip) {
  const cols = []; for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i + 1], n = Math.max(1, Math.round((b.s - a.s) / 0.9)); for (let k = 0; k < n + (i === p.length - 2 ? 1 : 0); k++) { const t = k / n, mix = (key) => a[key] + (b[key] - a[key]) * t; cols.push({ x: mix('x'), z: mix('z'), lo: mix('lo'), hi: mix('hi'), ox: mix('ox'), oz: mix('oz'), s: mix('s') }); } }
  const rows = Math.max(3, Math.ceil(Math.max(...p.map((q) => q.hi - q.lo)) / 0.7) + 1), grid = cols.map((q, i) => Array.from({ length: rows + 3 }, (_, j) => {
    const edge = i === 0 || i === cols.length - 1; if (j > rows) return point(q, j === rows + 1 ? 0.1 : -BACK, q.hi + lip - (j === rows + 1 ? 0 : 0.17)); // over the top and down into the turf
    const y = q.lo - 0.8 + (q.hi + lip - q.lo + 0.8) * (j / rows), bed = Math.floor(y / 1.15 + rough(q.x * 0.1, 0, q.z * 0.1)), lean = (1 - j / rows) * 0.25;
    const d = 0.62 + lean + rough(q.x * 0.16, bed * 3.7, q.z * 0.16) * 0.3 + rough(q.x * 0.7, y * 0.9, q.z * 0.7) * 0.2; return point(q, edge ? 0.35 : Math.min(0.85, Math.max(0.42, d - 0.08)) - (j === rows ? 0.12 : 0), y);
  }));
  const normal = (i, j) => { const u = grid[Math.min(cols.length - 1, i + 1)][j].map((v, k) => v - grid[Math.max(0, i - 1)][j][k]), v = grid[i][Math.min(rows + 2, j + 1)].map((v, k) => v - grid[i][Math.max(0, j - 1)][k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, s = n[0] * cols[i].ox + n[2] * cols[i].oz + n[1] * 0.5 < 0 ? -1 : 1; return n.map((k) => (k / l) * s); }, normals = grid.map((c, i) => c.map((_, j) => normal(i, j)));
  for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j < rows + 2; j++) {
    const at = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], q = at.map(([a, b]) => grid[a][b]), n = [(cols[i].ox + cols[i + 1].ox) / 2, 0.8, (cols[i].oz + cols[i + 1].oz) / 2], s = stone.at(q[0][0], q[0][2]).color('#ffffff');
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) { // like Shape.tri, with a normal for each corner so the rock looks rounded
      const u = q[b].map((v, k) => v - q[a][k]), v = q[c].map((v, k) => v - q[a][k]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], order = f[0] * n[0] + f[1] * n[1] + f[2] * n[2] < 0 ? [a, c, b] : [a, b, c];
      for (const k of order) { const [ci, cj] = at[k]; s.p.push(...q[k]); s.n.push(...normals[ci][cj]); s.c.push(...s.rgb); s.info.push(cols[ci].s, q[k][1], ROCK); }
    }
  }
}

function flight(stone, world, f) {
  const [w, lo, hi] = f.slice(0, 3).map((v) => v / 100), p = []; for (let i = 3; i < f.length; i += 2) p.push([f[i] / 100, f[i + 1] / 100]); if (hi < lo) return flight(stone, world, [f[0], f[2], f[1], ...p.reverse().flatMap((q) => [q[0] * 100, q[1] * 100])]);
  const lens = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])), total = lens.reduce((a, b) => a + b, 0), count = Math.max(2, Math.round((hi - lo) / 0.165)), tread = total / count, half = w / 2; let done = 0;
  const level = (s) => lo + ((hi - lo) * s) / total;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i], ux = (p[i + 1][0] - ax) / lens[i], uz = (p[i + 1][1] - az) / lens[i], s0 = done, s1 = (done += lens[i]), at = (s, v, y) => [ax + ux * (s - s0) - uz * v, y, az + uz * (s - s0) + ux * v];
    const from = at(s0, 0, 0), to = at(s1, 0, 0); world.addDeck(from[0], level(s0), from[2], to[0], level(s1), to[2], w);
    for (let k = Math.max(0, Math.floor(s0 / tread + 1e-6)); k * tread < s1 - 1e-6; k++) {
      const a = Math.max(s0 - (i ? half * 0.4 : 0), k * tread), b = Math.min(s1, (k + 1) * tread), y = lo + ((k + 1) * (hi - lo)) / count, y0 = y - (hi - lo) / count; if (b - a < 0.02) continue;
      stone.face([at(a, -half, y), at(b, -half, y), at(b, half, y), at(a, half, y)], [0, 1, 0], STEP, '#b5a78e'); stone.face([at(a, -half, y - 0.05), at(a, half, y - 0.05), at(a, half, y), at(a, -half, y)], [-ux, 0, -uz], STEP, '#d8cdb4'); stone.face([at(a, -half, y0 - 0.25), at(a, half, y0 - 0.25), at(a, half, y - 0.05), at(a, -half, y - 0.05)], [-ux, 0, -uz], STEP, '#857a68');
    }
    for (const side of [-1, 1]) { // a stone kerb each side, with a steel handrail
      const v0 = side * half, v1 = side * (half + 0.28), y = (s) => level(s) + 0.28, out = [-uz * side, 0, ux * side];
      stone.face([at(s0, v0, y(s0) - 0.9), at(s1, v0, y(s1) - 0.9), at(s1, v0, y(s1)), at(s0, v0, y(s0))], out.map((k) => -k), ASHLAR, '#b79a70'); stone.face([at(s0, v1, y(s0) - 1.6), at(s1, v1, y(s1) - 1.6), at(s1, v1, y(s1)), at(s0, v1, y(s0))], out, ASHLAR, '#b79a70');
      stone.face([at(s0, v0, y(s0)), at(s1, v0, y(s1)), at(s1, v1, y(s1)), at(s0, v1, y(s0))], [0, 1, 0], STEP, '#c9b18a');
      for (const [s, m] of [[s0, -1], [s1, 1]]) stone.face([at(s, v0, y(s) - 1.2), at(s, v1, y(s) - 1.2), at(s, v1, y(s)), at(s, v0, y(s))], [ux * m, 0, uz * m], ASHLAR, '#b79a70');
      if (hi - lo < 0.9) continue;
      const v = side * (half + 0.14), r = 0.022, bar = (h) => { for (const [n, d0, e0, d1, e1] of [[[0, 1, 0], -r, r, r, r], [out, r * side, -r, r * side, r], [out.map((k) => -k), -r * side, -r, -r * side, r]]) stone.face([at(s0, v + d0, level(s0) + h + e0), at(s1, v + d0, level(s1) + h + e0), at(s1, v + d1, level(s1) + h + e1), at(s0, v + d1, level(s0) + h + e1)], n, METAL, '#33383a'); }; bar(1); bar(0.65);
      for (let k = 0, m = Math.max(1, Math.round(lens[i] / 1.8)); k <= m; k++) { const s = s0 + (lens[i] * k) / m, e = level(s); for (const n of [[ux, uz], [-ux, -uz], [-uz, ux], [uz, -ux]]) { const c = at(s, v, 0), t = [-n[1], n[0]], q = (g, h) => [c[0] + n[0] * r + t[0] * g * r, h, c[2] + n[1] * r + t[1] * g * r]; stone.face([q(-1, e + 0.2), q(1, e + 0.2), q(1, e + 1), q(-1, e + 1)], [n[0], 0, n[1]], METAL, '#33383a'); } }
    }
  }
}

/** Whether a point is on a staircase or right at its foot. */
export function onStairs(x, z) {
  return breaks.stairs.some((f) => {
    for (let i = 3; i + 3 < f.length; i += 2) { const [ax, az, bx, bz] = f.slice(i, i + 4).map((v) => v / 100), dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < f[0] / 200 + 0.8) return true; }
    return false;
  });
}

export function buildBreaks(stone, world) {
  for (const w of breaks.walls) wall(stone, world, w);
  for (const f of breaks.stairs) flight(stone, world, f);
}
