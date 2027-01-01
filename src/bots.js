import * as THREE from 'three';
import { MODELS, sculpted } from './models.js';
import { V, angDiff, clamp, damp, pick, rand } from './util.js';
import { poseDead } from './zombies.js';

/*
  Enemy machines. They sit in the army's list next to the soldiers, so everything that finds, shoots or blows up
  a soldier works on them too. The numbers here say how each one moves, fights and breaks.
  hits: [x, y, z, radius, damage multiplier or 'head'], in metres from the feet, facing -Z.
*/
export const KINDS = [
  null,
  { id: 'iron', name: 'Iron trooper', hp: 100, size: 1, eye: 1.43, chest: 1.1, speed: 0.72, turn: 4, blast: 0.75, burst: [5, 6], gap: 0.1, rest: [1.2, 2.6], dmg: 12, wide: 1.35, gun: 'mauler', muzzle: [0.27, 0.98, -0.52], pay: 2, walks: true, hits: [[0, 1.43, -0.02, 0.135, 'head'], [0, 1.115, 0.215, 0.1, 5], [0, 1.16, 0, 0.23, 0.38], [0, 0.94, 0, 0.18, 0.38], [0.15, 0.56, 0.08, 0.1, 0.3], [-0.15, 0.56, 0.08, 0.1, 0.3]] },
  { id: 'bulwark', name: 'Bulwark', hp: 260, size: 1.3, eye: 1.86, chest: 1.4, speed: 0.42, turn: 1.3, blast: 0.55, burst: [12, 10], gap: 0.075, rest: [1.6, 2.4], dmg: 9, wide: 1.9, gun: 'buzzsaw', muzzle: [0.35, 1.27, -0.7], pay: 6, walks: true, shield: true, hits: [[0, 1.86, -0.02, 0.17, 'head'], [0, 1.45, 0.28, 0.14, 5], [0, 1.5, 0, 0.3, 0.38], [0, 1.22, 0, 0.24, 0.38], [0.2, 0.73, 0.1, 0.13, 0.3], [-0.2, 0.73, 0.1, 0.13, 0.3]] },
  { id: 'tick', name: 'Tick', hp: 45, size: 1, eye: 0.3, chest: 0.2, speed: 1.3, turn: 9, blast: 1.5, pay: 1, hits: [[0, 0.24, 0.05, 0.12, 3], [0, 0.19, 0, 0.2, 1]] },
  { id: 'gnat', name: 'Gnat', hp: 50, size: 1, eye: 0, chest: 0, speed: 1, turn: 4, blast: 1.4, burst: [3, 3], gap: 0.11, rest: [1.3, 2.4], dmg: 9, wide: 1.5, gun: 'buzz', muzzle: [0, -0.09, -0.36], pay: 2, flies: true, hits: [[0, -0.01, -0.17, 0.07, 4], [0, 0, 0, 0.2, 1], [0.3, 0.02, 0.28, 0.14, 0.7], [-0.3, 0.02, 0.28, 0.14, 0.7], [0.3, 0.02, -0.28, 0.14, 0.7], [-0.3, 0.02, -0.28, 0.14, 0.7]] },
];
export const IRON = 1, BULWARK = 2, TICK = 3, GNAT = 4;
const a = V(), b = V(), c = V(), n = V(), UP = V(0, 1, 0), m = new THREE.Matrix4(), root = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1), s3 = V(), col = new THREE.Color();
const HIP = 0.8, L1 = 0.42, L2 = 0.51, STRIDE = 0.3, NEAR = 8;

export function setKind(s, k) { s.kind = k; s.K = KINDS[k] || null; s.hp = s.K ? s.K.hp : 100; s.crouch = s.crouchTo = 0; s.fuse = 0; s.ly = s.yaw; s.pull = 0; if (k === TICK || k === GNAT) s.role = 'free'; else if (s.role === 'free') s.role = 'assault'; }

