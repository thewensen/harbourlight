// Passers-by on the footpaths: instanced, animated in the vertex shader, and kept only around the player.
import * as THREE from 'three';
import { lit } from './sky.js';

const REACH = 120, CLOSE = 26, FAR = 48, SKINS = ['#d9b096', '#cfa184', '#b98a69', '#a87a5c', '#e2bda6'];
const TOPS = ['#e8e4da', '#38445a', '#7a4440', '#3f5f55', '#8c98a5', '#b9a37a', '#38393e', '#5b6f93', '#a9837a', '#d9dde0'];
const SUITS = ['#363a44', '#3d475c', '#5a5c61', '#4a423b'], HAIRS = ['#2e2520', '#453225', '#5d4231', '#94704a', '#827c76', '#28211e'];
const DENIM = ['#3d5674', '#2c3d55', '#5b7596', '#23262c'], DARK = ['#1f2126', '#2a2d38', '#33302f', '#3d3a45'];
// for each kind in assets/people.json: jacket or shirt, lower garment (none: the same), skin and hair
const STYLE = [{ bottom: DENIM }, { top: SUITS }, { bottom: DENIM }, { top: ['#c9ced6', '#d8cdbd', '#9fb0c8', '#c9a3a3'], bottom: DARK }, { bottom: DENIM, skin: ['#8f6248', '#a87657', '#7a523c'], hair: ['#241e1b', '#2b2420'] }, { bottom: DENIM }];
const pick = (l) => l[Math.floor(Math.random() * l.length)];

const WALK = /* glsl */ `
attribute vec4 limb; attribute float part; attribute vec3 cTop, cBottom, cSkin, cHair; attribute vec2 stride;
uniform vec4 uLegs, uArms; varying vec3 vTint; varying float vHair;
void bend(inout vec3 p, inout vec3 n, vec2 pivot, float a) { // turn about the x axis through pivot (y, z)
  float s = sin(a), c = cos(a); vec2 q = p.yz - pivot;
  p.yz = pivot + vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
}
void walk(inout vec3 p, inout vec3 n) {
  float side = p.x > 0. ? 0. : 3.14159, a = stride.x + side, ride = step(2., stride.y), k = stride.y * (1. - ride); // ride: carried on someone's back
  bend(p, n, uLegs.zw, limb.y * (ride * 1.35 + k * (.1 + .85 * max(0., sin(a + 1.9)) * max(0., sin(a + 1.9)))));
  bend(p, n, uLegs.xy, limb.x * (-ride * 1.2 - k * (.06 + .44 * sin(a))));
  bend(p, n, uArms.zw, limb.w * -(.18 + ride * .5 + k * (.22 - .15 * sin(a))));
  bend(p, n, uArms.xy, limb.z * (k * .4 * sin(a) - ride * .8));
  p.y -= k * .028 * (1. - abs(cos(stride.x)));
  vTint = 2. * (part < .5 ? cSkin : part < 1.5 ? cTop : part < 2.5 ? cBottom : cHair); vHair = part > 2.5 && part < 3.5 ? 1. : 0.;
}`;

const unpack = (s, T) => new T(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);

/** A rougher copy for the distance: points that share a small cube become one. */
function rough(l, size = 75) {
  const p = unpack(l.p, Int16Array), n = unpack(l.n, Int8Array), w = unpack(l.w, Uint8Array), u = unpack(l.u, Uint16Array), f = unpack(l.f, Uint8Array), idx = unpack(l.i, Uint16Array), seen = new Map(), keep = [], to = [];
  for (let v = 0; v < p.length / 3; v++) { const key = [0, 1, 2].map((k) => Math.round(p[v * 3 + k] / size)).join() + ',' + f[v] + ',' + (u[v * 2] >> 11) + ',' + (u[v * 2 + 1] >> 11); // and nearly the same spot in the picture
    if (!seen.has(key)) { seen.set(key, keep.length); keep.push(v); } to[v] = seen.get(key); }
  const i = []; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [to[idx[t]], to[idx[t + 1]], to[idx[t + 2]]]; if (a !== b && b !== c && a !== c) i.push(a, b, c); }
  const take = (a, k, T) => T.from(keep.flatMap((v) => [...a.slice(v * k, v * k + k)]));
  return { p: take(p, 3, Int16Array), n: take(n, 3, Int8Array), w: take(w, 4, Uint8Array), u: take(u, 2, Uint16Array), f: take(f, 1, Uint8Array), i: Uint16Array.from(i) };
}

/** Faces, clothes, hair and shoes of every kind of passer-by, made by tools/build_people.py. */
export async function peoplePicture() { const t = await new THREE.TextureLoader().loadAsync('./assets/people.webp'); return Object.assign(t, { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: 4, userData: { whole: true } }); }

