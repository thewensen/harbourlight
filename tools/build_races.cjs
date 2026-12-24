// Records Juno's runs for the story's races: node tools/build_races.cjs [run ...]   (all of them, or only the ones named; needs Playwright). Run it again after changing a race route, the map or the swing.
// The test pilot flies each race in the real game; its path is saved ten times a second to data/races.json.
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const root = path.join(__dirname, '..'), types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
(async () => {
  const server = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600)));
  await page.goto(`http://localhost:${server.address().port}`); await page.waitForFunction('window.ready', null, { timeout: 120000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.addScriptTag({ path: path.join(root, 'tests/pilot.js') });
  const file = path.join(root, 'data/races.json'), names = process.argv.slice(2);
  const runs = await page.evaluate(async (names) => {
    const out = {}, d = (v) => Math.round(v * 10), h = game.hero;
    game.story.cast(); for (const c of game.story.chapters) {
      const name = c.rival ?? c.mate; if (!name || (names.length && !names.includes(name))) continue; c.turn = null; c.hunt = 0;
      const run = { step: 0.1, at: [], lines: [] }; let n = 0, last = null;
      const end = pilot(c, (i, J) => { if (J.stage !== 'run') return false; if (h.gear.line !== last) { last = h.gear.line; if (last) { const { anchor: a, normal: m } = last; run.lines.push([d(a.x), d(a.y), d(a.z), Math.round((m?.x ?? 0) * 100), Math.round((m?.z ?? 0) * 100)]); } } if (n++ % 6 === 0) run.at.push([d(h.pos.x), d(h.pos.y), d(h.pos.z), Math.round(Math.atan2(Math.sin(h.heading), Math.cos(h.heading)) * 100), h.grounded ? 1 : 0, last ? run.lines.length - 1 : -1, h.climb ? 1 : 0, J.at]); return false; });
      if (!end?.done) throw new Error(`the pilot could not finish ${name}: stop ${end?.stop ?? game.jobs.at}, at ${h.pos.toArray().map(Math.round)}`); console.log(name, end.time); out[name] = run;
    }
    return out;
  }, names);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), ...runs })); for (const [k, r] of Object.entries(runs)) console.log(k, r.at.length / 10, 's', r.lines.length, 'lines'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
