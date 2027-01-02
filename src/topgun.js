import { V, clamp01, rand } from './util.js';

// What makes a flight worth flying: a boost, a hard dodge, kills that fill the plane up again, and work to do on the ground.
const a = V(), b = V(), c = V();
const COUNT = ['', 'SPLASH ONE', 'SPLASH TWO', 'SPLASH THREE', 'SPLASH FOUR', 'ACE', 'DOUBLE ACE'];
const PUSH = { jet: 1.45, bomber: 1.4, recon: 1.6, gunship: 1 };

/** One flight, from take-off until you jump out. */
export class Sortie {
  constructor(g, s) { this.g = g; this.s = s; this.bst = 1; this.on = false; this.dg = 0; this.sd = 1; this.n = 0; this.men = 0; this.job = null; this.wait = 9; this.near = 0; this.low = 0; this.told = false; if (!g.test) this._wake(); }
  /** The enemy notices you: bombers and fighters that were resting come up. */
  _wake() { const g = this.g; if (g.net.guest) return; for (const k of g.stations) { if (k.rest > 9 && k.team !== g.team && k.away) k.rest = rand(5, 9); } }
  get name() { return this.on ? 'BOOST' : 'BST ' + Math.round(this.bst * 100); }
  /** Returns how much faster than normal the plane may go. */
  step(dt, push, dodge, px, fwd, al) {
    const g = this.g, s = this.s, was = this.on; if (push && (this.on ? this.bst > 0 : this.bst > 0.12) && s.fuel > 0) this.on = true; else this.on = false; this.low = al < 42 && s.sp > 45 ? Math.min(1, this.low + dt * 2) : Math.max(0, this.low - dt * 2); this.bst = clamp01(this.bst + dt * (this.on ? -0.17 : this.low > 0.5 ? 0.3 : 0.085));
    if (this.on && !was) { g.audio.play('rocket', { gain: 0.8, rate: 0.7, ui: true }); g.shake(0.35); g.input.buzz(0, 0.8, 120); g.input.buzz(1, 0.8, 120); } if (this.on) { g.shake(0.035); if (Math.random() < dt * 20) g.input.buzz(Math.random() < 0.5 ? 0 : 1, 0.2, 20); }
    if (dodge && this.dg <= 0 && g.time > (this.dt0 || 0)) { this.dg = 1; this.dt0 = g.time + 1.9; this.sd = px < -0.15 ? -1 : px > 0.15 ? 1 : -this.sd; g.audio.play('whoosh', { gain: 1, rate: 0.7, ui: true }); g.input.buzz(0, 0.9, 150); g.input.buzz(1, 0.9, 150); let n = 0; for (const k of g.stations) if (k.chase === s) { k.chase = null; k.look = rand(2.5, 4); n++; } if (n) { g.say('SHOOK HIM OFF', 1.6, false); this.bst = Math.min(1, this.bst + 0.2); } }
    if (this.dg > 0) { this.dg = Math.max(0, this.dg - dt / 0.95); const k = Math.sin(this.dg * Math.PI) * 62 * dt * this.sd; s.pos.x += Math.cos(s.yaw) * k; s.pos.z -= Math.sin(s.yaw) * k; }
    const fast = this.on || this.dg > 0; if (fast && Math.random() < dt * 46) { const r = rand(6.28), q = rand(5, 16); a.copy(s.pos).addScaledVector(fwd, 130).add(c.set(Math.cos(r) * q * Math.cos(s.yaw), Math.sin(r) * q, -Math.cos(r) * q * Math.sin(s.yaw))); b.copy(a).addScaledVector(fwd, -170); g.fx.tracer(a, b, 0x6a7078, 520, 7); }
    if (this.low > 0.5 && Math.random() < dt * 40) { const y = s.pos.y - al; a.copy(s.pos).addScaledVector(fwd, rand(-6, 26)); g.fx.soft1({ x: a.x + rand(-9, 9), y: y + 0.6, z: a.z + rand(-9, 9), vx: rand(-4, 4), vy: rand(3, 9), vz: rand(-4, 4), life: rand(1, 2), s0: 1.6, s1: 8, col: g.map.sea !== undefined ? [0.75, 0.8, 0.84] : [0.5, 0.42, 0.32], a: 0.32, tile: Math.random() * 4 | 0 }); } if (this.low > 0.5 && !this.told && s.kind !== 'gunship') { this.told = true; g.say('LOW AND FAST', 2, false, 'Flying low fills your boost'); }
    if (Math.abs(s.rol) > 0.75 && Math.random() < dt * 60) for (const k of [-1, 1]) { a.set(k * (s.kind === 'jet' ? 5.6 : 10), 0, 3.5).applyMatrix4(s.root.matrixWorld); g.fx.soft1({ x: a.x, y: a.y, z: a.z, life: 1, s0: 0.2, s1: 1, col: [0.86, 0.88, 0.92], a: 0.3, tile: 1 }); }
    if ((this.nt = (this.nt || 0) - dt) < 0) { this.nt = 0.1; for (const k of g.stations) if (k.air && k !== s && k.act && !k.dead && !k.away && k.pos) { const l = k.pos.distanceTo(s.pos); if (l < 46 && g.time > this.near) { this.near = g.time + 2.5; g.audio.play('whoosh', { pos: k.pos, gain: 1.2, ref: 40, rate: 0.55 }); g.shake(0.3); } } }
    if (!g.test && g.phase === 'war') this._work(dt); return this.on ? PUSH[s.kind] : 1;
  }
  /** Something flying came down. */
  kill(f) { const g = this.g; this.n++; this._fill(0.28, f?.label === 'Shell bomber' ? 2 : 1); g.say(COUNT[Math.min(6, this.n)], 2.6, true, this._got()); g.audio.play('good', { gain: 0.8, ui: true }); if (this.n === 5) g.save.add(80, 'Ace in one flight');  }
  /** A tank, truck or helicopter on the ground. */
  wreck(s) { this._fill(0.2, 1); this.g.say((s.name || 'TARGET').toUpperCase() + ' DESTROYED', 2.4, true, this._got()); if (this.job) this.job.n++; }
  man(s) { if (this.job && (!s?.pos || Math.hypot(s.pos.x - this.job.p.x, s.pos.z - this.job.p.z) < 32)) this.job.n++; if (++this.men % 6 === 0) { this._fill(0.1, 1); this.g.say(this.men + ' FROM THE AIR', 1.8, false, this._got()); } }
  _fill(k, n) { const s = this.s, K = s.K; this.bst = 1; s.fuel = Math.min(1, s.fuel + k * 0.7); s.hp = Math.min(s.max, s.hp + s.max * k); s.rds = Math.min(K.g, s.rds + Math.round(K.g * k)); s.ms = Math.min(K.m, s.ms + Math.max(1, Math.round(K.m * k * 0.6)) * n); s.dry = {}; }
  _got() { return 'More fuel, rounds and a full boost'; }
  /** Your soldiers mark what they want gone with red smoke. */
  _work(dt) {
    const g = this.g, J = this.job; if (!J) { if ((this.wait -= dt) > 0) return; this.wait = 5; let best = null, bn = 1; const L = g.army.list.filter((k) => k.team !== g.team && !k.dead); for (let i = 0; i < 14 && L.length; i++) { const k = L[Math.random() * L.length | 0]; if (k.pos.z * this.s.sg > 90) continue; let n = 0; for (const q of L) if (Math.hypot(q.pos.x - k.pos.x, q.pos.z - k.pos.z) < 26) n++; if (n > bn) { bn = n; best = k; } } if (!best) return; this.job = { p: best.pos.clone(), n: 0, need: Math.min(4, bn), t: 55 }; g.say('STRIKE THE RED SMOKE', 3.4, true, 'Your soldiers are pinned down there'); g.audio.play('radio', { gain: 0.8, ui: true }); return; }
    J.t -= dt; g.signals?.at('strike', J.p, '#ff3020', { size: 2.6 }); if (J.n >= J.need) { this.job = null; this.wait = rand(12, 20); this._fill(0.5, 1); g.save.add(40, 'Strike on target'); g.events.xp?.(30); g.say('GOOD STRIKE', 3, true, this._got()); g.audio.play('good', { gain: 0.9, ui: true }); } else if (J.t < 0) { this.job = null; this.wait = rand(8, 14); }
  }
  /** Words for the glass: where the job is. */
  get hint() { const J = this.job, s = this.s; if (!J) return ''; const dx = J.p.x - s.pos.x, dz = J.p.z - s.pos.z, k = Math.atan2(-dx, -dz) - s.yaw, t = Math.atan2(Math.sin(k), Math.cos(k)), l = Math.round(Math.hypot(dx, dz) / 10) * 10; return t > 0.25 ? '< SMOKE ' + l : t < -0.25 ? 'SMOKE ' + l + ' >' : 'SMOKE ' + l; }
}
