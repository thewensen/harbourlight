// Small things in the air: specks that light up against the sun, leaves drifting down the street, mist at night, dust where Eddie lands and spray where he falls in.
// Everything moves in the shader. The drifting ones fill a box round the camera and wrap from one side to the other, so there are always the same few hundred.
import * as THREE from 'three';
import { env, SKY_GLSL } from './sky.js';

const POOL = 220, GPU = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }; // light is added, solid things cover
const scale = { value: 700 }; // dots a metre takes up at one metre away

const AIR = /* glsl */ `attribute vec4 seed; varying vec4 vC; varying vec2 vTurn; varying float vLeaf; uniform float uScale; ${SKY_GLSL}
void main() {
  bool leaf = seed.w > .86; vLeaf = leaf ? 1. : 0.; vec3 box = vec3(34., 18., 34.);
  vec3 wind = leaf ? vec3(.9, -.55, .5) : vec3(.35, -.03 - .25 * uNight, .2);
  vec3 p = seed.xyz * box + wind * uTime + vec3(sin(uTime * .7 + seed.w * 90.), .4 * sin(uTime * .9 + seed.x * 40.), cos(uTime * .6 + seed.y * 70.)) * (leaf ? .8 : .3);
  p = mod(p - cameraPosition, box) - box * .5 + cameraPosition; vec3 to = p - cameraPosition; float far = length(to), over = p.y - groundAt(p.xz);
  float fade = smoothstep(17., 11., far) * smoothstep(.7, 2.2, far) * step(.03, over); if (leaf) fade *= step(over, 9.) * step(-1., p.y) * (1. - uNight * .6);
  float s = max(dot(to / far, uSun), 0.), open = skyVisible(p, vec3(0.));
  vec3 light = leaf ? (uHorizon * .25 + uSunColor * .4 * open) * mix(vec3(.75, .42, .1), vec3(.42, .5, .12), fract(seed.w * 77.)) : mix(uSunColor * (.05 + 1.5 * pow(s, 6.)) * open, vec3(.34, .3, .28), uNight);
  vC = vec4(light * fade, leaf ? step(.4, fade) : 0.); float a = uTime * (1. + seed.x * 2.) + seed.y * 30.; vTurn = vec2(cos(a), sin(a));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_PointSize = fade < .02 ? 0. : clamp((leaf ? .11 : .018) * uScale / gl_Position.w, 1.2, 40.);
}`;
const AIR_LOOK = /* glsl */ `varying vec4 vC; varying vec2 vTurn; varying float vLeaf;
void main() { vec2 q = gl_PointCoord * 2. - 1.;
  if (vLeaf > .5) { q = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x); q.y /= .25 + .3 * abs(vTurn.x); float d = length(vec2(q.x, q.y * (1. + .5 * q.x))); if (d > 1. || vC.a < .5) discard; gl_FragColor = vec4(vC.rgb * (.8 + .4 * step(.06, abs(q.y))), 1.); }
  else { float d = max(0., 1. - length(q)); gl_FragColor = vec4(vC.rgb * d * d, 0.); }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PUFF = /* glsl */ `attribute vec4 go, born; varying vec4 vC; uniform float uScale, uNow; ${SKY_GLSL}
void main() { // go: speed, and 1 for a drop of water. born: when, how long it lasts, size
  float t = uNow - born.x, k = t / born.y; bool drop = go.w > .5; vec3 p = position + (drop ? go.xyz * t - vec3(0., 4.9 * t * t, 0.) : go.xyz * (1. - exp(-t * 3.)) / 3. + vec3(0., .12 * t, 0.));
  bool on = t >= 0. && k < 1.; vec3 light = uHorizon * .35 + uSunColor * .18 * (1. - uNight * .6);
  float a = drop ? .7 * (1. - k) : .3 * (1. - k) * (1. - k) * smoothstep(0., .08, k); vC = vec4(light * (drop ? vec3(.9, 1., 1.05) : vec3(.72, .66, .58)) * a, a);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_PointSize = on ? clamp(born.z * (drop ? 1. : 1. + 3. * k) * uScale / gl_Position.w, 1.5, 160.) : 0.; if (!on) gl_Position = vec4(2., 2., 2., 1.);
}`;
const PUFF_LOOK = 'varying vec4 vC; void main() { float d = max(0., 1. - length(gl_PointCoord * 2. - 1.)); gl_FragColor = vC * smoothstep(0., .7, d);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

export class Particles {
  constructor(scene, count) {
    const r = Math.random, air = new THREE.BufferGeometry(), seeds = Float32Array.from({ length: count * 4 }, r), now = (this.now = { value: 0 });
    air.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); air.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    const puff = (this.g = new THREE.BufferGeometry()), a = (this.a = [['position', 3], ['go', 4], ['born', 4]].map(([n, k]) => { const at = new THREE.BufferAttribute(new Float32Array(POOL * k), k).setUsage(THREE.DynamicDrawUsage); puff.setAttribute(n, at); return at; })); for (let i = 0; i < POOL; i++) a[2].setXYZW(i, -99, 1, 0, 0);
    this.items = [[air, AIR, AIR_LOOK], [puff, PUFF, PUFF_LOOK]].map(([g, vertexShader, fragmentShader]) => { const o = new THREE.Points(g, new THREE.ShaderMaterial({ ...GPU, vertexShader, fragmentShader, uniforms: { ...env, uScale: scale, uNow: now } })); o.frustumCulled = false; o.renderOrder = 40; scene.add(o); return o; });
    this.next = 0;
  }

  #one(p, v, drop, life, size) { const [at, go, born] = this.a, i = this.next++ % POOL; at.setXYZ(i, p.x, p.y, p.z); go.setXYZW(i, ...v, drop ? 1 : 0); born.setXYZW(i, this.now.value, life, size, 0); for (const b of this.a) b.needsUpdate = true; }

  /** What Eddie just did, how hard, and where. */
  heard(what, k, p, vel) {
    const r = Math.random, n = what === 'splash' ? 60 : what === 'land' ? Math.round(k > 0.25 ? 6 + k * 26 : 0) : what === 'roll' ? 14 : what === 'vault' ? 5 : 0, wet = what === 'splash' || env.uNight.value > 0.5; // streets are wet at night
    for (let i = 0; i < n; i++) { const a = r() * 6.283, s = (0.6 + r()) * (what === 'splash' ? 2.4 : 1 + 2.4 * k), drop = what === 'splash' || (wet && i % 2 === 0); this.#one({ x: p.x + Math.cos(a) * 0.25, y: p.y + 0.06, z: p.z + Math.sin(a) * 0.25 }, [Math.cos(a) * s + vel.x * 0.15, drop ? 1 + r() * (what === 'splash' ? 5.5 : 1.8) : 0.25 + r() * 0.5, Math.sin(a) * s + vel.z * 0.15], drop, drop ? 0.4 + r() * 0.6 : 0.5 + r() * 0.7, drop ? 0.035 + r() * 0.03 : 0.22 + r() * 0.2); }
  }

  /** height: of the picture, in dots. */
  update(dt, height, fov) { this.now.value += dt; scale.value = height / (2 * Math.tan((fov * Math.PI) / 360)); }
}
