// Time of day, sky, haze and the shared lighting uniforms every material reads.
import * as THREE from 'three';

const c = (hex) => new THREE.Color(hex);
export const TIMES = {
  // photo: a picture of a real sky, with the sun in the middle
  golden: { photo: 'sky_golden.jpg', label: 'Golden hour', sun: [-0.27, 0.43, -0.86], sunColor: c('#ffc58a'), power: 8.2, zenith: c('#4a6fa8'), horizon: c('#f2cfae'), skyLight: c('#a9c0e2'), bounce: c('#a39a92'), ambient: 5.0, canyon: 1.45, haze: 0.0003, night: 0.1, exposure: 1.4, wet: 0.5, grade: { low: [0.9, 0.99, 1.1], high: [1.07, 1, 0.92], colour: 1.1, lift: 0.6 } },
  day: { photo: 'sky_day.jpg', label: 'Midday', sun: [-0.3, 0.8, -0.62], sunColor: c('#fff0da'), power: 5.4, zenith: c('#3f6fb4'), horizon: c('#c3d3e4'), skyLight: c('#a9c4e8'), bounce: c('#a39a8a'), ambient: 4.8, canyon: 1.9, haze: 0.00014, night: 0, exposure: 0.95, wet: 0, grade: { low: [0.95, 1, 1.06], high: [1.03, 1.005, 0.97], colour: 1.08, lift: 0.65 } },
  night: { label: 'Night', sun: [0.5, 0.62, 0.5], sunColor: c('#8fb0ff'), power: 1.1, zenith: c('#0a1230'), horizon: c('#3a3a5e'), skyLight: c('#6a7fc0'), bounce: c('#6a5a62'), ambient: 3.2, canyon: 1.6, haze: 0.0003, night: 1, exposure: 1.5, wet: 1, grade: { low: [0.86, 0.97, 1.16], high: [1.06, 1, 0.92], colour: 1.06, lift: 0.15 } },
};

export const env = {
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: c('#fff') }, uZenith: { value: c('#fff') }, uHorizon: { value: c('#fff') },
  uSkyPhoto: { value: null }, uPhoto: { value: 0 }, uSunTurn: { value: 0 }, uRooms: { value: null },
  uMirror: { value: null }, uMirrorAt: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 }, // the city seen upside down in the harbour, drawn by lens.js
  uHaze: { value: 0.0004 }, uNight: { value: 0 }, uTime: { value: 0 },
  uColorMaps: { value: null }, uNormalMaps: { value: null }, uPair: { value: 0 }, uSkyVis: { value: null }, uGround: { value: null }, uGroundBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uReflect: { value: null }, uSkyBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uBounce: { value: c('#fff') },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSun, uSunColor, uZenith, uHorizon;
uniform float uHaze, uNight, uTime, uPhoto, uSunTurn;
uniform sampler2D uSkyPhoto;
float rough = 1.; // how matt this dot is: walls and streets work it out from their photo textures
uniform sampler2D uSkyVis, uReflect; uniform vec4 uSkyBox; uniform vec3 uBounce;
uniform sampler2D uGround; uniform vec4 uGroundBox;
/** Height of the hill under a point. */
float groundAt(vec2 p) { return texture2D(uGround, (p - uGroundBox.xy) / uGroundBox.zw).r; }
/** Baked light at a point. x: the share of open sky, as narrow streets get less light than rooftops. y: less at the foot of a wall. */
vec2 openness(vec3 p, vec3 n) {
  vec2 uv = (p.xz + n.xz * 3. - uSkyBox.xy) / uSkyBox.zw;
  if (any(greaterThan(abs(uv - .5), vec2(.5)))) return vec2(1.);
  vec4 v = texture2D(uSkyVis, uv);
  float y = max(p.y - groundAt(p.xz), 0.);
  return vec2(y < 25. ? mix(v.r, v.g, y / 25.) : mix(mix(v.g, v.b, min((y - 25.) / 55., 1.)), 1., smoothstep(80., 200., y)), mix(v.a, 1., smoothstep(.3, 2.5, y)));
}
float skyVisible(vec3 p, vec3 n) { return openness(p, n).x; }
vec3 skyColor(vec3 d) {
  float up = clamp(d.y, 0., 1.), s = max(dot(d, uSun), 0.);
  vec3 col = mix(uHorizon, uZenith, 1. - pow(1. - up, 3.2));
  float day = 1. - uNight * .92;
  return col + uSunColor * day * (pow(s, 5.) * .16 * (1. - up) + pow(s, 48.) * .3);
}
/** The sky with its clouds, for looking at and for reflections. */
vec3 skyView(vec3 d) {
  if (uPhoto < .5) return skyColor(d);
  float turn = atan(d.z, d.x) - uSunTurn;
  vec3 c = texture2D(uSkyPhoto, vec2(fract(.5 + turn / 6.28318), asin(clamp(d.y, 0., 1.)) / 1.5708)).rgb;
  c *= c; return c * 3.2 * (1. + 1.2 * smoothstep(.75, 1., c.g) * pow(max(dot(d, uSun), 0.), 40.)); // a photo stops at white, so the sky round the sun gets its real strength back
}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

