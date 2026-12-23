// Cars and buses on the roads (keeping left), light rail on George Street, and ferries on the harbour.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { rand } from './city.js';

const REACH = 260, PAINTS = ['#f2f2ef', '#f2f2ef', '#1a1c1f', '#8f959a', '#c3c7c9', '#3a4046', '#7c1d1a', '#1f3a5c', '#59636b', '#c8b98f'];

/** A path you can place things along by distance. */
class Path {
  constructor(p, closed) {
    this.p = p; this.closed = closed; this.at = [0];
    for (let i = 1; i < p.length; i++) this.at.push(this.at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.length = this.at.at(-1);
  }

  point(s) {
    s = this.closed ? ((s % this.length) + this.length) % this.length : Math.min(this.length, Math.max(0, s));
    let a = 0, b = this.at.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.at[m] <= s) a = m; else b = m; }
    const t = (s - this.at[a]) / (this.at[b] - this.at[a] || 1), p = this.p[a], q = this.p[b];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  }
}

// ---------- models ----------

/** Loft a vehicle body from stations [z, roof height, half width]; anything between waist and roof edge is glass. */
function shell(s, stations, { floor, waist, paint = '#ffffff', glass = '#0c1114', pillar = 0.94, roof = 0.8, posts = [] }) {
  const ring = ([z, top, w]) => {
    const cabin = top > waist + 0.12, belt = Math.min(top - 0.05, waist), edge = cabin ? top - 0.07 : top - 0.03, k = cabin ? roof : 0.94;
    return [[w * 0.9, floor], [w * 0.985, floor + 0.14], [w, (floor + belt) / 2 + 0.06], [w * 0.985, belt], [w * k * 1.03, edge], [w * k * 0.86, top], [0, top + 0.03]].map(([x, y]) => [x, y, z]);
  };
  const rows = stations.map(ring), faces = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < 6; j++) {
    const a = stations[i], b = stations[i + 1], tall = Math.min(a[1], b[1]) > waist + 0.12, mixed = Math.max(a[1], b[1]) > waist + 0.12 && !tall;
    const steep = Math.abs(a[1] - b[1]) > 0.25;
    const isGlass = (j === 3 && (tall || (mixed && steep)) && !posts.includes(i)) || (j > 3 && steep && Math.max(a[1], b[1]) > waist + 0.3);
    for (const m of [1, -1]) { const f = (v) => [v[0] * m, v[1], v[2]]; faces.push([[f(rows[i][j]), f(rows[i][j + 1]), f(rows[i + 1][j + 1]), f(rows[i + 1][j])], isGlass ? glass : j === 0 ? '#1a1b1d' : paint]); }
  }
  for (const r of [rows[0], rows.at(-1)]) for (let j = 0; j < 6; j++) for (const m of [1, -1]) faces.push([[[0, r[j][1], r[j][2]], [r[j][0] * m, r[j][1], r[j][2]], [r[j + 1][0] * m, r[j + 1][1], r[j + 1][2]], [0, r[j + 1][1], r[j + 1][2]]], j === 0 ? '#1a1b1d' : paint]);
  // smooth normals within each colour
  const sums = new Map(), key = (v, c) => v.map((q) => q.toFixed(3)).join() + c, mid = (floor + waist) / 2 + 0.1, normals = faces.map(([q, c]) => {
    const u = q[2].map((v, k) => v - q[0][k]), w = q[3].map((v, k) => v - q[1][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const o = [0, 1, 2].map((k) => (q[0][k] + q[1][k] + q[2][k] + q[3][k]) / 4); o[1] -= mid; o[2] *= 0.25;
    const f = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0 ? -1 : 1, out = n.map((v) => v * f);
    for (const v of q) { const k2 = key(v, c), e = sums.get(k2) ?? [0, 0, 0]; out.forEach((x, k) => { e[k] += x; }); sums.set(k2, e); }
    return out;
  });
  faces.forEach(([q, c], i) => {
    s.color(c).quad(...q, normals[i]);
    for (let v = s.p.length - 18; v < s.p.length; v += 3) { const e = sums.get(key(s.p.slice(v, v + 3), c)), l = Math.hypot(...e) || 1; s.n[v] = e[0] / l; s.n[v + 1] = e[1] / l; s.n[v + 2] = e[2] / l; }
  });
  return s;
}

function wheel(s, x, z, r, side) {
  const N = 14, ring = (R, X, hex, inner = 0) => { s.color(hex); for (let k = 0; k < N; k++) { const a = (k / N) * 6.283, b = ((k + 1) / N) * 6.283, P = (t, q) => [X, r + Math.cos(t) * q, z + Math.sin(t) * q]; s.quad(P(a, inner), P(b, inner), P(b, R), P(a, R), [side, 0, 0]); } };
  s.color('#0b0b0c'); // tyre tread
  for (let k = 0; k < N; k++) { const a = (k / N) * 6.283, b = ((k + 1) / N) * 6.283, P = (t, X) => [X, r + Math.cos(t) * r, z + Math.sin(t) * r]; s.quad(P(a, x - side * 0.22), P(b, x - side * 0.22), P(b, x), P(a, x), [0, Math.cos((a + b) / 2), Math.sin((a + b) / 2)]); }
  ring(r * 1.17, x - side * 0.035, '#060607'); ring(r, x, '#121213', r * 0.66); ring(r * 0.66, x - side * 0.01, '#8d9296'); s.color('#1b1c1e');
  for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + 0.6, P = (t, q) => [x + side * 0.004, r + Math.cos(t) * q, z + Math.sin(t) * q]; s.tri(P(a - 0.4, r * 0.58), P(a + 0.4, r * 0.58), P(a, r * 0.2), [side, 0, 0]); }
}

