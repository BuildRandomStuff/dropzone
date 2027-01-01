import { V, clamp, pick, rand } from './util.js';
import { salute } from './salute.js';

/*
  Commanders and the platoons they send. One officer per side stands behind the lines with a flag on his back and two
  men to guard him. He gathers a platoon, they walk out in formation, one half pins the enemy while the other half
  goes round the side, then everyone charges. Kill him and the men he sent stop working together.
*/
const a = V(), SHAPES = { line: (i, n) => [(i - (n - 1) / 2) * 2.7, Math.abs(i - (n - 1) / 2) * 0.35], wedge: (i) => [(i & 1 ? 1 : -1) * Math.ceil(i / 2) * 2.3, Math.ceil(i / 2) * 2.1], column: (i) => [i & 1 ? 1.2 : -1.2, (i >> 1) * 2.7] };
const flat = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

class Platoon {
  constructor(cmd, side, men, from, aim) { this.c = cmd; this.side = side; this.men = men; this.n = men.length; this.at = { ...from }; this.aim = aim; this.t = 0; this.phase = 'muster'; this.turn = 0; this.swap = 0; this.flank = Math.random() < 0.5 ? -1 : 1; this.shape = pick(['wedge', 'wedge', 'line', 'column']); this._face(); men.forEach((s, i) => { if (s.spot?.busy === s) s.spot.busy = null; s.unit = this; s.role = 'unit'; s.slot = i; s.stage = 0; s.at = false; s.spot = null; s.path = s.goal = null; s.free = false; s.hunted = false; }); }
  _face() { const x = this.aim.x - this.at.x, z = this.aim.z - this.at.z, l = Math.hypot(x, z) || 1; this.dx = x / l; this.dz = z / l; return l; }
  place(lat, back) { return { x: this.at.x - this.dz * lat - this.dx * back, z: this.at.z + this.dx * lat - this.dz * back }; }
  get live() { return this.men.filter((s) => !s.dead && s.unit === this); }
  speed(s) { return { muster: 4, parade: 1, march: 2.9, flank: s.slot & 1 ? 4.6 : 2, bound: 4.4 }[this.phase] || 3.5; }
  /** Where this man should be right now, or null to stay and shoot. */
  post(s) {
    const k = s.slot; if (this.phase === 'muster' || this.phase === 'parade') return this.place(...SHAPES.column(k)); if (this.phase === 'march') { const p = SHAPES[this.shape](k, this.n); return this.place(p[0], p[1] - 1.5); }
    if (this.phase === 'flank') return k & 1 ? { x: this.side2.x + (k - 3) * 0.9, z: this.side2.z + (k % 3) * 1.1 } : this.place((k - this.n / 2) * 1.9, 0); return this.turn === (k & 1) ? s.hop : null;
  }
  order(s) { const p = this.post(s); if (!p) { s.goal = null; return; } const d = flat(p, s.pos); if (d < 1.3) return; if (this.c.open || d < 7) { s.path = null; s.free = true; s.goal = p; } else if (!s.path) { s.free = false; s.goal = null; this.c.A._go(s, p.x, p.z); } }
  go(phase) { this.phase = phase; this.t = 0; for (const s of this.live) { s.goal = null; s.path = null; } }
  update(dt) {
    const A = this.c.A, g = A.g, L = this.live; this.t += dt; if (L.length < Math.max(2, this.n * 0.4)) { this.scatter(true); return; }
    let seen = null; for (const s of L) if (s.target && s.seen > 0.4 && s.tdist < 52) { const T = s.target; seen = T.isPlayer ? T.head : T.pos; break; } if (seen) for (const s of L) if (!s.target) s.last = { x: seen.x, y: seen.y, z: seen.z, t: g.time, err: 1 }; // one shouts, everybody knows
    if (this.phase === 'muster') { const r = L.filter((s) => flat(this.post(s), s.pos) < 5).length; if ((r >= L.length * 0.75 && this.t > 3) || this.t > 22) { this.go('parade'); this._parade(); } return; }
    if (this.phase === 'parade') { if (this.t > 2.6 || seen) { for (const s of L) s.sal = 0; this.go('march'); this.c.sent(this); } return; }
    if (this.phase === 'march') { const lag = L.reduce((x, s) => x + flat(this.post(s), s.pos), 0) / L.length, left = this._face(); if (lag < 4.5) { this.at.x += this.dx * 2.7 * dt; this.at.z += this.dz * 2.7 * dt; } if ((seen && left < 75) || left < 32 || this.t > 50) { const w = clamp(left * 0.35, 9, 22); this.side2 = this.place(this.flank * w, -left * 0.25); this.side2.x = clamp(this.side2.x, -108, 108); this.go('flank'); } return; }
    if (this.phase === 'flank') { const F = L.filter((s) => s.slot & 1), r = F.filter((s) => flat(this.post(s), s.pos) < 6).length; if (!F.length || r >= F.length * 0.6 || this.t > 13) { this.turn = 1; this.go('bound'); this._hop(); } return; }
    const mid = L.reduce((x, s) => x + flat(this.aim, s.pos), 0) / L.length; if (mid < 15 || this.t > 30) { this.charge(); return; } this.swap += dt; const M = L.filter((s) => (s.slot & 1) === this.turn); if (this.swap > 4.5 || (this.swap > 1.5 && M.every((s) => !s.hop || flat(s.hop, s.pos) < 1.6))) { this.turn ^= 1; this._hop(); }
  }
  /** Formed up: they salute their commander, he salutes back, and off they go. */
  _parade() { const c = this.side.chief, at = c ? c.pos : { x: this.at.x - this.dx * 30, z: this.at.z - this.dz * 30 }; for (const s of this.live) if (!s.target) salute(s, 1.9, at, 0.15 + s.slot * 0.05); if (c && !c.target) salute(c, 1.5, this.at, 0.7); }
  _hop() { this.swap = 0; const C = this.c.A.map.cover; for (const s of this.live) { if ((s.slot & 1) !== this.turn) continue; const x = this.aim.x - s.pos.x, z = this.aim.z - s.pos.z, l = Math.hypot(x, z) || 1, st = Math.min(l - 4, rand(9, 12)); let p = { x: s.pos.x + x / l * st + rand(-1.5, 1.5), z: s.pos.z + z / l * st }, bd = 5; if (this.c.open) for (const k of C) { const d = flat(k, p); if (d < bd) { bd = d; p = { x: k.x - x / l * (k.r + 0.7), z: k.z - z / l * (k.r + 0.7) }; } } s.hop = p; s.goal = null; s.path = null; s.held = 0; } }
  charge() {
    const A = this.c.A, M = A.map, f = M.fire[1 - this.side.team]; for (const s of this.live) { this.drop(s); s.stage = 1; s.wait = 0; s.crouchTo = 0; if (this.c.open) { const k = pick(f.filter((q) => Math.abs(q.x - this.aim.x) < 22)) || pick(f); s.goal = { x: k.x, z: k.z + (s.team ? 1 : -1) * 1.2, last: true }; s.free = true; } else { const l = [...(M.mid || []), ...f].filter((q) => !q.busy && flat(q, this.aim) < 24); s.stage = 0; if (l.length) { s.spot = pick(l); s.spot.busy = s; } } } A.g.audio.play('whistle', { pos: a.set(this.aim.x, 2, this.aim.z), gain: 0.9, rate: 1.6, ref: 30 }); this.end('charge');
  }
  drop(s) { s.unit = null; s.role = 'assault'; s.lane = clamp(s.pos.x + rand(-20, 20), -95, 95); s.goal = s.path = null; s.free = false; }
  /** Nobody is in charge any more: some duck, some run for home. */
  scatter(hurt) { const sg = this.side.team ? -1 : 1; for (const s of this.live) { this.drop(s); s.press = 1; s.duckT = rand(0.5, 2.5); s.stage = 1; s.wait = rand(3, 8); if (Math.random() < 0.55) { s.duckT = 0; s.run = rand(3, 5); s.free = true; s.goal = { x: s.pos.x + rand(-8, 8), z: s.pos.z + sg * rand(14, 26) }; } } this.end(hurt ? 'beaten' : 'lost'); }
  end(how) { this.over = how; if (this.side.team === 1) { this.c.lastEnd = { charge: 'reached their line and charged', beaten: 'beaten back with heavy losses', lost: 'fell apart when the commander was killed' }[how] || how; this.c.lost = (this.c.lost || 0) + this.men.filter((s) => s.dead).length; } for (const s of this.men) if (s.unit === this) this.drop(s); this.side.P = null; this.side.next = rand(30, 52) * (this.c.hurry || 1); this.c.done++; }
}

