// What points are for: better gear for the cuffs, outfits (see outfits.js), and Nell's brass rivets hidden on top of Sydney's landmarks. Everything is earned by playing.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { lit } from './sky.js';
import { PAGES } from './letter.js';
import { OUTFITS } from './outfits.js';

const KEY = 'harbourlight.gear', $ = (id) => document.getElementById(id), make = (tag, cls, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; }, count = (n) => n.toLocaleString('en-AU');
const PRICE = [1500, 3500], CLOTH = 2000;
const UPGRADES = [
  { id: 'reach', name: 'Longer strands', note: 'Stick to buildings further away.', set: (h, n) => { h.gear.reach = 78 + n * 14; } },
  { id: 'boost', name: 'Bigger canister', note: 'Hold one more boost.', set: (h, n) => { h.stunts.room = 3 + n; } },
  { id: 'climb', name: 'Stronger wheel', note: 'Pull yourself up faster.', set: (h, n) => { h.gear.climb = 17 * (1 + n * 0.25); } },
  { id: 'grip', name: 'Grippy soles', note: 'Run along walls for longer.', set: (h, n) => { h.stunts.grip = 1.8 + n * 0.8; } },
];
// The first rewards were dyed hoodies. Nobody can earn them now, but whoever has one keeps it. tint: how the grey cloth is dyed
const HOODIES = [
  { id: 'black', name: 'Night shift black', tint: [0.2, 0.21, 0.23] }, { id: 'navy', name: 'Harbour navy', tint: [0.2, 0.32, 0.72] }, { id: 'green', name: 'Fig tree green', tint: [0.4, 1.15, 0.55] }, { id: 'cream', name: 'Sandstone', tint: [3.4, 2.7, 1.75] },
  { id: 'orange', name: 'Rigger orange', tint: [4.6, 1.25, 0.2] }, { id: 'wattle', name: 'Wattle yellow', tint: [4.6, 3.1, 0.35] }, { id: 'jacaranda', name: 'Jacaranda', tint: [1.9, 1.15, 3.6] },
];
// where the rivets are: x, z, about how high, and what Nell wrote on each
export const RIVETS = [
  ['Harbour Bridge', 79, -1623, 131, 'Best office in Sydney. No walls.'], ['Opera House', 494, -1087, 26, 'I told them it would never catch on. Nobody asked me.'], ['Queen Victoria Building', -241, 474, 76, 'Had my hair done downstairs, then came up here and ruined it.'], ['Town Hall', -249, 635, 62, 'Everyone meets on the steps. Meet me up here.'],
  ['St Mary’s Cathedral', 377, 400, 67, 'Said a quick hello. Closer than most people get.'], ['Central Station', -304, 1644, 77, 'If you’re late, blame the clock. If you’re early, climb it.'], ['General Post Office', -150, 34, 160, 'I posted your birthday cards from here, love.'], ['Observatory Hill', -436, -874, 59, 'For looking at the bridge when I wasn’t on it.'],
  ['Paddy’s', -398, 1288, 50, 'Six mangoes and a radio, five dollars.'], ['Sydney Tower', -37, 330, 296, 'Not one of mine. I checked the bolts anyway.'], ['Circular Quay', 53, -680, 15, 'Every ferry sounds like somebody coming home.'], ['Chinatown', -530, 1191, 54, 'Your grandad proposed over dumplings. I finished mine first.'],
  ['Pyrmont Bridge', -665, 374, 40, 'A bridge that opens. Show-off.'], ['Archibald Fountain', 271, 340, 60, 'Cool your feet. Don’t get caught.'], ['Barangaroo Reserve', -739, -1124, 60, 'Good rock to sit on. Mind the tide.'], ['Royal Botanic Garden', 370, -264, 60, 'Fell asleep under a tree here in 1961. Nobody tell the foreman.'],
];

function rivet() { // a mushroom head on a short shank
  const s = new Shape(), ring = (r0, y0, r1, y1, hex) => { s.color(hex); for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.2832, b = ((i + 1) / 18) * 6.2832, P = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r], m = (a + b) / 2, l = Math.hypot(y1 - y0, r0 - r1) || 1; s.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), [(Math.cos(m) * (y1 - y0)) / l, (r0 - r1) / l, (Math.sin(m) * (y1 - y0)) / l]); } }, G = '#e0ab4a', D = '#a9772c';
  ring(0, -0.42, 0.13, -0.42, D); ring(0.13, -0.42, 0.13, 0.02, D); ring(0.13, 0.02, 0.32, 0.02, D); let r = 0.32, y = 0.02; for (let k = 1; k <= 6; k++) { const a = (k / 6) * 1.5708, r1 = 0.32 * Math.cos(a), y1 = 0.02 + 0.22 * Math.sin(a); ring(r, y, r1, y1, G); r = r1; y = y1; } return s;
}

