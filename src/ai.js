import * as THREE from 'three';
import { cbox, tube, merge, paint, boxUV } from './geo.js';
import { gunGeo, gunMaterial } from './guns.js';
import { TEX } from './textures.js';
import { tmpBoxes } from './physics.js';
import { V, clamp, rand, pick, gauss, damp, angDiff, lerp } from './util.js';
import { pbr } from './look.js';

const a = V(), b = V(), c = V(), d = V(), n = V(), UP = V(0, 1, 0), m = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1), HIDE = new THREE.Matrix4().makeScale(0, 0, 0), sc = V();
const EYE = 0.98, CHEST = 0.62;
export const LOOKS = [{ cloth: 0x575e3e, gear: 0x33372a, helmet: 0x4a5237, skin: 0xb98a68, gun: 'patriot' }, { cloth: 0x5d3a33, gear: 0x26211f, helmet: 0x3a3331, skin: 0xb98a68, gun: 'kv' }];

function torsoGeo(L, team) { // origin on the ground; the soldier is legless, like you
  const p = (g, col) => paint(g, col), x = (w, h, dd, px, py, pz, col, r = 0.03) => p(cbox(w, h, dd, r).translate(px, py, pz), col);
  const l = [x(0.38, 0.32, 0.22, 0, 0.62, 0, L.cloth, 0.06), x(0.32, 0.18, 0.19, 0, 0.42, 0, L.cloth, 0.05), x(0.35, 0.28, 0.05, 0, 0.6, -0.12, L.gear), x(0.31, 0.3, 0.12, 0, 0.62, 0.16, team ? 0x4a3a2a : 0x3f4530, 0.04), x(0.34, 0.05, 0.22, 0, 0.37, 0, L.gear, 0.015), ...[-0.1, 0, 0.1].map((k) => x(0.085, 0.12, 0.05, k, 0.53, -0.155, L.gear, 0.012)), p(tube(0.06, 0.07, 0.1, 8).rotateX(Math.PI / 2).translate(0, 0.81, 0), L.skin)];
  return boxUV(merge(l), 3);
}
function headGeo(L, team) { // origin at the neck
  const p = (g, col) => paint(g, col), l = [p(new THREE.SphereGeometry(0.105, 12, 10).scale(0.92, 1.12, 1.02).translate(0, 0.115, 0), L.skin), p(cbox(0.03, 0.04, 0.04, 0.008).translate(0, 0.1, -0.11), L.skin)];
  if (team) { l.push(p(new THREE.SphereGeometry(0.135, 14, 7, 0, 6.283, 0, 1.75).translate(0, 0.15, 0.005), L.helmet), p(tube(0.137, 0.16, 0.05, 14).rotateX(Math.PI / 2).translate(0, 0.12, 0.012), L.helmet), p(cbox(0.15, 0.1, 0.06, 0.025).translate(0, 0.055, -0.085), 0x1c1b1a), p(tube(0.034, 0.034, 0.05, 10).translate(0.0, 0.03, -0.13), 0x2c2b28), ...[-1, 1].map((s) => p(tube(0.026, 0.026, 0.02, 10).translate(s * 0.042, 0.125, -0.1), 0xc2703a))); } else { l.push(p(new THREE.SphereGeometry(0.132, 14, 8, 0, 6.283, 0, 1.7).scale(1, 0.98, 1.08).translate(0, 0.145, 0.008), L.helmet), p(cbox(0.2, 0.012, 0.05, 0.004).translate(0, 0.165, -0.13), L.helmet), p(cbox(0.19, 0.05, 0.035, 0.015).translate(0, 0.13, -0.095), 0x15181a), p(cbox(0.06, 0.035, 0.03, 0.008).translate(0, 0.225, -0.115), 0x202321), ...[-1, 1].map((s) => p(cbox(0.03, 0.08, 0.07, 0.015).translate(s * 0.115, 0.09, 0.01), 0x202321))); }
  return boxUV(merge(l), 3);
}

