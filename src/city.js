// Builds the city's meshes from data/city.json and registers solids with the collision world.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { GRAIN, FACADE } from './surface.js';
import { dressStreets } from './street.js';
import { Forest } from './trees.js';
import { onApproach } from './landmarks.js';
import { buildTower, towerUniforms } from './towers.js';
import { ringArea, insideRings } from './world.js';
import { height, slope, drape, frontages, steep } from './ground.js';
import { Stone, buildBreaks, onStairs } from './cliffs.js';

const GRID = 250;
export const KERB = 0.14; // how far a road lies below the footpath
const m = (r) => r.map((v) => v / 10);
export const metres = (rings) => rings.map(m);
export const rand = (x, z, k = 0) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

/** Outer rings wind one way and holes the other, so walls know which way is outward. */
function wound(r, hole) {
  if (ringArea(r) > 0 !== hole) return r;
  const o = [];
  for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]);
  return o;
}

const TINTS = [
  ['#5d7c92', '#48677c', '#6f8f9c', '#3d5668', '#7c8c94', '#55707a'], // glass
  ['#b9b2a6', '#a39d95', '#c9c1b3', '#8f8b86', '#b5a797', '#d2ccc2'], // concrete
  ['#c9ae88', '#c2a57e', '#d6c09c', '#b89a72', '#dccbac'],            // Sydney sandstone
  ['#8a6050', '#99705c', '#765346', '#a5826c', '#d0c4b2'],            // brick and render
];

// ---------- materials ----------

const BUMP = (tangent) => `#include <normal_fragment_maps>
  { vec3 wn = inverseTransformDirection(normal, viewMatrix), T = ${tangent}, B = cross(wn, T);
    normal = normalize((viewMatrix * vec4(T * bump.x + B * bump.y + wn * bump.z, 0.)).xyz); }`;

export function facadeMaterial() {
  return lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'facade', (s) => {
    Object.assign(s.uniforms, towerUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 info; varying vec2 vWall; flat varying vec2 vKind; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = info.xy; vKind = info.zw; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec2 vWall; flat varying vec2 vKind; varying vec3 vN;\n${GRAIN}${FACADE}\nvoid main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfacade(diffuseColor.rgb, normalize(vN), normalize(vRay), skyVisible(vRay + cameraPosition, vN));')
      .replace('#include <normal_fragment_maps>', BUMP('normalize(vec3(-wn.z, 0., wn.x + 1e-5))'))
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;');
  });
}

