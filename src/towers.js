// The best-known skyline towers: a table of facades, and the shapes that a plain extruded outline can't give.
import * as THREE from 'three';
import { height } from './ground.js';
import { ringArea } from './world.js';

/** Facades, in the order of KINDS in tools/build_city.py. cell: bay width and storey height; open: share of each that is window; fin, ledge: how far upright fins
 * and level sun shades stand out, in metres; shine: how mirror-like the glass is; glass: its tint; panel: what covers each floor's edge. The building's own colour is its frame, fins and shades. */
const KINDS = [
  { cell: [1.5, 3.8], open: [0.95, 0.76], fin: 0.05, ledge: 0.12, shine: 0.42, glass: '#b9ccd0', panel: '#8fa0a3' },   // clear
  { cell: [1.6, 3.6], open: [0.92, 0.8], fin: 0.12, ledge: 0.05, shine: 0.5, glass: '#a5c3d2', panel: '#b9cdd6' },     // crown
  { cell: [2.4, 5.4], open: [0.6, 0.74], fin: 0.7, ledge: 0.5, shine: 0.2, glass: '#8d9a9c', panel: '#e4e0d8' },      // veil
  { cell: [1.5, 3.95], open: [0.9, 0.86], fin: 0.75, ledge: 0.1, shine: 0.34, glass: '#a9bcc0', panel: '#8c8f8e' },    // ochre
  { cell: [1.1, 3.95], open: [0.9, 0.86], fin: 0.5, ledge: 0.1, shine: 0.34, glass: '#a9bcc0', panel: '#9b9f9e' },     // silver
  { cell: [3, 3.95], open: [0.94, 0.7], fin: 0.35, ledge: 0.7, shine: 0.34, glass: '#a9bcc0', panel: '#a8a294' },      // perforated
  { cell: [3, 3.9], open: [0.9, 0.84], fin: 0.6, ledge: 0.7, shine: 0.36, glass: '#9fb4b9', panel: '#d9d8d2' },        // hoods
  { cell: [1.75, 3.7], open: [0.72, 0.6], fin: 0.1, ledge: 0.15, shine: 0.36, glass: '#8b9aa1', panel: '#8f8d8a' },    // steelgrid
  { cell: [1.35, 3.75], open: [0.95, 0.52], fin: 0.02, ledge: 0.03, shine: 0.36, glass: '#c5d3d2', panel: '#e9ede9' }, // milk
  { cell: [2.2, 3.5], open: [0.9, 0.5], fin: 0.2, ledge: 0.6, shine: 0.22, glass: '#6f7d80', panel: '#e6e2d8' },       // whitegrid
  { cell: [1.5, 3.7], open: [0.62, 0.62], fin: 0.06, ledge: 0.06, shine: 0.4, glass: '#7f95a0', panel: '#a59383' },    // granite
  { cell: [1.6, 3.6], open: [0.97, 0.5], fin: 0.02, ledge: 0.25, shine: 0.32, glass: '#6e8087', panel: '#d8d1c1' },    // bands
  { cell: [3.6, 3.2], open: [0.93, 0.74], fin: 0.3, ledge: 1.1, shine: 0.28, glass: '#92a6ab', panel: '#e0ded8' },     // balcony
  { cell: [1.5, 3.7], open: [0.9, 0.56], fin: 0.1, ledge: 0.8, shine: 0.34, glass: '#7c6b5a', panel: '#a08875' },      // bronze
  { cell: [1.5, 3.8], open: [0.95, 0.66], fin: 0.04, ledge: 0.05, shine: 0.55, glass: '#7fa0b8', panel: '#6d8ba0' },   // blue
  { cell: [1.5, 3.8], open: [0.93, 0.64], fin: 0.06, ledge: 0.08, shine: 0.5, glass: '#86aaa6', panel: '#7d9a98' },    // green
  { cell: [3.3, 3.2], open: [0.55, 0.55], fin: 0.12, ledge: 0.2, shine: 0.26, glass: '#6f7f86', panel: '#d2c4aa' },    // precast
  { cell: [2.4, 3.4], open: [0.95, 0.86], fin: 0.25, ledge: 0.1, shine: 0.56, glass: '#c6d9de', panel: '#d5e2e5' },    // crystal
  { cell: [1.5, 3.8], open: [0.86, 0.8], fin: 0.4, ledge: 0.06, shine: 0.42, glass: '#a7b9bd', panel: '#a59f92' },     // champagne
  { cell: [1.5, 3.7], open: [0.9, 0.62], fin: 0.15, ledge: 0.1, shine: 0.34, glass: '#5f6a6e', panel: '#454746' },     // dark
];
const N = KINDS.length, rgb = (h, w) => { const c = new THREE.Color(h); return new THREE.Vector4(c.r, c.g, c.b, w); };
export const towerUniforms = {
  uBay: { value: KINDS.map((k) => new THREE.Vector4(...k.cell, ...k.open)) }, uDepth: { value: KINDS.map((k) => new THREE.Vector2(k.fin, k.ledge)) },
  uPane: { value: KINDS.map((k) => rgb(k.glass, k.shine)) }, uPanel: { value: KINDS.map((k) => rgb(k.panel, 1)) },
};

