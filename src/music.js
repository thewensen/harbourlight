// The game's own music: four boom-bap beats, made from CC0 recordings by tools/build_music.py. Nothing is taken from an existing track.
// Each beat is a set of four-bar loops (chopped record, bass, drums, a horn or flute on top). They play in bars, and the mix gets fuller
// as the player speeds up: call set(level) with 0 calm, 1 moving, 2 flying.

const RATE = 32000, EDGE = 0.006; // the files' own rate, so a decoded beat takes 8 MB and not 13
// What plays, bar by bar: how many bars, which parts, and the bar of the loop to start on.
const FORM = [[2, ['chop'], 2], [8, ['chop', 'bass', 'drums', 'top']], [8, ['turn', 'under', 'drums']], [4, ['chop', 'bass', 'drums', 'top']], [2, ['bass', 'drums']], [2, ['chop', 'bass', 'drums'], 2], [8, ['chop', 'bass', 'drums', 'top']], [4, ['turn', 'under', 'drums']], [2, ['chop', 'bass']]];
const BARS = FORM.flatMap(([n, parts, from = 0]) => Array.from({ length: n }, (_, i) => ({ parts, bar: (from + i) % 4 })));
const MIX = [{ record: 0.72, low: 0.54, beat: 0.35, top: 0, tone: 3600 }, { record: 0.72, low: 0.68, beat: 0.52, top: 0, tone: 9000 }, { record: 0.7, low: 0.72, beat: 0.64, top: 0.62, tone: 15000 }];
const LAYER = { chop: 'record', turn: 'record', bass: 'low', under: 'low', drums: 'beat', top: 'top' };

const get = async (url) => { const r = await fetch(stamped(url)); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
const decode = (data) => new Promise((done, fail) => new (window.OfflineAudioContext ?? window.webkitOfflineAudioContext)(1, 1, RATE).decodeAudioData(data, done, fail)); // older Safari only takes callbacks
let list = null; const beats = new Map(); // shared by every context; only the beat playing and the next one are kept

export class Music {
  constructor(ctx, out, first = Math.floor(Math.random() * 4)) {
    this.ctx = ctx; this.beat = first; this.bar = 0; this.next = 0; this.layers = {};
    this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.Q.value = 0.4; this.tone.connect(out);
    for (const name of ['record', 'low', 'beat', 'top']) { const g = ctx.createGain(); g.gain.value = 0; g.connect(name === 'beat' ? this.tone : out); this.layers[name] = g; }
    this.set(0, 0.01); this.ready = this.#load(this.beat);
  }

  /** How full the music should be. Changes fade in over a second or two. */
  set(level, time = 0.7) {
    if (level === this.level) return; this.level = level; const m = MIX[level], now = this.ctx.currentTime;
    for (const k in this.layers) this.layers[k].gain.setTargetAtTime(m[k], now, time); this.tone.frequency.setTargetAtTime(m.tone, now, time);
  }

  /** Fetch and decode one beat. A failed one is tried again after ten seconds. */
  async #load(i) {
    if (beats.has(i)) return; beats.set(i, null);
    try { list ??= await (await get('./audio/beats.json')).json(); beats.set(i, { ...list[i], sound: await decode(await (await get(`./audio/beat-${i + 1}.mp3`)).arrayBuffer()) }); }
    catch (e) { console.warn('No music:', e?.message ?? e); setTimeout(() => beats.delete(i), 10000); }
  }

  /** Queue everything that starts before `until` (in the context's time). */
  fill(until) {
    if (this.next < this.ctx.currentTime - 0.2) this.next = this.ctx.currentTime + 0.1; // first call, or back from a pause
    while (this.next < until) {
      const b = beats.get(this.beat); if (!b) { this.#load(this.beat); this.next = 0; return; } // not here yet
      const { parts, bar } = BARS[this.bar]; for (const p of parts) this.#play(b, p, bar);
      this.next += b.bar; if (++this.bar < BARS.length) { if (this.bar === BARS.length - 12) this.ready = this.#load((this.beat + 1) % list.length); continue; }
      beats.delete(this.beat); this.bar = 0; this.beat = (this.beat + 1) % list.length;
    }
  }

  /** One bar of one part. Neighbouring bars overlap by a few milliseconds, one fading out as the other fades in, so there is no seam. */
  #play(b, part, bar) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), t = Math.max(c.currentTime, this.next - EDGE / 2), end = this.next + b.bar + EDGE / 2;
    s.buffer = b.sound; s.connect(g).connect(this.layers[LAYER[part]]); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + EDGE); g.gain.setValueAtTime(1, end - EDGE); g.gain.linearRampToValueAtTime(0, end);
    s.start(t, b.parts[part] + bar * b.bar - EDGE / 2, end - t + 0.01);
  }
}
