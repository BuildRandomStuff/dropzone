import * as THREE from 'three';
import { cbox, tube, merge, paint, boxUV } from './geo.js';
import { canvas, TEX } from './textures.js';
import { FONT } from './ui.js';
import { V, clamp, damp } from './util.js';

// Everything you see and touch inside a vehicle: dials, switches, lamps, control sticks, head-up display and gun sight.
// One picture holds every dial face and letter, and every kind of moving part is drawn in one go, so a full cockpit costs about eight draws.

const a = V(), b = V(), c = V(), q = new THREE.Quaternion(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), E = new THREE.Euler(), ONE = V(1, 1, 1), COL = new THREE.Color();
const CH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-+/%:<>()*#!?\'&=,_', FACES = ['speed', 'alt', 'rpm', 'temp', 'fuel', 'oil', 'hdg', 'vsi', 'mach', 'torque', 'volt', 'clock'];
const TITLE = { speed: 'KM/H', alt: 'ALT M', rpm: 'RPM', temp: 'TEMP', fuel: 'FUEL', oil: 'OIL', hdg: 'N', vsi: 'CLIMB', mach: 'MACH', torque: 'TORQUE', volt: 'VOLT', clock: 'TIME' }, RANGE = { speed: [0, 8], alt: [0, 10], rpm: [0, 10], temp: [0, 6], fuel: [0, 4], oil: [0, 6], vsi: [-4, 4], mach: [0, 10], torque: [0, 12], volt: [0, 6], clock: [0, 12] };
const SWEEP = 2.36; // a needle turns this far either way from straight up
let atlas = null;
function picture() {
  if (atlas) return atlas; const k = canvas(1024, 1024), g = k.getContext('2d'); g.clearRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
  FACES.forEach((id, i) => { const x = (i % 4) * 256 + 128, y = (i >> 2) * 256 + 128; g.fillStyle = '#0a0b0c'; g.beginPath(); g.arc(x, y, 126, 0, 7); g.fill(); g.strokeStyle = '#54585a'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, 121, 0, 7); g.stroke(); const full = id === 'hdg', R = RANGE[id] || [0, 36], n = full ? 36 : (R[1] - R[0]) * 5, big = full ? 3 : 5;
    for (let j = 0; j <= (full ? n - 1 : n); j++) { const t = full ? j / n * Math.PI * 2 : -SWEEP + (j / n) * SWEEP * 2, main = j % big === 0, hot = (id === 'temp' || id === 'torque' || id === 'oil') && j / n > 0.82; g.strokeStyle = hot ? '#ff4a30' : '#eef0e6'; g.lineWidth = main ? 6 : 3; g.beginPath(); g.moveTo(x + Math.sin(t) * 112, y - Math.cos(t) * 112); g.lineTo(x + Math.sin(t) * (main ? 92 : 101), y - Math.cos(t) * (main ? 92 : 101)); g.stroke(); if (main) { g.fillStyle = '#eef0e6'; g.font = `700 24px ${FONT}`; const s = full ? ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][j / 3] : String(R[0] + j / big); g.fillText(s, x + Math.sin(t) * 72, y - Math.cos(t) * 72); } }
    if (!full) { g.font = `700 20px ${FONT}`; g.fillStyle = '#9fb0a2'; g.fillText(TITLE[id], x, y + 42); } });
  for (let i = 0; i < CH.length; i++) { const x = (i % 16) * 64 + 32, y = 768 + (i >> 4) * 64 + 32; g.fillStyle = '#fff'; g.font = `700 50px ${FONT}`; g.fillText(CH[i], x, y + 3); }
  g.fillStyle = '#fff'; g.fillRect(900, 964, 120, 56); // plain white, for lines
  atlas = new THREE.CanvasTexture(k); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; return atlas;
}
const WHITE = [960 / 1024, 1 - 992 / 1024];
const uvOf = (ch) => { const i = Math.max(0, CH.indexOf(ch)), x = (i % 16) * 64, y = 768 + (i >> 4) * 64; return [(x + 13) / 1024, 1 - (y + 62) / 1024, (x + 51) / 1024, 1 - (y + 2) / 1024]; };
/** Flat quads that share the picture above. */
class Quads {
  constructor() { this.p = []; this.u = []; this.c = []; this.i = []; }
  quad(m, x, y, w, h, uv, col, z = 0) { const n = this.p.length / 3; COL.set(col); for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { a.set(x + sx * w / 2, y + sy * h / 2, z).applyMatrix4(m); this.p.push(a.x, a.y, a.z); this.u.push(uv[sx < 0 ? 0 : 2], uv[sy < 0 ? 1 : 3]); this.c.push(COL.r, COL.g, COL.b); } this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); return n; }
  line(m, x0, y0, x1, y1, t, col, z = 0) { const l = Math.hypot(x1 - x0, y1 - y0), n = this.p.length / 3, nx = -(y1 - y0) / l * t / 2, ny = (x1 - x0) / l * t / 2; COL.set(col); for (const [x, y] of [[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]]) { a.set(x, y, z).applyMatrix4(m); this.p.push(a.x, a.y, a.z); this.u.push(...WHITE); this.c.push(COL.r, COL.g, COL.b); } this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  text(m, s, x, y, h, col, al = 0, z = 0) { const w = h * 0.62, x0 = x - (al + 1) / 2 * w * s.length; for (let i = 0; i < s.length; i++) this.quad(m, x0 + (i + 0.5) * w, y, w, h, uvOf(s[i]), col, z); return s.length; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}
const flat = (o = {}) => new THREE.MeshBasicMaterial({ map: picture(), vertexColors: true, transparent: true, toneMapped: true, fog: false, side: THREE.DoubleSide, ...o });
/** Letters that change: each field keeps its own run of quads and only touches them when the words change. */
class Fields {
  constructor() { this.q = new Quads(); this.f = []; }
  add(m, x, y, h, n, col, al, get, z = 0) { const v = this.q.p.length / 3; this.q.text(m, ' '.repeat(n), x, y, h, col, al, z); this.f.push({ v, n, get, al, s: '' }); }
  build(mat) { if (!this.f.length) return null; this.mesh = new THREE.Mesh(this.q.geo(), mat); this.mesh.frustumCulled = false; return this.mesh; }
  tick() { if (!this.mesh) return; const uv = this.mesh.geometry.attributes.uv; let ch = false; for (const f of this.f) { let s = String(f.get() ?? '').slice(0, f.n); s = f.al > 0 ? s.padStart(f.n) : f.al < 0 ? s.padEnd(f.n) : s.padStart((f.n + s.length) >> 1).padEnd(f.n); if (s === f.s) continue; for (let i = 0; i < f.n; i++) if (s[i] !== f.s[i]) { const u = uvOf(s[i]), k = f.v + i * 4; uv.setXY(k, u[0], u[1]); uv.setXY(k + 1, u[2], u[1]); uv.setXY(k + 2, u[2], u[3]); uv.setXY(k + 3, u[0], u[3]); } f.s = s; ch = true; } if (ch) uv.needsUpdate = true; }
}

const RUB = 0x131415, STEEL = 0x8d9196, RED = 0xb3241a;
/** A control column: rubber boot, shaft, shaped handle with finger grooves, trigger, thumb button and hat switch. */
export function stickGeo(o = {}) {
  const L = [], P = (g, k) => L.push(paint(g, k)), up = (g) => g.rotateX(-Math.PI / 2), h = o.h || 0.1; for (let i = 0; i < 5; i++) P(up(tube(0.05 - i * 0.0075, 0.053 - i * 0.0075, 0.012, 18)).translate(0, 0.008 + i * 0.011, 0), i % 2 ? 0x1b1c1d : RUB);
  P(up(tube(0.0085, 0.0085, h, 10)).translate(0, 0.05 + h / 2, 0), STEEL); P(up(tube(0.014, 0.014, 0.014, 12)).translate(0, 0.055 + h, 0), 0x2a2c2e); const y = 0.06 + h;
  if (o.bar) { P(tube(0.016, 0.016, 0.2, 14).rotateY(Math.PI / 2).translate(0, y + 0.03, 0), RUB); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) P(tube(0.0178, 0.0178, 0.004, 14).rotateY(Math.PI / 2).translate(s * (0.028 + i * 0.008), y + 0.03, 0), 0x202224); P(cbox(0.034, 0.05, 0.034, 0.008).translate(0, y + 0.014, 0), 0x2c2f31); for (const s of [-1, 1]) P(new THREE.SphereGeometry(0.0165, 12, 8).translate(s * 0.1, y + 0.03, 0), 0x2c2f31); P(up(tube(0.008, 0.008, 0.008, 12)).translate(0, y + 0.042, 0), RED); return boxUV(merge(L), 6); }
  const prof = [[0.0, 0], [0.024, 0.0], [0.0255, 0.008], [0.019, 0.02], [0.0185, 0.032], [0.0212, 0.041], [0.0182, 0.05], [0.0208, 0.06], [0.0178, 0.069], [0.0204, 0.079], [0.0186, 0.09], [0.0235, 0.103], [0.0265, 0.118], [0.0262, 0.13], [0.021, 0.14], [0, 0.143]], g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 18).scale(0.86, 1, 1.12), t = (x) => x.rotateX(-0.2).translate(0, y, 0);
  P(t(g), 0x1a1b1d); P(t(cbox(0.044, 0.01, 0.05, 0.004).translate(0.004, 0.006, 0.004)), 0x232527); P(t(cbox(0.009, 0.032, 0.012, 0.003).rotateX(0.25).translate(0, 0.098, -0.028)), 0x3a3d40); P(t(cbox(0.03, 0.008, 0.02, 0.003).translate(0, 0.116, -0.024)), 0x1a1b1d); P(t(up(tube(0.0062, 0.0062, 0.008, 12)).translate(-0.011, 0.144, -0.004)), RED); P(t(up(tube(0.0085, 0.0085, 0.004, 12)).translate(0.009, 0.143, 0.002)), 0x0c0d0e); P(t(up(tube(0.005, 0.0035, 0.009, 8)).translate(0.009, 0.149, 0.002)), 0x55595c); P(t(cbox(0.005, 0.012, 0.009, 0.002).translate(o.left ? 0.0225 : -0.0225, 0.11, 0.004)), 0xc9a13a); return boxUV(merge(L), 6);
}
/** Where a hand sits on that handle, measured from the pivot. */
export const GRIP = (h = 0.1, bar) => (bar ? V(0, 0.09 + h, 0) : V(0, 0.118 + h, -0.012));

