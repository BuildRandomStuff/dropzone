import { V, rand, pick, clamp, damp } from './util.js';

/*
  Red tracers in the sky. Gun crews behind both lines follow planes flown by the computer and never quite keep up, so the
  streams sway and bend after them. With nothing to shoot at they search the clouds. Aircraft shoot at each other the same
  way. It is only a show: no round hurts anyone, nobody aims at a plane a person is flying, and nothing passes close to you.
*/
export const RED = 0xff3a22;
const a = V(), b = V(), d = V(), e = V(), SPEED = 300;
const near = (p, dir, h) => { e.subVectors(h, p); const t = clamp(e.dot(dir), 0, 900); return e.addScaledVector(dir, -t).length(); };

export class Flak {
  constructor(g) { this.g = g; this.L = []; this.shots = 0; }
  clear() { this.L.length = 0; this.map = null; }
  _gun(t, p, plane) { return { t, p, plane, dir: V(rand(-0.4, 0.4), 0.8, t ? 0.6 : -0.6).normalize(), f: rand(0, 6), k: rand(0.7, 1.3), on: false, left: rand(0.2, 3), cd: 0, aim: null, look: 0 }; }
  _place(M) {
    this.map = M; this.L = []; for (const t of [0, 1]) { const s = t ? -1 : 1, B = M.bases[t], k = B.mast || B.spawn; for (let i = 0; i < 5; i++) { const sea = M.sea !== undefined, x = sea ? k.x + rand(-9, 9) : (i - 2) * 58 + rand(-20, 20), z = sea ? k.z + (i - 2) * 24 : rand(195, 285) * s; this.L.push(this._gun(t, V(x, sea ? 11 : M.height(x, z) + 2.2, z))); } }
  }
  /** Planes the computer flies. Anything with a person in it is left alone. */
  _planes() { const g = this.g; return g.stations.filter((s) => s.air && s.auto && s.act && !s.dead && !s.away && !s.on && s !== g.station && s.pos && s.pos.y > 12 && s.root.visible); }
  update(dt) {
    const g = this.g, M = g.map; if (!M || g.phase !== 'war') return; if (this.map !== M) this._place(M); const P = this._planes(), h = g.player.head, up = ['fall', 'chute'].includes(g.player.mode) || !!g.station?.air, thin = g.level || 0;
    for (const s of P) if (!s.fk) s.fk = this._gun(s.team, s.pos, s); let n = 0;
    for (const k of this.L) { if (n++ % 5 >= 5 - thin) continue; this._run(k, dt, P, h, up); } for (const s of P) this._run(s.fk, dt, P, h, up);
  }
  _run(k, dt, P, h, up) {
    const g = this.g, T = g.time; if ((k.look -= dt) < 0) { k.look = rand(1.5, 4); const R = k.plane ? 420 : 620; k.aim = pick(P.filter((s) => s !== k.plane && s.team !== k.t && s.pos.distanceTo(k.p) < R)) || null; } if (k.aim && (k.aim.dead || k.aim.away)) k.aim = null;
    if (k.aim) { const s = k.aim, l = s.pos.distanceTo(k.p), w = l * 0.085; b.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)).multiplyScalar((s.sp || 80) * l / SPEED).add(s.pos); b.x += Math.sin(T * 1.15 * k.k + k.f) * w; b.y += Math.sin(T * 0.83 * k.k + k.f * 2) * w * 0.7; b.z += Math.cos(T * 0.97 * k.k + k.f) * w; d.subVectors(b, k.p).normalize(); k.far = l * 1.25 + 60; }
    else if (k.plane) return; else { const y = Math.sin(T * 0.23 * k.k + k.f) * 1.1 + (k.t ? Math.PI : 0), p = 0.85 + Math.sin(T * 0.37 * k.k + k.f * 2) * 0.3; d.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)); k.far = 560; }
    k.dir.lerp(d, damp(k.plane ? 4 : 2.2, dt)).normalize(); if ((k.left -= dt) < 0) { k.on = !k.on; k.left = k.on ? rand(1.4, 4) : k.aim ? rand(0.3, 1.5) : rand(1.5, 5); if (k.on) { const q = k.p.distanceTo(h); if (q < 360) g.audio.play('distGun', { pos: k.p, gain: 0.5, ref: 30, rate: k.plane ? 1.2 : 0.9, travel: true }); } } if (!k.on || (k.cd -= dt) > 0) return; k.cd = 0.075;
    if (k.dir.y < 0.02 && !k.plane || k.aim && k.dir.angleTo(d) > 0.3) return; if (near(k.p, k.dir, h) < (up ? 45 : 9)) return; const s = 0.006; a.copy(k.p).addScaledVector(k.dir, k.plane ? 9 : 1.5); this.shots++; g.fx.trails.add(a, k.dir.x + rand(-s, s), k.dir.y + rand(-s, s), k.dir.z + rand(-s, s), k.far, RED, SPEED, 15, 2.6); if (k.p.distanceTo(h) < 320) g.fx.glow1({ x: a.x, y: a.y, z: a.z, life: 0.05, s0: 1.1, col: [6, 2.6, 1.2], tile: 4 });
  }
}
