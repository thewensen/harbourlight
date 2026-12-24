// The story: how Eddie Marlow, courier, came by his grandmother's stringers, and the races against Juno Vale. Everyone and every firm in it is invented.
// A chapter is a courier run (see jobs.js) with talk before and after. Races play back a recorded run of the same route, swung by the same physics.
import * as THREE from 'three';
import { Hero } from './hero.js';
import { Shape } from './shape.js';
import { lit } from './sky.js';

const KEY = 'harbourlight.story', INK = { Eddie: '#ffc266', Juno: '#6fd6e0', Nell: '#e9b7c4', Bev: '#b9d68a' };

export const CHAPTERS = [
  { id: 'locker', name: 'The locker', pick: 'Grab the envelope', note: 'Take Nell’s key to Central Station. On foot, for now.', unarmed: true, from: [-228, 1482], via: [[-224, 1518], [-253, 1566], [-288, 1614], [-271.5, 1644, 3], [-281, 1659, 3]], to: [-273.2, 1668, 3], par: [90, 130, 300],
    hint: ['Get to Central', 'Up the ramp, past the clock tower and through the arch'],
    before: [['', 'Eddie Marlow rides for Topside Parcels. He has one hoodie, half a bike and eleven dollars.'], ['Bev', 'Envelope for you, love. From your nan. She left it with us before she passed.'], ['Eddie', 'It’s a key. Locker 64, Central Station. She never said anything about a locker.'], ['Bev', 'Thirty years a rigger on the Harbour Bridge and she never said much about anything. Off you go.']],
    after: [['', 'Inside the locker: a scuffed canvas roll, and two leather cuffs that smell of oil.'], ['Nell', '“Eddie. I built these so I’d never have to wait for a ladder again. I call them stringers. The line sets in the air, stretches like toffee and holds a truck. Point your wrist at something that won’t move.”'], ['Nell', '“Don’t sell them. And don’t look down until you’re used to it. The rest of what I want to say is up high, in brass.”'], ['Eddie', 'It sticks to walls. My nan made a line that sticks to walls.']] },
  { id: 'line', name: 'First line', note: 'Up George Street on the end of a strand.', from: [-392, 1470], via: [[-382, 1400], [-354, 1300], [-337, 1200], [-317, 1100], [-263, 900], [-236, 800]], to: [-304, 690], par: [60, 90, 300],
    hint: ['Swing to Town Hall', 'Jump, then hold Swing. Let go on the way up'],
    before: [['Bev', 'Topside to Eddie. I’ve got a parcel for Town Hall and the trams are stuck.'], ['Eddie', 'I might have a quicker way. Give me a minute to work out which way they point.']],
    after: [['Bev', 'You’re there already? You only just left.'], ['Eddie', 'I took the high road.'], ['Juno', 'Nice cuffs. Pity they aren’t yours.'], ['Eddie', 'Who are you?'], ['Juno', 'Juno Vale. I ride for Meridian, and Meridian says it owns every pair. Mine included. Race you to the Quay. If I win, you hand them over. Until then, mind the drones.']] },
  { id: 'race', name: 'Juno', note: 'Race her from Chinatown to Circular Quay.', rival: 'race', from: [-487, 1165], via: [[-489, 1118], [-425, 1121], [-325, 1140], [-291, 1000], [-235, 800], [-214, 650], [-214, 364], [-203, -3], [-176, -300], [-135, -600]], to: [16, -631, 30], par: [120, 160, 600],
    hint: ['Beat Juno to the Quay', 'She goes when you pick up the parcel'],
    before: [['Juno', 'Dixon Street gate to the roof at the Quay. Same parcel, same route, no trams.'], ['Eddie', 'And if I win?'], ['Juno', 'Nobody’s ever asked me that.']],
    after: [['Juno', 'Nobody beats me on George Street.'], ['Eddie', 'You were ahead till Martin Place.'], ['Juno', 'Listen. Meridian’s lawyers say they designed them. Your nan kept notebooks, didn’t she? They’re sending people to The Rocks tonight to find them first.'], ['Eddie', 'Why tell me?'], ['Juno', 'Because I looked at the date on my patent plate. It’s newer than your scratches.']] },
  { id: 'notebooks', name: 'Nell’s notebooks', note: 'Four hiding places in The Rocks, before Meridian gets there.', time: 'night', hunt: 2, from: [-430, -900], via: [[-364, -1012], [-281, -1110], [-152, -1192], [-168, -1036]], to: [-140, -940], par: [60, 90, 150],
    hint: ['Find the notebooks', 'Pass each light, then down to Argyle Street'],
    before: [['Nell', '“If anyone comes asking, my notebooks are where I ate my lunch. You know the spots.”'], ['Eddie', 'Observatory Hill for the view. Then the church, Lower Fort Street, under the bridge, and the Cumberland Street stairs.'], ['Bev', 'Two white vans just pulled up on Lower Fort Street, and they’ve put drones up. Stay out of sight, Eddie.']],
    after: [['Eddie', 'All four. Drawings, dates, a coffee ring on every page.'], ['Nell', '“Built 1987. Tested off the south pylon. Do not tell your mother.”'], ['Juno', 'That’s years before Meridian existed. They’ve told every courier a lie, me too.'], ['Eddie', 'Then help me tell everyone.'], ['Juno', 'Tower. Sunset. If you get there first, I’ll bring the cameras. If I do, I’ll have to think about it.']] },
  { id: 'tower', name: 'The top of the tower', note: 'One last race, from the Quay to the Sydney Tower deck.', rival: 'tower', time: 'golden', from: [52, -652], via: [[-10, -590], [-29, -433], [-48, -281], [-56, -199], [-70, -2], [-82, 80], [-90, 155], [-93, 290]], to: [-21.5, 335, 288], par: [110, 150, 600],
    hint: ['Beat Juno to the tower deck', 'At the tower, pull yourself straight up'],
    before: [['', 'So that’s Eddie, six days after he opened a locker: two drones behind him, and Nell’s notebooks down the front of his hoodie.'], ['Juno', 'You’re late. And you brought company.'], ['Eddie', 'Lost them on George Street. Mostly.'], ['Juno', 'Then Meridian’s watching. Make it look good.'], ['Eddie', 'Straight up Pitt Street?'], ['Juno', 'And then straight up.']],
    after: [['Juno', 'You could have let me win. For the drama.'], ['Eddie', 'Nan would have haunted me.'], ['', 'Juno opens her jacket. Under the Meridian badge: a camera, a red light, and forty thousand people watching live.'], ['Juno', 'Page one, Eddie. Read them the date.'], ['Eddie', '“Built 1987, by Nell Marlow, rigger. For anyone who’d rather not wait for a ladder.”'], ['', 'Meridian drops its claim by breakfast. Nobody remembers to call off the drones. Topside hires a second swinger by lunch. She still says she let him win.'], ['', 'The city is yours. Courier runs are on the job sheet.']] },
];