/** Draws every soldier with a handful of instanced calls. */
class SoldierMesh {
  constructor(parent, max) {
    const mat = pbr({ map: TEX.fabric.map, vertexColors: true }); this.max = max; this.sets = LOOKS.map((L, t) => { const mk = (g, mm, k = 1) => { const x = new THREE.InstancedMesh(g, mm, max * k); x.castShadow = true; x.receiveShadow = true; x.frustumCulled = false; x.count = 0; parent.add(x); return x; }, arm = boxUV(merge([paint(tube(0.042, 0.055, 1, 7), L.cloth)]), 3), fore = boxUV(merge([paint(tube(0.034, 0.044, 0.86, 7).translate(0, 0, 0.07), L.cloth), paint(cbox(0.075, 0.09, 0.2, 0.03).translate(0, 0, -0.44), 0x221f1c)]), 3); return { t, torso: mk(torsoGeo(L, t), mat), head: mk(headGeo(L, t), mat), up: mk(arm, mat, 2), lo: mk(fore, mat, 2), gun: mk(merge([gunGeo(L.gun).all, gunGeo(L.gun).allSkin].map((g) => g.clone())), gunMaterial()) }; });
  }
  begin() { for (const s of this.sets) s.n = 0; }
  put(o) { const s = this.sets[o.team], i = s.n++; if (i >= this.max) return; s.torso.setMatrixAt(i, o.mt); s.head.setMatrixAt(i, o.mh); for (let k = 0; k < 2; k++) { s.up.setMatrixAt(i * 2 + k, o.mu[k]); s.lo.setMatrixAt(i * 2 + k, o.ml[k]); } s.gun.setMatrixAt(i, o.mg); }
  end() { for (const s of this.sets) { const k = Math.min(s.n, this.max); for (const [x, f] of [[s.torso, 1], [s.head, 1], [s.up, 2], [s.lo, 2], [s.gun, 1]]) { x.count = k * f; x.visible = k > 0; if (k) x.instanceMatrix.needsUpdate = true; } } }
}
const limb = (out, p1, p2) => { q2.setFromRotationMatrix(m2.lookAt(p1, p2, UP)); out.compose(n.addVectors(p1, p2).multiplyScalar(0.5), q2, sc.set(1, 1, p1.distanceTo(p2))); };

class Soldier {
  constructor(team, role, i) { this.team = team; this.role = role; this.i = i; this.pos = V(); this.vel = V(); this.yaw = team ? Math.PI : 0; this.pitch = 0; this.hp = 100; this.dead = false; this.deadT = 0; this.crouch = 0; this.crouchTo = 0; this.phase = rand(6); this.path = null; this.pi = 0; this.goal = null; this.free = false; this.target = null; this.seen = 0; this.think = rand(1); this.burst = 0; this.cd = rand(1, 3); this.shotT = 0; this.wait = 0; this.move = 0; this.aimW = 0; this.stage = 0; this.stuck = 0; this.tilt = V(); this.spin = V(); this.y = 0; this.mt = new THREE.Matrix4(); this.mh = new THREE.Matrix4(); this.mg = new THREE.Matrix4(); this.mu = [new THREE.Matrix4(), new THREE.Matrix4()]; this.ml = [new THREE.Matrix4(), new THREE.Matrix4()]; this.kick = 0; this.sup = 0; }
  eye(out) { return out.set(this.pos.x, this.pos.y + EYE - this.crouch * 0.42, this.pos.z); }
  chest(out) { return out.set(this.pos.x, this.pos.y + CHEST - this.crouch * 0.36, this.pos.z); }
}

