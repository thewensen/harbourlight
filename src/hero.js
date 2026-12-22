// The Currawong: the player's body, how it moves, and how it is animated.
// Movement is velocity based and keeps full momentum in the air, so a swing can be added as another mode.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { lit } from './sky.js';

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

const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const mix = (a, b, t) => a + (b - a) * t;

export async function loadHero(renderer, reflect) {
  const gltf = await new GLTFLoader().loadAsync('./assets/hero/currawong.glb'), pmrem = new THREE.PMREMGenerator(renderer);
  reflect.mapping = THREE.EquirectangularReflectionMapping;
  const envMap = pmrem.fromEquirectangular(reflect).texture;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    const m = o.material;
    m.envMap = envMap; m.envMapIntensity = { suit: 0.55, cloth: 0.55, metal: 1.4, lens: 1.6, skin: 0.45, hair: 0.8 }[m.name] ?? 0.4;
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
    this.cloth = Object.keys(this.bones).filter((n) => /_0$/.test(n)).map((n, i) => ({ name: n.slice(0, -1), coat: n.startsWith('coat'), side: n[4] === 'R' ? -1 : 1, place: +n[5] || 0, back: Array(4).fill(0), out: Array(4).fill(0), vb: Array(4).fill(0), vo: Array(4).fill(0), seed: i * 1.7 }));
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.heading = 0; this.phase = 0; this.air = 0; this.sinceJump = 9; this.crouch = 0; this.sway = 0; this.time = 0; this.aloft = 0;
    this.safe = new THREE.Vector3();
    this.grounded = false; this.splashed = false;
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ // soft darkening where the feet meet the ground
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20, uniforms: { uFade: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vU; uniform float uFade; void main() { float d = max(0., 1. - length(vU)); gl_FragColor = vec4(0., 0., 0., d * d * .8 * uFade); }',
    }));
    scene.add(this.contact);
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

  sync() { this.root.position.copy(this.pos); this.root.rotation.y = this.heading; this.contact.position.set(this.pos.x, Math.max(this.world.floorAt(this.pos.x, this.pos.z, this.pos.y), -9) + 0.015, this.pos.z); this.contact.material.uniforms.uFade.value = Math.max(0, 1 - (this.pos.y - this.contact.position.y) / 2.5); }

  animate(dt, speed) {
    const b = this.bones, run = Math.min(1, Math.max(0, (speed - 2.2) / 5)), move = Math.min(1, speed / 1.2);
    this.time += dt;
    this.phase += dt * mix(speed / 1.45, 0.72 + speed * 0.085, run); // strides per second
    this.crouch = ease(this.crouch, 0, 7, dt);
    this.aloft = ease(this.aloft, this.grounded ? 0 : 1, 12, dt);
    const air = this.aloft, breathe = Math.sin(this.time * 1.7), rising = Math.max(-1, Math.min(1, this.vel.y / 7));
    const gait = (joint, ph) => mix(curve(GAIT.walk[joint], ph), curve(GAIT.run[joint], ph), run) * move;
    const swing = Math.sin(this.phase * 2 * Math.PI);

    ['L', 'R'].forEach((s, i) => {
      const ph = this.phase + i * 0.5, side = i ? -1 : 1, lead = i ? 0 : 1;
      const leap = { hip: lead ? mix(58, 40, -rising) : mix(-14, 12, -rising), knee: lead ? 78 : mix(28, 44, -rising), ankle: -24 };
      const hip = mix(gait('hip', ph) + this.crouch * 62, leap.hip, air), knee = mix(gait('knee', ph) + this.crouch * 95 + 3, leap.knee, air);
      b['thigh' + s].rotation.set(-hip * RAD, 0, side * -0.045);
      b['shin' + s].rotation.set(knee * RAD, 0, 0);
      const toe = gait('ankle', ph);
      b['foot' + s].rotation.set(-mix(toe + this.crouch * 30, leap.ankle, air) * RAD, 0, 0);
      b['toe' + s].rotation.x = -Math.max(0, -toe - 6) * RAD * 1.1 * (1 - air);
      this['hip' + s] = hip;
      const back = swing * side, reach = mix(back * mix(20, 34, run) * move + run * 14, mix(-10, -46, rising * 0.5 + 0.5), air) * RAD; // arms oppose the legs
      const wide = mix(0.1 + run * 0.06, mix(1.15, 0.5, rising * 0.5 + 0.5), air);
      b['arm' + s].rotation.set(reach, 0, side * -(this.armOut - wide));
      const bend = mix(-6 + run * (84 - back * 12) + breathe, 32, air) * RAD;
      b['forearm' + s].quaternion.setFromAxisAngle(this.elbow[i], bend);
      b['clavicle' + s].rotation.set(0, back * 0.12 * move, side * (breathe * 0.008 + run * 0.03));
    });
    const bob = Math.cos(this.phase * 4 * Math.PI + 0.9) * mix(0.014, 0.042, run) * move;
    b.hips.position.y = this.rest.hips.y - 0.012 * move - run * 0.045 - this.crouch * 0.34 + bob * (1 - air);
    b.hips.rotation.set(run * 0.1 + this.crouch * 0.25 + air * 0.08, -swing * 0.13 * move, -this.sway * 0.3);
    b.spine.rotation.set(run * 0.1 + this.crouch * 0.3, swing * 0.1 * move, 0);
    b.chest.rotation.set(run * 0.06 + breathe * 0.01, swing * 0.16 * move, -this.sway * 0.1);
    b.neck.rotation.set(-run * 0.12, -swing * 0.07 * move, 0);
    b.head.rotation.set(-run * 0.12 - air * rising * 0.18, -swing * 0.05 * move, this.sway * 0.2);
    this.drape(dt, speed, air);
  }

  /** Coat panels and scarf ends: damped springs that lag behind the body. */
  drape(dt, speed, air) {
    const lean = this.bones.hips.rotation.x, step = Math.min(dt, 1 / 40);
    for (const c of this.cloth) {
      const wind = Math.min(1, speed / 11), gust = (l, k) => Math.sin(this.time * (4 + wind * 8) - l * 1.1 + c.seed * k);
      const leg = c.coat ? Math.max(0, (c.side > 0 ? this.hipL : this.hipR) * RAD) * [0.2, 0, 0][c.place] : 0; // knees push the front panels
      for (let l = 0; l < 4; l++) {
        const flow = c.coat ? [0.75, 0.95, 1][c.place] * wind * [0.62, 0.3, 0.22, 0.16][l] : wind * [1.05, 0.3, 0.14, 0.05][l];
        const fall = Math.max(0, -this.vel.y) * 0.02 * air, wave = gust(l, 1) * (0.015 + wind * (c.coat ? 0.06 : 0.12)) * (0.5 + l * 0.3);
        const tb = flow + fall + wave - (l === 0 ? leg * 0.9 + lean * (c.coat ? 0.6 : 1) : -leg * 0.12), to = gust(l, 2) * (0.01 + wind * 0.05) + (c.coat && l === 0 ? c.side * [0.02, 0.03, -0.02][c.place] * (wind + air) : 0);
        c.vb[l] += ((tb - c.back[l]) * 90 - c.vb[l] * 13) * step; c.back[l] += c.vb[l] * step;
        c.vo[l] += ((to - c.out[l]) * 90 - c.vo[l] * 13) * step; c.out[l] += c.vo[l] * step;
        this.bones[c.name + l].rotation.set(c.back[l], 0, c.out[l]);
      }
    }
  }
}
