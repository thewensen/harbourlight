// The player's body, how it moves, and how it is animated.
// Movement is velocity based and keeps full momentum in the air, so swings chain into each other.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { clone } from '../vendor/SkeletonUtils.js';
import { lit } from './sky.js';
import { Grapple } from './grapple.js';
import { Pose } from './pose.js';
import { findVault, findLedge, follow } from './moves.js';
import { Stunts } from './stunts.js';

export const BODY = { radius: 0.4, height: 1.85 };
const SPEED = { walk: 1.7, run: 10 }, GRAVITY = 24, JUMP = 10.5;
const GRIP = { start: 24, top: 9, turn: 34, stop: 30 }; // the hardest the feet can push, in m/s²: from rest, near full speed, round a corner, and to stop

const UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion(), TUMBLE = new THREE.Quaternion(), RIGHT = new THREE.Vector3(1, 0, 0), AIM = new THREE.Vector3(), TILT = new THREE.Euler();
const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt)), mix = (a, b, t) => a + (b - a) * t;

export async function loadHero(renderer, reflect) {
  const gltf = await new GLTFLoader().loadAsync('./assets/hero/hero.glb'), pmrem = new THREE.PMREMGenerator(renderer);
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; c.getContext('2d').drawImage(reflect.image, 0, 0, 512, 256); // cloth and skin only need a rough idea of the street
  const small = new THREE.CanvasTexture(c); small.colorSpace = reflect.colorSpace; small.mapping = THREE.EquirectangularReflectionMapping; const envMap = pmrem.fromEquirectangular(small).texture; pmrem.dispose(); small.dispose(); c.width = 0;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    const m = o.material;
    if (m.name === 'jeans') m.normalMap.userData.small = true; if (m.name === 'hair') m.map.userData.small = true; if (m.alphaTest) m.alphaToCoverage = true; m.envMap = envMap; m.envMapIntensity = { skin: 0.45, hair: 0.8, eyes: 1.2 }[m.name] ?? 0.4;
    lit(m, 'hero-' + m.name, m.name !== 'skin' ? null : ((s) => { // light bleeding softly through skin
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rim = pow(1. - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.); totalEmissiveRadiance += diffuseColor.rgb * vec3(.36, .17, .12) * (.06 + rim * .22) * (1. - uNight * .8); }')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ float nl = dot(normal, directLight.direction), past = pow(max(dot(-geometryViewDir, directLight.direction), 0.), 3.); vec3 w = vec3(.5, .2, .1), soft = max((nl + w) / ((1. + w) * (1. + w)), 0.) - max(nl, 0.); reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * RECIPROCAL_PI * (max(soft, 0.) * vec3(1.4, .8, .7) + vec3(.9, .22, .1) * past * (1. - abs(nl)) * .7); }'); // red travels furthest under skin, so the edge of the light is red and thin parts glow
    }));
  });
  return gltf.scene;
}

/** A second figure with the same body and textures, whatever Eddie is wearing. Only the jacket is its own. */
export function twin({ root, rest, wardrobe }) {
  const other = wardrobe ? wardrobe.bare(() => clone(root)) : clone(root); other.traverse((o) => { if (o.isBone && rest[o.name]) o.position.copy(rest[o.name]); if (o.isMesh && o.material.name === 'hoodie') { const m = o.material.clone(); m.onBeforeCompile = o.material.onBeforeCompile; m.customProgramCacheKey = o.material.customProgramCacheKey; o.material = m; } }); return other;
}