export class Command {
  constructor(A) { this.A = A; this.S = []; this.done = 0; }
  stop() { for (const k of this.S) if (k.P) for (const s of k.P.men) s.unit = null; this.S = []; }
  start(map) {
    this.S = []; this.done = 0; this.lost = 0; this.lastEnd = ''; const A = this.A, g = A.g; this.open = !map.mid; this.hurry = { easy: 1.5, hard: 0.7 }[g.settings.difficulty] || 1; if (A.remote || g.test || map.kind === 'ship') return;
    for (const t of [0, 1]) { if (A.list.filter((s) => s.team === t).length < 7) continue; const k = { team: t, sg: t ? -1 : 1, chief: null, next: rand(16, 30), P: null, down: 0 }, f = map.fire[t]; k.front = f.reduce((m, p) => Math.min(m, Math.abs(p.z)), 999); this.S.push(k); this.appoint(k, true); }
  }
  /** Somewhere behind the front where a flag can be seen from the other side. */
  _post(k) { const M = this.A.map, L = M.nodes.filter((n) => { const z = n.z * k.sg; return z > k.front + 6 && z < k.front + 34 && Math.abs(n.x) < 62; }); return L.length ? pick(L) : M.nodes[pick(Object.values(M.bases[k.team].yard))]; }
  appoint(k, now) {
    const A = this.A, free = A.list.filter((s) => s.team === k.team && !s.dead && !s.K && !s.ride && !s.unit && !s.officer && (s.role === 'line' || s.role === 'assault')); if (free.length < 4) { k.down = 8; return; } const p = this._post(k); if (!now) free.sort((x, y) => flat(x.pos, p) - flat(y.pos, p)); const [c, ...rest] = free; c.role = 'chief'; c.chief = true; c.hp = 170; c.nerve = 1; k.chief = c; k.men = rest.slice(0, 2); k.men.forEach((s, i) => { s.role = 'escort'; s.slot = i; }); k.post = p; k.move = rand(25, 45); for (const s of [c, ...k.men]) { if (s.spot?.busy === s) s.spot.busy = null; s.spot = null; s.at = false; s.stage = 0; s.path = s.goal = null; s.free = false; if (now) s.pos.set(p.x + rand(-1, 1), p.y, p.z + rand(-1, 1)); } k.side = k;
  }
  think(s) {
    if (s.unit) { s.unit.order(s); return true; } const k = this.S[this.S.findIndex((q) => q.team === s.team)]; if (!k || !k.chief) { s.role = 'assault'; return false; }
    if (s.role === 'escort') { const c = k.chief, x = c.pos.x + (s.slot ? 1.8 : -1.8), z = c.pos.z - k.sg * 1.6; if (Math.hypot(x - s.pos.x, z - s.pos.z) > 3.5 && !s.path) { if (flat(c.pos, s.pos) > 9) this.A._go(s, c.pos.x, c.pos.z); else { s.goal = { x, z }; s.free = true; } } return true; }
    if (!s.path && !s.goal && flat(k.post, s.pos) > 2.5) this.A._go(s, k.post.x, k.post.z); return true;
  }
  raise(k) {
    const A = this.A, g = A.g, hum = g.targets(k.team), P = hum.length ? pick(hum).head : null, M = A.map, O = k.plan?.t > g.time ? k.plan : null; /* orders from ChatGPT, if it is in command */ k.plan = null; let x = O ? { left: -46, centre: 0, right: 46 }[O.attack] ?? (P ? P.x : 0) + rand(-5, 5) : P && Math.random() < 0.75 ? P.x + rand(-14, 14) : rand(-60, 60); x = clamp(x, -78, 78); const ob = !this.open && M.gens ? (O ? [...M.gens].sort((p, q) => Math.abs(p.p.x - x) - Math.abs(q.p.x - x))[0] : pick(M.gens)).p : null, goal = ob ? { x: ob.x, z: ob.z } : { x, z: -k.sg * (k.front - 3) }, from = { x: clamp(goal.x + rand(-16, 16), -78, 78), z: k.sg * (k.front + (this.open ? 6 : 0)) }; if (P && this.open && -P.z * k.sg < k.front - 8 && P.z * k.sg < k.front) goal.z = P.z;
    const L = A.list.filter((s) => s.team === k.team && !s.dead && !s.ride && !s.officer && !s.unit && (!s.K || s.K.walks) && (s.role === 'line' || s.role === 'assault') && !(s.stage === 1 && s.goal)).sort((p, q) => flat(p.pos, from) - flat(q.pos, from)).slice(0, O?.men || 8); if (L.length < 5) { k.next = 9; return false; } k.P = new Platoon(this, k, L, from, goal); if (O) { k.P.smoke = O.smoke; k.P.flank = { left: 1, right: -1 }[O.flank] ?? k.P.flank * 0.25; if (O.grudge && P) for (const s of L) s.last = { x: P.x, y: P.y, z: P.z, t: g.time }; } k.chief.point = 2.5; return true;
  }
  /** Tell the people they are coming for, and blind them with smoke first. */
  sent(p) { const A = this.A, g = A.g, t = p.side.team; g.audio.play('horn', { pos: a.set(p.at.x, 3, p.at.z), gain: 1, ref: 40, rate: 0.85 }); if (p.smoke ?? this.open) for (const s of [-1, 0, 1]) { const q = V(p.at.x + (p.aim.x - p.at.x) * 0.42 + s * 9, 0, p.at.z + (p.aim.z - p.at.z) * 0.42); q.y = A.map.height(q.x, q.z) + 1; g.veil(q, 6.5, 13); } const k = this.S.find((q) => q.team === t); if (k.chief) k.chief.point = 2; this.tell(1 - t, 'PLATOON COMING', 3.4, 'Kill the commander with the flag to stop them'); }
  tell(team, t, s, sub) { const g = this.A.g; if (g.team === team) g.say(t, s, true, sub); g.net.tell('say', { a: t, s, b: true, c: sub, m: team }); }
  /** Somebody died. */
  fell(s, o) {
    if (!s.chief) { if (s.unit) { s.unit = null; } return; } s.chief = false; const k = this.S.find((q) => q.chief === s); if (!k) return; k.chief = null; k.down = rand(75, 105) * (k.team ? this.hurry : 1); for (const e of k.men) if (!e.dead && e.role === 'escort') { e.role = 'assault'; e.press = 1; } k.P?.scatter(false); const g = this.A.g; this.tell(1 - k.team, 'COMMANDER DOWN', 4, 'Their platoon is falling apart'); this.tell(k.team, 'OUR COMMANDER IS DEAD', 3.5, 'Another one takes over soon'); if (o.by === 'player') { g.save.add(60, 'Enemy commander'); g.events.xp?.(60); }
  }
  update(dt) { for (const k of this.S) { const c = k.chief; if (!c) { if ((k.down -= dt) <= 0) { this.appoint(k); if (k.chief) this.tell(1 - k.team, 'NEW ENEMY COMMANDER', 3, 'Look for the flag'); } continue; } if (c.point > 0) c.point -= dt; if ((k.move -= dt) < 0) { k.move = rand(25, 45); k.post = this._post(k); } if (k.P) k.P.update(dt); else if ((k.next -= dt) <= 0) this.raise(k); } }
}
