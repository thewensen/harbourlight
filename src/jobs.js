// Courier runs for Topside Parcels, an invented company: collect a parcel, pass the beacons in order, land at the door.
// A run is only data (see JOBS). This file runs the clock, the score and saved bests, and draws the beacons and the job sheet.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { CABLE, PAPER, mark } from './brand.js';
import { hint } from './icons.js';

// via: street corners to pass at any height. to: where to land; a fourth number is the roof height to look under.
// par: seconds for three stamps, two stamps, and the time limit. rule: something else to mind on the way, see missions.js.
export const JOBS = [
  { id: 'lamingtons', name: 'Warm lamingtons', who: 'Bev at the fabric counter', note: 'Straight down Pitt Street. Good for a first day.', from: [-70, -2], via: [[-82, 80], [-90, 155]], to: [-96, 300], par: [22, 32, 55] },
  { id: 'violin', name: 'The forgotten violin', who: 'Ines, on stage in five minutes', note: 'South on George Street to a low roof past Market Street.', from: [-185, -222], via: [[-203, -3], [-217, 136], [-214, 364]], to: [-193, 407, 30], par: [33, 46, 75] },
  { id: 'ferry', name: 'Lunch for the ferry crew', who: 'Deckhand Oz', note: 'Down the hill to a roof by Circular Quay.', from: [-66, -60], via: [[-56, -199], [-48, -281], [-29, -433], [-10, -590]], to: [16, -631, 30], par: [33, 46, 75] },
  { id: 'spectacles', name: 'Spare spectacles', who: 'Justice Penhallow', note: 'Castlereagh Street from Market Street to a roof past Hunter Street.', from: [18, 360], via: [[35, 175], [59, 13], [69, -141]], to: [111, -192, 30], par: [33, 46, 75] },
  { id: 'fern', name: 'One nervous fern', who: 'The rooftop gardeners', note: 'Night run along Elizabeth and Phillip streets.', time: 'night', from: [57, 642], via: [[83, 360], [102, 187], [135, -129], [197, -236], [237, -400]], to: [279, -439, 30], par: [60, 84, 130] },
  { id: 'cake', name: 'A three-tier wedding cake', who: 'Two very calm grooms', note: 'The long one: George Street, a hard right through Martin Place, then Castlereagh Street.', from: [-207, 600], via: [[-214, 364], [-217, 136], [-203, -3], [-70, -2], [50, 13]], to: [4, 72, 30], par: [66, 92, 145] },
  { id: 'eggs', name: 'Two dozen eggs', who: 'A pavlova emergency at Town Hall', note: 'From Chinatown, without breaking them. Land softly, or land running and roll.', rule: 'eggs', from: [-487, 1165], via: [[-425, 1121], [-325, 1140], [-291, 1000], [-235, 800]], to: [-304, 690], par: [95, 130, 200] },
];
const PASS = 15, PAD = 7, GRAB = 2.6, KEY = 'harbourlight.runs', AMBER = '#ffc266', MINT = '#8fe3c0';
export const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const $ = (id) => document.getElementById(id), make = (tag, cls, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const stamps = (n) => { const e = make('span', 'stamps'); e.setAttribute('aria-label', `${n} of 3 stamps`); for (let i = 0; i < 3; i++) e.append(make('i', i < n ? 'on' : '')); return e; };

/** A column of light that fades out towards the top. */
export function beacon(colour, radius, tall) {
  const g = new THREE.CylinderGeometry(radius, radius, tall, 20, 1, true).translate(0, tall / 2, 0), c = new THREE.Color(colour), p = g.attributes.position, a = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) a.set([c.r, c.g, c.b, p.getY(i) > 1 ? 0 : 0.62], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(a, 4));
  const m = new THREE.Mesh(g, lit(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'beacon'));
  m.visible = false; return m;
}
/** The game's mark, painted on the ground inside a landing pad. */
export function painted(ring, colour, size) {
  const g = mark(new Shape(), (u, v, lift) => [u * size, 0.01 + lift * 0.01, -v * size], [0, 1, 0], [colour, colour, '#ffe2ae']).geometry(), m = new THREE.Mesh(g, lit(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }), 'hoop')); ring.add(m); return ring;
}
export function hoop(colour, radius) {
  const m = new THREE.Mesh(new THREE.RingGeometry(radius - 0.45, radius, 40).rotateX(-Math.PI / 2), lit(new THREE.MeshBasicMaterial({ color: colour, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'hoop'));
  m.visible = false; return m;
}

export class Jobs {
  /** ui: { go(x, z, heading) to move the hero, time(name) to set the time of day and return the old one, pause(open) when something covers the game, page(name) to show a page of the menu or, with no name, close it, chime(...notes) to play a little tune, bank() to add up any moves still in the air, pay(name, points) to pay the player }. */
  constructor(world, scene, hero, ui) {
    this.world = world; this.hero = hero; this.ui = ui; this.job = null; this.stage = 'idle'; this.at = 0; this.time = 0; this.points = 0; this.end = null; this.wait = 0; this.armed = true; this.dusk = null; this.spin = 0;
    this.best = {}; try { this.best = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* storage is off: bests last until the page closes */ }
    const place = ([x, z, y = 0]) => ({ x, z, y: world.floorAt(x, z, y ? world.height(x, z) + y : world.height(x, z) + 0.3) });
    this.prepare = (j) => ({ ...j, from: place(j.from[2] ? j.from : this.kerb(...j.from)), stops: [...j.via.map((p) => ({ ...place(p), pass: true })), place(j.to)] }); this.jobs = JOBS.map(this.prepare);
    const box = (s) => new Shape().color('#b98a5a').box(0, 0, 0, 0.36 * s, 0.24 * s, 0.26 * s).color(CABLE).box(0, -0.002 * s, 0, 0.06 * s, 0.246 * s, 0.266 * s).color(PAPER).box(0.1 * s, 0.05 * s, 0, 0.11 * s, 0.13 * s, 0.264 * s).box(-0.1 * s, 0.2 * s, 0, 0.11 * s, 0.042 * s, 0.16 * s).geometry(), card = lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'parcel');
    this.parcels = this.jobs.map((j) => { const m = new THREE.Mesh(box(2.6), card), b = beacon(AMBER, 0.5, 16); m.castShadow = true; b.visible = true; b.position.y = -0.9; m.position.set(j.from.x, j.from.y + 0.9, j.from.z); m.add(b); scene.add(m); return m; });
    this.carried = new THREE.Mesh(box(1), card); this.carried.position.set(0, 0.2, -0.19); this.carried.castShadow = true; this.carried.frustumCulled = false; this.carried.visible = false; hero.bones.spine.add(this.carried);
    this.pass = beacon(AMBER, 1.8, 60); this.then = beacon(AMBER, 0.7, 60); this.door = beacon(MINT, 1.8, 60); this.ring = hoop(AMBER, 6); this.pad = painted(hoop(MINT, PAD), MINT, PAD * 0.6);
    scene.add(this.pass, this.then, this.door, this.ring, this.pad);
    $('board').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.gear) this.rewards.tap(b.dataset.gear); else if (b?.dataset.do === 'opening') this.story.opening.start(); else if (b?.dataset.chapter) this.story.begin(this.story.chapters[b.dataset.chapter]); else if (b?.dataset.job) this.begin(this.jobs.find((j) => j.id === b.dataset.job)); else if (b?.dataset.do === 'drop') { this.drop(); this.close(); } });
  }

  /** The nearest clear spot on a footpath, away from traffic. */
  kerb(x, z) {
    for (let r = 0; r < 24; r++) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, y = this.world.height(u, v); if (this.world.kind(u, v) === 'path' && !this.world.isSolid(u, v) && !this.world.pushOut({ x: u, y, z: v }, 1.6, 2)) return [u, v]; }
    return [x, z];
  }

  get open() { return !$('board').hidden || !!this.story?.open; }
  get goal() { return this.stage === 'fetch' ? this.job.from : this.stage === 'run' ? this.missions?.now?.goal ?? this.job.stops[this.at] : this.stage === 'idle' ? this.story?.opening?.goal ?? this.extra?.goal ?? null : null; } // extra: see surprises.js
  /** Everything still to visit, for the map. */
  get route() { return this.stage === 'fetch' ? [this.job.from, ...this.job.stops] : this.stage === 'run' ? (this.missions.now?.goal ? [] : this.job.stops.slice(this.at)) : []; }

  /** Take a job from the sheet: the hero is moved to just short of the parcel, facing the way to go. */
  begin(job) {
    this.drop(); this.job = job; this.stage = 'fetch'; this.armed = true; this.wait = 0; const a = job.from, b = job.stops[0], h = Math.atan2(b.x - a.x, b.z - a.z);
    const [x, z] = this.kerb(a.x - Math.sin(h) * 9, a.z - Math.cos(h) * 9); this.ui.go(x, z, Math.atan2(a.x - x, a.z - z)); this.close(); this.hero.gear.locked = !!job.unarmed; if (job.time === 'golden') this.dusk = this.ui.time('golden'); this.say(job.pick ?? 'Grab the parcel', job.rule === 'tail' ? 'He sets off when you do' : job.rival ? 'The race starts when you do' : 'The clock starts when you do');
  }
  collect(job) { this.job = job; this.stage = 'run'; this.at = 0; this.time = 0; this.points = 0; this.carried.visible = job.rule !== 'tail'; this.missions.begin(job); if (job.time === 'night') this.dusk = this.ui.time('night'); if (job.hint) this.say(...job.hint); else this.say(`For ${job.who}`, job.stops.at(-1).y > this.world.height(job.stops.at(-1).x, job.stops.at(-1).z) + 3 ? 'Land on the green pad on the roof' : 'Land on the green pad'); this.ui.chime('G4', 'C5'); }
  drop() { this.job = null; this.hero.gear.locked = false; this.story?.stop(); this.missions?.end(); this.stage = 'idle'; this.carried.visible = false; this.wait = 1; this.armed = false; if (this.dusk) this.ui.time(this.dusk); this.dusk = null; }

  update(dt) {
    const { pos, grounded } = this.hero, near = (p, r) => Math.hypot(pos.x - p.x, pos.z - p.z) < r;
    this.spin += dt; this.wait = Math.max(0, this.wait - dt);
    if (this.said > 0 && (this.said -= dt) <= 0) $('say').hidden = true;
    if (this.stage === 'over') { if (this.wait === 0) { if (this.end.job.story) { this.stage = 'idle'; this.story.ended(this.end); } else this.report(); } return; }
    if (!this.armed && !this.jobs.some((j) => near(j.from, 6))) this.armed = true; // step away before a parcel can be picked up again
    if (this.stage === 'idle' || this.stage === 'fetch') { if (this.wait === 0 && this.armed) for (const j of this.stage === 'fetch' ? [this.job] : this.jobs) if (near(j.from, GRAB) && Math.abs(pos.y - j.from.y) < 3) return this.collect(j); return; }
    this.time += dt; this.missions.update(dt); if (this.stage !== 'run') return; const g = this.goal, limit = this.job.par[2];
    if (this.job.rule === 'tail') return;
    if (g.pass ? near(g, PASS) : grounded && near(g, PAD) && Math.abs(pos.y - g.y) < 1.5) {
      if (g.pass) { this.points += grounded ? 100 : 150; this.at++; this.ui.chime('C5', 'E5'); if (this.job.id === 'notebooks' && this.at < 5) this.say(`Notebook ${this.at} of 4`, ''); else if (!this.job.story) this.say(grounded ? '+100' : '+150 in the air', ''); this.story?.passed(this.job, this.at); } else return this.finish(true);
    } else if (this.time >= limit) this.finish(false);
  }

  /** why: what to say if it went wrong, other than being late. */
  finish(done, why) {
    this.ui.bank(); const j = this.job, time = this.time, rule = this.missions.now, n = done ? Math.min(rule?.stamps ?? 3, time <= j.par[0] ? 3 : time <= j.par[1] ? 2 : 1) : 0, score = done ? this.points + 500 + Math.round((j.par[2] - time) * 10) : 0, old = this.best[j.id];
    this.end = { job: j, done, time, stamps: n, score, old, record: done && !(old?.time <= time), why, result: rule?.result, held: rule?.stamps === n && n < 3 };
    if (done && !j.story) { this.best[j.id] = { time: Math.min(time, old?.time ?? Infinity), score: Math.max(score, old?.score ?? 0), stamps: Math.max(n, old?.stamps ?? 0) }; try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch { /* storage is off */ } }
    if (done) this.ui.pay(j.story ? 'Chapter done' : 'Courier pay', j.story ? 500 : 200 + n * 100);
    this.drop(); this.stage = 'over'; this.wait = 1; if (done) this.ui.chime('C5', 'E5', 'G5', 'C6'); else this.ui.chime('E4', 'B3');
    this.say(done ? (j.rival ? 'You win' : j.story ? 'You made it' : 'Delivered') : why ?? (j.rival ? 'Juno got there first' : 'Too late'), '');
  }

  say(big, small) { $('say').hidden = false; $('say').replaceChildren(hint(make('b', '', ''), big), hint(make('span', '', ''), small)); this.said = 2.6; }

  /** The job sheet: every run with its best, or how the last one went. */
  sheet() {
    const list = $('board').querySelector('.jobs'), sum = Object.values(this.best).reduce((n, b) => n + b.score, 0), got = Object.values(this.best).reduce((n, b) => n + b.stamps, 0);
    $('board').querySelector('h2').textContent = 'Topside Parcels'; $('board').querySelector('p').textContent = sum ? `${got} of ${this.jobs.length * 3} stamps, ${sum.toLocaleString('en-AU')} points` : 'Pick a parcel. Beat the clock. Mind the awnings.';
    list.classList.remove('one'); list.replaceChildren(...this.jobs.map((j) => {
      const b = make('button', 'job'), best = this.best[j.id]; b.dataset.job = j.id;
      b.append(make('b', '', j.name), stamps(best?.stamps ?? 0), make('span', '', j.note), make('em', '', best ? `Best ${clock(best.time)}, ${best.score.toLocaleString('en-AU')} points` : `Time limit ${clock(j.par[2]).slice(0, -2)}`)); return b;
    }));
    if (this.story) { // the next chapter first, then any already played
      this.story.cast(); const { chapters, done, ever, finished } = this.story, over = done >= chapters.length, past = chapters.map((c, i) => [c, i]).filter(([c, i]) => ever.has(c.id) && i !== done), tile = (c, i, first) => { const b = make('button', first ? 'job tale' : 'job'); b.dataset.chapter = i; b.append(make('b', '', first ? `Story ${i + 1} of ${chapters.length}: ${c.name}` : c.name), make('span', '', c.note), make('em', '', first ? (!i ? 'Start here' : finished ? 'New: there’s more to the story' : 'Carry on') : 'Played')); return b; };
      if (!over) list.prepend(tile(chapters[done], done, true)); if (past.length) { const box = document.createElement('details'), inner = make('div', 'jobs'); box.append(make('summary', '', over ? 'Story finished. Play a chapter again' : 'Play a chapter again'), inner); const chase = make('button', 'job'); chase.dataset.do = 'opening'; chase.append(make('b', '', 'The chase'), make('span', '', 'The opening: sunset, George Street, and two drones behind you.'), make('em', '', 'Played')); inner.append(chase, ...past.map(([c, i]) => tile(c, i, false))); list.append(box); }
    }
    this.foot('jobs'); this.show();
  }
  report() {
    const { job, done, time, stamps: n, score, old, record, why, result, held } = this.end, list = $('board').querySelector('.jobs'), next = this.jobs[(this.jobs.indexOf(job) + 1) % this.jobs.length]; this.stage = 'idle';
    $('board').querySelector('h2').textContent = done ? (record && old ? 'Delivered, and a new best' : 'Delivered') : why ?? 'Too late'; $('board').querySelector('p').textContent = done ? `${job.name}, to ${job.who}.` : why ? 'Nothing left to deliver.' : `${job.name} had to be there in ${clock(job.par[2]).slice(0, -2)}.`;
    const sum = make('div', 'sum'); if (done) sum.append(make('strong', '', clock(time)), stamps(n), make('span', '', `${score.toLocaleString('en-AU')} points`), make('em', '', held ? result : n < 3 ? `${job.par[n === 2 ? 0 : 1]} seconds gets you ${n === 2 ? 'three' : 'two'} stamps.` : old && !record ? `Your best is ${clock(old.time)}.` : 'As quick as they come.'));
    if (done && result && !held) sum.append(make('em', '', result)); const again = make('button', 'main', done ? 'Run it again' : 'Try again'), on = make('button', 'job'); again.dataset.job = job.id; on.dataset.job = next.id; on.append(make('b', '', `Next: ${next.name}`), stamps(this.best[next.id]?.stamps ?? 0), make('span', '', next.note));
    list.classList.add('one'); list.replaceChildren(sum, again, on); this.foot('jobs'); this.show(); again.focus();
  }
  /** Which page of the menu this sheet is, and whether there is a job to drop. */
  foot(on) { this.tab = on; $('board').querySelector('.drop').hidden = on !== 'jobs' || (this.stage !== 'run' && this.stage !== 'fetch'); }
  show() { this.ui.page(this.tab); $('board').scrollTop = 0; }
  close() { if (!$('board').hidden) this.ui.page(null); }
  /** For starting over; see main.js. */
  forget() { this.drop(); this.best = {}; this.end = null; this.wait = 0; }

  /** Beacons in the city, and the clock and pointer on the screen. */
  draw(camera) {
    const { goal: g, stage } = this, run = stage === 'run', led = run && !!this.missions.now?.goal, next = run && !led ? this.job.stops[this.at + 1] : null, put = (m, p, on) => { m.visible = !!on; if (on) m.position.set(p.x, p.y + 0.06, p.z); };
    this.parcels.forEach((m, i) => { m.visible = (stage === 'idle' || this.jobs[i] === this.job) && !run; m.rotation.y = this.spin * 1.2; m.position.y = this.jobs[i].from.y + 0.95 + Math.sin(this.spin * 2.4) * 0.12; });
    put(this.pass, g, g && !led && ((run && g.pass) || (stage === 'fetch' && this.job.story))); put(this.then, next, next?.pass); put(this.door, run && !g.pass ? g : next, run && (!g.pass || (next && !next.pass))); put(this.pad, run ? this.job.stops.at(-1) : null, run && !led); put(this.ring, g, run && !led && g.pass);
    if (this.ring.visible) { const u = (this.spin * 0.45) % 1; this.ring.position.y += 3 + u * 26; this.ring.material.opacity = Math.sin(u * Math.PI) * 0.8; }
    $('job').hidden = !run; $('goal').hidden = !g; if (!g) return;
    if (run) { const left = Math.max(0, this.job.par[2] - this.time), text = clock(left); $('left').textContent = text; $('left').classList.toggle('low', left < 10); $('load').textContent = this.job.name; $('count').textContent = this.job.story ? `${this.at} of ${this.job.stops.length} stops` : `${this.at} of ${this.job.stops.length} stops, ${this.points} points`;
      if (this.job.mate) $('count').textContent = this.story.note;
      if (this.job.rival) { const lead = Math.round(this.story.lead); $('left').textContent = clock(this.time); $('left').classList.toggle('low', lead > 40); $('count').textContent = lead > 3 ? `Juno is ${lead} m ahead` : lead < -3 ? `You are ${-lead} m ahead` : 'Neck and neck'; } }
    if (run) this.missions.draw();
    const v = (this.v ??= new THREE.Vector3()).set(g.x, g.y + (g.lift ?? (g.pass ? 12 : 3)), g.z), far = Math.hypot(g.x - this.hero.pos.x, g.z - this.hero.pos.z), w = innerWidth, h = innerHeight;
    v.applyMatrix4(camera.matrixWorldInverse); const back = v.z > -0.1; v.applyMatrix4(camera.projectionMatrix);
    let x = back ? -v.x : v.x, y = back ? -v.y : v.y; const off = back || Math.abs(x) > 0.86 || Math.abs(y) > 0.7, k = off ? 1 / Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.5, 1e-3) : 1;
    x *= k; y *= k; $('goal').style.transform = `translate(${((x + 1) / 2) * w}px, ${((1 - y) / 2) * h}px)`; $('goal').classList.toggle('door', run && !g.pass); $('goal').style.color = g.colour ?? '';
    $('goal').firstElementChild.style.transform = `rotate(${off ? Math.atan2(x * w, y * h) : Math.PI}rad)`; $('goal').lastElementChild.textContent = `${Math.round(far)} m`;
  }
}
