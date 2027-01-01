import * as THREE from 'three';
import { cbox, merge, paint, boxUV, tube } from './geo.js';
import { TEX } from './textures.js';
import { pbr } from './look.js';
import { HUE } from './signal.js';
import { V, damp } from './util.js';

/*
  Supply crates. They come down under a parachute and stay for the whole battle. Blue smoke burns beside one until somebody opens it.
  The first to open it gets what is inside. After that it still has two stims and two grenades in it for every soldier.
*/
const W = 0x7c6a3e, D = 0x4b4f38, MAX = 9, a = V(), q = new THREE.Quaternion(), UP = V(0, 1, 0);
let G = null;
function parts() {
  if (G) return G; const l = [paint(cbox(1, 0.05, 1, 0.01).translate(0, 0.05, 0), W)]; for (const s of [-0.48, 0.48]) l.push(paint(cbox(1, 0.7, 0.045, 0.01).translate(0, 0.42, s), W), paint(cbox(0.045, 0.7, 1, 0.01).translate(s, 0.42, 0), W)); for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) l.push(paint(cbox(0.1, 0.8, 0.1, 0.01).translate(x, 0.4, z), D)); for (const k of [-0.5, 0.5]) for (const y of [0.06, 0.72]) l.push(paint(cbox(1.08, 0.09, 0.06, 0.01).translate(0, y, k), D), paint(cbox(0.06, 0.09, 1.08, 0.01).translate(k, y, 0), D));
  for (const x of [-0.56, 0.56]) l.push(paint(tube(0.012, 0.012, 0.3, 10).translate(x, 0.5, -0.15), 0x8f8660)); /* rope handles */
  const lid = [paint(cbox(1.06, 0.055, 1.06, 0.015).translate(0, 0.03, 0.53), W), paint(cbox(0.14, 0.07, 1.08, 0.01).translate(-0.3, 0.035, 0.53), D), paint(cbox(0.14, 0.07, 1.08, 0.01).translate(0.3, 0.035, 0.53), D), paint(cbox(0.34, 0.012, 0.1, 0.002).translate(0, 0.062, 0.53), 0xe8e4d2), paint(cbox(0.1, 0.012, 0.34, 0.002).translate(0, 0.063, 0.53), 0xe8e4d2)];
  const s = [paint(cbox(0.88, 0.32, 0.88, 0.02).translate(0, 0.25, 0), 0x3a3c2c)]; for (let i = 0; i < 3; i++) s.push(paint(cbox(0.24, 0.2, 0.36, 0.012).translate(-0.28 + i * 0.28, 0.5, -0.2), i === 1 ? 0x5a6140 : 0x4a5138), paint(cbox(0.07, 0.012, 0.16, 0.003).translate(-0.28 + i * 0.28, 0.605, -0.2), 0xc9b27a)); s.push(paint(cbox(0.5, 0.14, 0.26, 0.015).translate(-0.08, 0.48, 0.24), 0xe6e2d4), paint(cbox(0.14, 0.008, 0.04, 0.001).translate(-0.08, 0.553, 0.24), 0xb02a1e), paint(cbox(0.04, 0.008, 0.14, 0.001).translate(-0.08, 0.554, 0.24), 0xb02a1e));
  /* the parachute, lying where it fell */ const c = new THREE.PlaneGeometry(4.6, 3.6, 26, 20).rotateX(-Math.PI / 2), p = c.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x / 2.3, z / 1.8), k = Math.max(0, 1 - r); p.setXYZ(i, x * (1 - Math.max(0, r - 0.9) * 0.5), 0.03 + k * (0.16 + 0.15 * Math.sin(x * 4.1 + z * 2.2) * Math.sin(z * 5.3 - x)) + 0.03 * Math.sin(x * 9 + z * 6) * (k > 0 ? 1 : 0.2), z * (1 - Math.max(0, r - 0.9) * 0.5)); } c.computeVertexNormals(); const u = c.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 11, u.getY(i) * 9);
  return (G = { body: boxUV(merge(l), 1.2), lid: boxUV(merge(lid), 1.2), stuff: boxUV(merge(s), 2), cloth: c });
}
export class Crates {
  constructor(g) { this.g = g; this.L = []; this.id = 0; }
  /** A whole crate with its lid shut. */
  model() { const P = parts(), g = new THREE.Group(), m = pbr({ map: TEX.wood?.map, vertexColors: true, roughness: 0.85 }), mk = (x, mat = m) => { const k = new THREE.Mesh(x, mat); k.castShadow = k.receiveShadow = true; return k; }; g.add(mk(P.body), mk(P.stuff)); g.lid = mk(P.lid); g.lid.position.set(0, 0.765, -0.53); g.add(g.lid); return g; }
  clear() { for (const c of this.L) this._drop(c); this.L = []; }
  _drop(c) { c.m.removeFromParent(); c.cloth.removeFromParent(); if (c.box) this.g.map?.world.remove(c.box); }
  add(p, loot, id = ++this.id, yaw = 0) {
    const g = this.g, M = g.map; if (!M || this.L.some((c) => c.id === id)) return null; this.id = Math.max(this.id, id); if (this.L.length >= MAX) { const k = this.L.findIndex((c) => c.open); this._drop(this.L.splice(Math.max(0, k), 1)[0]); }
    const c = { id, p: V().copy(p), loot, open: false, left: 2, nades: 2, t: 0, m: this.model(), yaw }; c.m.position.copy(p).y -= 0.05; c.m.rotation.y = yaw; g.scene.add(c.m); c.cloth = new THREE.Mesh(parts().cloth, (this.cm ||= pbr({ map: TEX.fabric.map, color: 0xb9824e, side: THREE.DoubleSide, roughness: 1 }))); c.cloth.receiveShadow = c.cloth.castShadow = true; c.cloth.visible = !M.mid?.length; const x = p.x + Math.sin(yaw + 1) * 2.7, z = p.z + Math.cos(yaw + 1) * 2.7, h = (u, v) => M.height(x + u, z + v); c.cloth.position.set(x, h(0, 0) + 0.02, z); a.set(h(-1.2, 0) - h(1.2, 0), 2.4, h(0, -1.2) - h(0, 1.2)).normalize(); c.cloth.quaternion.setFromUnitVectors(UP, a).multiply(q.setFromAxisAngle(UP, yaw)); g.scene.add(c.cloth);
    c.s = V(p.x + Math.sin(yaw + 2.6) * 1.1, 0, p.z + Math.cos(yaw + 2.6) * 1.1); c.s.y = M.mid?.length ? p.y : M.height(c.s.x, c.s.z); if (!M.mid?.length) c.box = M.world.addBox(p.x, p.y + 0.4, p.z, 0.54, 0.4, 0.54, q.setFromAxisAngle(UP, yaw).clone()); this.L.push(c); return c;
  }
  /** Somebody got the lid off. who: player number, t: their team */
  open(id, who, t, quiet) { const g = this.g, c = this.L.find((k) => k.id === id); if (!c || c.open) return; c.open = true; if (quiet) return; g.audio.play('crank', { pos: c.p, gain: 0.8, ref: 6 }); g.events.opened(c, who === g.net.me, t); }
  list() { return this.L.map((c) => [c.id, +c.p.x.toFixed(1), +c.p.y.toFixed(1), +c.p.z.toFixed(1), c.open ? 1 : 0, c.loot, +c.yaw.toFixed(2)]); }
  sync(L) { for (const k of L) { let c = this.L.find((x) => x.id === k[0]); if (!c) c = this.add(V(+k[1], +k[2], +k[3]), k[5], +k[0], +k[6] || 0); if (c && k[4]) c.open = true; } }
  update(dt) {
    const g = this.g, P = g.player, N = g.net; if (g.phase !== 'war') return; for (const c of this.L) {
      c.t += dt; const L = c.m.lid, to = c.open ? -1.95 : 0; L.rotation.x += (to - L.rotation.x) * damp(5, dt); if (!c.open) g.signals.at('crate' + c.id, c.s, HUE.supply, { name: 'SUPPLIES' });
      if (!N.guest && !c.open) for (const p of g._humans()) if (Math.hypot(p.head.x - c.p.x, p.head.z - c.p.z) < 1.9 && Math.abs(p.head.y - c.p.y) < 2.6) { const who = p === P ? N.me : p.pid; N.tell('ev', { a: 'open', i: c.id, o: who, w: p.team }); this.open(c.id, who, p.team); break; }
      if (c.open && c.left > 0 && g.stims.n < 2 && !P.dead && Math.hypot(P.head.x - c.p.x, P.head.z - c.p.z) < 1.9 && Math.abs(P.head.y - c.p.y) < 2.6) { const n = Math.min(c.left, 2 - g.stims.n); c.left -= n; g.stims.n += n; g.audio.play('grab', { gain: 0.6, rate: 1.2, ui: true }); g.say(n > 1 ? 'Two stims from the crate' : 'A stim from the crate', 2.4, false, c.left ? '1 left in here for you' : 'That was your last one in here'); }
      else if (c.open && c.nades > 0 && g.weapons.nades < 2 && !P.dead && Math.hypot(P.head.x - c.p.x, P.head.z - c.p.z) < 1.9 && Math.abs(P.head.y - c.p.y) < 2.6) { const n = Math.min(c.nades, 2 - g.weapons.nades); c.nades -= n; g.weapons.nades += n; g.audio.play('grab', { gain: 0.6, rate: 0.9, ui: true }); g.say(n > 1 ? 'Two grenades from the crate' : 'A grenade from the crate', 2.4); }
    }
    if (N.host && this.L.length && (this.tx = (this.tx ?? 6) - dt) < 0) { this.tx = 6; N.tell('ev', { a: 'all', L: this.list() }); }
  }
}
