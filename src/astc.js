// Packs pictures into ASTC, a format graphics chips read as it is: every 4 by 4 pixels become 16 bytes, a quarter of the usual space.
// Runs in a worker, so the city can go up meanwhile. Each square gets two colours and, for every pixel, how far it lies between them.
const MODE = { rgb: 0x53, rgba: 0x42, pair: 0x442 }; // a weight for each pixel: 8 steps, 4 steps, and 4 steps for each of two channels

const out = new Uint32Array(4);
const put = (at, v, n) => { const w = at >> 5, s = at & 31; out[w] |= v << s; if (s + n > 32) out[w + 1] |= v >>> (32 - s); };
const FLIP = [0, 4, 2, 6, 1, 5, 3, 7], clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v)); // weights are written backwards from the end

const px = new Float32Array(64), mean = new Float32Array(4), axis = new Float32Array(4), lo = new Float32Array(4), hi = new Float32Array(4), cov = new Float32Array(16), w = new Uint8Array(16);

/** The two ends of the line through the pixels' colours that fits them best. n: channels, steps: weights a pixel can have. */
function fit(n, steps) {
  mean.fill(0); for (let i = 0; i < 16; i++) for (let c = 0; c < n; c++) mean[c] += px[i * 4 + c] / 16;
  cov.fill(0); for (let i = 0; i < 16; i++) for (let a = 0; a < n; a++) { const d = px[i * 4 + a] - mean[a]; for (let b = a; b < n; b++) cov[a * 4 + b] += d * (px[i * 4 + b] - mean[b]); }
  let best = 0; for (let a = 0; a < n; a++) { for (let b = 0; b < a; b++) cov[a * 4 + b] = cov[b * 4 + a]; if (cov[a * 5] > cov[best * 5]) best = a; }
  if (cov[best * 5] < 0.5) { for (let c = 0; c < n; c++) lo[c] = hi[c] = mean[c]; w.fill(0); return; } // all one colour
  for (let c = 0; c < n; c++) axis[c] = cov[best * 4 + c];
  for (let k = 0; k < 4; k++) { const [a0, a1, a2, a3] = axis; let l = 0; for (let c = 0; c < n; c++) { axis[c] = cov[c * 4] * a0 + cov[c * 4 + 1] * a1 + cov[c * 4 + 2] * a2 + (n > 3 ? cov[c * 4 + 3] * a3 : 0); l += axis[c] ** 2; } l = Math.sqrt(l) || 1; for (let c = 0; c < n; c++) axis[c] /= l; }
  let t0 = Infinity, t1 = -Infinity; for (let i = 0; i < 16; i++) { let t = 0; for (let c = 0; c < n; c++) t += (px[i * 4 + c] - mean[c]) * axis[c]; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  for (let c = 0; c < n; c++) { lo[c] = clamp(mean[c] + axis[c] * t0); hi[c] = clamp(mean[c] + axis[c] * t1); }
  weigh(n, steps);
  let aa = 0, ab = 0, bb = 0; for (let i = 0; i < 16; i++) { const t = w[i] / (steps - 1); aa += (1 - t) ** 2; ab += t * (1 - t); bb += t * t; } const det = aa * bb - ab * ab; if (det < 1e-3) return;
  for (let c = 0; c < n; c++) { let p = 0, q = 0; for (let i = 0; i < 16; i++) { const t = w[i] / (steps - 1); p += (1 - t) * px[i * 4 + c]; q += t * px[i * 4 + c]; } lo[c] = clamp((p * bb - q * ab) / det); hi[c] = clamp((q * aa - p * ab) / det); } // now that the weights are known, the ends that suit them best
  weigh(n, steps);
}
function weigh(n, steps) {
  let l = 0; for (let c = 0; c < n; c++) l += (hi[c] - lo[c]) ** 2; if (!l) return void w.fill(0);
  for (let i = 0; i < 16; i++) { let t = 0; for (let c = 0; c < n; c++) t += (px[i * 4 + c] - lo[c]) * (hi[c] - lo[c]); w[i] = Math.max(0, Math.min(steps - 1, Math.round((t / l) * (steps - 1)))); }
}

/** Read one 4 by 4 square, repeating the edge where the picture stops short. */
function read(d, W, H, x, y, k) { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const s = (Math.min(H - 1, y + j) * W + Math.min(W - 1, x + i)) * k, o = (j * 4 + i) * 4; for (let c = 0; c < k; c++) px[o + c] = d[s + c]; } }

