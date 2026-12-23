// Plays the game in headless Chromium: node tests/play.cjs   (needs Playwright; writes screenshots to the folder in argv[2], if given; argv[3] = desktop or phone runs just that half)
const { chromium, devices } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2], types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
let failures = 0;
const check = (name, ok, note = '') => { if (!ok) failures++; console.log(ok ? 'pass' : 'FAIL', name, note); };

(async () => {
  const server = http.createServer((q, r) => { const u = decodeURI(q.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), url = `http://localhost:${server.address().port}/`;
  const open = async (options) => {
    const page = await (await browser.newContext(options)).newPage(); page.errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) page.errors.push(m.text()); }); page.on('pageerror', (e) => page.errors.push(e.stack));
    await page.goto(url); await page.waitForFunction('window.ready', null, { timeout: 60000 });
    if (out) await page.screenshot({ path: `${out}/title-${options.viewport.width}.jpg` });
    return page;
  };
  const only = process.argv[3];
  if (only !== 'phone') await desktop();
  if (only !== 'desktop') await phoneTest();
  await browser.close(); server.close(); process.exit(failures ? 1 : 0);

  async function desktop() {
  const page = await open({ viewport: { width: 960, height: 540 } });
  await page.click('#play');
  await page.keyboard.down('w'); 
  check('W walks in the real loop', await page.waitForFunction(() => Math.hypot(game.hero.pos.x - 56, game.hero.pos.z + 28) > 0.5, null, { timeout: 20000 }).then(() => true, () => false)); // software rendering can be very slow await page.keyboard.up('w');
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; }); // from here the test drives the clock
  await page.waitForTimeout(500);

  const r = await page.evaluate(() => {
    const { hero, world, input, step, put, PLACES, follow } = game, R = {}, dt = 1 / 60, hold = (...k) => { input.keys = new Set(k); }, run = (s) => { for (let i = 0; i < s * 60; i++) step(dt); };
    put(56, -28); run(0.5); hold('KeyW'); let a = hero.pos.clone(); run(2); R.walk = hero.pos.distanceTo(a) / 2;
    put(56, -28); run(0.5); hold('KeyW', 'ShiftLeft'); run(1); a = hero.pos.clone(); run(2); R.run = hero.pos.distanceTo(a) / 2; R.forward = Math.cos(hero.heading - follow.yaw);
    put(56, -28); run(0.5); hold('KeyD'); a = hero.pos.clone(); const right = { x: -Math.cos(follow.yaw), z: Math.sin(follow.yaw) }; run(0.4); R.right = (hero.pos.x - a.x) * right.x + (hero.pos.z - a.z) * right.z;
    hold(); put(0, 0); run(1); const y0 = hero.pos.y; input.presses.add('Space'); hold('Space'); let top = 0; for (let i = 0; i < 120; i++) { step(dt); top = Math.max(top, hero.pos.y - y0); } R.jump = top; R.landed = hero.grounded; hold();
    // wander at speed from every place, turning and jumping at random; the hero must never end up inside a wall or fall through
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    R.inside = []; R.stuck = []; R.splashes = 0; R.far = 0; R.camera = 0; R.frames = 0;
    for (const p of PLACES) {
      put(p[1], p[2], p[3]); a = hero.pos.clone(); let reach = 0;
      for (let k = 0; k < 40; k++) {
        hold('KeyW', 'ShiftLeft', ...(rnd() < 0.3 ? ['KeyD'] : [])); follow.yaw += (rnd() - 0.5) * 2.4; if (rnd() < 0.5) input.presses.add('Space');
        for (let i = 0; i < 60; i++) {
          step(1 / 30); R.frames++; reach = Math.max(reach, hero.pos.distanceTo(a));
          if (!hero.pos.toArray().every(Number.isFinite) || hero.pos.y < -3) R.inside.push([p[0], 'fell', ...hero.pos.toArray()]);
          if (world.isSolid(hero.pos.x, hero.pos.z, hero.pos.y + 0.9)) R.inside.push([p[0], ...hero.pos.toArray().map((v) => +v.toFixed(1))]);
          const c = follow.camera.position; if (world.isSolid(c.x, c.z, c.y)) R.camera++;
        }
      }
      R.stuck.push([p[0], Math.round(reach), a.toArray().map((v) => Math.round(v))]);
    }
    hold(); let wx = 519; while (world.isLand(wx, -1012)) wx -= 2; wx -= 8; put(519, -1012); run(0.2); hero.pos.set(wx, 3, -1012); hero.grounded = false; run(3); R.water = [world.isLand(wx, -1012), hero.pos.y, world.isLand(hero.pos.x, hero.pos.z)];
    const t = performance.now(); put(56, -28); hold('KeyW', 'ShiftLeft'); for (let i = 0; i < 600; i++) step(dt); R.cost = (performance.now() - t) / 600; hold();
    return R;
  });
  check('walking speed', r.walk > 1.2 && r.walk < 2.2, r.walk.toFixed(2) + ' m/s'); check('running speed', r.run > 7 && r.run < 11, r.run.toFixed(2) + ' m/s');
  check('D goes right', r.right > 0.2, r.right.toFixed(2)); check('jump height', r.jump > 1.5 && r.jump < 3 && r.landed, r.jump.toFixed(2) + ' m');
  check('never inside a building', r.inside.length === 0, `${r.inside.length} of ${r.frames} ${JSON.stringify(r.inside.slice(0, 4))}`);
  check('camera stays out of walls', r.camera < r.frames * 0.005, `${r.camera} of ${r.frames}`);
  check('can leave every place', r.stuck.every((s) => s[1] > 30), JSON.stringify(r.stuck)); check('falling in the harbour returns you to land', !r.water[0] && r.water[1] > -2 && r.water[2], JSON.stringify(r.water));
  console.log('     movement cost', r.cost.toFixed(3), 'ms a step');

  await page.evaluate(() => { game.input.presses.add('KeyM'); game.step(0.016); });
  check('map opens', await page.isVisible('#map')); if (out) await page.screenshot({ path: `${out}/map.jpg` });
  await page.click('text=Town Hall'); check('travel works', await page.evaluate(() => Math.hypot(game.hero.pos.x + 304, game.hero.pos.z - 690) < 60) && !(await page.isVisible('#map')));
  await page.evaluate(() => { for (let i = 0; i < 30; i++) game.step(0.016); for (let i = 0; i < 30; i++) game.draw(); }); if (out) await page.screenshot({ path: `${out}/townhall.jpg` });
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();

  }

  async function phoneTest() {
  const phone = await open({ ...devices['iPhone 13 landscape'], deviceScaleFactor: 1 });
  await phone.tap('#play'); const cdp = await phone.context().newCDPSession(phone), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const before = await phone.evaluate(() => game.hero.pos.toArray()); await touch('touchStart', 120, 250); await touch('touchMove', 120, 190); await phone.waitForTimeout(3000);
  if (out) await phone.screenshot({ path: `${out}/phone.jpg` });
  await touch('touchEnd'); const after = await phone.evaluate(() => [...game.hero.pos.toArray(), game.input.touch.y]);
  // steer, look and jump with separate fingers at once
  const box = await phone.locator('#jump').boundingBox(), fingers = (a, b, c) => [a && { x: 120, y: a, id: 1 }, b && { x: b, y: 120, id: 2 }, c && { x: box.x + 40, y: box.y + 40, id: 3 }].filter(Boolean), send = (type, ...f) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers(...f) });
  await phone.evaluate(() => { game.keep = game.input.read; game.input.read = () => ({ x: 0, y: 0, run: false, jump: false, look: { x: 0, y: 0 }, presses: new Set() }); });
  await send('touchStart', 250); await send('touchMove', 190); await send('touchStart', 190, 400); await send('touchMove', 190, 460); await send('touchStart', 190, 460, 1);
  const multi = await phone.evaluate(() => { const r = game.keep.call(game.input, 0.016); game.input.read = game.keep; return { y: r.y, run: r.run, look: r.look.x, jump: r.presses.has('Space') && r.jump }; }); await send('touchEnd');
  check('three fingers at once', multi.y > 0.9 && multi.run && multi.look > 0.1 && multi.jump, JSON.stringify(multi));
  await phone.tap('#minimap'); check('tapping the small map opens the map', await phone.isVisible('#map')); await phone.tap('#close');
  await phone.setViewportSize({ width: 390, height: 664 }); await phone.waitForTimeout(1500); if (out) await phone.screenshot({ path: `${out}/portrait.jpg` });
  await phone.tap('#minimap'); if (out) await phone.screenshot({ path: `${out}/portrait-map.jpg` });
  check('touch stick moves', Math.hypot(after[0] - before[0], after[2] - before[2]) > 1 && after[3] === 0); check('no phone errors', !phone.errors.length, phone.errors.join('\n'));
  }
})().catch((e) => { console.error(e); process.exit(1); });