const batGeo = () => (batGeo.g ||= boxUV(merge([paint(new THREE.CylinderGeometry(0.0021, 0.0034, 0.0165, 8).translate(0, 0.0083, 0), 0xc3c8cb), paint(new THREE.SphereGeometry(0.0031, 8, 6).translate(0, 0.0165, 0), 0xe6e9ea)]), 20));
const needleGeo = () => (needleGeo.g ||= (() => { const s = new THREE.Shape([new THREE.Vector2(-0.05, -0.2), new THREE.Vector2(0.05, -0.2), new THREE.Vector2(0.022, 0.78), new THREE.Vector2(0, 0.84), new THREE.Vector2(-0.022, 0.78)]); return merge([new THREE.ShapeGeometry(s), new THREE.CircleGeometry(0.12, 12).translate(0, 0, 0.004)]); })());
const lampGeo = () => (lampGeo.g ||= new THREE.CylinderGeometry(0.72, 1, 0.7, 12).rotateX(Math.PI / 2).translate(0, 0, 0.35));
const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = n; m.frustumCulled = false; return m; };

/**
 * Builds a cockpit from a list of panels. Every position is measured from the pilot's eyes.
 * Panel coordinates are centimetre-sized: u goes right, v goes up, and the face looks back at you.
 */
export class Cockpit {
  constructor(g, parent) { this.g = g; this.root = new THREE.Group(); parent.add(this.root); this.parts = []; this.q = new Quads(); this.txt = new Fields(); this.dials = []; this.sw = []; this.lamps = []; this.glow = 0; this.t = 0; this.by = {}; }
  add(geo, col) { this.parts.push(paint(geo, col)); return this; }
  /** A metal plate with a raised rim and a screw in each corner. */
  panel(x, y, z, rx, ry, w, h, col = 0x26292b, o = {}) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, o.rz || 0, 'YXZ')).setPosition(x, y, z); m.scr = []; const P = (g, k) => this.parts.push(paint(g.applyMatrix4(m), k)); if (o.bare) return m; P(cbox(w, h, 0.02, 0.004).translate(0, 0, -0.0105), col); const r = 0.006; for (const s of [-1, 1]) { P(cbox(w + r * 2, r * 1.6, 0.03, 0.003).translate(0, s * (h / 2 + r * 0.4), -0.008), 0x17191a); P(cbox(r * 1.6, h + r * 2, 0.03, 0.003).translate(s * (w / 2 + r * 0.4), 0, -0.008), 0x17191a); for (const t of [-1, 1]) P(new THREE.CylinderGeometry(0.0032, 0.0032, 0.002, 8).rotateX(Math.PI / 2).translate(s * (w / 2 - 0.007), t * (h / 2 - 0.007), 0.0003), 0x6d7174); } return m;
  }
  label(m, s, u, v, h = 0.0066, col = 0xe4e8da, al = 0) { h = Math.min(h * 1.32, Math.max(h, 0.043 / (s.length * 0.62))); this.q.text(m, s, u, v, h, col, al, 0.0012); return this; }
  dial(m, u, v, r, face, get) { const i = FACES.indexOf(face), x = (i % 4) / 4, y = 1 - ((i >> 2) + 1) / 4; this.q.quad(m, u, v, r * 2, r * 2, [x, y, x + 0.25, y + 0.25], 0xffffff, 0.0016); this.parts.push(paint(new THREE.TorusGeometry(r * 1.03, r * 0.085, 8, 28).translate(u, v, 0.002).applyMatrix4(m), 0x101112)); this.dials.push({ m: m.clone().multiply(M.makeTranslation(u, v, 0.0034)), r, get, full: face === 'hdg', k: 0 }); return this; }
  lamp(m, u, v, col, get, label, r = 0.0042) { this.lamps.push({ m: m.clone().multiply(M.makeTranslation(u, v, 0)).scale(V(r, r, r)), col: new THREE.Color(col), get, on: -1 }); this.parts.push(paint(new THREE.TorusGeometry(r * 1.15, r * 0.3, 6, 14).translate(u, v, 0.001).applyMatrix4(m), 0x0d0e0f)); if (label) this.label(m, label, u, v - r - 0.0068, 0.0056); return this; }
  /** A small toggle switch. `use(on)` runs when it is flipped. A spring switch snaps back. Without `use` it still clicks and lights its lamp. */
  toggle(m, u, v, label, o = {}) {
    this.parts.push(paint(new THREE.CylinderGeometry(0.0064, 0.0068, 0.004, 6).rotateX(Math.PI / 2).translate(u, v, 0.0015).applyMatrix4(m), 0x9a9fa2)); if (o.red) for (const s of [-1, 1]) this.parts.push(paint(cbox(0.0026, 0.026, 0.014, 0.001).translate(u + s * 0.0085, v, 0.006).applyMatrix4(m), 0xb02318));
    this.label(m, label, u, v + 0.0185, 0.0062); if (o.ends) { this.label(m, o.ends[0], u, v - 0.0165, 0.005, 0x8f968a); } const s = { m: m.clone().multiply(M.makeTranslation(u, v, 0.003)), label, on: o.on ?? true, use: o.use, get: o.get, spring: o.spring, k: 0, in: [false, false], cd: 0, pos: V(u, v, 0.012).applyMatrix4(m), key: o.key, say: o.say }; s.k = s.on ? 1 : -1; this.sw.push(s); if (o.id) this.by[o.id] = s; if (!o.nolamp) this.lamp(m, u + 0.0105, v + 0.0085, o.lamp || 0x5dff7a, () => (s.get ? s.get() : s.on) ? 1 : 0, null, 0.0021); return this;
  }
  /** A row of switches: [label, options]. */
  row(m, v, list, gap = 0.036, u0 = -(list.length - 1) / 2 * gap) { list.forEach(([n, o], i) => this.toggle(m, u0 + i * gap, v, n, o)); return this; }
  knob(m, u, v, label, r = 0.008, turn = 0.6) { this.parts.push(paint(new THREE.CylinderGeometry(r * 0.86, r, r * 1.3, 14).rotateX(Math.PI / 2).translate(u, v, r * 0.65).applyMatrix4(m), 0x1a1c1d), paint(cbox(r * 0.22, r * 0.9, r * 0.2, 0.0004).translate(0, r * 0.45, 0).rotateZ(turn).translate(u, v, r * 1.32).applyMatrix4(m), 0xe2e5da)); if (label) this.label(m, label, u, v + r + 0.0066, 0.0056); return this; }
  /** Small square keys, like a radio or a weapons computer. */
  keys(m, u, v, nx, ny, w = 0.011, gap = 0.014, col = 0x3c4144) { for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) this.parts.push(paint(cbox(w, w * 0.8, 0.006, 0.0012).translate(u + (i - (nx - 1) / 2) * gap, v + (j - (ny - 1) / 2) * gap * 0.9, 0.002).applyMatrix4(m), (i + j) % 5 ? col : 0x50575a)); return this; }
  /** A dark glass screen with live lines of text: [words(), height, colour, align]. */
  screen(m, u, v, w, h, lines, title) { this.parts.push(paint(cbox(w + 0.014, h + 0.014, 0.012, 0.003).translate(u, v, 0.001).applyMatrix4(m), 0x0f1011)); this.q.quad(m, u, v, w, h, [...WHITE, ...WHITE], 0x07140d, 0.0076); let y = v + h / 2 - 0.004; if (title) { this.q.text(m, title, u, y - 0.004, 0.0066, 0x5f9f78, 0, 0.0084); y -= 0.011; } for (const [get, lh, col, al = -1, n] of lines) { const k = n || Math.floor((w - 0.008) / (lh * 0.62)); this.txt.add(m, al < 0 ? u - w / 2 + 0.004 : al > 0 ? u + w / 2 - 0.004 : u, y - lh / 2, lh, k, col || 0x8dffb0, al, get, 0.0084); y -= lh * 1.22; } return this; }
  build() {
    const met = (Cockpit.mat ||= new THREE.MeshStandardMaterial({ map: TEX.metal.map, normalMap: TEX.metal.normal, normalScale: new THREE.Vector2(0.35, 0.35), vertexColors: true, metalness: 0.2, roughness: 0.8 })); this.mat = met.clone(); this.mat.emissive = new THREE.Color(0); this.base = new THREE.Mesh(boxUV(merge(this.parts), 2.2), this.mat); this.base.frustumCulled = false; this.base.receiveShadow = true; this.ink = flat({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); this.face = new THREE.Mesh(this.q.geo(), this.ink); this.face.frustumCulled = false; this.face.renderOrder = 1; this.root.add(this.base, this.face);
    this.readM = flat({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }); const t = this.txt.build(this.readM); if (t) { t.renderOrder = 2; this.root.add(t); } this.needles = inst(needleGeo(), (Cockpit.nm ||= new THREE.MeshBasicMaterial({ color: 0xf4f1e4, fog: false, side: THREE.DoubleSide })), this.dials.length); this.bats = inst(batGeo(), (Cockpit.bm ||= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.95, roughness: 0.28, envMapIntensity: 1.2 })), this.sw.length); this.bulbs = inst(lampGeo(), (Cockpit.lm ||= new THREE.MeshBasicMaterial({ toneMapped: false, fog: false })), this.lamps.length); this.root.add(this.needles, this.bats, this.bulbs); this.lamps.forEach((l, i) => { this.bulbs.setMatrixAt(i, l.m); this.bulbs.setColorAt(i, COL.copy(l.col).multiplyScalar(0.1)); });
    const tag = (this.tip = new Fields()); tag.add(new THREE.Matrix4(), 0, 0, 0.011, 16, 0xffc860, 0, () => this.tipS || ''); const tm = tag.build(flat({ toneMapped: false, depthTest: false })); tm.renderOrder = 70; tm.visible = false; this.root.add(tm); this.parts = null; this.sw.forEach((s, i) => this._bat(s, i)); return this;
  }
  _bat(s, i) { M.makeRotationX(Math.PI / 2 - s.k * 0.42); this.bats.setMatrixAt(i, M2.multiplyMatrices(s.m, M)); this.bats.instanceMatrix.needsUpdate = true; }
  flip(s, hand = -1) { const g = this.g; s.on = s.spring ? true : s.get && s.use ? !s.get() : !s.on; s.back = s.spring ? 0.25 : 0; g.audio.play('button', { gain: 0.5, rate: s.on ? 1.5 : 1.25, ui: true }); if (hand >= 0) g.input.buzz(hand, 0.55, 18); const r = s.use?.(s.on); if (s.say || typeof r === 'string') g.say(typeof r === 'string' ? r : s.say, 1.6); }
  press(id) { const s = this.by[id]; if (s) this.flip(s); }
  /** Call every frame while somebody sits here. `hands` are the two hand states that may touch switches. */
  update(dt, P) {
    this.t += dt; const I = this.g.input; this.needles.count && this.dials.forEach((d, i) => { const v = d.get(); if (d.full) d.k = v; else d.k += (clamp(v, -0.02, 1.04) - d.k) * damp(9, dt); const k = d.full ? -d.k : SWEEP - d.k * SWEEP * 2 + Math.sin(this.t * 41 + i * 2) * 0.006; M.makeRotationZ(k); M.scale(a.set(d.r, d.r, d.r)); this.needles.setMatrixAt(i, M2.multiplyMatrices(d.m, M)); }); this.needles.instanceMatrix.needsUpdate = true;
    let lc = false; this.lamps.forEach((l, i) => { let v = l.get(); if (v === 2) v = this.t % 0.5 < 0.28 ? 1 : 0; if (v !== l.on) { l.on = v; this.bulbs.setColorAt(i, COL.copy(l.col).multiplyScalar(v ? 1.9 : 0.1)); lc = true; } }); if (lc) this.bulbs.instanceColor.needsUpdate = true;
    if ((this.tt = (this.tt || 0) - dt) < 0) { this.tt = 0.08; this.txt.tick(); }
    let near = null, nd = 0.075; if (I.xr && P) { this.root.updateWorldMatrix(true, false); for (let i = 0; i < 2; i++) { const h = P.hands[i]; if (P.lost?.[i] || h.held) continue; b.set(0, 0.01, -0.12).applyQuaternion(h.q).add(h.raw); this.root.worldToLocal(b); let hit = null, hd = 0.031; for (const s of this.sw) { const d = s.pos.distanceTo(b); if (d < hd) { hd = d; hit = s; } if (d < nd) { nd = d; near = s; } } for (const s of this.sw) { if (s === hit) { if (!s.in[i] && s.cd <= 0) { s.cd = 0.3; this.flip(s, i); } s.in[i] = true; } else if (s.in[i] && s.pos.distanceTo(b) > 0.04) s.in[i] = false; } } }
    this.sw.forEach((s, i) => { s.cd -= dt; if (s.back > 0 && (s.back -= dt) <= 0) s.on = false; const on = s.spring ? s.back > 0 : s.get ? s.get() : s.on, k = on ? 1 : -1; if (Math.abs(s.k - k) > 0.01) { s.k += (k - s.k) * damp(30, dt); this._bat(s, i); } }); const T = this.tip.mesh; T.visible = !!near; if (near) { this.tipS = near.label; this.tip.tick(); c.set(0, 0.032, 0.006).transformDirection(near.m); T.position.copy(near.pos).addScaledVector(c.set(0, 1, 0).transformDirection(near.m), 0.034).addScaledVector(c.set(0, 0, 1).transformDirection(near.m), 0.012); T.quaternion.setFromRotationMatrix(near.m); }
  }
  /** Backlight for night work. */
  light(on, col = 0x3a1108) { this.glow = on ? 1 : 0; this.mat.emissive.set(on ? col : 0); this.ink.color.setScalar(on ? 1.5 : this.dim ?? 0.8); if (on) this.ink.color.g *= 0.8; }
  show(v) { this.root.visible = v; }
}

