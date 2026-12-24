// Things that happen while you roam: a parcel thief on the run, a tram with no brakes, a window cleaner on a failing cradle.
// One at a time, only between jobs, and always free to ignore.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { beacon, hoop, painted, clock } from './jobs.js';

const KEY = 'harbourlight.helped', RED = '#ff7a5c', MINT = '#8fe3c0', $ = (id) => document.getElementById(id), away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pick = (l) => l[Math.floor(Math.random() * l.length)];

/** The cradle window cleaners stand in, hung from the roof by two ropes. Its long side runs along x. */
function cradle() {
  const s = new Shape(); s.color('#8c9499').box(0, -0.08, 0, 3.4, 0.08, 0.8); s.color('#d9a21b');
  for (const z of [-0.38, 0.38]) for (const y of [0.5, 1]) s.box(0, y, z, 3.4, 0.05, 0.05); for (const x of [-1.68, -0.55, 0.55, 1.68]) for (const z of [-0.38, 0.38]) s.box(x, 0, z, 0.05, 1.05, 0.05);
  for (const x of [-1.68, 1.68]) for (const y of [0.5, 1]) s.box(x, y, 0, 0.05, 0.05, 0.8); s.color('#2f6fa8').box(-1.1, 0, 0.1, 0.3, 0.32, 0.3); s.color('#3a4046'); for (const x of [-1.6, 1.6]) s.box(x, 0, -0.38, 0.14, 1.3, 0.14); return s;
}

