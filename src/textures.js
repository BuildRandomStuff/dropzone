import * as THREE from 'three';
import { fbm, noise, clamp01, smooth, rng } from './util.js';

// Every texture in the game is generated here, so there is nothing to download.
const S = 512;

export function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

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
  g.putImageData(im, 0, 0); return { map: finish(c), normal: bumps(H, size, strength) };
}
function bumps(H, size, strength) {
  const n = canvas(size), gn = n.getContext('2d'), nm = gn.createImageData(size, size), M = size - 1;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const nx = (H[y * size + ((x + M) & M)] - H[y * size + ((x + 1) & M)]) * strength, ny = (H[((y + 1) & M) * size + x] - H[((y + M) & M) * size + x]) * strength, k = 127.5 / Math.hypot(nx, ny, 1);
    nm.data[i * 4] = nx * k + 127.5; nm.data[i * 4 + 1] = ny * k + 127.5; nm.data[i * 4 + 2] = k + 127.5; nm.data[i * 4 + 3] = 255;
  }
  gn.putImageData(nm, 0, 0); return finish(n, { srgb: false });
}
/** Painted with brush strokes instead of per pixel: quick, sharp, and bumps follow the brightness. */
function painted(size, strength, draw) { const c = canvas(size), g = c.getContext('2d', { willReadFrequently: true }), R = rng(7); draw(g, size, (a, b) => a + R() * (b - a)); const d = g.getImageData(0, 0, size, size).data, H = new Float32Array(size * size); for (let i = 0; i < H.length; i++) H[i] = (d[i * 4] * 0.35 + d[i * 4 + 1] * 0.5 + d[i * 4 + 2] * 0.15) / 255; return { map: finish(c), normal: bumps(H, size, strength) }; }

