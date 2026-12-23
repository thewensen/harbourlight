// Macquarie Street and Hyde Park: the roofs, verandahs, towers and spires of Sydney's colonial and Victorian public buildings.
// Their walls come from the map (see KNOWN in tools/build_city.py). Overall sizes come from heritage listings and the buildings' own
// published histories; smaller parts are judged from written descriptions, not traced from imagery.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { facadeMaterial, mesh } from './city.js';
import { turned, clock } from './heritage.js';
import { height } from './ground.js';

const STONE = '#c0a881', TRIM = '#d8c8a4', SLATE = '#4d535b', SHINGLE = '#6d6156', COPPER = '#6f9c88', GLASS = '#1d2329', CREAM = '#efe6cf';
const PLAIN = 9, BLOCKS = 7, BRICKS = 8;

/** Builds in a building's own frame: u along it, v across, turned by degrees. Corners go anticlockwise from u to v. */
class Site {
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

  chimney(u, v, y, h = 2.6, hex = STONE, kind = BLOCKS) { this.box(u, y, v, 1.5, h, 0.9, hex, kind).box(u, y + h - 0.3, v, 1.8, 0.3, 1.2, TRIM); return this.solid(u, v, 1.5, 0.9, y - 1, y + h); }
}

// ---------- Macquarie Street ----------

/** The surviving wing of the 1816 "Rum Hospital" between a gabled wing and the iron church front of the upper house. */
function parliament(site, y) {
  const f = site(300.2, -7.6, -6.5); // middle of the old front: u runs south along the street, v away from it
  f.verandah(-17.6, 17.6, 0, -1, 3.5, [3.9, 7.7], { posts: 12, hex: '#f1ead8', r: 0.17, roof: '#77797a' });
  f.roof(0, 5.4, 37, 11.4, y, 3.4, { hip: 5, hex: '#6f7173' }); for (const u of [-13, -4.5, 4.5, 13]) f.chimney(u, 6.6, y + 1.6, 3);
  const n = f.side(-30, 2.6), k = f.side(23.6, 8.9); // the wings end on the street
  n.roof(0, 0, 20.5, 19.5, y, 5, { wall: '#d8c49b' }).gable(-10.1, 0, 19.5, y, 5); for (const e of [-1, 1]) n.pinnacle(-10, e * 9.6, y, 0.5, 3);
  n.rose(-10.25, 0, -1, 0, y + 2, 1);
  k.roof(0, 0, 25, 11, y, 5.4, { hex: '#7b8084', wall: '#d9cdb0' }).gable(-12.4, 0, 11, y, 5.4); for (const e of [-1, 1]) k.pinnacle(-12.3, e * 5.3, y - 0.3, 0.55, 3.6); k.pinnacle(-12.3, 0, y + 5.6, 0.35, 2.4);
}