export class Army {
  constructor(game, max = 40) { this.g = game; this.list = []; this.mesh = new SoldierMesh(game.scene, max); this.alarm = 0; this.alarmPos = V(); this.active = false; }
  clear() { this.list.length = 0; this.mesh.begin(); this.mesh.end(); this.active = false; }
  // ---- Online: the host thinks for every soldier, guests draw what they are told ----
  snap() { const l = []; this.list.forEach((s) => l.push(Math.round(s.pos.x * 50), Math.round(s.pos.y * 50), Math.round(s.pos.z * 50), Math.round(angDiff(0, s.yaw) * 100), Math.round(s.pitch * 100), (s.dead ? 1 : 0) | (s.role === 'raider' ? 2 : 0), Math.round(s.crouch * 10), Math.round(s.aimW * 10), Math.round(s.move * 10))); return l; }
  apply(l) { this.list.forEach((s, i) => { const k = i * 9; if (l.length < k + 9 || !Number.isFinite(l[k])) return; const dead = !!(l[k + 5] & 1); s.np ||= V(); s.np.set(l[k] / 50, l[k + 1] / 50, l[k + 2] / 50); s.ny = l[k + 3] / 100; s.npt = l[k + 4] / 100; s.role = l[k + 5] & 2 ? 'raider' : 'line'; s.nc = l[k + 6] / 10; s.na = l[k + 7] / 10; s.move = l[k + 8] / 10; if (dead && !s.dead && (s.late = (s.late || 0) + 1) > 4) this.netDie({ i, v: [0, 1, 0], s: [1, 0, 0] }); else if (!dead) { s.late = 0; if (s.dead && s.deadT > 1) { s.dead = false; s.pos.copy(s.np); s.yaw = s.ny; s.tilt.set(0, 0, 0); s.vel.set(0, 0, 0); s.hp = 100; } else if (s.pos.distanceToSquared(s.np) > 64) s.pos.copy(s.np); } }); }
  netDie(m) { const s = this.list[m.i]; if (!s || s.dead) return; s.dead = true; s.deadT = 0; s.vel.fromArray(m.v); s.spin.fromArray(m.s); s.tilt.set(0, 0, 0); this.g.audio.play('flesh', { pos: s.pos, gain: 0.7 }); if (m.p && this.g.settings.blood) this.g.fx.blood(a.fromArray(m.p), b.copy(s.vel).normalize()); }
  netShot(l) { const s = this.list[l[0]]; if (!s || s.dead) return; const from = V(l[1] / 50, l[2] / 50, l[3] / 50), dir = V(l[4] / 1000, l[5] / 1000, l[6] / 1000).normalize(); s.kick = 0.05; this.g.shoot({ from, dir, dmg: 0, range: 130, team: s.team, by: s, tracer: true, ghost: true }); this._bang(s, from, dir); }
  _follow(s, dt) { s.kick *= Math.exp(-12 * dt); if (!s.np) return; const k = damp(11, dt); s.pos.lerp(s.np, k); s.yaw += angDiff(s.yaw, s.ny) * k; s.pitch += (s.npt - s.pitch) * k; s.crouch += (s.nc - s.crouch) * k; s.aimW += (s.na - s.aimW) * k; }

  deploy(map, n = [13, 17]) {
    this.clear(); this.map = map; this.active = true; for (let t = 0; t < 2; t++) { const free = map.fire[t].filter((f) => f.busy !== 'mount'); for (let i = 0; i < n[t]; i++) { const role = (t === 1 || this.g.mode === 'pvp') && i < 4 ? 'guard' : i % (map.order ? 4 : 2) === 0 ? 'line' : 'assault', s = new Soldier(t, role, i); this.list.push(s); const f = free[(i * 5 + 2) % free.length]; if (role === 'guard') { const nd = map.nodes[pick(Object.values(map.bases[t].yard))]; s.pos.set(nd.x, nd.y, nd.z); } else { s.pos.set(f.x, f.y, f.z); s.spot = f; s.at = true; } s.wait = rand(4, 26); } }
  }
  respawn(s) { s.ride = null; const map = this.map, y = map.bases[s.team].yard; let nd = map.nodes[y[pick(['e', 'l', 'r', 'c', 'd'])]]; const P = this.g.targets(s.team).find((k) => Math.hypot(nd.x - k.head.x, nd.z - k.head.z) < 35); if (P) { const sup = map.nodes.filter((k) => k.team === s.team && k.tag === 'support' && Math.hypot(k.x - P.head.x, k.z - P.head.z) > 55); if (sup.length) nd = pick(sup); } s.pos.set(nd.x + rand(-1, 1), nd.y, nd.z + rand(-1, 1)); s.hp = 100; s.dead = false; s.path = null; s.at = false; s.free = false; s.target = null; s.stage = 0; s.crouch = 0; s.tilt.set(0, 0, 0); s.wait = rand(4, 18); s.goal = null; s.vel.set(0, 0, 0); if (s.role === 'raider') { s.role = 'line'; } }