// Replace three's flat fog with haze that takes the colour of the sky behind it.
// It joins the end of opaque_fragment so that it is applied before tone mapping.
THREE.ShaderChunk.fog_pars_vertex = 'varying vec3 vRay; varying float vHazeY;';
THREE.ShaderChunk.fog_vertex = 'vRay = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz; vHazeY = vRay.y + cameraPosition.y;';
THREE.ShaderChunk.fog_pars_fragment = '';
THREE.ShaderChunk.fog_fragment = '';
THREE.ShaderChunk.opaque_fragment += /* glsl */ `
#ifdef USE_FOG
{
  float dist = length(vRay);
  float haze = 1. - exp(-dist * uHaze * mix(1.25, .45, clamp(vHazeY / 260., 0., 1.)));
  vec3 d = vRay / dist; d.y = max(d.y, .015);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColor(d), min(haze, .94));
}
#endif
`;

// Shadows that are sharp where something stands and softer the further away it is, as the sun is a disc, not a dot.
// The shadow map can only be asked "is this lit?", so four questions, each further towards the sun, tell roughly how far off the thing in the way is.
{
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment, start = chunk.indexOf('float getShadow( sampler2DShadow'), end = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', start); if (start < 0 || end < 0) throw new Error('three.js changed its shadow code');
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, start) + /* glsl */ `float getShadow(sampler2DShadow map, vec2 size, float intensity, float bias, float radius, vec4 c) {
      vec3 at = c.xyz / c.w, dx = dFdx(at), dy = dFdy(at); float det = dx.x * dy.y - dx.y * dy.x; at.z += bias;
      vec2 lean = abs(det) > 1e-14 ? clamp(vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det, vec2(-.5), vec2(.5)) : vec2(0.); // the surface's own slope, so it doesn't shade itself
      if (any(greaterThan(abs(at - .5), vec3(.5)))) return 1.;
      float phi = interleavedGradientNoise(gl_FragCoord.xy) * PI2, dot_ = 1. / size.x, lit = texture(map, at), wide = 1.1;
      for (int i = 0; i < 4; i++) { float metres = i == 0 ? 3. : i == 1 ? 10. : i == 2 ? 28. : 70., r = dot_ * (1. + metres * .1); vec2 o = vec2(cos(phi + float(i) * 1.7), sin(phi + float(i) * 1.7)) * r * .8; float open = texture(map, vec3(at.xy + o, at.z + dot(o, lean) - metres / 1099.)); lit += open; wide = max(wide, (1. - open) * (1. + metres * .1)); }
      float sum = 0.; for (int i = 7; i >= 0; i--) { if (i == 3 && lit + sum > 8.99) return 1.; vec2 o = vogelDiskSample(i, 8, phi) * dot_ * wide; sum += texture(map, vec3(at.xy + o, at.z + dot(o, lean))); } // the outer ones first: if all of those are lit too, it's out in the open
      return mix(1., sum / 8., intensity);
    }\n\t` + chunk.slice(end);
}

