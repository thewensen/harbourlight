// Photo textures, baked sky light and the shader code shared by walls and ground.
import * as THREE from 'three';
import { env } from './sky.js';
import { setGround } from './ground.js';
import { TOWER } from './towers.js';
import { squeeze } from './pack.js';

const LAYERS = ['asphalt', 'granite', 'sandstone', 'concrete', 'grass'];
const load = (file) => new THREE.TextureLoader().loadAsync('./assets/tex/' + file);

/** Same-sized pictures in one texture. A relief map only needs its red and green. */
async function stack(files, colorSpace, two = false) {
  const size = 1024, k = two ? 2 : 4, data = new Uint8Array(size * size * k * files.length), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const images = await Promise.all(files.map(load));
  images.forEach((t, i) => { g.drawImage(t.image, 0, 0, size, size); const d = g.getImageData(0, 0, size, size).data, o = i * size * size * k; if (!two) data.set(d, o); else for (let q = 0, w = o; q < d.length; q += 4) { data[w++] = d[q]; data[w++] = d[q + 1]; } });
  const tex = new THREE.DataArrayTexture(data, size, size, files.length);
  if (two) tex.format = THREE.RGFormat;
  Object.assign(tex, { colorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return tex;
}

/** Photos of shop interiors, stacked in one strip: each covers 160 by 120 degrees. */
async function loadRooms() {
  const { image } = await load('rooms.jpg'), w = 512, h = 384, n = image.height / h, c = document.createElement('canvas'); c.width = w; c.height = h * n;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0); const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, w, h * n).data.buffer), w, h, n); c.width = c.height = 0;
  return Object.assign(t, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true });
}

export async function loadSurfaces(bounds) {
  const [color, normal, sky, reflect, rooms] = await Promise.all([
    stack(LAYERS.map((n) => n + '.jpg'), THREE.SRGBColorSpace), stack(LAYERS.map((n) => n + '_n.jpg'), THREE.NoColorSpace, true), load('skyvis.png'), load('reflect.jpg'), loadRooms(),
  ]);
  for (const t of [color, normal, rooms]) t.userData.packing = squeeze(t); // goes on while the buildings go up
  sky.flipY = false; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  reflect.colorSpace = THREE.SRGBColorSpace; reflect.wrapS = THREE.RepeatWrapping;
  const [x0, z0, x1, z1] = bounds.map((v) => v / 10);
  env.uColorMaps.value = color; env.uNormalMaps.value = normal; env.uSkyVis.value = sky; env.uReflect.value = reflect; env.uRooms.value = rooms;
  env.uSkyBox.value.set(x0, z0, x1 - x0, z1 - z0);
  return { reflect };
}

