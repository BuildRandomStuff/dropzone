import * as THREE from 'three';
import { V, angDiff, clamp, damp, gauss, lerp, pick, rand } from './util.js';

/*
  How a soldier fights, for both sides. Nobody here knows more than a person would: they see what is in front of them,
  hear shots, remember where you were, get scared when bullets pass close, run dry and have to reload, and cover each other.
*/
const a = V(), b = V(), c = V(), d = V(), n = V(), UP = V(0, 1, 0), MAG = 30;
const flat = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

/** Everyone is a bit different: how good a shot, how brave, how fast to react. */
export function persona(s) { s.skill = rand(0.75, 1.3); s.nerve = rand(0.25, 1); s.mag = MAG - (Math.random() * 12 | 0); s.rel = 0; s.duckT = 0; s.press = 0; s.last = null; s.watch = null; s.expo = 0; s.ex = s.ey = 0; s.climb = 0; s.toss = 0; s.roll = 0; s.rollTo = 0; s.firedT = -9; s.fled = false; s.run = 0; }
const now = (A) => A.g.time;
const know = (s, A, p, err = 0) => { s.last = { x: p.x + rand(-err, err), y: p.y, z: p.z + rand(-err, err), t: now(A), err }; };
const duck = (s, t) => { s.duckT = Math.max(s.duckT, t); s.burst = 0; };

/** A shot was fired along this line. Anyone it passes close to flinches, and learns roughly where it came from. */
export function crack(A, from, dir, far, team) {
  for (const s of A.list) { if (s.team === team || s.dead || s.K || s.role === 'raider') continue; const x = s.pos.x - from.x, y = s.pos.y + 0.7 - from.y, z = s.pos.z - from.z, t = x * dir.x + y * dir.y + z * dir.z; if (t < 3 || t > far + 2.5) continue; const q = x * x + y * y + z * z - t * t; if (q > 2.6) continue; s.press = Math.min(1, s.press + 0.3 / (0.6 + s.nerve)); if (!s.target && (!s.last || now(A) - s.last.t > 1)) know(s, A, from, t * 0.08); if (s.press > 0.35 + s.nerve * 0.45 && s.duckT <= 0) duck(s, rand(0.5, 1.5) * (1.4 - s.nerve * 0.7)); }
}
/** A gun going off nearby makes them turn and look. */
export function heard(A, p, team) { const t = now(A); if (t - (A.heardT || -9) < 0.35) return; A.heardT = t; for (const s of A.list) { if (s.team === team || s.dead || s.K || s.target) continue; const l = s.pos.distanceTo(p); if (l < 48 * A.g.weather.sight && Math.random() < 0.75 && (!s.last || t - s.last.t > 1.5)) know(s, A, p, 1 + l * 0.12); } }
/** Being hit: stagger, get down, look for who did it, and if it is bad, pull back. */
export function winged(s, A, o) { s.press = Math.min(1, s.press + 0.5); s.flinch = Math.min(1, s.flinch + 0.8); s.side = Math.random() < 0.5 ? -1 : 1; duck(s, rand(0.9, 2)); s.rel = 0; if (!s.target && o.dir && o.by === 'player') know(s, A, c.copy(s.pos).addScaledVector(o.dir, -25), 4); if (s.hp < 50 && !s.fled && s.role !== 'guard' && s.role !== 'raider') { s.fled = true; if (o.dir) dash(s, A, o.dir, 9); } }

/** Runs to the nearest thing to hide behind, away from danger. */
function dash(s, A, away, far) {
  const l = Math.hypot(away.x, away.z) || 1, ax = away.x / l, az = away.z / l; let best = null, bs = 1e9; for (const k of A.map.cover) { const x = k.x - s.pos.x, z = k.z - s.pos.z, dd = Math.hypot(x, z); if (dd < 1.5 || dd > far + 5) continue; const sc = dd - (x * ax + z * az) * 1.1; if (sc < bs) { bs = sc; best = { x: k.x + ax * (k.r + 0.7), z: k.z + az * (k.r + 0.7) }; } } if (!best) { const t = rand(-0.5, 0.5), cs = Math.cos(t), sn = Math.sin(t); best = { x: s.pos.x + (ax * cs - az * sn) * far * 0.7, z: s.pos.z + (ax * sn + az * cs) * far * 0.7 }; }
  if (s.at && s.spot?.busy === s) s.spot.busy = null; if (s.at) { s.at = false; s.spot = null; } s.goal = best; s.free = true; s.path = null; s.run = 2.4; s.duckT = 0;
}