/** Where a shot meets a machine, or null. Gives the distance and how much of the damage counts. */
export function botHit(s, from, dir, far, sph) {
  const K = s.K, sy = Math.sin(s.yaw), cy = Math.cos(s.yaw); let best = null; for (const [x, y, z, r, k] of K.hits) { const t = sph(s.pos.x + x * cy + z * sy, s.pos.y + y, s.pos.z - x * sy + z * cy, r); if (t >= 0 && t < far && (!best || t < best.t)) best = { t, k }; }
  if (K.shield && best) { // a flat plate held out in front, with a slit to look through
    const dz = -(dir.x * -sy + dir.z * -cy), px = from.x - s.pos.x, pz = from.z - s.pos.z, lz = px * sy + pz * cy; if (dz > 1e-4) { const t = (-0.78 - lz) / dz; if (t >= 0 && t < best.t) { const hx = px + dir.x * t, hz = pz + dir.z * t, lx = hx * cy - hz * sy, ly = from.y + dir.y * t - s.pos.y - 1.02; if (Math.abs(lx) < 0.55 && Math.abs(ly) < 0.81 && !(Math.abs(ly - 0.44) < 0.07 && Math.abs(lx) < 0.22)) best = { t, k: 0 }; } }
  } return best;
}

const mat = () => sculpted('bots', { color: 0xb4b6b8, metalness: 0.9, roughness: 0.85, envMapIntensity: 1.1 }, 1, 'bot');
const PARTS = { body: 1, head: 1, arm: 2, thigh: 2, shin: 2, shield: 1, tick: 1, leg1: 4, leg2: 4, gnat: 1, rotor: 4 };
/** Every machine on the map in a few instanced calls, in a fine and a cheap version. */
export class BotMesh {
  constructor(parent, max) { this.eye = V(); const mm = mat(), G = MODELS.bots.geo; this.sets = [0, 1].map((far) => { const o = {}; for (const [k, per] of Object.entries(PARTS)) { const g = G[k + (far ? '2' : '')].clone(); g.userData = {}; const x = new THREE.InstancedMesh(g, mm, (far ? max : NEAR) * per); x.setColorAt(0, col.setRGB(1, 1, 1)); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; x.count = 0; parent.add(x); o[k] = x; } return { o, n: 0 }; }); }
  begin(eye) { if (eye) this.eye.copy(eye); for (const s of this.sets) { s.n = 0; for (const x of Object.values(s.o)) x.count = 0; } }
  pick(p) { const d = p.distanceToSquared(this.eye), s = this.sets[d < 400 && this.sets[0].n < NEAR ? 0 : 1]; s.n++; return s.o; }
  end() { for (const s of this.sets) for (const x of Object.values(s.o)) { x.visible = x.count > 0; if (x.count) { x.instanceMatrix.needsUpdate = true; x.instanceColor.needsUpdate = true; } } }
}
const put = (x, mx, l) => { const i = x.count; if (i >= x.instanceMatrix.count) return; x.setMatrixAt(i, mx); x.setColorAt(i, col.setRGB(l, l, l)); x.count++; };
const at = (x, y, z, rx = 0, ry = 0, rz = 0) => m.compose(b.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one);

