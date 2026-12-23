// Civic buildings and churches away from Macquarie Street: the Lands Department, Government House, the Anzac Memorial, the Great Synagogue and others.
// Forms come from the NSW heritage listings and the buildings' own published descriptions; heights no source gives are estimates. No statues are copied.
import { turned, clock } from './heritage.js';
import { height } from './ground.js';
import { PAINT, PLAIN, BLOCKS, battlements, cap, crown, sites, wallAt } from './site.js';

const { trim: TRIM, slate: SLATE, copper: COPPER } = PAINT, SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], LEAD = '#5c636b';

const ringOf = (data, name) => { const r = data.buildings.find((b) => b.n === name && b.b === 0).r[0], out = []; for (let i = 0; i < r.length; i += 2) out.push([r[i] / 10, r[i + 1] / 10]); return out; };

/** A square stone tower from the ground: w wide, h tall, with a cornice at each height in bands and paired openings at each height in lights. */
function tower(f, u, v, w, from, top, hex, { bands = [], lights = [], head = 'round', kind = BLOCKS } = {}) {
  f.box(u, from, v, w, top - from, w, hex, kind).solid(u, v, w, w, from, top);
  for (const y of bands) f.box(u, y, v, w + 0.7, 0.45, w + 0.7, TRIM);
  for (const [y, h, n = 2] of lights) for (const [i, j] of SIDES) for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * (w / (n + 0.6)); f.opening(u + (i * w) / 2 + j * o, v + (j * w) / 2 + i * o, i, j, y, w / (n + 0.6) * 0.62, h, head, { hex: '#2a2621' }); }
}

/** A gabled stone church on a frame whose u runs along its nave: length l, width w, walls up to y. */
export function church(f, l, w, y, rise, hex, { bays = 6, reach = 3, roof = SLATE } = {}) {
  f.roof(0, 0, l - 0.4, w + 0.5, y - 0.1, rise, { hex: roof, wall: hex }); for (const e of [1, -1]) f.gable(e * (l / 2 - 0.2), 0, w + 0.5, y - 0.1, rise, { foot: false });
  const step = (l - 3) / bays;
  for (const e of [1, -1]) for (let i = 0; i <= bays; i++) {
    const u = -l / 2 + 1.5 + i * step, hit = wallAt(f, u, e * (w / 2 + 1), e, reach), glass = wallAt(f, u + step / 2, e * (w / 2 + 1), e, reach);
    if (hit !== null) { const g = f.ground(u, hit + e); f.box(u, g - 0.5, hit + e * 0.35, 0.8, y - g - 0.6, 0.9, hex, BLOCKS).solid(u, hit + e * 0.35, 0.8, 0.9, g - 0.5, y - 1.1).pinnacle(u, hit + e * 0.2, y - 1.1, 0.42, 3.4); }
    if (glass !== null && i < bays) { const g = f.ground(u + step / 2, glass + e); f.opening(u + step / 2, glass, 0, e, g + (y - g) * 0.28, Math.min(2, step * 0.42), (y - g) * 0.58, 'pointed', { bars: TRIM }); }
  }
}

/** Balustrade round a rectangular roof. */
function balustrade(f, l, w, y, hex = TRIM) { for (const [u, v, a, b] of [[0, w / 2, l, 0.4], [0, -w / 2, l, 0.4], [l / 2, 0, 0.4, w], [-l / 2, 0, 0.4, w]]) f.box(u, y - 0.1, v, a, 1.15, b, hex).solid(u, v, a, b, y - 0.2, y + 1.05); }

