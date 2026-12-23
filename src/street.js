// Street-level detail for the whole city: shopfront awnings with signs, and street furniture.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { mesh, scatter, rand } from './city.js';
import { height, frontages } from './ground.js';

const SHOPS = [ // invented names
  ['Barrine Coffee', '#f3ead8', '#2c2119'], ['Waratah Books', '#f7f3e8', '#7c1f1c'], ['Mortlake & Sons', '#d9c08a', '#14181d'], ['Harbour Optical', '#1b2a33', '#e8e6df'],
  ['Ferry Lane Bakers', '#3a2a1c', '#e6cf9e'], ['The Gull Room', '#f4f1ea', '#20404a'], ['Ironbark Barbers', '#f0e4cf', '#30343a'], ['Tide Records', '#ffd36b', '#26203a'],
  ['Kiln Ceramics', '#fbf6ec', '#a8583a'], ['Lantern Noodles', '#ffe9c4', '#8f2318'], ['Pennant Pharmacy', '#ffffff', '#1f6b4a'], ['Fig & Olive Deli', '#f5efdc', '#4b5a2c'],
];

function signTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536;
  const g = c.getContext('2d'), h = c.height / SHOPS.length;
  SHOPS.forEach(([name, ink, ground], i) => {
    g.fillStyle = ground; g.fillRect(0, i * h, c.width, h);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = [`600 78px Georgia, serif`, `700 74px Arial, sans-serif`, `italic 600 80px Georgia, serif`][i % 3];
    g.fillText(i % 3 === 1 ? name.toUpperCase() : name, c.width / 2, (i + 0.53) * h, c.width - 60);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const tube = (s, x, y0, z, r0, y1, r1, hex, n = 12) => {
  s.color(hex);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832, b = ((k + 1) / n) * 6.2832, m = (a + b) / 2, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
    s.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), [Math.cos(m), 0, Math.sin(m)]);
    s.tri([x, y1, z], P(a, r1, y1), P(b, r1, y1), [0, 1, 0]);
  }
};

const TILE = 200, DETAIL = 260;