export class Hero {
  constructor(world, scene, model) {
    this.world = world; this.root = model;
    scene.add(model);
    this.bones = {}; this.rest = {};
    model.traverse((o) => { if (o.isBone) { this.bones[o.name] = o; this.rest[o.name] = o.position.clone(); } });
    this.pose = new Pose(this.bones, this.rest); this.move = null; this.roll = null; this.below = 0;
    this.on = () => {}; // told about 'step', 'jump', 'land', 'roll', 'vault', 'step up', 'ledge', 'splash' and the moves in stunts.js, each with a strength from 0 to 1
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.heading = 0; this.air = 0; this.sinceJump = 9;
    this.safe = new THREE.Vector3(); this.clear = new THREE.Vector3(); this.good = new THREE.Vector3(); // the last spot on dry land, the last one outside any wall, and where the last step ended outside one
    this.gear = new Grapple(world, scene); this.stunts = new Stunts(this);
    this.hold = null; this.over = null; this.lean = new THREE.Vector3(0, 1, 0); this.landed = 9; this.look = 0; this.wrists = [0, 1].map(() => ({ at: new THREE.Vector3(), along: new THREE.Vector3(), out: new THREE.Vector3() }));
    this.grounded = false; this.splashed = false;
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ // soft darkening where the feet meet the ground
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20, uniforms: { uFade: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vU; uniform float uFade; void main() { float d = max(0., 1. - length(vU)); gl_FragColor = vec4(0., 0., 0., d * d * .8 * uFade); }',
    }));
    scene.add(this.contact);
  }

  place(x, y, z, heading = this.heading) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.safe.copy(this.pos); this.clear.copy(this.pos); this.good.copy(this.pos); this.heading = heading; this.splashed = false; this.gear.release(); this.gear.target = null; this.hold = null; this.over = null; this.move = null; this.roll = null; this.base = null; this.stunts.clear(); this.pose.swing = this.pose.crouch = 0; this.pose.was.set(0, 0, 0); this.lean.set(0, 1, 0); this.sync();
  }

  /**
   * wish: desired direction on the ground (length 0..1); run and jump are held buttons; pressed is a fresh jump press.
   * line: { held, pressed, yaw, up, trick, tricked } for the strand and the trick button (held, and a fresh press). Jump works as the swing button too once airborne.
   */
  update(dt, wish, run, jump, pressed, line = { held: false, pressed: false, yaw: this.heading }) {
    if (this.base && !this.grounded) { this.vel.x += this.base.x; this.vel.z += this.base.z; this.base = null; } // stepped or jumped off something moving
    const { pos, vel, world, gear } = this, flat = Math.hypot(vel.x, vel.z);
    this.landed += dt; gear.wait -= dt;
    if (this.move) { // hands on a wall or ledge: finish that first
      const m = this.move; if (line.pressed) this.hold = 'line'; else if (this.hold === 'line' && !line.held) this.hold = null;
      const done = follow(m, dt, pos); this.heading += Math.atan2(Math.sin(Math.atan2(m.dir.x, m.dir.z) - this.heading), Math.cos(Math.atan2(m.dir.x, m.dir.z) - this.heading)) * (1 - Math.exp(-14 * dt));
      vel.set(m.dir.x * m.out, 0, m.dir.z * m.out); gear.target = null;
      if (done) { this.move = null; const floor = world.floorAt(pos.x, pos.z, pos.y + 0.1); this.grounded = pos.y - floor < 0.3; if (this.grounded) pos.y = floor; this.air = this.grounded ? 0 : 0.2; this.landed = 0.5; }
      this.sync(); this.pose.update(this, dt, Math.hypot(vel.x, vel.z)); return;
    }
    // which way the next swing should go: where we are moving, bent towards where the player steers or looks
    let ax = wish.lengthSq() > 0.04 ? wish.x : Math.sin(line.yaw), az = wish.lengthSq() > 0.04 ? wish.z : Math.cos(line.yaw);
    if (flat > 5) { ax = ax * 0.9 + vel.x / flat; az = az * 0.9 + vel.z / flat; }
    let al = Math.hypot(ax, az); if (al < 0.2) { ax = Math.sin(line.yaw); az = Math.cos(line.yaw); al = 1; } ax /= al; az /= al;

    const { stunts } = this; stunts.button(dt, wish, !!line.trick, !!line.tricked, ax, az); stunts.spin(dt);
    stunts.reach(wish); const carried = stunts.run(dt, wish, pressed); if (pressed && stunts.rest === 0.35) pressed = false; // a jump off the wall
    const low = !this.grounded && vel.y < 0 && pos.y - world.floorAt(pos.x, pos.z, pos.y) < 1.3; // about to land: a press means jump
    if (line.pressed) this.hold = 'line'; else if (pressed && !this.grounded && this.air > 0.12 && !low) { this.hold = 'jump'; pressed = false; }
    if ((this.hold === 'line' && !line.held) || (this.hold === 'jump' && !jump)) { this.hold = null; if (gear.line) this.#letGo(); }
    if (this.hold && !gear.line && gear.wait <= 0) {
      if (this.grounded) { this.on('jump', 1); this.roll = null; vel.y = JUMP; this.grounded = false; this.air = 0.2; vel.x += ax * 5; vel.z += az * 5; pos.y += 0.05; }
      if (gear.fire(pos, vel, ax, az)) { stunts.caught(ax, az); this.air = Math.max(this.air, 0.2); gear.target = null; }
    }

    const top = run ? SPEED.run : SPEED.walk;
    if (this.roll) { const r = this.roll; r.t += dt; if (r.t > r.time || !this.grounded) this.roll = null; else { vel.x = r.x * r.speed + wish.x * 2; vel.z = r.z * r.speed + wish.z * 2; } } // over the shoulder and back up, keeping the speed
    if (this.grounded && !this.roll) {
      this.#stride(dt, wish, top, flat);
    } else if (!this.grounded && !gear.line && !carried && wish.lengthSq()) { // steer in the air without losing speed
      const most = Math.max(flat, top); vel.x += wish.x * 20 * dt; vel.z += wish.z * 20 * dt;
      const now = Math.hypot(vel.x, vel.z); if (now > most) { vel.x *= most / now; vel.z *= most / now; }
    }
    this.sinceJump = pressed ? 0 : this.sinceJump + dt;
    if (this.sinceJump < 0.14 && this.air < 0.12 && vel.y <= 0.1) { vel.y = JUMP; this.air = 1; this.sinceJump = 9; this.grounded = false; this.roll = null; this.on('jump', 0.6); }
    if (!gear.line && !this.over && !stunts.flip && !stunts.dive && !stunts.wall && wish.lengthSq() > 0.3) { // something to get over, straight ahead?
      const l = wish.length(), x = wish.x / l, z = wish.z / l, along = vel.x * x + vel.z * z;
      if (this.grounded && !this.roll && flat > 4.5 && along > flat * 0.8) this.move = findVault(world, pos, x, z, flat);
      else if (!this.grounded && this.air > 0.12 && vel.y < 6 && vel.y > -22 && !this.hold) this.move = findLedge(world, pos, x, z, flat);
      if (this.move) { this.on(this.move.kind === 'step' ? 'step up' : this.move.kind, 0.7); vel.y = 0; this.sync(); this.pose.update(this, dt, flat); return; }
    }
    if (!stunts.wall) vel.y -= GRAVITY * (vel.y > 0 && !jump && !gear.line && !this.over && this.air < 0.9 && flat < 11 ? 2 : 1) * dt;
    vel.y = Math.max(vel.y, stunts.dive ? -62 : -52);
    this.climb = !!gear.line && this.hold === 'line' && !!line.up;
    if (this.climb && gear.line.length < 2.6 && gear.wait <= 0) this.#higher(ax, az);
    this.snag = this.hold === 'line' && line.up && !this.over && !this.grounded && vel.y < 3 && world.isSolid(pos.x, pos.z, pos.y + BODY.height + 0.2) ? (this.snag ?? 0) + dt : 0; if (this.snag > 0.25) { this.snag = 0; this.#under(); }
    if (this.over?.out) { // on the way out from under an overhang
      const o = this.over; o.left -= dt; o.out -= o.go * dt; vel.set(o.x * o.go, world.isSolid(pos.x, pos.z, pos.y + BODY.height + 0.3) ? -1.5 : 1.5, o.z * o.go);
      if (o.left < 0 || this.grounded || !line.held) this.over = null;
      else if (o.out <= 0) { this.over = null; vel.set(0, 4, 0); const hit = world.raycast({ x: pos.x, y: pos.y + 1.9, z: pos.z }, AIM.set(-o.x, (o.up + 5) / 3, -o.z).normalize(), 30); if (hit && !hit.normal.y) { gear.hook(pos, vel, -o.x, -o.z, { ...hit, along: 0, side: 0 }); gear.wait = 0.2; } }
    } else if (this.over) { const o = this.over; o.left -= dt; if (o.left < 0 || this.grounded || gear.line) this.over = null; else { vel.x = o.x * o.go; vel.z = o.z * o.go; if ((pos.x - o.ax) * o.x + (pos.z - o.az) * o.z > 1.5) this.over = null; } } // carried across until the feet are over the roof
    if (gear.line) gear.pull(dt, pos, vel, wish, ax, az, this.climb);

    if (flat > 46) { const k = Math.exp(-1.5 * (1 - 46 / flat) * dt); vel.x *= k; vel.z *= k; } // the air pushes back
    const steps = Math.ceil((Math.hypot(vel.x, vel.z) * dt) / 0.25) || 1, wasFalling = vel.y, [x0, z0, x1, z1] = world.bounds;
    for (let i = 0; i < steps; i++) {
      pos.x += (vel.x * dt) / steps; pos.z += (vel.z * dt) / steps;
      if (pos.y < 49 || !(world.floorAt(pos.x, pos.z, pos.y) > 40)) { pos.x = Math.min(x1 - 3, Math.max(x0 + 3, pos.x)); pos.z = Math.min(z1 - 3, Math.max(z0 + 3, pos.z)); }
      const wall = world.pushOut(pos, BODY.radius, BODY.height);
      if (wall) { if (stunts.wall) { stunts.hug(wall); continue; } stunts.touch(wall, wish); if (stunts.wall) break; const into = vel.x * wall.x + vel.z * wall.z; if (into < 0) { vel.x -= wall.x * into; vel.z -= wall.z * into; if (!this.grounded && into < -9) vel.y = Math.max(vel.y, Math.min(9, -into * 0.35)); } } // pushing off a wall with the feet saves some of the speed
    }
    const floor = world.floorAt(pos.x, pos.z, pos.y);
    if (vel.y > 0 && world.isSolid(pos.x, pos.z, pos.y + BODY.height + vel.y * dt) && !world.isSolid(pos.x, pos.z, pos.y + 1)) vel.y = 0; // bump the head on an overhang
    pos.y += vel.y * dt;
    if (gear.line) { // pulled up under an awning: slide out from beneath it first
      const y = pos.y; let lid = world.lid(pos.x, pos.z, y + 1, y + BODY.height + 0.4);
      if (!lid) { gear.constrain(pos, vel); if (pos.y > y && (lid = world.lid(pos.x, pos.z, y + 1, pos.y + BODY.height))) pos.y = y; } // the line can lift further than the headroom in one step
      if (lid) { pos.x += lid.out[0] * 7 * dt; pos.z += lid.out[2] * 7 * dt; vel.y = Math.min(vel.y, 0); }
    }
    if (!world.isSolid(pos.x, pos.z, pos.y + 0.9)) this.clear.copy(pos); // squeezed through a wall between two others: back to where there was room
    else if (!world.isSolid(this.clear.x, this.clear.z, this.clear.y + 0.9)) { pos.copy(this.clear); vel.multiplyScalar(-0.15); stunts.wall = null; if (gear.line) { gear.release(); gear.wait = 0.15; } if (this.hold === 'line' && line.up && !this.over) this.#under(); }
    const stick = this.grounded && vel.y <= 0 && pos.y - floor < 0.6; // stay on the ground down steps and ramps
    if (pos.y <= floor || stick) {
      if (!this.grounded) {
        const speed = Math.hypot(vel.x, vel.z), hit = Math.min(1, -wasFalling / 24); this.on('land', Math.max(0.12, hit));
        const ahead = (d) => ({ x: pos.x + (vel.x / speed) * d, z: pos.z + (vel.z / speed) * d }), room = [2, 4, 6].every((d) => { const q = ahead(d); return !world.isSolid(q.x, q.z, floor + 1) && world.floorAt(q.x, q.z, floor + 0.6) > floor - 1; });
        if (wasFalling < -15 && speed > 6.5 && room && wish.x * vel.x + wish.z * vel.z > speed * 0.3) { this.sink = 0; this.roll = { t: 0, time: 0.58, speed: Math.min(15, Math.max(8, speed * 0.9)), x: vel.x / speed, z: vel.z / speed }; this.pose.crouch = 0.6; this.on('roll', hit); } else this.pose.crouch = Math.max(this.pose.crouch, hit * (speed > 5 ? 0.7 : 1));
        if (stunts.end(true)) { this.roll = null; vel.x *= 0.25; vel.z *= 0.25; this.pose.crouch = 1.3; } stunts.wall = null; stunts.dive = 0;
        this.landed = 0; if (gear.line) gear.release(); this.hold = null; }
      pos.y = floor; vel.y = 0; this.grounded = true; this.air = 0;
      if (world.isLand(pos.x, pos.z) || floor > 40) this.safe.copy(pos);
    } else { this.grounded = false; this.air += dt; }
    if (pos.y < -1.7) { this.splashed = true; this.on('splash', 1); }
    if (!world.isSolid(pos.x, pos.z, pos.y + 0.9)) this.good.copy(pos); else if (!world.isSolid(this.good.x, this.good.z, this.good.y + 0.9)) { pos.copy(this.good); vel.x *= -0.15; vel.z *= -0.15; } // settling onto a step or a slope can end inside the wall beside it
    this.below = pos.y - floor;
    this.look -= dt; stunts.skim();
    if (this.grounded || gear.line) gear.target = null; else if (this.look <= 0) { this.look = 0.12; gear.target = this.air > 0.15 ? gear.find(pos, vel, ax, az) : null; } // show where the strand would go

    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0.4) {
      const lead = this.grounded ? 0.45 * top : 0, want = Math.atan2(vel.x + wish.x * lead, vel.z + wish.z * lead), diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
      this.heading += diff * (1 - Math.exp(-11 * dt));
      this.pose.sway = ease(this.pose.sway, diff * Math.min(1, speed / 8), 8, dt);
    } else this.pose.sway = ease(this.pose.sway, 0, 8, dt);
    if (this.grounded && speed > 0.1) { const s = Math.sin(this.heading) * 0.4, c = Math.cos(this.heading) * 0.4, rise = world.floorAt(pos.x + s, pos.z + c, pos.y) - world.floorAt(pos.x - s, pos.z - c, pos.y); this.slope = Math.abs(rise) < 0.4 ? rise / 0.8 : 0; } // for the feet; a drop or a kerb is no slope
    this.sync(); this.pose.update(this, dt, speed); if (this.roll) this.#settle();
  }

  /** Change speed as legs can: quick off the mark, then building; braking over a few steps; and leaning round a corner instead of snapping onto a new line. */
  #stride(dt, wish, top, flat) {
    const { vel } = this; let dx = wish.x * top - vel.x, dz = wish.z * top - vel.z; const gap = Math.hypot(dx, dz); if (gap < 1e-4) return;
    if (flat > SPEED.run + 1 && this.landed < 1.2) { const k = 1 - Math.exp(-2.2 * dt); vel.x += dx * k; vel.z += dz * k; return; } // run out a fast landing
    const going = flat > 0.5 ? (dx * vel.x + dz * vel.z) / flat / gap : 1, most = top < 3 && flat < 3 ? 9 : going > 0 ? mix(GRIP.turn, mix(GRIP.start, GRIP.top, Math.min(1, flat / SPEED.run)), going * going) : mix(GRIP.turn, GRIP.stop, going * going);
    const k = Math.min(1 - Math.exp(-(wish.lengthSq() ? 9 : 12) * dt), (most * dt) / gap); vel.x += dx * k; vel.z += dz * k;
  }

  /** Mid-roll, rest whatever part of the body is lowest on the ground. */
  #settle() {
    this.root.updateMatrixWorld(true); let low = Infinity;
    for (const [n, r] of [['head', 0.05], ['neck', 0.1], ['chest', 0.17], ['spine', 0.15], ['hips', 0.14], ['shinL', 0.07], ['shinR', 0.07], ['footL', 0.08], ['footR', 0.08]]) low = Math.min(low, AIM.setFromMatrixPosition(this.bones[n].matrixWorld).y - r);
    this.sink += this.pos.y - low; this.root.position.y += this.pos.y - low;
  }

  /** Winched all the way in and still climbing: shoot a new strand higher up, or vault over the edge if this wall ends here. */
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
    let hit = null; for (const k of [1, 0.65, 0.4]) { hit = world.raycast({ x: pos.x, y: pos.y + 1.9, z: pos.z }, AIM.set(a.x - n.x * 0.3 - pos.x, Math.min(24, top - a.y + 10) * k, a.z - n.z * 0.3 - pos.z).normalize(), 40); if (hit && !hit.normal.y && hit.point.y > pos.y + 6) break; hit = null; } // lower if the first try goes over the top
    if (hit) gear.hook(pos, vel, ax, az, { ...hit, along: (hit.point.x - pos.x) * ax + (hit.point.z - pos.z) * az, side: (hit.point.x - pos.x) * -az + (hit.point.z - pos.z) * ax });
    else gear.fire(pos, vel, ax, az);
    gear.side = side; gear.wait = 0.2;
  }

  /** Climbing with something overhead: head for the nearest way out from under it, then hook its face. */
  #under() {
    const { pos, vel, gear, world } = this; let lip = 0; while (lip < 14 && !world.isSolid(pos.x, pos.z, pos.y + BODY.height + lip)) lip += 0.5; if (lip >= 14) return false;
    const y = pos.y + BODY.height + lip, open = (x, z) => [0.2, 2, 4, 6].every((h) => !world.isSolid(x, z, y + h)) && !world.isSolid(x, z, pos.y + 1); let best = null;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832, x = Math.sin(a), z = Math.cos(a); let d = 0.5; while (d < (best?.d ?? 24) && !open(pos.x + x * d, pos.z + z * d)) { if (world.isSolid(pos.x + x * d, pos.z + z * d, pos.y + 0.3)) d = 99; d += 0.5; } if (d < (best?.d ?? 24)) best = { x, z, d }; }
    if (!best) return false; gear.release(); vel.set(0, 0, 0); this.climb = false; this.over = { x: best.x, z: best.z, go: 13, out: best.d + 2.5, up: lip, left: 3.5 }; return true;
  }

  /** Let go of the line: a little kick on the way up, so well-timed releases gain height. */
  #letGo() {
    const { vel } = this, flat = Math.hypot(vel.x, vel.z); this.stunts.loosed(this.gear.age, flat, vel.y); this.gear.release(); this.gear.wait = 0.05; this.pose.tuck = vel.y > 2 ? 1 : 0.4; if (this.climb) vel.y = Math.max(vel.y, 7); this.air = Math.max(this.air, 0.2);
    if (vel.y > -4) { vel.y += 5 + flat * 0.12; if (flat > 1 && flat < 36) { vel.x *= 1.05; vel.z *= 1.05; } }
  }

  /** Standing on something that moves at v = { x, z }, or not. Speed is then measured from it. */
  ride(v) { if (!this.grounded) return; if (v && !this.base) { this.vel.x -= v.x; this.vel.z -= v.z; } else if (!v && this.base) { this.vel.x += this.base.x; this.vel.z += this.base.z; } this.base = v ? { x: v.x, z: v.z } : null; }

  sync() {
    const { root, pos, lean } = this; // tilt about the waist, so the body hangs from the line
    root.quaternion.setFromUnitVectors(UP, lean).multiply(TURN.setFromAxisAngle(UP, this.heading));
    root.position.set(pos.x - lean.x, pos.y + 1 - lean.y, pos.z - lean.z);
    if (this.roll) { // tumble about the middle of a tucked body that is close to the ground
      const u = Math.min(1, this.roll.t / this.roll.time), turn = u * u * (3 - 2 * u) * Math.PI * 2, k = Math.sin(Math.PI * u) ** 0.5, mid = 0.95 - k * 0.12;
      root.quaternion.multiply(TUMBLE.setFromAxisAngle(RIGHT, turn)); AIM.set(0, mid, 0).applyQuaternion(root.quaternion); root.position.set(pos.x - AIM.x, pos.y + mid + this.sink - AIM.y, pos.z - AIM.z);
    }
    const { flip, turn } = this.stunts; if (flip) { // round the middle of the body
      const u = turn, k = (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2) * 0.35 + u * 0.65; TUMBLE.setFromEuler(TILT.set(...flip.turns.map((n) => n * k * Math.PI * 2))); root.quaternion.multiply(TUMBLE); AIM.set(0, 1, 0).applyQuaternion(root.quaternion); root.position.set(pos.x - AIM.x, pos.y + 1 - AIM.y, pos.z - AIM.z);
    }
    this.contact.position.set(this.pos.x, Math.max(this.world.floorAt(this.pos.x, this.pos.z, this.pos.y), -9) + 0.015, this.pos.z); this.contact.material.uniforms.uFade.value = Math.max(0, 1 - (this.pos.y - this.contact.position.y) / 2.5);
  }

  /** Put the cuffs on the wrists, and draw the strands. Call just before drawing. */
  drawGear(camera) {
    this.root.updateMatrixWorld(true);
    ['L', 'R'].forEach((s, i) => { const w = this.wrists[i], fore = this.bones['forearm' + s]; this.bones['hand' + s].getWorldPosition(w.at); fore.getWorldPosition(w.along); w.along.subVectors(w.at, w.along).normalize(); w.out.copy(this.pose.elbow[i]).multiplyScalar(i ? 1 : -1).applyQuaternion(fore.getWorldQuaternion(TURN)); });
    this.gear.draw(this.wrists, this.root.visible, camera, this.vel);
  }
}
