import * as THREE from 'three';
import { cbox, tube, merge, paint } from './geo.js';
import { pbr } from './look.js';
import { V, clamp01, damp, rand } from './util.js';

/*
  Stims. Two hang on the right of your chest. Pull one off, stab it into your body or your other arm, and you are whole again:
  full health, lost arms back, and for ten seconds very little hurts you. More only at your base or from a supply crate.
*/
const a = V(), b = V(), c = V(), q = new THREE.Quaternion(), e = new THREE.Euler(), UP = V(0, 1, 0);
export const FULL = 2, LAST = 10;
/** An auto-injector, 13 cm long. The needle points down. */
function injector(spent) {
  const up = (g, y) => g.rotateX(Math.PI / 2).translate(0, y, 0), P = [paint(up(tube(0.0115, 0.0115, 0.084, 20), 0.004), 0x4f6b3a), paint(up(tube(0.0122, 0.0122, 0.03, 20), 0.006), 0xe4e0cf), paint(up(tube(0.0125, 0.0125, 0.008, 20), 0.03), 0x22261d), paint(up(tube(0.0095, 0.0105, 0.016, 20), 0.053), spent ? 0x2a2c28 : 0xc9452c), paint(up(tube(0.0108, 0.0085, 0.018, 20), -0.046), 0xd07a1e), paint(up(tube(0.0013, 0.0008, spent ? 0.022 : 0.012, 8), -0.06), 0xc9ced2), paint(cbox(0.0035, 0.05, 0.006, 0.001).translate(0, 0.012, 0.0125), 0xbfc4bd)]; return merge(P);
}

