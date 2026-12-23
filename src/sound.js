// What the game sounds like: recordings of shoes, cloth, moving air and a park, cut by tools/build_sounds.py, under the music.
import { Music } from './music.js';

const KEY = 'harbourlight.sound', clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class Sound {
  constructor(world, data) {
    this.world = world; this.ctx = null; this.muted = false; this.music = 0.5; this.effects = 0.8; this.paused = false; this.look = 0; this.park = false; this.busy = 0; this.last = {};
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

  /** Fetch the recordings; they are decoded once and shared by every context after that. */
  async load(ctx = this.ctx) {
    this.loading ??= Promise.all(['json', 'mp3'].map(async (t) => { const r = await fetch(stamped(`./audio/effects.${t}`)); if (!r.ok) throw new Error(`effects.${t}: ${r.status}`); return t === 'json' ? r.json() : r.arrayBuffer(); }))
      .then(([places, data]) => new Promise((done, fail) => ctx.decodeAudioData(data, (b) => { this.places = places; this.clips = b; done(); }, fail))); // older Safari only takes callbacks
    try { await this.loading; } catch (e) { this.loading = null; console.warn('No sound effects:', e?.message ?? e); }
  }

  /** Wire everything up on a context; a test can pass an offline one, after load(). */
  build(ctx) {
    this.ctx = ctx; this.offline = 'startRendering' in ctx; const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5; press.attack.value = 0.004; press.release.value = 0.2; press.connect(ctx.destination);
    this.main = gain(1.5, press); this.tunes = gain(this.music ** 1.6, this.main); this.fx = gain(this.effects ** 1.6, this.main); this.loops = null;
    const n = ctx.sampleRate * 3, white = ctx.createBuffer(1, n, ctx.sampleRate), w = white.getChannelData(0); for (let i = 0; i < n; i++) w[i] = Math.random() * 2 - 1; // the music's brushes
    this.score = new Music(ctx, this.tunes, white); this.line = null;
    if (this.clips) this.#loop(); else this.load(ctx).then(() => { if (this.ctx === ctx && this.clips) this.#loop(); });
  }

  #loop() { // the four that never stop, silent until something calls for them
    this.loops = {}; for (const name of ['air', 'street', 'park']) {
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), [at, length] = this.places[name][0]; s.buffer = this.clips; s.loop = true; s.loopStart = at; s.loopEnd = at + length;
      f.type = 'lowpass'; f.frequency.value = 9000; f.Q.value = 0.3; g.gain.value = 0; s.connect(f).connect(g).connect(this.fx); s.start(0, at + Math.random() * length); this.loops[name] = { gain: g.gain, low: f.frequency, rate: s.playbackRate };
    }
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

  /** Play one take of a recording. v is the volume, rate the speed, low cuts everything above it. */
  #play(name, v, { rate = 1, at = 0, low = 0, out = this.fx } = {}) {
    if (!this.live || !this.clips || v < 0.004) return; const c = this.ctx, t = c.currentTime + at, takes = this.places[name], last = this.last[name]; let i = Math.floor(Math.random() * takes.length); if (i === last) i = (i + 1) % takes.length; this.last[name] = i; // never the same take twice running
    const s = c.createBufferSource(), g = c.createGain(); let to = g; s.buffer = this.clips; s.playbackRate.value = rate; g.gain.value = v; g.connect(out); if (low) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; f.Q.value = 0.3; f.connect(g); to = f; } s.connect(to); s.start(t, ...takes[i]);
  }

  /** A few piano notes for collecting, scoring and delivering, by name: 'C5'. */
  chime(...notes) { notes.forEach((n, i) => this.#play(`note ${n}`, 0.3, { at: i * 0.13 })); }

  /** Something the hero did, with a strength from 0 to 1. */
  hero(what, k, pos) {
    if (!this.live) return; const r = 0.94 + Math.random() * 0.12;
    if (what === 'step') { const soft = this.onGrass(pos.x, pos.z) && pos.y - this.world.height(pos.x, pos.z) < 2.5; this.#play('step', (0.09 + k * 0.17) * (soft ? 0.6 : 1), { rate: r, low: soft ? 700 : 0 }); }
    else if (what === 'land') { this.#play('step', 0.16 + k * 0.3, { rate: 0.86 * r }); this.#play('step', 0.12 + k * 0.24, { rate: 0.8 * r, at: 0.035 }); if (k > 0.35) { this.#play('thump', k * 0.4, { rate: r }); this.#play('cloth', k * 0.12, { at: 0.03 }); } } // one foot, then the other
    else if (what === 'jump') this.#play('cloth', 0.05 + 0.05 * k, { rate: 1.15 * r });
    else if (what === 'roll') { this.#play('cloth', 0.22, { rate: r, at: 0.04 }); this.#play('scuff', 0.09, { rate: 0.9 * r, at: 0.12 }); this.#play('step', 0.2, { rate: 0.9 * r, at: 0.42 }); }
    else if (what === 'flip') this.#play('cloth', 0.16, { rate: 1.2 * r });
    else if (what === 'dive') this.#play('swish', 0.1, { rate: 0.7 * r });
    else if (what === 'boost') { this.#play('swish', 0.3, { rate: 0.9 * r }); this.#play('cloth', 0.14, { rate: r, at: 0.03 }); }
    else if (what === 'botch') { this.#play('thump', 0.3, { rate: r }); this.#play('scuff', 0.16, { rate: r }); }
    else if (what === 'leap') this.#play('step', 0.26, { rate: 0.9 * r });
    else if (['trick', 'catch', 'clean', 'skim', 'empty', 'wall'].includes(what)) return;
    else if (what === 'splash') this.#play('splash', 0.45);
    else { this.#play('hand', 0.24, { rate: r }); this.#play('cloth', 0.1, { rate: 1.1 * r, at: 0.05 }); } // a hand goes down, then cloth
  }

  onGrass(x, z) { x *= 10; z *= 10; return this.grass.some(({ r, b }) => { if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) return false; let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }); }

  // ---------- everything that keeps going ----------

  /** Once a frame: match the sound to what is happening around the hero. */
  update(dt, hero, { night = false, job = false } = {}) {
    if (!this.live) return;
    const { pos, vel } = hero, speed = vel.length(), up = Math.max(0, pos.y - this.world.height(pos.x, pos.z)), line = hero.gear.line, L = this.loops; this.look += dt;

    // the strand: a swish out and a soft slap as it sticks; a swish on letting go
    if (line !== this.line) {
      if (line) { const far = 1 / (1 + (pos.distanceTo(line.anchor) / 45) ** 2); this.#play('swish', 0.2, { rate: 1.45 + Math.random() * 0.2 }); this.#play('bite', 0.05 + 0.08 * far, { at: 0.11, rate: 0.8, low: 500 + 900 * far }); }
      else if (!hero.grounded) this.#play('swish', 0.08 + clamp(speed / 35) * 0.16, { rate: 0.8 + Math.random() * 0.15 });
      this.line = line;
    }

    if (L) {
      const air = hero.grounded ? clamp((speed - 7) / 40) * 0.25 : clamp((speed - 6) / 38), gust = 1 + 0.16 * Math.sin(this.look * 1.3) + 0.09 * Math.sin(this.look * 3.1), low = 1 / (1 + (up / 30) ** 2);
      if ((this.busy -= dt) < 0) { this.busy = 0.6; this.park = [[0, 0], [18, 0], [-18, 0], [0, 18], [0, -18]].some(([a, b]) => this.onGrass(pos.x + a, pos.z + b)); }
      this.#to(L.air.gain, (air ** 1.4 * 0.36 + clamp(up / 160) * 0.035) * gust, 0.15); this.#to(L.air.low, 600 + air * 4200, 0.2); this.#to(L.air.rate, 0.9 + air * 0.3, 0.2); // faster and higher, more of it
      this.#to(L.street.gain, 0.012 + low * 0.05, 0.6); this.#to(L.park.gain, this.park && !night ? low * 0.11 : 0, 0.8);
    }

    // the music follows the pace, and holds on for a while after it drops
    const want = job || (!hero.grounded && speed > 13) ? 2 : speed > 6 ? 1 : 0; this.calm = want >= (this.score.level ?? 0) ? 0 : (this.calm ?? 0) + dt; if (want > this.score.level) this.score.set(want); else if (this.calm > 7) { this.score.set(want); this.calm = 0; }
  }
}
