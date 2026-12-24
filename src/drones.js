// Meridian's drones: they come looking for Nell's cuffs, follow whoever is wearing them, and jam them if they get a long enough look.
// They only know what they can see. Put a building in the way, duck under something, or dive, and they lose you.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';

const RED = '#ff5a45', SEE = 62, NEAR = 26, HIDE = 1.8, BLIND = 2.6, JAM = 2.2; // metres they see, metres that count as close, seconds out of sight to lose them, seconds a dive blinds them (longer than that, so a dive always works), seconds the cuffs are dead
const PACE = 13, SEEK = 6, $ = (id) => document.getElementById(id), [A, B, C] = [0, 1, 2].map(() => new THREE.Vector3()), TURN = new THREE.Euler(0, 0, 0, 'YXZ');
const DODGE = { trick: 0.14, catch: 0.2, leap: 0.14, boost: 0.1, clean: 0.06 }; // how much of a look each move throws off

/** Rings about a vertical axis at (x, z), from [radius, height, colour] rows. */
function turned(s, x, z, rows, n = 14, stretch = 1) {
  for (let i = 0; i + 1 < rows.length; i++) { const [r0, y0, hex] = rows[i], [r1, y1] = rows[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1; if (hex) s.color(hex); for (let j = 0; j < n; j++) { const a = (j / n) * 6.2832, b = ((j + 1) / n) * 6.2832, m = (a + b) / 2, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r * stretch], k = (y1 - y0) / l; s.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), [Math.cos(m) * k, (r0 - r1) / l, Math.sin(m) * k]); } }
}
const ARMS = [[0.62, 0.6], [-0.62, 0.6], [0.62, -0.6], [-0.62, -0.6]];

/** A survey quadcopter about 1.8 m across: white shell, dark arms, teal flash, and a camera ball slung under the nose, which points along +z. */
function airframe() {
  const s = new Shape(), WHITE = '#dfe4e6', DARK = '#1b2024', TEAL = '#1d8d9c', GREY = '#5c656b';
  turned(s, 0, 0, [[0, -0.12, DARK], [0.2, -0.11], [0.29, -0.03, WHITE], [0.31, 0.02], [0.27, 0.09], [0.17, 0.135], [0, 0.15]], 20, 1.35);
  s.color(TEAL).box(0, 0.1, -0.24, 0.3, 0.035, 0.09).color(DARK).box(0, 0.12, -0.02, 0.16, 0.05, 0.26);
  for (const [x, z] of ARMS) {
    s.color(DARK).box(x * 0.62, -0.01, z * 0.62, 0.055, 0.045, 0.62, Math.atan2(x, z)); turned(s, x, z, [[0, -0.05, GREY], [0.06, -0.05], [0.06, 0.07], [0.02, 0.1, DARK], [0, 0.1]], 10);
    turned(s, x, z, [[0.335, 0.035, DARK], [0.35, 0.035], [0.35, 0.085], [0.335, 0.085], [0.335, 0.035]], 22); for (const e of [1, -1]) s.box(x, 0.045, z, 0.68, 0.018, 0.018, e * 0.785); // a guard round each rotor
  }
  for (const x of [-0.17, 0.17]) s.color(GREY).box(x, -0.27, 0.02, 0.022, 0.18, 0.022).box(x, -0.285, 0.02, 0.022, 0.02, 0.5); // skids
  s.color(GREY).box(0, -0.17, 0.27, 0.05, 0.08, 0.05); turned(s, 0, 0.27, [[0, -0.33, DARK], [0.055, -0.315], [0.085, -0.26], [0.085, -0.23], [0.055, -0.18], [0, -0.165]], 12);
  return s;
}

