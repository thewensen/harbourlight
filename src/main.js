import * as THREE from 'three';
import { World } from './world.js';
import { buildCity } from './city.js';
import { buildLandmarks } from './landmarks.js';
import { buildHeritage } from './heritage.js';
import { buildMacquarie } from './macquarie.js';
import { buildRocks } from './rocks.js';
import { buildCivic } from './civic.js';
import { buildDarling } from './darling.js';
import { buildCentral } from './central.js';
import { buildChinatown } from './chinatown.js';
import { buildPlaces } from './places.js';
import { buildRails } from './rails.js';
import { tile } from './shape.js';
import { Sky, env } from './sky.js';
import { height, steep } from './ground.js';
import { loadGround, loadSurfaces } from './surface.js';
import { Hero, loadHero, twin } from './hero.js';
import { Input } from './input.js';
import { Follow } from './camera.js';
import { Quality } from './quality.js';
import { Traffic } from './traffic.js';
import { People, peoplePicture } from './people.js';
import { CityMap, PLACES } from './map.js';
import { Jobs } from './jobs.js';
import { slimAll, upload } from './lean.js';
import { Lens, canLens } from './lens.js';
import { Particles } from './particles.js';
import { startPacking } from './pack.js';
import { Story } from './story.js';
import { Missions } from './missions.js';
import { Surprises } from './surprises.js';
import { Rewards, RIVETS } from './rewards.js';
import { Wardrobe } from './outfits.js';
import { Style } from './style.js';
import { Sound } from './sound.js';
import { Title } from './title.js';
import { Letter } from './letter.js';
import { Drones } from './drones.js';
import { Opening } from './opening.js';

THREE.DefaultLoadingManager.setURLModifier(stamped); // see tools/stamp.py
const rich = !new URLSearchParams(location.search).has('plain') && canLens(), renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: !rich, depth: !rich, powerPreference: 'high-performance' });
const lens = rich ? new Lens(renderer) : null; // ?plain leaves out the steps after drawing
renderer.toneMapping = THREE.CustomToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.25, 7000), world = new World(height, steep);
const $ = (id) => document.getElementById(id), stage = (t, share, creep = 0.6) => { if (!$('bar')) return; $('stage').firstElementChild.textContent = t; for (const e of [$('bar'), $('bar').firstElementChild]) e.style.transition = `transform ${creep}s ease-out`; $('bar').style.setProperty('--k', share); }, breathe = () => new Promise((r) => setTimeout(r, 30)); // share: how much of the wait is over once this part is done. creep: seconds to get there, for a part that lets nothing else run. A breath lets the screen show it
stage('Loading the map', 0.08);
const data = await (await fetch(stamped('./data/city.json'))).json();
stage('Loading textures', 0.14); await startPacking(renderer, matchMedia('(pointer: coarse)').matches);
const [{ reflect }] = await Promise.all([loadSurfaces(data.bounds), loadGround()]);
stage('Raising the buildings', 0.42, 6); await breathe();
const sky = new Sky(scene), city = buildCity(data, world, scene), shrink = async () => { tile(scene); await slimAll(scene); }; // as each part is built, so the full-size meshes never pile up
await shrink(); stage('Raising the landmarks', 0.48); await breathe();
buildLandmarks(data, world, scene);
buildHeritage(data, world, scene);
buildMacquarie(world, scene);
buildRocks(data, world, scene);
await shrink();
buildCivic(data, world, scene);
buildDarling(data, world, scene);
await shrink(); stage('Laying the tram tracks', 0.53); await breathe();
buildCentral(data, world, scene);
buildChinatown(data, world, scene);
buildPlaces(data, world, scene);
buildRails(data, world, scene);
await shrink(); stage('Waking the city', 0.58); await breathe();
const traffic = new Traffic(data, world, scene), people = new People(await (await fetch(stamped('./assets/people.json'))).json(), await peoplePicture(), data, world, scene);
for (const o of scene.children) if (o.isMesh && !o.children.length) { o.updateMatrix(); o.matrixAutoUpdate = false; } // the city never moves, and traffic and people place their own copies
const hero = new Hero(world, scene, await loadHero(renderer, reflect));
sky.set('golden', renderer); traffic.ferryMesh.userData.mirrored = true;

