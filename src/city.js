// Builds the city's meshes from data/city.json and registers solids with the collision world.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { GRAIN, FACADE } from './surface.js';
import { dressStreet } from './street.js';
import { ringArea } from './world.js';

const GRID = 250, KERB = 0.14;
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

function facadeMaterial() {
  return lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'facade', (s) => {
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
  pave: `vec2 u = ${STREET_TURN} * p / 3.1; col = texel(u, 1.) * 1.5 * (.8 + .45 * noise(p * .22)); float spot = smoothstep(.74, .8, noise(p * 2.6)); col *= 1. - .22 * spot; bump = texelNormal(u, 1., .9); gloss = .55 - .3 * noise(p * .7);`,
  plaza: `vec2 u = ${STREET_TURN} * p / 3.6; col = mix(vec3(dot(texel(u, 1.), vec3(.4))), texel(u, 1.), .4) * vec3(2.5, 2.3, 2.05) * (.8 + .4 * noise(p * .2)); bump = texelNormal(u, 1., .7); gloss = .5;`,
  road: 'vec2 u = p / 5.; vec3 a = texel(u, 0.), b = texel(u * .37 + .3, 0.); col = mix(a, b, .4) * (.95 + .6 * noise(p * .16)); col *= 1. - .28 * smoothstep(.62, .7, noise(p * .09 + 40.)); bump = texelNormal(u * 1.7, 0., 1.6); gloss = .3;',
  grass: 'float n = noise(p * .12), f = noise(p * 5.) * .6 + noise(p * 17.) * .4; col *= .55 + .45 * n + .5 * f; col.r *= 1. + .25 * noise(p * .05);',
  kerb: 'float joint = cover(dot(p, vec2(.107, .994)) / 1.2, .985, fwidth(p.y) / 1.2); col *= (.7 + .3 * joint) * (.65 + .5 * noise(p * 1.1) + .15 * noise(p * 9.)); gloss = .3;',
};

function groundMaterial(kind, color) {
  const mat = new THREE.MeshLambertMaterial({ color });
  if (kind === 'grass' || kind === 'plaza' || kind === 'kerb') { mat.depthTest = false; mat.depthWrite = false; }
  return lit(mat, 'ground-' + kind, (s) => {
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${GRAIN}\nfloat gloss = 0.;\nvoid main() {`)
      .replace('#include <color_fragment>', `{ vec2 p = vRay.xz + cameraPosition.xz; vec3 col = diffuseColor.rgb; ${GROUND[kind]} diffuseColor.rgb = col; bump = mix(bump, vec3(0., 0., 1.), smoothstep(15., 90., length(vRay))); }`)
      .replace('#include <normal_fragment_maps>', BUMP('vec3(1., 0., 0.)'))
      .replace('#include <emissivemap_fragment>', `{ vec3 v = normalize(vRay), n = normalize(vec3(bump.x * .5, 1., -bump.y * .5)), r = reflect(v, n);
        float f = pow(1. - max(dot(-v, n), 0.), 5.) * gloss, vis = skyVisible(vRay + cameraPosition, vec3(0.));
        totalEmissiveRadiance += f * skyColor(vec3(r.x, abs(r.y), r.z)) * mix(.25, 1., vis); }`);
  });
}

function waterMaterial() {
  return lit(new THREE.MeshBasicMaterial({ color: 0x0b3040 }), 'water', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', /* glsl */ `{
      vec2 p = vRay.xz + cameraPosition.xz; float dist = length(vRay), t = uTime * .8;
      vec3 v = vRay / dist;
      float calm = 1. / (1. + dist * .0035), e = .35;
      #define WAVE(q) (noise((q) * .16 + t * vec2(.22, .1)) * 1.6 + noise((q) * .55 - t * vec2(.2, .42)) * .55 + noise((q) * 1.7 + t * .8) * .16)
      float h = WAVE(p);
      vec3 n = normalize(vec3((h - WAVE(p + vec2(e, 0))) * calm, e * 1.5, (h - WAVE(p + vec2(0, e))) * calm));
      vec3 r = reflect(v, n); r.y = abs(r.y);
      float f = .04 + .96 * pow(1. - max(dot(-v, n), 0.), 4.);
      vec3 deep = mix(vec3(.012, .1, .12), vec3(.004, .014, .03), uNight);
      diffuseColor.rgb = mix(deep, skyColor(r), min(f, .85)) + uSunColor * pow(max(dot(r, uSun), 0.), 260.) * 2.5 * (1. - uNight * .8);
    }`);
  });
}

// ---------- pieces ----------

export function mesh(shape, material, scene, { order = 0, cast = false, receive = true } = {}) {
  const o = new THREE.Mesh(shape.geometry(), material);
  o.renderOrder = order; o.castShadow = cast; o.receiveShadow = receive;
  o.matrixAutoUpdate = false;
  scene.add(o);
  return o;
}

function addGround(data, world, scene) {
  const layers = [
    ['road', 'road', '#ffffff', -7], ['pave', 'pave', '#ffffff', -6], ['grass', 'grass', '#5f7a35', -5], ['plaza', 'plaza', '#ffffff', -4],
    ['kerb', 'kerb', '#74726e', -2],
  ];
  for (const [key, kind, color, order] of layers) {
    const mat = groundMaterial(kind, color), tiles = new Map();
    for (const rings of data[key]) {
      const r = metres(rings), id = Math.floor(r[0][0] / GRID / 2) + ',' + Math.floor(r[0][1] / GRID / 2);
      if (!tiles.has(id)) tiles.set(id, new Shape());
      tiles.get(id).flat(r, key === 'road' ? -KERB : 0);
      if (key === 'road') world.addHollow(r, KERB);
    }
    for (const t of tiles.values()) mesh(t, mat, scene, { order });
  }
  const quay = new Shape().color('#8f7a5e');
  for (const rings of data.land) { const r = metres(rings); world.addLand(r); quay.walls(r, -5, 0, ringArea); }
  mesh(quay, lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { order: -6 });

  const kerbs = new Shape().color('#6e6c68');
  for (const line of data.kerbLines) for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, az, bx, bz] = line.slice(i, i + 4).map((v) => v / 10);
    if (Math.hypot(bx - ax, bz - az) > 0.02) kerbs.quad([ax, -KERB, az], [bx, -KERB, bz], [bx, 0, bz], [ax, 0, az]);
  }
  mesh(kerbs, lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), scene, { order: -5.5 });

  // broken centre lines
  const paint = new Shape(), road = 0.01 - KERB;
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
  for (const l of data.trams) for (let i = 0; i + 3 < l.length; i += 2) { // light-rail tracks
    const ax = l[i] / 10, az = l[i + 1] / 10, bx = l[i + 2] / 10, bz = l[i + 3] / 10, d = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / d, nz = (bx - ax) / d;
    paint.color('#5a5a5e');
    for (const o of [-0.72, 0.72]) paint.quad([ax + nx * (o - 0.06), 0, az + nz * (o - 0.06)], [ax + nx * (o + 0.06), 0, az + nz * (o + 0.06)], [bx + nx * (o + 0.06), 0, bz + nz * (o + 0.06)], [bx + nx * (o - 0.06), 0, bz + nz * (o - 0.06)], [0, 1, 0]);
  }
  mesh(paint, lit(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })), scene, { order: -1 });

  const water = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), waterMaterial());
  water.position.y = -1.6; water.renderOrder = -8;
  scene.add(water);
}

function addBuildings(data, world, scene) {
  const chunks = new Map(), material = facadeMaterial();
  for (const b of data.buildings) {
    const rings = metres(b.r), [x, z] = rings[0], seed = rand(x, z), tints = TINTS[b.s];
    world.addPrism(rings, b.b, b.t);
    const id = Math.floor(x / GRID) + ',' + Math.floor(z / GRID);
    if (!chunks.has(id)) chunks.set(id, new Shape(4));
    const s = chunks.get(id).color(tints[Math.floor(seed * tints.length)], 0.88 + rand(x, z, 2) * 0.24);
    rings.forEach((ring, k) => {
      const r = wound(ring, k > 0), sign = 1;
      let run = 0;
      for (let i = 0; i < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[(i + 2) % r.length], bz = r[(i + 3) % r.length], d = Math.hypot(bx - ax, bz - az);
        if (d < 0.05) continue;
        const info = (u, v) => [u, v, b.s, seed];
        s.quad([ax, b.b, az], [bx, b.b, bz], [bx, b.t, bz], [ax, b.t, az], [((bz - az) / d) * sign, 0, (-(bx - ax) / d) * sign],
          [info(run, b.b), info(run + d, b.b), info(run + d, b.t), info(run, b.t)]);
        run += d;
      }
    });
    s.color(b.s === 3 ? '#8a5f4c' : '#8b8a86', 0.8 + seed * 0.35);
    s.flat(rings, b.t, [x, z, 9, seed]);
    const area = Math.abs(ringArea(rings[0]));
    if (b.t > 22 && area > 250 && rings.length === 1) { // plant room, inset from the edge
      let cx = 0, cz = 0; const r = rings[0], n = r.length / 2;
      for (let i = 0; i < r.length; i += 2) { cx += r[i] / n; cz += r[i + 1] / n; }
      const inner = [r.map((v, i) => (i % 2 ? cz : cx) + (v - (i % 2 ? cz : cx)) * 0.5)], h = 3 + seed * 4;
      const before = s.p.length / 3;
      s.color('#77787a', 0.8 + seed * 0.4);
      const save = s.infoSize; s.infoSize = 0; s.walls(inner, b.t, b.t + h, ringArea); s.infoSize = save;
      for (let i = before; i < s.p.length / 3; i++) s.info.push(s.p[i * 3] + s.p[i * 3 + 2], s.p[i * 3 + 1], 9, seed);
      s.flat(inner, b.t + h, [x, z, 9, seed]);
    }
  }
  for (const s of chunks.values()) mesh(s, material, scene, { cast: true });

  const far = new Shape(4);
  for (const b of data.far) {
    const r = wound(m(b.r), false), seed = rand(r[0], r[1]), style = b.t > 45 ? (seed < 0.5 ? 0 : 1) : seed < 0.5 ? 3 : 1;
    far.color(TINTS[style][Math.floor(seed * 5)]);
    const sign = 1;
    for (let i = 0; i < 8; i += 2) {
      const ax = r[i], az = r[i + 1], bx = r[(i + 2) % 8], bz = r[(i + 3) % 8], d = Math.hypot(bx - ax, bz - az);
      far.quad([ax, 0, az], [bx, 0, bz], [bx, b.t, bz], [ax, b.t, az], [((bz - az) / d) * sign, 0, (-(bx - ax) / d) * sign],
        [[0, 5, style, seed], [d, 5, style, seed], [d, 5 + b.t, style, seed], [0, 5 + b.t, style, seed]]);
    }
    far.color(seed < 0.6 ? '#9a5a42' : '#8b8a86').flat([r], b.t, [0, 0, 9, seed]);
  }
  mesh(far, material, scene, { receive: false });
  const shore = new Shape();
  shore.color('#8d8a7c'); for (const r of data.farLand) shore.flat(metres(r), -0.02);
  shore.color('#6b5c48'); for (const r of data.farLand) shore.walls(metres(r), -4, 0, ringArea);
  mesh(shore, lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { order: -7, receive: false });
  const parks = new Shape().color('#4e6b36');
  for (const r of data.farPark) parks.flat(metres(r), -0.02);
  mesh(parks, lit(new THREE.MeshLambertMaterial({ vertexColors: true, depthTest: false, depthWrite: false })), scene, { order: -6.5, receive: false });
}

function addDecks(data, world, scene) {
  const s = new Shape(), posts = [];
  for (const { p, w } of data.decks) {
    let since = 15;
    for (let i = 0; i + 5 < p.length; i += 3) {
      const [ax, az, ay, bx, bz, by] = p.slice(i, i + 6).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az);
      if (d < 0.1) continue;
      const nx = (-(bz - az) / d) * (w / 2), nz = ((bx - ax) / d) * (w / 2), y0 = ay + 0.05, y1 = by + 0.05;
      world.addDeck(ax, y0, az, bx, y1, bz, w);
      const L0 = [ax + nx, az + nz], R0 = [ax - nx, az - nz], L1 = [bx + nx, bz + nz], R1 = [bx - nx, bz - nz], v = (q, y) => [q[0], y, q[1]];
      s.color('#54555a').quad(v(L0, y0), v(R0, y0), v(R1, y1), v(L1, y1), [0, 1, 0]);
      s.color('#a8a296').quad(v(L0, y0 - 1.1), v(R0, y0 - 1.1), v(R1, y1 - 1.1), v(L1, y1 - 1.1), [0, -1, 0]);
      const o = [nx / (w / 2), 0, nz / (w / 2)], q = o.map((k) => -k);
      s.quad(v(L0, y0 - 1.1), v(L1, y1 - 1.1), v(L1, y1 + 0.15), v(L0, y0 + 0.15), o);
      s.quad(v(R0, y0 - 1.1), v(R1, y1 - 1.1), v(R1, y1 + 0.15), v(R0, y0 + 0.15), q);
      since += d;
      if (ay > 4.5 && since > 28) { posts.push([ax, ay, az, Math.atan2(nx, nz)]); since = 0; }
    }
  }
  for (const [x, y, z, a] of posts) s.color('#a8a296').box(x, 0, z, 1.4, y - 1, 2.6, a);
  mesh(s, lit(new THREE.MeshLambertMaterial({ vertexColors: true })), scene, { cast: true });
}

function addAwnings(data, scene, dressed) {
  const s = new Shape(), colors = ['#3f4a45', '#5b3a34', '#2f3d4d', '#6b665c', '#474747', '#7a2f2a', '#31524a'];
  for (const a of data.awnings) {
    const [ax, az, bx, bz, ox, oz] = a.map((v) => v / 10), l = Math.hypot(ox, oz), n = [ox / l, 0, oz / l], y = 3.7 + rand(ax, az) * 0.5;
    if (dressed((ax + bx) / 2, (az + bz) / 2)) continue;
    s.color(colors[Math.floor(rand(ax, az, 4) * colors.length)]);
    s.quad([ax, y + 0.4, az], [bx, y + 0.4, bz], [bx + ox, y + 0.3, bz + oz], [ax + ox, y + 0.3, az + oz], [0, 1, 0]);
    s.quad([ax + ox, y - 0.15, az + oz], [bx + ox, y - 0.15, bz + oz], [bx + ox, y + 0.3, bz + oz], [ax + ox, y + 0.3, az + oz], n);
    s.color('#d8d0c0').quad([ax, y - 0.1, az], [bx, y - 0.1, bz], [bx + ox, y - 0.15, bz + oz], [ax + ox, y - 0.15, az + oz], [0, -1, 0]);
  }
  mesh(s, lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), scene, { cast: true });
}

// ---------- instanced street furniture ----------

function blob(shape, x, y, z, r, squash, hex, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
  const at = (i) => {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.82 + 0.34 * rand(Math.round(v[0] * 50) + seed, Math.round(v[1] * 50) + Math.round(v[2] * 50) * 7);
    return [x + v[0] * k, y + v[1] * k * squash, z + v[2] * k];
  };
  for (let i = 0; i < p.count; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2);
    shape.color(hex, 0.62 + 0.5 * Math.min(1, Math.max(0, ((a[1] + b[1] + c[1]) / 3 - y) / r + 0.5)));
    shape.tri(a, b, c);
  }
}

export function scatter(scene, geometry, material, spots, { reach = 420, cast = true } = {}) {
  const tiles = new Map(), o = new THREE.Object3D(), tint = new THREE.Color();
  for (const s of spots) { const id = Math.floor(s.x / 125) + ',' + Math.floor(s.z / 125); (tiles.get(id) ?? tiles.set(id, []).get(id)).push(s); }
  const out = [];
  for (const list of tiles.values()) {
    const im = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((s, i) => {
      o.position.set(s.x, s.y ?? 0, s.z); o.rotation.y = s.turn ?? 0; o.scale.setScalar(s.size ?? 1); o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      if (s.tint) im.setColorAt(i, tint.set(s.tint));
    });
    im.castShadow = cast; im.receiveShadow = true;
    im.computeBoundingSphere();
    im.userData.reach = reach;
    scene.add(im); out.push(im);
  }
  return out;
}

function addFurniture(all, scene, dressed) {
  const plain = (l) => l.filter(([x, z]) => !dressed(x / 10, z / 10)), data = { ...all, trees: plain(all.trees), lamps: plain(all.lamps), signals: plain(all.signals) };
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const tree = new Shape();
  tree.color('#6b5543').box(0, 0, 0, 0.5, 3.4, 0.5, 0, 0.6);
  blob(tree, 0, 5.6, 0, 2.7, 0.85, '#ffffff', 1); blob(tree, 1.5, 4.6, 0.6, 1.8, 0.8, '#ffffff', 2); blob(tree, -1.3, 4.9, -0.8, 1.9, 0.8, '#ffffff', 3);
  const greens = ['#5f8a3c', '#4d7a36', '#6f9444', '#7d9a4a', '#44703a'];
  const trees = data.trees.map(([x, z]) => {
    const r = rand(x, z);
    return { x: x / 10, z: z / 10, turn: r * 6.28, size: 0.8 + rand(x, z, 1) * 0.9, tint: r > 0.93 ? '#8e76c8' : greens[Math.floor(r * 5.3) % 5] };
  });
  const lamp = new Shape().color('#2f3336');
  lamp.box(0, 0, 0, 0.26, 0.7, 0.26).box(0, 0.7, 0, 0.12, 5.6, 0.12).box(0, 6.2, 0.7, 0.1, 0.1, 1.6);
  const head = new Shape().color('#fff2d8').box(0, 6.05, 1.35, 0.3, 0.12, 0.7);
  const lamps = data.lamps.map(([x, z, a]) => ({ x: x / 10, z: z / 10, turn: (a * Math.PI) / 180 }));
  const bench = new Shape().color('#75573f').box(0, 0.42, 0, 1.7, 0.07, 0.5).box(0, 0.6, -0.24, 1.7, 0.36, 0.06).color('#333').box(-0.7, 0, 0, 0.08, 0.42, 0.45).box(0.7, 0, 0, 0.08, 0.42, 0.45);
  const bin = new Shape().color('#3c4a44').box(0, 0, 0, 0.55, 1.05, 0.55).color('#9aa09c').box(0, 1.05, 0, 0.6, 0.12, 0.6);
  const signal = new Shape().color('#c9a227').box(0, 0, 0, 0.13, 3.1, 0.13).color('#15171a').box(0, 2.5, 0.12, 0.34, 0.95, 0.22).color('#ff3b30', 2).box(0, 3.15, 0.24, 0.16, 0.16, 0.03).color('#27d17c', 2).box(0, 2.62, 0.24, 0.16, 0.16, 0.03);
  const bulb = lit(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const spots = (l) => l.map(([x, z]) => ({ x: x / 10, z: z / 10, turn: Math.round(rand(x, z) * 4) * 1.571 + 0.12 }));
  const culled = [
    ...scatter(scene, tree.geometry(), mat, trees, { reach: 700 }),
    ...scatter(scene, lamp.geometry(), mat, lamps, { reach: 260 }),
    ...scatter(scene, head.geometry(), bulb, lamps, { reach: 420, cast: false }),
    ...scatter(scene, bench.geometry(), mat, spots(data.benches), { reach: 140 }),
    ...scatter(scene, bin.geometry(), mat, spots(data.bins), { reach: 140 }),
    ...scatter(scene, signal.geometry(), mat, spots(data.signals), { reach: 220 }),
  ];
  // pools of light under the lamps after dark
  const pool = new THREE.CircleGeometry(7, 20).rotateX(-Math.PI / 2);
  const poolMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vU; void main() { float d = max(0., 1. - length(vU)); gl_FragColor = vec4(vec3(1., .62, .3) * d * d * .55, 1.); }',
  });
  const glow = scatter(scene, pool, poolMat, lamps.map((l) => ({ x: l.x + Math.sin(l.turn) * 1.4, z: l.z + Math.cos(l.turn) * 1.4, y: 0.04 })), { reach: 420, cast: false });
  return { culled: [...culled, ...glow], glow };
}

export function buildCity(data, world, scene) {
  world.bounds = m(data.bounds);
  addGround(data, world, scene);
  addBuildings(data, world, scene);
  addDecks(data, world, scene);
  const { culled: detail, near } = dressStreet(data, 'Castlereagh Street', scene);
  addAwnings(data, scene, near);
  const { culled, glow } = addFurniture(data, scene, near);
  culled.push(...detail);
  return {
    /** Hide small things that are too far away to matter. */
    cull(eye, night) {
      for (const o of culled) o.visible = o.boundingSphere.center.distanceTo(eye) < o.userData.reach;
      if (!night) for (const o of glow) o.visible = false;
    },
  };
}
