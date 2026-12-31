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
    const faces = THREE.ShapeUtils.triangulateShape(v[0], v.slice(1)), all = v.flat(); // in this order: it drops a last point that repeats the first, and counts without it
    for (const f of faces)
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

/** Cut city-wide meshes into squares, so the graphics chip skips the parts that are out of view. */
export function tile(scene, size = 550) {
  for (const o of [...scene.children]) {
    const g = o.geometry; if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length || !o.frustumCulled || !g.attributes.position || g.attributes.normal?.isInterleavedBufferAttribute) continue; // the last of these: already done
    if (!g.boundingSphere) g.computeBoundingSphere();
    const p = g.attributes.position, n = (g.index ? g.index.count : p.count) / 3; if (n < 1500 || g.boundingSphere.radius < size) continue;
    const squares = new Map(), at = (t, c) => (g.index ? g.index.getX(t * 3 + c) : t * 3 + c);
    for (let t = 0; t < n; t++) {
      const x = (p.getX(at(t, 0)) + p.getX(at(t, 1)) + p.getX(at(t, 2))) / 3, z = (p.getZ(at(t, 0)) + p.getZ(at(t, 1)) + p.getZ(at(t, 2))) / 3, id = Math.floor(x / size) + ',' + Math.floor(z / size);
      (squares.get(id) ?? squares.set(id, []).get(id)).push(t);
    }
    if (squares.size < 2 || n / squares.size < 100) continue; // too thinly spread to be worth it
    for (const list of squares.values()) {
      const part = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) {
        const out = new a.array.constructor(list.length * 3 * a.itemSize); let k = 0;
        for (const t of list) for (let c = 0; c < 3; c++) { const v = at(t, c) * a.itemSize; for (let i = 0; i < a.itemSize; i++) out[k++] = a.array[v + i]; }
        part.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize, a.normalized));
      }
      const m = new THREE.Mesh(part, o.material); m.name = o.name; m.renderOrder = o.renderOrder; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.matrixAutoUpdate = false; m.matrix.copy(o.matrix); m.position.copy(o.position);
      scene.add(m);
    }
    scene.remove(o); g.dispose();
  }
}