/** Churned earth: clods of every size, sunk pebbles, drag marks. Every stroke wraps, so it tiles. */
const mud = () => painted(1024, 3.2, (g, S, r) => {
  g.fillStyle = '#85735b'; g.fillRect(0, 0, S, S); const wrap = (x, y, R, f) => { for (const a of x < R ? [0, S] : x > S - R ? [0, -S] : [0]) for (const b of y < R ? [0, S] : y > S - R ? [0, -S] : [0]) { g.save(); g.translate(x + a, y + b); f(); g.restore(); } };
  for (let i = 0; i < 90; i++) { const R = r(60, 190), q = g.createRadialGradient(0, 0, 0, 0, 0, R), c = r(0, 1) < 0.5 ? '74,62,48' : '158,138,110'; q.addColorStop(0, `rgba(${c},${r(0.12, 0.3)})`); q.addColorStop(1, `rgba(${c},0)`); wrap(r(0, S), r(0, S), R, () => { g.fillStyle = q; g.fillRect(-R, -R, R * 2, R * 2); }); }
  for (const [n, lo, hi, al] of [[260, 16, 46, 0.34], [1500, 5, 16, 0.36], [5200, 1.6, 5, 0.4]]) for (let i = 0; i < n; i++) { const R = r(lo, hi), an = r(0, 3.14), sq = r(0.5, 0.95), k = r(-1, 1), pts = [...Array(8)].map(() => r(0.72, 1.12)), path = (o) => { g.beginPath(); for (let j = 0; j <= 8; j++) { const a = j % 8 / 8 * 6.28318, a2 = (j + 0.5) / 8 * 6.28318, p = R * pts[j % 8]; j ? g.quadraticCurveTo(Math.cos(a - 0.39) * p * 1.08 + o, Math.sin(a - 0.39) * p * sq * 1.08 + o, Math.cos(a) * p + o, Math.sin(a) * p * sq + o) : g.moveTo(Math.cos(a) * p + o, Math.sin(a) * p * sq + o); void a2; } g.fill(); }; wrap(r(0, S), r(0, S), R * 1.4, () => { g.rotate(0); g.scale(1, 1); g.fillStyle = `rgba(44,35,26,${al})`; path(R * 0.16); g.fillStyle = `rgba(${138 + k * 26},${120 + k * 24},${96 + k * 20},${al + 0.16})`; path(0); g.fillStyle = `rgba(196,178,148,${al * 0.42})`; g.scale(0.62, 0.62); path(-R * 0.3); void an; }); }
  for (let i = 0; i < 70; i++) { const R = r(3, 9), k = r(120, 168); wrap(r(0, S), r(0, S), R * 2, () => { g.fillStyle = 'rgba(36,28,22,.6)'; g.beginPath(); g.ellipse(1.5, 2, R * 1.1, R * 0.85, 0, 0, 7); g.fill(); g.fillStyle = `rgb(${k},${k - 6},${k - 18})`; g.beginPath(); g.ellipse(0, 0, R, R * 0.74, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(230,222,206,.35)'; g.beginPath(); g.ellipse(-R * 0.25, -R * 0.25, R * 0.5, R * 0.3, 0, 0, 7); g.fill(); }); }
});

const grass = () => surface((u, v, x, y, o) => {
  const a = fbm(u * 8, v * 8, 4, 33, 8), st = noise(u * 128, v * 26, 71, 0) * 0.5 + noise(u * 90 + v * 40, v * 90, 72, 0) * 0.5;
  const e = Math.min(1, Math.min(u, v, 1 - u, 1 - v) * 20), s = st * e + 0.5 * (1 - e), k = 0.45 + s * 0.6 + a * 0.2;
  const dry = smooth(0.4, 0.7, a);
  o[0] = (0.33 + dry * 0.17) * k; o[1] = (0.37 + dry * 0.07) * k; o[2] = (0.19 + dry * 0.05) * k; o[3] = s * 0.6 + a * 0.4;
}, S, 3);

/** Four weathered planks, each with its own grain, knots, splits and nails. */
const wood = () => painted(1024, 2.6, (g, S, r) => {
  const P = S / 4; for (let p = 0; p < 4; p++) {
    const y0 = p * P, tone = r(0.86, 1.08), warm = r(0, 1); g.save(); g.beginPath(); g.rect(0, y0, S, P); g.clip(); g.fillStyle = `rgb(${(178 + warm * 14) * tone},${(160 + warm * 4) * tone},${(138 - warm * 10) * tone})`; g.fillRect(0, y0, S, P);
    const knots = [...Array(1 + (r(0, 2) | 0))].map(() => ({ x: r(120, S - 120), y: y0 + r(50, P - 50), s: r(9, 20) })), off = (x, y) => { let d = 0; for (const k of knots) { const q = (y - k.y) / (k.s * 2.4), e = Math.exp(-(((x - k.x) / (k.s * 3.4)) ** 2)); d += Math.sign(q || 1) * k.s * 1.25 * e * Math.exp(-q * q * 0.5); } return d; };
    for (let i = 0; i < 300; i++) { const y = y0 + r(-6, P + 6), ph = r(0, 6.28), am = r(0.5, 3.2), full = r(0, 1) < 0.6, x0 = full ? 0 : r(0, S), x1 = full ? S : Math.min(S, x0 + r(60, 420)), dark = r(0, 1) < 0.66; g.strokeStyle = dark ? `rgba(${70 + r(0, 30)},${52 + r(0, 22)},36,${r(0.05, 0.3)})` : `rgba(236,222,196,${r(0.04, 0.2)})`; g.lineWidth = r(0.6, 2.4); g.beginPath(); for (let x = x0; x <= x1; x += 16) { const yy = y + Math.sin(x / S * 6.28318 + ph) * am; x === x0 ? g.moveTo(x, yy + off(x, yy)) : g.lineTo(x, yy + off(x, yy)); } g.stroke(); }
    for (const k of knots) { for (let j = 5; j > 0; j--) { g.strokeStyle = `rgba(66,44,28,${0.2 + (5 - j) * 0.09})`; g.lineWidth = 1.8; g.beginPath(); g.ellipse(k.x, k.y, k.s * j * 0.3, k.s * j * 0.21, 0, 0, 7); g.stroke(); } g.fillStyle = 'rgba(58,38,25,.72)'; g.beginPath(); g.ellipse(k.x, k.y, k.s * 0.45, k.s * 0.3, 0, 0, 7); g.fill(); }
    for (let i = 0; i < 4; i++) { let x = r(0, S - 260), y = y0 + r(20, P - 20); g.strokeStyle = 'rgba(38,26,18,.6)'; g.lineWidth = r(1, 2.4); g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 9; j++) { x += r(12, 30); y += r(-1.6, 1.6); g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 7; i++) { const x = r(0, S), y = y0 + r(0, P), s = r(40, 150), q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(${r(0, 1) < 0.5 ? '62,58,44' : '96,92,84'},${r(0.1, 0.26)})`); q.addColorStop(1, 'rgba(60,55,45,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); }
    for (const x of [44, S - 44]) for (const y of [y0 + 48, y0 + P - 48]) { const q = g.createLinearGradient(0, y, 0, y + 46); q.addColorStop(0, 'rgba(112,58,28,.5)'); q.addColorStop(1, 'rgba(112,58,28,0)'); g.fillStyle = q; g.fillRect(x - 4, y, 8, 46); g.fillStyle = '#4a4038'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.fillStyle = '#a79c8c'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 2.6, 0, 7); g.fill(); }
    const e = g.createLinearGradient(0, y0, 0, y0 + P); e.addColorStop(0, 'rgba(22,15,10,1)'); e.addColorStop(0.014, 'rgba(28,20,14,.8)'); e.addColorStop(0.03, 'rgba(250,236,210,.28)'); e.addColorStop(0.085, 'rgba(0,0,0,0)'); e.addColorStop(0.93, 'rgba(0,0,0,0)'); e.addColorStop(0.99, 'rgba(30,22,15,.5)'); e.addColorStop(1, 'rgba(22,15,10,1)'); g.fillStyle = e; g.fillRect(0, y0, S, P); g.fillStyle = 'rgba(24,17,12,.9)'; g.fillRect(0, y0, 4, P); g.restore();
  }
});

const burlap = () => surface((u, v, x, y, o) => {
  const w = Math.abs(Math.sin(u * Math.PI * 64)) * 0.5 + Math.abs(Math.sin(v * Math.PI * 64)) * 0.5, a = fbm(u * 5, v * 5, 4, 61, 5), stain = smooth(0.45, 0.75, a);
  const k = 0.55 + w * 0.35 + a * 0.2 - stain * 0.22;
  o[0] = 0.72 * k; o[1] = 0.64 * k; o[2] = 0.49 * k; o[3] = w * 0.35 + a;
}, 256, 2.2);

const concrete = () => surface((u, v, x, y, o) => {
  const a = fbm(u * 5, v * 5, 5, 81, 5), b = noise(u * 80, v * 80, 82, 80), pit = smooth(0.8, 0.96, noise(u * 90, v * 90, 83, 90));
  const board = Math.min(1, Math.abs(((v * 4) % 1) - 0.5) * 2 < 0.96 ? 1 : 0.6), streak = smooth(0.5, 0.85, fbm(u * 14, v * 1, 3, 84, 0)) * Math.min(1, Math.min(u, 1 - u) * 10);
  const k = (0.72 + a * 0.35 + b * 0.08 - pit * 0.16) * board * (1 - streak * 0.28);
  o[0] = 0.66 * k; o[1] = 0.645 * k; o[2] = 0.61 * k; o[3] = a * 0.4 - pit * 0.25 + board * 0.3 + b * 0.06;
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

/** Courses of worn brick with sooty joints. */
const brick = () => painted(1024, 2.6, (g, S, r) => { g.fillStyle = '#8d857a'; g.fillRect(0, 0, S, S); const n = 32, h = S / n, w = S / 12; for (let j = 0; j < n; j++) for (let i = -1; i < 12; i++) { const x = (i + (j % 2) * 0.5) * w, y = j * h, t = r(0, 1), c = t < 0.1 ? [92, 58, 48] : t < 0.2 ? [168, 112, 86] : [r(128, 152), r(70, 88), r(54, 66)], k = r(0.84, 1.08), draw = (X) => { g.fillStyle = `rgb(${c.map((v) => v * k | 0).join()})`; g.beginPath(); g.roundRect(X + 2.5, y + 2.5, w - 5, h - 5, 4); g.fill(); g.fillStyle = `rgba(255,225,200,${0.05 + t * 0.08})`; g.fillRect(X + 5, y + 4, w - 10, 3); }; draw(x); if (x + w > S) draw(x - S); } for (let i = 0; i < 5200; i++) { const k = r(0, 1); g.fillStyle = k < 0.55 ? `rgba(40,28,24,${r(0.1, 0.4)})` : `rgba(205,180,160,${r(0.06, 0.24)})`; g.beginPath(); g.arc(r(0, S), r(0, S), r(0.6, 3.2), 0, 7); g.fill(); } for (let i = 0; i < 26; i++) { const x = r(0, S), y = r(0, S), R = r(50, 150), q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, i % 3 ? 'rgba(30,26,24,.3)' : 'rgba(200,190,176,.3)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; for (const a of [-S, 0, S]) { g.save(); g.translate(a, 0); g.fillRect(x - R, y - R, R * 2, R * 2); g.restore(); } } });
/** Render that has come off in sheets, with brick showing through. */
const plaster = () => surface((u, v, x, y, o) => { const a = fbm(u * 4, v * 4, 5, 171, 4), b = fbm(u * 16, v * 16, 3, 172, 16), off = smooth(0.585, 0.6, a * 0.72 + b * 0.3), run = smooth(0.5, 0.9, fbm(u * 18, v, 3, 173, 0)) * Math.min(1, Math.min(u, 1 - u) * 9), cr = smooth(0.007, 0, Math.abs(fbm(u * 5, v * 5, 4, 174, 5) - 0.5)) * 0.8 * (1 - off), row = v * 24, br = (u * 9 + (Math.floor(row) % 2) * 0.5) % 1, j = Math.min(Math.abs((row % 1) - 0.5) * 2 > 0.84 ? 0 : 1, Math.abs(br - 0.5) * 2 > 0.94 ? 0 : 1), k = (0.8 + b * 0.24 - cr * 0.4) * (1 - run * 0.26), q = 0.62 + b * 0.5; o[0] = k * 0.9 * (1 - off) + off * (j ? 0.5 : 0.48) * q; o[1] = k * 0.885 * (1 - off) + off * (j ? 0.31 : 0.45) * q; o[2] = k * 0.85 * (1 - off) + off * (j ? 0.245 : 0.4) * q; o[3] = (1 - off) * 0.55 + b * 0.16 - cr * 0.22 + off * j * 0.16; }, S, 4);
const signs = () => { const c = canvas(1024, 1024), g = c.getContext('2d'), L = [['BAKERY', '#c9b58a', '#5a2f22'], ['CINEMA', '#7a2720', '#e6d3a0'], ['HOTEL', '#20374a', '#dcd3bd'], ['CLOTHES', '#3c4a36', '#e2d8b8'], ['STATION', '#1f4a66', '#e8e6dc'], ['CAFE', '#8a5a2c', '#f0e2c0'], ['BOOKS', '#57301f', '#e0c890'], ['FACTORY', '#b8862a', '#1b1b1a']], R = rng(3); L.forEach(([t, a, b], i) => { const y = i * 128; g.fillStyle = a; g.fillRect(0, y, 1024, 128); g.strokeStyle = b; g.lineWidth = 5; g.strokeRect(12, y + 11, 1000, 106); g.fillStyle = b; g.font = '700 92px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(512, y + 68); g.scale(Math.min(1.5, 900 / g.measureText(t).width), 1); g.fillText(t, 0, 0); g.restore(); for (let k = 0; k < 170; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '70,45,30' : '20,18,16'},${R() * 0.5})`; g.beginPath(); g.ellipse(R() * 1024, y + R() * 128, R() * 26, R() * 9, R() * 3, 0, 7); g.fill(); } }); return finish(c); };
/** Distant facades: rows of dead windows, a few with fire behind them. */
const skyline = () => { const N = 512, c = canvas(N), e = canvas(N), g = c.getContext('2d'), h = e.getContext('2d'), R = rng(12); g.fillStyle = '#a29c92'; g.fillRect(0, 0, N, N); h.fillStyle = '#000'; h.fillRect(0, 0, N, N); for (let y = 0; y < 16; y++) for (let x = 0; x < 12; x++) { const X = x * N / 12 + 8, Y = y * N / 16 + 7, W = N / 12 - 16, H = N / 16 - 13; g.fillStyle = `rgba(${R() < 0.14 ? '120,116,108' : '24,25,27'},.94)`; g.fillRect(X, Y, W, H); if (R() < 0.02) { h.fillStyle = `rgb(255,${100 + R() * 70 | 0},36)`; h.fillRect(X, Y, W, H); } } for (let i = 0; i < 60; i++) { const x = R() * N, y = R() * N, r = 12 + R() * 46, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i % 2 ? 'rgba(20,18,17,.7)' : 'rgba(120,112,102,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, N, N); } return { map: finish(c), glow: finish(e) }; };
/** Only the city needs these, so they are made when you go there. */
export function cityTextures() { if (TEX.brick) return; TEX.brick = brick(); TEX.plaster = plaster(); TEX.signs = signs(); TEX.skyline = skyline(); }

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