export const TOWER = /* glsl */ `
uniform vec4 uBay[${N}], uPane[${N}], uPanel[${N}]; uniform vec2 uDepth[${N}];
/** How much of a gap is hidden by something standing out past its edge, for a view ray that slides s metres sideways. */
float hidden(float at, float gap, float s, float soft) { return s > 0. ? smoothstep(-soft, soft, s - at) : smoothstep(-soft, soft, -s - (gap - at)); }
void tower(inout vec3 col, vec3 n, vec3 view, float vis) {
  int k = int(vKind.x + .01) - 10; vec4 bay = uBay[k], pane = uPane[k]; vec3 panel = uPanel[k].rgb; vec2 deep = uDepth[k];
  float seed = vKind.y; vec2 p = vWall, fw = fwidth(vWall), cell = bay.xy, q = p / cell, w = fw / cell, id = floor(q), at = fract(q) * cell, gap = bay.zw * cell;
  vec3 T = vec3(-n.z, 0., n.x), v = vec3(dot(view, T), view.y, max(-dot(view, n), .05));
  float far = smoothstep(.3, .8, max(w.x, w.y)), r = hash(id + seed * 91.);
  float across = cover(q.x, bay.z, w.x), up = cover(q.y, bay.w, w.y);
  vec2 slide = v.xy / v.z * deep;
  float fin = mix(hidden(at.x, gap.x, slide.x, fw.x + .01), min(abs(slide.x) / cell.x, 1.), smoothstep(.2, .6, w.x)) * across;
  float ledge = mix(hidden(at.y, gap.y, slide.y, fw.y + .01), min(abs(slide.y) / cell.y, 1.), smoothstep(.2, .6, w.y)) * up;

  vec3 gn = normalize(n + T * (hash(id + 3.) - .5) * .02 * (1. - far) + vec3(0., (hash(id + 8.) - .5) * .02 * (1. - far), 0.)), rf = reflect(view, gn);
  float fres = .06 + .94 * pow(1. - abs(dot(view, n)), 4.5);
  vec3 seen = mirror(rf, seed + (vRay.x + cameraPosition.x + vRay.z + cameraPosition.z) * .0012, 1.) * mix(.5, 1., smoothstep(0., 70., p.y + rf.y * 90.));
  vec3 sheen = seen * mix(pane.w * pane.rgb * 1.7, vec3(1.), fres);
  float rs = hash(vec2(floor(q.x / 3.), id.y) + seed * 17.), b;
  vec3 inside = room(vec2(fract(q.x / 3.) * cell.x * 3., at.y + .4), v, vec3(cell.x * 3., cell.y - .2, 6.), rs, false, b);
  float lights = step(1. - mix(.3, .5, uNight), rs); vec3 warm = mix(vec3(1., .8, .56), vec3(.88, .95, 1.), step(.45, fract(rs * 7.)));
  vec3 lit = mix(inside * (lights * mix(.14, .6, uNight) * warm + vis * .14 * (1. - uNight)), warm * mix(.03, .2, uNight), far) * pane.rgb;
  vec3 glass = lit * (1. - fres) + sheen + uSunColor * pow(max(dot(rf, uSun), 0.), 700.) * 30. * (1. - uNight) * step(12., p.y);

  vec3 frame = col * (.86 + .2 * noise(p * vec2(.4, .1) + seed * 9.)), skin = mix(frame, panel * (.88 + .16 * noise(p * vec2(.3, .15) + seed * 5.)), across); // panels run between the frame's uprights
  float open = across * up;
  col = skin;
  float hide = max(fin, ledge); vec3 shade = frame * mix(.82, v.y > 0. ? .5 : 1.05, step(fin, ledge));
  glow += glass * open * (1. - hide) + sheen * .25 * (1. - up) * across * (1. - fin);
  col = mix(col, shade, hide) * (1. - open * (1. - hide));
  bump = normalize(vec3(-sign(v.x) * fin * .8, ledge * (v.y > 0. ? -.8 : .8), 1.));
  col *= mix(.72, 1., smoothstep(0., 1.6, p.y));
}
`;

