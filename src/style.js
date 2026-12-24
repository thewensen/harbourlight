// Points for moving well. Every move adds to a run of moves; a run with more kinds of move in it is worth more. Touch the ground and it is banked, land badly and it is lost.
const KEY = 'harbourlight.style', $ = (id) => document.getElementById(id);
const WORTH = { catch: ['Dive catch', 120, 1], clean: ['Clean release', 40, 0], wall: ['Wall run', 60, 0], leap: ['Wall leap', 80, 1], skim: ['Street skim', 70, 0] }; // name, points, tugs earned
const FLIPS = { 'Double front flip': 200, Corkscrew: 140, Backflip: 120, 'Side flip': 120, 'Front flip': 100 }, MOST = 6;

export class Style {
  /** ui.chime(...notes) plays a little tune. */
  constructor(hero, ui) {
    this.hero = hero; this.ui = ui; this.total = 0; this.best = 0; this.on = () => {}; try { const s = JSON.parse(localStorage.getItem(KEY)); this.total = s?.total || 0; this.best = s?.best || 0; } catch { /* storage is off: points last until the page closes */ }
    this.reset(); this.shown = 0; this.told = '';
  }
  reset() { this.sum = 0; this.kinds = new Map(); this.down = 0; }
  forget() { this.reset(); this.total = this.best = 0; this.shown = 0; $('style').hidden = true; }
  get times() { return Math.min(MOST, Math.max(1, this.kinds.size)); }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ total: this.total, best: this.best })); } catch { /* storage is off */ } }

  /** Told about everything the hero does; see hero.on. */
  heard(what, k, name) {
    if (what === 'trick') return this.add(name, FLIPS[name] ?? 100, 1); if (what in WORTH) return this.add(...WORTH[what]);
    if (what === 'botch' || what === 'splash') { if (this.sum) this.show('Lost it', '', 'bad'); this.reset(); } else if (what === 'empty') this.show('No boost left', 'Tricks fill it', 'bad');
  }
  add(name, points, tugs) {
    const n = this.kinds.get(name) ?? 0; this.kinds.set(name, n + 1); points = Math.max(5, Math.round(points / (1 + n) / 5) * 5); this.sum += points; this.down = 0; if (tugs) this.hero.stunts.earn(tugs); // the same again is worth less each time
    this.show(`${name} +${points}`, this.kinds.size > 1 ? `${this.sum} × ${this.times}` : '');
  }
  bank() {
    if (!this.sum) return 0; const got = this.sum * this.times, many = this.kinds.size; this.reset(); this.total += got; const record = got > this.best; if (record) this.best = got; this.save();
    this.show(`+${got.toLocaleString('en-AU')}`, record && many > 1 ? 'Your best run of moves' : 'points', 'good'); if (many > 1) this.ui.chime('G5', 'C6'); this.on('bank', got); return got;
  }
  /** Points for something other than moves. */
  award(name, points) { this.total += points; this.save(); this.hero.stunts.earn(3); this.show(`+${points}`, name, 'good'); this.on('award', points); }
  show(big, small, how = '') { const e = $('style'); e.hidden = false; e.className = how; e.firstElementChild.textContent = big; e.lastElementChild.textContent = small; this.shown = how ? 1.6 : 3; }

  update(dt) {
    const h = this.hero; this.down = h.grounded && !h.roll && !h.move ? this.down + dt : 0; if (this.sum && this.down > 0.35) this.bank();
    if (this.shown > 0 && (this.shown -= dt) <= 0) { if (this.sum) this.shown = 0.5; else $('style').hidden = true; }
    const s = h.stunts, b = $('trick'), state = h.gear.locked ? '' : h.gear.line ? 'Boost' : h.grounded ? '' : 'Trick', key = `${state}${s.charge}${s.room}`; if (key === this.told) return; this.told = key;
    b.classList.toggle('ready', !!state && (state !== 'Boost' || s.charge >= 1)); b.firstElementChild.textContent = state || 'Trick'; b.lastElementChild.textContent = '●'.repeat(s.charge) + '○'.repeat(Math.max(0, s.room - s.charge)); b.setAttribute('aria-label', `${state || 'Trick'}, ${s.charge} of ${s.room} boosts`);
  }
}
