// The street map: a small one that turns with the player, a full one for travelling, and street names.
export const PLACES = [
  ['Martin Place', 0, 0], ['Castlereagh Street', 56, 90], ['Circular Quay', 148, -676], ['Opera House', 519, -1012], ['The Rocks', -150, -938, 0, -1.72], ['Observatory Hill', -422, -875],
  ['Barangaroo Reserve', -739, -1189], ['Royal Botanic Garden', 422, -318], ['Queen Victoria Building', -235, 480], ['Town Hall', -304, 690], ['Archibald Fountain', 230, 384],
  ['St Mary’s Cathedral', 357, 375], ['Pyrmont Bridge', -723, 359], ['Harbour Bridge', -12, -1437, 55], ['Central Station', -262, 1598], ['Chinatown', -489, 1160, 0, 0.08], ['Railway Square', -480, 1700], ['Sydney Tower deck', -21.5, 335, 288],
];
const SCALE = 0.8, SMALL = 1.05;

export class CityMap {
  constructor(data, small, big, travel) {
    this.small = small; this.big = big;
    const [x0, z0, x1, z1] = data.bounds.map((v) => v / 10), c = (this.sheet = document.createElement('canvas')), g = c.getContext('2d');
    this.x0 = x0; this.z0 = z0; c.width = (x1 - x0) * SCALE; c.height = (z1 - z0) * SCALE;
    g.fillStyle = '#2f8f9d'; g.fillRect(0, 0, c.width, c.height);
    const trace = (l) => { for (let i = 0; i < l.length; i += 2) g[i ? 'lineTo' : 'moveTo']((l[i] / 10 - x0) * SCALE, (l[i + 1] / 10 - z0) * SCALE); };
    const fill = (shapes, colour) => { g.fillStyle = colour; for (const rings of shapes) { g.beginPath(); for (const r of rings) { trace(r); g.closePath(); } g.fill('evenodd'); } };
    fill(data.land, '#ece0c8'); fill(data.grass, '#a9c79a'); fill(data.road, '#fffaf0');
    fill(data.buildings.map((b) => (Array.isArray(b.r[0]) ? b.r : [b.r])), '#cdb992');
    g.strokeStyle = '#fffaf0'; g.lineCap = 'round';
    for (const d of data.decks) { g.lineWidth = Math.max(1.5, (d.w / 10) * 2 * SCALE); g.beginPath(); const flat = []; for (let i = 0; i < d.p.length; i += 3) flat.push(d.p[i], d.p[i + 1]); trace(flat); g.stroke(); }
    g.strokeStyle = '#ff6a1f'; g.lineWidth = 1.6; for (const l of data.trams) { g.beginPath(); trace(l); g.stroke(); } // light rail
    this.segs = [];
    for (const [name, lines] of Object.entries(data.streets)) for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) this.segs.push([name, l[i] / 10, l[i + 1] / 10, l[i + 2] / 10, l[i + 3] / 10]);
    this.spots = big.querySelector('.places');
    for (const p of PLACES) {
      const b = document.createElement('button');
      b.textContent = p[0]; b.addEventListener('click', () => travel(p)); this.spots.append(b);
    }
    this.plan = big.querySelector('canvas');
    this.plan.addEventListener('click', (e) => { const r = this.plan.getBoundingClientRect(); travel([null, x0 + ((e.clientX - r.left) / r.width) * (x1 - x0), z0 + ((e.clientY - r.top) / r.height) * (z1 - z0)]); });
  }

  street(x, z) {
    let best = 26, name = '';
    for (const [n, ax, az, bx, bz] of this.segs) {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) { best = d; name = n; }
    }
    if (name) return name;
    const [near, d] = PLACES.reduce((a, p) => { const q = Math.hypot(x - p[1], z - p[2]); return q < a[1] ? [p[0], q] : a; }, ['', 160]);
    return d < 160 ? near : 'Sydney';
  }

  #arrow(g, x, y, turn, size) {
    g.save(); g.translate(x, y); g.rotate(turn); g.beginPath(); g.moveTo(0, -size); g.lineTo(size * 0.7, size * 0.8); g.lineTo(0, size * 0.4); g.lineTo(-size * 0.7, size * 0.8); g.closePath();
    g.fillStyle = '#ff6a1f'; g.strokeStyle = '#0e2a38'; g.lineWidth = size * 0.25; g.stroke(); g.fill(); g.restore();
  }

  #dot(g, x, y, r, colour) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = colour; g.strokeStyle = '#0e2a38'; g.lineWidth = r * 0.5; g.stroke(); g.fill(); }

  draw(pos, heading, yaw, jobs) {
    const c = this.small, g = c.getContext('2d'), h = c.width / 2, k = (SMALL * c.width) / 160 / SCALE;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#2f8f9d'; g.fillRect(0, 0, c.width, c.width);
    g.translate(h, h); g.rotate(yaw - Math.PI); g.scale(k, k);
    g.drawImage(this.sheet, -(pos.x - this.x0) * SCALE, -(pos.z - this.z0) * SCALE);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // where to go next, held at the rim when it is further than the map shows; otherwise the parcels waiting nearby
    const goal = jobs.goal, s = Math.sin(yaw - Math.PI), q = Math.cos(yaw - Math.PI);
    for (const p of goal ? [goal] : jobs.jobs.map((j) => j.from)) {
      const dx = (p.x - pos.x) * SCALE * k, dz = (p.z - pos.z) * SCALE * k, far = Math.hypot(dx, dz), rim = h * 0.9; if (far > rim && !goal) continue;
      const n = Math.min(1, rim / far); this.#dot(g, h + (dx * q - dz * s) * n, h + (dx * s + dz * q) * n, c.width * (goal ? 0.045 : 0.03), goal?.colour ?? (goal && !goal.pass && goal !== jobs.job.from ? '#8fe3c0' : '#ffc266'));
    }
    for (const p of jobs.rewards?.near ?? []) { const dx = (p.x - pos.x) * SCALE * k, dz = (p.z - pos.z) * SCALE * k; if (Math.hypot(dx, dz) < h * 0.95) this.#dot(g, h + dx * q - dz * s, h + dx * s + dz * q, c.width * 0.022, '#c98f35'); } // a rivet close by
    for (const p of jobs.drones?.seen ?? []) { const dx = (p.x - pos.x) * SCALE * k, dz = (p.z - pos.z) * SCALE * k, n = Math.min(1, (h * 0.9) / Math.hypot(dx, dz)); this.#dot(g, h + (dx * q - dz * s) * n, h + (dx * s + dz * q) * n, c.width * 0.03, '#ff5a45'); }
    this.#arrow(g, h, h, yaw - heading, c.width * 0.05);
  }

  drawBig(pos, heading, jobs) {
    const c = this.plan, g = c.getContext('2d'), s = this.sheet;
    c.width = s.width; c.height = s.height; g.drawImage(s, 0, 0);
    const k = c.height / (c.clientHeight || c.height); // canvas pixels per screen pixel
    g.font = `700 ${14 * k}px Barlow, system-ui, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 4 * k; g.strokeStyle = '#f7efe0e6';
    const taken = []; // a name that would cover another is left out; its dot stays, and the list has them all
    for (const [n, x, z] of PLACES) { const w = g.measureText(n).width / 2 + 3 * k, u = Math.min(c.width - w, Math.max(w, (x - this.x0) * SCALE)), v = (z - this.z0) * SCALE, clear = v > 20 * k && !taken.some(([a, b, c]) => Math.abs(a - u) < c + w && Math.abs(b - v) < 15 * k); g.fillStyle = '#0e2a38'; if (clear) { taken.push([u, v, w]); g.strokeText(n, u, v - 7 * k); g.fillText(n, u, v - 7 * k); } g.beginPath(); g.arc((x - this.x0) * SCALE, v, 3 * k, 0, 7); g.fill(); }
    const at = (p) => [(p.x - this.x0) * SCALE, (p.z - this.z0) * SCALE], route = jobs.route;
    if (route.length) { g.beginPath(); g.moveTo(...at(pos)); for (const p of route) g.lineTo(...at(p)); g.strokeStyle = '#ff6a1f'; g.lineWidth = 3 * k; g.stroke(); }
    for (const p of route.length ? route : jobs.jobs.map((j) => j.from)) this.#dot(g, ...at(p), 5 * k, route.length && p === route.at(-1) ? '#8fe3c0' : '#ffc266');
    this.#arrow(g, (pos.x - this.x0) * SCALE, (pos.z - this.z0) * SCALE, Math.PI - heading, 9 * k);
    const box = c.parentElement; box.scrollTop = ((pos.z - this.z0) * SCALE) / k - box.clientHeight / 2; // on a phone the map is taller than its frame
  }
}
