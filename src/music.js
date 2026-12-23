// The game's own music, written as note data and played by a few small instruments. Nothing is recorded or borrowed.
// It loops through six eight-bar sections and gets fuller as the player speeds up: call set(level) with 0 calm, 1 moving, 2 flying.

const BPM = 96, EIGHTH = 30 / BPM, BAR = EIGHTH * 8;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

// Chords as MIDI notes, bass note first; one a bar.
const D = [38, 57, 61, 64, 66], BM = [35, 57, 59, 62, 66], G = [31, 55, 59, 62, 66], A = [33, 57, 59, 64, 66], EM = [40, 55, 59, 62, 66], FM = [42, 57, 61, 64, 68], AS = [33, 57, 62, 64, 69];
const HOME = [D, D, BM, BM, G, G, AS, A], AWAY = [EM, FM, G, A, EM, BM, G, AS], OPEN = [G, G, D, D, G, G, BM, AS];

// Melodies in eighth notes, eight to a bar; 0 is a rest.
const FIRST = [66, 0, 69, 0, 71, 0, 0, 69, 0, 66, 64, 0, 62, 0, 0, 0, 64, 0, 66, 0, 69, 0, 0, 74, 0, 71, 0, 69, 0, 0, 0, 0, 71, 0, 0, 74, 0, 76, 0, 74, 71, 0, 69, 0, 66, 0, 0, 0, 64, 0, 69, 0, 71, 0, 69, 0, 64, 0, 0, 0, 0, 0, 0, 0];
const SECOND = [79, 0, 78, 0, 74, 0, 71, 0, 73, 0, 0, 69, 0, 0, 0, 0, 74, 0, 71, 0, 69, 0, 66, 0, 69, 0, 0, 71, 0, 0, 73, 0, 74, 0, 0, 0, 78, 0, 76, 0, 74, 0, 71, 0, 0, 0, 66, 0, 67, 0, 69, 0, 71, 0, 74, 0, 69, 0, 0, 0, 0, 0, 0, 0];
const SPARSE = FIRST.map((n, i) => (i % 16 < 6 && i % 32 < 16 ? n : 0));
const FORM = [{ chords: OPEN, tune: SPARSE }, { chords: HOME, tune: FIRST }, { chords: HOME, tune: FIRST, lift: true }, { chords: AWAY, tune: SECOND }, { chords: HOME, tune: FIRST, lift: true }, { chords: OPEN, tune: SPARSE, bare: true }];

export class Music {
  constructor(ctx, out, noise) {
    this.ctx = ctx; this.noise = noise; this.at = 0; this.next = 0; this.layers = {}; this.goal = {};
    for (const name of ['pad', 'tune', 'keys', 'bass', 'beat', 'run']) { const g = ctx.createGain(); g.gain.value = 0; g.connect(out); this.layers[name] = g; this.goal[name] = 0; }
    this.warm = ctx.createBiquadFilter(); this.warm.type = 'lowpass'; this.warm.frequency.value = 900; this.warm.connect(this.layers.pad);
    const echo = ctx.createDelay(1), back = ctx.createGain(), wet = ctx.createGain(); echo.delayTime.value = EIGHTH * 1.5; back.gain.value = 0.34; wet.gain.value = 0.26; // a dotted echo on the tune
    this.layers.tune.connect(echo); this.layers.run.connect(echo); echo.connect(back).connect(echo); echo.connect(wet).connect(out);
    this.set(0, 0.01);
  }

  /** How full the music should be. Changes fade in over a few seconds. */
  set(level, time = 1.6) {
    if (level === this.level) return; this.level = level;
    const v = [{ pad: 1, tune: 0.75, keys: 0.25, bass: 0.35, beat: 0, run: 0 }, { pad: 0.85, tune: 0.9, keys: 0.8, bass: 0.85, beat: 0.45, run: 0 }, { pad: 0.75, tune: 1, keys: 0.9, bass: 1, beat: 1, run: 0.8 }][level];
    for (const k in v) { this.goal[k] = v[k]; this.layers[k].gain.setTargetAtTime(v[k], this.ctx.currentTime, time); }
  }

