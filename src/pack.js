// Keeps pictures packed on a phone's graphics chip, in a quarter of the space (see astc.js). The phone packs them itself while it loads, so there is nothing more to download.
// Where packing isn't possible or comes out wrong, pictures stay as they are. ?unpacked turns it off.
import * as THREE from 'three';
import { env } from './sky.js';
import { pack } from './astc.js';

let worker = null, ids = 0; const jobs = new Map();

/** Start packing, if this device can show packed pictures. */
export async function startPacking(renderer, phone) {
  if (!phone || new URLSearchParams(location.search).has('unpacked') || !renderer.extensions.has('WEBGL_compressed_texture_astc') || !shows(renderer)) return false;
  try {
    const w = new Worker(stamped('./src/astc.js'), { type: 'module' }), tried = new Promise((done) => { w.onmessage = () => done(true); w.onerror = () => done(false); setTimeout(done, 8000, false); });
    w.postMessage({ id: 0, data: new Uint8Array(64), width: 4, height: 4 }); if (!(await tried)) { w.terminate(); return false; }
    w.onmessage = ({ data: { id, ...r } }) => { jobs.get(id)(r); jobs.delete(id); }; worker = w; return true;
  } catch (e) { console.warn(e); return false; }
}

/** Draw two small packed pictures and see if the right colours come out. */
function shows(renderer) {
  const flat = (r, g, b, a, k) => pack({ data: Uint8Array.from({ length: 64 * k }, (_, i) => [r, g, b, a][i % k]), width: 8, height: 8, k });
  const colour = asPacked(new THREE.Texture({ width: 8, height: 8 }), flat(200, 100, 30, 255, 4)), relief = asPacked(new THREE.DataArrayTexture(null, 8, 8, 1), flat(60, 190, 0, 0, 2)); colour.colorSpace = THREE.SRGBColorSpace;
  const target = new THREE.WebGLRenderTarget(1, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { a: { value: colour }, b: { value: relief } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'precision highp sampler2DArray; uniform sampler2D a; uniform sampler2DArray b; void main() { gl_FragColor = vec4(texture(a, vec2(.5)).rg, texture(b, vec3(.5, .5, 0.)).xw); }' })), got = new Uint8Array(4); quad.frustumCulled = false;
  renderer.setRenderTarget(target); renderer.render(quad, new THREE.Camera()); renderer.readRenderTargetPixels(target, 0, 0, 1, 1, got); renderer.setRenderTarget(null);
  for (const x of [target, quad.geometry, quad.material, colour, relief]) x.dispose(); return [147, 32, 60, 190].every((v, i) => Math.abs(v - got[i]) < 4);
}

/** Turn a texture into its packed self, before it first goes to the graphics chip. */
function asPacked(t, sizes) {
  const { width, height, depth } = t.image; t.isCompressedTexture = true; if (t.isDataArrayTexture) { t.isDataArrayTexture = false; t.isCompressedArrayTexture = true; }
  Object.assign(t, { mipmaps: sizes, image: { width, height, depth }, format: THREE.RGBA_ASTC_4x4_Format, generateMipmaps: false, flipY: false, needsUpdate: true }); if (sizes.length > 1) t.minFilter = THREE.LinearMipmapLinearFilter;
  t.onUpdate = () => { t.mipmaps = []; t.onUpdate = null; }; return t; // once it is on the chip, the copy in main memory can go
}

/** Pack a texture's picture. Relief stacks keep their two channels apart, so shaders read them through texelNormal(). */
export async function squeeze(t) {
  if (!worker || t.isCompressedTexture || !t.generateMipmaps || t.type !== THREE.UnsignedByteType) return t;
  const im = t.image, { width, height } = im, relief = t.format === THREE.RGFormat; if (!relief && !t.isDataArrayTexture && t.colorSpace !== THREE.SRGBColorSpace) return t; // cloth relief is small, and its three channels don't pack well
  let data = t.isDataArrayTexture ? im.data : null;
  if (!data) { let c = im; if (!(im instanceof HTMLCanvasElement)) { c = document.createElement('canvas'); c.width = width; c.height = height; } const g = c.getContext('2d', { willReadFrequently: true }); if (c !== im) g.drawImage(im, 0, 0); data = new Uint8Array(g.getImageData(0, 0, width, height).data.buffer); if (c !== im) c.width = c.height = 0; }
  const id = ++ids, r = await new Promise((done) => { jobs.set(id, done); worker.postMessage({ id, data, width, height, depth: im.depth ?? 1, k: relief ? 2 : 4, colour: t.colorSpace === THREE.SRGBColorSpace, flip: t.flipY && !t.isDataArrayTexture }, [data.buffer]); });
  if (!r.list) { if (t.isDataArrayTexture) im.data = r.data; return t; }
  if (relief) env.uPair.value = 1; asPacked(t, r.list); if (im instanceof HTMLCanvasElement) im.width = im.height = 0; else im.close?.(); return t; // canvases have a memory limit of their own on iPhones
}
