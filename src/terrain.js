import * as THREE from 'three';
import { TEX } from './textures.js';
import { outer } from './outland.js';
import { clamp, clamp01, fbm, noise, smooth, rng, lerp } from './util.js';

// Heightfield with sharp-walled trenches cut into it. Shells dig real craters in it at runtime.
/** How far back the bases stand from where their plans were drawn. */
export const PUSH = 40, far = (z) => (z > 140 ? z + PUSH : z);
export const HX = 200, HZ = 340;            // half size of the playable map
const W = HX * 2 + 1, L = HZ * 2 + 1, WALL = 0.3, CH = 40, SC = 8;
const INFO = { d: 99, depth: 0, px: 0, pz: 0, seg: null, half: 1.25 };

export class Terrain {
  constructor(seed = 7) { this.H = new Float32Array(W * L); this.H0 = null; this.mask = new Uint8Array(W * L); this.segs = []; this.hash = new Map(); this.rand = rng(seed); this.group = new THREE.Group(); this.chunks = []; this.scorch = new Uint8Array(W * L); this.craters = []; }

  addTrench(points, half = 1.25, tag = {}) {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az, ad] = points[i], [bx, bz, bd] = points[i + 1], len = Math.hypot(bx - ax, bz - az);
      const s = { ax, az, bx, bz, ad, bd, len, dx: (bx - ax) / len, dz: (bz - az) / len, half, id: this.segs.length, ...tag }; this.segs.push(s); const r = half + 3;
      for (let x = Math.floor((Math.min(ax, bx) - r) / SC); x <= Math.floor((Math.max(ax, bx) + r) / SC); x++) for (let z = Math.floor((Math.min(az, bz) - r) / SC); z <= Math.floor((Math.max(az, bz) + r) / SC); z++) { const k = x * 4096 + z; let c = this.hash.get(k); if (!c) this.hash.set(k, (c = [])); c.push(s); }
    }
  }
  /** Nearest trench centre line. Shared result object: read it straight away. */
  trench(x, z, skip) {
    INFO.d = 99; INFO.depth = 0; INFO.seg = null; const c = this.hash.get(Math.floor(x / SC) * 4096 + Math.floor(z / SC)); if (!c) return INFO;
    for (const s of c) { if (s === skip) continue; const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.len), px = s.ax + s.dx * t, pz = s.az + s.dz * t, d = Math.hypot(x - px, z - pz); if (d < INFO.d) { INFO.d = d; INFO.px = px; INFO.pz = pz; INFO.depth = lerp(s.ad, s.bd, t / s.len); INFO.seg = s; INFO.half = s.half; } }
    return INFO;
  }
  base(x, z) { return Math.abs(x) > HX || Math.abs(z) > HZ ? outer(this, x, z) : this.edge(x, z); }
  edge(x, z) {
    const u = clamp(x + HX, 0, W - 1.001), v = clamp(z + HZ, 0, L - 1.001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * W + i, H = this.H;
    return (H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fz) + (H[k + W] * (1 - fx) + H[k + W + 1] * fx) * fz;
  }
  height = (x, z) => { const t = this.trench(x, z); let h = this.base(x, z); if (t.d < t.half + WALL && t.seg) h -= t.depth * (1 - clamp01((t.d - t.half) / WALL)); return h; };

  /** opts: craters [{x,z,r,d}], channels [{pts,half,depth}], pads [{x,z,r,f}] */
  *generate(opts) {
    const R = this.rand;
    for (let j = 0; j < L; j++) {
      for (let i = 0; i < W; i++) {
        const x = i - HX, z = j - HZ, az = Math.abs(z), ax = Math.abs(x); if (this.shape) { this.H[j * W + i] = this.shape(x, z); continue; } let h = (fbm(x * 0.018 + 40, z * 0.018 + 40, 4, 11) - 0.5) * 6 + (fbm(x * 0.09 + 9, z * 0.09 + 9, 3, 12) - 0.5) * 1.1;
        h *= 1 - 0.8 * smooth(150, 190, az) * (1 - smooth(110, 135, ax) * 0.6); h += smooth(178, 200, ax) * 9 * (0.5 + 0.7 * noise(z * 0.03, 3, 5)) + smooth(330, 340, az) * 4; this.H[j * W + i] = h;
      }
      if (j % 12 === 0) yield { p: 0.3 * j / L, label: 'Shaping the front' };
    }
    for (const ch of opts.channels || []) for (let j = 0; j < L; j++) for (let i = 0; i < W; i++) {
      const x = i - HX, z = j - HZ; let d = 99, D = 0; for (let k = 0; k < ch.pts.length - 1; k++) { const [ax, az, da] = ch.pts[k], [bx, bz, db] = ch.pts[k + 1], l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = clamp01(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2), q = Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t); if (q < d) { d = q; D = lerp(da, db, t); } }
      if (d < ch.half * 2) this.H[j * W + i] = lerp(this.H[j * W + i], -D, 1 - smooth(ch.half * 0.35, ch.half * 1.7, d + noise(x * 0.3, z * 0.3, 8) * 1.2));
    }
    yield { p: 0.35 };
    for (const f of opts.flats || []) { let y = 0, n = 0; for (let x = f.x0; x <= f.x1; x += 4) for (let z = f.z0; z <= f.z1; z += 4) { y += this.base(x, z); n++; } y /= n; f.y = y; for (let z = Math.max(-HZ, f.z0 - f.f); z <= Math.min(HZ, f.z1 + f.f); z++) for (let x = Math.max(-HX, f.x0 - f.f); x <= Math.min(HX, f.x1 + f.f); x++) { const d = Math.hypot(Math.max(f.x0 - x, x - f.x1, 0), Math.max(f.z0 - z, z - f.z1, 0)), k = (z + HZ) * W + x + HX; this.H[k] = lerp(y, this.H[k], smooth(0, f.f, d)); if (d < 1) this.mask[k] = 255; } }
    for (const p of opts.pads || []) { const y = this.base(p.x, p.z), r = p.r + p.f; for (let z = Math.ceil(p.z - r); z <= p.z + r; z++) for (let x = Math.ceil(p.x - r); x <= p.x + r; x++) { if (Math.abs(x) > HX || Math.abs(z) > HZ) continue; const d = Math.hypot(x - p.x, z - p.z), k = (z + HZ) * W + x + HX; this.H[k] = lerp(y, this.H[k], smooth(p.r, r, d)); if (d < p.r + 1) this.mask[k] = 255; } p.y = y; }
    for (const c of opts.craters || []) { this._dig(c.x, c.z, c.r, c.d, null); this.craters.push(c); }
    this.H0 = this.H.slice();
    for (let j = 0; j < L; j++) { for (let i = 0; i < W; i++) { const t = this.trench(i - HX, j - HZ); if (t.d < t.half + 2.6) this.mask[j * W + i] = 255; } if (j % 40 === 0) yield { p: 0.35 + 0.1 * j / L }; }
    void R;
  }
  protect(x, z, r) { for (let j = Math.floor(z - r); j <= z + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (Math.abs(i) <= HX && Math.abs(j) <= HZ) this.mask[(j + HZ) * W + i + HX] = 255; }
  _dig(cx, cz, r, depth, limit) {
    const R = r * 1.7; for (let z = Math.ceil(cz - R); z <= cz + R; z++) for (let x = Math.ceil(cx - R); x <= cx + R; x++) {
      if (Math.abs(x) > HX || Math.abs(z) > HZ) continue; const d = Math.hypot(x - cx, z - cz) / r, k = (z + HZ) * W + x + HX; if (d > 1.7) continue; let v = d < 1 ? -depth * (1 - d * d) + depth * 0.22 * d * d : depth * 0.22 * (1 - smooth(1, 1.7, d)); v *= 0.85 + noise(x * 0.7, z * 0.7, 19) * 0.3;
      if (limit !== null) { if (this.mask[k]) continue; this.H[k] = clamp(this.H[k] + v, this.H0[k] - limit, this.H0[k] + 0.5); this.scorch[k] = Math.max(this.scorch[k], 255 * clamp01(1.5 - d)); } else this.H[k] += v;
    }
  }

  /** Mask texture of trench outlines, used to cut clean holes in the ground. */
  _cut() {
    const R = 4, w = HX * 2 * R, h = HZ * 2 * R, d = new Uint8Array(w * h).fill(255); for (const s of this.segs) { const r = s.half + 1.4, x0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - r + HX) * R)), x1 = Math.min(w - 1, Math.ceil((Math.max(s.ax, s.bx) + r + HX) * R)), z0 = Math.max(0, Math.floor((Math.min(s.az, s.bz) - r + HZ) * R)), z1 = Math.min(h - 1, Math.ceil((Math.max(s.az, s.bz) + r + HZ) * R)); for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const x = (i + 0.5) / R - HX, z = (j + 0.5) / R - HZ, t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.len), dp = lerp(s.ad, s.bd, t / s.len); if (dp < 0.04) continue; const q = Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t) - s.half - 0.12, v = clamp(q * 0.4 + 0.5, 0, 1) * 255, k = j * w + i; if (v < d[k]) d[k] = v; } }
    const t = (this.cutTex = new THREE.DataTexture(d, w, h, THREE.RedFormat)); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  }
  _hasTrench(x0, z0) { return this.segs.some((s) => Math.min(s.ax, s.bx) - 3 < x0 + CH && Math.max(s.ax, s.bx) + 3 > x0 && Math.min(s.az, s.bz) - 3 < z0 + CH && Math.max(s.az, s.bz) + 3 > z0); }
  // ---- Distance: one light mesh stands in for every patch of ground that is far away ----
  _farBuild() {
    const Q = 16, n = Q + 1, per = n * n + 4 * n, N = this.chunks.length, g = new THREE.BufferGeometry(), at = (k, s) => { const b = new THREE.BufferAttribute(new Float32Array(N * per * s), s); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }; at('position', 3); at('normal', 3); at('uv', 2); at('splat', 3); const I = (this.fI = []); for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } for (let e = 0; e < 4; e++) for (let i = 0; i < Q; i++) { const ix = (k) => [k, Q * n + k, k * n, k * n + Q][e], a = ix(i), b = ix(i + 1), c = n * n + e * n + i, d = c + 1; I.push(a, b, c, b, d, c, a, c, b, b, c, d); }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(N * I.length), 1)); this.far = { g, per, n, Q, key: '' }; this.chunks.forEach((c, i) => { c.i = i; this._farRow(c); }); const m = new THREE.Mesh(g, this.material('far')); m.frustumCulled = false; m.receiveShadow = false; g.setDrawRange(0, 0); this.group.add(m);
  }
  _farRow(c) { const F = this.far, s = CH / F.Q, A = F.g.attributes, B = c.g.attributes, n = F.n, o = c.i * F.per; for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['splat', 3]]) { const D = A[k].array, S = B[k].array, cp = (to, i, j) => { const from = Math.round(j * s) * (CH + 1) + Math.round(i * s); for (let q = 0; q < w; q++) D[(o + to) * w + q] = S[from * w + q]; if (k === 'position' && to >= n * n) D[(o + to) * 3 + 1] -= 2.5; }; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cp(j * n + i, i, j); for (let i = 0; i < n; i++) { cp(n * n + i, i, 0); cp(n * n + n + i, i, n - 1); cp(n * n + 2 * n + i, 0, i); cp(n * n + 3 * n + i, n - 1, i); } A[k].needsUpdate = true; } }
  /** Swap patches between fine and light ground as you move. */
  lod(cam, near) { const F = this.far; if (!F) return; let key = ''; const up = Math.max(0, cam.y - 30) * 0.8; for (const c of this.chunks) { const d = Math.hypot(Math.max(c.x0 - cam.x, cam.x - c.x0 - CH, 0), Math.max(c.z0 - cam.z, cam.z - c.z0 - CH, 0)) + up; c.mesh.visible = d < near + (c.mesh.visible ? 8 : 0); key += c.mesh.visible ? '1' : '0'; } if (key === F.key) return; F.key = key; const D = F.g.index.array; let k = 0; for (const c of this.chunks) if (!c.mesh.visible) { const o = c.i * F.per; for (const v of this.fI) D[k++] = v + o; } F.g.setDrawRange(0, k); F.g.index.needsUpdate = true; }
  material(cut) {
    if (this.surface) return this.surface();
    const m = new THREE.MeshStandardMaterial({ map: TEX.mud.map, normalMap: TEX.mud.normal, normalScale: new THREE.Vector2(1.25, 1.25), roughness: 0.95, metalness: 0, envMapIntensity: 1.0 });
    m.onBeforeCompile = (s) => {
      s.uniforms.tGrass = { value: TEX.grass.map }; s.uniforms.tNoise = { value: TEX.clouds }; if (cut) s.uniforms.tCut = { value: this.cutTex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 splat; varying vec3 vSplat; varying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat=splat; vW=position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSplat; varying vec2 vW; uniform sampler2D tGrass; uniform sampler2D tNoise; float gWet;' + (cut ? '\nuniform sampler2D tCut;' : ''))
        .replace('#include <clipping_planes_fragment>', cut === true ? `#include <clipping_planes_fragment>\nif(texture2D(tCut,vec2((vW.x+${HX}.0)/${HX * 2}.0,(vW.y+${HZ}.0)/${HZ * 2}.0)).r<0.5) discard;` : '#include <clipping_planes_fragment>')
        .replace('#include <map_fragment>', `vec4 nz=texture2D(tNoise,vW*0.013); vec4 nf=texture2D(tNoise,vW*0.11); vec3 cm=texture2D(map,vMapUv).rgb; vec3 cm2=texture2D(map,vMapUv*0.23+0.37).rgb; cm=mix(cm,cm2,0.45)*1.5; cm*=mix(vec3(0.74,0.7,0.68),vec3(1.16,1.04,0.9),smoothstep(0.3,0.7,nz.b)); cm=mix(cm,cm*vec3(0.86,0.94,0.8),smoothstep(0.45,0.7,nf.b)*0.6); float gp=texture2D(tNoise,vW*0.041+0.3).r; vec3 cg=texture2D(tGrass,vW*0.55).rgb*1.5;
          // Different ground as you walk: grey gravel, dry red clay, scorched black earth and straw-coloured grass, in patches tens of metres wide
          vec4 nb=texture2D(tNoise,vW*0.0047+0.61), nc=texture2D(tNoise,mat2(0.8,-0.6,0.6,0.8)*vW*0.0071+0.17); float lu=dot(cm,vec3(0.33)), ed=(nf.r-0.5)*0.22;
          float gv=smoothstep(0.6,0.67,nb.r+ed), cl=smoothstep(0.55,0.62,nc.g+ed)*(1.0-gv), bu=smoothstep(0.6,0.67,nc.b+ed); float st=texture2D(tNoise,mat2(0.6,-0.8,0.8,0.6)*vW*0.73).r*0.5+texture2D(tNoise,mat2(0.96,0.28,-0.28,0.96)*vW*0.31+0.4).g*0.5;
          cm=mix(cm,vec3(0.068,0.061,0.053)*(0.35+st*1.3)+lu*0.12,gv*0.8); cm=mix(cm,vec3(lu*1.35,lu*0.84,lu*0.58),cl*0.7); cm*=mix(1.0,0.4,bu*0.8); cg=mix(cg,vec3(dot(cg,vec3(0.33)))*vec3(1.35,1.18,0.72),smoothstep(0.45,0.65,nb.g)*0.75);
          float gr=smoothstep(0.42,0.62,vSplat.x+(nf.g-0.5)*0.55); vec3 c=mix(cm,cg,gr)*(0.72+nz.g*0.56); gWet=smoothstep(0.86,0.95,vSplat.y+(nz.r-0.55)*0.7+(gp-0.5)*0.75+(nf.r-0.5)*0.12+uDZ[4].y*0.1)*(1.0-gr*0.85); c*=mix(1.0,0.5,gWet)*(0.8+0.4*smoothstep(0.25,0.75,nf.g)); c*=vSplat.z; ${cut === 'far' ? `c*=mix(0.28,1.0,smoothstep(0.3,0.75,texture2D(tCut,vec2((vW.x+${HX}.0)/${HX * 2}.0,(vW.y+${HZ}.0)/${HZ * 2}.0)).r));` : ''} diffuseColor.rgb*=c;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(0.99,0.93,uDZ[4].y),0.5,gWet);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(mix(normal,normalize(vNormal),gWet*0.8));\n if(gWet>0.5&&uDZ[4].y>0.1){ vec2 rp=vW*2.6, ri=floor(rp), rf=fract(rp)-0.5; float rr=fract(sin(dot(ri,vec2(12.9,78.2)))*43758.5), ra=fract(uDZ[4].w*1.3+rr), rl=length(rf), rw=sin((rl-ra*0.5)*60.0)*smoothstep(0.09,0.0,abs(rl-ra*0.5))*(1.0-ra); normal=normalize(normal+(viewMatrix*vec4(rf.x,0.0,rf.y,0.0)).xyz*rw*1.1*uDZ[4].y*smoothstep(16.0,5.0,length(vViewPosition))); }\n{ float up=(vec4(normal,0.0)*viewMatrix).y, sn=uDZ[4].x*smoothstep(0.3,0.75,up+nf.r*0.35-gWet*0.25); diffuseColor.rgb=mix(diffuseColor.rgb*(1.0-0.22*uDZ[4].y),vec3(0.56,0.6,0.67)*(0.84+nf.g*0.25),sn); roughnessFactor=mix(roughnessFactor,0.85,sn); }');
    }; m.customProgramCacheKey = () => 'ground' + cut; return m;
  }

  *buildMesh() {
    this._cut(); const mat = (this.mat = this.material(false)), matCut = this.material(true), nx = (HX * 2) / CH, nz = (HZ * 2) / CH, R = this.rand;
    for (let cz = 0; cz < nz; cz++) for (let cx = 0; cx < nx; cx++) {
      const n = CH + 1, pos = new Float32Array(n * n * 3), x0 = cx * CH - HX, z0 = cz * CH - HZ;
      for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
        let x = x0 + i, z = z0 + j; const edge = Math.abs(x) >= HX || Math.abs(z) >= HZ; if (!edge) { x += (noise(x * 3.1, z * 3.1, 77) - 0.5) * 0.3; z += (noise(x * 3.1, z * 3.1, 78) - 0.5) * 0.3; }
        pos[k * 3] = x; pos[k * 3 + 2] = z;
      }
      const I = new Uint16Array(CH * CH * 6); let q = 0; for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if ((i + j) & 1) { I[q++] = a; I[q++] = c; I[q++] = b; I[q++] = b; I[q++] = c; I[q++] = d; } else { I[q++] = a; I[q++] = c; I[q++] = d; I[q++] = a; I[q++] = d; I[q++] = b; } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2)); g.setAttribute('splat', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
      const c = { g, x0, z0, mesh: null }; this._refresh(c, x0 - 1, z0 - 1, x0 + CH + 1, z0 + CH + 1); g.computeBoundingSphere(); g.boundingSphere.radius += 3; const m = (c.mesh = new THREE.Mesh(g, this._hasTrench(x0, z0) ? matCut : mat)); m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); this.chunks.push(c); yield { p: 0.45 + 0.55 * this.chunks.length / (nx * nz), label: 'Digging trenches' };
    }
    this._farBuild(); void R;
  }
  _refresh(c, xa, za, xb, zb) {
    const p = c.g.attributes.position.array, N = c.g.attributes.normal.array, U = c.g.attributes.uv.array, S = c.g.attributes.splat.array, n = CH + 1;
    for (let k = 0; k < n * n; k++) {
      const x = p[k * 3], z = p[k * 3 + 2]; if (x < xa || x > xb || z < za || z > zb) continue; p[k * 3 + 1] = this.base(x, z); const t = this.trench(x, z), d = t.d, half = t.half;
      let nx = this.base(x - 0.6, z) - this.base(x + 0.6, z), nz = this.base(x, z - 0.6) - this.base(x, z + 0.6), ny = 1.2; const l = Math.hypot(nx, ny, nz); N[k * 3] = nx / l; N[k * 3 + 1] = ny / l; N[k * 3 + 2] = nz / l;
      U[k * 2] = x * 0.42; U[k * 2 + 1] = z * 0.42; const az = Math.abs(z), ax = Math.abs(x), lap = this.base(x - 2, z) + this.base(x + 2, z) + this.base(x, z - 2) + this.base(x, z + 2) - 4 * this.base(x, z), si = clamp(Math.round(z) + HZ, 0, L - 1) * W + clamp(Math.round(x) + HX, 0, W - 1), sc = this.scorch[si] / 255;
      if (this.splat) { this.splat(S, k * 3, x, z, ny / l, lap, sc); continue; }
      let grass = smooth(80, 132, az) * 0.62 + smooth(92, 126, ax) * 0.8 - (d < half + 2.5 ? 0.7 : 0) - sc - (this.mask[si] && d > 4 ? 0.35 : 0); grass += (noise(x * 0.05, z * 0.05, 31) - 0.5) * 0.5;
      S[k * 3] = clamp01(grass); S[k * 3 + 1] = clamp01(0.3 + lap * 0.45 - (nz * nz + nx * nx) * 0.3); S[k * 3 + 2] = clamp(1 - Math.max(0, lap) * 0.13, 0.6, 1) * (1 - sc * 0.5);
    }
    for (const k of ['position', 'normal', 'splat', 'uv']) c.g.attributes[k].needsUpdate = true; if (this.far) this._farRow(c);
  }
  crater(x, z, r, depth, limit = 1.1) {
    if (Math.abs(x) > HX - 4 || Math.abs(z) > HZ - 4) return; this._dig(x, z, r, depth, limit); const R = r * 1.7 + 2.5; for (const c of this.chunks) if (x + R > c.x0 - 1 && x - R < c.x0 + CH + 1 && z + R > c.z0 - 1 && z - R < c.z0 + CH + 1) this._refresh(c, x - R, z - R, x + R, z + R);
  }
}
