// What happens to the picture after the city is drawn: soft shade where things meet, wet streets that mirror the city, glow round lights, shafts of sun, and colour.
// The city is drawn into a picture with real brightness (brighter than white is kept), then these steps work on that. Devices that can't do it get the plain picture.
// rich: shade and wet streets are on. They cost the most, so quality.js drops them before it lets the picture get softer.
import * as THREE from 'three';
import { env, SKY_GLSL } from './sky.js';

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uTan, uClip, uFull;
float away(vec2 uv) { float d = texture2D(tDepth, uv).x; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); } // metres in front of the camera
vec3 place(vec2 uv) { uv = (floor(uv * uFull) + .5) / uFull; float z = away(uv); return vec3((uv * 2. - 1.) * uTan * z, -z); }
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

const NORMAL = /* glsl */ `
vec3 facing(vec2 uv, vec3 p) { // the surface's direction, from the neighbours on its own side of any edge
  vec3 l = place(uv - vec2(uPx.x, 0.)), r = place(uv + vec2(uPx.x, 0.)), d = place(uv - vec2(0., uPx.y)), u = place(uv + vec2(0., uPx.y));
  vec3 x = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, y = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p; return normalize(cross(x, y));
}`;

const SHADE = /* glsl */ `
varying vec2 vUv; uniform vec2 uPx; uniform float uScale; ${DEPTH} ${NORMAL}
void main() {
  vec3 p = place(vUv); float far = -p.z; if (far > 260.) { gl_FragColor = vec4(1.); return; }
  vec3 n = facing(vUv, p); float turn = dither(gl_FragCoord.xy) * 6.2832, near = 0., wide = 0.;
  for (int i = 0; i < 12; i++) { // six close looks for contact, six wide ones for corners and doorways
    bool w = i > 5; float R = w ? 4.5 : .75, t = (float(w ? i - 6 : i) + .5) / 6., a = turn + float(i) * 2.4, s = clamp(R * uScale / far, 3. * uPx.y, .22) * t;
    vec2 at = vUv + vec2(cos(a) * uPx.x / uPx.y, sin(a)) * s; if (any(greaterThan(abs(at - .5), vec2(.5)))) continue;
    vec3 v = place(at) - p; float vv = dot(v, v), f = max(1. - vv / (R * R), 0.), g = max(dot(v, n) - .012 * far * .1 - .02, 0.) / sqrt(vv + .0004) * f; if (w) wide += g; else near += g;
  }
  float shade = clamp(1. - near * .6, .2, 1.) * clamp(1. - wide * .6, .25, 1.);
  gl_FragColor = vec4(mix(shade, 1., smoothstep(120., 260., far)), 0., 0., 1.);
}`;

const SOFTEN = /* glsl */ `
varying vec2 vUv; uniform vec2 uPx; uniform sampler2D tShade; ${DEPTH}
void main() { // smooth out the grain, but not across edges
  float z = away(vUv), all = 0.; vec4 sum = vec4(0.); for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 at = vUv + (vec2(x, y) + .5) * uPx; float w = max(0., 1. - abs(away(at) - z) / (.04 * z + .1)) + 1e-4; sum += texture2D(tShade, at) * w; all += w; }
  gl_FragColor = sum / all;
}`;

