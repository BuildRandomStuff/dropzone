import * as THREE from 'three';
import { cbox, tube, merge, paint } from './geo.js';
import { pbr } from './look.js';
import { V, rand, pick, clamp, clamp01 } from './util.js';

/*
  How you find things without markers floating in the air: a smoke grenade burning where it matters, its colour telling you what it is,
  the same colour on the compass of your watch, and your squad calling out what they see.
  Green is yours, red is theirs, amber is the job, blue is supplies, white belongs to nobody.
*/
export const HUE = { us: '#8fe07a', them: '#ff6a4a', job: '#ffb648', supply: '#6fb4ff', none: '#e8e6da' };
const MAX = 14, a = V(), b = V(), C = new THREE.Color(), M = new THREE.Matrix4(), DARK = { night: 1, stormN: 1, moon: 0.8, storm: 0.3, ash: 0.3 };
const WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Which way something lies, in degrees clockwise from north. */
export const bearing = (from, to) => (Math.atan2(to.x - from.x, -(to.z - from.z)) * 57.2958 + 360) % 360;
export const wind8 = (deg) => WIND[Math.round(deg / 45) % 8];

export class Signals {
  constructor(g) {
    this.g = g; this.L = new Map(); this.next = rand(12, 20); const up = (q, y) => q.rotateX(Math.PI / 2).translate(0, y, 0), can = merge([paint(up(tube(0.033, 0.033, 0.13, 18), 0.065), 0x6d7560), paint(up(tube(0.034, 0.034, 0.022, 18), 0.1), 0xffffff), paint(up(tube(0.014, 0.02, 0.03, 12), 0.145), 0x2b2d28), paint(cbox(0.008, 0.09, 0.02, 0.002).translate(0.036, 0.1, 0), 0x2b2d28)]);
    this.cans = new THREE.InstancedMesh(can, pbr({ vertexColors: true, roughness: 0.7, metalness: 0.2 }), MAX); this.cans.frustumCulled = false; this.cans.count = 0; this.cans.setColorAt(0, C.set(1, 1, 1)); g.scene.add(this.cans);
  }
  clear() { this.L.clear(); this.cans.count = 0; }
  /** Say this every frame for as long as the thing matters. Stop saying it and the smoke dies down. o: smoke, name, size */
  at(key, p, css, o = {}) { let s = this.L.get(key); if (!s) { if (this.L.size > 30) return; s = { key, p: V(), q: V(1e9, 0, 0), k: 0, e: rand(0.3), born: this.g.time }; this.L.set(key, s); } s.p.copy(p); s.css = css; s.smoke = o.smoke !== false; s.name = o.name || ''; s.size = o.size || 1; s.seen = 2; }
  get night() { return DARK[this.g.wx?.id] || 0; }
  update(dt) {
    const g = this.g, F = g.fx, P = g.player.head, W = g.map?.world, dark = this.night; let n = 0; for (const s of this.L.values()) {
      if (s.seen-- <= 0) { s.k -= dt * 0.5; s.seen = 0; if (s.k <= 0) { this.L.delete(s.key); continue; } } else s.k = Math.min(1, s.k + dt * 1.2); if (!s.smoke || !W) continue;
      if (s.q.distanceToSquared(s.p) > 4) { s.q.copy(s.p); s.in = !W.clear(a.copy(s.p).setY(s.p.y + 1.2), b.copy(s.p).setY(s.p.y + 26), 0.1); } const d = s.p.distanceTo(P), y = s.p.y; C.set(s.css); C.r **= 1.5; C.g **= 1.5; C.b **= 1.5; const lit = (1 - dark * 0.72) * 0.95;
      if (n < MAX && d < 90) { M.makeRotationY(s.born); M.setPosition(s.p.x, y, s.p.z); this.cans.setMatrixAt(n, M); this.cans.setColorAt(n++, C); } if (d > (s.size > 2 ? 1700 : 420)) continue;
      /* under a roof: a little smoke and a bright burning end. Outside: a tall column that leans with the wind */
      if ((s.e -= dt) < 0) { const o = s.in; s.e = (o ? 0.5 : d < 160 ? 0.2 : 0.3) / (0.3 + s.k); F.haze.spawn(F.P({ x: s.p.x + rand(-0.06, 0.06), y: y + 0.18, z: s.p.z + rand(-0.06, 0.06), vx: rand(-0.25, 0.25), vy: o ? 0.5 : rand(2.1, 3.1) * s.size, vz: rand(-0.25, 0.25), life: o ? 2.6 : rand(9, 13), s0: 0.22, s1: o ? 0.9 : rand(5.5, 8.5) * s.size, col: [C.r * lit, C.g * lit, C.b * lit], col1: [C.r * lit * 0.8 + 0.1, C.g * lit * 0.8 + 0.1, C.b * lit * 0.8 + 0.1], a: (o ? 0.3 : 0.62) * s.k, wind: o ? 0 : 0.16, drag: 0.02, tile: Math.random() * 4 | 0, spin: rand(-0.12, 0.12) })); }
      if (d < 260 && Math.random() < dt * (dark > 0.5 || s.in ? 26 : 8)) { const q = dark > 0.5 || s.in ? 1 : 0.5; F.glow1({ x: s.p.x, y: y + 0.17, z: s.p.z, vx: rand(-0.3, 0.3), vy: rand(0.2, 1), vz: rand(-0.3, 0.3), life: rand(0.1, 0.3), s0: rand(0.25, 0.6) * q, s1: 0.05, col: [C.r * 5 + 0.4, C.g * 5 + 0.3, C.b * 5 + 0.3], tile: 6 }); if (d < 40 && Math.random() < 0.2) F.light(s.p.x, y + 0.5, s.p.z, C.getHex(), 9 * q, 0.16, 9); }
    } this.cans.count = n; this.cans.instanceMatrix.needsUpdate = true; if (this.cans.instanceColor) this.cans.instanceColor.needsUpdate = true; if (g.phase === 'war') this._spot(dt);
  }
  /** What the watch shows: everything that matters, nearest last so it is drawn on top. */
  list() { const P = this.g.player.head; return [...this.L.values()].filter((s) => s.k > 0.3).map((s) => ({ b: bearing(P, s.p), d: Math.round(Math.hypot(s.p.x - P.x, s.p.z - P.z)), css: s.css, name: s.name, job: s.css === HUE.job })).sort((x, y) => y.d - x.d); }
  /** Your squad tells you what they see and where. Nobody mentions the commander's flag: that one is for you to find. */
  _spot(dt) {
    const g = this.g, P = g.player, scouts = g.markT > g.time; if (g.test || g.camp || g.zomb?.on || P.dead || g.station?.air || (this.next -= dt) > 0) return; if (g.hud.cur) { this.next = 0.6; return; } this.next = scouts ? rand(3.5, 5) : rand(15, 26);
    const near = g.legacy?.men?.filter((k) => k.sq && !k.dead && Math.hypot(k.pos.x - P.head.x, k.pos.z - P.head.z) < 45) || [], who = near.length ? pick(near) : null; if (!who && !scouts) return; const eye = who ? a.set(who.pos.x, who.pos.y + 1.1, who.pos.z) : P.head, sees = (x, y, z) => scouts || g.map.world.clear(eye, b.set(x, y, z), 0.1);
    let hit = null, text = ''; for (const s of g.stations) if (s.team !== g.team && !s.dead && !s.gone && !s.air && s.pos && ['tank', 'heli', 'truck', 'boat'].includes(s.name)) { const d = s.pos.distanceTo(P.head); if (d < 170 && d > 18 && sees(s.pos.x, s.pos.y + 1.8, s.pos.z) && Math.random() < 0.6) { hit = s.pos; text = { tank: 'Tank', heli: 'Helicopter', truck: 'Truck', boat: 'Boat' }[s.name]; break; } }
    if (!hit) { const L = g.army.list.filter((s) => s.team !== g.team && !s.dead && !s.chief && s.pos.distanceTo(P.head) < (scouts ? 190 : 110) && s.pos.distanceTo(P.head) > 14 && sees(s.pos.x, s.pos.y + 1.1, s.pos.z)); if (!L.length) return; const s = pick(L), n = L.filter((k) => Math.hypot(k.pos.x - s.pos.x, k.pos.z - s.pos.z) < 11).length; hit = s.pos; text = n > 5 ? 'A whole squad' : n > 1 ? ['', '', 'Two', 'Three', 'Four', 'Five'][n] + ' of them' : s.K ? 'Robot' : 'Rifleman'; }
    const br = bearing(P.head, hit), d = Math.round(Math.hypot(hit.x - P.head.x, hit.z - P.head.z) / 10) * 10, me = (Math.atan2(P.fwd.x, -P.fwd.z) * 57.2958 + 360) % 360, off = ((br - me + 540) % 360) - 180, side = Math.abs(off) < 25 ? 'ahead' : Math.abs(off) > 140 ? 'behind us' : off > 0 ? 'on your right' : 'on your left'; g.audio.play('radio', { pos: who ? who.pos : undefined, gain: 0.3, ui: !who }); g.say(who ? who.sq.n : 'SCOUTS', 2.8, false, `${text} ${side}, ${wind8(br)}, ${d} metres`);
  }
}
/** A sign you can read when you are close, hidden behind walls like any real thing. */
export const placard = (m, P, r = 9) => { const d = m.position.distanceTo(P.head); m.visible = m.visible && d < r; if (m.visible) { m.scale.set(0.56, 0.56 * m.userData.r || 0.35, 1); m.material.opacity = clamp01((r - d) / 1.5); } };
void clamp;