/** Load the hills, for the game and for the shaders. */
export async function loadGround() {
  const g = setGround(await (await fetch(stamped('./data/ground.json'))).json()), t = new THREE.DataTexture(Uint16Array.from(g.d, THREE.DataUtils.toHalfFloat), g.w, g.h, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  env.uGround.value = t; env.uGroundBox.value.set(g.x - g.step / 2, g.z - g.step / 2, g.w * g.step, g.h * g.step);
}

export const GRAIN = /* glsl */ `
uniform highp sampler2DArray uColorMaps, uNormalMaps; uniform float uPair; // 1: packed, which moves the second channel
vec3 bump = vec3(0., 0., 1.); // tangent-space normal for this pixel
float cover(float x, float a, float w) { // antialiased 'inside the first a of each cell'
  float f = fract(x); w = max(w, 1e-4);
  return mix(clamp(min(f, a - f) / w + .5, 0., 1.), a, smoothstep(.3, .8, w));
}
vec3 texel(vec2 uv, float layer) { return texture(uColorMaps, vec3(uv, layer)).rgb; }
vec3 texelNormal(vec2 uv, float layer, float strength) { vec4 t = texture(uNormalMaps, vec3(uv, layer)); vec2 n = (uPair > .5 ? t.xw : t.xy) * 2. - 1.; return normalize(vec3(n * strength, sqrt(max(1. - dot(n, n), .05)))); }
`;

/** The street as polished things mirror it: a photo whose pale sky is swapped for ours. */
export const MIRROR = /* glsl */ `
vec3 mirror(vec3 d, float turn, float blur) {
  vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + turn, .5 + asin(clamp(d.y, -1., 1.)) / 3.14159);
  vec3 photo = textureLod(uReflect, uv, blur).rgb;
  float sky = smoothstep(.5, .8, min(photo.r, photo.b)) * smoothstep(0., .12, d.y); // the photo's pale sky becomes ours
  vec3 tint = mix(uHorizon, vec3(1.), .35) * mix(1.05, .06, uNight);
  return mix(photo * tint, skyView(normalize(vec3(d.x, abs(d.y) + .03, d.z))), sky);
}
`;

export const FACADE = /* glsl */ `
vec3 glow = vec3(0.); float soften = 0.; // how blurred a shop's photo is from this far
uniform highp sampler2DArray uRooms;

/** A lit or dim room seen through a window. p: position on the glass, r: view ray (z into the room), both in metres. */
vec3 room(vec2 p, vec3 r, vec3 size, float seed, bool shop, out float bright) {
  vec3 inv = 1. / (abs(r) + 1e-4) , o = vec3(p, 0.);
  vec3 to = (mix(vec3(0.), size, step(0., r)) - o) * sign(r) * inv;
  float t = min(min(to.x, to.y), to.z);
  vec3 h = o + r * t;
  float depth = h.z / size.z;
  if (shop) { // a photo of a real room, wrapped onto the walls, floor and ceiling of this one
    vec3 d = normalize(h - vec3(size.x * .5, 1.5, -.7)); vec2 uv = .5 + vec2(atan(d.x, d.z) / 2.7925, -asin(d.y) / 2.0944);
    if (fract(seed * 7.3) > .5) uv.x = 1. - uv.x; bright = 1.;
    vec3 c = textureLod(uRooms, vec3(uv, floor(fract(seed * 13.7) * 5.99)), soften).rgb; return min(c * c * 3., vec3(1.3));
  }
  vec3 paint = mix(vec3(.62, .58, .52), vec3(.45, .5, .56), hash(vec2(seed, 3.)));
  vec3 c;
  if (t == to.y) {
    if (r.y > 0.) { // tiled ceiling with square panels, long battens or round downlights
      float sort = hash(vec2(seed, 9.)), near = 1. - smoothstep(6., 16., t), lamp;
      vec2 e = vec2(h.x, h.z) + seed * 3.;
      if (sort < .4) lamp = cover(e.x / 2.4, .25, .02) * cover(e.y / 1.8, .33, .02);
      else if (sort < .75) lamp = cover(e.x / 2.4, .07, .015) * cover(e.y / 3., .82, .02);
      else { vec2 k = fract(e / 1.5) - .5; lamp = (1. - smoothstep(.05, .08, length(k))) * 1.3; }
      c = vec3(.52, .51, .49) * (1. - .22 * near * (1. - cover(e.x / .6, .96, .03) * cover(e.y / .6, .96, .03))) + lamp * 4.5;
    }
    else c = vec3(.16, .13, .11);
  } else {
    vec2 w = t == to.z ? h.xy : h.zy;
    c = paint;
    {
      float bay = floor(w.x * .8 + seed * 7.), k = hash(vec2(bay, seed * 40.)), u = fract(w.x * .8 + seed * 7.);
      c *= 1. - .35 * smoothstep(size.y - .5, size.y, w.y); // the corner under the ceiling
      if (k > .72 && w.y < 2.1 && u > .12 && u < .84) c = mix(vec3(.2, .13, .08), vec3(.34, .4, .43), step(.86, k)); // doors, some of glass
      else if (k > .5 && w.y > 1.2 && w.y < 1.95 && u > .2 && u < .8) c = mix(vec3(.75), vec3(.16, .26, .34), hash(vec2(bay, 5.))); // whiteboards and pictures
      c = mix(c, vec3(.12, .11, .1), step(w.y, .75 + .7 * hash(vec2(bay, seed * 23.))) * .6); // desks and cabinets
    }
  }
  bright = 1. - .55 * depth;
  return c * bright;
}

${MIRROR}
/** Brickwork in stretcher bond, melting into one colour with distance. */
vec3 bricks(vec2 p, vec2 fw, vec3 c) {
  const vec2 size = vec2(.24, .086); vec2 b = p / size, w = fw / size; b.x += .5 * mod(floor(b.y), 2.);
  float near = 1. - smoothstep(.3, .9, max(w.x, w.y)), h = hash(floor(b)), face = cover(b.x, .955, w.x) * cover(b.y, .87, w.y);
  c *= mix(1., (.8 + .36 * h) * (h > .93 ? .62 : 1.), near);
  return mix(vec3(.42, .39, .35) * (.5 + .6 * dot(c, vec3(1.))), c, face);
}

/** A flat roof, by place in the city: rolled-out membrane with laps, patches and marks where rain stood, or ribbed iron where the roof is red. */
void roof(inout vec3 col, float seed, float dist) {
  vec2 g = vRay.xz + cameraPosition.xz, q = mat2(.9942, .1078, -.1078, .9942) * g; if (fract(seed * 5.3) > .5) q = q.yx; vec2 fw = fwidth(q);
  rough = .8; float grit = dot(texel(q / 2.4, 0.), vec3(.33)) / .085, worn = noise(g * .07 + seed * 20.), near = 1. - smoothstep(25., 90., dist);
  float pond = smoothstep(.52, .72, noise(g * .19 + seed * 9.) * .7 + noise(g * .9) * .3);
  if (col.r > col.b * 1.35) { // iron sheets, 0.76 m wide
    float rib = fract(q.x / .19), sheet = hash(vec2(floor(q.x / .76), floor(q.y / 6.) + seed)), soft = smoothstep(.5, .15, fw.x / .19);
    col *= .8 * (.88 + .24 * sheet) * (.8 + .4 * worn) * (.85 + .15 * grit) * (1. - .22 * soft * smoothstep(.3, .0, abs(rib - .5))) * (1. - .3 * (1. - cover(q.y / 6., .99, fw.y / 6.)));
    col = mix(col, vec3(dot(col, vec3(.4))) * vec3(1.05, .95, .85), .35 * pond); bump = normalize(vec3(sin(rib * 6.2832) * .3 * soft, 0., 1.)); return;
  }
  float row = floor(q.x / 1.8), lap = 1. - cover(q.x / 1.8, .983, fw.x / 1.8), join = 1. - cover(q.y / 9. + hash(vec2(row, seed)), .994, fw.y / 9.);
  vec2 cell = floor(q / vec2(5., 4.)), at = fract(q / vec2(5., 4.)) - .5, big = .12 + .22 * vec2(hash(cell + seed), hash(cell + seed + 4.)); vec2 e = smoothstep(fw / 4. + .004, vec2(0.), abs(at) - big);
  float patched = step(.8, hash(cell + seed * 3.)) * e.x * e.y;
  col = mix(vec3(dot(col, vec3(.33))), col, .7) * (.36 + .28 * grit + .2 * worn) * (.93 + .14 * hash(vec2(row, seed + 2.))) * (1. - .32 * lap) * (1. - .3 * join);
  rough = mix(.88, .64, pond) - .1 * clamp(grit - .8, 0., .8); col *= 1. - .16 * patched; col *= mix(1., .8, pond) * (1. + .1 * smoothstep(.0, .12, pond) * smoothstep(.3, .12, pond)); // dark where water stood, with a pale tide mark
  bump = mix(vec3(0., 0., 1.), texelNormal(q / 2.4, 0., .8), near);
}

${TOWER}
void facade(inout vec3 col, vec3 n, vec3 view, float vis) {
  float style = floor(vKind.x + .01), seed = vKind.y, dist = length(vRay);
  vec2 p = vWall, fw = fwidth(vWall);
  if (style > 9.5) { if (p.y < 4.5 && fract(vKind.x + .01) < .1) style = 0.; else { tower(col, n, view, vis); return; } }
  if (style > 8.5 && n.y > .9) { roof(col, seed, dist); return; }
  if (style > 8.5) { col *= .55 + .7 * texel(p / 4., 3.).g; return; }
  if (style > 6.5) { // plain walls: 7 sandstone blocks, 8 brick
    if (style > 7.5) { col = bricks(p, fw, col) * (.6 + .5 * texel(p / 4.8, 3.).g / .27) * (.78 + .22 * noise(vec2(p.x * 2.2, p.y * .12)) + .18 * noise(p * vec2(.15, .08))); return; }
    vec3 t = texel(p / vec2(3.4), 2.); col *= mix(vec3(dot(t, vec3(.33)) / .36), t / vec3(.46, .36, .22), .3) * (.74 + .26 * noise(vec2(p.x * 2.2, p.y * .12)) + .22 * noise(p * vec2(.15, .08))); return;
  }
  bool ware = style > 5.5; if (ware) style = 3.; // brick warehouse: windows stacked in tall bays, arched at every third floor
  bool band = style > 4.5, arched = !band && style > 3.5; if (arched) style = 2.; if (band) style = 1.;
  bool curtain = style < .5, shop = p.y < 4.5 && fract(vKind.x + .01) < .1; // walls marked .25 have no shopfront
  vec2 cell = curtain ? vec2(1.5, 3.7) : style < 1.5 ? vec2(2.4 + floor(seed * 3.) * .8, 3.7) : style < 2.5 ? vec2(3.1, 4.1) : vec2(2.8, 3.5);
  vec2 frac = curtain ? vec2(.955, .74) : style < 1.5 ? vec2(.8, .58) : style < 2.5 ? vec2(.42, .62) : vec2(.44, .52);
  if (arched) { cell = vec2(4.2, 6.2); frac = vec2(.6, .8); }
  if (ware) { cell = vec2(3.7, 3.9); frac = vec2(.66, .7); }
  if (band) { cell = vec2(2.6, 3.95); frac = vec2(.97, .46); } // long strips of steel windows
  float recess = curtain ? .07 : style < 1.5 ? .38 : .3;
  vec2 lift = vec2(0.);
  if (shop) { cell = vec2(4.6, 4.5); frac = vec2(.93, .72); recess = .3; lift.y = .42; }
  vec2 q = (p - lift) / cell, w = fw / cell, id = floor(q);
  float far = smoothstep(.35, .9, max(w.x, w.y)), r = hash(id + seed * 91.);

  // wall surface
  bool brick = style > 2.5; float layer = style > 1.5 && !brick ? 2. : 3.; vec2 uv = p / (layer == 2. ? 3.4 : 4.8);
  if (shop && !curtain && style < 1.5) { layer = 1.; uv = p / 3.; }
  vec3 t = texel(uv, layer);
  float grey = dot(t, vec3(.33)) / (layer == 2. ? .36 : layer == 3. ? .27 : .09);
  vec3 wall = layer == 1. ? t * 1.15 : col * mix(vec3(grey), t / (layer == 2. ? vec3(.46, .36, .22) : vec3(.29, .27, .2)), .3);
  if (brick) wall = bricks(p, fw, col) * mix(1., grey, .5);
  if (ware && !shop) { // sunken panels under the windows, and a stone course over each row of arches
    float bay = cover(q.x, frac.x, w.x), row = mod(id.y, 3.); wall *= 1. - .3 * bay * step(.5, row); wall = mix(wall, vec3(.5, .42, .29) * (grey * .5 + .5), step(1.5, row) * smoothstep(.86, .88, fract(q.y)));
  }
  float streak = noise(vec2(p.x * 2.2 + seed * 30., p.y * .12)), stain = noise(p * vec2(.15, .08) + seed * 9.);
  wall *= .68 + .3 * streak + .28 * stain;
  if (curtain) wall = mix(vec3(.05, .055, .06), col * .4, .3);
  bump = curtain ? vec3(0., 0., 1.) : texelNormal(uv, layer, 1.1); rough = curtain ? .35 : layer == 1. ? .42 : clamp(1.08 - .3 * grey, .55, .95); // polished stone, or matt where the photo is dark and pitted
  vec2 at = fract(q) * cell, open = frac * cell;
  vec3 T = vec3(-n.z, 0., n.x), sun = vec3(dot(uSun, T), uSun.y, dot(uSun, n)); // the sun as this wall sees it
  float sunny = smoothstep(.02, .2, sun.z) * (1. - uNight) * vis, crisp = 1. - far, soft = max(fw.y, .012); vec2 sunSlide = sun.xy / max(sun.z, .15);
  bool office = style > .5 && style < 1.5 && !shop;
  if (office && !band) { // precast concrete: a panel to each bay, ribbed or plain between the floors, with open joints
    vec2 j = (p + vec2((1. - frac.x) * .5 * cell.x, .5 * (cell.y - open.y))) / cell, jw = fw / cell; float joint = cover(j.x, 1. - .022 / cell.x, jw.x) * cover(j.y, 1. - .022 / cell.y, jw.y);
    wall *= mix(.42, 1., joint) * mix(1., .9 + .2 * hash(floor(j) + seed * 31.), crisp);
    if (fract(seed * 23.7) > .6) { float between = step(open.y, at.y) * cover(q.x, frac.x, w.x); wall *= 1. - .34 * between * (1. - cover(p.x / .16, .62, fw.x / .16)); }
  }
  if (!curtain && !shop && !arched) { // a sill under every window, its shadow, and years of rain running off its ends
    float d = cell.y - at.y, a = at.x > open.x + .5 * (cell.x - open.x) ? at.x - cell.x : at.x, end = min(abs(a), abs(a - open.x));
    float wide = smoothstep(-.08 - soft, -.08 + soft, a) * (1. - smoothstep(open.x + .08 - soft, open.x + .08 + soft, a)), sill = (1. - smoothstep(.09, .09 + soft, d)) * wide;
    if (band) wide = sill = 0.;
    float drop = .1 + clamp(mix(.12, sunSlide.y * .14, sunny), .06, .5);
    wall *= 1. - (.2 + .28 * sunny) * crisp * wide * smoothstep(.09, .09 + soft, d) * (1. - smoothstep(drop, drop + .03 + soft, d));
    wall *= 1. - .3 * smoothstep(.45, 1., noise(vec2(p.x * 9., p.y * .7 + seed * 40.)) * .55 + exp(-end * 7.) * .6) * exp(-d * .9) * step(.09, d) * step(-.3, a) * step(a, open.x + .3);
    wall = mix(wall, brick ? vec3(.5, .45, .37) * (.6 + .4 * grey) : wall * 1.22, sill);
    if (brick && !ware) { // bricks on end over the window
      float up = at.y - open.y, inX = step(-.12, a) * step(a, open.x + .12) * step(0., up) * (1. - step(.24, up)); wall = mix(wall, col * (.72 + .3 * hash(vec2(floor(p.x / .086), id.y))) * mix(.6, 1., cover(p.x / .086, .86, fw.x / .086)), inX * crisp);
    }
    if (!brick && style > 1.5) { float o = max(max(-a, a - open.x), at.y - open.y); wall *= 1. + crisp * step(0., at.y - .01) * step(at.y, open.y + .24) * (.13 * step(o, .2) - .3 * smoothstep(.19, .2, o) * (1. - smoothstep(.21, .24, o))); } // a dressed stone surround
  }
  if (style > 1.5 && !shop && !ware) { // moulded band at each floor
    float b = fract((p.y - .2) / cell.y); float band = smoothstep(.93, .94, b) * (1. - w.y * 2.);
    wall *= 1. + .16 * band - .34 * smoothstep(.9, .93, b) * (1. - step(.93, b));
  }

  // follow the view ray into the window opening, so frames have real thickness
  vec3 v = vec3(dot(view, T), view.y, max(-dot(view, n), .02));
  float inside = cover(q.x, frac.x, w.x) * cover(q.y, frac.y, w.y) * (shop ? step(0., p.y) : 1.); // solid plinth below a shop floor
  vec2 g = at + v.xy / v.z * recess;
  vec2 over = max(-g, g - open);
  if ((arched || ware && mod(id.y, 3.) > 1.5) && !shop) { // semicircular heads with a raised stone ring
    float R = open.x * .5; vec2 c = vec2(R, open.y - R), a = at - c, b = g - c;
    float ring = length(a) - R, soft = max(fw.x, .02);
    if (a.y > 0.) inside *= 1. - smoothstep(-soft, soft, ring);
    if (b.y > 0. && length(b) > R) over = vec2(length(b) - R, 0.);
    wall *= 1. + .2 * (smoothstep(.02, .06, ring) - smoothstep(.34, .4, ring)) * step(0., a.y);
  }
  float reveal = step(0., max(over.x, over.y)) * (1. - far);
  float cheek = over.y > over.x ? (g.y < 0. ? mix(.95, clamp(sunSlide.y, .7, 1.5), sunny) : .3) : mix(.55, g.x * sunSlide.x < 0. ? clamp(abs(sunSlide.x), .5, 1.4) : .36, sunny); // the side facing the sun is bright, the other dark
  vec3 side = wall * cheek;

  // glazing bars
  float plan = fract(seed * 11.3);
  vec2 pane = curtain ? vec2(9.) : shop ? vec2(1.5, 9.) : ware ? open / vec2(4., 5.) : office ? vec2(open.x / (plan < .4 ? 2. : 3.), open.y * (plan < .4 ? .72 : plan < .7 ? .3 : 9.)) : vec2(open.x * .5, open.y * .5);
  vec2 bar = abs(fract(g / pane + .5) - .5) * pane, edge = min(g, open - g); if (office) bar.y = abs(g.y - pane.y);
  float frame = max(step(min(bar.x, bar.y), .025) * step(.03, min(edge.x, edge.y)), step(min(edge.x, edge.y), .055)) * (1. - far) * (1. - reveal);

  // glass
  vec2 warp = (vec2(hash(id + 3.), hash(id + 8.)) - .5) * (curtain ? .022 : .012) + (noise(g * .7 + r * 20.) - .5) * .006;
  vec3 gn = normalize(n + T * warp.x + vec3(0., warp.y, 0.)), rf = reflect(view, gn);
  float fres = .08 + .92 * pow(1. - abs(dot(view, n)), 4.5), silver = shop ? .3 : curtain ? .36 : .14;
  float turn = seed + (vRay.x + cameraPosition.x + vRay.z + cameraPosition.z) * .0012;
  vec3 seen = mirror(rf, turn, 1.);
  float street = shop ? .85 : mix(.45, 1., smoothstep(0., 70., p.y + rf.y * 90.)); // low windows mostly face other buildings
  seen *= street;
  float span = curtain ? 3. : 1., b;
  vec2 rp = vec2(fract(q.x / span) * cell.x * span + v.x / v.z * recess, g.y + .5);
  float rs = hash(vec2(floor(q.x / (shop ? 2. : span)), id.y) + seed * 17.);
  float wide = shop ? cell.x * 2. : cell.x * span; if (shop) { rp = vec2(fract(q.x * .5) * wide + v.x / v.z * recess, g.y + .4); soften = log2(max(fw.x / max(v.z, .2) * 55., 1.)); }
  vec3 inside3 = room(rp, v, vec3(wide, shop ? 3.7 : cell.y - .3, shop ? 6.5 : 5.5), rs, shop, b);
  float lights = step(1. - (shop ? .93 : mix(.4, .5, uNight)), rs);
  float level = shop ? mix(.5, 1., uNight) : mix(.16, .6, uNight);
  vec3 warm = mix(vec3(1., .78, .52), vec3(.86, .94, 1.), step(shop ? .75 : .45, fract(rs * 7.)));
  vec3 roomLight = inside3 * (lights * level * warm + vis * .12 * (1. - uNight));
  if (!shop && far < 1.) { // blinds, let down by whoever sits there, and things left on the window sill
    vec2 own = vec2(curtain ? floor(q.x) : id.x * 4. + clamp(floor(g.x / pane.x), 0., 3.), id.y); float h = hash(own + seed * 53.), down = h < (curtain ? .62 : .42) ? 0. : h > .9 ? 1. : fract(h * 9.7) * .7 + .08;
    float blind = smoothstep(-soft, soft, g.y - open.y * (1. - down)) * step(.001, down), slats = 1.; bool venetian = fract(seed * 5.7) < .55;
    if (venetian) { slats = .7 + .42 * cover(g.y / .05, .62, fw.y / .05); blind *= h > .7 ? .96 : .74; }
    vec2 s = g + sunSlide * recess; float lit = sunny * step(0., s.x) * step(s.x, open.x) * step(s.y, open.y);
    float stuff = step(.74, fract(h * 37.)) * step(g.y, .05 + .2 * hash(vec2(floor(g.x / .28), own.x + own.y * 7.))) * step(.3, fract(g.x / .28 + h)) * (curtain ? 0. : 1.);
    roomLight = mix(roomLight, vec3(.1, .1, .09) * (vis * .5 * (1. - uNight) + lights * level * .5), stuff * crisp);
    roomLight = mix(roomLight, (venetian ? vec3(.62, .6, .55) : vec3(.5, .5, .47)) * slats * ((vis * .3 + lit * .55) * (1. - uNight) + lights * level * .45), blind * crisp);
  }
  vec3 body = curtain ? mix(vec3(1.), col * 2., .6) : vec3(.9);
  vec3 glass = roomLight * body * (1. - fres) + seen * mix(silver, 1., fres);
  vec3 flatGlass = seen * mix(silver, 1., fres) + mix(vec3(.5, .42, .32), vec3(.45, .5, .55), .5) * mix(.03, .22, uNight) * body;
  glass = mix(glass, flatGlass, far);
  glass += uSunColor * pow(max(dot(rf, uSun), 0.), 700.) * 30. * step(p.y, 1e4) * (1. - uNight) * step(12., p.y);

  float isGlass = inside * (1. - reveal) * (1. - frame);
  if (curtain && !shop) { // coloured glass panels hide each floor slab
    vec3 panel = seen * mix(.24, .9, fres) + col * .1 * vis;
    float slab = (1. - cover(q.y, frac.y, w.y)) * cover(q.x, frac.x, w.x);
    glow += panel * slab; wall = mix(wall, vec3(0.), slab * .9);
  }
  glow += glass * isGlass;
  col = mix(wall, side, inside * reveal);
  float paint = fract(seed * 17.9); vec3 metal = office ? (paint < .4 ? vec3(.07, .06, .05) : paint < .75 ? vec3(.3, .3, .3) : vec3(.12, .13, .14)) : ware ? vec3(.05, .06, .06) : paint < .6 ? vec3(.5, .48, .43) : vec3(.05, .08, .07); // bronze or aluminium in offices, painted wood or steel elsewhere
  col = mix(col, curtain || shop ? vec3(.045, .047, .05) : metal, inside * frame);
  col *= 1. - isGlass;
  bump = mix(bump, vec3(0., 0., 1.), inside); rough = mix(rough, .4, inside * frame);
  col *= mix(.72, 1., smoothstep(0., 1.6, p.y));
}`;
