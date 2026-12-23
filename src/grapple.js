// The grapple gun: a chunky hand-built launcher with a drum of steel cable under the barrel and a three-pronged claw in the
// muzzle. This file picks where the claw goes, runs the pendulum, and draws the gun, cable and claw.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';

const REACH = 78, CLEAR = 2.6, REEL = 15, CLIMB = 17, HANG = 2.15; // metres; HANG is from feet to the raised hand
const TURNS = [14, 26, 40, 56, 74].flatMap((a) => [a, -a]), TILTS = [58, 44, 32, 21];

const BORE = 0.075, MUZZLE = 0.47; // the barrel's height above the hand, and how far it reaches past it
const DARK = '#2a2e32', STEEL = '#9aa2a8', ORANGE = '#e8762a', WOOD = '#8a5a34', BRASS = '#c79a4b';

/** Rings along z, from [radius, z, colour] rows. */
function pipe(s, x, y, rows, n = 12) {
  for (let i = 0; i + 1 < rows.length; i++) { const [r0, z0, hex] = rows[i], [r1, z1] = rows[i + 1], k = Math.hypot(r1 - r0, z1 - z0) || 1; if (hex) s.color(hex); for (let j = 0; j < n; j++) { const a = (j / n) * 6.2832, b = ((j + 1) / n) * 6.2832, m = (a + b) / 2, P = (t, r, z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; s.quad(P(a, r0, z0), P(b, r0, z0), P(b, r1, z1), P(a, r1, z1), [(Math.cos(m) * (z1 - z0)) / k, (Math.sin(m) * (z1 - z0)) / k, (r0 - r1) / k + 1e-5]); } }
}

/** The gun, with the hand at its origin and the barrel along +z. */
function body() {
  const s = new Shape();
  s.color(WOOD).box(0, -0.075, -0.012, 0.04, 0.125, 0.058).color(DARK).box(0, -0.085, -0.012, 0.046, 0.016, 0.066); // grip
  s.color(DARK).box(0, 0.035, 0.02, 0.066, 0.085, 0.25).color(ORANGE).box(0, 0.118, 0.0, 0.05, 0.022, 0.2).box(0.034, 0.055, -0.02, 0.006, 0.034, 0.1).box(-0.034, 0.055, -0.02, 0.006, 0.034, 0.1); // housing
  s.color(STEEL).box(0, 0.0, 0.045, 0.012, 0.035, 0.012).color(DARK).box(0, -0.012, 0.052, 0.014, 0.01, 0.075); // trigger and guard
  for (const e of [1, -1]) s.color(STEEL).box(e * 0.042, 0.0, 0.075, 0.012, 0.12, 0.05); // cheeks that carry the drum
  pipe(s, 0, BORE, [[0.0, 0.13, DARK], [0.036, 0.13], [0.036, 0.2], [0.027, 0.21, STEEL], [0.027, 0.36], [0.04, 0.37, ORANGE], [0.04, 0.45], [0.033, MUZZLE, DARK], [0.02, MUZZLE], [0.02, 0.43, '#0b0c0d'], [0, 0.43]]); // barrel
  pipe(s, 0, BORE - 0.052, [[0, 0.15, BRASS], [0.015, 0.155], [0.015, 0.36], [0, 0.37]], 8); // gas bottle
  s.color(WOOD).box(0, -0.035, 0.285, 0.036, 0.07, 0.05); s.color(DARK).box(0, 0.115, 0.19, 0.012, 0.03, 0.03).box(0, 0.115, 0.42, 0.01, 0.028, 0.012); // foregrip and sights
  pipe(s, 0, 0.07, [[0, -0.15, STEEL], [0.022, -0.15], [0.026, -0.11, DARK], [0.026, -0.1]], 10); return s;
}

/** The cable drum, turning about x. */
function drum() {
  const s = new Shape(); for (const e of [1, -1]) for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832, b = ((i + 1) / 14) * 6.2832, P = (t, r, x) => [x, Math.cos(t) * r, Math.sin(t) * r]; s.color(i % 7 ? BRASS : DARK).tri([e * 0.034, 0, 0], P(a, 0.066, e * 0.034), P(b, 0.066, e * 0.034), [e, 0, 0]).quad(P(a, 0.066, e * 0.034), P(b, 0.066, e * 0.034), P(b, 0.066, e * 0.026), P(a, 0.066, e * 0.026), [0, Math.cos((a + b) / 2), Math.sin((a + b) / 2)]); s.color('#4a5055').quad(P(a, 0.054, -0.026), P(b, 0.054, -0.026), P(b, 0.054, 0.026), P(a, 0.054, 0.026), [0, Math.cos((a + b) / 2), Math.sin((a + b) / 2)]); }
  return s;
}

