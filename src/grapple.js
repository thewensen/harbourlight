// Nell's stringers: a leather cuff on each wrist that shoots a pale, stretchy fibre. It sets as it flies, fans out and sticks where it hits.
// This file picks where the strand goes, runs the pendulum, and draws the cuffs and strands.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';

const REACH = 78, CLEAR = 2.6, REEL = 15, CLIMB = 17, HANG = 2.15; // metres; HANG is from feet to the raised hand
const TURNS = [14, 26, 40, 56, 74].flatMap((a) => [a, -a]), TILTS = [58, 44, 32, 21];

const NOZZLE = new THREE.Vector3(0, 0.074, 0.05), FLIGHT = 0.11; // where the fibre leaves the cuff, and how long it takes to land
const DARK = '#2a2e32', STEEL = '#9aa2a8', ORANGE = '#e8762a', LEATHER = '#5b3a24', BRASS = '#c79a4b';
const BASIS = new THREE.Matrix4(), [A, B, MID, FOOT, HUB, ALONG, ACROSS, OVER, SIDE, LOOK, LOOSE] = Array.from({ length: 11 }, () => new THREE.Vector3()), clamp = (v) => Math.min(1, Math.max(0, v));

/** Rings along z, from [radius, z, colour] rows. */
function pipe(s, x, y, rows, n = 12) {
  for (let i = 0; i + 1 < rows.length; i++) { const [r0, z0, hex] = rows[i], [r1, z1] = rows[i + 1], k = Math.hypot(r1 - r0, z1 - z0) || 1; if (hex) s.color(hex); for (let j = 0; j < n; j++) { const a = (j / n) * 6.2832, b = ((j + 1) / n) * 6.2832, m = (a + b) / 2, P = (t, r, z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; s.quad(P(a, r0, z0), P(b, r0, z0), P(b, r1, z1), P(a, r1, z1), [(Math.cos(m) * (z1 - z0)) / k, (Math.sin(m) * (z1 - z0)) / k, (r0 - r1) / k + 1e-5]); } }
}

/** The wrist device: a rigger's leather cuff with a canister, a tension wheel and a nozzle. The forearm runs along +z, and +y is the back of the hand. */
function cuff() {
  const s = new Shape(); pipe(s, 0, 0, [[0.05, -0.062, STEEL], [0.059, -0.062], [0.059, -0.052], [0.056, -0.05, LEATHER], [0.056, 0.022], [0.059, 0.024, STEEL], [0.059, 0.034], [0.046, 0.034]], 16);
  for (const z of [-0.032, 0.004]) pipe(s, 0, 0, [[0.056, z - 0.007, DARK], [0.0595, z - 0.006], [0.0595, z + 0.006], [0.056, z + 0.007]], 16); // straps
  s.color(DARK).box(0, 0.05, -0.012, 0.05, 0.018, 0.082); // the plate the works sit on
  pipe(s, 0.011, 0.08, [[0, -0.056, BRASS], [0.012, -0.054], [0.0145, -0.045], [0.0145, 0.004], [0.009, 0.014, STEEL], [0.009, 0.022]], 10); // canister
  pipe(s, 0.0, 0.074, [[0.009, 0.018, ORANGE], [0.0135, 0.02], [0.0135, 0.046], [0.0095, 0.052, DARK], [0.005, 0.052], [0.005, 0.04, '#0b0c0d'], [0, 0.04]], 10); // nozzle
  for (const e of [1, -1]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, b = ((i + 1) / 12) * 6.2832, P = (t, r, x) => [-0.017 + x, 0.079 + Math.cos(t) * r, -0.022 + Math.sin(t) * r]; s.color(i % 3 ? STEEL : ORANGE).tri(P(0, 0, e * 0.005), P(a, 0.018, e * 0.005), P(b, 0.018, e * 0.005), [e, 0, 0]); if (e > 0) s.quad(P(a, 0.018, 0.005), P(b, 0.018, 0.005), P(b, 0.018, -0.005), P(a, 0.018, -0.005), [0, Math.cos((a + b) / 2), Math.sin((a + b) / 2)]); } // tension wheel
  return s;
}

const PARTS = 3, STEPS = 26, RAYS = 11, JOINS = 2, PIECES = PARTS * STEPS + RAYS * 3 + (RAYS - 1) * JOINS * 2;

/** One shot of the pale fibre: three threads twisted together that open into a ragged fan where they stick. Drawn as ribbons that face the camera. */
class Strand {
  constructor(scene, material) {
    const g = new THREE.BufferGeometry(), index = []; for (let i = 0; i < PIECES; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.p = new THREE.BufferAttribute(new Float32Array(PIECES * 12), 3).setUsage(THREE.DynamicDrawUsage); this.n = new THREE.BufferAttribute(new Float32Array(PIECES * 12), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p); g.setAttribute('normal', this.n); g.setIndex(index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh); this.rays = []; this.end = new THREE.Vector3(); this.speed = new THREE.Vector3(); this.age = 0; this.gone = 0;
  }

  /** Stick to a wall: choose where each thread of the fan lands, keeping them on the wall. */
  stick(world, { anchor: a, normal: n }) {
    this.anchor = a.clone(); const l = Math.hypot(n.x, n.z) || 1, nx = n.x / l, nz = n.z / l; this.out = new THREE.Vector3(nx, 0, nz); this.rays = []; this.gone = 0; let seed = Math.abs(a.x * 12.9 + a.y * 78.2 + a.z * 37.7); const rnd = () => (seed = (seed * 16807 + 11) % 2147483647) / 2147483647; seed = Math.floor(seed * 1000) + 1; rnd();
    for (let i = 0; i < RAYS; i++) {
      const t = ((i + 0.25 + rnd() * 0.5) / RAYS) * 6.2832, c = Math.cos(t), s = Math.sin(t); let r = 0.75 + rnd() * 1.15, found = null;
      for (let k = 0; k < 3 && !found; k++, r *= 0.55) { const from = { x: a.x - nz * c * r + nx * 0.7, y: a.y + s * r, z: a.z + nx * c * r + nz * 0.7 }, hit = world.raycast(from, { x: -nx, y: 0, z: -nz }, 1.3); if (hit) found = new THREE.Vector3(hit.point.x + nx * 0.05, from.y, hit.point.z + nz * 0.05); }
      this.rays.push(found ?? a.clone().addScaledVector(this.out, 0.05));
    }
  }

  #piece(a, b, wa, wb, eye) {
    SIDE.subVectors(b, a); LOOK.subVectors(eye, a); const far = LOOK.length(); SIDE.cross(LOOK).normalize(); if (!Number.isFinite(SIDE.x)) SIDE.set(1, 0, 0); LOOK.divideScalar(far || 1).setY(LOOK.y + 0.8).normalize();
    const thin = far * 0.00085, k = this.at * 12, p = this.p.array, n = this.n.array; let j = k; // never thinner than a pixel or so, or it would flicker far away
    for (const [q, w] of [[a, wa], [b, wb]]) { const r = w > 0 ? Math.max(w, thin) : 0; for (const e of [-1, 1]) { p[j] = q.x + SIDE.x * r * e; p[j + 1] = q.y + SIDE.y * r * e; p[j + 2] = q.z + SIDE.z * r * e; n[j] = LOOK.x + SIDE.x * e * 0.6; n[j + 1] = LOOK.y; n[j + 2] = LOOK.z + SIDE.z * e * 0.6; j += 3; } }
    this.at++;
  }

  /** from: the nozzle, or the loose end. shot: 0 to 1 while it flies out. slack: metres of sag. size: 1, falling to 0 as it dries up. */
  draw(from, shot, slack, size, eye) {
    this.at = 0; this.mesh.visible = true; const hub = HUB.copy(this.anchor).addScaledVector(this.out, 0.32), along = ALONG.subVectors(hub, from), far = along.length(); along.divideScalar(far || 1);
    hub.addScaledVector(along, -Math.min(0.5, far * 0.1)); const a = ACROSS.set(along.z, 0, -along.x); if (a.lengthSq() < 1e-3) a.set(1, 0, 0); a.normalize(); const b = OVER.crossVectors(along, a), reach = far * shot, wave = Math.exp(-this.age * 6.5) * Math.min(0.55, far * 0.02), tip = 1 - shot, turns = Math.max(2, far / 3.2) * 6.2832;
    const point = (part, t, out) => { // t: 0 at the wrist, 1 at the hub
      const s = Math.sin(Math.PI * t), twist = t * turns + part * 2.0944, loose = (0.013 + 0.05 * s * wave * 3 + (part ? 0.02 : 0) * s + t * t * tip * 0.5) * Math.min(1, t * 14), ripple = wave * s * Math.sin(t * 15 - this.age * 46);
      out.lerpVectors(from, hub, t * shot); out.addScaledVector(a, Math.cos(twist) * loose + ripple).addScaledVector(b, Math.sin(twist) * loose + ripple * 0.5); out.y -= slack * s; return out;
    };
    for (let part = 0; part < PARTS; part++) { const w = (part ? 0.0065 : 0.012) * size; point(part, 0, A); for (let i = 0; i < STEPS; i++) { point(part, (i + 1) / STEPS, B); const thick = (k) => w * Math.min(1, 0.4 + k * 0.12); this.#piece(A, B, thick(i), shot < 1 && i === STEPS - 1 ? w * 0.3 : thick(i + 1), eye); A.copy(B); } }
    const open = clamp((this.age - 0.09) / 0.12); if (open > 0 && this.rays.length) { // the fan slaps on and spreads
      const at = (i, t, out) => { const r = this.rays[i]; out.lerpVectors(hub, FOOT.lerpVectors(this.anchor, r, open), t); return out.addScaledVector(this.out, -Math.sin(Math.PI * t) * 0.07); }; // drawn in a little, like pulled dough
      for (let i = 0; i < RAYS; i++) { const w = (i % 3 ? 0.007 : 0.011) * size; at(i, 0, A); for (let k = 1; k <= 3; k++) { at(i, k / 3, B); this.#piece(A, B, w, k === 3 ? w * 2.6 : w, eye); A.copy(B); } }
      for (let i = 0; i < RAYS - 1; i++) for (let k = 0; k < JOINS; k++) { const t = 0.42 + k * 0.3 + ((i * 7 + k * 3) % 5) * 0.035; if ((i * 5 + k * 3) % 7 === 0) continue; at(i, t, A); at(i + 1, t + 0.05 - ((i * 3) % 4) * 0.03, B); MID.lerpVectors(A, B, 0.5).lerp(hub, 0.09); this.#piece(A, MID, 0.005 * size, 0.004 * size, eye); this.#piece(MID, B, 0.004 * size, 0.005 * size, eye); } // a few threads caught across, with gaps
    }
    this.mesh.geometry.setDrawRange(0, this.at * 6); this.p.needsUpdate = this.n.needsUpdate = true;
  }

  /** Let go: the wrist end drops, and the fibre dries up and thins away. */
  drop(from, vel) { this.end.copy(from); this.speed.copy(vel).multiplyScalar(0.35); this.gone = 1e-4; this.far = Math.max(1, this.anchor.distanceTo(from)); this.age = Math.max(this.age, 0.3); }
  fall(dt, eye) {
    this.gone += dt; if (this.gone > 1.5) { this.gone = 0; this.mesh.visible = false; return; }
    this.speed.y -= 14 * dt; this.speed.multiplyScalar(Math.exp(-0.7 * dt)); this.end.addScaledVector(this.speed, dt); const d = B.subVectors(this.end, this.anchor), l = d.length(), max = this.far * (1 - this.gone * 0.3); if (l > max) { this.end.copy(this.anchor).addScaledVector(d, max / l); d.divideScalar(l); const o = this.speed.dot(d); if (o > 0) this.speed.addScaledVector(d, -o); }
    const start = LOOSE.copy(this.end); this.draw(start, 1, Math.min(2.5, this.gone * this.far * 0.09), Math.max(0.05, 1 - (this.gone / 1.5) ** 2), eye);
  }
}

export class Grapple {
  constructor(world, scene) {
    this.world = world; this.line = null; this.side = 1; this.target = null; this.age = 0; this.checked = 0; this.wait = 0; this.reach = REACH; this.climb = CLIMB; // both can be upgraded, see rewards.js
    this.up = new THREE.Vector3(0, 1, 0); this.tmp = new THREE.Vector3();
    const metal = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), 'gear'), fibre = lit(new THREE.MeshLambertMaterial({ color: '#eef0ea', emissive: '#c9d2d6', emissiveIntensity: 0.22, side: THREE.DoubleSide }), 'fibre'), shape = cuff().geometry();
    this.arm = 1; this.cuffs = [new THREE.Mesh(shape, metal), new THREE.Mesh(shape, metal)]; // left, right; arm: which one is in use
    this.strands = [0, 1, 2].map(() => new Strand(scene, fibre)); this.strand = null; this.drawn = null; this.clock = 0; this.vel = new THREE.Vector3();
    this.mark = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 24), lit(new THREE.MeshBasicMaterial({ color: '#ffc266', transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide })));
    this.mark.renderOrder = 20;
    for (const m of this.cuffs) { m.castShadow = true; m.frustumCulled = false; }
    this.mark.frustumCulled = false; this.mark.visible = false; scene.add(...this.cuffs, this.mark);
  }

  /** The best place in reach for a strand when heading along (fx, fz), or null. */
  find(pos, vel, fx, fz) {
    if (this.locked) return null; // not found yet, in the story's first chapter
    const speed = Math.hypot(vel.x, vel.z), want = Math.min(34, 13 + speed * 0.7), from = { x: pos.x, y: pos.y + 1.9, z: pos.z };
    let best = null;
    for (const turn of TURNS) for (const tilt of TILTS) {
      const a = turn / 57.3, e = tilt / 57.3, c = Math.cos(a), s = Math.sin(a), k = Math.cos(e), dir = { x: (fx * c - fz * s) * k, y: Math.sin(e), z: (fz * c + fx * s) * k };
      const hit = this.world.raycast(from, dir, this.reach);
      if (!hit || hit.normal.y) continue;
      const rise = hit.point.y - pos.y, along = (hit.point.x - pos.x) * fx + (hit.point.z - pos.z) * fz, side = (hit.point.x - pos.x) * -fz + (hit.point.z - pos.z) * fx;
      if (rise < 6.5) continue;
      const score = Math.abs(along - want) / want + Math.abs(rise - 24) / 26 + Math.abs(side) / 34 + (Math.sign(side) === this.side ? 0.3 : 0);
      if (!best || score < best.score) best = { score, point: hit.point, normal: hit.normal, along, side };
    }
    return best;
  }

  /** Fire at the best spot. Returns true if it stuck. */
  fire(pos, vel, fx, fz) {
    const hit = this.find(pos, vel, fx, fz);
    if (!hit) { this.wait = 0.2; return false; }
    this.hook(pos, vel, fx, fz, hit); return true;
  }

  /** Stick to a spot found by find(). */
  hook(pos, vel, fx, fz, hit) {
    // Swing about a point drawn in towards the street, so the arc follows the road instead of ending in the wall.
    const pull = 0.3, pivot = new THREE.Vector3(pos.x + fx * hit.along - fz * hit.side * pull, hit.point.y, pos.z + fz * hit.along + fx * hit.side * pull);
    this.line = { anchor: new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z), normal: hit.normal, pivot, length: pivot.distanceTo(this.tmp.copy(pos).setY(pos.y + HANG)) };
    this.side = Math.sign(hit.side) || 1; this.arm = this.side > 0 ? 1 : 0; this.age = 0; this.checked = 0; this.pivotFloor = null;
    const rope = this.tmp.copy(pos).setY(pos.y + HANG).sub(pivot).normalize(), out = vel.dot(rope), before = vel.length();
    if (out > 0) { vel.addScaledVector(rope, -out); const now = vel.length(); if (now > 1) vel.multiplyScalar((now + (before - now) * 0.75) / now); } // a taut line turns the fall into forward speed
  }

  release() { this.line = null; }

  /** One small step of swinging: adds forces to vel. Follow with constrain() after moving. */
  pull(dt, pos, vel, wish, fx, fz, up = false) {
    const l = this.line, { pivot } = l, speed = vel.length();
    this.age += dt; this.checked += dt;
    // draw in until the bottom of the arc clears the street
    const room = pivot.y - Math.max(this.world.floorAt(pos.x, pos.z, pos.y), this.world.height(pos.x, pos.z)) - CLEAR - HANG;
    if (l.length > Math.max(4, room)) l.length = Math.max(4, room, l.length - (speed > 18 ? REEL * 1.8 : REEL) * dt);
    if (up) { l.length = Math.max(2.4, l.length - this.climb * dt); const k = Math.exp(-1.6 * dt); vel.x *= k; vel.z *= k; if (vel.y < 0) vel.y *= Math.exp(-9 * dt); } // the cuff pulls straight up the strand
    if (!up && room < l.length + 3 && vel.y < 0) { const gap = pos.y - (pivot.y - room - HANG); if (gap < 3) vel.y *= Math.exp(-(3 - Math.max(-1, gap)) * 4 * dt); } // it brakes hard just above the street
    if (!up && pos.y + HANG < pivot.y - 1 && speed < 31) { vel.x += fx * 9 * dt; vel.z += fz * 9 * dt; } // leaning into it
    const side = wish.x * -fz + wish.z * fx; vel.x += -fz * side * 15 * dt; vel.z += fx * side * 15 * dt;
    if (this.checked > 0.15) { // let go if a building has come between
      this.checked = 0;
      const from = { x: pos.x, y: pos.y + HANG, z: pos.z }, d = this.tmp.copy(l.anchor).sub(from), far = d.length(); d.divideScalar(far);
      const hit = this.world.raycast(from, d, far - 1.2);
      if (hit) { this.wait = 0.05; this.line = null; }
    }
  }

  /** Keep the player on the end of the line. */
  constrain(pos, vel) {
    const l = this.line; if (!l) return;
    const d = this.tmp.set(pos.x, pos.y + HANG, pos.z).sub(l.pivot), far = d.length();
    if (far <= l.length) return;
    d.divideScalar(far); const n = Math.ceil((far - l.length) / 0.25), move = (l.length - far) / n;
    for (let i = 0; i < n; i++) { pos.addScaledVector(d, move); this.world.pushOut(pos, 0.4, 1.85); } // small moves, so the line can't drag anyone through a wall
    const out = vel.dot(d); if (out > 0) vel.addScaledVector(d, -out);
  }

  /** Direction the body hangs along. */
  hang(pos, out) { return out.copy(this.line.anchor).sub(this.tmp.set(pos.x, pos.y + HANG, pos.z)).normalize(); }

  /** Everything this draws, for hiding and for tests. */
  get meshes() { return [...this.cuffs, ...this.strands.map((t) => t.mesh), this.mark]; }

  /** wrists: for the left and the right, where it is (at), which way the forearm points (along) and the back of the hand (out). */
  draw(wrists, show, camera, vel) {
    if (this.locked) show = false; const eye = camera.position, now = performance.now() / 1000, dt = Math.min(0.05, Math.max(0, now - this.clock)); this.clock = now; const l = this.line;
    wrists.forEach(({ at, along, out }, i) => { const m = this.cuffs[i], x = A.crossVectors(out, along).normalize(), y = B.crossVectors(along, x); m.visible = show; m.quaternion.setFromRotationMatrix(BASIS.makeBasis(x, y, along)); m.position.copy(at).addScaledVector(along, -0.035); m.scale.set(1.16, 1.16, 1.05); });
    if (l !== this.drawn) { // a new strand, or none; the old one falls away
      if (this.strand) { this.strand.drop(this.tip, vel); this.strand = null; }
      if (l) { this.strand = this.strands.find((t) => !t.gone && t !== this.strand) ?? this.strands.reduce((a, b) => (a.gone > b.gone ? a : b)); this.strand.stick(this.world, l); }
      this.drawn = l;
    }
    const nozzle = (this.tip ??= new THREE.Vector3()); if (this.strand) { nozzle.copy(NOZZLE).multiply(this.cuffs[0].scale).applyQuaternion(this.cuffs[this.arm].quaternion).add(this.cuffs[this.arm].position); this.strand.age = this.age; this.strand.draw(nozzle, Math.min(1, this.age / FLIGHT), 0, 1, eye); }
    for (const t of this.strands) if (t.gone) t.fall(dt, eye);
    this.mark.visible = !l && !!this.target;
    if (this.mark.visible) { this.mark.position.copy(this.target.point); this.mark.scale.setScalar(Math.max(1, camera.position.distanceTo(this.mark.position) / 22)); this.mark.quaternion.copy(camera.quaternion); }
  }

  /** Put everything away at once. */
  hide() { for (const t of this.strands) t.gone = 0; this.strand = this.drawn = null; for (const m of this.meshes) m.visible = false; }
}