  hurt(s, dmg, o = {}) {
    if (s.dead) return; const net = this.g.net; if (this.remote) { if (o.by !== 'player') return; if (dmg > 150 && s.pend > this.g.time) return; s.pend = this.g.time + 0.3; if (o.point && o.dir && this.g.settings.blood) this.g.fx.blood(o.point, o.dir); const w = o.dir || UP, z = o.point; net.tell('hit', { i: this.list.indexOf(s), d: dmg, w: o.weapon, h: !!o.head, r: [w.x, w.y, w.z], o: o.force || 1.6, b: !!o.blast, p: z ? [z.x, z.y, z.z] : null }); return; } s.hp -= dmg; s.sup = 1; if (o.point && o.dir && this.g.settings.blood) this.g.fx.blood(o.point, o.dir); if (s.hp > 0) return; s.dead = true; s.deadT = 0; this.g.audio.play('flesh', { pos: s.pos, gain: 0.7 }); const f = o.force || 1.6, dr = o.dir || a.set(rand(-1, 1), 0, rand(-1, 1)); s.vel.set(dr.x * f, o.blast ? f * 0.9 : 1.2, dr.z * f); s.spin.set(rand(-1, 1) * f * 0.6 + (o.blast ? 3 : 1.3), 0, rand(-1, 1) * (o.blast ? 5 : 1)); s.tilt.set(0, 0, 0); if (net.host) net.tell('die', { i: this.list.indexOf(s), v: s.vel.toArray(), s: s.spin.toArray(), p: o.point?.toArray() }); if (s.spot) { if (s.spot.busy === s) s.spot.busy = null; } this.g.onKill(s, o); if (s.role === 'raider') this.g.objective.raiderDown(s);
  }
  /** Loud things draw enemy guards towards them. */
  noise(p, r) { if (this.alarm > 0) return; for (const s of this.list) if (s.team !== this.g.team && s.role === 'guard' && !s.dead && s.pos.distanceTo(p) < r && !s.target) { s.goal = null; s.path = null; s.investigate = p.clone(); s.think = Math.min(s.think, 0.3); } }

  _go(s, x, z) { const map = this.map, A = map.startNode ? map.startNode(s.pos) : map.nearestNode(s.pos.x, s.pos.z), B = map.nearestNode(x, z); s.path = map.path(A, B); s.pi = 0; s.free = false; if (s.path && s.path.length > 1) { const p0 = map.nodes[s.path[0]], p1 = map.nodes[s.path[1]]; if (Math.hypot(p1.x - s.pos.x, p1.z - s.pos.z) < Math.hypot(p1.x - p0.x, p1.z - p0.z)) s.pi = 1; } }
  _look(s) { // pick something to shoot at
    const g = this.g, map = this.map; let best = null, bd = 1e9; s.eye(a); const cand = []; for (const o of this.list) { if (o.team === s.team || o.dead) continue; const dd = o.pos.distanceToSquared(s.pos); if (dd < 9025 * g.weather.sight ** 2 && !g.veiled(a, o.pos)) cand.push([dd * (o.crouch > 0.5 ? 2 : 1), o]); }
    for (const p of g.targets(s.team)) { const dd = p.head.distanceToSquared(s.pos), dist = Math.sqrt(dd), ahead = Math.abs(angDiff(s.yaw, Math.atan2(-(p.head.x - s.pos.x), -(p.head.z - s.pos.z)))); if (dist < 100 * g.weather.sight && (ahead < 1.15 || dist < 6 || this.alarm > 0 || s.sup > 0) && !g.veiled(a, p.head)) cand.push([dd * 0.6, p]); }
    cand.sort((p, r) => p[0] - r[0]); for (let i = 0; i < Math.min(3, cand.length); i++) { const o = cand[i][1]; if (o.isPlayer) b.copy(o.head); else o.eye(b); if (map.world.clear(a, b, 0.25)) { best = o; bd = Math.sqrt(cand[i][0]); break; } } if (best !== s.target) s.seen = 0; s.target = best; s.tdist = bd; if (best?.isPlayer && s.team === 1 && s.role === 'guard' && this.alarm <= 0 && this.g.objective.paper.state === 'board') { this.g.audio.play('radio', { pos: s.pos, gain: 0.5 }); }
  }