/** Two pavilion blocks with balconies between their ends, and the domed administration block in the middle. */
function hospital(site, roofs) {
  for (const [x, z, name] of [[300.4, 44.2, 'North Block'], [293.3, 108.9, 'South Block']]) {
    const f = site(x, z, -6.6), y = roofs[name]; if (!y) continue;
    f.verandah(-9, 9, -8.5, -1, 3.3, [4.2, 8.3, 12.1], { posts: 6, hex: TRIM, r: 0.26, roof: SLATE, arches: true, rise: 0.8 });
    f.roof(0, 0, 21, 16, y, 4.6, { hip: 0, hex: SLATE });
    for (const e of [1, -1]) { f.side(e * 12.8, 0).roof(0, 0, 24.4, 6.4, y, 4.4, { hip: 3, hex: SLATE }); for (const v of [-9.2, 9.2]) lantern(f, e * 12.8, v, y + 4.1, 0.9); }
    lantern(f, 0, 0, y + 4.2, 1.2);
  }
  const y = roofs['Admin Block']; if (!y) return;
  const f = site(295.4, 75.6, -6.7), g = f.ground(0, -14), out = -11.6;
  f.roof(0, 0.5, 25, 21, y, 5, { hip: 8 });
  // three-bay entrance under a pediment
  for (const u of [-5, -1.7, 1.7, 5]) f.column(u, out - 2.4, g + 0.6, 4.2, 0.36, TRIM, 10).column(u, out - 2.4, g + 5.6, 7, 0.34, TRIM, 10);
  f.box(0, g - 0.6, out - 1.4, 12.4, 1.2, 4, '#b39a70').solid(0, out - 1.4, 12.4, 4, g - 1, g + 0.6).box(0, g + 4.7, out - 1.4, 12, 0.9, 3.4, TRIM).solid(0, out - 1.4, 12, 3.4, g + 4.7, g + 5.6).box(0, g + 12.5, out - 1.4, 12, 1, 3.4, TRIM);
  f.solid(0, out - 1.4, 12, 3.4, g + 12.5, g + 13.5).side(0, out + 1.6).roof(0, 0, 9.4, 12, g + 13.5, 2.9).gable(-4.6, 0, 12, g + 13.5, 2.9); f.rails(-5.8, 5.8, out - 2.7, g + 5.6, 5, TRIM, false);
  const [x, z] = f.xz(0, 0.5); f.put(PLAIN, (s) => turned(s, x, y + 3, z, [[3, 0, TRIM], [3, 2.6], [3.4, 2.7], [3.4, 3.1], [2.9, 3.2, COPPER], [2.6, 4.6], [1.7, 6], [0.7, 6.8], [0.7, 6.8, TRIM], [0.7, 8.2], [0.9, 8.3, COPPER], [0.05, 10.4]], 12), y);
}

function lantern(f, u, v, y, r) { const [x, z] = f.xz(u, v); f.put(PLAIN, (s) => turned(s, x, y - 0.8, z, [[r, 0, TRIM], [r, 1.9], [r * 1.35, 2, SLATE], [r * 0.5, 3], [0.05, 4.6]], 8, 0.39), y - 1.4); }

/** The 1816 south wing: a low shingled house wrapped on three sides by a two-storey verandah with crossed rails. */
function mint(site, y) {
  const f = site(289.3, 160, -6.3), d = 2.9;
  f.verandah(-21.2, 21.2, -7.2, -1, d, [3.8, 7.5], { posts: 14, lattice: true, r: 0.24, hex: '#ead9b0', roof: null });
  const n = f.side(-21.2, -1); n.verandah(-9.1, 6, 0, 1, d, [3.8, 7.5], { posts: 5, lattice: true, r: 0.24, hex: '#ead9b0', roof: null });
  f.roof(-1.4, -1.3, 47, 18.2, y - 0.3, 4.9, { hip: 7.5, hex: SHINGLE }); for (const u of [-11, 0, 11]) f.chimney(u, 2.6, y + 1.8, 3.2);
}

/** Francis Greenway's convict barracks: brick piers, stone strings, and a clock in the gable facing Queens Square. */
function barracks(site, y) {
  const f = site(323.7, 232.9, 83.5), brick = '#a67e68', L = 20.1, W = 9.25, g = (u, v) => f.ground(u, v); // u runs away from the square
  f.roof(0, 0, 40.8, 19.3, y, 5.6, { hex: SHINGLE, wall: brick, kind: BRICKS }).gable(-20.2, 0, 19.3, y, 5.6).gable(20.2, 0, 19.3, y, 5.6);
  const pier = (u, v, l, w) => { const b = g(u, v) - 0.5; f.box(u, b, v, l, y - b - 0.3, w, '#9a7360', BRICKS); };
  for (let i = 0; i <= 7; i++) for (const e of [1, -1]) pier(-L + 0.7 + (i * (2 * L - 1.4)) / 7, e * (W + 0.1), 1, 0.26);
  for (let i = 0; i <= 4; i++) for (const e of [1, -1]) pier(e * (L + 0.08), -W + 0.6 + (i * (2 * W - 1.2)) / 4, 0.26, 1);
  for (const h of [3.5, 7]) for (const [u, v, l, w] of [[0, W, 2 * L, 0.2], [0, -W, 2 * L, 0.2], [L, 0, 0.2, 2 * W], [-L, 0, 0.2, 2 * W]]) f.box(u, y - 10.5 + h, v, l, 0.26, w, TRIM);
  const [x, z] = f.xz(-20.45, 0); f.put(PLAIN, (s) => { const c = new Shape(); clock(c, x, y + 1.9, z, 0, 1.05, f.a); const a = f.N(-1, 0, 0); for (let i = 0; i < c.p.length; i += 9) if (c.n[i] * a[0] + c.n[i + 2] * a[2] > 0.9) { s.p.push(...c.p.slice(i, i + 9)); s.n.push(...c.n.slice(i, i + 9)); s.c.push(...c.c.slice(i, i + 9)); } });
  f.box(-20.45, y + 3.3, 0, 0.16, 0.5, 2.6, TRIM); lantern(f, 0, 0, y + 6, 1);
  const b = g(-21, 0); f.opening(-L - 0.02, 0, -1, 0, b, 1.7, 3.1, 'round', { hex: '#33271f', bars: null });
}

