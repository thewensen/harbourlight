// The story: how Eddie Marlow, courier, came by his grandmother's stringers, and the races against Juno Vale. Everyone and every firm in it is invented.
// A chapter is a courier run (see jobs.js) with talk before and after. Juno plays back a recorded run of the same route, swung by the same physics:
// as a rival (rival: which run) she races, as a partner (mate) she stays just ahead and draws the drones off.
// What Eddie says and does to her is kept, and decides which side she is on in the last chapter (sides).
import * as THREE from 'three';
import { Hero } from './hero.js';
import { Shape } from './shape.js';
import { lit } from './sky.js';

const KEY = 'harbourlight.story', SAGA = 'harbourlight.saga', FIRST = ['locker', 'line', 'race', 'notebooks', 'tower'], INK = { Eddie: '#ffc266', Juno: '#6fd6e0', Nell: '#e9b7c4', Bev: '#b9d68a' };

// How much each choice counts, for (1) or against (-1). They can never cancel out, except when nothing has been chosen.
const WEIGHT = { race: 1, back: 1.5, slip: 1 };

const LATE = ['', 'So that’s Eddie, six days after he opened a locker: two drones behind him, and Nell’s notebooks and the form down the front of his hoodie.'], FREE = ['', 'The city is yours. Courier runs are on the job sheet.'];