/** Shop awnings for one tile of the city: a detailed set, and a plain one for the distance. */
function awnings(list, mats, scene, world) {
  const s = new Shape(), plain = new Shape(), lightsShape = new Shape(), signs = { p: [], n: [], uv: [] };
  const signQuad = (c, t, n, w, h, row, both) => {
    for (const side of both ? [1, -1] : [1]) {
      const P = (u, v) => [c[0] + t[0] * u * w * 0.5 * side + n[0] * 0.02 * side, c[1] + v * h * 0.5, c[2] + t[2] * u * w * 0.5 * side + n[2] * 0.02 * side];
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { signs.p.push(...P(...q[i])); signs.n.push(n[0] * side, 0, n[2] * side); signs.uv.push((q[i][0] + 1) / 2, 1 - (row + (1 - q[i][1]) / 2) / SHOPS.length); }
    }
  };
  const pieces = list.flatMap((a) => { const [ax, az, bx, bz, ox, oz] = a.map((v) => v / 10); return frontages(ax, az, bx, bz).map(([s0, s1, level]) => [ax + (bx - ax) * s0, az + (bz - az) * s0, ax + (bx - ax) * s1, az + (bz - az) * s1, ox, oz, level]); });
  for (const [ax, az, bx, bz, ox, oz, level] of pieces) {
    const l = Math.hypot(ox, oz), n = [ox / l, 0, oz / l], d = Math.hypot(bx - ax, bz - az), t = [(bx - ax) / d, 0, (bz - az) / d], y = level + 3.72;
    const right = n[2] * t[0] - n[0] * t[2] > 0 ? t : t.map((v) => -v); // reading direction seen from the street
    const at = (u, out, h) => [ax + t[0] * u + n[0] * out, h, az + t[2] * u + n[2] * out];
    world.addAwning([at(0, 0, 0), at(d, 0, 0), at(d, l, 0), at(0, l, 0)].flatMap((p) => [p[0], p[2]]), y - 0.12, y + 0.46, n);
    plain.color('#2b2e31').quad(at(0, 0, y + 0.5), at(d, 0, y + 0.5), at(d, l, y + 0.42), at(0, l, y + 0.42), [0, 1, 0]).quad(at(0, l, y - 0.12), at(d, l, y - 0.12), at(d, l, y + 0.45), at(0, l, y + 0.45), n);
    s.color('#2b2e31').quad(at(0, 0, y + 0.5), at(d, 0, y + 0.5), at(d, l, y + 0.42), at(0, l, y + 0.42), [0, 1, 0]);
    s.color('#24272a').quad(at(0, l, y - 0.12), at(d, l, y - 0.12), at(d, l, y + 0.45), at(0, l, y + 0.45), n);
    s.color('#8c9094').quad(at(0, l + 0.03, y - 0.16), at(d, l + 0.03, y - 0.16), at(d, l + 0.03, y - 0.08), at(0, l + 0.03, y - 0.08), n);
    for (const u of [0, d]) s.color('#24272a').quad(at(u, 0, y - 0.12), at(u, l, y - 0.12), at(u, l, y + 0.45), at(u, 0, y + 0.5), u ? t : t.map((v) => -v));
    s.color('#c9c4b8').quad(at(0, 0, y - 0.1), at(d, 0, y - 0.1), at(d, l, y - 0.1), at(0, l, y - 0.1), [0, -1, 0]);
    for (let u = 1.15; u < d; u += 2.3) { // recessed downlights and their glow on the soffit
      const q = [at(u - 0.13, l * 0.55, y - 0.11), at(u + 0.13, l * 0.55, y - 0.11), at(u + 0.13, l * 0.55 + 0.26, y - 0.11), at(u - 0.13, l * 0.55 + 0.26, y - 0.11)];
      lightsShape.color('#ffe2b4', 5).quad(...q, [0, -1, 0]);
    }
    for (let u = 0; u + 5 < d; u += 9.2) { // one tenant every two shop bays
      const row = Math.floor(rand(ax + u, az) * SHOPS.length), c = at(Math.min(u + 4.6, d / 2 + u), l + 0.03, y + 0.17);
      signQuad(c, right, n, Math.min(5.2, d - 1), 0.5, row, false);
      const blade = at(u + 0.35, l * 0.5, y - 0.42);
      signQuad(blade, n, right, 1.5, 0.36, row, true);
      for (const o of [-0.5, 0.5]) { const p = at(u + 0.35, l * 0.5 + o, 0); tube(s, p[0], y - 0.26, p[2], 0.012, y - 0.1, 0.012, '#8c9094', 6); }
    }
    for (let u = 0.12; u < d; u += 4.6) { // columns between shopfronts stand proud of the glass
      const p = at(u, 0.08, 0), turn = Math.atan2(n[0], n[2]);
      const g = Math.min(level, height(p[0], p[2])) - 0.1;
      s.color('#3d4043').box(p[0], g, p[2], 0.42, y - 0.1 - g, 0.2, turn).color('#1f2123').box(p[0], g, p[2], 0.48, level + 0.32 - g, 0.26, turn);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, v, n] of [['position', signs.p, 3], ['normal', signs.n, 3], ['uv', signs.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
  const board = new THREE.Mesh(g, mats.sign);
  board.receiveShadow = true; scene.add(board);
  return { detail: [mesh(s, mats.solid, scene, { cast: true }), mesh(lightsShape, mats.glow, scene, { receive: false }), board], plain: mesh(plain, mats.solid, scene) };
}

/** Awnings, lamps, signals and street furniture for the whole city. Returns the instanced pieces and awning tiles for distance culling. */
export function dressStreets(data, scene, trees, world) {
  const out = [], tiles = new Map();
  for (const a of data.awnings) { const id = Math.floor(a[0] / 10 / TILE) + ',' + Math.floor(a[1] / 10 / TILE); (tiles.get(id) ?? tiles.set(id, []).get(id)).push(a); }
  const map = signTexture(), solid = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const mats = { solid, glow: lit(new THREE.MeshBasicMaterial({ vertexColors: true })), sign: lit(new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.28 })) };
  const shops = [...tiles.values()].map((list) => awnings(list, mats, scene, world));
  for (const t of shops) { t.detail[0].geometry.computeBoundingSphere(); t.at = t.detail[0].geometry.boundingSphere; }
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true }));

  const grate = new Shape().color('#2a2622').flat([[-0.75, -0.75, 0.75, -0.75, 0.75, 0.75, -0.75, 0.75]], 0.012).color('#4a4b4d');
  for (let i = -4; i <= 4; i++) grate.flat([[i * 0.165 - 0.05, -0.72, i * 0.165 + 0.05, -0.72, i * 0.165 + 0.05, 0.72, i * 0.165 - 0.05, 0.72]], 0.02);
  out.push(...scatter(scene, grate.geometry(), mat, trees.filter((t) => !t.park).map((t) => ({ x: t.x, z: t.z, turn: 0.108 })), { reach: 90, cast: false, tilt: true }));

  // lamp posts in the City of Sydney's slim style, with fabric banners
  const post = new Shape();
  tube(post, 0, 0, 0, 0.13, 0.9, 0.1, '#3a3f42'); tube(post, 0, 0.9, 0, 0.085, 7.2, 0.055, '#4a5054'); tube(post, 0, 0.86, 0, 0.115, 0.94, 0.115, '#5a6064');
  post.color('#4a5054').box(0, 7.05, 0.75, 0.07, 0.07, 1.6).box(0, 6.98, 1.55, 0.26, 0.09, 0.8).box(0.34, 5.65, 0, 0.62, 0.03, 0.03).box(0.34, 4.0, 0, 0.62, 0.03, 0.03);
  post.color('#ffe9c8', 4).box(0, 6.965, 1.55, 0.2, 0.02, 0.66);
  const flag = new Shape(); // two-tone banner: harbour blue with a sail
  flag.color('#12506b').quad([0.06, 4.03, 0], [0.62, 4.03, 0], [0.62, 5.65, 0], [0.06, 5.65, 0], [0, 0, 1]);
  flag.color('#f3ede0').tri([0.14, 4.5, 0.004], [0.54, 4.5, 0.004], [0.5, 5.35, 0.004], [0, 0, 1]).tri([0.14, 4.5, -0.004], [0.54, 4.5, -0.004], [0.5, 5.35, -0.004], [0, 0, -1]);
  const lamps = data.lamps.map(([x, z, a]) => ({ x: x / 10, z: z / 10, turn: (a * Math.PI) / 180 }));
  out.push(...scatter(scene, post.geometry(), mat, lamps, { reach: 260 }), ...scatter(scene, flag.geometry(), solid, lamps, { reach: 200 }));

  const sig = new Shape();
  tube(sig, 0, 0, 0, 0.075, 3.5, 0.065, '#8b8e8c');
  sig.color('#101214').box(0, 2.45, 0.17, 0.3, 0.98, 0.2).box(0, 2.38, 0.09, 0.52, 1.14, 0.02);
  for (const [y, hex, k] of [[3.26, '#ff3626', 3], [2.95, '#3a2a10', 1], [2.64, '#0e2a1c', 1]]) {
    sig.color(hex, k); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, b = ((i + 1) / 14) * 6.283; sig.tri([0, y, 0.275], [Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, 0.275], [Math.cos(b) * 0.1, y + Math.sin(b) * 0.1, 0.275], [0, 0, 1]); }
    sig.color('#101214').box(0, y + 0.1, 0.33, 0.24, 0.02, 0.16);
  }
  out.push(...scatter(scene, sig.geometry(), mat, data.signals.map(([x, z]) => ({ x: x / 10, z: z / 10, turn: Math.round(rand(x, z) * 4) * 1.571 + 0.1 })), { reach: 220 }));

  // manhole covers, no-stopping lines beside the kerb
  const paint = new Shape(), cover = new Shape().color('#3b3b3c'), covers = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, b = ((i + 1) / 20) * 6.283; cover.tri([0, 0, 0], [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], [Math.cos(b) * 0.36, 0, Math.sin(b) * 0.36], [0, 1, 0]); }
  cover.color('#262627'); for (let i = -3; i <= 3; i++) cover.box(i * 0.09, 0.001, 0, 0.03, 0.004, 0.56 - Math.abs(i) * 0.05);
  for (const l of data.lanes) for (let i = 0; i + 3 < l.length; i += 2) {
    const [ax, az, bx, bz] = l.slice(i, i + 4).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
    for (let s = 9; s < d; s += 31) covers.push({ x: ax + ux * s - uz * 2.1, z: az + uz * s + ux * 2.1, y: -0.128, turn: s });
  }
  out.push(...scatter(scene, cover.geometry(), mat, covers, { reach: 80, cast: false, tilt: true }));
  const spots = (l) => l.map(([x, z]) => ({ x: x / 10, z: z / 10, turn: Math.round(rand(x, z) * 4) * 1.571 + 0.12 }));
  const bench = new Shape(); // timber slats on a steel frame
  for (let i = 0; i < 4; i++) bench.color(i % 2 ? '#7a5a40' : '#86654a').box(0, 0.44, -0.17 + i * 0.125, 1.75, 0.035, 0.1).box(0, 0.54 + i * 0.105, -0.245 - i * 0.02, 1.75, 0.085, 0.03);
  for (const x of [-0.72, 0.72]) bench.color('#2f3234').box(x, 0, 0.12, 0.06, 0.44, 0.06).box(x, 0, -0.2, 0.06, 0.92, 0.06).box(x, 0.4, -0.02, 0.06, 0.04, 0.44).box(x, 0.64, -0.02, 0.06, 0.04, 0.4);
  const bin = new Shape();
  tube(bin, 0, 0.05, 0, 0.27, 0.98, 0.29, '#38423f', 16); tube(bin, 0, 0.98, 0, 0.31, 1.03, 0.31, '#8f9694', 16); tube(bin, 0, 1.03, 0, 0.2, 1.045, 0.2, '#111314', 16); tube(bin, 0, 0, 0, 0.2, 0.05, 0.2, '#1b1e1f');
  out.push(...scatter(scene, bench.geometry(), mat, spots(data.benches), { reach: 130 }), ...scatter(scene, bin.geometry(), mat, spots(data.bins), { reach: 130 }));
  // pools of light under the lamps after dark
  const pool = new THREE.CircleGeometry(7, 20).rotateX(-Math.PI / 2);
  const poolMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vU; void main() { float d = max(0., 1. - length(vU)); gl_FragColor = vec4(vec3(1., .62, .3) * d * d * .55, 1.); }',
  });
  const glow = scatter(scene, pool, poolMat, lamps.map((l) => ({ x: l.x + Math.sin(l.turn) * 1.4, z: l.z + Math.cos(l.turn) * 1.4, y: 0.04 })), { reach: 420, cast: false, tilt: true });
  return {
    culled: [...out, ...glow], glow,
    shops(eye) { for (const t of shops) { const near = Math.hypot(t.at.center.x - eye.x, t.at.center.z - eye.z) < DETAIL; for (const o of t.detail) o.visible = near; t.plain.visible = !near; } },
  };
}