/** The Mitchell Library: a long colonnaded front over Shakespeare Place, with the glass-roofed reading room behind. */
function library(site, y) {
  const f = site(363.7, -121.2, 84.2), p = site(364.2, -121, -5.8), wall = -25.7, front = -32.4, mid = (wall + front) / 2; // p: u runs south, away from the steps
  const low = p.ground(front - 5, 0), foot = Math.max(p.ground(wall - 1, 0), p.ground(front, 0)) + 1.1, deep = wall - front + 1.6, stone = '#b9a27a';
  p.box(mid, low - 1, 0, deep, foot - low + 1, 18.4, stone).solid(mid, 0, deep, 18.4, low - 1, foot);
  for (let i = 1; foot - i * 0.2 > low; i++) p.box(front - 0.8 - i * 0.36 + 0.18, low - 1, 0, 0.36, foot - i * 0.2 - low + 1, 17, stone).solid(front - 0.62 - i * 0.36, 0, 0.36, 17, low - 1, foot - i * 0.2);
  for (let i = 0; i < 8; i++) p.column(front, -7.7 + i * 2.2, foot, y - foot - 2.3, 0.6, TRIM, 14);
  p.box(mid - 0.2, y - 2.3, 0, deep - 0.6, 1.5, 17.2, STONE, BLOCKS).box(mid - 0.3, y - 0.8, 0, deep, 0.45, 18.2, TRIM).box(mid - 0.2, y - 0.35, 0, deep - 0.8, 1.5, 16.6, STONE, BLOCKS).solid(mid - 0.2, 0, deep - 0.6, 17.2, y - 2.3, y + 1.15);
  p.opening(wall, 0, -1, 0, foot, 2.6, 5.4, 'square', { hex: '#3a2c20', bars: null });
  f.roof(0, 0, 34, 28, y + 2.4, 5, { hip: 9, hex: '#8fa6ae' }).box(0, y, 0, 34.5, 2.4, 28.5, STONE, BLOCKS).solid(0, 0, 34.5, 28.5, y, y + 2.4); // reading room
}

// ---------- Hyde Park ----------