const V = (p) => new THREE.Vector3(...p), points = (r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return ringArea(r) > 0 ? o : o.reverse(); };
const flatRing = (pts) => [pts.flat()], centre = (pts) => pts.reduce((c, p) => [c[0] + p[0] / pts.length, c[1] + p[1] / pts.length], [0, 0]);

/** One hand-made tower. `b` is its entry in the city data; `ground` the street level its storeys count from; `foot` where its walls start. */
export class Tower {
  constructor(shape, world, b, ring, foot, ground, seed) { Object.assign(this, { s: shape, world, b, ground, foot, seed, ring: points(ring), kind: b.s, top: ground + b.t }); this.mid = centre(this.ring); this.hex = b.c; }

  /** Walls through a stack of outlines [{ y, pts }]; y may be a function of the point. */
  loft(rows, kind = this.kind + 0.25, hex = this.hex, skip) {
    this.s.color(hex);
    for (let k = 0; k + 1 < rows.length; k++) {
      const a = rows[k], b = rows[k + 1], n = a.pts.length, Y = (r, i) => (typeof r.y === 'function' ? r.y(r.pts[i]) : r.y); let run = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, l = Math.hypot(a.pts[j][0] - a.pts[i][0], a.pts[j][1] - a.pts[i][1]), l0 = Math.hypot(rows[0].pts[j][0] - rows[0].pts[i][0], rows[0].pts[j][1] - rows[0].pts[i][1]); if (l < 0.05) continue;
        const P = [[a.pts[i][0], Y(a, i), a.pts[i][1]], [a.pts[j][0], Y(a, j), a.pts[j][1]], [b.pts[j][0], Y(b, j), b.pts[j][1]], [b.pts[i][0], Y(b, i), b.pts[i][1]]], nrm = [(a.pts[j][1] - a.pts[i][1]) / l, 0, -(a.pts[j][0] - a.pts[i][0]) / l];
        if (!skip?.(nrm, i)) this.s.quad(...P, nrm, P.map((q, c) => [run + (c === 1 || c === 2 ? l0 : 0), q[1] - this.ground, kind, this.seed]));
        run += l0;
      }
    }
    return this;
  }
  cap(pts, y, hex = '#8b8a86') { const s = this.s.color(hex), v = pts.map((p) => new THREE.Vector2(...p)), Y = typeof y === 'function' ? y : () => y; for (const f of THREE.ShapeUtils.triangulateShape(v, [])) s.tri(...f.map((i) => [pts[i][0], Y(pts[i]), pts[i][1]]), [0, 1, 0], f.map(() => [...pts[0], 9, this.seed])); return this; }
  solid(pts, y0, y1) { this.world.addPrism(flatRing(pts), y0, y1); return this; }
  /** Bracing that stands off a wall is as solid as the wall. */
  skin(e, d, y0, y1) { return this.solid([this.on(e, 0, 0), this.on(e, 1, 0), this.on(e, 1, 0, d), this.on(e, 0, 0, d)].map((p) => [p[0], p[2]]), y0, y1); }
  /** A plain extruded part with a roof. */
  block(pts, y0, y1, kind, hex, roof) { return this.loft([{ y: y0, pts }, { y: y1, pts }], kind, hex).cap(pts, y1, roof).solid(pts, y0, y1); }
  /** A steel member between two points. */
  bar(a, b, w, hex = '#d8dbda') {
    const A = V(a), B = V(b), d = B.clone().sub(A).normalize(), u = d.clone().cross(Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), v = u.clone().cross(d), c = (P, i, j) => P.clone().addScaledVector(u, i * w).addScaledVector(v, j * w).toArray();
    this.s.color(hex); for (const [i, j, k, l, n] of [[-1, -1, 1, -1, v.clone().negate()], [1, -1, 1, 1, u], [1, 1, -1, 1, v], [-1, 1, -1, -1, u.clone().negate()]]) { const P = [c(A, i, j), c(A, k, l), c(B, k, l), c(B, i, j)]; this.s.quad(...P, n.toArray(), P.map((q) => [q[0] + q[2], q[1], 9, this.seed])); }
    const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); // level and upright members can be stood on and swung round
    if (Math.abs(d.y) < 0.35) this.solid([[-1, A], [1, A], [1, B], [-1, B]].map(([i, P]) => [P.x + u.x * w * i, P.z + u.z * w * i]), (y0 + y1) / 2 - w, (y0 + y1) / 2 + w); else if (Math.abs(d.y) > 0.95) this.solid([[-w, -w], [w, -w], [w, w], [-w, w]].map(([i, j]) => [A.x + i, A.z + j]), y0, y1);
    return this;
  }
  mast(x, z, y0, y1, w = 0.6, hex) { for (let i = 0, n = 3; i < n; i++) { const a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n; this.bar([x, a, z], [x, b, z], w * (1 - i * 0.3), hex); } return this; }
  /** The outline scaled, turned (radians) and moved about its middle. */
  about(pts, k = 1, turn = 0, dx = 0, dz = 0, [cx, cz] = this.mid) { const s = Math.sin(turn), c = Math.cos(turn); return pts.map(([x, z]) => { const u = (x - cx) * k, v = (z - cz) * k; return [cx + dx + u * c - v * s, cz + dz + u * s + v * c]; }); }
  /** The outline moved in by d metres (corners by their mean direction). */
  inset(pts, d) { const c = centre(pts); return pts.map(([x, z]) => { const l = Math.hypot(x - c[0], z - c[1]); return [x - ((x - c[0]) / l) * d, z - ((z - c[1]) / l) * d]; }); }
  /** Edges as { a, b, l, n }, longest first. */
  get edges() { return this.ring.map((a, i) => { const b = this.ring[(i + 1) % this.ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, b, l, n: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] }; }).sort((p, q) => q.l - p.l); }
  /** A point on an edge: t along it, d metres out. */
  on(e, t, y, d = 0) { return [e.a[0] + (e.b[0] - e.a[0]) * t + e.n[0] * d, y, e.a[1] + (e.b[1] - e.a[1]) * t + e.n[1] * d]; }
  get shop() { return this.loft([{ y: this.foot, pts: this.ring }, { y: this.ground + 4.5, pts: this.ring }], this.kind); }
}