  /** Queue everything that starts before `until` (in the context's time). */
  fill(until) {
    if (this.next < this.ctx.currentTime - 0.2) this.next = this.ctx.currentTime + 0.1; // first call, or back from a pause
    while (this.next < until) { this.#eighth(this.at, this.next); this.at = (this.at + 1) % (FORM.length * 64); this.next += EIGHTH; }
  }

  #eighth(at, t) {
    const part = FORM[Math.floor(at / 64)], step = at % 64, bar = step >> 3, e = step % 8, chord = part.chords[bar], on = (l) => this.goal[l] > 0, swing = e % 2 ? EIGHTH * 0.06 : 0; t += swing;
    if (e === 0) { for (const n of chord.slice(1)) this.#pad(t, n, BAR * 1.05); this.warm.frequency.setTargetAtTime(700 + 500 * (bar % 4) / 3 + this.level * 350, t, 0.8); }
    const n = part.tune[step]; if (n) { this.#pluck(this.layers.tune, t, n, 0.27 + (e % 4 === 0 ? 0.06 : 0)); if (part.lift && this.level > 0) this.#pluck(this.layers.tune, t + 0.012, n + (step % 3 ? 12 : -5), 0.07); }
    if (on('keys') && !part.bare && [1, 0, 0, 0.8, 0, 0, 0.7, 0][e]) for (const k of chord.slice(2)) this.#keys(t, k, e ? 0.045 : 0.06, e ? 0.5 : 1.1);
    if (on('bass')) { const v = [1, 0, 0, 0.7, 0, 0.55, 0, bar % 2 ? 0.6 : 0][e]; if (v) this.#bass(t, chord[0] + (e === 5 ? 12 : e === 7 ? 7 : 0), v * 0.34, e === 0 ? 0.62 : 0.26); }
    if (on('beat') && !part.bare) {
      if (e === 0 || e === 5 || (e === 3 && bar % 4 === 3)) this.#kick(t, e ? 0.34 : 0.46);
      if (e === 2 || e === 6) this.#snap(t, 0.2);
      this.#shake(t, e % 2 ? 0.05 : 0.085); if (this.level > 1) this.#shake(t + EIGHTH / 2, 0.035);
      if (bar === 7 && e > 5) this.#tom(t, e === 6 ? 50 : 45);
    }
    if (on('run')) for (const h of [0, 1]) this.#pluck(this.layers.run, t + h * EIGHTH / 2 - (h ? swing : 0), chord[1 + ((e * 2 + h) * 3) % 4] + (e % 4 < 2 ? 12 : 24), 0.045 + (h ? 0 : 0.02));
  }

  #env(out, t, up, peak, hold, down) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + up); if (hold) g.gain.setValueAtTime(peak, t + up + hold); g.gain.setTargetAtTime(0, t + up + hold, down / 4); g.connect(out); return g; }
  #osc(out, type, f, t, end) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(out); o.start(t); o.stop(end); return o; }

  #pad(t, n, time) { const g = this.#env(this.warm, t, 0.7, 0.03, time - 0.9, 1.4), end = t + time + 1.4; this.#osc(g, 'sawtooth', hz(n) * 0.9975, t, end); this.#osc(g, 'triangle', hz(n) * 1.0025, t, end); }
  /** A soft thumb-piano: a sine with a short bright partial. */
  #pluck(out, t, n, v) { const f = hz(n), g = this.#env(out, t, 0.004, v, 0, 0.75), b = this.#env(out, t, 0.002, v * 0.32, 0, 0.13); this.#osc(g, 'sine', f, t, t + 1.1); this.#osc(b, 'sine', f * 3.93, t, t + 0.3); }
  /** Electric piano: one sine bending another. */
  #keys(t, n, v, time) { const f = hz(n), g = this.#env(this.layers.keys, t, 0.006, v, 0.03, time), o = this.#osc(g, 'sine', f, t, t + time + 0.4), m = this.#env(o.frequency, t, 0.003, f * 1.1, 0, 0.35); this.#osc(m, 'sine', f * 2, t, t + time + 0.4); }
  #bass(t, n, v, time) { const g = this.#env(this.layers.bass, t, 0.012, v, time * 0.6, time * 0.6), h = this.#env(this.layers.bass, t, 0.008, v * 0.22, 0, 0.2); this.#osc(g, 'sine', hz(n), t, t + time * 2); this.#osc(h, 'triangle', hz(n + 12), t, t + 0.4); }
  #kick(t, v) { const o = this.#osc(this.#env(this.layers.beat, t, 0.003, v, 0.02, 0.24), 'sine', 128, t, t + 0.4); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); }
  #tom(t, n) { const o = this.#osc(this.#env(this.layers.beat, t, 0.004, 0.2, 0.02, 0.3), 'sine', hz(n) * 1.5, t, t + 0.5); o.frequency.exponentialRampToValueAtTime(hz(n), t + 0.1); }
  #hiss(t, type, f, q, v, time) { const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(this.#env(this.layers.beat, t, 0.002, v, 0, time)); s.start(t, Math.random() * 2, time * 2 + 0.05); }
  #snap(t, v) { this.#hiss(t, 'bandpass', 1850, 1.4, v * 1.5, 0.13); this.#hiss(t + 0.012, 'bandpass', 1500, 2, v * 0.8, 0.08); }
  #shake(t, v) { this.#hiss(t, 'highpass', 7200, 0.5, v, 0.05); }
}
