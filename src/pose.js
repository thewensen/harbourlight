// How the hero's body looks: every frame each joint gets a target angle from what they are doing, and eases towards it.
import * as THREE from 'three';
import { Leg, gaitAt } from './stride.js';

const RAD = Math.PI / 180, SPARE = 0.42; // SPARE: the elbow bends below are counted from an arm this much straighter than the one modelled
const HALVES = ['arm', 'forearm', 'thigh', 'shin'].flatMap((n) => ['L', 'R'].map((s) => [`${n}Half${s}`, n + s])), NONE = new THREE.Quaternion(); // bones that turn half as far as a joint, so that skin and cloth stay round where it bends

const UP = new THREE.Vector3(0, 1, 0), AIM = new THREE.Vector3(), PULL = new THREE.Vector3();
const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class Pose {
  constructor(bones, rest) {
    this.bones = bones; this.rest = rest;
    const drop = rest.forearmL; // how far the arms are held out as modelled
    this.armOut = Math.atan2(drop.x, -drop.y);
    this.elbow = [1, -1].map((s) => new THREE.Vector3(-Math.cos(this.armOut), -Math.sin(this.armOut) * s, 0));
    this.phase = 0; this.time = 0; this.crouch = 0; this.dip = 0; this.sway = 0; this.aloft = 0; this.swing = 0; this.tuck = 0; this.brace = 0; this.reach = 0; this.over = 0; this.haul = 0; this.still = 0; this.climb = 0; this.dive = 0; this.wall = 0; this.step = 0; this.aim = 0; this.go = 0; this.sure = 0; this.drive = 0; this.slope = 0; this.up = true; this.down = 0;
    this.legs = ['L', 'R'].map((s) => new Leg(rest['thigh' + s], rest['shin' + s], rest['foot' + s], rest['toe' + s]));
    this.push = new THREE.Vector3(); this.was = new THREE.Vector3(); this.now = {}; this.rate = 1;
  }

  /** Ease one joint towards angles in radians. */
  #turn(name, x, y = 0, z = 0, k = this.rate) {
    const q = (this.now[name] ??= [x, y, z]); q[0] += (x - q[0]) * k; q[1] += (y - q[1]) * k; q[2] += (z - q[2]) * k; this.bones[name].rotation.set(q[0], q[1], q[2]);
  }

  /** Swing a leg in or out until the ankle is x to the side of the body's middle, however the hips turn and tip, and lay the sole flat again. */
  #place(s, x, much) {
    const { hips, ['thigh' + s]: thigh, ['shin' + s]: shin, ['foot' + s]: foot } = this.bones; let turned = 0;
    for (let i = 0; i < 2; i++) { const at = AIM.copy(foot.position).applyQuaternion(shin.quaternion).add(shin.position).applyQuaternion(thigh.quaternion).add(thigh.position).applyQuaternion(hips.quaternion), more = clamp((x - at.x - hips.position.x) / Math.max(0.5, -at.y), -0.3, 0.3) * much; thigh.rotation.z += more; turned += more; }
    foot.rotation.z -= turned * 0.8;
  }

  /** h is the hero. Sets every bone, and h.lean, the way the whole body tilts. */
  update(h, dt, speed) {
    const b = this.bones, { vel, gear } = h, run = clamp((speed - 2) / 1.6), sprint = clamp((speed - 3.2) / 6.8), g = gaitAt(speed), line = gear.line, act = h.move, { wall, flip, dive } = h.stunts, stuck = h.grounded || !!wall; if (!line && gear.target) gear.arm = gear.target.side > 0 ? 1 : 0;
    this.time += dt;
    if (stuck !== this.up) { this.up = stuck; if (stuck) this.phase = Math.round(this.phase); } if (speed < 0.15 && this.go < 0.05) this.phase = 0.12; // land on the leading leg; set off by pushing from it
    const before = Math.floor(this.phase * 2); this.phase += dt * g.rate; this.down = g.down; this.go = ease(this.go, clamp(speed / 0.9), speed > 0.9 ? 18 : 9, dt); const move = this.go;
    if (stuck && !act && !h.roll && speed > 0.6 && Math.floor(this.phase * 2) !== before) h.on('step', clamp(speed / 10, 0.2, 1));
    this.still = h.grounded && speed < 0.3 && !act ? this.still + dt : 0;
    this.crouch = ease(this.crouch, 0, h.roll ? 3 : 6, dt); this.dip = ease(this.dip, this.crouch, 26, dt); // the knees take the landing over a few frames
    this.aloft = ease(this.aloft, stuck || act ? 0 : 1, 12, dt); this.dive = ease(this.dive, dive ? 1 : 0, 9, dt); this.wall = ease(this.wall, wall ? 1 : 0, 12, dt); if (flip) this.tuck = Math.max(this.tuck, flip.turns[1] ? 0.15 : Math.sin(Math.PI * Math.min(1, h.stunts.turn * 1.15)));
    this.swing = ease(this.swing, line ? 1 : 0, line ? 16 : 7, dt); this.climb = ease(this.climb, line && h.climb ? 1 : 0, 9, dt);
    this.aim = ease(this.aim, !line && !stuck && !act && !dive && !flip && gear.target ? 1 : 0, 9, dt); // the hand reaches out when there is something to hit
    this.tuck = ease(this.tuck, 0, 3.4, dt); // set when letting go of a line
    this.over = ease(this.over, act?.kind === 'vault' || act?.kind === 'step' ? 1 : 0, act ? 22 : 12, dt); this.haul = ease(this.haul, act?.kind === 'ledge' ? 1 : 0, act ? 24 : 12, dt);
    const soon = !stuck && !line && !flip && !dive && vel.y < -3 && h.below < -vel.y * 0.4; this.reach = ease(this.reach, soon ? 1 : 0, 9, dt); // legs stretch for the ground
    this.push.lerp(PULL.subVectors(vel, this.was).divideScalar(dt).setY(0).clampLength(0, 30), 1 - Math.exp(-(speed < 2 ? 14 : 8) * dt)); this.was.copy(vel);
    this.drive = ease(this.drive, h.grounded && speed > 0.5 ? clamp((this.push.x * vel.x + this.push.z * vel.z) / speed / 18) : 0, 10, dt); // getting up to speed
    this.sure = ease(this.sure, stuck && !act && !h.roll ? 1 : 0, stuck ? 9 : 40, dt); this.slope = ease(this.slope, h.grounded ? h.slope ?? 0 : 0, 9, dt);
    this.brace = ease(this.brace, h.grounded && speed > 1 ? clamp(-(this.push.x * vel.x + this.push.z * vel.z) / speed / 16) : 0, 10, dt); // pulling up

    // lean: along the line when swinging, into starts, stops and turns on foot, gently into the motion in free flight
    if (line) { gear.hang(h.pos, AIM); AIM.y = Math.max(AIM.y, 0.25); } else if (wall) AIM.set(wall.x * 0.5, 1, wall.z * 0.5); else if (dive) AIM.set(Math.sin(h.heading) * 0.62, -0.78, Math.cos(h.heading) * 0.62); else if (h.grounded) AIM.copy(UP).addScaledVector(this.push, 0.0115); else AIM.set(vel.x * 0.012, 1, vel.z * 0.012);
    h.lean.lerp(AIM.normalize(), 1 - Math.exp(-(stuck ? 10 : 9) * dt)).normalize();

    const hang = this.swing, air = this.aloft, { over, haul, brace, tuck, reach, climb } = this, roll = h.roll ? Math.sin(Math.PI * clamp(h.roll.t / h.roll.time * 1.05)) ** 0.5 : 0, crouch = this.dip;
    const drop = clamp((-vel.y - 12) / 16) * (1 - hang) * (1 - reach), kick = clamp(vel.y / 13, -1, 1), fast = clamp(speed / 26); // drop: a long fall; kick: legs lead on the way up
    const breathe = Math.sin(this.time * 1.7), rising = clamp(vel.y / 7, -1, 1), shift = (1 - this.go) * (stuck ? 0.55 + clamp(this.still - 2) * 0.45 * Math.sin(this.time * 0.4) : 0), glance = clamp(this.still - 3) * Math.sin(this.time * 0.37) * Math.sin(this.time * 0.83 + 1);
    const swing = Math.cos((this.phase - 0.87) * 2 * Math.PI), walk = Math.sin(this.time * 9); // swing: 1 as the left thigh is furthest forward, -1 for the right
    this.rate = 1 - Math.exp(-(roll ? 26 : stuck ? 34 : 17) * dt);

    // the hips first, because the legs reach down from wherever they are
    const beat = (this.phase - g.down / 2) * 4 * Math.PI, bob = -Math.cos(beat) * g.bob * move * (1 - air), low = g.low * move + crouch * 0.38 + brace * 0.08 + this.drive * run * 0.03 + (1 - move) * 0.006 + Math.abs(shift) * 0.008;
    b.hips.position.y = this.rest.hips.y - low + bob; const tilt = h.lean.x * Math.sin(h.heading) + h.lean.z * Math.cos(h.heading), side2 = Math.sin((this.phase - g.down / 2) * 2 * Math.PI + Math.PI / 2) * move * (1 - air); // side2: 1 with the weight on the left foot, -1 on the right
    b.hips.position.x = this.rest.hips.x + side2 * mix(0.018, 0.01, run) + shift * 0.02;
    this.#turn('hips', mix(0.03, 0.1, run) * move + this.drive * 0.12 + crouch * 0.3 + air * 0.08 - brace * 0.1 + hang * -kick * 0.18 + over * 0.35 + roll * 0.5, -swing * mix(0.1, 0.17, run) * move * (1 - air) - over * 0.3, -this.sway * 0.12 + side2 * mix(0.05, 0.075, run) + over * 0.42 + shift * 0.035);
    const [hx, hy, hz] = this.now.hips, lean = Math.asin(clamp(tilt, -0.9, 0.9)), sure = mix(this.rate, 1, this.sure);

    ['L', 'R'].forEach((s, i) => {
      const ph = this.phase + i * 0.5, side = i ? -1 : 1, lead = i ? 0 : 1, flail = Math.sin(this.time * 7 + i * 2.6) * 9;
      const leap = { hip: lead ? mix(58, 40, -rising) : mix(-14, 12, -rising), knee: lead ? 78 : mix(28, 44, -rising), ankle: -24 };
      // where this hip joint is over the feet, with the pelvis turned and the whole body leaning about its middle
      const at = this.rest['thigh' + s], jz = this.rest.hips.z + at.z * Math.cos(hx) + at.y * Math.sin(hx) - at.x * Math.sin(hy), jy = b.hips.position.y - at.z * Math.sin(hx) + at.y * Math.cos(hx) + at.x * Math.sin(hz) - 1;
      const joint = [jz * Math.cos(lean) + jy * Math.sin(lean), 1 + jy * Math.cos(lean) - jz * Math.sin(lean), hx + lean], leg = this.legs[i];
      const still = { ...leg.stand(side * 0.045, joint, this.slope) }, going = leg.stride(g, ph, joint, -Math.sin(lean) * 0.9, this.slope, crouch), on = (n) => mix(still[n], going[n], move);
      let hip = mix(-on('thigh') / RAD, leap.hip, air), knee = mix(on('shin') / RAD, leap.knee, air);
      hip = mix(hip, 24 + side * 14 + flail, drop * air); knee = mix(knee, 58 - flail, drop * air);
      hip = mix(hip, 60 + side * 8, tuck * air); knee = mix(knee, 96 + side * 8, tuck * air); // knees up after letting go
      hip = mix(hip, 20 + side * 12, reach * air); knee = mix(knee, 26 + side * 6, reach * air);
      hip = mix(hip, 22 + kick * (48 + fast * 10) + side * mix(9, 4, fast), hang); knee = mix(knee, 48 - kick * 34 + side * 11, hang); // trail on the way down, drive through on the way up
      hip = mix(hip, 74 + side * walk * 20, climb); knee = mix(knee, 84 + side * walk * 26, climb); // feet against the wall
      hip = mix(hip, lead ? 96 : 34, over); knee = mix(knee, lead ? 84 : 98, over); // side-on over the obstacle, one leg through first
      const hp = act?.kind === 'ledge' ? act.t / act.time : 1; hip = mix(hip, lead ? mix(16, 104, clamp(hp * 1.8 - 0.6)) : mix(4, 30, hp), haul); knee = mix(knee, lead ? mix(30, 112, clamp(hp * 1.8 - 0.6)) : 36, haul);
      hip = mix(hip, 4 + side * 3, this.dive); knee = mix(knee, 9, this.dive); // head first, legs together
      hip = mix(hip, 118, roll); knee = mix(knee, 128, roll);
      const inward = mix(mix(0.05, 0.13, move), 0.165, run * move) * (1 - air * 0.6) - crouch * 0.1; // feet land closer to one line the faster he goes
      this.#turn('thigh' + s, -hip * RAD, -hy * (1 - air) + side * 0.13 * (1 - move) * (1 - air), side * (-inward + over * (lead ? 0.12 : -0.34)) - hz * (1 - air), sure);
      this.#turn('shin' + s, knee * RAD, 0, 0, sure);
      this.#turn('foot' + s, -mix(mix(-on('foot') / RAD, leap.ankle, air), 6, Math.max(reach * air, climb)) * RAD, 0, side * inward * 0.7 * (1 - air), sure);
      this.#turn('toe' + s, on('toe') * (1 - air), 0, 0, sure);

      if (this.sure > 0.01) this.#place(s, side * mix(mix(0.128, 0.075, move), 0.04, run * move), this.sure * (1 - air));

      const back = swing * side, power = mix(0.62, 0.86, sprint) * (1 + this.drive * 0.15); // arms oppose the legs: back as this side's thigh comes forward
      let raise = mix((back * mix(0.34, power, run) + mix(0.1, 0.27, run)) * move / RAD, mix(-10, -46, rising * 0.5 + 0.5), air) * RAD, wide = mix(0.1 + run * 0.06, mix(1.15, 0.5, rising * 0.5 + 0.5), air), bend = mix(mix(-16 + side * 4, -14 - back * 9, move) + move * run * (80 - back * mix(-5, 0, sprint)) + breathe, 32, air) * RAD;
      raise = mix(raise, -0.5 + flail * 0.02, drop * air); wide = mix(wide, 1.25 + flail * 0.012, drop * air);
      wide = mix(wide, 0.95, Math.max(reach * air * 0.7, crouch * 0.8, brace * 0.5)); raise = mix(raise, -0.55, Math.max(reach * air, crouch * 0.7)); bend = mix(bend, 0.7, crouch * 0.6); // arms out for balance
      raise = mix(raise, lead ? -0.75 : 0.5, over); wide = mix(wide, lead ? 0.28 : 0.9, over); bend = mix(bend, lead ? 0.12 : 0.7, over); // one hand plants on top
      raise = mix(raise, mix(-2.8, -0.35, clamp(hp * 1.35)), haul); wide = mix(wide, 0.2, haul); bend = mix(bend, mix(0.2, 1.3, Math.sin(Math.PI * clamp(hp * 1.2))), haul);
      raise = mix(raise, 0.42, this.dive); wide = mix(wide, 0.34, this.dive); bend = mix(bend, 0.1, this.dive); // arms swept back
      if (wall) { const near = Math.sign(wall.x * -Math.cos(h.heading) + wall.z * Math.sin(h.heading)) === (i ? -1 : 1); if (near) { raise = mix(raise, -1.1, this.wall); wide = mix(wide, 0.75, this.wall); bend = mix(bend, 0.35, this.wall); } } // the near hand brushes the wall
      raise = mix(raise, -1.25, roll); wide = mix(wide, 0.15, roll); bend = mix(bend, 1.9, roll);
      const aim = this.aim * 0.6; if (i === gear.arm) { raise = mix(raise, -1.75, aim); wide = mix(wide, 0.3, aim); bend = mix(bend, 0.3, aim); raise = mix(raise, -3.02, hang); wide = mix(wide, 0.06, hang); bend = mix(bend, 0.06 + climb * 0.5 + clamp(kick) * 0.1, hang); } // this arm holds the strand; which one depends on the side it went to
      else { raise = mix(raise, mix(0.35 - kick * 0.75, -2.75, climb), hang); wide = mix(wide, mix(0.95 - fast * 0.3, -0.1, climb), hang); bend = mix(bend, mix(0.5 + kick * 0.2, 0.75, climb), hang); } // the other balances, or reaches for the strand on the way up
      this.#turn('arm' + s, raise, side * -run * move * (0.1 - back * 0.16) * (1 - air), side * -(this.armOut - wide));
      if (b['fingers' + s]) this.#turn('fingers' + s, 0, 0, side * -mix(mix(0.05, 0.75, run * move), mix(0.15, i === gear.arm ? 1.25 : 0.1, hang), Math.max(air, hang))); // loose at rest, half a fist at a run, shut round the strand
      const f = (this.now['bend' + s] ??= [bend + SPARE]); f[0] += (bend + SPARE - f[0]) * this.rate; b['forearm' + s].quaternion.setFromAxisAngle(this.elbow[i], f[0]);
      this.#turn('clavicle' + s, 0, side * back * mix(0.06, 0.12, run) * move, side * (breathe * 0.008 + run * move * 0.03 + hang * (i === gear.arm ? 0.38 : climb * 0.3) + haul * 0.2));
    });
    const twist = swing * move * (1 - air), into = clamp(this.sway, -0.8, 0.8), level = clamp(h.lean.x * Math.cos(h.heading) - h.lean.z * Math.sin(h.heading), -0.4, 0.4); // the shoulders turn against the hips, the eyes stay on the way ahead
    this.#turn('spine', run * move * 0.08 + this.drive * 0.1 + crouch * 0.34 + brace * 0.12 + tuck * air * 0.25 - hang * kick * 0.14 + reach * air * 0.12 + roll * 0.6, twist * mix(0.1, 0.17, run) + into * 0.12, -hz * 0.6 - over * 0.15 - shift * 0.03);
    this.#turn('chest', run * move * 0.05 + breathe * 0.012 + crouch * 0.1 + Math.cos(beat) * 0.02 * run * move - hang * kick * 0.1 + roll * 0.5, twist * mix(0.08, 0.17, run) + into * 0.12, -this.sway * 0.08 - over * 0.12);
    this.#turn('neck', -run * move * 0.08 - crouch * 0.2 - lean * 0.35 * (1 - air) + roll * 0.4, -twist * mix(0.04, 0.085, run) + into * 0.15 + glance * 0.25, level * 0.3 * (1 - air));
    this.#turn('head', -run * move * 0.09 - Math.cos(beat) * 0.02 * run * move - crouch * 0.3 - air * rising * 0.18 * (1 - hang) - hang * (0.12 - kick * 0.2) - lean * 0.35 * (1 - air) + reach * air * 0.3 - this.dive * 0.7 - over * 0.2 + roll * 0.4, -twist * mix(0.04, 0.085, run) + into * 0.2 + glance * 0.45, this.sway * 0.1 + level * 0.3 * (1 - air));
    for (const [half, whole] of HALVES) if (b[half]) b[half].quaternion.slerpQuaternions(NONE, b[whole].quaternion, 0.5);
  }
}
