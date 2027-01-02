import * as THREE from 'three';
import { airframe } from './aircraft.js';
import { V, angDiff, clamp, damp, gauss, pick, rand } from './util.js';
import { rotten } from './models.js';

// The planes that are always up there: fighters that dogfight and strafe the ground, and bombers that come over in waves.
// The host flies them. Guests only draw them.
const a = V(), b = V(), c = V(), d = V(), e = new THREE.Euler(), r2 = (v) => Math.round(v * 100) / 100;
const PAINT = [[0.55, 0.78, 0.62, 0], [1.5, 0.62, 0.5, 0.08]], GEO = {}, MAT = [];
const frame = (kind, team) => (GEO[kind + team] ||= (() => { const g = airframe(kind), C = g.attributes.color, p = PAINT[team]; for (let k = 0; k < C.count; k++) C.setXYZ(k, C.getX(k) * p[0] + p[3], C.getY(k) * p[1], C.getZ(k) * p[2]); return g; })());
const skin = () => (MAT[0] ||= (() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42, envMapIntensity: 1.1 }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRp=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRp;'); rotten(s, '(vRp.xz+vRp.y*0.7)*1.1'); }; m.customProgramCacheKey = () => 'flyer'; return m; })());
/** Two sick lamps burning through the fog, so you see a dead plane coming. */
const lamps = (() => { let t; return (o) => { if (!t) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), r = x.createRadialGradient(32, 32, 1, 32, 32, 31); r.addColorStop(0, '#fff'); r.addColorStop(0.2, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); t = new THREE.CanvasTexture(c); } o.eyes = new THREE.SpriteMaterial({ map: t, color: 0xffb838, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }); for (const k of [-1, 1]) { const s = new THREE.Sprite(o.eyes); s.position.set(k * 1.5, 0, -5.5); s.scale.setScalar(5); o.root.add(s); } }; })();