const TIMES = ['golden', 'day', 'night'];
const input = new Input($('view'), { stick: $('stick'), knob: $('knob'), jump: $('jump'), swing: $('swing'), trick: $('trick') });
const follow = new Follow(camera, world), quality = new Quality(renderer, lens), map = new CityMap(data, $('minimap'), $('map'), travel);
if (lens) { lens.watch(scene.getObjectByName('water')); lens.sun = sky.sun; lens.body = hero.pos; }
hero.fine(renderer, quality.phone ? 768 : 1024);
const specks = new Particles(scene, quality.phone ? 260 : 420);
const sound = new Sound(world, data); const style = new Style(hero, { chime: (...notes) => sound.chime(...notes) }); hero.on = (what, k, name) => { specks.heard(what, k, hero.pos, hero.vel); sound.hero(what, k, hero.pos); style.heard(what, k, name); drones.heard(what); jobs.missions?.heard(what, k); };
if (quality.phone) sky.small();
const jobs = new Jobs(world, scene, hero, {
  go: (x, z, heading) => { put(x, z, 0, heading); if (matchMedia('(pointer: fine)').matches) input.capture(); },
  time: (name) => { const old = sky.name; if (name !== old) setTime(name); return old; },
  chime: (...notes) => sound.chime(...notes), bank: () => style.bank(), pay: (name, points) => style.award(name, points),
  page: (name) => page(name),
  pause: (open) => { sound.pause(open); input.enabled = playing && !open; input.release(); if (open) document.exitPointerLock?.(); else if (matchMedia('(pointer: fine)').matches) input.capture(); },
});
jobs.missions = new Missions(world, scene, hero, { jobs, people });
style.on = (what, got) => { if (jobs.stage === 'run') jobs.points += got; }; // moves made on a run count towards its score
const story = new Story(jobs, world, scene, { put, pause: jobs.ui.pause, rival: async () => twin(hero) });
const surprises = new Surprises(world, scene, hero, traffic, people, jobs, { chime: (...notes) => sound.chime(...notes), award: (name, points) => style.award(name, points), kerb: (x, z) => jobs.kerb(x, z) });
const wardrobe = new Wardrobe(hero, quality.phone, (o) => { renderer.setRenderTarget(lens?.small ?? null); const ready = renderer.compileAsync(o, camera, scene); renderer.setRenderTarget(null); return ready; });
const rewards = new Rewards(world, scene, hero, { style, jobs, story, surprises, wardrobe }, { chime: (...notes) => sound.chime(...notes) });
const drones = new Drones(world, scene, hero, { jobs, story, surprises, style, sound }); jobs.drones = drones;
const opening = new Opening(world, hero, { story, jobs, drones, follow }, { put, chime: (...notes) => sound.chime(...notes), time: (name) => { if (sky.name !== name) setTime(name); }, pause: jobs.ui.pause, home: () => { put(56, -28); jobs.sheet(); } });
const letter = new Letter(hero, { rewards, story, jobs, surprises, drones });
const title = new Title(world, scene, camera, renderer, hero, sky, traffic, quality);
let playing = false, last = 0, tick = 0;

function put(x, z, y = 0, heading = 3.03) {
  if (title.on) title.leave(); drones.stop();
  const p = y ? { x, y, z } : world.openSpot(x, z);
  hero.place(p.x, y ? world.floorAt(x, z, y) : world.floorAt(p.x, p.z, p.y + 0.3), p.z, heading); follow.snap(hero); traffic.fresh = people.fresh = true;
}
/** From the start screen to where the game begins. */
function begin() { put(56, -28); tick = 0; follow.pitch = 0.02; follow.update(0.1, hero, { x: 0, y: 0 }); hero.update(0.016, new THREE.Vector3(), false, false, false); }
function travel([, x, z, y, heading]) { jobs.drop(); put(x, z, y, heading); page(null); }
/** The menu is four pages behind one bar of tabs; opening one closes the others. No name closes it. jobs.js and rewards.js fill the first two. */
const PAGES = { jobs: 'board', gear: 'board', map: 'map', settings: 'settings' }; let shown = null;
function page(name) {
  if (name === shown) return; const was = shown; shown = name; document.body.classList.toggle('paged', !!name); $('tabs').hidden = !name;
  for (const id of new Set(Object.values(PAGES))) $(id).hidden = PAGES[name] !== id;
  for (const b of $('tabs').querySelectorAll('[data-tab]')) { if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); if (b.dataset.tab === name && !was) b.focus({ preventScroll: true, focusVisible: false }); }
  jobs.ui.pause(!!name); if (name === 'settings') { sound.pause(false); showSound(); $('settings').scrollTop = 0; } if (name === 'map') showMap(); if (!name) $('view').focus();
}
function openTab(name) { if (opening.on) name = 'settings'; if (name === 'jobs') jobs.sheet(); else if (name === 'gear') rewards.sheet(); else page(name); } // the chase stops only for the settings
function showMap() { map.drawBig(hero.pos, hero.heading, jobs); }
function setTime(name) { sky.set(name, renderer); for (const b of $('times').children) b.setAttribute('aria-pressed', b.dataset.time === name); }
const nextTime = () => !opening.on && setTime(TIMES[(TIMES.indexOf(sky.name) + 1) % 3]);

