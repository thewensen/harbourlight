// Getting over things by hand: vaulting a wall or bench on the run, and pulling up onto a ledge that is just in reach.
// Each finder returns a short path { kind, t, time, from, mid, to, dir, out } that the hero follows, or null.

const CLEAR = [0.35, 1, 1.7]; // heights up the body that must be free

const free = (world, x, z, y) => CLEAR.every((h) => !world.isSolid(x, z, y + h));
/** A spot to stand on, with elbow room. */
const stands = (world, x, z, y) => { if (!free(world, x, z, y)) return false; const p = { x, y: y + 0.1, z }; world.pushOut(p, 0.4, 1.7); return Math.hypot(p.x - x, p.z - z) < 0.3; };

/** The top of whatever is in the way at (x, z), between two heights, or null if there is nothing or no top. */
function topOf(world, x, z, low, high) {
  if (world.isSolid(x, z, high + 0.05)) return null;
  for (let y = high; y > low; y -= 0.1) if (world.isSolid(x, z, y)) { let a = y, b = y + 0.1; for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (world.isSolid(x, z, m)) a = m; else b = m; } return b; }
  return null;
}

/** Running at something between knee and chest height: over it if it is thin, onto it if not. Never off the edge of a roof. */
export function findVault(world, pos, dx, dz, speed) {
  const reach = 0.65 + speed * 0.07; let front = 0, top = null;
  for (let d = 0.45; d <= reach && top === null; d += 0.15) { top = topOf(world, pos.x + dx * d, pos.z + dz * d, pos.y + 0.45, pos.y + 1.4); front = d; }
  if (top === null || !free(world, pos.x, pos.z, top - 0.3)) return null;
  let far = front; while (far < front + 1.6 && world.isSolid(pos.x + dx * far, pos.z + dz * far, top - 0.12)) far += 0.1;
  const thin = far < front + 1.6, end = thin ? far + 0.6 : front + 0.55, x = pos.x + dx * end, z = pos.z + dz * end;
  const y = thin ? world.floorAt(x, z, top + 0.1) : world.floorAt(x, z, top + 0.2);
  if (y < pos.y - 2.5 || !stands(world, x, z, y)) return null;
  const mid = (front + (thin ? far : end)) / 2; if (!free(world, pos.x + dx * mid, pos.z + dz * mid, top)) return null;
  return clear(world, { kind: thin ? 'vault' : 'step', t: 0, time: end / Math.max(5.2, speed * 0.9), from: { x: pos.x, y: pos.y, z: pos.z }, top, to: { x, y: thin ? Math.max(y, pos.y - 0.5) : y, z }, dir: { x: dx, z: dz }, out: Math.max(4.5, speed * 0.92) });
}

/** In the air against a wall whose edge is within arm's reach: up and over it. */
export function findLedge(world, pos, dx, dz, speed) {
  let top = null, front = 0;
  for (let d = 0.45; d <= 0.95 && top === null; d += 0.25) { top = topOf(world, pos.x + dx * d, pos.z + dz * d, pos.y + 0.5, pos.y + 2.15); front = d; }
  if (top === null) return null;
  for (let y = pos.y + 0.4; y < top + 1.7; y += 0.4) if (world.isSolid(pos.x, pos.z, y)) return null; // nothing overhead
  const x = pos.x + dx * (front + 0.45), z = pos.z + dz * (front + 0.45), y = world.floorAt(x, z, top + 0.2);
  if (y < top - 0.7 || !stands(world, x, z, y)) return null;
  return clear(world, { kind: 'ledge', t: 0, time: 0.26 + (top - pos.y) * 0.15, from: { x: pos.x, y: pos.y, z: pos.z }, top, to: { x, y, z }, dir: { x: dx, z: dz }, out: Math.min(5, Math.max(2.5, speed * 0.6)) });
}

const smooth = (u) => u * u * (3 - 2 * u);

/** Rehearse a move, and give it up if the body would pass through something beside or beyond the obstacle. */
function clear(world, m) { const p = { x: 0, y: 0, z: 0 }; for (let i = 0; i < 32; i++) { follow(m, m.time / 32, p); if (world.isSolid(p.x, p.z, p.y + 0.9)) return null; } m.t = 0; return m; }

/** Move pos along the path. Returns true when it is finished. */
export function follow(m, dt, pos) {
  m.t = Math.min(m.time, m.t + dt); const u = m.t / m.time, { from: a, to: b } = m;
  if (m.kind === 'ledge') { const up = smooth(Math.min(1, u / 0.72)), on = smooth(Math.max(0, (u - 0.55) / 0.45)); pos.y = a.y + (m.top + 0.03 - a.y) * up + (b.y - m.top - 0.03) * on; pos.x = a.x + (b.x - a.x) * on; pos.z = a.z + (b.z - a.z) * on; }
  else { const lift = Math.max(0, m.top + 0.05 - (a.y + b.y) / 2); pos.x = a.x + (b.x - a.x) * u; pos.z = a.z + (b.z - a.z) * u; pos.y = a.y + (b.y - a.y) * u + lift * (m.kind === 'step' ? Math.sin(Math.PI * Math.min(1, u * 1.1)) * 0.55 : Math.sin(Math.PI * u) ** 0.7); }
  return m.t >= m.time;
}
