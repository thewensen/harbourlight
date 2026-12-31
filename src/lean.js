// Keeps the city small in memory, and gets it onto the graphics chip in small steps. A phone that runs short drops textures to black, then closes the page.
import * as THREE from 'three';
import { squeeze } from './pack.js';

const KEEP = new URLSearchParams(location.search).has('keep'), pause = () => new Promise((r) => setTimeout(r)); // ?keep: leave the main memory copies, for tests/audit.js
const gone = function () { this.array = null; };

/** One vector of three small numbers per corner, padded to a multiple of four bytes, which graphics chips want. */
function packed(list, half) { const b = new THREE.InterleavedBuffer(list, 4); if (half) b.isFloat16BufferAttribute = true; return new THREE.InterleavedBufferAttribute(b, 3, 0, !half); }

/** The same mesh in about half the space: corners that match are shared, and directions and colours take fewer bits. */
export function slim(g) {
  const { position: p, normal: n, color: c, ...rest } = g.attributes; if (!p?.array || p.isInterleavedBufferAttribute || !(p.array instanceof Float32Array)) return g;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const count = p.count, all = [p, n, c, ...Object.values(rest)].filter(Boolean); if (all.some((a) => a.isInterleavedBufferAttribute || a.count !== count)) return g;
  // number the different corners
  const bits = all.map((a) => [new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.byteLength >> 2), a.array.byteLength / 4 / count]); if (bits.some(([, k]) => k % 1)) return g;
  let size = 1; while (size < count * 1.5) size *= 2; const table = new Int32Array(size).fill(-1), first = new Uint32Array(count), number = new Uint32Array(count); let total = 0;
  for (let v = 0; v < count; v++) {
    let h = 0; for (const [b, k] of bits) for (let i = 0; i < k; i++) h = Math.imul(h ^ b[v * k + i], 0x9e3779b1) ^ (h >>> 15); h = (h ^ (h >>> 13)) & (size - 1);
    find: for (;; h = (h + 1) & (size - 1)) { const e = table[h]; if (e < 0) { table[h] = total; first[total] = v; number[v] = total++; break; } const w = first[e]; for (const [b, k] of bits) for (let i = 0; i < k; i++) if (b[v * k + i] !== b[w * k + i]) continue find; number[v] = e; break; }
  }
  const old = g.index, corners = old ? old.count : count, index = new (total < 65536 ? Uint16Array : Uint32Array)(corners); for (let i = 0; i < corners; i++) index[i] = number[old ? old.getX(i) : i];
  const out = new THREE.BufferGeometry(), take = (a) => { const k = a.itemSize, r = new a.array.constructor(total * k); for (let v = 0; v < total; v++) for (let i = 0; i < k; i++) r[v * k + i] = a.array[first[v] * k + i]; return new THREE.BufferAttribute(r, k, a.normalized); };
  out.setIndex(new THREE.BufferAttribute(index, 1)); out.setAttribute('position', take(p));
  if (n) { const r = new Int8Array(total * 4); for (let v = 0; v < total; v++) for (let i = 0; i < 3; i++) r[v * 4 + i] = Math.round(Math.max(-1, Math.min(1, n.array[first[v] * 3 + i])) * 127); out.setAttribute('normal', packed(r, false)); }
  if (c) { if (c.itemSize === 3) { const r = new Uint16Array(total * 4); for (let v = 0; v < total; v++) for (let i = 0; i < 3; i++) r[v * 4 + i] = THREE.DataUtils.toHalfFloat(c.array[first[v] * 3 + i]); out.setAttribute('color', packed(r, true)); } else out.setAttribute('color', take(c)); }
  for (const k in rest) out.setAttribute(k, take(rest[k]));
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox; for (const q of g.groups) out.addGroup(q.start, q.count, q.materialIndex); if (g.drawRange.count !== Infinity) out.setDrawRange(g.drawRange.start, g.drawRange.count);
  g.dispose(); return out;
}

/** Slim every mesh in the scene, a few at a time so that the old copies can be thrown away. */
export async function slimAll(scene) {
  const done = new Map(); let k = 0;
  for (const o of meshes(scene)) { if (o.isSkinnedMesh || o.isInstancedMesh || !o.isMesh || o.geometry.morphAttributes.position) continue; const g = o.geometry; if (!done.has(g)) { done.set(g, slim(g)); if (++k % 60 === 0) await pause(); } o.geometry = done.get(g); }
}

const meshes = (scene) => { const list = []; scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) list.push(o); }); return list; };

/** Every texture the scene and the shared shader values use. */
function textures(scene, shared) {
  const set = new Set(), add = (v) => { if (v?.isTexture && !v.isRenderTargetTexture && v.image) set.add(v); };
  for (const o of meshes(scene)) for (const m of [o.material].flat()) { Object.values(m).forEach(add); for (const u of Object.values(m.uniforms ?? {})) add(u.value); }
  for (const u of Object.values(shared)) add(u.value); return [...set];
}