function showSound() {
  $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Muted. Tap to unmute' : 'Mute everything';
  for (const n of ['music', 'effects']) { const v = Math.round(sound[n] * 100); $(n).value = v; $(n).previousElementSibling.querySelector('output').textContent = v ? `${v}%` : 'Off'; }
}
function mute() { sound.mute(); showSound(); }

/** Forget everything but the sound settings, and begin again as a new player. */
function startOver() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('harbourlight.') && k !== 'harbourlight.sound' && k !== 'harbourlight.blur') localStorage.removeItem(k); } catch { /* storage is off */ }
  surprises.stop(); drones.stop(); for (const part of [jobs, story, style, surprises, drones, rewards]) part.forget();
  $('wipe').close(); page(null); if (playing) opening.start(); else play();
}
/** Is there anything to lose? */
const begun = () => opening.seen || style.total > 0 || rewards.data.rivets.length > 0 || Object.keys(jobs.best).length > 0;
function askStartOver() {
  const some = (n, one, many = `${one}s`) => n > 0 && `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`, d = rewards.data;
  const list = [some(story.ever.size, 'story chapter'), some(rewards.purse, 'point'), some(Object.values(d.up).reduce((a, b) => a + b, 0), 'upgrade'), some(d.own.length - 1, 'outfit you bought', 'outfits you bought'), some(d.rivets.length, 'rivet'), some(Object.keys(jobs.best).length, 'best time')].filter(Boolean);
  $('loss').textContent = `${list.length ? `You’ll lose ${new Intl.ListFormat('en-AU').format(list)}` : 'You’ll lose any progress so far'}. Your settings stay.`; $('wipe').showModal(); $('wipe').querySelector('.shut').focus({ focusVisible: false });
}

/** Advance the game by dt seconds; drawing is separate so tests can run it without a screen. */
function step(dt) {
  if (story.still) return; // a question in mid-air
  const i = input.read(dt); dt *= opening.steer(i, dt);
  if (i.presses.has('KeyM')) openTab('map');
  if (i.presses.has('KeyT')) nextTime();
  if (i.presses.has('KeyJ') || i.presses.has('Escape')) openTab('jobs');
  if (i.presses.has('KeyU')) rewards.sheet();
  if (i.presses.has('KeyN')) { mute(); jobs.say(sound.muted ? 'Muted' : 'Sound on', ''); }
  if (i.presses.has('KeyR')) put(hero.safe.x, hero.safe.z);
  const yaw = i.aim ?? follow.yaw, s = Math.sin(yaw), c = Math.cos(yaw);
  hero.update(dt, new THREE.Vector3(s * i.y - c * i.x, 0, c * i.y + s * i.x), i.run, i.jump, i.presses.has('Space'), { held: i.swing, pressed: i.presses.has('Swing'), yaw, up: i.up, trick: i.trick, tricked: i.presses.has('Trick') || (i.presses.has('Tug') && !!hero.gear.line) });
  if (hero.splashed) hero.place(hero.safe.x, hero.safe.y + 0.1, hero.safe.z);
  const view = { x: s, z: c };
  traffic.update(dt, hero.pos, view); hero.ride(traffic.riding); people.update(dt, hero.pos, view); hero.sync();
  follow.update(dt, hero, i.look); sky.adjust(dt, world, hero.pos, renderer);
  env.uTime.value += dt; specks.update(dt, renderer.domElement.height, camera.fov); jobs.update(dt); surprises.update(dt); drones.update(dt); rewards.update(dt); letter.update(dt); style.update(dt); story.update(dt); sound.update(dt, hero, { night: sky.name === 'night', job: jobs.stage === 'run' });
}

