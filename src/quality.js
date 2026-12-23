// Aims for a steady 60 frames a second by trading sharpness, detail and shadow updates. A steady rate matters more than a sharp picture:
// anything between 30 and 60 shows some frames twice as long as others, which looks like stuttering.
const LEVELS = [{ scale: 0.55, detail: 0.6, shadow: 2 }, { scale: 0.7, detail: 0.6, shadow: 1 }, { scale: 0.85, detail: 0.8, shadow: 1 }, { scale: 1, detail: 0.8, shadow: 1 }, { scale: 1.25, detail: 1, shadow: 1 }, { scale: 1.6, detail: 1, shadow: 1 }, { scale: 2, detail: 1, shadow: 1 }];
const START = 3, WINDOW = 0.8;

export class Quality {
  constructor(renderer) {
    this.renderer = renderer; this.level = START; this.frames = 0; this.spent = 0; this.late = 0; this.good = 0; this.bad = 0; this.fps = 0; this.tick = 0; this.half = false;
    this.phone = matchMedia('(pointer: coarse)').matches;
    this.failed = {}; // how many times each level has proved too slow, and when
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

  #go(level, camera) { this.level = Math.min(this.top(), Math.max(0, level)); this.good = this.bad = 0; this.settle = 0.4; this.apply(camera); }

  /** Call once a frame with the real time it took, in seconds. */
  frame(dt, camera) {
    this.renderer.shadowMap.needsUpdate = this.tick++ % LEVELS[this.level].shadow === 0;
    if (dt > 0.25) return; // tab was in the background, or something loaded
    if (this.settle > 0) { this.settle -= dt; return; } // changing size is slow in itself
    this.frames++; this.spent += dt; if (dt > (this.half ? 0.043 : 0.024)) this.late++;
    if (this.spent < WINDOW) return;
    const ms = (this.spent / this.frames) * 1000, goal = this.half ? 1000 / 30 : 1000 / 60, now = performance.now(), uneven = this.late > Math.max(1, this.frames * 0.035);
    this.fps = Math.round(1000 / ms); this.frames = this.spent = this.late = 0;
    if (ms > goal * 1.07 || uneven) {
      this.good = 0; if (++this.bad < 2 && ms < goal * 1.4) return; // one slow moment is not a trend
      if (this.level > 0) { const f = (this.failed[this.level] ??= { times: 0 }); f.times++; f.at = now; this.#go(this.level - (ms > goal * 1.6 ? 2 : 1), camera); }
      else if (!this.half && this.bad > 3) { this.half = true; this.failed = {}; this.#go(START, camera); }
    } else {
      this.bad = 0; const f = this.failed[this.level + 1];
      if (++this.good >= 6 && this.level < this.top() && !(f && now - f.at < 60000 * 3 ** f.times)) this.#go(this.level + 1, camera);
    }
  }
}
