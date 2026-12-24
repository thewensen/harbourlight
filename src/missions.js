// Runs with a rule of their own, on top of the clock in jobs.js. A run asks for one by name, as job.rule:
// 'tail' to follow somebody without being seen, 'roofs' to stay off the street, 'eggs' to land softly.
// Each has: begin() when the run starts, update(dt), and, if it wants them, goal, meter (from 0 to 1), note, heard(what, k) and end().
import * as THREE from 'three';
import { lit } from './sky.js';
import { beacon } from './jobs.js';

const RED = '#ff7a5c', AMBER = '#ffc266', EGGS = 24, PACE = 2.9, $ = (id) => document.getElementById(id), turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Missions {
  /** parts: { jobs, people }. */
  constructor(world, scene, hero, parts) { Object.assign(this, parts, { world, hero }); this.now = null; this.light = beacon(AMBER, 0.6, 60); scene.add(this.light); }

  begin(job) { this.end(); const make = { tail: () => this.#tail(job), roofs: () => this.#roofs(), eggs: () => this.#eggs() }[job.rule]; if (!make) return; this.now = make(); $('meter').hidden = this.now.meter === undefined; }
  end() { const n = this.now; this.now = null; this.light.visible = false; $('meter').hidden = true; n?.end?.(); }
  update(dt) { this.now?.update?.(dt); }
  heard(what, k) { this.now?.heard?.(what, k); }
  draw() { const { now: n } = this; if (!n) return; $('count').textContent = n.note; if (n.big) $('left').textContent = n.big; $('left').classList.toggle('low', !!n.bad); const bar = $('meter').firstElementChild; bar.style.transform = `scaleX(${n.meter ?? 0})`; $('meter').classList.toggle('low', n.meter > 0.6); }

  #sees(from, to) { const d = new THREE.Vector3(to.x - from.x, to.y + 1.2 - from.y, to.z - from.z), far = d.length(); return far < 1 || !this.world.raycast(from, d.divideScalar(far), far - 0.6); }

  // ---------- following somebody ----------

  /** job.tail: { path: [[x, z], ...], looks: where along it he stops to look round, says: [where, what] he is overheard to say }, both from 0 to 1. He sees along the street, never up. */
  #tail({ tail: { path, looks, says } }) {
    const { people: P, world: w, hero: h, jobs: J, light } = this, legs = path.slice(1).map((b, i) => ({ a: path[i], b, d: Math.hypot(b[0] - path[i][0], b[1] - path[i][1]) })), all = legs.reduce((n, l) => n + l.d, 0);
    const p = P.list.find((q) => q.kind === 0), was = { cTop: p.cTop, cBottom: p.cBottom, cHair: p.cHair, size: p.size }, goal = { x: 0, y: 0, z: 0, pass: true, lift: 3.2, colour: AMBER }, looked = new Set(), told = new Set(); Object.assign(p, { led: true, cTop: new THREE.Color('#1d8d9c'), cBottom: new THREE.Color('#23262d'), cHair: new THREE.Color('#e6e6e2'), size: 1.05 });
    let gone = 0, look = 0, away = 0; const at = (d) => { for (const l of legs) { if (d <= l.d) return [l.a[0] + ((l.b[0] - l.a[0]) * d) / l.d, l.a[1] + ((l.b[1] - l.a[1]) * d) / l.d, Math.atan2(l.b[0] - l.a[0], l.b[1] - l.a[1])]; d -= l.d; } const l = legs.at(-1); return [...l.b, Math.atan2(l.b[0] - l.a[0], l.b[1] - l.a[1])]; };
    const set = () => { const [x, z] = at(gone); p.x = x; p.z = z; Object.assign(goal, { x, z, y: w.height(x, z) }); light.position.set(x, goal.y + 2.4, z); }; [, , p.heading] = at(0); p.v = 0; set(); light.visible = true;
    const n = { goal, meter: 0, note: '', big: '', end: () => { Object.assign(p, was, { led: false, v: 0, wait: 2 }); }, update: (dt) => {
      const u = gone / all, [, , way] = at(gone), next = looks.find((l) => u >= l && !looked.has(l)); if (next !== undefined) { looked.add(next); look = 4; }
      look = Math.max(0, look - dt); const round = look > 0 && look < 3.1; // a moment to notice that he has stopped
      if (!look) gone = Math.min(all, gone + PACE * dt); p.v += ((look ? 0 : PACE) - p.v) * Math.min(1, dt * 6); p.phase += (p.v * dt * 4.35) / p.size; const to = round ? way + Math.PI + Math.sin(look * 2.4) * 0.7 : way; p.heading += turn(p.heading, to) * Math.min(1, dt * 5); set();
      const flat = Math.hypot(h.pos.x - p.x, h.pos.z - p.z), low = h.pos.y - goal.y < 7, near = low && flat < (round ? 34 : 12) && this.#sees({ x: p.x, y: goal.y + 1.6, z: p.z }, h.pos);
      n.meter = Math.max(0, Math.min(1, n.meter + (near ? (flat < 12 ? 0.4 : 0.26) : -0.2) * dt)); away = flat > 110 ? away + dt : Math.max(0, away - dt * 2); n.big = `${Math.round(flat)} m`; n.bad = near || flat > 95;
      n.note = near ? 'He’ll see you. Get up high' : flat > 95 ? 'You’re losing him' : round ? 'He’s looking round' : look ? 'He’s stopped' : low && flat < 34 ? 'Drop back or get up high' : 'He hasn’t seen you';
      const line = says.find(([k]) => u >= k && !told.has(k)); if (line) { told.add(line[0]); if (flat < 80) { J.say(line[1], line[2]); J.said = 4.2; } }
      if (n.meter >= 1) J.finish(false, 'He saw you'); else if (away > 9) J.finish(false, 'You lost him'); else if (gone >= all) J.finish(true);
    } }; return n;
  }

  // ---------- staying off the street ----------

  #roofs() {
    const { world: w, hero: h, jobs: J } = this, n = { meter: 0, note: '', update: (dt) => {
      const up = h.pos.y - w.height(h.pos.x, h.pos.z), street = h.grounded && up < 4; n.meter = Math.max(0, Math.min(1, n.meter + (street ? 1 / 7 : up > 5 ? -1 / 4 : 0) * dt)); n.note = street ? 'Off the street, quick!' : n.meter > 0 ? 'They’re losing sight of you' : 'Keep off the street'; if (n.meter >= 1) J.finish(false, 'They boxed you in');
    } }; return n;
  }

  // ---------- carrying something that breaks ----------

  #eggs() {
    const { jobs: J } = this; let left = EGGS, hit = 0; const n = { note: '', get meter() { return undefined; }, get left() { return left; }, get stamps() { return left >= EGGS * 0.75 ? 3 : left >= EGGS * 0.4 ? 2 : 1; }, get result() { return `${left} of ${EGGS} eggs made it.`; },
      heard: (what, k) => { if (what === 'land') hit = k > 0.5 ? Math.ceil((k - 0.5) * 12) : 0; else if (what === 'roll') hit = Math.min(hit, 1); else if (what === 'botch') hit = Math.max(hit, 3); }, // a roll takes most of the knock out of a landing
      update: () => { if (hit) { left = Math.max(0, left - hit); J.say(left ? `${hit} broken` : 'Omelette', left ? 'Swing low before you let go, or land running to roll' : ''); hit = 0; if (!left) return J.finish(false, 'Omelette'); } n.note = `${left} of ${EGGS} eggs whole`; } }; return n;
  }
}