/** One hand on one control. The push is measured against your own room, so turning your head or the vehicle turning never moves it. */
export class Stick {
  constructor(parent, pos, o = {}) { this.o = o; this.root = new THREE.Group(); this.root.position.fromArray(pos); if (o.rot) this.root.rotation.set(...o.rot); this.piv = new THREE.Group(); this.root.add(this.piv); this.m = new THREE.Mesh(o.geo || stickGeo(o), (Stick.mat ||= new THREE.MeshStandardMaterial({ map: TEX.metal.map, vertexColors: true, metalness: 0.1, roughness: 0.82 }))); this.piv.add(this.m); this.grip = o.grip || GRIP(o.h, o.bar); this.x = this.y = 0; this.sx = this.sy = 0; parent.add(this.root); this.sv = V(); this.qv = new THREE.Quaternion(); this.hand = -1; }
  at(v) { return v.copy(this.grip).applyMatrix4(this.piv.matrixWorld); }
  take(P, i) { this.hand = i; this.from = this._room(P, i).clone(); this.q0 = P.hands[i].q.clone(); this.y0 = P.yaw; }
  drop() { this.hand = -1; }
  _room(P, i) { return a.subVectors(P.hands[i].raw, P.rig.position).applyAxisAngle(UP, -P.yaw); }
  /** How far the hand has moved forward, in metres. */
  push(P, face) { return -this._room(P, this.hand).sub(this.from).applyAxisAngle(UP, P.yaw - face).z; }
  /** face: which way this control points, as a heading. Returns x right, y forward, both -1 to 1. */
  read(P, face, dt) {
    if (this.hand < 0) { this.x *= Math.exp(-14 * dt); this.y *= Math.exp(-14 * dt); if (Math.abs(this.x) < 0.004) this.x = 0; if (Math.abs(this.y) < 0.004) this.y = 0; return this; } const R = this.o.reach || 0.095, d = this._room(P, this.hand).sub(this.from).applyAxisAngle(UP, P.yaw - face); let x = d.x / R, y = -d.z / R; if (this.o.lift) y = d.y / (R * 1.3);
    if (!this.o.lift && !this.o.bar) { q.copy(P.hands[this.hand].q); b.set(0, 1, 0).applyQuaternion(q).applyAxisAngle(UP, -face); c.set(0, 1, 0).applyQuaternion(this.q0).applyAxisAngle(UP, -(face - (P.yaw - this.y0))); x += (b.x - c.x) * 1.15; y += -(b.z - c.z) * 1.15; } /* leaning your wrist works as well as moving your hand */
    const f = damp(20, dt); this.x += (ease(x) - this.x) * f; this.y += (ease(y) - this.y) * f; return this;
  }
  /** Lean the model and put the hand on it. */
  pose(P, x = this.x, y = this.y) { const k = this.o.tilt ?? 0.34; if (this.o.lift) this.piv.rotation.set(y * 0.32, 0, 0); else this.piv.rotation.set(-y * k, 0, -x * k); this.piv.updateWorldMatrix(true, false); if (this.hand >= 0) { const H = P.hands[this.hand]; H.showAt = this.at(this.sv); H.showQ = this.o.bar || this.o.lift ? null : this.piv.getWorldQuaternion(this.qv).multiply(LEAN); } }
}
const UP = V(0, 1, 0), LEAN = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.2), ease = (v) => { const s = Math.sign(v), k = clamp((Math.abs(v) - 0.09) / 0.91, 0, 1); return s * k * (0.45 + 0.55 * k); };
/** A thumbstick with a soft start, so small pushes give small movements. */
export const thumb = (v) => { const k = clamp((Math.abs(v) - 0.14) / 0.84, 0, 1); return Math.sign(v) * k * (0.4 + 0.6 * k); };

