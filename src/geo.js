import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Small modelling kit. Everything returns indexed geometry with position, normal, uv and color.
const col = new THREE.Color();

export function paint(g, color, shade) {
  col.set(color); const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const s = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; a[i * 3] = col.r * s; a[i * 3 + 1] = col.g * s; a[i * 3 + 2] = col.b * s; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}

/** Box-projected UVs, so textures keep the same real-world size on every part. */
export function boxUV(g, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

function index(g) {
  if (!g.index) { const n = g.attributes.position.count, a = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  return g;
}

/** Box with chamfered edges: 44 triangles, catches light on every edge. */
export function cbox(w, h, d, c = Math.min(w, h, d) * 0.14) {
  const x = w / 2, y = h / 2, z = d / 2, P = [], N = [], I = [];
  const quad = (a, b, cc, dd) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [dd[0] - a[0], dd[1] - a[1], dd[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((k) => k / l);
    const m = [(a[0] + cc[0]) / 2, (a[1] + cc[1]) / 2, (a[2] + cc[2]) / 2], flip = n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0, o = P.length / 3; if (flip) n = n.map((k) => -k);
    for (const q of [a, b, cc, dd]) { P.push(...q); N.push(...n); }
    if (flip) I.push(o, o + 2, o + 1, o, o + 3, o + 2); else I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (const s of [-1, 1]) {
    quad([s * x, -y + c, -z + c], [s * x, y - c, -z + c], [s * x, y - c, z - c], [s * x, -y + c, z - c]);
    quad([-x + c, s * y, -z + c], [x - c, s * y, -z + c], [x - c, s * y, z - c], [-x + c, s * y, z - c]);
    quad([-x + c, -y + c, s * z], [x - c, -y + c, s * z], [x - c, y - c, s * z], [-x + c, y - c, s * z]);
    for (const t of [-1, 1]) {
      quad([s * x, t * (y - c), -z + c], [s * (x - c), t * y, -z + c], [s * (x - c), t * y, z - c], [s * x, t * (y - c), z - c]);
      quad([s * x, -y + c, t * (z - c)], [s * (x - c), -y + c, t * z], [s * (x - c), y - c, t * z], [s * x, y - c, t * (z - c)]);
      quad([-x + c, s * y, t * (z - c)], [-x + c, s * (y - c), t * z], [x - c, s * (y - c), t * z], [x - c, s * y, t * (z - c)]);
      for (const r of [-1, 1]) quad([s * x, t * (y - c), r * (z - c)], [s * (x - c), t * y, r * (z - c)], [s * (x - c), t * (y - c), r * z], [s * (x - c), t * (y - c), r * z]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); return g;
}

/** Makes a boxy shape look stuffed and round by bending only its shading. */
export function plump(g, k = 0.72) { g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), a = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i) / s.x / s.x, p.getY(i) / s.y / s.y, p.getZ(i) / s.z / s.z).normalize(); a.fromBufferAttribute(n, i).lerp(v, k).normalize(); n.setXYZ(i, a.x, a.y, a.z); } return g; }

/** Cylinder along Z (front radius, back radius). */
export function tube(rf, rb, len, seg = 12, open = false) { return new THREE.CylinderGeometry(rb, rf, len, seg, 1, open).rotateX(Math.PI / 2); }

/** Side profile given as [z,y] points, extruded across X with a bevelled edge. */
export function slab(pts, width, bevel = 0.003) {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, width - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -width / 2 + bevel); g.rotateY(-Math.PI / 2); return index(g);
}

export function merge(list) {
  const out = list.filter(Boolean).map((g) => { index(g); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); g.morphAttributes = {}; g.clearGroups(); return g; });
  return out.length ? mergeGeometries(out, false) : null;
}

/** Collects static geometry and bakes it into a few big meshes per map square and material. */
export class Batcher {
  constructor(size = 64) { this.size = size; this.cells = new Map(); this.meshes = []; this._m3 = new THREE.Matrix3(); }
  add(geo, matrix, mat, tint = 0xffffff, shade = null) {
    const e = matrix.elements, k = `${Math.floor(e[12] / this.size)},${Math.floor(e[14] / this.size)},${mat}`;
    let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { mat, items: [], v: 0, i: 0 }));
    c.items.push({ geo, m: matrix.clone(), tint: new THREE.Color(tint), shade }); c.v += geo.attributes.position.count; c.i += geo.index ? geo.index.count : geo.attributes.position.count;
  }
  *build(parent, materials, opts = {}) {
    const n = this.cells.size; let q = 0; const v = new THREE.Vector3();
    for (const c of this.cells.values()) {
      const P = new Float32Array(c.v * 3), N = new Float32Array(c.v * 3), U = new Float32Array(c.v * 2), C = new Float32Array(c.v * 3), I = new Uint32Array(c.i); let vo = 0, io = 0, cnt = 0;
      for (const it of c.items) {
        const a = it.geo.attributes, nv = a.position.count, nm = this._m3.getNormalMatrix(it.m);
        for (let j = 0; j < nv; j++) {
          v.fromBufferAttribute(a.position, j).applyMatrix4(it.m); P[(vo + j) * 3] = v.x; P[(vo + j) * 3 + 1] = v.y; P[(vo + j) * 3 + 2] = v.z;
          const s = it.shade ? it.shade(v.x, v.y, v.z) : 1;
          v.fromBufferAttribute(a.normal, j).applyMatrix3(nm).normalize(); N[(vo + j) * 3] = v.x; N[(vo + j) * 3 + 1] = v.y; N[(vo + j) * 3 + 2] = v.z;
          if (a.uv) { U[(vo + j) * 2] = a.uv.getX(j); U[(vo + j) * 2 + 1] = a.uv.getY(j); }
          const r = a.color ? a.color.getX(j) : 1, g = a.color ? a.color.getY(j) : 1, b = a.color ? a.color.getZ(j) : 1;
          C[(vo + j) * 3] = r * it.tint.r * s; C[(vo + j) * 3 + 1] = g * it.tint.g * s; C[(vo + j) * 3 + 2] = b * it.tint.b * s;
        }
        if (it.geo.index) for (let j = 0; j < it.geo.index.count; j++) I[io + j] = it.geo.index.getX(j) + vo; else for (let j = 0; j < nv; j++) I[io + j] = vo + j;
        vo += nv; io += it.geo.index ? it.geo.index.count : nv;
        if (++cnt % 60 === 0) yield { p: q / n };
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, materials[c.mat]); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = opts.cast !== false && c.mat !== 'wire' && c.mat !== 'mud'; m.userData.mat = c.mat; m.userData.center = g.boundingSphere.center; parent.add(m); this.meshes.push(m); q++; yield { p: q / n };
    }
    this.cells.clear();
  }
}
