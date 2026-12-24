// Walking and running on foot, worked out from the ground up: while a foot is down it stays where it landed, the knee bends to suit,
// and between steps the leg swings through the angles of a real stride. Angles are in radians, turning about the body's sideways axis.
const RAD = Math.PI / 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// What a stride looks like at each speed (m/s). rate: strides a second. down: the share of one that each foot is on the ground. mid: how far ahead of the
// body that contact is centred. strike and off: the sole's tilt as it lands and leaves, toes down being positive. low: how far the hips sink. bob: how far they rise and fall.
// thigh, knee: [share of the swing, degrees], the thigh forward of straight down, the knee from straight.
const GAITS = [
  { v: 0.3, rate: 0.5, down: 0.66, mid: 0.02, strike: -4, off: 14, low: 0.012, bob: -0.004, thigh: [[0.35, 8], [0.62, 14], [0.85, 10]], knee: [[0.35, 26], [0.62, 20], [0.85, 9]] },
  { v: 1.7, rate: 0.95, down: 0.61, mid: 0.0, strike: -20, off: 48, low: 0.022, bob: -0.017, thigh: [[0.3, 10], [0.6, 27], [0.85, 25]], knee: [[0.3, 62], [0.6, 44], [0.85, 9]] },
  { v: 3.2, rate: 1.38, down: 0.37, mid: -0.05, strike: -9, off: 52, low: 0.05, bob: 0.032, thigh: [[0.25, -4], [0.52, 24], [0.74, 38], [0.89, 34]], knee: [[0.25, 62], [0.52, 88], [0.74, 62], [0.89, 28]] },
  { v: 6, rate: 1.62, down: 0.28, mid: -0.09, strike: -2, off: 58, low: 0.055, bob: 0.032, thigh: [[0.22, -10], [0.46, 28], [0.7, 54], [0.87, 45]], knee: [[0.22, 72], [0.46, 108], [0.7, 82], [0.87, 38]] },
  { v: 10, rate: 2.12, down: 0.21, mid: -0.11, strike: 5, off: 62, low: 0.06, bob: 0.022, thigh: [[0.2, -14], [0.44, 32], [0.68, 66], [0.86, 52]], knee: [[0.2, 74], [0.44, 122], [0.68, 100], [0.86, 45]] },
];
const REACH = 0.96, SINK = 0.0385, SOLE = 0.0507; // the longest contact, in metres; how far the ball of the foot is below the ankle, and above the ground

/** The gait at speed v, blended from the two nearest in the table. */
export function gaitAt(v) {
  let i = 1; while (i < GAITS.length - 1 && GAITS[i].v < v) i++;
  const a = GAITS[i - 1], b = GAITS[i], t = clamp((v - a.v) / (b.v - a.v)), g = {}, m = (p, q) => p + (q - p) * t;
  for (const k of ['rate', 'down', 'mid', 'strike', 'off', 'low', 'bob']) g[k] = m(a[k], b[k]);
  g.thigh = blend(a.thigh, b.thigh, t); g.knee = blend(a.knee, b.knee, t);
  if (v > 10) g.rate = Math.min(2.4, 2.12 + (v - 10) * 0.05); if (v < 0.3) g.rate *= Math.max(0.3, v / 0.3);
  g.length = Math.min(REACH, (v * g.down) / g.rate); return g;
}
/** Two curves at once. One with fewer keys is read at the other's places. */
function blend(a, b, t) { const keys = a.length > b.length ? a : b; return keys.map((_, i) => { const [p, q] = a.length === b.length ? [a[i], b[i]] : a.length < b.length ? [[b[i][0], read(a, b[i][0])], b[i]] : [a[i], [a[i][0], read(b, a[i][0])]]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }); }
function read(keys, x) { if (x <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (x <= keys[i][0]) { const [a, p] = keys[i - 1], [b, q] = keys[i]; return p + ((q - p) * (x - a)) / (b - a); } return keys.at(-1)[1]; }

/** A smooth curve through keys, arriving and leaving at the given slopes. */
function curve(keys, x, first, last) {
  let i = 1; while (i < keys.length - 1 && keys[i][0] < x) i++;
  const slope = (k) => (k === 0 ? first : k === keys.length - 1 ? last : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]));
  const [x0, y0] = keys[i - 1], [x1, y1] = keys[i], h = x1 - x0, t = (x - x0) / h, u = 1 - t;
  return y0 * (1 + 2 * t) * u * u + slope(i - 1) * h * t * u * u + y1 * t * t * (3 - 2 * t) - slope(i) * h * t * t * u;
}

