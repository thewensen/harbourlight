// How Eddie's skin, hair and clothes take the light, and the fine shadows he casts on himself: the brim over his eyes, an arm across his chest, a fold in a sleeve.
// The city's own shadows are far too coarse for that, so a small second shadow picture covers just him.
import * as THREE from 'three';
import { env, lit } from './sky.js';

const near = { uNear: { value: null }, uNearAt: { value: new THREE.Matrix4() }, uNearOn: { value: 0 } };

const HEAD = /* glsl */ `
varying vec3 vBind; uniform highp sampler2DShadow uNear; uniform mat4 uNearAt; uniform float uNearOn;
/** 1 where no part of him is between this dot and the sun. */
float nearLight(vec3 p, vec3 n) { // sides turned well away from the sun are not asked about
  if (uNearOn < .5) return 1.;
  vec3 at = (uNearAt * vec4(p + n * .006, 1.)).xyz * .5 + .5; if (any(greaterThan(abs(at - .5), vec3(.49)))) return 1.;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.28318, sum = 0.;
  for (int i = 0; i < 6; i++) { float t = a + float(i) * 2.4, r = sqrt((float(i) + .5) / 6.) * .0042; sum += texture(uNear, vec3(at.xy + vec2(cos(t), sin(t)) * r, at.z - .0012)); }
  return sum / 6.;
}
float hash3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0, 1);
  return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y), mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), f.x), f.y), f.z); }
/** Tilt a normal by a height in metres. */
vec3 tilt(vec3 n, float h) { vec3 x = dFdx(vViewPosition), y = dFdy(vViewPosition), a = cross(y, n), b = cross(n, x); float d = dot(x, a); return normalize(abs(d) * n + sign(d) * (dFdx(h) * a + dFdy(h) * b)); }
`;

// grain: how rough the threads are, in metres. fuzz: how much light catches in the fluff at the edges. mottle: how uneven the dye is.
const KINDS = { hoodie: { grain: 0.0005, fuzz: 0.55, mottle: 0.1 }, jeans: { grain: 0.0003, fuzz: 0.16, mottle: 0.12 }, soft: { grain: 0.00035, fuzz: 0.4, mottle: 0.07 }, slick: { grain: 0.00012, fuzz: 0.05, mottle: 0.03 } };
const SLICK = new Set(['gloss', 'satin', 'metal', 'brass', 'hard', 'rubber', 'wax', 'shiny', 'leather', 'shoes', 'trim']);

const SKIN = /* glsl */ `
{ // red travels furthest under skin, so the edge of the light is red and thin parts glow
  float nl = dot(normal, directLight.direction), past = pow(max(dot(-geometryViewDir, directLight.direction), 0.), 3.); vec3 w = vec3(.3, .14, .09), soft = max((nl + w) / ((1. + w) * (1. + w)), 0.) - max(nl, 0.);
  reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * RECIPROCAL_PI * (max(soft, 0.) * vec3(1., .8, .75) + vec3(.7, .2, .1) * past * (1. - abs(nl)) * .6);
  reflectedLight.indirectDiffuse *= vec3(1.02, 1., .98);
}`;
const HAIR = /* glsl */ `
{ // strands shine in bands across them, not in spots
  vec2 du = dFdx(vMapUv), dv = dFdy(vMapUv); vec3 t = normalize((dFdy(vViewPosition) * du.x - dFdx(vViewPosition) * dv.x) * sign(du.x * dv.y - du.y * dv.x) + vec3(1e-7)), h = normalize(directLight.direction + geometryViewDir); float th = dot(t, h), s = sqrt(max(1. - th * th, 0.)), up = .5 + .5 * dot(normal, directLight.direction);
  float jit = noise3(vBind * 260.) - .5, th2 = dot(normalize(t + normal * (.12 + jit * .25)), h), s2 = sqrt(max(1. - th2 * th2, 0.));
  reflectedLight.directSpecular *= .25; reflectedLight.directSpecular += directLight.color * smoothstep(.1, .8, up) * (vec3(.035) * pow(s, 90.) + diffuseColor.rgb * .5 * pow(s2, 28.));
}`;

