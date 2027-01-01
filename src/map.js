import { outland } from './outland.js';
import { scenery, FLATS, PADS } from './scenery.js';
import { pbr, weathered } from './look.js';
import { earth, boards } from './trench.js';
import * as THREE from 'three';
import { TEX, Screen } from './textures.js';
import { cbox, tube, merge, paint, boxUV, Batcher, plump } from './geo.js';
import { Terrain, HX, HZ, far } from './terrain.js';
import { World } from './physics.js';
import { rng, V, lerp, noise, clamp } from './util.js';

const std = (t, o = {}) => pbr({ map: t.map, normalMap: t.normal, vertexColors: true, normalScale: new THREE.Vector2(0.9, 0.9), ...o });
const wireTex = () => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#6b635a'; g.lineWidth = 1.6; for (let i = -1; i < 9; i++) { g.beginPath(); g.ellipse(i * 32 + 16, 34, 25, 27, 0, 0, 7); g.stroke(); for (let a = 0; a < 7; a++) { const x = i * 32 + 16 + Math.cos(a) * 25, y = 34 + Math.sin(a) * 27; g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.moveTo(x + 3, y - 3); g.lineTo(x - 3, y + 3); g.stroke(); } } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; };
const reedTex = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 46; i++) { const x = 14 + Math.random() * 100, h = 40 + Math.random() * 82, b = (Math.random() - 0.5) * 34; g.strokeStyle = `hsl(${38 + Math.random() * 26} ${14 + Math.random() * 14}% ${28 + Math.random() * 24}%)`; g.lineWidth = 1.5 + Math.random() * 2; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 128 - h * 0.6, x + b, 128 - h); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

export function worldMaterials() {
  return {
    wood: weathered(std(TEX.wood)), bag: weathered(std(TEX.burlap)), concrete: std(TEX.concrete), cloth: std(TEX.fabric, { side: THREE.DoubleSide }),
    mud: weathered(std(TEX.mud)), metal: new THREE.MeshStandardMaterial({ map: TEX.metal.map, normalMap: TEX.metal.normal, vertexColors: true, metalness: 0.5, roughness: 0.55 }),
    wire: pbr({ map: wireTex(), alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true }),
    reed: weathered(new THREE.MeshLambertMaterial({ map: reedTex(), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true })),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1.1) }),
  };
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = V(), S1 = V(1, 1, 1);
/** A local building frame. solid() makes a visible box and its collision in one go. */
class Site {
  constructor(map, x, z, yaw = 0, y = null) { this.map = map; this.y = y ?? map.terrain.base(x, z); this.m = new THREE.Matrix4().compose(V(x, this.y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), S1); this.yaw = yaw; this.q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw); }
  pt(x, y, z) { return V(x, y, z).applyMatrix4(this.m); }
  geo(g, mat, x, y, z, o = {}) { E.set(o.rx || 0, o.ry || 0, o.rz || 0); M.compose(P.set(x, y, z), Q.setFromEuler(E), S1).premultiply(this.m); this.map.batch.add(g, M, mat, o.tint ?? 0xffffff, o.shade || null); }
  solid(mat, w, h, d, x, y, z, o = {}) {
    const g = boxUV(cbox(w, h, d, o.c ?? Math.min(0.03, Math.min(w, h, d) * 0.2)), o.uv ?? 0.5); this.geo(g, mat, x, y, z, o); if (o.ghost) return null;
    E.set(o.rx || 0, o.ry || 0, o.rz || 0); const q = new THREE.Quaternion().setFromEuler(E).premultiply(this.q), c = this.pt(x, y, z); return this.map.world.addBox(c.x, c.y, c.z, w / 2, h / 2, d / 2, q, { kind: mat, ref: o.ref });
  }
}

const TEAM = [{ s: 1, cloth: 0x59603f, sign: 'ALLIED' }, { s: -1, cloth: 0x5b3b34, sign: 'ENEMY' }];

/** Ground levelled for everything in a base, seen from its own side. */
export const BASE_PADS = [[0, 220, 11], [26, 222, 6], [-26, 222, 6], [-58, 186, 9], [62, 218, 8], [16, 204, 5], [-72, 224, 8], [14, 176, 5], [-14, 176, 5], [-96, 166, 4], [-76, 168, 4], [62, 168, 4], [82, 166, 4], [102, 168, 4], [36, 78, 5], [-34, 78, 5], [-102, 200, 4], [98, 200, 4]].map(([x, z, r]) => [x, far(z), r]);

export class TrenchMap {
  constructor(scene, quality) {
    this.scene = scene; this.quality = quality; this.group = new THREE.Group(); this.terrain = new Terrain(11); this.world = new World(this.terrain.height); this.world.maxH = 24; this.batch = new Batcher(64); this.mats = worldMaterials(); this.R = rng(99);
    this.fire = [[], []]; this.nodes = []; this.links = []; this.guns = []; this.howitzers = []; this.doors = []; this.mounts = []; this.lamps = []; this.cover = []; this.bases = [{}, {}]; this.vehicleSpots = []; this.enemyBaseMeshes = []; this.fires = []; this.glows = []; this.trucks = [];
  }
  get height() { return this.terrain.height; }
  /** The part of the map that gets worked-out light. */
  lightArea() { let lo = 9, hi = -9; for (let z = -280; z <= 280; z += 6) for (let x = -136; x <= 136; x += 4) { const h = this.terrain.height(x, z); if (h < lo) lo = h; if (h > hi) hi = h; } const y0 = Math.floor(lo - 0.3); this.lightSpan = [lo, hi]; return { x0: -140, x1: 140, z0: -288, z1: 288, y0, ny: clamp(Math.ceil(Math.min(hi, 6) + 3.5 - y0), 8, 16) }; }

