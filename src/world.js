// Solid geometry of the city: what you can stand on, bump into, and (later) attach a swing line to.
// Pure maths with no rendering, so it also runs under Node for tests. Units are metres; y is up.

const CELL = 25;
const STEP = 0.5; // ledges up to this high are walked over

export function insideRings(rings, x, z) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const zi = r[i + 1], zj = r[j + 1];
      if (zi > z !== zj > z && x < ((r[j] - r[i]) * (z - zi)) / (zj - zi) + r[i]) inside = !inside;
    }
  }
  return inside;
}

export function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
  return a / 2;
}

function boundsOf(rings) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < rings[0].length; i += 2) {
    b[0] = Math.min(b[0], rings[0][i]); b[1] = Math.min(b[1], rings[0][i + 1]);
    b[2] = Math.max(b[2], rings[0][i]); b[3] = Math.max(b[3], rings[0][i + 1]);
  }
  return b;
}

export class World {
  /** height(x, z) gives the ground level; the default is a flat world. */
  constructor(height = () => 0) {
    this.height = height;
    this.cells = new Map();
    this.land = [];
    this.bounds = [-Infinity, -Infinity, Infinity, Infinity];
  }

  #cell(i, j, make) {
    const key = i * 4096 + j;
    let c = this.cells.get(key);
    if (!c && make) this.cells.set(key, (c = { prisms: [], edges: [], decks: [], hollows: [] }));
    return c;
  }

  #spread(x0, z0, x1, z1, visit) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) visit(this.#cell(i, j, true));
  }

  addLand(rings) {
    this.land.push({ rings, box: boundsOf(rings) });
  }

  /** An area of land that sits lower, such as a road between kerbs, or higher if depth is negative. */
  addHollow(rings, depth) {
    this.#spread(...boundsOf(rings), (c) => c.hollows.push({ rings, depth }));
  }

  /** A vertical solid between heights base and top. */
  addPrism(rings, base, top, thin = false) {
    const prism = { rings, base, top, thin };
    this.#spread(...boundsOf(rings), (c) => c.prisms.push(prism));
    rings.forEach((r, k) => {
      const sign = (ringArea(r) > 0 ? 1 : -1) * (k ? -1 : 1);
      for (let i = 0; i < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[(i + 2) % r.length], bz = r[(i + 3) % r.length];
        const d = Math.hypot(bx - ax, bz - az);
        if (d < 1e-6) continue;
        const edge = { prism, ax, az, bx, bz, nx: ((bz - az) / d) * sign, nz: (-(bx - ax) / d) * sign };
        this.#spread(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.edges.push(edge));
      }
    });
  }

  /** A trunk or pole. It blocks the player but not rays, so the camera isn't knocked about. */
  addPost(x, z, r, top) { const h = this.height(x, z); this.addPrism([[x - r, z, x, z - r, x + r, z, x, z + r]], h - 1, h + top, true); }

  /** A sloping walkable strip between two points, such as one length of a flyover. */
  addDeck(ax, ay, az, bx, by, bz, width) {
    const w = width / 2, deck = { ax, ay, az, bx, by, bz, w };
    this.#spread(Math.min(ax, bx) - w, Math.min(az, bz) - w, Math.max(ax, bx) + w, Math.max(az, bz) + w, (c) => c.decks.push(deck));
  }

  isLand(x, z) {
    return this.land.some(({ rings, box }) => x >= box[0] && x <= box[2] && z >= box[1] && z <= box[3] && insideRings(rings, x, z));
  }

  isSolid(x, z, y = this.height(x, z) + 1) {
    const c = this.#cell(Math.floor(x / CELL), Math.floor(z / CELL));
    return !!c && c.prisms.some((p) => p.base <= y && p.top > y && insideRings(p.rings, x, z));
  }

  /** Height of the highest surface under feet at height y, or -Infinity over water. */
  floorAt(x, z, y) {
    const g = this.height(x, z);
    let best = y > g - 3 && this.isLand(x, z) ? g : -Infinity;
    const c = this.#cell(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!c) return best;
    if (best === g) for (const h of c.hollows) if (insideRings(h.rings, x, z)) { best = g - h.depth; break; }
    for (const p of c.prisms) if (p.top <= y + STEP && p.top > best && insideRings(p.rings, x, z)) best = p.top;
    for (const d of c.decks) {
      const dx = d.bx - d.ax, dz = d.bz - d.az, l2 = dx * dx + dz * dz;
      const t = Math.min(1, Math.max(0, ((x - d.ax) * dx + (z - d.az) * dz) / l2));
      if (Math.hypot(x - d.ax - dx * t, z - d.az - dz * t) > d.w) continue;
      const h = d.ay + (d.by - d.ay) * t;
      if (h <= y + 1.1 && h > best) best = h;
    }
    return best;
  }

  /** What the ground is at a point: 'water', 'road' or 'path'. */
  kind(x, z) {
    if (!this.isLand(x, z)) return 'water';
    return this.#cell(Math.floor(x / CELL), Math.floor(z / CELL))?.hollows.some((h) => h.depth > 0 && insideRings(h.rings, x, z)) ? 'road' : 'path';
  }

  /** Push an upright capsule out of walls. Mutates pos {x,y,z}; returns the last wall normal hit, or null. */
  pushOut(pos, radius, height) {
    let hit = null;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const seen = new Set();
      for (let i = Math.floor((pos.x - radius) / CELL); i <= Math.floor((pos.x + radius) / CELL); i++)
        for (let j = Math.floor((pos.z - radius) / CELL); j <= Math.floor((pos.z + radius) / CELL); j++)
          for (const e of this.#cell(i, j)?.edges ?? []) {
            if (seen.has(e) || e.prism.top <= pos.y + STEP || e.prism.base >= pos.y + height) continue;
            seen.add(e);
            const dx = e.bx - e.ax, dz = e.bz - e.az;
            const t = Math.min(1, Math.max(0, ((pos.x - e.ax) * dx + (pos.z - e.az) * dz) / (dx * dx + dz * dz)));
            const ox = pos.x - e.ax - dx * t, oz = pos.z - e.az - dz * t, d = Math.hypot(ox, oz);
            if (d >= radius - 1e-6) continue;
            const behind = ox * e.nx + oz * e.nz < 0 && t > 0 && t < 1;
            const nx = behind || d < 1e-6 ? e.nx : ox / d, nz = behind || d < 1e-6 ? e.nz : oz / d;
            const push = behind ? radius + d : radius - d;
            pos.x += nx * push; pos.z += nz * push;
            hit = { x: nx, z: nz };
            moved = true;
          }
      if (!moved) break;
    }
    return hit;
  }

  /**
   * First solid surface along a ray (dir must be unit length). Used by the camera now;
   * it is also the anchor test a swinging move needs.
   */
  raycast(o, dir, maxDist) {
    let best = null;
    const take = (t, nx, ny, nz) => { if (t >= 0 && t <= maxDist && (!best || t < best.distance)) best = { distance: t, normal: { x: nx, y: ny, z: nz } }; };
    for (let t = 0, last = 0; t <= maxDist; last = t, t += 2) { // march down to the hills
      const above = (q) => o.y + dir.y * q - this.height(o.x + dir.x * q, o.z + dir.z * q);
      if (above(t) >= 0 || !this.isLand(o.x + dir.x * t, o.z + dir.z * t)) continue;
      let lo = last, hi = t; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (above(m) < 0) hi = m; else lo = m; }
      take(lo, 0, 1, 0); break;
    }
    let i = Math.floor(o.x / CELL), j = Math.floor(o.z / CELL), t = 0;
    const si = Math.sign(dir.x), sj = Math.sign(dir.z);
    const next = (p, d, k) => (d > 0 ? ((k + 1) * CELL - p) / d : d < 0 ? (k * CELL - p) / d : Infinity);
    while (t <= maxDist && !(best && best.distance < t)) {
      const c = this.#cell(i, j);
      if (c) {
        for (const e of c.edges) {
          if (e.prism.thin) continue;
          const ex = e.bx - e.ax, ez = e.bz - e.az, det = dir.x * ez - dir.z * ex;
          if (Math.abs(det) < 1e-9) continue;
          const qx = e.ax - o.x, qz = e.az - o.z;
          const s = (qx * ez - qz * ex) / det, u = (qx * dir.z - qz * dir.x) / det;
          const y = o.y + dir.y * s;
          if (s >= 0 && u >= 0 && u <= 1 && y >= e.prism.base && y <= e.prism.top) take(s, e.nx, 0, e.nz);
        }
        if (dir.y < 0) for (const p of c.prisms) {
          if (p.thin) continue;
          const s = (p.top - o.y) / dir.y;
          if (s >= 0 && s <= maxDist && insideRings(p.rings, o.x + dir.x * s, o.z + dir.z * s)) take(s, 0, 1, 0);
        }
      }
      const ti = next(o.x, dir.x, i), tj = next(o.z, dir.z, j);
      if (ti === Infinity && tj === Infinity) break;
      if (ti < tj) { i += si; t = ti; } else { j += sj; t = tj; }
    }
    if (best) best.point = { x: o.x + dir.x * best.distance, y: o.y + dir.y * best.distance, z: o.z + dir.z * best.distance };
    return best;
  }

  /** Nearest open spot on land around a point, for placing the hero or a beacon. */
  openSpot(x, z, clearance = 1.5) {
    for (let r = 0; r < 120; r += 2)
      for (let k = 0; k < Math.max(1, r * 2); k++) {
        const a = (k / Math.max(1, r * 2)) * Math.PI * 2, p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }; p.y = this.height(p.x, p.z);
        if (!this.isLand(p.x, p.z) || this.isSolid(p.x, p.z)) continue;
        if (!this.pushOut({ ...p }, clearance, 2)) return p;
      }
    return { x, y: this.height(x, z), z };
  }
}