class Flyer {
  constructor(g, map, i, team, kind) {
    this.g = g; this.map = map; this.i = i; this.team = team; this.kind = 'ai' + kind; this.name = 'bandit'; this.air = this.auto = true; this.boxes = []; this.act = 1; this.dead = false; this.t = 0;
    this.pos = V(); this.yaw = team ? Math.PI : 0; this.pit = this.rol = 0; this.sg = team ? -1 : 1;
    this.root = new THREE.Mesh(frame(kind, team).clone(), skin()); this.root.frustumCulled = false; map.group.add(this.root);
  }
  hurt(n, o = {}) {
    if (this.dead) return; this.hp -= o.kind === 'bullet' ? n * 0.4 : n; if (this.hp > 0) return; this._die();
    if (this.team === this.g.team) return; if (o.by === 'player') { this.g.save.add(this.pay, this.label + ' shot down'); this.g.save.progress('ace'); this.g.onAir?.(this); } else if (o.by === 'mate') this.g.net.to(o.pid, 'ace', { n: this.pay });
  }
  _die() { const g = this.g; this.dead = true; this.t = 0; this.vy = 0; g.fx.explosion(this.pos, 2.4, undefined); g.audio.play('boom', { pos: this.pos, gain: 1, ref: 60, travel: true }); g.audio.loop('bd' + this.i, 'engine', 0, { pos: this.pos }); }
  /** Burning and spinning down. A crash on the ground is a real explosion. */
  _wreck(dt) {
    const g = this.g; this.t += dt; if (this.root.visible) {
      this.vy -= 14 * dt; d.set(-Math.sin(this.yaw) * 65, this.vy, -Math.cos(this.yaw) * 65); this.pos.addScaledVector(d, dt); this.rol += dt * 4; this.pit = -0.5; this._pose(); g.fx.flame(this.pos, { s0: 3, s1: 1 }); g.fx.smoke(this.pos, { s0: 1.5, s1: 8, life: 4, col: [0.08, 0.08, 0.08], a: 0.7 });
      if (this.pos.y < this.map.height(this.pos.x, this.pos.z)) { this.root.visible = false; g.fx.explosion(this.pos, 3, this.pos.y); g.audio.play('boom', { pos: this.pos, gain: 1.2, ref: 60, travel: true }); }
    }
    const back = g.net.guest ? this.nk && !this.nk[7] && this.t > 3 : this.t > (this.wait < 100 && g.station?.so ? this.wait * 0.45 : this.wait); if (back) { this.dead = false; this.hp = this.max; this.root.visible = true; if (g.net.guest) this.pos.set(this.nk[0], this.nk[1], this.nk[2]); else this.enter(); }
  }
  pack() { return [r2(this.pos.x), r2(this.pos.y), r2(this.pos.z), r2(angDiff(0, this.yaw)), r2(this.pit), r2(this.rol), Math.round(this.hp), this.dead ? 1 : 0]; }
  read(k) { this.nk = k; }
  /** Flown by the dead: lamps in the fog and a trail of black and green. */
  rot(g) { if (!this.eyes) lamps(this); const l = this.pos.distanceTo(g.player.head); this.eyes.opacity = this.dead ? 0 : clamp(1.15 - l / 330, 0, 0.9); if (!this.dead && !this.away && l < 400 && Math.random() < 0.3) g.fx.smoke(this.pos, { s0: 0.8, s1: 5, life: 2.6, a: 0.4, col: [0.07, 0.09, 0.04], col1: [0.16, 0.2, 0.09] }); }
  _pose() { e.set(this.pit, this.yaw, this.rol, 'YXZ'); this.root.quaternion.setFromEuler(e); this.root.position.copy(this.pos); this.root.updateMatrixWorld(true); }
  _follow(dt) {
    const k = this.nk; if (!k) return; if (k[7]) { this._die(); return; } const f = damp(6, dt), s = this.sp * dt; k[0] -= Math.sin(k[3]) * Math.cos(k[4]) * s; k[1] += Math.sin(k[4]) * s; k[2] -= Math.cos(k[3]) * Math.cos(k[4]) * s; if (Math.abs(k[0] - this.pos.x) + Math.abs(k[2] - this.pos.z) > 300) this.pos.set(k[0], k[1], k[2]);
    this.pos.x += (k[0] - this.pos.x) * f; this.pos.y += (k[1] - this.pos.y) * f; this.pos.z += (k[2] - this.pos.z) * f; this.yaw += angDiff(this.yaw, k[3]) * f; this.pit += (k[4] - this.pit) * f; this.rol += (k[5] - this.rol) * f; this.hp = k[6]; this._pose();
  }
  /** Turn towards a point and fly. Returns how well the nose is lined up, from -1 to 1. */
  _steer(to, dt, turn, floor) {
    b.subVectors(to, this.pos); const l = b.length() || 1, t = angDiff(this.yaw, Math.atan2(-b.x, -b.z)), al = this.pos.y - Math.max(0, this.map.height(this.pos.x, this.pos.z)); let tp = clamp(Math.asin(clamp(b.y / l, -1, 1)), -0.62, 0.5); if (al < floor) tp = 0.42;
    this.rol += (clamp(t * 1.5, -1.15, 1.15) - this.rol) * damp(2.4, dt); this.yaw += clamp(t * 1.4, -turn, turn) * dt; this.pit += (tp - this.pit) * damp(1.9, dt); this._pose(); d.set(0, 0, -1).applyQuaternion(this.root.quaternion); this.pos.addScaledVector(d, this.sp * dt); return b.divideScalar(l).dot(d);
  }
  update(dt) {
    const g = this.g; if (g.phase !== 'war' && g.phase !== 'drop' && g.phase !== 'end') return; if (g.zomb) this.rot(g); if (this.dead) { this._wreck(dt); return; } if (g.net.guest) this._follow(dt); else this.fly(dt); this.show(dt);
  }
}