export class Drones {
  /** parts: { jobs, story, surprises, style, sound }. */
  constructor(world, scene, hero, parts) {
    Object.assign(this, parts, { world, hero }); this.hunt = null; this.rest = 40; this.away = 0; this.time = 0; this.met = false; this.flash = 0;
    const shell = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.15 }), 'gear'), body = airframe().geometry(), discs = new Shape().color('#20262a'), lamps = new Shape().color(RED);
    for (const [x, z] of ARMS) { turned(discs, x, z, [[0.33, 0.06], [0.03, 0.061]], 20); lamps.box(x * 1.32, 0.03, z * 1.32, 0.05, 0.05, 0.05); } lamps.box(0, -0.265, 0.352, 0.05, 0.05, 0.02);
    const blur = lit(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }), 'blur'), glow = lit(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 'glow'), spin = discs.geometry(), dots = lamps.geometry();
    const cone = new THREE.CylinderGeometry(0.05, 1, 1, 18, 1, true).translate(0, -0.5, 0), p = cone.attributes.position, c = new THREE.Color(RED), tint = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) tint.set([c.r, c.g, c.b, p.getY(i) < -0.5 ? 0 : 0.6], i * 4); cone.setAttribute('color', new THREE.BufferAttribute(tint, 4)); // the look they are taking, from the camera ball to whoever it is on
    this.flock = [0, 1, 2].map((i) => {
      const root = new THREE.Group(), ray = new THREE.Mesh(cone, lit(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'beacon')), shape = new THREE.Mesh(body, shell); shape.castShadow = true; ray.frustumCulled = false; ray.visible = root.visible = false; root.add(shape, new THREE.Mesh(spin, blur), new THREE.Mesh(dots, glow)); root.scale.setScalar(1.25); scene.add(root, ray);
      return { i, root, ray, pos: new THREE.Vector3(), vel: new THREE.Vector3(), path: [], sees: false, look: i * 0.03, yaw: 0, on: false };
    });
  }

  /** The ones in the air after somebody, for the small map. */
  get seen() { return this.hunt ? this.flock.filter((d) => d.on).map((d) => d.pos) : []; }

  /**
   * Send some after the hero. kind: 'roam', 'job' or 'opening'. spots: where from, otherwise somewhere above the street that can see them.
   * keen: how fast they get a good look. limit: seconds before they give up. While hunt.tied is set they keep up whatever he does. pays: points for losing them. over(how) is told 'lost', 'jammed' or 'spent'.
   */
  start({ kind = 'roam', count = 2, spots = null, keen = 1, limit = 80, pays = 300, over = null } = {}) {
    const { hero: h } = this; spots ??= this.#sky(count); if (!spots.length) return false;
    this.stop(); this.hunt = { kind, count: spots.length, keen, limit, pays, over, time: 0, lock: 0, lost: 0, blind: 0, seen: true, near: SEE };
    spots.forEach((p, i) => { const d = this.flock[i]; d.on = d.root.visible = true; d.pos.set(p.x, p.y, p.z); d.vel.set(0, 0, 0); d.path = []; d.sees = true; d.yaw = Math.atan2(h.pos.x - p.x, h.pos.z - p.z); }); return true;
  }
  /** Gone at once, with nothing said. */
  forget() { this.rest = 40; this.met = false; }
  stop() { this.hunt = null; this.away = 0; for (const d of this.flock) d.on = d.root.visible = d.ray.visible = false; $('hunt').hidden = true; }
  /** They lose him, whatever they can see. */
  lose() { if (this.hunt) this.#end('lost'); }
  /** The chase is over, and they climb away. */
  #end(how) { const { over } = this.hunt; this.hunt = null; this.away = 5; $('hunt').hidden = true; this.rest = 80 + Math.random() * 60; over?.(how); }

  /** Clear places 38 to 54 metres off and above, with a view of the hero. */
  #sky(count) {
    const { hero: { pos }, world: w } = this, out = [];
    for (let k = 0; k < 90 && out.length < count; k++) { const a = Math.random() * 6.2832, r = 38 + Math.random() * 16, p = { x: pos.x + Math.sin(a) * r, y: Math.max(pos.y + 8, w.height(pos.x, pos.z) + 22) + Math.random() * 14, z: pos.z + Math.cos(a) * r }; if (!w.isSolid(p.x, p.z, p.y) && !w.pushOut({ ...p }, 2, 1) && this.#clear(p, pos) && out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 6)) out.push(p); } return out;
  }
  #clear(from, to) { A.set(to.x - from.x, to.y + 1.2 - from.y, to.z - from.z); const far = A.length(); return far < 1 || !this.world.raycast(from, A.divideScalar(far), far - 0.6); }
  /** Something close overhead: an awning, a bridge, a platform roof. */
  get covered() { const { pos } = this.hero; return this.world.floorAt(pos.x, pos.z, pos.y + 13) > pos.y + 2.4; }

  /** Told about everything the hero does; see hero.on. */
  heard(what) { const n = this.hunt; if (!n) return; if (what === 'dive') n.blind = BLIND; if (DODGE[what]) n.lock = Math.max(0, n.lock - DODGE[what]); }

  update(dt) {
    const { jobs: J, hero: h, story, surprises, hunt: n } = this; this.time += dt; this.flash = Math.max(0, this.flash - dt);
    if (this.away > 0) { this.away -= dt; for (const d of this.flock) if (d.on) { d.vel.y += (16 - d.vel.y) * dt; d.pos.addScaledVector(d.vel, dt); d.sees = false; if (this.away <= 0) d.on = d.root.visible = false; } }
    if (!n) { // is it time for some more?
      const running = J.stage === 'run' && J.job.hunt, roaming = J.stage === 'idle' && story.done > 1 && !story.busy && !h.gear.locked; if (J.open || !(running || roaming)) { if (!running) this.job = null; if (!running && J.stage !== 'idle') this.rest = Math.max(this.rest, 25); return; }
      if (surprises.now) { this.rest = Math.max(this.rest, 20); return; } if (running && !this.job) { this.job = J.job; this.rest = 5; } if (!running) this.job = null;
      if ((this.rest -= dt) > 0) return; if (!this.start(running ? { kind: 'job', count: J.job.hunt, pays: 150 } : { count: story.done > 3 ? 3 : 2 })) { this.rest = 3; return; }
      if (!running) surprises.rest = Math.max(surprises.rest, 15); J.say('Meridian drones!', this.met ? 'Get out of sight' : 'Duck under cover, turn a corner or dive'); this.met = true; this.sound.chime('B3', 'E4', 'B3'); return;
    }
    if ((n.kind === 'roam' && J.stage !== 'idle') || (n.kind === 'job' && J.stage !== 'run')) return this.stop();
    n.time += dt; n.blind = Math.max(0, n.blind - dt); surprises.rest = Math.max(surprises.rest, 12);
    const cover = this.covered; let any = 0, near = 1e9;
    for (const d of this.flock) if (d.on) {
      const far = d.pos.distanceTo(h.pos); near = Math.min(near, far);
      if ((d.look -= dt) <= 0) { d.look = 0.1; const was = d.sees; d.sees = n.blind <= 0 && far < (n.tied ? 140 : SEE) && !(cover && far > 9 && !n.tied) && this.#clear(d.pos, h.pos); if (d.sees) d.path.length = 0; else if (was) { d.path = [h.pos.clone()]; d.dazed = 0.9; } }
      if (d.sees) any++; this.#fly(d, dt, far);
    }
    if (any || n.lost < 0.6) for (const d of this.flock) if (d.on && !d.sees && d.path.length < 200 && !(d.path.at(-1)?.distanceTo(h.pos) < 2)) d.path.push(h.pos.clone()); // the rest are told where to go by the one that can see
    n.seen = any > 0; n.near = near; const flat = Math.hypot(h.vel.x, h.vel.z);
    if (any) { n.lost = 0; n.lock += dt * n.keen * (near < NEAR ? 0.08 : 0.04) * (any > 1 ? 1.25 : 1) * (flat > 17 ? 0.55 : 1); } else { n.lost += dt; n.lock = Math.max(0, n.lock - dt * 0.12); }
    if (n.lock >= 1) this.#jam(); else if (n.lost >= HIDE) { if (n.kind !== 'opening') { this.style.award('Shook them off', n.pays); this.sound.chime('C5', 'E5', 'G5'); } this.#end('lost'); if (n.kind === 'job') this.rest = 25; } else if (n.time > n.limit) { if (n.kind === 'roam') J.say('Flat batteries', 'The drones have gone home'); this.#end('spent'); }
  }

  #jam() {
    const n = this.hunt, { hero: h, sound } = this; this.flash = 0.35; h.gear.release(); h.gear.wait = JAM; h.over = null; this.style.heard('botch'); sound.hero('botch', 1, h.pos); sound.chime('E4', 'B3');
    if (n.kind !== 'opening') this.jobs.say('Cuffs jammed!', 'They got too good a look. Back in two seconds'); this.#end('jammed'); if (n.kind === 'job') this.rest = 12;
  }

  /** Close in on what it can see, or follow the way they went. */
  #fly(d, dt, far) {
    const { pos, vel } = d, { world: w, hero: h } = this, to = A;
    if (d.sees) { const keep = 12 + d.i * 4; to.subVectors(h.pos, pos); to.multiplyScalar((far - keep) / (far || 1)); to.y += 5 + d.i; if (d.i === 1) { const a = h.heading; to.set(h.pos.x + Math.sin(a) * 9 - Math.cos(a) * 5 - pos.x, h.pos.y + 4 - pos.y, h.pos.z + Math.cos(a) * 9 + Math.sin(a) * 5 - pos.z); } const s = Math.sin(this.time * 0.7 + d.i * 2) * 3; to.x += Math.cos(d.yaw) * s; to.z -= Math.sin(d.yaw) * s; } // never closer than a few metres, and never quite still. The second tries to get in front
    else { while (d.path.length && pos.distanceTo(d.path[0]) < 4) d.path.shift(); if (d.path.length) to.subVectors(d.path[0], pos).setY(d.path[0].y + 1.8 - pos.y); else to.set(0, Math.sin(this.time * 1.3 + d.i) * 0.6, 0); }
    for (const o of this.flock) if (o !== d && o.on) { B.subVectors(pos, o.pos); const l = B.length(); if (l < 5) to.addScaledVector(B, (5 - l) / (l || 1)); }
    const gap = to.length(), top = this.hunt.tied ? Math.min(38, Math.max(PACE, Math.hypot(h.vel.x, h.vel.z) + (far > 14 ? 8 : 3))) : d.sees ? PACE : (d.dazed = Math.max(0, (d.dazed ?? 0) - dt)) > 0 ? 1.5 : SEEK; if (gap > 0.01) to.multiplyScalar(Math.min(top, gap * 1.6) / gap); C.copy(vel); vel.lerp(to, 1 - Math.exp(-2.6 * dt)); d.lean = C.subVectors(vel, C).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 14); // spin up and slow down, rather than turn on the spot. Slower than a good swing, and slow to work out where he went
    const steps = Math.ceil((vel.length() * dt) / 0.4) || 1; for (let i = 0; i < steps; i++) { pos.addScaledVector(vel, dt / steps); const wall = w.pushOut(pos, 0.9, 0.8); if (wall) { const into = vel.x * wall.x + vel.z * wall.z; if (into < 0) { vel.x -= wall.x * into; vel.z -= wall.z * into; } } }
    const low = Math.max(w.floorAt(pos.x, pos.z, pos.y + 0.5), w.isLand(pos.x, pos.z) ? w.height(pos.x, pos.z) : 0) + 2; if (pos.y < low) { pos.y = low; vel.y = Math.max(0, vel.y); } else if (w.isSolid(pos.x, pos.z, pos.y + 1)) { pos.y -= 0.15; vel.y = Math.min(0, vel.y); }
    const want = d.sees || !d.path.length ? Math.atan2(h.pos.x - pos.x, h.pos.z - pos.z) + (d.sees ? 0 : Math.sin(this.time * 1.1 + d.i) * 1.6) : Math.atan2(vel.x, vel.z); d.yaw += Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw)) * (1 - Math.exp(-5 * dt));
  }

  draw() {
    const n = this.hunt, { hero: h } = this;
    for (const d of this.flock) {
      const { root, ray } = d; ray.visible = d.on && ((!!n && d.sees && n.time > 0.5) || this.flash > 0); if (!d.on) continue;
      const s = Math.sin(d.yaw), c = Math.cos(d.yaw), a = d.lean ?? A.set(0, 0, 0), v = d.vel, along = v.x * s + v.z * c, across = v.x * c - v.z * s; root.position.copy(d.pos); root.position.y += Math.sin(this.time * 2.3 + d.i * 2) * 0.08;
      root.quaternion.setFromEuler(TURN.set(Math.max(-0.5, Math.min(0.5, along * 0.014 + (a.x * s + a.z * c) * 0.018)), d.yaw, Math.max(-0.5, Math.min(0.5, -across * 0.014 - (a.x * c - a.z * s) * 0.018)))); // tips the way it is going
      root.children[1].rotation.y = 0; root.children[2].visible = (this.time * 1.6 + d.i * 0.4) % 1 < 0.7;
      if (ray.visible) { A.set(0, -0.31, 0.38).applyQuaternion(root.quaternion).add(root.position); B.set(h.pos.x, h.pos.y + 1, h.pos.z).sub(A); const l = B.length(), k = n ? n.lock : 1; ray.position.copy(A); ray.quaternion.setFromUnitVectors(C.set(0, -1, 0), B.divideScalar(l || 1)); const w = this.flash > 0 ? 0.35 : 0.75 - k * 0.5; ray.scale.set(w, l, w); ray.material.opacity = this.flash > 0 ? 1 : 0.22 + k * 0.6; } // narrows as they get their look
    }
    if (!n) return; const box = $('hunt'), hid = n.lost > 0.4; box.hidden = n.kind !== 'opening' && this.jobs.open; box.classList.toggle('hid', hid); box.children[0].textContent = hid ? 'Out of sight' : n.lock > 0.7 ? 'About to jam you' : `${n.count === 1 ? 'A drone' : `${n.count} drones`} on you`; box.children[1].firstElementChild.style.transform = `scaleX(${hid ? Math.min(1, n.lost / HIDE) : n.lock})`;
  }
}
