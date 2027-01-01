import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { cbox, paint, boxUV, merge, tube, slab } from './geo.js';
import { Screen, TEX } from './textures.js';
import { pbr } from './look.js';
import { V } from './util.js';

/*
  The field watch on your left wrist. Worn, it is 5 cm wide and shows the time, your health and what to do next.
  Look at it and the same watch lifts off the strap, turns to you and grows until you can press its buttons.
  Built at menu size (the screen is 21 cm wide) and worn at SMALL times that.
*/
export const SMALL = 0.225;
const STEEL = 0x3a3d3c, DARK = 0x1b1d1c, BRASS = 0x9a8450, WEB = 0x474b34;
const round = (w, h, r, C = THREE.Shape) => { const s = new C(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s; };
const solid = (s, d, b, seg = 10) => toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4, curveSegments: seg }).translate(0, 0, b), 0.7);
/** A knob with a milled edge, pointing along X. */
const knob = (r, l, teeth) => { const s = new THREE.Shape(); for (let i = 0; i < teeth * 2; i++) { const a = i / teeth * Math.PI, q = i & 1 ? r : r * 0.9; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } s.closePath(); return toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), 0.5).rotateY(Math.PI / 2); };

/** The case round the screen: bezel, screws, buttons, crown and the two ends of the strap. */
export function watchCase() {
  const P = [], add = (g, c) => P.push(paint(g, c)); add(solid(round(0.262, 0.212, 0.05), 0.044, 0.007).translate(0, 0, -0.036), STEEL);
  const ring = round(0.25, 0.2, 0.044); ring.holes.push(round(0.2, 0.149, 0.014, THREE.Path)); add(solid(ring, 0.016, 0.003).translate(0, 0, 0.004), DARK);
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { add(tube(0.0062, 0.0062, 0.003, 20).translate(x * 0.108, y * 0.0835, 0.0205), 0x8a8d88); add(cbox(0.009, 0.0016, 0.0012, 0.0003).rotateZ(x * y * 0.7).translate(x * 0.108, y * 0.0835, 0.022), 0x0c0d0c); }
  for (const y of [-0.052, 0.052]) { add(solid(round(0.03, 0.02, 0.005), 0.016, 0.003).rotateY(-Math.PI / 2).translate(-0.124, y, -0.014), 0x5b5e5a); add(solid(round(0.03, 0.02, 0.005), 0.016, 0.003).rotateY(Math.PI / 2).translate(0.124, y, -0.014), 0x5b5e5a); } add(tube(0.008, 0.008, 0.012, 24).rotateY(Math.PI / 2).translate(0.133, 0, -0.014), 0x777a75); add(knob(0.0155, 0.014, 22).translate(0.1375, 0, -0.014), BRASS); for (const s of [-1, 1]) add(cbox(0.01, 0.045, 0.02, 0.004).translate(0.136, s * 0.026, -0.014), STEEL);
  for (const s of [-1, 1]) { for (const x of [-0.078, 0.078]) add(cbox(0.02, 0.04, 0.026, 0.006).rotateX(s * 0.35).translate(x, s * 0.112, -0.02), STEEL); add(tube(0.0045, 0.0045, 0.14, 16).rotateY(Math.PI / 2).translate(0, s * 0.122, -0.022), 0x9a9c97); }
  const soft = [-1, 1].map((s) => { const o = [], n = []; for (let i = 0; i <= 10; i++) { const t = i / 10, y = s * (0.112 + Math.sin(t * 1.2) * 0.058), z = -0.017 - (1 - Math.cos(t * 1.2)) * 0.075; o.push([z, y]); n.unshift([z - 0.011, y - s * 0.002]); } return paint(toCreasedNormals(slab([...o, ...n], 0.132, 0.002), 0.9), WEB); });
  const g = new THREE.Group(), m = (x, mat) => { const k = new THREE.Mesh(x, mat); k.castShadow = true; g.add(k); }; m(boxUV(merge(P), 6), pbr({ vertexColors: true, metalness: 0.75, roughness: 0.42, envMapIntensity: 1.1 })); m(boxUV(merge(soft), 5), strapMat());
  const t = new Screen(512, 48, (c) => { c.clearRect(0, 0, 512, 48); c.fillStyle = '#b9b294'; c.font = '700 30px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('D R O P Z O N E     F I E L D', 256, 34); }), l = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.014), new THREE.MeshBasicMaterial({ map: t.tex, transparent: true, toneMapped: false, color: 0xbbbbbb })); l.position.set(0, 0.0865, 0.0206); g.add(l); return g;
}
let web; const strapMat = () => (web ||= pbr({ vertexColors: true, map: TEX.fabric.map, normalMap: TEX.fabric.normal, roughness: 0.95 }));

/** The band that stays on your wrist, in the space of the left hand. */
export function strap() {
  const s = new THREE.Shape().absellipse(0, 0, 0.0365, 0.041, 0, Math.PI * 2), h = new THREE.Path().absellipse(0, 0, 0.0338, 0.0383, 0, Math.PI * 2); s.holes.push(h); const band = solid(s, 0.028, 0.0008, 40), P = [paint(band, WEB)], B = [];
  const k2 = new THREE.Shape().absellipse(0, 0, 0.0381, 0.0426, 0, Math.PI * 2); k2.holes.push(new THREE.Path().absellipse(0, 0, 0.036, 0.0405, 0, Math.PI * 2)); for (const z of [0.003, 0.0205]) P.push(paint(solid(k2, 0.0035, 0.0005, 32).translate(0, 0, z), 0x3a3e2b)); /* stitched edges */
  B.push(paint(cbox(0.003, 0.022, 0.031, 0.001).translate(0.0375, 0, 0.014), 0x7f827c), paint(cbox(0.0035, 0.004, 0.024, 0.001).translate(0.039, 0, 0.014), DARK), paint(cbox(0.024, 0.0032, 0.03, 0.001).rotateZ(0.25).translate(0.016, 0.0385, 0.014), DARK));
  const g = new THREE.Group(); for (const [l, m] of [[P, strapMat()], [B, pbr({ vertexColors: true, metalness: 0.7, roughness: 0.45 })]]) { const x = new THREE.Mesh(boxUV(merge(l), 22), m); x.castShadow = true; g.add(x); } g.position.set(-0.024, 0.001, 0.05); return g;
}
/** Where the watch sits while you wear it: on the back of the left hand's wrist, readable with your arm across your chest. */
export const WORN = { p: V(-0.0665, 0.001, 0.064), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, -1, 0), V(-1, 0, 0))) };