/** Fighters patrol, chase planes from the other side and dive on anybody out in the open. */
export class Bandit extends Flyer {
  constructor(g, map, i, team = 1) { super(g, map, i, team, 'jet'); this.label = 'Enemy fighter'; this.pay = 20; this.rad = 4.5; this.hp = this.max = 130; this.sp = 88; this.wait = 24; this.wp = V(0, 150, 0); this.cd = 2; this.hunt = rand(4, 9) + i * 3; this.enter(true); }
  enter(first) { this.pos.set(rand(-420, 420), rand(150, 260), (first ? -rand(250, 800) : -950) * (this.team ? 1 : -1)); this.yaw = this.team ? Math.PI : 0; this.mode = 'patrol'; this.hp = this.max; this._pose(); }
  _enemyPlane() { let T = null, bd = 800; for (const s of this.g.stations) if (s.air && s !== this && s.team !== this.team && !s.away && s.act && !s.dead && s.kind !== 'bomber') { if (!s.auto && this.g.stations.filter((k) => k !== this && k.chase === s && !k.dead).length > 1) continue; const l = s.pos.distanceTo(this.pos) * (s.auto ? 1.5 : 1) * (s.chase && s.chase.on ? 0.35 : 1); /* your wingmen go for whoever is behind you */ if (l < bd) { bd = l; T = s; } } return T; }
  _prey() { const g = this.g; if (g.phase !== 'war') return null; const L = g.targets(this.team).filter((p) => !(p === g.player ? g.station?.air : p.armoured && p.head.y > 70)); return L.length ? pick(L) : null; }
  fly(dt) {
    const g = this.g, R = g.rule; this.cd -= dt; this.hunt -= dt;
    if (this.mode === 'run') {
      const T = this.T, H = T.head; if (!H || T.dead || g.phase !== 'war') this.mode = 'patrol'; else {
        const dx = H.x - this.pos.x, dz = H.z - this.pos.z, l = Math.hypot(dx, dz), ahead = (-Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz) / (l || 1); if (!this.out && (l < 75 || (l < 260 && ahead < 0.35))) { this.out = true; this.wp.set(this.pos.x - Math.sin(this.yaw) * 420, 190, this.pos.z - Math.cos(this.yaw) * 420); this.left = this.passes > 1 ? 1 : 0; }
        if (this.out) { this._steer(this.wp, dt, 0.62, 40); if (this.pos.distanceTo(this.wp) < 120) { this.out = false; if (--this.passes <= 0) { this.mode = 'patrol'; this.hunt = R.strafe * rand(0.7, 1.4); } } return; }
        c.set(H.x, H.y, H.z); if (l > 420) c.y = 150; const al = this._steer(c, dt, 0.85, 26); if (l < 360 && al > 0.955 && !this.told) { this.told = true; this._warn(T); } if (l < 330 && l > 75 && al > 0.972) this._guns(T, clamp((l - 75) / 255, 0, 1), dt); if (l > 330) this.gun = 0; return;
      }
    }
    if ((this.look = (this.look || 0) - dt) < 0 || this.chase?.dead || this.chase && !this.chase.act) { this.look = rand(0.4, 0.8); this.chase = this._enemyPlane(); } const T = this.chase; if (T) this.wp.copy(T.pos); else if (this.wp.distanceTo(this.pos) < 130 || (this.wt = (this.wt || 0) - dt) < 0) { this.wt = 18; const k = rand(6.28); this.wp.set(Math.cos(k) * rand(60, 480), rand(95, 230), Math.sin(k) * rand(60, 480)); }
    const al = this._steer(this.wp, dt, 0.62, 55), l = T ? T.pos.distanceTo(this.pos) : 1e9; if (T && this.cd < 0 && l < 420 && al > 0.972) { this.cd = this.burst > 0 ? 0.09 : rand(1.4, 3); this.burst = this.burst > 0 ? this.burst - 1 : 9; a.copy(T.pos).add(c.set(gauss() * 3, gauss() * 3, gauss() * 3)); this.trace(a); g.net.air?.(this, a); if (Math.random() < 0.3) g.hitSt(T, T.auto ? 18 : 11 * R.dmg, 'flak', this.team === g.team ? 'ally' : 'enemy'); }
    if (this.hunt < 0) { const P = this._prey(); this.hunt = 6; if (P && !T) { this.T = P; this.mode = 'run'; this.out = false; this.told = false; this.gun = 0; this.passes = R.strafe < 20 ? 2 : 1; } }
  }
  _warn(T) { const g = this.g; if (T === g.player) this.warn(); else g.net.to(T.pid, 'dive', { k: this.nid }); }
  /** The scream of a dive. You have about three seconds. */
  warn() { const g = this.g; g.audio.play('whistle', { pos: this.pos, gain: 1, ref: 60, rate: 0.55 }); g.hint('dive', 'FIGHTER DIVING ON YOU! Get under cover, or shoot it down.'); }
  /** A line of bullets that walks across the ground and over you. */
  _guns(T, k, dt) {
    const g = this.g, W = this.map.world, R = g.rule; this.gun = (this.gun || 0) - dt; if (this.gun > 0) return; this.gun = 0.055; const H = T.head, sx = -Math.sin(this.yaw), sz = -Math.cos(this.yaw), run = (k * 46 - 20), side = gauss() * R.miss; a.set(H.x + sx * -run + sz * side, H.y - 0.4, H.z + sz * -run - sx * side); const from = V(0, -0.2, -8).applyMatrix4(this.root.matrixWorld); d.subVectors(a, from).normalize(); const r = W.raycast(from, d, 620); a.copy(from).addScaledVector(d, r ? r.dist : 620); const n = r ? r.normal.clone() : V(0, 1, 0), hit = !!r, dir = d.clone(), at = a.clone();
    this.trace(at, n, hit); g.net.air?.(this, at); if (!hit) return; for (const p of g.targets(this.team)) if (Math.hypot(p.head.x - at.x, p.head.z - at.z) < 1.35 && Math.abs(p.head.y - at.y) < 2.2 && !p.armoured && !(p === g.player && g.station?.hp)) { c.copy(p.head); c.y -= 0.15; if (W.clear(from, c, 0.4)) { if (p === g.player) g.player.damage(24 * R.dmg, { by: 'enemy' }); else g.net.to(p.pid, 'dmg', { n: 24 * R.dmg }); } }
    for (const s of g.army.list) if (s.team !== this.team && !s.dead && s.pos.distanceToSquared(at) < 1.4) g.army.hurt(s, 70, { by: this, weapon: 'vehicle', dir, force: 2 });
  }
  /** Tracer, sound and dust for one round. Guests are told where it went. */
  trace(at, n, hit = true) {
    const g = this.g, from = V(0, -0.2, -8).applyMatrix4(this.root.matrixWorld); g.fx.tracer(from, at, 0xff3a22, 480, 9); g.fx.glow1({ x: from.x, y: from.y, z: from.z, life: 0.05, s0: 1.6, col: [6, 3.6, 1.4], tile: 4 }); if (Math.random() < 0.6) g.audio.play('distGun', { pos: from, gain: 1.1, ref: 45, rate: 1.25 }); const q = at.distanceTo(g.player.head); if (hit && q < 90) { g.fx.impact(at, n || V(0, 1, 0), 'dirt'); g.fx.soft1({ x: at.x, y: at.y, z: at.z, vy: rand(3, 6), life: 0.8, s0: 0.3, s1: 1.6, col: [0.3, 0.24, 0.17], a: 0.7, g: 7, tile: 12 }); if (q < 14) g.audio.play('dirt', { pos: at, gain: 0.7 }); }
  }
  show(dt) { const g = this.g; g.audio.loop('bd' + this.i, 'engine', this.pos.distanceTo(g.player.head) < 420 ? 0.7 : 0, { pos: this.pos, ref: 36, rate: 1.15 }); b.set(0, 0, 8).applyMatrix4(this.root.matrixWorld); g.fx.glow1({ x: b.x, y: b.y, z: b.z, life: dt * 2, s0: 1.6, col: [5, 2.4, 1], tile: 6 }); if (this.hp < this.max * 0.5 && Math.random() < dt * 16) g.fx.smoke(b, { s0: 0.6, s1: 4, life: 2.5, col: [0.1, 0.1, 0.1], a: 0.5 }); }
}

