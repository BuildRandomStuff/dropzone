import * as THREE from 'three';
import { V, clamp, rand } from './util.js';

// Where a bullet hits you matters. Each arm can take a few hits before it is shot off: then that hand is gone and your health stops
// coming back until you use a stim or respawn. Two hits in a hand slow you down a little. The first hit is always a warning.
const UP = V(0, 1, 0), sh = V(), p = V(), q = V(), ARM = { easy: 110, normal: 75, hard: 52 }, HAND = { easy: 62, normal: 42, hard: 30 };

/** The first arm a shot passes through before `best`, or null. hands are the two hand positions. */
export function armHit(head, yaw, hands, gone, from, dir, best) {
  let hit = null; for (let i = 0; i < 2; i++) {
    if (gone[i]) continue; sh.set(i ? 0.2 : -0.2, -0.24, 0.04).applyAxisAngle(UP, yaw).add(head); for (let k = 1; k <= 6; k++) { const f = k / 6, hand = k === 6, r = hand ? 0.085 : 0.065; p.lerpVectors(sh, hands[i], f); if (!hand) p.y -= Math.sin(f * 3.14) * 0.06; q.subVectors(p, from); const t = q.dot(dir), d2 = q.lengthSq() - t * t; if (t <= 0 || d2 > r * r) continue; const at = t - Math.sqrt(r * r - d2); if (at < (hit ? hit.t : best)) hit = { t: at, i, hand }; }
  } return hit;
}

export class Wounds {
  constructor(g) {
    this.g = g; const P = g.player; this.lost = P.lost = [false, false]; this.hands = [false, false]; this.arm = [1, 1]; this.palm = [1, 1]; this.bleed = [0, 0]; g.input.off = this.lost; this.piece = new THREE.Group(); this.fore = new THREE.Mesh(P.parts.fore, P.clothMat); this.fore.scale.z = 0.3; this.glove = [0, 1].map((i) => { const m = new THREE.Mesh(P.parts.closed[i], P.gloveMat); m.position.z = -0.22; return m; }); this.piece.add(this.fore, ...this.glove); this.piece.visible = false; g.scene.add(this.piece); this.pv = V(); this.pt = 0; this.grow = [1, 1];
  }
  reset() { const P = this.g.player; this.lost[0] = this.lost[1] = false; this.hands[0] = this.hands[1] = false; this.arm = [1, 1]; this.palm = [1, 1]; this.bleed[0] = this.bleed[1] = 0; P.noRegen = false; P.slow = 1; this.piece.visible = false; }
  /** You were hit in arm i, or in that hand. luck makes single pellets less likely to take an arm than a rifle round. */
  take(i, hand, luck = 1, dmg = 25) {
    const g = this.g, P = g.player; if (P.dead || P.god) return; if (!g.input.xr) i = 0; if (this.lost[i] || P.tough?.() < 1) return; const hit = clamp(dmg, 14, 48) * luck, side = i ? 'RIGHT' : 'LEFT';
    if (hand) { if (this.hands[i]) return; const w = this.palm[i]; this.palm[i] = Math.max(w === 1 ? 0.05 : 0, w - hit / (HAND[g.diff] || 42)); if (this.palm[i] > 0) { g.input.buzz(i, 1, 120); return; } this.hands[i] = true; P.slow = this.hands[0] && this.hands[1] ? 0.72 : 0.84; g.input.buzz(i, 1, 250); g.say(`SHOT IN THE ${side} HAND`, 2.8, false, 'You are a little slower. A stim fixes it'); return; }
    const w = this.arm[i]; this.arm[i] = Math.max(w === 1 ? 0.05 : 0, w - hit / (ARM[g.diff] || 75)); if (this.arm[i] <= 0) this.lose(i); else { g.input.buzz(i, 1, 160); this.bleed[i] = Math.max(this.bleed[i], 2); if (this.arm[i] < 0.5 && !(this.told > g.time)) { this.told = g.time + 8; g.say(`YOUR ${side} ARM IS BADLY HIT`, 2.6, false, 'One more could take it off. Get to cover'); } }
  }
  lose(i) {
    const g = this.g, P = g.player, h = P.hands[i]; if (this.lost[i]) return; if (this.lost[1 - i]) { P.damage(999, P.last || {}); return; } // nobody fights with no arms
    const x = h.held, at = h.pos.clone(); if (x?.type === 'grenade') { h.held = null; h.showAt = null; g.weapons.gren.visible = g.weapons.pin.visible = false; } else g.weapons.drop(i); this.lost[i] = true; h.touch = h.was = false; P.noRegen = true; this.bleed[i] = 7; g.input.buzz(i, 1, 600); g.shake(0.6); g.audio.play('flesh', { gain: 1.2, rate: 0.7, ui: true }); g.audio.play('boom', { gain: 0.25, rate: 1.7, ui: true });
    g.say(`YOUR ${i ? 'RIGHT' : 'LEFT'} ARM IS GONE`, 4.5, true, this.g.stims?.n ? 'Stab yourself with a stim and it comes back' : 'Your health stays down until you get a stim'); if (!g.settings.blood) return; const c = this.stump(i); for (let k = 0; k < 5; k++) g.fx.blood(c, V(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1))); this.piece.visible = true; this.piece.position.copy(at); this.piece.quaternion.copy(h.q); this.glove.forEach((m, k) => (m.visible = k === i)); this.pv.set(i ? 1.6 : -1.6, 3.2, -1).applyAxisAngle(UP, P.bodyYaw); this.pt = 9;
  }
  /** A stim: both arms back, hands healed. */
  regrow() { const P = this.g.player; for (let i = 0; i < 2; i++) { if (this.lost[i]) { const h = P.hands[i]; this.lost[i] = false; h.last.copy(h.raw); h.pos.copy(h.raw); h.touch = h.was = false; this.grow[i] = 0.05; } this.hands[i] = false; this.bleed[i] = 0; this.arm[i] = this.palm[i] = 1; } P.noRegen = false; P.slow = 1; }
  stump(i, out = V()) { const P = this.g.player; return out.set(i ? 0.27 : -0.27, -0.33, 0.03).applyAxisAngle(UP, P.bodyYaw).add(P.head); }
  /** For your friends' screens. */
  get flags() { return (this.lost[0] ? 64 : 0) | (this.lost[1] ? 128 : 0); }
  update(dt) {
    const g = this.g, P = g.player; for (let i = 0; i < 2; i++) { if (this.grow[i] < 1) { this.grow[i] = Math.min(1, this.grow[i] + dt * 1.3); P.hands[i].model.scale.setScalar(this.grow[i]); } if (P.regen <= 0 && !this.lost[i]) { this.arm[i] = Math.min(1, this.arm[i] + dt * 0.06); this.palm[i] = Math.min(1, this.palm[i] + dt * 0.06); } } for (let i = 0; i < 2; i++) if (this.bleed[i] > 0) { this.bleed[i] -= dt; if (g.settings.blood && Math.random() < dt * this.bleed[i]) g.fx.blood(this.stump(i, p), q.set(i ? 0.6 : -0.6, -0.2, 0).applyAxisAngle(UP, g.player.bodyYaw)); }
    if (!this.piece.visible) return; this.pt -= dt; const o = this.piece, f = g.map ? g.map.height(o.position.x, o.position.z) + 0.05 : -99; if (o.position.y > f || this.pv.y > 0) { this.pv.y -= 9.8 * dt; o.position.addScaledVector(this.pv, dt); o.rotateX(dt * 9); o.rotateY(dt * 4); } else o.position.y = f; if (this.pt <= 0) o.visible = false;
  }
}
void clamp;
