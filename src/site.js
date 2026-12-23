// A small kit for modelling one real building by hand, in its own directions: roofs, gables, verandahs, windows and towers.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { facadeMaterial, mesh } from './city.js';
import { turned } from './heritage.js';
import { height } from './ground.js';

export const PAINT = { stone: '#c0a881', trim: '#d8c8a4', slate: '#4d535b', copper: '#6f9c88', glass: '#1d2329', cream: '#efe6cf' };
const { stone: STONE, trim: TRIM, slate: SLATE, glass: GLASS, cream: CREAM } = PAINT, SHINGLE = '#6d6156';
export const PLAIN = 9, BLOCKS = 7, BRICKS = 8; // wall textures in surface.js

/** Builds in a building's own frame: u along it, v across, turned by degrees. Corners go anticlockwise from u to v. */
export class Site {
  constructor(world, x, z, deg, kit) { Object.assign(this, { world, x, z, a: (deg * Math.PI) / 180, kit }); this.sin = Math.sin(this.a); this.cos = Math.cos(this.a); }
  xz(u, v) { return [this.x + this.sin * u + this.cos * v, this.z + this.cos * u - this.sin * v]; }
  P(u, y, v) { const [x, z] = this.xz(u, v); return [x, y, z]; }
  N(u, y, v) { return [this.sin * u + this.cos * v, y, this.cos * u - this.sin * v]; }
  /** The same place, turned a quarter: its u runs along this one's v. */
  side(u, v) { const [x, z] = this.xz(u, v); return new Site(this.world, x, z, (this.a * 180) / Math.PI + 90, this.kit); }
  ground(u, v) { return height(...this.xz(u, v)); }

  /** Everything drawn by make goes on with one texture, and is solid from base up when a base is given. */
  put(kind, make, base) {
    const s = this.kit, from = s.p.length; make(s);
    for (let i = from; i < s.p.length; i += 3) { const flat = Math.abs(s.n[i + 1]) > 0.8, l = Math.hypot(s.n[i], s.n[i + 2]) || 1; s.info.push(flat ? s.p[i] : (s.p[i] * s.n[i + 2] - s.p[i + 2] * s.n[i]) / l, flat ? s.p[i + 2] : s.p[i + 1], kind, 0.3); }
    if (base !== undefined) this.world.addRelief(s.p.slice(from), { base });
    return this;
  }

  box(u, y, v, l, h, w, hex, kind = PLAIN) { const [x, z] = this.xz(u, v); return this.put(kind, (s) => s.color(hex).box(x, y, z, w, h, l, this.a)); }
  solid(u, v, l, w, y0, y1) { this.world.addPrism([[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => this.xz(u + (a * l) / 2, v + (b * w) / 2))], y0, y1); return this; }

  /** A pitched roof with its ridge along u. hip pulls the ridge ends in; otherwise the ends are gables in wall. */
  roof(u, v, l, w, y, h, { hip = 0, hex = SLATE, wall = STONE, kind = BLOCKS, solid = true } = {}) {
    const L = l / 2, W = w / 2, R = L - hip, P = (a, b, k) => this.P(u + a, y + k, v + b), base = solid ? y - 0.6 : undefined;
    this.put(PLAIN, (s) => { s.color(hex); for (const e of [1, -1]) s.quad(P(-L, e * W, 0), P(L, e * W, 0), P(R, 0, h), P(-R, 0, h), this.N(0, W, e * h)); if (hip) for (const e of [1, -1]) s.tri(P(e * L, -W, 0), P(e * L, W, 0), P(e * R, 0, h), this.N(e * h, hip, 0)); }, base);
    if (!hip) this.put(kind, (s) => { s.color(wall); for (const e of [1, -1]) s.tri(P(e * L, -W, 0), P(e * L, W, 0), P(e * L, 0, h), this.N(e, 0, 0)); });
    return this;
  }

