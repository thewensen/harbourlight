// Keeps the frame rate up on weak graphics chips by trading resolution and shadow updates.
const LEVELS = [{ scale: 0.5, shadow: 4 }, { scale: 0.62, shadow: 3 }, { scale: 0.75, shadow: 2 }, { scale: 0.88, shadow: 2 }, { scale: 1, shadow: 1 }, { scale: 1.3, shadow: 1 }, { scale: 1.6, shadow: 1 }, { scale: 2, shadow: 1 }];

export class Quality {
  constructor(renderer) {
    this.renderer = renderer; this.level = 4; this.frames = 0; this.spent = 0; this.good = 0; this.fps = 0; this.tick = 0;
    this.phone = matchMedia('(pointer: coarse)').matches; // shadows move at half rate there, which leaves room for a sharper picture
    this.failed = {}; // when each level last proved too slow
    renderer.shadowMap.autoUpdate = false;
  }

  get scale() { return LEVELS[this.level].scale; }

  top() { let i = 0; while (i < LEVELS.length - 1 && LEVELS[i + 1].scale <= Math.max(1, devicePixelRatio)) i++; return i; }

  apply(camera) {
    this.renderer.setPixelRatio(this.scale); this.renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }

  /** Call once a frame with the real time it took, in seconds. */
  frame(dt, camera) {
    this.renderer.shadowMap.needsUpdate = this.tick++ % Math.max(this.phone ? 2 : 1, LEVELS[this.level].shadow) === 0;
    if (dt > 0.5) return; // tab was in the background
    this.frames++; this.spent += dt;
    if (this.spent < 1) return;
    const ms = (this.spent / this.frames) * 1000, now = performance.now();
    this.fps = Math.round(1000 / ms); this.frames = this.spent = 0;
    if (ms > 24 && this.level > 0) { this.failed[this.level] = now; this.level = Math.max(0, this.level - (ms > 45 ? 2 : 1)); this.good = 0; this.apply(camera); }
    else if (ms < 18.5 && ++this.good >= 4 && this.level < this.top() && !(now - this.failed[this.level + 1] < 60000)) { this.level++; this.good = 0; this.apply(camera); }
    else if (ms >= 18.5) this.good = 0;
  }
}
