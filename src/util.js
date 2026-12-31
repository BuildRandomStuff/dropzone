import * as THREE from 'three';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent smoothing factor. */
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8165;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Value noise in [0,1]. A non-zero period makes it tile. */
export function noise(x, y, seed = 0, period = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  let fx = x - x0, fy = y - y0;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  let x1 = x0 + 1, y1 = y0 + 1, a = x0, b = y0;
  if (period) {
    a = ((x0 % period) + period) % period; x1 = (a + 1) % period;
    b = ((y0 % period) + period) % period; y1 = (b + 1) % period;
  }
  const p = hash(a, b, seed), q = hash(x1, b, seed), r = hash(a, y1, seed), s = hash(x1, y1, seed);
  return p + (q - p) * fx + (r - p) * fy + (p - q - r + s) * fx * fy;
}

export function fbm(x, y, oct = 4, seed = 0, period = 0) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    v += a * noise(x, y, seed + i * 17, period); n += a;
    x *= 2; y *= 2; period *= 2; a *= 0.5;
  }
  return v / n;
}

/** Shortest signed angle from a to b. */
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

/** Runs a generator a few milliseconds per frame, so the headset never drops frames while loading. */
export class SlicedJob {
  constructor(gen) { this.gen = gen; this.done = false; this.progress = 0; this.label = ''; this.result = null; }
  step(budgetMs) {
    const end = performance.now() + budgetMs;
    while (!this.done && performance.now() < end) {
      const r = this.gen.next();
      if (r.done) { this.done = true; this.progress = 1; this.result = r.value; } else if (r.value) {
        if (r.value.p !== undefined) this.progress = r.value.p;
        if (r.value.label) this.label = r.value.label;
      }
    }
    return this.done;
  }
}

/** Tiny event bus: the systems talk through it without importing each other. */
export class Bus {
  constructor() { this.m = new Map(); }
  on(k, f) { if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(f); return this; }
  emit(k, d) { const l = this.m.get(k); if (l) for (const f of l) f(d); }
}