  /** Raised stone edges up both slopes of the gable at the end of a roof, and a moulding across its foot. */
  gable(u, v, w, y, h, { hex = TRIM, foot = true, thick = 0.5 } = {}) {
    const W = w / 2;
    this.put(PLAIN, (s) => {
      s.color(hex);
      for (const e of [1, -1]) {
        const A = (o, k) => this.P(u + o, y + k, v + e * W), B = (o, k) => this.P(u + o, y + h + k, v), t = thick;
        s.quad(A(-t, 0.35), A(t, 0.35), B(t, 0.45), B(-t, 0.45), this.N(0, W, e * h)); for (const o of [t, -t]) s.quad(A(o, -0.35), A(o, 0.35), B(o, 0.45), B(o, -0.35), this.N(o, 0, 0));
      }
    });
    if (foot) this.box(u, y - 0.45, v, thick * 2, 0.55, w + 0.5, hex);
    return this;
  }

  column(u, v, y, h, r = 0.28, hex = CREAM, n = 9) {
    const [x, z] = this.xz(u, v); this.world.addPrism([[x - r, z, x, z - r, x + r, z, x, z + r]], y - 0.4, y + h);
    return this.put(PLAIN, (s) => turned(s, x, y, z, [[r * 1.45, -0.4, hex], [r * 1.45, 0.25], [r, 0.3], [r * 0.84, h - 0.35], [r * 1.4, h - 0.3], [r * 1.4, h]], n));
  }

