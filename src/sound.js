// Every sound in the game, made in code from noise and simple tones: wind, the grapple, feet, trams, ferries, traffic, birds and water.
import { Music } from './music.js';

const KEY = 'harbourlight.sound', clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const near = (d, r) => 1 / (1 + (d / r) ** 2); // how loud something r metres away or more should be

export class Sound {
  constructor(world, data) {
    this.world = world; this.ctx = null; this.muted = false; this.music = 0.5; this.effects = 0.8; this.paused = false; this.look = 0; this.park = false; this.wet = 0; this.wait = { bird: 2, gull: 3, far: 8 }; this.busy = 0;
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { this.muted = !!s.muted; this.music = clamp(+s.music || 0); this.effects = clamp(+s.effects || 0); } } catch { /* storage is off: the settings last until the page closes */ }
    this.grass = data.grass.map((rings) => { const r = rings[0], b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); } return { r, b }; });
    // phones only let sound start, or start again after a call or a locked screen, from a tap
    for (const n of ['click', 'touchend', 'keydown']) addEventListener(n, () => this.wake(), { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.ctx?.suspend?.(); else this.wake(); });
  }

  /** Call from the tap or click that starts the game. */
  start() {
    if (this.ctx) return this.wake();
    try { const ctx = new (window.AudioContext ?? window.webkitAudioContext)(); this.build(ctx); if (this.muted) ctx.suspend(); else this.wake(); } catch { this.ctx = null; return; } // no sound here
    this.timer = setInterval(() => { if (this.ctx.state === 'running' && this.music > 0) this.score.fill(this.ctx.currentTime + (document.hidden ? 1.5 : 0.35)); }, 90);
  }
  wake() { if (this.ctx && !this.muted && !document.hidden && this.ctx.state !== 'running') this.ctx.resume?.()?.catch?.(() => {}); }

  /** Wire everything up on a context; a test can pass an offline one. */
  build(ctx) {
    this.ctx = ctx; this.offline = 'startRendering' in ctx; const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5; press.attack.value = 0.004; press.release.value = 0.2; press.connect(ctx.destination);
    this.main = gain(1.5, press); this.tunes = gain(this.music ** 1.6, this.main); this.fx = gain(this.effects ** 1.6, this.main); this.city = ctx.createBiquadFilter(); this.city.type = 'highpass'; this.city.frequency.value = 75; this.city.connect(this.fx); // small speakers only blur below this
    const n = ctx.sampleRate * 3, white = this.white = ctx.createBuffer(1, n, ctx.sampleRate), brown = ctx.createBuffer(1, n, ctx.sampleRate), w = white.getChannelData(0), b = brown.getChannelData(0); let q = 0;
    for (let i = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; q = q * 0.985 + w[i] * 0.09; b[i] = q; }
    for (let i = 0; i < 2000; i++) { const k = i / 2000; for (const d of [w, b]) d[n - 2000 + i] = d[n - 2000 + i] * (1 - k) + d[i] * k * k; } // so loops don't click
    const loop = (buffer, type, f, Q, to = this.fx) => { const s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner?.(); s.buffer = buffer; s.loop = true; filter.type = type; filter.frequency.value = f; filter.Q.value = Q; g.gain.value = 0; s.connect(filter).connect(g); if (pan) g.connect(pan).connect(to); else g.connect(to); s.start(0, Math.random() * 2); return { filter, gain: g.gain, pan: pan?.pan }; };
    const tone = (type, f, to = this.fx, low = 0) => { const o = ctx.createOscillator(), g = ctx.createGain(), pan = ctx.createStereoPanner?.(); o.type = type; o.frequency.value = f; g.gain.value = 0; let last = o; if (low) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = low; o.connect(l); last = l; } last.connect(g); if (pan) g.connect(pan).connect(to); else g.connect(to); o.start(); return { f: o.frequency, gain: g.gain, pan: pan?.pan }; };
    this.wind = loop(white, 'bandpass', 420, 0.7); this.rush = loop(white, 'highpass', 2600, 0.4); this.creak = tone('triangle', 82, this.fx, 500); this.winch = tone('sawtooth', 120, this.fx, 900); this.whirr = loop(white, 'bandpass', 2300, 5);
    this.hum = loop(brown, 'lowpass', 320, 0.3, this.city); this.cars = [0, 1].map(() => loop(brown, 'lowpass', 700, 0.4, this.city)); this.rails = loop(brown, 'lowpass', 260, 0.8, this.city); this.motor = tone('triangle', 100, this.city, 1200);
    this.boat = loop(brown, 'lowpass', 130, 1.2, this.city); this.throb = tone('sawtooth', 42, this.city, 160); this.lap = loop(brown, 'bandpass', 480, 0.7, this.city); this.leaves = loop(white, 'bandpass', 3400, 0.5, this.city); this.crickets = tone('sine', 4300, this.city);
    this.score = new Music(ctx, this.tunes, white);
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify({ muted: this.muted, music: this.music, effects: this.effects })); } catch { /* storage is off */ } }
  mute(on = !this.muted) { this.muted = on; this.save(); if (on) this.ctx?.suspend?.(); else this.start(); return on; }
  /** name is 'music' or 'effects'; v runs from 0 to 1. */
  volume(name, v) { this[name] = clamp(v); this.save(); if (this.ctx) this.#to((name === 'music' ? this.tunes : this.fx).gain, this[name] ** 1.6 * (name === 'effects' && this.paused ? 0 : 1), 0.03); }
  /** The map or a sheet is open: hold the city's noise, keep the music. */
  pause(on) { this.paused = on; if (this.ctx) this.#to(this.fx.gain, on ? 0 : this.effects ** 1.6, 0.08); }

  get live() { return this.ctx && !this.muted && (this.offline || this.ctx.state !== 'suspended'); }
  #to(param, v, time = 0.1) { param.setTargetAtTime(v, this.ctx.currentTime, time); }

  // ---------- one-off sounds ----------

  #burst({ type = 'bandpass', f, to = f, q = 1, v, time, at = 0, out = this.fx, pan = 0 }) { // filtered noise that fades
    if (!this.live) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.white; b.type = type; b.Q.value = q;
    b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + time); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.003); g.gain.setTargetAtTime(0, t + 0.004, time / 3.5);
    s.connect(b).connect(g); if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out); s.start(t, Math.random() * 2, time * 2);
  }
  #tone({ type = 'sine', f, to = f, v, time, at = 0, up = 0.003, hold = 0, out = this.fx }) {
    if (!this.live) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); if (hold) g.gain.setValueAtTime(v, t + up + hold); g.gain.setTargetAtTime(0, t + up + hold, time / 4); o.connect(g).connect(out); o.start(t); o.stop(t + up + hold + time * 1.6);
  }

  /** A run of notes for collecting, scoring and delivering. */
  chime(...notes) { notes.forEach((f, i) => { this.#tone({ type: 'triangle', f, v: 0.17, time: 0.45, at: i * 0.1, out: this.main }); this.#tone({ f: f * 2, v: 0.05, time: 0.3, at: i * 0.1, out: this.main }); }); }

  /** Something the hero did, with a strength from 0 to 1. */
  hero(what, k, pos) {
    if (!this.live) return; const r = 0.85 + Math.random() * 0.3;
    if (what === 'step') {
      const up = pos.y - this.world.height(pos.x, pos.z) > 2.5, kind = up ? 'roof' : this.onGrass(pos.x, pos.z) ? 'grass' : this.world.kind(pos.x, pos.z), [f, q, v, time, thump] = { roof: [780, 0.8, 0.3, 0.09, 0.2], grass: [2100, 0.5, 0.13, 0.12, 0.07], road: [1250, 0.9, 0.22, 0.06, 0.12], path: [1750, 1.1, 0.24, 0.05, 0.12], water: [900, 1, 0.2, 0.1, 0.1] }[kind];
      this.#burst({ f: f * r, to: f * 0.6 * r, q, v: v * 1.9 * (0.35 + k * 0.65), time }); this.#tone({ f: 118 * r, to: 62, v: thump * (0.3 + k * 0.7), time: 0.07 });
    } else if (what === 'land') { this.#tone({ f: 105, to: 38, v: 0.15 + k * 0.6, time: 0.12 + k * 0.14 }); this.#burst({ f: 900, to: 260, q: 0.6, v: 0.12 + k * 0.5, time: 0.12 + k * 0.12 }); }
    else if (what === 'jump') { this.#burst({ f: 700, to: 1600, q: 0.8, v: 0.12 * k + 0.04, time: 0.14 }); }
    else if (what === 'roll') { this.#burst({ f: 520, to: 900, q: 0.6, v: 0.3, time: 0.3, at: 0.08 }); this.#burst({ f: 700, to: 300, q: 0.7, v: 0.26, time: 0.16, at: 0.34 }); }
    else if (what === 'splash') { this.#burst({ type: 'lowpass', f: 2600, to: 300, q: 0.5, v: 0.8, time: 0.7 }); }
    else { this.#burst({ f: 1100 * r, to: 600, q: 1.2, v: 0.32, time: 0.06 }); this.#tone({ f: 170, to: 80, v: 0.2, time: 0.08 }); this.#burst({ f: 600, to: 1300, q: 0.7, v: 0.13, time: 0.22, at: 0.05 }); } // a hand slaps down, then cloth
  }

  onGrass(x, z) { x *= 10; z *= 10; return this.grass.some(({ r, b }) => { if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) return false; let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }); }

  // ---------- everything that keeps going ----------

  /** Once a frame: match the sound to what is happening around the hero. yaw is the way the camera faces. */
  update(dt, hero, traffic, yaw, { night = false, job = false } = {}) {
    if (!this.live) return;
    const { pos, vel } = hero, speed = vel.length(), up = Math.max(0, pos.y - this.world.height(pos.x, pos.z)), line = hero.gear.line, side = (x, z) => clamp(((x - pos.x) * -Math.cos(yaw) + (z - pos.z) * Math.sin(yaw)) / (Math.hypot(x - pos.x, z - pos.z) + 6), -0.8, 0.8);
    const place = (c, x, z) => { if (c.pan) this.#to(c.pan, side(x, z), 0.1); };

    // air rushing past, more of it the faster and higher
    const air = hero.grounded ? clamp((speed - 6) / 40) * 0.3 : clamp((speed - 5) / 38), gust = 1 + 0.22 * Math.sin(this.look * 1.3) + 0.12 * Math.sin(this.look * 3.1); this.look += dt;
    this.#to(this.wind.gain, (air ** 1.3 * 0.95 + clamp(up / 160) * 0.07) * gust, 0.12); this.#to(this.wind.filter.frequency, 300 + air * 1100 + clamp(up / 200) * 120, 0.15); this.#to(this.rush.gain, air ** 2.4 * 0.13 * gust, 0.12);

    // the grapple: a shot, a bite, the winch, the cable under load
    if (line !== this.line) {
      if (line) { this.#burst({ f: 700, to: 3800, q: 1.6, v: 0.42, time: 0.11 }); this.#tone({ type: 'square', f: 190, to: 70, v: 0.13, time: 0.06 }); const far = near(pos.distanceTo(line.anchor), 45); for (const [f, v] of [[1230, 0.13], [1970, 0.09], [3120, 0.05]]) this.#tone({ type: 'triangle', f, to: f * 0.985, v: v * (0.4 + far), time: 0.22, at: 0.09 }); this.#burst({ f: 2600, to: 1400, q: 1, v: 0.3 * (0.4 + far), time: 0.05, at: 0.09 }); this.reel = line.length; }
      else { this.#tone({ type: 'square', f: 420, to: 260, v: 0.07, time: 0.04 }); this.#burst({ f: 3200, to: 900, q: 1.8, v: 0.2, time: 0.17 }); }
      this.line = line;
    }
    const wind = line ? clamp(((this.reel ?? line.length) - line.length) / Math.max(dt, 0.004) / 22) : 0; if (line) this.reel = line.length;
    this.#to(this.winch.gain, wind * 0.12, 0.04); this.#to(this.winch.f, 105 + wind * 95 + (hero.climb ? 35 : 0), 0.07); this.#to(this.whirr.gain, wind * 0.05, 0.04);
    this.#to(this.creak.gain, line ? clamp(speed / 30) * 0.05 : 0, 0.09); this.#to(this.creak.f, 62 + speed * 1.5, 0.12);

    // the street below fades as you climb
    const street = 1 / (1 + (up / 45) ** 2), cars = traffic.cars.filter((c) => c.path).map((c) => ({ c, d: Math.hypot(c.x - pos.x, c.z - pos.z, up) })).sort((a, b) => a.d - b.d);
    this.#to(this.hum.gain, 0.05 + 0.05 * street + clamp(cars.reduce((n, { d }) => n + near(d, 40), 0) / 6) * 0.08, 0.6);
    this.cars.forEach((ch, i) => { const q = cars[i]; if (!q) return this.#to(ch.gain, 0); const bus = q.c.model === 2; this.#to(ch.gain, near(q.d, bus ? 11 : 8) * (0.16 + clamp(q.c.v / 11) * 0.6) * (bus ? 1.3 : 1), 0.12); this.#to(ch.filter.frequency, (bus ? 230 : 420) + q.c.v * 65, 0.15); place(ch, q.c.x, q.c.z); });

    let tram = null, best = 1e9; for (const t of traffic.trams) for (let s = t.s; s > Math.max(3, t.s - 67); s -= 11) { const [x, z] = t.path.point(s), d = Math.hypot(x - pos.x, z - pos.z, up); if (d < best) { best = d; tram = { t, x, z }; } }
    if (tram) { const k = near(best, 14), v = tram.t.v; this.#to(this.rails.gain, k * clamp(v / 8) * 0.85, 0.15); this.#to(this.motor.gain, k * clamp(v / 4) * 0.045, 0.15); this.#to(this.motor.f, 95 + v * 42, 0.15); place(this.rails, tram.x, tram.z); place(this.motor, tram.x, tram.z); }
    for (const t of traffic.trams) { const going = t.wait <= 0; if (going && t.held && best < 170) { const [x, z] = t.path.point(t.s), k = near(Math.hypot(x - pos.x, z - pos.z, up), 40); if (k > 0.03) for (const at of [0, 0.38]) for (const [f, v] of [[1046, 0.2], [2510, 0.09], [4180, 0.04]]) this.#tone({ f, v: v * k, time: 0.7, at, out: this.city }); } t.held = !going; } // a double bell on leaving a stop

    let ferry = 1e9, fx = 0, fz = 0; for (const f of traffic.ferries) {
      const u = f.s % traffic.ferryPath.length, [x, z] = traffic.ferryPath.point(f.s), d = Math.hypot(x - pos.x, z - pos.z, up); if (d < ferry) { ferry = d; fx = x; fz = z; }
      if (f.was !== undefined && u < f.was && d < 700) { const k = near(d, 170); for (const v of [147, 185, 220.5]) this.#tone({ type: 'sawtooth', f: v, v: 0.075 * k, up: 0.12, hold: 1.5, time: 0.7, out: this.horn ??= this.#dull() }); } f.was = u; // one long blast on leaving the wharf
    }
    const boat = near(ferry, 40), beat = 0.7 + 0.3 * Math.sin(this.look * 26); this.#to(this.boat.gain, boat * 0.9 * beat, 0.03); this.#to(this.throb.gain, boat * 0.1, 0.2); place(this.boat, fx, fz); place(this.throb, fx, fz);

    if ((this.busy -= dt) < 0) { this.busy = 0.6; this.park = this.onGrass(pos.x, pos.z) || [[18, 0], [-18, 0], [0, 18], [0, -18]].some(([a, b]) => this.onGrass(pos.x + a, pos.z + b)); this.wet = [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25], [50, 0], [-50, 0], [0, -50], [0, -90], [90, 0], [-90, 0]].filter(([a, b]) => !this.world.isLand(pos.x + a, pos.z + b)).length / 6; }
    const low = 1 / (1 + (up / 25) ** 2); this.#to(this.lap.gain, clamp(this.wet * 2) * low * (0.3 + 0.2 * Math.sin(this.look * 1.1) + 0.1 * Math.sin(this.look * 1.9)), 0.3);
    this.#to(this.leaves.gain, this.park ? low * 0.018 * gust : 0, 0.5); this.#to(this.crickets.gain, night && this.park ? low * 0.02 * (Math.sin(this.look * 95) > 0 && this.look % 1.3 < 0.8 ? 1 : 0) : 0, 0.006);
    if (!night && this.park && (this.wait.bird -= dt) < 0) { this.wait.bird = 1.2 + Math.random() * 4; const f = 2100 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4), v = (0.02 + Math.random() * 0.03) * low; for (let i = 0; i < n; i++) this.#tone({ f: f * (1 + 0.12 * (i % 2)), to: f * (i % 3 ? 0.8 : 1.25), v, up: 0.015, time: 0.1, at: i * 0.14, out: this.city }); }
    if (!night && this.wet && (this.wait.gull -= dt) < 0) { this.wait.gull = 4 + Math.random() * 9; const n = 2 + Math.floor(Math.random() * 3), v = 0.03 + Math.random() * 0.03; for (let i = 0; i < n; i++) this.#tone({ type: 'triangle', f: 1250, to: 820, v, up: 0.04, hold: 0.06, time: 0.24, at: i * 0.34, out: this.city }); }

    // the music follows the pace, and holds on for a while after it drops
    const want = job || (!hero.grounded && speed > 13) ? 2 : speed > 6 ? 1 : 0; this.calm = want >= (this.score.level ?? 0) ? 0 : (this.calm ?? 0) + dt; if (want > this.score.level) this.score.set(want); else if (this.calm > 7) { this.score.set(want); this.calm = 0; }
  }

  #dull() { const l = this.ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 520; l.connect(this.city); return l; }
}
