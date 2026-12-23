// What the hero can do in the air besides swinging: dives, flips, running along walls, and a tug on the strand for a burst of speed.
// Each function moves the hero a little and tells hero.on() what happened; style.js turns that into points.
const MOST = 44; // the fastest anything here may push the hero over the ground, in m/s
const FLIPS = {
  front: { name: 'Front flip', time: 0.6, turns: [1, 0, 0] }, double: { name: 'Double front flip', time: 0.95, turns: [2, 0, 0] }, back: { name: 'Backflip', time: 0.62, turns: [-1, 0, 0] },
  left: { name: 'Side flip', time: 0.62, turns: [0, 0, -1] }, right: { name: 'Side flip', time: 0.62, turns: [0, 0, 1] }, spin: { name: 'Corkscrew', time: 0.7, turns: [0, 2, 0] },
};

export class Stunts {
  constructor(hero) { this.h = hero; this.charge = 1; this.room = 3; this.grip = 1.8; this.clear(); }
  /** charge: tugs in hand, up to room. grip: seconds of wall running. */
  clear() { this.flip = null; this.dive = 0; this.wall = null; this.stamina = this.grip; this.rest = 0; this.held = 0; this.skimmed = false; this.kick = 0; this.steep = 0; this.fell = 0; this.lately = 0; }
  earn(n = 1) { this.charge = Math.min(this.room, this.charge + n); }

  /** Speed the hero up over the ground along (x, z), without passing the limit. */
  #rush(x, z, more) { const { vel } = this.h, now = Math.hypot(vel.x, vel.z), room = Math.max(0, MOST - now), k = Math.min(more, room); vel.x += x * k; vel.z += z * k; }