/** Half the width and height of a big picture. */
export function halve(t) {
  const im = t.image, c = document.createElement('canvas'); c.width = im.width >> 1; c.height = im.height >> 1; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); drop(im); t.image = c; t.needsUpdate = true;
}
function drop(im) { if (im instanceof HTMLCanvasElement) im.width = im.height = 0; else im.close?.(); } // canvases have a memory limit of their own on iPhones

/** Upload all textures, then all meshes, waiting for the chip in between. One huge first frame can be thrown out by the chip, along with the textures' smaller copies made in it. */
export async function upload(renderer, scene, camera, shared, phone, told = () => {}) {
  const gl = renderer.getContext(), list = textures(scene, shared), all = meshes(scene), seen = all.map((o) => [o, o.visible, o.frustumCulled]); let sent = 0;
  for (const t of list) { if (phone && !t.isDataTexture && !t.isDataArrayTexture && ((t.image.width > 1024 && !t.userData.whole) || t.userData.small)) for (let i = 0; i < (t.userData.small || 1); i++) halve(t); await (t.userData.packing ?? squeeze(t)); renderer.initTexture(t); told((0.4 * ++sent) / list.length); await settle(gl); }
  if (!KEEP) for (const o of all) { if (o.isInstancedMesh || o.isSkinnedMesh) continue; const g = o.geometry; if (g.attributes.position?.usage === THREE.DynamicDrawUsage) continue; if (!g.boundingSphere) g.computeBoundingSphere(); for (const a of [g.index, ...Object.values(g.attributes)]) if (a) (a.data ?? a).onUpload(gone); }
  for (const [o] of seen) { o.visible = false; o.frustumCulled = false; }
  renderer.setViewport(0, 0, 8, 8); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); let batch = [], tris = 0; // an empty picture first, as nothing draws without a shadow map
  const flush = async () => { for (const o of batch) o.visible = true; renderer.render(scene, camera); for (const o of batch) o.visible = false; batch = []; tris = 0; await settle(gl); };
  for (const o of all) { batch.push(o); const g = o.geometry; tris += ((g.index ?? g.attributes.position)?.count ?? 0) / 3 * (o.isInstancedMesh ? o.count : 1); if (tris > 200000 || batch.length > 80) { told(0.4 + (0.6 * all.indexOf(o)) / all.length); await flush(); } } await flush();
  renderer.setViewport(0, 0, innerWidth, innerHeight); for (const [o, v, c] of seen) { o.visible = v; o.frustumCulled = c; }
  const mend = () => heal(renderer, list); mend(); await settle(gl);
  if (!KEEP) for (const t of list) if (t.isDataArrayTexture) t.image = { width: t.image.width, height: t.image.height, depth: t.image.depth, data: null }; else if (!t.isDataTexture && !(t.image instanceof HTMLImageElement)) { const { width, height } = t.image; drop(t.image); t.source.data = { width, height }; }
  return mend;
}

/** Wait until the graphics chip has done everything asked of it. */
async function settle(gl) {
  const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!f) return pause();
  for (let i = 0; i < 400; i++) { await pause(); const s = gl.clientWaitSync(f, 0, 0); if (s !== gl.TIMEOUT_EXPIRED) break; } gl.deleteSync(f);
}

/** Look at a smaller copy of each texture, and make the copies again if it came out empty. Returns how many needed it. */
export function heal(renderer, list) {
  const gl = renderer.getContext(), fb = gl.createFramebuffer(), px = new Uint8Array(16 * 16 * 4); let mended = 0; renderer.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const empty = (h, t, level, layer) => {
    const w = Math.max(1, t.image.width >> level), tall = Math.max(1, t.image.height >> level), a = Math.min(16, w), b = Math.min(16, tall);
    if (t.isDataArrayTexture) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, h, level, layer); else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, h, level);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false; px.fill(0); gl.readPixels((w - a) >> 1, (tall - b) >> 1, a, b, gl.RGBA, gl.UNSIGNED_BYTE, px); return px.every((v, i) => v === 0 || (t.format === THREE.RGFormat && i % 4 > 1));
  };
  for (const t of list) {
    if (!t.generateMipmaps || t.minFilter === THREE.LinearFilter || t.type !== THREE.UnsignedByteType) continue; const h = renderer.properties.get(t).__webglTexture; if (!h) continue;
    const deep = Math.floor(Math.log2(Math.max(t.image.width, t.image.height))) - 4; if (deep < 1) continue; let bad = false; for (let k = 0; k < (t.isDataArrayTexture ? t.image.depth : 1); k++) bad ||= empty(h, t, deep, k); // 16 pixels across: the whole picture
    if (bad) { const kind = t.isDataArrayTexture ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D; renderer.state.bindTexture(kind, h); gl.generateMipmap(kind); renderer.state.unbindTexture(); mended++; }
  }
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); if (mended) console.warn(`${mended} textures had lost their smaller copies`); return mended;
}