const paint = () => { if (!lens) return renderer.render(scene, camera); const { u } = lens, { low, high, colour, lift } = sky.grade; u.uWet.value = sky.wet; u.uLow.value.set(...low); u.uHigh.value.set(...high); u.uColour.value = colour; u.uLift.value = lift; lens.render(scene, camera); };

function draw() {
  hero.drawGear(camera); traffic.draw(camera.position); people.draw(camera.position, quality.detail);
  sky.follow(hero.pos, camera.getWorldDirection(new THREE.Vector3()));
  if (tick % 10 === 0) city.cull(camera.position, env.uNight.value > 0.5, quality.detail);
  if (tick % 15 === 0) { $('street').textContent = map.street(hero.pos.x, hero.pos.z); $('fps').textContent = quality.fps ? `${quality.fps} fps at ${Math.round(quality.scale * 100)}%` : ''; }
  if (tick++ % 3 === 1) map.draw(hero.pos, hero.heading, follow.yaw, jobs);
  jobs.draw(camera); surprises.draw(); drones.draw(); rewards.draw(camera.position); story.draw(camera);
  paint();
}

function loop(now) {
  if (!playing) return;
  requestAnimationFrame(loop);
  if (!quality.ready(now - last)) return;
  const real = (now - last) / 1000; last = now;
  if (shown || opening.dark) return;
  let left = Math.min(0.1, Math.max(0.001, real)); // small steps keep collisions solid when frames are slow
  step(Math.min(left, 1 / 30)); left -= 1 / 30;
  while (left > 0.002) { step(Math.min(left, 1 / 30)); left -= 1 / 30; }
  quality.frame(real, camera); draw();
}

function play() {
  if (title.on) { if (opening.seen) begin(); else opening.start(); } for (const d of document.querySelectorAll('dialog[open]')) d.close();
  document.body.classList.add('playing'); playing = input.enabled = true; last = performance.now();
  if (matchMedia('(pointer: fine)').matches) input.capture();
  sound.start(); showSound(); $('view').focus(); requestAnimationFrame(loop);
}
$('play').addEventListener('click', play);
document.addEventListener('visibilitychange', () => { if (!document.hidden && playing) mend(); }); // a phone may throw things out while the page is hidden
$('view').addEventListener('webglcontextrestored', () => location.reload());
$('minimap').addEventListener('click', () => { if (!opening.on) openTab('map'); });
$('menu').addEventListener('click', () => openTab('jobs')); $('close').addEventListener('click', () => page(null));
for (const b of $('tabs').querySelectorAll('[data-tab]')) b.addEventListener('click', () => openTab(b.dataset.tab));
$('times').addEventListener('click', (e) => { if (e.target.dataset.time) setTime(e.target.dataset.time); }); $('mute').addEventListener('click', mute);
const showBlur = (on) => { if (lens) lens.blur = on; $('blur').setAttribute('aria-pressed', on); $('blur').hidden = !lens; };
{ let on = !matchMedia('(prefers-reduced-motion: reduce)').matches; try { on = { on: true, off: false }[localStorage.getItem('harbourlight.blur')] ?? on; } catch { /* storage is off */ } showBlur(on); }
$('blur').addEventListener('click', () => { showBlur(!lens.blur); try { localStorage.setItem('harbourlight.blur', lens.blur ? 'on' : 'off'); } catch { /* storage is off */ } });
$('unstick').addEventListener('click', () => { put(hero.safe.x, hero.safe.z); page(null); });
$('restart').addEventListener('click', askStartOver); $('fresh').addEventListener('click', askStartOver); $('wiped').addEventListener('click', startOver);
for (const n of ['music', 'effects']) $(n).addEventListener('input', () => { if (sound.muted) sound.mute(false); sound.volume(n, $(n).value / 100); showSound(); if (n === 'effects') sound.hero('land', 0.5, hero.pos); });
addEventListener('keydown', (e) => { const to = { KeyJ: 'jobs', KeyU: 'gear', KeyM: 'map', Escape: shown }[e.code]; if (!shown || !to || document.querySelector('dialog[open]')) return; e.stopImmediatePropagation(); if (e.repeat) return; if (to === shown) page(null); else openTab(to); }, true); // the same key again closes its page
addEventListener('resize', () => { quality.apply(camera); if (title.on) title.frame(0); if (!playing) draw(); if (shown === 'map') showMap(); });

