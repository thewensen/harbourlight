// Central Station: the sandstone front and its clock tower, the arched concourse roof, the platforms, and the banks and
// bridges that bring trains and trams in over the streets. Outlines and storeys come from OpenStreetMap, the clock tower's
// height and the arrangement of the building from heritage listings; smaller parts are estimated from written descriptions.
import * as THREE from 'three';
import { sites, cap, PLAIN, BLOCKS, BRICKS, PAINT } from './site.js';
import { Shape } from './shape.js';
import { stage, clock } from './heritage.js';
import { insideRings, ringArea } from './world.js';
import { height } from './ground.js';
import { lit } from './sky.js';
import { openTrack, walk } from './rails.js';
import { tramShapes } from './traffic.js';

const STONE = '#c9ae80', TRIM = '#dac8a2', STEEL = '#59605f', DARK = '#23282a', ROOF = '#7b8587', FLOOR = 18.45; // the concourse and the tram terrace share one level

/** Height of the rails: level with the yard, or on the bank and bridges north-east of it. */
const BANK = [[1330, 16.4], [1405, 17.3], [1455, 17.45], [1570, 18.15], [1620, 19], [1741, 19.15], [1790, 19.3]];
function run(table, k) { let i = 1; while (i < table.length - 1 && k > table[i][0]) i++; const [a, p] = table[i - 1], [b, q] = table[i]; return p + (q - p) * Math.min(1, Math.max(0, (k - a) / (b - a))); }
const DEEP = 1.1; // how thick the bridges are
const onBank = (x, z) => x > -215 && z < 1790;
const railLevel = (x, z) => { const g = height(x, z); return onBank(x, z) ? Math.max(z > 1741 ? g : -9, run(BANK, z)) : g; };
/** The road up to the front of the station, as a share of the way along it. */
const driveLevel = (x, z) => { const t = ((x + 221) * -69 + (z - 1494) * 118) / 18685; return Math.max(height(x, z) + 0.05, 10.2 + Math.min(1.02, Math.max(-0.1, t)) * 8.2); };

function ramp(data) { // the tram loop, with its height at every step
  const r = data.central.ramp.map((p) => p.map((v) => v / 10)), out = [];
  for (let i = 0; i + 1 < r.length; i++) { const [ax, az, ay] = r[i], [bx, bz, by] = r[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3); for (let k = 0; k < n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, g = height(x, z), a = ay || height(ax, az), b = by || height(bx, bz); out.push([x, z, ay && by && x < -205 && z < 1610 ? driveLevel(x, z) : ay || by ? Math.max(g, a + (b - a) * t) : g]); } }
  return out;
}

export function buildCentral(data, world, scene) {
  const pieces = data.central.pieces.map((p) => ({ ...p, r: p.r.map((v) => v / 10) })), loop = ramp(data), nearLoop = (x, z, d) => loop.some((p) => Math.hypot(p[0] - x, p[1] - z) < d);
  sites(world, scene, (raise) => {
    raise(null, (site) => structures(site(0, 0, 0), pieces, nearLoop, loop, world));
    raise(null, (site) => furniture(site, data, world));
    raise(null, (site) => station(site, world));
  });
  openTrack(data.central.tracks.concat(), railLevel, scene);
  const table = new Map(loop.map((p) => [Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10), p[2]])), near = (x, z) => table.get(Math.round(x * 10) + ',' + Math.round(z * 10)) ?? loop.reduce((m, p) => { const d = Math.hypot(p[0] - x, p[1] - z); return d < m[0] ? [d, p[2]] : m; }, [1e9, 0])[1];
  openTrack([loop.flatMap(([x, z]) => [x * 10, z * 10])], (x, z) => near(x, z) + 0.03, scene);
}