/** Two marks in the world: a ring where you look and a cross where the gun really points. */
export class Sight {
  constructor(scene) { const Q = new Quads(), I = new THREE.Matrix4(), N = 28, ring = (r, t, gap, col) => { for (let i = 0; i < N; i++) { if (gap && i % 7 === 3) continue; const u = i / N * Math.PI * 2, v = (i + 1) / N * Math.PI * 2; Q.line(I, Math.cos(u) * r, Math.sin(u) * r, Math.cos(v) * r, Math.sin(v) * r, t, col); } }; ring(1, 0.09, true, 0xffffff); Q.line(I, -0.1, 0, 0.1, 0, 0.08, 0xffffff); const mk = (G, col) => { const m = new THREE.Mesh(G, flat({ depthTest: false, toneMapped: false, color: col })); m.renderOrder = 695; m.frustumCulled = false; m.visible = false; scene.add(m); return m; }; this.look = mk(Q.geo(), 0xffd070); const K = new Quads(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) K.line(I, x * 0.22, y * 0.22, x * 0.75, y * 0.75, 0.1, 0xffffff); K.quad(I, 0, 0, 0.12, 0.12, [...WHITE, ...WHITE], 0xffffff); this.gun = mk(K.geo(), 0x8dffb0); this.scene = scene; }
  _put(m, p, cam, k) { const l = Math.max(2, p.distanceTo(a.setFromMatrixPosition(cam.matrixWorld))); m.visible = true; m.position.copy(p); cam.getWorldQuaternion(m.quaternion); m.scale.setScalar(l * k); }
  set(cam, look, gun, ok = true, lock = 0) { if (look) { this._put(this.look, look, cam, lock ? 0.02 + lock * 0.03 : 0.02); this.look.material.color.set(lock ? 0xff4a2a : 0xffd070); } else this.look.visible = false; if (gun) { this._put(this.gun, gun, cam, 0.02); this.gun.material.color.set(ok ? 0x8dffb0 : 0xff6a4a); } else this.gun.visible = false; }
  hide() { this.look.visible = this.gun.visible = false; }
}

