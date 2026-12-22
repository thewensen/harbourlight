// The Currawong: the player's body, how it moves, and how it is animated.
// Movement is velocity based and keeps full momentum in the air, so a swing can be added as another mode.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';

export const BODY = { radius: 0.4, height: 1.85 };
const SPEED = { walk: 3.4, run: 12 }, GRAVITY = 24, JUMP = 10.5;
const INK = '#23262e', COAT = '#2f343f', WHITE = '#e9e6dc', TEAL = '#1fa79b', AMBER = '#ffb224', LEATHER = '#5a4334', SKIN = '#b98560';

const part = (paint, mat, parent, x = 0, y = 0, z = 0) => {
  const s = new Shape();
  paint(s);
  const o = new THREE.Mesh(s.geometry(), mat);
  o.position.set(x, y, z); o.castShadow = true;
  parent.add(o);
  return o;
};

/** Rounded limb hanging down from the origin: rows of [y, half width x, half depth z, colour, z offset]. */
function loft(s, rows, sides = 10) {
  for (let i = 0; i + 1 < rows.length; i++) {
    const [ya, xa, za, hex, oa = 0] = rows[i], [yb, xb, zb, , ob = 0] = rows[i + 1];
    s.color(hex);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, b = ((k + 1) / sides) * Math.PI * 2, m = (a + b) / 2;
      const P = (t, x, z, y, o) => [Math.sin(t) * x, y, Math.cos(t) * z + o];
      s.quad(P(a, xa, za, ya, oa), P(b, xa, za, ya, oa), P(b, xb, zb, yb, ob), P(a, xb, zb, yb, ob), [Math.sin(m), 0, Math.cos(m)]);
    }
  }
}

function buildBody() {
  const root = new THREE.Group(), mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);
  part((s) => loft(s, [[0.1, 0.17, 0.12, INK], [0.02, 0.19, 0.135, LEATHER], [-0.03, 0.19, 0.135, INK], [-0.14, 0.15, 0.12, INK], [-0.15, 0, 0, INK]]), mat, hips);
  const chest = new THREE.Group(); chest.position.y = 0.08; hips.add(chest);
  part((s) => {
    loft(s, [[0.56, 0.0, 0.0, COAT], [0.55, 0.07, 0.07, COAT], [0.5, 0.17, 0.1, COAT], [0.44, 0.235, 0.13, COAT], [0.3, 0.215, 0.145, COAT], [0.12, 0.175, 0.125, COAT], [-0.02, 0.185, 0.135, COAT]], 12);
    s.color(WHITE).quad([-0.05, 0.47, 0.128], [0.05, 0.47, 0.128], [0.02, 0.08, 0.138], [-0.02, 0.08, 0.138], [0, 0, 1]); // pale shirt front
    s.color(LEATHER).box(-0.02, 0.1, -0.17, 0.22, 0.3, 0.1); // flat satchel
  }, mat, chest);
  const head = new THREE.Group(); head.position.y = 0.57; chest.add(head);
  part((s) => {
    loft(s, [[0.29, 0, 0, INK], [0.285, 0.06, 0.07, INK], [0.24, 0.105, 0.12, INK], [0.17, 0.115, 0.13, INK], [0.1, 0.105, 0.122, SKIN], [0.03, 0.075, 0.09, SKIN], [-0.04, 0.055, 0.055, SKIN]], 12);
    s.color('#15171c').box(0, 0.11, 0.095, 0.2, 0.075, 0.07); // goggle band
    s.color(AMBER, 1.6).box(-0.047, 0.122, 0.122, 0.07, 0.05, 0.03).box(0.047, 0.122, 0.122, 0.07, 0.05, 0.03);
    for (let i = 0; i < 4; i++) s.color(i === 1 ? WHITE : INK).tri([-0.03 + i * 0.012, 0.27 - i * 0.045, -0.06], [0.03 - i * 0.012, 0.27 - i * 0.045, -0.06], [0, 0.31 - i * 0.05, -0.26 + i * 0.03]); // swept hair
  }, mat, head);
  const scarf = part((s) => loft(s, [[0.05, 0.085, 0.09, TEAL], [0.0, 0.115, 0.12, TEAL], [-0.05, 0.09, 0.095, TEAL]]), mat, chest, 0, 0.55, 0);
  const strip = (len, w0, w1, hex, tip) => (s) => {
    s.color(hex).quad([-w0, 0, 0], [w0, 0, 0], [w1, -len * 0.75, 0], [-w1, -len * 0.75, 0], [0, 0, -1]);
    s.color(tip).quad([-w1, -len * 0.75, 0], [w1, -len * 0.75, 0], [w1 * 0.7, -len, 0], [-w1 * 0.7, -len, 0], [0, 0, -1]);
  };
  const trail = part(strip(0.42, 0.05, 0.07, TEAL, TEAL), mat, chest, -0.07, 0.54, -0.11);
  const trail2 = part(strip(0.42, 0.07, 0.045, TEAL, AMBER), mat, trail, 0, -0.41, 0);
  const tails = [-1, 1].map((k) => part(strip(0.62, 0.1, 0.12, COAT, WHITE), mat, hips, k * 0.095, 0.04, -0.13));
  const arms = [-1, 1].map((k) => {
    const upper = part((s) => loft(s, [[0.05, 0, 0, COAT], [0.03, 0.06, 0.06, COAT], [-0.08, 0.062, 0.065, COAT], [-0.29, 0.046, 0.05, COAT], [-0.31, 0.03, 0.03, COAT]]), mat, chest, k * 0.255, 0.43, 0);
    const lower = part((s) => loft(s, [[0.02, 0.04, 0.04, COAT], [-0.1, 0.048, 0.05, COAT], [-0.2, 0.04, 0.042, TEAL], [-0.24, 0.04, 0.042, LEATHER], [-0.31, 0.038, 0.048, LEATHER], [-0.38, 0.025, 0.035, LEATHER], [-0.4, 0, 0, LEATHER]]), mat, upper, 0, -0.29, 0);
    return { upper, lower, side: k };
  });
  const legs = [-1, 1].map((k) => {
    const upper = part((s) => loft(s, [[0.05, 0.07, 0.08, INK], [-0.1, 0.09, 0.1, INK], [-0.4, 0.06, 0.066, INK], [-0.44, 0.045, 0.05, INK]]), mat, hips, k * 0.1, -0.06, 0);
    const lower = part((s) => {
      loft(s, [[0.02, 0.055, 0.06, INK], [-0.1, 0.062, 0.07, INK, -0.01], [-0.17, 0.062, 0.068, LEATHER, -0.01], [-0.38, 0.05, 0.055, LEATHER], [-0.42, 0.05, 0.06, LEATHER]]);
      s.color(LEATHER).box(0, -0.46, 0.05, 0.1, 0.09, 0.27).color(WHITE).box(0, -0.48, 0.05, 0.108, 0.035, 0.285);
    }, mat, upper, 0, -0.42, 0);
    return { upper, lower, side: k };
  });
  return { root, hips, chest, head, scarf, trail, trail2, tails, arms, legs };
}