setTime('golden'); quality.apply(camera); title.enter();
stage('Preparing the light', 0.66, 2);
await Promise.all([sky.ready, rewards.dressed]); renderer.setRenderTarget(lens?.small ?? null); await renderer.compileAsync(scene, camera); const mend = await upload(renderer, scene, camera, env, quality.phone, (k) => stage('Preparing the light', 0.7 + 0.3 * k)); // all of it goes up before play, or frames stall when a part is first seen
renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = true; draw();
if (story.ever.size || rewards.data.rivets.length) { $('saved').textContent = `${story.ever.size} of ${story.chapters.length} chapters done · ${rewards.data.rivets.length} of ${RIVETS.length} rivets`; $('saved').hidden = false; }
$('fresh').hidden = !begun(); $('stage').hidden = true; $('play').hidden = false; if (!document.querySelector('dialog[open]')) $('play').focus({ focusVisible: false }); // someone may be reading the controls
$('poster').classList.add('gone'); setTimeout(() => $('poster').remove(), 1500); title.run(draw); // the still gives way to the live view, and its memory with it

// Test hook: render one frame from a given place.
window.shot = (o) => {
  playing = title.on = false; renderer.shadowMap.needsUpdate = true; renderer.setPixelRatio(1);
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = o.fov ?? 62; camera.updateProjectionMatrix();
  sky.eyes = 1; sky.set(o.time ?? 'golden', renderer);
  if (o.hero) { hero.place(o.hero[0], o.hero[1] + (o.hero[1] < 40 ? height(o.hero[0], o.hero[2]) : 0), ...o.hero.slice(2)); hero.grounded = true; const wish = new THREE.Vector3(Math.sin(o.hero[3]), 0, Math.cos(o.hero[3])).multiplyScalar(o.still ? 0 : 1); for (let i = 0; i < (o.frames ?? 60); i++) hero.update(1 / 60, wish, true, false, false); }
  camera.position.set(...o.eye); camera.lookAt(...o.look);
  if (o.near) { const [side, up, front] = o.near, f = new THREE.Vector3(Math.sin(hero.heading), 0, Math.cos(hero.heading)), a = hero.pos.clone(); camera.position.set(a.x + f.x * front + f.z * side, a.y + up, a.z + f.z * front - f.x * side); camera.lookAt(a.x, a.y + (o.aim ?? 1.1), a.z); }
  if (o.behind) { const f = new THREE.Vector3(Math.sin(hero.heading), 0, Math.cos(hero.heading)); camera.position.copy(hero.pos).addScaledVector(f, -o.behind).add(new THREE.Vector3(f.z * -0.7, o.up ?? 1.9, f.x * 0.7)); camera.lookAt(hero.pos.x + f.x * 20, hero.pos.y + (o.lookUp ?? 4), hero.pos.z + f.z * 20); }
  if (o.hero) { traffic.fresh = people.fresh = true; const a = { x: Math.sin(hero.heading), z: Math.cos(hero.heading) }; for (let i = 0; i < 60 * (o.wait ?? 2); i++) { traffic.update(1 / 60, hero.pos, a); people.update(1 / 60, hero.pos, a); } }
  traffic.draw(camera.position); people.draw(camera.position);
  const f = camera.getWorldDirection(new THREE.Vector3()); sky.follow(o.hero ? hero.pos : camera.position, f);
  specks.update(0, h, camera.fov); if (lens) { lens.still = true; lens.seen = o.water ? 2 : 0; }
  env.uTime.value = 10; city.cull(camera.position, env.uNight.value > 0.5);
  paint();
  const { calls, triangles } = lens?.info ?? renderer.info.render;
  return { calls, tris: triangles, hero: hero.pos.toArray(), url: renderer.domElement.toDataURL('image/jpeg', 0.92) };
};
window.game = { scene, traffic, people, world, hero, input, follow, step, draw, put, map, quality, data, PLACES, jobs, story, travel, sky, sound, style, surprises, rewards, wardrobe, title, begin, drones, opening, letter, lens, specks }; window.ready = true;