/** Standing water and damp stone on the streets, mirroring what is on screen. */
const WET = /* glsl */ `
varying vec2 vUv; uniform vec2 uPx; uniform sampler2D tScene; uniform mat4 uView; uniform float uWet; ${DEPTH} ${NORMAL} ${SKY_GLSL}
void main() {
  gl_FragColor = vec4(0.); vec3 p = place(vUv); if (-p.z > 140.) return;
  vec3 up = (uView * vec4(0., 1., 0., 0.)).xyz, n = facing(vUv, p); if (dot(n, up) < .9) return;
  vec3 w = (inverse(uView) * vec4(p, 1.)).xyz; float over = w.y - groundAt(w.xz); if (over > .7 || over < -.9 || w.y < -1.) return; // streets only, not roofs or the harbour
  vec3 c = texture2D(tScene, vUv).rgb; if (c.g > c.r * 1.12 && c.g > c.b * 1.12) return; // nor lawns
  float pool = smoothstep(mix(.72, .5, uWet), mix(.8, .64, uWet), noise(w.xz * .16) * .62 + noise(w.xz * .55 + 7.) * .28 + noise(w.xz * 1.9) * .1), damp = mix(.3 * uWet, .4 + .6 * uWet, pool);
  vec2 grain = (vec2(noise(w.xz * 7.), noise(w.xz * 7. + 31.)) - .5) * mix(.07, .008, pool) / (1. - p.z * .12); // finer than a dot further off, so it fades
  vec3 ray = normalize(p), m = normalize(up + (uView * vec4(grain.x, 0., grain.y, 0.)).xyz), r = reflect(ray, m);
  float f = .03 + .97 * pow(1. - max(dot(-ray, up), 0.), 4.), jitter = dither(gl_FragCoord.xy) * .4, hit = 0.; vec2 at = vUv;
  float t = .25 + jitter * .25, was = 0.; for (int i = 0; i < 26; i++) {
    vec3 q = p + r * t; if (q.z > -.2) break; at = q.xy / (uTan * -q.z) * .5 + .5; if (any(greaterThan(abs(at - .5), vec2(.5)))) break;
    float gap = -q.z - away(at); if (gap > 0. && gap < .35 + t * .22) { float a = was, b = t; for (int k = 0; k < 4; k++) { float h = (a + b) * .5; vec3 e = p + r * h; at = e.xy / (uTan * -e.z) * .5 + .5; if (-e.z - away(at) > 0.) b = h; else a = h; } hit = 1.; break; }
    was = t; t *= 1.24; }
  vec2 edge = smoothstep(vec2(.5), vec2(.38), abs(at - .5)); hit *= edge.x * edge.y;
  vec3 dir = (inverse(uView) * vec4(r, 0.)).xyz; dir.y = abs(dir.y) + .02; float open = skyVisible(w, vec3(0.));
  vec3 seen = mix(skyColor(normalize(dir)) * mix(.12, .8, open), min((texture2D(tScene, at).rgb * 2. + texture2D(tScene, at + vec2(uPx.x, uPx.y * 1.5)).rgb + texture2D(tScene, at - vec2(uPx.x, uPx.y * 1.5)).rgb) * .25, vec3(6.)), hit);
  gl_FragColor = vec4(seen, damp * clamp(f * 1.5 + .05, 0., .85) * smoothstep(140., 80., -p.z));
}`;

const BRIGHT = /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene; uniform vec2 uPx; uniform float uExposure;
vec3 pick(vec2 o) { vec3 c = min(texture2D(tScene, vUv + o * uPx).rgb * uExposure, vec3(24.)); float l = max(c.r, max(c.g, c.b)); if (!(l > .9)) return vec3(0.); return c * smoothstep(.9, 2.6, l) / (1. + l * .12); }
void main() { gl_FragColor = vec4((pick(vec2(-1.)) + pick(vec2(1., -1.)) + pick(vec2(-1., 1.)) + pick(vec2(1.))) * .25, 1.); }`;
const DOWN = 'varying vec2 vUv; uniform sampler2D tFrom; uniform vec2 uPx; void main() { vec4 c = texture2D(tFrom, vUv) * 4.; for (int i = 0; i < 4; i++) c += texture2D(tFrom, vUv + vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.) * uPx); gl_FragColor = c / 8.; }';
const UP = 'varying vec2 vUv; uniform sampler2D tFrom; uniform vec2 uPx; void main() { vec3 c = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture2D(tFrom, vUv + vec2(x, y) * uPx).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(c / 16. * .75, 1.); }';

/** Shafts: the bright sky smeared away from the sun, so buildings and trees cut lines through it. */
const SHAFTS = /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene; uniform vec2 uSunAt; uniform float uShaft, uExposure; ${DEPTH}
void main() { vec2 go = (uSunAt - vUv) / 20., at = vUv + go * dither(gl_FragCoord.xy); float sum = 0., k = 1.; for (int i = 0; i < 20; i++) { float open = step(.99999, texture2D(tDepth, at).x); vec3 c = texture2D(tScene, at).rgb; sum += open * min(dot(c, vec3(.33)) * uExposure, 5.) * k; k *= .95; at += go; }
  gl_FragColor = vec4(vec3(sum / 13. * uShaft * smoothstep(1.1, .1, length(uSunAt - vUv))), 1.); }`;