const TWIST = Math.PI / 3 / 271; // Crown Sydney turns 60 degrees on its way up
const crownRows = (t, middle, top, taper, tilt) => {
  const rows = [], n = Math.ceil(top / 11), R = Math.max(...t.ring.map((p) => Math.hypot(p[0] - t.mid[0], p[1] - t.mid[1])));
  for (let i = 0; i <= n; i++) { const f = i / n, y = top * f, k = 1 + 0.06 * Math.sin(Math.PI * Math.min(1, f * 1.4)) - taper * f ** 3, pts = t.about(t.about(t.ring, k), 1, TWIST * y, 0, 0, middle), c = centre(pts); rows.push({ pts, y: i < n ? t.ground + y : (p) => t.ground + top - tilt * (1 + ((p[0] - c[0]) * 0.8 + (p[1] - c[1]) * 0.6) / R) }); }
  rows[0].y = t.foot; for (let i = 0; i < n; i++) t.solid(rows[i].pts, rows[i].y, t.ground + (top * (i + 1)) / n - (i === n - 1 ? tilt * 2 : 0));
  const roof = rows.at(-1), flat = roof.pts.map((p) => new THREE.Vector2(...p)); t.world.addRelief(THREE.ShapeUtils.triangulateShape(flat, []).flat().flatMap((i) => [roof.pts[i][0], roof.y(roof.pts[i]), roof.pts[i][1]]), { base: t.ground + top - tilt * 2 - 1 });
  return rows;
};

