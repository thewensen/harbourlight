// Plays the game in headless Chromium: node tests/play.cjs   (needs Playwright; writes screenshots to the folder in argv[2], if given; argv[3] = title, opening, menu, drones, desktop, traffic, swing, rewards, outfits, jobs, story, juno, missions, ground, solid, cliffs, moves, sound, pacing, phone, memory or effects runs just that part)
const { chromium, devices } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2], types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
let failures = 0;
const check = (name, ok, note = '') => { if (!ok) failures++; console.log(ok ? 'pass' : 'FAIL', name, note); };

(async () => {
  const server = http.createServer((q, r) => { const u = decodeURI(q.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), url = `http://localhost:${server.address().port}/`;
  const open = async (options, query = '') => {
    const page = await (await browser.newContext(options)).newPage(); page.errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) page.errors.push(m.text()); }); page.on('pageerror', (e) => page.errors.push(e.stack));
    await page.goto(url + query); await page.waitForFunction('window.ready', null, { timeout: 60000 }); await page.evaluate(() => { game.surprises.rest = 1e9; }); // nothing unexpected, unless a test asks for it
    if (out) await page.screenshot({ path: `${out}/title-${options.viewport.width}.jpg` });
    await page.evaluate(() => game.begin()); // off the start screen, which has a test of its own
    return page;
  };
  const only = process.argv[3];
  for (const [name, run] of [['title', titleTest], ['opening', openingTest], ['menu', menuTest], ['drones', dronesTest], ['desktop', desktop], ['traffic', trafficTest], ['swing', swingTest], ['stunts', stuntsTest], ['surprises', surprisesTest], ['rewards', rewardsTest], ['outfits', outfitsTest], ['jobs', jobsTest], ['story', storyTest], ['juno', junoTest], ['missions', missionsTest], ['ground', groundTest], ['solid', solidTest], ['cliffs', cliffsTest], ['moves', movesTest], ['sound', soundTest], ['pacing', pacingTest], ['phone', phoneTest], ['memory', memoryTest], ['effects', effectsTest]]) if (!only || only === name) await run();
  await browser.close(); server.close(); process.exit(failures ? 1 : 0);

  async function titleTest() {
  const c = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }), page = await c.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => localStorage.setItem('harbourlight.story', '2')); await page.goto(url);
  const early = await page.evaluate(async () => { const img = document.querySelector('#poster img'); await img.decode(); document.querySelector('[data-panel=controls]').click(); const open = document.getElementById('controls').open, text = document.getElementById('controls').innerText; document.querySelector('#controls .shut').click(); return { loading: window.ready !== true && !document.getElementById('stage').hidden, wide: img.naturalWidth, open, text, shut: !document.getElementById('controls').open }; });
  check('the picture and the controls are there while the city loads', early.loading && early.wide > 800 && early.open && /Hold Swing/.test(early.text) && !/WASD/.test(early.text) && early.shut, JSON.stringify([early.loading, early.wide, early.open, early.shut]));
  await page.waitForFunction('window.ready === true', null, { timeout: 90000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  for (const [width, height] of [[390, 664], [320, 568], [844, 390], [667, 320]]) {
    await page.setViewportSize({ width, height }); const lost = await page.evaluate(() => ['#title h1', '.pitch', '#saved', '#play', '#more', '#credit'].map((q) => [q, document.querySelector(q).getBoundingClientRect()]).filter(([, r], i, all) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || !r.height || (i && r.top < all[i - 1][1].bottom - 1)).map(([q]) => q));
    check(`everything fits at ${width} by ${height}`, !lost.length, lost.join());
  }
  const r = await page.evaluate(() => {
    const { title: t, world: w, hero: h } = game, p = t.camera.position, R = { on: t.on, solid: 0, saved: document.getElementById('saved').textContent, stood: h.pos.y }; for (let i = 0; i < 30 * 90; i++) { t.frame(1 / 30); if (w.isSolid(p.x, p.z, p.y)) R.solid++; } R.fell = R.stood - h.pos.y; R.moved = Math.hypot(h.pos.x - 338, h.pos.z + 762.5);
    document.getElementById('play').click(); R.after = [t.on, Math.hypot(h.pos.x - 56, h.pos.z + 28), getComputedStyle(document.getElementById('title')).pointerEvents]; return R;
  });
  check('Eddie stands still on the roof, and the camera stays clear', r.on && r.stood > 50 && Math.abs(r.fell) < 0.1 && r.moved < 0.1 && !r.solid && /2 of 8/.test(r.saved), JSON.stringify(r)); check('Play starts in Castlereagh Street', !r.after[0] && r.after[1] < 3 && r.after[2] === 'none', JSON.stringify(r.after));
  check('no errors on the start screen', !errors.length, errors.join('\n'));
  const cut = await c.newPage(); await cut.route('**/data/city.json*', (q) => q.abort()); await cut.goto(url); check('a failed load says so and offers another try', await cut.waitForSelector('#again', { timeout: 20000 }).then(() => true, () => false)); await c.close();
  }

  // a first visit: the chase, played by someone who does just what it says, then again by someone who does nothing
  async function openingTest() {
  for (const mode of ['keen', 'slow', 'idle']) { const idle = mode === 'idle'; // slow: thumbs that act on what was true a third of a second ago, on the trick button too
    const c = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }), page = await c.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) errors.push(m.text()); });
    await page.goto(url); await page.waitForFunction('window.ready', null, { timeout: 90000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; document.getElementById('play').click(); game.draw(); });
    const r = await page.evaluate((mode) => {
      const idle = mode === 'idle', late = []; const { opening: O, hero: h, input: I, drones: D, world: w, jobs: J, story } = game, R = { on: O.on, up: h.pos.y - w.height(h.pos.x, h.pos.z), beats: [], said: [], inside: 0, drones: 0, near: 0, skip: getComputedStyle(document.getElementById('skip')).display }; let t = 0; const seen = document.getElementById('say'), z0 = h.pos.z;
      for (; O.on && t < 7200; t++) {
        late.push([O.beat, h.gear.line, h.vel.y]); const [b, l, vy] = mode === 'slow' && late.length > 20 ? late.shift() : late.at(-1); if (R.beats.at(-1) !== b) R.beats.push(b); const word = seen.hidden ? '' : seen.firstElementChild.textContent; if (word && R.said.at(-1) !== word) R.said.push(word);
        if (!idle) { if ((b === 1 || b === 5 || (b > 5 && (h.grounded || vy < -3))) && !l && !I.touch.swing) { I.presses.add('Swing'); I.touch.swing = true; } if (l && (b === 3 || (b > 5 && vy > 5 && h.gear.age > 0.6))) I.touch.swing = false; if (h.grounded && !l) I.touch.swing = false; if (b === 7 && !l && !I.touch.trick) { I.presses.add('Trick'); I.touch.trick = true; } if (b !== 7 && !h.stunts.dive) I.touch.trick = false; }
        game.step(1 / 60); if (h.stunts.dive) R.dived = true; if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9)) R.inside++; for (const d of D.flock) if (d.on && w.isSolid(d.pos.x, d.pos.z, d.pos.y)) R.drones++; if (D.hunt && O.beat > 5) R.near = Math.max(R.near, D.hunt.near);
      }
      I.release(); return { ...R, time: +(t / 60).toFixed(1), far: Math.round(z0 - h.pos.z), dark: O.dark, how: O.shaken, stage: J.stage };
    }, mode);
    check(idle ? 'the opening ends by itself if nobody plays' : mode === 'slow' ? 'someone with slow thumbs gets away too' : 'the opening teaches a swing and runs up George Street', r.on && r.up > 25 && r.dark && r.skip !== 'none' && !r.inside && r.drones < 30 && (idle ? r.time < 101 : mode === 'slow' ? r.how && r.time < 80 && r.said.includes('You lost them!') : r.beats.join().startsWith('0,1,2,3,4,5,6') && r.beats.at(-1) === 8 && r.how && r.dived && r.said.includes('You lost them!') && r.time > 15 && r.time < 70 && r.far > 200 && r.said[0] === 'Hold Swing' && r.said[1] === 'Let go'), JSON.stringify(r));
    await page.waitForFunction(() => !game.opening.dark, null, { timeout: 15000 }); const after = await page.evaluate(() => [game.jobs.job?.id, game.story.open, game.drones.flock.some((d) => d.on || d.ray.visible), document.body.className, game.hero.gear.locked, game.jobs.carried.visible, Math.round(Math.hypot(game.hero.pos.x - game.jobs.job.from.x, game.hero.pos.z - game.jobs.job.from.z))]);
    check('then the story starts at its first chapter', after[0] === 'locker' && after[1] && !after[2] && after[3] === 'playing' && after[4] && !after[5] && after[6] < 8, JSON.stringify(after));
    if (idle) { await page.reload(); await page.waitForFunction('window.ready', null, { timeout: 90000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; document.getElementById('play').click(); }); check('it only plays once', await page.evaluate(() => !game.opening.on && Math.hypot(game.hero.pos.x - 56, game.hero.pos.z + 28) < 3));
      const again = await page.evaluate(async () => { const { opening: O, story, jobs: J } = game; story.done = 3; J.sheet(); document.querySelector('[data-do=opening]').click(); const on = O.on && !J.open; game.step(1 / 60); document.getElementById('skip').click(); await new Promise((f) => setTimeout(f, 800)); document.getElementById('cut').click(); await new Promise((f) => setTimeout(f, 50)); return [on, O.on, O.dark, J.open, J.stage]; }); check('it can be replayed and skipped later, back to the job sheet', again.join() === 'true,false,false,true,idle', JSON.stringify(again)); }
    check('no errors in the opening', !errors.length, errors.join('\n').slice(0, 600)); await c.close();
  }
  }

  // the menu on small screens, and starting over
  async function menuTest() {
  const c = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }), page = await c.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.stack));
  await page.goto(url); await page.evaluate(() => { for (const [k, v] of Object.entries({ story: '3', opening: '1', style: '{"total":9000,"best":800}', gear: '{"spent":1500,"up":{"reach":1},"own":["grey","navy"],"wear":"navy","rivets":[0,1],"read":2}', helped: '{"thief":2}', runs: '{"violin":{"time":30,"score":900,"stamps":3}}', sound: '{"muted":false,"music":0.2,"effects":0.6}' })) localStorage.setItem(`harbourlight.${k}`, v); });
  const load = async () => { await page.reload(); await page.waitForFunction('window.ready', null, { timeout: 90000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; }); }; await load();
  check('the start screen offers to start over, and asks first', await page.evaluate(() => { const $ = (i) => document.getElementById(i), shown = !$('fresh').hidden; $('fresh').click(); const asks = $('wipe').open && /3 story chapters.*7,500 points.*2 rivets/.test($('loss').textContent); $('wipe').querySelector('.shut').click(); return shown && asks && !$('wipe').open && game.story.done === 3 && localStorage.getItem('harbourlight.story') === '3'; }));
  await page.evaluate(() => { document.getElementById('play').click(); game.step(1 / 60); });
  for (const [width, height] of [[390, 664], [320, 568], [844, 390], [667, 320]]) {
    await page.setViewportSize({ width, height }); const bad = await page.evaluate(() => {
      const $ = (i) => document.getElementById(i), bad = []; $('menu').click();
      for (const t of ['jobs', 'gear', 'map', 'settings']) {
        document.querySelector(`[data-tab=${t}]`).click(); const p = [...document.querySelectorAll('.page')].filter((e) => !e.hidden), bar = $('tabs').getBoundingClientRect(); if (p.length !== 1) { bad.push(`${t}: ${p.length} pages`); continue; }
        const r = p[0].getBoundingClientRect(); if (p[0].scrollWidth > p[0].clientWidth + 1 || (r.bottom > bar.top + 1 && r.right > bar.left + 1)) bad.push(`${t}: too wide, or under the tabs`);
        for (const b of [...p[0].querySelectorAll('button'), ...$('tabs').children]) if (b.offsetParent || b.closest('#tabs')) { const q = b.getBoundingClientRect(); if (q.height < 44 || q.width < 44 || b.scrollWidth > b.clientWidth + 1) bad.push(`${t}: ${b.textContent} ${Math.round(q.width)} by ${Math.round(q.height)}`); }
      }
      $('restart').click(); const w = $('wipe').getBoundingClientRect(); if ($('wipe').scrollHeight > $('wipe').clientHeight + 1 || $('wipe').querySelector('.text').scrollTop || w.bottom > innerHeight) bad.push('start over does not fit'); $('wipe').querySelector('.shut').click(); $('close').click(); if (!$('tabs').hidden || !game.input.enabled) bad.push('does not close'); return bad;
    }); check(`the menu fits thumbs at ${width} by ${height}`, !bad.length, bad.join('; '));
  }
  check('keys open, switch and close pages', await page.evaluate(() => { const on = () => ['board', 'map', 'settings'].filter((i) => !document.getElementById(i).hidden).join(), key = (code) => dispatchEvent(new KeyboardEvent('keydown', { code })), R = []; for (const k of ['Escape', 'KeyM', 'KeyU', 'Escape', 'KeyM', 'KeyM']) { key(k); game.step(1 / 60); R.push(on()); } return R.join('|'); }) === 'board|map|board||map|');
  check('the time of day can be picked', await page.evaluate(() => { document.querySelector('[data-time=night]').click(); return game.sky.name === 'night' && document.querySelector('[data-time=night]').getAttribute('aria-pressed') === 'true'; }));
  const wiped = await page.evaluate(() => {
    const { jobs: J, story, style, rewards: G, surprises: S, hero: h, opening: O } = game, $ = (i) => document.getElementById(i); J.begin(J.jobs[1]); style.sum = 500; $('menu').click(); document.querySelector('[data-tab=settings]').click(); $('restart').click(); $('wiped').click(); for (let i = 0; i < 30; i++) game.step(1 / 60);
    const R = { on: O.on, beat: O.beat, playing: game.input.enabled, shut: $('tabs').hidden && !$('wipe').open, job: J.job, best: Object.keys(J.best).length, done: story.done, total: style.total, wear: G.data.wear, rivets: G.data.rivets.length, reach: h.gear.reach, helped: G.helped(), time: game.sky.name, keys: Object.keys(localStorage).filter((k) => k.startsWith('harbourlight')).join() };
    $('menu').click(); R.only = [...document.querySelectorAll('#tabs button')].filter((b) => getComputedStyle(b).display !== 'none').length; $('close').click(); return R;
  });
  check('starting over clears everything but the sound, and plays the opening', wiped.on && wiped.playing && wiped.shut && !wiped.job && !wiped.best && !wiped.done && !wiped.total && wiped.wear === 'grey' && !wiped.rivets && wiped.reach === 78 && !wiped.helped && wiped.time === 'golden' && wiped.keys === 'harbourlight.sound', JSON.stringify(wiped)); check('the chase stops only for the settings', wiped.only === 2, String(wiped.only));
  await load(); check('it stays cleared after a reload', await page.evaluate(() => { document.getElementById('play').click(); return game.opening.on && !game.story.done && !game.style.total && game.sound.music === 0.2; }));
  check('no errors in the menu', !errors.length, errors.join('\n').slice(0, 600)); await c.close();
  }

  // what Eddie does for Juno, what comes of it, and progress from before there was a choice
  async function junoTest() {
  const context = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }), page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) errors.push(m.text()); });
  const load = async () => { await page.goto(url); await page.waitForFunction('window.ready', null, { timeout: 90000 }); await page.addScriptTag({ path: path.join(__dirname, 'pilot.js') }); await page.evaluate(() => { game.surprises.rest = 1e9; window.requestAnimationFrame = () => 0; document.getElementById('play').click(); }); };
  const snap = async (name) => { if (!out) return; await page.evaluate(() => { for (let i = 0; i < 2; i++) game.draw(); }); await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 90, timeout: 60000 }); };
  await page.goto(url); await page.evaluate(() => { localStorage.setItem('harbourlight.opening', '1'); localStorage.setItem('harbourlight.story', '5'); }); await load();
  const old = await page.evaluate(() => { const { story: S, jobs: J, rewards: G } = game, $ = (q) => document.querySelector(q); J.sheet(); return { saved: $('#saved').textContent, done: S.done, first: $('#board .job').textContent, past: [...document.querySelectorAll('details [data-chapter] b')].map((b) => b.textContent), won: G.earned({ id: 'rigger' }) }; });
  check('a story finished before keeps its progress, and offers what is new', /5 of 8/.test(old.saved) && old.done === 4 && /Story 5 of 8: The man with the compass.*New/.test(old.first) && old.past.length === 5 && old.past.at(-1) === 'The top of the tower' && old.won, JSON.stringify(old)); await snap('juno-sheet');
  // the question on the screen: a stray tap does nothing, and both answers can be reached
  const ask = await page.evaluate(async () => { const { story: S, jobs: J } = game, q = (s) => document.querySelector(s); J.close(); S.talk(S.chapters[2].after, () => {}); while (!S.asked) S.next(); const n = S.lines.length; q('#talk section').click(); q('.picks button').click(); const held = !!S.asked && S.lines.length === n && !('race' in S.juno); const box = [...document.querySelectorAll('.picks button')].map((b) => b.getBoundingClientRect()), fits = box.length === 2 && box.every((r) => r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) && getComputedStyle(q('#talk section > button')).display === 'none'; return { held, fits }; });
  await snap('juno-question'); await page.waitForTimeout(450); await page.locator('.picks button').nth(1).tap(); const said = await page.evaluate(() => { const S = game.story, R = [S.juno.race, JSON.parse(localStorage.getItem('harbourlight.saga')).juno.race, document.querySelector('#talk p').textContent, S.side]; while (S.open) S.next(); return R; });
  check('Eddie is asked, and the answer is kept', ask.held && ask.fits && said[0] === -1 && said[1] === -1 && /I won/.test(said[2]) && said[3] === 'meridian', JSON.stringify([ask, said]));
  // the job with her: go back or not, with quick thumbs and slow ones
  const job = (choose, late) => page.evaluate(async ([choose, late]) => {
    const { story: S, jobs: J, drones: D, hero: h, world: w } = game, c = S.chapters.find((k) => k.id === 'box'), R = { stood: 0, back: 0, jams: 0, inside: 0, alone: 0, gap: [], frozen: true }; J.close(); delete S.juno.back; S.played = new Set(['locker', 'line', 'race', 'notebooks', 'tail', 'roofs']); await S.begin(c); while (S.open) S.next(); const jam = D.sound.hero.bind(D.sound); D.sound.hero = (...a) => { if (a[0] === 'botch' && D.flash > 0) R.jams++; jam(...a); };
    const e = pilot(c, (t) => { const r = S.rival; if (S.back) R.back++; if (r.waits) { R.stood++; if (R.stood === 2) R.spot = [w.isSolid(r.hero.pos.x, r.hero.pos.z, r.hero.pos.y + 1), Math.round(Math.hypot(r.hero.pos.x - h.pos.x, r.hero.pos.z - h.pos.z))]; } else if (r.on) { if (w.isSolid(r.hero.pos.x, r.hero.pos.z, r.hero.pos.y + 1)) R.inside++; if (t % 120 === 0 && J.stage === 'run') R.gap.push(Math.round(S.lead)); } if (!r.on && J.stage === 'run') R.alone++; return false; }, late, choose);
    D.sound.hero = jam; for (let t = 0; t < 400 && !S.open; t++) game.step(1 / 60); const first = document.querySelector('#talk p').textContent; while (S.open) { if (S.asked) { S.since = 0; S.pick(choose > 0 ? 0 : 1); } else S.next(); } return { ...R, done: e?.done, time: e && +e.time.toFixed(1), first, juno: { ...S.juno }, side: S.side, next: S.done, stops: c.stops === c.route };
  }, [choose, late]);
  const kind = await job(1, 0); check('going back for Juno can be done, and she carries on beside him', kind.done && kind.back > 60 && kind.stood > 60 && !kind.spot[0] && !kind.alone && !kind.jams && kind.inside < 6 && kind.juno.back === 1 && kind.side === 'eddie' && kind.stops && /best hour/.test(kind.first) && kind.gap.every((g) => Math.abs(g) < 200), JSON.stringify(kind));
  const slow = await job(1, 20); check('slow thumbs manage the job with time to spare', slow.done && slow.time < 200, JSON.stringify(slow));
  const tower = (late) => page.evaluate(async (late) => { const { story: S, jobs: J } = game, c = S.chapters.at(-1); J.close(); await S.begin(c); const R = { rival: c.rival, mate: c.mate, before: document.querySelector('#talk').textContent && [...(typeof c.before === 'function' ? c.before(S) : c.before)].map((l) => l[1]).join(' ') }; while (S.open) S.next(); let shown = 0; const e = pilot(c, () => { if (S.rival.on) shown++; return false; }, late); for (let t = 0; t < 400 && !S.open; t++) game.step(1 / 60); const end = []; while (S.open) { end.push(document.querySelector('#talk p').textContent); S.next(); } return { ...R, shown, done: e?.done, time: e && +e.time.toFixed(1), end: end.join(' '), finished: S.done === S.chapters.length }; }, late);
  await page.evaluate(() => { game.jobs.sheet(); }); check('the tower is next again', await page.evaluate(() => /Story 8 of 8.*on your side/.test(document.querySelector('#board .job').textContent)));
  const friend = await tower(0); check('a friend brings the cameras', friend.done && !friend.rival && friend.mate === 'tower' && friend.shown > 100 && /forty thousand/.test(friend.end) && friend.finished, JSON.stringify(friend));
  const easy = await tower(20); check('slow thumbs reach the deck', easy.done, JSON.stringify([easy.done, easy.time]));
  const cold = await job(-1, 0); check('he can go on without her, and the envelope still arrives', cold.done && !cold.back && cold.alone > 60 && cold.juno.back === -1 && cold.juno.slip === -1 && cold.side === 'meridian' && /fire stairs/.test(cold.first), JSON.stringify(cold));
  let foe; for (let go = 0; go < 3 && !foe?.done; go++) foe = await tower(0); check('then she races for Meridian, and the ending is another', foe.done && foe.rival === 'tower' && !foe.mate && /You left me/.test(foe.before) && /nineteen tourists/.test(foe.end), JSON.stringify(foe));
  await load(); check('the choices are there after a reload', await page.evaluate(() => game.story.side === 'meridian' && game.story.done === 8 && game.story.juno.race === -1));
  check('no errors with Juno', !errors.length, errors.join('\n').slice(0, 600)); await context.close();
  }

  // the runs with a rule of their own: that each can be done, by slow thumbs too, and that each can go wrong
  async function missionsTest() {
  const page = await open({ viewport: { width: 844, height: 390 } }); await page.addScriptTag({ path: path.join(__dirname, 'pilot.js') }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; game.input.view.requestPointerLock = () => {}; document.body.classList.add('playing'); document.getElementById('title').hidden = true; });
  const snap = async (name) => { if (!out) return; await page.evaluate(() => { for (let i = 0; i < 2; i++) game.draw(); }); await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 90, timeout: 60000 }); };
  const tail = (keep) => page.evaluate(async (keep) => { const { story: S, jobs: J, world: w, people: P } = game, c = S.chapters.find((k) => k.id === 'tail'); while (S.open) S.next(); J.drop(); await S.begin(c); while (S.open) S.next(); const R = { keep, solid: 0, said: new Set(), notes: new Set() }; const e = stalk(c, () => { const p = P.list.find((q) => q.led); if (p) { if (w.isSolid(p.x, p.z, w.height(p.x, p.z) + 1)) R.solid++; R.notes.add(J.missions.now.note); const t = document.getElementById('say'); if (!t.hidden) R.said.add(t.firstElementChild.textContent); } return false; }, keep); for (let t = 0; t < 300 && !S.open; t++) game.step(1 / 60); return { ...R, said: [...R.said], notes: [...R.notes], done: e?.done, why: e?.why, time: e && Math.round(e.time), left: P.list.some((q) => q.led) || J.missions.light.visible, first: document.querySelector('#talk p').textContent }; }, keep);
  const back = await tail(50); check('Harker can be followed from well back', back.done && !back.solid && !back.left && back.said.some((t) => /Shredded/.test(t)) && back.notes.includes('He’s looking round'), JSON.stringify(back));
  const near = await tail(6), still = await tail(1e9); check('he sees someone on his heels, and is lost by someone who waits', !near.done && near.why === 'He saw you' && /rooftops/.test(near.first) && !still.done && still.why === 'You lost him' && !near.left && !still.left, JSON.stringify([near.why, near.time, still.why, still.time]));
  const above = await page.evaluate(async () => { const { story: S, jobs: J, hero: h, world: w } = game, c = S.chapters.find((k) => k.id === 'tail'); while (S.open) S.next(); J.drop(); await S.begin(c); while (S.open) S.next(); let most = 0, open = 0; const e = stalk(c, () => { const n = J.missions.now; if (n?.goal) { h.place(n.goal.x + 5, n.goal.y + 14, n.goal.z + 5); most = Math.max(most, n.meter); open++; } return false; }, 1e9); return [e?.done, most, open > 1000]; }); check('he never looks up', above[0] && !above[1] && above[2], JSON.stringify(above));
  const roofs = (late) => page.evaluate(async (late) => { const { story: S, jobs: J } = game, c = S.chapters.find((k) => k.id === 'roofs'); while (S.open) S.next(); J.drop(); await S.begin(c); while (S.open) S.next(); const y = Math.round(game.hero.pos.y - game.world.height(game.hero.pos.x, game.hero.pos.z)); let most = 0; const e = pilot(c, () => { most = Math.max(most, J.missions.now?.meter ?? 0); return false; }, late); for (let t = 0; t < 300 && !S.open; t++) game.step(1 / 60); return { up: y, done: e?.done, why: e?.why, time: e && Math.round(e.time), most: +most.toFixed(2) }; }, late);
  const quick = await roofs(0), slow = await roofs(22); check('the roofs can be crossed, with slow thumbs too', quick.done && slow.done && quick.up > 6, JSON.stringify([quick, slow]));
  const street = await page.evaluate(async () => { const { story: S, jobs: J, hero: h, put } = game, c = S.chapters.find((k) => k.id === 'roofs'); while (S.open) S.next(); J.drop(); await S.begin(c); while (S.open) S.next(); h.place(c.from.x, c.from.y, c.from.z); for (let i = 0; i < 30; i++) game.step(1 / 60); put(-90, 155); let t = 0; for (; t < 1200 && !S.open; t++) game.step(1 / 60); return [t / 60, J.end.why, document.querySelector('#talk b').textContent, document.getElementById('meter').hidden]; }); check('standing about on the street does not work', street[0] > 6 && street[0] < 10 && street[1] === 'They boxed you in' && street[2] === 'Bev' && street[3], JSON.stringify(street));
  const eggs = await page.evaluate(() => { const { story: S, jobs: J, hero: h } = game, j = J.jobs.find((k) => k.id === 'eggs'), R = []; while (S.open) S.next(); for (const late of [0, 20]) { J.drop(); const e = pilot(j, () => false, late); R.push([e?.done, e?.result, e?.stamps, Math.round(e?.time)]); for (let i = 0; i < 90; i++) game.step(1 / 60); R.at(-1).push(/eggs made it/.test(document.querySelector('.sum').textContent) || e.stamps); J.close(); }
    J.drop(); J.begin(j); h.place(j.from.x, j.from.y, j.from.z); for (let i = 0; i < 10; i++) game.step(1 / 60); let falls = 0; const drop = (y) => { h.place(j.from.x, j.from.y, j.from.z); h.pos.y += y; h.grounded = false; h.air = 1; for (let i = 0; i < 200 && J.stage === 'run'; i++) game.step(1 / 60); }; drop(1.5); const small = J.missions.now.left; while (J.stage === 'run' && falls < 20) { drop(30); falls++; } return { R, small, falls, why: J.end.why }; });
  check('the eggs can be carried, survive a hop, and not a string of long falls', eggs.R.every((r) => r[0]) && eggs.small === 24 && eggs.falls > 2 && eggs.falls < 8 && eggs.why === 'Omelette', JSON.stringify(eggs));
  await page.evaluate(async () => { const { story: S, jobs: J } = game, c = S.chapters.find((k) => k.id === 'tail'); J.drop(); J.close(); await S.begin(c); while (S.open) S.next(); stalk(c, () => J.stage === 'run' && J.time > 36, 30); const g = J.goal, h = game.hero; game.follow.yaw = Math.atan2(g.x - h.pos.x, g.z - h.pos.z); game.step(1 / 60); }); await snap('mission-tail');
  await page.evaluate(async () => { const { story: S, jobs: J } = game, c = S.chapters.find((k) => k.id === 'roofs'); J.drop(); await S.begin(c); while (S.open) S.next(); pilot(c, () => J.stage === 'run' && J.time > 9); }); await snap('mission-roofs');
  await page.evaluate(() => { const { jobs: J } = game; J.drop(); pilot(J.jobs.find((k) => k.id === 'eggs'), () => J.stage === 'run' && J.time > 16); }); await snap('mission-eggs');
  check('no errors in the missions', !page.errors.length, page.errors.join('\n').slice(0, 600)); await page.context().close();
  }

  async function dronesTest() {
  const page = await open({ viewport: { width: 480, height: 270 } }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(() => {
    const { hero: h, world: w, input: I, step, put, follow, drones: D, story, style, jobs: J, surprises: S } = game, R = { places: [], inside: [] }; I.enabled = true; const go = (n, f) => { for (let i = 0; i < n; i++) { if (f?.(i) === false) return i; step(1 / 60); } return n; }, flock = () => D.flock.filter((d) => d.on);
    D.rest = 1; go(120); R.early = !!D.hunt; story.done = 2; D.rest = 1; go(120); R.come = [!!D.hunt, flock().length]; D.stop();
    // they turn up almost anywhere, and never fly through a wall while the hero runs about
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const p of game.PLACES) { put(p[1], p[2], p[3]); go(20); if (!D.start({ keen: 0 })) { R.places.push(p[0]); continue; } let yaw = rnd() * 6, all = 0, bad = 0; go(900, (i) => { if (i % 60 === 0) { yaw += (rnd() - 0.5) * 2; I.touch.swing = !I.touch.swing; if (I.touch.swing) I.presses.add('Swing'); I.keys = new Set(['KeyW', 'ShiftLeft']); } follow.yaw = yaw; for (const d of flock()) { all++; if (w.isSolid(d.pos.x, d.pos.z, d.pos.y)) bad++; if (!d.pos.toArray().every(Number.isFinite)) bad += 1e6; } }); R.inside.push([p[0], bad, all]); I.release(); D.stop(); }
    // standing in the open: they close in, then jam the cuffs
    put(56, -28); I.keys.clear(); go(20); D.start(); let took = 0; const near = []; took = go(1500, () => { if (D.hunt) near.push(D.hunt.near); return !!D.hunt; }) / 60; const wait = h.gear.wait; I.presses.add('Swing'); I.touch.swing = true; go(30); const dead = !h.gear.line; go(150); R.jam = [+took.toFixed(1), Math.round(Math.min(...near)), wait > 2, dead, !!h.gear.line]; I.release(); go(400); R.gone = flock().length;
    // out of sight for a few seconds, and they are lost; a dive blinds them; a flip shakes the lock
    put(56, -28); go(20); D.start(); go(120); const t0 = style.total; let hid = 0; h.place(56, h.pos.y, 260); D.flock.forEach((d) => { d.look = 0; }); go(600, () => { if (D.hunt && !D.hunt.seen) hid++; return !!D.hunt; }); R.lost = [!D.hunt, style.total - t0, hid > 60];
    put(56, -28); go(20); D.start(); go(60); D.hunt.lock = 0.5; h.pos.y += 60; h.grounded = false; h.air = 1; h.vel.set(0, 0, -12); D.heard('trick'); const flip = D.hunt.lock; I.presses.add('Trick'); I.touch.trick = true; go(35); R.dive = [+flip.toFixed(2), D.hunt.seen, D.hunt.blind > 0]; I.release(); D.stop();
    // a new player: slow thumbs, and a bit off. Swinging hard, diving and ducking under an awning must nearly always work
    const rolls = () => { const q = []; return () => { const l = h.gear.line; q.push([!!l, h.vel.y, h.grounded, h.gear.age]); const [L, vy, g, age] = q.length > 21 ? q.shift() : q[0], T = I.touch; if (!T.swing && !L && (g || vy < -4)) { I.presses.add('Swing'); T.swing = true; } else if (T.swing && L && ((vy > 3 && age > 0.6) || age > 2.6)) T.swing = false; else if (T.swing && !l && rnd() < 0.01) T.swing = false; }; }, awn = game.data.awnings.map((v) => v.map((q) => q / 10)).map((v) => [(v[0] + v[2] + v[4]) / 2, (v[1] + v[3] + v[5]) / 2]);
    R.novice = { swing: [], dive: [], awning: [] }; for (const kind of Object.keys(R.novice)) for (const [x, z, y] of [[-215, 560, 3.14], [56, 90, 3.05], [-107, 600, 3.09], [115, 300, 3.05], [-205, 330, 3.1]]) { put(x, z, 0, y); I.release(); go(20); let how = null, hold = 0; const s = rolls(), to = awn.reduce((b, v) => (Math.hypot(v[0] - x, v[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? v : b)); D.start({ over: (k) => { how = k; } });
      go(60 * 60, (i) => { if (kind === 'awning') { const d = Math.hypot(to[0] - h.pos.x, to[1] - h.pos.z); follow.yaw = Math.atan2(to[0] - h.pos.x, to[1] - h.pos.z); I.keys = new Set(d > 1 ? ['KeyW', 'ShiftLeft'] : []); } else { I.keys = new Set(['KeyW', 'ShiftLeft']); if (kind === 'dive' && hold > 0) I.touch.trick = --hold > 0; else if (kind === 'dive' && i > 120 && !h.gear.line && !h.grounded && h.vel.y < 2 && h.pos.y - w.floorAt(h.pos.x, h.pos.z, h.pos.y) > 12) { I.presses.add('Trick'); I.touch.trick = true; I.touch.swing = false; hold = 50; } else s(); } return !how; }); R.novice[kind].push(how); I.release(); D.stop(); }
    const a = game.data.awnings.map((v) => v.map((q) => q / 10)).find(([ax, az, bx, bz]) => Math.hypot(ax, az) < 300 && Math.hypot(bx - ax, bz - az) > 12), px = (a[0] + a[2] + a[4]) / 2, pz = (a[1] + a[3] + a[5]) / 2; h.place(px, w.floorAt(px, pz, w.height(px, pz) + 1), pz, 0); R.cover = [D.covered]; put(56, -28); R.cover.push(D.covered);
    // one thing at a time, and a courier run is left alone
    put(56, -28); go(20); S.rest = 0.5; D.start(); go(90); R.alone = !S.now; J.begin(J.jobs[1]); go(2); R.run = !D.hunt; D.rest = 0; go(200); R.quiet = !D.hunt; J.drop(); return R;
  });
  check('drones come only once Eddie has met Meridian', !r.early && r.come[0] && r.come[1] === 2, JSON.stringify([r.early, r.come])); check('they can find him almost anywhere', r.places.length <= 2, r.places.join()); check('drones stay out of walls', r.inside.every((p) => p[1] < p[2] * 0.02), JSON.stringify(r.inside));
  check('a long look jams the cuffs for two seconds', r.jam[0] > 8 && r.jam[0] < 25 && r.jam[1] > 4 && r.jam[2] && r.jam[3] && r.jam[4] && !r.gone, JSON.stringify([r.jam, r.gone])); check('staying out of sight loses them and pays', r.lost[0] && r.lost[1] === 300 && r.lost[2], JSON.stringify(r.lost)); check('a flip shakes the lock and a dive blinds them', r.dive[0] < 0.4 && !r.dive[1] && r.dive[2], JSON.stringify(r.dive));
  check('a new player can get away by swinging, diving or taking cover', Object.values(r.novice).every((l) => l.filter((k) => k === 'lost').length >= l.length - 1), JSON.stringify(r.novice));
  check('an awning hides him and the open street does not', r.cover[0] && !r.cover[1], JSON.stringify(r.cover)); check('they come alone, and leave courier runs in peace', r.alone && r.run && r.quiet, JSON.stringify([r.alone, r.run, r.quiet])); check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function desktop() {
  const page = await open({ viewport: { width: 960, height: 540 } });
  await page.click('#play');
  await page.keyboard.down('w'); 
  check('W walks in the real loop', await page.waitForFunction(() => Math.hypot(game.hero.pos.x - 56, game.hero.pos.z + 28) > 0.5, null, { timeout: 20000 }).then(() => true, () => false)); // software rendering can be very slow
  await page.keyboard.up('w');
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
      for (let k = 0; k < 25; k++) {
        hold('KeyW', 'ShiftLeft', ...(rnd() < 0.3 ? ['KeyD'] : [])); follow.yaw += (rnd() - 0.5) * 2.4; if (rnd() < 0.5) input.presses.add('Space');
        for (let i = 0; i < 60; i++) {
          step(1 / 30); R.frames++; reach = Math.max(reach, hero.pos.distanceTo(a));
          if (!hero.pos.toArray().every(Number.isFinite) || hero.pos.y < world.height(hero.pos.x, hero.pos.z) - 1 && world.isLand(hero.pos.x, hero.pos.z)) R.inside.push([p[0], 'fell', ...hero.pos.toArray()]);
          if (world.isSolid(hero.pos.x, hero.pos.z, hero.pos.y + 0.9)) R.inside.push([p[0], ...hero.pos.toArray().map((v) => +v.toFixed(1))]);
          const c = follow.camera.position; if (world.isSolid(c.x, c.z, c.y)) R.camera++;
        }
      }
      R.stuck.push([p[0], Math.round(reach), a.toArray().map((v) => Math.round(v))]);
    }
    hold(); let wx = 519; while (world.isLand(wx, -1012)) wx -= 2; wx -= 8; put(519, -1012); run(0.2); hero.pos.set(wx, 3, -1012); hero.grounded = false; run(3); R.water = [world.isLand(wx, -1012), hero.pos.y, world.isLand(hero.pos.x, hero.pos.z)];
    // hills: known high and low spots, and feet that follow the slope the whole way
    R.hills = Object.fromEntries(Object.entries({ quay: [60, -640], observatory: [-425, -910], wynyard: [-330, -170], hydePark: [155, 420], georgeKing: [-225, 130], macquarie: [290, -250] }).map(([k, [x, z]]) => [k, +(world.height(x, z) + 1.6).toFixed(1)]));
    put(-35, -189); run(0.5); R.lift = 0; R.climb = [hero.pos.y, hero.pos.y]; hold('KeyW'); for (let i = 0; i < 1500; i++) { follow.yaw = 1.137; step(1 / 30); const p = hero.pos; if (hero.grounded) R.lift = Math.max(R.lift, Math.abs(p.y - world.floorAt(p.x, p.z, p.y + 0.3))); R.climb = [Math.min(R.climb[0], p.y), Math.max(R.climb[1], p.y)]; }
    R.wharf = [[110, -748], [156, -741], [254, -731]].map(([x, z]) => { hold(); put(x, z); run(0.3); hold('KeyW'); let low = 9; for (let i = 0; i < 600 && hero.pos.z > z - 19; i++) { follow.yaw = Math.PI + 0.14; step(1 / 30); low = Math.min(low, hero.pos.y); } return [Math.round(hero.pos.z - z), +low.toFixed(1)]; }); hold();
    const t = performance.now(); put(56, -28); hold('KeyW', 'ShiftLeft'); for (let i = 0; i < 600; i++) step(dt); R.cost = (performance.now() - t) / 600; hold();
    return R;
  });
  check('walking speed', r.walk > 1.2 && r.walk < 2.2, r.walk.toFixed(2) + ' m/s'); check('running speed', r.run > 7 && r.run < 11, r.run.toFixed(2) + ' m/s');
  check('D goes right', r.right > 0.2, r.right.toFixed(2)); check('jump height', r.jump > 1.5 && r.jump < 3 && r.landed, r.jump.toFixed(2) + ' m');
  check('never inside a building', r.inside.length === 0, `${r.inside.length} of ${r.frames} ${JSON.stringify(r.inside.slice(0, 4))}`);
  check('camera stays out of walls', r.camera < r.frames * 0.01, `${r.camera} of ${r.frames}`);
  check('can leave every place', r.stuck.every((s) => s[1] > 20), JSON.stringify(r.stuck)); check('falling in the harbour returns you to land', !r.water[0] && r.water[1] > -2 && r.water[2], JSON.stringify(r.water));
  check('hills are where they should be', r.hills.quay < 5 && r.hills.observatory > 32 && r.hills.macquarie > r.hills.quay + 12, JSON.stringify(r.hills)); check('feet follow the slope', r.lift < 0.35 && r.climb[1] - r.climb[0] > 4, JSON.stringify([r.lift, r.climb]));
  check('gangways lead onto the wharves', r.wharf.every(([d, low]) => d < -18 && low > -0.6), JSON.stringify(r.wharf));
  console.log('     movement cost', r.cost.toFixed(3), 'ms a step');

  await page.evaluate(() => { game.input.presses.add('KeyM'); game.step(0.016); });
  check('map opens', await page.isVisible('#map')); if (out) await page.screenshot({ path: `${out}/map.jpg` });
  await page.dispatchEvent('text=Town Hall', 'click'); // a real click can wait forever for a frame, because the loop is stopped
  check('travel works', await page.evaluate(() => Math.hypot(game.hero.pos.x + 304, game.hero.pos.z - 690) < 60) && !(await page.isVisible('#map')));
  await page.evaluate(() => { for (let i = 0; i < 30; i++) game.step(0.016); for (let i = 0; i < 3; i++) game.draw(); }); if (out) await page.screenshot({ path: `${out}/townhall.jpg` });
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();

  }

  async function trafficTest() {
  const page = await open({ viewport: { width: 480, height: 270 } });
  const c = await page.evaluate(() => {
    const { traffic: T, people: P, world, step, put, PLACES, hero } = game, R = { cars: 0, people: 0, off: 0, wall: 0, road: 0, crash: 0, still: 0, tram: 0, float: 0, n: 0, m: 0, ferry: [], through: 0 }; let ms = 0, steps = 0;
    for (let s = 0; s < T.ferryPath.length; s += 5) { const [x, z] = T.ferryPath.point(s), [a, b] = T.ferryPath.point(s + 5), h = Math.atan2(a - x, b - z); for (const [f, r] of [[20, 0], [-20, 0], [10, 5], [-10, 5], [10, -5], [-10, -5]]) { const X = x + Math.sin(h) * f + Math.cos(h) * r, Z = z + Math.cos(h) * f - Math.sin(h) * r; if (world.isLand(X, Z) || world.isSolid(X, Z, 0)) { R.ferry.push([Math.round(x), Math.round(z)]); break; } } }
    for (const p of [PLACES[1], PLACES[9], PLACES[2]]) {
      put(p[1], p[2]);
      for (let k = 0; k < 60 * 40; k++) {
        const t = performance.now(); step(1 / 60); ms += performance.now() - t; steps++;
        if (k % 60 || k < 300) continue;
        const cars = T.cars.filter((c) => c.path && Math.hypot(c.x - hero.pos.x, c.z - hero.pos.z) < 260), people = P.list.filter((q) => q.x < 1e5);
        R.cars = Math.max(R.cars, cars.length); R.people = Math.max(R.people, people.length); R.n += cars.length; R.m += people.length;
        for (const t of T.tramParts()) if (world.isSolid(t.x, t.z) || world.kind(t.x, t.z) === 'water') R.tram++;
        for (const c of cars) { if (world.isSolid(c.x, c.z)) R.off++; if (c.v < 0.2) R.still++; for (const o of cars) if (o.id > c.id && Math.hypot(o.x - c.x, o.z - c.z) < 1.7) R.crash++; if (Math.hypot(c.x - hero.pos.x, c.z - hero.pos.z) < 1) R.through++; }
        for (const q of people) { if (world.isSolid(q.x, q.z)) R.wall++; if (world.kind(q.x, q.z) !== 'path') R.road++; }
      }
    }
    for (const l of T.trams) for (let s = 0; s < l.path.length; s += 2) { const [x, z] = l.path.point(s); if (world.isSolid(x, z)) R.tram++; } R.halts = T.trams.map((l) => l.stops.length);
    R.cost = ms / steps; return R;
  });
  check('traffic and people appear', c.cars > 15 && c.people > 30, `${c.cars} vehicles, ${c.people} people`); check('people stay on the footpath', c.wall + c.road === 0, JSON.stringify([c.wall, c.road, c.m]));
  check('vehicles stay on the road and apart', c.off === 0 && c.crash < c.n * 0.01 && c.still < c.n * 0.35 && !c.through, JSON.stringify(c)); check('nothing stands on the tram line', c.tram === 0 && c.halts.every((h) => h > 2), JSON.stringify([c.tram, c.halts])); check('ferries stay in the water', !c.ferry.length, JSON.stringify(c.ferry)); console.log('     full step cost', c.cost.toFixed(2), 'ms');

  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function swingTest() {
  const page = await open({ viewport: { width: 640, height: 360 } });
  const r = await page.evaluate(() => {
    const { hero: h, world: w, input: I, step, put, follow } = game, up = () => h.pos.y - w.height(h.pos.x, h.pos.z), R = { runs: [], loose: 0, inside: 0, out: 0, lines: 0 }; I.enabled = true;
    const flat = () => Math.hypot(h.vel.x, h.vel.z), [x0, z0, x1, z1] = w.bounds;
    // a simple pilot: grab when falling, let go on the way up
    for (const [name, x, z, yaw] of [['George', -215, 560, 3.09], ['Pitt', -107, 600, 3.09], ['Castlereagh', 8, 250, 3.05], ['Elizabeth', 115, 300, 3.05], ['Mall', -96, 340, 3.09]]) {
      put(x, z, 0, yaw); for (let i = 0; i < 20; i++) step(1 / 60); I.keys = new Set(['KeyW', 'ShiftLeft']); const from = h.pos.clone(); let had = null, lines = 0;
      for (let i = 0; i < 600; i++) {
        follow.yaw = yaw; if (h.grounded) I.touch.swing = false; const l = h.gear.line;
        if (!I.touch.swing && (h.grounded || (h.vel.y < -3 && up() < 45))) { I.presses.add('Swing'); I.touch.swing = true; }
        else if (l && h.vel.y > 5 && (h.pos.x - l.pivot.x) * Math.sin(h.heading) + (h.pos.z - l.pivot.z) * Math.cos(h.heading) > l.length * 0.45) I.touch.swing = false;
        step(1 / 60);
        const n = h.gear.line; if (n && n !== had) { lines++; const a = n.anchor, m = n.normal; if (!w.isSolid(a.x - m.x * 0.05, a.z - m.z * 0.05, a.y - 0.05)) R.loose++; } had = n;
        if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9)) R.inside++; if (h.pos.x < x0 || h.pos.x > x1 || h.pos.z < z0 || h.pos.z > z1 || up() < -3) R.out++;
      }
      R.lines += lines; R.runs.push([name, Math.round(h.pos.distanceTo(from) / 10), lines]); I.touch.swing = false; I.keys.clear();
    }
    // wild swinging in random directions from everywhere must stay out of walls and inside the map
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const p of game.PLACES) { put(p[1], p[2], p[3]); let yaw = rnd() * 6; for (let i = 0; i < 1200; i++) { if (i % 45 === 0) { yaw += (rnd() - 0.5) * 3; I.touch.swing = !I.touch.swing && rnd() < 0.9; if (I.touch.swing) I.presses.add('Swing'); I.keys = new Set(rnd() < 0.8 ? ['KeyW', 'ShiftLeft'] : ['KeyA']); } follow.yaw = yaw; step(1 / 30); if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9)) R.inside++; if (!h.pos.toArray().every(Number.isFinite) || (h.pos.y < 40 && (h.pos.x < x0 || h.pos.x > x1 || h.pos.z < z0 || h.pos.z > z1)) || (up() < -3 && w.isLand(h.pos.x, h.pos.z))) R.out++; } }
    I.touch.swing = false; I.keys.clear();
    // Space in the air fires a line too, and speed carries over when it is let go
    put(-107, 600, 0, 3.09); for (let i = 0; i < 20; i++) step(1 / 60); follow.yaw = 3.09; I.keys = new Set(['KeyW', 'ShiftLeft', 'Space']); I.presses.add('Space'); for (let i = 0; i < 14; i++) step(1 / 60); I.keys.delete('Space'); step(1 / 60); I.keys.add('Space'); I.presses.add('Space'); step(1 / 60); R.space = !!h.gear.line;
    for (let i = 0; i < 300 && !(h.vel.y > 5 && i > 60); i++) { follow.yaw = 3.09; step(1 / 60); } const v = flat(); I.keys.delete('Space'); for (let i = 0; i < 20; i++) step(1 / 60); R.keep = [v, flat()];
    I.keys.clear(); put(56, -28); h.pos.y += 150; h.grounded = false; for (let i = 0; i < 700 && !h.grounded; i++) step(1 / 60); R.drop = [h.grounded, up()];
    return R;
  });
  check('swings along every main street', r.runs.every(([, v, n]) => v > 12 && n > 3), JSON.stringify(r.runs)); check('strands only stick to real walls', r.lines > 20 && !r.loose, `${r.lines} lines, ${r.loose} loose`);
  check('never through a wall or off the map', !r.inside && !r.out, JSON.stringify([r.inside, r.out])); check('Space works as the grapple in the air', r.space); check('speed carries on after letting go', r.keep[0] > 12 && r.keep[1] > r.keep[0] * 0.9, JSON.stringify(r.keep));
  check('a long fall ends in a safe landing', r.drop[0] && Math.abs(r.drop[1]) < 0.5, JSON.stringify(r.drop)); check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  // an iPhone closes the page when it asks for too much: count what goes to the graphics chip
  async function outfitsTest() {
  const c = await browser.newContext({ viewport: { width: 1100, height: 700 } }), page = await c.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => { if (localStorage.getItem('harbourlight.gear')) return; localStorage.setItem('harbourlight.gear', JSON.stringify({ spent: 2000, up: { reach: 1 }, own: ['grey', 'navy'], wear: 'navy', rivets: [1, 2], read: 0 })); localStorage.setItem('harbourlight.story', '5'); }); // a save from when the rewards were dyed hoodies
  await page.goto(url); await page.waitForFunction('window.ready', null, { timeout: 60000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; game.surprises.rest = 1e9; game.begin(); });
  const old = await page.evaluate(() => { const G = game.rewards; G.sheet(); const has = (id) => { const b = document.querySelector(`[data-gear=${id}]`); return b ? !b.disabled : null; }; return [G.data.wear, G.cloth.color.b > G.cloth.color.r, has('navy'), has('orange'), has('black'), has('rigger'), has('rivets'), G.data.rivets.length, G.data.spent].join(); });
  check('hoodies someone already had are still theirs', old === 'navy,true,true,true,,true,false,2,2000', old);
  const r = await page.evaluate(async () => {
    const { hero: h, wardrobe: W, rewards: G, step, input: I, put, story, renderer } = game, R = { wore: [], bad: [], low: 9 }, ids = [...document.querySelectorAll('.job.fit')].map((b) => b.dataset.gear), v = new (h.pos.constructor)(), geometries = new Set(); G.jobs.close();
    const point = (o, i) => o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
    for (const id of ids) {
      if (!await W.wear(id)) { R.bad.push(`${id} did not load`); continue; } R.wore.push(id); put(-107, 600, 0, 3.09); I.keys = new Set(['KeyW', 'ShiftLeft']); game.follow.yaw = 3.09;
      for (let k = 0; k < 90; k++) { step(1 / 60); if (k < 60 || k % 6) continue; h.root.updateMatrixWorld(true); for (const o of W.worn) { const n = o.geometry.attributes.position.count; for (let i = 0; i < n; i += 97) { point(o, i); if (!(v.distanceTo(h.pos) < 2.6)) { R.bad.push(`${id} flies off at a run`); i = n; } } } } // everything stays on him
      I.keys.clear(); if (W.worn.some((o) => o.skeleton !== W.own.skin.skeleton)) R.bad.push(`${id} has a skeleton of its own`);
    }
    // Juno keeps her own jacket whatever Eddie wears, and Eddie keeps his
    await W.wear('rivets'); const juno = await story.ui.rival(); let extra = 0, hidden = 0; juno.traverse((o) => { if (o.isMesh) { extra += !!o.userData.outfit; hidden += !!o.name && !o.visible; } }); R.juno = [extra, hidden, W.worn.length > 3 && W.worn.every((o) => o.parent), W.own.hoodie.visible].join();
    // the last one picked wins, however fast
    const both = await Promise.all([W.wear('buster'), W.wear('bondi')]); R.last = [...both, W.on].join(); await W.wear('grey'); R.back = [W.worn.length, Object.values(W.own).every((o) => o.visible), W.own.hair.geometry === W.hair].join(); return R;
  });
  check('every outfit loads, and stays on at a run', r.wore.length === 9 && !r.bad.length, JSON.stringify([r.wore, r.bad])); check('Juno never wears Eddie’s clothes', r.juno === '0,0,true,false', r.juno); check('the last outfit picked is the one worn', r.last === 'false,true,bondi', r.last); check('the hoodie comes back whole', r.back === '0,true,true', r.back);
  await page.route('**/paddys.glb*', (q) => q.abort()); const lost = await page.evaluate(async () => { const G = game.rewards; game.style.total = 30000; G.sheet(); document.querySelector('[data-gear=paddys]').click(); for (let i = 0; i < 100 && G.changing; i++) await new Promise((f) => setTimeout(f, 30)); return [G.data.wear, G.data.own.includes('paddys'), game.wardrobe.on, G.data.spent].join(); }); check('an outfit that fails to load is still his, and he keeps what he had on', lost === 'navy,true,grey,4000', lost);
  const won = await page.evaluate(() => { const G = game.rewards; G.jobs.close(); G.jobs.drop(); G.data.own = ['grey']; game.put(56, -28); let said = ''; for (let i = 0; i < 700; i++) { game.step(1 / 60); const t = document.getElementById('say').textContent; if (/New outfit/.test(t)) said = t; } return [/Nell’s work gear/.test(said), G.data.own.includes('rigger')].join(); }); check('an earned outfit is announced', won === 'true,true', won);
  if (out) { await page.evaluate(() => game.rewards.sheet()); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/outfits-sheet.jpg` }); }
  check('no page errors', !errors.length, errors.join('\n')); await page.close();
  }
  async function effectsTest() { // the second drawing for the harbour's mirror happens only by the water, blur can be switched off, and landing throws up dust
    const page = await open({ viewport: { width: 480, height: 270 } }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; game.begin(); });
    const r = await page.evaluate(async () => {
      const { lens, put, step, draw, specks, hero } = game, out = {}, look = async (x, z, h) => { put(x, z, 0, h); lens.seen = 0; for (let i = 0; i < 30; i++) { step(1 / 60); draw(); lens.renderer.getContext().finish(); if (i % 3 === 0) await new Promise((r) => setTimeout(r, 5)); } return lens.mirrored.value; };
      out.quay = await look(519, -1012, 2.5); out.street = await look(56, 90, 3.03); const at = specks.next; hero.vel.set(0, 0, 0); hero.on('land', 0.8); out.dust = specks.next - at;
      lens.first = false; const go = (on) => { lens.blur = on; lens.at = performance.now() - 16; lens.last.copy(game.follow.camera.position).x += 0.6; lens.render(game.scene, game.follow.camera); return lens.u.uBlur.value; }; out.blur = [go(true), go(false)]; lens.blur = true; return out; });
    check('the harbour mirrors the city by the water, and costs nothing in the streets', r.quay > 0.5 && r.street === 0, JSON.stringify(r)); check('a landing throws up dust', r.dust > 10, String(r.dust)); check('speed blurs the picture, unless that is switched off', r.blur[0] > 0.1 && r.blur[1] === 0, String(r.blur));
    await page.evaluate(() => document.getElementById('blur').click()); await page.reload(); await page.waitForFunction('window.ready', null, { timeout: 90000 }); check('the choice about blur is kept', await page.evaluate(() => game.lens.blur === false && document.getElementById('blur').getAttribute('aria-pressed') === 'false')); check('no effects errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function memoryTest() {
  const c = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }), page = await c.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => { localStorage.setItem('harbourlight.gear', JSON.stringify({ spent: 2000, up: {}, own: ['grey', 'rigger'], wear: 'rigger', rivets: [], read: 0, kept: true })); // in one of the heaviest outfits
    const P = WebGL2RenderingContext.prototype, used = window.used = { textures: 0, meshes: 0 }, wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { f(...a); return o.apply(this, a); }; }, size = { 34842: 8, 33321: 1, 33323: 2, 33325: 2, 34836: 16, 37808: 1, 37840: 1 }; // the last two are packed
    wrap('texStorage2D', (t, l, f, w, h) => { for (let i = 0; i < l; i++) used.textures += Math.max(1, w >> i) * Math.max(1, h >> i) * (size[f] ?? 4); }); wrap('texStorage3D', (t, l, f, w, h, d) => { for (let i = 0; i < l; i++) used.textures += Math.max(1, w >> i) * Math.max(1, h >> i) * d * (size[f] ?? 4); });
    wrap('texImage2D', (...a) => { if (a.length === 9 && !a[8]) used.textures += a[3] * a[4] * (size[a[2]] ?? 4); }); wrap('bufferData', (t, d) => { used.meshes += typeof d === 'number' ? d : d.byteLength; });
  });
  await page.goto(url); await page.waitForFunction('window.ready', null, { timeout: 90000 }); const mb = await page.evaluate(() => { window.requestAnimationFrame = () => 0; return [...[used.textures, used.meshes].map((v) => Math.round(v / 1e6)), game.wardrobe.on]; });
  check('a phone is asked for under 200 MB of graphics memory, outfit included', mb[0] + mb[1] < 200 && mb[2] === 'rigger', `textures ${mb[0]} MB, meshes ${mb[1]} MB`);
  const kept = await page.evaluate(() => { let packed = 0; const big = [], seen = new Set(); game.scene.traverse((o) => { for (const m of [o.material].flat()) { const t = m?.map; if (!t || seen.has(t)) continue; seen.add(t); if (t.isCompressedTexture) packed++; else if (t.image.width * t.image.height > 1e5) big.push(m.name); } }); return [packed, big]; });
  check('big pictures are packed', kept[0] > 14 && !kept[1].length, JSON.stringify(kept));
  await page.goto(url + '?unpacked'); await page.waitForFunction('window.ready', null, { timeout: 90000 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; }); // a phone that can't pack
  const r = await page.evaluate(async () => {
    const { heal } = await import(stamped('./src/lean.js').replace('./src', new URL('./src', location.href).href)), R = game.quality.renderer, gl = R.getContext(), set = new Set(); game.scene.traverse((o) => { for (const m of [o.material].flat()) if (m?.map?.generateMipmaps) set.add(m.map); }); const list = [...set], first = heal(R, list); while (gl.getError());
    for (const t of list) { gl.bindTexture(gl.TEXTURE_2D, R.properties.get(t).__webglTexture); for (let l = 1, w = t.image.width >> 1, h = t.image.height >> 1; w || h; l++, w >>= 1, h >>= 1) gl.texSubImage2D(gl.TEXTURE_2D, l, 0, 0, Math.max(1, w), Math.max(1, h), gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(Math.max(1, w) * Math.max(1, h) * 4)); }
    R.state.reset(); const wiped = gl.getError(), mended = heal(R, list), left = heal(R, list); return [first, list.length, wiped, mended, left, gl.getError()];
  });
  check('textures that lost their smaller copies are mended', r[0] === 0 && r[1] > 8 && r[3] === r[1] && r[4] === 0 && !r[5], JSON.stringify(r)); check('no memory errors', !errors.length, errors.join('\n')); await c.close();
  }

  // every chapter from its button on the job sheet to its last line of talk
  async function storyTest() {
  const page = await open({ viewport: { width: 1280, height: 720 } }); await page.addScriptTag({ path: path.join(__dirname, 'pilot.js') });
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; game.input.view.requestPointerLock = () => {}; document.body.classList.add('playing'); document.getElementById('title').hidden = true; });
  const snap = async (name) => { if (!out) return; await page.evaluate(() => { for (let i = 0; i < 2; i++) game.draw(); }); await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 90, timeout: 60000 }); };
  const talk = async () => { const said = []; while (await page.evaluate(() => game.story.open)) { said.push(await page.textContent('#talk p')); await page.evaluate(() => { const S = game.story; S.since = 0; document.querySelector(S.asked ? '.picks button' : '#talk button').click(); }); if (said.length > 20) break; } return said.length; };
  await page.evaluate(() => { game.jobs.sheet(); }); check('the job sheet offers the first chapter', await page.evaluate(() => /Story 1 of 8/.test(document.querySelector('[data-chapter]').textContent))); await snap('story-sheet');
  const n = await page.evaluate(() => game.story.chapters.length);
  for (let i = 0; i < n; i++) {
    let before, r, after; for (let go = 0; go < 3 && !r?.done; go++) { // the pilot may lose a race to Juno by a wrong turn; like a player, it can go again, starting a moment later
    if (go) await page.evaluate(() => { game.jobs.close(); game.jobs.drop(); }); await page.evaluate((i) => { game.jobs.sheet(); document.querySelector(`[data-chapter="${i}"]`).click(); }, i); await page.waitForFunction(() => game.story.open, null, { timeout: 30000 }); if (i === 2) await snap('story-talk');
    before = await talk(); r = await page.evaluate(([i, go]) => {
      const c = game.story.chapters[i], { hero: h, world: w, story: S } = game, near = Math.hypot(h.pos.x - c.from.x, h.pos.z - c.from.z), R = { near: +near.toFixed(1), spots: [c.from, ...c.stops].filter((p) => w.isSolid(p.x, p.z, p.y + 1)).length, inside: 0, lead: [], swung: false, shown: false }; let k = 0; for (let t = 0; t < go * 31; t++) game.step(1 / 60);
      const e = (c.rule === 'tail' ? stalk : pilot)(c, (t, J) => { if (h.gear.line) R.swung = true; if (S.rival?.on && J.stage === 'run') { const p = S.rival.hero.pos; R.shown = true; if (p.y < 250 && w.isSolid(p.x, p.z, p.y + 1)) R.inside++; if (k++ % 300 === 0) R.lead.push(Math.round(S.lead)); } return false; });
      for (let t = 0; t < 400 && !S.open; t++) game.step(1 / 60); return { ...R, id: c.id, done: e?.done, time: e && +e.time.toFixed(1), limit: c.par[2], unarmed: !!c.unarmed, rival: !!(c.rival ?? c.mate), saved: S.done, kept: localStorage.getItem('harbourlight.story'), open: S.open, locked: !!h.gear.locked, hidden: !S.rival?.on };
    }, [i, go]); after = r.done ? await talk() : 0; }
    check(`chapter ${i + 1} can be finished and is saved`, r.done && !r.spots && r.near < 8 && r.saved === i + 1 && r.kept === String(Math.min(i + 1, i === 7 ? 5 : 4)) && before > 1 && after > 3 && !r.locked && r.hidden && (r.swung !== r.unarmed || r.id === 'tail') && r.shown === r.rival, JSON.stringify(r)); if (r.rival) check('Juno stays out of the walls', r.inside < 6, String(r.inside));
  }
  await page.evaluate(() => { game.jobs.sheet(); }); check('a finished story can be replayed', await page.evaluate(() => document.querySelectorAll('details [data-chapter]').length === 8)); await snap('story-done');

  const lost = await page.evaluate(async () => { const S = game.story, c = S.chapters[2], h = game.hero; await S.begin(c); while (S.open) S.next(); h.place(c.from.x, c.from.y, c.from.z); game.input.keys.clear(); let t = 0; for (; t < 60 * 300 && !S.open; t++) game.step(1 / 60); const R = [Math.round(t / 60), document.querySelector('#talk p').textContent]; S.next(); await new Promise((f) => setTimeout(f, 200)); return [...R, S.open, game.jobs.stage]; });
  check('standing still loses the race, and it can be run again', lost[0] > 60 && lost[0] < 290 && /again/.test(lost[1]) && lost[2] && lost[3] === 'fetch', JSON.stringify(lost)); check('no errors in the story', !page.errors.length, page.errors.join('\n').slice(0, 600)); await page.context().close();
  }

  async function stuntsTest() {
  const page = await open({ viewport: { width: 480, height: 270 } }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(() => {
    const { hero: h, world: w, input: I, step, put, follow, style: S } = game, R = {}, heard = [], on = h.on; h.on = (n, k, name) => { heard.push(name ?? n); on(n, k, name); }; I.enabled = true; const flat = () => Math.hypot(h.vel.x, h.vel.z);
    const air = (up, v, x = -205, z = 330) => { put(x, z, 0, 3.05); S.reset(); h.stunts.charge = 1; h.pos.y += up; h.vel.set(...v); h.grounded = false; h.air = 0.3; h.heading = 3.05; I.keys = new Set(['KeyW', 'ShiftLeft']); I.touch.swing = I.touch.trick = false; heard.length = 0; }, go = (n, f) => { for (let i = 0; i < n; i++) { follow.yaw = 3.05; f?.(i); step(1 / 60); } }, tap = (k) => { I.presses.add(k); };
    air(30, [0, 4, -15]); tap('Trick'); go(60); R.flip = [heard.includes('Front flip'), S.sum, h.stunts.charge]; const before = S.total; I.keys.clear(); for (let i = 0; i < 900 && S.sum; i++) go(1); R.bank = [S.total - before, S.sum, JSON.parse(localStorage.getItem('harbourlight.style')).total === S.total];
    air(2.5, [0, -8, -12]); tap('Trick'); go(30); R.botch = [heard.includes('botch'), S.sum, flat() < 8];
    air(60, [0, 0, -12]); tap('Trick'); I.touch.trick = true; go(45); R.dive = [heard.includes('dive'), h.vel.y]; I.touch.trick = false; go(12); const v = flat(); I.touch.swing = true; tap('Swing'); go(2); R.caught = [heard.includes('catch'), v, flat()];
    go(10); const u = flat(), c = h.stunts.charge; tap('Tug'); go(2); R.boost = [heard.includes('boost'), u, flat(), c - h.stunts.charge]; I.touch.swing = false;
    air(18, [0, 0, -16]); const wall = w.raycast({ x: h.pos.x, y: h.pos.y + 1, z: h.pos.z }, { x: 1, y: 0, z: 0 }, 60).point.x; air(18, [4, -2, -16], wall - 1, 330); go(90, () => { if (h.stunts.wall) R.ran = (R.ran ?? 0) + 1; if (R.ran === 30) tap('Space'); }); R.wall = [heard.includes('wall'), heard.includes('leap'), R.ran];
    // every button at random, everywhere: never into a wall, under the ground or faster than the limit
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; R.inside = []; R.out = 0; R.top = 0; R.walls = 0; heard.length = 0;
    for (const p of game.PLACES) { put(p[1], p[2], p[3]); let yaw = rnd() * 6; for (let i = 0; i < 1500; i++) { if (i % 24 === 0) { yaw += (rnd() - 0.5) * 2; const k = rnd(); if (k < 0.45) { I.touch.swing = !I.touch.swing; if (I.touch.swing) tap('Swing'); } else if (k < 0.7) { I.touch.trick = !I.touch.trick; if (I.touch.trick) tap('Trick'); } else if (k < 0.8) tap('Space'); else if (k < 0.9) tap('Tug'); I.keys = new Set(rnd() < 0.85 ? ['KeyW', 'ShiftLeft'] : ['KeyA']); }
      follow.yaw = yaw; step(1 / 30); R.top = Math.max(R.top, flat()); if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9)) R.inside.push([p[0], ...h.pos.toArray().map((q) => +q.toFixed(1)), heard.slice(-3).join()]); if (!h.pos.toArray().every(Number.isFinite) || (w.isLand(h.pos.x, h.pos.z) && h.pos.y < w.height(h.pos.x, h.pos.z) - 1)) R.out++; } }
    R.kinds = [...new Set(heard)]; I.keys.clear(); I.release(); return R;
  });
  check('a flip scores and fills the boost', r.flip[0] && r.flip[1] >= 100 && r.flip[2] === 2, JSON.stringify(r.flip)); check('landing banks the points and saves them', r.bank[0] >= 100 && r.bank[1] === 0 && r.bank[2], JSON.stringify(r.bank)); check('landing mid-flip loses them', r.botch[0] && !r.botch[1] && r.botch[2], JSON.stringify(r.botch));
  check('a dive falls fast and swings out faster', r.dive[0] && r.dive[1] < -30 && r.caught[0] && r.caught[2] > r.caught[1] + 3, JSON.stringify([r.dive, r.caught])); check('a boost adds speed and costs one', r.boost[0] && r.boost[2] > Math.min(41, r.boost[1] + 5) && r.boost[3] === 1, JSON.stringify(r.boost)); check('runs along a wall and leaps off', r.wall[0] && r.wall[1] && r.wall[2] >= 30, JSON.stringify(r.wall));
  check('stunts never go through walls or the ground', !r.inside.length && !r.out && r.top < 64, JSON.stringify([r.inside.length, r.inside.slice(0, 5), r.out, r.top, r.kinds])); check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function surprisesTest() {
  const page = await open({ viewport: { width: 480, height: 270 } }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(() => {
    const { hero: h, world: w, input: I, step, put, follow, surprises: S, traffic: T, people: P, jobs: J, style } = game, R = { places: [], thief: [], tram: {}, rescue: {} }, go = (n, f) => { for (let i = 0; i < n; i++) { f?.(i); step(1 / 60); } }; I.enabled = true;
    // something can happen almost anywhere, and it starts and stops cleanly
    for (const p of game.PLACES) { put(p[1], p[2], p[3]); go(30); const got = ['thief', 'tram', 'rescue'].filter((k) => { const ok = S.begin(k); go(20); S.stop(); return ok; }); R.places.push([p[0], got.join()]); go(2); }
    R.clean = [P.list.some((p) => p.posed || p.flee), S.light.visible || S.cradle.visible || S.loot.visible || S.pad.visible, J.goal];
    for (let k = 0; k < 6; k++) { put([-205, 56, 148, -304, 0, -262][k], [330, 90, -676, 690, 0, 1500][k]); go(30); if (!S.begin('thief')) continue; const a = { x: S.goal.x, z: 0 }, from = [0, 0]; go(1); from[0] = S.goal.x; from[1] = S.goal.z; let walls = 0; go(300, () => { if (S.goal && w.isSolid(S.goal.x, S.goal.z)) walls++; }); R.thief.push([Math.round(Math.hypot(S.goal.x - from[0], S.goal.z - from[1])), walls]); S.stop(); }
    put(-205, 330); go(30); for (let i = 0; i < 8 && !S.now; i++) S.begin('thief'); go(5); h.place(S.goal.x + 1, S.goal.y, S.goal.z); const t0 = style.total; go(3); R.caught = [!S.now, style.total - t0, S.counts.thief, JSON.parse(localStorage.getItem('harbourlight.helped')).thief];
    put(-205, 330); go(30); S.begin('tram'); go(60); h.place(S.goal.x, S.goal.y + 1, S.goal.z); h.grounded = false; go(40); const s0 = h.pos.clone(); go(60); R.ride = [h.grounded, Math.round(h.pos.distanceTo(s0)), T.riding?.k]; I.presses.add('Space'); go(8); R.jump = Math.hypot(h.vel.x, h.vel.z); go(50);
    for (let i = 0; i < 900 && S.now; i++) { const g = S.goal, d = Math.hypot(g.x - h.pos.x, g.z - h.pos.z); follow.yaw = Math.atan2(g.x - h.pos.x, g.z - h.pos.z); I.keys = new Set(d > 1.5 ? ['KeyW'] : []); step(1 / 60); } I.keys.clear(); go(240); R.tram = [S.counts.tram, T.trams.some((t) => t.runaway)];
    put(-205, 330); go(30); for (let i = 0; i < 8 && !S.now; i++) S.begin('rescue'); go(2); const g = S.goal, q = S.jib.rotation.y; h.place(g.x + Math.sin(q) * 2, g.y, g.z + Math.cos(q) * 2); h.grounded = false; go(3); R.grab = [S.now?.stage, P.list.some((p) => p.posed?.ride)]; const d = S.goal; h.place(d.x + 1, d.y + 0.4, d.z); go(20); R.rescue = [S.counts.rescue, P.list.some((p) => p.posed)];
    put(-205, 330); go(30); S.begin('rescue') || S.begin('thief'); go(60 * 82); R.late = [!S.now, S.counts.rescue + S.counts.thief]; S.rest = 1; go(90); R.itself = !!S.now; J.begin(J.jobs[1]); go(2); R.job = [!S.now, J.stage]; J.drop(); return R;
  });
  check('surprises can happen almost everywhere', r.places.filter((p) => p[1]).length >= r.places.length - 4, JSON.stringify(r.places)); check('they tidy up after themselves', !r.clean[0] && !r.clean[1] && !r.clean[2], JSON.stringify(r.clean));
  check('the thief runs, and never through walls', r.thief.length > 3 && r.thief.filter((t) => t[0] > 12).length >= r.thief.length - 1 && r.thief.every((t) => !t[1]), JSON.stringify(r.thief)); check('catching the thief pays', r.caught[0] && r.caught[1] === 300 && r.caught[2] === 1 && r.caught[3] === 1, JSON.stringify(r.caught));
  check('a tram roof carries you, and a jump keeps its speed', r.ride[0] && r.ride[1] > 8 && r.jump > 8, JSON.stringify([r.ride, r.jump])); check('the tram can be stopped', r.tram[0] === 1 && !r.tram[1], JSON.stringify(r.tram));
  check('a rescue can be finished', r.grab[0] === 1 && r.grab[1] && r.rescue[0] === 1 && !r.rescue[1], JSON.stringify([r.grab, r.rescue])); check('time runs out, they come on their own, and jobs end them', r.late[0] && r.late[1] === 2 && r.itself && r.job[0] && r.job[1] !== 'idle', JSON.stringify([r.late, r.itself, r.job]));
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function rewardsTest() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(() => {
    const { hero: h, world: w, step, put, rewards: G, style, jobs: J, story } = game, R = { spots: [], picks: [] }, go = (n) => { for (let i = 0; i < n; i++) step(1 / 60); }, tap = (id) => document.querySelector(`[data-gear=${id}]`).click();
    for (const s of G.spots) { if (w.isSolid(s.x, s.z, s.y) || Math.abs(w.floorAt(s.x, s.z, 500) - s.y + 1.05) > 0.1) R.spots.push(s.name); if (game.PLACES.some((p) => Math.hypot(p[1] - s.x, p[2] - s.z) < 14 && Math.abs(w.height(p[1], p[2]) - s.y) < 5)) R.spots.push(`${s.name} is at a travel stop`); }
    style.total = 0; put(56, -28, 0, 3.05); go(10); R.start = [h.gear.reach, h.stunts.room, h.gear.climb, h.stunts.grip]; G.sheet(); tap('reach'); tap('paddys'); tap('rigger'); R.poor = [G.data.spent, G.data.wear, h.gear.reach];
    style.total = 30000; style.save(); G.sheet(); for (const id of ['reach', 'reach', 'reach', 'boost', 'climb', 'grip', 'bondi', 'rivets']) tap(id); R.rich = [h.gear.reach, h.stunts.room, h.gear.climb, h.stunts.grip, G.data.spent, G.data.wear];
    J.close(); G.data.rivets = [0]; const t0 = style.total; for (let i = 1; i < G.spots.length; i++) { const s = G.spots[i]; h.place(s.x, s.y - 1.05, s.z); h.grounded = true; go(2); R.picks.push(G.data.rivets.includes(i)); } R.pay = style.total - t0; h.place(...['x', 'y', 'z'].map((k) => G.spots[0][k])); go(2); G.sheet(); tap('rivets'); R.all = [G.data.rivets.length, G.data.wear];
    // Nell's letter: one page a rivet, always in order, never in mid-air or on a job, each read once
    const talk = () => { const said = []; while (story.open && said.length < 40) { said.push(document.querySelector('#talk b').textContent + ': ' + document.querySelector('#talk p').textContent); document.querySelector('#talk button').click(); } return said; }; J.close(); G.data.read = 0; G.data.rivets = [7]; put(56, -28); h.pos.y += 60; h.grounded = false; go(60); R.air = story.open; J.begin(J.jobs[1]); go(120); R.job = story.open; J.drop(); put(56, -28); go(120); const one = talk(); go(200); R.once = [one.length, /page 1 of 16.*Sixteen rivets/.test(one[1]), story.open, G.data.read];
    G.data.rivets = [7, 2, 9]; go(120); const two = talk(); R.next = [two.length, /page 2 of 16.*Danny/.test(two[0]), G.data.read]; G.data.rivets = [...Array(16).keys()]; story.done = 5; go(120); const rest = talk(); R.end = [rest.length, rest.some((t) => t.startsWith('Juno')), /arch of the Harbour Bridge/.test(rest.at(-1)), G.data.read]; G.save(); G.sheet(); document.querySelector('.letter summary').click(); R.kept = document.querySelectorAll('.letter p').length; return R;
  });
  check('rivets are out in the open, and none at a travel stop', !r.spots.length, r.spots.join()); check('nothing can be had without the points', r.poor[0] === 0 && r.poor[1] === 'grey' && r.poor[2] === 78, JSON.stringify(r.poor));
  check('upgrades and outfits work and cost points once', r.rich.join() === '106,4,21.25,2.6,11500,bondi', JSON.stringify([r.start, r.rich])); check('rivets are picked up and pay', r.picks.every(Boolean) && r.pay === 3750, JSON.stringify([r.picks, r.pay])); check('pages wait until he stands still between jobs', !r.air && !r.job && r.once.join() === '2,true,false,1', JSON.stringify([r.air, r.job, r.once])); check('pages come in order, with an ending after the last', r.next.join() === '2,true,3' && r.end.join() === '20,true,true,16' && r.kept === 16, JSON.stringify([r.next, r.end, r.kept])); check('every rivet earns the bridge coat', r.all.join() === '16,rivets', r.all.join());
  await page.screenshot({ path: path.join(out, 'rewards-phone.jpg'), type: 'jpeg', timeout: 90000 }); check('the workbench fits a phone', await page.evaluate(() => { const b = document.getElementById('board'); return b.scrollWidth <= b.clientWidth + 1 && [...b.querySelectorAll('button')].filter((x) => x.offsetParent).every((x) => x.offsetHeight >= 40); }));
  await page.evaluate(() => document.querySelector('[data-tab=jobs]').click()); check('it leads back to the jobs', await page.evaluate(() => !!document.querySelector('#board [data-chapter]') && document.querySelector('[data-tab=jobs]').getAttribute('aria-current') === 'page'));
  await page.reload(); await page.waitForFunction('window.ready', null, { timeout: 90000 }); check('everything is kept after a reload', await page.evaluate(() => game.hero.gear.reach === 106 && game.rewards.data.wear === 'rivets' && game.wardrobe.on === 'rivets' && game.rewards.data.rivets.length === 16 && game.hero.stunts.room === 4));
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function jobsTest() {
  const page = await open({ viewport: { width: 1280, height: 720 } }); await page.addScriptTag({ path: path.join(__dirname, 'pilot.js') });
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; game.input.view.requestPointerLock = () => {}; }); // headless Chrome floods itself with mouse events while the pointer is locked, until it runs out of memory
  const r = await page.evaluate(() => {
    const { jobs: J, hero: h, world: w, input: I, step, put, follow } = game, R = { spots: [], runs: [] };
    for (const j of J.jobs) { for (const p of [j.from, ...j.stops]) if (w.isSolid(p.x, p.z, p.y + 1) || !Number.isFinite(p.y)) R.spots.push([j.id, p.x, p.z]); const e = pilot(j); R.runs.push([j.id, e.done, +e.time.toFixed(1), e.stamps, j.par[2]]); J.stage = 'idle'; }
    R.saved = Object.keys(JSON.parse(localStorage.getItem('harbourlight.runs'))).length; const old = J.best.violin.time;
    // standing still runs out of time, keeps the best, and hands the parcel back
    const v = J.jobs[1]; J.begin(v); put(v.from.x, v.from.z); I.keys.clear(); for (let i = 0; i < 60 * (v.par[2] + 3); i++) step(1 / 60); R.late = [J.end.done, J.best.violin.time === old, J.open, h.bones.spine.children.includes(J.carried) && !J.carried.visible]; J.close();
    J.begin(v); put(v.from.x, v.from.z); step(1 / 60); const running = J.stage; game.travel(game.PLACES[3]); R.travel = [running, J.stage];
    // from the street, the winch alone climbs a building and vaults onto its roof
R.climb = []; for (const [x, z, yaw] of [[-56, -120, 3.1], [-205, 420, 0], [60, 60, 3.05], [115, 250, 3.05]]) { put(x, z, 0, yaw); follow.yaw = yaw; for (let i = 0; i < 20; i++) step(1 / 60); const low = h.pos.y; I.presses.add('Swing'); I.touch.swing = I.touch.up = true; let i = 0, wall = 0; for (; i < 1500 && !(h.grounded && h.pos.y > low + 6); i++) { step(1 / 60); if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9)) wall++; } I.touch.swing = I.touch.up = false; R.climb.push([h.grounded, Math.round(h.pos.y - low), +(i / 60).toFixed(1), wall]); } return R;
  });
  check('parcels, beacons and doors are in the clear', !r.spots.length, JSON.stringify(r.spots)); check('every run can be finished with three stamps', r.runs.length === 7 && r.runs.every((x) => x[1] && x[3] === 3), JSON.stringify(r.runs)); check('bests are saved', r.saved === 7);
  check('running out of time ends the job and keeps the best', !r.late[0] && r.late[1] && r.late[2] && r.late[3], JSON.stringify(r.late)); check('travelling drops the job', r.travel[0] === 'run' && r.travel[1] === 'idle', JSON.stringify(r.travel)); check('the winch climbs from the street onto a roof', r.climb.every((c) => c[0] && c[1] > 6 && !c[3]), JSON.stringify(r.climb));
  const snap = async (name) => { await page.evaluate(() => { game.draw(); game.draw(); document.getElementById('street').textContent = game.map.street(game.hero.pos.x, game.hero.pos.z); }); await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 90, timeout: 60000 }); };
  await page.evaluate(() => document.body.classList.add('playing'));
  await page.evaluate(() => { game.jobs.close(); game.jobs.sheet(); }); await snap('jobs-sheet'); await page.evaluate(() => { game.jobs.close(); });
  await page.evaluate(() => { const J = game.jobs; pilot(J.jobs[1], (i, j) => j.stage === 'run' && j.at === 1 && j.time > 10 && game.hero.gear.line && game.hero.gear.age > 0.5); }); await snap('jobs-run');
  await page.evaluate(() => { const J = game.jobs; pilot(J.jobs[2], (i, j) => j.stage === 'run' && j.at === 4 && Math.hypot(j.goal.x - game.hero.pos.x, j.goal.z - game.hero.pos.z) < 26); }); await snap('jobs-door');
  await page.evaluate(() => { const J = game.jobs; pilot(J.jobs[4], (i, j) => j.stage === 'run' && j.at === 2 && j.time > 17.5); }); await snap('jobs-night');
  await page.evaluate(() => { const J = game.jobs; J.begin(J.jobs[0]); for (let i = 0; i < 10; i++) game.step(1 / 60); }); await snap('jobs-parcel');
  await page.evaluate(() => { pilot(game.jobs.jobs[0]); for (let i = 0; i < 70; i++) game.step(1 / 60); }); check('the result opens after a delivery', await page.evaluate(() => game.jobs.open)); await snap('jobs-result');
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  // every shape of ground is drawn as big as its outline: more means that it spills over its neighbours, such as paving over a lawn
  async function groundTest() {
  const page = await open({ viewport: { width: 640, height: 360 } }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(async () => {
    const { Shape } = await import('./src/shape.js'), d = await (await fetch('data/city.json')).json(), area = (r) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(a / 2); }, bad = []; let n = 0;
    for (const k of ['road', 'pave', 'grass', 'plaza', 'kerb', 'granite', 'bed', 'ballast', 'martin', 'mall', 'land', 'farLand', 'farPark']) for (const rings of d[k]) {
      const r = rings.map((q) => q.map((v) => v / 10)), { p } = new Shape().flat(r, 0), want = r.reduce((s, q, i) => (i ? s - area(q) : area(q)), 0); let got = 0; n++;
      for (let i = 0; i < p.length; i += 9) got += Math.abs((p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]) - (p[i + 6] - p[i]) * (p[i + 5] - p[i + 2])) / 2;
      if (Math.abs(got - want) > 2) bad.push([k, ...r[0].slice(0, 2), Math.round(want), Math.round(got)].join(' '));
    }
    return { n, bad };
  });
  check('no patch of ground spills over its neighbours', r.n > 3000 && !r.bad.length, `${r.n} shapes, ${r.bad.length} wrong: ${r.bad.slice(0, 5).join('; ')}`); check('no errors on the ground', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function solidTest() {
  const page = await open({ viewport: { width: 640, height: 360 } }, '?keep'); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const audit = await page.evaluate(fs.readFileSync(path.join(__dirname, 'audit.js'), 'utf8'));
  check('what you see on the roofs is what you stand on', audit.ghost < 600 /* slivers along roof edges, in 5.5 million square metres */, JSON.stringify(audit)); check('rails lie on the ground along the whole line', audit.rails.n > 300 && audit.rails.low > -0.01, JSON.stringify(audit.rails));
  const r = await page.evaluate(() => {
    const { hero: h, world: w, input: I, step, put, follow, data } = game, R = {}; I.enabled = true; const [x, z] = data.marks.tower.map((v) => v / 10), g = w.height(x, z);
    // the winch climbs Sydney Tower past the overhang of its turret
    const roof = w.floorAt(x + 7, z, 200); h.place(x + 7, roof, z, 0); h.grounded = true; follow.yaw = -1.57; I.presses.add('Swing'); I.touch.swing = I.touch.up = true; let i = 0; for (; i < 2400 && !(h.grounded && h.pos.y > g + 260); i++) step(1 / 60); I.touch.swing = I.touch.up = false; R.climb = [h.grounded, Math.round(h.pos.y - g), Math.round(i / 60)];
    game.travel(game.PLACES.find((p) => p[0].startsWith('Sydney Tower'))); for (let k = 0; k < 30; k++) step(1 / 60); R.deck = [h.grounded, Math.round(h.pos.y - g)];
    // drop onto domes, sails, pitched roofs, awnings and canopies, and walk about: never inside one
    R.drops = []; for (const [name, dx, dz] of [['QVB dome', -241.7, 473.6], ['Town Hall roof', -288, 633], ['cathedral nave', -281, 716], ['Opera House sail', 517, -1155], ['wharf roof', 154, -742], ['post office', -149, 32]]) { const top = w.floorAt(dx, dz, 1e4); h.place(dx, top + 12, dz, 1); h.grounded = false; let inside = 0, met = null; I.keys = new Set(['KeyW']); for (let k = 0; k < 400; k++) { if (h.grounded) met = true; const y = h.pos.y; if (k === 200) follow.yaw += 2; step(1 / 60); if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9) || (w.floorAt(h.pos.x, h.pos.z, y + 0.3) > h.pos.y + 0.1)) inside++; } I.keys.clear(); R.drops.push([name, !!met, inside]); }
    { const a = data.awnings.map((v) => v.map((q) => q / 10)).find(([ax, az, bx, bz]) => Math.hypot(ax, az) < 300 && Math.hypot(bx - ax, bz - az) > 12), [ax, az, bx, bz, ox, oz] = a, px = (ax + bx + ox) / 2, pz = (az + bz + oz) / 2; put(px, pz); h.place(px, w.floorAt(px, pz, w.height(px, pz) + 1), pz, 0); const y0 = h.pos.y; follow.yaw = Math.atan2(ox, oz); for (let k = 0; k < 10; k++) step(1 / 60); I.presses.add('Swing'); I.touch.swing = I.touch.up = true; let top = 0; for (let k = 0; k < 240; k++) { step(1 / 60); top = Math.max(top, h.pos.y - y0); } I.touch.swing = I.touch.up = false; R.under = top; h.place(px, y0 + 12, pz, 0); h.grounded = false; for (let k = 0; k < 90; k++) step(1 / 60); R.awning = h.pos.y - y0; }
    return R;
  });
  check('the winch climbs Sydney Tower to its deck', r.climb[0] && r.climb[1] >= 266, JSON.stringify(r.climb)); check('you can travel to the deck', r.deck[0] && r.deck[1] === 268, JSON.stringify(r.deck)); check('roofs of every kind hold you up', r.drops.every((d) => d[1] && d[2] < 3), JSON.stringify(r.drops));
  check('you can swing out from under an awning', r.under > 8, r.under.toFixed(1)); check('awnings hold you up', r.awning > 3, r.awning.toFixed(1)); check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  /** Every staircase is walked from bottom to top, and every cliff and retaining wall is run into from below. */
  async function cliffsTest() {
  const page = await open({ viewport: { width: 480, height: 270 } });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const { hero, world } = game, { breaks, height } = await import('./src/ground.js'), V = hero.pos.constructor, R = { stairs: 0, short: [], walls: 0, through: [], tallest: 0 };
    const go = (x, z, most) => { for (let t = 0; t < most; t += 1 / 60) { const dx = x - hero.pos.x, dz = z - hero.pos.z, l = Math.hypot(dx, dz); if (l < 0.5) return true; hero.update(1 / 60, new V(dx / l, 0, dz / l), true, false, false); } return false; };
    for (const f of breaks.stairs) {
      const p = []; for (let i = 3; i < f.length; i += 2) p.push([f[i] / 100, f[i + 1] / 100]); if (f[2] < f[1]) p.reverse();
      const lo = Math.min(f[1], f[2]) / 100, hi = Math.max(f[1], f[2]) / 100, out = (a, b, k) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [b[0] + ((b[0] - a[0]) / d) * k, b[1] + ((b[1] - a[1]) / d) * k]; }, foot = out(p[1], p[0], 0.7); R.stairs++;
      hero.place(foot[0], world.floorAt(foot[0], foot[1], lo + 0.3), foot[1], 0); hero.grounded = true; for (const q of [...p.slice(1), out(p.at(-2), p.at(-1), 0.4)]) if (!go(...q, 8)) break;
      if (Math.abs(hero.pos.y - hi) > 0.8) R.short.push(hero.pos.toArray().map(Math.round));
    }
    for (const w of breaks.walls) for (let i = 1; i + 7 < w.length; i += 4) {
      const [ax, az, al, ah, bx, bz, bl, bh] = w.slice(i, i + 8).map((v) => v / 100), l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l, hi = Math.min(ah, bh), x = (ax + bx) / 2 + nx * 2.6, z = (az + bz) / 2 + nz * 2.6, y = height(x, z);
      if (l < 1 || hi - y < 2.4 || !world.isLand(x, z) || world.isSolid(x, z) || world.isSolid(x, z, y + 0.2)) continue;
      R.walls++; R.tallest = Math.max(R.tallest, hi - y); hero.place(x, world.floorAt(x, z, y + 0.2), z, 0); hero.grounded = true; for (let k = 0; k < 60; k++) hero.update(1 / 60, new V(-nx, 0, -nz), true, false, false);
      if (hero.pos.y > hi - 0.5) R.through.push(hero.pos.toArray().map(Math.round));
    }
    // the grapple takes a rock face, and winches up over the top of it: Argyle Cut
    hero.place(-222, height(-222, -951), -951, 3.14); const hit = world.raycast({ x: -222, y: hero.pos.y + 4, z: -951 }, new V(0, 0, 1), 30); R.hook = !!hit && hit.normal.y === 0; return R;
  });
  check('every staircase can be climbed', r.stairs > 100 && r.short.length <= 2, JSON.stringify([r.stairs, r.short])); check('cliffs and retaining walls stop you', r.walls > 1000 && !r.through.length, JSON.stringify([r.walls, r.through.slice(0, 5), r.tallest])); check('the grapple holds on rock', r.hook); check('no errors', !page.errors.length, page.errors.join('\n'));
  await page.close();
  }

  async function movesTest() {
  const page = await open({ viewport: { width: 480, height: 270 } }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(() => {
    const { hero: h, world: w, input: I, step, put, follow, data } = game, R = {}, heard = []; I.enabled = true; const on = h.on; h.on = (n, k) => { heard.push(n); on(n, k); };
    const start = (x, z, keys, yaw = Math.PI) => { put(x, z, 0, yaw); I.keys = new Set(); for (let i = 0; i < 20; i++) step(1 / 60); follow.yaw = yaw; I.keys = new Set(keys); heard.length = 0; }, go = (n, yaw = Math.PI) => { let bad = 0; for (let i = 0; i < n; i++) { follow.yaw = yaw; step(1 / 60); if (w.isSolid(h.pos.x, h.pos.z, h.pos.y + 0.9)) bad++; } return bad; };
    const X = -107, wall = (z0, z1, t) => { const y = w.height(X, z0); w.addPrism([[X - 4, z0, X + 4, z0, X + 4, z1, X - 4, z1]], y - 1, y + t); return y + t; };
    wall(589.7, 590, 1.1); start(X, 598, ['KeyW', 'ShiftLeft']); R.vault = [go(90), heard.includes('vault'), h.pos.z < 588, h.grounded];
    const top = wall(560, 566, 1.2); start(X, 573, ['KeyW', 'ShiftLeft']); R.step = [go(76), heard.includes('step up'), Math.abs(h.pos.y - top) < 0.1];
    const ledge = wall(536, 544, 3.6); start(X, 547, ['KeyW', 'ShiftLeft', 'Space']); I.presses.add('Space'); R.ledge = [go(70), heard.includes('ledge'), Math.abs(h.pos.y - ledge) < 0.1];
    // a foot on the ground stays where it landed, walking and running, and speed builds and fades over a few steps
    const spot = h.pos.clone(), north = spot.clone().set(0, 0, -1), stay = spot.clone().set(0, 0, 0), foot = (n, run, to = north) => { for (let i = 0; i < n; i++) h.update(1 / 60, to, run, false, false); }; // the hero alone, so that no car gets in the way
    const feet = (run) => { start(X, 640, []); foot(80, run); const slip = []; let was = null, low = 9; for (let i = 0; i < 90; i++) { foot(1, run); h.root.updateMatrixWorld(true); const now = ['L', 'R'].map((s, j) => { const p = (h.pose.phase + j * 0.5) % 1, at = spot.clone().setFromMatrixPosition(h.bones['toe' + s].matrixWorld); low = Math.min(low, at.y - w.floorAt(at.x, at.z, h.pos.y)); return p > h.pose.down * 0.1 && p < h.pose.down * 0.8 ? at : null; }); if (was) now.forEach((a, j) => { if (a && was[j]) slip.push(Math.hypot(a.x - was[j].x, a.z - was[j].z) * 60); }); was = now; } return [+(slip.reduce((a, b) => a + b, 0) / slip.length).toFixed(2), slip.length, +low.toFixed(3)]; };
    R.feet = [feet(false), feet(true)]; start(X, 640, []); foot(12, true); R.pace = [h.vel.length()]; foot(60, true); R.pace.push(h.vel.length()); const z = h.pos.z; foot(60, true, stay); R.pace.push(h.vel.length(), z - h.pos.z);
    // a parapet at the edge of a roof stops a runner
    const roof = wall(500, 520, 12); w.addPrism([[X - 4, 500, X + 4, 500, X + 4, 500.3, X - 4, 500.3]], roof - 0.5, roof + 0.9); h.place(X, roof, 512, Math.PI); h.grounded = true; follow.yaw = Math.PI; I.keys = new Set(['KeyW', 'ShiftLeft']); R.edge = [go(150), h.pos.y - roof];
    put(X, 620, 0, Math.PI); h.pos.y += 12; h.vel.set(0, -14, -12); h.grounded = false; heard.length = 0; const far = follow.dist; go(100); R.roll = [heard.includes('roll'), Math.hypot(h.vel.x, h.vel.z) > 8, h.roll === null];
    // the camera draws back on a fast swing, and the body never jumps between frames
    start(X, 480, ['KeyW', 'ShiftLeft']); R.back = 0; R.jerk = 0; let last = null; for (let i = 0; i < 500; i++) { const l = h.gear.line; follow.yaw = Math.PI; if (h.grounded) I.touch.swing = false; if (!I.touch.swing && (h.grounded || h.vel.y < -3)) { I.presses.add('Swing'); I.touch.swing = true; } else if (l && h.vel.y > 5 && (h.pos.x - l.pivot.x) * Math.sin(h.heading) + (h.pos.z - l.pivot.z) * Math.cos(h.heading) > l.length * 0.45) I.touch.swing = false; step(1 / 60); R.back = Math.max(R.back, follow.dist); const q = h.bones.thighL.rotation.x; if (last !== null) R.jerk = Math.max(R.jerk, Math.abs(q - last)); last = q; } I.touch.swing = false; I.keys.clear();
    // every upper storey in the map rests on something
    const boxes = data.buildings.map((b) => { const p = b.r[0]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return [x0, z0, x1, z1]; });
    R.float = data.buildings.filter((b, i) => b.b > 0 && !data.buildings.some((o, j) => j !== i && o.b < b.b && o.t >= b.b - 1.5 && boxes[j][0] < boxes[i][2] && boxes[j][2] > boxes[i][0] && boxes[j][1] < boxes[i][3] && boxes[j][3] > boxes[i][1])).map((b) => [b.n, b.r[0][0] / 10, b.r[0][1] / 10, b.b]);
    return R;
  });
  check('vaults a low wall on the run', !r.vault[0] && r.vault[1] && r.vault[2] && r.vault[3], JSON.stringify(r.vault)); check('steps up onto a block', !r.step[0] && r.step[1] && r.step[2], JSON.stringify(r.step)); check('pulls up onto a ledge', !r.ledge[0] && r.ledge[1] && r.ledge[2], JSON.stringify(r.ledge));
  check('feet stay where they land', r.feet.every(([v, n, low]) => v < 0.6 && n > 10 && low > 0.02), JSON.stringify(r.feet)); check('speed builds and fades over a few steps', r.pace[0] > 2.5 && r.pace[0] < 7 && r.pace[1] > 9 && r.pace[2] < 0.1 && r.pace[3] > 1 && r.pace[3] < 2.5, JSON.stringify(r.pace.map((v) => +v.toFixed(1))));
  check('never vaults off a roof', !r.edge[0] && Math.abs(r.edge[1]) < 0.1, JSON.stringify(r.edge)); check('rolls out of a fast landing', r.roll.every(Boolean), JSON.stringify(r.roll)); check('camera draws back on a swing', r.back > 6.5, r.back.toFixed(1)); check('joints move smoothly', r.jerk < 0.5, r.jerk.toFixed(2)); check('no building part floats', !r.float.length, JSON.stringify(r.float));
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function soundTest() {
  const page = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  check('silent before the first tap', await page.evaluate(() => !game.sound.ctx)); await page.tap('#play');
  check('sound starts from the tap', await page.waitForFunction(() => game.sound.ctx?.state === 'running' && game.sound.ctx.currentTime > 0.1, null, { timeout: 20000 }).then(() => true, () => false)); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.evaluate(() => { document.getElementById('menu').click(); document.querySelector('[data-tab=settings]').click(); }); check('settings open', await page.isVisible('#settings')); if (out) await page.screenshot({ path: `${out}/settings.jpg` });
  await page.evaluate(() => { const m = document.getElementById('music'); m.value = 0; m.dispatchEvent(new Event('input')); }); await page.dispatchEvent('#mute', 'click'); await page.waitForTimeout(300);
  check('mute silences everything and is remembered', await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('harbourlight.sound')); return game.sound.ctx.state === 'suspended' && s.muted && s.music === 0 && s.effects > 0; }));
  await page.dispatchEvent('#mute', 'click'); check('unmute brings it back', await page.waitForFunction(() => game.sound.ctx.state === 'running', null, { timeout: 5000 }).then(() => true, () => false)); await page.dispatchEvent('#close', 'click'); check('settings close', !(await page.isVisible('#settings')));
  await page.evaluate(() => { clearInterval(game.sound.timer); game.sound.ctx.close(); }); await page.evaluate(fs.readFileSync(path.join(__dirname, 'record.js'), 'utf8'));
  const r = await page.evaluate(async () => {
    const { hero: h, input: I, follow, put, sound: s } = game, level = ([l], a, b) => { let q = 0; for (let i = a * 32000; i < b * 32000; i++) q += l[i] * l[i]; return 10 * Math.log10(q / ((b - a) * 32000) + 1e-9); }, peak = (c) => c.reduce((m, d) => { for (const v of d) m = Math.max(m, Math.abs(v)); return m; }, 0); I.enabled = true; s.volume('music', 0.5);
    const fx = await record(12, (i) => { if (i === 0) put(-107, 600, 0, 3.09); follow.yaw = 3.09; I.keys = new Set(i < 60 ? [] : ['KeyW', 'ShiftLeft']); if (i < 150) return; const l = h.gear.line; if (h.grounded) I.touch.swing = false; if (!I.touch.swing && (h.grounded || h.vel.y < -3)) { I.presses.add('Swing'); I.touch.swing = true; } else if (l && h.vel.y > 5 && (h.pos.x - l.pivot.x) * Math.sin(h.heading) + (h.pos.z - l.pivot.z) * Math.cos(h.heading) > l.length * 0.45) I.touch.swing = false; }, { music: false }); I.touch.swing = false; I.keys.clear(); game.style.reset();
    const one = async (what) => { const c = await record(1.2, (i) => { if (i === 0) put(-107, 600, 0, 3.09); if (i === 6) what(); }, { music: false }); return level(c, 0.2, 0.7); }, quiet = await one(() => {}), each = {}; for (const n of ['step', 'land', 'jump', 'roll', 'splash', 'vault']) each[n] = +((await one(() => s.hero(n, 0.8, h.pos))) - quiet).toFixed(1); each.chime = +((await one(() => s.chime('E4', 'B3', 'G4', 'C5', 'E5', 'G5', 'C6'))) - quiet).toFixed(1);
    const tune = await record(8, () => {}, { effects: false }); const t = performance.now(), ctx = new OfflineAudioContext(2, 32000, 32000); s.build(ctx); for (let i = 0; i < 600; i++) s.update(1 / 60, h); const cost = (performance.now() - t) / 600; s.ctx = null;
    return { stand: level(fx, 1, 2), swing: level(fx, 6, 12), each, tune: level(tune, 1, 8), peak: Math.max(peak(fx), peak(tune)), cost };
  });
  const m = await page.evaluate(async () => { // the four beats: each one loads, fills out with speed, and leads into the next without stopping
    const { Music } = await import(new URL(stamped('./src/music.js'), location.href).href), out = []; const level = (d, a, b) => { let q = 0; for (let i = a * 8000; i < b * 8000; i++) q += d[i] * d[i]; return 10 * Math.log10(q / ((b - a) * 8000) + 1e-9); };
    for (let i = 0; i < 4; i++) { const ctx = new OfflineAudioContext(1, 140 * 8000, 8000), m = new Music(ctx, ctx.destination, i); await m.ready; let k = 0; const tick = async () => { m.set(ctx.currentTime < 13 ? 0 : 2); m.fill(ctx.currentTime + 1); await m.ready; if (++k < 279) ctx.suspend(k / 2).then(tick); ctx.resume(); }; ctx.suspend(0).then(tick); const d = (await ctx.startRendering()).getChannelData(0); let quiet = 0; for (let t = 1; t < 139; t++) quiet = Math.min(quiet, level(d, t, t + 1)); out.push({ calm: +level(d, 7, 12).toFixed(1), fly: +level(d, 16, 21).toFixed(1), quiet: +quiet.toFixed(1), next: m.beat !== i }); }
    return out; });
  check('four beats play, fuller at speed, each leading into the next', m.length === 4 && m.every((b) => b.fly > b.calm + 1 && b.quiet > -45 && b.next), JSON.stringify(m));
  check('swinging is louder than standing still', r.swing > r.stand + 4, JSON.stringify(r)); check('every recording plays', Object.values(r.each).every((v) => v > 1.5), JSON.stringify(r.each)); check('music can be heard, and nothing clips', r.tune > -40 && r.peak > 0.05 && r.peak < 0.99); console.log('     sound cost', r.cost.toFixed(3), 'ms a step');
  check('no page errors', !page.errors.length, page.errors.join('\n')); await page.close();
  }

  async function pacingTest() { // pretend devices of different speeds: the quality setting must find a steady rate and stay there
  const page = await open({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 3 }); await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const r = await page.evaluate(() => {
    const Q = game.quality.constructor, now = performance.now; let clock = 0; performance.now = () => clock; const cam = { updateProjectionMatrix() {} };
    let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, run = (fixed, fill, screen = 1000 / 60, hitches = 0, extra = 0) => { const q = new Q({ shadowMap: {}, setPixelRatio() {}, setSize() {} }, extra ? {} : null), late = []; let changes = 0, level = q.level, due = 0; clock = 0; let last = 0;
      while (clock < 120000) { const cost = fixed * (0.7 + 0.3 * q.detail) + fill * q.scale ** 2 + (q.rich * extra) / 2 + (hitches && clock < 8000 && rnd() < 0.06 ? 40 + rnd() * 60 : 0) + (rnd() < hitches * screen / 1000 ? 14 + rnd() * 14 : 0); let t = clock + screen; while (t < due) t += screen; clock = t; if (!q.ready(clock - last)) continue; due = Math.max(due, clock - screen) + cost; const ms = clock - last; last = clock; if (clock > 60000) late.push(ms); q.frame(ms / 1000, cam); if (q.level !== level) { level = q.level; if (clock > 60000) changes++; } }
      const mid = late.slice().sort((a, b) => a - b)[late.length >> 1]; return { fps: Math.round(1000 / mid), uneven: +(late.filter((v) => Math.abs(v - mid) > 3).length / late.length).toFixed(3), changes, scale: q.scale, rich: q.rich }; };
    const rush = () => { // a phone that is fine, but for 20 seconds everything takes 1.7 times as long: how long is the picture blurred, and is it sharp again soon after?
      const q = new Q({ shadowMap: {}, setPixelRatio() {}, setSize() {} }, {}); let last = 0, due = 0, blurred = 0, back = 0; clock = 0; while (clock < 120000) { const busy = clock > 30000 && clock < 50000, cost = (12 * (0.7 + 0.3 * q.detail) + 3.5 * q.scale ** 2 + q.rich * 4) * (busy ? 1.7 : 1) * (0.95 + rnd() * 0.1); let t = clock + 1000 / 60; while (t < due) t += 1000 / 60; clock = t; if (!q.ready(clock - last)) continue; due = Math.max(due, clock - 1000 / 60) + cost; const ms = clock - last; last = clock; if (q.scale < 1) blurred += ms; if (q.scale < 2) back = clock; q.frame(ms / 1000, cam); }
      return { blurred: blurred / 1000, back: back / 1000 - 50, scale: q.scale }; };
    const out = { fast: run(4, 1.5), phone: run(12, 3.5), slow: run(24, 3), saver: run(5, 1, 1000 / 30), loading: run(11, 1, 1000 / 60, 1), fill: run(7, 6), weak: run(20, 6), fixed: run(18, 1.5), able: run(8, 3, 1000 / 60, 0, 8), unable: run(16, 3, 1000 / 60, 0, 14), rush: rush() }; performance.now = now; return out;
  });
  check('settles on a steady rate, fast or slow', Object.values(r).filter((v) => v.fps).every((v) => v.uneven < 0.05 && v.changes <= 4) && r.fast.fps === 60 && r.fast.scale === 2 && r.phone.fps === 30 && r.slow.fps === 30 && r.weak.fps === 30 && r.saver.fps === 30, JSON.stringify(r));
  check('the picture stays sharp down to 30, and softens only below that', ['fast', 'phone', 'saver', 'loading', 'fill', 'fixed'].every((k) => r[k].scale === 2) && r.loading.fps === 60 && r.weak.scale < 2 && r.weak.scale >= 1, JSON.stringify(r));
  check('the richest effects go before sharpness does', r.able.rich === 2 && r.able.scale === 2 && !r.unable.rich && r.unable.scale === 2 && r.unable.fps === 30, JSON.stringify([r.able, r.unable]));
  check('a busy moment neither blurs the picture for long nor leaves it soft', r.rush.blurred < 3 && r.rush.back < 30 && r.rush.scale === 2, JSON.stringify(r.rush));
  const fresh = await page.evaluate(() => { const { travel, PLACES, step, draw, follow, quality: { renderer } } = game, had = renderer.info.memory.geometries, programs = renderer.info.programs.length; travel(PLACES.find(([n]) => n.includes('Tower'))); for (let i = 0; i < 24; i++) { follow.yaw += 0.27; step(1 / 60); draw(); } return [renderer.info.memory.geometries - had, renderer.info.programs.length - programs]; });
  check('nothing is loaded late on the tower deck', fresh[0] <= 0 && fresh[1] <= 0, String(fresh)); await page.close();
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
  const grip = await phone.locator('#swing').boundingBox(); await touch('touchStart', grip.x + 40, grip.y + 40); check('the Swing button fires a line', await phone.waitForFunction(() => game.hero.gear.line, null, { timeout: 20000 }).then(() => true, () => false)); await touch('touchEnd'); check('lifting the thumb lets go', await phone.waitForFunction(() => !game.hero.gear.line, null, { timeout: 20000 }).then(() => true, () => false));
  // one thumb: hold Swing, roll onto Boost a few pixels at a time, back, and again, without letting go
  await phone.evaluate(() => { const { hero: h, put } = game; game.raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { game.next = f; return 0; }; put(-205, 330, 0, 3.05); h.pos.y += 50; h.grounded = false; h.air = 1; h.vel.set(0, 0, -12); h.stunts.charge = 3; window.heard = []; const on = h.on; h.on = (...a) => { heard.push(a[0]); on(...a); }; });
  const place = (q) => phone.locator(q).boundingBox(), S = await place('#swing'), B = await place('#trick'), J = await place('#jump'), mid = (b) => [b.x + b.width / 2, b.y + b.height / 2], [sx, sy] = mid(S), go = (n = 1) => phone.evaluate((n) => { for (let i = 0; i < n; i++) game.step(1 / 60); return { line: !!game.hero.gear.line, boosts: heard.filter((w) => w === 'boost').length, up: game.input.touch.up, look: document.querySelector('#trick use').getAttribute('href') }; }, n);
  const slide = async (x0, y0, x1, y1) => { for (let i = 1; i <= 12; i++) await touch('touchMove', x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); };
  await touch('touchStart', sx, sy); const held = await go(6), [bx, by] = mid(B); if (out) { await phone.evaluate(() => game.draw()); await phone.screenshot({ path: `${out}/boost-ready.jpg` }); }
  await slide(sx, sy, bx - 25, by + 4); const one = await go(2); if (out) { await phone.evaluate(() => game.draw()); await phone.screenshot({ path: `${out}/boost-held.jpg` }); } await slide(bx - 25, by + 4, sx, sy); const back = await go(2); await slide(sx, sy, bx - 25, by + 4); const two = await go(2); await slide(bx - 25, by + 4, sx, sy); await go(1);
  check('one thumb boosts from Swing without letting go', held.line && held.look === '#i-boost' && one.line && one.boosts === 1 && back.line && back.boosts === 1 && two.line && two.boosts === 2 && !two.up, JSON.stringify([held, one, back, two]));
  await slide(sx, sy, sx, sy + 34); const down = await go(1); await slide(sx, sy + 34, sx, sy); await go(1); await slide(sx, sy, sx + 6, sy - 45); const climb = await go(1); check('sliding down boosts too, and sliding up still climbs', down.boosts === 3 && !down.up && climb.up && climb.boosts === 3, JSON.stringify([down, climb])); await touch('touchEnd'); await go(2);
  const apart = [[S, B], [B, J], [S, J]].map(([p, q]) => Math.hypot(mid(p)[0] - mid(q)[0], mid(p)[1] - mid(q)[1]) - (p.width + q.width) / 2); check('the buttons do not overlap, and Boost is beside Swing', apart.every((v) => v >= 4) && apart[0] < 20, apart.map(Math.round).join());
  const named = await phone.evaluate(() => { game.jobs.say('Hold Swing', 'Jump, then hold Swing. Let go on the way up'); const [b, s] = document.getElementById('say').children, r = [b.textContent, b.querySelectorAll('svg').length, s.querySelectorAll('svg').length]; game.jobs.say('Swing to Town Hall', 'Swing past and grab them'); r.push(document.querySelectorAll('#say svg').length); return [...r, ...['jump', 'swing', 'trick'].map((id) => { const e = document.getElementById(id); return !!e.getAttribute('aria-label') && !/[a-z]/i.test(e.textContent) && !!document.querySelector(e.querySelector('use').getAttribute('href')); })]; });
  check('buttons are pictures with names for screen readers, and hints show them', named[0] === 'Hold Swing' && named[1] === 1 && named[2] === 2 && named[3] === 0 && named.slice(4).every(Boolean), JSON.stringify(named));
  await phone.evaluate(() => { window.requestAnimationFrame = game.raf; game.raf.call(window, game.next); game.input.release(); game.jobs.said = 0.01; });
  await phone.evaluate(() => document.getElementById('menu').dispatchEvent(new Event('click'))); check('the Menu button opens the jobs', await phone.evaluate(() => game.jobs.open)); await phone.screenshot({ path: path.join(out, 'phone-jobs.jpg'), type: 'jpeg', timeout: 60000 });
  await phone.tap('[data-job=lamingtons]'); check('picking a job starts it', await phone.evaluate(() => !game.jobs.open && game.jobs.stage === 'fetch')); await phone.evaluate(() => { const p = game.jobs.job.from; game.hero.place(p.x, p.y, p.z, 3.1); }); await phone.waitForFunction(() => game.jobs.stage === 'run', null, { timeout: 20000 }); await phone.waitForTimeout(1500); await phone.screenshot({ path: path.join(out, 'phone-run.jpg'), type: 'jpeg', timeout: 60000 }); await phone.evaluate(() => game.jobs.drop());
  await phone.tap('#minimap'); check('tapping the small map opens the map', await phone.isVisible('#map')); await phone.tap('#close');
  await phone.setViewportSize({ width: 390, height: 664 }); await phone.waitForTimeout(1500); if (out) await phone.screenshot({ path: `${out}/portrait.jpg` });
  await phone.tap('#minimap'); if (out) await phone.screenshot({ path: `${out}/portrait-map.jpg` });
  check('touch stick moves', Math.hypot(after[0] - before[0], after[2] - before[2]) > 1 && after[3] === 0); check('no phone errors', !phone.errors.length, phone.errors.join('\n'));
  }
})().catch((e) => { console.error(e); process.exit(1); });