export class Leg {
  /** thigh, shin, foot, toe: where each joint sits on the one above it, in the modelling pose. */
  constructor(thigh, shin, foot, toe) {
    this.thigh = Math.hypot(shin.y, shin.z); this.shin = Math.hypot(foot.y, foot.z); this.t0 = Math.atan2(shin.z, -shin.y); this.s0 = Math.atan2(foot.z, -foot.y); this.toe = toe.z; this.out = {};
  }

  /** Where the ankle is when the sole is tilted by tilt over a spot z ahead of the body: about the ball when the toes are down, about the heel when they are up. */
  #ankle(z, tilt) {
    const c = Math.cos(tilt), s = Math.sin(tilt); if (tilt < 0) return [z - 0.06 + 0.06 * c + 0.089 * s, 0.089 * c - 0.06 * s];
    return [z + this.toe - this.toe * c + SINK * s, SOLE + SINK * c + this.toe * s];
  }

  /** The thigh and knee that put the ankle there, with the hip joint at [hz, hy]. */
  #bend([z, y], hz, hy) {
    const { thigh: a, shin: b } = this, dz = z - hz, dy = hy - y, d = clamp(Math.hypot(dz, dy), 0.35, (a + b) * 0.998), at = Math.atan2(dz, dy);
    const up = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), k = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)); return [at + up, k];
  }

  /** Standing with the sole flat, z ahead of the body. */
  stand(z, hip, slope) { const [t, k] = this.#bend(this.#ankle(z, 0).map((v, i) => (i ? v + slope * z : v)), ...hip); return this.#joints(t, k, -Math.atan(slope), 0, hip[2]); }

  /**
   * One moment of a stride. phase starts as the foot lands. hip: the joint's place ahead of and above the feet, and how far the pelvis tips forward.
   * shift: how far the feet trail or lead, from leaning. slope: the ground's. crouch: from 0 to 1.
   */
  stride(g, phase, hip, shift, slope, crouch) {
    const p = phase - Math.floor(phase), [hz, hy, tip] = hip;
    const down = (s) => { // s: how far through the contact
      const roll = clamp((s - 0.42) / 0.58), land = 1 - clamp(s / 0.22), tilt = (g.strike * land * land + g.off * roll ** 1.7) * RAD, z = g.mid + shift + g.length * (0.5 - s), a = this.#ankle(z, tilt);
      a[1] += slope * z; const [t, k] = this.#bend(a, hz, hy); return [t, k, tilt - Math.atan(slope)];
    };
    if (p < g.down) { const [t, k, tilt] = down(p / g.down); return this.#joints(t, k, tilt, Math.max(0, tilt), tip); }
    const u = (p - g.down) / (1 - g.down), e = 0.04, off = down(1), was = down(1 - e), land = down(0), next = down(e), k = (1 - g.down) / (g.down * e); // slopes at both ends match the contact's
    const swing = (i, keys, most) => curve([[0, off[i]], ...keys.map(([x, v]) => [x, v * RAD + crouch * (i ? 0.7 : 0.45)]), [1, land[i]]], u, clamp((off[i] - was[i]) * k, -most, most), clamp((next[i] - land[i]) * k, -most, most));
    const t = swing(0, g.thigh, 5), knee = Math.max(0.03, swing(1, g.knee, 6)), shin = t - knee, rel = (v) => v[2] + (v[0] - v[1]); // rel: the ankle's own angle
    const q = u * u * (3 - 2 * u), ankle = rel(off) * (1 - clamp(u / 0.45)) ** 2 + rel(land) * clamp((u - 0.55) / 0.45) ** 2 + 0.12 * Math.sin(Math.PI * q);
    return this.#joints(t, knee, ankle - shin, Math.max(0, off[2]) * (1 - clamp(u / 0.2)) ** 2, tip);
  }

  /** From angles in the world to angles between bones. */
  #joints(t, knee, tilt, toes, tip) { const o = this.out; o.thigh = this.t0 - t - tip; o.shin = this.s0 - (t - knee) - tip - o.thigh; o.foot = tilt - tip - o.thigh - o.shin; o.toe = -toes; return o; }
}