/** Lands Department: a great copper dome over Bridge Street and a clock tower with an onion top at the other end. */
function lands(site, y) {
  const f = site(59.8, -396.7, -0.5), hex = '#c8ad7d'; // u runs south from Bridge Street
  for (const e of [1, -1]) { f.box(e * 5, y - 0.1, e * 20.4, 24, 3.4, 5, hex, BLOCKS).solid(e * 5, e * 20.4, 24, 5, y - 0.2, y + 3.3); f.side(e * 5, e * 20.4).roof(0, 0, 5, 24, y + 3.3, 3, { hex: LEAD, wall: hex }).gable(e * 2.5, 0, 24, y + 3.3, 3); f.roof(e * 5 - e * 5, e * 15, 40, 9, y, 3.6, { hip: 3, hex: LEAD }); }
  f.box(-21, y - 0.2, 0, 17, 5, 17, hex, BLOCKS).solid(-21, 0, 17, 17, y - 0.3, y + 4.8).box(-21, y + 4.4, 0, 18, 0.6, 18, TRIM).solid(-21, 0, 18, 18, y + 4.4, y + 5);
  cap(f, -21, 0, y + 4.9, [[8.4, 0, hex], [8.4, 3.4], [8.9, 3.5, TRIM], [8.9, 4.1], [8.2, 4.2, COPPER], [7.7, 6.6], [6.3, 9], [4.2, 10.8], [2.2, 11.6], [2, 11.7, TRIM], [2, 14.6], [2.3, 14.7, COPPER], [1.8, 16], [0.7, 16.9], [0.1, 18.8]], 8, 0.39);
  const g = f.ground(35, 0), u = 26.5, w = 8.2, top = y + 21; tower(f, u, 0, w, y - 1, top, hex, { bands: [y + 6, y + 13, top - 0.5], lights: [[y + 7, 4.6, 2]] });
  const [x, z] = f.xz(u, 0); f.put(PLAIN, (s) => clock(s, x, y + 16.8, z, w, 1.9, f.a)); for (const i of [1, -1]) for (const j of [1, -1]) f.pinnacle(u + i * 3.7, j * 3.7, top, 0.6, 3);
  cap(f, u, 0, top, [[3.7, 0, TRIM], [3.7, 1], [3, 1.1, hex], [3, 5], [3.5, 5.1, TRIM], [3.5, 5.6], [3, 5.7, COPPER], [3.5, 7.2], [3.3, 8.8], [2.2, 10.6], [1, 12], [0.4, 13.6], [0.08, 17]], 8, 0.39);
  f.box(31.9, g - 0.5, 0, 0.8, y - g + 1.5, 11, hex, BLOCKS).solid(31.9, 0, 0.8, 11, g - 0.5, y + 1);
}

/** The Great Synagogue: twin towers either side of a wheel window and a three-arched porch, facing Hyde Park. */
function synagogue(site, y) {
  const f = site(49.4, 564.2, 97.3), hex = '#c4a878', g = f.ground(1.5, 0); // u runs out over Elizabeth Street
  f.roof(-20.5, 0, 38, 19, y, 5.4, { hex: SLATE, wall: hex });
  for (const e of [1, -1]) {
    const v = e * 7.4, w = 5, top = g + 25; tower(f, -2.2, v, w, g - 1, top, hex, { bands: [g + 7.4, g + 14.4, g + 18, top - 0.5], lights: [[g + 8.8, 4.4, 2], [g + 19, 4.4, 3]] });
    for (const i of [1, -1]) for (const j of [1, -1]) f.pinnacle(-2.2 + i * 2.2, v + j * 2.2, top, 0.45, 2.6);
    cap(f, -2.2, v, top, [[2.6, 0, TRIM], [2.6, 0.6], [2.45, 0.7, SLATE], [2.5, 1.8], [2, 3.6], [1, 4.9], [0.25, 5.8], [0.05, 8]], 8, 0.39);
  }
  f.box(-1.8, g - 1, 0, 3, 17.6, 9.8, hex, BLOCKS).solid(-1.8, 0, 3, 9.8, g - 1, g + 16.6).roof(-1.8, 0, 3, 9.8, g + 16.6, 4.2, { hex: SLATE, wall: hex }).gable(-0.4, 0, 9.8, g + 16.6, 4.2).rose(-0.28, 0, 1, 0, g + 12.2, 3).pinnacle(-0.4, 0, g + 20.6, 0.35, 2);
  for (const v of [-3.2, 0, 3.2]) f.opening(-0.28, v, 1, 0, g + 0.3, 2.1, 5.8, 'pointed', { hex: '#3a2a20', bars: null }); f.box(-0.3, g + 7.2, 0, 0.6, 0.5, 9.8, TRIM);
}

