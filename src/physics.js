import * as THREE from 'three';

// Static collision: oriented boxes in a hash grid, plus an optional heightfield.
const CELL = 4;
const key = (x, z) => ((x + 2048) << 12) | (z + 2048);
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _step = new THREE.Vector3();
const _n = new THREE.Vector3();
const _near = [];

export class Box {
  constructor(cx, cy, cz, hx, hy, hz, quat, opts = {}) {
    this.hx = hx; this.hy = hy; this.hz = hz;
    this.r = new Float64Array(9);
    this.kind = opts.kind || 'wood';
    this.ref = opts.ref || null;
    this.enabled = true;
    this.stamp = 0;
    this.cells = [];
    this.setPose(cx, cy, cz, quat);
  }
  setPose(cx, cy, cz, quat) {
    this.cx = cx; this.cy = cy; this.cz = cz;
    const e = _m.makeRotationFromQuaternion(quat || _q.identity()).elements, r = this.r;
    r[0] = e[0]; r[1] = e[1]; r[2] = e[2]; r[3] = e[4]; r[4] = e[5]; r[5] = e[6]; r[6] = e[8]; r[7] = e[9]; r[8] = e[10];
    this.ex = Math.abs(r[0]) * this.hx + Math.abs(r[3]) * this.hy + Math.abs(r[6]) * this.hz;
    this.ey = Math.abs(r[1]) * this.hx + Math.abs(r[4]) * this.hy + Math.abs(r[7]) * this.hz;
    this.ez = Math.abs(r[2]) * this.hx + Math.abs(r[5]) * this.hy + Math.abs(r[8]) * this.hz;
  }
}

export class World {
  constructor(heightFn = null) { this.heightFn = heightFn; this.grid = new Map(); this.boxes = []; this.stamp = 0; this.maxH = 60; }