export class Surprises {
  /** ui: { chime(...notes), award(name, points), kerb(x, z) for a clear spot on a footpath }. */
  constructor(world, scene, hero, traffic, people, jobs, ui) {
    Object.assign(this, { world, hero, traffic, people, jobs, ui }); this.now = null; this.rest = 22; this.last = ''; this.counts = { thief: 0, tram: 0, rescue: 0 }; try { Object.assign(this.counts, JSON.parse(localStorage.getItem(KEY))); } catch { /* storage is off */ }
    const paint = lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'parcel'), mesh = (s) => { const m = new THREE.Mesh(s.geometry(), paint); m.castShadow = true; m.visible = false; scene.add(m); return m; };
    this.light = beacon(RED, 0.8, 50); this.door = beacon(MINT, 1.8, 60); this.pad = painted(hoop(MINT, 6), MINT, 3.6); this.loot = mesh(new Shape().color('#b98a5a').box(0, 0, 0, 0.42, 0.3, 0.32).color('#e9dfca').box(0, -0.002, 0, 0.08, 0.306, 0.326)); this.cradle = mesh(cradle()); this.ropes = [0, 1].map(() => mesh(new Shape().color('#23272a').box(0, 0, 0, 0.045, 1, 0.045)));
    this.bar = mesh(new Shape().color('#8c9499').box(0, 0, 0, 3.6, 0.12, 0.12)); this.jib = mesh(new Shape().color('#8c9499').box(-1.6, 0, -0.9, 0.12, 0.12, 2.4).box(1.6, 0, -0.9, 0.12, 0.12, 2.4)); scene.add(this.light, this.door, this.pad); jobs.extra = this;
  }
  /** What the pointer and the small map aim at. */
  get goal() { return this.now?.goal ?? null; }

  /** Start one, or do nothing if there is no good place for it nearby. */
  begin(kind) {
    const now = { thief: () => this.#thief(), tram: () => this.#tram(), rescue: () => this.#rescue() }[kind](); if (!now) return false;
    this.now = { kind, time: 0, stage: 0, ...now }; this.last = kind; this.jobs.say(now.title, now.hint); this.ui.chime('E5', 'B4', 'E5'); return true;
  }
  stop() { const n = this.now; if (!n) return; this.now = null; this.rest = 35 + Math.random() * 25; n.end?.(); for (const m of [this.light, this.door, this.pad, this.loot, this.cradle, this.bar, this.jib, ...this.ropes]) m.visible = false; $('job').hidden = true; }
  forget() { for (const k in this.counts) this.counts[k] = 0; this.rest = 22; this.last = ''; }
  #won(name, points) { const { kind } = this.now; this.counts[kind]++; try { localStorage.setItem(KEY, JSON.stringify(this.counts)); } catch { /* storage is off */ } this.stop(); this.ui.award(name, points); this.ui.chime('C5', 'E5', 'G5', 'C6'); }
  #lost(big, small) { this.stop(); this.jobs.say(big, small); this.ui.chime('E4', 'B3'); }

  update(dt) {
    const { jobs, hero } = this; if (jobs.stage !== 'idle' || jobs.story?.busy || hero.gear.locked) { this.stop(); this.rest = Math.max(this.rest, 15); return; }
    const n = this.now; if (!n) { if (!jobs.open && (this.rest -= dt) <= 0) { const kinds = ['thief', 'tram', 'rescue'].filter((k) => k !== this.last); if (!this.begin(pick(kinds)) && !this.begin(kinds[0]) && !this.begin(kinds[1])) this.rest = 8; } return; }
    n.time += dt; n.step(dt); if (this.now === n && away(hero.pos, n.goal) > 420) this.#lost('You left them to it', ''); // travelled away
  }

  /** Pieces of street within reach of a spot. */
  #near(p, r) { return this.people.segs.filter((s) => Math.hypot((s.ax + s.bx) / 2 - p.x, (s.az + s.bz) / 2 - p.z) < r + s.d / 2); }

  // ---------- a thief with somebody's parcel ----------

  #thief() {
    const { people: P, world: w, hero: h } = this, F = [Math.sin(h.heading), Math.cos(h.heading)], segs = this.#near(h.pos, 95); let at = null; if (!segs.length) return null;
    for (let i = 0; i < 80 && !at; i++) { const s = pick(segs), t = Math.random(), side = Math.random() < 0.5 ? 1 : -1, x = s.ax + (s.bx - s.ax) * t - s.uz * side * 5, z = s.az + (s.bz - s.az) * t + s.ux * side * 5, d = Math.hypot(x - h.pos.x, z - h.pos.z); if (d > 40 && d < 95 && (i > 50 || (x - h.pos.x) * F[0] + (z - h.pos.z) * F[1] > 0) && P.free(x, z)) at = { x, z, a: Math.atan2(s.ux, s.uz) }; }
    if (!at) return null; const p = P.list.filter((q) => q.kind === 0).reduce((a, q) => (Math.hypot(q.x - h.pos.x, q.z - h.pos.z) > Math.hypot(a.x - h.pos.x, a.z - h.pos.z) ? q : a)), was = { speed: p.speed, cTop: p.cTop, cBottom: p.cBottom, cHair: p.cHair };
    Object.assign(p, { x: at.x, z: at.z, heading: at.a, turn: at.a, speed: 6.6, v: 5, stuck: 0, wait: 0, flee: h.pos, cTop: new THREE.Color('#17181b'), cBottom: new THREE.Color('#23262d'), cHair: new THREE.Color('#b3261e') }); this.loot.visible = this.light.visible = true;
    const goal = { x: p.x, y: 0, z: p.z, pass: true, lift: 3.4, colour: RED };
    return { title: 'Parcel thief!', hint: 'Red beanie, running. Land next to them', name: 'Stolen parcel', limit: 80, goal, end: () => Object.assign(p, was, { flee: null }), step: () => {
      const n = this.now, y = w.height(p.x, p.z), s = Math.sin(p.heading), c = Math.cos(p.heading); goal.x = p.x; goal.z = p.z; goal.y = y; this.light.position.set(p.x, y + 2.2, p.z); this.loot.position.set(p.x + s * 0.34, y + 0.98 + Math.abs(Math.sin(p.phase)) * 0.05, p.z + c * 0.34); this.loot.rotation.y = p.heading;
      if (Math.hypot(h.pos.x - p.x, h.pos.z - p.z) < 2.3 && Math.abs(h.pos.y - y) < 3) { p.wait = 4; p.v = 0; this.#won('Parcel recovered', 300); } else if (n.time > n.limit) this.#lost('The thief got away', '');
    } };
  }

  // ---------- a tram that will not stop ----------

  #tram() {
    const { traffic: T, hero: h, world: w } = this; let best = null;
    for (const path of new Set(T.trams.map((t) => t.path))) { let d = 1e9, s = 0; for (let k = 90; k < path.length - 700; k += 6) { const [x, z] = path.point(k), q = Math.hypot(x - h.pos.x, z - h.pos.z); if (q < d) { d = q; s = k; } } if (d < 130 && (!best || d < best.d)) best = { path, s, d }; }
    if (!best) return null; const { path } = best, start = Math.max(75, best.s - 120), seen = (t) => { const [x, z] = path.point(t.s); return Math.hypot(x - h.pos.x, z - h.pos.z) < 230; };
    const mine = T.trams.filter((t) => t.path === path), t = mine.reduce((a, q) => (Math.abs(q.s - start) < Math.abs(a.s - start) ? q : a)); if (Math.abs(t.s - start) > 60 && mine.some(seen)) { if (!seen(t) || t.s > path.length - 700) return null; } else t.s = start;
    for (const o of mine) if (o !== t && o.s > t.s - 90 && o.s < t.s + 1000) { if (seen(o)) return null; o.s = (t.s + path.length * 0.55) % (path.length - 60); if (o.s > t.s - 90 && o.s < t.s + 900) o.s = Math.max(5, t.s - 200); } // clear the line ahead
    t.wait = 0; t.runaway = { v: 14 }; t.v = 12; this.light.visible = true; const goal = { x: 0, y: 0, z: 0, pass: true, lift: 3, colour: RED }; let hold = 0;
    return { title: 'Runaway tram!', hint: 'Get on the roof of the front car', name: 'Runaway tram', limit: 90, goal, end: () => { if (t.runaway) t.runaway.v = 0; }, step: (dt) => {
      const n = this.now, [x, z] = path.point(t.s - 3.4), y = w.height(x, z) + 3.4; goal.x = x; goal.z = z; goal.y = y; this.light.position.set(x, y, z);
      const on = h.grounded && T.riding?.tram === t && T.riding.k < 1; hold = on ? hold + dt : Math.max(0, hold - dt * 2); n.note = on ? `Pulling the brake, ${Math.min(99, Math.round((hold / 2.4) * 100))}%` : T.riding?.tram === t ? 'Run to the front car' : null;
      if (hold > 2.4) this.#won('Tram stopped', 400); else if (n.time > n.limit || t.s > path.length - 60 || !t.runaway) this.#lost('The buffers stopped it', 'Shaken passengers, no harm done');
    } };
  }

  // ---------- a window cleaner on a cradle that is coming down ----------

  #rescue() {
    const { people: P, world: w, hero: h } = this; let segs = this.#near(h.pos, 190), spot = null; if (!segs.length) return null;
    for (let i = 0; i < 160 && !spot; i++) {
      const s = pick(segs), t = Math.random(), x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t, d = Math.hypot(x - h.pos.x, z - h.pos.z), side = Math.random() < 0.5 ? 1 : -1; if (d < 60 || d > 190 || w.isSolid(x, z)) continue;
      const dir = { x: -s.uz * side, y: 0, z: s.ux * side }, y = w.height(x, z) + 20 + Math.random() * 12, hits = [-2.4, 0, 2.4].map((k) => w.raycast({ x: x + s.ux * k, y, z: z + s.uz * k }, dir, 30)); if (!hits.every(Boolean) || hits.some((q) => q.normal.y || q.normal.x * dir.x + q.normal.z * dir.z > -0.97 || Math.abs(q.distance - hits[1].distance) > 0.5) || hits[1].distance < 6) continue;
      const n = hits[1].normal, p = hits[1].point, inside = (up) => w.isSolid(p.x - n.x * 0.8, p.z - n.z * 0.8, y + up); let top = 0; while (top < 70 && inside(top)) top += 0.5; if (top < 5 || top >= 70 || [1, 5, top - 1].some((k) => w.isSolid(p.x + n.x * 1.1, p.z + n.z * 1.1, y + k))) continue;
      spot = { x: p.x + n.x * 1.15, y, z: p.z + n.z * 1.15, n, top }; }
    if (!spot) return null; let pad = null; segs = this.#near(spot, 130); for (let i = 0; i < 60 && !pad; i++) { const s = pick(segs), [x, z] = this.ui.kerb((s.ax + s.bx) / 2, (s.az + s.bz) / 2), d = Math.hypot(x - spot.x, z - spot.z); if (d > 45 && d < 130 && P.free(x, z)) pad = { x, z, y: w.height(x, z) }; } if (!pad) return null;
    const turn = Math.atan2(spot.n.x, spot.n.z), p = P.list.filter((q) => q.kind === 0).reduce((a, q) => (Math.hypot(q.x - h.pos.x, q.z - h.pos.z) > Math.hypot(a.x - h.pos.x, a.z - h.pos.z) ? q : a)), was = { cTop: p.cTop, cBottom: p.cBottom };
    const seat = { y: spot.y, q: new THREE.Quaternion() }, tilt = new THREE.Quaternion(), lift = new THREE.Vector3(); Object.assign(p, { x: spot.x, z: spot.z, v: 0, posed: seat, cTop: new THREE.Color('#e8642a'), cBottom: new THREE.Color('#2b3a55') });
    this.cradle.visible = this.bar.visible = this.jib.visible = this.light.visible = true; for (const r of this.ropes) r.visible = true; this.jib.position.set(spot.x, spot.y + spot.top + 0.3, spot.z); this.jib.rotation.y = this.bar.rotation.y = turn; this.bar.position.copy(this.jib.position); this.light.position.set(spot.x, spot.y + 2.4, spot.z);
    const goal = { x: spot.x, y: spot.y, z: spot.z, pass: true, lift: 3, colour: RED }, UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    return { title: 'Window cleaner in trouble!', hint: 'Swing past and grab them', name: 'Cradle rescue', limit: 75, goal, end: () => { Object.assign(p, was, { posed: null }); if (this.set) { p.x = this.set.x; p.z = this.set.z; p.wait = 5; } else p.x = 1e6; this.set = null; }, step: () => {
      const n = this.now, bad = Math.min(1, n.time / n.limit), lean = 0.16 + bad * 0.3 + Math.sin(n.time * 2.1) * 0.05; this.cradle.position.set(spot.x, spot.y, spot.z); this.cradle.quaternion.setFromAxisAngle(UP, turn).multiply(tilt.setFromAxisAngle(Z, n.stage ? 1.2 : lean));
      this.ropes.forEach((r, i) => { const k = i ? 1.6 : -1.6; lift.set(k, 1.2, -0.38).applyQuaternion(this.cradle.quaternion).add(this.cradle.position); r.position.copy(lift); r.scale.y = Math.max(0.5, spot.y + spot.top + 0.3 - lift.y); r.visible = !n.stage || !!i; });
      if (!n.stage) {
        seat.y = spot.y + 0.02; seat.q.copy(this.cradle.quaternion); p.x = spot.x; p.z = spot.z; if (Math.hypot(h.pos.x - spot.x, h.pos.y + 0.6 - spot.y, h.pos.z - spot.z) < 3.8) { n.stage = 1; seat.ride = true; n.time = 0; n.limit = 75; this.light.visible = false; Object.assign(goal, pad, { colour: MINT, lift: 3 }); this.jobs.say('Got them!', 'Set them down on the green pad'); this.ui.chime('C5', 'E5'); this.door.visible = this.pad.visible = true; this.door.position.set(pad.x, pad.y + 0.06, pad.z); this.pad.position.copy(this.door.position); }
      } else { // piggyback
        const r = h.root; lift.set(0, 0.1, -0.25).applyQuaternion(r.quaternion).add(r.position); p.x = lift.x; p.z = lift.z; seat.y = lift.y; seat.q.copy(r.quaternion);
        if (h.grounded && away(h.pos, pad) < 6 && Math.abs(h.pos.y - pad.y) < 1.5) { this.set = { x: pad.x + 0.8, z: pad.z }; this.#won('Safe on the ground', 500); return; }
      }
      if (n.time > n.limit) { if (n.stage) this.set = { x: pad.x, z: pad.z }; this.#lost(n.stage ? 'They climbed down on their own' : 'The fire crew got there first', 'Everyone is fine'); }
    } };
  }

  /** The clock and what to do, where a job would show them. */
  draw() { const n = this.now; if (!n) return; $('job').hidden = false; const left = Math.max(0, n.limit - n.time); $('left').textContent = clock(left); $('left').classList.toggle('low', left < 10); $('load').textContent = n.name; $('count').textContent = n.note ?? (n.stage ? 'To the green pad' : n.hint); }
}
