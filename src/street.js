// Close-up detail for one street: leafy trees, shopfront awnings with signs, and street furniture.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { mesh, scatter, rand } from './city.js';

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

function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  let n = 7; const r = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = '#5a4a30'; g.lineWidth = 4;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(256, 256); g.lineTo(256 + (r() - 0.5) * 420, 256 + (r() - 0.5) * 420); g.stroke(); }
  for (let i = 0; i < 150; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 205, s = 20 + r() * 17, light = 24 + r() * 24;
    g.save(); g.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); g.rotate(r() * 6.28);
    g.fillStyle = `hsl(${70 + r() * 28} ${26 + r() * 18}% ${light * 0.8}%)`;
    g.beginPath(); // five-lobed plane-tree leaf
    for (let k = 0; k <= 40; k++) { const t = (k / 40) * 6.283, q = s * (0.62 + 0.38 * Math.abs(Math.cos(t * 2.5))) * (0.8 + 0.2 * Math.cos(t)); g.lineTo(Math.cos(t) * q, Math.sin(t) * q); }
    g.fill();
    g.strokeStyle = `hsl(75 40% ${light + 14}%)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-s * 0.7, 0); g.lineTo(s * 0.8, 0); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function treeParts() {
  const wood = new Shape(), leaf = { p: [], n: [], uv: [], c: [] };
  let seed = 11; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const limb = (a, b, ra, rb) => {
    const d = b.clone().sub(a).normalize(), u = new THREE.Vector3(1, 0, 0.3).cross(d).normalize(), v = d.clone().cross(u), N = 12;
    for (let k = 0; k < N; k++) {
      const P = (o, q, rad) => { const t = (q / N) * 6.283; return o.clone().addScaledVector(u, Math.cos(t) * rad).addScaledVector(v, Math.sin(t) * rad).toArray(); };
      const m = ((k + 0.5) / N) * 6.283, normal = u.clone().multiplyScalar(Math.cos(m)).addScaledVector(v, Math.sin(m)).toArray();
      wood.color(['#7f7a6e', '#989285', '#6c685d', '#8b8577'][(k * 7 + Math.round(a.y * 3)) % 4]).quad(P(a, k, ra), P(a, k + 1, ra), P(b, k + 1, rb), P(b, k, rb), normal);
      const round = [k, k + 1, k + 1, k, k + 1, k].map((q) => { const t = (q / N) * 6.283; return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)).toArray(); });
      const flipped = wood.p.at(-18) !== P(a, k, ra)[0] || wood.p.at(-15) !== P(a, k + 1, ra)[0]; // tri() may have swapped corners to face outward
      const order = flipped ? [0, 2, 1, 3, 5, 4] : [0, 1, 2, 3, 4, 5], smooth = order.flatMap((q) => [round[0], round[1], round[2], round[0], round[2], round[5]][q]);
      wood.n.splice(-18, 18, ...smooth);
    }
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), fork = V(0.1, 3.3, 0.05), crown = V(0, 6.4, 0);
  limb(V(0, -0.1, 0), V(0.05, 1.6, 0), 0.21, 0.165); limb(V(0.05, 1.6, 0), fork, 0.165, 0.14);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + r() * 0.5, tip = V(Math.cos(a) * (1.3 + r()), 5.2 + r() * 2.2, Math.sin(a) * (1.3 + r()));
    const mid = fork.clone().lerp(tip, 0.5).add(V(0, 0.25, 0));
    limb(fork, mid, 0.09, 0.055); limb(mid, tip, 0.055, 0.02);
  }
  for (let i = 0; i < 430; i++) {
    const a = r() * 6.283, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), depth = 0.5 + 0.5 * Math.cbrt(r()), lump = 1 + 0.16 * Math.sin(a * 3 + z * 5);
    const o = V(Math.cos(a) * q * 2.75, z * 2.35, Math.sin(a) * q * 2.75).multiplyScalar(depth * lump), n = o.clone().normalize().add(V(0, 0.35, 0)).normalize();
    const face = n.clone().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(2)).normalize(), u = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(face).normalize(), v = face.clone().cross(u), s = 0.5 + r() * 0.28;
    const at = (x, y) => crown.clone().add(o).addScaledVector(u, x * s).addScaledVector(v, y * s).toArray();
    const shade = (0.42 + 0.58 * depth ** 3) * (0.75 + 0.25 * z) * (0.85 + r() * 0.3);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { leaf.p.push(...at(x, y)); leaf.n.push(...n.toArray()); leaf.uv.push((x + 1) / 2, (y + 1) / 2); leaf.c.push(shade, shade, shade); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(leaf.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(leaf.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(leaf.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(leaf.c, 3));
  return { wood: wood.geometry(), leaves: g };
}

const tube = (s, x, y0, z, r0, y1, r1, hex, n = 12) => {
  s.color(hex);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832, b = ((k + 1) / n) * 6.2832, m = (a + b) / 2, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
    s.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), [Math.cos(m), 0, Math.sin(m)]);
    s.tri([x, y1, z], P(a, r1, y1), P(b, r1, y1), [0, 1, 0]);
  }
};

/** Distance test against a named street's centre line. */
export function nearStreet(data, name, reach) {
  const segs = data.streets[name].flatMap((l) => { const o = []; for (let i = 0; i + 3 < l.length; i += 2) o.push(l.slice(i, i + 4).map((v) => v / 10)); return o; });
  return (x, z) => segs.some(([ax, az, bx, bz]) => {
    const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < reach;
  });
}

function awnings(data, near, scene) {
  const s = new Shape(), lightsShape = new Shape(), signs = { p: [], n: [], uv: [] };
  const signQuad = (c, t, n, w, h, row, both) => {
    for (const side of both ? [1, -1] : [1]) {
      const P = (u, v) => [c[0] + t[0] * u * w * 0.5 * side + n[0] * 0.02 * side, c[1] + v * h * 0.5, c[2] + t[2] * u * w * 0.5 * side + n[2] * 0.02 * side];
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { signs.p.push(...P(...q[i])); signs.n.push(n[0] * side, 0, n[2] * side); signs.uv.push((q[i][0] + 1) / 2, 1 - (row + (1 - q[i][1]) / 2) / SHOPS.length); }
    }
  };
  for (const a of data.awnings) {
    const [ax, az, bx, bz, ox, oz] = a.map((v) => v / 10);
    if (!near((ax + bx) / 2, (az + bz) / 2)) continue;
    const l = Math.hypot(ox, oz), n = [ox / l, 0, oz / l], d = Math.hypot(bx - ax, bz - az), t = [(bx - ax) / d, 0, (bz - az) / d], y = 3.72;
    const right = n[2] * t[0] - n[0] * t[2] > 0 ? t : t.map((v) => -v); // reading direction seen from the street
    const at = (u, out, h) => [ax + t[0] * u + n[0] * out, h, az + t[2] * u + n[2] * out];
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
      s.color('#3d4043').box(p[0], 0, p[2], 0.42, y - 0.1, 0.2, turn).color('#1f2123').box(p[0], 0, p[2], 0.48, 0.32, 0.26, turn);
    }
  }
  mesh(s, lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), scene, { cast: true });
  mesh(lightsShape, lit(new THREE.MeshBasicMaterial({ vertexColors: true })), scene, { receive: false });
  const g = new THREE.BufferGeometry(), map = signTexture();
  for (const [k, v, n] of [['position', signs.p, 3], ['normal', signs.n, 3], ['uv', signs.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
  const o = new THREE.Mesh(g, lit(new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.28 })));
  o.receiveShadow = true;
  scene.add(o);
}

/** Dress a street. Returns the instanced pieces for distance culling. */
export function dressStreet(data, name, scene) {
  const near = nearStreet(data, name, 22), out = [], at = (l) => l.filter(([x, z]) => near(x / 10, z / 10));
  awnings(data, near, scene);
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true })), { wood, leaves } = treeParts();
  const map = leafTexture();
  const leafMat = lit(new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), 'leaves', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);') // soft shading for the whole crown
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.1, 1.15, .5) * (skyVisible(vRay + cameraPosition, vec3(0.)) * .3 + pow(max(dot(normalize(vRay), uSun), 0.), 3.) * .9) * (1. - uNight);');
  });
  const trees = at(data.trees).map(([x, z]) => ({ x: x / 10, z: z / 10, turn: rand(x, z) * 6.28, size: 0.95 + rand(x, z, 1) * 0.35, tint: ['#ffffff', '#e9f2d8', '#f3ecd0'][Math.floor(rand(x, z, 2) * 3)] }));
  out.push(...scatter(scene, wood, mat, trees.map(({ tint, ...t }) => t), { reach: 260 }), ...scatter(scene, leaves, leafMat, trees, { reach: 260 }));

  const grate = new Shape().color('#2a2622').flat([[-0.75, -0.75, 0.75, -0.75, 0.75, 0.75, -0.75, 0.75]], 0.012).color('#4a4b4d');
  for (let i = -4; i <= 4; i++) grate.flat([[i * 0.165 - 0.05, -0.72, i * 0.165 + 0.05, -0.72, i * 0.165 + 0.05, 0.72, i * 0.165 - 0.05, 0.72]], 0.02);
  out.push(...scatter(scene, grate.geometry(), mat, trees.map((t) => ({ x: t.x, z: t.z, turn: 0.108 })), { reach: 90, cast: false }));

  // lamp posts in the City of Sydney's slim style, with fabric banners
  const post = new Shape();
  tube(post, 0, 0, 0, 0.13, 0.9, 0.1, '#3a3f42'); tube(post, 0, 0.9, 0, 0.085, 7.2, 0.055, '#4a5054'); tube(post, 0, 0.86, 0, 0.115, 0.94, 0.115, '#5a6064');
  post.color('#4a5054').box(0, 7.05, 0.75, 0.07, 0.07, 1.6).box(0, 6.98, 1.55, 0.26, 0.09, 0.8).box(0.34, 5.65, 0, 0.62, 0.03, 0.03).box(0.34, 4.0, 0, 0.62, 0.03, 0.03);
  post.color('#ffe9c8', 4).box(0, 6.965, 1.55, 0.2, 0.02, 0.66);
  const flag = new Shape(); // two-tone banner: harbour blue with a sail
  flag.color('#12506b').quad([0.06, 4.03, 0], [0.62, 4.03, 0], [0.62, 5.65, 0], [0.06, 5.65, 0], [0, 0, 1]);
  flag.color('#f3ede0').tri([0.14, 4.5, 0.004], [0.54, 4.5, 0.004], [0.5, 5.35, 0.004], [0, 0, 1]).tri([0.14, 4.5, -0.004], [0.54, 4.5, -0.004], [0.5, 5.35, -0.004], [0, 0, -1]);
  const lamps = at(data.lamps).map(([x, z, a]) => ({ x: x / 10, z: z / 10, turn: (a * Math.PI) / 180 }));
  const solid = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  out.push(...scatter(scene, post.geometry(), mat, lamps, { reach: 260 }), ...scatter(scene, flag.geometry(), solid, lamps, { reach: 200 }));

  const sig = new Shape();
  tube(sig, 0, 0, 0, 0.075, 3.5, 0.065, '#8b8e8c');
  sig.color('#101214').box(0, 2.45, 0.17, 0.3, 0.98, 0.2).box(0, 2.38, 0.09, 0.52, 1.14, 0.02);
  for (const [y, hex, k] of [[3.26, '#ff3626', 3], [2.95, '#3a2a10', 1], [2.64, '#0e2a1c', 1]]) {
    sig.color(hex, k); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, b = ((i + 1) / 14) * 6.283; sig.tri([0, y, 0.275], [Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, 0.275], [Math.cos(b) * 0.1, y + Math.sin(b) * 0.1, 0.275], [0, 0, 1]); }
    sig.color('#101214').box(0, y + 0.1, 0.33, 0.24, 0.02, 0.16);
  }
  out.push(...scatter(scene, sig.geometry(), mat, at(data.signals).map(([x, z]) => ({ x: x / 10, z: z / 10, turn: Math.round(rand(x, z) * 4) * 1.571 + 0.1 })), { reach: 220 }));

  // manhole covers, no-stopping lines beside the kerb
  const paint = new Shape(), cover = new Shape().color('#3b3b3c'), covers = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, b = ((i + 1) / 20) * 6.283; cover.tri([0, 0, 0], [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], [Math.cos(b) * 0.36, 0, Math.sin(b) * 0.36], [0, 1, 0]); }
  cover.color('#262627'); for (let i = -3; i <= 3; i++) cover.box(i * 0.09, 0.001, 0, 0.03, 0.004, 0.56 - Math.abs(i) * 0.05);
  for (const l of data.streets[name]) for (let i = 0; i + 3 < l.length; i += 2) {
    const [ax, az, bx, bz] = l.slice(i, i + 4).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
    for (let s = 9; s < d; s += 31) covers.push({ x: ax + ux * s - uz * 2.1, z: az + uz * s + ux * 2.1, y: -0.128, turn: s });
  }
  out.push(...scatter(scene, cover.geometry(), mat, covers, { reach: 80, cast: false }));
  return { culled: out, near };
}
