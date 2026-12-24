// What years of traffic leave on a street: darker wheel tracks, a line of oil, iron covers, and concrete gutters with drains along the kerbs.
// Only the stretch around the player exists: a few hundred flat pieces that are laid out again as the player moves on.
import * as THREE from 'three';
import { env, lit } from './sky.js';
import { height } from './ground.js';

const REACH = 125, PIECE = 6;

const flat = (mesh) => { mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return mesh; };
/** An instanced sheet one metre square, lying flat; its shader gets vAt: metres across and along, and vSeed: a number of its own. */
function sheet(count, key, options, body, order) {
  const mat = lit(new THREE.MeshLambertMaterial({ polygonOffset: true, ...options }), key, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt; flat varying float vSeed; flat varying float vLong;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vLong = length(instanceMatrix[2].xyz); vAt = position.xz * vec2(length(instanceMatrix[0].xyz), vLong); vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt; flat varying float vSeed; flat varying float vLong;').replace('#include <map_fragment>', `{ vec2 at = vAt, g = vRay.xz + cameraPosition.xz; float px = max(length(fwidth(at)) * .7, 1e-4), far = smoothstep(${REACH}., ${REACH - 40}., length(vRay)); ${body} }`);
  });
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = flat(new THREE.InstancedMesh(g, mat, count)); m.renderOrder = order; return m;
}

export class Wear {
  constructor(data, world, scene, loops) {
    this.world = world; this.o = new THREE.Object3D(); this.at = null;
    this.lanes = loops.flatMap(({ p }) => p.slice(1).map((b, i) => [p[i][0], p[i][1], b[0], b[1]]).filter(([ax, az, bx, bz], i) => { const q = p[(i + 2) % p.length], d = Math.hypot(bx - ax, bz - az), e = Math.hypot(q[0] - bx, q[1] - bz); return d > 1 && d < 8 && ((bx - ax) * (q[0] - bx) + (bz - az) * (q[1] - bz)) / (d * e || 1) > 0.8; }));
    this.kerbs = []; for (const l of data.kerbLines) for (let i = 0; i + 3 < l.length; i += 2) {
      const [ax, az, bx, bz] = l.slice(i, i + 4).map((v) => v / 10), d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / PIECE); if (d < 0.05) continue;
      for (let k = 0; k < n; k++) this.kerbs.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, ax + ((bx - ax) * (k + 1)) / n, az + ((bz - az) * (k + 1)) / n]);
    }
    this.track = sheet(1100, 'wear', { transparent: true, depthWrite: false, polygonOffsetFactor: -2, polygonOffsetUnits: -30 }, `
      float a = abs(at.x), n = noise(g * vec2(.9)) * .6 + noise(g * 3.1) * .4, tracks = smoothstep(.34, .06, abs(a - .78)), oil = smoothstep(.42, .0, a) * smoothstep(.3, .75, n); float dark = tracks * (.16 + .16 * n) + oil * .3; vec3 c = vec3(.012);
      if (vSeed < .075) { vec2 q = at - vec2((fract(vSeed * 97.) - .5) * 1.3, 0.); bool pit = vSeed < .02; float d = pit ? max(abs(q.x) - .42, abs(q.y) - .3) : length(q) - .34; // iron covers, round or square
        float in_ = smoothstep(px, -px, d), rim = smoothstep(.05, .03, abs(d + .02)), patch_ = smoothstep(px, -px, d - .16); vec2 w = q / .07; float stud = px < .03 ? step(.35, fract(w.x + .5 * floor(w.y))) * step(.35, fract(w.y)) : .4; c = mix(mix(c, vec3(.03), patch_), vec3(.05, .048, .045) * (.6 + .9 * stud) * mix(1., .4, rim), in_); dark = mix(mix(dark, .55, patch_), 1., in_); }
      diffuseColor = vec4(c, dark * far);`, 0);
    this.gutter = sheet(2600, 'gutter', { transparent: true, depthWrite: false, polygonOffsetFactor: -3, polygonOffsetUnits: -40 }, `
      float along = at.y + vLong * .5, n = noise(g * 1.3) * .5 + noise(g * 7.) * .5, joint = smoothstep(.012 + px, .004, abs(fract(along / 1.5 + .5) - .5) * 1.5), wall = at.x + .5 * .42; // wall: metres out from the kerb
      vec3 c = vec3(.17, .165, .155) * (.6 + .55 * n) * (1. - .5 * joint) * mix(.45, 1., smoothstep(.0, .16, wall)); c = mix(c, vec3(.07, .055, .035), smoothstep(.62, .8, noise(g * vec2(2.3)) ) * smoothstep(.2, .02, wall) * .8); // leaves and dirt gather against the kerb
      if (vSeed < .05 && vLong > 2.) { vec2 q = vec2(wall - .2, at.y); float d = max(abs(q.x) - .19, abs(q.y) - .45); c = mix(c, vec3(.05) * (px < .03 ? step(.45, fract(q.y / .06)) : .5), smoothstep(px, -px, d)); }
      diffuseColor = vec4(c, far * smoothstep(.42, .42 - px * 2. - .01, wall));`, 0);
    scene.add(this.track, this.gutter);
  }

  /** Lay the pieces around a point, when it has moved on far enough. */
  update(x, z) {
    if (this.at && Math.hypot(this.at[0] - x, this.at[1] - z) < 14) return; this.at = [x, z];
    const { o, track, gutter, world } = this, near = (s) => Math.abs((s[0] + s[2]) / 2 - x) < REACH && Math.abs((s[1] + s[3]) / 2 - z) < REACH;
    const lay = (m, [ax, az, bx, bz], wide, shift, extra) => {
      if (m.count >= m.instanceMatrix.count) return; const d = Math.hypot(bx - ax, bz - az), nx = (bz - az) / d, nz = -(bx - ax) / d, ox = nx * shift, oz = nz * shift, a = height(ax + ox, az + oz), b = height(bx + ox, bz + oz), side = height((ax + bx) / 2 + nx * (shift + 0.6), (az + bz) / 2 + nz * (shift + 0.6)) - height((ax + bx) / 2 + nx * (shift - 0.6), (az + bz) / 2 + nz * (shift - 0.6));
      o.position.set((ax + bx) / 2 + ox, (a + b) / 2 - world.kerb + 0.02, (az + bz) / 2 + oz); o.rotation.set(Math.atan2(a - b, d), Math.atan2(bx - ax, bz - az), Math.atan2(side, 1.2), 'YXZ'); o.scale.set(wide, 1, Math.hypot(d, b - a) + extra); o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix);
    };
    track.count = gutter.count = 0;
    for (const s of this.lanes) if (near(s)) lay(track, s, 3, 0, 0);
    for (const s of this.kerbs) if (near(s)) {
      if (s.length < 5) { const d = Math.hypot(s[2] - s[0], s[3] - s[1]), mx = (s[0] + s[2]) / 2, mz = (s[1] + s[3]) / 2, nx = (s[3] - s[1]) / d, nz = -(s[2] - s[0]) / d; s.push(world.kind(mx + nx * 0.3, mz + nz * 0.3) === 'road'); if (!s[4]) { const [ax, az, bx, bz] = s; s.splice(0, 4, bx, bz, ax, az); s[4] = world.kind(mx - nx * 0.3, mz - nz * 0.3) === 'road'; } } // the road is on the left of each piece
      if (s[4]) lay(gutter, s, 0.42, 0.21, 0.02);
    }
    for (const m of [track, gutter]) { m.instanceMatrix.needsUpdate = true; m.visible = m.count > 0; }
  }
}