// A line of talk is [who, text]. A third part makes it a question: { ask: which choice, options: [[label, 1 or -1, lines that follow]] }.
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
    after: [['Juno', 'Nobody beats me on George Street.'], ['Eddie', 'You were ahead till Martin Place.'],
      ['Juno', 'Meridian docks a week’s pay for a loss. House rule. What do I put on the sheet?', { ask: 'race', options: [['Call it a dead heat', 1, [['Eddie', 'Dead heat. My shoelace was undone.'], ['Juno', 'You’re wearing slip-ons.'], ['', 'She writes it down anyway.']]], ['A win’s a win', -1, [['Eddie', 'I won. Put that.'], ['Juno', 'Right. Noodles till Friday, then.']]]] }],
      ['Juno', 'Listen. Meridian’s lawyers say they designed them. Your nan kept notebooks, didn’t she? They’re sending people to The Rocks tonight to find them first.'], ['Eddie', 'Why tell me?'], ['Juno', 'Because I looked at the date on my patent plate. It’s newer than your scratches.']] },
  { id: 'notebooks', name: 'Nell’s notebooks', note: 'Four hiding places in The Rocks, before Meridian gets there.', time: 'night', hunt: 2, from: [-430, -900], via: [[-364, -1012], [-281, -1110], [-152, -1192], [-168, -1036]], to: [-140, -940], par: [60, 90, 150],
    hint: ['Find the notebooks', 'Pass each light, then down to Argyle Street'],
    before: [['Nell', '“If anyone comes asking, my notebooks are where I ate my lunch. You know the spots.”'], ['Eddie', 'Observatory Hill for the view. Then the church, Lower Fort Street, under the bridge, and the Cumberland Street stairs.'], ['Bev', 'Two white vans just pulled up on Lower Fort Street, and they’ve put drones up. Stay out of sight, Eddie.']],
    after: [['Eddie', 'All four. Drawings, dates, a coffee ring on every page.'], ['Nell', '“Built 1987. Tested off the south pylon. Do not tell your mother.”'], ['Juno', 'That’s years before Meridian existed. They’ve told every courier a lie, me too.'], ['Eddie', 'Then help me tell everyone.'], ['Juno', 'Their lawyers will say you drew it last week. But there’s a box in Meridian’s files with MARLOW on the side. I know it exists. I don’t know where he keeps it.'], ['Eddie', 'Who’s he?'], ['Juno', 'Harker. He runs Meridian. Give me a day.']] },
  { id: 'tail', name: 'The man with the compass', note: 'Follow Meridian’s boss to wherever he keeps the old files.', pick: 'Get to the edge', rule: 'tail', from: [-19, -7, 16], via: [], to: [-209, 268], par: [600, 600, 600],
    hint: ['Follow Harker', 'White hair, teal coat. He looks round, but never up'], fail: { 'He saw you': [['Juno', 'He saw you, so he went home instead. Same time tomorrow? And try the rooftops. He never looks up.']], 'You lost him': [['Juno', 'You lost him? He’s sixty-four, Eddie. Go again.']] },
    tail: { path: [[-62, -2], [-79, 0], [-106, 0], [-108, 2], [-188, 3], [-197, 12], [-201, 56], [-206, 100], [-207, 127], [-207, 143], [-208, 156], [-208, 246], [-209, 256], [-209, 268]], looks: [0.2, 0.47, 0.76], says: [[0.09, '“No, all of it.”', 'Harker, on the phone'], [0.34, '“Shredded. By Friday.”', 'Harker, on the phone'], [0.6, '“I don’t care what’s in it.”', 'Harker, on the phone'], [0.88, 'He takes out a brass compass', 'and looks at it for a long time']] },
    before: [['Juno', 'Harker, eleven o’clock, Martin Place. Every evening he walks to wherever he keeps the old files. On his own, never takes a car.'], ['Eddie', 'So I walk behind him.'], ['Juno', 'Not close behind. He looks round. Stay well back, or stay up high.'], ['Eddie', 'And if he looks up?'], ['Juno', 'He never does. I asked him why, once. He changed the subject.']],
    after: [['', 'Harker rolls up a steel door off George Street. He’s in there ten minutes, and comes out with dust on his knees.'], ['Eddie', 'There’s a loading dock. Shelves to the ceiling. He just stood there with that compass.'], ['Juno', 'A dock with a steel door? I’ve carried boxes in there. My first week.'], ['Eddie', 'He wants it all shredded by Friday.'], ['Juno', 'Then he’ll need a courier.']] },
  { id: 'box', name: 'Two pairs of hands', note: 'A job with Juno, up Castlereagh Street with something of Nell’s.', pick: 'Grab the envelope', mate: 'box', hunt: 2, from: [18, 360], via: [[35, 175], [59, 13], [69, -141], [135, -129], [197, -236], [237, -400]], to: [279, -439, 30], par: [90, 130, 300],
    hint: ['Stay with Juno', 'She’ll draw the drones off you'],
    before: [['Juno', 'The old files go to the shredder tonight. Guess who’s couriering them.'], ['Eddie', 'You’re just going to give it to me?'], ['Juno', 'I’m going to put an envelope down on Castlereagh Street and look at a pigeon. What happens then is between you and the pigeon.'], ['Eddie', 'And the drones?'], ['Juno', 'They follow the cuffs, not the badge. I’ll keep them busy. You keep up.']],
    turn: { at: 2, spot: [48, 100],
      lines: [['Juno', 'Eddie! They’ve jammed my cuffs. Both of them. I’m down on the footpath behind you, and there’s a white van coming round the corner.'], ['Juno', 'You’ve got the envelope. You could just go.', { ask: 'back', options: [['Go back for her', 1, [['Eddie', 'Hold on. Turning round.']]], ['Carry on with the envelope', -1, [['Eddie', 'I can’t lose this, Juno. I’m sorry.'], ['Juno', 'No. Sure. Go.']]]] }]],
      met: [['Juno', 'You came back.'], ['Eddie', 'You’d have done the same.'], ['Juno', 'I wouldn’t, actually. I’m having a think about that. Come on, they’re working again.']] },
    after: (s) => [...(s.juno.back === -1 ? [['', 'Juno comes up the fire stairs twenty minutes later, on foot. She has a parking ticket stuck to her jacket.'], ['Juno', 'They let me go. I said I’d dropped it. So that’s my name in the book.']] : [['Juno', 'Meridian pays me for the hour, you know. This is the best hour I’ve had there.']]),
      ['Eddie', 'It’s a form. “Application for a patent, 1988.” In the box for the inventor it says Nell Marlow.'], ['Juno', 'Filled in, signed, and never posted. Who keeps a thing like that?'],
      ['Eddie', 'There’s a slip pinned to it. “Do not return to sender. Received for storage: J. Vale.”'],
      ['Juno', 'That’s me. I signed for that box in my first week. I never looked inside. If people see it, they’ll think I knew.', { ask: 'slip', options: [['Take the slip off', 1, [['Eddie', 'It’s Nan’s form that matters. You can have the slip.'], ['', 'Juno folds it very small and puts it in her shoe.']]], ['Leave it pinned on', -1, [['Eddie', 'It has to be all of it, Juno. Or they’ll say we picked.'], ['Juno', 'That’s fair. I hate it, but that’s fair.']]]] }],
      ['Juno', 'Tower. Sunset. I’ll be there.'], ['Eddie', 'On whose side?'], ['Juno', 'Ask me at sunset.']] },
  { id: 'roofs', name: 'Off the street', note: 'Meridian is waiting on every corner. Cross the city without touching the ground.', pick: 'Get your bearings', rule: 'roofs', hunt: 1, from: [4, 72, 30], via: [[-90, 155], [-93, 290], [-214, 364], [-207, 600]], to: [-186, 684, 30], par: [90, 130, 300],
    hint: ['Stay off the street', 'Swing, climb and cross the roofs to Town Hall'], fail: { 'They boxed you in': [['Bev', 'White vans at both ends of the street, love. Back up you go. Don’t stand about on the ground.']] },
    before: [['Bev', 'Eddie, there are men in white vans at the counter asking after you. I’ve sold them a lamington each. That buys you ten minutes.'], ['Eddie', 'I’m on a roof on Castlereagh Street.'], ['Bev', 'Stop there, then. They’ve got somebody on every corner. Touch the footpath and they’ll be on you in seconds.'], ['Eddie', 'So how do I get to Town Hall?'], ['Bev', 'You’re Nell’s grandson. Work it out.']],
    after: [['Bev', 'Town Hall? Good. There’s a queue. Nobody looks for anyone in a queue.'], ['Eddie', 'Did Juno ring?'], ['Bev', 'She said “sunset” and hung up. I couldn’t tell you what sort of “sunset” it was.'], ['', 'Behind the clock tower, two red lights blink on.']] },
  { id: 'tower', name: 'The top of the tower', time: 'golden', from: [52, -652], via: [[-10, -590], [-29, -433], [-48, -281], [-56, -199], [-70, -2], [-82, 80], [-90, 155], [-93, 290]], to: [-21.5, 335, 288],
    sides: {
      eddie: { note: 'From the Quay to the Sydney Tower deck, with Juno on your side.', rival: null, mate: 'tower', hunt: 2, par: [110, 150, 330], hint: ['Get to the tower deck', 'At the tower, pull yourself straight up'],
        before: [LATE, ['Juno', 'You’re late. And you brought company.'], ['Eddie', 'Lost them on George Street. Mostly.'], ['Juno', 'Harker rang. Head courier, my own van, if you never get to the top of that tower.'], ['Eddie', 'And?'], ['Juno', 'I told him I get carsick. You take the tower. I’ll take the drones.']],
        after: (s) => [['Juno', s.juno.back === 1 ? 'You came back for me. I owed you a tower.' : 'I still think you should have come back for me. But I’ve read the date on that form.'], ['', 'Juno opens her jacket. Under the Meridian badge: a camera, a red light, and forty thousand people watching live.'], ['Juno', 'Page one, Eddie. Read them the date.'], ['Eddie', '“Built 1987, by Nell Marlow, rigger. For anyone who’d rather not wait for a ladder.”'], ['', 'Juno unpicks the badge and drops it in the bin by the telescope.'], ['', 'Meridian drops its claim by breakfast. Nobody remembers to call off the drones. Topside hires a second swinger by lunch. She says she could have beaten him up there.'], FREE] },
      meridian: { note: 'One last race to the Sydney Tower deck. Juno is riding for Meridian.', rival: 'tower', mate: null, hunt: 0, par: [110, 150, 600], hint: ['Beat Juno to the tower deck', 'At the tower, pull yourself straight up'],
        before: (s) => [LATE, ['Juno', 'You’re late. And you brought company.'], ['Eddie', 'Lost them on George Street. Mostly.'], ['Juno', 'Harker’s made me head courier. All I have to do is get up there first and lock the door.'], ['Eddie', 'And you said yes?'], ['Juno', s.juno.back === -1 ? 'You left me on Castlereagh Street, Eddie. He sent a van.' : s.juno.slip === -1 ? 'It’s my name on that slip. He says he can make it go away.' : 'He’s the one who pays me. Nobody’s given me a better reason yet.'], ['Eddie', 'Straight up Pitt Street?'], ['Juno', 'And then straight up.']],
        after: [['Juno', 'You’re actually faster. I hate that.'], ['', 'There are no cameras. There are nineteen tourists, a school group and a man with an ice cream. Eddie climbs on a bench.'], ['Eddie', '“Built 1987, by Nell Marlow, rigger. For anyone who’d rather not wait for a ladder.”'], ['', 'The school group films it. Juno looks at the patent plate on her cuff for a long time, then takes the lift down on her own.'], ['', 'Meridian’s lawyers fight it for a month before they drop the claim. Nobody remembers to call off the drones. At Topside, Bev clears a second coat hook and won’t say who it’s for.'], ['', 'It might have gone another way. What you say to Juno in the earlier chapters counts, and you can play them again.'], FREE] },
    } },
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
  load(run) { this.run = run; this.t = 0; this.waits = false; this.late = null; this.line = -1; const [x, y, z, a] = run.at[0]; this.hero.place(x / 10, y / 10, z / 10, a / 100); this.hero.grounded = true; this.show(true); }
  get done() { return this.t >= this.run.at.length - 1; }

  /** Leave the run and wait on the ground at a place, facing a way. */
  stand(p, heading) { this.waits = true; const h = this.hero; h.place(p.x, p.y, p.z, heading); h.grounded = true; h.gear.line = null; this.line = -1; }
  /** Back into the run where it passes closest to where she stands, in the part that leads to a stop. She catches up with it over a second. */
  resume(stop) { this.waits = false; const { at } = this.run, { pos } = this.hero; let best = 1e9; at.forEach((a, i) => { const d = Math.hypot(a[0] / 10 - pos.x, a[2] / 10 - pos.z); if (a[7] <= stop && d < best) { best = d; this.t = i; } }); const a = at[this.t]; this.late = new THREE.Vector3(pos.x - a[0] / 10, pos.y - a[1] / 10, pos.z - a[2] / 10); }

  /** go: 0 to wait, otherwise how fast to play. */
  update(dt, go) {
    if (!this.on) return; const h = this.hero; if (this.waits) { h.vel.set(0, 0, 0); h.grounded = true; h.pose.update(h, Math.max(dt, 1e-3), 0); h.sync(); return; }
    const { at, lines } = this.run; this.t = Math.min(at.length - 1, this.t + (dt * go) / this.run.step);
    const i = Math.min(at.length - 2, Math.floor(this.t)), k = this.t - i, p = [at[Math.max(0, i - 1)], at[i], at[i + 1], at[Math.min(at.length - 1, i + 2)]], spline = (c) => { const [a, b, d, e] = p.map((v) => v[c] / 10); return b + 0.5 * k * (d - a + k * (2 * a - 5 * b + 4 * d - e + k * (3 * (b - d) + e - a))); };
    const old = h.pos.clone(), here = at[i], turn = at[i + 1][3] - here[3]; h.pos.set(spline(0), spline(1), spline(2)); if (this.late) { h.pos.add(this.late); this.late.multiplyScalar(Math.exp(-3.5 * dt)); if (this.late.lengthSq() < 0.01) this.late = null; } h.heading = (here[3] + (((turn + 942) % 628) - 314) * k) / 100; if (dt > 0) h.vel.subVectors(h.pos, old).divideScalar(dt).clampLength(0, 45); if (!go) h.vel.set(0, 0, 0);
    h.grounded = !!here[4]; const n = here[5], gear = h.gear; if (n !== this.line) { this.line = n; gear.age = 0; if (n < 0) { gear.line = null; h.pose.tuck = 0.6; } else { const [x, y, z, nx, nz] = lines[n]; gear.line = { anchor: new THREE.Vector3(x / 10, y / 10, z / 10), normal: { x: nx / 100, y: 0, z: nz / 100 }, length: 20 }; gear.arm = (x / 10 - h.pos.x) * -Math.cos(h.heading) + (z / 10 - h.pos.z) * Math.sin(h.heading) > 0 ? 1 : 0; } } if (gear.line) { gear.age += dt; gear.line.length = gear.line.anchor.distanceTo(h.pos); }
    h.climb = !!here[6]; h.below = 9; h.landed += dt; h.pose.update(h, Math.max(dt, 1e-3), Math.hypot(h.vel.x, h.vel.z)); h.sync();
  }
}