/** Works out where every joint is this frame and hands it to the mesh. */
export function drawBot(s, dt, mesh, g) {
  const K = s.K, o = mesh.pick(s.pos), dead = s.dead, lit = dead ? 0.3 : 1; if (K.id === 'tick') drawTick(s, dt, o, lit); else if (K.id === 'gnat') drawGnat(s, dt, o, lit); else drawWalker(s, dt, o, lit, g);
}
/** One of the dead, grown onto the legs of a machine. */
function rider(s, dt, hips, sz) { n3.multiplyMatrices(hips, at(0, -0.3, 0, -0.1 - (s.dead ? 0.3 : 0), 0, 0)); poseDead(s, dt, n3, sz); if (s.K.shield) for (const k of [0, 1]) { s.mu[k].makeTranslation(0, -9999, 0); s.ml[k].makeTranslation(0, -9999, 0); } }
const n3 = new THREE.Matrix4();
function drawWalker(s, dt, o, lit, g) {
  const K = s.K, sz = K.size, mv = s.dead ? 0 : s.move, fall = s.dead ? clamp(s.deadT * 1.7, 0, 1) ** 2 : 0; let dir = mv > 0.3 ? Math.atan2(-s.vel.x, -s.vel.z) : s.yaw, back = 1; if (Math.abs(angDiff(s.yaw, dir)) > 1.7) { dir += Math.PI; back = -1; } s.ly += angDiff(s.ly, dir) * damp(5, dt); s.pace = (s.pace || 0) + (Math.min(1, mv / 1.2) - (s.pace || 0)) * damp(6, dt);
  const w = Math.PI * mv / (2 * STRIDE * sz), was = s.phase; s.phase += dt * w; if (!s.dead && mv > 0.3 && Math.floor(was / Math.PI) !== Math.floor(s.phase / Math.PI) && s.pos.distanceTo(g.player.head) < 30) g.audio.play('clank', { pos: s.pos, gain: 0.35 * sz, rate: rand(0.9, 1.1) / sz });
  const bob = Math.abs(Math.sin(s.phase)) * 0.035 * s.pace, sink = fall * 0.5, tip = fall * 1.45 * (s.lean || 1); e.set(-tip, s.ly, 0, 'YXZ'); root.compose(a.set(s.pos.x, s.pos.y + fall * 0.12 * sz - Math.max(0, s.deadT - 5) * 0.3 * (s.dead ? 1 : 0), s.pos.z), q.setFromEuler(e), s3.set(sz, sz, sz)); const hy = HIP - bob - sink * 0.5;
  for (let k = 0; k < 2; k++) { const sd = k ? 1 : -1, p = ((s.phase / Math.PI + k) % 2 + 2) % 2, A = STRIDE * s.pace * back; let fz, fy = 0; if (p < 1) fz = -A + 2 * A * p; else { const u = p - 1; fz = A - 2 * A * (0.5 - 0.5 * Math.cos(u * Math.PI)); fy = Math.sin(u * Math.PI) * 0.15 * s.pace; } fz += 0.02; if (s.dead) { fz = -0.1 + k * 0.25; fy = 0.05; } const h = hy - fy, D = clamp(Math.hypot(h, fz), 0.25, L1 + L2 - 0.005), base = Math.atan2(fz, h), A1 = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), th = base + A1, kz = Math.sin(th) * L1, ky = Math.cos(th) * L1, sh = Math.atan2(fz - kz, h - ky); put(o.thigh, n1.multiplyMatrices(root, at(sd * 0.155, hy, 0, -th)), lit); put(o.shin, n1.multiplyMatrices(root, at(sd * 0.155, hy - ky, kz, -sh)), lit); }
  const tw = s.dead ? 0.3 : angDiff(s.ly, s.yaw), rec = s.kick || 0; n2.multiplyMatrices(root, at(0, hy, 0, -0.04 * s.pace - s.flinch * 0.1, tw, Math.sin(s.phase) * 0.035 * s.pace)); if (s.z) rider(s, dt, n2, sz); else put(o.body, n2, lit); s.flinch *= Math.exp(-7 * dt); const pt = s.dead ? -0.5 : s.pitch;
  if (!s.z) put(o.head, n1.multiplyMatrices(n2, at(0, 0.535, -0.01, pt * 0.7 - fall * 0.5, s.dead ? 0.6 : Math.sin(s.phase * 0.13 + s.i * 3 + g.time * 0.5) * 0.35 * (1 - s.aimW), 0)), lit); if (!s.z || K.shield) for (let k = 0; k < 2; k++) put(o.arm, n1.multiplyMatrices(n2, at(k ? 0.27 : -0.27, 0.395, 0.01 + (k === s.side ? rec * 1.3 : 0), pt * s.aimW - (1 - s.aimW) * 0.55 - fall * 0.8, 0)), lit); if (K.shield) put(o.shield, n1.multiplyMatrices(n2, s.dead ? at(0.3, -0.35, -0.62, 1.2, 0.3) : at(0, -0.015, -0.6)), lit);
}
const n1 = new THREE.Matrix4(), n2 = new THREE.Matrix4();
function drawTick(s, dt, o, lit) {
  const mv = s.dead ? 0 : s.move; s.phase += dt * (mv * 5.5 + 0.4); const y = s.dead ? 0.06 : 0.17 + Math.sin(s.phase * 2) * 0.012 + (s.fuse ? 0.03 : 0), jit = s.fuse ? rand(-0.02, 0.02) : 0; e.set(s.slope || 0, s.yaw + jit * 3, s.dead ? 2.6 * clamp(s.deadT * 3, 0, 1) : jit, 'YXZ'); root.compose(a.set(s.pos.x, s.pos.y + y, s.pos.z), q.setFromEuler(e), one); put(o.tick, root, lit);
  for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1, ph = s.phase * 2 + (k === 0 || k === 3 ? 0 : Math.PI), sw = Math.cos(ph) * 0.4 * Math.min(1, mv / 2), up = Math.max(0, Math.sin(ph)) * 0.35 * Math.min(1, mv / 2), ya = sx * (-sz * 0.5) + sx * sw * -1, z = sz * 0.09 + 0.005; /* hip: swing about the upright axis, then out and up */ n1.multiplyMatrices(root, at(sx * 0.135, -0.005, z, 0, ya, sx * (2.05 + up))); put(o.leg1, n1, lit); n1.multiply(at(0, -0.22, 0, 0, 0, sx * (-1.95 - up * 0.4))); put(o.leg2, n1, lit); }
}
function drawGnat(s, dt, o, lit) {
  s.phase += dt; e.set(s.dead ? s.tilt.x : clamp(-s.fz * 0.05, -0.4, 0.4) + s.pitch * 0.5, s.yaw, s.dead ? s.tilt.z : clamp(-s.fx * 0.05, -0.4, 0.4), 'YXZ'); root.compose(a.set(s.pos.x, s.pos.y + (s.dead ? 0.1 : Math.sin(s.phase * 2.3 + s.i) * 0.05), s.pos.z), q.setFromEuler(e), one); put(o.gnat, root, lit); s.spinA = (s.spinA || 0) + dt * (s.dead ? 5 : 47); for (let k = 0; k < 4; k++) put(o.rotor, n1.multiplyMatrices(root, at(k & 1 ? 0.3 : -0.3, 0.032, k & 2 ? 0.285 : -0.285, 0, (k % 3 ? 1 : -1) * s.spinA + k)), lit);
}

