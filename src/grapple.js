// The grapple: a winch pack worn on the back pays out a steel cable from a trapeze-style handlebar, with a claw that
// clamps onto a real wall. This file picks where the claw goes, runs the pendulum, and draws the gear.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';

const REACH = 78, CLEAR = 2.6, REEL = 15, CLIMB = 17, HANG = 2.15; // metres; HANG is from feet to handlebar
const TURNS = [14, 26, 40, 56, 74].flatMap((a) => [a, -a]), TILTS = [58, 44, 32, 21];

export class Grapple {
  constructor(world, scene) {
    this.world = world; this.line = null; this.side = 1; this.target = null; this.age = 0; this.checked = 0; this.wait = 0;
    this.up = new THREE.Vector3(0, 1, 0); this.tmp = new THREE.Vector3();
    const metal = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), 'gear');
    const bar = new Shape().color('#2b2f33').box(0, -0.022, 0, 0.66, 0.044, 0.044).color('#e07a2c'); // handlebar with orange grips
    for (const x of [-0.24, 0.24]) bar.box(x, -0.029, 0, 0.15, 0.058, 0.058);
    bar.color('#8d959b').box(0, -0.05, 0, 0.09, 0.14, 0.08);
    const pack = new Shape().color('#2b2f33').box(0, -0.12, 0, 0.25, 0.26, 0.1, 0, 0.9).color('#e07a2c').box(0, 0.02, -0.054, 0.17, 0.05, 0.012).color('#8d959b').box(0, -0.09, -0.055, 0.13, 0.09, 0.03).color('#1c1f22');
    for (const x of [-0.095, 0.095]) pack.box(x, 0.1, 0.02, 0.045, 0.1, 0.05);
    const claw = new Shape().color('#e07a2c').box(0, -0.12, 0, 0.16, 0.24, 0.1).color('#50575d'); for (const x of [-0.17, 0.17]) claw.box(x, -0.17, 0.02, 0.07, 0.34, 0.14);
    this.bar = new THREE.Mesh(bar.geometry(), metal); this.pack = new THREE.Mesh(pack.geometry(), metal); this.claw = new THREE.Mesh(claw.geometry(), metal);
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 5, 1, true).translate(0, 0.5, 0), lit(new THREE.MeshBasicMaterial({ color: '#23272a' })));
    this.mark = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 24), lit(new THREE.MeshBasicMaterial({ color: '#ffc266', transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide })));
    this.mark.renderOrder = 20;
    for (const m of [this.bar, this.pack, this.claw]) { m.castShadow = true; m.frustumCulled = false; }
    for (const m of [this.cable, this.mark, this.claw]) { m.frustumCulled = false; m.visible = false; }
    scene.add(this.bar, this.claw, this.cable, this.mark);
  }

  /** The best place in reach for a claw when heading along (fx, fz), or null. */
  find(pos, vel, fx, fz) {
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

  /** Place the handlebar, cable and claw; left and right are the hands in world space. */
  draw(left, right, show, camera) {
    const l = this.line; this.bar.visible = this.pack.visible = show;
    this.cable.visible = this.claw.visible = !!l;
    if (l) {
      const mid = this.bar.position.addVectors(left, right).multiplyScalar(0.5), x = this.tmp.subVectors(left, right).normalize().clone(), y = new THREE.Vector3().subVectors(l.anchor, mid), far = y.length(); y.divideScalar(far);
      const z = new THREE.Vector3().crossVectors(x, y).normalize(); this.bar.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
      const shot = Math.min(1, this.age / 0.09); // the claw flies out, then bites
      this.cable.position.copy(mid); this.cable.quaternion.setFromUnitVectors(this.up, y); this.cable.scale.set(1, far * shot, 1);
      this.claw.position.copy(mid).addScaledVector(y, far * shot); this.claw.lookAt(this.claw.position.x + l.normal.x, this.claw.position.y, this.claw.position.z + l.normal.z);
    }
    this.mark.visible = !l && !!this.target;
    if (this.mark.visible) { this.mark.position.copy(this.target.point); this.mark.scale.setScalar(Math.max(1, camera.position.distanceTo(this.mark.position) / 22)); this.mark.quaternion.copy(camera.quaternion); }
  }
}
