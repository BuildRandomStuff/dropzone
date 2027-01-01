import * as THREE from 'three';
import { Screen } from './textures.js';
import { FONT } from './ui.js';
import { V, angDiff, clamp, clamp01, damp, smooth } from './util.js';

// Falling, steering and landing. Under the parachute you look at the spot you want and you glide to it.
const a = V(), b = V(), W = V(), SINK = 6.6;

/** The ring that shows where you will touch down, and a tall light over your base and over the middle. */
export class DropMarks {
  constructor(scene) {
    const glow = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.ring = new THREE.Group(); this.mat = glow(0x58ff7a, 0.85); const flat = (g) => g.rotateX(-Math.PI / 2); this.ring.add(new THREE.Mesh(flat(new THREE.RingGeometry(0.82, 1, 40)), this.mat), new THREE.Mesh(flat(new THREE.CircleGeometry(0.22, 24)), this.mat), new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 8, 1, true).translate(0, 4.5, 0), this.mat)); this.ring.renderOrder = 20; this.ring.visible = false; scene.add(this.ring);
    this.posts = [['YOUR BASE', 0x58ff7a, '#8dffa4'], ['THE MIDDLE', 0xffb648, '#ffcf86']].map(([t, c, css]) => { const g = new THREE.Group(), s = new Screen(512, 128, null), x = s.g; x.clearRect(0, 0, 512, 128); x.font = `700 84px ${FONT}`; x.textAlign = 'center'; x.lineWidth = 14; x.strokeStyle = 'rgba(8,9,6,.9)'; x.strokeText(t, 256, 92); x.fillStyle = css; x.fillText(t, 256, 92); s.tex.needsUpdate = true; const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 120, 14, 1, true).translate(0, 60, 0), glow(c, 0.16)), sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.25), new THREE.MeshBasicMaterial({ map: s.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); sign.renderOrder = 700; g.add(beam, sign); g.visible = false; scene.add(g); return { g, sign }; });
  }
  show(g, on) {
    const P = g.player, M = g.map; for (const [i, p] of this.posts.entries()) { const far = on && g.phase === 'drop'; p.g.visible = far; if (!far) continue; const s = i ? { x: 0, z: 0 } : g.home.spawn; p.g.position.set(s.x, M.height(s.x, s.z), s.z); const l = P.head.distanceTo(p.g.position); p.sign.position.set(0, 22 + l * 0.05, 0); p.sign.scale.setScalar(Math.max(10, l * 0.2)); p.sign.quaternion.copy(P.headQ); }
    this.ring.visible = on && P.mode === 'chute'; if (!this.ring.visible) return; const y = P.head.y, vy = Math.max(2, -P.vel.y); let t = Math.max(0, y - M.height(P.head.x, P.head.z)) / vy; for (let k = 0; k < 2; k++) t = Math.max(0, y - Math.max(M.sea ?? -99, M.height(P.head.x + P.vel.x * t, P.head.z + P.vel.z * t))) / vy; const x = P.head.x + P.vel.x * t, z = P.head.z + P.vel.z * t, r = this.ring; r.position.set(x, Math.max(M.sea ?? -99, M.height(x, z)) + 0.25, z); r.scale.setScalar(clamp(P.head.distanceTo(r.position) * 0.045, 1.2, 9)); const bad = (g.phase === 'drop' && z * g.sg < 8) || M.wet?.(x, z); this.mat.color.set(bad ? 0xff5a3c : 0x58ff7a);
  }
}

/** Where your eyes meet the ground, or null if you are looking at the sky. */
function gaze(g, out) { const P = g.player, M = g.map, f = P.fwd; if (f.y > -0.07) return null; let l = 4, s = 6; for (let i = 0; i < 70; i++) { out.copy(P.head).addScaledVector(f, l); const d = out.y - Math.max(M.sea ?? -99, M.height(out.x, out.z)); if (d < 0.6) return out; s = Math.max(1.2, d * 0.7); l += s; if (l > 1600) break; } return null; }