/** The friend you call with a flare fired into the sky. It comes in over your shoulder, strafes what is near you, chases off planes, then goes home. */
export class Guardian extends Bandit {
  constructor(g, map, i, team) { super(g, map, i, team); this.label = 'Fighter escort'; this.sp = 104; this.hp = this.max = 260; this.pay = 40; this.life = 0; this.at = V(); this.away = true; this.root.visible = false; }
  enter() { this.away = true; if (this.root) this.root.visible = false; }
  call(p) { const fresh = this.away; this.life = 50; this.at.copy(p); if (!fresh) return false; this.dead = this.away = false; this.hp = this.max; this.root.visible = true; this.pos.set(p.x + rand(-90, 90), 120, p.z + 620 * this.sg); this.yaw = this.team ? Math.PI : 0; this.pit = -0.06; this.rol = 0; this.mode = 'patrol'; this.hunt = 2.5; this.flyby = 5.5; this.wp.set(p.x, 62, p.z - 120 * this.sg); this._pose(); return true; }
  _prey() { let T = null, bd = 260; for (const s of this.g.army.list) if (s.team !== this.team && !s.dead) { const l = Math.hypot(s.pos.x - this.at.x, s.pos.z - this.at.z) * rand(0.7, 1.3); if (l < bd) { bd = l; T = s; } } return T ? { get head() { return T.pos; }, get dead() { return T.dead; } } : null; }
  _warn() {}
  fly(dt) {
    if (this.away) return; this.life -= dt; if (this.life < 0) { this.mode = 'home'; this.wp.set(this.pos.x, 420, this.at.z + 2000 * this.sg); this._steer(this.wp, dt, 0.7, 60); if (this.life < -14) this.enter(); return; }
    if (this.flyby > 0) { this.flyby -= dt; this._steer(this.wp, dt, 0.5, 34); return; } this.hunt = Math.min(this.hunt, 3); if (this.mode === 'patrol' && this.hunt < dt * 2) { const P = this._prey(); /* the people round your flare come first, their planes second */ if (P) { this.T = P; this.mode = 'run'; this.out = false; this.told = true; this.gun = 0; this.passes = 1; this.hunt = 3; } } super.fly(dt); if (this.mode === 'patrol' && !this.chase && Math.hypot(this.wp.x - this.at.x, this.wp.z - this.at.z) > 260) this.wp.set(this.at.x + rand(-160, 160), rand(80, 130), this.at.z + rand(-160, 160));
  }
  pack() { const k = super.pack(); k[8] = this.away ? 1 : 0; return k; }
  read(k) { this.nk = k; this.old = 0; }
  _follow(dt) { const k = this.nk; if (!k) return; if ((this.old += dt) > 1.6) k[8] = 1; if (!!k[8] !== this.away && !k[7]) { this.away = !!k[8]; this.dead = false; this.root.visible = !this.away; this.pos.set(k[0], k[1], k[2]); } if (!this.away) super._follow(dt); }
  _wreck(dt) { super._wreck(dt); if (!this.root.visible && this.t > 8) { this.dead = false; this.away = true; } }
  get act() { return this._act && !this.away ? 1 : 0; } set act(v) { this._act = v; }
  show(dt) { if (this.away) { this.g.audio.loop('bd' + this.i, 'engine', 0, { pos: this.pos }); return; } super.show(dt); }
}

