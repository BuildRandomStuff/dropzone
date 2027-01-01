import * as THREE from 'three';
import { cbox, boxUV, plump } from './geo.js';
import { V, clamp, clamp01, lerp, noise, smooth } from './util.js';

// Trench walls follow the exact outline of every trench joined together, so bends and junctions cannot leave gaps.
const F = { q: 99, depth: 0, seg: null }, STEP = 0.5;
/** How far outside the nearest trench wall a point is (negative inside), with that trench's depth. Shared result. */
export function field(T, x, z) {
  F.q = 99; F.depth = 0; F.seg = null; const c = T.hash.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)); if (!c) return F;
  for (const s of c) { const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.len), q = Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t) - s.half; if (q < F.q) { F.q = q; F.depth = lerp(s.ad, s.bd, t / s.len); F.seg = s; } } return F;
}
/** Closed outlines at distance `iso` from the trench edge, as evenly spaced points. */
export function* outlines(T, iso, gap) {
  const X0 = -118, Z0 = -200, nx = 236 / STEP, nz = 400 / STEP, W = nx + 1, f = new Float32Array(W * (nz + 1)); for (let j = 0; j <= nz; j++) { for (let i = 0; i <= nx; i++) f[j * W + i] = field(T, X0 + i * STEP, Z0 + j * STEP).q - iso || 1e-5; if (j % 90 === 0) yield null; }
  const pts = new Map(), adj = new Map(), cross = (i, j, vert) => { const k = (j * W + i) * 2 + vert; if (!pts.has(k)) { const p = f[j * W + i], q = vert ? f[(j + 1) * W + i] : f[j * W + i + 1], t = clamp01(p / (p - q)); pts.set(k, [X0 + (i + (vert ? 0 : t)) * STEP, Z0 + (j + (vert ? t : 0)) * STEP]); } return k; }, link = (p, q) => { (adj.get(p) || adj.set(p, []).get(p)).push(q); (adj.get(q) || adj.set(q, []).get(q)).push(p); };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const A = f[j * W + i] < 0, B = f[j * W + i + 1] < 0, C = f[(j + 1) * W + i + 1] < 0, D = f[(j + 1) * W + i] < 0; if (A === B && B === C && C === D) continue; const e = []; if (A !== B) e.push(cross(i, j, 0)); if (B !== C) e.push(cross(i + 1, j, 1)); if (C !== D) e.push(cross(i, j + 1, 0)); if (D !== A) e.push(cross(i, j, 1)); if (e.length === 2) link(e[0], e[1]); else if (A) { link(e[0], e[3]); link(e[1], e[2]); } else { link(e[0], e[1]); link(e[2], e[3]); } }
  yield null; const out = [], done = new Set();
  for (const k0 of adj.keys()) { if (done.has(k0)) continue; const loop = []; let k = k0; while (k !== undefined) { done.add(k); loop.push(pts.get(k)); k = adj.get(k).find((n) => !done.has(n)); } if (loop.length < 8) continue; loop.push(loop[0]); const L = [0]; for (let i = 1; i < loop.length; i++) L.push(L[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1])); const n = Math.max(4, Math.round(L.at(-1) / gap)), r = []; let i = 1; for (let m = 0; m < n; m++) { const d = m / n * L.at(-1); while (L[i] < d) i++; const t = (d - L[i - 1]) / (L[i] - L[i - 1] || 1); r.push([lerp(loop[i - 1][0], loop[i][0], t), lerp(loop[i - 1][1], loop[i][1], t)]); } out.push(r); }
  return out;
}
const grad = (T, x, z, o) => { const e = 0.12, a = field(T, x + e, z).q, b = field(T, x - e, z).q, c = field(T, x, z + e).q, d = field(T, x, z - e).q; o.set(a - b, 0, c - d); return o.lengthSq() > 1e-6 ? o.normalize() : o.set(1, 0, 0); };
const geom = (P, U, C, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
const place = (B, g, mat, tint) => { g.computeBoundingBox(); const c = g.boundingBox.getCenter(V()); g.translate(-c.x, 0, -c.z); B.add(g, new THREE.Matrix4().makeTranslation(c.x, 0, c.z), mat, tint); };

/** One unbroken skin of earth: floor sheet, side walls and the thrown-up bank along the edge. */
export function* earth(map) {
  const T = map.terrain, B = map.batch, n = V();
  for (const team of [0, 1]) for (let bx = -120; bx < 120; bx += 24) for (let b = 0; b < 7; b++) { // floor
    const X = bx, Z = team ? -200 + b * 24 : 32 + b * 24, id = new Map(), P = [], U = [], C = [], I = [], q = (i, j) => field(T, X + i, Z + j).q, vert = (i, j) => { const k = j * 64 + i; if (id.has(k)) return id.get(k); const x = X + i, z = Z + j, d = field(T, x, z).depth; P.push(x, T.base(x, z) - d - (d < 0.12 ? 0.06 : 0) + noise(x * 1.7, z * 1.7, 5) * 0.05, z); U.push(x * 0.5, z * 0.5); { const w = 1.0 + noise(x * 0.8, z * 0.8, 23) * 0.7; C.push(w, w, w); } id.set(k, id.size); return id.size - 1; };
    for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) { if (Math.min(q(i, j), q(i + 1, j), q(i, j + 1), q(i + 1, j + 1), q(i + 0.5, j + 0.5)) > 0.4) continue; const a = vert(i, j), c = vert(i + 1, j), d = vert(i, j + 1), e = vert(i + 1, j + 1); I.push(a, d, c, c, d, e); } if (I.length) place(B, geom(P, U, C, I), 'mud', 0xb5a492);
  }
  yield; const loops = yield* outlines(T, 0.1, 0.62);
  for (const L of loops) {
    const N = L.length, rows = L.map(([x, z]) => { grad(T, x, z, n); const f = field(T, x, z), d = f.depth, k = smooth(0.1, 1, d), lip = T.base(x + n.x * 0.2, z + n.z * 0.2), w = noise(x * 0.9, z * 0.9, 41), h = (0.07 + w * 0.13) * k; return [[0.02, T.base(x, z) - d - 0.2], [0.03, lip - d * 0.5], [0, lip + h * 0.55 - 0.02], [0.16, lip + h], [0.5, T.base(x + n.x * 0.6, z + n.z * 0.6) + h * 0.75], [0.95 + w * 0.5, T.base(x + n.x * 1.2, z + n.z * 1.2) - 0.14]].map(([o, y]) => [x + n.x * o, y, z + n.z * o, d]); }), flip = (() => { grad(T, L[0][0], L[0][1], n); const m = L[1]; return (m[0] - L[0][0]) * n.z - (m[1] - L[0][1]) * n.x > 0; })();
    for (let s = 0; s < N; s += 26) { const P = [], U = [], C = [], I = [], e = Math.min(26, N - s), D = [0.5, 1.0, 1.7, 2.1, 2.15, 2.1]; for (let i = 0; i <= e; i++) rows[(s + i) % N].forEach((p, r) => { P.push(p[0], p[1], p[2]); U.push(p[0] * 0.42 + (r < 3 ? p[1] * 0.4 : 0), p[2] * 0.42 + (r < 3 ? p[1] * 0.4 : 0)); C.push(D[r], D[r], D[r]); if (i && r) { const a = (i - 1) * 6 + r - 1, b = a + 1, c = a + 6, d = c + 1; if (flip) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); } }); place(B, geom(P, U, C, I), 'mud', 0xd8c6b2); }
    yield;
  }
}