/** Greenway's church: brick with tall round-headed windows, columned porches, and a copper spire over the west end. */
function stJames(site, y) {
  const f = site(174.6, 216.2, 84.1), brick = '#94705f'; // u runs east
  f.roof(2.3, 0, 42.6, 18.6, y, 4.8, { hex: '#5b6268', wall: brick, kind: BRICKS }).gable(-18.7, 0, 18.6, y, 4.8).gable(23.3, 0, 18.6, y, 4.8);
  f.box(2.3, y - 0.5, 0, 42.6, 0.55, 18.9, TRIM);
  for (const e of [1, -1]) {
    for (let i = 0; i < 7; i++) { const u = -15.6 + i * 6, v = e * (Math.abs(u) < 6 ? 13.1 : 9.1), hit = wallAt(f, u, v, e); if (hit !== null) f.opening(u, hit, 0, e, f.ground(u, hit + e) + 2, 1.9, 5.2, 'round'); }
    const g = f.ground(0, e * 15); // porch
    for (const u of [-4.6, -1.6, 1.6, 4.6]) f.column(u, e * 14.8, g + 0.3, 6.2, 0.42, TRIM, 10);
    f.box(0, g + 6.4, e * 13.9, 10.8, 0.9, 2.8, TRIM).solid(0, e * 13.9, 10.8, 2.8, g + 6.4, g + 7.3).side(0, e * 12).roof(0, 0, 6.6, 10.8, g + 7.3, 2.2, { hex: '#5b6268' }).gable(e * 3.2, 0, 10.8, g + 7.3, 2.2);
  }
  const u = -23, [x, z] = f.xz(u, 0), g = height(x, z); // tower and spire: 46 m to the tip
  f.box(u, g - 1, 0, 7.2, 20, 7.2, brick, BRICKS).solid(u, 0, 7.2, 7.2, g - 1, g + 19); for (const [k, h, w] of [[9.3, 0.5, 7.6], [18.6, 0.8, 8.2]]) f.box(u, g + k, 0, w, h, w, TRIM);
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { f.opening(u + i * 3.6, j * 3.6, i, j, g + 12, 1.9, 4.6, 'round', { hex: '#2c2a28' }); for (const k of [-3.1, 3.1]) f.box(u + i * 3.6 + j * k, g - 0.5, j * 3.6 + i * k, i ? 0.24 : 0.9, 19, j ? 0.24 : 0.9, '#886656', BRICKS); }
  f.opening(u - 3.6, 0, -1, 0, g, 2.2, 4.6, 'round', { hex: '#3a2a20', bars: null });
  f.put(PLAIN, (s) => turned(s, x, g + 19.4, z, [[3.5, 0, TRIM], [3.5, 0.6], [3, 0.7, brick], [3, 5], [3.5, 5.1, TRIM], [3.5, 5.7], [3.2, 5.8, COPPER], [2.2, 9], [1.2, 16], [0.1, 24.6], [0.03, 26.6]], 8, 0.39), g + 18.5);
}

/** Where a wall stands, walking in towards the middle from v. */
function wallAt(f, u, v, e, reach = 5) { const y = f.ground(u, v) + 5; for (let k = reach; k > -6; k -= 0.1) if (f.world.isSolid(...f.xz(u, v + e * k), y)) return v + e * k; return null; }