/** The slower part of thinking, a few times a second. Returns true when this took over from the battle plan. */
export function mind(s, A) {
  const g = A.g, t = now(A), T = s.target; if (T) know(s, A, T.isPlayer ? T.head : T.pos); if (s.run > 0) return true;
  // a live grenade beats everything
  for (const p of g.projectiles) if (p.type === 'grenade' && p.t > 0.5 + 0.5 * (1 - s.nerve) && s.pos.distanceToSquared(p.pos) < 27 && p.by !== s) { dash(s, A, a.subVectors(s.pos, p.pos).setY(0), 7); if (A.g.player.head.distanceTo(s.pos) < 30) g.audio.play('radio', { pos: s.pos, gain: 0.45, rate: 1.3 }); return true; }
  if (throwAt(s, A)) return true; if (s.role === 'guard' || s.role === 'raider') return false;
  // gone quiet: the brave ones go and look where you were
  if (!T && s.last && s.stage === 1 && !s.goal && s.nerve > 0.5 && t - s.last.t > 2.5 && t - s.last.t < 9 && flat(s.last, s.pos) < 26 && flat(s.last, s.pos) > 4 && !s.hunted) { s.hunted = true; s.goal = { x: s.last.x + rand(-1.5, 1.5), z: s.last.z + rand(-1.5, 1.5) }; s.free = true; s.path = null; return true; } if (T) s.hunted = false;
  // over open ground, only move while somebody else is shooting
  if (s.stage === 1 && !s.goal && s.wait <= 0 && (T || s.press > 0.2)) { let cover = 0, moving = 0; for (const o of A.list) if (o !== s && o.team === s.team && !o.dead && flat(o.pos, s.pos) < 28) { if (t - o.firedT < 1.6) cover++; if (o.free && o.goal && o.move > 1) moving++; } s.held = (s.held || 0) + 1; if ((!cover || moving > 2) && s.held < 9) { s.wait = 0.4; return true; } s.held = 0; if (T?.isPlayer && s.nerve > 0.45) s.lane = clamp(T.head.x + (s.i % 2 ? 1 : -1) * rand(14, 30), -95, 95); }
  return false;
}
/** Grenades are for people who stay put behind cover. */
function throwAt(s, A) {
  const g = A.g, t = now(A); if (s.toss > 0 || t < (A.nadeT?.[s.team] || 0) || t - (A.born || 0) < 20 || s.nerve < 0.4 || s.move > 2 || !s.last || t - s.last.t > 6) return false; const L = s.last, l = flat(L, s.pos); if (l < 11 || l > 31) return false; let still = true; if (s.target?.isPlayer || !s.target) { const P = g.targets(s.team).find((p) => flat(p.head, L) < 5); if (P) still = (P.campT || 0) > 4; else if (Math.random() < 0.7) still = false; } else still = Math.random() < 0.12; if (!still) return false; for (const o of A.list) if (o.team === s.team && !o.dead && flat(o.pos, L) < 9) return false;
  (A.nadeT ||= [0, 0])[s.team] = t + rand(9, 16) * (g.settings.difficulty === 'hard' ? 0.6 : g.settings.difficulty === 'easy' ? 1.8 : 1); s.toss = 0.9; s.tossAt = { x: L.x + gauss() * l * 0.05, y: L.y - 0.8, z: L.z + gauss() * l * 0.05 }; s.duckT = 0; return true;
}
function letGo(s, A) {
  const g = A.g, L = s.tossAt; a.set(s.pos.x, s.pos.y + 1.15, s.pos.z); const x = L.x - a.x, z = L.z - a.z, l = Math.hypot(x, z), h = L.y - a.y, th = 0.8, k = l - 1.2, v2 = 9.8 * k * k / (2 * Math.cos(th) ** 2 * Math.max(0.5, k * Math.tan(th) - h)), v = Math.min(21, Math.sqrt(v2)); d.set(x / l * Math.cos(th) * v, Math.sin(th) * v, z / l * Math.cos(th) * v); g.addProj({ type: 'grenade', team: s.team, by: 'nade', pos: a.clone(), vel: d.clone(), t: 0, fuse: clamp(k / (v * Math.cos(th)) + 1.5, 2.4, 4) }); g.audio.play('whoosh', { pos: s.pos, gain: 0.4, rate: 1.4 });
}
/** Keeps count of how long each player has stayed in one place, and shouts when a grenade lands by them. */
export function camping(A, dt) {
  const g = A.g; for (const P of g.targets()) { P.campP ||= P.head.clone(); if (flat(P.campP, P.head) > 2.5) { P.campP.copy(P.head); P.campT = 0; } else P.campT = (P.campT || 0) + dt; } const H = g.player.head; for (const p of g.projectiles) if (p.type === 'grenade' && p.team !== g.team && !p.told && p.t > 0.3 && p.pos.distanceToSquared(H) < 49) { p.told = true; g.say('GRENADE', 1.3, true, 'Get away from it'); g.audio.play('magOut', { pos: p.pos, gain: 1, rate: 0.7 }); g.input.buzz(0, 0.5, 120); g.input.buzz(1, 0.5, 120); }
}