export function openChute(g) {
  const P = g.player; if (P.mode === 'chute' && g.chute.visible) return; const again = g.cut; g.cut = 0; g.chuteGone = 0; P.mode = 'chute'; g.chute.visible = true; g.chuteT = 0; g.head = P.bodyYaw; g.audio.play('chute', { gain: 1 }); g.input.buzz(0, 1, 200); g.input.buzz(1, 1, 200); g.shake(0.4);
  if (again) { g.say('RESERVE OPEN', 2, true); return; } if (g.phase === 'drop') g.say('LOOK WHERE YOU WANT TO LAND', 6, true, g.input.xr ? 'You glide to it. Left stick also steers. Your knife cuts the lines.' : 'You glide to it. W is faster, S is slower, V cuts the lines.');
}

/** Slash above your head and you are falling again. Pull the strap for your reserve. */
export function cutChute(g) {
  const P = g.player; if (P.mode !== 'chute' || g.chuteT < 0.8) return false; P.mode = 'fall'; g.cut = 1; g.cutT = 0; g.chuteGone = 2.2; g.audio.play('whoosh', { gain: 0.7, rate: 1.5 }); g.audio.play('rackFwd', { gain: 0.9, rate: 0.7 }); g.input.buzz(0, 1, 120); g.input.buzz(1, 1, 120); g.say('LINES CUT', 2.5, true, g.input.xr ? 'Grab your chest strap or press A for the reserve' : 'Space opens your reserve'); return true;
}

/** How much a landing hurts. After you cut your own lines it takes ten times the height to do the same harm. */
export function landing(vy, own) { if (own) vy = Math.sqrt(SINK * SINK + Math.max(0, vy * vy - SINK * SINK) / 10); return vy > 10 ? (vy - 9) * 9.5 : 0; }