const two = (n) => String(n).padStart(2, '0');
/** What the small screen shows. d: {hp, time, alt, line, sub, pulse, seats} */
export function face(g, s, d, FONT) {
  const low = d.hp <= 40, C = low ? '#ff6b4a' : '#b8e08a'; g.fillStyle = low ? '#220b06' : '#0c110a'; g.fillRect(0, 0, 512, 384); const big = d.alt !== null ? String(Math.round(d.alt)) : d.time; g.textBaseline = 'alphabetic';
  s.text(d.alt !== null ? 'METRES UP' : d.day, 42, 74, 40, '#9c9682', 'left', 700); s.text(String(Math.round(d.hp)), 470, 78, 54, C, 'right', 700); g.fillStyle = C; g.fillRect(338, 50, 30, 10); g.fillRect(348, 40, 10, 30);
  g.fillStyle = d.alt !== null && d.alt < 150 ? '#ff6b4a' : '#f4ecd2'; const T = d.alt === null && d.head !== undefined; g.font = `700 ${T ? 132 : 190}px ${FONT}`; g.textAlign = 'center'; g.fillText(big, 256, T ? 192 : 236); for (let i = 0; i < 20; i++) { g.fillStyle = i < d.hp / 5 ? C : '#2a2e24'; g.fillRect(40 + i * 21.8, T ? 208 : 264, 17, T ? 18 : 26); } if (T) { g.fillStyle = C; for (let i = 0; i < 2; i++) { g.globalAlpha = i < d.stims ? 1 : 0.2; g.fillRect(262 + i * 20, 42, 12, 28); g.fillRect(266 + i * 20, 70, 4, 9); } for (let i = 0; i < 2; i++) { g.globalAlpha = i < (d.nades ?? 0) ? 1 : 0.2; g.beginPath(); g.ellipse(316 + i * 22, 60, 8, 10, 0, 0, 7); g.fill(); g.fillRect(312 + i * 22, 43, 8, 6); } g.globalAlpha = 1; tape(g, 26, 236, 460, 66, d.head, d.marks, FONT); } if (d.line) { let z = 46; g.font = `700 ${z}px ${FONT}`; while (g.measureText(d.line).width > 430 && z > 22) { z -= 2; g.font = `700 ${z}px ${FONT}`; } g.fillStyle = '#ffb648'; g.fillText(d.line, 256, 346); }
}
/** A strip of compass with a mark for everything that matters. The one in amber is the job. d: degrees from north */
export function tape(g, x, y, w, h, d, marks, FONT) {
  const k = w / 150; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#191e15'; g.fillRect(x, y, w, h); g.textAlign = 'center'; for (let t = Math.ceil((d - 78) / 15) * 15; t <= d + 78; t += 15) { const n = ((t % 360) + 360) % 360, p = x + w / 2 + (t - d) * k, m = n % 45 === 0; g.fillStyle = m ? '#f4ecd2' : '#6f6b5a'; g.fillRect(p - 1.5, y, 3, m ? 7 : 12); if (m) { g.font = `700 ${h * 0.42}px ${FONT}`; g.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][n / 45], p, y + h * 0.47); } }
  for (const m of marks || []) { let o = ((m.b - d + 540) % 360) - 180; const off = Math.abs(o) > 70; o = Math.max(-70, Math.min(70, o)); const p = x + w / 2 + o * k, c = y + h * 0.76, s = h * 0.15; g.fillStyle = m.css; g.beginPath(); if (off) { const u = Math.sign(o); g.moveTo(p + u * s, c); g.lineTo(p - u * s, c - s); g.lineTo(p - u * s, c + s); } else { g.moveTo(p, c - s * 1.2); g.lineTo(p + s, c); g.lineTo(p, c + s * 1.2); g.lineTo(p - s, c); } g.fill(); if (!off && Math.abs(o) < 12) { g.font = `700 ${h * 0.3}px ${FONT}`; g.textAlign = o > 0 ? 'left' : 'right'; g.fillText(m.d + ' m', p + (o > 0 ? 1 : -1) * s * 1.6, c + h * 0.11); g.textAlign = 'center'; } } g.fillStyle = '#ffb648'; g.beginPath(); g.moveTo(x + w / 2 - 7, y); g.lineTo(x + w / 2 + 7, y); g.lineTo(x + w / 2, y + 10); g.fill(); g.restore();
}
export const clock = () => { const t = new Date(); return [`${two(t.getHours())}:${two(t.getMinutes())}`, t.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase()]; };