/** Three hooked prongs round a steel point, along +z. */
function claw() {
  const s = new Shape(); pipe(s, 0, 0, [[0.012, -0.05, DARK], [0.018, 0.02, STEEL], [0.018, 0.05], [0.0, 0.12]], 8);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.2832 + 0.52, c = Math.cos(a), n = Math.sin(a), at = (r, z, w) => [c * r - n * w, n * r + c * w, z], bar = (r0, z0, r1, z1, t) => { for (const e of [1, -1]) { s.quad(at(r0, z0, -0.008), at(r0, z0, 0.008), at(r1, z1, 0.008), at(r1, z1, -0.008), e > 0 ? [c, n, 0.3] : [-c, -n, -0.3]); s.quad(at(r0, z0, e * 0.008), at(r0 + t, z0, e * 0.008), at(r1 + t, z1, e * 0.008), at(r1, z1, e * 0.008), [-n * e, c * e, 0]); } }; s.color(ORANGE); bar(0.016, 0.02, 0.055, 0.06, 0.012); s.color(STEEL); bar(0.055, 0.06, 0.044, 0.125, 0.008); }
  return s;
}

export class Grapple {
  constructor(world, scene) {
    this.world = world; this.line = null; this.side = 1; this.target = null; this.age = 0; this.checked = 0; this.wait = 0;
    this.up = new THREE.Vector3(0, 1, 0); this.tmp = new THREE.Vector3();
    const metal = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.4 }), 'gear');
    this.gun = new THREE.Mesh(body().geometry(), metal); this.spool = new THREE.Mesh(drum().geometry(), metal); this.spool.position.set(0, 0.055, 0.075); this.gun.add(this.spool);
    this.claw = new THREE.Mesh(claw().geometry(), metal); this.aim = new THREE.Vector3(0, -1, 0); this.reel = 0; this.wound = 0;
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 5, 1, true).translate(0, 0.5, 0), lit(new THREE.MeshBasicMaterial({ color: '#23272a' })));
    this.mark = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 24), lit(new THREE.MeshBasicMaterial({ color: '#ffc266', transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide })));
    this.mark.renderOrder = 20;
    for (const m of [this.gun, this.spool, this.claw]) { m.castShadow = true; m.frustumCulled = false; }
    for (const m of [this.cable, this.mark]) { m.frustumCulled = false; m.visible = false; }
    scene.add(this.gun, this.claw, this.cable, this.mark);
  }

  /** The best place in reach for a claw when heading along (fx, fz), or null. */
  find(pos, vel, fx, fz) {
    if (this.locked) return null; // not found yet, in the story's first chapter
    const speed = Math.hypot(vel.x, vel.z), want = Math.min(34, 13 + speed * 0.7), from = { x: pos.x, y: pos.y + 1.9, z: pos.z };
    let best = null;
    for (const turn of TURNS) for (const tilt of TILTS) {
      const a = turn / 57.3, e = tilt / 57.3, c = Math.cos(a), s = Math.sin(a), k = Math.cos(e), dir = { x: (fx * c - fz * s) * k, y: Math.sin(e), z: (fz * c + fx * s) * k };
      const hit = this.world.raycast(from, dir, REACH);
      if (!hit || hit.normal.y) continue;
      const rise = hit.point.y - pos.y, along = (hit.point.x - pos.x) * fx + (hit.point.z - pos.z) * fz, side = (hit.point.x - pos.x) * -fz + (hit.point.z - pos.z) * fx;
      if (rise < 6.5) continue;
      const score = Math.abs(along - want) / want + Math.abs(rise - 24) / 26 + Math.abs(side) / 34 + (Math.sign(side) === this.side ? 0.3 : 0);
      if (!best || score < best.score) best = { score, point: hit.point, normal: hit.normal, along, side };
    }
    return best;
  }

  /** Fire at the best spot. Returns true if the claw bit. */
  fire(pos, vel, fx, fz) {
    const hit = this.find(pos, vel, fx, fz);
    if (!hit) { this.wait = 0.2; return false; }
    this.hook(pos, vel, fx, fz, hit); return true;
  }

  /** Clamp on at a spot found by find(). */
  hook(pos, vel, fx, fz, hit) {
    // Swing about a point drawn in towards the street, so the arc follows the road instead of ending in the wall.
    const pull = 0.3, pivot = new THREE.Vector3(pos.x + fx * hit.along - fz * hit.side * pull, hit.point.y, pos.z + fz * hit.along + fx * hit.side * pull);
    this.line = { anchor: new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z), normal: hit.normal, pivot, length: pivot.distanceTo(this.tmp.copy(pos).setY(pos.y + HANG)) };
    this.side = Math.sign(hit.side) || 1; this.age = 0; this.checked = 0; this.pivotFloor = null;
    const rope = this.tmp.copy(pos).setY(pos.y + HANG).sub(pivot).normalize(), out = vel.dot(rope), before = vel.length();
    if (out > 0) { vel.addScaledVector(rope, -out); const now = vel.length(); if (now > 1) vel.multiplyScalar((now + (before - now) * 0.75) / now); } // a taut line turns the fall into forward speed
  }

  release() { this.line = null; }

  /** One small step of swinging: adds forces to vel. Follow with constrain() after moving. */
  pull(dt, pos, vel, wish, fx, fz, up = false) {
    const l = this.line, { pivot } = l, speed = vel.length();
    this.age += dt; this.checked += dt;
    // winch in until the bottom of the arc clears the street
    const room = pivot.y - Math.max(this.world.floorAt(pos.x, pos.z, pos.y), this.world.height(pos.x, pos.z)) - CLEAR - HANG;
    if (l.length > Math.max(4, room)) l.length = Math.max(4, room, l.length - (speed > 18 ? REEL * 1.8 : REEL) * dt);
    if (up) { l.length = Math.max(2.4, l.length - CLIMB * dt); const k = Math.exp(-1.6 * dt); vel.x *= k; vel.z *= k; if (vel.y < 0) vel.y *= Math.exp(-9 * dt); } // the winch pulls straight up the line
    if (!up && room < l.length + 3 && vel.y < 0) { const gap = pos.y - (pivot.y - room - HANG); if (gap < 3) vel.y *= Math.exp(-(3 - Math.max(-1, gap)) * 4 * dt); } // the winch brakes hard just above the street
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

  /** Which way the gun points: along the line, at the spot it would hit, or wherever the forearm carries it. rest is the forearm's direction. */
  #point(hand, rest, face) {
    const to = this.line ? this.line.anchor : this.target?.point, want = this.tmp; if (to) want.copy(to).sub(hand).normalize(); else want.copy(rest).multiplyScalar(0.75).addScaledVector(face, 0.45).normalize();
    this.aim.lerp(want, this.line ? 1 : 0.22); if (this.aim.lengthSq() < 0.01) this.aim.copy(want); this.aim.normalize();
  }

  /** Put the gun in the right hand, and draw the cable and claw. rest: forearm direction; right and face: the body's own axes. */
  draw(hand, rest, right, face, show, camera) {
    if (this.locked) show = false;
    const l = this.line, z = this.aim; this.gun.visible = show; this.#point(hand, rest, face);
    const y = new THREE.Vector3().crossVectors(right, z); if (y.lengthSq() < 1e-3) y.copy(face).negate(); y.normalize(); const x = new THREE.Vector3().crossVectors(y, z).normalize(); y.crossVectors(z, x);
    this.gun.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); this.gun.position.copy(hand).addScaledVector(z, l && this.age < 0.16 ? -0.07 * (1 - this.age / 0.16) : 0); // a short kick as it fires
    const muzzle = new THREE.Vector3(0, BORE, MUZZLE).applyQuaternion(this.gun.quaternion).add(this.gun.position); this.cable.visible = !!l; this.claw.visible = show || !!l;
    if (l) {
      this.reel += Math.abs(this.wound - l.length) * 9 + (this.age < 0.12 ? 1.1 : 0); this.wound = l.length; this.spool.rotation.x = this.reel;
      const along = new THREE.Vector3().subVectors(l.anchor, muzzle), far = along.length(), shot = Math.min(1, this.age / 0.11); along.divideScalar(far); // the claw flies out, then bites
      this.cable.position.copy(muzzle); this.cable.quaternion.setFromUnitVectors(this.up, along); this.cable.scale.set(1, far * shot, 1);
      this.claw.position.copy(muzzle).addScaledVector(along, far * shot); this.claw.scale.setScalar(2.1); if (shot < 1) this.claw.quaternion.copy(this.gun.quaternion); else this.claw.lookAt(this.claw.position.x - l.normal.x, this.claw.position.y, this.claw.position.z - l.normal.z);
    } else { this.claw.position.copy(muzzle).addScaledVector(z, -0.015); this.claw.quaternion.copy(this.gun.quaternion); this.claw.scale.setScalar(1); } // folded in the muzzle
    this.mark.visible = !l && !!this.target;
    if (this.mark.visible) { this.mark.position.copy(this.target.point); this.mark.scale.setScalar(Math.max(1, camera.position.distanceTo(this.mark.position) / 22)); this.mark.quaternion.copy(camera.quaternion); }
  }
}