/** The Anzac Memorial's piers and tall amber windows, over the stepped mass the map gives, and its long pool to the north. */
function anzac(site, y) {
  const f = site(152.4, 915.3, -8.4), stone = '#b7a194', g = f.ground(0, 14); // u runs south
  const half = 8.35, lo = g + 4, hi = g + 17; // the square block
  for (const [i, j] of SIDES) {
    f.opening(i * half, j * half, i, j, lo + 1.4, 5.6, 9.8, 'round', { hex: '#7a5a22', rim: '#a08b7e', bars: '#a08b7e' });
    for (const k of [-6.6, -4, 4, 6.6]) f.box(i * (half + 0.35) + j * k, lo - 0.4, j * (half + 0.35) + i * k, i ? 0.9 : 1.3, hi - lo - (Math.abs(k) > 5 ? 2.4 : 0.6), j ? 0.9 : 1.3, stone, PLAIN).solid(i * (half + 0.35) + j * k, j * (half + 0.35) + i * k, i ? 0.9 : 1.3, j ? 0.9 : 1.3, lo - 0.4, hi - (Math.abs(k) > 5 ? 2.8 : 1));
  }
  const n = -48, w = 22, l = 52, p = Math.max(...[-1, 1].flatMap((a) => [-1, 1].map((b) => f.ground(n + (a * l) / 2, (b * w) / 2)))) + 0.1, low = Math.min(...[-1, 1].flatMap((a) => [-1, 1].map((b) => f.ground(n + (a * l) / 2, (b * w) / 2)))) - 0.5; // Pool of Reflection
  f.box(n, low, 0, l, p - 0.25 - low, w, '#22414a').solid(n, 0, l, w, low, p - 0.25); for (const [u, v, a, b] of [[n, w / 2, l + 1.2, 0.6], [n, -w / 2, l + 1.2, 0.6], [n + l / 2, 0, 0.6, w], [n - l / 2, 0, 0.6, w]]) f.box(u, low, v, a, p - low, b, '#a99a8c').solid(u, v, a, b, low, p);
}

/** Government House: battlements all round, a square tower with corner turrets, and an arched carriage porch. */
const governmentHouse = (data) => (site, y) => {
  const f = site(530, -844, -12), hex = '#c9b083'; battlements(f, ringOf(data, 'Government House'), y, hex);
  tower(f, 6, -1.5, 7.5, y - 1, y + 9, hex, { bands: [y + 4], lights: [[y + 4.8, 2.8, 2]], head: 'pointed' }); crown(f, 6, -1.5, 7.5, y + 9, 3.4); f.box(6, y + 9, -1.5, 0.12, 7, 0.12, '#e9e4d8');
  for (const [u, v] of [[-26, 12], [14, -14], [30, 6], [-14, -20]]) { const [x, z] = f.xz(u, v); if (f.world.isSolid(x, z, y - 2)) cap(f, u, v, y, [[1.6, 0, hex], [1.6, 3.6], [1.95, 3.7, TRIM], [1.95, 4.8], [1.4, 4.85, hex], [0.02, 4.9]], 8, 0.39); }
  for (const u of [-18, 18]) f.chimney(u, 0, y, 3, hex);
};

