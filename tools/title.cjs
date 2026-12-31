// Takes the start screen's two stills, shown while the city loads: node tools/title.cjs, then python3 tools/stamp.py (needs Playwright, and Pillow for Python).
// Run it again after changing the look of the harbour, the sky or Eddie, or the picture will jump when the live view takes over.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'assets/title'), types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
(async () => {
  const server = http.createServer((q, r) => { const u = decodeURI(q.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); fs.mkdirSync(out, { recursive: true });
  const page = await (await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1200, height: 1600 } })).newPage(); await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction('window.ready', null, { timeout: 120000 });
  for (const [name, width, height] of [['tall', 1200, 1600], ['wide', 1936, 880]]) {
    await page.setViewportSize({ width, height }); const png = path.join(os.tmpdir(), `harbourlight-${name}.png`);
    const url = await page.evaluate(() => { const { title, quality } = game, { renderer, camera } = title; quality.apply(camera); title.frame(0); renderer.shadowMap.needsUpdate = true; game.draw(); if (game.lens) { game.lens.still = true; game.lens.seen = 20; game.draw(); } return renderer.domElement.toDataURL(); });
    fs.writeFileSync(png, Buffer.from(url.split(',')[1], 'base64')); execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=80, method=6)', png, path.join(out, `${name}.webp`)]); fs.unlinkSync(png);
  }
  await browser.close(); server.close();
})();