  /** A window or door on a wall facing (nu, nv): round, pointed or square headed, with a pale surround. */
  opening(u, v, nu, nv, y, w, h, head = 'round', { hex = GLASS, rim = TRIM, off = 0.05, bars = CREAM } = {}) {
    const R = w / 2, spring = head === 'square' ? h : h - (head === 'round' ? R : w * 0.85), n = this.N(nu, 0, nv), at = (a, k, o) => this.P(u - nv * a + nu * o, y + k, v + nu * a + nv * o);
    const outline = (g) => {
      const r = R + g, top = []; if (head === 'square') top.push([r, h + g], [-r, h + g]);
      else for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI; top.push(head === 'round' ? [Math.cos(t) * r, spring + Math.sin(t) * r] : (() => { const a = i <= 4 ? (i / 4) * 1.0472 : ((8 - i) / 4) * 1.0472, x = -r + 2 * r * Math.cos(a), k = 2 * r * Math.sin(a); return [i <= 4 ? x : -x, spring + k]; })()); }
      return [[-r, -g], [r, -g], ...top];
    };
    const fan = (s, g, o) => { const p = outline(g); for (let i = 1; i + 1 < p.length; i++) s.tri(at(...p[0], o), at(...p[i], o), at(...p[i + 1], o), n); };
    return this.put(PLAIN, (s) => {
      if (rim) { s.color(rim); fan(s, 0.2, off); } s.color(hex); fan(s, 0, off + 0.03);
      if (!bars) return; s.color(bars); const t = 0.045, o = off + 0.05;
      s.quad(at(-t, 0, o), at(t, 0, o), at(t, h - 0.05, o), at(-t, h - 0.05, o), n); for (let k = h * 0.3; k < spring + 0.1; k += h * 0.3) s.quad(at(-R, k - t, o), at(R, k - t, o), at(R, k + t, o), at(-R, k + t, o), n);
    });
  }

  /** A wheel window: stone tracery over dark glass. */
  rose(u, v, nu, nv, y, r) {
    const n = this.N(nu, 0, nv), at = (a, d, o) => this.P(u - nv * Math.cos(a) * d + nu * o, y + Math.sin(a) * d, v + nu * Math.cos(a) * d + nv * o);
    return this.put(PLAIN, (s) => {
      for (const [d, o, hex] of [[r * 1.16, 0.06, TRIM], [r, 0.1, GLASS], [r * 0.24, 0.16, TRIM]]) { s.color(hex); for (let i = 0; i < 24; i++) s.tri(at(0, 0, o), at((i / 24) * 6.2832, d, o), at(((i + 1) / 24) * 6.2832, d, o), n); }
      s.color(TRIM); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, b = 0.09 * r; s.quad(at(a - b * 0.9, r * 0.2, 0.14), at(a + b * 0.9, r * 0.2, 0.14), at(a + b * 0.35, r, 0.14), at(a - b * 0.35, r, 0.14), n); }
    });
  }

  pinnacle(u, v, y, r, h, hex = TRIM) { const [x, z] = this.xz(u, v); return this.put(PLAIN, (s) => turned(s, x, y, z, [[r, 0, hex], [r * 0.9, h * 0.35], [r * 1.15, h * 0.37], [0.04, h]], 6)); }

  /**
   * A verandah along v = edge, from u0 to u1, standing out by deep towards out (1 or -1). floors: height of each deck above
   * the ground, the last being the roof's edge. lattice: crossed rails upstairs instead of upright ones.
   */
  verandah(u0, u1, edge, out, deep, floors, { posts, hex = CREAM, r = 0.2, roof = SHINGLE, rise = 0.9, lattice = false, arches = false } = {}) {
    const l = u1 - u0, mid = (u0 + u1) / 2, v = edge + out * deep, n = posts ?? Math.max(2, Math.round(l / 3.1)), step = l / n, inner = edge + (out * deep) / 2;
    let g = -Infinity; for (let i = 0; i <= n; i++) g = Math.max(g, this.ground(u0 + i * step, v)); g += 0.12;
    this.box(mid, g - 1.2, inner, l + 0.5, 1.2, deep + 0.5, '#a89878').solid(mid, inner, l + 0.5, deep + 0.5, g - 1.2, g);
    let from = g;
    floors.forEach((f, k) => {
      const top = g + f, last = k === floors.length - 1;
      for (let i = 0; i <= n; i++) this.column(u0 + i * step, v - out * 0.25, from, top - from - 0.3, r, hex, 8);
      this.box(mid, top - 0.32, v - out * 0.25, l + 0.5, 0.34, 0.42, hex);
      if (arches) for (let i = 0; i < n; i++) this.arch(u0 + (i + 0.5) * step, v - out * 0.05, out, top - 0.32, step - r * 2, hex);
      if (!last) this.box(mid, top - 0.12, inner, l + 0.5, 0.16, deep + 0.2, '#8d8069').solid(mid, inner, l + 0.5, deep + 0.3, top - 0.32, top + 0.04);
      if (k) this.rails(u0, u1, v - out * 0.25, from, n, hex, lattice);
      from = top + (last ? 0 : 0.04);
    });
    const y = g + floors.at(-1), P = (u, h, w) => this.P(u, h, w);
    if (roof) this.put(PLAIN, (s) => { s.color(roof).quad(P(u0 - 0.5, y, v + out * 0.3), P(u1 + 0.5, y, v + out * 0.3), P(u1 + 0.5, y + rise, edge), P(u0 - 0.5, y + rise, edge), this.N(0, deep, out * rise)); }, y - 0.3);
    return this;
  }

  arch(u, v, out, y, w, hex) { // the solid corners of an arched opening, hung below a beam
    const R = w / 2, P = (a, k) => this.P(u + Math.cos(a) * R, y - (1 - Math.sin(a)) * R * 0.55 * k, v), n = this.N(0, 0, out);
    return this.put(PLAIN, (s) => { s.color(hex); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI, b = ((i + 1) / 8) * Math.PI; s.quad(P(a, 1), P(b, 1), P(b, 0), P(a, 0), n); } });
  }

  rails(u0, u1, v, y, n, hex, lattice) {
    this.box((u0 + u1) / 2, y + 0.92, v, u1 - u0, 0.09, 0.1, hex).solid((u0 + u1) / 2, v, u1 - u0, 0.12, y, y + 1); const step = (u1 - u0) / n, N = this.N(0, 0, 1);
    return this.put(PLAIN, (s) => { s.color(hex); const bar = (a, k, b, m) => { const l = Math.hypot(b - a, m - k), du = ((m - k) / l) * 0.035, dy = (-(b - a) / l) * 0.035; s.quad(this.P(a - du, y + k - dy, v), this.P(a + du, y + k + dy, v), this.P(b + du, y + m + dy, v), this.P(b - du, y + m - dy, v), N); };
      for (let i = 0; i < n; i++) { const a = u0 + i * step; if (lattice) { const w = step / 2; for (const c of [a, a + w]) { bar(c, 0.05, c + w, 0.92); bar(c, 0.92, c + w, 0.05); bar(c + w / 2, 0.05, c + w / 2, 0.92); } bar(a, 0.48, a + step, 0.48); } else for (let k = 0; k < 7; k++) bar(a + ((k + 0.5) * step) / 7, 0.05, a + ((k + 0.5) * step) / 7, 0.92); } });
  }

  /** A square bar between two points [u, y, v]. */
  strut(a, b, w = 0.2, hex = '#d9dbd8') {
    const A = new THREE.Vector3(...this.P(...a)), B = new THREE.Vector3(...this.P(...b)), d = B.clone().sub(A).normalize(), i = d.clone().cross(new THREE.Vector3(0.31, 0.9, 0.3)).normalize(), j = d.clone().cross(i), at = (P, k, l) => [P.x + (i.x * k + j.x * l) * w * 0.5, P.y + (i.y * k + j.y * l) * w * 0.5, P.z + (i.z * k + j.z * l) * w * 0.5];
    return this.put(PLAIN, (s) => { s.color(hex); for (const [k, l, m, n] of [[1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1], [1, -1, 1, 1]]) s.quad(at(A, k, l), at(A, m, n), at(B, m, n), at(B, k, l), [(i.x * (k + m) + j.x * (l + n)) / 2, (i.y * (k + m) + j.y * (l + n)) / 2, (i.z * (k + m) + j.z * (l + n)) / 2]); });
  }

  chimney(u, v, y, h = 2.6, hex = STONE, kind = BLOCKS) { this.box(u, y, v, 1.5, h, 0.9, hex, kind).box(u, y + h - 0.3, v, 1.8, 0.3, 1.2, TRIM); return this.solid(u, v, 1.5, 0.9, y - 1, y + h); }
}