  _think(s) {
    const g = this.g, map = this.map; this._look(s); const T = s.target, sg = s.team ? -1 : 1;
    if (s.role === 'raider') { g.objective.raiderThink(s, this); return; }
    if (s.role === 'guard') { if (T) { s.path = s.tdist < 32 ? null : s.path; s.crouchTo = Math.random() < 0.3 ? 1 : 0; return; } s.crouchTo = 0; if (this.alarm > 0 && (this.alarmTeam ?? 1) === s.team && (map.sea !== undefined || this.alarmPos.z * sg > -60)) { if (!s.path || Math.random() < 0.3) this._go(s, this.alarmPos.x, this.alarmPos.z); return; } if (s.investigate) { if (!s.path) { this._go(s, s.investigate.x, s.investigate.z); s.investigate = null; s.wait = 6; } return; } if (!s.path) { if (s.wait <= 0) { const y = map.bases[s.team].yard, nd = map.nodes[y[pick(Object.keys(y).filter((k) => k !== 'h' || Math.random() < 0.3))]]; this._go(s, nd.x, nd.z); s.wait = rand(3, 9); } } return; }
    if (s.role === 'line' || s.stage === 0) {
      if (!s.at) { if (!s.spot || (s.spot.busy && s.spot.busy !== s)) { const fr = map.fire[s.team].filter((f) => !f.busy); s.spot = fr.length ? pick(fr) : pick(map.fire[s.team]); s.spot.busy = s; s.path = null; } if (!s.path && !s.free) { this._go(s, s.spot.x, s.spot.z); } } else { s.crouchTo = T ? (Math.random() < 0.18 ? 1 : 0) : Math.random() < 0.45 ? 1 : 0; if (s.role === 'assault' && s.wait <= 0 && map.mid) { const z = s.pos.z * sg, l = map.order ? map.order(s, g.objective) : (z > 30 ? map.mid.filter((k) => k.z * sg > -2) : z > -30 && Math.random() < 0.7 ? map.fire[1 - s.team] : z > -30 ? map.mid : map.fire[1 - s.team]).filter((k) => !k.busy); if (s.spot.busy === s) s.spot.busy = null; s.wait = map.order ? rand(45, 80) : rand(5, 12); if (l.length) { s.spot = pick(l); s.spot.busy = s; s.at = false; s.path = null; s.crouchTo = 0; } } else if (s.role === 'assault' && s.wait <= 0) { s.stage = 1; s.at = false; s.lane = clamp(s.pos.x + rand(-25, 25), -95, 95); s.crouchTo = 0; if (s.spot.busy === s) s.spot.busy = null; } }
      return;
    }
    // Over the top: rush from cover to cover, then into their trench
    if (!s.goal && s.wait <= 0) { if (T && Math.random() < 0.5) { s.wait = rand(0.8, 2.5); return; } const z = s.pos.z * sg, nz = z - rand(16, 30); if (nz < -56) { const f = pick(map.fire[1 - s.team]); s.goal = { x: f.x, z: f.z + sg * -1.2, last: true }; } else { let bst = null, bs = 1e9; for (const k of map.cover) { const kz = k.z * sg; if (k.r > 0 || kz > z - 7 || kz < nz - 10) continue; const sco = Math.abs(k.x - s.lane) + Math.abs(kz - nz) + rand(14); if (sco < bs) { bs = sco; bst = k; } } s.goal = bst ? { x: bst.x + rand(-1, 1), z: bst.z + sg * rand(0.3, 1.2) } : { x: s.lane + rand(-6, 6), z: nz * sg }; } s.free = true; s.crouchTo = 0; }
  }

  update(dt) {
    const g = this.g; if (this.alarm > 0) { this.alarm -= dt; const c = g.objective.carrier(this.alarmTeam ?? 1) || g.targets(this.alarmTeam ?? 1)[0]; if (c) this.alarmPos.copy(c.head); } this.mesh.begin(); let budget = 5; const cam = g.player.head;
    for (const s of this.list) {
      if (s.dead) { this._dead(s, dt); if (s.deadT > 8.5 && this.active && !this.remote) this.respawn(s); } else { if (this.remote) this._follow(s, dt); else if (this.active) { s.think -= dt; s.wait -= dt; if (s.think <= 0 && budget > 0) { budget--; s.think = rand(0.35, 0.7); if (s.ride) this._look(s); else this._think(s); } if (s.ride) { s.ride.truck.bench(s); if (s.target) { const t = s.target.isPlayer ? s.target.head : s.target.pos; s.yaw += angDiff(s.yaw, Math.atan2(-(t.x - s.pos.x), -(t.z - s.pos.z))) * damp(9, dt); } } else this._move(s, dt); this._shoot(s, dt); } this._pose(s, dt, s.pos.distanceToSquared(cam)); } if (s.deadT < 7.5 || !s.dead) this.mesh.put(s);
    } for (const s of this.puppets || []) { this._puppet(s, dt); this.mesh.put(s); } this.mesh.end();
  }