/** Anything on the ground joined by walls to something above it: banks, bridges, the front drive and the platforms. */
function structures(f, pieces, nearLoop, loop, world) {
  const levels = { rail: (x, z) => run(BANK, z), drive: driveLevel, platform: (x, z) => height(x, z) + 0.95 }, parts = { bank: [], bridge: [] };
  for (const p of pieces) {
    let cx = 0, cz = 0; const n = p.r.length / 2; for (let i = 0; i < p.r.length; i += 2) { cx += p.r[i] / n; cz += p.r[i + 1] / n; }
    p.c = [cx, cz]; if (p.o && Array.from({ length: n }, (_, i) => [p.r[i * 2], p.r[i * 2 + 1]]).some(([x, z]) => levels[p.k](x, z) - DEEP - height(x, z) < 2.5)) p.o = 0; // no headroom: filled in
    if (p.k === 'platform') { p.y = levels.platform(cx, cz); p.at = () => p.y; world.addPrism([p.r], p.y - 3, p.y); } else p.at = levels[p.k];
  }
  const inside = (x, z, k) => pieces.find((q) => q.k === k && Math.hypot(q.c[0] - x, q.c[1] - z) < 75 && insideRings([q.r], x, z));
  for (const p of pieces) {
    const { r, k, at } = p, open = p.o, sign = ringArea(r) > 0 ? 1 : -1, hex = k === 'rail' ? '#77716a' : k === 'drive' ? '#6d6a66' : '#a39c90', wall = k === 'platform' ? '#8b857b' : STONE;
    f.put(PLAIN, (s) => {
      const from = s.p.length; s.color(hex).flat([r], 0); for (let i = from; i < s.p.length; i += 3) s.p[i + 1] = at(s.p[i], s.p[i + 2]); const top = s.p.slice(from);
      if (k !== 'platform') { if (open) { const low = s.p.length; s.color('#6f6a60').flat([r], 0); for (let i = low; i < s.p.length; i += 3) { s.p[i + 1] = at(s.p[i], s.p[i + 2]) - DEEP; s.n[i + 1] = -1; } parts.bridge.push(...top, ...s.p.slice(low)); } else { parts.bank.push(...top); let low = Infinity; for (let i = 1; i < top.length; i += 3) low = Math.min(low, top[i]); world.addPrism([r], 2, low - 0.05); } }
    });
    f.put(k === 'platform' ? PLAIN : k === 'rail' ? BRICKS : BLOCKS, (s) => {
      for (let i = 0; i < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[(i + 2) % r.length], bz = r[(i + 3) % r.length], d = Math.hypot(bx - ax, bz - az); if (d < 0.05) continue;
        const nx = ((bz - az) / d) * sign, nz = (-(bx - ax) / d) * sign, mx = (ax + bx) / 2 + nx * 0.25, mz = (az + bz) / 2 + nz * 0.25, next = inside(mx, mz, k); if (next && (open || !next.o)) continue;
        const ya = at(ax, az), yb = at(bx, bz), low = (x, z, y) => (open ? y - DEEP : k === 'platform' ? y - 2 : Math.min(y - 1.5, height(x, z) - 1));
        s.color(k === 'rail' && !open ? '#8f6250' : open ? '#8f8a7e' : wall).quad([ax, low(ax, az, ya), az], [bx, low(bx, bz, yb), bz], [bx, yb, bz], [ax, ya, az], [nx, 0, nz]);
        if (k === 'platform' && !next && d > 2) { const L = (o, x, z) => [x - nx * o, p.y + 0.03, z - nz * o]; s.color('#d9b53a').quad(L(0.75, ax, az), L(0.75, bx, bz), L(0.95, bx, bz), L(0.95, ax, az), [0, 1, 0]); } // yellow line
        if (next || k === 'platform') continue;
        const drop = Math.min(ya, yb) - height(mx + nx, mz + nz), e = (o, h, x, z, y) => [x - nx * o, y + h, z - nz * o]; if (drop < 0.8 || nearLoop(mx, mz, 3.2) || (mz > 1622 && mx < -190) || d < 0.4) continue;
        s.color(k === 'rail' ? '#7c8078' : TRIM); const h = 1.05; // a low wall along the edge
        s.quad(e(0, 0, ax, az, ya), e(0, 0, bx, bz, yb), e(0, h, bx, bz, yb), e(0, h, ax, az, ya), [nx, 0, nz]); s.quad(e(0.35, 0, ax, az, ya), e(0.35, 0, bx, bz, yb), e(0.35, h, bx, bz, yb), e(0.35, h, ax, az, ya), [-nx, 0, -nz]); s.quad(e(0, h, ax, az, ya), e(0, h, bx, bz, yb), e(0.35, h, bx, bz, yb), e(0.35, h, ax, az, ya), [0, 1, 0]);
        world.addPrism([[ax, az, bx, bz, bx - nx * 0.35, bz - nz * 0.35, ax - nx * 0.35, az - nz * 0.35]], Math.min(ya, yb) - 1, (ya + yb) / 2 + h);
      }
    });
  }
  world.addRelief(parts.bank, { base: 2 }); world.addRelief(parts.bridge);
  // the tram viaduct, from the station's terrace down beside the park
  const first = loop.findIndex((p) => p[0] > -197.5 && p[2] > 18 && p[1] > 1670), open = [], solid = [];
  f.put(PLAIN, (s) => {
    for (let i = first; i + 1 < loop.length; i++) {
      const [a, b] = [loop[i], loop[i + 1]], over = (p) => p[2] - height(p[0], p[1]); if (over(a) < 0.12 && over(b) < 0.12) continue;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = (j) => { const [p, n] = [loop[Math.max(0, j - 1)], loop[Math.min(loop.length - 1, j + 1)]], l = Math.hypot(n[0] - p[0], n[1] - p[1]) || 1; return [-(n[1] - p[1]) / l, (n[0] - p[0]) / l]; }, high = Math.min(over(a), over(b)) > 3.6, W = 2.6, P = (p, j, v, y) => { const o = q(j); return [p[0] + o[0] * v, y, p[1] + o[1] * v]; };
      const top = [P(a, i, -W, a[2]), P(b, i + 1, -W, b[2]), P(b, i + 1, W, b[2]), P(a, i, W, a[2])], under = high ? [a[2] - 1.2, b[2] - 1.2] : [height(a[0], a[1]) - 1, height(b[0], b[1]) - 1], from = s.p.length;
      s.color('#8d877c').quad(...top, [0, 1, 0]); (high ? open : solid).push(...s.p.slice(from)); if (!high) world.addPrism([top.flatMap((v) => [v[0], v[2]])], 2, Math.min(a[2], b[2]) - 0.05);
      if (high) { const k = s.p.length; s.color('#77736a').quad(P(a, i, -W, under[0]), P(b, i + 1, -W, under[1]), P(b, i + 1, W, under[1]), P(a, i, W, under[0]), [0, -1, 0]); open.push(...s.p.slice(k)); }
      for (const e of [1, -1]) {
        const n = [q(i)[0] * e, 0, q(i)[1] * e], rail = over(a) > 0.6; s.color(STONE).quad(P(a, i, e * W, under[0]), P(b, i + 1, e * W, under[1]), P(b, i + 1, e * W, b[2]), P(a, i, e * W, a[2]), n); if (!rail) continue;
        for (const v of [W, W - 0.25]) s.color(TRIM).quad(P(a, i, e * v, a[2]), P(b, i + 1, e * v, b[2]), P(b, i + 1, e * v, b[2] + 1), P(a, i, e * v, a[2] + 1), v === W ? n : n.map((k) => -k)); s.quad(P(a, i, e * W, a[2] + 1), P(b, i + 1, e * W, b[2] + 1), P(b, i + 1, e * (W - 0.25), b[2] + 1), P(a, i, e * (W - 0.25), a[2] + 1), [0, 1, 0]);
        const [A, B, C, D] = [P(a, i, e * W, 0), P(b, i + 1, e * W, 0), P(b, i + 1, e * (W - 0.25), 0), P(a, i, e * (W - 0.25), 0)]; world.addPrism([[A, B, C, D].flatMap((k) => [k[0], k[2]])], Math.min(a[2], b[2]) - 1, Math.max(a[2], b[2]) + 1);
      }
      if (high && i % 4 === 0) { const [x, z] = a, g = height(x, z); if (world.kind(x, z) !== 'road') { s.color(STONE).box(x, g - 1, z, 3.4, a[2] - g, 1.4, Math.atan2(b[0] - a[0], b[1] - a[1])); world.addPrism([[x - 1, z - 1, x + 1, z - 1, x + 1, z + 1, x - 1, z + 1]], g - 1, a[2] - 1); } }
    }
  });
  if (open.length) world.addRelief(open); if (solid.length) world.addRelief(solid, { base: 2 });
}

