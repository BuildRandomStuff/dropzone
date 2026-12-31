import * as THREE from 'three';
import { fbm, noise, clamp01, smooth, rng } from './util.js';

// Every texture in the game is generated here, so there is nothing to download.
const S = 512;

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function finish(c, { srgb = true, repeat = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** fn(u,v,x,y) writes [r,g,b,height] into o, all 0..1. Returns {map, normal}. */
function surface(fn, size, strength) {
  const c = canvas(size), g = c.getContext('2d'), im = g.createImageData(size, size), H = new Float32Array(size * size), o = [0, 0, 0, 0];
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    fn(x / size, y / size, x, y, o);
    im.data[i * 4] = clamp01(o[0]) * 255; im.data[i * 4 + 1] = clamp01(o[1]) * 255; im.data[i * 4 + 2] = clamp01(o[2]) * 255; im.data[i * 4 + 3] = 255;
    H[i] = o[3];
  }
  g.putImageData(im, 0, 0);
  const n = canvas(size), gn = n.getContext('2d'), nm = gn.createImageData(size, size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const l = H[y * size + ((x + size - 1) % size)], r = H[y * size + ((x + 1) % size)];
    const u = H[((y + size - 1) % size) * size + x], d = H[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1; const k = 1 / Math.hypot(nx, ny, nz);
    nm.data[i * 4] = (nx * k * 0.5 + 0.5) * 255; nm.data[i * 4 + 1] = (ny * k * 0.5 + 0.5) * 255; nm.data[i * 4 + 2] = (nz * k * 0.5 + 0.5) * 255; nm.data[i * 4 + 3] = 255;
  }
  gn.putImageData(nm, 0, 0);
  return { map: finish(c), normal: finish(n, { srgb: false }) };
}

const mud = () => surface((u, v, x, y, o) => {
  const a = fbm(u * 6, v * 6, 5, 3, 6), b = fbm(u * 24, v * 24, 3, 9, 24), p = noise(u * 52, v * 52, 5, 52) * 0.8 + b * 0.2;
  const stone = smooth(0.66, 0.95, p), ridge = 1 - Math.abs(fbm(u * 8, v * 8, 3, 21, 8) - 0.5) * 6;
  const h = a * 0.6 + b * 0.3 + stone * 0.16 + Math.max(0, ridge) * 0.08, k = 0.5 + h * 0.62;
  o[0] = (0.31 + stone * 0.12) * k; o[1] = (0.262 + stone * 0.13) * k; o[2] = (0.2 + stone * 0.14) * k; o[3] = h;
}, S, 5);

const grass = () => surface((u, v, x, y, o) => {
  const a = fbm(u * 8, v * 8, 4, 33, 8), st = noise(u * 128, v * 26, 71, 0) * 0.5 + noise(u * 90 + v * 40, v * 90, 72, 0) * 0.5;
  const e = Math.min(1, Math.min(u, v, 1 - u, 1 - v) * 20), s = st * e + 0.5 * (1 - e), k = 0.45 + s * 0.6 + a * 0.2;
  const dry = smooth(0.4, 0.7, a);
  o[0] = (0.24 + dry * 0.13) * k; o[1] = (0.255 + dry * 0.05) * k; o[2] = (0.13 + dry * 0.03) * k; o[3] = s * 0.6 + a * 0.4;
}, S, 3);

const wood = () => surface((u, v, x, y, o) => {
  const n = 4, bi = Math.floor(v * n), bv = v * n - bi, gap = smooth(0, 0.045, bv) * smooth(1, 0.955, bv);
  const warp = fbm(u * 3, v * 12, 3, 40 + bi, 0) * 0.5, grain = noise(u * 5 + warp, v * 90 + warp * 30, 51 + bi, 0), fine = noise(u * 20, v * 220, 52, 0);
  const e = Math.min(1, Math.min(u, 1 - u) * 12), tone = 0.75 + noise(bi * 3.7, 1.5, 9) * 0.45;
  const nail = Math.hypot((u - 0.06) * 8, (bv - 0.5) * 2) < 0.09 || Math.hypot((u - 0.94) * 8, (bv - 0.5) * 2) < 0.09 ? 1 : 0;
  const k = (0.55 + (grain * 0.5 + fine * 0.25) * e + 0.3 * (1 - e)) * tone * (0.25 + 0.75 * gap) * (1 - nail * 0.6);
  o[0] = 0.64 * k; o[1] = 0.545 * k; o[2] = 0.43 * k; o[3] = gap * 0.8 + grain * 0.2 * e - nail * 0.1;
}, S, 3.5);

const burlap = () => surface((u, v, x, y, o) => {
  const w = Math.abs(Math.sin(u * Math.PI * 64)) * 0.5 + Math.abs(Math.sin(v * Math.PI * 64)) * 0.5, a = fbm(u * 5, v * 5, 4, 61, 5), stain = smooth(0.45, 0.75, a);
  const k = 0.55 + w * 0.35 + a * 0.2 - stain * 0.22;
  o[0] = 0.52 * k; o[1] = 0.45 * k; o[2] = 0.33 * k; o[3] = w * 0.35 + a;
}, 256, 2.2);

const concrete = () => surface((u, v, x, y, o) => {
  const a = fbm(u * 5, v * 5, 5, 81, 5), b = noise(u * 80, v * 80, 82, 80), pit = smooth(0.8, 0.96, noise(u * 90, v * 90, 83, 90));
  const board = Math.min(1, Math.abs(((v * 4) % 1) - 0.5) * 2 < 0.96 ? 1 : 0.6), streak = smooth(0.5, 0.85, fbm(u * 14, v * 1, 3, 84, 0)) * Math.min(1, Math.min(u, 1 - u) * 10);
  const k = (0.72 + a * 0.35 + b * 0.08 - pit * 0.16) * board * (1 - streak * 0.28);
  o[0] = 0.47 * k; o[1] = 0.46 * k; o[2] = 0.43 * k; o[3] = a * 0.4 - pit * 0.25 + board * 0.3 + b * 0.06;
}, S, 3);

const metal = () => surface((u, v, x, y, o) => {
  const a = fbm(u * 6, v * 6, 4, 91, 6), sc = smooth(0.78, 0.9, noise(u * 9, v * 170, 92, 0)) * Math.min(1, Math.min(u, v, 1 - u, 1 - v) * 14), chip = smooth(0.74, 0.84, fbm(u * 34, v * 34, 3, 93, 34));
  const k = 0.8 + a * 0.26 + sc * 0.1 - chip * 0.13;
  o[0] = k; o[1] = k * (1 - chip * 0.06); o[2] = k * (1 - chip * 0.12); o[3] = a * 0.3 - chip * 0.12 + sc * 0.05;
}, S, 1.6);

const fabric = () => surface((u, v, x, y, o) => {
  const w = ((x + y) % 4 < 2 ? 1 : 0.85), a = fbm(u * 7, v * 7, 4, 101, 7), fold = fbm(u * 3, v * 5, 2, 102, 0), k = (0.78 + a * 0.3) * w;
  o[0] = o[1] = o[2] = k; o[3] = w * 0.12 + a * 0.8 + fold * 0.2;
}, 256, 2.2);

/** 4x4 sprite atlas for particles. */
function particles() {
  const T = 128, c = canvas(T * 4), g = c.getContext('2d');
  const cell = (i, fn) => {
    const im = g.createImageData(T, T);
    for (let y = 0, k = 0; y < T; y++) for (let x = 0; x < T; x++, k += 4) {
      const u = (x + 0.5) / T * 2 - 1, v = (y + 0.5) / T * 2 - 1, r = fn(u, v, Math.hypot(u, v), Math.atan2(v, u));
      im.data[k] = im.data[k + 1] = im.data[k + 2] = clamp01(r[0]) * 255; im.data[k + 3] = clamp01(r[1]) * 255;
    }
    g.putImageData(im, (i % 4) * T, (i >> 2) * T);
  };
  const puff = (seed) => (u, v, r) => {
    const n = fbm(u * 2.2 + 9, v * 2.2 + 9, 5, seed), edge = r + (n - 0.5) * 0.9, a = smooth(0.92, 0.2, edge) * smooth(1, 0.8, r);
    return [0.55 + n * 0.55 - v * 0.18, a * (0.55 + n * 0.5)];
  };
  for (let i = 0; i < 4; i++) cell(i, puff(200 + i * 13));
  for (let i = 0; i < 2; i++) cell(4 + i, (u, v, r, a) => { const n = fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 3, 300 + i), q = smooth(0.35 + n * 0.75, 0.02, r); return [1, q * q * 1.3]; }); // muzzle star
  cell(6, (u, v, r) => [1, Math.pow(clamp01(1 - r), 2.2)]);                                                    // glow
  cell(7, (u, v, r) => [1, smooth(0.35, 0.05, Math.abs(v) * 2.2 + Math.max(0, Math.abs(u) - 0.5) * 2)]);          // spark
  for (let i = 0; i < 2; i++) cell(8 + i, (u, v, r, a) => { const n = noise(Math.cos(a) * 2 + 4, Math.sin(a) * 2 + 4, 400 + i); return [0.5 + fbm(u * 4, v * 4, 3, 410) * 0.6, r < 0.35 + n * 0.5 ? 1 : 0]; }); // clod
  cell(10, (u, v, r) => [1, smooth(0.14, 0, Math.abs(r - 0.8))]);                                              // ring
  cell(11, (u, v, r) => { const n = fbm(u * 3, v * 3, 5, 500); return [1, smooth(0.95, 0.15, r + (n - 0.5) * 1.1)]; }); // fire
  for (let i = 0; i < 2; i++) cell(12 + i, (u, v, r, a) => { // dirt spray
    const n = fbm(Math.cos(a) * 5 + 8, Math.sin(a) * 5 + r * 3, 4, 520 + i); return [0.6 + n * 0.4, smooth(0.3, 0.75, n * 0.55 + fbm(u * 4 + 3, v * 4 + 3, 4, 530 + i) * 0.55 + 0.2 * (1 - r)) * smooth(1, 0.35, r) * 0.85];
  });
  cell(14, (u, v, r) => [0.2, smooth(0.55, 0.2, r + (fbm(u * 5, v * 5, 3, 540) - 0.5) * 0.5) * 0.9]);           // bullet hole
  cell(15, () => [1, 1]);
  const t = finish(c, { repeat: false, aniso: 1 }); t.flipY = false; t.needsUpdate = true; return t;
}

function clouds() {
  const c = canvas(512), g = c.getContext('2d'), im = g.createImageData(512, 512);
  for (let y = 0, i = 0; y < 512; y++) for (let x = 0; x < 512; x++, i += 4) {
    const u = x / 512, v = y / 512, w = fbm(u * 4, v * 4, 3, 601, 4);
    const a = fbm(u * 4 + w * 0.9, v * 4 + w * 0.9, 6, 602, 4), b = fbm(u * 8 + w, v * 8, 5, 603, 8);
    im.data[i] = clamp01(smooth(0.28, 0.75, a)) * 255; im.data[i + 1] = clamp01(b) * 255; im.data[i + 2] = w * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); return finish(c, { srgb: false });
}

// ---- Paint patterns for uniforms and guns ----
export const PATTERNS = {
  plain: null,
  woodland: { cols: ['#4c5236', '#2f3524', '#5e4c34', '#1d1f18'], scale: 4 },
  desert: { cols: ['#b79f74', '#8d7349', '#cdb990', '#6e5836'], scale: 4 },
  winter: { cols: ['#d8dde0', '#a5adb3', '#f1f4f5', '#6d757c'], scale: 4 },
  urban: { cols: ['#7a7f84', '#4a4e53', '#a3a8ac', '#25282b'], digital: 1, scale: 5 },
  jungle: { cols: ['#3e6b35', '#1f3a20', '#7f9a42', '#141c12'], digital: 1, scale: 5 },
  tiger: { cols: ['#c9721d', '#15120f', '#e08e2c', '#15120f'], stripes: 1, scale: 3 },
  crimson: { cols: ['#7d1016', '#2a0608', '#b81f27', '#120304'], scale: 3 },
  ocean: { cols: ['#1d4e74', '#0b2338', '#3f86ae', '#071421'], digital: 1, scale: 4 },
  gold: { cols: ['#e2b13c', '#c08a1f', '#f6d978', '#8d5f12'], scale: 2, metal: 1 },
  chrome: { cols: ['#d5dade', '#aab2b8', '#f2f5f7', '#87909a'], scale: 2, metal: 1 },
  neon: { cols: ['#10131a', '#0a0c11', '#19f0c8', '#d816ff'], stripes: 1, scale: 4, glow: 1 },
  lava: { cols: ['#170b08', '#2a0f08', '#ff5a10', '#ffb020'], stripes: 1, scale: 3, glow: 1 },
};
const patCache = {};
export function pattern(id) {
  const p = PATTERNS[id]; if (!p) return null; if (patCache[id]) return patCache[id];
  const N = 256, c = canvas(N), g = c.getContext('2d'), im = g.createImageData(N, N);
  const cols = p.cols.map((h) => { const k = parseInt(h.slice(1), 16); return [k >> 16, (k >> 8) & 255, k & 255]; });
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) {
    let u = x / N, v = y / N; if (p.digital) { u = Math.floor(u * 64) / 64; v = Math.floor(v * 64) / 64; }
    const s = p.scale; let q;
    if (p.stripes) { const n = fbm(u * s, v * s, 3, 702, s), t = Math.abs(Math.sin((v * s * 2 + n * 2.4) * Math.PI)); q = t < 0.2 ? 2 : t < 0.27 ? 3 : t < 0.65 ? 0 : 1; } else {
      const a = fbm(u * s, v * s, 3, 700, s), b = fbm(u * s, v * s, 3, 701, s), d = fbm(u * s * 2, v * s * 2, 2, 703, s * 2);
      q = d > 0.68 ? 3 : b > 0.57 ? 2 : a > 0.5 ? 1 : 0;
    }
    const k = cols[q]; im.data[i] = k[0]; im.data[i + 1] = k[1]; im.data[i + 2] = k[2]; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); return (patCache[id] = finish(c));
}

export const TEX = {};
/** Generator so the work can be spread over the opening screen. */
export function* buildTextures() {
  const jobs = { mud, grass, wood, burlap, concrete, metal, fabric, clouds, particles }, ks = Object.keys(jobs);
  for (let i = 0; i < ks.length; i++) { TEX[ks[i]] = jobs[ks[i]](); yield { p: (i + 1) / ks.length, label: 'Mixing mud' }; }
}

/** A canvas you can draw on and show on a mesh. */
export class Screen {
  constructor(w, h, draw) { this.c = canvas(w, h); this.g = this.c.getContext('2d'); this.w = w; this.h = h; this.tex = finish(this.c, { repeat: false }); this._draw = draw; if (draw) this.redraw(); }
  redraw(...a) { this.g.save(); this._draw(this.g, this.w, this.h, ...a); this.g.restore(); this.tex.needsUpdate = true; }
}

export function wrapText(g, text, x, y, maxW, lh) {
  let line = '';
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; } else line = t; }
  if (line) g.fillText(line, x, y); return y + lh;
}
export { rng };