  _move(s, dt) {
    const map = this.map, N = map.nodes; let tx = null, tz, ty = null, sp = s.role === 'guard' && this.alarm <= 0 && !s.investigate ? 1.9 : s.role === 'raider' ? 4.3 : s.free ? 4.6 : 3.7; if (s.crouchTo && !s.path) sp *= 0.5;
    if (s.free && s.goal) { tx = s.goal.x; tz = s.goal.z; if (Math.hypot(tx - s.pos.x, tz - s.pos.z) < 0.9) { if (s.goal.final) { s.at = true; s.free = false; s.pos.y = s.spot.y; } else if (s.goal.last) { s.stage = 0; s.role = 'assault'; s.wait = 25; s.spot = null; s.free = false; s.path = null; s.at = true; s.spot = { x: s.pos.x, y: s.pos.y, z: s.pos.z, busy: s }; } else { s.wait = rand(1.5, 5.5); s.crouchTo = Math.random() < 0.6 ? 1 : 0; } s.goal = null; tx = null; } } else if (s.path) {
      const k = N[s.path[s.pi]]; tx = k.x; tz = k.z; ty = k.y; if (Math.hypot(tx - s.pos.x, tz - s.pos.z) < 0.8) { s.pi++; if (s.pi >= s.path.length) { s.path = null; s.onArrive?.(s); if (s.spot && !s.at && s.role !== 'guard' && s.role !== 'raider') { s.goal = { x: s.spot.x, z: s.spot.z, final: true }; s.free = true; } } }
    }
    const v = s.vel; if (tx !== null) { a.set(tx - s.pos.x, 0, tz - s.pos.z); const l = a.length() || 1; a.multiplyScalar(sp / l); } else a.set(0, 0, 0); const k = damp(7, dt); v.x += (a.x - v.x) * k; v.z += (a.z - v.z) * k; const ox = s.pos.x, oz = s.pos.z; s.pos.x += v.x * dt; s.pos.z += v.z * dt; s.move = Math.hypot(v.x, v.z);
    for (const o of this.list) if (o !== s && !o.dead) { const dx = s.pos.x - o.pos.x, dz = s.pos.z - o.pos.z, dd = dx * dx + dz * dz; if (dd < 0.36 && dd > 1e-5) { const l = Math.sqrt(dd), p = (0.6 - l) * 0.3; s.pos.x += dx / l * p; s.pos.z += dz / l * p; } }
    const w = map.world, tr = map.terrain.trench(s.pos.x, s.pos.z), inT = tr.seg && tr.d < tr.half + 0.7 && tr.depth > 0.3; if (!s.at && !(s.free && tr.seg && tr.d < tr.half + 2.2) && s.move > 0.05) { b.set(s.pos.x, s.pos.y + 0.62, s.pos.z); w.query(b.x, b.z, 0.5, tmpBoxes); const hf = w.heightFn; w.heightFn = null; if (w.resolve(b, 0.27, n, tmpBoxes)) { s.pos.x = b.x; s.pos.z = b.z; if (tx !== null && Math.hypot(s.pos.x - ox, s.pos.z - oz) < sp * dt * 0.25) { s.stuck += dt; if (s.stuck > 0.8) { const side = s.i % 2 ? 1 : -1; s.pos.x += -a.z / sp * side * dt * 5; s.pos.z += a.x / sp * side * dt * 5; } if (s.stuck > 3) { s.stuck = 0; if (s.free) { s.goal = null; } else s.path = null; } } else s.stuck = Math.max(0, s.stuck - dt); } w.heightFn = hf; }
    if (map.sea !== undefined && map.wet(s.pos.x, s.pos.z)) { s.pos.x = ox; s.pos.z = oz; } let gy = s.at ? s.spot.y : map.height(s.pos.x, s.pos.z); if (ty !== null && Math.abs(ty - gy) < 0.7 && !inT) gy = Math.max(gy, ty); const dy = gy - s.pos.y; s.pos.y += clamp(dy, -7 * dt, 4.6 * dt); if (Math.abs(dy) < 0.12) s.pos.y = gy; s.crouch += (s.crouchTo - s.crouch) * damp(6, dt);
    let ty2 = s.yaw; if (s.target) { const t = s.target.isPlayer ? s.target.head : s.target.pos; ty2 = Math.atan2(-(t.x - s.pos.x), -(t.z - s.pos.z)); } else if (s.move > 0.4) ty2 = Math.atan2(-v.x, -v.z); else if (s.at) ty2 = s.team ? Math.PI : 0; s.yaw += angDiff(s.yaw, ty2) * damp(s.target ? 9 : 6, dt); s.sup = Math.max(0, s.sup - dt * 0.25);
  }

