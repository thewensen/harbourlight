// The player's body, how it moves, and how it is animated.
// Movement is velocity based and keeps full momentum in the air, so swings chain into each other.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { lit } from './sky.js';
import { Grapple } from './grapple.js';

export const BODY = { radius: 0.4, height: 1.85 };
const SPEED = { walk: 1.7, run: 10 }, GRAVITY = 24, JUMP = 10.5, RAD = Math.PI / 180;

// Joint angles in degrees through one stride, starting as the foot lands: [phase, angle].
const GAIT = {
  run: { hip: [[0, 36], [0.15, 16], [0.36, -22], [0.5, -8], [0.7, 44], [0.85, 54]], knee: [[0, 22], [0.13, 40], [0.36, 16], [0.5, 72], [0.68, 112], [0.86, 58]], ankle: [[0, 4], [0.16, 20], [0.37, -28], [0.5, -20], [0.75, 0]] },
  walk: { hip: [[0, 25], [0.25, 6], [0.5, -13], [0.65, 4], [0.82, 26]], knee: [[0, 5], [0.13, 18], [0.36, 7], [0.52, 32], [0.7, 58], [0.88, 18]], ankle: [[0, 2], [0.1, -6], [0.42, 11], [0.58, -16], [0.78, 2]] },
};

function curve(keys, phase) {
  const t = phase - Math.floor(phase);
  let i = keys.findIndex(([k]) => k > t);
  if (i < 0) i = keys.length;
  const [a, va] = keys[i - 1], [b, vb] = i < keys.length ? keys[i] : [1, keys[0][1]], u = (t - a) / (b - a);
  return va + (vb - va) * (u * u * (3 - 2 * u));
}

const UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion(), AIM = new THREE.Vector3();
const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const mix = (a, b, t) => a + (b - a) * t;

export async function loadHero(renderer, reflect) {
  const gltf = await new GLTFLoader().loadAsync('./assets/hero/hero.glb'), pmrem = new THREE.PMREMGenerator(renderer);
  reflect.mapping = THREE.EquirectangularReflectionMapping;
  const envMap = pmrem.fromEquirectangular(reflect).texture;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    const m = o.material;
    m.envMap = envMap; m.envMapIntensity = { skin: 0.45, hair: 0.8, eyes: 1.2 }[m.name] ?? 0.4;
    lit(m, 'hero-' + m.name, m.name !== 'skin' ? null : ((s) => { // light bleeding softly through skin
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rim = pow(1. - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.); totalEmissiveRadiance += diffuseColor.rgb * vec3(.4, .17, .11) * (.1 + rim * .3) * (1. - uNight * .8); }');
    }));
  });
  return gltf.scene;
}

