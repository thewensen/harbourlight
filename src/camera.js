// Third-person camera: orbits the hero, slides in when a wall is behind it, and drifts back behind them on the move.
import * as THREE from 'three';

export class Follow {
  constructor(camera, world) { this.camera = camera; this.world = world; this.yaw = 0; this.pitch = 0.1; this.dist = 4.4; this.idle = 9; this.fly = 0; this.pace = 0; this.dip = 0; this.sink = 0; this.roll = 0; this.turn = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.eye = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.focus = new THREE.Vector3(); }

  snap(hero) { this.yaw = hero.heading; this.pitch = 0.1; this.focus.copy(hero.pos); this.pace = this.fly = this.sink = this.dip = this.roll = 0; this.turn = hero.heading; this.dist = 4; }

  update(dt, hero, look) {
    this.idle = look.x || look.y ? 0 : this.idle + dt;
    this.yaw -= look.x; this.pitch = Math.min(1.25, Math.max(-0.95, this.pitch + look.y));
    const speed = Math.hypot(hero.vel.x, hero.vel.z), fly = this.fly = this.fly + ((hero.grounded ? 0 : Math.min(1, hero.gear.line ? 1 : speed / 18)) - this.fly) * (1 - Math.exp(-3 * dt));
    if (this.idle > (hero.grounded ? 1.2 : 0.7) && speed > 1) {
      const d = Math.atan2(Math.sin(hero.heading - this.yaw), Math.cos(hero.heading - this.yaw));
      if (Math.abs(d) < 2.4) this.yaw += d * (1 - Math.exp(-(1.3 + fly) * dt));
    }
    if (this.idle > 0.7) this.pitch += ((hero.stunts.dive ? 0.62 : hero.vel.y < -14 ? 0.3 : 0.1) - this.pitch) * (1 - Math.exp(-(hero.stunts.dive ? 3 : 1.1) * fly * dt)); // look down into a long fall
    this.focus.x = hero.pos.x; this.focus.z = hero.pos.z;
    this.focus.y += (hero.pos.y - this.focus.y) * (1 - Math.exp(-(hero.grounded ? 14 : 22) * dt)); // smooths kerbs and steps
    const cp = Math.cos(this.pitch), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), pace = this.pace += (speed - this.pace) * (1 - Math.exp(-(speed > this.pace ? 2.2 : 1.6) * dt)), run = Math.min(1, pace / 10), rush = fly * Math.min(1, Math.max(0, pace - 9) / 24); // rush: how fast a swing is going, smoothed so the camera drifts rather than jumps
    const head = this.eye.set(this.focus.x - fz * 0.45, this.focus.y + 1.62, this.focus.z + fx * 0.45); // over the right shoulder
    if (this.world.isSolid(head.x, head.z, head.y)) head.set(this.focus.x, head.y, this.focus.z);
    this.dir.set(-fx * cp, Math.sin(this.pitch), -fz * cp);
    const want = 3.9 + run * 1.1 + fly * 1.1 + rush * 3.4, hit = this.world.raycast(head, this.dir, want + 0.35), room = hit ? Math.max(0.35, hit.distance - 0.35) : want;
    this.dist = room < this.dist ? room : this.dist + (room - this.dist) * (1 - Math.exp(-4 * dt));
    this.camera.position.copy(head).addScaledVector(this.dir, this.dist);
    this.camera.position.y = Math.max(this.camera.position.y, this.world.isLand(this.camera.position.x, this.camera.position.z) ? this.world.height(this.camera.position.x, this.camera.position.z) + 0.25 : -0.6);
    if (!this.calm) { // sink a little with a hard landing, and tip into turns on the line
      if (hero.landed < dt * 1.5) this.sink = Math.min(1, hero.pose.crouch); this.sink *= Math.exp(-7 * dt); this.dip += (this.sink - this.dip) * (1 - Math.exp(-20 * dt)); this.camera.position.y -= this.dip * 0.3 * Math.min(1, this.dist / 3);
      const d = Math.atan2(Math.sin(hero.heading - this.turn), Math.cos(hero.heading - this.turn)) / dt; this.turn = hero.heading; this.roll += (Math.max(-1, Math.min(1, d * 0.5)) * fly * 0.07 - this.roll) * (1 - Math.exp(-3 * dt));
    }
    this.camera.lookAt(this.camera.position.x - this.dir.x, this.camera.position.y - this.dir.y, this.camera.position.z - this.dir.z); if (!this.calm) this.camera.rotateZ(this.roll);
    const fov = (innerWidth < innerHeight ? 74 : 60) + run * 6 + rush * 11 + (this.calm ? 0 : hero.stunts.kick * 7);
    if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-5 * dt)); this.camera.updateProjectionMatrix(); }
    hero.root.visible = this.dist > 0.9;
  }
}
