// Cars and buses on the roads (keeping left), light rail on George Street, and ferries on the harbour.
import * as THREE from 'three';
import { MODELS, tramParts, ferry, vehicleMaterial, underMaterial, underShape } from './vehicles.js';
import { rand, KERB } from './city.js';
import { Wear } from './wear.js';

const REACH = 260, PAINTS = ['#e9eae8', '#e9eae8', '#1b1d20', '#7f868b', '#b4b9bc', '#3a4046', '#7a1712', '#1b3558', '#59636b', '#dfe1df', '#26282b', '#2f4a43'], VANS = ['#e9eae8', '#e4e5e2', '#aeb4b8'];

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
    this.world = world; this.o = new THREE.Object3D(); this.loops = loops(data, world); world.kerb = KERB; this.wear = new Wear(data, world, scene, this.loops); this.fresh = true; this.time = 0;
    const mesh = (g, mat, n, cast = true) => { const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = m.receiveShadow = cast; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
    const inst = (v, n) => { v.geometry.setAttribute('state', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); return mesh(v.geometry, vehicleMaterial(v), n); }; // state: how far the wheels have turned, brake lights, speed, and a number of its own
    const under = (half, wide, lamps, n) => { const m = mesh(underShape(half, wide), underMaterial(half, wide, lamps), n, false); m.renderOrder = 1; return m; };
    const many = (k) => Math.ceil(count * [0.45, 0.4, 0.25, 0.3, 0.25][k]);
    this.models = MODELS.map((m, k) => ({ ...m, mesh: inst(m, many(k)) })); this.under = { car: under(2.3, 0.92, 1.5, count), bus: under(6, 1.25, 1.8, many(2)), tram: under(3.3, 1.3, 0, 40) };
    for (const m of this.models) m.mesh.setColorAt(0, new THREE.Color());
    this.cars = Array.from({ length: count }, (_, i) => { const model = [0, 1, 3, 1, 2, 0, 4, 1, 3, 0, 1][i % 11]; return { id: i, model, paint: new THREE.Color(model === 2 ? '#ffffff' : model === 4 ? VANS[i % VANS.length] : PAINTS[(i * 7) % PAINTS.length]), roll: 0, brake: 0, seed: rand(i, 8), x: 1e6, z: 1e6, s: 0, v: 0, top: 8 + rand(i, 3) * 4, blocked: 0, pass: 0 }; });

    let [a, b] = data.trams.slice().sort((p, q) => q.length - p.length).map((l) => Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2] / 10, l[i * 2 + 1] / 10])).map((p) => new Path(p)).sort((p, q) => q.length - p.length);
    { const s = a.length / 2, p = a.point(s), q = a.point(s + 5), o = b.p.reduce((m, v) => (Math.hypot(v[0] - p[0], v[1] - p[1]) < Math.hypot(m[0] - p[0], m[1] - p[1]) ? v : m)); // keep left here too
      if ((o[0] - p[0]) * (q[1] - p[1]) - (o[1] - p[1]) * (q[0] - p[0]) > 0) [a, b] = [new Path(a.p.slice().reverse()), new Path(b.p.slice().reverse())]; }
    const stopsOn = (path) => { // where the front of a tram halts: half a platform past the middle of each stop
      const at = data.stops.map(({ s: [x, z] }) => { let best = 1e9, where = 0; for (let k = 0; k < path.length; k += 3) { const p = path.point(k), d = Math.hypot(p[0] - x / 10, p[1] - z / 10); if (d < best) { best = d; where = k; } } return best < 7 ? where + 33 : null; }).filter((v) => v !== null && v < path.length - 40).sort((p, q) => p - q);
      return at.filter((v, i) => !i || v - at[i - 1] > 60);
    };
    const halts = new Map([a, b].map((p) => [p, stopsOn(p)]));
    this.trams = [a, a, b, b].map((path, i) => ({ path, stops: halts.get(path), s: path.length * (0.12 + 0.5 * (i % 2)) + i * 60, v: 0, wait: 0, next: 0 }));
    const [cab, middle] = tramParts(); this.tramMeshes = [inst(cab, 18), inst(middle, 27)];

    // ferries between Circular Quay and the harbour
    const route = [[150, -850], [156, -920], [170, -1050], [225, -1230], [330, -1420], [560, -1560], [900, -1640], [1300, -1660], [1330, -1720], [900, -1720], [520, -1660], [270, -1500], [170, -1290], [118, -1080], [112, -930], [116, -860], [132, -832], [150, -850]];
    const curve = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x, 0, z)), true).getSpacedPoints(300).map((v) => [v.x, v.z]);
    this.ferryPath = new Path(curve, true); this.ferries = [0, 0.36, 0.7].map((t) => ({ s: t * this.ferryPath.length, v: 7 })); this.ferryMesh = inst(ferry(), 3);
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
      c.v += Math.max(-9 * dt, Math.min(2.6 * dt, want - c.v)); c.v = Math.max(0, c.v); c.brake += ((want < c.v - 0.4 || c.v < 0.3 ? 1 : 0) - c.brake) * Math.min(1, dt * 8); c.roll = (c.roll + (c.v * dt) / 0.34) % (Math.PI * 200);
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
    this.wear.update(eye.x, eye.z);
    const { o } = this, put = (m, x, y, z, h, pitch = 0) => { o.position.set(x, y, z); o.rotation.set(pitch, h, 0, 'YXZ'); o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix); };
    const all = [...this.models.map((m) => m.mesh), ...Object.values(this.under), ...this.tramMeshes, this.ferryMesh, this.wake];
    const lie = (x, z, h, half) => { const s = Math.sin(h) * half, c = Math.cos(h) * half, f = this.world.height(x + s, z + c), r = this.world.height(x - s, z - c); return [(f + r) / 2, Math.atan2(r - f, half * 2)]; }; // height and pitch on the slope
    for (const m of all) m.count = 0;
    for (const c of this.cars) if (c.path && Math.hypot(c.x - eye.x, c.z - eye.z) < REACH + 40) {
      const { mesh: m, bus, length } = this.models[c.model], [y, tip] = lie(c.x, c.z, c.heading, length * 0.3); if (m.count >= m.instanceMatrix.count) continue;
      m.setColorAt(m.count, c.paint); m.geometry.attributes.state.setXYZW(m.count, c.roll, c.brake, c.v, c.seed); put(m, c.x, y - 0.13, c.z, c.heading, tip); if (Math.hypot(c.x - eye.x, c.z - eye.z) < 160) put(bus ? this.under.bus : this.under.car, c.x, y - 0.1, c.z, c.heading, tip);
    }
    for (const p of this.tramParts()) if (Math.hypot(p.x - eye.x, p.z - eye.z) < 500) { const [y, tip] = lie(p.x, p.z, p.heading, 2.6); put(this.tramMeshes[p.cab ? 0 : 1], p.x, y + 0.02, p.z, p.heading, tip); if (Math.hypot(p.x - eye.x, p.z - eye.z) < 120) put(this.under.tram, p.x, y + 0.05, p.z, p.heading, tip); }
    for (const p of this.world.parked ?? []) if (Math.hypot(p.x - eye.x, p.z - eye.z) < 500) put(this.tramMeshes[p.cab ? 0 : 1], p.x, p.y, p.z, p.heading);
    for (const f of this.ferries) { const a = this.ferryPath.point(f.s + 9), b = this.ferryPath.point(f.s - 9), h = Math.atan2(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; put(this.ferryMesh, x, -1.5 + Math.sin(this.time * 0.7 + f.s * 0.01) * 0.08, z, h); if (f.v > 3) put(this.wake, x, -1.42, z, h); }
    this.wake.material.uniforms.uTime.value = this.time;
    for (const m of all) { m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; if (m.geometry.attributes.state) m.geometry.attributes.state.needsUpdate = true; }
  }
}