export class Hero {
  constructor(world, scene, model) {
    this.world = world; this.root = model;
    scene.add(model);
    this.bones = {}; this.rest = {};
    model.traverse((o) => { if (o.isBone) { this.bones[o.name] = o; this.rest[o.name] = o.position.clone(); } });
    const drop = this.rest.forearmL; // how far the modelling pose holds the arms out
    this.armOut = Math.atan2(drop.x, -drop.y);
    this.elbow = [1, -1].map((s) => new THREE.Vector3(-Math.cos(this.armOut), -Math.sin(this.armOut) * s, 0));
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.heading = 0; this.phase = 0; this.air = 0; this.sinceJump = 9; this.crouch = 0; this.sway = 0; this.time = 0; this.aloft = 0;
    this.safe = new THREE.Vector3();
    this.gear = new Grapple(world, scene); this.bones.spine.add(this.gear.pack); this.gear.pack.position.set(0, 0.17, -0.165);
    this.hold = null; this.over = null; this.swing = 0; this.spin = 0; this.lean = new THREE.Vector3(0, 1, 0); this.landed = 9; this.look = 0; this.hands = [new THREE.Vector3(), new THREE.Vector3()];
    this.grounded = false; this.splashed = false;
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ // soft darkening where the feet meet the ground
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20, uniforms: { uFade: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vU; uniform float uFade; void main() { float d = max(0., 1. - length(vU)); gl_FragColor = vec4(0., 0., 0., d * d * .8 * uFade); }',
    }));
    scene.add(this.contact);
  }

  place(x, y, z, heading = this.heading) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.safe.copy(this.pos); this.heading = heading; this.splashed = false; this.gear.release(); this.gear.target = null; this.hold = null; this.swing = 0; this.lean.set(0, 1, 0); this.sync();
  }

  /**
   * wish: desired direction on the ground (length 0..1); run and jump are held buttons; pressed is a fresh jump press.
   * line: { held, pressed, yaw, up } for the grapple. Jump works as the grapple button too once airborne.
   */
  update(dt, wish, run, jump, pressed, line = { held: false, pressed: false, yaw: this.heading }) {
    const { pos, vel, world, gear } = this, flat = Math.hypot(vel.x, vel.z);
    this.landed += dt; gear.wait -= dt;
    // which way the next swing should go: where we are moving, bent towards where the player steers or looks
    let ax = wish.lengthSq() > 0.04 ? wish.x : Math.sin(line.yaw), az = wish.lengthSq() > 0.04 ? wish.z : Math.cos(line.yaw);
    if (flat > 5) { ax = ax * 0.9 + vel.x / flat; az = az * 0.9 + vel.z / flat; }
    let al = Math.hypot(ax, az); if (al < 0.2) { ax = Math.sin(line.yaw); az = Math.cos(line.yaw); al = 1; } ax /= al; az /= al;

    const low = !this.grounded && vel.y < 0 && pos.y - world.floorAt(pos.x, pos.z, pos.y) < 1.3; // about to land: a press means jump
    if (line.pressed) this.hold = 'line'; else if (pressed && !this.grounded && this.air > 0.12 && !low) { this.hold = 'jump'; pressed = false; }
    if ((this.hold === 'line' && !line.held) || (this.hold === 'jump' && !jump)) { this.hold = null; if (gear.line) this.#letGo(); }
    if (this.hold && !gear.line && gear.wait <= 0) {
      if (this.grounded) { vel.y = JUMP; this.grounded = false; this.air = 0.2; vel.x += ax * 5; vel.z += az * 5; pos.y += 0.05; }
      if (gear.fire(pos, vel, ax, az)) { this.air = Math.max(this.air, 0.2); gear.target = null; }
    }

    const top = run ? SPEED.run : SPEED.walk;
    if (this.grounded) {
      const target = wish.clone().multiplyScalar(top), grip = flat > SPEED.run + 1 && this.landed < 1.2 ? 2.2 : wish.lengthSq() ? 7 : 11; // run out a fast landing
      vel.x = ease(vel.x, target.x, grip, dt); vel.z = ease(vel.z, target.z, grip, dt);
    } else if (!gear.line && wish.lengthSq()) { // steer in the air without losing speed
      const most = Math.max(flat, top); vel.x += wish.x * 20 * dt; vel.z += wish.z * 20 * dt;
      const now = Math.hypot(vel.x, vel.z); if (now > most) { vel.x *= most / now; vel.z *= most / now; }
    }
    this.sinceJump = pressed ? 0 : this.sinceJump + dt;
    if (this.sinceJump < 0.14 && this.air < 0.12 && vel.y <= 0.1) { vel.y = JUMP; this.air = 1; this.sinceJump = 9; this.grounded = false; }
    vel.y -= GRAVITY * (vel.y > 0 && !jump && !gear.line && !this.over && this.air < 0.9 && flat < 11 ? 2 : 1) * dt;
    vel.y = Math.max(vel.y, -52);
    this.climb = !!gear.line && this.hold === 'line' && !!line.up;
    if (this.climb && gear.line.length < 2.6 && gear.wait <= 0) this.#higher(ax, az);
    if (this.over?.out) { // on the way out from under an overhang
      const o = this.over; o.left -= dt; o.out -= o.go * dt; vel.set(o.x * o.go, 1.5, o.z * o.go);
      if (o.left < 0 || this.grounded || !line.held) this.over = null;
      else if (o.out <= 0) { this.over = null; vel.set(0, 4, 0); const hit = world.raycast({ x: pos.x, y: pos.y + 1.9, z: pos.z }, AIM.set(-o.x, (o.up + 5) / 3, -o.z).normalize(), 30); if (hit && !hit.normal.y) { gear.hook(pos, vel, -o.x, -o.z, { ...hit, along: 0, side: 0 }); gear.wait = 0.2; } }
    } else if (this.over) { const o = this.over; o.left -= dt; if (o.left < 0 || this.grounded || gear.line) this.over = null; else { vel.x = o.x * o.go; vel.z = o.z * o.go; if ((pos.x - o.ax) * o.x + (pos.z - o.az) * o.z > 1.5) this.over = null; } } // carried across until the feet are over the roof
    if (gear.line) gear.pull(dt, pos, vel, wish, ax, az, this.climb);

    const steps = Math.ceil((Math.hypot(vel.x, vel.z) * dt) / 0.25) || 1, wasFalling = vel.y, [x0, z0, x1, z1] = world.bounds;
    for (let i = 0; i < steps; i++) {
      pos.x += (vel.x * dt) / steps; pos.z += (vel.z * dt) / steps;
      if (pos.y < 49 || !(world.floorAt(pos.x, pos.z, pos.y) > 40)) { pos.x = Math.min(x1 - 3, Math.max(x0 + 3, pos.x)); pos.z = Math.min(z1 - 3, Math.max(z0 + 3, pos.z)); }
      const wall = world.pushOut(pos, BODY.radius, BODY.height);
      if (wall) { const into = vel.x * wall.x + vel.z * wall.z; if (into < 0) { vel.x -= wall.x * into; vel.z -= wall.z * into; if (!this.grounded && into < -9) vel.y = Math.max(vel.y, Math.min(9, -into * 0.35)); } } // pushing off a wall with the feet saves some of the speed
    }
    const floor = world.floorAt(pos.x, pos.z, pos.y);
    if (vel.y > 0 && world.isSolid(pos.x, pos.z, pos.y + BODY.height + vel.y * dt) && !world.isSolid(pos.x, pos.z, pos.y + 1)) vel.y = 0; // bump the head on an overhang
    pos.y += vel.y * dt;
    if (gear.line) { // pulled up under an awning: slide out from beneath it first
      const y = pos.y; let lid = world.lid(pos.x, pos.z, y + 1, y + BODY.height + 0.4);
      if (!lid) { gear.constrain(pos, vel); if (pos.y > y && (lid = world.lid(pos.x, pos.z, y + 1, pos.y + BODY.height))) pos.y = y; } // the line can lift further than the headroom in one step
      if (lid) { pos.x += lid.out[0] * 7 * dt; pos.z += lid.out[2] * 7 * dt; vel.y = Math.min(vel.y, 0); }
    }
    const stick = this.grounded && vel.y <= 0 && pos.y - floor < 0.6; // stay on the ground down steps and ramps
    if (pos.y <= floor || stick) {
      if (!this.grounded) { this.crouch = Math.min(1, -wasFalling / 24); this.landed = 0; if (gear.line) gear.release(); this.hold = null; }
      pos.y = floor; vel.y = 0; this.grounded = true; this.air = 0;
      if (world.isLand(pos.x, pos.z) || floor > 40) this.safe.copy(pos);
    } else { this.grounded = false; this.air += dt; }
    if (pos.y < -1.7) this.splashed = true;
    this.look -= dt;
    if (this.grounded || gear.line) gear.target = null; else if (this.look <= 0) { this.look = 0.12; gear.target = this.air > 0.15 ? gear.find(pos, vel, ax, az) : null; } // show where the claw would go

    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0.4) {
      const want = Math.atan2(vel.x, vel.z), diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
      this.heading += diff * (1 - Math.exp(-11 * dt));
      this.sway = ease(this.sway, diff * Math.min(1, speed / 8), 8, dt);
    } else this.sway = ease(this.sway, 0, 8, dt);
    this.sync(); this.animate(dt, speed);
  }

  /** Winched all the way in and still climbing: throw the claw higher up, or vault over the edge if this wall ends here. */
  #higher(ax, az) {
    const { gear, pos, vel, world } = this, { anchor: a, normal: n } = gear.line, side = gear.side, off = (pos.x - a.x) * n.x + (pos.z - a.z) * n.z, face = { x: pos.x - n.x * off, z: pos.z - n.z * off }; // the wall straight ahead
    if (off < 0 || !world.isSolid(face.x - n.x * 0.6, face.z - n.z * 0.6, a.y - 0.5)) { face.x = a.x; face.z = a.z; }
    const x = face.x - n.x * 0.6, z = face.z - n.z * 0.6;
    let top = a.y; while (top < a.y + 12 && world.isSolid(x, z, top)) top += 0.25;
    if (top < a.y + 12) { // the roof is close: up and over
      const d = Math.hypot(face.x - pos.x, face.z - pos.z) || 1, up = Math.sqrt(48 * (Math.max(1, top - pos.y) + 1.6 + d * 0.1)), go = Math.min(24, (d + 2) / (up / 24)); gear.release(); this.hold = null; this.climb = false;
      vel.y = up; this.over = { x: (face.x - pos.x) / d, z: (face.z - pos.z) / d, ax: face.x, az: face.z, go, left: 2.5 }; return;
    }
    let lip = 0; while (lip < 14 && !world.isSolid(pos.x, pos.z, pos.y + BODY.height + lip)) lip += 0.5;
    if (lip < 14) { // something juts out overhead: swing out past its edge, then hook its face
      let d = 0; while (d < 24 && world.isSolid(pos.x + n.x * d, pos.z + n.z * d, pos.y + BODY.height + lip + 4)) d += 0.5;
      if (d < 24) { gear.release(); vel.set(0, 3, 0); this.climb = false; this.over = { x: n.x, z: n.z, go: 13, out: d + 2.5, up: lip, left: 3.5 }; return; }
    }
    // same wall, further up; falls back to anywhere in reach
    const hit = world.raycast({ x: pos.x, y: pos.y + 1.9, z: pos.z }, AIM.set(a.x - n.x * 0.3 - pos.x, Math.min(24, top - a.y + 10), a.z - n.z * 0.3 - pos.z).normalize(), 40);
    if (hit && !hit.normal.y && hit.point.y > pos.y + 6) gear.hook(pos, vel, ax, az, { ...hit, along: (hit.point.x - pos.x) * ax + (hit.point.z - pos.z) * az, side: (hit.point.x - pos.x) * -az + (hit.point.z - pos.z) * ax });
    else gear.fire(pos, vel, ax, az);
    gear.side = side; gear.wait = 0.2;
  }

  /** Let go of the line: a little kick on the way up, so well-timed releases gain height. */
  #letGo() {
    const { vel } = this, flat = Math.hypot(vel.x, vel.z); this.gear.release(); this.gear.wait = 0.05; if (this.climb) vel.y = Math.max(vel.y, 7); this.air = Math.max(this.air, 0.2);
    if (vel.y > -4) { vel.y += 5 + flat * 0.12; if (flat > 1 && flat < 36) { vel.x *= 1.05; vel.z *= 1.05; } }
  }

  sync() {
    const { root, pos, lean } = this; // tilt about the waist, so the body hangs from the line
    root.quaternion.setFromUnitVectors(UP, lean).multiply(TURN.setFromAxisAngle(UP, this.heading));
    root.position.set(pos.x - lean.x, pos.y + 1 - lean.y, pos.z - lean.z);
    this.contact.position.set(this.pos.x, Math.max(this.world.floorAt(this.pos.x, this.pos.z, this.pos.y), -9) + 0.015, this.pos.z); this.contact.material.uniforms.uFade.value = Math.max(0, 1 - (this.pos.y - this.contact.position.y) / 2.5);
  }

  /** Put the grapple in the hands. Call just before drawing. */
  drawGear(camera) {
    this.root.updateMatrixWorld(true);
    ['L', 'R'].forEach((s, i) => this.bones['hand' + s].localToWorld(this.hands[i].set(i ? -0.02 : 0.02, -0.05, 0.05)));
    if (!this.gear.line) { this.bones.spine.localToWorld(this.gear.bar.position.set(0, 0.06, -0.24)); this.root.getWorldQuaternion(this.gear.bar.quaternion); } // clipped to the pack
    this.gear.draw(this.hands[0], this.hands[1], this.root.visible, camera);
  }

  animate(dt, speed) {
    const b = this.bones, run = Math.min(1, Math.max(0, (speed - 2.2) / 5)), move = Math.min(1, speed / 1.2);
    this.time += dt;
    this.phase += dt * mix(speed / 1.45, 0.72 + speed * 0.085, run); // strides per second
    this.crouch = ease(this.crouch, 0, 7, dt);
    this.aloft = ease(this.aloft, this.grounded ? 0 : 1, 12, dt);
    // swinging: hang from the bar along the line; in free flight lean gently into the motion
    this.swing = ease(this.swing, this.gear.line ? 1 : 0, this.gear.line ? 16 : 7, dt);
    if (this.gear.line) { this.gear.hang(this.pos, AIM); AIM.y = Math.max(AIM.y, 0.25); AIM.normalize(); } else if (this.grounded) AIM.copy(UP); else AIM.set(this.vel.x * 0.012, 1, this.vel.z * 0.012).normalize();
    this.lean.lerp(AIM, 1 - Math.exp(-(this.grounded ? 14 : 9) * dt)).normalize();
    const hang = this.swing, drop = Math.min(1, Math.max(0, (-this.vel.y - 12) / 16)) * (1 - hang), kick = Math.max(-1, Math.min(1, this.vel.y / 13)); // drop: a long fall; kick: legs lead on the way up
    const air = this.aloft, breathe = Math.sin(this.time * 1.7), rising = Math.max(-1, Math.min(1, this.vel.y / 7));
    const gait = (joint, ph) => mix(curve(GAIT.walk[joint], ph), curve(GAIT.run[joint], ph), run) * move;
    const swing = Math.sin(this.phase * 2 * Math.PI);

    ['L', 'R'].forEach((s, i) => {
      const ph = this.phase + i * 0.5, side = i ? -1 : 1, lead = i ? 0 : 1;
      const leap = { hip: lead ? mix(58, 40, -rising) : mix(-14, 12, -rising), knee: lead ? 78 : mix(28, 44, -rising), ankle: -24 };
      let hip = mix(gait('hip', ph) + this.crouch * 62, leap.hip, air), knee = mix(gait('knee', ph) + this.crouch * 95 + 3, leap.knee, air);
      const flail = Math.sin(this.time * 7 + i * 2.6) * 9;
      hip = mix(mix(hip, 24 + side * 14 + flail, drop * air), 24 + kick * 46 + side * 7, hang); knee = mix(mix(knee, 58 - flail, drop * air), 46 - kick * 30 + side * 9, hang);
      b['thigh' + s].rotation.set(-hip * RAD, 0, side * -0.045);
      b['shin' + s].rotation.set(knee * RAD, 0, 0);
      const toe = gait('ankle', ph);
      b['foot' + s].rotation.set(-mix(toe + this.crouch * 30, leap.ankle, air) * RAD, 0, 0);
      b['toe' + s].rotation.x = -Math.max(0, -toe - 6) * RAD * 1.1 * (1 - air);
      const back = swing * side, reach = mix(back * mix(20, 34, run) * move + run * 14, mix(-10, -46, rising * 0.5 + 0.5), air) * RAD; // arms oppose the legs
      const wide = mix(mix(mix(0.1 + run * 0.06, mix(1.15, 0.5, rising * 0.5 + 0.5), air), 1.25 + flail * 0.012, drop * air), 0.17, hang);
      b['arm' + s].rotation.set(mix(mix(reach, -0.5 + flail * 0.02, drop * air), -2.95, hang), 0, side * -(this.armOut - wide));
      const bend = mix(-6 + run * (84 - back * 12) + breathe, 32, air) * (1 - hang) * RAD + hang * 0.1;
      b['forearm' + s].quaternion.setFromAxisAngle(this.elbow[i], bend);
      b['clavicle' + s].rotation.set(0, back * 0.12 * move, side * (breathe * 0.008 + run * 0.03 + hang * 0.3));
    });
    const bob = Math.cos(this.phase * 4 * Math.PI + 0.9) * mix(0.014, 0.042, run) * move;
    b.hips.position.y = this.rest.hips.y - 0.012 * move - run * 0.045 - this.crouch * 0.34 + bob * (1 - air);
    b.hips.rotation.set(run * 0.1 + this.crouch * 0.25 + air * 0.08, -swing * 0.13 * move, -this.sway * 0.3);
    b.spine.rotation.set(run * 0.1 + this.crouch * 0.3, swing * 0.1 * move, 0);
    b.chest.rotation.set(run * 0.06 + breathe * 0.01, swing * 0.16 * move, -this.sway * 0.1);
    b.neck.rotation.set(-run * 0.12, -swing * 0.07 * move, 0);
    b.head.rotation.set(-run * 0.12 - air * rising * 0.18 * (1 - hang) - hang * 0.12, -swing * 0.05 * move, this.sway * 0.2);
  }
}
