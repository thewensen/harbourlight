// Takes the workbench's picture of every outfit: node tools/outfits.cjs [id ...], then python3 tools/stamp.py (needs Playwright, and Pillow for Python).
// Run it after tools/build_outfits.py. It dresses the real figure in a plain studio, without the city.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..'), W = 216, H = 288, STUDIO = `<!doctype html><canvas></canvas>
<script type="importmap">{"imports":{"three":"/vendor/three.module.js","/src/sky.js":"data:text/javascript,export const lit = (m) => m, env = new Proxy({}, { get: (e, k) => e[k] ??= { value: 0 } })"}}</script>
<script type="module">
import * as THREE from 'three'; import { GLTFLoader } from '/vendor/GLTFLoader.js'; import { Pose } from '/src/pose.js'; import { Wardrobe, OUTFITS } from '/src/outfits.js';
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, ${W / H}, 0.1, 20), V = (...v) => new THREE.Vector3(...v);
renderer.setSize(${W * 2}, ${H * 2}, false); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; camera.position.set(1.9, 1.45, 4.4); camera.lookAt(0, 0.93, 0);
const sun = new THREE.DirectionalLight('#ffe6c8', 3.4); sun.position.set(3, 3.4, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.01; Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 2, bottom: -1.4 }); scene.add(sun, new THREE.HemisphereLight('#d5e3f5', '#776c60', 1.7));
const room = new THREE.Scene(); room.background = new THREE.Color('#a9b7c8'); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room).texture; scene.environmentIntensity = 0.4;
const root = (await new GLTFLoader().loadAsync('/assets/hero/hero.glb')).scene, bones = {}, rest = {}; scene.add(root); root.traverse((o) => { if (o.isBone) { bones[o.name] = o; rest[o.name] = o.position.clone(); } if (o.isMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; } });
new Pose(bones, rest).update({ vel: V(), grounded: true, below: 0, heading: 0, lean: V(0, 1, 0), pos: V(), on() {}, gear: {}, stunts: {} }, 1, 0); const wardrobe = new Wardrobe({ root }, false);
window.ids = OUTFITS.map((o) => o.id); window.snap = async (id) => { if (!await wardrobe.wear(id)) throw new Error(id); renderer.render(scene, camera); return renderer.domElement.toDataURL(); };
</script>`;
(async () => {
  const server = http.createServer((q, r) => { const u = decodeURI(q.url.split('?')[0]); if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(STUDIO); } fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': u.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), page = await browser.newPage(); page.on('pageerror', (e) => console.error(e.stack));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction('window.snap'); const wanted = process.argv.slice(2);
  for (const id of await page.evaluate('ids')) {
    if (wanted.length && !wanted.includes(id)) continue; const png = path.join(os.tmpdir(), `outfit-${id}.png`); fs.writeFileSync(png, Buffer.from((await page.evaluate((i) => snap(i), id)).split(',')[1], 'base64'));
    execFileSync('python3', ['-c', `import sys; from PIL import Image; Image.open(sys.argv[1]).resize((${W}, ${H}), Image.LANCZOS).save(sys.argv[2], quality=82, method=6)`, png, path.join(root, `assets/outfits/${id}.webp`)]); fs.unlinkSync(png);
  }
  await browser.close(); server.close();
})();
