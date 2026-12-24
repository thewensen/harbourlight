// Clothes for Eddie. Each outfit is a file of its own (assets/outfits, made by tools/build_outfits.py), loaded only when it is worn and thrown away when it comes off.
// Its meshes hang on Eddie's own skeleton, so every move works in every outfit.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { lit } from './sky.js';
import { halve } from './lean.js';
import { squeeze } from './pack.js';

// need: earned some other way than with points
export const OUTFITS = [
  { id: 'grey', name: 'Eddie’s hoodie', note: 'The only one he owns. So far.', free: true },
  { id: 'buster', name: 'Southerly buster', note: 'Storm coat, hood up, gumboots. Ready for the 4 pm change.' },
  { id: 'paddys', name: 'Saturday at Paddy’s', note: 'A whole tracksuit and a hat, twelve dollars.' },
  { id: 'bondi', name: 'Bondi to Bronte', note: 'Banksia shirt, board shorts, thongs. Zinc on the nose.' },
  { id: 'racer', name: 'Topside’s fastest', note: 'Hooped jersey, long socks and a satchel. Bev found the cap.' },
  { id: 'blacktie', name: 'Opening night', note: 'Black tie, for the best seat on top of the Opera House.' },
  { id: 'rigger', name: 'Nell’s work gear', note: 'Bib and brace, tool belt and hard hat, straight off the bridge.', need: 'Finish the story' },
  { id: 'jumper', name: 'The thank-you jumper', note: 'Knitted by people you’ve helped. The bobble was a group decision.', need: 'Help out 5 times in the city' },
  { id: 'rivets', name: 'The bridge coat', note: 'Sixteen brass rivets, one for each you found. Lined in jacaranda.', need: 'Find every rivet' },
];
const SHINE = { gloss: 0.9, satin: 0.7, metal: 1, brass: 1, hard: 0.7, rubber: 0.6, wax: 0.6 }; // how much of the street each kind of surface reflects

export class Wardrobe {
  /** load.look(object): get something ready to draw, before it is shown. */
  constructor(hero, phone, look) {
    Object.assign(this, { hero, phone, look }); this.own = {}; this.worn = []; this.on = 'grey'; this.turn = 0;
    hero.root.traverse((o) => { if (o.isSkinnedMesh) this.own[o.material.name] = o; }); this.hair = this.own.hair.geometry; hero.wardrobe = this;
  }

  /** Change into an outfit. Resolves to false if it could not be loaded, or if another was picked meanwhile. */
  async wear(id) {
    const turn = ++this.turn; if (id === this.on) return true; if (id === 'grey') { this.#off(); this.on = id; return true; }
    let scene; try { ({ scene } = await new GLTFLoader().loadAsync(`./assets/outfits/${id}.glb`)); } catch (e) { console.warn(e); return false; }
    const { hide, brim } = scene.userData, made = [], group = new THREE.Group(), body = this.own.skin; scene.traverse((o) => { if (o.isSkinnedMesh) made.push(o); });
    if (this.phone) for (const { material: m } of made) if (m.map && !this.own[m.name]) await squeeze(m.map);
    const meshes = made.map(({ geometry, material: m }) => {
      const shared = this.own[m.name]; // bare skin and tucked-in jeans use Eddie's own pictures
      if (shared) m.dispose(); else {
        m.envMap = body.material.envMap; m.envMapIntensity = SHINE[m.name] ?? 0.4; lit(m, 'hero-outfit');
        for (const t of [m.map, m.normalMap]) if (t) { t.anisotropy = 4; if (t.isCompressedTexture) continue; if (this.phone && t === m.normalMap) halve(t); t.onUpdate = () => { const { width, height } = t.image; t.image.close?.(); t.source.data = { width, height }; t.onUpdate = null; }; } // once it is on the graphics chip, the copy in main memory can go
      }
      const o = new THREE.SkinnedMesh(geometry, shared?.material ?? m); o.bind(body.skeleton, body.bindMatrix); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.userData.outfit = true; group.add(o); return o;
    });
    const drop = () => { for (const o of meshes) this.#bin(o); }; if (turn !== this.turn) { drop(); return false; }
    await this.look?.(group); if (turn !== this.turn) { drop(); return false; }
    this.#off(); this.on = id; this.worn = meshes; for (const n of hide) this.own[n].visible = false; if (brim) this.own.hair.geometry = this.#under(brim); body.parent.add(...meshes); return true;
  }

  #off() { for (const o of this.worn) this.#bin(o); this.worn = []; for (const o of Object.values(this.own)) o.visible = true; if (this.own.hair.geometry !== this.hair) { this.own.hair.geometry.dispose(); this.own.hair.geometry = this.hair; } }
  #bin(o) { o.removeFromParent(); o.geometry.dispose(); if (!Object.values(this.own).some((q) => q.material === o.material)) { o.material.map?.dispose(); o.material.normalMap?.dispose(); o.material.dispose(); } }

  /** Only the hair that shows below a hat, whose edge is at one height in front and another behind. */
  #under([front, back]) {
    const g = this.hair, p = g.attributes.position, i = g.index, keep = [], below = (v) => p.getY(v) < back + (front - back) * Math.min(1, Math.max(0, (p.getZ(v) + 0.055) / 0.21)); for (let k = 0; k < i.count; k += 3) { const t = [i.getX(k), i.getX(k + 1), i.getX(k + 2)]; if (t.every(below)) keep.push(...t); }
    const out = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) out.setAttribute(n, a.clone()); out.setIndex(keep); return out;
  }

  /** Do something with Eddie back in the hoodie for a moment, such as copying the figure. */
  bare(what) {
    const { own, worn } = this, shown = Object.values(own).map((o) => [o, o.visible]), hair = own.hair.geometry; for (const o of worn) o.removeFromParent(); for (const [o] of shown) o.visible = true; own.hair.geometry = this.hair;
    try { return what(); } finally { for (const [o, v] of shown) o.visible = v; own.hair.geometry = hair; if (worn.length) own.skin.parent.add(...worn); }
  }
}