function car({ stations, waist, r, wheels, w, ...rest }) {
  const body = shell(new Shape(), stations, { floor: 0.24, waist, ...rest }), trim = new Shape(), nose = stations.at(-1)[0], tail = stations[0][0];
  for (const z of wheels) for (const side of [1, -1]) wheel(trim, side * (w + 0.012), z, r, side);
  for (const side of [1, -1]) {
    trim.color('#ffffff', 1.2).box(side * w * 0.68, 0.6, nose - 0.03, w * 0.42, 0.13, 0.12); trim.color('#b3130d', 1.3).box(side * w * 0.72, 0.72, tail + 0.03, w * 0.4, 0.13, 0.12);
    trim.color('#16181a').box(side * (w + 0.09), waist, 0.72 + (stations.at(-3)[0] - 1.9), 0.18, 0.13, 0.09);
  }
  trim.color('#0d0e0f').box(0, 0.36, nose - 0.02, w * 1.1, 0.2, 0.1); trim.color('#e6e3d2').box(0, 0.45, tail - 0.0, 0.38, 0.12, 0.1).box(0, 0.4, nose + 0.02, 0.38, 0.11, 0.05);
  return { body, trim };
}

const MODELS = [
  { length: 4.6, width: 1.84, ...car({ w: 0.9, r: 0.33, waist: 0.93, wheels: [-1.36, 1.4], posts: [5], stations: [[-2.3, 0.72, 0.78], [-2.22, 0.98, 0.84], [-1.72, 1.04, 0.88], [-1.05, 1.4, 0.9], [-0.55, 1.46, 0.91], [-0.05, 1.47, 0.91], [0.03, 1.47, 0.91], [0.42, 1.43, 0.91], [1.15, 1.0, 0.9], [1.85, 0.88, 0.87], [2.2, 0.76, 0.8], [2.3, 0.6, 0.72]] }) },
  { length: 4.6, width: 1.92, ...car({ w: 0.94, r: 0.37, waist: 1.05, wheels: [-1.35, 1.38], posts: [2, 5], roof: 0.83, stations: [[-2.28, 0.95, 0.84], [-2.2, 1.2, 0.89], [-1.85, 1.62, 0.92], [-1.7, 1.66, 0.93], [-0.95, 1.7, 0.94], [-0.12, 1.7, 0.94], [-0.03, 1.7, 0.94], [0.45, 1.65, 0.94], [1.12, 1.12, 0.93], [1.85, 1.03, 0.9], [2.2, 0.9, 0.84], [2.3, 0.65, 0.78]] }) },
  { length: 12, width: 2.5, bus: true, ...(() => {
    const b = shell(new Shape(), [[-6, 2.95, 1.2], [-5.9, 3.05, 1.25], [-4.6, 3.1, 1.25], [-4.5, 3.1, 1.25], [-2.6, 3.1, 1.25], [-2.5, 3.1, 1.25], [-0.5, 3.1, 1.25], [-0.4, 3.1, 1.25], [1.6, 3.1, 1.25], [1.7, 3.1, 1.25], [3.6, 3.1, 1.25], [3.7, 3.1, 1.25], [5.8, 3.1, 1.25], [6, 2.95, 1.18]], { floor: 0.3, waist: 1.25, roof: 0.985, posts: [0, 2, 4, 6, 8, 10], paint: '#ffffff' }), t = new Shape();
    for (const z of [-3.2, 3.6]) for (const side of [1, -1]) wheel(t, side * 1.262, z, 0.48, side);
    t.color('#0c1114').box(0, 1.15, 6.01, 2.2, 1.4, 0.06).box(0, 1.6, -6.01, 1.9, 0.9, 0.05); t.color('#ffb545', 2.2).box(0, 2.66, 6.03, 1.5, 0.2, 0.06);
    for (const side of [1, -1]) { t.color('#ffffff', 1.2).box(side * 0.95, 0.62, 6.0, 0.36, 0.2, 0.1); t.color('#b3130d', 1.3).box(side * 1.0, 0.9, -6.0, 0.22, 0.36, 0.1); t.color('#2f7fb5').box(side * 1.245, 0.95, 0, 0.03, 0.22, 11.4); t.color('#141617').box(side * 1.5, 2.1, 5.8, 0.16, 0.42, 0.12); }
    return { body: b, trim: t };
  })() },
];

