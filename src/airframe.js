import * as THREE from 'three';
import { boxUV, cbox, merge, paint, tube } from './geo.js';
import { V, clamp01, lerp, smooth } from './util.js';

const R = 1.95, CY = 0.75, FULL = 2.27; // the same half-pipe as the cabin in plane.js

/** A strip of skin along z. at(u, v) gives a point, u across and v along; flip turns it to face the other way. */
function sheet(nu, nv, at, flip) {
  const p = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...at(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; flip ? ix.push(a, c, b, b, c, d) : ix.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
/** A wing, fin or tailplane: a tapered blade with a rounded nose. root and tip are [x, y, z of the nose, chord, thickness]. */
function blade(root, tip) {
  const prof = [[0, 0], [0.04, 0.55], [0.14, 0.9], [0.32, 1], [0.6, 0.72], [1, 0.05], [0.6, -0.5], [0.3, -0.7], [0.12, -0.6], [0.03, -0.35], [0, 0]], up = Math.abs(tip[1] - root[1]) > Math.abs(tip[0] - root[0]), n = prof.length - 1;
  const at = (u, v) => { const [c, t] = prof[Math.round(u * n)], m = (k) => lerp(root[k], tip[k], v), o = t * m(4) / 2; return up ? [m(0) + o, m(1), m(2) + c * m(3)] : [m(0), m(1) + o, m(2) + c * m(3)]; }, g = sheet(n, 1, at, up ? true : tip[0] > root[0] ? false : true), k = (root[0] + tip[0]) / 2, cap = []; void k;
  for (let i = 0; i < n; i++) cap.push(at(i / n, 1)); const c = new THREE.BufferGeometry(), p = cap.flat(), ix = []; for (let i = 1; i < cap.length - 1; i++) ix.push(0, i, i + 1, 0, i + 1, i); c.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); c.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(cap.length * 2), 2)); c.setIndex(ix); c.computeVertexNormals(); return [g, c];
}

/** The outside of the transport, and the tail section around the ramp. Interior parts go to hard. */
export function tail(hard, W) {
  const H = (g, c) => hard.push(paint(g, c)), C = 0x59604f, D = 0x343930, K = 0x1b1d1c, Y = 0xd0a437, END = 5.6;
  // Cross-section at v (0 at the hinge, 1 at the far end): full sides along the whole ramp, then the floor line sweeps up to the tail
  const half = (v) => lerp(FULL, 1.02, smooth(0.5, 1, v)), rad = (v) => R * (1 - 0.14 * v * v), cy = (v) => CY + 0.5 * v * v, pt = (u, v, o = 0) => { const t = (u * 2 - 1) * half(v), r = rad(v) + o; return [Math.sin(t) * r, Math.cos(t) * r * 0.92 + cy(v), 7 + v * END]; };
  H(sheet(28, 14, (u, v) => pt(u, v), true), 0x858e78);
  for (const e of [0, 1]) H(sheet(20, 1, (u, v) => pt(e, u, v * 0.14), e === 1), Y); H(sheet(28, 1, (u, v) => pt(u, 1, v * 0.14), true), Y); // the thick painted rim of the opening
  for (const v of [0.02, 0.2, 0.38, 0.56, 0.74, 0.92]) for (const s of [0, 1]) H(sheet(24, 1, (u, k) => { const a = pt(u, v, -0.1), b = pt(u, v + 0.018, -0.1); return k ? b : a; }, true), D), H(sheet(24, 1, (u, k) => pt(u, v + s * 0.018, -0.1 * (1 - k)), s === 1), D);
  const bar = (u, o, r, c, v0 = 0, v1 = 0.9) => { for (let i = 0; i < 8; i++) { const a = V(...pt(u, lerp(v0, v1, i / 8), -o)), b = V(...pt(u, lerp(v0, v1, (i + 1) / 8), -o)), l = a.distanceTo(b), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize()); H(tube(r, r, l + 0.01, 7).applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), c); } };
  for (const s of [-1, 1]) {
    const u = (k) => 0.5 + s * k; bar(u(0.3), 0.07, 0.022, 0x8a3a2a); bar(u(0.335), 0.07, 0.016, K); bar(u(0.2), 0.08, 0.028, 0x9a9c94); bar(u(0.41), 0.13, 0.024, Y, 0.02, 0.5);
    // Padding, boxes, cleats and the jump master's gear along both sides of the ramp
    for (const v of [0.11, 0.29, 0.47]) { const p = pt(u(0.385), v, -0.06); H(cbox(0.1, 0.5, 0.82, 0.04).rotateZ(s * -0.12).translate(p[0], p[1], p[2]), 0x4d5440); for (const k of [-0.3, 0, 0.3]) H(cbox(0.03, 0.5, 0.03, 0.006).rotateZ(s * -0.12).translate(p[0] - s * 0.055, p[1], p[2] + k), 0x2c3026); }
    for (const [v, c] of [[0.13, 0x3a3f35], [0.31, 0xc22e1c], [0.45, 0x6f6a50]]) { const p = pt(u(0.255), v, -0.11); H(cbox(0.16, 0.26, 0.36, 0.03).translate(p[0], p[1], p[2]), c); H(cbox(0.03, 0.05, 0.14, 0.01).translate(p[0] - s * 0.09, p[1], p[2]), 0x9a9c94); }
    for (let i = 0; i < 12; i++) { const p = pt(u(0.497), 0.03 + i * 0.04, -0.03); H(cbox(0.05, 0.1, 0.1, 0.004).translate(p[0], p[1] + 0.06, p[2]), i % 2 ? K : Y); }
    for (const v of [0.24, 0.5]) { const p = pt(u(0.44), v, -0.05); H(new THREE.TorusGeometry(0.06, 0.014, 6, 14).rotateY(Math.PI / 2).translate(p[0] - s * 0.03, p[1], p[2]), 0xc9ccc8); }
    W.addBox(s * 2.02, 1.1, 8.7, 0.18, 1.9, 1.75, null, { kind: 'metal' });
  }
  W.addBox(0, 2.85, 8.7, 1.6, 0.2, 1.75, null, { kind: 'metal' });
}