export class Stims {
  constructor(g) {
    this.g = g; this.n = FULL; this.used = 0; this.t = 0; const P = g.player, m = pbr({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), geo = injector(false); this.mesh = [0, 1, 2].map(() => { const k = new THREE.Mesh(geo, m); k.castShadow = true; k.visible = false; g.scene.add(k); return k; }); /* two on the chest, one in the hand */
    this.loops = new THREE.Mesh(merge([0, 1].flatMap((i) => [-0.018, 0.016].map((y) => paint(cbox(0.03, 0.011, 0.03, 0.003).translate(i * 0.034, y, 0.002), 0x3c4029)))), pbr({ vertexColors: true, roughness: 0.95 })); this.loops.visible = false; g.scene.add(this.loops); this.old = new THREE.Mesh(injector(true), m); this.old.visible = false; this.old.v = V(); g.scene.add(this.old); P.tough = () => (this.t > 0 ? 0.35 : 1);
  }
  fill(n = FULL) { this.n = Math.max(this.n, n); }
  reset() { this.n = FULL; if (this.g.weapons) this.g.weapons.nades = 2; this.t = 0; this.free = [false, false]; this.hide(); this.g.player.boost = 1; }
  hide() { for (const m of this.mesh) m.visible = false; this.loops.visible = this.old.visible = false; const P = this.g.player; if (P.ov) P.ov.material.uniforms.uStim.value = 0; for (const h of P.hands) if (h.held?.type === 'stim') h.held = null; }
  get near() { return ['ground', 'vehicle'].includes(this.g.player.mode); }
  /** A hand closes at the right of your chest. */
  grab(i) { const P = this.g.player, h = P.hands[i]; if (!this.near || P.slot('stim', a).distanceTo(h.pos) > 0.15) return false; if (this.n <= 0) { this.g.say('No stims left', 2, false, 'Your base and supply crates have more'); return true; } if (P.hands[1 - i].held?.type === 'stim') return false; h.held = { type: 'stim', armed: false }; P.input.buzz(i, 0.4, 25); this.g.audio.play('grab', { gain: 0.5, rate: 1.5 }); return true; }
  /** The distance from a point to your body below the neck, or to your other arm. */
  _body(p, i) { const P = this.g.player; b.copy(P.head); b.y -= 0.2; c.copy(P.head); c.y -= 0.62; const t = clamp01((p.y - c.y) / (b.y - c.y)); let d = p.distanceTo(c.lerp(b, t)) - 0.15; const o = P.hands[1 - i]; if (!P.lost?.[1 - i] && o.pos) { b.set(i ? -0.2 : 0.2, -0.24, 0.04).applyAxisAngle(UP, P.bodyYaw).add(P.head); for (let k = 2; k <= 5; k++) d = Math.min(d, c.lerpVectors(b, o.pos, k / 6).distanceTo(p) - 0.05); } return d; }
  use(i = 1) {
    const g = this.g, P = g.player; if (P.dead || this.n <= 0) return false; this.n--; this.used++; this.t = LAST; P.hp = 100; P.hurt = 0; g.wounds.regrow(); g.input.buzz(0, 0.9, 160); g.input.buzz(1, 0.9, 160); g.audio.play('rackFwd', { gain: 0.9, rate: 1.9, ui: true }); g.audio.play('whoosh', { gain: 0.5, rate: 0.55, ui: true }); g.say('STIM', 2.6, true, this.n ? 'You are whole again. 1 left' : 'You are whole again. That was the last one'); this.flash = 1;
    const h = P.hands[i]; if (h.held?.type === 'stim') { h.held = null; const o = this.old; o.visible = true; o.position.copy(h.pos); o.quaternion.copy(h.q); o.v.copy(h.vel).multiplyScalar(0.3).add(a.set(rand(-0.4, 0.4), 0.8, rand(-0.4, 0.4))); o.t = 6; } return true;
  }
  update(dt) {
    const g = this.g, P = g.player, I = g.input, war = g.phase === 'war'; this.flash = Math.max(0, (this.flash || 0) - dt * 1.4);
    if (this.t > 0) { const was = this.t; this.t -= dt; if (P.dead) this.t = 0; else { P.hp = Math.min(100, P.hp + 22 * dt); if (Math.floor(was * 1.9) !== Math.floor(this.t * 1.9)) g.audio.play('heart', { gain: 0.35, rate: 1.25, ui: true }); if (this.t <= 0) g.say('The stim wears off. You are fine', 2); } }
    const u = P.ov.material.uniforms.uStim; u.value += (Math.max(this.t > 0 ? 0.42 + 0.1 * Math.sin(g.time * 11) : 0, this.flash) * (this.t > 0 && this.t < 1.5 ? this.t / 1.5 : 1) - u.value) * damp(12, dt);
    if (!I.xr && war && I.hit('KeyQ') && !P.dead) { if (this.n) this.use(); else g.say('No stims left', 2, false, 'Your base and supply crates have more'); }
    if (war && this.n && !P.dead && (P.hp < 45 || P.noRegen)) g.hint('stim', I.xr ? 'Grab a stim from the right of your chest and stab it into your body. You have ' + this.n + '.' : 'Press Q to use a stim. You have ' + this.n + '.');
    /* back at your base: they fill you up */ const s = g.home?.spawn, r = g.home?.armory; const W = g.weapons; if (war && (this.n < FULL || W.nades < 2) && !P.dead && s && (Math.hypot(P.head.x - s.x, P.head.z - s.z) < 9 && Math.abs(P.head.y - s.y) < 6 || (r?.x !== undefined && Math.hypot(P.head.x - r.x, P.head.z - r.z) < 7))) { if ((this.ft = (this.ft ?? 1) - dt) < 0) { this.ft = 0.8; const st = this.n < FULL; if (st) this.n++; else W.nades++; const n = st ? this.n : W.nades; g.audio.play('grab', { gain: 0.5, rate: 1.3, ui: true }); g.say(`${n} ${st ? 'stim' : 'grenade'}${n > 1 ? 's' : ''}`, 1.6, false, 'Restocked at your base'); } } else this.ft = 1;
    const vis = I.xr && !P.dead && this.near && P.mode !== 'cine' && !g.station?.cab; let held = false; for (let i = 0; i < 2; i++) {
      const h = P.hands[i], x = h.held; if (x?.type !== 'stim') continue; held = true; const m = this.mesh[2]; m.position.copy(h.pos); m.quaternion.copy(h.q); m.translateY(-0.012); a.set(0, -0.075, 0).applyQuaternion(h.q).add(h.pos); const d = Math.min(this._body(a, i), this._body(h.pos, i) - 0.02); if (d > 0.13) x.armed = true; x.stay = x.armed && d < 0.05 ? (x.stay || 0) + dt : 0; if (x.armed && d < 0.05 && (h.vel.length() > 0.45 || I.hands[i].trigger > 0.5 || x.stay > 0.35)) this.use(i);
    }
    this.mesh[2].visible = held && vis; e.set(0.12, P.bodyYaw - 0.25, 0, 'YXZ'); q.setFromEuler(e); this.loops.visible = vis; P.slot('stim', this.loops.position); this.loops.quaternion.copy(q); const left = this.n - (held ? 1 : 0); for (let i = 0; i < 2; i++) { const m = this.mesh[i]; m.visible = vis && i < left; if (m.visible) { m.position.copy(this.loops.position).add(a.set(i * 0.034, 0.004, -0.004).applyQuaternion(q)); m.quaternion.copy(q); } }
    const o = this.old; if (o.visible) { o.t -= dt; const y = g.map ? g.map.height(o.position.x, o.position.z) + 0.012 : -99; if (o.position.y > y) { o.v.y -= 9.8 * dt; o.position.addScaledVector(o.v, dt); o.rotateX(dt * 8); } else o.position.y = y; if (o.t < 0) o.visible = false; }
  }
}