export class People {
  constructor(kinds, map, data, world, scene, count = 44) {
    this.world = world; this.scene = scene; this.o = new THREE.Object3D(); this.near = true;
    this.segs = [];
    for (const lines of Object.values(data.streets)) for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) {
      const [ax, az, bx, bz] = l.slice(i, i + 4).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az);
      if (d > 1) this.segs.push({ ax, az, bx, bz, d, ux: (bx - ax) / d, uz: (bz - az) / d });
    }
    this.kinds = kinds.map((k) => {
      const legs = new THREE.Vector4(...k.joints.slice(0, 4)), arms = new THREE.Vector4(...k.joints.slice(4));
      const animate = (s) => {
        s.uniforms.uLegs = { value: legs }; s.uniforms.uArms = { value: arms };
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WALK}`);
      };
      const mat = lit(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }), 'people', (s) => {
        animate(s);
        s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 posed = position; walk(posed, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = posed;');
        s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vTint; varying float vHair;\nvoid main() {').replace('#include <map_fragment>', `vec4 cloth = texture2D(map, vMapUv); if (cloth.a < .38) discard;
          diffuseColor.rgb = cloth.rgb * mix(vec3(1.), vTint, max(vHair, cloth.a * 2. - 1.));`);
      });
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depth.onBeforeCompile = (s) => { animate(s); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 posed = position, unused = vec3(0.); walk(posed, unused); vec3 transformed = posed;'); };
      depth.customProgramCacheKey = () => 'people-depth';
      const full = k.lods.map((l) => ({ p: unpack(l.p, Int16Array), n: unpack(l.n, Int8Array), w: unpack(l.w, Uint8Array), u: unpack(l.u, Uint16Array), f: unpack(l.f, Uint8Array), i: unpack(l.i, Uint16Array) }));
      return [...full, rough(k.lods[1])].map((l, level) => {
        const g = new THREE.BufferGeometry(), p = l.p, max = level ? count : 14;
        g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (v) => v / 1000), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(l.n, (v) => v / 127), 3));
        g.setAttribute('limb', new THREE.BufferAttribute(l.w, 4, true));
        g.setAttribute('part', new THREE.BufferAttribute(Float32Array.from(l.f), 1)); g.setAttribute('uv', new THREE.BufferAttribute(l.u, 2, true));
        g.setIndex(new THREE.BufferAttribute(l.i, 1));
        for (const n of ['cTop', 'cBottom', 'cSkin', 'cHair']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage));
        const m = new THREE.InstancedMesh(g, mat, max);
        m.customDepthMaterial = depth; m.castShadow = level < 2; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.max = max;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m);
        return m;
      });
    });
    this.list = Array.from({ length: count }, (_, i) => {
      const kind = i % kinds.length, colour = (c) => new THREE.Color(c), style = STYLE[kind] ?? {}, top = colour(pick(style.top ?? TOPS));
      return { kind, x: 1e6, z: 1e6, y: 0, heading: 0, speed: 1.15 + Math.random() * 0.5, v: 0, phase: Math.random() * 6, turn: 0, wait: 0, size: 0.95 + Math.random() * 0.09, stuck: 0,
        cTop: top, cBottom: style.bottom ? colour(pick(style.bottom)) : top, cSkin: colour(pick(style.skin ?? SKINS)), cHair: colour(pick(style.hair ?? HAIRS)) };
    });
    this.fresh = true;
  }

  /** Somewhere a pedestrian would walk: land, clear of walls, and not on the road. */
  free(x, z, r = 0.45, road = false) {
    const w = this.world;
    for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (w.isSolid(x + a, z + b) || (w.kind(x + a, z + b) !== 'path' && !(road && w.kind(x + a, z + b) === 'road'))) return false;
    if (w.steep(x, z, 0.6, 0.45)) return false; // they keep off cliffs and stairs
    return true;
  }

  #spawn(p, hero, view) {
    for (let n = 0; n < 40; n++) {
      const s = pick(this.local), t = Math.random(), side = Math.random() < 0.5 ? 1 : -1, out = 3 + Math.random() * 9;
      const x = s.ax + (s.bx - s.ax) * t - s.uz * side * out, z = s.az + (s.bz - s.az) * t + s.ux * side * out, dx = x - hero.x, dz = z - hero.z, d = Math.hypot(dx, dz);
      if (d > REACH - 8 || d < 6 || (!this.fresh && d < 75 && dx * view.x + dz * view.z > 0) || !this.free(x, z)) continue;
      const way = Math.random() < 0.5 ? 0 : Math.PI;
      Object.assign(p, { x, z, heading: Math.atan2(s.ux, s.uz) + way, stuck: 0, wait: 0 });
      return;
    }
  }

  update(dt, hero, view) {
    const { list } = this;
    this.sinceLocal = (this.sinceLocal ?? 9) + dt;
    if (this.sinceLocal > 1) { this.sinceLocal = 0; this.local = this.segs.filter((s) => { const t = Math.min(1, Math.max(0, ((hero.x - s.ax) * s.ux + (hero.z - s.az) * s.uz) / s.d)); return Math.hypot(hero.x - s.ax - (s.bx - s.ax) * t, hero.z - s.az - (s.bz - s.az) * t) < REACH; }); }
    this.tick = (this.tick ?? 0) + 1;
    list.forEach((p, i) => {
      if (p.posed || p.led) return; // someone else is moving this one
      let dx = p.x - hero.x, dz = p.z - hero.z, d = Math.hypot(dx, dz);
      if (d > REACH && !p.flee) { if (this.local.length && (this.fresh || (this.tick + i) % 20 === 0)) this.#spawn(p, hero, view); return; }
      if ((this.tick + i) % 8 === 0) this.#steer(p, list);
      p.wait = Math.max(0, p.wait - dt);
      p.v += ((p.wait ? 0 : p.speed) - p.v) * Math.min(1, dt * 4);
      const diff = Math.atan2(Math.sin(p.turn - p.heading), Math.cos(p.turn - p.heading)); p.heading += diff * Math.min(1, dt * (p.flee ? 7 : 3.5));
      const nx = p.x + Math.sin(p.heading) * p.v * dt, nz = p.z + Math.cos(p.heading) * p.v * dt;
      if (this.free(nx, nz, 0.25, !!p.flee)) { p.x = nx; p.z = nz; p.stuck = 0; } else { p.stuck += dt; p.v *= 0.8; if (p.stuck > 0.4) { p.turn = p.heading + 2 + Math.random() * 2; p.stuck = 0; } }
      if (d < 0.75 && Math.abs(hero.y - this.world.height(hero.x, hero.z)) < 1.6) { const k = (0.75 - d) / (d || 1), x = p.x + dx * k, z = p.z + dz * k; if (this.free(x, z, 0.2)) { p.x = x; p.z = z; } } // make room for the player
      p.phase += p.v * dt * (p.v > 3 ? 2.1 : 4.35) / p.size;
    });
    this.fresh = false;
  }

  /** Follow the street, keep to clear ground, and step around others. */
  #steer(p, list) {
    let best = 1e9, along = p.heading;
    for (const s of this.local) {
      const t = Math.min(1, Math.max(0, ((p.x - s.ax) * s.ux + (p.z - s.az) * s.uz) / s.d)), d = Math.hypot(p.x - s.ax - (s.bx - s.ax) * t, p.z - s.az - (s.bz - s.az) * t);
      const a = Math.atan2(s.ux, s.uz), c = Math.cos(a - p.heading), score = d + (1 - Math.abs(c)) * 14;
      if (score < best) { best = score; along = c > 0 ? a : a + Math.PI; }
    }
    if (p.flee && Math.hypot(p.flee.x - p.x, p.flee.z - p.z) < 30 && (p.flee.x - p.x) * Math.sin(along) + (p.flee.z - p.z) * Math.cos(along) > 0) along += Math.PI; // turn and run from the hero
    const clear = (a, l) => this.free(p.x + Math.sin(a) * l, p.z + Math.cos(a) * l, 0.35, !!p.flee);
    let goal = along;
    for (const o of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.57, -1.57, 2.2, -2.2, 3.1]) if (clear(along + o, 1) && clear(along + o, 2.2)) { goal = along + o; break; }
    for (const q of list) {
      if (q === p) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d > 2.4 || dx * Math.sin(p.heading) + dz * Math.cos(p.heading) < 0) continue;
      const side = dx * Math.cos(p.heading) - dz * Math.sin(p.heading); goal += (side > 0 ? -1 : 1) * 0.5 * (1 - d / 2.4); // keep apart
    }
    p.turn = goal;
  }

  /** detail from 0.6 to 1 scales how far away the finer models are used. */
  draw(eye, detail = 1) {
    const { o } = this, meshes = this.kinds.flat();
    for (const m of meshes) m.count = 0;
    for (const p of this.list) {
      const y = p.posed?.y ?? this.world.height(p.x, p.z), d = Math.hypot(p.x - eye.x, p.z - eye.z, y - eye.y);
      if (d > REACH * 1.2) continue;
      const kind = this.kinds[p.kind], m = d < CLOSE * detail && kind[0].count < kind[0].max ? kind[0] : d < FAR * detail ? kind[1] : kind[2], i = m.count++, g = m.geometry.attributes;
      o.position.set(p.x, y, p.z); if (p.posed) o.quaternion.copy(p.posed.q); else o.rotation.set(0, p.heading, 0); o.scale.setScalar(p.size); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      g.stride.setXY(i, p.phase, p.posed ? (p.posed.ride ? 3 : 0) : p.v > 3 ? 1.75 : Math.min(1, p.v / 1.1));
      for (const n of ['cTop', 'cBottom', 'cSkin', 'cHair']) g[n].setXYZ(i, p[n].r, p[n].g, p[n].b);
    }
    for (const m of meshes) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; for (const n of ['stride', 'cTop', 'cBottom', 'cSkin', 'cHair']) m.geometry.attributes[n].needsUpdate = true; } }
  }
}