/** St Mary's Cathedral: 107 m long, twin 74.6 m spires at the south door, and a 46 m tower over the crossing. */
function stMarys(site, y) {
  const f = site(366.5, 468.7, -6.26), hex = '#c2a678', lead = '#565d66', g = f.ground(0, 0), wall = y + 9.6, rise = 6.6; // u runs south, so the nave is at negative u
  const cross = -72.6, W = 6.4;
  const aisle = (u0, u1, v) => { for (const e of [1, -1]) { const P = (u, h, w) => f.P(u, h, e * w); f.put(PLAIN, (s) => { s.color(lead).quad(P(u0, y, v), P(u1, y, v), P(u1, y + 3.4, W), P(u0, y + 3.4, W), f.N(0, v - W, e * 3.4)); }, y - 0.5); } };
  aisle(-107, -10, 11.4); f.box(-58.5, y - 0.5, 0, 101, wall - y + 0.5, W * 2, hex, BLOCKS).solid(-58.5, 0, 101, W * 2, y - 0.5, wall);
  f.roof(-58.5, 0, 101.4, W * 2 + 0.6, wall, rise, { hex: lead, wall: hex }).gable(-109, 0, W * 2 + 0.6, wall, rise);
  const t = f.side(cross, 0); t.box(0, y - 0.5, 0, 35, wall - y + 0.5, W * 2, hex, BLOCKS).solid(0, 0, 35, W * 2, y - 0.5, wall).roof(0, 0, 35.4, W * 2 + 0.6, wall, rise, { hex: lead, wall: hex });
  for (const e of [1, -1]) { t.gable(e * 17.6, 0, W * 2 + 0.6, wall, rise).rose(e * 17.55, 0, e, 0, y + 6.6, 3.1).pinnacle(e * 17.4, 0, wall + rise, 0.4, 2.4); for (const k of [-1, 1]) t.pinnacle(e * 17, k * 6.4, wall, 0.8, 5); }
  // buttresses, pinnacles and pointed windows along both sides
  for (const e of [1, -1]) for (let i = 0; i < 18; i++) {
    const u = -12.5 - i * 5.5, inner = Math.abs(u - cross) > 8.5, hit = wallAt(f, u, e * 13, e, 9), low = hit === null ? 0 : f.ground(u, hit + e * 1.2), clear = wallAt(f, u + 2.75, e * 13, e, 9);
    if (hit !== null) { f.box(u, low - 0.5, hit + e * 0.4, 1, y - low - 0.6, 1.1, hex, BLOCKS).solid(u, hit + e * 0.4, 1, 1.1, low - 0.5, y - 1.1).box(u, y - 1.2, hit, 0.9, 1.6, 0.9, TRIM).pinnacle(u, hit, y + 0.4, 0.5, 3); }
    if (clear !== null && i < 17 && Math.abs(clear) < 20) f.opening(u + 2.75, clear, 0, e, f.ground(u + 2.75, clear + e) + 2.6, 2.1, 6.2, 'pointed', { bars: TRIM });
    if (inner) { f.box(u, y + 1, e * (W + 0.15), 0.8, wall - y - 1, 0.5, TRIM); f.pinnacle(u, e * W, wall, 0.42, 2.3); if (Math.abs(u + 2.75 - cross) > 8.5 && i < 17) f.opening(u + 2.75, e * W, 0, e, y + 4, 2, 4.8, 'pointed', { bars: TRIM }); }
  }
  // crossing tower
  const top = g + 41; f.box(cross, wall, 0, 13, top - wall, 13, hex, BLOCKS).solid(cross, 0, 13, 13, wall, top);
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const k of [-2.7, 2.7]) f.opening(cross + i * 6.5 + j * k, j * 6.5 + i * k, i, j, wall + rise + 1, 2.3, top - wall - rise - 3, 'pointed', { hex: '#26221d', bars: TRIM });
  crown(f, cross, 0, 13, top, 5.4);
  // south front: towers, spires, gable, rose window and three doors
  const ud = -4.6;
  for (const e of [1, -1]) {
    const v = e * 7.9, w = 8.4, h = g + 41; f.box(ud, g - 1, v, w, h - g + 1, w, hex, BLOCKS).solid(ud, v, w, w, g - 1, h);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) f.box(ud + a * w * 0.46, g - 1, v + b * w * 0.46, 1.5, h - g + 0.5, 1.5, hex, BLOCKS).solid(ud + a * w * 0.46, v + b * w * 0.46, 1.5, 1.5, g - 1, h);
    for (const k of [12, 22, 40]) f.box(ud, g + k, v, w + 0.7, 0.5, w + 0.7, TRIM);
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const k of [-1.6, 1.6]) f.opening(ud + i * w * 0.5 + j * k, v + j * w * 0.5 + i * k, i, j, g + 25, 1.7, 13, 'pointed', { hex: '#26221d', bars: TRIM });
    f.opening(ud + w * 0.5, v, 1, 0, g + 14, 2, 6.4, 'pointed', { bars: TRIM }).opening(ud + w * 0.5 + 0.02, v, 1, 0, g + 0.2, 2.6, 5.6, 'pointed', { hex: '#4a2f1e', bars: null });
    crown(f, ud, v, w, h, 4.2);
    const [x, z] = f.xz(ud, v); f.put(PLAIN, (s) => turned(s, x, h, z, [[3.9, 0, '#c4aa80'], [3.4, 4.2], [3.5, 4.4, TRIM], [3.3, 4.8, '#c4aa80'], [1.9, 17.5], [2, 17.7, TRIM], [1.85, 18.1, '#c4aa80'], [0.12, 32], [0.3, 32.2, TRIM], [0.04, 33.6]], 8, 0.39 - f.a), h - 0.5);
    f.put(PLAIN, (s) => { for (let q = 0; q < 4; q++) { const a = q * 1.5708, i = Math.round(Math.cos(a)), j = Math.round(Math.sin(a)); s.color(TRIM); const P = (o, k, d) => f.P(ud + i * d + j * o, h + k, v + j * d + i * o); s.tri(P(-0.9, 2, 3.7), P(0.9, 2, 3.7), P(0, 7.5, 3.4), f.N(i, 0, j)); } });
  }
  f.box(-2.4, g - 1, 0, 4, wall - 1 - g, 8.4, hex, BLOCKS).solid(-2.4, 0, 4, 8.4, g - 1, wall - 2).roof(-2.4, 0, 4, 8.4, wall - 2, 5.6, { hex: lead, wall: hex }).gable(-0.7, 0, 8, wall - 2, 5.6).pinnacle(-0.7, 0, wall + 3.8, 0.4, 2.6);
  f.rose(-0.38, 0, 1, 0, g + 14.6, 3).opening(-0.38, 0, 1, 0, g + 0.2, 4, 8.4, 'pointed', { hex: '#4a2f1e', bars: null });
}