export function tramShapes() { // a five-part low-floor tram: a cab for each end and a middle section
  const make = (cab) => {
    const st = cab ? [[-3.3, 3.35, 1.3], [-0.6, 3.35, 1.3], [-0.5, 3.35, 1.3], [1.6, 3.35, 1.3], [2.5, 3.1, 1.24], [3.3, 1.75, 1.05], [3.45, 1.2, 0.95]] : [[-3.2, 3.35, 1.3], [-1.1, 3.35, 1.3], [-1, 3.35, 1.3], [1, 3.35, 1.3], [1.1, 3.35, 1.3], [3.2, 3.35, 1.3]];
    const s = shell(new Shape(), st, { floor: 0.18, waist: 1.15, roof: 0.985, paint: '#d9dcdd', posts: cab ? [1] : [1, 3] });
    for (const side of [1, -1]) s.color('#a5201c').box(side * 1.29, 0.7, cab ? -0.7 : 0, 0.03, 0.4, cab ? 5 : 6.4);
    s.color('#4b4f52').box(0, 3.38, cab ? -1 : 0, 1.7, 0.32, 3.4); s.color('#17181a').box(0, 0.4, cab ? -3.4 : -3.35, 2.2, 2.7, 0.5);
    if (cab) for (const side of [1, -1]) s.color('#ffffff', 2).box(side * 0.65, 0.95, 3.42, 0.24, 0.12, 0.1);
    return s;
  };
  return [make(true), make(false)];
}

function ferryShape() {
  const s = new Shape(), hull = (y0, y1, w0, w1, hex) => { // double-ended hull
    const line = (w, y) => { const o = []; for (let i = 0; i <= 24; i++) { const t = i / 24, z = -21 + 42 * t; o.push([w * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.94 + 0.03))), 0.55), y, z]); } return o; }, a = line(w0, y0), b = line(w1, y1);
    s.color(hex); for (let i = 0; i < 24; i++) for (const m of [1, -1]) { const f = (v) => [v[0] * m, v[1], v[2]]; s.quad(f(a[i]), f(a[i + 1]), f(b[i + 1]), f(b[i]), [m, 0, (i - 12) * 0.05]); }
    for (let i = 0; i < 24; i++) s.quad(b[i], b[i + 1], [-b[i + 1][0], y1, b[i + 1][2]], [-b[i][0], y1, b[i][2]], [0, 1, 0]);
  };
  hull(-1.2, 1.2, 3.6, 4.7, '#17492f'); hull(1.2, 1.5, 4.75, 4.75, '#e8d9a8');
  for (const [y, l, w] of [[1.5, 30, 8], [4.2, 26, 7.4]]) {
    s.color('#ecdfb4').box(0, y, 0, w, 0.9, l).box(0, y + 2.2, 0, w + 0.7, 0.3, l + 2); s.color('#1b2a2e').box(0, y + 0.9, 0, w - 0.1, 1.3, l - 0.2);
    s.color('#ecdfb4'); for (let z = -l / 2; z <= l / 2 + 0.1; z += l / 14) s.box(0, y + 0.9, z, w + 0.04, 1.3, 0.35);
  }
  for (const z of [-10.5, 10.5]) { s.color('#ecdfb4').box(0, 6.7, z, 3.4, 1, 3); s.color('#1b2a2e').box(0, 7.7, z, 3.3, 0.8, 2.9); s.color('#17492f').box(0, 8.5, z, 3.9, 0.2, 3.5); }
  s.color('#17492f').box(0, 6.7, 0, 2, 3, 2.6, 0, 0.9); s.color('#1a1a1a').box(0, 9.7, 0, 1.9, 0.5, 2.4);
  return s;
}