const FINISH = /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene, tShade, tWet, tGlow, tShaft; uniform vec2 uHalf; uniform float uRich, uGlow, uNight, uShaft, uWet, uTime; uniform vec3 uSunColor; ${DEPTH}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  if (uRich > .5) {
    float z = away(vUv), all = 0., ao = 0.; vec4 wet = vec4(0.); vec2 at = vUv / uHalf - .5, f = fract(at); at = (floor(at) + .5) * uHalf; // from the half-size steps, keeping to this side of any edge
    for (int i = 0; i < 4; i++) { vec2 o = vec2(i % 2, i / 2), q = at + o * uHalf; float w = (o.x > .5 ? f.x : 1. - f.x) * (o.y > .5 ? f.y : 1. - f.y) * max(0., 1. - abs(away(q) - z) / (.05 * z + .05)) + 1e-5; ao += texture2D(tShade, q).r * w; wet += texture2D(tWet, q) * w; all += w; }
    ao /= all; wet /= all; float l = dot(c, vec3(.3, .6, .1)); ao = mix(ao, 1., smoothstep(.6, 3., l) * .6); c *= mix(vec3(ao), vec3(1.), (1. - ao) * vec3(.16, .1, .1)); // shade keeps a little warmth
    if (uWet > .01) c = mix(c * (1. - .35 * min(wet.a * 2., 1.)), wet.rgb, wet.a);
  }
  c += texture2D(tGlow, vUv).rgb * uGlow / toneMappingExposure; if (uShaft > .001) c += texture2D(tShaft, vUv).r * uSunColor / toneMappingExposure;
  gl_FragColor = vec4(max(c, 0.), 1.);
  #include <tonemapping_fragment>
  vec3 g = gl_FragColor.rgb; float l = dot(g, vec3(.2126, .7152, .0722));
  g *= mix(vec3(1.), mix(vec3(.93, .99, 1.09), vec3(1.045, 1., .95), smoothstep(.02, .5, l)), .75); g = mix(vec3(l), g, 1.07); // cool shadows, warm lights
  g *= 1. + (.65 - .5 * uNight) * exp(-l * 9.); // light finds its way into shaded streets
  vec2 v = vUv - .5; g *= 1. - dot(v, v) * .42; gl_FragColor.rgb = g;
  #include <colorspace_fragment>
  gl_FragColor.rgb += (dither(gl_FragCoord.xy + fract(uTime) * 61.) - .5) / 170.; // a breath of grain, which hides banding
}`;

/** Whether this device can draw into such a picture with smooth edges, tried on a tiny one. */
export function canLens() {
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false; let ok = false;
  if (gl.getExtension('EXT_color_buffer_float') && Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES) ?? [])) >= 4) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); for (const [at, format] of [[gl.COLOR_ATTACHMENT0, gl.R11F_G11F_B10F], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, gl.createRenderbuffer()); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, 8, 8); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, gl.getParameter(gl.RENDERBUFFER_BINDING)); }
    ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return ok;
}

export class Lens {
  constructor(renderer, { samples = 4 } = {}) {
    this.renderer = renderer; this.rich = true; this.first = true; this.samples = samples; this.size = new THREE.Vector2(); this.w = this.h = 0;
    this.small = this.#target(8, 8, { samples, depth: true }); // a stand-in with the same make-up, for getting things ready
    const u = (this.u = { uTan: { value: new THREE.Vector2() }, uClip: { value: new THREE.Vector2() }, uFull: { value: new THREE.Vector2(1, 1) }, tDepth: { value: null }, tScene: { value: null }, uExposure: { value: 1 }, uView: { value: new THREE.Matrix4() }, uScale: { value: 1 }, uWet: { value: 0 }, uShaft: { value: 0 }, uSunAt: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() }, uRich: { value: 1 }, uGlow: { value: 0.16 }, tShade: { value: null }, tWet: { value: null }, tGlow: { value: null }, tShaft: { value: null } });
    const mat = (fragmentShader, more = {}) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms: { ...env, ...u, uPx: { value: new THREE.Vector2() }, tFrom: { value: null }, ...more }, depthTest: false, depthWrite: false });
    this.m = { shade: mat(SHADE), soften: mat(SOFTEN, { tShade: { value: null } }), wet: mat(WET), bright: mat(BRIGHT), down: mat(DOWN), up: mat(UP), shafts: mat(SHAFTS), finish: mat(FINISH) }; Object.assign(this.m.up, { blending: THREE.AdditiveBlending, transparent: true });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m.finish); this.quad.frustumCulled = false; this.scene = new THREE.Scene().add(this.quad); this.eye = new THREE.Camera(); this.v = new THREE.Vector3();
  }

  #target(w, h, { samples = 0, depth = false, plain = false } = {}) {
    const t = new THREE.WebGLRenderTarget(w, h, { samples, depthBuffer: depth, type: plain ? THREE.UnsignedByteType : THREE.UnsignedInt101111Type, format: plain ? THREE.RedFormat : THREE.RGBFormat, generateMipmaps: false });
    if (depth) { t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; } return t;
  }

  /** Make the pictures this works in, whenever the screen's size changes. */
  #fit() {
    const { size } = this; this.renderer.getDrawingBufferSize(size); const w = size.x, h = size.y; if (w === this.w && h === this.h && this.made === this.rich) return; const same = w === this.w && h === this.h; this.made = this.rich; if (same) { if (this.rich) this.#half(w, h); else this.#less(); return; } this.drop(); this.w = w; this.h = h;
    this.full = this.#target(w, h, { samples: this.samples, depth: true }); if (this.rich) this.#half(w, h);
    this.glow = []; for (let k = 4; k <= 64 && h / k > 6; k *= 2) this.glow.push(this.#target(Math.ceil(w / k), Math.ceil(h / k))); this.shaft = this.#target(Math.ceil(w / 4), Math.ceil(h / 4), { plain: true });
  }

  #half(w, h) { const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.shade = [0, 1].map(() => this.#target(a, b, { plain: true })); this.wet = [0, 1].map(() => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
  #less() { for (const t of [...(this.shade ?? []), ...(this.wet ?? [])]) t?.dispose(); this.shade = this.wet = null; this.u.tShade.value = this.u.tWet.value = null; }

  drop() { this.#less(); for (const t of [this.full, ...(this.glow ?? []), this.shaft]) { t?.depthTexture?.dispose(); t?.dispose(); } this.full = this.glow = this.shaft = null; this.w = 0; }

  #pass(material, to, from, w = from?.width, h = from?.height) { const { renderer, quad } = this; if (from) { material.uniforms.uPx.value.set(1 / w, 1 / h); material.uniforms.tFrom.value = from.texture ?? from; } quad.material = material; renderer.setRenderTarget(to); renderer.render(this.scene, this.eye); }

  render(scene, camera) {
    this.#fit(); const { renderer, u, m, full, rich, glow } = this, auto = renderer.shadowMap.autoUpdate;
    renderer.setRenderTarget(full); renderer.render(scene, camera); this.info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    const clear = renderer.autoClear; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    const tan = Math.tan((camera.fov * Math.PI) / 360); u.uTan.value.set(tan * camera.aspect, tan); u.uClip.value.set(camera.near, camera.far); u.uFull.value.set(full.width, full.height); u.uScale.value = 0.5 / tan; u.uView.value.copy(camera.matrixWorldInverse); u.tDepth.value = full.depthTexture; u.tScene.value = full.texture; u.uExposure.value = renderer.toneMappingExposure; u.uRich.value = rich ? 1 : 0;
    if (rich) {
      const [a, b] = this.shade; this.#pass(m.shade, a, a); m.soften.uniforms.tShade.value = a.texture; this.#pass(m.soften, b, a); u.tShade.value = b.texture; u.uHalf.value.set(1 / b.width, 1 / b.height);
      const [c, d] = this.wet; if (u.uWet.value > 0.01 || this.first) { this.#pass(m.wet, c, c); m.soften.uniforms.tShade.value = c.texture; this.#pass(m.soften, d, c); } u.tWet.value = d.texture;
    }
    this.#pass(m.bright, glow[0], full, full.width / 1, full.height / 1); for (let i = 1; i < glow.length; i++) this.#pass(m.down, glow[i], glow[i - 1]); for (let i = glow.length - 1; i > 0; i--) this.#pass(m.up, glow[i - 1], glow[i]); u.tGlow.value = glow[0].texture;
    const s = this.v.copy(env.uSun.value).transformDirection(camera.matrixWorldInverse), front = -s.z; u.uShaft.value = 0; if (front > 0.15 && env.uNight.value < 0.5) { u.uSunAt.value.set((s.x / front / u.uTan.value.x) * 0.5 + 0.5, (s.y / front / u.uTan.value.y) * 0.5 + 0.5); const off = Math.max(Math.abs(u.uSunAt.value.x - 0.5), Math.abs(u.uSunAt.value.y - 0.5)); u.uShaft.value = 0.14 * THREE.MathUtils.smoothstep(1.1 - off, 0, 0.6); }
    if (u.uShaft.value > 0.001 || this.first) { this.#pass(m.shafts, this.shaft); u.tShaft.value = this.shaft.texture; }
    this.#pass(m.finish, null); this.first = false; // the first picture runs every step, so none has to be got ready mid-game
    renderer.autoClear = clear; renderer.shadowMap.autoUpdate = auto;
  }
}
