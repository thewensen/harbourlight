// Aims for a steady 60 frames a second by trading detail first, then sharpness. A steady rate matters more than a sharp picture:
// anything between 30 and 60 shows some frames twice as long as others, which looks like stuttering.
// Every change is checked: a softer picture that runs no better is undone, as the time is going somewhere else.
const LEVELS = [{ scale: 0.55, detail: 0.45 }, { scale: 0.7, detail: 0.45 }, { scale: 0.85, detail: 0.5 }, { scale: 1, detail: 0.5 }, { scale: 1.15, detail: 0.6 }, { scale: 1.3, detail: 0.8 }, { scale: 1.6, detail: 1 }, { scale: 2, detail: 1 }];
const START = 5, WINDOW = 1, SLOW = 0.12, UNEVEN = 0.045; // the last two are shares of frames that miss a screen refresh

export class Quality {
  constructor(renderer) {
    this.renderer = renderer; this.level = START; this.fps = 0; this.half = false; this.before = 0; this.settle = 0; this.trial = null; this.allow = 0; this.failed = {}; // when each level proved too slow, and how often
    this.phone = matchMedia('(pointer: coarse)').matches; this.#clear(); this.level = Math.min(START, this.top());
    renderer.shadowMap.autoUpdate = false;
  }

  get scale() { return LEVELS[this.level].scale; }
  get detail() { return LEVELS[this.level].detail; }

  top() { let i = 0; while (i < LEVELS.length - 1 && LEVELS[i + 1].scale <= Math.max(1, devicePixelRatio)) i++; return i; }

  apply(camera) {
    this.renderer.setPixelRatio(this.scale); this.renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }

  /** False if this screen refresh should be skipped: a device that can't hold 60 gets an even 30 instead. ms is the time since the last frame. */
  ready(ms) { return !this.half || ms > 29; }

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
    const ms = (this.spent / this.frames) * 1000, share = this.late / this.frames; this.fps = Math.round(1000 / ms); this.#window();
    this.#judge(ms, share, camera);
  }

  #judge(ms, share, camera) {
    const t = this.trial; if (t) { // is the last change worth keeping?
      t.share += share; t.ms += ms; if (++t.n < 3 && !(t.up && share > SLOW * 2)) return; const s = t.share / t.n, m = t.ms / t.n; this.trial = null; this.good = 0;
      if (t.up) { if (s > Math.max(UNEVEN, t.was + 0.03)) { this.#fail(this.level); this.#go(t.from, camera); } return; }
      if (s < SLOW && s < t.was * 0.67) return this.#fail(t.from); // it helped
      if (t.was < SLOW) { this.allow = t.was * 1.5; this.#go(t.from, camera); return; } // the odd late frame comes from elsewhere: keep the sharper picture
      if (m < t.took * 0.96) return this.#lower(s, m, camera); // better, but not there yet
      if (this.level > 0) { this.trial = { from: t.from, was: s, took: m, share: 0, ms: 0, n: 0 }; this.#go(0, camera); return; } // sharpness hardly matters here, so see if the lowest is enough
      return this.#halve(camera);
    }
    if (share > SLOW) { this.good = 0; if (++this.bad >= 2 || share > 0.5) this.#lower(share, ms, camera); return; }
    this.bad = 0; if (share > Math.max(UNEVEN, this.allow)) { this.good = 0; if (++this.rough >= 4) this.#lower(share, ms, camera); return; }
    this.rough = 0; if (++this.good >= 4 && this.level < this.top() && !this.#blocked(this.level + 1)) { this.trial = { up: true, from: this.level, was: share, share: 0, ms: 0, n: 0 }; this.#go(this.level + 1, camera); }
  }

  #lower(share, ms, camera) {
    if (this.level === 0) { if (share > SLOW) this.#halve(camera); else this.allow = share * 1.5; return; }
    this.trial = { from: this.level, was: share, took: ms, share: 0, ms: 0, n: 0 }; this.#go(this.level - 1, camera);
  }
  #halve(camera) { if (this.half) return; this.half = true; this.failed = {}; this.allow = 0; this.#go(START, camera); }
}