/** Boards, posts, sandbags and the collision walls, laid along the same outline. */
export function* boards(map) {
  const T = map.terrain, R = map.R, B = map.batch, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = V(), S1 = V(1, 1, 1), up = V(0, 1, 0), n = V(), bag = plump(boxUV(cbox(0.56, 0.21, 0.34, 0.075), 1.4)), loops = yield* outlines(T, 0, 1.05); let c = 0;
  for (const L of loops) for (let i = 0; i < L.length; i++) {
    const p = L[i], q = L[(i + 1) % L.length], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, pl = Math.hypot(q[0] - p[0], q[1] - p[1]); if (pl < 0.05) continue; grad(T, x, z, n); let dx = (q[0] - p[0]) / pl, dz = (q[1] - p[1]) / pl; const nl = Math.sign(n.x * -dz + n.z * dx) || 1, nx = -dz * nl, nz = dx * nl, f = field(T, x, z), dep = f.depth, seg = f.seg; if (!seg || dep < 0.25) continue; const kind = seg.kind, s = seg.team ? -1 : 1, front = kind === 'front', foe = nz * s < -0.4, rot = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-dz, dx)), lip = T.base(x + nx * 0.35, z + nz * 0.35), floor = T.base(x, z) - dep, top = lip + 0.08, h = top - floor + 0.25;
    const metal = R() < 0.14, tint = metal ? 0x6e5a4a : [0xb9ac9a, 0x9c907f, 0xc7b8a2, 0x8f8372][(R() * 4) | 0], ao = (_, y) => lerp(0.9, 1.25, clamp01((y - floor) / dep)), rowsN = metal ? 1 : 4, ph = h / rowsN;
    if (metal) { const g = new THREE.PlaneGeometry(pl * 1.08, h + 0.05, 18, 1), v = g.attributes.position; for (let k = 0; k < v.count; k++) v.setZ(k, Math.cos(v.getX(k) / pl * Math.PI * 12) * 0.022); g.computeVertexNormals(); boxUV(g, 0.6); M.compose(P.set(x + nx * 0.01, floor - 0.2 + h / 2, z + nz * 0.01), Q.copy(rot).multiply(new THREE.Quaternion().setFromAxisAngle(up, nl > 0 ? Math.PI : 0)), S1); B.add(g, M, 'metal', [0x5e3018, 0x4c4038, 0x6e3c20][(R() * 3) | 0], ao); } else for (let r = 0; r < rowsN; r++) { const g = boxUV(new THREE.BoxGeometry(pl * 1.07 + (metal ? 0 : (r & 1) * 0.03), ph * (metal ? 1 : 0.95), metal ? 0.05 : 0.045 + R() * 0.02), 0.55), u = g.attributes.uv, o1 = (c * 0.37 + r * 0.21) % 1, o2 = ((c + r) % 4) * 0.25; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) + o1, u.getY(k) + o2); Q.copy(rot); if (!metal) Q.multiply(new THREE.Quaternion().setFromEuler(E.set(0, 0, (R() - 0.5) * 0.02))); M.compose(P.set(x + nx * 0.03, floor - 0.2 + ph * (r + 0.5), z + nz * 0.03), Q, S1); B.add(g, M, metal ? 'metal' : 'wood', metal ? tint : [tint, 0xa79a88, 0xb5a691][(R() * 3) | 0], ao); }
    if (i % 2 === 0) { M.compose(P.set(p[0] - nx * 0.05, floor + h / 2 - 0.1, p[1] - nz * 0.05), rot, S1); B.add(boxUV(new THREE.BoxGeometry(0.11, h + 0.12, 0.1), 1), M, 'wood', 0x7d7060, ao); }
    let rows = front ? (foe ? 2 : 1) : kind === 'support' ? 1 : 0; if (front && foe && i % 6 === 3) rows = 1; if (dep < 1.2) rows = 0;
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) { const al = (k - 0.5 + (r % 2 ? 0.25 : 0)) * pl * 0.5; Q.setFromEuler(E.set((R() - 0.5) * 0.16, Math.atan2(-dz, dx) + (R() - 0.5) * 0.22, (R() - 0.5) * 0.14)); M.compose(P.set(x + nx * 0.26 + dx * al, lip + 0.17 + r * 0.18, z + nz * 0.26 + dz * al), Q, S1); B.add(bag, M, 'bag', [0xffffff, 0xd8cdb8, 0xe8dcc6][(R() * 3) | 0]); }
    const H = top + rows * 0.19 - floor + 0.42; map.world.addBox(x + nx * 0.29, floor - 0.4 + H / 2, z + nz * 0.29, pl * 0.53, H / 2, 0.29, rot, { kind: rows ? 'bag' : metal ? 'metal' : 'wood' }); c++; if (c % 60 === 0) yield;
  }
}