export const SHAPES = { // more in darling.js
  crown(t) { const rows = crownRows(t, t.mid, t.b.t, 0.3, 8); t.loft(rows).cap(rows.at(-1).pts, rows.at(-1).y, '#cfd9dc'); },
  petal(t) { const rows = crownRows(t, [-762, -605], t.b.t, 0.35, 5); t.loft(rows).cap(rows.at(-1).pts, rows.at(-1).y, '#cfd9dc'); },

  crystal(t) { // clear glass that runs past the roof, split by dark recesses
    const roof = t.top - 7; t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).loft([{ y: roof - 1, pts: t.ring.map((_, i, r) => r[r.length - 1 - i]) }, { y: t.top, pts: t.ring.map((_, i, r) => r[r.length - 1 - i]) }]).cap(t.ring, roof, '#a9aaa6').solid(t.ring, t.foot, roof);
    for (const e of t.edges.slice(0, 4)) for (const f of [0.34, 0.67]) t.bar(t.on(e, f, t.ground + 5, 0.1), t.on(e, f, t.top, 0.1), 0.5, '#5b666a'); for (const [x, z] of t.ring) t.bar([x, t.ground, z], [x, t.top + 1.5, z], 0.28, '#e4ecee');
    const core = t.inset(t.ring, 9); t.block(core, roof, roof + 5, 10.25, '#b9bdbb'); for (const e of t.edges.slice(0, 4)) t.world.addPrism([[...[0, 1].map((f) => t.on(e, f, 0, 0)), ...[1, 0].map((f) => t.on(e, f, 0, -0.4))].flatMap((p) => [p[0], p[2]])], roof, t.top);
  },

  pill(t) { // International Towers: rounded floors, coloured fins, glazed lifts on the north side
    const top = t.top - 9; t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: top, pts: t.ring }]).cap(t.ring, top).solid(t.ring, t.foot, top);
    const crown = t.about(t.ring, 0.93); t.block(crown, top, t.top, 14.25, t.hex, '#9b9c98');
    const north = Math.min(...t.ring.map((p) => p[1])), at = t.ring.filter((p) => p[1] < north + 3).reduce((c, p, _, l) => c + p[0] / l.length, 0), w = 13, lift = [[at - w, north - 5], [at + w, north - 5], [at + w, north + 9], [at - w, north + 9]].reverse(), pts = ringArea(lift.flat()) > 0 ? lift : lift.reverse();
    t.block(pts, t.foot, t.top + 3, 10.25, t.hex, '#8f908c').solid([[at - w - 0.4, north - 5.6], [at + w + 0.4, north - 5.6], [at + w + 0.4, north - 4.9], [at - w - 0.4, north - 4.9]], t.ground + 5, t.top + 3); for (const x of [at - w, at - w / 3, at + w / 3, at + w]) t.bar([x, t.ground, north - 5.2], [x, t.top + 3, north - 5.2], 0.35, t.hex);
    for (let y = t.ground + 20; y < t.top; y += 19.75) t.bar([at - w, y, north - 5.2], [at + w, y, north - 5.2], 0.3, t.hex);
  },

  braced(t) { // Salesforce Tower: the bracing runs outside the north face, and the glass steps up past the roof
    t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, t.foot, t.top); const crown = t.about(t.ring, 0.8), high = t.about(t.ring, 0.55); t.block(crown, t.top, t.top + 11, 28.25, t.hex); t.block(high, t.top + 11, t.top + 18, 28.25, t.hex);
    for (const e of t.edges.filter((q) => q.l > 14 && q.n[1] < -0.3)) { t.skin(e, 1.35, t.ground + 5, t.top); const n = Math.max(1, Math.round(e.l / 21)), rise = 38; for (let y = t.ground + 12; y + rise <= t.top + 1; y += rise) for (let i = 0; i < n; i++) { const flip = (i + Math.round((y - t.ground) / rise)) % 2; t.bar(t.on(e, (i + flip) / n, y, 0.8), t.on(e, (i + 1 - flip) / n, y + rise, 0.8), 0.55, '#e3dccd'); } for (let i = 0; i <= n; i++) t.bar(t.on(e, i / n, t.ground + 4, 0.8), t.on(e, i / n, t.top, 0.8), 0.5, '#e3dccd'); }
  },

  stacked(t) { // Quay Quarter Tower: five blocks, each turned a little further east than the one below
    const h = (t.b.t - 8) / 5; let last = null;
    for (let i = 0; i < 5; i++) { const pts = t.about(t.ring, 0.86 - i * 0.025, (i - 2) * 0.075, (i - 2) * 3.2, (2 - i) * 1.2), y0 = i ? t.ground + 8 + h * i : t.foot, y1 = t.ground + 8 + h * (i + 1); t.loft([{ y: y0, pts }, { y: y1, pts }]).cap(pts, y1, '#a8a79f').solid(pts, y0, y1); if (last) { t.s.color('#d9d8d2'); const v = pts.map((p) => new THREE.Vector2(...p)); for (const f of THREE.ShapeUtils.triangulateShape(v, [])) t.s.tri(...f.map((k) => [pts[k][0], y0, pts[k][1]]), [0, -1, 0], f.map(() => [...pts[0], 9, t.seed])); } last = pts; }
    t.block(t.inset(last, 12), t.top, t.top + 5, 10.25, '#b9bdbb');
  },

  crate(t) { // Governor Phillip Tower: an open box of steel blades on the roof
    t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, t.foot, t.top); const crate = t.about(t.ring, 1.02), y0 = t.top + 1, steel = '#c3c6c7', core = t.about(t.ring, 0.6); t.block(core, t.top, t.top + 11, 20.25, '#8d8f90');
    crate.forEach((p, i) => { const q = crate[(i + 1) % crate.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(l / 5)); if (l < 1) return; for (let y = 0; y <= 20; y += 5) t.bar([p[0], y0 + y, p[1]], [q[0], y0 + y, q[1]], 0.38, steel); for (let k = 0; k < n; k++) { const x = p[0] + ((q[0] - p[0]) * k) / n, z = p[1] + ((q[1] - p[1]) * k) / n; t.bar([x, t.top - 2, z], [x, y0 + 20, z], 0.38, steel); } });
    const e = t.edges; for (const f of [0.2, 0.4, 0.6, 0.8]) for (const [a, b] of [[e[0], e.find((q) => q.n[0] * e[0].n[0] + q.n[1] * e[0].n[1] < -0.8)]]) if (b) t.bar(t.on(a, f, y0 + 20, 0), t.on(b, 1 - f, y0 + 20, 0), 0.38, steel);
  },

  sails(t) { // Aurora Place: white glass sails east and west run past the walls and the roof
    t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, t.foot, t.top); t.block(t.about(t.ring, 0.55), t.top, t.top + 7, 18.25, '#d9ddda');
    t.loft([{ y: t.foot, pts: t.about(t.ring, 1.006) }, { y: t.ground + 13, pts: t.about(t.ring, 1.006) }], 20.25, '#b56a48');
    const c = t.mid, flank = (sign) => t.ring.filter((p) => (p[0] - c[0]) * sign > 6).sort((p, q) => p[1] - q[1]);
    for (const [sign, high] of [[-1, 188], [1, 178]]) { let run = 0; const f = flank(sign), long = [[f[0][0] - sign * 2, f[0][1] - 5], ...f, [f.at(-1)[0] - sign * 2, f.at(-1)[1] + 5]]; t.s.color(t.hex);
      for (let i = 0; i + 1 < long.length; i++) { const p = long[i], q = long[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.3) continue; const rows = [[t.ground + 15, 0.7], [t.ground + 90, 1.2], [t.ground + high, 3]], lift = (z) => ((z - c[1]) / 30) * -5; for (let k = 0; k < 2; k++) { const [y0, d0] = rows[k], [y1, d1] = rows[k + 1], up = k ? lift : () => 0, P = [[p[0] + sign * d0, y0, p[1]], [q[0] + sign * d0, y0, q[1]], [q[0] + sign * d1, y1 + up(q[1]), q[1]], [p[0] + sign * d1, y1 + up(p[1]), p[1]]], I = P.map((v, j) => [run + (j === 1 || j === 2 ? l : 0), v[1] - t.ground, 18.25, t.seed]), nx = ((q[1] - p[1]) / l) * sign, nz = (-(q[0] - p[0]) / l) * sign; t.s.quad(...P, [nx, 0, nz], I).quad(...P, [-nx, 0, -nz], I); } for (const [y0, y1, w] of [[15, 100, 1.3], [100, high - 3, 2.8]]) t.solid([p, q, [q[0] + sign * w, q[1]], [p[0] + sign * w, p[1]]], t.ground + y0, t.ground + y1); run += l; } }
    t.mast(245, -322, t.ground + 143, t.ground + 218, 0.8, '#d5d9da'); for (const y of [146, 158]) t.bar([245, t.ground + y, -322], [243, t.ground + y, -312], 0.4);
  },

  spire(t) { t.loft([{ y: t.foot, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, t.foot, t.top); t.mast(...t.mid, t.top, t.ground + 244, 0.7, '#cfd4d6'); },
  steps(t) { t.loft([{ y: t.foot, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, t.foot, t.top); t.mast(...t.mid, t.top, t.top + 14, 0.4, '#cfd4d6'); },

  masts(t) { // Deutsche Bank Place: an open steel frame above the roof, and two masts
    t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, t.foot, t.top); t.block(t.about(t.ring, 0.6), t.top, t.top + 9, 10.25, '#cfd2d2'); const e = t.edges, a = e[0], b = e.find((q) => q.n[0] * a.n[0] + q.n[1] * a.n[1] < -0.8), white = '#e2e5e5', g = t.top;
    for (const [m, f] of [[a, [0, 0.33, 0.67, 1]], [b, [1, 0.67, 0.33, 0]]]) { for (let i = 0; i < 4; i++) { const h = i < 3 ? 32 - i * 6 : 14; t.bar(t.on(m, f[i], t.ground), t.on(m, f[i], g + h), 0.45, white); if (i < 3) { const h2 = i < 2 ? 32 - (i + 1) * 6 : 14; t.bar(t.on(m, f[i], g + h), t.on(m, f[i + 1], g + h2), 0.4, white).bar(t.on(m, f[i], g), t.on(m, f[i + 1], g + h2), 0.3, white).bar(t.on(m, f[i], g + h), t.on(m, f[i + 1], g), 0.3, white); } } }
    for (let i = 0; i < 4; i++) t.bar(t.on(a, [0, 0.33, 0.67, 1][i], g + (i < 3 ? 32 - i * 6 : 14)), t.on(b, [1, 0.67, 0.33, 0][i], g + (i < 3 ? 32 - i * 6 : 14)), 0.4, white); for (const p of [t.on(a, 0, 0), t.on(b, 1, 0)]) t.mast(p[0], p[2], g + 30, t.ground + 240, 0.55, white);
  },

  stepped(t) { t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top - 12, pts: t.ring }]).cap(t.ring, t.top - 12).solid(t.ring, t.foot, t.top - 12); for (const [k, a, b] of [[0.86, -12, 0], [0.62, 0, 10]]) t.block(t.about(t.ring, k), t.top + a, t.top + b, 25.25, t.hex); for (const dx of [-4, 4]) t.mast(t.mid[0] + dx, t.mid[1], t.top + 10, t.ground + (dx < 0 ? 243 : 228), 0.5); }, // Citigroup Centre
  screen(t) { const roof = t.top - 6, back = [...t.ring].reverse(); t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top, pts: t.ring }]).loft([{ y: roof, pts: back }, { y: t.top, pts: back }]).cap(t.ring, roof).solid(t.ring, t.foot, roof); t.block(t.about(t.ring, 0.55), roof, roof + 5, 10.25, '#b9bdbb'); },

  columns(t) { // 25 Martin Place: eight white columns that stand out at the street and are flush by the top
    const base = t.b.b > 0 ? t.foot : t.ground + 9; t.loft([{ y: base, pts: t.ring }, { y: t.top, pts: t.ring }]).cap(t.ring, t.top).solid(t.ring, base, t.top); const under = t.about(t.ring, 0.55), g = height(...t.mid) - 1; t.block(under, g, base + 0.5, 29.25, '#6a6b69'); const big = t.edges.slice(0, 4);
    for (const e of big) for (const f of [0.13, 0.87]) { const rows = [[g, 4.4, 2.3], [t.ground + 60, 2.6, 2.1], [t.ground + 140, 1.3, 1.9], [t.top + 1.5, 0.35, 1.7]].map(([y, d, w]) => { const m = e.l, p = t.on(e, f - w / m, y, d), q = t.on(e, f + w / m, y, d), i = t.on(e, f + w / m, y, -0.6), j = t.on(e, f - w / m, y, -0.6); return { y, pts: [p, q, i, j].map((v) => [v[0], v[2]]) }; }); for (const r of rows) if (ringArea(r.pts.flat()) < 0) r.pts.reverse(); t.loft(rows, 9, '#e8e4da'); for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) { const a = rows[i], b = rows[i + 1], mix = (u, v, f) => u + (v - u) * f; t.solid(a.pts.map((p, j) => [mix(p[0], b.pts[j][0], (k + 0.3) / 5), mix(p[1], b.pts[j][1], (k + 0.3) / 5)]), mix(a.y, b.y, k / 5), mix(a.y, b.y, (k + 1) / 5)); } }
    t.block(t.about(t.ring, 0.7), t.top, t.top + 6, 19.25, '#d9d5cb');
  },

  round(t) { // Australia Square: 42 m across, twenty ribs that taper as they rise
    const [x, z] = t.mid, circle = (r, n = 60) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }), c = ringArea(circle(1).flat()) > 0 ? (q) => q : (q) => q.reverse(), body = c(circle(19.8)), g = height(x, z) - 1.5;
    t.loft([{ y: g, pts: c(circle(17)) }, { y: t.ground + 9, pts: c(circle(17)) }], 10.25, '#b9bdbb').loft([{ y: t.ground + 9, pts: body }, { y: t.top - 9, pts: body }]).loft([{ y: t.top - 9, pts: c(circle(18.6)) }, { y: t.top - 3, pts: c(circle(18.6)) }], 29.25, '#5d5e5c').loft([{ y: t.top - 3, pts: body }, { y: t.top, pts: body }], 9, '#e4e0d6').cap(body, t.top).solid(c(circle(20.4, 30)), g, t.top); t.block(c(circle(9, 24)), t.top, t.top + 7, 9, '#cfcbc1');
    for (const y of [66, 118]) t.loft([{ y: t.ground + y, pts: c(circle(19.95)) }, { y: t.ground + y + 5, pts: c(circle(19.95)) }], 9, '#77766f');
    for (let i = 0; i < 20; i++) { const a = ((i + 0.5) / 20) * Math.PI * 2, u = [Math.cos(a), Math.sin(a)], rows = [[g, 21.9, 0.75], [t.ground + 80, 21.3, 0.6], [t.top - 1, 20.6, 0.4]].map(([y, r, w]) => { const pts = [[-w, 17.5], [w, 17.5], [w, r], [-w, r]].map(([o, d]) => [x + u[0] * d - u[1] * o, z + u[1] * d + u[0] * o]); if (ringArea(pts.flat()) < 0) pts.reverse(); return { y, pts }; }); t.loft(rows, 9, '#ece8de'); }
  },

  truss(t) { // 9 Castlereagh Street: the wind bracing zigzags up the outside
    t.shop.loft([{ y: t.ground + 4.5, pts: t.ring }, { y: t.top - 14, pts: t.ring }]).cap(t.ring, t.top - 14).solid(t.ring, t.foot, t.top - 14); const e = t.edges.filter((q) => q.l > 12).sort((p, q) => q.n[0] - p.n[0])[0], white = '#dcdad2'; let k = 0; t.skin(e, 1.6, t.ground + 5, t.top - 14); for (const f of [0.08, 0.92]) t.bar(t.on(e, f, t.ground + 6, 1), t.on(e, f, t.top, 1), 0.6, white); for (let y = t.ground + 8; y + 15 < t.top; y += 15, k++) t.bar(t.on(e, k % 2 ? 0.08 : 0.92, y, 1), t.on(e, k % 2 ? 0.92 : 0.08, y + 15, 1), 0.45, white).bar(t.on(e, 0.08, y, 1), t.on(e, 0.92, y, 1), 0.35, white); t.block(t.about(t.ring, 0.6), t.top - 14, t.top - 4, 29.25, t.hex); },

  red(t) { // 8 Chifley: two glass stacks held by red steel, with open floors at the foot, waist and top
    const y1 = t.ground + 20, a = t.ground + 72, b = a + 12, c = t.top - 9, core = t.about(t.ring, 0.45), red = '#b32d22'; t.block(core, t.foot, t.top, 10.25, '#a9adad'); for (const [p, q] of [[y1, a], [b, c]]) { t.block(t.ring, p, q, 10.25, t.hex); t.s.color('#b9b7b0'); const v = t.ring; t.s.quad(...v.slice(0, 4).map((r) => [r[0], p, r[1]]), [0, -1, 0], v.slice(0, 4).map(() => [0, 0, 9, t.seed])); }
    for (const e of t.edges.slice(0, 4)) { t.skin(e, 1.2, y1, t.top); for (const f of [0.02, 0.35, 0.65, 0.98]) t.bar(t.on(e, f, t.foot, 0.7), t.on(e, f, t.top, 0.7), 0.5, red); for (const [p, q] of [[t.ground, y1], [a, b], [c, t.top]]) for (const [f, h] of [[0.02, 0.35], [0.98, 0.65]]) t.bar(t.on(e, f, p, 0.7), t.on(e, h, q, 0.7), 0.4, red); t.bar(t.on(e, 0, t.top, 0.7), t.on(e, 1, t.top, 0.7), 0.5, red); }
  },
};

/** Build a tower by hand. Returns false when it has no special shape. */
export function buildTower(shape, world, b, ring, foot, ground, seed) { const make = SHAPES[b.h]; if (!make) return false; make(new Tower(shape, world, b, ring, foot, ground, seed)); return true; }

