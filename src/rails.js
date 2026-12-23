// Light-rail tracks: grooved steel rails set in the street, following the hills. North of Bathurst Street the real line has
// no overhead wires; trams take power from a third rail between the running rails. South of it, wires hang from poles.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { height, slope } from './ground.js';

const HALF = 1.05, LIFT = 0.045, WIRE = 5.7, WIRES_FROM = 797; // z of the change-over by Bathurst Street

/** Even steps along a line, with the direction smoothed through the bends. */
export function walk(l, step) {
  const p = []; for (let i = 0; i < l.length; i += 2) p.push([l[i] / 10, l[i + 1] / 10]);
  const out = []; let run = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / step));
    for (let k = i ? 1 : 0; k <= n; k++) out.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n, s: run + (d * k) / n });
    run += d;
  }
  out.forEach((o, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1; o.ux = (b.x - a.x) / d; o.uz = (b.z - a.z) / d; });
  return out;
}

const steel = () => lit(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60 }), 'rails', (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 track; varying vec3 vTrack;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrack = track;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vTrack; // metres across from the middle, metres along, 1 where there is a power rail
    float strip(float v, float at, float half_, float px) { float w = max(half_, px * .7); return smoothstep(w + px * .6, w - px * .6, abs(v - at)) * mix(1., .55, smoothstep(1., 6., px / half_)); }`)
    .replace('#include <map_fragment>', `
    float v = vTrack.x, u = abs(v), px = max(fwidth(v), 1e-4), along = mod(vTrack.y, 11.), fl = fwidth(vTrack.y);
    float edge = strip(u, .72, .15, px), head = strip(u, .7525, .036, px), groove = strip(u, .69, .024, px) * smoothstep(.05, .015, px), check = strip(u, .655, .011, px) * smoothstep(.03, .01, px);
    float live = max(vTrack.z, 0.), tie = step(vTrack.z, -.5) * smoothstep(1.29, 1.25, u) * mix(smoothstep(.12, .1, abs(mod(vTrack.y, .62) - .31)), .36, smoothstep(.1, .5, fl)); // sleepers on open track
    float power = strip(v, 0., .13, px) * live, plate = strip(v, 0., .05, px) * live * mix(1., smoothstep(8. + fl, 8. - fl, along), smoothstep(3., 1., fl)); // 8 m live lengths with 3 m gaps between
    float metal = clamp(max(head, check) + plate * .55, 0., 1.);
    vec3 tone = mix(vec3(.05, .05, .053), vec3(.42, .43, .45), metal); tone = mix(tone, vec3(.008), groove * step(-.5, vTrack.z)); tone = mix(tone, vec3(.2, .185, .165), tie * (1. - head));
    diffuseColor = vec4(tone, max(max(max(edge * .92 * step(-.5, vTrack.z), head), power * .85), tie));`)
    .replace('#include <emissivemap_fragment>', `
    { vec3 up = normalize(vNormal), eye = normalize(vRay), r = reflect(eye, normalize((vec4(up, 0.) * viewMatrix).xyz)); r.y = abs(r.y) + .02;
      totalEmissiveRadiance += skyColor(normalize(r)) * metal * (1. - groove) * (.1 + .5 * pow(1. - clamp(-eye.y, 0., 1.), 4.)) * mix(1., .5, uNight); }`);
});

/** Open track with sleepers, at whatever height level(x, z) gives. */
export function openTrack(lines, level, scene) {
  const p = [], n = [], t = [];
  for (const line of lines) {
    const w = walk(line, 6);
    for (let i = 0; i + 1 < w.length; i++) {
      const at = (o, v) => { const x = o.x - o.uz * v, z = o.z + o.ux * v; return [x, level(o.x, o.z) + LIFT, z, v, o.s]; }, [a, b, c, d] = [at(w[i], -1.3), at(w[i], 1.3), at(w[i + 1], 1.3), at(w[i + 1], -1.3)];
      for (const q of [a, b, c, a, c, d]) { p.push(q[0], q[1], q[2]); n.push(0, 1, 0); t.push(q[3], q[4], -1); }
    }
  }
  const geo = new THREE.BufferGeometry(); for (const [k, v] of [['position', p], ['normal', n], ['track', t]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  const m = new THREE.Mesh(geo, steel()); m.name = 'open track'; m.receiveShadow = true; m.renderOrder = 1; m.matrixAutoUpdate = false; scene.add(m);
}

export function buildRails(data, world, scene) {
  const material = steel(), tiles = new Map(), gear = new Shape(), wires = new Shape(), posts = [];
  for (const line of data.trams) {
    const p = walk(line, 2);
    for (let i = 0; i + 1 < p.length; i++) {
      const id = Math.floor(p[i].z / 150); if (!tiles.has(id)) tiles.set(id, { p: [], n: [], t: [] });
      const g = tiles.get(id), at = (o, v) => { const x = o.x - o.uz * v, z = o.z + o.ux * v; return { x, z, y: height(x, z) + LIFT, t: [v, o.s, o.z < WIRES_FROM ? 1 : 0] }; };
      const [a, b, c, d] = [at(p[i], -HALF), at(p[i], HALF), at(p[i + 1], HALF), at(p[i + 1], -HALF)];
      for (const q of [a, b, c, a, c, d]) { g.p.push(q.x, q.y, q.z); g.n.push(...slope(q.x, q.z)); g.t.push(...q.t); }
    }
    // overhead wire, with a pole and bracket on the outer side every 28 m
    const south = walk(line, 28).filter((o) => o.z >= WIRES_FROM - 1), other = data.trams.filter((l) => l !== line && Math.max(l[1], l.at(-1)) / 10 > WIRES_FROM + 20)[0];
    south.forEach((o, i) => {
      const top = height(o.x, o.z) + WIRE, n = south[i + 1];
      if (n) { const end = height(n.x, n.z) + WIRE, sag = (k) => -0.12 * Math.sin(Math.PI * k); for (let k = 0; k < 4; k++) for (const [w, h] of [[0.011, 0], [0, 0.011]]) {
        const f = (t) => [o.x + (n.x - o.x) * t, top + (end - top) * t + sag(t), o.z + (n.z - o.z) * t], A = f(k / 4), B = f((k + 1) / 4), s = (q, e) => [q[0] - o.uz * w * e, q[1] + h * e, q[2] + o.ux * w * e];
        wires.color('#1d2022').quad(s(A, -1), s(B, -1), s(B, 1), s(A, 1)); wires.quad(s(A, 1), s(B, 1), s(B, -1), s(A, -1));
      } }
      if (!other) return;
      let near = [1e9]; for (let k = 0; k < other.length; k += 2) { const d = Math.hypot(other[k] / 10 - o.x, other[k + 1] / 10 - o.z); if (d < near[0]) near = [d, other[k] / 10, other[k + 1] / 10]; }
      const side = (near[1] - o.x) * -o.uz + (near[2] - o.z) * o.ux > 0 ? -1 : 1, x = o.x - o.uz * 2.5 * side, z = o.z + o.ux * 2.5 * side, base = height(x, z);
      if (world.isSolid(x, z) || world.kind(x, z) !== 'path') return;
      posts.push([x, z]); world.addPost(x, z, 0.12, 7);
      gear.color('#3c4246').box(x, base, z, 0.2, 6.6, 0.2, Math.atan2(o.ux, o.uz)).box((x + o.x) / 2, top + 0.42, (z + o.z) / 2, 2.6, 0.07, 0.07, Math.atan2(-o.ux * side, -o.uz * side)).box(o.x, top, o.z, 0.05, 0.44, 0.05);
    });
  }
  for (const g of tiles.values()) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('track', new THREE.Float32BufferAttribute(g.t, 3));
    const m = new THREE.Mesh(geo, material); m.name = 'rails'; m.receiveShadow = true; m.renderOrder = 1; m.matrixAutoUpdate = false; scene.add(m);
  }
  if (wires.p.length) { const m = new THREE.Mesh(wires.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true }))); m.matrixAutoUpdate = false; scene.add(m); }
  if (gear.p.length) { const m = new THREE.Mesh(gear.geometry(), lit(new THREE.MeshLambertMaterial({ vertexColors: true }))); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }
}
