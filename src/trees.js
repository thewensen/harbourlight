// City trees: leafy close up, a light version further away, swapped one by one as the player moves.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { rand, scatter } from './city.js';
import { height } from './ground.js';

const NEAR = 62, MOST = 90, AWAY = 260; // metres and number of detailed trees, and where trees become a few big clumps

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

/** One plane tree, or an upright vase-shaped zelkova: `cards` leaf clusters of about `leaf` metres on a trunk with `sides` sides. */
function treeParts(cards, leaf, sides, vase = false) {
  const wood = new Shape(), leaves = { p: [], n: [], uv: [], c: [] };
  let seed = 11; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const limb = (a, b, ra, rb) => {
    const d = b.clone().sub(a).normalize(), u = new THREE.Vector3(1, 0, 0.3).cross(d).normalize(), v = d.clone().cross(u), N = sides;
    for (let k = 0; k < N; k++) {
      const P = (o, q, rad) => { const t = (q / N) * 6.283; return o.clone().addScaledVector(u, Math.cos(t) * rad).addScaledVector(v, Math.sin(t) * rad).toArray(); };
      const m = ((k + 0.5) / N) * 6.283, normal = u.clone().multiplyScalar(Math.cos(m)).addScaledVector(v, Math.sin(m)).toArray();
      wood.color(['#7f7a6e', '#878275', '#77736a', '#827d70'][(k * 7 + Math.round(a.y * 3)) % 4]).quad(P(a, k, ra), P(a, k + 1, ra), P(b, k + 1, rb), P(b, k, rb), normal);
      const round = [k, k + 1, k + 1, k, k + 1, k].map((q) => { const t = (q / N) * 6.283; return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)).toArray(); });
      const flipped = wood.p.at(-18) !== P(a, k, ra)[0] || wood.p.at(-15) !== P(a, k + 1, ra)[0]; // tri() may have swapped corners to face outward
      const order = flipped ? [0, 2, 1, 3, 5, 4] : [0, 1, 2, 3, 4, 5], smooth = order.flatMap((q) => [round[0], round[1], round[2], round[0], round[2], round[5]][q]);
      wood.n.splice(-18, 18, ...smooth);
    }
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), fork = vase ? V(0.05, 2.5, 0) : V(0.1, 3.3, 0.05), crown = vase ? V(0, 7.6, 0) : V(0, 6.4, 0);
  const thick = vase ? 0.7 : 1; limb(V(0, -0.1, 0), V(0.05, 1.6, 0), 0.21 * thick, 0.165 * thick); limb(V(0.05, 1.6, 0), fork, 0.165 * thick, 0.14 * thick);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + r() * 0.5, tip = V(Math.cos(a) * (1.3 + r()), (vase ? 7 : 5.2) + r() * 2.2, Math.sin(a) * (1.3 + r()));
    const mid = fork.clone().lerp(tip, 0.5).add(V(0, 0.25, 0));
    limb(fork, mid, 0.09, 0.055); limb(mid, tip, 0.055, 0.02);
  }
  for (let i = 0; i < cards; i++) {
    const a = r() * 6.283, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), depth = 0.5 + 0.5 * Math.cbrt(r()), lump = 1 + 0.16 * Math.sin(a * 3 + z * 5);
    const o = V(Math.cos(a) * q * 2.75, z * 2.35, Math.sin(a) * q * 2.75).multiplyScalar(depth * lump); if (vase) { const up = (o.y / 2.35 + 1) / 2; o.y *= 1.62; o.x *= 0.42 + 0.78 * up; o.z *= 0.42 + 0.78 * up; } // narrow below, spreading above
    const n = o.clone().normalize().add(V(0, 0.35, 0)).normalize();
    const face = n.clone().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(2)).normalize(), u = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(face).normalize(), v = face.clone().cross(u), s = leaf * (1 + r() * 0.56);
    const at = (x, y) => crown.clone().add(o).addScaledVector(u, x * s).addScaledVector(v, y * s).toArray();
    const shade = (0.42 + 0.58 * depth ** 3) * (0.75 + 0.25 * z) * (0.85 + r() * 0.3);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { leaves.p.push(...at(x, y)); leaves.n.push(...n.toArray()); leaves.uv.push((x + 1) / 2, (y + 1) / 2); leaves.c.push(shade, shade, shade); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(leaves.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(leaves.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(leaves.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(leaves.c, 3));
  return { wood: wood.geometry(), leaves: g };
}

export class Forest {
  constructor(data, world, scene) {
    const inPark = (x, z) => data.grass.some((rings) => { const r = rings[0]; let inside = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside; return inside; });
    const wood = lit(new THREE.MeshLambertMaterial({ vertexColors: true })), map = leafTexture();
    const leaf = lit(new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), 'leaves', (s) => {
      // leaves close to the camera thin out, so swinging through a tree never blocks the view
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'if (length(vRay) < 3. + 6. * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))))) discard;\n#include <map_fragment>');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);') // soft shading for the whole crown
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.1, 1.15, .5) * (skyVisible(vRay + cameraPosition, vec3(0.)) * .3 + pow(max(dot(normalize(vRay), uSun), 0.), 3.) * .9) * (1. - uNight);');
    });
    this.trees = data.trees.map(([X, Z]) => {
      const x = X / 10, z = Z / 10, park = inPark(X, Z), k = rand(x, z, 2);
      if (!world.isSolid(x, z)) world.addPost(x, z, 0.22, 3);
      const size = (park ? 1.05 : 0.9) + rand(x, z, 1) * (park ? 0.75 : 0.4);
      const tint = k > 0.955 ? '#b9a0e8' : (park ? ['#b9cfa4', '#d9e6c4', '#a8c294', '#e6e2b8'] : ['#ffffff', '#e9f2d8', '#f3ecd0', '#d6e6c0'])[Math.floor(k * 4.18) % 4]; // a few jacarandas
      return { x, z, park, size, wide: park ? 1.1 + rand(x, z, 3) * 0.3 : 1, turn: rand(x, z) * 6.28, tint, near: false };
    });
    for (const [X, Z] of data.zelkovas) {
      const x = X / 10, z = Z / 10; world.addPost(x, z, 0.2, 3);
      this.trees.push({ x, z, vase: true, size: 0.86 + rand(x, z, 1) * 0.12, wide: 1, turn: rand(x, z) * 6.28, tint: ['#eef6d6', '#dcebc2', '#f4f4d2'][Math.floor(rand(x, z, 2) * 3)], near: false });
    }
    this.culled = []; this.near = [];
    for (const vase of [false, true]) {
      const list = this.trees.filter((t) => !!t.vase === vase), far = treeParts(84, 1.0, 5, vase), near = treeParts(430, 0.5, 12, vase);
      [far.wood, far.leaves].forEach((g, i) => this.culled.push(...scatter(scene, g, i ? leaf : wood, i ? list : list.map(({ tint, ...t }) => t), { reach: i ? AWAY : 420, track: i ? 'leaves' : 'wood', source: list })));
      this.culled.push(...scatter(scene, treeParts(24, 1.85, 3, vase).leaves, leaf, list, { reach: 1000, from: AWAY, cast: false }));
      this.near.push(...[near.wood, near.leaves].map((g, i) => {
        const o = new THREE.InstancedMesh(g, i ? leaf : wood, MOST);
        if (i) o.setColorAt(0, new THREE.Color());
        o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; scene.add(o); return o;
      }));
    }
    this.o = new THREE.Object3D(); this.tint = new THREE.Color();
  }

  #matrix(t, hidden) {
    const { o } = this, s = hidden ? 0 : t.size;
    o.position.set(t.x, height(t.x, t.z), t.z); o.rotation.y = t.turn; o.scale.set(s * t.wide, s, s * t.wide); o.updateMatrix(); return o.matrix;
  }

  /** Use the detailed model for the closest trees only. */
  update(eye) {
    const close = this.trees.filter((t) => (t.d = Math.hypot(t.x - eye.x, t.z - eye.z)) < NEAR + (t.near ? 6 : 0)).sort((a, b) => a.d - b.d).slice(0, MOST), now = new Set(close);
    let changed = false;
    for (const t of this.shown ?? []) if (!now.has(t)) { t.near = false; changed = true; for (const [m, i] of [t.leaves, t.wood]) { m.setMatrixAt(i, this.#matrix(t)); m.instanceMatrix.needsUpdate = true; } }
    for (const t of close) if (!t.near) { t.near = true; changed = true; for (const [m, i] of [t.leaves, t.wood]) { m.setMatrixAt(i, this.#matrix(t, true)); m.instanceMatrix.needsUpdate = true; } }
    if (!changed) return;
    this.shown = close;
    this.near.forEach((m, k) => { // wood then leaves, for each kind of tree
      const list = close.filter((t) => !!t.vase === k > 1);
      m.count = list.length; m.visible = list.length > 0;
      list.forEach((t, i) => { m.setMatrixAt(i, this.#matrix(t)); if (k % 2) m.setColorAt(i, this.tint.set(t.tint)); });
      m.instanceMatrix.needsUpdate = true; if (k % 2) m.instanceColor.needsUpdate = true;
    });
  }
}