function square(k) {
  out.fill(0);
  if (k === 2) { // relief: each of the two channels has weights of its own
    put(0, MODE.pair, 11); put(13, 4, 4); put(62, 3, 2);
    for (let c = 0; c < 2; c++) { let a = 255, b = 0; for (let i = 0; i < 16; i++) { a = Math.min(a, px[i * 4 + c]); b = Math.max(b, px[i * 4 + c]); } put(17 + c * 16, a, 8); put(25 + c * 16, b, 8); for (let i = 0; i < 16; i++) { const v = b > a ? Math.round(((px[i * 4 + c] - a) / (b - a)) * 3) : 0; put(126 - (i * 2 + c) * 2, FLIP[v] >> 1, 2); } }
    return;
  }
  let clear = false; for (let i = 0; i < 16; i++) if (px[i * 4 + 3] < 255) clear = true;
  if (clear) { // see-through pixels have no colour of their own, so they take their neighbours'
    let sum = 0, r = 0, g = 0, b = 0; for (let i = 0; i < 64; i += 4) { const a = px[i + 3]; sum += a; r += px[i] * a; g += px[i + 1] * a; b += px[i + 2] * a; }
    if (sum) for (let i = 0; i < 64; i += 4) { const a = px[i + 3] / 255; if (a < 0.1) { px[i] = r / sum; px[i + 1] = g / sum; px[i + 2] = b / sum; } }
  }
  const n = clear ? 4 : 3, bits = clear ? 2 : 3, steps = 1 << bits; fit(n, steps);
  const turn = hi[0] + hi[1] + hi[2] < lo[0] + lo[1] + lo[2], a = turn ? hi : lo, b = turn ? lo : hi; // the brighter end goes second, or the chip reads them another way
  put(0, clear ? MODE.rgba : MODE.rgb, 11); put(13, clear ? 12 : 8, 4); for (let c = 0; c < n; c++) { put(17 + c * 16, a[c], 8); put(25 + c * 16, b[c], 8); }
  for (let i = 0; i < 16; i++) { const v = turn ? steps - 1 - w[i] : w[i]; put(128 - (i + 1) * bits, FLIP[v] >> (3 - bits), bits); }
}

/** One size of a picture as ASTC squares, added to `to` from byte `at`. */
function encode(d, W, H, k, to, at) {
  const words = new Uint32Array(to.buffer, to.byteOffset + at, Math.ceil(W / 4) * Math.ceil(H / 4) * 4); let o = 0;
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) { read(d, W, H, x, y, k); square(k); words.set(out, o); o += 4; }
}

const LIGHT = new Float32Array(256), BACK = new Uint8Array(4096); for (let i = 0; i < 256; i++) LIGHT[i] = i / 255 < 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4; for (let i = 0; i < 4096; i++) { const v = i / 4095; BACK[i] = Math.round((v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); }

/** The picture at half its size. Colours are averaged as light, and see-through pixels don't darken the rest. */
function half(d, W, H, k, colour) {
  const w2 = Math.max(1, W >> 1), h2 = Math.max(1, H >> 1), r = new Uint8Array(w2 * h2 * k), dx = W > 1 ? k : 0, dy = H > 1 ? W * k : 0;
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const s = (y * (H > 1 ? 2 : 1) * W + x * (W > 1 ? 2 : 1)) * k, at = [s, s + dx, s + dy, s + dx + dy], o = (y * w2 + x) * k;
    if (k === 4) { const a = d[at[0] + 3] + d[at[1] + 3] + d[at[2] + 3] + d[at[3] + 3]; r[o + 3] = (a + 2) >> 2; for (let c = 0; c < 3; c++) { let v = 0; for (let i = 0; i < 4; i++) v += (colour ? LIGHT[d[at[i] + c]] : d[at[i] + c]) * (a ? d[at[i] + 3] / a : 0.25); r[o + c] = colour ? BACK[Math.round(v * 4095)] : Math.round(v); } }
    else for (let c = 0; c < k; c++) r[o + c] = (d[at[0] + c] + d[at[1] + c] + d[at[2] + c] + d[at[3] + c] + 2) >> 2;
  }
  return r;
}

/** Pack a picture, or a stack of `depth` of them, with its smaller copies. k: 4 for colour, 2 for relief. Returns [{ data, width, height }], largest first. */
export function pack({ data, width, height, depth = 1, k = 4, colour = true, flip = false, small = true }) {
  const levels = small ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1, list = [];
  for (let l = 0; l < levels; l++) { const W = Math.max(1, width >> l), H = Math.max(1, height >> l); list.push({ data: new Uint8Array(Math.ceil(W / 4) * Math.ceil(H / 4) * 16 * depth), width: W, height: H }); }
  for (let z = 0; z < depth; z++) {
    let d = data.subarray(z * width * height * k, (z + 1) * width * height * k); if (flip) { const row = width * k, f = new Uint8Array(d.length); for (let y = 0; y < height; y++) f.set(d.subarray(y * row, (y + 1) * row), (height - 1 - y) * row); d = f; }
    for (let l = 0; l < levels; l++) { const m = list[l]; encode(d, m.width, m.height, k, m.data, (z * m.data.length) / depth); if (l + 1 < levels) d = half(d, m.width, m.height, k, colour); }
  }
  return list;
}

if (typeof WorkerGlobalScope !== 'undefined') onmessage = ({ data: { id, ...job } }) => { let list = null; try { list = pack(job); } catch (e) { console.warn(e); } postMessage({ id, list, data: list ? null : job.data }, list ? list.map((m) => m.data.buffer) : [job.data.buffer]); }; // the picture goes back if it couldn't be packed