/** One carriage of a double-deck train standing along u. */
function carriage(f, u, v, y, end) {
  const L = 19.6, W = 1.5; f.solid(u, v, L, W * 2, y - 1, y + 4.3);
  f.put(PLAIN, (s) => {
    const at = (a, h, b) => f.P(u + a, y + h, v + b), side = (a0, a1, h0, h1, hex, o = 0) => { s.color(hex); for (const e of [1, -1]) s.quad(at(a0, h0, e * (W + o)), at(a1, h0, e * (W + o)), at(a1, h1, e * (W + o)), at(a0, h1, e * (W + o)), f.N(0, 0, e)); };
    side(-L / 2, L / 2, 0.55, 3.9, '#b9bfc2'); side(-6.2, 6.2, 1.0, 1.85, '#12181b', 0.02); side(-6.2, 6.2, 2.75, 3.6, '#12181b', 0.02); side(-L / 2, L / 2, 2.12, 2.4, '#d99a2b', 0.02); side(-L / 2, L / 2, 0.25, 0.55, '#33383a', -0.15);
    for (const a of [-7.6, 7.6]) { side(a - 0.75, a + 0.75, 0.95, 3.15, '#e0ac3a', 0.03); side(a - 0.55, a - 0.08, 1.7, 2.8, '#12181b', 0.05); side(a + 0.08, a + 0.55, 1.7, 2.8, '#12181b', 0.05); }
    s.color('#9ba3a6'); for (const e of [1, -1]) s.quad(at(-L / 2, 3.9, e * W), at(L / 2, 3.9, e * W), at(L / 2, 4.3, e * 0.8), at(-L / 2, 4.3, e * 0.8), f.N(0, 0.8, e * 0.5)); s.quad(at(-L / 2, 4.3, -0.8), at(L / 2, 4.3, -0.8), at(L / 2, 4.3, 0.8), at(-L / 2, 4.3, 0.8), [0, 1, 0]);
    for (const e of [1, -1]) { const nose = end === e; s.color(nose ? '#e0ac3a' : '#4a5053').quad(at((e * L) / 2, 0.4, -W), at((e * L) / 2, 0.4, W), at((e * L) / 2, 3.95, W), at((e * L) / 2, 3.95, -W), f.N(e, 0, 0)); if (!nose) continue; s.color('#12181b').quad(at((e * L) / 2 + 0.03, 1.9, -1.25), at((e * L) / 2 + 0.03, 1.9, 1.25), at((e * L) / 2 + 0.03, 3.3, 1.15), at((e * L) / 2 + 0.03, 3.3, -1.15), f.N(e, 0, 0)); s.color('#ffffff', 1.6); for (const b of [-1, 1]) s.quad(at((e * L) / 2 + 0.04, 1.15, b - 0.2), at((e * L) / 2 + 0.04, 1.15, b + 0.2), at((e * L) / 2 + 0.04, 1.4, b + 0.2), at((e * L) / 2 + 0.04, 1.4, b - 0.2), f.N(e, 0, 0)); }
  });
}