/** The Conservatorium: pale castellated walls with round corner turrets, once the Governor's stables. */
const conservatorium = (data) => (site, y) => {
  const hex = '#ddd3b9', ring = ringOf(data, 'Greenway Building'), f = site(466.8, -446.5, 0); battlements(f, ring, y, hex, 0.9, 0.8);
  let run = []; const turret = () => { if (run.length > 4) { const n = run.length, x = run.reduce((a, p) => a + p[0], 0) / n - 466.8, z = run.reduce((a, p) => a + p[1], 0) / n + 446.5; cap(f, z, x, y, [[2.1, 0, hex], [2.1, 3], [2.4, 3.1, TRIM], [2.4, 3.6], [2.1, 3.65, hex], [2.1, 4.3], [1.6, 4.35, '#8b8a86'], [0.02, 4.4]], 12); } run = []; };
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; run.push(p); if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 2.6) turret(); }); turret();
};

/** St Stephen's: a sandstone front to Macquarie Street with one tall window, a square tower and a slim copper spire. */
function stStephens(site, y) {
  const f = site(248.6, -18.6, 95.3), hex = '#c6ab7c'; church(f, 35, 17.6, y, 6.5, hex, { bays: 7, reach: 5 });
  const u = 16.4, g = f.ground(20, 0); f.opening(u + 1.5, 0, 1, 0, g + 5, 5.4, 9, 'pointed', { bars: TRIM }).opening(u + 1.52, 0, 1, 0, g + 0.2, 2.6, 3.8, 'pointed', { hex: '#4a2f1e', bars: null });
  for (const e of [1, -1]) { f.box(u, g - 0.5, e * 9.6, 3, y + 5 - g, 3, hex, BLOCKS).solid(u, e * 9.6, 3, 3, g - 0.5, y + 4.5).pinnacle(u, e * 9.6, y + 4.4, 1.3, 5); }
  tower(f, 6, 0, 4.4, y + 3, y + 12, hex, { bands: [y + 11.5], lights: [[y + 7, 3.6, 2]], head: 'pointed' }); for (const i of [1, -1]) for (const j of [1, -1]) f.pinnacle(6 + i * 2, j * 2, y + 12, 0.4, 2.6);
  cap(f, 6, 0, y + 12, [[2.1, 0, COPPER], [1.7, 1.6], [0.9, 7], [0.05, 15]], 8, 0.39);
}

function stPatricks(site, y) { // Church Hill: a plain Gothic nave with a tall gable to the street
  const f = site(-305.3, -488.5, 3.2), hex = '#bda47a'; church(f, 34, 13.6, y, 6.8, hex, { bays: 6 });
  const g = f.ground(19, 0); f.opening(17.05, 0, 1, 0, g + 5.4, 3.6, 7, 'pointed', { bars: TRIM }).opening(17.07, 0, 1, 0, g + 0.2, 2.2, 3.8, 'pointed', { hex: '#4a2f1e', bars: null }).box(16.6, y + 6.6, 0, 1, 2.6, 1.6, hex, BLOCKS).pinnacle(16.6, 0, y + 9.2, 0.8, 2.4);
}

function stPhilips(site) { // Church Hill: aisles and clerestory from the map, a crenellated square tower at the west end
  const f = site(-388.2, -385.7, 95.5), hex = '#bfa57a', g = f.ground(-22, 0), y = f.world.floorAt(-388, -385.7, 200); f.roof(0, 0, 28.6, 9, y - 0.05, 3.4, { hex: SLATE, wall: hex });
  const top = f.world.floorAt(-405.7, -384, 200), [u, v] = [-17.6, 0]; crown(f, u, v, 6.6, top, 4); for (const [i, j] of SIDES) for (const k of [-1.2, 1.2]) f.opening(u + i * 3.42 + j * k, v + j * 3.42 + i * k, i, j, top - 7.5, 1.1, 5, 'pointed', { hex: '#2a2621' }); f.opening(u - 3.42, v, -1, 0, g + 5, 2.6, 6, 'pointed', { bars: TRIM });
}