export function dropping(g, dt) {
  const P = g.player, I = g.input, M = g.map;
  if (P.mode === 'fall') {
    P._sync(); g._drift(dt, g.cut ? 6 : 9); if (g.cut) { g.cutT += dt; P.vel.y = Math.max(-54, P.vel.y - 9.8 * dt); P.vel.x *= Math.exp(-0.25 * dt); P.vel.z *= Math.exp(-0.25 * dt); } else P.vel.y += (-52 - P.vel.y) * damp(1, dt);
    let pull = I.hands[0].down.a || I.hands[1].down.a || I.hit('Space'); for (let i = 0; i < 2; i++) if (I.hands[i].down.grip) { const l = P.slot('chest', a).distanceTo(P.hands[i].raw); if (l < 0.26 && (!g.cut || l < P.slot('knife', b).distanceTo(P.hands[i].raw))) pull = true; }
    if (g.cut && g.cutT < 0.35) pull = false; const alt = P.head.y - M.height(P.head.x, P.head.z); if (pull || (!g.cut && alt < 105)) { if (!pull) g.say('Automatic opening'); openChute(g); } g.audio.loop('wind', 'wind', g.cut ? clamp(-P.vel.y / 50, 0.3, 0.95) : 0.95, { rate: 1.4 });
  } else if (P.mode === 'chute') {
    g.chuteT += dt; P._sync(); const alt = Math.max(1, P.head.y - Math.max(M.sea ?? -99, M.height(P.head.x, P.head.z))); let st = 0, fw = 0;
    if (I.xr) { const S = I.hands[0]; st = Math.abs(S.sx) > 0.18 ? -S.sx : 0; fw = Math.abs(S.sy) > 0.18 ? -S.sy : 0; const l = [0, 1].map((i) => (I.hands[i].grip > 0.5 && !P.hands[i].held ? clamp01((P.head.y + 0.1 - P.hands[i].raw.y) * 2.2) : 0)); if (l[0] || l[1]) { if (Math.abs(l[0] - l[1]) > 0.12) st = clamp(l[0] - l[1], -1, 1); else fw = -Math.min(l[0], l[1]); } } else { st = (I.key('KeyA') ? 1 : 0) - (I.key('KeyD') ? 1 : 0); fw = (I.key('KeyW') ? 1 : 0) - (I.key('KeyS') ? 1 : 0); }
    const sink = SINK + (fw > 0 ? fw * 2.2 : fw * 2.4); let sp = 9 + (fw > 0 ? fw * 9 : fw * 6.5);
    if (st || fw) { if (!st) { const y = Math.atan2(-P.fwd.x, -P.fwd.z), t = angDiff(g.head, y); st = clamp(t * 1.2, -0.7, 0.7); } g.head += st * 1.15 * dt; W.set(-Math.sin(g.head) * sp, 0, -Math.cos(g.head) * sp); g.turn = (g.turn || 0) + (st - (g.turn || 0)) * damp(3, dt); }
    else { const to = gaze(g, a); if (to) { if (g.phase === 'drop' && to.z * g.sg < 10) to.z = 10 * g.sg; const T = Math.max(0.8, (P.head.y - to.y - 0.6) / SINK); W.set((to.x - P.head.x) / T, 0, (to.z - P.head.z) / T); if (W.length() > 17) W.setLength(17); } else { W.set(P.fwd.x, 0, P.fwd.z).setLength(13); } const y = Math.atan2(-W.x, -W.z), t = W.length() > 1.5 ? angDiff(g.head, y) : 0; g.head += t * damp(1.6, dt); g.turn = (g.turn || 0) + (clamp(t, -1, 1) - (g.turn || 0)) * damp(2, dt); }
    const hz = P.head.z * g.sg; if (g.phase === 'drop' && hz < 5) { W.z += (5 - hz) * 0.55 * g.sg; if (hz < -12 && g.time - g.warned > 6) { g.warned = g.time; g.say('Too close to their base. The wind pushes you back.'); } } if (g.gust) W.add(g.gust);
    const k = damp(2.2, dt), flare = alt < 5 ? 0.6 : 1; P.vel.x += (W.x - P.vel.x) * k; P.vel.z += (W.z - P.vel.z) * k; P.vel.y += (-sink * flare - P.vel.y) * damp(g.chuteT < 1.4 ? 2.6 : 2.2, dt);
    const o = smooth(0, 1.3, g.chuteT), C = g.chute; C.position.copy(P.head); C.position.y += 5 * (0.5 + 0.5 * o); C.scale.set(o, 0.5 + o * 0.5, o); C.rotation.set(clamp(-P.vel.length() * 0.006 + 0.12, -0.1, 0.12), g.head, g.turn * 0.28, 'YXZ'); g.audio.loop('wind', 'wind', 0.3, { rate: 0.8 });
  }
  const vy = -P.vel.y, was = P.mode; a.copy(P.vel).multiplyScalar(dt); P.grounded = false; P.moveBody(a); P._sync(); P._bounds(); for (const q of P.hands) { q.pos.copy(q.raw); q.prev.copy(q.raw); q.last.copy(q.raw); } const h = P.head.y - M.height(P.head.x, P.head.z); if (h >= 0.95 && !P.grounded) return;
  P.mode = 'ground'; P.worstHit = 0; P.vel.multiplyScalar(0.25); g.audio.loop('wind', 'wind', 0.1, { rate: 0.7 }); g.audio.play('dirt', { gain: 1 }); I.buzz(0, 0.8, 90); I.buzz(1, 0.8, 90); if (was === 'chute') g.chuteGone = 1.6; for (const q of P.hands) { q.last.copy(q.raw); q.was = false; } const cut = g.cut; g.cut = 0; if (g.phase === 'drop') g.landed(); if (was === 'fall' && vy > 10) { g.shake(0.8); const hit = landing(vy, cut === 1); if (hit > 0) P.damage(hit, {}); else if (cut) g.onStunt?.(); if (P.dead) g.say('CUT TOO HIGH', 4, true, 'Open your reserve next time'); } else if (cut && !P.dead) g.onStunt?.();
}