// ---------- movement ----------

/** Turn each road's centre line into a loop that runs up one side and back down the other. */
function loops(data, world) {
  const out = [], onRoad = (x, z) => world.kind(x, z) === 'road' && !world.isSolid(x, z);
  for (const r of data.routes) {
    const mid = new Path(Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2] / 10, r[i * 2 + 1] / 10])), n = Math.floor(mid.length / 4);
    let run = [];
    const finish = () => {
      if (run.length > 18) {
        const side = (k) => run.map((q) => [q[0] + q[2] * k, q[1] + q[3] * k]), smooth = (l) => l.map((v, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)]; return [(a[0] + 2 * v[0] + b[0]) / 4, (a[1] + 2 * v[1] + b[1]) / 4]; });
        const there = smooth(side(1)), back = smooth(side(-1)).reverse(), p = [...there, ...back, there[0]];
        out.push(new Path(p, true));
      }
      run = [];
    };
    for (let i = 0; i <= n; i++) {
      const [x, z] = mid.point(i * 4), a = mid.point(i * 4 - 3), b = mid.point(i * 4 + 3), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lx = (b[1] - a[1]) / d, lz = -(b[0] - a[0]) / d; // left of travel
      const o = [2.4, 1.9].find((k) => [1, -1].every((m) => onRoad(x + lx * (k + 0.8) * m, z + lz * (k + 0.8) * m)));
      if (o) run.push([x, z, lx * o, lz * o]); else finish();
    }
    finish();
  }
  return out;
}

