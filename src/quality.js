// Keeps the picture as sharp as the screen allows. A device that can't hold a steady 60 frames a second gets an even 30 instead,
// and only if it can't hold 30 either does the picture get softer. Between 30 and 60 some frames show twice as long as others, which looks like stuttering.
// The two steps of effects in lens.js are levels above the sharpest, so they go first when 30 can't be held.
// Every softening is checked: one that runs no better is undone, as the time is going somewhere else. Now and then 60 is tried again.
const LEVELS = [{ scale: 0.55, detail: 0.45 }, { scale: 0.7, detail: 0.45 }, { scale: 0.85, detail: 0.5 }, { scale: 1, detail: 0.5 }, { scale: 1.15, detail: 0.6 }, { scale: 1.3, detail: 0.8 }, { scale: 1.6, detail: 1 }, { scale: 2, detail: 1 }];
const WINDOW = 1, SLOW = 0.12, UNEVEN = 0.045; // the last two are shares of frames that miss a screen refresh

export class Quality {
  constructor(renderer, lens = null) {
    this.renderer = renderer; this.lens = lens; this.level = 0; this.fps = 0; this.half = false; this.before = 0; this.settle = 0; this.trial = null; this.allow = 0; this.failed = {}; this.raw = 0; this.wait = 60; this.since = 0; // when each level proved too slow, and how often
    this.phone = matchMedia('(pointer: coarse)').matches; this.#clear(); this.level = this.top();
    renderer.shadowMap.autoUpdate = false;
  }

  get scale() { return LEVELS[Math.min(this.level, this.#sharp())].scale; }
  get detail() { return LEVELS[Math.min(this.level, this.#sharp())].detail; }
  get rich() { return this.lens ? Math.max(0, this.level - this.#sharp()) : 0; }

  /** The sharpest level this screen can show, and the best one: that with every effect on. */
  top() { return this.#sharp() + (this.lens ? 2 : 0); }
  #sharp() { let i = 0; while (i < LEVELS.length - 1 && LEVELS[i + 1].scale <= Math.max(1, devicePixelRatio)) i++; return i; }

  apply(camera) {
    if (this.lens) this.lens.rich = this.rich;
    this.renderer.setPixelRatio(this.scale); this.renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }

  /** False if this screen refresh should be skipped: a device that can't hold 60 gets an even 30 instead. ms is the time since the last frame. */
  ready(ms) { if (this.half) this.raw = Math.max(this.raw * 0.98, ms < 29 ? 1 : 0); return !this.half || ms > 29; } // raw: whether this screen still refreshes faster than 30 times a second

  #clear() { this.frames = this.spent = this.late = 0; this.good = this.bad = this.rough = 0; }
  #window() { this.frames = this.spent = this.late = 0; }
  #go(level, camera) { this.level = Math.min(this.top(), Math.max(0, level)); this.#clear(); this.settle = 0.4; this.apply(camera); }
  #fail(level) { const f = (this.failed[level] ??= { times: 0 }); f.times++; f.at = performance.now(); }
  #blocked(level) { const f = this.failed[level]; return f && performance.now() - f.at < Math.min(240, 20 * 3 ** (f.times - 1)) * 1000; } // 20 s, 1 min, 3 min, then every 4

  /** Call once a frame with the real time it took, in seconds. */
  frame(dt, camera) {
    this.renderer.shadowMap.needsUpdate = true;
    const goal = this.half ? 1 / 30 : 1 / 60, spike = dt > goal * 2.4 && this.before < goal * 1.6; this.before = dt;
    if (this.settle > 0) { this.settle -= dt; return; } // changing size is slow in itself
    if (dt > 0.25 || spike) return; // one long frame is something loading, not the picture
    this.frames++; this.spent += dt; if (dt > goal * 1.4) this.late++;
    if (this.spent < WINDOW) return;
    const ms = (this.spent / this.frames) * 1000, share = this.late / this.frames; this.fps = Math.round(1000 / ms); this.count = this.frames; this.#window();
    this.#judge(ms, share, camera);
  }

  #judge(ms, share, camera) {
    if (!this.half) { // sharpest picture at 60, or an even 30
      if (this.level < this.top()) return this.#go(this.top(), camera);
      this.bad = share > SLOW ? this.bad + 1 : 0; this.rough = share > UNEVEN ? this.rough + 1 : 0;
      if (this.bad >= 2 || share > 0.5 || this.rough >= 6) this.#halve(camera); return;
    }
    if (this.raw > 0.5 && this.level === this.top() && share < UNEVEN && !this.trial && (this.since += (ms * this.count) / 1000) > this.wait) { this.half = false; this.wait *= 4; this.#go(this.level, camera); return; }
    const t = this.trial; if (t) { // is the last change worth keeping?
      t.share += share; t.ms += ms; if (++t.n < 3 && !(t.up && share > SLOW * 2)) return; const s = t.share / t.n, m = t.ms / t.n; this.trial = null; this.good = 0;
      if (t.up) { if (s > Math.max(UNEVEN, t.was + 0.03)) { this.#fail(this.level); this.#go(t.from, camera); } return; }
      if (s < SLOW && s < t.was * 0.67) return this.#fail(t.from); // it helped
      if (t.was < SLOW) { this.allow = t.was * 1.5; this.#go(t.from, camera); return; } // the odd late frame comes from elsewhere: keep the sharper picture
      if (m < t.took * 0.96) return this.#lower(s, m, camera); // better, but not there yet
      if (this.level > 0) { this.trial = { from: t.from, was: s, took: m, share: 0, ms: 0, n: 0 }; this.#go(0, camera); return; } // sharpness hardly matters here, so see if the lowest is enough
      return;
    }
    if (share > SLOW) { this.good = 0; if (++this.bad >= 2 || share > 0.5) this.#lower(share, ms, camera); return; }
    this.bad = 0; if (share > Math.max(UNEVEN, this.allow)) { this.good = 0; if (++this.rough >= 4) this.#lower(share, ms, camera); return; }
    this.rough = 0; if (++this.good >= 4 && this.level < this.top() && !this.#blocked(this.level + 1)) { this.trial = { up: true, from: this.level, was: share, share: 0, ms: 0, n: 0 }; this.#go(this.level + 1, camera); }
  }

  #lower(share, ms, camera) {
    if (this.level === 0) { this.allow = share * 1.5; return; }
    this.trial = { from: this.level, was: share, took: ms, share: 0, ms: 0, n: 0 }; this.#go(this.level - 1, camera);
  }
  #halve(camera) { this.half = true; this.raw = this.since = 0; this.failed = {}; this.allow = 0; this.#go(this.top(), camera); }
}