// Each ground type: colour, relief and how glossy it is at a glancing angle.
const STREET_TURN = 'mat2(.9942, .1078, -.1078, .9942)'; // the CBD grid leans about six degrees
const GROUND = {
  pave: `vec2 u = ${STREET_TURN} * p / 3.1; col = texel(u, 1.) * 1.5 * (.8 + .45 * noise(p * .22)); float spot = smoothstep(.74, .8, noise(p * 2.6)), gum = smoothstep(.93, .97, noise(p * 9.3 + 3.)); col *= (1. - .22 * spot) * (1. - .35 * gum) * (1. - .3 * smoothstep(.5, .85, noise(p * .55 + 20.) * .6 + noise(p * 1.7) * .4)); bump = texelNormal(u, 1., .9); gloss = .55 - .3 * noise(p * .7);`,
  plaza: `vec2 u = ${STREET_TURN} * p / 3.6; col = mix(vec3(dot(texel(u, 1.), vec3(.4))), texel(u, 1.), .4) * vec3(2.5, 2.3, 2.05) * (.8 + .4 * noise(p * .2)); bump = texelNormal(u, 1., .7); gloss = .5;`,
  granite: `vec2 u = ${STREET_TURN} * p; vec3 t = texel(u / 3., 1.); vec2 g = u / vec2(1.2, .6); g.x += .5 * floor(g.y); vec2 id = floor(g), fw = fwidth(u) / vec2(1.2, .6); // Austral Black granite slabs
    float slab = cover(g.x, .992, fw.x) * cover(g.y, .985, fw.y); col = (vec3(dot(t, vec3(.33))) * .3 + .045) * vec3(1.02, 1., .99) * (.82 + .36 * hash(id)) * mix(.55, 1., slab) * (.88 + .24 * noise(p * .25)); bump = texelNormal(u / 3., 1., .5); gloss = .7;`,
  martin: `vec2 u = vec2(.994 * p.x + .1092 * p.y, -.1092 * p.x + .994 * p.y); vec3 t = texel(u / 3., 1.); vec2 g = u / vec2(.9, .45); g.x += .5 * floor(g.y); vec2 fw = fwidth(u) / vec2(.9, .45); // grey granite with darker bands across the slope
    float slab = cover(g.x, .99, fw.x) * cover(g.y, .98, fw.y), band = cover(u.x / 7.2, .14, fwidth(u.x) / 7.2); col = (vec3(dot(t, vec3(.33))) * 1.05 + .13) * mix(vec3(1.04, 1., .97), vec3(.56, .55, .56), band) * (.85 + .3 * hash(floor(g))) * mix(.62, 1., slab) * (.86 + .28 * noise(p * .2)); bump = texelNormal(u / 3., 1., .5); gloss = .55;`,
  mall: `float a = p.x + .0454 * p.y + 82.97, l = p.y, s = abs(a); vec2 u = vec2(a, l); vec3 t = texel(u / 3., 1.); vec2 g = u.yx / vec2(1.2, .6); g.x += .5 * floor(g.y); vec2 fw = fwidth(u.yx) / vec2(1.2, .6); // a dark runner down the middle, paler edges, one drain
    float slab = cover(g.x, .992, fw.x) * cover(g.y, .985, fw.y), aa = fwidth(a) + .01; vec3 shade = mix(vec3(.4, .4, .41), vec3(.95, .93, .9), smoothstep(5.5 - aa, 5.5 + aa, s)); shade = mix(shade, vec3(1.35, 1.27, 1.15), smoothstep(aa, 0., abs(s - 5.5) - .16)); shade = mix(shade, vec3(.62, .61, .61), step(s, 5.3) * smoothstep(.6, .7, hash(floor(g) + 3.)));
    col = (vec3(dot(t, vec3(.33))) * .75 + .1) * shade * (.86 + .28 * hash(floor(g))) * mix(.6, 1., slab) * (.88 + .24 * noise(p * .22)); float drain = smoothstep(aa, 0., s - .16); col = mix(col, vec3(.05, .048, .045) + .12 * step(.5, fract(l / .06 + sin(a * 30.) * .4)) * smoothstep(.06, .01, fwidth(l)), drain); bump = texelNormal(u / 3., 1., .5); gloss = .65;`,
  bed: `vec2 u = ${STREET_TURN} * p, g = u / vec2(.3, .15); g.x += .5 * floor(g.y); vec2 fw = fwidth(u) / vec2(.3, .15); // small granite setts between the rails
    float sett = cover(g.x, .95, fw.x) * cover(g.y, .9, fw.y); col = vec3(.115, .115, .122) * (.75 + .5 * hash(floor(g))) * mix(.6, 1., sett) * (.85 + .3 * noise(p * .3)); gloss = .5;`,
  ballast: `vec2 u = p / 1.3; vec3 t = texel(u, 3.), k = texel(u * 2.7 + .4, 1.); col = (vec3(dot(t, vec3(.33))) * .5 + vec3(dot(k, vec3(.33))) * .6 + .02) * vec3(1.03, .97, .9) * (.55 + .5 * noise(p * 5.) + .25 * noise(p * .3)); bump = texelNormal(u, 1., 1.8);`,
  road: `vec2 u = p / 5.; vec3 a = texel(u, 0.), b = texel(u * .37 + .3, 0.); col = mix(a, b, .4) * (.95 + .6 * noise(p * .16)); col *= 1. - .28 * smoothstep(.62, .7, noise(p * .09 + 40.)); bump = texelNormal(u * 1.7, 0., 1.6); gloss = .3;
    if (length(vRay) < 70.) { vec2 g = ${STREET_TURN} * p / vec2(3.4, 11.), id = floor(g), f = fract(g), aa = fwidth(g) + .003; float pick = hash(id + 7.); vec2 lo = vec2(hash(id), hash(id + 2.)) * .4, hi = lo + .3 + .3 * vec2(hash(id + 4.), hash(id + 5.)); // trenches dug up and patched, sealed at the edges
    vec2 e = min(f - lo, hi - f); float patched = step(.6, pick) * smoothstep(-aa.x, aa.x, e.x) * smoothstep(-aa.y, aa.y, e.y), seal = patched * (1. - smoothstep(.0, .018, e.x) * smoothstep(.0, .006, e.y)); col = mix(col, col * (pick > .8 ? .62 : 1.3), patched); col *= 1. - .45 * seal;
    float crack = abs(noise(p * .55) - .5) + abs(noise(p * 2.1 + 5.) - .5) * .25; col *= 1. - .5 * smoothstep(.016 + fwidth(crack), .004, crack) * smoothstep(.45, .7, noise(p * .13 + 60.)); } // tarred cracks here and there
    col *= .9 + .2 * smoothstep(.35, .6, noise(p * vec2(1.6, .12)));`,
  grass: `float n = noise(p * .12), dry = smoothstep(.5, .85, noise(p * .05 + 9.) * .6 + n * .5); vec3 t = texel(p / 2.4, 4.), far = texel(p * mat2(.8, .6, -.6, .8) / 13., 4.); col = mix(t, far, .35) * mix(vec3(1.05, .78, .8), vec3(2.1, 1.15, 1.2), dry); bump = texelNormal(p / 2.4, 4., 1.2);`,
  kerb: 'float joint = cover(dot(p, vec2(.107, .994)) / 1.2, .985, fwidth(p.y) / 1.2); col *= (.7 + .3 * joint) * (.65 + .5 * noise(p * 1.1) + .15 * noise(p * 9.)); gloss = .3;',
};