// ---------- brains for the two that do not fight like soldiers ----------
const foes = (s, army) => { const l = army.list.filter((o) => o.team !== s.team && !o.dead && !(o.K?.flies)).map((o) => ({ o, p: o.pos, w: 1 })); for (const p of army.g.targets(s.team)) if (!p.armoured) l.push({ o: p, p: p.head, w: 0.55 }); return l; };
/** Runs at whoever is closest and blows up next to them. */
export function thinkTick(s, army) {
  let T = null, bd = 1e9; for (const f of foes(s, army)) { const d = Math.hypot(f.p.x - s.pos.x, f.p.z - s.pos.z) * f.w; if (d < bd) { bd = d; T = f; } } s.prey = T?.p || null; s.target = null; if (!T) return; const d = Math.hypot(T.p.x - s.pos.x, T.p.z - s.pos.z); s.eye(a); b.copy(T.p); if (!T.o.isPlayer) b.y += 0.6;
  if (d < 16 && army.map.world.clear(a, b, 0.3)) { s.path = null; s.free = true; s.goal = { x: T.p.x, z: T.p.z }; } else if (!s.path || Math.random() < 0.12) { s.free = false; s.goal = null; army._go(s, T.p.x, T.p.z); if (!s.path || s.path.length < 2) { s.free = true; s.path = null; s.goal = { x: T.p.x, z: T.p.z }; } }
}
export function tickFuse(s, dt, army) {
  const g = army.g, T = s.prey; s.beep = (s.beep || 0) - dt; if (!T) return; const d = Math.hypot(T.x - s.pos.x, T.z - s.pos.z), near = d < 2 && Math.abs(T.y - s.pos.y) < 2.2; if (s.beep <= 0 && d < 30) { s.beep = s.fuse ? 0.09 : clamp(d * 0.045, 0.16, 1.1); g.audio.play('beep', { pos: s.pos, gain: 0.5, rate: s.fuse ? 1.5 : 1 }); g.fx.light(s.pos.x, s.pos.y + 0.35, s.pos.z, 0xff3010, 7, 0.07, 5); } if (near && !s.fuse) s.fuse = 0.6; if (s.fuse) { s.fuse -= dt; s.vel.multiplyScalar(Math.exp(-4 * dt)); if (s.fuse <= 0) { s.fuse = 0; s.blew = true; army.hurt(s, 999, { by: 'self', dir: UP }); } }
}
/** Circles a target in the air and turns to shoot. */
export function thinkGnat(s, army) { army._look(s); if (!s.target && (!s.mark || Math.random() < 0.06)) { const f = foes(s, army); s.mark = f.length ? pick(f).p : null; } if (Math.random() < 0.18) { s.orb = rand(6.28); s.alt = rand(4, 8); s.far = rand(9, 17); } }
export function flyGnat(s, dt, army) {
  const M = army.map, g = army.g, T = s.target ? (s.target.isPlayer ? s.target.head : s.target.pos) : s.mark; s.orb = (s.orb ?? rand(6.28)) + dt * 0.25 * (s.i % 2 ? 1 : -1); const gy = Math.max(M.height(s.pos.x, s.pos.z), M.sea ?? -99); if (T) a.set(T.x + Math.cos(s.orb) * (s.far || 12), Math.max(M.height(T.x, T.z), M.sea ?? -99) + (s.alt || 6), T.z + Math.sin(s.orb) * (s.far || 12)); else a.copy(s.pos).setY(gy + 6); a.sub(s.pos); const l = a.length(); a.multiplyScalar(Math.min(7.5, l * 0.9) / (l || 1)); if (s.pos.y < gy + 2.5) a.y = Math.max(a.y, 3.5);
  b.copy(s.vel).setLength(2.2); if (s.vel.lengthSq() > 0.5) { c.addVectors(s.pos, b); if (!M.world.clear(s.pos, c, 0.1)) { a.y = 5; a.x *= 0.1; a.z *= 0.1; } } for (const o of army.list) if (o !== s && o.K?.flies && !o.dead) { const dd = o.pos.distanceToSquared(s.pos); if (dd < 6) a.addScaledVector(n.subVectors(s.pos, o.pos), 1.2 / (dd + 0.2)); } if (g.gust) a.addScaledVector(g.gust, 0.25);
  s.vel.lerp(a, damp(1.9, dt)); s.pos.addScaledVector(s.vel, dt); s.move = s.vel.length(); const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw); s.fx = s.vel.x * cy - s.vel.z * sy; s.fz = -(s.vel.x * sy + s.vel.z * cy); const y = T ? Math.atan2(-(T.x - s.pos.x), -(T.z - s.pos.z)) : s.move > 1 ? Math.atan2(-s.vel.x, -s.vel.z) : s.yaw; s.yaw += angDiff(s.yaw, y) * damp(s.K.turn, dt);
}
/** Falls out of the sky, or topples, smoking. Returns the height it rests at. */
export function wreck(s, dt, g, map) {
  s.deadT += dt; const gy = map ? map.height(s.pos.x, s.pos.z) : -999; if (s.K.flies) { s.vel.y -= 9.8 * dt; s.pos.addScaledVector(s.vel, dt); s.tilt.x += s.spin.x * dt; s.tilt.z += s.spin.z * dt; if (s.pos.y < gy + 0.05) { s.pos.y = gy + 0.05; if (!s.landed) { s.landed = true; g.fx.explosion(a.copy(s.pos), 0.35, gy); g.audio.play('boom', { pos: s.pos, gain: 0.35, rate: 1.7 }); } s.vel.set(0, 0, 0); s.spin.set(0, 0, 0); } } else { s.vel.y -= 9.8 * dt; s.pos.addScaledVector(s.vel, dt); if (s.pos.y < gy) { s.pos.y = gy; s.vel.multiplyScalar(0.5); } if (s.deadT > 0.6 && !s.landed && s.K.walks) { s.landed = true; g.audio.play('metalHit', { pos: s.pos, gain: 0.9, rate: 0.5 }); } }
  if ((s.smoke = (s.smoke || 0) - dt) < 0 && s.deadT < 5 && s.pos.distanceToSquared(g.player.head) < 3600) { s.smoke = 0.13; const y = s.pos.y + (s.K.flies ? 0.1 : s.K.walks ? 0.4 : 0.15); g.fx.smoke(a.set(s.pos.x, y, s.pos.z), { col: [0.07, 0.07, 0.075], s0: 0.18, s1: 1.2, a: 0.45, life: 1.6, vy: 1.1 }); if (Math.random() < 0.35) g.fx.impact(a, UP, 'metal'); }
}
/** Sparks instead of blood, and what happens when one is finished off. */
export const spark = (g, p, d) => { g.fx.impact(p, n.copy(d).negate(), 'metal'); };
export function breakBot(s, g, o, host) {
  s.landed = false; s.lean = o.dir && (o.dir.x * -Math.sin(s.yaw) + o.dir.z * -Math.cos(s.yaw)) > 0 ? 1 : -1; if (s.kind === TICK) { s.deadT = 9; if (!host) return; const own = s.blew; s.blew = false; g.explode({ pos: V(s.pos.x, s.pos.y + 0.2, s.pos.z), inner: own ? 0.9 : 1.2, outer: own ? 5 : 4.5, dmg: own ? 75 : 90, size: 0.75, crater: 0.9, team: own ? s.team : 1 - s.team, by: own ? 'tick' : o.by, pid: o.pid, weapon: 'tick' }); return; }
  g.audio.play('metalHit', { pos: s.pos, gain: 1, rate: 0.6 }); g.audio.play('powerdown', { pos: s.pos, gain: 0.7, rate: 1.1 / s.K.size }); a.set(s.pos.x, s.pos.y + s.K.chest, s.pos.z); for (let i = 0; i < 4; i++) g.fx.impact(a, n.set(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize(), 'metal'); g.fx.light(a.x, a.y, a.z, 0xffa050, 14, 0.12, 9);
}

/** How a fresh enemy is chosen. heat goes from 0 at the start of a battle to 1 later on. */
export function rollKind(list, team, heat, lots = 1) { const c = [0, 0, 0, 0, 0]; for (const s of list) if (s.team === team && !s.dead) c[s.kind || 0]++; const cap = [99, Math.round((2 + 3 * heat) * lots), heat > 0.3 ? Math.ceil(lots) : 0, Math.round((2 + 2 * heat) * lots), Math.round((1 + 2 * heat) * lots)], want = [0.42, 0.26, 0.08, 0.14, 0.12]; const r = [0, 1, 2, 3, 4].map((k) => (c[k] < cap[k] ? want[k] : 0)); let t = Math.random() * r.reduce((x, y) => x + y, 0); for (let k = 0; k < 5; k++) { t -= r[k]; if (t <= 0) return k; } return 0; }