export class Traffic {
  constructor(data, world, scene, count = 34) {
    this.world = world; this.o = new THREE.Object3D(); this.loops = loops(data, world); this.fresh = true; this.time = 0;
    const paint = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'paint', (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `{ vec3 v = normalize(vRay), n = inverseTransformDirection(normal, viewMatrix), r = reflect(v, n);
        float dark = 1. - smoothstep(.0, .06, dot(diffuseColor.rgb, vec3(.33))), f = mix(.05, .14, dark) + .8 * pow(1. - max(dot(-v, n), 0.), 5.);
        totalEmissiveRadiance += f * skyColor(vec3(r.x, abs(r.y), r.z)) * mix(.35, 1., skyVisible(vRay + cameraPosition, vec3(0.)) * step(0., r.y)); }`);
    });
    const plain = lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'trim', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * step(.7, max(diffuseColor.r, .0)) * mix(.4, 5., uNight);'); });
    const inst = (shape, mat, n) => { const m = new THREE.InstancedMesh(shape.geometry(), mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
    this.models = MODELS.map((m) => ({ ...m, meshes: [inst(m.body, paint, count), inst(m.trim, plain, count)] }));
    for (const m of this.models) m.meshes[0].setColorAt(0, new THREE.Color());
    this.cars = Array.from({ length: count }, (_, i) => ({ id: i, model: i % 9 === 4 ? 2 : i % 5 < 3 ? 0 : 1, paint: new THREE.Color(i % 9 === 4 ? '#dfe8ee' : PAINTS[i % PAINTS.length]), x: 1e6, z: 1e6, s: 0, v: 0, top: 8 + rand(i, 3) * 4, blocked: 0, pass: 0 }));

    let [a, b] = data.trams.slice().sort((p, q) => q.length - p.length).map((l) => Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2] / 10, l[i * 2 + 1] / 10])).map((p) => new Path(p)).sort((p, q) => q.length - p.length);
    { const s = a.length / 2, p = a.point(s), q = a.point(s + 5), o = b.p.reduce((m, v) => (Math.hypot(v[0] - p[0], v[1] - p[1]) < Math.hypot(m[0] - p[0], m[1] - p[1]) ? v : m)); // keep left here too
      if ((o[0] - p[0]) * (q[1] - p[1]) - (o[1] - p[1]) * (q[0] - p[0]) > 0) [a, b] = [new Path(a.p.slice().reverse()), new Path(b.p.slice().reverse())]; }
    const stopsOn = (path) => { // where the front of a tram halts: half a platform past the middle of each stop
      const at = data.stops.map(({ s: [x, z] }) => { let best = 1e9, where = 0; for (let k = 0; k < path.length; k += 3) { const p = path.point(k), d = Math.hypot(p[0] - x / 10, p[1] - z / 10); if (d < best) { best = d; where = k; } } return best < 7 ? where + 33 : null; }).filter((v) => v !== null && v < path.length - 40).sort((p, q) => p - q);
      return at.filter((v, i) => !i || v - at[i - 1] > 60);
    };
    const halts = new Map([a, b].map((p) => [p, stopsOn(p)]));
    this.trams = [a, a, b, b].map((path, i) => ({ path, stops: halts.get(path), s: path.length * (0.12 + 0.5 * (i % 2)) + i * 60, v: 0, wait: 0, next: 0 }));
    const [cab, middle] = tramShapes(); this.tramMeshes = [inst(cab, paint, 16), inst(middle, paint, 24)];

    // ferries between Circular Quay and the harbour
    const route = [[150, -850], [156, -920], [170, -1050], [225, -1230], [330, -1420], [560, -1560], [900, -1640], [1300, -1660], [1330, -1720], [900, -1720], [520, -1660], [270, -1500], [170, -1290], [118, -1080], [112, -930], [116, -860], [132, -832], [150, -850]];
    const curve = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x, 0, z)), true).getSpacedPoints(300).map((v) => [v.x, v.z]);
    this.ferryPath = new Path(curve, true); this.ferries = [0, 0.36, 0.7].map((t) => ({ s: t * this.ferryPath.length, v: 7 })); this.ferryMesh = inst(ferryShape(), plain, 3);
    const foam = new THREE.PlaneGeometry(9, 46).rotateX(-Math.PI / 2).translate(0, 0, -38);
    this.wake = new THREE.InstancedMesh(foam, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv; vec3 p = position; p.x *= .5 + uv.y * 1.2; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }',
      fragmentShader: 'varying vec2 vU; uniform float uTime; float h(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9, 78.2))) * 43758.5); } void main() { float e = 1. - abs(vU.x * 2. - 1.), n = .5 + .5 * h(vec2(vU.x * 26., vU.y * 60. + uTime * 9.)); gl_FragColor = vec4(vec3(.85, .92, .95), smoothstep(0., .5, e) * n * vU.y * vU.y * .5); }' }), 3);
    this.wake.frustumCulled = false; scene.add(this.wake);
  }

  #spawn(c, hero, view) {
    for (let n = 0; n < 30; n++) {
      const path = this.loops[Math.floor(Math.random() * this.loops.length)], s = Math.random() * path.length, [x, z] = path.point(s), dx = x - hero.x, dz = z - hero.z, d = Math.hypot(dx, dz);
      if (d > REACH - 15 || d < 18 || (!this.fresh && d < 150 && dx * view.x + dz * view.z > 0) || this.cars.some((o) => o !== c && Math.hypot(o.x - x, o.z - z) < 16)) continue;
      Object.assign(c, { path, s, x, z, v: c.top * 0.7, blocked: 0, pass: 0 }); this.#place(c); return;
    }
  }

  #place(c) {
    const h = this.models[c.model].bus ? 3.4 : 1.4, f = c.path.point(c.s + h), r = c.path.point(c.s - h);
    c.x = (f[0] + r[0]) / 2; c.z = (f[1] + r[1]) / 2; c.heading = Math.atan2(f[0] - r[0], f[1] - r[1]);
  }

  update(dt, hero, view) {
    this.time += dt;
    const up = hero.y - this.world.height(hero.x, hero.z); // how far the player is off the ground
    const { cars } = this;
    for (const c of cars) {
      if (!c.path || Math.hypot(c.x - hero.x, c.z - hero.z) > REACH) { if (this.loops.length && (this.fresh || Math.random() < dt * 2)) this.#spawn(c, hero, view); if (!c.path) continue; }
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading), half = this.models[c.model].length / 2;
      let room = 40, by = null;
      const look = (x, z, half2, wide, who) => { const dx = x - c.x, dz = z - c.z, ahead = dx * fx + dz * fz; if (ahead > 0 && ahead < 40 && Math.abs(dx * fz - dz * fx) < wide) { const gap = ahead - half - half2; if (gap < room) { room = gap; by = who; } } };
      if (c.pass <= 0) for (const o of cars) if (o !== c && o.path && !(o.by === c && o.id > c.id)) look(o.x, o.z, Math.abs(Math.cos(o.heading - c.heading)) > 0.7 ? this.models[o.model].length / 2 : 1.2, 1.9, o);
      if (up < 2.5) look(hero.x, hero.z, 0.4, 1.7, null);
      c.by = by; c.pass -= dt;
      const a = c.path.point(c.s + 9), b = c.path.point(c.s + 15), bend = Math.abs(Math.atan2(Math.sin(Math.atan2(b[0] - a[0], b[1] - a[1]) - c.heading), Math.cos(Math.atan2(b[0] - a[0], b[1] - a[1]) - c.heading)));
      const want = Math.min(c.top, Math.max(0, (room - 2) * 0.9), bend > 0.5 ? 3 : 99);
      c.v += Math.max(-9 * dt, Math.min(2.6 * dt, want - c.v)); c.v = Math.max(0, c.v);
      c.blocked = c.v < 0.2 && by ? c.blocked + dt : 0; if (c.blocked > 5) { c.pass = 2.5; c.blocked = 0; } // sort out standoffs at crossings
      c.s = (c.s + c.v * dt) % c.path.length; this.#place(c);
    }
    this.fresh = false; const on = this.#under(hero), { trams } = this;
    for (const t of trams) {
      if (t.runaway) { t.v += Math.max(-7 * dt, Math.min(3 * dt, t.runaway.v - t.v)); t.s = Math.min(t.path.length - 1, t.s + t.v * dt); if (t.runaway.v === 0 && t.v < 0.05) t.runaway = null; continue; }
      if ((t.wait -= dt) > 0) continue;
      const stop = t.stops.find((v) => v > t.s + 0.5) ?? 1e9, end = t.path.length - 1, left = Math.min(stop, end) - t.s;
      let clear = 99; for (let k = 2; k < 22; k += 2) { const [x, z] = t.path.point(t.s + k); if (Math.hypot(x - hero.x, z - hero.z) < 1.9 && up < 3) { clear = k - 3; break; } }
      const want = Math.min(9, 0.6 + left * 0.35, Math.max(0, clear)); t.v += Math.max(-4 * dt, Math.min(1.2 * dt, want - t.v)); t.s += Math.max(0, t.v) * dt;
      if (left < 0.6) { t.v = 0; t.wait = 7; if (stop >= end) t.s = 0; else t.s = stop + 0.01; }
    }
    for (const f of this.ferries) { f.s += f.v * dt; const u = f.s % this.ferryPath.length, near = Math.min(u, this.ferryPath.length - u); f.v = Math.min(7, 1.2 + near * 0.05); }
    this.#carry(on, hero, dt); this.#bump(hero, up);
    this.world.movers = [...this.tramParts()].filter((p) => Math.hypot(p.x - hero.x, p.z - hero.z) < 45).map((p) => ({ top: (x, z) => this.#roof(p, x, z) }));
  }

  /** Height of a tram's roof at a spot, or -Infinity beside it. */
  #roof(p, x, z) {
    const dx = x - p.x, dz = z - p.z, s = Math.sin(p.heading), c = Math.cos(p.heading), f = dx * s + dz * c, r = dx * c - dz * s; if (Math.abs(f) > 3.45 || Math.abs(r) > 1.45) return -Infinity;
    const a = this.world.height(p.x + s * 2.6, p.z + c * 2.6), b = this.world.height(p.x - s * 2.6, p.z - c * 2.6); return (a + b) / 2 + ((a - b) / 5.2) * f + (Math.abs(r) < 0.95 && Math.abs(f + (p.cab ? 1 : 0)) < 1.8 ? 3.72 : 3.42);
  }
  /** The car the player is standing on. */
  #under(hero) { for (const p of this.tramParts()) if (Math.abs(p.x - hero.x) + Math.abs(p.z - hero.z) < 6) { const t = this.#roof(p, hero.x, hero.z); if (Math.abs(hero.y - t) < 0.3) { const s = Math.sin(p.heading), c = Math.cos(p.heading), dx = hero.x - p.x, dz = hero.z - p.z; return { tram: p.tram, k: p.k, f: dx * s + dz * c, r: dx * c - dz * s }; } } return null; }
  /** Take the player along with it. */
  #carry(on, hero, dt) {
    this.riding = null; if (!on) return; const p = [...this.tramParts()].find((q) => q.tram === on.tram && q.k === on.k); if (!p) return;
    const s = Math.sin(p.heading), c = Math.cos(p.heading), x = p.x + s * on.f + c * on.r, z = p.z + c * on.f - s * on.r; if (Math.hypot(x - hero.x, z - hero.z) > 3) return; this.riding = { ...on, x: (x - hero.x) / dt, z: (z - hero.z) / dt }; hero.x = x; hero.z = z; const y = this.#roof(p, x, z); if (y > -1e3) hero.y = y;
  }

  /** Vehicles are solid to the player. */
  #bump(hero, up) {
    const box = (x, z, heading, l, w, h) => {
      const dx = hero.x - x, dz = hero.z - z; if (Math.abs(dx) + Math.abs(dz) > l + 3 || up > h) return;
      const s = Math.sin(heading), c = Math.cos(heading), f = dx * s + dz * c, r = dx * c - dz * s, pf = l / 2 + 0.4 - Math.abs(f), pr = w / 2 + 0.4 - Math.abs(r);
      if (pf <= 0 || pr <= 0) return;
      if (pr < pf) { const k = Math.sign(r || 1) * pr; hero.x += c * k; hero.z -= s * k; } else { const k = Math.sign(f || 1) * pf; hero.x += s * k; hero.z += c * k; }
    };
    for (const c of this.cars) if (c.path) { const m = this.models[c.model]; box(c.x, c.z, c.heading, m.length, m.width, m.bus ? 3 : 1.4); }
    for (const p of this.tramParts()) if (hero.y < this.#roof(p, hero.x, hero.z) - 0.6 || this.#roof(p, hero.x, hero.z) === -Infinity) box(p.x, p.z, p.heading, 6.6, 2.6, 3.3);
  }

  *tramParts() {
    for (const t of this.trams) for (let k = 0; k < 10; k++) { // two five-part trams coupled together, 67 m in all
      const mid = t.s - 3.4 - k * 6.7, a = t.path.point(mid + 2.6), b = t.path.point(mid - 2.6);
      if (mid < 3) continue; // still beyond the end of the line
      yield { tram: t, k, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, heading: Math.atan2(a[0] - b[0], a[1] - b[1]) + (k % 5 === 4 ? Math.PI : 0), cab: k % 5 === 0 || k % 5 === 4 };
    }
  }

  draw(eye) {
    const { o } = this, put = (m, x, y, z, h, pitch = 0) => { o.position.set(x, y, z); o.rotation.set(pitch, h, 0, 'YXZ'); o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix); };
    const all = [...this.models.flatMap((m) => m.meshes), ...this.tramMeshes, this.ferryMesh, this.wake];
    const lie = (x, z, h, half) => { const s = Math.sin(h) * half, c = Math.cos(h) * half, f = this.world.height(x + s, z + c), r = this.world.height(x - s, z - c); return [(f + r) / 2, Math.atan2(r - f, half * 2)]; }; // height and pitch on the slope
    for (const m of all) m.count = 0;
    for (const c of this.cars) if (c.path && Math.hypot(c.x - eye.x, c.z - eye.z) < REACH + 40) { const { meshes } = this.models[c.model]; meshes[0].setColorAt(meshes[0].count, c.paint); const [y, tip] = lie(c.x, c.z, c.heading, this.models[c.model].length * 0.3); for (const m of meshes) put(m, c.x, y - 0.13, c.z, c.heading, tip); }
    for (const p of this.tramParts()) if (Math.hypot(p.x - eye.x, p.z - eye.z) < 500) { const [y, tip] = lie(p.x, p.z, p.heading, 2.6); put(this.tramMeshes[p.cab ? 0 : 1], p.x, y + 0.02, p.z, p.heading, tip); }
    for (const f of this.ferries) { const a = this.ferryPath.point(f.s + 9), b = this.ferryPath.point(f.s - 9), h = Math.atan2(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; put(this.ferryMesh, x, -1.5 + Math.sin(this.time * 0.7 + f.s * 0.01) * 0.08, z, h); if (f.v > 3) put(this.wake, x, -1.42, z, h); }
    this.wake.material.uniforms.uTime.value = this.time;
    for (const m of all) { m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