export function lantern(f, u, v, y, r) { const [x, z] = f.xz(u, v); f.put(PLAIN, (s) => turned(s, x, y - 0.8, z, [[r, 0, TRIM], [r, 1.9], [r * 1.35, 2, SLATE], [r * 0.5, 3], [0.05, 4.6]], 8, 0.39), y - 1.4); }


/** Where a wall stands, walking in towards the middle from v. */
export function wallAt(f, u, v, e, reach = 5) { const y = f.ground(u, v) + 5; for (let k = reach; k > -6; k -= 0.1) if (f.world.isSolid(...f.xz(u, v + e * k), y)) return v + e * k; return null; }


/** Battlements and corner pinnacles round the top of a square tower. */
export function crown(f, u, v, w, y, h) {
  f.box(u, y - 0.1, v, w + 0.9, 0.5, w + 0.9, TRIM); const n = Math.round(w / 1.6);
  for (let i = 0; i < n; i++) { const k = -w / 2 + ((i + 0.5) * w) / n; for (const e of [1, -1]) f.box(u + k, y + 0.4, v + e * w * 0.5, w / n / 1.7, 1, 0.35, TRIM).box(u + e * w * 0.5, y + 0.4, v + k, 0.35, 1, w / n / 1.7, TRIM); }
  f.solid(u, v, w, w, y - 0.2, y + 0.4); for (const i of [1, -1]) for (const j of [1, -1]) f.pinnacle(u + i * w * 0.48, v + j * w * 0.48, y, 0.85, h);
}

/** Runs make(raise); raise(name, build) models the named building, if it is on the map, as one mesh. build gets (site, height of its flat roof). */
export function sites(world, scene, make) {
  const kits = [], material = facadeMaterial(); material.side = THREE.DoubleSide; // railings and arches are seen from both sides
  make((name, build) => { const y = world.roofs[name]; if (name && y === undefined) return; const kit = new Shape(); kits.push(kit); build((x, z, deg) => new Site(world, x, z, deg, kit), y); });
  for (const kit of kits) if (!kit.empty) { kit.infoSize = 4; mesh(kit, material, scene, { cast: true }); }
}

/** A pointed or domed cap over a square or round tower: profile is [radius, height] pairs, solid from the roof it stands on. */
export function cap(f, u, v, y, profile, n = 8, turn = 0) { const [x, z] = f.xz(u, v); return f.put(PLAIN, (s) => turned(s, x, y, z, profile, n, turn), y - 0.5); }

/** Battlements along a ring of points [x, z]. */
export function battlements(f, ring, y, hex, wide = 1, gap = 0.9) {
  return f.put(PLAIN, (s) => {
    s.color(hex);
    ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az), n = Math.floor(l / (wide + gap)), turn = Math.atan2(bx - ax, bz - az); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; s.box(ax + (bx - ax) * t, y - 0.05, az + (bz - az) * t, 0.4, 0.85, wide, turn); } });
  });
}
