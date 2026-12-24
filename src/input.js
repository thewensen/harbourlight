// Keyboard, mouse, touch and gamepad, merged into one state the game reads each frame.
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

export class Input {
  constructor(view, { stick, knob, jump, swing, trick }) {
    this.keys = new Set(); this.look = { x: 0, y: 0 }; this.touch = { x: 0, y: 0, jump: false, swing: false, trick: false, up: false }; this.mouse = false; this.presses = new Set();
    this.view = view; this.enabled = false;
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code in MOVE || e.code === 'Space') e.preventDefault();
      if (!e.repeat) this.presses.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());

    for (const n of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(n, (e) => e.preventDefault()); // no pinch zoom or long-press menus on phones

    const drags = new Map(); // pointer id -> what it is doing
    view.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') { if (document.pointerLockElement === view) { this.mouse = true; this.presses.add('Swing'); return; } this.capture(); }
      const steer = e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && ![...drags.values()].some((d) => d.steer);
      drags.set(e.pointerId, { steer, x: e.clientX, y: e.clientY });
      try { view.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      if (steer) { stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('held'); }
    });
    view.addEventListener('pointermove', (e) => {
      const d = drags.get(e.pointerId);
      if (document.pointerLockElement === view) { this.look.x += e.movementX; this.look.y += e.movementY; return; }
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.steer) { const k = e.pointerType === 'mouse' ? 1.4 : 2; this.look.x += dx * k; this.look.y += dy * k; d.x = e.clientX; d.y = e.clientY; return; }
      const r = Math.hypot(dx, dy), k = Math.min(1, 56 / (r || 1));
      this.touch.x = (dx * k) / 56; this.touch.y = (-dy * k) / 56;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    });
    const end = (e) => {
      if (e.pointerType === 'mouse') this.mouse = false;
      if (drags.get(e.pointerId)?.steer) { this.touch.x = this.touch.y = 0; knob.style.transform = ''; stick.classList.remove('held'); stick.style.left = stick.style.top = ''; }
      drags.delete(e.pointerId);
    };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    // The thumb that holds Swing has two more moves, without lifting: up to pull up the strand, and right onto Boost (or down) for a boost. Coming back makes it ready for another.
    let from = null; const tugged = (on) => { this.tugged = on; trick.classList.toggle('held', on || this.touch.trick); }; this.tugged = false;
    swing.addEventListener('pointermove', (e) => {
      if (!this.touch.swing || !from) return; const right = e.clientX - from.x, up = from.y - e.clientY, b = trick.getBoundingClientRect();
      const there = right > 14 && e.clientX > b.left && e.clientY > b.top - 6;
      if (!this.tugged && (there || (right > 34 && right > up) || up < -26)) { this.presses.add('Tug'); tugged(true); } else if (this.tugged && !there && right < 20 && up > -14) tugged(false);
      this.touch.up = up > 30 && !this.tugged;
    });
    for (const [button, name, code] of [[jump, 'jump', 'Space'], [swing, 'swing', 'Swing'], [trick, 'trick', 'Trick']]) {
      button.addEventListener('pointerdown', (e) => { e.preventDefault(); try { button.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } this.touch[name] = true; if (name === 'swing') { from = { x: e.clientX, y: e.clientY }; tugged(false); } this.presses.add(code); button.classList.add('held'); });
      for (const n of ['pointerup', 'pointercancel']) button.addEventListener(n, () => { this.touch[name] = false; if (name === 'swing') { this.touch.up = false; tugged(false); } button.classList.remove('held'); });
    }
  }

  /** Hide the cursor and use it to look around. Must be called from a click; dragging still works if it is refused. */
  capture() {
    if (document.pointerLockElement === this.view) return;
    try { this.view.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here */ }
  }

  release() { this.keys.clear(); this.touch.jump = this.touch.swing = this.touch.trick = this.touch.up = this.mouse = false; }

  /** Everything since the last call: move (length 0..1), look in radians, and buttons. */
  read(dt) {
    let x = this.touch.x, y = this.touch.y, run = Math.hypot(x, y) > 0.75, jump = this.keys.has('Space') || this.touch.jump;
    for (const k of this.keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
    let swing = this.touch.swing || this.mouse || this.keys.has('KeyE');
    if (this.presses.has('KeyE')) this.presses.add('Swing');
    let trick = this.touch.trick || this.keys.has('KeyQ'); if (this.presses.has('KeyQ')) this.presses.add('Trick');
    run ||= this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    let lx = this.look.x * 0.0024, ly = this.look.y * 0.0024;
    const pad = navigator.getGamepads?.()[0];
    if (pad?.connected) {
      const dead = (v) => (Math.abs(v ?? 0) < 0.16 ? 0 : v);
      const px = dead(pad.axes[0]), py = dead(pad.axes[1]);
      x += px; y -= py; run ||= Math.hypot(px, py) > 0.85 || !!pad.buttons[6]?.pressed;
      lx += dead(pad.axes[2]) * dt * 2.8; ly += dead(pad.axes[3]) * dt * 2;
      const a = !!pad.buttons[0]?.pressed;
      if (a && !this.padJump) this.presses.add('Space');
      this.padJump = a; jump ||= a;
      const r = !!(pad.buttons[7]?.pressed || pad.buttons[5]?.pressed);
      if (r && !this.padSwing) this.presses.add('Swing');
      this.padSwing = r; swing ||= r;
      const q = !!pad.buttons[2]?.pressed; if (q && !this.padTrick) this.presses.add('Trick'); this.padTrick = q; trick ||= q;
    }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    const out = { x, y, run, jump, swing, trick, up: this.touch.up || (jump && swing), look: { x: lx, y: ly }, presses: this.presses };
    this.look.x = this.look.y = 0; this.presses = new Set();
    return out;
  }
}