const CANOPIES = [[-270.8, 1830.8, 132, 12.4, 146.6], [-251.5, 1842.6, 132, 12.4, 146.6], [-232.2, 1842.6, 162, 10.9, 145.6], [-218.7, 1851.5, 162, 10.4, 146.7], [-204.5, 1860.9, 162, 11.5, 147.3], [-190.5, 1869.6, 162, 13, 148.1]];

function furniture(site, data, world) {
  for (const [x, z, l, w, a] of CANOPIES) { // long gently pitched roofs on a row of posts
    const f = site(x, z, a), y = f.ground(0, 0) + 0.95, n = Math.round(l / 12);
    for (let i = 0; i < n; i++) { const u = -l / 2 + ((i + 0.5) * l) / n, g = f.ground(u, 0) + 0.95; f.column(u, 0, g, y + 4.1 - g, 0.16, '#4d5a52', 7); for (const e of [1, -1]) f.strut([u, y + 2.9, 0], [u, y + 4.05, e * w * 0.36], 0.14, '#4d5a52'); }
    canopy(f, 0, 0, l, w, y + 4, 0.7, ROOF, '#e4e0d2');
    for (let i = 0; i + 1 < n; i += 2) { const u = -l / 2 + ((i + 1) * l) / n, g = f.ground(u, 0) + 0.95; f.box(u, g, 0, 2.6, 0.45, 1, '#6a4b33').solid(u, 0, 2.6, 1, g - 0.5, g + 0.45); f.box(u, y + 3, 0, 2.4, 0.42, 0.12, '#1e2a3a'); }
  }
  // trains standing at the platforms, each on the nearest real track
  const tracks = data.central.tracks.map((l) => walk(l, 5));
  for (const [x, z, a, side, cars] of [[-218.7, 1851.5, 146.7, 1, 8], [-190.5, 1869.6, 148.1, -1, 8], [-251, 1866, 146.6, -1, 8], [-321.6, 1794.8, 147, 1, 6], [-309.6, 1813.4, 146.8, -1, 6], [-381.7, 1822.4, 146.9, 1, 6]]) {
    const f = site(x, z, a); let best = null;
    for (const t of tracks) for (const p of t) { const dx = p.x - x, dz = p.z - z, u = dx * f.sin + dz * f.cos, v = dx * f.cos - dz * f.sin; if (Math.abs(u) < 6 && v * side > 3 && (!best || v * side < best * side)) best = v; }
    if (best === null || Math.abs(best) > 14) { console.warn('no track beside', x, z); continue; }
    for (let i = 0; i < cars; i++) { const u = (i - (cars - 1) / 2) * 20.2; carriage(f, u, best, f.ground(u, best) + 0.1, i === 0 ? -1 : i === cars - 1 ? 1 : 0); }
  }
  // portals that hold the overhead wires across the yard and along the bank
  for (const [x, z, w, a] of [[-68, 1385, 26, 97], [-76, 1470, 30, 97], [-84, 1530, 30, 97], [-100, 1610, 34, 105], [-160, 1770, 34, 57], [-330, 1960, 70, 57], [-270, 1995, 60, 57]]) {
    const f = site(x, z, a), y = Math.max(f.ground(0, 0), onBank(x, z) ? run(BANK, z) : 0), k = 7.4; for (const e of [1, -1]) { const g = Math.min(f.ground((e * w) / 2, 0), y); f.box((e * w) / 2, g - 0.5, 0, 0.35, y - g + k + 0.5, 0.35, STEEL).solid((e * w) / 2, 0, 0.4, 0.4, g - 0.5, y + k); } f.box(0, y + k - 0.2, 0, w, 0.16, 0.3, STEEL).box(0, y + k - 0.95, 0, w, 0.16, 0.3, STEEL);
    for (let u = -w / 2; u < w / 2 - 1; u += 2.4) f.strut([u, y + k - 0.9, 0], [u + 1.2, y + k - 0.1, 0], 0.1, STEEL).strut([u + 1.2, y + k - 0.1, 0], [u + 2.4, y + k - 0.9, 0], 0.1, STEEL);
  }
}