/** Head-up display: a tilted glass plate with green symbols that line up with the real horizon. */
export class HeadUp {
  constructor(parent, o) {
    this.o = o; this.root = new THREE.Group(); parent.add(this.root); const D = (this.D = 5), I = new THREE.Matrix4().setPosition(0, 0, -D), G = 0xffffff; this.u = { uB: { value: new THREE.Matrix3() }, uC: { value: new THREE.Color(0.35, 1.5, 0.6) }, uL: { value: new THREE.Vector4(-0.3, 0.3, -0.27, 0.2) }, map: { value: picture() } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; varying vec2 vA; uniform mat3 uB; void main(){ vU=uv; vec3 b=uB*position; vA=b.xy/max(0.1,-b.z); gl_Position=projectionMatrix*modelViewMatrix*vec4(b,1.0); }', fragmentShader: 'varying vec2 vU; varying vec2 vA; uniform vec4 uL; uniform vec3 uC; uniform sampler2D map; void main(){ float k=smoothstep(uL.x,uL.x+0.02,vA.x)*smoothstep(uL.y,uL.y-0.02,vA.x)*smoothstep(uL.z,uL.z+0.02,vA.y)*smoothstep(uL.w,uL.w-0.02,vA.y); float a=texture2D(map,vU).a*k; if(a<0.02) discard; gl_FragColor=vec4(uC,a*0.92); }' });
    const Q = new Quads(); for (let d = -60; d <= 60; d += 5) { const r = (d * Math.PI) / 180, m = new THREE.Matrix4().makeRotationX(r).multiply(I), w = d ? 0.55 : 1.9, g = 0.28; for (const s of [-1, 1]) { if (d >= 0) Q.line(m, s * g, 0, s * (g + w), 0, 0.018, G); else for (let k = 0; k < 4; k++) Q.line(m, s * (g + k * w / 4), 0, s * (g + (k + 0.62) * w / 4), 0, 0.018, G); if (d) { Q.line(m, s * (g + w), 0, s * (g + w), d > 0 ? -0.07 : 0.07, 0.018, G); Q.text(m, String(Math.abs(d)), s * (g + w + 0.13), 0, 0.12, G); } } } this.ladder = new THREE.Mesh(Q.geo(), this.mat);
    const F = new Quads(), m0 = I, box = (x, y, w, h) => { F.line(m0, x - w, y - h, x + w, y - h, 0.016, G); F.line(m0, x - w, y + h, x + w, y + h, 0.016, G); F.line(m0, x - w, y - h, x - w, y + h, 0.016, G); F.line(m0, x + w, y - h, x + w, y + h, 0.016, G); }; box(-1.12, 0, 0.26, 0.1); box(1.12, 0, 0.26, 0.1); for (const s of [-1, 1]) { F.line(m0, s * 0.07, 0.34, s * 0.16, 0.34, 0.018, G); F.line(m0, s * 0.3, -1.22, s * 0.3, -1.1, 0.014, G); } F.line(m0, 0, 0.27, 0, 0.41, 0.018, G); for (let i = -4; i <= 4; i++) F.line(m0, i * 0.17, 0.82, i * 0.17, i % 2 ? 0.86 : 0.9, 0.014, G); F.line(m0, -0.04, 0.76, 0, 0.81, 0.016, G); F.line(m0, 0.04, 0.76, 0, 0.81, 0.016, G); this.fixed = new THREE.Mesh(F.geo(), this.mat.clone()); this.fixed.material.uniforms = { ...this.u, uB: { value: new THREE.Matrix3() } };
    const V0 = new Quads(); for (let i = 0; i < 16; i++) { const u = i / 16 * 6.283, v = (i + 1) / 16 * 6.283; V0.line(new THREE.Matrix4(), Math.cos(u) * 0.055, Math.sin(u) * 0.055, Math.cos(v) * 0.055, Math.sin(v) * 0.055, 0.016, G); } V0.line(new THREE.Matrix4(), 0.055, 0, 0.17, 0, 0.016, G); V0.line(new THREE.Matrix4(), -0.055, 0, -0.17, 0, 0.016, G); V0.line(new THREE.Matrix4(), 0, 0.055, 0, 0.12, 0.016, G); this.vel = new THREE.Mesh(V0.geo(), flat({ depthTest: false, depthWrite: false, toneMapped: false, color: 0x8dffb0 }));
    this.txt = new Fields(); for (const [x, y, h, n, al, k] of [[-0.9, 0, 0.15, 5, 1, 'speed'], [1.34, 0, 0.15, 5, 1, 'alt'], [0, 0.68, 0.13, 3, 0, 'hdg'], [-1.36, -0.24, 0.1, 9, -1, 'l1'], [-1.36, -0.38, 0.1, 9, -1, 'l2'], [1.36, -0.24, 0.1, 9, 1, 'r1'], [1.36, -0.38, 0.1, 9, 1, 'r2'], [0, -0.95, 0.15, 14, 0, 'warn']]) this.txt.add(I, x, y, h, n, k === 'warn' ? 0xff8060 : 0x8dffb0, al, () => this.v?.[k] ?? ''); const tm = this.txt.build(flat({ depthTest: false, depthWrite: false, toneMapped: false })); for (const m of [this.ladder, this.fixed, this.vel, tm]) { m.frustumCulled = false; m.renderOrder = 680; this.root.add(m); } this.tt = 0;
  }
  /** pit and rol are the vehicle's own tilt; v is where it is really going, in vehicle space. */
  update(dt, pit, rol, v, vals) { this.v = vals; E.set(pit, 0, rol, 'YXZ'); this.u.uB.value.setFromMatrix4(M.makeRotationFromEuler(E).transpose()); if (v && v.z < -0.5) { const k = -this.D / v.z; this.vel.position.set(clamp(v.x * k, -1.3, 1.3), clamp(v.y * k, -1.2, 0.9), -this.D); this.vel.visible = true; } else this.vel.visible = false; if ((this.tt -= dt) < 0) { this.tt = 0.07; this.txt.tick(); } }
  show(v) { this.root.visible = v; }
}
