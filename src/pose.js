// How the hero's body looks: every frame each joint gets a target angle from what they are doing, and eases towards it.
import * as THREE from 'three';

const RAD = Math.PI / 180;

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

const UP = new THREE.Vector3(0, 1, 0), AIM = new THREE.Vector3(), PULL = new THREE.Vector3();
const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class Pose {
  constructor(bones, rest) {
    this.bones = bones; this.rest = rest;
    const drop = rest.forearmL; // how far the modelling pose holds the arms out
    this.armOut = Math.atan2(drop.x, -drop.y);
    this.elbow = [1, -1].map((s) => new THREE.Vector3(-Math.cos(this.armOut), -Math.sin(this.armOut) * s, 0));
    this.phase = 0; this.time = 0; this.crouch = 0; this.dip = 0; this.sway = 0; this.aloft = 0; this.swing = 0; this.tuck = 0; this.brace = 0; this.reach = 0; this.over = 0; this.haul = 0; this.still = 0; this.climb = 0; this.dive = 0; this.wall = 0; this.step = 0; this.aim = 0;
    this.push = new THREE.Vector3(); this.was = new THREE.Vector3(); this.now = {}; this.rate = 1;
  }

  /** Ease one joint towards angles in radians. */
  #turn(name, x, y = 0, z = 0) {
    const q = (this.now[name] ??= [x, y, z]), k = this.rate; q[0] += (x - q[0]) * k; q[1] += (y - q[1]) * k; q[2] += (z - q[2]) * k; this.bones[name].rotation.set(q[0], q[1], q[2]);
  }

  /** h is the hero. Sets every bone, and h.lean, the way the whole body tilts. */
  update(h, dt, speed) {
    const b = this.bones, { vel, gear } = h, run = clamp((speed - 2.2) / 5), move = clamp(speed / 1.2), line = gear.line, act = h.move, { wall, flip, dive } = h.stunts, stuck = h.grounded || !!wall; if (!line && gear.target) gear.arm = gear.target.side > 0 ? 1 : 0;
    this.time += dt;
    const before = Math.floor(this.phase * 2); this.phase += dt * mix(speed / 1.45, 0.72 + speed * 0.085, run); // strides per second
    if (stuck && !act && !h.roll && speed > 0.6 && Math.floor(this.phase * 2) !== before) h.on('step', clamp(speed / 10, 0.2, 1));
    this.still = h.grounded && speed < 0.3 && !act ? this.still + dt : 0;
    this.crouch = ease(this.crouch, 0, h.roll ? 3 : 6, dt); this.dip = ease(this.dip, this.crouch, 26, dt); // the knees take the landing over a few frames
    this.aloft = ease(this.aloft, stuck || act ? 0 : 1, 12, dt); this.dive = ease(this.dive, dive ? 1 : 0, 9, dt); this.wall = ease(this.wall, wall ? 1 : 0, 12, dt); if (flip) this.tuck = Math.max(this.tuck, flip.turns[1] ? 0.15 : Math.sin(Math.PI * Math.min(1, h.stunts.turn * 1.15)));
    this.swing = ease(this.swing, line ? 1 : 0, line ? 16 : 7, dt); this.climb = ease(this.climb, line && h.climb ? 1 : 0, 9, dt);
    this.aim = ease(this.aim, !line && !stuck && !act && !dive && !flip && gear.target ? 1 : 0, 9, dt); // the hand reaches out when there is something to hit
    this.tuck = ease(this.tuck, 0, 3.4, dt); // set when letting go of a line
    this.over = ease(this.over, act?.kind === 'vault' || act?.kind === 'step' ? 1 : 0, act ? 22 : 12, dt); this.haul = ease(this.haul, act?.kind === 'ledge' ? 1 : 0, act ? 24 : 12, dt);
    const soon = !stuck && !line && !flip && !dive && vel.y < -3 && h.below < -vel.y * 0.4; this.reach = ease(this.reach, soon ? 1 : 0, 9, dt); // legs stretch for the ground
    this.push.lerp(PULL.subVectors(vel, this.was).divideScalar(dt).setY(0).clampLength(0, 30), 1 - Math.exp(-7 * dt)); this.was.copy(vel);
    this.brace = ease(this.brace, h.grounded && speed > 1 ? clamp(-(this.push.x * vel.x + this.push.z * vel.z) / speed / 16) : 0, 10, dt); // pulling up

    // lean: along the line when swinging, into starts, stops and turns on foot, gently into the motion in free flight
    if (line) { gear.hang(h.pos, AIM); AIM.y = Math.max(AIM.y, 0.25); } else if (wall) AIM.set(wall.x * 0.5, 1, wall.z * 0.5); else if (dive) AIM.set(Math.sin(h.heading) * 0.62, -0.78, Math.cos(h.heading) * 0.62); else if (h.grounded) AIM.copy(UP).addScaledVector(this.push, 0.0125); else AIM.set(vel.x * 0.012, 1, vel.z * 0.012);
    h.lean.lerp(AIM.normalize(), 1 - Math.exp(-(stuck ? 10 : 9) * dt)).normalize();

    const hang = this.swing, air = this.aloft, { over, haul, brace, tuck, reach, climb } = this, roll = h.roll ? Math.sin(Math.PI * clamp(h.roll.t / h.roll.time * 1.05)) ** 0.5 : 0, crouch = this.dip;
    const drop = clamp((-vel.y - 12) / 16) * (1 - hang) * (1 - reach), kick = clamp(vel.y / 13, -1, 1), fast = clamp(speed / 26); // drop: a long fall; kick: legs lead on the way up
    const breathe = Math.sin(this.time * 1.7), rising = clamp(vel.y / 7, -1, 1), shift = clamp(this.still - 2) * Math.sin(this.time * 0.55), glance = clamp(this.still - 3) * Math.sin(this.time * 0.37) * Math.sin(this.time * 0.83 + 1);
    const gait = (joint, ph) => mix(curve(GAIT.walk[joint], ph), curve(GAIT.run[joint], ph), run) * move;
    const swing = Math.sin(this.phase * 2 * Math.PI), walk = Math.sin(this.time * 9);
    this.rate = 1 - Math.exp(-(roll ? 26 : stuck ? 34 : 17) * dt);

    ['L', 'R'].forEach((s, i) => {
      const ph = this.phase + i * 0.5, side = i ? -1 : 1, lead = i ? 0 : 1, flail = Math.sin(this.time * 7 + i * 2.6) * 9;
      const leap = { hip: lead ? mix(58, 40, -rising) : mix(-14, 12, -rising), knee: lead ? 78 : mix(28, 44, -rising), ankle: -24 };
      let hip = mix(gait('hip', ph) + crouch * 66 + brace * (lead ? 26 : 8) + Math.max(0, shift * side) * 5, leap.hip, air), knee = mix(gait('knee', ph) + crouch * 104 + 3 + brace * 22 + Math.max(0, shift * side) * 9, leap.knee, air);
      hip = mix(hip, 24 + side * 14 + flail, drop * air); knee = mix(knee, 58 - flail, drop * air);
      hip = mix(hip, 60 + side * 8, tuck * air); knee = mix(knee, 96 + side * 8, tuck * air); // knees up after letting go
      hip = mix(hip, 20 + side * 12, reach * air); knee = mix(knee, 26 + side * 6, reach * air);
      hip = mix(hip, 22 + kick * (48 + fast * 10) + side * mix(9, 4, fast), hang); knee = mix(knee, 48 - kick * 34 + side * 11, hang); // trail on the way down, drive through on the way up
      hip = mix(hip, 74 + side * walk * 20, climb); knee = mix(knee, 84 + side * walk * 26, climb); // feet against the wall
      hip = mix(hip, lead ? 96 : 34, over); knee = mix(knee, lead ? 84 : 98, over); // side-on over the obstacle, one leg through first
      const hp = act?.kind === 'ledge' ? act.t / act.time : 1; hip = mix(hip, lead ? mix(16, 104, clamp(hp * 1.8 - 0.6)) : mix(4, 30, hp), haul); knee = mix(knee, lead ? mix(30, 112, clamp(hp * 1.8 - 0.6)) : 36, haul);
      hip = mix(hip, 4 + side * 3, this.dive); knee = mix(knee, 9, this.dive); // head first, legs together
      hip = mix(hip, 118, roll); knee = mix(knee, 128, roll);
      this.#turn('thigh' + s, -hip * RAD, 0, side * (-0.045 + over * (lead ? 0.12 : -0.34) + crouch * 0.1));
      this.#turn('shin' + s, knee * RAD);
      const toe = gait('ankle', ph);
      this.#turn('foot' + s, -mix(mix(toe + crouch * 32 - brace * 12, leap.ankle, air), 6, Math.max(reach * air, climb)) * RAD);
      this.#turn('toe' + s, -Math.max(0, -toe - 6) * RAD * 1.1 * (1 - air));

      const back = swing * side; // arms oppose the legs
      let raise = mix(back * mix(20, 34, run) * move + run * 14, mix(-10, -46, rising * 0.5 + 0.5), air) * RAD, wide = mix(0.1 + run * 0.06, mix(1.15, 0.5, rising * 0.5 + 0.5), air), bend = mix(-6 + run * (84 - back * 12) + breathe, 32, air) * RAD;
      raise = mix(raise, -0.5 + flail * 0.02, drop * air); wide = mix(wide, 1.25 + flail * 0.012, drop * air);
      wide = mix(wide, 0.95, Math.max(reach * air * 0.7, crouch * 0.8, brace * 0.5)); raise = mix(raise, -0.55, Math.max(reach * air, crouch * 0.7)); bend = mix(bend, 0.7, crouch * 0.6); // arms out for balance
      raise = mix(raise, lead ? -0.75 : 0.5, over); wide = mix(wide, lead ? 0.28 : 0.9, over); bend = mix(bend, lead ? 0.12 : 0.7, over); // one hand plants on top
      raise = mix(raise, mix(-2.8, -0.35, clamp(hp * 1.35)), haul); wide = mix(wide, 0.2, haul); bend = mix(bend, mix(0.2, 1.3, Math.sin(Math.PI * clamp(hp * 1.2))), haul);
      raise = mix(raise, 0.42, this.dive); wide = mix(wide, 0.34, this.dive); bend = mix(bend, 0.1, this.dive); // arms swept back
      if (wall) { const near = Math.sign(wall.x * -Math.cos(h.heading) + wall.z * Math.sin(h.heading)) === (i ? -1 : 1); if (near) { raise = mix(raise, -1.1, this.wall); wide = mix(wide, 0.75, this.wall); bend = mix(bend, 0.35, this.wall); } } // the near hand brushes the wall
      raise = mix(raise, -1.25, roll); wide = mix(wide, 0.15, roll); bend = mix(bend, 1.9, roll);
      const aim = this.aim * 0.6; if (i === gear.arm) { raise = mix(raise, -1.75, aim); wide = mix(wide, 0.3, aim); bend = mix(bend, 0.3, aim); raise = mix(raise, -3.02, hang); wide = mix(wide, 0.06, hang); bend = mix(bend, 0.06 + climb * 0.5 + clamp(kick) * 0.1, hang); } // this arm holds the strand; which one depends on the side it went to
      else { raise = mix(raise, mix(0.35 - kick * 0.75, -2.75, climb), hang); wide = mix(wide, mix(0.95 - fast * 0.3, -0.1, climb), hang); bend = mix(bend, mix(0.5 + kick * 0.2, 0.75, climb), hang); } // the other balances, or reaches for the strand on the way up
      this.#turn('arm' + s, raise, 0, side * -(this.armOut - wide));
      const f = (this.now['bend' + s] ??= [bend]); f[0] += (bend - f[0]) * this.rate; b['forearm' + s].quaternion.setFromAxisAngle(this.elbow[i], f[0]);
      this.#turn('clavicle' + s, 0, back * 0.12 * move, side * (breathe * 0.008 + run * 0.03 + hang * (i === gear.arm ? 0.38 : climb * 0.3) + haul * 0.2));
    });
    const bob = Math.cos(this.phase * 4 * Math.PI + 0.9) * mix(0.014, 0.042, run) * move * (1 - air), low = 0.012 * move + run * 0.045 + crouch * 0.4 + brace * 0.07 + Math.abs(shift) * 0.008;
    b.hips.position.y = this.rest.hips.y - low + bob;
    this.#turn('hips', run * 0.1 + crouch * 0.3 + air * 0.08 - brace * 0.16 + hang * -kick * 0.18 + over * 0.35 + roll * 0.5, -swing * 0.13 * move - over * 0.3, -this.sway * 0.3 + over * 0.42 + shift * 0.035);
    this.#turn('spine', run * 0.1 + crouch * 0.34 + tuck * air * 0.25 - hang * kick * 0.14 + reach * air * 0.12 + roll * 0.6, swing * 0.1 * move, -over * 0.15 - shift * 0.03);
    this.#turn('chest', run * 0.06 + breathe * 0.012 + crouch * 0.1 - hang * kick * 0.1 + roll * 0.5, swing * 0.16 * move, -this.sway * 0.1 - over * 0.12);
    this.#turn('neck', -run * 0.12 - crouch * 0.2 + roll * 0.4, -swing * 0.07 * move + glance * 0.25);
    this.#turn('head', -run * 0.12 - crouch * 0.3 - air * rising * 0.18 * (1 - hang) - hang * (0.12 - kick * 0.2) + reach * air * 0.3 - this.dive * 0.7 - over * 0.2 + roll * 0.4, -swing * 0.05 * move + glance * 0.45, this.sway * 0.2);
  }
}