/** A thin two-way roof that can be stood on and walked under. */
export function canopy(f, u, v, l, w, y, rise, hex, under) {
  const p = []; f.put(PLAIN, (s) => {
    const L = l / 2, W = w / 2, P = (a, b, k) => f.P(u + a, y + k, v + b); for (const e of [1, -1]) { let k = s.p.length; s.color(hex).quad(P(-L, e * W, 0.25), P(L, e * W, 0.25), P(L, 0, rise + 0.25), P(-L, 0, rise + 0.25), f.N(0, W, e * rise)); s.color(under).quad(P(-L, e * W, 0), P(L, e * W, 0), P(L, 0, rise), P(-L, 0, rise), f.N(0, -W, -e * rise)); p.push(...s.p.slice(k)); s.color(under).quad(P(-L, e * W, 0), P(L, e * W, 0), P(L, e * W, 0.28), P(-L, e * W, 0.28), f.N(0, 0, e)); s.quad(P(e * L, -W, 0), P(e * L, 0, rise), P(e * L, 0, rise + 0.28), P(e * L, -W, 0.28), f.N(e, 0, 0)); s.quad(P(e * L, W, 0), P(e * L, 0, rise), P(e * L, 0, rise + 0.28), P(e * L, W, 0.28), f.N(e, 0, 0)); }
  }); f.world.addRelief(p); return f;
}

const OUTLINE = [[-325.9, 1666.3], [-341.9, 1687.7], [-343, 1690.5], [-342.5, 1694.3], [-332.5, 1701.4], [-297.8, 1647.1], [-208.2, 1705.6], [-234.9, 1745.9], [-227.1, 1750.9], [-223.2, 1751.2], [-220.6, 1750.1], [-188.5, 1699.8], [-188.6, 1697.2], [-189.7, 1695.8], [-280.6, 1636.3], [-292.7, 1627.7], [-295, 1627.8], [-296.6, 1629.1], [-304.6, 1641.7], [-314.7, 1649.4]];