  /** The trick button: tap for a flip, hold to dive, or tug the strand while swinging. ax, az: the way ahead. */
  button(dt, wish, held, pressed, ax, az) {
    const h = this.h, { vel, pos, gear, world } = h; this.kick = Math.max(0, this.kick - dt * 1.6); this.rest = Math.max(0, this.rest - dt); this.lately = Math.max(0, this.lately - dt);
    if (h.grounded) { this.stamina = this.grip; this.dive = 0; this.held = 0; return; }
    if (gear.line) {
      this.dive = 0; this.held = 0; this.stamina = this.grip;
      if (pressed) { if (this.charge >= 1) { this.charge--; this.#rush(ax, az, 11); vel.y = Math.max(vel.y, -8); this.kick = 1; h.on('boost', 1); } else h.on('empty', 1); }
      return;
    }
    if (pressed) this.held = 1e-4;
    if (this.held > 0) {
      if (held) this.held += dt; else { if (this.held < 0.22 && !this.flip && !this.wall) this.#start(wish); this.held = 0; }
    }
    const down = pos.y - world.floorAt(pos.x, pos.z, pos.y), want = this.held > 0.22 && !this.flip && !this.wall && down > Math.max(5, -vel.y * 0.3);
    if (want) { if (!this.dive) { h.on('dive', 1); this.steep = 0; } this.dive += dt; this.fell = this.dive; this.lately = 0.7; this.steep = Math.max(this.steep, -vel.y); vel.y -= 26 * dt; this.#rush(ax, az, 9 * dt); } else if (this.dive) { this.dive = 0; if (!held) this.held = 0; }
  }

  #start(wish) {
    const h = this.h, f = wish.x * Math.sin(h.heading) + wish.z * Math.cos(h.heading), s = wish.x * -Math.cos(h.heading) + wish.z * Math.sin(h.heading), high = h.pos.y - h.world.floorAt(h.pos.x, h.pos.z, h.pos.y);
    const kind = Math.hypot(f, s) < 0.3 ? 'spin' : Math.abs(s) > Math.abs(f) ? (s > 0 ? 'right' : 'left') : f < 0 ? 'back' : h.vel.y > 5 && high > 14 ? 'double' : 'front';
    this.flip = { ...FLIPS[kind], t: 0 }; h.vel.y = Math.max(h.vel.y, h.vel.y * 0.5 + 2.5); h.on('flip', 1); // a little float, so there is time to finish
  }
  /** How far through the flip, 0 to 1. */
  get turn() { const f = this.flip; return f ? Math.min(1, f.t / f.time) : 0; }
  /** A flip that is cut short counts if it was nearly round. Landing any earlier is a stumble. */
  end(landed) {
    const f = this.flip; if (!f) return false; this.flip = null; const h = this.h;
    if (f.t / f.time > 0.78) { h.on('trick', 1, f.name); return false; }
    if (landed) h.on('botch', 1); return landed;
  }
  spin(dt) { if (this.flip && (this.flip.t += dt) >= this.flip.time) this.end(false); }

  /** A strand has just caught. A fall that was a dive swings out faster; a thumb gets a moment to move from one button to the other. */
  caught(ax, az) { const { fell, steep } = this, dived = this.lately > 0 ? fell : 0; this.lately = 0; this.end(false); this.wall = null; this.skimmed = false; this.dive = 0; this.held = 0; if (dived > 0.3 && steep > 16) { this.#rush(ax, az, Math.min(9, steep * 0.2)); this.kick = 0.8; this.h.on('catch', Math.min(1, steep / 45)); } }
  /** Let go at a good moment: going up at a fair slope, with speed. */
  loosed(age, flat, up) { this.rest = 0.25; const s = Math.atan2(up, flat); if (age > 0.7 && flat > 15 && s > 0.38 && s < 1) { this.h.vel.x *= 1.04; this.h.vel.z *= 1.04; this.h.on('clean', 1); } }
  /** The bottom of a swing, right down by the street. */
  skim() { const h = this.h, l = h.gear.line; if (!l || this.skimmed || Math.hypot(h.vel.x, h.vel.z) < 19) return; if (h.pos.y - h.world.floorAt(h.pos.x, h.pos.z, h.pos.y) < 3.4) { this.skimmed = true; h.on('skim', 1); } }

  /** Hit a wall at a shallow angle in the air: run along it. n points out of the wall. */
  touch(n, wish) {
    const h = this.h, { vel, pos, world } = h; if (this.wall || this.rest > 0 || this.stamina < 0.3 || h.gear.line || h.grounded || h.over || h.move || this.dive || this.flip) return;
    let x = -n.z, z = n.x, along = vel.x * x + vel.z * z; if (along < 0) { x = -x; z = -z; along = -along; }
    if (along < 8 || vel.y > 9 || vel.y < -20 || wish.x * x + wish.z * z < 0.35 || pos.y - world.floorAt(pos.x, pos.z, pos.y) < 1.8 || !this.#beside(n)) return;
    this.wall = { x: n.x, z: n.z, dx: x, dz: z, speed: Math.min(MOST, along + 1), t: 0 }; vel.y = Math.max(vel.y * 0.35, 3.2); this.held = 0; h.on('wall', 1);
  }
  /** A wall close beside the way we are going, near enough to step onto. */
  reach(wish) {
    const h = this.h, { vel, pos } = h, flat = Math.hypot(vel.x, vel.z); if (h.grounded || h.gear.line || this.wall || this.rest > 0 || flat < 8 || this.dive || this.flip) return; const from = { x: pos.x, y: pos.y + 1, z: pos.z };
    for (const s of [1, -1]) { const hit = h.world.raycast(from, { x: (-vel.z / flat) * s, y: 0, z: (vel.x / flat) * s }, 1.15); if (hit && !hit.normal.y) this.touch(hit.normal, wish); }
  }
  #beside(n) { const { pos, world } = this.h; return [0.5, 1.4].every((y) => world.isSolid(pos.x - n.x * 1.3, pos.z - n.z * 1.3, pos.y + y)); }

  /** Before moving. Returns true while the wall is doing the carrying. */
  run(dt, wish, jumped) {
    const h = this.h, w = this.wall, { vel } = h; if (!w) return false;
    const leave = (hop, out) => { this.wall = null; this.rest = 0.35; vel.x = w.dx * w.speed + w.x * out; vel.z = w.dz * w.speed + w.z * out; vel.y = Math.max(vel.y, hop); h.air = Math.max(h.air, 0.2); };
    if (jumped) { leave(10.5, 7); h.pose.tuck = 0.6; h.on('leap', 1); return false; }
    if (h.gear.line || h.grounded) { this.wall = null; return false; }
    w.t += dt; this.stamina -= dt; if (this.stamina <= 0 || wish.x * w.x + wish.z * w.z > 0.6 || wish.lengthSq() < 0.05) { leave(0, 2.5); return false; }
    if (!this.#beside(w)) { leave(4.5, 0.5); return false; } // ran out of wall: carry on past the corner
    w.speed = w.speed > 13 ? w.speed - 2 * dt : Math.min(13, w.speed + 5 * dt); vel.x = w.dx * w.speed - w.x * 2; vel.z = w.dz * w.speed - w.z * 2; vel.y -= 6.5 * dt; return true;
  }
  /** After moving: follow the wall round gentle bends. */
  hug(n) { const w = this.wall; if (!w || !n) return; const k = w.dx * -n.z + w.dz * n.x, s = Math.sign(k) || 1; if (Math.abs(k) < 0.75) { w.speed *= 0.5; this.wall = null; this.rest = 0.35; return; } w.x = n.x; w.z = n.z; w.dx = -n.z * s; w.dz = n.x * s; }
}
