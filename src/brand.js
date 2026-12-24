// The mark from the logo, for the city itself: two towers, a sagging cable and a lamp. Banners, landing pads and anything else that belongs to the game's own world carry it.
const TOWERS = [[[80, 440], [182, 440], [182, 74], [80, 112]], [[330, 440], [432, 440], [432, 166], [330, 166]]], SAG = [[150, 180], [190, 336], [322, 336], [362, 220]], LAMP = [256, 300, 46], THICK = 30; // the units of icons/icon.svg
export const CABLE = '#ff6a1f', PAPER = '#f7efe0', INK = '#0e2a38', GLOW = '#ffc266';

/** Draw the mark into a Shape. place(u, v, lift) turns -1..1 across, and up, into a point; lift is 0 to 2, for what lies on top. n: which way it faces. colours: tower, cable, lamp. */
export function mark(shape, place, n, [tower, cable, lamp]) {
  const P = ([x, y], lift) => place((x - 256) / 183, (257 - y) / 183, lift), at = (t) => SAG[0].map((_, i) => (1 - t) ** 3 * SAG[0][i] + 3 * t * (1 - t) ** 2 * SAG[1][i] + 3 * t * t * (1 - t) * SAG[2][i] + t ** 3 * SAG[3][i]);
  shape.color(cable); const edge = (t) => { const a = at(t - 0.01), b = at(t + 0.01), l = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, y] = at(t), dx = (-(b[1] - a[1]) / l) * THICK / 2, dy = ((b[0] - a[0]) / l) * THICK / 2; return [[x + dx, y + dy], [x - dx, y - dy]]; };
  for (let i = 0; i < 8; i++) { const [a, b] = edge(0.08 + i * 0.105), [c, d] = edge(0.08 + (i + 1) * 0.105); shape.quad(P(a, 0), P(b, 0), P(d, 0), P(c, 0), n); }
  shape.color(tower); for (const t of TOWERS) shape.quad(...t.map((p) => P(p, 1)), n);
  shape.color(lamp); const [x, y, r] = LAMP, rim = (k) => [x + Math.cos((k / 14) * 6.2832) * r, y + Math.sin((k / 14) * 6.2832) * r]; for (let k = 0; k < 14; k++) shape.tri(P([x, y], 2), P(rim(k), 2), P(rim(k + 1), 2), n);
  return shape;
}