/** Battlements and corner pinnacles round the top of a square tower. */
function crown(f, u, v, w, y, h) {
  f.box(u, y - 0.1, v, w + 0.9, 0.5, w + 0.9, TRIM); const n = Math.round(w / 1.6);
  for (let i = 0; i < n; i++) { const k = -w / 2 + ((i + 0.5) * w) / n; for (const e of [1, -1]) f.box(u + k, y + 0.4, v + e * w * 0.5, w / n / 1.7, 1, 0.35, TRIM).box(u + e * w * 0.5, y + 0.4, v + k, 0.35, 1, w / n / 1.7, TRIM); }
  f.solid(u, v, w, w, y - 0.2, y + 0.4); for (const i of [1, -1]) for (const j of [1, -1]) f.pinnacle(u + i * w * 0.48, v + j * w * 0.48, y, 0.85, h);
}

/** The Australian Museum's William Street front: giant columns over the entrance. */
function museum(site, y) {
  const f = site(373.6, 721.7, 80.8); for (let i = 0; i < 6; i++) { const u = -9 + i * 3.6; f.column(u, 1.1, f.ground(u, 1.1) + 1, y - f.ground(u, 1.1) - 2.6, 0.6, TRIM, 12); }
  f.box(0, y - 1.6, 0.9, 21.4, 1.3, 2.4, TRIM).box(0, y - 0.3, 0.9, 22, 0.35, 3, TRIM).solid(0, 0.9, 21.4, 2.4, y - 1.6, y + 0.05).box(0, f.ground(0, 2) - 1, 0.9, 21.4, 2, 2.6, '#b39a70').solid(0, 0.9, 21.4, 2.6, f.ground(0, 2) - 1, f.ground(0, 2) + 1);
}

export function buildMacquarie(world, scene) {
  const kits = [], roofs = world.roofs;
  const raise = (name, make) => { const y = roofs[name]; if (y === undefined) return; const kit = new Shape(); kits.push(kit); make((x, z, deg) => new Site(world, x, z, deg, kit), y); };
  raise('Parliament of New South Wales', parliament); raise('Admin Block', (site) => hospital(site, roofs)); raise('The Mint', mint); raise('Hyde Park Barracks', barracks);
  raise('Mitchell Library', library); raise('St James Church', stJames); raise("St Mary's Cathedral", stMarys); raise('Australian Museum', museum);
  const material = facadeMaterial(); material.side = THREE.DoubleSide; // railings and arches are seen from both sides
  for (const kit of kits) { kit.infoSize = 4; mesh(kit, material, scene, { cast: true }); }
}