export class Story {
  /** ui.rival() loads a second figure when a race first needs one. */
  constructor(jobs, world, scene, ui) {
    this.jobs = jobs; this.world = world; this.scene = scene; this.ui = ui; this.lines = []; this.still = false; this.#load();
    this.chapters = CHAPTERS.map((c) => { const j = jobs.prepare({ ...c, story: true }); if (c.turn) { const [x, z] = jobs.kerb(...c.turn.spot); j.turn = { ...c.turn, spot: { x, z, y: world.height(x, z), pass: true } }; } j.route = j.stops; return j; }); jobs.story = this; const next = () => { if (!this.asked) this.next(); };
    $('talk').addEventListener('click', (e) => { const b = e.target.closest('.picks button'); if (b) this.pick([...b.parentElement.children].indexOf(b)); else next(); });
    addEventListener('keydown', (e) => {
      if (!this.open) return; const all = [...$('talk').querySelectorAll('.picks button')], on = all.indexOf(document.activeElement), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (!this.asked) { if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') { stop(); if (!e.repeat) next(); } return; }
      const way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code]; if (way) { stop(); all[on < 0 ? 0 : (on + way + all.length) % all.length].focus(); } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') { stop(); if (!e.repeat && on >= 0 && e.code !== 'Escape') this.pick(on); }
    }, true);
  }