/** Every frame: aim, breathe, duck, reload and shoot. */
export function fight(s, dt, A, bang) {
  const g = A.g, t = now(A), near = s.pos.distanceToSquared(g.player.head) < 900; s.kick *= Math.exp(-12 * dt); s.flinch *= Math.exp(-5 * dt); s.press = Math.max(0, s.press - dt * 0.22); s.duckT -= dt; s.run -= dt; s.roll += (s.rollTo - s.roll) * damp(6, dt); s.climb *= Math.exp(-5 * dt);
  if (s.sal > 0 && !(s.salIn > 0)) { s.crouchTo = 0; s.burst = 0; s.aimW += (0 - s.aimW) * damp(9, dt); if (s.press > 0.45 || (s.target && !(s.truce > t))) s.sal = 0; return; } if (s.truce > t) { s.target = null; s.burst = 0; s.cd = Math.max(s.cd, 0.6); if (s.press > 0.5) s.truce = 0; }
  if (s.toss > 0) { const was = s.toss; s.toss -= dt; s.crouchTo = 0; if (was > 0.35 && s.toss <= 0.35) letGo(s, A); s.aimW += (0 - s.aimW) * damp(8, dt); return; }
  let T = s.target; if (T?.dead) T = s.target = null; const mem = !T && s.last ? t - s.last.t : 99, blind = mem < 1.8 + s.nerve * 3.4, busy = s.rel > 0 || s.duckT > 0; s.watch = T ? null : mem < 7 ? s.last : null;
  if (s.rel > 0) { const was = s.rel; s.rel -= dt; if (near && was > 1.7 && s.rel <= 1.7) g.audio.play('magOut', { pos: s.pos, gain: 0.5 }); if (near && was > 0.8 && s.rel <= 0.8) g.audio.play('magIn', { pos: s.pos, gain: 0.5 }); if (s.rel <= 0) { s.mag = MAG; if (near) g.audio.play('rackFwd', { pos: s.pos, gain: 0.4 }); } } else if (s.mag <= 0 || (s.mag < 17 && !T && !blind && s.move < 1)) { s.rel = rand(2.1, 2.9); s.burst = 0; }
  // up to look and shoot, down again: never in the same rhythm, and not always in the same place
  if (s.run <= 0 && !s.path && !(s.free && s.goal)) { if (busy) s.crouchTo = 1; else if (T || blind) { s.expo -= dt; if (s.expo <= 0) { if (s.crouchTo) { s.crouchTo = 0; s.expo = rand(1.1, 3.4) * (0.6 + s.nerve * 0.6); s.rollTo = Math.random() < 0.55 ? pick([-1, 1]) * rand(0.1, 0.3) : 0; } else { s.crouchTo = s.move < 1 && Math.random() < 0.75 ? 1 : 0; s.expo = rand(0.5, 1.6) * (1.3 - s.nerve * 0.5); } } } else s.rollTo = 0; } else { s.rollTo = 0; if (s.run > 0) s.crouchTo = 0; }
  const want = busy && s.rel > 0 ? 0.62 : T || blind ? 1 : s.watch ? 0.85 : s.move > 1 ? 0 : 0.7; s.aimW += ((s.run > 0 ? 0 : want) - s.aimW) * damp(s.run > 0 ? 9 : 5, dt); if ((!T && !blind) || s.run > 0) { if (!s.watch) s.pitch *= Math.exp(-4 * dt); s.seen = T ? s.seen + dt : 0; s.burst = 0; return; }
  s.seen += dt; s.eye(a); if (T) { if (T.isPlayer) { b.copy(T.head); b.y -= 0.18; } else T.chest(b); } else b.set(s.last.x, s.last.y - 0.15, s.last.z); const dist = a.distanceTo(b), pl = !!T?.isPlayer, yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
  // the first look is rough, then the sights settle; being shot at shakes them, and every round kicks the barrel up
  const calm = clamp(s.seen * s.skill / (pl ? 1.5 : 0.9), 0, 1), wob = lerp(0.062, 0.009, calm) * (1 + s.press * 1.5) * (1 + s.move * 0.14); s.sw = (s.sw || rand(9)) + dt; s.ex = Math.sin(s.sw * 1.7 + s.i) * 0.6 + Math.sin(s.sw * 2.9 + s.i * 2) * 0.4; s.ey = Math.sin(s.sw * 2.2 + s.i * 3) * 0.5 + Math.sin(s.sw * 3.7) * 0.3; s.pitch += (Math.asin(clamp((b.y - a.y + 0.1) / dist, -1, 1)) + s.ey * wob + s.climb - s.pitch) * damp(10, dt); s.cd -= dt;
  if (busy || s.cd > 0 || s.crouch > 0.5 || s.seen < (pl ? g.rule.see : 0.4) / s.skill + dist * 0.004) return; if (s.move > 3.5 && dist > 18) return; if (blind && Math.random() < dt * 0.6) { s.cd = rand(0.4, 1); return; }
  if (s.burst <= 0) { s.burst = dist < 14 ? 5 + (Math.random() * 5 | 0) : dist < 45 ? 2 + (Math.random() * 4 | 0) : 1 + (Math.random() * 2 | 0); s.auto = dist < 45; for (const o of A.list) if (o !== s && o.team === s.team && !o.dead) { const x = o.pos.x - a.x, z = o.pos.z - a.z, k = x * (b.x - a.x) / dist + z * (b.z - a.z) / dist; if (k > 0.5 && k < dist - 1 && x * x + z * z - k * k < 0.16 && Math.abs(o.pos.y + 0.6 - lerp(a.y, b.y, k / dist)) < 0.6) { s.cd = rand(0.25, 0.6); s.burst = 0; s.rollTo = pick([-0.3, 0.3]); return; } } }
  s.shotT -= dt; if (s.shotT > 0) return; if (Math.abs(angDiff(s.yaw, yaw)) > 0.35) return; s.shotT = s.auto ? (s.team ? 0.12 : 0.095) : rand(0.3, 0.55); s.mag--; if (--s.burst <= 0) s.cd = (rand(0.5, 1.5) + dist * 0.014) * (1.3 - s.nerve * 0.3);
  const sg = (pl ? lerp(0.03, 0.013, calm) * g.rule.aim * g.weather.shaky + (T.vel.length() > 3 ? 0.012 : 0) : T ? 0.02 : 0.034) * (1 + s.press * 0.8), wk = pl ? g.rule.aim : 0.7; c.set(0.02, -0.02, -0.62).applyAxisAngle(UP, s.yaw).add(a); c.y += Math.sin(s.pitch) * 0.6; d.subVectors(b, c).normalize(); n.set(-d.z, 0, d.x).normalize(); d.addScaledVector(n, s.ex * wob * wk + gauss() * sg); d.y += (s.ey * wob + s.climb) * wk + gauss() * sg * 0.7; d.normalize(); s.kick = 0.05; s.climb = Math.min(0.03, s.climb + 0.0055 / s.skill); s.firedT = t;
  const from = c.clone(), dir = d.clone(); g.shoot({ from, dir, dmg: pl ? 17 * g.rule.dmg : 32, range: 130, team: s.team, by: s, tracer: true }); if (g.net.host) g.net.shots.push([s.i2 ??= A.list.indexOf(s), ...[from.x, from.y, from.z].map((v) => Math.round(v * 50)), ...[dir.x, dir.y, dir.z].map((v) => Math.round(v * 1000))]); bang(s, from, dir);
}