/** Slow four-engine bombers. They cross the lines in formation and leave a row of explosions behind. */
export class Bomber extends Flyer {
  constructor(g, map, i, team, n) { super(g, map, i, team, 'gunship'); this.label = 'Shell bomber'; this.pay = 40; this.rad = 8; this.n = n; this.hp = this.max = 340; this.sp = 52; this.wait = 1e9; this.wing = []; this.rest = team ? rand(14, 24) : rand(30, 45); this.lead = null; this.away = true; this.root.visible = false; this.pos.set(0, 900, -1500 * this.sg); this._pose(); }
  enter() { this.away = true; this.root.visible = false; }
  /** The leader picks a line across the front. The others fly beside it. */
  go() { const L = this.wing, x = rand(-85, 85), k = rand(-0.12, 0.12); for (const w of L) { if (w.dead && w.root.visible) continue; w.dead = false; w.hp = w.max; w.away = false; w.root.visible = true; const o = w.n - (L.length - 1) / 2; w.yaw = (w.team ? Math.PI : 0) + k; w.pit = 0; w.rol = 0; w.pos.set(x + o * 34, 128 + Math.abs(o) * 7, (760 + Math.abs(o) * 26) * w.sg); w.bombs = 11; w.cd = 0; w.at = rand(-6, 10); w._pose(); } }
  fly(dt) {
    const g = this.g; if (this.n === 0 && this.wing.every((w) => w.away || w.dead)) { this.rest -= dt; if (this.rest < 0 && g.phase === 'war') { this.rest = rand(30, 48) / g.rule.shells; this.go(); } } if (this.away) return;
    const s = this.sp * dt; this.pos.x -= Math.sin(this.yaw) * s; this.pos.z -= Math.cos(this.yaw) * s; this.pos.y += Math.sin(g.time * 0.7 + this.n) * dt * 0.6; this.rol = Math.sin(g.time * 0.5 + this.n * 2) * 0.03; this._pose(); this.cd -= dt;
    const fz = this.pos.z * this.sg, fall = Math.sqrt(2 * Math.max(5, this.pos.y) / 9.8) * this.sp, hit = fz - fall; if (this.bombs > 0 && hit < 12 + this.at && this.cd < 0) { this.cd = 0.27; this.bombs--; g.addProj({ type: 'stick', team: this.team, by: this, pos: V(rand(-1, 1), -1.6, 0).applyMatrix4(this.root.matrixWorld), vel: V(-Math.sin(this.yaw) * this.sp + gauss(), 0, -Math.cos(this.yaw) * this.sp + gauss()), t: 0, src: this }); }
    if (fz < -800) { this.away = true; this.root.visible = false; }
  }
  pack() { const k = super.pack(); k[8] = this.away ? 1 : 0; return k; }
  _follow(dt) { const k = this.nk; if (!k) return; if (!!k[8] !== this.away && !k[7]) { this.away = !!k[8]; this.root.visible = !this.away; this.pos.set(k[0], k[1], k[2]); } if (k[7] && this.away) return; if (!this.away) super._follow(dt); }
  _wreck(dt) { super._wreck(dt); if (!this.g.net.guest && !this.root.visible && this.t > 12) { this.away = true; this.act = 1; } }
  get act() { return this._act && !this.away ? 1 : 0; } set act(v) { this._act = v; }
  update(dt) { if (this.g.net.guest && this.dead && this.nk && !this.nk[7]) { this.dead = false; this.hp = this.max; this.away = true; } if (!this.g.net.guest && this.dead && this.away && this.n === 0) this.fly(dt); super.update(dt); }
  show() {
    const g = this.g; if (this.away) { g.audio.loop('bd' + this.i, 'prop', 0, { pos: this.pos }); return; } if (this.n === 0) g.audio.loop('bd' + this.i, 'prop', 1, { pos: this.pos, ref: 55, rate: 0.62 }); const l = Math.hypot(this.pos.x - g.player.head.x, this.pos.z - g.player.head.z);
    if (this.n === 0 && this.team !== g.team && l < 520 && !this.told) { this.told = true; g.objective.sirenAt = g.home.mast || g.objective.sirenAt; g.objective.siren = Math.max(g.objective.siren || 0, 6); g.say('BOMBERS!', 3.5, true, 'Get inside, or shoot them down'); } if (l > 700) this.told = false;
  }
}

/** Fills the sky. Returns what it added, so the battle can keep them in step for everyone. */
export function airWar(g, M) {
  const L = [], pvp = g.mode === 'pvp', n = pvp ? [3, 3] : [2, g.rule.planes]; let i = 0; for (const t of [0, 1]) L.push(new Guardian(g, M, i++, t)); if (g.test || (pvp && !g.bots)) return L;
  for (let t = 1; t >= 0; t--) for (let k = 0; k < n[t]; k++) L.push(new Bandit(g, M, i++, t));
  if (M.raids !== false) for (let t = 1; t >= 0; t--) { const w = [0, 1, 2].map((k) => new Bomber(g, M, i++, t, k)); for (const x of w) x.wing = w; L.push(...w); } return L;
}