const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export class Hero {
  constructor(world, scene) {
    this.world = world;
    this.body = buildBody();
    scene.add(this.body.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.heading = 0; this.phase = 0; this.air = 0; this.sinceJump = 9; this.crouch = 0; this.sway = 0; this.time = 0;
    this.safe = new THREE.Vector3();
    this.grounded = false; this.splashed = false;
  }

  place(x, y, z, heading = this.heading) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.safe.copy(this.pos); this.heading = heading; this.splashed = false; this.sync();
  }

  /** wish: desired direction on the ground (length 0..1); run and jump are held buttons. */
  update(dt, wish, run, jump, pressed) {
    const { pos, vel, world } = this;
    const target = wish.clone().multiplyScalar(run ? SPEED.run : SPEED.walk);
    const grip = this.grounded ? (wish.lengthSq() ? 7 : 11) : 2.2;
    if (this.grounded || wish.lengthSq()) { vel.x = ease(vel.x, target.x, grip, dt); vel.z = ease(vel.z, target.z, grip, dt); }
    this.sinceJump = pressed ? 0 : this.sinceJump + dt;
    if (this.sinceJump < 0.14 && this.air < 0.12 && vel.y <= 0.1) { vel.y = JUMP; this.air = 1; this.sinceJump = 9; this.grounded = false; }
    vel.y -= GRAVITY * (vel.y > 0 && !jump ? 2 : 1) * dt;
    vel.y = Math.max(vel.y, -70);

    const steps = Math.ceil((Math.hypot(vel.x, vel.z) * dt) / 0.25) || 1, wasFalling = vel.y, [x0, z0, x1, z1] = world.bounds;
    for (let i = 0; i < steps; i++) {
      pos.x += (vel.x * dt) / steps; pos.z += (vel.z * dt) / steps;
      if (pos.y < 30) { pos.x = Math.min(x1 - 3, Math.max(x0 + 3, pos.x)); pos.z = Math.min(z1 - 3, Math.max(z0 + 3, pos.z)); }
      const wall = world.pushOut(pos, BODY.radius, BODY.height);
      if (wall) { const into = vel.x * wall.x + vel.z * wall.z; if (into < 0) { vel.x -= wall.x * into; vel.z -= wall.z * into; } }
    }
    const floor = world.floorAt(pos.x, pos.z, pos.y);
    pos.y += vel.y * dt;
    const stick = this.grounded && vel.y <= 0 && pos.y - floor < 0.6; // stay on the ground down steps and ramps
    if (pos.y <= floor || stick) {
      if (!this.grounded) this.crouch = Math.min(1, -wasFalling / 24);
      pos.y = floor; vel.y = 0; this.grounded = true; this.air = 0;
      if (world.isLand(pos.x, pos.z) || floor > 1) this.safe.copy(pos);
    } else { this.grounded = false; this.air += dt; }
    if (pos.y < -1.7) this.splashed = true;

    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0.4) {
      const want = Math.atan2(vel.x, vel.z), diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
      this.heading += diff * (1 - Math.exp(-11 * dt));
      this.sway = ease(this.sway, diff * Math.min(1, speed / 8), 8, dt);
    } else this.sway = ease(this.sway, 0, 8, dt);
    this.sync(); this.animate(dt, speed);
  }

  sync() { this.body.root.position.copy(this.pos); this.body.root.rotation.y = this.heading; }

  animate(dt, speed) {
    const b = this.body, run = Math.min(1, Math.max(0, (speed - 3) / 7)), move = Math.min(1, speed / 1.6);
    this.time += dt;
    this.phase += dt * (speed < 0.2 ? 0 : 4.2 + speed * 0.82);
    this.crouch = ease(this.crouch, 0, 7, dt);
    const s = Math.sin(this.phase), breathe = Math.sin(this.time * 1.8) * 0.012;
    const to = (o, x, z = 0, rate = 16) => { o.rotation.x = ease(o.rotation.x, x, rate, dt); o.rotation.z = ease(o.rotation.z, z, rate, dt); };
    if (this.grounded) {
      b.hips.position.y = ease(b.hips.position.y, 0.95 - run * 0.06 - this.crouch * 0.3 + Math.abs(Math.cos(this.phase)) * 0.05 * move, 20, dt);
      to(b.hips, run * 0.26, -this.sway * 0.35); to(b.chest, run * 0.1 + breathe + this.crouch * 0.4); to(b.head, -run * 0.26);
      b.chest.rotation.y = s * 0.16 * move; b.hips.rotation.y = -s * 0.1 * move;
      for (const { upper, lower, side } of b.legs) {
        const k = s * side, back = Math.max(0, -Math.cos(this.phase) * side);
        to(upper, -k * (0.42 + run * 0.6) * move - run * 0.25 - this.crouch * 0.9, 0, 30); to(lower, (back * (0.75 + run * 1.1) + 0.08) * move + this.crouch * 1.5, 0, 30);
      }
      for (const { upper, lower, side } of b.arms) { to(upper, s * side * (0.4 + run * 0.65) * move, side * (0.1 + run * 0.08), 30); to(lower, -(0.14 + run * 1.35) * (0.4 + move * 0.6)); }
    } else {
      const up = this.vel.y > 0 ? 1 : 0;
      to(b.hips, 0.12 + run * 0.2, 0, 6); to(b.chest, 0.05, 0, 6); to(b.head, up ? -0.2 : 0.25, 0, 6);
      b.legs.forEach(({ upper, lower }, i) => { to(upper, i ? -1.0 : up ? 0.35 : -0.35, 0, 9); to(lower, i ? 1.25 : 0.65, 0, 9); });
      b.arms.forEach(({ upper, lower, side }) => { to(upper, up ? -0.5 : 0.3, side * (up ? 0.6 : 1.25), 9); to(lower, -0.5, 0, 9); });
    }
    const lift = Math.min(1.45, speed * 0.1 + Math.max(0, -this.vel.y) * 0.08), flap = Math.sin(this.time * 9) * (0.04 + lift * 0.09);
    b.tails.forEach((t, i) => to(t, lift * 0.75 + flap * (i ? 1 : -0.7) + 0.06, (i ? 1 : -1) * lift * 0.12, 8));
    to(b.trail, 0.12 + lift * 0.95 + flap, flap, 7); to(b.trail2, lift * 0.1 + Math.sin(this.time * 9 - 1) * (0.05 + lift * 0.2), 0, 9);
  }
}