  *build() {
    const T = this.terrain, R = this.R; const trenches = this._layout(); const craters = [];
    for (let i = 0; i < 155; i++) { const x = lerp(-125, 125, R()), z = lerp(-186, 186, R() * 0.5 + R() * 0.5); if (Math.abs(z) > 38 && R() < 0.35) continue; const r = 1.6 + R() * R() * 5; if (T.trench(x, z).d < r + 2 || this.morePads?.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r)) continue; craters.push({ x, z, r, d: Math.min(1.9, r * 0.36 + 0.2) }); }
    const pads = []; for (const t of TEAM) for (const [x, z, r] of BASE_PADS) pads.push({ x: x * t.s, z: z * t.s, r, f: 6 });
    pads.push({ x: 8, z: 0, r: 7, f: 5 });
    const ch = (s) => ({ half: 4.2, pts: [[-150 * s, 190 * s, 0], [-132 * s, 160 * s, 1.6], [-122 * s, 90 * s, 2.9], [-130 * s, 30 * s, 3], [-119 * s, -40 * s, 3], [-127 * s, -110 * s, 2.8], [-112 * s, -168 * s, 2.2], [-100 * s, -190 * s, 0]] });
    this.streams = [ch(1), ch(-1)];
    pads.push(...PADS.map((p) => ({ ...p })), ...(this.morePads || [])); yield* T.generate({ craters, pads, flats: FLATS.map((f) => ({ ...f })), channels: this.streams });
    for (const _ of earth(this)) yield { p: 0.36, label: 'Digging trenches' }; for (const _ of boards(this)) yield { p: 0.38, label: 'Boarding the walls' };
    for (const [i, t] of trenches.entries()) { yield* this._dressTrench(t); if (i % 2) yield { p: 0.4, label: 'Filling sandbags' }; }
    for (let i = 0; i < 2; i++) { yield* this._base(i); yield { p: 0.5, label: 'Building bunkers' }; }
    if (this._extra) yield* this._extra(); yield* this._noMansLand(craters); yield* this._clutter(); yield* scenery(this); yield { p: 0.55, label: 'Stringing wire' };
    for (const r of T.buildMesh()) yield { p: 0.55 + r.p * 0.25, label: r.label };
    this.group.add(T.group);
    for (const r of this.batch.build(this.group, this.mats)) yield { p: 0.8 + r.p * 0.17, label: 'Moving in the guns' };
    this._water(craters); this._graph(); for (const _ of outland(this)) yield { p: 0.98, label: 'Mapping the country' }; yield { p: 1, label: 'Ready' };
  }

  _layout() {
    const out = [], add = (team, kind, pts, half) => { const s = TEAM[team].s, p = pts.map(([x, z, d]) => [x * s, z * s, d]); this.terrain.addTrench(p, half, { team, kind }); out.push({ team, kind, pts: p, half: half || 1.25 }); };
    for (let t = 0; t < 2; t++) {
      const D = 1.75, f = [], b = []; for (let i = 0; i <= 16; i++) f.push([-112 + 14 * i, i % 2 ? 67 : 59, D]); for (let i = 0; i <= 8; i++) b.push([-84 + 21 * i, i % 2 ? 108 : 100, D]);
      add(t, 'front', f, 1.25); add(t, 'support', b, 1.25);
      add(t, 'comm', [[...f[4]], [-51, 74, D], [-61, 88, D], [...b[1]]], 1.05); add(t, 'comm', [[...f[8]], [6, 73, D], [-5, 88, D], [...b[4]]], 1.05); add(t, 'comm', [[...f[12]], [51, 74, D], [61, 88, D], [...b[7]]], 1.05);
      add(t, 'comm', [[...b[2]], [-46, 122, D], [-36, 134, D], [-41, 152, D], [-36, 172, D], [-34, 187, 0]], 1.15); add(t, 'comm', [[...b[6]], [46, 122, D], [36, 134, D], [41, 152, D], [36, 172, D], [34, 187, 0]], 1.15);
      add(t, 'sap', [[...f[6]], [-24, 46, 1.5], [-31, 36, 0]], 0.95); add(t, 'sap', [[...f[10]], [32, 47, 1.5], [25, 36, 0]], 0.95);
    }
    return out;
  }

  *_dressTrench(t) {
    const T = this.terrain, R = this.R, B = this.batch, s = TEAM[t.team].s, segs = T.segs.filter((q) => q.team === t.team && t.pts.some((p, i) => i < t.pts.length - 1 && q.ax === p[0] && q.az === p[1] && q.bx === t.pts[i + 1][0] && q.bz === t.pts[i + 1][1]));
    this._bag ||= plump(boxUV(cbox(0.56, 0.21, 0.34, 0.075), 1.4)); const front = t.kind === 'front', up = V(0, 1, 0); let n = 0;
    for (const q of segs) {
      const cnt = Math.max(1, Math.round(q.len / 1.1)), pl = q.len / cnt, yaw = Math.atan2(-q.dz, q.dx), rot = new THREE.Quaternion().setFromAxisAngle(up, yaw);
      for (let i = 0; i < cnt; i++) {
        const a = (i + 0.5) * pl, cx = q.ax + q.dx * a, cz = q.az + q.dz * a, dep = lerp(q.ad, q.bd, a / q.len); if (dep < 0.25) continue;
        const floor = T.base(cx, cz) - dep, dk = boxUV(cbox(pl * 0.97, 0.07, q.half * 1.15, 0.01), 0.6); // duckboards
        M.compose(P.set(cx, floor + 0.05, cz), rot, S1); B.add(dk, M, 'wood', 0xa39a8c, null);
      }
      if (front) { // fire step in the middle of each bay, plus a firing spot for a soldier
        const sd = (-q.dz * 1) * 0 + q.dx * 1 * s < 0 ? 1 : -1, nx = -q.dz * sd, nz = q.dx * sd, mx = (q.ax + q.bx) / 2, mz = (q.az + q.bz) / 2, fl = T.base(mx, mz) - 1.75, st = new Site(this, mx + nx * 0.86, mz + nz * 0.86, yaw, fl);
        st.solid('wood', 3.4, 1.45, 0.6, 0, 0.725, 0, { tint: 0x8d8272, shade: (x, y) => lerp(0.8, 1, (y - fl) / 1.22) }); st.solid('wood', 3.4, 0.7, 0.4, 0, 0.35, 0.48 * -sd * (1), { tint: 0x857a6b, ghost: false });
        for (const k of [-1.1, 0.9]) { const p = st.pt(k, 1.22, 0); this.fire[t.team].push({ x: p.x, y: p.y, z: p.z, yaw: t.team === 0 ? 0 : Math.PI, busy: null }); }
        if (R() < 0.6) this._crates(mx - nx * 0.75, mz - nz * 0.75, fl + 0.08, yaw, 1);
      }
      if (t.kind === 'support' && R() < 0.75) { // roofed dugout
        const a = q.len * (0.3 + R() * 0.4), cx = q.ax + q.dx * a, cz = q.az + q.dz * a, y = T.base(cx, cz), st = new Site(this, cx, cz, yaw, y); st.solid('wood', 4.4, 0.16, 3.5, 0, 0.2, 0, { tint: 0x7a6f60 }); st.solid('bag', 4.2, 0.3, 3.2, 0, 0.42, 0, { tint: 0x8f8068, c: 0.12 }); this.lamps.push(V(cx, y - 0.1, cz)); st.geo(lampGeo(), 'lamp', 0, -0.05, 0); this.cover.push({ x: cx, z: cz, r: 2.4 });
      }
      yield { p: 0.4 };
    }
  }

  _crates(x, z, y, yaw, n = 3) { const st = new Site(this, x, z, yaw + this.R() * 0.6, y), R = this.R; for (let i = 0; i < n; i++) { const w = 0.55 + R() * 0.3; st.solid('wood', w, 0.36, 0.38, i ? (i % 2) * 0.8 - 0.3 : 0, 0.18 + (i > 1 ? 0.36 : 0), i % 2 ? 0.1 : 0, { tint: [0x8b9068, 0xa49678, 0x7c8260][i % 3], ry: (R() - 0.5) * 0.4 }); } }

  /** Concrete box with a doorway in the -Z wall. Returns the site. opts.slit cuts a firing slot opposite the door. */
  _bunker(x, z, yaw, w, d, h, o = {}) { (this.roofs ||= []).push({ x, z, hx: w / 2, hz: d / 2, yaw, top: (o.y ?? this.height(x, z)) + h });
    const st = new Site(this, x, z, yaw), t = o.t || 0.45, c = 'concrete', dw = o.door || 1.5, dh = 2.1, dx = o.doorX || 0, X = w / 2, Z = d / 2, base = -0.4, H = h - base, ins = o.ins ? 0.9 : 1, sh = (px, py, pz) => { const q = P2.set(px, py, pz).applyMatrix4(st.inv ||= st.m.clone().invert()); return Math.abs(q.x) < X + 0.02 && Math.abs(q.z) < Z + 0.02 && q.y < h + 0.02 ? ins : 1; }, W = (ww, hh, dd, xx, yy, zz) => st.solid(c, ww, hh, dd, xx, yy, zz, { shade: sh, uv: 0.4 });
    W(w + 2 * t, 0.3, d + 2 * t, 0, -0.13, 0); W(t, H, d + 2 * t, -X - t / 2, base + H / 2, 0); W(t, H, d + 2 * t, X + t / 2, base + H / 2, 0);
    const l = X + dx - dw / 2, r = X - dx - dw / 2; W(l, H, t, -X + l / 2, base + H / 2, -Z - t / 2); W(r, H, t, X - r / 2, base + H / 2, -Z - t / 2); W(dw, h - dh, t, dx, (h + dh) / 2, -Z - t / 2);
    if (o.slit) { const a = o.slit[0], b = o.slit[1], sw = w * 0.36; W(w, a - base, t, 0, (a + base) / 2, Z + t / 2); W(w, h - b, t, 0, (h + b) / 2, Z + t / 2); for (const s of [-1, 1]) W((w - sw * 2) / 2, b - a, t, s * (sw + (w - sw * 2) / 4), (a + b) / 2, Z + t / 2); } else W(w, H, t, 0, base + H / 2, Z + t / 2);
    st.solid(c, w + 2 * t + 0.5, 0.5, d + 2 * t + 0.5, 0, h + 0.25, 0, { uv: 0.4, c: 0.12, shade: (px, py) => (py < st.y + h + 0.05 ? 0.85 : 1) });
    for (let i = 0; i < w * 1.6; i++) { Q.setFromEuler(E.set((this.R() - 0.5) * 0.2, yaw + (this.R() - 0.5) * 0.4, 0)); const p = st.pt(-X + (i + 0.5) / 1.6, h + 0.6, -Z - t / 2); if (this._bag) { M.compose(p, Q, S1); this.batch.add(this._bag, M, 'bag', 0xe0d4bc); } }
    st.geo(lampGeo(), 'lamp', 0, h - 0.12, 0); this.lamps.push(st.pt(0, h - 0.35, 0)); this.cover.push({ x, z, r: Math.min(X, Z) + 0.2 }); this.terrain.protect(x, z, Math.max(X, Z) + 2.5);
    if (o.closes !== false) this.doors.push(new BlastDoor(this, st, dx, -Z - t / 2, dw, dh, t)); return st;
  }

  *_base(team) {
    const s = TEAM[team].s, yaw = team ? Math.PI : 0, at = (x, z) => [x * s, far(z) * s], R = this.R, b = this.bases[team], mk = (x, z, y = 0) => new Site(this, x * s, far(z) * s, yaw + y);
    // Command bunker: pinboard on the back wall, launch terminal on the side
    const c = this._bunker(...at(0, 222), yaw, 13, 9, 3, { door: 1.8, ins: 0.72 }); b.cmd = c; b.inside = c.pt(0, 0, 0); b.door = c.pt(0, 0, -6);
    c.solid('wood', 3.2, 1.5, 0.08, 0, 1.05, 4.44, { tint: 0xb98f62 }); c.solid('wood', 3.4, 0.08, 0.12, 0, 1.82, 4.42, { tint: 0x5d4530, ghost: true }); c.solid('wood', 3.4, 0.08, 0.12, 0, 0.28, 4.42, { tint: 0x5d4530, ghost: true }); b.board = c.pt(0.1, 0.86, 4.36); b.boardYaw = yaw;
    c.solid('metal', 1.9, 0.36, 0.8, -5.7, 0.18, 0.4, { ry: Math.PI / 2, tint: 0x4c5450 }); b.terminal = c.pt(-5.6, 0.37, 0.4); b.terminalYaw = yaw + Math.PI / 2;
    c.solid('wood', 2.6, 0.09, 1.5, 2.6, 0.4, -0.4, { tint: 0x8a7355 }); for (const [x, z] of [[1.45, -1], [3.75, -1], [1.45, 0.2], [3.75, 0.2]]) c.solid('wood', 0.1, 0.38, 0.1, x, 0.19, z, { tint: 0x6d5a42 }); b.mapTable = c.pt(2.6, 0.46, -0.4);
    for (let i = 0; i < 3; i++) c.solid('metal', 0.5, 1.4, 0.45, 5.9, 0.7, -2.8 + i * 0.6, { tint: 0x5a6156 }); c.solid('metal', 1.6, 0.9, 0.4, -5.2, 0.45, 4.1, { tint: 0x565d58 });
    this._crates(...at(-9.5, 215), this.height(...at(-9.5, 215)), yaw, 3); yield {};
    // Two blast shelters whose doors close from a button
    b.shelters = [this._bunker(...at(26, 222), yaw, 5, 4.5, 2.6), this._bunker(...at(-26, 222), yaw, 5, 4.5, 2.6)]; for (const q of b.shelters) { q.solid('wood', 3.6, 0.1, 0.5, 0, 0.45, 1.9, { tint: 0x9a8a70 }); q.solid('wood', 3.4, 0.4, 0.1, 0, 0.2, 1.9, { tint: 0x7a6c56 }); }
    // Armoury: open shed with the rack
    const ar = mk(16, 206); b.armory = ar; for (const [x, z] of [[-2.6, -1.6], [2.6, -1.6], [-2.6, 1.6], [2.6, 1.6]]) ar.solid('wood', 0.16, 2.7, 0.16, x, 1.2, z, { tint: 0x84755f }); ar.solid('metal', 6, 0.06, 4.2, 0, 2.6, 0, { rx: 0.06, tint: 0x6a5a48, uv: 0.9 }); ar.solid('wood', 5.4, 2.1, 0.1, 0, 1.05, 1.7, { tint: 0xa3937a }); this.lamps.push(ar.pt(0, 2.3, 0)); ar.geo(lampGeo(), 'lamp', 0, 2.45, 0); b.rack = { site: ar, z: 1.6 };
    b.spawn = mk(0, 206).pt(0, 1.2, 0); yield {};
    // Artillery line: five howitzers and one enormous gun
    for (const [x, z] of [[-96, 166], [-76, 168], [62, 168], [82, 166], [102, 168]]) { const p = mk(x, z); this._gunPit(p, 3.4); this.howitzers.push({ team, site: p, big: false, back: 0, t: R() * 5, yaw }); this._crates(...at(x + 3, z + 3.6), this.height(...at(x + 3, z + 3.6)), yaw, 3); }
    const bg = mk(-58, 186); this._gunPit(bg, 7.4); bg.solid('concrete', 7, 0.5, 10, 0, 0.1, 1); this.howitzers.push({ team, site: bg, big: true, back: 0, t: 6, yaw }); b.bigGun = bg; for (let i = 0; i < 5; i++) bg.geo(paint(tube(0.05, 0.28, 1.1, 12).rotateX(Math.PI / 2), 0x5d5a40), 'metal', 5.2, 0.55, -1 + i * 0.7);
    // Launch silo
    const si = mk(62, 218); b.silo = si; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; si.solid('concrete', 1.95, 0.8, 0.7, Math.sin(a) * 3.5, 0.2, Math.cos(a) * 3.5, { ry: a, tint: i % 2 ? 0xffffff : 0xd8b34a }); } this.terrain.protect(62 * s, far(218) * s, 6);
    // Towers, mast, tents, hedgehogs, fuel
    for (const x of [-102, 98]) this._tower(mk(x, 200)); const ms = mk(-14, 236); ms.solid('metal', 0.5, 17, 0.5, 0, 8.5, 0, { tint: 0x64605a, uv: 1.4 }); for (let i = 1; i < 5; i++) ms.solid('metal', 2.4 - i * 0.35, 0.09, 0.09, 0, 4 + i * 3, 0, { tint: 0x64605a, ghost: true }); b.mast = ms.pt(0, 17.3, 0); ms.geo(new THREE.SphereGeometry(0.18, 8, 6), 'lamp', 0, 17.2, 0);
    for (const [x, z] of [[-96, 226], [-88, 236], [92, 226], [100, 238], [40, 238]]) this._tent(mk(x, z, R() * 0.4), TEAM[team].cloth);
    for (let i = 0; i < 9; i++) { const x = lerp(-60, 60, R()), z = 232 + R() * 8; this._barrels(mk(x, z)); }
    for (const [x, z] of [[14, 176], [-14, 176]]) this.vehicleSpots.push({ team, pos: mk(x, z).pt(0, 0, 0), yaw, kind: 'tank' }); this.trucks.push({ team, pos: mk(-14 * s, 176).pt(0, 0, 0), yaw }, { team, pos: mk(40, 190).pt(0, 0, 0), yaw }); const hp = mk(-72, 224); hp.solid('concrete', 11, 0.35, 11, 0, 0.0, 0); this.vehicleSpots.push({ team, pos: hp.pt(0, 0.2, 0), yaw, kind: 'heli' });
    yield {};
    // Front-line pillboxes: slit faces the enemy, a mounted gun inside
    for (const [x, pz] of this.pill || [[36, 79], [-34, 79]]) { const p = this._bunker(...at(x, pz), yaw + Math.PI, 4.6, 3.8, 2.5, { slit: [0.78, 1.42], ins: 0.5 }); const g = p.pt(0, 1.0, 1.3); this.mounts.push({ team, x: g.x, y: g.y, z: g.z, yaw, arc: 0.95, cover: true }); p.solid('concrete', 3.4, 0.32, 1.1, 0, 0.15, 0.9); }
    // Open mounted guns on the front line, and heavy ones guarding the base
    for (const i of [2, 14, 24, 30]) { const f = this.fire[team][i]; if (f) { this.mounts.push({ team, x: f.x, y: f.y + 1.02, z: f.z - s * 0.62, yaw, arc: 1.1 }); f.busy = 'mount'; } }
    for (const x of [-20, 20]) { const p = mk(x, 158); this._gunPit(p, 2.4); const g = p.pt(0, 1.05, 0); this.mounts.push({ team, x: g.x, y: g.y, z: g.z, yaw, arc: 3.2, heavy: true }); }
    b.flag = mk(0, 214).pt(9.5, 0, 0); yield {};
    // Camp life: sandbag walls, stores, lamp posts, trucks, a perimeter fence
    const clearOf = (x, z, r) => ![[0, 222, 12], [26, 222, 7], [-26, 222, 7], [16, 206, 6], [-58, 186, 10], [62, 218, 7], [-72, 224, 9], [14, 176, 5], [-14, 176, 5], [-34, 150, 5], [34, 150, 5], [0, 205, 6], [-102, 200, 4], [98, 200, 4], [-20, 158, 5], [20, 158, 5]].some(([a, c, q]) => Math.hypot(a - x, c - z) < q + r) && ![[-96, 166], [-76, 168], [62, 168], [82, 166], [102, 168]].some(([a, c]) => Math.hypot(a - x, c - z) < 6 + r) && Math.abs(Math.abs(x) - 34) > 4 + r;
    for (let i = 0; i < 26; i++) { const x = lerp(-108, 108, R()), z = lerp(153, 238, R()); if (!clearOf(x, z, 2)) continue; const k = R(), p = mk(x, z, R() * 3); if (k < 0.4) this._crates(...at(x, z), this.height(...at(x, z)), R() * 3, 4 + (R() * 3 | 0)); else if (k < 0.6) this._barrels(p); else if (k < 0.85) { for (let r = 0; r < 4; r++) for (let j = 0; j < 7 - (r > 2 ? 2 : 0); j++) p.geo(this._bag, 'bag', -1.7 + j * 0.56 + (r % 2) * 0.26, 0.08 + r * 0.19, (R() - 0.5) * 0.05, { ry: (R() - 0.5) * 0.25, tint: 0xe3d8c2 }); const c2 = p.pt(0, 0.4, 0); this.world.addBox(c2.x, c2.y, c2.z, 1.95, 0.45, 0.2, p.q, { kind: 'bag' }); } else this._truck(p); }
    this._truck(mk(44, 206, 0.5)); this._truck(mk(-42, 208, -0.4)); this._tent(mk(-44, 226, 0.2), TEAM[team].cloth); this._tent(mk(44, 228, -0.3), TEAM[team].cloth); this._tent(mk(80, 200, 0.6), TEAM[team].cloth);
    for (const [x, z] of [[-10, 196], [10, 196], [-34, 164], [34, 166], [-20, 212], [22, 212], [-46, 196], [50, 212], [-84, 180], [84, 182]]) { const p = mk(x, z), h = 3.6; p.solid('wood', 0.13, h, 0.13, 0, h / 2 - 0.2, 0, { tint: 0x5e5343 }); p.solid('metal', 0.7, 0.06, 0.06, 0.3, h - 0.3, 0, { ghost: true, tint: 0x3b3a34 }); p.geo(lampGeo(), 'lamp', 0.5, h - 0.38, 0); this.lamps.push(p.pt(0.5, h - 0.7, 0)); }
    for (let x = -112; x < 112; x += 4.2) { const p = mk(x, 243); p.solid('wood', 0.12, 1.7, 0.12, 0, 0.7, 0, { tint: 0x5e5343 }); for (const y of [0.4, 0.85, 1.3]) p.geo(this._rail ||= boxUV(cbox(4.2, 0.025, 0.025, 0.004), 1), 'metal', 2.1, y, 0, { tint: 0x4e4a44 }); }
  }

  _gunPit(p, r) { const n = Math.round(r * 5.2); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.283; if (Math.cos(a) > 0.86) continue; for (let k = 0; k < 4; k++) { Q.setFromEuler(E.set((this.R() - 0.5) * 0.15, a + p.yaw + (this.R() - 0.5) * 0.2, (this.R() - 0.5) * 0.1)); const aa = a + (k % 2) * 3.14 / n, w = p.pt(Math.sin(aa) * r, 0.06 + k * 0.19, Math.cos(aa) * r); w.y = Math.max(w.y, this.terrain.base(w.x, w.z) + 0.05 + k * 0.19); M.compose(w, Q, S1.setScalar(1.9)); this.batch.add(this._bag, M, 'bag', 0xe3d8c2); S1.setScalar(1); } const w = p.pt(Math.sin(a) * r, 0.35, Math.cos(a) * r); this.world.addBox(w.x, w.y, w.z, 0.62, 0.62, 0.3, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a + p.yaw), { kind: 'bag' }); } this.terrain.protect(...[p.pt(0, 0, 0)].flatMap((v) => [v.x, v.z]), r + 1.5); }
  _tower(p) { const t = 0x7f715d; for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) p.solid('wood', 0.2, 7.6, 0.2, x, 3.6, z, { tint: t }); for (let k = 0; k < 3; k++) for (const q of [0, 1]) p.solid('wood', 3.5, 0.12, 0.08, q ? 1.35 : 0, 1.4 + k * 1.5, q ? 0 : -1.35, { ry: q ? Math.PI / 2 : 0, rz: k % 2 ? 0.5 : -0.5, tint: t, ghost: true }); p.solid('wood', 3.1, 0.14, 3.1, 0, 5, 0, { tint: 0x94866f }); for (const [w, d, x, z] of [[3.1, 0.1, 0, -1.5], [3.1, 0.1, 0, 1.5], [0.1, 3.1, -1.5, 0]]) p.solid('wood', w, 0.8, d, x, 5.45, z, { tint: 0x94866f }); p.solid('metal', 3.6, 0.07, 3.6, 0, 7.5, 0, { rx: 0.1, tint: 0x6e5d4b }); for (let i = 0; i < 11; i++) p.solid('wood', 0.6, 0.07, 0.09, 1.55, 0.3 + i * 0.45, 0, { ry: Math.PI / 2, tint: 0xa39479 }); }
  _tent(p, col) { const pts = [[-1.9, 0], [0, 2.3], [1.9, 0]], g = new THREE.BufferGeometry(), v = [], u = []; for (let i = 0; i < 2; i++) { const [a, b] = [pts[i], pts[i + 1]]; for (const [q, z] of [[a, -2.6], [b, -2.6], [b, 2.6], [a, -2.6], [b, 2.6], [a, 2.6]]) { v.push(q[0], q[1], z); u.push(z * 0.5, q[1] * 0.5); } } v.push(-1.9, 0, 2.6, 0, 2.3, 2.6, 1.9, 0, 2.6); u.push(0, 0, 1, 1, 2, 0); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); p.geo(g, 'cloth', 0, -0.05, 0, { tint: col }); for (const s of [-1, 1]) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * 0.88)).premultiply(p.q), c = p.pt(s * -0.95, 1.12, 0); this.world.addBox(c.x, c.y, c.z, 1.5, 0.05, 2.6, q, { kind: 'cloth' }); } p.solid('wood', 0.7, 0.35, 1.9, -0.8, 0.15, 0.6, { tint: 0x6d6f55 }); }
  _truck(p) {
    const g = 0x5c6344, k = 0x2a2b26, w = (x, z) => { p.geo(this._tyre ||= boxUV(tube(0.46, 0.46, 0.3, 16).rotateY(Math.PI / 2), 1), 'metal', x, 0.42, z, { tint: 0x23221f }); p.geo(this._hub ||= boxUV(tube(0.22, 0.22, 0.33, 10).rotateY(Math.PI / 2), 1), 'metal', x, 0.42, z, { tint: g }); }; for (const x of [-0.95, 0.95]) for (const z of [-2.2, 1.1, 2.1]) w(x, z);
    p.solid('metal', 1.9, 0.2, 6.2, 0, 0.72, 0.1, { tint: k }); p.solid('metal', 1.9, 0.75, 1.3, 0, 1.15, -2.6, { tint: g, c: 0.12 }); p.solid('metal', 2, 1.45, 1.2, 0, 1.55, -1.4, { tint: g, c: 0.1 }); p.solid('metal', 1.7, 0.5, 0.04, 0, 1.85, -2.02, { tint: 0x1a2226, ghost: true }); for (const x of [-1, 1]) p.solid('metal', 0.05, 0.45, 0.8, x * 1.0, 1.85, -1.4, { tint: 0x1a2226, ghost: true }); p.solid('wood', 2.1, 0.12, 3.9, 0, 0.92, 1.3, { tint: 0x7f735c }); p.solid('cloth', 2.1, 1.5, 3.8, 0, 1.75, 1.3, { tint: 0x5b5f45, c: 0.28, uv: 0.8 }); for (const x of [-0.7, 0.7]) p.solid('metal', 0.24, 0.24, 0.06, x, 1.1, -3.27, { tint: 0xd8cfae, ghost: true });
  }
  _barrels(p) { const n = 2 + (this.R() * 3 | 0); for (let i = 0; i < n; i++) { const x = i * 0.66, z = (this.R() - 0.5) * 0.5; this._drum ||= boxUV(merge([tube(0.29, 0.29, 0.88, 14).rotateX(Math.PI / 2), tube(0.305, 0.305, 0.03, 14).rotateX(Math.PI / 2).translate(0, 0.15, 0), tube(0.305, 0.305, 0.03, 14).rotateX(Math.PI / 2).translate(0, -0.15, 0)]), 1); p.geo(this._drum, 'metal', x, 0.42, z, { tint: [0x4c5a3c, 0x7a3b28, 0x3d4a52][i % 3] }); const c = p.pt(x, 0.42, z); this.world.addBox(c.x, c.y, c.z, 0.26, 0.44, 0.26, null, { kind: 'metal' }); } }

  *_noMansLand(craters) {
    const R = this.R, T = this.terrain, B = this.batch, H = T.height;
    // Wire belts
    const wg = new THREE.BufferGeometry(), v = [], u = [], nn = []; for (const [a, b] of [[-0.45, 0.45], [0.45, -0.45]]) { const y = 0.95; for (const [x, yy, z, s, t] of [[-2, 0, a, 0, 0], [2, 0, a, 2, 0], [2, y, b, 2, 1], [-2, 0, a, 0, 0], [2, y, b, 2, 1], [-2, y, b, 0, 1]]) { v.push(x, yy, z); u.push(s, t); nn.push(0, 0.8, 0.6); } } wg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
    for (const s of [1, -1]) for (const row of [44, 49]) for (let x = -112; x < 112; x += 3.9) { if (R() < 0.24 || Math.abs(Math.abs(x) - 29) < 7) continue; const z = s * (row + Math.sin(x * 0.12) * 2), y = H(x, z); M.compose(P.set(x, y - 0.05, z), Q.setFromEuler(E.set((R() - 0.5) * 0.2, (R() - 0.5) * 0.3, (H(x + 2, z) - H(x - 2, z)) * 0.22)), S1); B.add(wg, M, 'wire'); M.compose(P.set(x - 1.9, y + 0.45, z), Q.setFromEuler(E.set((R() - 0.5) * 0.4, 0, (R() - 0.5) * 0.4)), S1); B.add(this._post ||= boxUV(cbox(0.07, 1.3, 0.07, 0.01), 1), M, 'wood', 0x6b6054); }
    // Tank traps
    const beam = boxUV(cbox(0.16, 2.2, 0.16, 0.02), 1); for (let i = 0; i < 34; i++) { const x = lerp(-115, 115, R()), z = (R() < 0.5 ? 1 : -1) * lerp(20, 40, R()), y = H(x, z), ry = R() * 6; for (const [a, b] of [[0.9, 0], [-0.9, 0.4], [0.2, 0.95]]) { Q.setFromEuler(E.set(a, ry + b, b)); M.compose(P.set(x, y + 0.6, z), Q, S1); B.add(beam, M, 'metal', 0x6b4a36); this.world.addBox(x, y + 0.6, z, 0.09, 1.1, 0.09, Q.clone(), { kind: 'metal' }); } this.cover.push({ x, z, r: 0 }); }
    yield {};
    // Shattered trees
    for (let i = 0; i < 190; i++) { const near = i < 46, x = near ? lerp(-118, 118, R()) : (R() < 0.5 ? -1 : 1) * lerp(108, 194, R()), z = near ? lerp(-52, 52, R()) : lerp(-330, 330, R()); if (T.trench(x, z).d < 4 || Math.hypot(x - 8, z) < 9 || (!near && T.mask[(Math.round(z) + HZ) * (HX * 2 + 1) + Math.round(x) + HX])) continue; this._tree(x, z, R() * 1.0 + 0.7, near); if (i % 20 === 0) yield {}; }
    // Reeds and dead grass along the ravines and flanks
    const rg = new THREE.BufferGeometry(), rv = [], ru = [], rn = []; for (const a of [0, 1.05, 2.1]) { const c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5; for (const [k, y, p, q] of [[-1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 1], [-1, 0, 0, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) { rv.push(c * k, y, s * k); ru.push(p, q); rn.push(0, 1, 0); } } rg.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rg.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3)); this._tuft = rg;
    for (let i = 0; i < this.quality.reeds; i++) { const flank = R() < 0.5, x = flank ? (R() < 0.5 ? -1 : 1) * lerp(103, 194, R()) : lerp(-130, 130, R()), z = flank ? lerp(-325, 325, R()) : (R() < 0.5 ? -1 : 1) * lerp(112, 280, R()); if (noise(x * 0.08, z * 0.08, 4) < 0.4 || T.trench(x, z).d < 3 || T.mask[(Math.round(z) + HZ) * (HX * 2 + 1) + Math.round(x) + HX]) continue; const k = 0.5 + R() * 0.8; M.compose(P.set(x, H(x, z) - 0.05, z), Q.setFromEuler(E.set(0, R() * 6, 0)), S1.set(k * 1.3, k, k * 1.3)); B.add(rg, M, 'reed', R() < 0.5 ? 0xcfc49a : 0xa9b088); if (i % 250 === 0) yield {}; } S1.setScalar(1);
    // The farmhouse: the last walls standing in the middle
    const f = new Site(this, 8, 0, 0.35); const st = (w, h, d, x, y, z, ry = 0) => f.solid('concrete', w, h, d, x, y, z, { ry, tint: 0xb59a86, uv: 0.7 }); st(5.5, 3.4, 0.4, -1.5, 1.4, -4); st(1.2, 1.1, 0.4, 2.6, 0.3, -4); st(0.4, 2.6, 3, -4.1, 1, -2.6); st(0.4, 4.6, 2.2, -4.1, 2, 2.9); st(3.4, 1.2, 0.4, -2.2, 0.3, 4); st(1.4, 5.8, 1.2, 1.2, 2.6, 3.8); st(0.4, 1.9, 3.4, 4, 0.6, 1.4); f.solid('wood', 5, 0.18, 0.2, -1, 2.4, 0, { rz: 0.42, tint: 0x4b4034 }); f.solid('wood', 4.4, 0.18, 0.2, 0.5, 1.4, 1.2, { rz: -0.35, ry: 0.5, tint: 0x4b4034 }); for (let i = 0; i < 26; i++) { const a = R() * 6.28, d = 1 + R() * 5.5; f.solid('concrete', 0.3 + R() * 0.7, 0.2 + R() * 0.35, 0.3 + R() * 0.5, Math.cos(a) * d, 0.08, Math.sin(a) * d, { ry: R() * 3, rx: (R() - 0.5) * 0.7, tint: 0xa68e7c, ghost: i > 9 }); } T.protect(8, 0, 6); this.cover.push({ x: 6, z: 2, r: 0 }, { x: 6, z: -2, r: 0 });
    for (const c of craters) if (Math.abs(c.z) < 42 && c.r > 2.4) this.cover.push({ x: c.x, z: c.z, r: 0 }); this.wrecks = [[-52, 14, 0.7], [58, -12, 3.6], [-14, -26, 2.4], [30, 27, 5.4]];
  }
  /** A bent trunk with tapering limbs. Burnt ones end in splinters. */
  _tree(x, z, k, burnt) {
    const R = this.R, y = this.height(x, z), h = (burnt ? 2.5 + R() * 4 : 5 + R() * 5) * k, col = burnt ? 0x40372f : 0x675a4b, r0 = (0.11 + h * 0.018) * 1.35, Pp = [], N = [], U = [], I = [], up = V(0, 1, 0), a1 = V(), b1 = V(), t1 = V();
    const limb = (p, d, len, r, sides, rings, depth) => { const base = Pp.length / 3, at = p.clone(), dir = d.clone(), pts = []; for (let i = 0; i <= rings; i++) { const f = i / rings, rr = r * (1 - f * (burnt && !depth ? 0.5 : 0.82)); a1.crossVectors(dir, Math.abs(dir.y) > 0.9 ? t1.set(1, 0, 0) : up).normalize(); b1.crossVectors(dir, a1); for (let s = 0; s <= sides; s++) { const an = s / sides * 6.2832, c = Math.cos(an), q = Math.sin(an), w = rr * (1 + (i || depth ? 0 : 0.5) + (s % sides % 2 ? 0.14 : -0.06)), sp = i === rings && burnt ? (s % sides % 2) * r * 2.2 : 0; Pp.push(at.x + (a1.x * c + b1.x * q) * w + dir.x * sp, at.y + (a1.y * c + b1.y * q) * w + dir.y * sp, at.z + (a1.z * c + b1.z * q) * w + dir.z * sp); N.push(a1.x * c + b1.x * q, a1.y * c + b1.y * q, a1.z * c + b1.z * q); U.push(f * len * 0.5, s / sides * 0.5); if (i && s) { const k0 = base + (i - 1) * (sides + 1) + s - 1, k1 = k0 + sides + 1; I.push(k0, k0 + 1, k1, k0 + 1, k1 + 1, k1); } } pts.push([at.clone(), dir.clone(), rr]); at.addScaledVector(dir, len / rings); dir.x += (R() - 0.5) * 0.34; dir.z += (R() - 0.5) * 0.34; dir.y += depth ? 0.12 : 0; dir.normalize(); } return pts; };
    const tr = limb(V(0, -0.3, 0), V((R() - 0.5) * 0.25, 1, (R() - 0.5) * 0.25).normalize(), h, r0, 7, 5, 0), n = burnt ? 1 + (R() * 3 | 0) : 7 + (R() * 4 | 0);
    for (let i = 0; i < n; i++) { const [p, d, rr] = tr[2 + (R() * 4 | 0)], a = R() * 6.28, e = 0.35 + R() * 0.5, l = (0.8 + R() * 1.6) * k, q = limb(p, V(Math.cos(a), e, Math.sin(a)).addScaledVector(d, 0.3).normalize(), l, rr * 0.55, 4, 3, 1); if (!burnt || R() < 0.5) for (let m = 0; m < 2; m++) { const [p2, d2, r2] = q[1 + m], b = a + (R() - 0.5) * 2.4; limb(p2, V(Math.cos(b), 0.5 + R() * 0.5, Math.sin(b)).addScaledVector(d2, 0.6).normalize(), l * 0.55, r2 * 0.6, 3, 2, 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); this.batch.add(g, new THREE.Matrix4().makeTranslation(x, y, z), 'wood', col); this.world.addBox(x, y + h * 0.4, z, r0 * 0.75, h * 0.5, r0 * 0.75, null, { kind: 'wood' });
  }
  /** Everything a shelled field is littered with. */
  *_clutter() {
    const R = this.R, T = this.terrain, B = this.batch, rock = [0, 1, 2].map((k) => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 0.72 + noise(p.getX(i) * 1.7 + k * 9 + 20, p.getY(i) * 1.7 + 20, p.getZ(i) * 2 | 0) * 0.5; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f * 0.9); } g.computeVertexNormals(); return boxUV(g, 0.4); }), plank = boxUV(new THREE.BoxGeometry(1.5, 0.045, 0.17), 0.6), bag = boxUV(cbox(0.56, 0.18, 0.34, 0.075), 1.4), lid = boxUV(new THREE.SphereGeometry(0.15, 10, 5, 0, 6.283, 0, 1.5).scale(1, 0.78, 1.12), 3), shell = boxUV(new THREE.CylinderGeometry(0.05, 0.055, 0.42, 9), 2), tuft = this._tuft; let n = 0;
    const put = (g, mat, x, z, s, tint, o = {}) => { const y = T.base(x, z); M.compose(P.set(x, y + (o.y || 0), z), Q.setFromEuler(E.set(o.rx || (R() - 0.5) * 0.4, R() * 6.28, o.rz || (R() - 0.5) * 0.4)), S1.setScalar(s)); if (o.sy) { S1.y *= o.sy; M.compose(P, Q, S1); } B.add(g, M, mat, tint); S1.setScalar(1); };
    for (let i = 0; i < 2500; i++) { const x = lerp(-128, 128, R()), z = (R() < 0.5 ? -1 : 1) * lerp(0, 190, Math.pow(R(), 0.8)), f = T.trench(x, z), d = f.seg ? f.d - f.half : 9; if (d < 0.55 || Math.hypot(x - 8, z) < 6 || (T.mask[(Math.round(z) + HZ) * (HX * 2 + 1) + Math.round(x) + HX] && d > 3)) continue; const q = R(), clump = noise(x * 0.09 + 7, z * 0.09 + 7, 14); if (q < 0.3) put(rock[i % 3], 'concrete', x, z, 0.05 + R() * R() * 0.34, [0x8d8276, 0x766b60, 0x9a8c7c][i % 3]); else if (q < 0.38) put(plank, 'wood', x, z, 0.6 + R() * 0.6, 0x766a5c, { y: 0.05, rx: (R() - 0.5) * 0.2, rz: (R() - 0.5) * 0.3 }); else if (q < 0.43) put(bag, 'bag', x, z, 1, 0xb5a88f, { y: 0.06 }); else if (q < 0.46) put(lid, 'metal', x, z, 1, 0x5b6044, { rx: R() * 2.5 }); else if (q < 0.5) put(shell, 'metal', x, z, 1, 0xb98f45, { rz: 1.5, y: 0.04 }); else if (clump > 0.42) put(tuft, 'reed', x, z, 0.35 + R() * 0.5, [0xb7a578, 0x9a9468, 0x8b7d58][i % 3], { rx: 0.01, rz: 0.01, y: -0.03, sy: 0.6 + R() * 0.5 }); if (++n % 200 === 0) yield {}; }
    // Ladders and lanterns in the fire trenches, fires in the wrecks
    for (const s of T.segs) { if (s.kind !== 'front' || R() < 0.35) continue; const sg = s.team ? -1 : 1, sd = s.dx * sg < 0 ? 1 : -1, nx = -s.dz * sd, nz = s.dx * sd, t = s.len * (0.12 + R() * 0.1), x = s.ax + s.dx * t, z = s.az + s.dz * t, y = T.base(x, z), yaw = Math.atan2(-s.dz, s.dx), st = new Site(this, x, z, yaw, y); void sd; if (R() < 0.55) for (const w of [-1, 1]) { const g = boxUV(new THREE.BoxGeometry(0.07, 2.3, 0.05), 1); const lx = x + s.dx * w * 0.22 - nx * (s.half - 0.34), lz = z + s.dz * w * 0.22 - nz * (s.half - 0.34); M.compose(P.set(lx, y - 0.68, lz), Q.setFromAxisAngle(V(s.dx, 0, s.dz), 0.22 * -sd * (nz * 0 + 1) * -1), S1); B.add(g, M, 'wood', 0xa08d72); if (w > 0) for (let k = 0; k < 6; k++) { const g2 = boxUV(new THREE.BoxGeometry(0.48, 0.05, 0.05), 1), h = -1.55 + k * 0.34, lean = (h + 0.68) * 0.22; M.compose(P.set(x - nx * (s.half - 0.34 + lean), y + h, z - nz * (s.half - 0.34 + lean)), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), S1); B.add(g2, M, 'wood', 0xa08d72); } } else { const lx = x - nx * (s.half - 0.16), lz = z - nz * (s.half - 0.16), sl = new Site(this, lx, lz, yaw, y); sl.geo(boxUV(cbox(0.13, 0.03, 0.13, 0.01), 2), 'metal', 0, -0.12, 0, { tint: 0x3a3833 }); sl.geo(boxUV(new THREE.CylinderGeometry(0.035, 0.035, 0.11, 8), 2), 'lamp', 0, -0.2, 0); sl.geo(boxUV(cbox(0.12, 0.03, 0.12, 0.01), 2), 'metal', 0, -0.27, 0, { tint: 0x3a3833 }); this.lamps.push(V(lx + nx * 0.2, y - 0.2, lz + nz * 0.2)); this.glows.push(V(lx, y - 0.2, lz)); } }
    for (const [x, z] of this.wrecks.slice(0, 3)) this.fires.push({ p: V(x, T.base(x, z) + 1.5, z), k: 1.5 }); for (const s of [1, -1]) for (const [x, z] of [[-20, 171], [22, 173], [-44, 192]]) { const st = new Site(this, x * s, far(z) * s, 0); st.solid('metal', 0.56, 0.8, 0.56, 0, 0.4, 0, { tint: 0x5a4436, c: 0.16 }); this.fires.push({ p: st.pt(0, 0.95, 0), k: 0.7 }); }
  }

  _water(craters) {
    const m = new THREE.MeshStandardMaterial({ color: 0x2b2620, roughness: 0.4, metalness: 0, transparent: true, opacity: 0.86, envMapIntensity: 0.9, normalMap: TEX.mud.normal, normalScale: new THREE.Vector2(0.08, 0.08) }), list = []; this.waterMat = m;
    for (const c of craters) { if (c.r < 2.2) continue; const y = Math.min(this.terrain.base(c.x, c.z) + c.d * 0.32); list.push(new THREE.CircleGeometry(c.r * 0.78, 14).rotateX(-Math.PI / 2).translate(c.x, y, c.z)); }
    for (const s of this.streams) for (let i = 1; i < s.pts.length - 2; i++) { const [ax, az, da] = s.pts[i], [bx, bz, db] = s.pts[i + 1], l = Math.hypot(bx - ax, bz - az), g = new THREE.PlaneGeometry(6.4, l + 2, 1, 6).rotateX(-Math.PI / 2), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, lerp(-da, -db, p.getZ(k) / l + 0.5) + 0.22); g.rotateY(Math.atan2(bx - ax, bz - az)).translate((ax + bx) / 2, 0, (az + bz) / 2); list.push(g); }
    const w = new THREE.Mesh(merge(list), m); w.receiveShadow = true; this.group.add(w);
  }
  /** Walk graph: trench floors, plus the yard behind them. */
  _graph() {
    const N = this.nodes, add = (x, z, y, team, tag) => { N.push({ x, y, z, team, tag, e: [] }); return N.length - 1; }, link = (a, b) => { if (a === b || N[a].e.some((q) => q.n === b)) return; const d = Math.hypot(N[a].x - N[b].x, N[a].z - N[b].z); N[a].e.push({ n: b, d }); N[b].e.push({ n: a, d }); };
    for (const s of this.terrain.segs) { const n = Math.max(2, Math.ceil(s.len / 4) + 1); let prev = -1; for (let i = 0; i < n; i++) { const t = i / (n - 1), x = lerp(s.ax, s.bx, t), z = lerp(s.az, s.bz, t); let id = N.findIndex((q) => Math.hypot(q.x - x, q.z - z) < 0.6); if (id < 0) id = add(x, z, this.height(x, z), s.team, s.kind); if (prev >= 0) link(prev, id); prev = id; } }
    for (let team = 0; team < 2; team++) {
      const s = TEAM[team].s, y = {}, mk = (k, x, z, inside) => (y[k] = add(x * s, far(z) * s, inside ? this.bases[team].inside.y + 0.05 : this.height(x * s, far(z) * s), team, 'yard')); mk('a', -34, 150); mk('b', 34, 150); mk('m', 0, 152); mk('c', -34, 182); mk('d', 34, 188); mk('e', 0, 205); mk('l', -14, 214); mk('r', 14, 215); mk('f', 0, 214); mk('g', 0, 219, 1); mk('h', 0, 224.6, 1); mk('t', -4.4, 222, 1);
      for (const [p, q] of ['am', 'bm', 'ac', 'bd', 'ce', 'de', 'ef', 'fg', 'gh', 'gt', 'lf', 'rf', 'cl', 'dr', 'me']) link(y[p], y[q]); for (const [x, k] of [[-34, 'a'], [34, 'b']]) { const i = N.findIndex((q) => q.team === team && Math.hypot(q.x - x * s, q.z - 187 * s) < 1); if (i >= 0) link(i, y[k]); } this.bases[team].yard = y;
    }
  }
  nearestNode(x, z, team = -1) { let b = -1, bd = 1e9; for (let i = 0; i < this.nodes.length; i++) { const n = this.nodes[i]; if (team >= 0 && n.team !== team) continue; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  path(a, b) { // A*
    const N = this.nodes, open = [a], g = new Map([[a, 0]]), from = new Map(), closed = new Set(), h = (i) => Math.hypot(N[i].x - N[b].x, N[i].z - N[b].z); const f = new Map([[a, h(a)]]);
    while (open.length) { let k = 0; for (let i = 1; i < open.length; i++) if (f.get(open[i]) < f.get(open[k])) k = i; const c = open.splice(k, 1)[0]; if (c === b) { const out = [b]; let q = b; while (from.has(q)) out.push((q = from.get(q))); return out.reverse(); } closed.add(c); for (const e of N[c].e) { if (closed.has(e.n)) continue; const t = g.get(c) + e.d; if (t < (g.get(e.n) ?? 1e9)) { from.set(e.n, c); g.set(e.n, t); f.set(e.n, t + h(e.n)); if (!open.includes(e.n)) open.push(e.n); } } } return null;
  }

  update(dt, t, cam) {
    for (const d of this.doors) d.update(dt); if (this.waterMat) { this.waterMat.normalMap.offset; }
    if (((this._f || 0) & 7) === 0) this.terrain.lod(cam, far0(this.quality.propDist)); this.deco?.forEach((f) => f(dt, t, cam));
    const far = this.quality.propDist; if (((this._f = (this._f || 0) + 1) & 15) === 0) for (const m of this.batch.meshes) { const c = m.userData.center, k = m.userData.mat, d = Math.hypot(c.x - cam.x, c.z - cam.z) + Math.max(0, cam.y - 40) * 0.2, small = k === 'reed' || k === 'wire'; m.visible = !m.userData.gone && d < (small ? far * 0.6 : k === 'bag' || k === 'wood' ? far : far * 1.8) + 50; }
  }
}
const P2 = V(), far0 = (k) => 30 + k * 0.5;
export const lampGeo = () => (lampGeo.g ||= boxUV(cbox(0.5, 0.06, 0.12, 0.01), 1));

/** Steel sliding door worked by big buttons inside and out. Closed doors keep shells and bullets out. */
export class BlastDoor {
  constructor(map, st, x, z, w, h, t) {
    this.map = map; this.st = st; this.open = 1; this.target = 1; this.w = w; this.x = x; this.z = z - t * 0.5 - 0.09; this.h = h; this.sound = null; const g = merge([paint(cbox(w + 0.3, h + 0.1, 0.13, 0.02), 0x59604f), ...[-0.6, 0, 0.6].map((y) => paint(cbox(w + 0.2, 0.1, 0.05, 0.01).translate(0, y, -0.08), 0x3f463a)), ...[-1, 1].map((s) => paint(cbox(0.12, h, 0.05, 0.01).translate(s * w * 0.42, 0, -0.08), 0x3f463a))]); boxUV(g, 1);
    this.mesh = new THREE.Mesh(g, map.mats.metal); this.mesh.castShadow = this.mesh.receiveShadow = true; map.group.add(this.mesh); this.box = map.world.addBox(0, -99, 0, w / 2 + 0.15, h / 2, 0.08, st.q, { kind: 'metal' });
    this.buttons = [[x + w / 2 + 0.45, 0.82, z - t / 2 - 0.05, -1], [x - w / 2 - 0.4, 0.82, z + t / 2 + 0.05, 1]].map(([bx, by, bz, s]) => ({ pos: st.pt(bx, by, bz), n: V(0, 0, s).applyQuaternion(st.q) })); this.center = st.pt(x, h / 2, z); this._place();
  }
  toggle() { this.target = this.target ? 0 : 1; }
  _place() { const p = this.st.pt(this.x - this.open * (this.w + 0.35), this.h / 2 + 0.02, this.z); this.mesh.position.copy(p); this.mesh.quaternion.copy(this.st.q); this.map.world.move(this.box, p.x, p.y, p.z, this.st.q); }
  update(dt) { if (this.open === this.target) return; const s = Math.sign(this.target - this.open); this.open = Math.min(1, Math.max(0, this.open + s * dt * 0.9)); this._place(); }
}
export { HX, HZ, far, Screen, Site, TEAM };