// Photographic response with a little extra contrast and colour.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping(vec3 color) {
  vec3 c = AgXToneMapping(color);
  c = pow(c, vec3(1.42)) * 1.42;
  return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.1), 0., 1.);
}`);

/** Give a built-in material the shared uniforms, plus optional shader edits. */
export function lit(material, key = 'plain', edit = null) {
  material.fog = true;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, env);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRay; varying float vHazeY;\n${SKY_GLSL}`);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 wn = inverseTransformDirection(normal, viewMatrix); vec2 open = openness(vRay + cameraPosition, wn); float vis = open.x * mix(open.x, 1., .5), dim = open.y; // corners and narrow lanes are darker than open squares
        reflectedLight.indirectDiffuse = dim * reflectedLight.indirectDiffuse * vis + dim * (uBounce * (1. - vis) + uNight * vec3(1.5, .92, .5) * exp(-max(vHazeY - groundAt(vRay.xz + cameraPosition.xz), 0.) / 9.)) * BRDF_Lambert(diffuseColor.rgb);
        reflectedLight.indirectSpecular *= mix(.35, 1., vis);
        if (rough < .97) { // sun or moon glinting off whatever isn't quite matt
          vec3 h = normalize(directLight.direction + geometryViewDir); float a2 = rough * rough * rough * rough, nh = max(dot(normal, h), 0.), lh = max(dot(directLight.direction, h), 0.), d = nh * nh * (a2 - 1.) + 1.;
          reflectedLight.directDiffuse += directLight.color * max(dot(normal, directLight.direction), 0.) * min((.04 + .96 * pow(1. - lh, 5.)) * a2 / (d * d * max(.1, lh * lh) * (rough * 4. + 2.)), 1.);
        } }`);
    edit?.(s);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export class Sky {
  constructor(scene) {
    scene.fog = new THREE.Fog(0xffffff, 1, 5000); // switches three's fog hooks on
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -90; cam.right = cam.top = 90; cam.near = 1; cam.far = 1100;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.00015; this.sun.shadow.normalBias = 0.12;
    this.fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    scene.add(this.sun, this.sun.target, this.fill);

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: env,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vDir;\n${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir), col = skyView(vec3(d.x, max(d.y, .0), d.z));
        float s = max(dot(d, uSun), 0.);
        if (uPhoto > .5) { if (d.y < .07) col = mix(skyColor(vec3(d.x, .015, d.z)), col, smoothstep(-.005, .07, d.y)); } else {
        col += uSunColor * mix(smoothstep(.9994, .9998, s) * 14., smoothstep(.9996, .9998, s) * 1.6, uNight);
        if (d.y > .02) {
          vec2 p = d.xz / (d.y + .12) * 1.6 + uTime * .004;
          float n = noise(p) * .5 + noise(p * 2.1 + 7.) * .27 + noise(p * 4.3) * .15 + noise(p * 9.1) * .08;
          float cloud = smoothstep(.52, .82, n) * smoothstep(.02, .2, d.y);
          vec3 tint = mix(uHorizon * 1.02 + uSunColor * (.1 + .5 * pow(s, 6.)), uHorizon * .7, uNight);
          col = mix(col, tint, cloud * mix(.72, .3, uNight));
          vec2 g = floor(vec2(atan(d.z, d.x) * 160., d.y * 170.));
          col += step(.9965, hash(g)) * smoothstep(.5, 1., uNight) * (1. - cloud) * smoothstep(.05, .4, d.y) * hash(g + 3.) * .8;
        } }
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.dome.renderOrder = 30; // last, so clouds are only worked out where the sky shows
    this.dome.frustumCulled = false;
    scene.add(this.dome);
  }

  /** Fetch the photo of this sky. Only one is kept on the graphics chip. */
  async photo(name) {
    const file = TIMES[name].photo; if (this.file === file) return; this.file = file; env.uPhoto.value = 0; env.uSkyPhoto.value?.dispose(); env.uSkyPhoto.value = null; if (!file) return;
    const t = await new THREE.TextureLoader().loadAsync('./assets/tex/' + file); if (this.file !== file) return t.dispose(); // changed again meanwhile
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; env.uSkyPhoto.value = t; env.uPhoto.value = 1;
  }

  set(name, renderer) {
    const t = TIMES[(this.name = name)]; this.ready = this.photo(name).catch(() => {}); // without the photo the drawn sky stays
    env.uSun.value.set(...t.sun).normalize(); env.uSunTurn.value = Math.atan2(t.sun[2], t.sun[0]);
    env.uSunColor.value.copy(t.sunColor); env.uZenith.value.copy(t.zenith); env.uHorizon.value.copy(t.horizon);
    env.uHaze.value = t.haze; env.uNight.value = t.night;
    this.sun.color.copy(t.sunColor); this.sun.intensity = t.power;
    this.fill.color.copy(t.skyLight); this.fill.groundColor.copy(t.bounce); this.fill.intensity = t.ambient;
    this.wet = t.wet; this.grade = t.grade; this.exposure = t.exposure; renderer.toneMappingExposure = t.exposure * (this.eyes ?? 1);
    env.uBounce.value.copy(t.bounce).lerp(t.horizon, 0.25).multiplyScalar(t.canyon);
  }

  /** Eyes adjust: in the shade the picture slowly gets brighter, in the open it settles down again. */
  adjust(dt, world, p, renderer) {
    if ((this.look = (this.look ?? 0) - dt) < 0) { this.look = 0.4; const s = env.uSun.value; this.shade = !env.uNight.value || env.uNight.value < 0.5 ? (world.raycast({ x: p.x, y: p.y + 1.6, z: p.z }, s, 250) ? 1 : 0) : 0; }
    const want = 1 + 0.32 * this.shade; this.eyes ??= want; this.eyes += (want - this.eyes) * Math.min(1, dt * 1.1); renderer.toneMappingExposure = this.exposure * this.eyes;
  }

  /** Phones get a smaller shadowed area and map, redrawn every frame so frames take equal time. */
  small() { const { shadow } = this.sun, cam = shadow.camera; cam.left = cam.bottom = -70; cam.right = cam.top = 70; cam.updateProjectionMatrix(); shadow.mapSize.set(1280, 1280); this.span = 140; }

  /** Keep the shadowed area centred ahead of the hero, snapped so edges don't shimmer. */
  follow(p, ahead) {
    const snap = (this.span ?? 180) / this.sun.shadow.mapSize.x * 8;
    const x = Math.round((p.x + ahead.x * (this.span ? 36 : 48)) / snap) * snap, z = Math.round((p.z + ahead.z * (this.span ? 36 : 48)) / snap) * snap;
    this.sun.target.position.set(x, p.y, z);
    this.sun.position.copy(env.uSun.value).multiplyScalar(600).add(this.sun.target.position);
  }
}
