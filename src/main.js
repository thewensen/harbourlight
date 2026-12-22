import * as THREE from 'three';
import { World } from './world.js';
import { buildCity } from './city.js';
import { buildLandmarks } from './landmarks.js';
import { Sky, env } from './sky.js';
import { loadSurfaces } from './surface.js';
import { Hero, loadHero } from './hero.js';

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.CustomToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.25, 7000), world = new World();
const data = await (await fetch('./data/city.json')).json();
const { reflect } = await loadSurfaces(data.bounds);
const sky = new Sky(scene), city = buildCity(data, world, scene);
buildLandmarks(data, world, scene);
const hero = new Hero(world, scene, await loadHero(renderer, reflect));
sky.set('golden', renderer);

// Test hook: render one frame from a given place.
window.shot = (o) => {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = o.fov ?? 62; camera.updateProjectionMatrix();
  sky.set(o.time ?? 'golden', renderer);
  if (o.hero) { hero.place(...o.hero); hero.grounded = true; const wish = new THREE.Vector3(Math.sin(o.hero[3]), 0, Math.cos(o.hero[3])).multiplyScalar(o.still ? 0 : 1); for (let i = 0; i < (o.frames ?? 60); i++) hero.update(1 / 60, wish, true, false, false); }
  camera.position.set(...o.eye); camera.lookAt(...o.look);
  if (o.near) { const [side, up, front] = o.near, f = new THREE.Vector3(Math.sin(hero.heading), 0, Math.cos(hero.heading)), a = hero.pos.clone(); camera.position.set(a.x + f.x * front + f.z * side, a.y + up, a.z + f.z * front - f.x * side); camera.lookAt(a.x, a.y + (o.aim ?? 1.1), a.z); }
  if (o.behind) { const f = new THREE.Vector3(Math.sin(hero.heading), 0, Math.cos(hero.heading)); camera.position.copy(hero.pos).addScaledVector(f, -o.behind).add(new THREE.Vector3(f.z * -0.7, o.up ?? 1.9, f.x * 0.7)); camera.lookAt(hero.pos.x + f.x * 20, hero.pos.y + (o.lookUp ?? 4), hero.pos.z + f.z * 20); }
  const f = camera.getWorldDirection(new THREE.Vector3()); sky.follow(o.hero ? hero.pos : camera.position, f);
  env.uTime.value = 10; city.cull(camera.position, env.uNight.value > 0.5);
  renderer.render(scene, camera);
  return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, hero: hero.pos.toArray(), url: renderer.domElement.toDataURL('image/jpeg', 0.92) };
};
window.world = world; window.ready = true;
