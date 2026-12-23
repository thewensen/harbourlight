// Time of day, sky, haze and the shared lighting uniforms every material reads.
import * as THREE from 'three';

const c = (hex) => new THREE.Color(hex);
export const TIMES = {
  golden: { label: 'Golden hour', sun: [-0.42, 0.52, -0.74], sunColor: c('#ffd2a0'), power: 5.4, zenith: c('#2f74c0'), horizon: c('#f6d3b0'), skyLight: c('#b4cdee'), bounce: c('#a49a90'), ambient: 6.5, canyon: 1.5, haze: 0.00022, night: 0.1, exposure: 1.5 },
  day: { label: 'Midday', sun: [-0.35, 0.86, -0.4], sunColor: c('#fff3df'), power: 4.0, zenith: c('#2468b8'), horizon: c('#bcd9ee'), skyLight: c('#bcd8f5'), bounce: c('#a39a8a'), ambient: 4.2, canyon: 0.8, haze: 0.00012, night: 0, exposure: 0.9 },
  night: { label: 'Night', sun: [0.5, 0.62, 0.5], sunColor: c('#8fb0ff'), power: 1.1, zenith: c('#0a1230'), horizon: c('#3a3a5e'), skyLight: c('#6a7fc0'), bounce: c('#6a5a62'), ambient: 3.2, canyon: 1.6, haze: 0.0003, night: 1, exposure: 1.5 },
};

export const env = {
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: c('#fff') }, uZenith: { value: c('#fff') }, uHorizon: { value: c('#fff') },
  uHaze: { value: 0.0004 }, uNight: { value: 0 }, uTime: { value: 0 },
  uColorMaps: { value: null }, uNormalMaps: { value: null }, uSkyVis: { value: null }, uGround: { value: null }, uGroundBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uReflect: { value: null }, uSkyBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uBounce: { value: c('#fff') },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSun, uSunColor, uZenith, uHorizon;
uniform float uHaze, uNight, uTime;
uniform sampler2D uSkyVis, uReflect; uniform vec4 uSkyBox; uniform vec3 uBounce;
uniform sampler2D uGround; uniform vec4 uGroundBox;
/** Height of the hill under a point. */
float groundAt(vec2 p) { return texture2D(uGround, (p - uGroundBox.xy) / uGroundBox.zw).r; }
/** Baked share of open sky at a point: narrow streets get less light than rooftops. */
float skyVisible(vec3 p, vec3 n) {
  vec2 uv = (p.xz + n.xz * 3. - uSkyBox.xy) / uSkyBox.zw;
  if (any(greaterThan(abs(uv - .5), vec2(.5)))) return 1.;
  vec3 v = texture2D(uSkyVis, uv).rgb;
  float y = max(p.y - groundAt(p.xz), 0.);
  return y < 25. ? mix(v.r, v.g, y / 25.) : mix(mix(v.g, v.b, min((y - 25.) / 55., 1.)), 1., smoothstep(80., 200., y));
}
vec3 skyColor(vec3 d) {
  float up = clamp(d.y, 0., 1.), s = max(dot(d, uSun), 0.);
  vec3 col = mix(uHorizon, uZenith, 1. - pow(1. - up, 3.2));
  float day = 1. - uNight * .92;
  return col + uSunColor * day * (pow(s, 5.) * .16 * (1. - up) + pow(s, 48.) * .3);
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

// Photographic response with a little extra contrast and colour.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping(vec3 color) {
  vec3 c = AgXToneMapping(color);
  c = pow(c, vec3(1.42)) * 1.42;
  return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.22), 0., 1.);
}`);

/** Give a built-in material the shared uniforms, plus optional shader edits. */
export function lit(material, key = 'plain', edit = null) {
  material.fog = true;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, env);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRay; varying float vHazeY;\n${SKY_GLSL}`);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 wn = inverseTransformDirection(normal, viewMatrix); float vis = skyVisible(vRay + cameraPosition, wn);
        reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * vis + (uBounce * (1. - vis) + uNight * vec3(1.5, .92, .5) * exp(-max(vHazeY - groundAt(vRay.xz + cameraPosition.xz), 0.) / 9.)) * BRDF_Lambert(diffuseColor.rgb);
        reflectedLight.indirectSpecular *= mix(.35, 1., vis); }`);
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
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.25;
    this.fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    scene.add(this.sun, this.sun.target, this.fill);

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: env,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vDir;\n${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir), col = skyColor(vec3(d.x, max(d.y, .0), d.z));
        float s = max(dot(d, uSun), 0.);
        col += uSunColor * mix(smoothstep(.9994, .9998, s) * 14., smoothstep(.9996, .9998, s) * 1.6, uNight);
        if (d.y > .02) {
          vec2 p = d.xz / (d.y + .12) * 1.6 + uTime * .004;
          float n = noise(p) * .5 + noise(p * 2.1 + 7.) * .27 + noise(p * 4.3) * .15 + noise(p * 9.1) * .08;
          float cloud = smoothstep(.52, .82, n) * smoothstep(.02, .2, d.y);
          vec3 tint = mix(uHorizon * 1.02 + uSunColor * (.1 + .5 * pow(s, 6.)), uHorizon * .7, uNight);
          col = mix(col, tint, cloud * mix(.72, .3, uNight));
          vec2 g = floor(vec2(atan(d.z, d.x) * 160., d.y * 170.));
          col += step(.9965, hash(g)) * smoothstep(.5, 1., uNight) * (1. - cloud) * smoothstep(.05, .4, d.y) * hash(g + 3.) * .8;
        }
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.dome.renderOrder = 30; // last, so clouds are only worked out where the sky shows
    this.dome.frustumCulled = false;
    scene.add(this.dome);
  }

  set(name, renderer) {
    const t = TIMES[(this.name = name)];
    env.uSun.value.set(...t.sun).normalize();
    env.uSunColor.value.copy(t.sunColor); env.uZenith.value.copy(t.zenith); env.uHorizon.value.copy(t.horizon);
    env.uHaze.value = t.haze; env.uNight.value = t.night;
    this.sun.color.copy(t.sunColor); this.sun.intensity = t.power;
    this.fill.color.copy(t.skyLight); this.fill.groundColor.copy(t.bounce); this.fill.intensity = t.ambient;
    renderer.toneMappingExposure = t.exposure;
    env.uBounce.value.copy(t.bounce).lerp(t.horizon, 0.25).multiplyScalar(t.canyon);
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
