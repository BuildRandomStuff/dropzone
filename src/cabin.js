import * as THREE from 'three';
import { cbox, tube, paint } from './geo.js';
import { Screen } from './textures.js';
import { FONT } from './ui.js';
import { V } from './util.js';

const wall = (y, r = 1.9) => Math.sqrt(Math.max(0.05, 1 - ((y - 0.75) / (r * 0.92)) ** 2)) * r; // how far out the curved wall is at this height

/** Everything on the two walls beside the ramp. `hard` and `soft` collect painted shapes that are merged into the plane. */
export function dressTail(hard, soft, group, bulbs) {
  const H = (g, c) => hard.push(paint(g, c)), S = (g, c) => soft.push(paint(g, c)), rod = (x0, y0, z0, x1, y1, z1, r, c) => { const a = V(x0, y0, z0), b = V(x1, y1, z1), l = a.distanceTo(b), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize()), m = a.add(b).multiplyScalar(0.5); H(tube(r, r, l, 8).applyQuaternion(q).translate(m.x, m.y, m.z), c); };
  const glass = [], K = 0x1b1d1c, Y = 0xd0a437, steel = 0x9a9c94;
  for (const s of [-1, 1]) {
    const X = (y, k = 0) => s * (wall(y) - k);
    // Troop seats with webbing backs. The left side had none.
    if (s < 0) for (const z of [4.55, 5.5]) { S(cbox(0.42, 0.05, 0.82).translate(-1.42, 0.36, z), 0x7c2f22); H(cbox(0.04, 0.36, 0.04).translate(-1.24, 0.18, z - 0.38), steel); H(cbox(0.04, 0.36, 0.04).translate(-1.24, 0.18, z + 0.38), steel); S(cbox(0.05, 0.62, 0.82).translate(-1.66, 0.72, z), 0x7c2f22); }
    for (const z of s > 0 ? [2.1, 3.05, 4, 4.95] : [4.55, 5.5]) for (const k of [-1, 1]) { S(cbox(0.02, 0.62, 0.06, 0.004).rotateX(k * 0.42).translate(s * 1.625, 0.74, z), 0xb9a25c); H(cbox(0.03, 0.07, 0.07, 0.006).translate(s * 1.61, 0.74, z), steel); }
    // Parachute packs on the rail above the seats
    for (let i = 0; i < 5; i++) { const z = 1.75 + i * 0.78, y = 1.52; S(cbox(0.24, 0.4, 0.34, 0.07).translate(X(y, 0.17), y, z), i % 2 ? 0x5d6644 : 0x6d6548); S(cbox(0.03, 0.42, 0.05, 0.008).translate(X(y, 0.3), y, z - 0.09), 0xa79253); S(cbox(0.03, 0.42, 0.05, 0.008).translate(X(y, 0.3), y, z + 0.09), 0xa79253); H(cbox(0.03, 0.05, 0.12, 0.008).translate(X(y, 0.31), y - 0.08, z), i % 2 ? 0xb8371f : Y); }
    rod(X(1.76, 0.12), 1.76, 1.4, X(1.76, 0.12), 1.76, 5.35, 0.018, steel);
    // Static lines: a cable by the ceiling with yellow straps waiting on it
    rod(s * 0.62, 2.12, 1.2, s * 0.62, 2.12, 6.5, 0.011, 0xc9cac4); for (let i = 0; i < 6; i++) { const z = 2 + i * 0.66 + (s > 0 ? 0.2 : 0); H(cbox(0.03, 0.07, 0.03, 0.006).translate(s * 0.62, 2.1, z), 0xc8432c); S(cbox(0.03, 0.3 + (i % 3) * 0.07, 0.012, 0.003).translate(s * 0.62, 1.93 - (i % 3) * 0.035, z), 0xe0b83c); }
    // Portholes
    for (const z of [2.35, 3.6, 4.85]) { const y = 1.13, x = X(y, 0.06), t = new THREE.Matrix4().makeRotationY(s * -Math.PI / 2); H(new THREE.TorusGeometry(0.155, 0.032, 8, 24).applyMatrix4(t).translate(x, y, z), K); for (let k = 0; k < 8; k++) H(cbox(0.02, 0.02, 0.02, 0.004).translate(x - s * 0.025, y + Math.sin(k * 0.785) * 0.155, z + Math.cos(k * 0.785) * 0.155), steel); glass.push(new THREE.CircleGeometry(0.15, 22).applyMatrix4(t).translate(x - s * 0.004, y, z)); }
    // Ramp machinery: a hydraulic ram, hoses, a handrail
    rod(s * 1.6, 0.14, 5.72, s * 1.58, 0.92, 6.62, 0.062, 0x6f735f); rod(s * 1.58, 0.92, 6.62, s * 1.56, 1.24, 6.98, 0.034, 0xc9ccc8); H(cbox(0.16, 0.16, 0.2, 0.03).translate(s * 1.6, 0.13, 5.7), K); H(cbox(0.14, 0.14, 0.16, 0.03).translate(s * 1.56, 1.27, 6.98), K); for (const k of [0, 1]) rod(s * 1.74, 0.3 + k * 0.08, 5.1, s * 1.7, 0.34 + k * 0.08, 6.9, 0.016, k ? 0x8a3a2a : K);
    rod(s * 1.56, 1.02, 5.95, s * 1.56, 1.02, 6.92, 0.022, Y); for (const z of [6, 6.88]) rod(s * 1.56, 1.02, z, X(1.02, 0.02), 1.02, z, 0.016, Y);
    // Bottles, extinguisher, first aid, all strapped to the frames
    for (const k of [0, 1]) { const z = 5.35 + k * 0.2, x = X(0.62, 0.12); H(tube(0.07, 0.07, 0.5, 12).rotateX(Math.PI / 2).translate(x, 0.62, z), s > 0 ? 0x4f7f58 : 0x7d8a90); H(new THREE.SphereGeometry(0.07, 12, 8).translate(x, 0.87, z), s > 0 ? 0x4f7f58 : 0x7d8a90); H(tube(0.02, 0.02, 0.08, 8).rotateX(Math.PI / 2).translate(x, 0.96, z), steel); } H(cbox(0.02, 0.05, 0.42, 0.004).translate(X(0.62, 0.05) - s * 0.1, 0.7, 5.45), K);
    if (s > 0) { H(tube(0.065, 0.065, 0.36, 12).rotateX(Math.PI / 2).translate(X(0.5, 0.1), 0.5, 5.86), 0xc22e1c); H(cbox(0.05, 0.06, 0.1, 0.01).translate(X(0.5, 0.1), 0.72, 5.86), K); } else { H(cbox(0.1, 0.26, 0.34, 0.03).translate(X(1.0, 0.07), 1.0, 5.6), 0xd9dacf); H(cbox(0.02, 0.16, 0.05, 0.004).translate(X(1.0, 0.125), 1.0, 5.6), 0x2f8a4a); H(cbox(0.02, 0.05, 0.16, 0.004).translate(X(1.0, 0.125), 1.0, 5.6), 0x2f8a4a); H(cbox(0.1, 0.34, 0.44, 0.02).translate(X(1.3, 0.1), 1.34, 6.3), 0x3a3f35); for (const [y, z] of [[1.42, 6.2], [1.42, 6.4], [1.27, 6.2], [1.27, 6.4]]) { H(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16).rotateZ(Math.PI / 2).translate(X(1.3, 0.16), y, z), 0xdedac8); H(cbox(0.01, 0.045, 0.01, 0.002).rotateX(y * 9 + z).translate(X(1.3, 0.175), y, z), 0xc22e1c); } }
    // Red and green jump lights on both sides
    H(cbox(0.1, 0.16, 0.34, 0.02).translate(X(1.62, 0.08), 1.62, 6.5), K); for (const k of [0, 1]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff3a22 })); b.position.set(X(1.62, 0.14), 1.62, 6.42 + k * 0.16); group.add(b); bulbs.push(b); }
    // Warning stripes where the floor ends and up both door posts
    for (let i = 0; i < 9; i++) H(cbox(0.03, 0.1, 0.07, 0.003).rotateX(0.7).translate(X(0.35 + i * 0.16, 0.05), 0.35 + i * 0.16, 6.86), i % 2 ? K : Y);
  }
  for (let i = 0; i < 20; i++) H(cbox(0.16, 0.008, 0.2, 0.002).translate(-1.52 + i * 0.16, 0.012, 6.72), i % 2 ? K : Y); for (const x of [-0.85, 0.85]) for (const z of [4.9, 6.1]) { H(new THREE.TorusGeometry(0.06, 0.012, 6, 16).rotateX(Math.PI / 2).translate(x, 0.02, z), steel); }
  const win = new THREE.Mesh(glass.length ? glass.reduce((m, g) => join(m, g)) : null, new THREE.MeshBasicMaterial({ color: 0x7f93ab })); win.name = 'windows'; group.add(win);
  const sign = (t, sub, col, x, y, z, w) => { const c = new Screen(512, 192, null), g = c.g; g.fillStyle = '#15180f'; g.fillRect(0, 0, 512, 192); g.strokeStyle = col; g.lineWidth = 8; g.strokeRect(10, 10, 492, 172); g.fillStyle = col; g.textAlign = 'center'; g.font = `700 50px ${FONT}`; g.fillText(t, 256, 84); g.fillStyle = '#e9e2cf'; g.font = `400 32px ${FONT}`; g.fillText(sub, 256, 146); c.tex.needsUpdate = true; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshBasicMaterial({ map: c.tex, toneMapped: false })); m.position.set(x, y, z); m.rotation.set(0.3, x > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 'YXZ'); group.add(m); };
  sign('CHECK YOUR CHUTE', 'Strap on your chest, or press A', '#ffb648', 1.6, 1.5, 5.62, 0.66); sign('LOOK TO LAND', 'You glide to where you look', '#8dffa4', -1.6, 1.5, 5.62, 0.66); return win;
}
function join(a, b) { const g = new THREE.BufferGeometry(), n = a.attributes.position.count; for (const k of ['position', 'normal', 'uv']) { const x = a.attributes[k], y = b.attributes[k], o = new Float32Array(x.array.length + y.array.length); o.set(x.array); o.set(y.array, x.array.length); g.setAttribute(k, new THREE.BufferAttribute(o, x.itemSize)); } g.setIndex([...a.index.array, ...[...b.index.array].map((i) => i + n)]); return g; }
