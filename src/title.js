// The start screen: Eddie on a rooftop above Circular Quay at sunset. A still of this same view (assets/title, made by tools/title.cjs) shows
// while the city loads, then fades into the live one, so both must be framed alike. The words and buttons are in index.html.
import * as THREE from 'three';
import { env } from './sky.js';

const SPOT = [338, -762.5, -2.95]; // where Eddie stands, and which way he faces
// shape: the still's width over its height. Taller or narrower screens cut its sides off, and wider ones its top and bottom, just as CSS does with the still.
const TALL = { shape: 0.75, turn: -2.9, back: 3.7, side: 0.5, up: 2, tilt: -0.12, fov: 62 }, WIDE = { shape: 2.2, turn: -2.69, back: 3.6, side: 1.9, up: 2, tilt: -0.06, fov: 46 };
const DIM = 0.74, REST = 90, SLOW = 0.07; // exposure, for a deeper sunset; seconds before the picture holds still, to spare the battery; a frame too long to be worth moving

export class Title {
  constructor(world, scene, camera, renderer, hero, sky, traffic, quality) { Object.assign(this, { world, scene, camera, renderer, hero, sky, traffic, quality }); this.on = false; this.time = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; }

  enter() {
    const [x, z, turn] = SPOT; this.on = true; this.hero.place(x, this.world.floorAt(x, z, 400), z, turn); this.hero.update(0.016, new THREE.Vector3(), false, false, false); this.hero.root.visible = true;
    this.traffic.fresh = true; this.traffic.update(0.016, this.hero.pos, { x: Math.sin(turn), z: Math.cos(turn) }); this.sky.eyes = DIM; this.renderer.toneMappingExposure = this.sky.exposure * DIM; this.frame(0);
  }

  /** Hand everything back to the game. */
  leave() { this.on = false; this.sky.eyes = undefined; this.renderer.toneMappingExposure = this.sky.exposure; this.camera.fov = innerWidth < innerHeight ? 74 : 60; this.camera.updateProjectionMatrix(); }

  /** Frame the view, drifting slowly from where the still was taken. */
  frame(dt) {
    this.time += dt; const v = innerWidth < innerHeight ? TALL : WIDE, { camera, hero } = this, t = this.time, s = Math.sin(v.turn), c = Math.cos(v.turn), y = hero.pos.y;
    const sway = Math.sin(t * 0.16) * 0.45, lift = (1 - Math.cos(t * 0.11)) * 0.16, side = v.side + sway;
    camera.position.set(SPOT[0] - s * v.back + c * side, y + v.up + lift, SPOT[1] - c * v.back - s * side);
    const turn = v.turn + sway * 0.03; camera.lookAt(camera.position.x + Math.sin(turn), camera.position.y + v.tilt, camera.position.z + Math.cos(turn));
    camera.aspect = innerWidth / innerHeight; camera.fov = 2 * THREE.MathUtils.RAD2DEG * Math.atan(Math.tan(v.fov * THREE.MathUtils.DEG2RAD / 2) * Math.min(1, v.shape / camera.aspect)); camera.updateProjectionMatrix();
    env.uTime.value += dt; if (dt) { hero.update(dt, new THREE.Vector3(), false, false, false); this.traffic.update(dt, hero.pos, { x: s, z: c }); }
  }

  /** Keep the view moving until the game starts, unless this device finds it hard work. */
  run(draw) {
    if (this.calm) return; let last = performance.now(), late = 0; const from = this.time;
    const next = (now) => {
      if (!this.on || this.time - from > REST) return; const dt = (now - last) / 1000; if (dt < 0.028) return requestAnimationFrame(next); // 30 a second is plenty
      last = now; late = dt > SLOW ? late + 1 : 0; if (late > 5) return; this.frame(Math.min(dt, 0.05)); draw(); requestAnimationFrame(next);
    }; requestAnimationFrame(next);
  }
}
