// A small mesh builder: collects coloured quads, boxes and polygons into one geometry.
import * as THREE from 'three';

const tmp = new THREE.Color();

export class Shape {
  constructor(infoSize = 0) { this.p = []; this.n = []; this.c = []; this.info = []; this.infoSize = infoSize; this.color('#ffffff'); }

  color(hex, gain = 1) { tmp.set(hex); this.rgb = [tmp.r * gain, tmp.g * gain, tmp.b * gain]; return this; }

  tri(a, b, c, n, info) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const k = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (!n) { const l = Math.hypot(...k) || 1; n = k.map((v) => v / l); }
    else if (k[0] * n[0] + k[1] * n[1] + k[2] * n[2] < 0) { [b, c] = [c, b]; if (info) info = [info[0], info[2], info[1]]; }
    this.p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { this.n.push(...n); this.c.push(...this.rgb); if (this.infoSize) this.info.push(...info[i]); }
    return this;
  }

  quad(a, b, c, d, n, info) {
    this.tri(a, b, c, n, info && [info[0], info[1], info[2]]);
    return this.tri(a, c, d, n, info && [info[0], info[2], info[3]]);
  }

  /** Box centred at x,z with its base at y. taper shrinks the top. */
  box(x, y, z, w, h, d, turn = 0, taper = 1) {
    const s = Math.sin(turn), c = Math.cos(turn);
    const corners = (k, h2) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const u = (a * w * k) / 2, v = (b * d * k) / 2;
      return [x + u * c + v * s, h2, z - u * s + v * c];
    });
    const lo = corners(1, y), hi = corners(taper, y + h);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, mx = (lo[i][0] + lo[j][0]) / 2 - x, mz = (lo[i][2] + lo[j][2]) / 2 - z, l = Math.hypot(mx, mz);
      this.quad(lo[i], lo[j], hi[j], hi[i], [mx / l, 0, mz / l]);
    }
    this.quad(...hi, [0, 1, 0]); this.quad(...lo, [0, -1, 0]);
    return this;
  }

  /** Flat polygon (flat rings in metres) facing up at height y. */
  flat(rings, y, info) {
    const v = rings.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i], r[i + 1])); return o; });
    const all = v.flat();
    for (const f of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1)))
      this.tri(...f.map((i) => [all[i].x, y, all[i].y]), [0, 1, 0], info && f.map(() => info));
    return this;
  }

  /** Vertical walls following flat rings, facing outward. */
  walls(rings, base, top, area) {
    rings.forEach((r, k) => {
      const sign = (area(r) > 0 ? 1 : -1) * (k ? -1 : 1);
      for (let i = 0; i < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[(i + 2) % r.length], bz = r[(i + 3) % r.length], d = Math.hypot(bx - ax, bz - az);
        if (d > 0.01) this.quad([ax, base, az], [bx, base, bz], [bx, top, bz], [ax, top, az], [((bz - az) / d) * sign, 0, (-(bx - ax) / d) * sign]);
      }
    });
    return this;
  }

  get empty() { return !this.p.length; }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.infoSize) g.setAttribute('info', new THREE.Float32BufferAttribute(this.info, this.infoSize));
    return g;
  }
}