function groundMaterial(kind, color) {
  const mat = new THREE.MeshLambertMaterial({ color });
  return lit(mat, 'ground-' + kind, (s) => {
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${GRAIN}\nfloat gloss = 0.;\nvoid main() {`)
      .replace('#include <color_fragment>', `{ vec2 p = vRay.xz + cameraPosition.xz; vec3 col = diffuseColor.rgb; ${GROUND[kind]} ${kind === 'grass' ? '' : 'rough = clamp(1.02 - gloss * .8 - .22 * (dot(texel(p * .7, 0.), vec3(.33)) / .085 - 1.), .3, .96);'} diffuseColor.rgb = col; bump = mix(bump, vec3(0., 0., 1.), smoothstep(15., 90., length(vRay))); }`)
      .replace('#include <normal_fragment_maps>', BUMP('vec3(1., 0., 0.)'))
      .replace('#include <emissivemap_fragment>', `{ vec3 v = normalize(vRay), n = normalize(vec3(bump.x * .5, 1., -bump.y * .5)), r = reflect(v, n);
        float f = pow(1. - max(dot(-v, n), 0.), 5.) * gloss, vis = skyVisible(vRay + cameraPosition, vec3(0.));
        totalEmissiveRadiance += f * skyColor(vec3(r.x, abs(r.y), r.z)) * mix(.25, 1., vis); }`);
  });
}

function waterMaterial() {
  return lit(new THREE.MeshBasicMaterial({ color: 0x0b3040 }), 'water', (s) => {
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform sampler2D uMirror; uniform mat4 uMirrorAt; uniform float uMirrorOn;\nvoid main() {').replace('#include <color_fragment>', /* glsl */ `{
      vec2 p = vRay.xz + cameraPosition.xz; float dist = length(vRay), t = uTime * .8;
      vec3 v = vRay / dist;
      float calm = 1. / (1. + dist * .0035), e = .35;
      #define WAVE(q) (noise((q) * .16 + t * vec2(.22, .1)) * 1.6 + noise((q) * .55 - t * vec2(.2, .42)) * .55 + noise((q) * 1.7 + t * .8) * .16)
      float h = WAVE(p);
      vec3 n = normalize(vec3((h - WAVE(p + vec2(e, 0))) * calm, e * 1.5, (h - WAVE(p + vec2(0, e))) * calm));
      vec3 r = reflect(v, n); r.y = abs(r.y);
      float f = .04 + .96 * pow(1. - max(dot(-v, n), 0.), 4.); vec3 sky = skyView(r);
      if (uMirrorOn > .01) { vec4 at = uMirrorAt * vec4(vRay + cameraPosition, 1.); vec2 uv = at.xy / at.w, o = vec2(n.x * viewMatrix[0].x + n.z * viewMatrix[2].x, n.x * viewMatrix[0].z + n.z * viewMatrix[2].z) * vec2(.07, .16) * smoothstep(0., 40., dist); // the real city, bent by the waves
        vec3 seen = texture2D(uMirror, uv + o).rgb * .5 + texture2D(uMirror, uv + o * 1.7).rgb * .3 + texture2D(uMirror, uv + o * .4).rgb * .2; sky = mix(sky, seen, uMirrorOn); }
      vec3 deep = mix(vec3(.012, .1, .12), vec3(.004, .014, .03), uNight);
      diffuseColor.rgb = mix(deep, sky, min(f, .85)) + uSunColor * pow(max(dot(r, uSun), 0.), 260.) * 2.5 * (1. - uNight * .8);
    }`);
  });
}

// ---------- pieces ----------

export function mesh(shape, material, scene, { order = 0, cast = false, receive = true } = {}) {
  const o = new THREE.Mesh(shape.geometry(), material);
  o.renderOrder = order < 0 ? order + 20 : order; // the ground (negative) goes last, so nothing is shaded under a building that hides it
  o.castShadow = cast; o.receiveShadow = receive;
  o.matrixAutoUpdate = false;
  scene.add(o);
  return o;
}

function addGround(data, world, scene) {
  const stone = new Stone(), cliff = (q) => { const at = (k) => (q[0][k] + q[1][k] + q[2][k]) / 3; if (!world.isSolid(at(0), at(2), at(1) + 0.01, false)) stone.ground(q); }; // no need to draw what a wall hides
  buildBreaks(stone, world);
  const layers = [ // they tile the land without overlapping, so they can share the hills
    ['road', 'road', '#ffffff'], ['pave', 'pave', '#ffffff'], ['grass', 'grass', '#5f7a35'], ['plaza', 'plaza', '#ffffff'], ['kerb', 'kerb', '#74726e'], ['granite', 'granite', '#ffffff'], ['bed', 'bed', '#ffffff'], ['ballast', 'ballast', '#ffffff'], ['martin', 'martin', '#ffffff'], ['mall', 'mall', '#ffffff'],
  ];
  for (const [key, kind, color] of layers) {
    const mat = groundMaterial(kind, color), tiles = new Map();
    for (const rings of data[key]) {
      const r = metres(rings), id = Math.floor(r[0][0] / GRID / 2) + ',' + Math.floor(r[0][1] / GRID / 2);
      if (!tiles.has(id)) tiles.set(id, new Shape());
      tiles.get(id).flat(r, key === 'road' ? -KERB : 0);
      if (key === 'road') world.addHollow(r, KERB);
    }
    for (const t of tiles.values()) mesh(drape(t, { cliff }), mat, scene, { order: -6 });
  }
  stone.build(scene);
  const under = new Shape().color('#55544f'); // shows through hairline gaps
  for (const rings of data.land) under.flat(metres(rings), -0.5);
  mesh(drape(under, { tol: 0.35, least: 3, cliff: () => {} }), lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { order: -5.8 });
  const quay = new Shape().color('#6b5e4c');
  for (const rings of data.land) { const r = metres(rings); world.addLand(r); quay.walls(r, -5, 0, ringArea); }
  for (const rings of data.pontoons) quay.color('#5c6468').walls(metres(rings), -5, 0.02, ringArea); // floating wharves
  mesh(drape(quay), lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { order: -6 });

  const kerbs = new Shape().color('#6e6c68');
  for (const line of data.kerbLines) for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, az, bx, bz] = line.slice(i, i + 4).map((v) => v / 10);
    if (Math.hypot(bx - ax, bz - az) > 0.02) kerbs.quad([ax, -KERB, az], [bx, -KERB, bz], [bx, 0, bz], [ax, 0, az]);
  }
  mesh(drape(kerbs), lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), scene, { order: -5.5 });

  // broken centre lines
  const paint = new Shape(), road = 0.03 - KERB;
  for (const l of data.lanes) {
    let carry = 0;
    for (let i = 0; i + 3 < l.length; i += 2) {
      const ax = l[i] / 10, az = l[i + 1] / 10, dx = l[i + 2] / 10 - ax, dz = l[i + 3] / 10 - az, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
      let s = carry;
      for (; s + 3 < d; s += 9) {
        const x = ax + ux * s, z = az + uz * s, w = 0.08;
        paint.quad([x - uz * w, road, z + ux * w], [x + uz * w, road, z - ux * w], [x + ux * 3 + uz * w, road, z + uz * 3 - ux * w], [x + ux * 3 - uz * w, road, z + uz * 3 + ux * w], [0, 1, 0]);
      }
      carry = Math.max(0, s - d);
    }
  }
  for (const [x0, z0, x1, z1, zebra, single] of data.crossings) { // from the left kerb to the right one, seen by traffic running along t
    const ax = x0 / 10, az = z0 / 10, d = Math.hypot(x1 / 10 - ax, z1 / 10 - az), ux = (x1 / 10 - ax) / d, uz = (z1 / 10 - az) / d, tx = uz, tz = -ux, bar = (s0, s1, t0, t1) => { const P = (s, t) => [ax + ux * s + tx * t, road, az + uz * s + tz * t]; paint.quad(P(s0, t0), P(s1, t0), P(s1, t1), P(s0, t1), [0, 1, 0]); };
    if (zebra) for (let s = 0.35; s + 0.5 < d; s += 1.2) bar(s, s + 0.6, -1.8, 1.8);
    else for (const t of [-1.75, 1.6]) bar(0.15, d - 0.15, t, t + 0.15);
    const stop = zebra ? 2.7 : 2.9; if (single) bar(0.2, d - 0.2, -stop - 0.35, -stop); else if (d > 6) { bar(0.2, d / 2 - 0.1, -stop - 0.35, -stop); bar(d / 2 + 0.1, d - 0.2, stop, stop + 0.35); }
  }
  mesh(drape(paint, { tol: 0.015 }), lit(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20 }), 'marking', (s) => { // worn by tyres
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 g = vRay.xz + cameraPosition.xz; float w = noise(g * 1.1) * .5 + noise(g * 5.) * .3 + noise(g * 23.) * .2; diffuseColor.rgb = mix(vec3(.62, .61, .58), vec3(.09, .088, .085), smoothstep(.5, .72, w) * .8) * (.8 + .3 * noise(g * .6)); }');
  }), scene, { order: -1 });

  const water = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), waterMaterial());
  water.position.y = -1.6; water.renderOrder = 25; water.name = 'water'; // after the ground, so lens.js can ask whether any of it shows
  scene.add(water);
}

const CREAM = ['#d8c9ab', '#cbb48f', '#e0d6c2', '#c7b08a'];

/** The mouldings of Sydney's stone and brick buildings: a cornice under the parapet, and a string course above the shops. Shallow enough that the hero climbs past them. */
function trim(s, ring, b, street, top, seed, x, z) {
  const r = wound(ring, false), stone = b.s === 3 || b.s === 6 ? CREAM[Math.floor(seed * 4)] : b.c ?? TINTS[2][Math.floor(rand(x, z) * 5)], drop = b.t > 14 ? 1.5 : 0.75, bands = [[top - drop, 0.27, 0.5]]; if (b.t > 12) bands.push([street + 4.55, 0.15, 0.32]); if (b.t > 24) bands.push([top - drop - 4.3, 0.14, 0.3]);
  s.color(stone, 0.98); bands.push([top - 0.16, 0.07, 0.17]);
  for (let i = 0; i < r.length; i += 2) {
    const ax = r[i], az = r[i + 1], bx = r[(i + 2) % r.length], bz = r[(i + 3) % r.length], d = Math.hypot(bx - ax, bz - az); if (d < 2.5) continue;
    const n = [(bz - az) / d, 0, -(bx - ax) / d], ux = (bx - ax) / d, uz = (bz - az) / d;
    for (const [y, out, tall] of bands) { const P = (e, o, h) => [ax + ux * (e ? d + o * 0.98 : -o * 0.98) + n[0] * o, h, az + uz * (e ? d + o * 0.98 : -o * 0.98) + n[2] * o], I = (p) => [p[0] + p[2], p[1], 9, seed], q = (A, B, C, D, m) => s.quad(A, B, C, D, m, [A, B, C, D].map(I)); q(P(0, 0.02, y - out * 0.6), P(1, 0.02, y - out * 0.6), P(1, out, y), P(0, out, y), [n[0] * 0.6, -0.8, n[2] * 0.6]); q(P(0, out, y), P(1, out, y), P(1, out, y + tall), P(0, out, y + tall), n); q(P(0, 0, y + tall), P(1, 0, y + tall), P(1, out, y + tall), P(0, out, y + tall), [0, 1, 0]); }
  }
}

function addBuildings(data, world, scene) {
  const chunks = new Map(), material = facadeMaterial();
  world.roofs = {};
  for (const b of data.buildings.slice().sort((p, q) => p.b - q.b)) { // from the ground up, so upper storeys can rest on lower ones
    const rings = metres(b.r), [x, z] = rings[0], seed = rand(x, z), tints = b.c ? [b.c] : TINTS[b.s === 4 ? 2 : b.s > 4 ? 1 : b.s], outer = rings[0];
    let lo = Infinity, hi = -Infinity, mean = 0;
    for (let i = 0; i < outer.length; i += 2) for (const t of [0, 0.5]) { const h = height(outer[i] + (outer[(i + 2) % outer.length] - outer[i]) * t, outer[i + 1] + (outer[(i + 3) % outer.length] - outer[i + 1]) * t); lo = Math.min(lo, h); hi = Math.max(hi, h); mean += h / outer.length; }
    const raised = b.b > 0, top = b.y?.[1] ?? Math.max(mean + b.t, hi + Math.min(b.t, 4)), small = b.t < 6;
    let base = b.y?.[0] ?? (raised ? mean + b.b : lo - 1.5);
    if (raised) { let rest = base; for (let i = 0; i < outer.length; i += 2) { const f = world.floorAt(outer[i] * 0.9 + (outer[(i + outer.length / 2 & ~1) % outer.length]) * 0.1, outer[i + 1] * 0.9 + outer[(i + outer.length / 2 & ~1) % outer.length + 1] * 0.1, base); if (f > base - 3) rest = Math.min(rest, f); } base = rest; } // on a slope the parts of one building don't quite meet
    if (!b.h) world.addPrism(rings, base, top);
    const hall = data.marks.halls[b.n], byHand = b.s === 4 && hall && Math.hypot(hall[0] / 10 - x, hall[1] / 10 - z) < 150; // two buildings share a name in the map data
    if (b.n && (!hall || byHand)) world.roofs[b.n] = Math.max(world.roofs[b.n] ?? 0, top);
    const id = Math.floor(x / GRID) + ',' + Math.floor(z / GRID);
    if (!chunks.has(id)) chunks.set(id, new Shape(4));
    const s = chunks.get(id).color(tints[Math.floor(seed * tints.length)], 0.88 + rand(x, z, 2) * 0.24), above = hi + 4.5;
    if (b.h && buildTower(s, world, b, outer, base, raised ? mean : hi, seed)) continue;
    const terrace = b.v && b.p, levels = Math.max(1, Math.round((b.t - 1.5) / 3.7)), cell = b.s === 3 ? [2.8, 3.5] : [3.1, 4.1]; // the front of a house: its windows line up with its own width and floors
    if (b.v) (world.terraces ??= []).push({ v: b.v, top, levels, hex: b.c, brick: b.s === 3, door: !!b.p });
    const dressed = !terrace && (b.s > 1 && b.s < 5 || b.s === 6) && !raised && b.t > 7 && b.t < 60, rest = (top - (raised ? mean : hi)) % (b.s === 5 ? 3.95 : 3.7),
      parapet = dressed ? (b.t > 14 ? 1.5 : 0.75) : (b.s === 1 || b.s === 5) && !small && !b.p && rest < 2.5 ? rest + 0.35 : 0; // an office's top floor is never cut through its windows
    rings.forEach((ring, k) => {
      const r = wound(ring, k > 0);
      let run = 0;
      for (let i = 0; i < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[(i + 2) % r.length], bz = r[(i + 3) % r.length], d = Math.hypot(bx - ax, bz - az);
        if (d < 0.05) continue;
        const bays = Math.max(1, Math.round(d / 2.5)), n = [(bz - az) / d, 0, -(bx - ax) / d], wall = (t0, t1, y0, y1, zero, plain) => {
          if (parapet && y1 > top - parapet + 0.01 && y0 < top - parapet) { wall(t0, t1, y0, top - parapet, zero, plain); y0 = top - parapet; } // zero: where this stretch counts its storeys from
          if (y1 - y0 < 0.02) return;
          const bare = parapet && y0 >= top - parapet - 0.01, P = (t, y) => [ax + (bx - ax) * t, y, az + (bz - az) * t], I = terrace ? (t, y) => [(t * bays - 0.29) * cell[0], ((y - top + 0.8) / 3.7 + levels - 0.16) * cell[1], b.s + 0.25, seed] : (t, y) => [run + d * t, y - zero, bare ? 9 : b.s + (plain ? 0.25 : 0), seed];
          s.quad(P(t0, y0), P(t1, y0), P(t1, y1), P(t0, y1), n, [I(t0, y0), I(t1, y0), I(t1, y1), I(t0, y1)]);
        };
        if (raised) wall(0, 1, base, top, mean, true);
        else if (b.s === 4 && b.n !== 'Queen Victoria Building' && b.n !== 'Strand Arcade') { wall(0, 1, base, hi, hi - 20, true); wall(0, 1, hi, top, hi - 6.2, true); } // no shops
        else if (small || b.p) wall(0, 1, base, top, small ? mean - 4.5 : hi - 4.1, true);
        else {
          for (const [t0, t1, level] of frontages(ax, az, bx, bz)) { wall(t0, t1, base, Math.min(top, level + 4.5), level); wall(t0, t1, level + 4.5, Math.min(top, above), hi, true); }
          wall(0, 1, above, top, hi, true);
        }
        run += d;
      }
    });
    if (dressed) trim(s, rings[0], b, hi, top, seed, x, z);
    s.color(b.s === 3 || b.s === 6 || b.s === 8 ? '#8a5f4c' : '#8b8a86', 0.8 + seed * 0.35);
    s.flat(rings, top, [x, z, 9, seed]);
    const area = Math.abs(ringArea(rings[0]));
    if (b.t > 22 && area > 250 && rings.length === 1 && b.s !== 4) { // plant room, inset from the edge
      let cx = 0, cz = 0; const r = rings[0], n = r.length / 2;
      for (let i = 0; i < r.length; i += 2) { cx += r[i] / n; cz += r[i + 1] / n; }
      const inset = (k) => r.map((v, i) => (i % 2 ? cz : cx) + (v - (i % 2 ? cz : cx)) * k), fits = (q) => q.every((_, i) => i % 2 || [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].every((t) => insideRings(rings, q[i] + (q[(i + 2) % q.length] - q[i]) * t, q[i + 1] + (q[(i + 3) % q.length] - q[i + 1]) * t)));
      const k = [0.5, 0.38, 0.26].find((v) => fits(inset(v))); if (!k) continue; // no room on an L-shaped roof
      const inner = [inset(k)], h = 3 + seed * 4; world.addPrism(inner, top, top + h);
      const before = s.p.length / 3;
      s.color('#77787a', 0.8 + seed * 0.4);
      const save = s.infoSize; s.infoSize = 0; s.walls(inner, top, top + h, ringArea); s.infoSize = save;
      for (let i = before; i < s.p.length / 3; i++) s.info.push(s.p[i * 3] + s.p[i * 3 + 2], s.p[i * 3 + 1], 9, seed);
      s.flat(inner, top + h, [x, z, 9, seed]);
    }
  }
  for (const s of chunks.values()) mesh(s, material, scene, { cast: true });

  const far = new Shape(4);
  for (const b of data.far) {
    const r = wound(m(b.r), false), seed = rand(r[0], r[1]), style = b.t > 45 ? (seed < 0.5 ? 0 : 1) : seed < 0.5 ? 3 : 1;
    far.color(TINTS[style][Math.floor(seed * 5)]);
    const sign = 1, g = height(r[0], r[1]);
    for (let i = 0; i < 8; i += 2) {
      const ax = r[i], az = r[i + 1], bx = r[(i + 2) % 8], bz = r[(i + 3) % 8], d = Math.hypot(bx - ax, bz - az);
      far.quad([ax, g - 8, az], [bx, g - 8, bz], [bx, g + b.t, bz], [ax, g + b.t, az], [((bz - az) / d) * sign, 0, (-(bx - ax) / d) * sign],
        [[0, -3, style + 0.25, seed], [d, -3, style + 0.25, seed], [d, 5 + b.t, style + 0.25, seed], [0, 5 + b.t, style + 0.25, seed]]);
    }
    far.color(seed < 0.6 ? '#9a5a42' : '#8b8a86').flat([r], g + b.t, [0, 0, 9, seed]);
  }
  mesh(far, material, scene, { receive: false });
  const shore = new Shape();
  shore.color('#8d8a7c'); for (const r of data.farLand) shore.flat(metres(r), -0.02);
  shore.color('#6b5c48'); for (const r of data.farLand) shore.walls(metres(r), -4, 0, ringArea);
  mesh(drape(shore, { tol: 1.2, longest: 400 }), lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { order: -7, receive: false });
  const parks = new Shape().color('#4e6b36');
  for (const r of data.farPark) parks.flat(metres(r), 0.6);
  mesh(drape(parks, { tol: 0.6, longest: 400 }), lit(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 })), scene, { order: -6.5, receive: false });
}

/** Raised roads start from the ground; by bridge height they no longer follow it. */
export function deckHeight(x, z, up) {
  const g = height(x, z), k = Math.min(1, Math.max(0, (up - 10) / 42)), y = up + g * (1 - k * k * (3 - 2 * k));
  return up > 0.3 ? Math.max(y, g + Math.min(up, 1)) : y;
}

function addDecks(data, world, scene) {
  const s = new Shape(), posts = [];
  for (const { p, w, k } of data.decks) {
    let since = 15;
    for (let i = 0; i + 5 < p.length; i += 3) {
      const [ax, az, ay, bx, bz, by] = p.slice(i, i + 6).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az);
      if (d < 0.1) continue;
      const nx = (-(bz - az) / d) * (w / 2), nz = ((bx - ax) / d) * (w / 2), y0 = deckHeight(ax, az, ay) + 0.05, y1 = deckHeight(bx, bz, by) + 0.05;
      if (onApproach(ax, az, y0) && onApproach(bx, bz, y1)) continue;
      world.addDeck(ax, y0, az, bx, y1, bz, w); if (k) continue; // Pyrmont Bridge is drawn in darling.js
      const L0 = [ax + nx, az + nz], R0 = [ax - nx, az - nz], L1 = [bx + nx, bz + nz], R1 = [bx - nx, bz - nz], v = (q, y) => [q[0], y, q[1]];
      s.color('#54555a').quad(v(L0, y0), v(R0, y0), v(R1, y1), v(L1, y1), [0, 1, 0]);
      s.color('#a8a296').quad(v(L0, y0 - 1.1), v(R0, y0 - 1.1), v(R1, y1 - 1.1), v(L1, y1 - 1.1), [0, -1, 0]);
      const o = [nx / (w / 2), 0, nz / (w / 2)], q = o.map((k) => -k);
      s.quad(v(L0, y0 - 1.1), v(L1, y1 - 1.1), v(L1, y1 + 0.15), v(L0, y0 + 0.15), o);
      s.quad(v(R0, y0 - 1.1), v(R1, y1 - 1.1), v(R1, y1 + 0.15), v(R0, y0 + 0.15), q);
      since += d;
      if (ay > 4.5 && since > 28) { posts.push([ax, y0, az, Math.atan2(nx, nz), height(ax, az) - 1]); since = 0; }
    }
  }
  for (const [x, y, z, a, g] of posts) s.color('#a8a296').box(x, g, z, 1.4, y - 1 - g, 2.6, a);
  mesh(s, lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { cast: true });
}

// ---------- instanced street furniture ----------

/** Instances in 125 m tiles, standing on the ground. With `track`, each source item learns its [mesh, index] so it can be changed later. */
export function scatter(scene, geometry, material, spots, { reach = 420, cast = true, track, source, tilt = false, from = 0 } = {}) {
  const up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();
  const tiles = new Map(), o = new THREE.Object3D(), tint = new THREE.Color();
  spots.forEach((s, n) => { const id = Math.floor(s.x / 125) + ',' + Math.floor(s.z / 125); (tiles.get(id) ?? tiles.set(id, []).get(id)).push([s, n]); });
  const out = [];
  for (const list of tiles.values()) {
    const im = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach(([s, n], i) => {
      o.position.set(s.x, (s.y ?? 0) + height(s.x, s.z), s.z); o.rotation.set(0, s.turn ?? 0, 0);
      if (tilt) o.quaternion.premultiply(turn.setFromUnitVectors(up, new THREE.Vector3(...slope(s.x, s.z)))); // lie flat on the hill
      o.scale.setScalar(s.size ?? 1); if (s.wide) { o.scale.x *= s.wide; o.scale.z *= s.wide; } o.updateMatrix();
      if (track) source[n][track] = [im, i];
      im.setMatrixAt(i, o.matrix);
      if (s.tint) im.setColorAt(i, tint.set(s.tint));
    });
    im.castShadow = cast; im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.reach = reach; im.userData.from = from;
    scene.add(im); out.push(im);
  }
  return out;
}

export function buildCity(data, world, scene) {
  world.bounds = m(data.bounds);
  for (const k of ['trees', 'lamps', 'benches', 'bins', 'signals']) data[k] = data[k].filter(([x, z]) => !steep(x / 10, z / 10, 1, 1) && !onStairs(x / 10, z / 10)); // nothing hangs off a cliff or blocks a staircase
  addGround(data, world, scene);
  addBuildings(data, world, scene);
  addDecks(data, world, scene);
  const forest = new Forest(data, world, scene), street = dressStreets(data, scene, forest.trees, world), culled = [...forest.culled, ...street.culled];
  return {
    /** Hide small things that are too far away to matter, and pick the level of detail. */
    cull(eye, night, detail = 1) {
      for (const o of culled) { const d = o.boundingSphere.center.distanceTo(eye) / detail, { from, reach } = o.userData; o.visible = d >= from && d < (reach === 1000 ? 1000 / detail : reach); }
      if (!night) for (const o of street.glow) o.visible = false;
      street.shops(eye); forest.update(eye);
    },
  };
}