function pittStreetUniting(site, y) { // a classical front of giant columns under a pediment
  const f = site(-99.6, 672, 96.5), hex = '#d6c9a8', g = f.ground(-2, 0); f.roof(18, 0, 36, 18.6, y, 4, { hex: SLATE, wall: hex }).gable(0.1, 0, 18.6, y, 4);
  for (let i = 0; i < 6; i++) f.column(-0.75, -7.5 + i * 3, g + 1, y - g - 1.7, 0.55, TRIM, 12); f.box(-0.5, y - 0.75, 0, 1.6, 0.9, 18.8, TRIM).solid(-0.5, 0, 1.6, 18.8, y - 0.75, y + 0.15).box(-0.7, g - 0.5, 0, 1.6, 1.5, 17, '#b9a98a').solid(-0.7, 0, 1.6, 17, g - 0.5, g + 1);
}

/** Tops for two 1930s office blocks: the Grace Building's Gothic corner tower, and AWA's steel radio mast, 112 m from the street. */
function grace(site, y) {
  const f = site(-316.4, 145.6, -5.5), hex = '#ddd2b6', w = 9.4, h = 17; f.box(0, y - 0.5, 0, w, h, w, hex).solid(0, 0, w, w, y - 0.5, y + h - 0.5);
  for (const [i, j] of SIDES) for (let k = 0; k < 4; k++) { const o = (k - 1.5) * 2.7; f.box(i * (w / 2 + 0.2) + j * o, y - 6, j * (w / 2 + 0.2) + i * o, 0.6, h + 7.4, 0.6, TRIM).pinnacle(i * (w / 2 + 0.2) + j * o, j * (w / 2 + 0.2) + i * o, y + h + 1.4, 0.4, 2.2); if (k < 3) f.opening(i * w / 2 + j * (o + 1.35), j * w / 2 + i * (o + 1.35), i, j, y + 1.5, 1.4, h - 5, 'pointed', { rim: null, hex: '#2d3a38', bars: '#7f9a84' }); }
  cap(f, 0, 0, y + h - 0.6, [[4.4, 0, hex], [4.1, 2.6], [2.9, 2.8, TRIM], [2.7, 5], [1.6, 5.2, '#7f9a84'], [0.1, 9]], 8, 0.39);
}

function awa(site, y) {
  const f = site(-342.3, -63.1, -6), g = f.ground(0, 0), top = g + 106, R = (h) => 3.4 * (1 - (h - y) / (top - y)) + 0.35, at = (h, i, j) => [i * R(h), h, j * R(h)], C = [[1, 1], [1, -1], [-1, -1], [-1, 1]], white = '#e4e5e1';
  for (const [i, j] of C) f.strut(at(y, i, j), at(top, i, j), 0.34, white);
  for (let k = 0, h = y; k < 9; k++) { const n = h + (top - y) * 0.155 * 0.87 ** k; if (n > top) break; C.forEach(([i, j], q) => { const [a, b] = C[(q + 1) % 4]; f.strut(at(n, i, j), at(n, a, b), 0.2, white).strut(at(h, i, j), at(n, a, b), 0.16, white); }); h = n; }
  for (let k = 0; k < 6; k++) { const a = y + ((top - y) * k) / 6, w = R(a) * 2 + 0.3; f.solid(0, 0, w, w, a - 0.4, a + (top - y) / 6); }
  f.box(0, y + (top - y) * 0.62, 0, 4.4, 1.1, 4.4, white).solid(0, 0, 4.4, 4.4, y + (top - y) * 0.62, y + (top - y) * 0.62 + 1.1).strut([0, top, 0], [0, top + 6.5, 0], 0.18, white);
}

export function buildCivic(data, world, scene) {
  sites(world, scene, (raise) => {
    raise('Department of Lands', lands); raise('Great Synagogue', synagogue); raise('Anzac Memorial', anzac); raise('Government House', governmentHouse(data)); raise('Greenway Building', conservatorium(data));
    raise("Saint Stephen's Uniting Church", stStephens); raise("St Patrick's Catholic Church", stPatricks); raise("St Philip's Anglican Church", stPhilips); raise('Pitt Street Uniting Church', pittStreetUniting);
    raise('Grace Hotel', grace); raise('AWA Tower', awa);
  });
}