  _shoot(s, dt) {
    const g = this.g, T = s.target; s.kick *= Math.exp(-12 * dt); const want = T ? 1 : s.move > 1 ? 0 : 0.7; s.aimW += (want - s.aimW) * damp(5, dt); if (!T || T.dead) { s.target = null; s.pitch *= Math.exp(-4 * dt); return; } s.seen += dt; s.eye(a); if (T.isPlayer) { b.copy(T.head); b.y -= 0.18; } else T.chest(b); const dist = a.distanceTo(b); s.pitch += (Math.asin(clamp((b.y - a.y + 0.1) / dist, -1, 1)) - s.pitch) * damp(9, dt); s.cd -= dt; if (s.cd > 0 || s.crouch > 0.5 || s.seen < (T.isPlayer ? g.rule.see : 0.45)) return; if (s.move > 3.5 && dist > 25) return;
    if (s.burst <= 0) { s.burst = 2 + (Math.random() * 4 | 0); } s.shotT -= dt; if (s.shotT > 0) return; s.shotT = s.team ? 0.12 : 0.095; if (--s.burst <= 0) s.cd = rand(0.9, 2.6) + dist * 0.012; if (Math.abs(angDiff(s.yaw, Math.atan2(-(b.x - a.x), -(b.z - a.z)))) > 0.35) return;
    const pl = !!T.isPlayer, sg = pl ? lerp(0.055, 0.02, clamp(s.seen / 5, 0, 1)) * g.rule.aim * g.weather.shaky + (T.vel.length() > 3 ? 0.016 : 0) : 0.026; c.set(0.02, -0.02, -0.62).applyAxisAngle(UP, s.yaw).add(a); c.y += Math.sin(s.pitch) * 0.6; d.subVectors(b, c).normalize(); d.x += gauss() * sg; d.y += gauss() * sg * 0.7; d.z += gauss() * sg; d.normalize(); s.kick = 0.05;
    const from = c.clone(); g.shoot({ from, dir: d.clone(), dmg: pl ? 17 * g.rule.dmg : 32, range: 130, team: s.team, by: s, tracer: true }); if (g.net.host) g.net.shots.push([s.i2 ??= this.list.indexOf(s), ...[from.x, from.y, from.z].map((v) => Math.round(v * 50)), ...[d.x, d.y, d.z].map((v) => Math.round(v * 1000))]); this._bang(s, from, d.clone());
  }
  _bang(s, from, d) {
    const g = this.g, near = from.distanceTo(g.player.head); if (near < 90) g.fx.muzzle(from, d, 0.9, near < 30 ? 0.4 : 0.08); if (near < 26) g.fx.light(from.x, from.y, from.z, 0xffb060, 9, 0.05, 11); g.audio.play(near < 45 ? g.audio.gunBuffer(gunDef(s.team)) : 'distGun', { pos: from, gain: near < 45 ? 0.55 : 0.8, ref: near < 45 ? 9 : 16, rate: rand(0.93, 1.05), travel: true });
  }

  /** Squadmates in the plane and in freefall. */
  _puppet(s, dt) {
    if (s.pose !== 'fall') { this._pose(s, dt, 0); return; } const t = (s.fallT || 0) * 2.3 + s.i; e.set(-1.25 + Math.sin(t) * 0.08, s.yaw, Math.sin(t * 0.7) * 0.12, 'YXZ'); q.setFromEuler(e); s.mt.compose(s.pos, q, one); m.makeRotationFromEuler(e.set(0.9, 0, 0)); m.setPosition(0, 0.82, 0); s.mh.multiplyMatrices(s.mt, m); m.makeRotationFromEuler(e.set(1.3, 0, 0.5)); m.setPosition(0.05, 0.62, 0.27); s.mg.multiplyMatrices(s.mt, m); for (let k = 0; k < 2; k++) { const sd = k ? 1 : -1; b.set(sd * 0.21, 0.72, 0).applyMatrix4(s.mt); c.set(sd * 0.48, 0.74 + Math.sin(t * 1.7 + k) * 0.03, 0.02).applyMatrix4(s.mt); d.set(sd * 0.56, 1.02 + Math.sin(t * 2.1 + k * 2) * 0.05, 0.05).applyMatrix4(s.mt); limb(s.mu[k], b, c); limb(s.ml[k], c, d); }
  }