  // Saved: the chapters played (played: up to where the story is now; ever: at any time) and the choices made. KEY alone, a count of the five chapters there were at first, is how older versions kept it, and is still written.
  #load() {
    let old = 0, saga = null; try { old = Math.min(FIRST.length, Number(localStorage.getItem(KEY)) || 0); saga = JSON.parse(localStorage.getItem(SAGA)); } catch { /* storage is off */ }
    this.played = new Set(saga?.played); this.ever = new Set(saga?.ever); this.juno = { ...saga?.juno }; for (const id of FIRST.slice(0, old)) if (!this.ever.has(id)) { this.ever.add(id); this.played.add(id); } this.#tidy();
  }
  /** The last chapter comes last: if one before it is new, it is still to come, and may end another way. */
  #tidy() { if (CHAPTERS.slice(0, -1).some((c) => !this.played.has(c.id))) this.played.delete(CHAPTERS.at(-1).id); }
  save() { let n = 0; while (n < FIRST.length && this.ever.has(FIRST[n])) n++; try { localStorage.setItem(KEY, n); localStorage.setItem(SAGA, JSON.stringify({ played: [...this.played], ever: [...this.ever], juno: this.juno })); } catch { /* storage is off */ } }
  /** Which chapter is next, or how many there are when all are done. */
  get done() { const i = CHAPTERS.findIndex((c) => !this.played.has(c.id)); return i < 0 ? CHAPTERS.length : i; }
  set done(n) { this.played = new Set(CHAPTERS.slice(0, n).map((c) => c.id)); this.ever = new Set(this.played); }
  /** Has the end of the story been seen, even if chapters were added since? */
  get finished() { return this.ever.has(CHAPTERS.at(-1).id); }
  /** Whose side Juno is on. */
  get side() { return Object.entries(WEIGHT).reduce((n, [k, w]) => n + w * (this.juno[k] ?? 0), 0) > 0 ? 'eddie' : 'meridian'; }
  /** Set each chapter up for the side she is on. */
  cast() { for (const c of this.chapters) if (c.sides) Object.assign(c, c.sides[this.side]); }

  /** Is the opening playing? See opening.js. */
  get busy() { return !!this.opening?.on || !!this.opening?.dark; }
  get open() { return !$('talk').hidden; }
  get current() { return this.chapters[Math.min(this.done, this.chapters.length - 1)]; }

  /** end: what the button says on the last line. */
  talk(lines, then, end = 'Go') { this.end = end; this.lines = (typeof lines === 'function' ? lines(this) : lines).slice(); this.then = then; $('talk').hidden = false; this.ui.pause(true); this.next(); if (!this.asked) $('talk').querySelector('button').focus(); }
  next() {
    const l = this.lines.shift(); if (!l) { $('talk').hidden = true; this.ui.pause(false); const then = this.then; this.then = null; then?.(); return; }
    const [who, text, ask] = l, b = $('talk').querySelector('b'); b.textContent = who; b.hidden = !who; b.style.setProperty('--who', INK[who.split(',')[0]] ?? ''); $('talk').querySelector('p').textContent = text; $('talk').querySelector('p').classList.toggle('told', !who); $('talk').querySelector('button').textContent = this.lines.length ? 'Next' : this.end;
    this.asked = ask ?? null; this.since = performance.now(); $('talk').querySelector('button').hidden = !!ask; const picks = $('talk').querySelector('.picks'); picks.hidden = !ask; picks.replaceChildren(...(ask?.options ?? []).map(([label]) => { const o = document.createElement('button'); o.textContent = label; return o; }));
  }
  /** Answer a question. A tap that was meant for the line before does not count. */
  pick(i) {
    if (!this.asked || performance.now() - this.since < 400) return; const { ask, options } = this.asked, [, value, lines] = options[i]; this.juno[ask] = value; this.save(); this.lines.unshift(...lines); this.asked = null; this.next(); if (this.open && !this.asked) $('talk').querySelector('button').focus();
  }

  async begin(c) {
    this.jobs.drop(); this.jobs.close(); this.cast(); this.turned = this.alone = false; const run = c.rival ?? c.mate; if (run) { this.jobs.say('Finding Juno', ''); try { this.runs ??= await (await fetch(stamped('./data/races.json'))).json(); this.rival ??= new Rival(this.world, this.scene, await this.ui.rival()); } catch (e) { console.warn(e); this.jobs.say('Juno could not load', 'Check your connection and try again'); return; } }
    this.jobs.begin(c); this.bring(c.from); if (run) this.rival.load(this.runs[run]); this.talk(c.before);
  }
  /** Set the player down a few steps from where a chapter starts, facing it. */
  bring(p) {
    for (const r of [6, 5, 4, 7]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, x = p.x - Math.sin(a) * r, z = p.z - Math.cos(a) * r, clear = (k) => { const X = p.x + (x - p.x) * k, Z = p.z + (z - p.z) * k; return Math.abs(this.world.floorAt(X, Z, p.y + 1) - p.y) < 1 && !this.world.isSolid(X, Z, p.y + 1.2); }; if ([0.25, 0.5, 0.75, 1, 1.15].every(clear)) { this.ui.put(x, z, this.world.floorAt(x, z, p.y + 1), a); return; } }
    this.ui.put(p.x, p.z, p.y, 0);
  }
  /** Called when a chapter's run ends, well or badly. */
  ended({ job, done, why }) {
    this.rival?.show(false); this.jobs.hero.gear.locked = false; const fresh = !this.played.has(job.id);
    if (!done) { this.talk(job.fail?.[why] ?? [job.rival ? ['Juno', 'Too slow. Go again? I’ve got all day.'] : ['Bev', 'Didn’t make it, love. Have another go.']], () => this.begin(job)); $('talk').querySelector('button').textContent = 'Try again'; return; }
    if (fresh) { this.played.add(job.id); this.ever.add(job.id); this.#tidy(); this.save(); }
    this.talk(job.after, () => this.jobs.sheet());
  }
  stop() { this.rival?.show(false); this.still = this.back = false; for (const c of this.chapters) c.stops = c.route; }
  forget() { this.done = 0; this.juno = {}; }

  /** Told when a stop has been passed. Halfway through a job with Juno something goes wrong, and time stands still while Eddie decides. */
  passed(job, at) {
    const { jobs: J, rival: r } = this, { turn } = job; if (!turn) return; const go = () => { this.still = false; this.jobs.hero.vel.y = Math.max(this.jobs.hero.vel.y, 5); }; // a little lift, so nobody drops out of the air while they find the buttons again
    if (this.back) { this.back = false; job.stops = job.route; J.at = turn.at; this.still = true; this.talk(turn.met, () => { r.resume(turn.at); go(); J.say(...job.hint); }); return; }
    if (this.turned || at !== turn.at) return; this.turned = this.still = true; J.drones.stop(); const { spot } = turn, to = job.route[at]; r.stand(spot, Math.atan2(to.x - spot.x, to.z - spot.z));
    this.talk(turn.lines, () => { if (this.juno.back === 1) { this.back = true; job.stops = job.route.toSpliced(at, 0, spot); J.say('Go back for Juno', 'She’s on the footpath behind you'); } else { this.alone = true; r.show(false); J.say('On your own', 'Get the envelope to the roof'); } go(); });
  }
  /** What the corner of the screen says on a job with Juno. */
  get note() { return this.back ? 'Go back for Juno' : this.alone ? 'On your own' : 'Juno is with you'; }

  /** Metres still to go along the route from a place. */
  left(p, at) { const s = this.jobs.job.stops; let d = Math.hypot(p.x - s[at].x, p.z - s[at].z) + (at === s.length - 1 ? Math.max(0, s[at].y - p.y) : Math.max(0, s.at(-1).y - s.at(-2).y)); for (let i = at; i + 1 < s.length; i++) d += Math.hypot(s[i].x - s[i + 1].x, s[i].z - s[i + 1].z); return d; }
  /** How far ahead Juno is, in metres. */
  get lead() { const J = this.jobs, r = this.rival, a = r.run.at[Math.min(r.run.at.length - 1, Math.floor(r.t))]; return this.left(J.hero.pos, J.at) - this.left(r.hero.pos, a[7]); }

  update(dt) {
    const J = this.jobs, r = this.rival; if (!r?.on) return; const { job } = J; if (!job?.rival && !job?.mate) { r.show(false); return; }
    const running = J.stage === 'run'; let go = 0;
    if (running && job.mate) { const lead = this.back ? 0 : this.lead, n = J.drones.hunt; go = J.time < 0.3 ? 0 : lead > 130 ? 0.2 : lead > 70 ? 0.5 : lead > 40 ? 0.75 : lead > 15 ? 0.95 : lead > -15 ? 1.15 : 1.5; if (n && !r.waits && n.lock > 0.5) { J.drones.lose(); J.drones.rest = 18; J.say('Juno drew them off', ''); J.ui.chime('C5', 'E5'); } } // just ahead, where she can be seen
    else if (running && J.time > 0.6) { const lead = this.lead; go = lead > 350 ? 0.32 : lead > 150 ? 0.45 : lead > 80 ? 0.58 : lead > 30 ? 0.72 : lead > -40 ? 0.86 : 0.98; } // she never gets out of sight, and never gives up
    r.update(dt, go); if (running && r.done && job.rival) J.finish(false);
  }
  draw(camera) { if (this.rival?.on) this.rival.hero.drawGear(camera); }
}
