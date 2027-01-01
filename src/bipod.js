import * as THREE from 'three';
import { gunGeo } from './guns.js';
import { V, clamp, damp } from './util.js';

/*
  Bipods. Bring the front of the gun over something solid: sandbags, a wall, a window sill, the ground. The legs swing down,
  and when they touch, the gun stands on them. It turns around that point, hardly kicks, and one hand is enough.
  Lift the gun to take it away again.
  z: where the legs are hinged, l: how long they are, back: folded towards you instead of towards the muzzle.
*/
export const PODS = { mauler: { z: -0.4, y: 0.004, x: 0.016, l: 0.26, weld: true, from: 'buzzsaw' }, buzzsaw: { z: -0.62, y: 0.006, x: 0.018, l: 0.34, back: true }, longbow: { z: -0.47, l: 0.26, from: 'buzzsaw' }, reaper: { z: -0.56, l: 0.28, from: 'buzzsaw' } };
const a = V(), b = V(), c = V(), DOWN = V(0, -1, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), cache = {};

/** Take the folded legs out of the sculpted gun. Gives the gun without them, and each leg with its hinge at 0. */
function split(id) {
  const P = PODS[id], src = gunGeo(id).fix, p = src.attributes.position, ix = src.index.array, up = new Map(), id0 = new Int32Array(p.count), root = []; const find = (k) => { while (root[k] !== k) k = root[k] = root[root[k]]; return k; };
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`; if (!up.has(k)) { up.set(k, root.length); root.push(root.length); } id0[i] = up.get(k); } for (let t = 0; t < ix.length; t += 3) { const r = find(id0[ix[t]]); root[find(id0[ix[t + 1]])] = r; root[find(id0[ix[t + 2]])] = r; }
  const z1 = P.z + (P.back ? 1 : -1) * P.l, lo = Math.min(P.z, z1) - 0.025, hi = Math.max(P.z, z1) + 0.025, box = new Map(); for (let i = 0; i < p.count; i++) { const r = find(id0[i]), x = p.getX(i), y = p.getY(i), z = p.getZ(i), ok = Math.abs(x) > 0.004 && Math.abs(x) < 0.034 && y > -0.022 && y < 0.02 && z > lo && z < hi, s = Math.sign(x), o = box.get(r); if (!o) box.set(r, { ok, s }); else if (!ok || o.s !== s) o.ok = false; }
  const inLeg = (i) => { const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i); return P.weld && x > 0.006 && x < 0.034 && y > -0.022 && y < 0.0135 && z > lo && z < P.z + 0.012; }, out = (i) => p.getZ(i) < P.z - 0.008; /* on this gun the hinge is one piece with the body, so the legs are cut off in front of it */
  const rest = [], L = [[], []]; for (let t = 0; t < ix.length; t += 3) { const o = box.get(find(id0[ix[t]])), k = [ix[t], ix[t + 1], ix[t + 2]]; (o.ok || (k.every(inLeg) && k.some(out)) ? L[p.getX(k[0]) > 0 ? 1 : 0] : rest).push(...k); }
  const cut = (l) => { const g = src.clone(); g.userData = {}; g.setIndex(l); return g; }, legs = L.map((l, k) => { const g = cut(l).toNonIndexed(); g.translate((k ? -1 : 1) * P.x, -P.y, -P.z); if (P.back) g.rotateY(Math.PI); return g; }); return { fix: cut(rest), legs: P.back ? [legs[1], legs[0]] : legs };
}
export function podParts(id) {
  const P = PODS[id]; if (!P) return null; return (cache[id] ||= (() => { if (!P.from) return { ...split(id), at: [P.x, P.y, P.z] }; const s = podParts(P.from), g = gunGeo(id), f = P.l / PODS[P.from].l, legs = s.legs.map((k) => k.clone().scale(1, 1, f)); if (P.weld) return { fix: split(id).fix, legs, at: [P.x, P.y, P.z] }; const v = [g.fix, g.skin].filter(Boolean); let y = 9; for (const k of v) { const p = k.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - P.z) < 0.03 && Math.abs(p.getX(i)) < 0.03 && p.getY(i) > -0.05) y = Math.min(y, p.getY(i)); } if (y > 1) y = 0.02; return { fix: g.fix, legs, at: [0.012, y + 0.004, P.z] }; })());
}
/** Gives a gun in your hands its legs. */
export function addPod(gun, mat) { const s = podParts(gun.id); if (!s) return null; const o = { at: s.at, l: PODS[gun.id].l, k: 0, on: false, p: V(), legs: s.legs.map((g, i) => { const h = new THREE.Group(), x = new THREE.Mesh(g, mat); h.position.set((i ? 1 : -1) * s.at[0], s.at[1], s.at[2]); h.rotation.order = 'ZYX'; x.castShadow = true; h.add(x); gun.kick.add(h); return h; }) }; return (gun.pod = o); }

/** Every frame for a gun that is held: look for something to stand on, or stay on it. */
export function stand(g, gun, h, i, dt, alive) {
  const o = gun.pod, P = g.player, W = g.map?.world || P.world; if (!o) return; b.fromArray(o.at).setX(0); let near = false; const xr = g.input.xr, free = alive && W && ['ground', undefined].includes(P.mode) && !g.station;
  if (o.on) {
    const len = Math.hypot(b.y, b.z), d = a.copy(o.p).sub(h.pos).length(), lift = c.copy(b).applyQuaternion(h.q).add(h.pos).y - o.p.y; if (!free || (xr && (Math.abs(d - len) > 0.2 || lift > 0.15 || Math.abs(a.y / d) > 0.75)) || (!xr && lift > 0.2)) { o.on = false; g.audio.play('clank', { gain: 0.25, rate: 1.7 }); g.input.buzz(i, 0.3, 20); }
    else if (xr) { a.divideScalar(d); e.set(Math.asin(clamp(a.y, -1, 1)) - Math.atan2(b.y, -b.z), Math.atan2(-a.x, -a.z), 0, 'YXZ'); q.setFromEuler(e); o.q.slerp(q, damp(22, dt)); gun.root.quaternion.copy(o.q); gun.root.position.copy(o.p).sub(c.copy(b).applyQuaternion(o.q)); }
  }
  if (!o.on && free) {
    c.copy(b).applyQuaternion(gun.root.quaternion).add(gun.root.position); a.set(0, 0, -1).applyQuaternion(gun.root.quaternion); const flat = Math.abs(a.y) < 0.55, r = flat ? W.raycast(a.copy(c).setY(c.y + 0.06), DOWN, o.l + 0.3, P.ignore) : null, d = r ? r.dist - 0.06 : 9; near = d < o.l + 0.14; o.rest = (o.rest || 0) - dt; if (d <= o.l + 0.012 && d > o.l * 0.6 && h.vel.length() < 1.6 && !h.touch && o.k > 0.75 && o.rest <= 0 && (!r.normal || r.normal.y > 0.6)) { o.on = true; o.p.copy(c).setY(c.y - d + o.l * 0.97); o.q = (o.q || new THREE.Quaternion()).copy(gun.root.quaternion); o.rest = 0.4; g.audio.play('clank', { gain: 0.45, rate: 1.5 }); g.input.buzz(i, 0.7, 35); g.hint?.('bipod', 'The bipod holds the gun. Hardly any kick, and one hand is enough. Lift it to move.'); }
  }
  o.k += ((o.on || near ? 1 : 0) - o.k) * damp(13, dt); for (let k = 0; k < 2; k++) o.legs[k].rotation.set(-o.k * 1.42, 0, o.k * (k ? 0.3 : -0.3));
}