  _dead(s, dt) { s.deadT += dt; const gy = this.map ? this.map.height(s.pos.x, s.pos.z) : -999; s.vel.y -= 9.8 * dt; s.pos.addScaledVector(s.vel, dt); if (s.pos.y < gy) { s.pos.y = gy; s.vel.set(s.vel.x * 0.6, 0, s.vel.z * 0.6); s.spin.multiplyScalar(0.8); s.tilt.x += (1.5 - s.tilt.x) * damp(7, dt); } else { s.tilt.x += s.spin.x * dt; s.tilt.z += s.spin.z * dt; } const sink = Math.max(0, s.deadT - 5) * 0.28; e.set(clamp(s.tilt.x, -9, 9), s.yaw, s.tilt.z, 'YXZ'); q.setFromEuler(e); const bend = clamp(s.tilt.x / 1.5, 0, 1); s.mt.compose(a.set(s.pos.x, s.pos.y + 0.16 * bend - sink, s.pos.z), q, one); s.mh.copy(s.mt).multiply(m.makeTranslation(0, 0.82, 0)); s.mg.copy(HIDE); for (let k = 0; k < 2; k++) { const sd = k ? 1 : -1; b.set(sd * 0.21, 0.72, 0).applyMatrix4(s.mt); c.set(sd * 0.42, 0.58, -0.08).applyMatrix4(s.mt); d.set(sd * 0.5, 0.84, -0.1).applyMatrix4(s.mt); limb(s.mu[k], b, c); limb(s.ml[k], c, d); } }

  _pose(s, dt, d2) { // arms-only running: fists hit the ground in turn while the body swings between them
    s.phase += dt * (3.2 + s.move * 1.9); const run = clamp(s.move / 3, 0, 1) * (1 - s.aimW * 0.85), bob = Math.abs(Math.sin(s.phase)) * 0.12 * run, br = Math.sin(s.phase * 0.3 + s.i) * 0.006; e.set(-run * 0.3 - s.crouch * 0.25, s.yaw, Math.sin(s.phase) * 0.1 * run, 'YXZ'); q.setFromEuler(e); a.set(s.pos.x, s.pos.y + bob + br - s.crouch * 0.36, s.pos.z); s.mt.compose(a, q, one); e.set(s.pitch * 0.8 + run * 0.28 + s.crouch * 0.2, Math.sin(s.phase * 0.21 + s.i * 3) * 0.3 * (1 - s.aimW), 0, 'YXZ'); m.makeRotationFromEuler(e); m.setPosition(0, 0.82, 0); s.mh.multiplyMatrices(s.mt, m);
    const aim = s.aimW; if (aim > 0.35) { e.set(s.pitch - (1 - aim) * 0.5 + s.kick * 1.4, (1 - aim) * 0.7, 0, 'YXZ'); m.makeRotationFromEuler(e); m.setPosition(0.13 - aim * 0.05, 0.74 - (1 - aim) * 0.2, -0.24 + s.kick); s.mg.multiplyMatrices(s.mt, m); } else { e.set(1.3, 0, 0.5); m.makeRotationFromEuler(e); m.setPosition(0.05, 0.62, 0.27); s.mg.multiplyMatrices(s.mt, m); }
    for (let k = 0; k < 2; k++) { const sd = k ? 1 : -1; b.set(sd * 0.21, 0.72, 0).applyMatrix4(s.mt); if (aim > 0.35) d.set(k ? 0 : 0, k ? -0.03 : 0.0, k ? 0.03 : -0.27).applyMatrix4(s.mg); else { const ph = s.phase + (k ? Math.PI : 0), sw = Math.cos(ph), li = Math.max(0, -Math.sin(ph)); d.set(sd * 0.26, 0.06 + li * 0.22 + (1 - run) * 0.12, -0.1 - sw * 0.36 * run).applyMatrix4(s.mt); if (run > 0.5) d.y = Math.max(s.pos.y + 0.05, d.y - bob); } const l = b.distanceTo(d), sg = Math.max(0.3, l * 0.503); c.addVectors(b, d).multiplyScalar(0.5); n.set(sd * 0.7, -0.75, 0.35).applyQuaternion(q); c.addScaledVector(n, Math.sqrt(Math.max(0, sg * sg - l * l / 4))); limb(s.mu[k], b, c); limb(s.ml[k], c, d); } void d2;
  }
}
import { GUNS } from './guns.js';
const lh = {}; export const teamHead = (t) => (lh[t] ||= headGeo(LOOKS[t], t));
const gunDef = (t) => GUNS[LOOKS[t].gun];
export { EYE, CHEST, Soldier };
