// Runs in the page: a simple pilot that flies a courier run from parcel to door, to prove that every run can be finished.
window.pilot = (job, watch) => {
  const { hero: h, world: w, input: I, step, follow, jobs: J } = game, t = I.touch;
  I.enabled = true; if (J.job !== job) J.begin(job); let best = 1e9, stuck = 0, aim = null, dodge = 0, side = 1;
  for (let i = 0; i < 12000 && J.goal; i++) {
    const g = J.goal, far = Math.hypot(g.x - h.pos.x, g.z - h.pos.z), line = h.gear.line, speed = Math.hypot(h.vel.x, h.vel.z);
    const fire = () => { if (!t.swing) { I.presses.add('Swing'); t.swing = true; } else if (!line && h.grounded) t.swing = false; };
    follow.yaw = Math.atan2(g.x - h.pos.x, g.z - h.pos.z); I.keys = new Set(['KeyW', 'ShiftLeft']); t.up = false;
    if (J.stage === 'run' && (g.pass || far >= 34)) { // along the street: grab when falling, let go on the way up
      if (!line && (h.grounded || (h.vel.y < -3 && h.pos.y - w.height(h.pos.x, h.pos.z) < 45))) fire();
      else if (line && h.vel.y > 5 && (h.pos.x - line.pivot.x) * Math.sin(h.heading) + (h.pos.z - line.pivot.z) * Math.cos(h.heading) > line.length * 0.45) t.swing = false;
    } else if (J.stage === 'run') { // near the door: winch up if below it, then drop in
      if (line) { t.up = h.pos.y < g.y + 7; if (h.pos.y >= g.y + 6 || (line.length < 3 && h.pos.y > g.y)) t.swing = false; }
      else if (h.pos.y < g.y - 0.6) fire(); else t.swing = false;
      const air = Math.max(0.15, (h.vel.y + Math.sqrt(Math.max(0, h.vel.y ** 2 + 48 * (h.pos.y - g.y)))) / 24);
      if (!line && h.pos.y > g.y + 1 && speed > Math.min(far / air, 30) + 1) follow.yaw = Math.atan2(-h.vel.x, -h.vel.z); // brake
    }
    if (line && h.gear.age > 3.5 && !t.up) t.swing = false;
    // no closer for two seconds: go round whatever is in the way, first one side, then the other, for longer each time
    if (aim !== g) { aim = g; best = 1e9; stuck = 0; dodge = 0; side = 1; } const gap = far + Math.abs(h.pos.y - g.y) * 0.5; if (gap < best - 0.5) { best = gap; stuck = 0; } else if (dodge <= 0 && ++stuck > 120) { side = side > 0 ? -side : 1 - side; dodge = 50 + 25 * Math.abs(side); stuck = 0; } if (dodge > 0) { dodge--; follow.yaw += Math.sign(side) * 1.5; }
    step(1 / 60); if (watch?.(i, J)) return null;
  }
  t.swing = t.up = false; I.keys.clear(); return J.end;
};