export class Airframe {
  constructor(parent, map) {
    const G = [], add = (g, c) => (Array.isArray(g) ? g : [g]).forEach((k) => G.push(paint(k, c))), O = 0x5a6350, U = 0x868b88, D = 0x2a2d2a, T = R + 0.14; this.g = new THREE.Group(); parent.add(this.g); this.props = []; this.t = 0;
    const body = (z0, z1, n, f) => sheet(32, n, (u, v) => { const a = (u * 2 - 1) * Math.PI, [r, y] = f(v), flat = a > 2.35 || a < -2.35 ? 1 : 0; void flat; return [Math.sin(a) * r, Math.cos(a) * r * (Math.abs(a) > 1.57 ? 0.86 : 0.92) + y, lerp(z0, z1, v)]; }, false);
    add(body(-7.4, 7, 4, () => [T, CY]), O); add(body(-13.2, -7.4, 12, (v) => { const k = Math.sqrt(clamp01(1 - (1 - v) ** 2.1)); return [T * Math.max(0.02, k), CY - 0.55 * (1 - v) ** 1.6]; }), O);
    // Tail cone: the top runs straight back while the belly sweeps up
    const half = (v) => lerp(FULL, 1.02, smooth(0.5, 1, v)); add(sheet(32, 14, (u, v) => { const t = (u * 2 - 1) * half(v), r = R * (1 - 0.14 * v * v) + 0.14; return [Math.sin(t) * r, Math.cos(t) * r * 0.92 + CY + 0.5 * v * v, 7 + v * 5.6]; }, false), O);
    add(sheet(32, 8, (u, v) => { const a = (u * 2 - 1) * Math.PI, r = (R * 0.86 + 0.14) * (1 - v) ** 0.7 + 0.03; return [Math.sin(a) * r, Math.max(Math.cos(a), lerp(0.5, -0.6, v)) * r * 0.92 + lerp(CY + 0.5, CY + 2.3, v), lerp(12.6, 17.5, v)]; }, false), O); // flat underneath, so the view from the ramp stays open
    // Wings on top, four engines, tail
    for (const s of [-1, 1]) {
      add(blade([s * 0.6, 2.72, -4.4, 4.9, 0.72], [s * 8.5, 2.86, -4.1, 4.2, 0.55]), O); add(blade([s * 8.5, 2.86, -4.1, 4.2, 0.55], [s * 20, 3.2, -3, 2.2, 0.26]), O); add(blade([s * 0.3, 3.1, 12.6, 3.3, 0.34], [s * 7.8, 3.4, 13.9, 1.9, 0.18]), O);
      for (const [x, y] of [[5, 2.45], [10.3, 2.62]]) { add(tube(0.56, 0.44, 3.6, 18).translate(s * x, y, -4.6), O); add(tube(0.42, 0.57, 0.5, 18).translate(s * x, y, -6.6), D); add(tube(0.2, 0.16, 1.1, 10).rotateX(0.25).translate(s * (x + 0.3), y - 0.4, -2.6), D); const p = new THREE.Group(); p.position.set(s * x, y, -6.95); p.rotation.z = Math.random() * 6; this.g.add(p); this.props.push(p); }
      add(cbox(0.5, 0.7, 5.6, 0.22).translate(s * 2.02, -0.55, 0.4), O); add(tube(0.34, 0.34, 4.4, 14).translate(s * 14, 2.35, -2.6), U); add(new THREE.SphereGeometry(0.34, 14, 8).scale(1, 1, 2).translate(s * 14, 2.35, -4.8), U); add(new THREE.SphereGeometry(0.34, 14, 8).scale(1, 1, 2).translate(s * 14, 2.35, -0.4), U); add(cbox(0.12, 0.5, 1.6, 0.04).translate(s * 14, 2.75, -2.6), O);
      for (const [x, y, z, r] of [[1.35, 1.35, -10.7, 0.5], [0.5, 1.75, -11.1, 0.2]]) add(cbox(0.55, 0.34, 0.08, 0.02).rotateX(-0.6).rotateY(s * -r).translate(s * x * 0.8, y, z), 0x10161c);
    }
    add(blade([0, 3, 10.6, 5.4, 0.42], [0, 9.6, 14.6, 2.5, 0.2]), O); add(cbox(0.1, 0.5, 3.6, 0.04).rotateX(-0.35).translate(0, 2.75, 9), O);
    this.mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, metalness: 0.1, roughness: 0.82, side: THREE.DoubleSide, envMapIntensity: 0.6 }); const m = new THREE.Mesh(boxUV(merge(G), 0.35), this.mat); m.castShadow = false; this.g.add(m); this.body = m;
    const bl = []; for (let i = 0; i < 4; i++) bl.push(paint(cbox(0.2, 1.75, 0.05, 0.015).rotateY(0.45).translate(0, 1.05, 0).rotateZ(i * Math.PI / 2), D), paint(cbox(0.2, 0.16, 0.052, 0.01).rotateY(0.45).translate(0, 1.83, 0).rotateZ(i * Math.PI / 2), 0xd0a437)); bl.push(paint(new THREE.SphereGeometry(0.26, 14, 8).scale(1, 1, 1.5), 0x3a3f35)); const bg = boxUV(merge(bl), 1), disc = new THREE.Mesh(new THREE.CircleGeometry(1.95, 30), new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); for (const p of this.props) p.add(new THREE.Mesh(bg, this.mat), disc.clone());
    const lamp = (c, x, y, z, r = 0.11) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3), toneMapped: true })); b.position.set(x, y, z); this.g.add(b); return b; }; this.blink = [lamp(0xff2211, 0, 9.75, 15.6), lamp(0xffffff, 0, -1.15, 2)]; lamp(0xff2211, -20, 3.2, -2.6); lamp(0x22ff55, 20, 3.2, -2.6); lamp(0xffffff, 0, 3.1, 17.5, 0.08);
  }
  update(dt) { this.t += dt; for (const p of this.props) p.rotation.z += dt * 31; this.blink.forEach((b, i) => (b.visible = (this.t + i * 0.5) % 1.1 < 0.12)); }
}