const $ = (id) => document.getElementById(id);

/** Juno Vale: another courier with stringers of her own, playing back a recorded run. */
class Rival {
  constructor(world, scene, model) {
    const h = (this.hero = new Hero(world, scene, model)); model.traverse((o) => { if (o.isMesh && o.material.name === 'hoodie') o.material.color.setRGB(0.5, 2.1, 2.4); }); // her jacket, dyed over the same cloth
    const s = new Shape(); s.color('#e8eef0'); const N = 32, M = 18, P = (i, j) => { const a = (i / N) * 6.2832, b = (j / M) * 2.25; return [Math.sin(a) * Math.sin(b) * 0.128, Math.cos(b) * 0.142, Math.cos(a) * Math.sin(b) * 0.152]; };
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * 6.2832, front = Math.cos(a) > 0.35 && j > 8; s.color(front ? '#0f1a20' : Math.abs(i - 15.5) < 1.5 ? '#1d8d9c' : '#e8eef0'); const q = P(i + 0.5, j + 0.5); s.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), q.map((v) => v / 0.145)); }
    this.helmet = new THREE.Mesh(s.geometry(), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1, side: THREE.DoubleSide }), 'gear')); this.helmet.frustumCulled = false; this.helmet.castShadow = true; this.helmet.position.set(0, 0.085, 0.015); h.bones.head.add(this.helmet);
    this.show(false);
  }
  show(on) { this.on = on; const { root, gear, contact } = this.hero; root.visible = contact.visible = on; if (!on) gear.hide(); }
  load(run) { this.run = run; this.t = 0; this.line = -1; const [x, y, z, a] = run.at[0]; this.hero.place(x / 10, y / 10, z / 10, a / 100); this.hero.grounded = true; this.show(true); }
  get done() { return this.t >= this.run.at.length - 1; }

  /** go: 0 to wait, otherwise how fast to play. */
  update(dt, go) {
    if (!this.on) return; const h = this.hero, { at, lines } = this.run; this.t = Math.min(at.length - 1, this.t + (dt * go) / this.run.step);
    const i = Math.min(at.length - 2, Math.floor(this.t)), k = this.t - i, p = [at[Math.max(0, i - 1)], at[i], at[i + 1], at[Math.min(at.length - 1, i + 2)]], spline = (c) => { const [a, b, d, e] = p.map((v) => v[c] / 10); return b + 0.5 * k * (d - a + k * (2 * a - 5 * b + 4 * d - e + k * (3 * (b - d) + e - a))); };
    const old = h.pos.clone(), here = at[i], turn = at[i + 1][3] - here[3]; h.pos.set(spline(0), spline(1), spline(2)); h.heading = (here[3] + (((turn + 942) % 628) - 314) * k) / 100; if (dt > 0) h.vel.subVectors(h.pos, old).divideScalar(dt).clampLength(0, 45); if (!go) h.vel.set(0, 0, 0);
    h.grounded = !!here[4]; const n = here[5], gear = h.gear; if (n !== this.line) { this.line = n; gear.age = 0; if (n < 0) { gear.line = null; h.pose.tuck = 0.6; } else { const [x, y, z, nx, nz] = lines[n]; gear.line = { anchor: new THREE.Vector3(x / 10, y / 10, z / 10), normal: { x: nx / 100, y: 0, z: nz / 100 }, length: 20 }; gear.arm = (x / 10 - h.pos.x) * -Math.cos(h.heading) + (z / 10 - h.pos.z) * Math.sin(h.heading) > 0 ? 1 : 0; } } if (gear.line) { gear.age += dt; gear.line.length = gear.line.anchor.distanceTo(h.pos); }
    h.climb = !!here[6]; h.below = 9; h.landed += dt; h.pose.update(h, Math.max(dt, 1e-3), Math.hypot(h.vel.x, h.vel.z)); h.sync();
  }
}