function station(site, world) {
  const top = world.roofs.Central ?? 36;
  // the sandstone walls: three storeys of openings, a deep cornice, and a balustrade along the top
  let area = 0; OUTLINE.forEach(([ax, az], i) => { const [bx, bz] = OUTLINE[(i + 1) % OUTLINE.length]; area += ax * bz - bx * az; }); const sign = area > 0 ? 1 : -1;
  OUTLINE.forEach(([ax, az], i) => {
    const [bx, bz] = OUTLINE[(i + 1) % OUTLINE.length], l = Math.hypot(bx - ax, bz - az), nx = ((bz - az) / l) * sign, nz = (-(bx - ax) / l) * sign, f = site((ax + bx) / 2, (az + bz) / 2, (Math.atan2(bx - ax, bz - az) * 180) / Math.PI), e = f.cos * nx - f.sin * nz > 0 ? 1 : -1;
    f.box(0, top - 1.7, e * 0.25, l + 0.5, 0.7, 0.9, TRIM).box(0, top - 6.3, e * 0.12, l, 0.35, 0.4, TRIM).box(0, FLOOR + 7.6, e * 0.15, l, 0.5, 0.5, TRIM).box(0, top + 1, -e * 0.3, l, 0.25, 0.5, TRIM).box(0, top - 0.02, -e * 0.3, l, 0.22, 0.5, TRIM); f.solid(0, -e * 0.3, l, 0.4, top - 0.5, top + 1.2);
    for (let k = 0, n = Math.round(l / 0.75); k < n; k++) if (k % 8 === 0) f.box(-l / 2 + ((k + 0.5) * l) / n, top, -e * 0.3, 0.6, 1.35, 0.6, TRIM); else f.box(-l / 2 + ((k + 0.5) * l) / n, top + 0.2, -e * 0.3, 0.22, 0.8, 0.22, TRIM);
    if (l < 8) return; const n = Math.round(l / 5.4), step = l / n;
    for (let k = 0; k < n; k++) {
      const u = -l / 2 + (k + 0.5) * step; if (Math.hypot(...[0, 1].map((q) => f.xz(u, e)[q] - [-308, 1644.8][q])) < 6.5) continue;
      if (Math.min(...[[-270.5, 1642.9], [-280.6, 1658.3]].map(([x, z]) => Math.hypot(f.xz(u, 0)[0] - x, f.xz(u, 0)[1] - z))) > 5.8) f.opening(u, 0, 0, e, FLOOR + 0.25, 3, 6.2, 'round', { rim: TRIM }); f.opening(u, 0, 0, e, FLOOR + 9, 2, 3.1, 'square'); f.opening(u, 0, 0, e, top - 5.2, 1.9, 2.9, 'round');
      f.box(u + step / 2, FLOOR + 8.1, e * 0.15, 0.7, top - FLOOR - 9.8, 0.3, TRIM);
    }
  });
  clockTower(site(-308, 1644.8, 57.8));

  // the way through from the tram terrace to the concourse, with an arch at each end
  const way = site(-275.55, 1650.6, -33.3), D = 18.4, R = 3.3, crown = 26.05; way.box(0, FLOOR - 0.4, 0, D + 1.6, 0.43, R * 2, '#b9b2a4').solid(0, 0, D + 1.6, R * 2, 14, FLOOR); way.box(0, crown - 0.12, 0, D - 0.1, 0.1, R * 2, '#e3dcc8');
  for (const e of [1, -1]) { for (const o of [1, -1]) way.box((e * D) / 2, FLOOR, o * (R + 0.45), 0.5, crown - FLOOR - 0.2, 0.9, TRIM); way.box((e * D) / 2, crown - 0.35, 0, 0.5, 0.8, R * 2 + 1.8, TRIM); }
  for (const u of [-5, 0, 5]) way.box(u, crown - 0.5, 0, 0.35, 0.4, R * 2, TRIM).box(u, crown - 0.62, 0, 1.6, 0.12, 0.3, '#fff3d6');

  // a wall of luggage lockers; number 64 matters in the story
  const k = site(-271.6, 1665.4, 56.9); k.box(0, FLOOR, 0, 7.2, 2.1, 0.7, '#3c5560').solid(0, 0, 7.2, 0.7, FLOOR - 1, FLOOR + 2.1); for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) { const mine = i === 6 && j === 1, u = -3.3 + i * 0.6; k.box(u, FLOOR + 0.1 + j * 0.66, -0.36, 0.55, 0.6, 0.06, mine ? '#e0a83c' : (i + j) % 5 ? '#6d8a92' : '#7f9aa1').box(u + 0.18, FLOOR + 0.36 + j * 0.66, -0.41, 0.05, 0.1, 0.05, '#d9dcd8'); }

  // the concourse behind it: level floor, and a high arched roof with a glazed crown
  const h = site(-260.1, 1687.2, 56.9), L = 106.6, W = 25.9, sill = FLOOR + 8.4, rise = 7.4, N = 14, arc = (i, o = 0) => { const a = (i / N) * Math.PI; return [(-Math.cos(a) * (W + o)) / 2, sill + Math.sin(a) * (rise + o)]; };
  h.solid(0, -1, L, W + 3, 12, FLOOR); h.box(0, FLOOR - 0.35, -1, L, 0.38, W + 3, '#b9b2a4');
  h.put(PLAIN, (s) => { s.color('#7f786c'); for (let u = -48; u < 52; u += 8) s.quad(h.P(u, FLOOR + 0.045, -14), h.P(u + 0.5, FLOOR + 0.045, -14), h.P(u + 0.5, FLOOR + 0.045, 12), h.P(u, FLOOR + 0.045, 12), [0, 1, 0]); });
  const shell = []; h.put(PLAIN, (s) => {
    for (let i = 0; i < N; i++) for (let k = 0; k < 20; k++) {
      const [v0, y0] = arc(i), [v1, y1] = arc(i + 1), [V0, Y0] = arc(i, 0.5), [V1, Y1] = arc(i + 1, 0.5), u0 = -L / 2 + (k * L) / 20, u1 = u0 + L / 20, m = ((i + 0.5) / N) * Math.PI, glass = i > 4 && i < 9 && k % 5 !== 0, n = h.N(0, Math.sin(m), -Math.cos(m)), from = s.p.length;
      s.color(glass ? '#a9bfc6' : '#6f7d79', glass ? 1.1 : 1).quad(h.P(u0, Y0, V0), h.P(u1, Y0, V0), h.P(u1, Y1, V1), h.P(u0, Y1, V1), n); s.color(glass ? '#dfe9ea' : '#e3dcc8', glass ? 1.4 : 1).quad(h.P(u0, y0, v0), h.P(u1, y0, v0), h.P(u1, y1, v1), h.P(u0, y1, v1), n.map((q) => -q)); shell.push(...s.p.slice(from));
    }
    s.color('#55635c'); for (let k = 0; k <= 10; k++) for (let i = 0; i < N; i++) { const u = -L / 2 + (k * L) / 10, [v0, y0] = arc(i, -0.05), [v1, y1] = arc(i + 1, -0.05), [w0, z0] = arc(i, -1.1), [w1, z1] = arc(i + 1, -1.1); for (const o of [-0.12, 0.12]) s.quad(h.P(u + o, y0, v0), h.P(u + o, y1, v1), h.P(u + o, z1, w1), h.P(u + o, z0, w0), h.N(o, 0, 0)); s.quad(h.P(u - 0.12, z0, w0), h.P(u + 0.12, z0, w0), h.P(u + 0.12, z1, w1), h.P(u - 0.12, z1, w1), h.N(0, -1, 0)); }
  }); world.addRelief(shell);
  for (let k = 0; k <= 10; k++) { const u = -L / 2 + (k * L) / 10; h.box(u, FLOOR, -W / 2, 0.7, sill - FLOOR, 0.7, '#55635c').solid(u, -W / 2, 0.7, 0.7, FLOOR - 1, sill); if (k < 10) h.arch(u + L / 20, -W / 2 + 0.2, 1, sill, L / 10 - 0.7, '#55635c').arch(u + L / 20, -W / 2 - 0.2, -1, sill, L / 10 - 0.7, '#55635c'); }
  h.box(0, sill - 0.4, -W / 2, L, 0.9, 0.8, '#c9c2ae'); for (const e of [1, -1]) h.box(0, sill - 0.4, (e * W) / 2 - 0.4 * (e > 0), L, 0.9, 0.5, TRIM);
  h.box(0, FLOOR + 4.6, -W / 2 + 1.2, 22, 2.4, 0.5, '#15202b'); h.put(PLAIN, (s) => { for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const u = -9.9 + i * 2.3; s.color(j ? '#e9c565' : '#dfe6ea', 1.3).quad(h.P(u, FLOOR + 6.55 - j * 0.36, -W / 2 + 1.47), h.P(u + (j ? 1.1 + ((i * 7 + j * 3) % 5) * 0.15 : 1.9), FLOOR + 6.55 - j * 0.36, -W / 2 + 1.47), h.P(u + (j ? 1.1 + ((i * 7 + j * 3) % 5) * 0.15 : 1.9), FLOOR + 6.7 - j * 0.36, -W / 2 + 1.47), h.P(u, FLOOR + 6.7 - j * 0.36, -W / 2 + 1.47), h.N(0, 0, 1)); } }); // the big departures board, with bars for words
  for (const u of [-9, 9]) h.box(u, FLOOR, -W / 2 + 1.2, 0.3, 4.6, 0.3, DARK).solid(u, -W / 2 + 1.2, 0.3, 0.3, FLOOR - 1, FLOOR + 4.6);
  for (const u of [-38, -26, 26, 38]) h.box(u, FLOOR, 0, 4.4, 0.45, 1.6, '#6a4b33').box(u, FLOOR + 0.45, 0, 4.4, 0.6, 0.12, '#6a4b33').solid(u, 0, 4.4, 1.6, FLOOR - 1, FLOOR + 0.45);

  // the terrace in front, over an arcade along Eddy Avenue, with a glazed roof across the tram stop
  const t = site(-236.8, 1654.5, 56.8), E = 8.7, l = 93.3; t.solid(0, 0, l, E * 2, 2, FLOOR); t.box(0, FLOOR - 0.4, 0, l + 0.4, 0.44, E * 2 + 0.6, '#aaa293');
  for (const e of [1, -1]) t.box((e * l) / 2, 6, 0, 0.1, FLOOR - 6.2, E * 2, STONE, BLOCKS); t.box(0, 6, E, l, FLOOR - 6.2, 0.1, STONE, BLOCKS); t.box(0, FLOOR - 0.9, E + 0.15, l + 0.3, 0.55, 0.6, TRIM);
  for (let i = 0, n = 15, step = l / n; i < n; i++) { const u = -l / 2 + (i + 0.5) * step, g = Math.max(t.ground(u - 2, E + 0.6), t.ground(u + 2, E + 0.6)), k = FLOOR - 1.3 - g; if (k > 2.6) t.opening(u, E + 0.06, 0, 1, g + 0.02, Math.min(4.3, k * 1.3), k, 'round', { hex: '#2a2620', rim: TRIM, bars: null }); if (k > 2.6) t.box(u, g + k * 0.52, E + 0.35, 3.2, 0.5, 0.25, ['#30503f', '#6b2f2a', '#2d3f56', '#7a6233'][i % 4]); }
  t.solid(0, E - 0.1, l - 1, 0.35, FLOOR - 0.5, FLOOR + 1.05); t.box(0, FLOOR + 0.85, E - 0.1, l - 1, 0.22, 0.45, TRIM); for (let u = -l / 2 + 0.9; u < l / 2 - 0.8; u += 0.8) t.box(u, FLOOR, E - 0.1, 0.24, 0.86, 0.24, TRIM);
  for (let i = 0; i <= 10; i++) { const u = -l / 2 + 1 + (i * (l - 2)) / 10; t.column(u, E - 1.4, FLOOR + 0.35, 6.6, 0.24, '#4e5a57', 8); t.strut([u, FLOOR + 6.9, E - 0.6], [u, FLOOR + 9.6, 0], 0.22, '#4e5a57').strut([u, FLOOR + 6.9, 8.3 - E * 2], [u, FLOOR + 9.6, 0], 0.22, '#4e5a57').strut([u, FLOOR + 6.9, E - 1], [u, FLOOR + 6.9, -E + 0.5], 0.1, '#4e5a57'); }
  canopy(t, 0, -0.1, l, E * 2 - 0.6, FLOOR + 7, 2.9, '#aebfc3', '#dbe3e2');
  t.box(0, FLOOR, -5.2, 30, 0.28, 2.6, '#8e887c').solid(0, -5.2, 30, 2.6, FLOOR - 1, FLOOR + 0.28);
  tram(site(-236.8, 1654.5, 56.8), world);

  // the newer roof over the way to the electric platforms
  const m = site(-226.5, 1755.3, 56.8); canopy(m, 0, 0, 70.5, 40.9, FLOOR + 8.4, 1.6, '#8f979a', '#c9bda6');
  for (let i = 0; i < 6; i++) for (const v of [-16, 0, 16]) { const u = -30 + i * 12, g = m.ground(u, v); if (!world.isSolid(...m.xz(u, v), g + 1.4) && !world.isSolid(...m.xz(u, v), g + 5)) m.column(u, v, g, FLOOR + 8.5 - g + (v ? 0.3 : 1.5), 0.24, '#d5d2c8', 9); }
}

