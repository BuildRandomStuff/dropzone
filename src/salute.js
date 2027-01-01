import { V, damp, rand } from './util.js';
import { rankOf } from './events.js';

/*
  Salutes. Soldiers of both sides salute their commander before they march and when he walks by. Raise an empty hand to
  your brow and the men near you answer. Now and then an enemy answers too, and holds his fire for a moment.
*/
const a = V(), flat = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), BROW = [0.1, 0.06, -0.1];

/** Make this soldier salute for t seconds after a wait, looking at `at`. */
export function salute(s, t = 1.8, at = null, wait = 0) { if (s.dead || s.z || s.K || s.ride || s.toss > 0) return false; s.sal = t; s.salIn = wait; s.face = at ? { x: at.x, z: at.z } : null; return true; }
/** Where the saluting hand is between rest and the brow, 0 to 1. */
export function salTick(s, dt) { if (s.salIn > 0) s.salIn -= dt; else if (s.sal > 0) s.sal -= dt; const up = s.sal > 0 && !(s.salIn > 0) && !s.dead; s.sa = (s.sa || 0) + ((up ? 1 : 0) - (s.sa || 0)) * damp(up ? 11 : 8, dt); return s.sa < 0.01 ? 0 : s.sa; }
export const saluting = (s) => s.sal > 0 && !(s.salIn > 0);

export class Salutes {
  constructor(g) { this.g = g; this.t = 0; this.up = false; this.desk = 0; this.look = 0; this.truceT = 0; this.n = 0; }
  /** Is an empty hand held still at the brow? */
  _hand() {
    const P = this.g.player, I = this.g.input; if (P.dead || P.mode === 'cine') return false; if (!I.xr) { const k = P.hands[1].held ? 0 : 1, h = P.hands[k]; if (I.hit('KeyN') && !h.held && !(this.desk > 0)) this.desk = 1.7; if (this.desk > 0) { this.desk -= 1 / 72; h.offset = this.desk > 0 ? [k ? 0.13 : -0.13, 0.07, -0.2] : null; this.dk = h; return this.desk > 0 && this.desk < 1.4; } if (this.dk) { this.dk.offset = null; this.dk = null; } return false; }
    for (const [i, h] of P.hands.entries()) { if (h.held || P.lost?.[i] || h.vel.length() > 1.3 || I.hands[i].grip > 0.5) continue; a.subVectors(h.raw, P.head).applyQuaternion(P.headQ.clone().invert()); const s = i ? 1 : -1; if (Math.abs(a.x - BROW[0] * s) < 0.1 && Math.abs(a.y - BROW[1]) < 0.085 && Math.abs(a.z - BROW[2]) < 0.12) return true; } return false;
  }
  update(dt) {
    const g = this.g, P = g.player; this.truceT -= dt; const up = this._hand(); this.t = up ? this.t + dt : 0; if (!up) this.up = false; if (this.t > 0.28 && !this.up) { this.up = true; this.n++; g.input.buzz(1, 0.25, 40); g.audio.play('grab', { gain: 0.35, ui: true, rate: 0.8 }); this.mine(); }
    if ((this.look -= dt) > 0 || !g.army.active || g.army.remote || g.phase !== 'war') return; this.look = 0.8; const t = g.time, L = g.army.list, idle = (s) => !s.dead && !s.K && !s.ride && !s.target && !s.unit && s.move < 0.6 && !(s.sal > 0) && s.press < 0.1 && t - (s.salT ?? -99) > 45;
    for (const k of g.army.cmd.S) { const c = k.chief; if (!c || c.target) continue; let any = null; for (const s of L) if (s !== c && s.team === c.team && s.role !== 'escort' && idle(s) && flat(s.pos, c.pos) < 5.5) { s.salT = t; salute(s, rand(1.4, 2), c.pos, rand(0, 0.5)); any = s; } if (any && !(c.sal > 0) && c.move < 0.6) salute(c, 1.3, any.pos, 0.5); }
    // From sergeant up, your own men salute first when you come past
    if (rankOf(g.save.d.xp || 0) >= 3 && !P.dead) for (const s of L) if (s.team === g.team && s.role !== 'chief' && idle(s) && flat(s.pos, P.head) < 4.5) { s.salT = t; salute(s, rand(1.4, 2), P.head, rand(0, 0.3)); break; }
  }
  /** You salute. */
  mine() { const g = this.g, P = g.player; for (const s of g.army.puppets || []) if (s.pose !== 'fall') salute(s, rand(1.5, 2.2), P.head, rand(0.25, 0.8)); if (g.phase !== 'war' && g.phase !== 'end') return; if (g.net.guest) { const f = P.fwd; g.net.tell('salute', { p: [P.head.x, P.head.y, P.head.z], d: [f.x, f.y, f.z] }); return; } this.seen(P.head, P.fwd, g.team, true); }
  /** Somebody on this side saluted here, looking that way. */
  seen(p, fwd, team, me) {
    const g = this.g, l = []; for (const s of g.army.list) { if (s.dead || s.K || s.ride) continue; const d = flat(s.pos, p); if (s.team === team) { if (d < 14 && (!s.target || d < 5) && salute(s, rand(1.4, 2.1), p, rand(0.25, 0.8))) s.salT = g.time; } else if (d < 70) { const x = (s.pos.x - p.x) / d, z = (s.pos.z - p.z) / d, f = Math.hypot(fwd.x, fwd.z) || 1; if ((x * fwd.x + z * fwd.z) / f > 0.96 && g.map.world.clear(a.set(p.x, p.y, p.z), { x: s.pos.x, y: s.pos.y + 0.9, z: s.pos.z }, 0.1)) l.push([d, s]); } }
    // An enemy who sees it may answer, if he is calm enough
    if (l.length && this.truceT <= 0) { l.sort((x, y) => x[0] - y[0]); const s = l[0][1]; if (s.nerve > 0.45 && s.press < 0.5) { this.truceT = 35; s.truce = g.time + 6; s.target = null; s.burst = 0; salute(s, 2.4, p, 0.6); if (me) setTimeout(() => !s.dead && g.say('HE SALUTES BACK', 2.6, false, 'He holds his fire for a moment'), 1100); } }
  }
  /** The battle is over: the winners salute each other, and the enemy salutes you if they won. */
  over(won) { const g = this.g, side = won ? g.team : 1 - g.team, P = g.player.head; for (const s of g.army.list) if (s.team === side && flat(s.pos, P) < 90) salute(s, rand(4, 6), P, rand(0.3, 1.6)); }
}