  add(box) { this.boxes.push(box); this._insert(box); return box; }
  addBox(cx, cy, cz, hx, hy, hz, quat, opts) { return this.add(new Box(cx, cy, cz, hx, hy, hz, quat, opts)); }
  _insert(b) {
    const x0 = Math.floor((b.cx - b.ex) / CELL), x1 = Math.floor((b.cx + b.ex) / CELL);
    const z0 = Math.floor((b.cz - b.ez) / CELL), z1 = Math.floor((b.cz + b.ez) / CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = key(x, z); let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = []));
      c.push(b); b.cells.push(c);
    }
  }
  remove(b) {
    for (const c of b.cells) { const i = c.indexOf(b); if (i >= 0) c.splice(i, 1); }
    b.cells.length = 0;
    const i = this.boxes.indexOf(b); if (i >= 0) this.boxes.splice(i, 1);
  }
  /** Move a dynamic box (doors, vehicles). */
  move(b, cx, cy, cz, quat) {
    for (const c of b.cells) { const i = c.indexOf(b); if (i >= 0) c.splice(i, 1); }
    b.cells.length = 0; b.setPose(cx, cy, cz, quat); this._insert(b);
  }

  query(x, z, r, out) {
    out.length = 0; const s = ++this.stamp;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const c = this.grid.get(key(i, j)); if (!c) continue;
      for (const b of c) if (b.stamp !== s && b.enabled) { b.stamp = s; out.push(b); }
    }
    return out;
  }

  groundNormal(x, z, out) {
    const e = 0.12, h = this.heightFn;
    return out.set(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize();
  }

  /** Push a sphere out of everything it touches. Returns true on contact and writes the last normal. */
  resolve(p, r, normal, boxes, ignore) {
    let hit = false;
    if (this.heightFn) {
      const h = this.heightFn(p.x, p.z);
      if (p.y - r < h + 0.5) {
        this.groundNormal(p.x, p.z, _n);
        const d = (p.y - h) * _n.y - r;
        if (d < 0) { p.addScaledVector(_n, -d); normal.copy(_n); hit = true; }
        const h2 = this.heightFn(p.x, p.z);
        if (p.y < h2) { p.y = h2 + r * 0.5; hit = true; }
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]; if (b.ref && b.ref === ignore) continue;
      const dx = p.x - b.cx, dy = p.y - b.cy, dz = p.z - b.cz;
      if (Math.abs(dx) > b.ex + r || Math.abs(dy) > b.ey + r || Math.abs(dz) > b.ez + r) continue;
      const m = b.r;
      const lx = dx * m[0] + dy * m[1] + dz * m[2], ly = dx * m[3] + dy * m[4] + dz * m[5], lz = dx * m[6] + dy * m[7] + dz * m[8];
      const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qy = Math.max(-b.hy, Math.min(b.hy, ly)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
      let nx = lx - qx, ny = ly - qy, nz = lz - qz, push;
      const d2 = nx * nx + ny * ny + nz * nz;
      if (d2 > r * r) continue;
      if (d2 > 1e-12) { const l = Math.sqrt(d2); push = r - l; nx /= l; ny /= l; nz /= l; } else {
        const ax = b.hx - Math.abs(lx), ay = b.hy - Math.abs(ly), az = b.hz - Math.abs(lz);
        nx = ny = nz = 0;
        if (ay <= ax && ay <= az) { ny = Math.sign(ly) || 1; push = ay + r; } else if (ax <= az) { nx = Math.sign(lx) || 1; push = ax + r; } else { nz = Math.sign(lz) || 1; push = az + r; }
      }
      const wx = m[0] * nx + m[3] * ny + m[6] * nz, wy = m[1] * nx + m[4] * ny + m[7] * nz, wz = m[2] * nx + m[5] * ny + m[8] * nz;
      p.x += wx * push; p.y += wy * push; p.z += wz * push;
      normal.set(wx, wy, wz); hit = true;
    }
    return hit;
  }

  /** March a sphere along delta. Stops at first contact. `out` receives the end position. */
  sphereCast(from, delta, r, out, normal, ignore) {
    const len = delta.length();
    out.copy(from);
    this.query(from.x + delta.x * 0.5, from.z + delta.z * 0.5, len * 0.5 + r + 0.1, _near);
    const n = Math.max(1, Math.min(80, Math.ceil(len / Math.max(0.02, r * 0.6))));
    _step.copy(delta).multiplyScalar(1 / n);
    for (let i = 0; i < n; i++) {
      out.add(_step);
      if (this.resolve(out, r, normal, _near, ignore)) { this.resolve(out, r, _n, _near, ignore); return true; }
    }
    return false;
  }

  /** Returns {dist, normal, kind, box} or null. The returned object is reused. */
  raycast(o, dir, max, ignore) {
    let best = max, bb = null, nx = 0, ny = 0, nz = 0;
    const s = ++this.stamp;
    let cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL);
    const sx = dir.x > 0 ? 1 : -1, sz = dir.z > 0 ? 1 : -1;
    const idx = Math.abs(1 / (dir.x || 1e-9)), idz = Math.abs(1 / (dir.z || 1e-9));
    let tx = ((dir.x > 0 ? (cx + 1) * CELL - o.x : o.x - cx * CELL)) * idx;
    let tz = ((dir.z > 0 ? (cz + 1) * CELL - o.z : o.z - cz * CELL)) * idz;
    let t = 0;
    while (t < best) {
      const c = this.grid.get(key(cx, cz));
      if (c) for (const b of c) {
        if (b.stamp === s || !b.enabled || (ignore && b.ref === ignore)) continue; b.stamp = s;
        const m = b.r, dx = o.x - b.cx, dy = o.y - b.cy, dz = o.z - b.cz;
        let t0 = 0, t1 = best, ax = -1, sg = 1, ok = true;
        for (let i = 0; i < 3; i++) {
          const j = i * 3, h = i === 0 ? b.hx : i === 1 ? b.hy : b.hz;
          const lo = dx * m[j] + dy * m[j + 1] + dz * m[j + 2], ld = dir.x * m[j] + dir.y * m[j + 1] + dir.z * m[j + 2];
          if (Math.abs(ld) < 1e-8) { if (Math.abs(lo) > h) { ok = false; break; } continue; }
          let a = (-h - lo) / ld, e = (h - lo) / ld, g = -1;
          if (a > e) { const q = a; a = e; e = q; g = 1; }
          if (a > t0) { t0 = a; ax = i; sg = g; }
          if (e < t1) t1 = e;
          if (t0 > t1) { ok = false; break; }
        }
        if (ok && ax >= 0 && t0 < best) { best = t0; bb = b; const j = ax * 3; nx = m[j] * sg; ny = m[j + 1] * sg; nz = m[j + 2] * sg; }
      }
      if (tx < tz) { t = tx; tx += CELL * idx; cx += sx; } else { t = tz; tz += CELL * idz; cz += sz; }
    }
    let ground = false;
    if (this.heightFn) {
      const h = this.heightFn; let a = 0, st = 0.4;
      if (o.y > this.maxH) { if (dir.y >= 0) a = best; else a = Math.min(best, (this.maxH - o.y) / dir.y); }
      let prev = a;
      while (a < best) {
        a = Math.min(best, a + st);
        const y = o.y + dir.y * a;
        if (y > this.maxH && dir.y >= 0) break;
        const g = h(o.x + dir.x * a, o.z + dir.z * a);
        if (y < g) {
          let lo = prev, hi = a;
          for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (o.y + dir.y * mid < h(o.x + dir.x * mid, o.z + dir.z * mid)) hi = mid; else lo = mid; }
          best = hi; ground = true; break;
        }
        prev = a; st = Math.min(1.6, 0.4 + a * 0.02 + Math.max(0, y - g) * 0.25);
      }
    }
    if (ground) {
      this.groundNormal(o.x + dir.x * best, o.z + dir.z * best, RAY.normal);
      RAY.dist = best; RAY.kind = this.groundKind || 'dirt'; RAY.box = null; return RAY;
    }
    if (!bb) return null;
    RAY.dist = best; RAY.normal.set(nx, ny, nz); RAY.kind = bb.kind; RAY.box = bb; return RAY;
  }

  /** True when nothing solid lies between a and b. */
  clear(a, b, slack = 0.15, ignore) {
    _d.subVectors(b, a); const l = _d.length(); if (l < 0.01) return true;
    return !this.raycast(a, _d.multiplyScalar(1 / l), Math.max(0.01, l - slack), ignore);
  }
}
const RAY = { dist: 0, normal: new THREE.Vector3(), kind: '', box: null };
export const tmpBoxes = [];
