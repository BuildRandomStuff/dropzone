import * as THREE from 'three';
import { clamp, clamp01 } from './util.js';

// Soft light worked out once while you fall. Every metre of the battlefield remembers how much sky it sees, whether the sun
// reaches it, and how much lamp and fire light it gets. Walls, soldiers, guns and hands all read it with one texture lookup.
export const BOX = { value: new Float32Array(8) }, VOL = { value: new THREE.Data3DTexture(new Uint8Array([0, 0, 255, 255]), 1, 1, 1) };
const T = VOL.value; T.format = THREE.RGBAFormat; T.minFilter = T.magFilter = THREE.LinearFilter; T.unpackAlignment = 1; T.needsUpdate = true; T.clone = () => T; // every material shares this one
BOX.value.set([0, 9e5, 0, 1, 1, 1, 1, 1]);

const DIRS = [[0, 1, 0, 0.16]]; for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; DIRS.push([Math.cos(a) * 0.42, 0.907, Math.sin(a) * 0.42, 0.09]); } for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.2; DIRS.push([Math.cos(a) * 0.86, 0.51, Math.sin(a) * 0.86, 0.06]); }

export class LightField {
  /** area: {x0,x1,z0,z1,y0,ny} in metres, one sample per metre. */
  constructor(area) { Object.assign(this, area); this.nx = area.x1 - area.x0; this.nz = area.z1 - area.z0; this.L = this.nx * this.nz; this.N = this.L * this.ny; this.occ = new Uint8Array(this.N); this.data = new Uint8Array(this.N * 4); }