const fresh = () => ({ spent: 0, up: {}, own: ['grey'], wear: 'grey', rivets: [], read: 0, kept: true }); // what a new player has. kept: older hoodies are already counted, see below

export class Rewards {
  /** parts: { style, jobs, story, surprises, wardrobe }. */
  constructor(world, scene, hero, parts, ui) {
    Object.assign(this, parts, { world, hero, ui }); this.data = fresh(); let old = null; try { old = JSON.parse(localStorage.getItem(KEY)); Object.assign(this.data, old); } catch { /* storage is off */ }
    this.cloth = null; hero.root.traverse((o) => { if (o.isMesh && o.material.name === 'hoodie') this.cloth = o.material; }); this.told = 0; this.spin = 0; this.wait = 0;
    this.spots = RIVETS.map(([name, x, z, y]) => { const f = world.floorAt(x, z, y); return { name, x, z, y: (Number.isFinite(f) ? f : world.height(x, z)) + 1.05 }; });
    this.mesh = new THREE.InstancedMesh(rivet().geometry(), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.45, emissive: '#7a4c10', emissiveIntensity: 0.6 }), 'gear'), RIVETS.length); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh); this.o = new THREE.Object3D();
    this.jobs.rewards = this;
    if (!old?.kept) { const had = { orange: 'rigger', wattle: 'jumper', jacaranda: 'rivets' }; for (const c of HOODIES) if (had[c.id] && !this.data.own.includes(c.id) && this.earned({ id: had[c.id] })) this.data.own.push(c.id); this.data.kept = true; this.save(); } // hoodies that were earned, not bought, before there were outfits
    this.apply(); this.dressed = this.dress();
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage is off */ } }
  forget() { this.data = fresh(); this.told = this.wait = 0; this.apply(); this.dress(); this.hero.stunts.charge = 1; }
  get purse() { return Math.max(0, this.style.total - this.data.spent); }
  level(u) { return Math.min(PRICE.length, this.data.up[u.id] ?? 0); }
  apply() { for (const u of UPGRADES) u.set(this.hero, this.level(u)); }
  /** Put on what the save says. Resolves to whether that worked. */
  dress() { const id = this.data.wear, dyed = HOODIES.find((q) => q.id === id); this.cloth?.color.setRGB(...(dyed?.tint ?? [1, 1, 1])); return this.wardrobe.wear(dyed ? 'grey' : id); }
  helped() { return Object.values(this.surprises.counts).reduce((a, b) => a + b, 0); }
  /** Has an outfit been earned the other way? */
  earned(c) { return c.id === 'rigger' ? this.story.done >= this.story.chapters.length : c.id === 'jumper' ? this.helped() >= 5 : c.id === 'rivets' ? this.data.rivets.length >= RIVETS.length : false; }
  owns(c) { return c.free || this.data.own.includes(c.id) || this.earned(c); }

  /** Rivets not found yet that are close enough to show on the small map. */
  get near() { const p = this.hero.pos; return this.spots.filter((s, i) => !this.data.rivets.includes(i) && Math.hypot(s.x - p.x, s.z - p.z) < 75); }

  update(dt) {
    this.spin += dt; const p = this.hero.pos, d = this.data; this.spots.forEach((s, i) => { if (d.rivets.includes(i) || Math.hypot(s.x - p.x, s.z - p.z) > 2.6 || Math.abs(s.y - p.y - 0.9) > 2.6) return; d.rivets.push(i); this.save(); this.style.award(`Rivet ${d.rivets.length} of ${RIVETS.length}`, 250); this.jobs.say(s.name, `Nell: “${RIVETS[i][4]}”`); this.jobs.said = 6; this.ui.chime('E5', 'G5', 'B5'); });
    if (this.told < 1 && this.jobs.stage === 'idle' && !this.surprises.now && this.hero.grounded && this.purse >= PRICE[0] && UPGRADES.every((u) => !this.level(u)) && (this.wait += dt) > 3) { this.told = 1; this.jobs.say('You can afford an upgrade', 'Open the menu, then Upgrades'); }
    const won = this.jobs.stage === 'idle' && !this.surprises.now && this.hero.grounded && OUTFITS.find((c) => c.need && !d.own.includes(c.id) && this.earned(c)); if (won && (this.pause = (this.pause ?? 0) + dt) > 4) { this.pause = 0; d.own.push(won.id); this.save(); this.jobs.say(`New outfit: ${won.name}`, 'Open the menu, then Upgrades'); this.jobs.said = 5; this.ui.chime('C5', 'E5', 'G5'); }
  }
  draw(eye) {
    let n = 0; const { o } = this; this.spots.forEach((s, i) => { if (this.data.rivets.includes(i) || Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) > 420) return; o.position.set(s.x, s.y + Math.sin(this.spin * 2 + i) * 0.08, s.z); o.rotation.set(0.45, this.spin * 1.6 + i, 0, 'YXZ'); o.scale.setScalar(1.25); o.updateMatrix(); this.mesh.setMatrixAt(n++, o.matrix); }); this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- the workbench ----------

  sheet() {
    const board = $('board'), list = board.querySelector('.jobs'), { data: d } = this; board.querySelector('h2').textContent = 'Nell’s workbench'; board.querySelector('p').textContent = `${count(this.purse)} points to spend. Earn more with tricks, deliveries and helping people.`;
    const pips = (n, of) => { const e = make('span', 'stamps'); e.setAttribute('aria-label', `${n} of ${of}`); for (let i = 0; i < of; i++) e.append(make('i', i < n ? 'on' : '')); return e; }, head = (t) => make('h3', '', t);
    const ups = UPGRADES.map((u) => { const n = this.level(u), full = n >= PRICE.length, b = make('button', 'job'); b.dataset.gear = u.id; b.disabled = full || this.purse < PRICE[n]; b.append(make('b', '', u.name), pips(n, PRICE.length), make('span', '', u.note), make('em', '', full ? 'Fully upgraded' : `${count(PRICE[n])} points`)); return b; });
    const state = (c, own) => (this.changing === c.id ? 'Getting changed…' : d.wear === c.id ? 'Wearing it' : own ? 'Put it on' : c.need ?? `${count(CLOTH)} points`), card = (c, own, art) => { const b = make('button', 'job'); b.dataset.gear = c.id; b.disabled = !own && (!!c.need || this.purse < CLOTH); b.setAttribute('aria-pressed', d.wear === c.id); b.append(make('b', '', c.name), art); return b; };
    const fits = OUTFITS.map((c) => { const own = this.owns(c), art = new Image(108, 144); art.src = stamped(`./assets/outfits/${c.id}.webp`); art.alt = ''; art.loading = 'lazy'; const b = card(c, own, art); b.classList.add('fit'); b.append(make('span', '', c.note), make('em', '', state(c, own))); return b; });
    const old = HOODIES.filter((c) => d.own.includes(c.id)), cloth = old.map((c) => { const dot = make('i', 'swatch'); dot.style.background = `rgb(${c.tint.map((v) => Math.round(255 * Math.min(1, (v * 0.17) ** 0.4545))).join()})`; const b = card(c, true, dot); b.append(make('em', '', state(c, true))); return b; });
    const found = d.rivets.length, r = make('div', 'rivets'); r.append(...RIVETS.map(([name], i) => make('span', d.rivets.includes(i) ? 'on' : '', name)));
    list.classList.remove('one'); list.replaceChildren(head('Upgrades'), ...ups, head('Outfits'), ...fits, ...(old.length ? [head('Hoodies you already had'), ...cloth] : []), head(`Nell’s rivets, ${found} of ${RIVETS.length}`), make('span', 'tip', 'One brass rivet hides on or near each landmark. Look up. It shows on the small map when you’re close. Each has a page of Nell’s letter inside.'), r, ...(found ? [this.#letter()] : [])); this.jobs.foot('gear'); this.jobs.show();
  }
  /** The pages so far, to read again. */
  #letter() { const n = this.data.rivets.length, d = make('details', 'letter'); d.append(make('summary', '', `Read Nell’s letter, ${n} of ${PAGES.length} pages`), ...PAGES.slice(0, n).map((t) => make('p', '', t))); return d; }
  /** Show the sheet again as it was, with the same button in focus. */
  #again(id) { const top = $('board').scrollTop; this.sheet(); $('board').scrollTop = top; $('board').querySelector(`[data-gear=${id}]`)?.focus({ preventScroll: true }); }
  /** Put something on. An outfit takes a moment to load the first time. */
  async #change(id) {
    const before = this.data.wear, turn = (this.turn = (this.turn ?? 0) + 1); this.data.wear = this.changing = id; const ok = await this.dress(); if (this.turn !== turn) return; // something else was picked meanwhile
    this.changing = null; if (!ok) { this.data.wear = before; this.dress(); this.jobs.say('That outfit didn’t load', 'Check your connection and try again'); } this.save(); if ($('board').querySelector(`[data-gear=${id}]`)) this.#again(id);
  }
  tap(id) {
    const { data: d } = this, u = UPGRADES.find((q) => q.id === id), c = OUTFITS.find((q) => q.id === id) ?? HOODIES.find((q) => q.id === id);
    if (u) { const n = this.level(u); if (n >= PRICE.length || this.purse < PRICE[n]) return; d.spent += PRICE[n]; d.up[id] = n + 1; if (id === 'boost') this.hero.stunts.charge = 3 + n + 1; this.ui.chime('C5', 'G5'); }
    else if (c) { if (!this.owns(c)) { if (c.need || this.purse < CLOTH) return; d.spent += CLOTH; d.own.push(id); this.ui.chime('C5', 'G5'); } if (d.wear !== id) this.#change(id); }
    this.save(); this.apply(); this.#again(id);
  }
}