export class Story {
  /** ui.rival() loads a second figure when a race first needs one. */
  constructor(jobs, world, scene, ui) {
    this.jobs = jobs; this.world = world; this.scene = scene; this.ui = ui; this.lines = []; this.done = 0; try { this.done = Math.min(CHAPTERS.length, Number(localStorage.getItem(KEY)) || 0); } catch { /* storage is off */ }
    this.chapters = CHAPTERS.map((c) => jobs.prepare({ ...c, story: true })); jobs.story = this; const next = () => this.next();
    $('talk').addEventListener('click', next); addEventListener('keydown', (e) => { if (this.open && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) next(); } }, true);
  }
  /** Is the opening playing? See opening.js. */
  get busy() { return !!this.opening?.on || !!this.opening?.dark; }
  get open() { return !$('talk').hidden; }
  get current() { return this.chapters[Math.min(this.done, this.chapters.length - 1)]; }

  /** end: what the button says on the last line. */
  talk(lines, then, end = 'Go') { this.end = end; this.lines = lines.slice(); this.then = then; $('talk').hidden = false; this.ui.pause(true); this.next(); $('talk').querySelector('button').focus(); }
  next() {
    const l = this.lines.shift(); if (!l) { $('talk').hidden = true; this.ui.pause(false); const then = this.then; this.then = null; then?.(); return; }
    const [who, text] = l, b = $('talk').querySelector('b'); b.textContent = who; b.hidden = !who; b.style.setProperty('--who', INK[who.split(',')[0]] ?? ''); $('talk').querySelector('p').textContent = text; $('talk').querySelector('p').classList.toggle('told', !who); $('talk').querySelector('button').textContent = this.lines.length ? 'Next' : this.end;
  }

  async begin(c) {
    this.jobs.drop(); this.jobs.close(); if (c.rival) { this.jobs.say('Finding Juno', ''); try { this.runs ??= await (await fetch(stamped('./data/races.json'))).json(); this.rival ??= new Rival(this.world, this.scene, await this.ui.rival()); } catch (e) { console.warn(e); this.jobs.say('Juno could not load', 'Check your connection and try again'); return; } }
    this.jobs.begin(c); this.bring(c.from); if (c.rival) this.rival.load(this.runs[c.rival]); this.talk(c.before);
  }
  /** Set the player down a few steps from where a chapter starts, facing it. */
  bring(p) {
    for (const r of [6, 5, 4, 7]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, x = p.x - Math.sin(a) * r, z = p.z - Math.cos(a) * r, clear = (k) => { const X = p.x + (x - p.x) * k, Z = p.z + (z - p.z) * k; return Math.abs(this.world.floorAt(X, Z, p.y + 1) - p.y) < 1 && !this.world.isSolid(X, Z, p.y + 1.2); }; if ([0.25, 0.5, 0.75, 1, 1.15].every(clear)) { this.ui.put(x, z, this.world.floorAt(x, z, p.y + 1), a); return; } }
    this.ui.put(p.x, p.z, p.y, 0);
  }
  /** Called when a chapter's run ends, well or badly. */
  ended({ job, done }) {
    this.rival?.show(false); this.jobs.hero.gear.locked = false; const i = this.chapters.indexOf(job);
    if (!done) { this.talk([job.rival ? ['Juno', 'Too slow. Go again? I’ve got all day.'] : ['Bev', 'Didn’t make it, love. Have another go.']], () => this.begin(job)); $('talk').querySelector('button').textContent = 'Try again'; return; }
    if (i === this.done) { this.done++; try { localStorage.setItem(KEY, this.done); } catch { /* storage is off */ } }
    this.talk(job.after, () => this.jobs.sheet());
  }
  stop() { this.rival?.show(false); }
  forget() { this.done = 0; }

  /** Metres still to go along the route from a place. */
  left(p, at) { const s = this.jobs.job.stops; let d = Math.hypot(p.x - s[at].x, p.z - s[at].z) + (at === s.length - 1 ? Math.max(0, s[at].y - p.y) : Math.max(0, s.at(-1).y - s.at(-2).y)); for (let i = at; i + 1 < s.length; i++) d += Math.hypot(s[i].x - s[i + 1].x, s[i].z - s[i + 1].z); return d; }
  /** How far ahead Juno is, in metres. */
  get lead() { const J = this.jobs, r = this.rival, a = r.run.at[Math.min(r.run.at.length - 1, Math.floor(r.t))]; return this.left(J.hero.pos, J.at) - this.left(r.hero.pos, a[7]); }

  update(dt) {
    const J = this.jobs, r = this.rival; if (!r?.on) return; if (!J.job?.rival) { r.show(false); return; }
    const racing = J.stage === 'run'; let go = 0; if (racing && J.time > 0.6) { const lead = this.lead; go = lead > 350 ? 0.32 : lead > 150 ? 0.45 : lead > 80 ? 0.58 : lead > 30 ? 0.72 : lead > -40 ? 0.86 : 0.98; } // she never gets out of sight, and never gives up
    r.update(dt, go); if (racing && r.done) J.finish(false);
  }
  draw(camera) { if (this.rival?.on) this.rival.hero.drawGear(camera); }
}