/** A tram waiting at the front door, on the inner track of the terrace. */
function tram(f) {
  const [cab, middle] = tramShapes(), rail = -1.6; // metres from the middle of the terrace
  f.put(PLAIN, (s) => {
    [[cab, -1], [middle, 1], [middle, 1], [middle, 1], [cab, 1]].forEach(([part, way], i) => {
      const u0 = (i - 2) * 6.6 - 4; f.solid(u0, rail, 6.8, 2.6, FLOOR - 1, FLOOR + 3.5);
      for (let k = 0; k < part.p.length; k += 3) { const [x, y, z] = f.P(u0 + way * part.p[k + 2], FLOOR + 0.05 + part.p[k + 1], rail + way * part.p[k]); s.p.push(x, y, z); s.n.push(...f.N(way * part.n[k + 2], part.n[k + 1], way * part.n[k])); s.c.push(part.c[k], part.c[k + 1], part.c[k + 2]); }
    });
  });
}

function clockTower(f) {
  const g = f.ground(0, 0), w = 9.3, y1 = g + 37.5, y2 = y1 + 9.2, y3 = y2 + 9.4; // shaft, clocks, open belfry
  f.box(0, g - 3, 0, w, y1 - g + 3, w, STONE, BLOCKS).solid(0, 0, w, w, g - 3, y2 + 0.4); for (const i of [1, -1]) for (const j of [1, -1]) f.box((i * w) / 2 - i * 0.6, g - 3, (j * w) / 2 - j * 0.6, 1.7, y1 - g + 3, 1.7, TRIM, BLOCKS);
  for (const [y, o] of [[g + 6, 0.7], [g + 19, 0.7], [y1 - 7, 0.6], [y1 - 0.2, 1.4]]) f.box(0, y, 0, w + o, 0.55, w + o, TRIM);
  for (let q = 0; q < 4; q++) { const [nu, nv] = [[0, 1], [1, 0], [0, -1], [-1, 0]][q]; for (const [y, h] of [[g + 21.5, 4.2], [g + 27, 2.4]]) for (const k of [-1.7, 1.7]) f.opening((nu * w) / 2 + nv * k, (nv * w) / 2 + nu * k, nu, nv, y, 0.9, h, 'round', { bars: null }); f.opening((nu * w) / 2, (nv * w) / 2, nu, nv, y1 - 5.6, 2.2, 4.2, 'round'); }
  const [x, z] = f.xz(0, 0); f.box(0, y1, 0, w - 0.2, y2 - y1, w - 0.2, STONE, BLOCKS); for (const i of [1, -1]) for (const j of [1, -1]) f.box(i * (w / 2 - 0.8), y1, j * (w / 2 - 0.8), 1.7, y2 - y1, 1.7, TRIM);
  f.put(PLAIN, (s) => clock(s, x, y1 + 4.6, z, w - 0.1, 2.4, f.a)); f.box(0, y2 - 0.3, 0, w + 1.5, 0.75, w + 1.5, TRIM);
  f.put(PLAIN, (s) => stage(s, x, y2 + 0.4, z, w - 1, y3 - y2, f.a, { arches: 3, hex: STONE, open: '#1f1c18' })); f.solid(0, 0, w - 1, w - 1, y2 + 0.4, y3 + 0.6);
  for (const i of [1, -1]) for (const j of [1, -1]) cap(f, i * (w / 2 - 0.9), j * (w / 2 - 0.9), y3 + 0.4, [[1, 0, TRIM], [1, 2], [1.2, 2.05], [1.2, 2.3], [0.95, 2.4, PAINT.copper], [0.6, 3.3], [0.06, 4]], 8);
  cap(f, 0, 0, y3 + 0.4, [[3.5, 0, STONE], [3.5, 3.4], [3.9, 3.45, TRIM], [3.9, 3.9], [3.2, 4, PAINT.copper], [2.9, 5.3], [2, 6.6], [0.9, 7.3], [0.7, 7.4, TRIM], [0.7, 8.6], [0.1, 9.4]], 8, 0.39);
  f.strut([0, y3 + 9.5, 0], [0, y3 + 14, 0], 0.12, '#e8e6df');
}
