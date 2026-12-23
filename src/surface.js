// Photo textures, baked sky light and the shader code shared by walls and ground.
import * as THREE from 'three';
import { env } from './sky.js';
import { setGround } from './ground.js';
import { TOWER } from './towers.js';

const LAYERS = ['asphalt', 'granite', 'sandstone', 'concrete'];
const load = (file) => new THREE.TextureLoader().loadAsync('./assets/tex/' + file);

async function stack(files, colorSpace) {
  const size = 1024, data = new Uint8Array(size * size * 4 * files.length), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const images = await Promise.all(files.map(load));
  images.forEach((t, i) => { g.drawImage(t.image, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4); });
  const tex = new THREE.DataArrayTexture(data, size, size, files.length);
  Object.assign(tex, { colorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return tex;
}

export async function loadSurfaces(bounds) {
  const [color, normal, sky, reflect] = await Promise.all([
    stack(LAYERS.map((n) => n + '.jpg'), THREE.SRGBColorSpace), stack(LAYERS.map((n) => n + '_n.jpg'), THREE.NoColorSpace), load('skyvis.png'), load('reflect.jpg'),
  ]);
  sky.flipY = false; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  reflect.colorSpace = THREE.SRGBColorSpace; reflect.wrapS = THREE.RepeatWrapping;
  const [x0, z0, x1, z1] = bounds.map((v) => v / 10);
  env.uColorMaps.value = color; env.uNormalMaps.value = normal; env.uSkyVis.value = sky; env.uReflect.value = reflect;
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
uniform highp sampler2DArray uColorMaps, uNormalMaps;
vec3 bump = vec3(0., 0., 1.); // tangent-space normal for this pixel
float cover(float x, float a, float w) { // antialiased 'inside the first a of each cell'
  float f = fract(x); w = max(w, 1e-4);
  return mix(clamp(min(f, a - f) / w + .5, 0., 1.), a, smoothstep(.3, .8, w));
}
vec3 texel(vec2 uv, float layer) { return texture(uColorMaps, vec3(uv, layer)).rgb; }
vec3 texelNormal(vec2 uv, float layer, float strength) { vec3 n = texture(uNormalMaps, vec3(uv, layer)).xyz * 2. - 1.; return normalize(vec3(n.xy * strength, n.z)); }
`;

export const FACADE = /* glsl */ `
vec3 glow = vec3(0.);

/** A lit or dim room seen through a window. p: position on the glass, r: view ray (z into the room), both in metres. */
vec3 room(vec2 p, vec3 r, vec3 size, float seed, bool shop, out float bright) {
  vec3 inv = 1. / (abs(r) + 1e-4) , o = vec3(p, 0.);
  vec3 to = (mix(vec3(0.), size, step(0., r)) - o) * sign(r) * inv;
  float t = min(min(to.x, to.y), to.z);
  vec3 h = o + r * t;
  float depth = h.z / size.z;
  vec3 paint = mix(vec3(.62, .58, .52), vec3(.45, .5, .56), hash(vec2(seed, 3.)));
  vec3 c;
  if (t == to.y) {
    if (r.y > 0.) { float tube = cover(h.x / 1.8, .22, .04) * cover(h.z / 2.4, .6, .04); c = vec3(.5) + tube * 5.; }
    else c = vec3(.16, .13, .11);
  } else {
    vec2 w = t == to.z ? h.xy : h.zy;
    c = paint;
    float trade = fract(seed * 13.7);
    if (shop && trade > .72) { // an office lobby: pale stone, a dark desk and a lift bank
      vec2 g = w / vec2(1.2, .8); float joint = cover(g.x, .985, .02) * cover(g.y, .98, .02), lift = step(.35, fract(w.x / 2.6)) * step(fract(w.x / 2.6), .8) * step(w.y, 2.3);
      c = mix(vec3(.74, .75, .76), vec3(.42, .44, .47), step(.86, trade)) * (.7 + .3 * joint); c = mix(c, vec3(.5, .52, .54) * (.8 + .2 * step(.02, abs(fract(w.x / 2.6) - .575))), lift * step(h.z, size.z + .01) * step(size.z - .02, h.z));
    } else if (shop && trade > .44) { // a cafe: timber below, warm wall and shelves of cups above
      float board = .75 + .25 * cover(w.x / .14, .93, .1); c = w.y < 1.1 ? vec3(.3, .18, .1) * board : vec3(.62, .5, .38); vec2 g = vec2(w.x / .13, (w.y - 1.5) / .34); float cups = step(1.5, w.y) * step(w.y, 2.5) * cover(g.x, .6, .1) * cover(g.y, .45, .05) * step(.3, hash(floor(g) + seed)); c = mix(c, vec3(.85, .82, .76), cups); c = mix(c, vec3(.12, .09, .07), step(.93, fract(g.y)) * step(1.4, w.y) * step(w.y, 2.55));
    } else if (shop && trade > .24) { // a clothes shop: plain walls and hanging rails
      float rail = step(w.y, 1.75) * step(.45, w.y) * step(.12, fract(w.x / 2.4)); vec3 hue = .5 + .5 * cos(6.283 * (floor(w.x / 2.4) * .37 + seed + vec3(0., .1, .2))); c = mix(vec3(.66, .64, .6), mix(vec3(.2), hue, .35) * (.35 + .65 * hash(vec2(floor(w.x / .07), seed))), rail);
    } else if (shop) { // shelves of stock
      vec2 g = w / vec2(.24, .42), id = floor(g); g.x += hash(vec2(id.y, seed * 9.)); id = floor(g); float item = step(.14, hash(id + 4.)) * cover(g.x, .55 + .4 * hash(id + 2.), .05) * cover(g.y, .55 + .35 * hash(id + 9.), .05);
      float board = 1. - cover(g.y - .02, .95, .04); vec3 hue = .5 + .5 * cos(6.283 * (hash(id + seed * 31.) * .35 + seed + vec3(0., .12, .24)));
      c = mix(paint * .5, mix(vec3(.42), hue, .4) * (.3 + .7 * hash(id + 6.)), item * step(w.y, 2.2)); c = mix(c, vec3(.3, .22, .15), board * step(w.y, 2.25));
    } else {
      float item = step(w.y, .75 + .7 * hash(floor(vec2(w.x * .8, seed * 40.)))) * .6; // desks and cabinets
      c = mix(c, vec3(.12, .11, .1), item);
    }
  }
  bright = 1. - .55 * depth;
  return c * bright;
}

vec3 mirror(vec3 d, float turn, float blur) {
  vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + turn, .5 + asin(clamp(d.y, -1., 1.)) / 3.14159);
  vec3 photo = textureLod(uReflect, uv, blur).rgb;
  float sky = smoothstep(.5, .8, min(photo.r, photo.b)) * smoothstep(0., .12, d.y); // the photo's pale sky becomes ours
  vec3 tint = mix(uHorizon, vec3(1.), .35) * mix(1.05, .06, uNight);
  return mix(photo * tint, skyColor(normalize(vec3(d.x, abs(d.y) + .03, d.z))), sky);
}

${TOWER}
void facade(inout vec3 col, vec3 n, vec3 view, float vis) {
  float style = floor(vKind.x + .01), seed = vKind.y, dist = length(vRay);
  vec2 p = vWall, fw = fwidth(vWall);
  if (style > 9.5) { if (p.y < 4.5 && fract(vKind.x + .01) < .1) style = 0.; else { tower(col, n, view, vis); return; } }
  if (style > 8.5) { col *= .55 + .7 * texel(p / 4., 3.).g; return; }
  if (style > 6.5) { // plain walls: 7 sandstone blocks, 8 brick
    vec3 t = texel(p / (style > 7.5 ? vec2(1.5, .9) : vec2(3.4)), 2.); col *= mix(vec3(dot(t, vec3(.33)) / .36), t / vec3(.46, .36, .22), .3) * (.74 + .26 * noise(vec2(p.x * 2.2, p.y * .12)) + .22 * noise(p * vec2(.15, .08))); return;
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
  float layer = style > 1.5 ? 2. : 3.; vec2 uv = p / (style > 2.5 ? vec2(1.5, .9) : style > 1.5 ? vec2(3.4) : vec2(4.8));
  if (shop && !curtain && style < 1.5) { layer = 1.; uv = p / 3.; }
  vec3 t = texel(uv, layer);
  float grey = dot(t, vec3(.33)) / (layer == 2. ? .36 : layer == 3. ? .27 : .09);
  vec3 wall = layer == 1. ? t * 1.15 : col * mix(vec3(grey), t / (layer == 2. ? vec3(.46, .36, .22) : vec3(.29, .27, .2)), .3);
  if (ware && !shop) { // sunken panels under the windows, and a stone course over each row of arches
    float bay = cover(q.x, frac.x, w.x), row = mod(id.y, 3.); wall *= 1. - .3 * bay * step(.5, row); wall = mix(wall, vec3(.5, .42, .29) * (grey * .5 + .5), step(1.5, row) * smoothstep(.86, .88, fract(q.y)));
  }
  float streak = noise(vec2(p.x * 2.2 + seed * 30., p.y * .12)), stain = noise(p * vec2(.15, .08) + seed * 9.);
  wall *= .68 + .3 * streak + .28 * stain;
  if (curtain) wall = mix(vec3(.05, .055, .06), col * .4, .3);
  bump = curtain ? vec3(0., 0., 1.) : texelNormal(uv, layer, 1.1);
  if (style > 1.5 && !shop && !ware) { // moulded band at each floor
    float b = fract((p.y - .2) / cell.y); float band = smoothstep(.93, .94, b) * (1. - w.y * 2.);
    wall *= 1. + .16 * band - .34 * smoothstep(.9, .93, b) * (1. - step(.93, b));
  }

  // follow the view ray into the window opening, so frames have real thickness
  vec3 T = vec3(-n.z, 0., n.x), v = vec3(dot(view, T), view.y, max(-dot(view, n), .02));
  vec2 at = fract(q) * cell, open = frac * cell;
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
  vec3 side = wall * (over.y > over.x ? (g.y < 0. ? .95 : .3) : .55);

  // glazing bars
  vec2 pane = curtain ? vec2(9.) : shop ? vec2(1.5, 9.) : vec2(open.x * .5, open.y * .62);
  vec2 bar = abs(fract(g / pane + .5) - .5) * pane, edge = min(g, open - g);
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
  vec3 inside3 = room(shop ? vec2(at.x + v.x / v.z * recess, g.y + .4) : rp, v, vec3(cell.x * span, shop ? 3.7 : cell.y - .3, shop ? 7. : 5.5), rs, shop, b);
  float lights = step(1. - (shop ? .93 : mix(.4, .5, uNight)), rs);
  float level = shop ? mix(.6, 1.25, uNight) : mix(.16, .6, uNight);
  vec3 warm = mix(vec3(1., .78, .52), vec3(.86, .94, 1.), step(shop ? .75 : .45, fract(rs * 7.)));
  vec3 roomLight = inside3 * (lights * level * warm + vis * .12 * (1. - uNight));
  float blind = shop || curtain ? 0. : step(open.y * (1. - .75 * fract(r * 5.)), g.y) * step(.5, r);
  roomLight = mix(roomLight, vec3(.6, .57, .5) * (vis * .4 * (1. - uNight) + lights * level * .5), blind);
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
  col = mix(col, curtain || shop ? vec3(.045, .047, .05) : vec3(.5, .48, .44) * .4, inside * frame);
  col *= 1. - isGlass;
  bump = mix(bump, vec3(0., 0., 1.), inside);
  col *= mix(.72, 1., smoothstep(0., 1.6, p.y));
}`;
