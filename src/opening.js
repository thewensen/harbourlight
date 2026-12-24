// The opening, for someone new: sunset, mid-swing, with two Meridian drones behind. It teaches the swing by nearly stopping time until each button is found,
// then cuts to six days earlier, where the story starts. In the story it falls just before the last chapter. It can be skipped, and played again from the job sheet.
import * as THREE from 'three';

const KEY = 'harbourlight.opening', START = [-214, 640, 38], WAY = 3.14, ROAD = [[-214, 364], [-217, 136], [-203, -3], [-176, -300], [-160, -420]], END = { x: -176, y: 0, z: -300, pass: true, lift: 16 }, MOST = 50; // up George Street from Town Hall past Martin Place; seconds before the cut, whatever happens
const $ = (id) => document.getElementById(id), touch = () => matchMedia('(pointer: coarse)').matches;
const RADIO = [[1.5, 'Bev', 'Eddie, there are two of them behind you. What did you take?'], [5.5, 'Eddie', 'Nothing that wasn’t ours.'], [18, 'Bev', 'Left, right, I don’t mind. Just lose them, love.']];

export class Opening {
  /** parts: { story, jobs, drones, follow, input }. ui: { put, time(name), home() to start roaming, pause(open), sound(open) }. */
  constructor(world, hero, parts, ui) {
    Object.assign(this, parts, { world, hero, ui }); this.on = this.dark = false; this.beat = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.story.opening = this; END.y = world.height(END.x, END.z);
    $('skip').addEventListener('click', () => this.cut()); $('cut').addEventListener('click', () => this.next()); addEventListener('keydown', (e) => { if (this.dark) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.next(); } else if (this.on && e.code === 'Enter') this.cut(); }, true);
  }
  /** Has this browser shown it before? */
  get seen() { try { return !!localStorage.getItem(KEY) || this.story.done > 0; } catch { return this.story.done > 0; } }
  forget() { this.taught = false; }
  get goal() { return this.on && this.beat > 5 ? END : null; }

  start() {
    const { hero: h, drones, follow } = this, [x, z, up] = START; this.jobs.drop(); this.jobs.close(); this.ui.put(x, z, 0, WAY); this.ui.time('golden'); h.pos.y = this.world.height(x, z) + up; h.grounded = false; h.air = 1; h.heading = WAY; h.vel.set(Math.sin(WAY) * 19, -2, Math.cos(WAY) * 19);
    h.gear.fire(h.pos, h.vel, Math.sin(WAY), Math.cos(WAY)); h.hold = 'line'; h.sync(); follow.snap(h); this.on = true; this.beat = 0; this.real = this.time = this.since = 0; this.told = 0; this.jobs.carried.visible = true; document.body.classList.add('opening');
    drones.start({ kind: 'opening', keen: 0.25, limit: 999, spots: [[-2.6, 1.2, 8], [2.8, 2.6, 11]].map(([side, y, back]) => ({ x: h.pos.x - Math.sin(WAY) * back + Math.cos(WAY) * side, y: h.pos.y + y, z: h.pos.z - Math.cos(WAY) * back - Math.sin(WAY) * side })), over: (how) => { this.shaken = how === 'lost'; if (this.on) this.cut(); } }); for (const d of drones.flock) d.vel.copy(h.vel).setY(0);
  }

  #say(big, small, time = 3) { this.jobs.say(big, small); this.jobs.said = time; }
  #to(beat) { this.beat = beat; this.since = 0; }

  /** Before each step: lends a hand with the controls, and says how fast time should run. dt is real time. */
  steer(i, dt) {
    if (!this.on) return 1; const { hero: h, jobs, follow, drones } = this, line = h.gear.line, [rx, rz] = ROAD.find(([, z]) => z < h.pos.z - 70) ?? ROAD.at(-1), way = Math.atan2(rx - h.pos.x, rz - h.pos.z), button = touch() ? 'Swing' : 'Space'; for (const k of [...i.presses]) if (!['Space', 'Swing', 'Trick', 'Tug', 'KeyN'].includes(k)) i.presses.delete(k);
    jobs.wait = 1; this.real += dt; this.since += dt; const ease = (k) => k * k * (3 - 2 * k); let pace = 1; document.body.classList.toggle('teach', this.beat === 1 || this.beat === 5);
    if (this.beat === 0) { // he flies at the camera with the drones behind him, and it swings round to follow
      const u = Math.min(1, this.since / 3), k = this.calm ? 1 : ease(Math.max(0, (u - 0.35) / 0.65)); follow.yaw = WAY + 2.75 * (1 - k); follow.pitch = 0.06 - 0.16 * (1 - k); follow.idle = 0; i.x = i.y = i.look.x = i.look.y = 0; i.swing = true; i.up = i.jump = i.trick = false; i.presses.clear(); i.aim = WAY; i.y = 1; pace = 0.32; if (u >= 1) { i.swing = false; this.#to(1); }
      return pace;
    }
    if (!i.x && !i.y) { i.y = 1; i.run = true; } // keeps going by himself, wherever the camera looks
    if (!i.look.x && follow.idle > 0.4) follow.yaw += Math.atan2(Math.sin(way - follow.yaw), Math.cos(way - follow.yaw)) * (1 - Math.exp(-2.5 * dt));
    if (this.beat === 1) { pace = 0.05; this.#say(`Hold ${button}`, 'to shoot a strand', 0.4); if (line) { jobs.said = 0.01; this.#to(2); } }
    else if (this.beat === 2) { if (!line && this.since > 0.2) this.#to(4); else if (line && h.vel.y > 4.5 && h.gear.age > 0.5) this.#to(3); }
    else if (this.beat === 3) { pace = 0.12; this.#say('Let go', 'on the way up', 0.4); if (!line || this.since > 4) { jobs.said = 0.01; this.#to(4); } }
    else if (this.beat === 4) { if (!line && (h.vel.y < -4 || h.grounded)) this.#to(5); }
    else if (this.beat === 5) { pace = h.grounded ? 1 : 0.12; this.#say(`Hold ${button} again`, 'and you’re away', 0.4); if (line || this.since > 4) { jobs.said = 0.01; this.#to(6); this.time = 0; } }
    else {
      this.time += dt; const next = RADIO[this.told]; if (next && this.time > next[0]) { this.told++; this.#say(`“${next[2]}”`, next[1], 3.6); }
      if (this.time > 10.5 && !this.taught) { this.taught = true; this.#say(touch() ? 'Hold Trick in the air to dive' : 'Hold Q in the air to dive', 'Drones can’t follow a dive', 4); } if (drones.hunt) { drones.hunt.keen = this.time < 12 ? 0.3 : 0.6; if (this.time < 24) drones.hunt.lock = Math.min(0.85, drones.hunt.lock); } // a close thing, but never over too soon
      if (Math.hypot(h.pos.x - END.x, h.pos.z - END.z) < 30 || h.pos.z < END.z || this.time > MOST) this.cut();
    }
    if (this.real > 100) this.cut(); return pace;
  }

  /** To black. */
  cut() {
    if (!this.on) return; this.on = false; this.dark = true; document.body.classList.remove('opening', 'teach'); try { localStorage.setItem(KEY, '1'); } catch { /* storage is off */ }
    this.jobs.said = 0; $('say').hidden = $('style').hidden = true; this.ui.pause(true); $('cut').hidden = false; $('cut').className = ''; void $('cut').offsetWidth; $('cut').className = 'shut'; this.timer = setTimeout(() => this.next(), 4200); this.shut = performance.now();
  }
  async next() {
    if (!this.dark || performance.now() - this.shut < 700) return; clearTimeout(this.timer); this.drones.stop(); this.hero.stunts.clear(); this.jobs.carried.visible = false; this.shut = Infinity; // a second tap changes nothing
    if (this.story.done) this.ui.home(); else await this.story.begin(this.story.chapters[0]);
    this.dark = false; $('cut').className = ''; setTimeout(() => { if (!this.dark) $('cut').hidden = true; }, 700);
  }
}