/** Set up one of Eddie's materials. name: what it is made of. */
export function dress(m, name) {
  const skin = name === 'skin', hair = name === 'hair', eyes = name === 'eyes' || name === 'brows' || name === 'lashes', k = skin || hair || eyes ? null : KINDS[name] ?? KINDS[SLICK.has(name) ? 'slick' : 'soft'];
  lit(m, `hero-${skin || hair ? name : eyes ? 'eyes' : k === KINDS.soft ? 'soft' : k === KINDS.slick ? 'slick' : name}`, (s) => {
    Object.assign(s.uniforms, near);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`);
    f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= (dot(geometryNormal, directLight.direction) < -.2 ? 1. - uNearOn : nearLight(vRay + cameraPosition, inverseTransformDirection(geometryNormal, viewMatrix)));'));
    if (skin) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SKIN}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float fine = 1. - smoothstep(.0002, .0011, length(fwidth(vBind))); if (fine > 0.) normal = tilt(normal, (dot(texture2D(map, vMapUv).rgb, vec3(.0016)) + noise3(vBind * 1500.) * .00007) * fine); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.56, .38, smoothstep(.02, .075, vBind.z) * smoothstep(1.56, 1.6, vBind.y)) + noise3(vBind * 60.) * .1;'); // the nose and forehead are a little oily
    if (hair) f = f.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.r * (.75 + .5 * noise3(vBind * vec3(420., 90., 420.)));').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${HAIR}`);
    if (k) f = f.replace('#include <color_fragment>', `#include <color_fragment>\nfloat dot_ = length(fwidth(vBind)), fine = 1. - smoothstep(.0004, .0025, dot_), thread = fine > 0. ? noise3(vBind * vec3(900., 1100., 900.)) : .5; diffuseColor.rgb *= 1. + ${k.mottle.toFixed(3)} * ((noise3(vBind * 55.) - .5) + (noise3(vBind * vec3(300., 170., 300.)) - .5) * (1. - smoothstep(.002, .006, dot_)) + (thread - .5) * fine * 2.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nif (fine > 0.) normal = tilt(normal, thread * ${k.grain.toFixed(5)} * fine);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float rim = pow(1. - abs(dot(normal, geometryViewDir)), 2.5) * ${k.fuzz.toFixed(3)}; reflectedLight.directDiffuse += directLight.color * (diffuseColor.rgb + .06) * RECIPROCAL_PI * rim * (.35 + .65 * max(dot(normal, directLight.direction), 0.)); reflectedLight.indirectDiffuse *= 1. + rim; }`);
    s.fragmentShader = f;
  });
  return m;
}

/** The small shadow picture, 2.4 metres across, drawn afresh for every frame. */
export class NearShade {
  constructor(renderer, root, size) {
    Object.assign(this, { renderer, root }); this.target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, format: THREE.RedFormat, generateMipmaps: false }); const d = (this.target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedShortType)); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.camera = new THREE.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0.1, 6); this.solid = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); this.solid.colorWrite = false; this.at = new THREE.Vector3(); near.uNear.value = d;
  }

  /** middle: the bone to look at. extra: other things he carries. */
  draw(middle, extra = []) {
    const { renderer: r, root, camera: c, at } = this; if (!root.visible) { near.uNearOn.value = 0; return; }
    middle.getWorldPosition(at); c.position.copy(at).addScaledVector(env.uSun.value, 3); c.lookAt(at); c.updateMatrixWorld(true); near.uNearAt.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const back = [], was = r.getRenderTarget(), needs = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false;
    root.traverse((o) => { if (!o.isMesh || !o.visible) return; const m = o.material; back.push([o, m]); if (m.transparent) o.visible = false; else o.material = m.alphaTest ? this.#cut(m) : this.solid; });
    near.uNearOn.value = 0; near.uNear.value = null; r.setRenderTarget(this.target); r.clear(true, true, false); r.render(root, c); const clear = r.autoClear; r.autoClear = false; for (const o of extra) { const m = o.material; o.material = this.solid; r.render(o, c); o.material = m; } r.autoClear = clear;
    for (const [o, m] of back) { o.material = m; o.visible = true; } r.setRenderTarget(was); r.shadowMap.needsUpdate = needs; near.uNear.value = this.target.depthTexture; near.uNearOn.value = 1;
  }
  #cut(m) { if (this.cut?.map !== m.map) { this.cut?.dispose(); this.cut = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: m.map, alphaTest: m.alphaTest }); this.cut.colorWrite = false; } return this.cut; }
}