  *bake(map, sun) {
    const { nx, nz, ny, L, N, occ, x0, z0, y0 } = this, H = map.world.heightFn, doors = new Set(map.doors.map((d) => d.box)), lab = { label: 'Lighting the battlefield' };
    for (let z = 0; z < nz; z++) { for (let x = 0; x < nx; x++) { const h = H(x0 + x + 0.5, z0 + z + 0.5) - y0; for (let y = 0; y < ny && y < h; y++) occ[x + nx * z + L * y] = Math.min(1, h - y) * 255; } if (z % 12 === 0) yield lab; }
    let k = 0; for (const b of map.world.boxes) {
      if (b.ref || doors.has(b) || b.cy < -50) continue; const s = [b.hx, b.hy, b.hz].sort((p, q) => p - q), c = Math.min(1, s[1] / 0.45) * Math.min(1, s[2] / 0.45) * 255; if (c < 20) continue; const r = b.r, hx = Math.max(b.hx, 0.5), hy = Math.max(b.hy, 0.5), hz = Math.max(b.hz, 0.5), e = 0.6;
      const xa = Math.max(0, Math.floor(b.cx - b.ex - e - x0)), xb = Math.min(nx - 1, Math.floor(b.cx + b.ex + e - x0)), za = Math.max(0, Math.floor(b.cz - b.ez - e - z0)), zb = Math.min(nz - 1, Math.floor(b.cz + b.ez + e - z0)), ya = Math.max(0, Math.floor(b.cy - b.ey - e - y0)), yb = Math.min(ny - 1, Math.floor(b.cy + b.ey + e - y0));
      for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) { const dx = x0 + x + 0.5 - b.cx, dy = y0 + y + 0.5 - b.cy, dz = z0 + z + 0.5 - b.cz; if (Math.abs(dx * r[0] + dy * r[1] + dz * r[2]) > hx || Math.abs(dx * r[3] + dy * r[4] + dz * r[5]) > hy || Math.abs(dx * r[6] + dy * r[7] + dz * r[8]) > hz) continue; const i = x + nx * z + L * y; if (occ[i] < c) occ[i] = c; } if (++k % 300 === 0) yield lab;
    }
    const sky = (this.sky = new Float32Array(N)); for (const d of DIRS) for (const _ of this._sweep(d, (i, v) => { sky[i] += v * d[3]; })) yield lab;
    // Light that bounces round corners and through doorways
    const B = Float32Array.from(sky), F = 0.8, st = [1, nx, L]; for (const dir of [1, -1]) { for (let n = 0, i = dir > 0 ? 0 : N - 1; n < N; n++, i += dir) { if (occ[i] > 127) { B[i] = 0; continue; } let m = B[i]; for (const s of st) { const j = i - s * dir; if (j >= 0 && j < N && B[j] * F > m) m = B[j] * F; } B[i] = m; if ((n & 131071) === 0) yield lab; } }
    const D = this.data; for (let i = 0; i < N; i++) { D[i * 4 + 3] = clamp01(sky[i] * 0.78 + B[i] * 0.22) * 255; if ((i & 262143) === 0) yield lab; } this.sky = null;
    let q = 0; for (const l of map.lamps) { this._lamp(l, 8, 0, 1); if (++q % 6 === 0) yield lab; } for (const f of map.fires) { this._lamp({ x: f.p.x, y: f.p.y + 0.9, z: f.p.z }, 15, 1, 1.5 * f.k); yield lab; }
    yield* this.sun(sun); yield* this._fill([0, 1, 3]); this.ready = true;
  }
  /** Carry light down through the grid, one layer at a time. */
  *_sweep(d, put) {
    const { nx, nz, ny, L, occ } = this, sx = d[0] / d[1], sz = d[2] / d[1], n = Math.max(1, Math.ceil(Math.max(Math.abs(sx), Math.abs(sz)))), fx = Math.floor(sx), fz = Math.floor(sz), ax = sx - fx, az = sz - fz, w = [(1 - ax) * (1 - az), ax * (1 - az), (1 - ax) * az, ax * az]; let up = new Float32Array(L).fill(1), cur = new Float32Array(L); const mid = []; for (let k = 1; k < n; k++) mid.push([Math.round(sx * k / n), Math.round(sz * k / n), k / n < 0.5 ? 0 : 1]); const cx = (v) => (v < 0 ? 0 : v >= nx ? nx - 1 : v), cz = (v) => (v < 0 ? 0 : v >= nz ? nz - 1 : v), X0 = new Int32Array(nx), X1 = new Int32Array(nx), XM = mid.map(() => new Int32Array(nx)); for (let x = 0; x < nx; x++) { X0[x] = cx(x + fx); X1[x] = cx(x + fx + 1); mid.forEach((m, j) => (XM[j][x] = cx(x + m[0]))); }
    for (let y = ny - 1; y >= 0; y--) { const o = L * y; for (let z = 0; z < nz; z++) { const a = nx * cz(z + fz), b = nx * cz(z + fz + 1), r = nx * z, mz = mid.map((m) => nx * cz(z + m[1]) + L * Math.min(ny - 1, y + m[2])); for (let x = 0; x < nx; x++) { let v = up[a + X0[x]] * w[0] + up[a + X1[x]] * w[1] + up[b + X0[x]] * w[2] + up[b + X1[x]] * w[3]; for (let j = 0; j < mz.length && v > 0; j++) v *= 1 - occ[mz[j] + XM[j][x]] / 255; const i = r + x; put(o + i, v); cur[i] = v * (1 - occ[o + i] / 255); } } const t = up; up = cur; cur = t; yield; }
  }
  *sun(dir) { const D = this.data; this.dir = dir.clone(); for (const _ of this._sweep([dir.x, Math.max(0.12, dir.y), dir.z], (i, v) => { D[i * 4 + 2] = v * 255; })) yield; yield* this._fill([2]); }
  _lamp(l, R, ch, k) {
    const { nx, nz, ny, L, occ, data: D, x0, y0, z0 } = this, px = l.x - x0, py = l.y - y0, pz = l.z - z0; for (let y = Math.max(0, Math.floor(py - R)); y < Math.min(ny, py + R); y++) for (let z = Math.max(0, Math.floor(pz - R)); z < Math.min(nz, pz + R); z++) for (let x = Math.max(0, Math.floor(px - R)); x < Math.min(nx, px + R); x++) {
      const dx = x + 0.5 - px, dy = y + 0.5 - py, dz = z + 0.5 - pz, d = Math.hypot(dx, dy, dz); if (d > R) continue; const i = x + nx * z + L * y; if (occ[i] > 127) continue; let v = k / (1 + d * d * 0.55) * (1 - d / R); const n = Math.ceil(d * 1.5); for (let s = 1; s < n && v > 0.003; s++) { const f = s / n, a = Math.floor(px + dx * f), b = Math.floor(pz + dz * f), c = Math.floor(py + dy * f); if (a >= 0 && b >= 0 && c >= 0 && a < nx && b < nz && c < ny) v *= 1 - occ[a + nx * b + L * c] / 255; }
      const j = i * 4 + ch, o = D[j] / 255; D[j] = Math.sqrt(clamp01(o * o + v)) * 255; }
  }
  /** Samples inside walls take the average of the free air beside them, so walls do not bleed. */
  *_fill(chs) { const { nx, L, N, occ, data: D } = this, st = [1, -1, nx, -nx, L, -L]; for (let i = 0; i < N; i++) { if ((i & 131071) === 0) yield; if (occ[i] <= 127) continue; let n = 0, a = 0, b = 0, c = 0; for (const s of st) { const j = i + s; if (j < 0 || j >= N || occ[j] > 127) continue; n++; a += D[j * 4 + chs[0]]; if (chs.length > 1) { b += D[j * 4 + chs[1]]; c += D[j * 4 + chs[2]]; } } const k = n ? 1 / n : 0; D[i * 4 + chs[0]] = a * k; if (chs.length > 1) { D[i * 4 + chs[1]] = b * k; D[i * 4 + chs[2]] = c * k; } } }

  show() { T.dispose(); T.image = { data: this.data, width: this.nx, height: this.nz, depth: this.ny }; T.needsUpdate = true; BOX.value.set([this.x0, this.y0, this.z0, 1, 1 / this.nx, 1 / this.ny, 1 / this.nz, 1]); }
  /** The sun moved because the weather changed: redo its shadows over the next few frames. */
  *resun(dir) { yield* this.sun(dir); T.needsUpdate = true; }
  static hide() { BOX.value.set([0, 9e5, 0, 1, 1, 1, 1, 1]); }
}

/** A warm glow around every lamp, all in one draw. */
export function halos(list, col = [1, 0.62, 0.28]) {
  const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.x, l.y, l.z])), 3)); g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Vector3(...col) } }, vertexShader: 'attribute vec3 at; varying vec2 v; varying float a; void main(){ v=position.xy; vec4 m=viewMatrix*vec4(at,1.0); float d=-m.z; a=smoothstep(0.5,2.5,d)*exp(-d*0.012); m.xyz*=1.0-min(0.25,d*0.3)/max(d,0.01); m.xy+=position.xy*(0.62+d*0.012); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform vec3 uC; varying vec2 v; varying float a; void main(){ float r=length(v), k=max(1.0-r,0.0); gl_FragColor=vec4(uC*(k*k*k*0.55+pow(k,9.0)*0.8)*a,1.0); }' })); m.frustumCulled = false; m.renderOrder = 6; return m;
}
