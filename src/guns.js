import * as THREE from 'three';
import { cbox, tube, slab, merge, paint, boxUV } from './geo.js';
import { TEX, pattern, PATTERNS } from './textures.js';

// Gun space: origin is the firing hand, -Z is forward, +Y is up. Units are metres.
const BLK = 0x1b1c1e, STEEL = 0x3b3e42, DARK = 0x101113, WOOD = 0x7a4a26, TAN = 0x8f7a55, OLIVE = 0x4b5136, BRASS = 0xb98a3a, RED = 0xb8371f, GREY = 0x5a5f64;

// ---- part helpers. Parts tagged "skin" take the player's gun skin. ----
const box = (w, h, l, x, y, z, c, o = {}) => { const g = cbox(w, h, l, o.c); if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); g.translate(x, y, z); g.userData = { c, skin: o.skin }; return g; };
const cyl = (r, l, x, y, z, c, o = {}) => { const g = tube(r, o.r2 ?? r, l, o.seg || 12); if (o.rx) g.rotateX(o.rx); if (o.ry) g.rotateY(o.ry); g.translate(x, y, z); g.userData = { c, skin: o.skin }; return g; };
const prof = (pts, w, c, o = {}) => { const g = slab(pts, w, o.b ?? 0.003); g.translate(o.x || 0, 0, 0); g.userData = { c, skin: o.skin }; return g; };
const SK = { skin: true };

const grip = (c = BLK, h = 0.1, z = 0) => prof([[z - 0.022, 0.012], [z + 0.026, 0.012], [z + 0.05, -h], [z + 0.004, -h - 0.004]], 0.03, c, { b: 0.006 });
const guard = (z0, z1, y = -0.03) => [box(0.008, 0.005, z1 - z0, 0, y, (z0 + z1) / 2, BLK), box(0.008, 0.032, 0.005, 0, y + 0.014, z0, BLK), box(0.006, 0.026, 0.005, 0, y + 0.018, (z0 + z1) / 2 + 0.006, STEEL, { rx: -0.25 })];
const rail = (z0, z1, y) => { const a = [box(0.02, 0.006, z1 - z0, 0, y, (z0 + z1) / 2, BLK)]; for (let z = z0 + 0.01; z < z1 - 0.005; z += 0.02) a.push(box(0.022, 0.005, 0.01, 0, y + 0.005, z, BLK, { c: 0.001 })); return a; };
const irons = (zf, zr, y, h = 0.03) => [box(0.003, h, 0.006, 0, y + h / 2, zf, BLK), box(0.004, h, 0.012, 0.011, y + h / 2, zf, BLK), box(0.004, h, 0.012, -0.011, y + h / 2, zf, BLK), box(0.007, h * 0.9, 0.008, 0.008, y + h * 0.45, zr, BLK), box(0.007, h * 0.9, 0.008, -0.008, y + h * 0.45, zr, BLK)];
const scope = (z, y, len = 0.24, r = 0.017) => [cyl(r, len * 0.5, 0, y, z, DARK), cyl(r * 1.65, len * 0.24, 0, y, z - len * 0.36, DARK, { r2: r }), cyl(r * 1.35, len * 0.2, 0, y, z + len * 0.34, DARK, { r2: r * 1.35 }), box(0.018, 0.026, 0.02, 0, y - 0.024, z - 0.05, BLK), box(0.018, 0.026, 0.02, 0, y - 0.024, z + 0.05, BLK), cyl(0.009, 0.024, 0, y + 0.02, z, BLK, { rx: Math.PI / 2 })];
const redDot = (z, y) => [box(0.034, 0.012, 0.05, 0, y + 0.004, z, BLK), box(0.004, 0.034, 0.03, 0.016, y + 0.026, z, BLK), box(0.004, 0.034, 0.03, -0.016, y + 0.026, z, BLK), box(0.036, 0.004, 0.03, 0, y + 0.044, z, BLK)];
const vents = (r, z0, z1, n) => { const a = []; for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * (i + 0.5) / n; for (const s of [-1, 1]) a.push(box(0.003, r * 0.7, (z1 - z0) / n * 0.55, s * r, 0, z, DARK, { c: 0.001 })); } return a; };
const curvedMag = (w, d, len, bend, c, z = 0, y = 0) => { const f = [], b = [], n = 6; for (let i = 0; i <= n; i++) { const t = i / n, yy = y - len * t, zz = z - bend * t * t; f.push([zz - d / 2, yy - bend * 0.25 * t]); b.unshift([zz + d / 2, yy + bend * 0.12 * t]); } return prof([...f, ...b], w, c, { b: 0.002 }); };
const up = (list, y) => { for (const g of list) g.translate(0, y, 0); return list; };

/*
  Each gun: name, blurb, mode (semi | auto | bolt | pump | single), dmg per bullet, rpm, mag size,
  spread in radians, kick, heat per shot, muzzle position, where the magazine sits, where the free hand holds,
  the cocking handle and how far it moves, sound shape, and build() for the parts.
*/
export const GUNS = {
  stinger: { name: 'Stinger 9', type: 'Pistol', mode: 'semi', dmg: 30, rpm: 420, mag: 17, spread: 0.008, kick: 1, heat: 0, range: 120, pistol: true,
    muzzle: [0, 0.045, -0.165], magAt: [0, -0.02, 0.015], fore: [0, -0.02, 0.0], cock: { at: [0, 0.048, 0.03], d: 0.04 }, snd: { f: 1500, len: 0.16, low: 130, gain: 0.6 },
    build: () => ({ body: [grip(BLK, 0.095), box(0.026, 0.022, 0.15, 0, 0.018, -0.07, BLK), ...guard(-0.068, -0.02, -0.024), box(0.02, 0.008, 0.04, 0, 0.004, -0.115, BLK)],
      bolt: [box(0.028, 0.03, 0.185, 0, 0.045, -0.065, STEEL, SK), box(0.004, 0.006, 0.006, 0, 0.063, -0.148, DARK), box(0.016, 0.007, 0.006, 0, 0.063, 0.018, DARK), ...[0, 1, 2, 3, 4].map((i) => box(0.03, 0.022, 0.003, 0, 0.045, 0.02 - i * 0.007, DARK, { c: 0.0005 }))],
      barrel: [cyl(0.0075, 0.03, 0, 0.045, -0.155, DARK)], mag: [prof([[-0.012, 0.03], [0.024, 0.03], [0.044, -0.078], [0.004, -0.082]], 0.02, DARK), box(0.028, 0.008, 0.05, 0, -0.085, 0.027, BLK)] }) },
  hammer: { name: 'Hammer .50', type: 'Pistol', mode: 'semi', dmg: 70, rpm: 200, mag: 7, spread: 0.006, kick: 3, heat: 0, range: 160, pistol: true,
    muzzle: [0, 0.052, -0.225], magAt: [0, -0.02, 0.015], fore: [0, -0.02, 0], cock: { at: [0, 0.055, 0.03], d: 0.045 }, snd: { f: 950, len: 0.3, low: 80, gain: 0.9 },
    build: () => ({ body: [grip(DARK, 0.108), box(0.03, 0.026, 0.2, 0, 0.02, -0.095, GREY, SK), prof([[-0.225, 0.036], [-0.05, 0.036], [-0.05, 0.075], [-0.215, 0.069]], 0.028, GREY, SK), ...guard(-0.075, -0.022, -0.026)],
      bolt: [box(0.032, 0.042, 0.085, 0, 0.055, -0.005, STEEL, SK), ...[0, 1, 2, 3].map((i) => box(0.034, 0.03, 0.003, 0, 0.055, 0.028 - i * 0.008, DARK, { c: 0.0005 })), box(0.014, 0.008, 0.006, 0, 0.079, 0.02, DARK)],
      barrel: [cyl(0.011, 0.03, 0, 0.052, -0.215, DARK)], mag: [prof([[-0.014, 0.03], [0.026, 0.03], [0.048, -0.09], [0.004, -0.094]], 0.022, STEEL), box(0.032, 0.01, 0.055, 0, -0.097, 0.028, DARK)] }) },
  buzz: { name: 'Buzz-10', type: 'SMG', mode: 'auto', dmg: 20, rpm: 1050, mag: 32, spread: 0.03, kick: 1.1, heat: 0.02, range: 70,
    muzzle: [0, 0.05, -0.21], magAt: [0, -0.02, 0.012], fore: [0, 0.0, -0.13], cock: { at: [0, 0.092, -0.05], d: 0.05 }, snd: { f: 1700, len: 0.12, low: 140, gain: 0.55 },
    build: () => ({ body: [grip(BLK, 0.09), box(0.042, 0.066, 0.23, 0, 0.045, -0.055, STEEL, SK), ...guard(-0.07, -0.02, -0.024), box(0.006, 0.006, 0.2, 0.024, 0.02, 0.13, STEEL), box(0.006, 0.006, 0.2, -0.024, 0.02, 0.13, STEEL), box(0.054, 0.05, 0.01, 0, 0.005, 0.23, STEEL), box(0.022, 0.07, 0.006, 0, -0.02, -0.165, OLIVE), ...irons(-0.16, 0.05, 0.078, 0.02)],
      bolt: [cyl(0.008, 0.02, 0, 0.088, -0.05, STEEL, { rx: Math.PI / 2 }), box(0.03, 0.004, 0.05, 0, 0.079, -0.05, DARK)], barrel: [cyl(0.011, 0.05, 0, 0.05, -0.19, STEEL)], mag: [prof([[-0.014, 0.03], [0.02, 0.03], [0.036, -0.17], [0.002, -0.174]], 0.022, DARK)] }) },
  wasp: { name: 'Wasp SMG', type: 'SMG', mode: 'auto', dmg: 24, rpm: 800, mag: 30, spread: 0.014, kick: 0.8, heat: 0.017, range: 110,
    muzzle: [0, 0.05, -0.36], magAt: [0, 0.0, -0.115], fore: [0, 0.02, -0.24], cock: { at: [-0.024, 0.078, -0.23], d: 0.07 }, snd: { f: 1450, len: 0.14, low: 130, gain: 0.55 },
    build: () => ({ body: [grip(BLK, 0.1), prof([[-0.15, 0.015], [-0.15, 0.062], [-0.13, 0.074], [0.09, 0.074], [0.09, 0.03], [0.03, 0.01]], 0.04, STEEL, SK), cyl(0.0125, 0.18, 0, 0.078, -0.21, STEEL), prof([[-0.3, 0.03], [-0.3, 0.062], [-0.155, 0.066], [-0.155, 0.005], [-0.27, 0.008]], 0.044, BLK, { b: 0.008 }), ...guard(-0.075, -0.02, -0.026), prof([[0.09, 0.07], [0.29, 0.062], [0.3, -0.06], [0.27, -0.06], [0.16, 0.02], [0.09, 0.03]], 0.032, BLK, { b: 0.007 }), cyl(0.015, 0.02, 0, 0.094, -0.29, STEEL, { rx: 0 }), box(0.004, 0.02, 0.004, 0, 0.088, -0.29, DARK), cyl(0.012, 0.024, 0, 0.088, 0.06, DARK, { rx: Math.PI / 2 })],
      bolt: [cyl(0.006, 0.035, -0.024, 0.08, -0.23, BLK, { ry: Math.PI / 2 })], barrel: [cyl(0.008, 0.07, 0, 0.05, -0.33, DARK), cyl(0.012, 0.02, 0, 0.05, -0.35, STEEL)], mag: [curvedMag(0.022, 0.034, 0.17, 0.04, DARK, -0.115, 0.02)] }) },
  kv: { name: 'KV-47', type: 'Rifle', mode: 'auto', dmg: 38, rpm: 600, mag: 30, spread: 0.013, kick: 1.7, heat: 0.026, range: 220,
    muzzle: [0, 0.05, -0.56], magAt: [0, 0.0, -0.12], fore: [0, 0.025, -0.29], cock: { at: [0.028, 0.052, -0.06], d: 0.08 }, snd: { f: 1000, len: 0.24, low: 95, gain: 0.8 },
    build: () => ({ body: [grip(WOOD, 0.1), prof([[-0.18, 0.015], [-0.18, 0.055], [0.1, 0.055], [0.1, 0.018], [0.03, 0.006]], 0.036, STEEL, SK), prof([[-0.14, 0.054], [-0.14, 0.078], [0.07, 0.082], [0.1, 0.06], [0.1, 0.054]], 0.034, STEEL, { b: 0.007, skin: true }), prof([[-0.37, 0.018], [-0.37, 0.048], [-0.18, 0.052], [-0.18, 0.008], [-0.25, 0.004]], 0.046, WOOD, { b: 0.009 }), prof([[-0.36, 0.058], [-0.36, 0.084], [-0.18, 0.084], [-0.18, 0.058]], 0.034, WOOD, { b: 0.009 }), prof([[0.1, 0.055], [0.36, 0.04], [0.37, -0.085], [0.335, -0.085], [0.1, 0.012]], 0.034, WOOD, { b: 0.008 }), box(0.036, 0.13, 0.008, 0, -0.022, 0.37, STEEL), ...guard(-0.085, -0.02, -0.028), box(0.024, 0.026, 0.045, 0, 0.092, -0.17, STEEL), box(0.016, 0.05, 0.02, 0, 0.075, -0.51, STEEL), box(0.003, 0.02, 0.004, 0, 0.108, -0.51, DARK), box(0.018, 0.034, 0.03, 0, 0.06, -0.4, STEEL)],
      bolt: [box(0.004, 0.018, 0.07, 0.019, 0.05, -0.055, DARK), cyl(0.0055, 0.036, 0.032, 0.05, -0.06, STEEL, { ry: Math.PI / 2 })], barrel: [cyl(0.0085, 0.22, 0, 0.05, -0.45, STEEL), cyl(0.012, 0.04, 0, 0.05, -0.545, STEEL)], mag: [curvedMag(0.024, 0.052, 0.19, 0.075, 0x2a2522, -0.12, 0.03)] }) },
  patriot: { name: 'Patriot 4', type: 'Rifle', mode: 'auto', dmg: 32, rpm: 780, mag: 30, spread: 0.009, kick: 1.1, heat: 0.022, range: 260,
    muzzle: [0, 0.055, -0.54], magAt: [0, 0.0, -0.105], fore: [0, 0.03, -0.29], cock: { at: [0, 0.082, 0.085], d: 0.08 }, snd: { f: 1300, len: 0.2, low: 110, gain: 0.72 },
    build: () => ({ body: [grip(BLK, 0.1, 0.006), prof([[-0.15, 0.03], [-0.15, 0.078], [0.085, 0.078], [0.085, 0.036], [0.05, 0.012], [-0.075, 0.008], [-0.082, -0.03], [-0.135, -0.03], [-0.138, 0.02]], 0.034, STEEL, SK), prof([[-0.39, 0.03], [-0.39, 0.078], [-0.152, 0.078], [-0.152, 0.03]], 0.044, BLK, { b: 0.007, skin: true }), ...up(vents(0.0225, -0.38, -0.16, 5), 0.054), ...rail(-0.38, 0.07, 0.081), ...redDot(-0.02, 0.09), cyl(0.0145, 0.13, 0, 0.06, 0.15, BLK), prof([[0.13, 0.085], [0.28, 0.085], [0.285, -0.055], [0.255, -0.055], [0.2, 0.025], [0.13, 0.04]], 0.036, BLK, { b: 0.006 }), box(0.03, 0.14, 0.01, 0, 0.015, 0.288, DARK), ...guard(-0.075, -0.02, -0.028), box(0.004, 0.034, 0.008, 0, 0.1, -0.37, BLK)],
      bolt: [box(0.05, 0.01, 0.018, 0, 0.078, 0.082, DARK), box(0.004, 0.014, 0.05, 0.018, 0.052, -0.045, GREY)], barrel: [cyl(0.0085, 0.13, 0, 0.055, -0.455, STEEL), cyl(0.0125, 0.045, 0, 0.055, -0.52, BLK)], mag: [curvedMag(0.022, 0.058, 0.175, 0.03, DARK, -0.108, 0.02)] }) },
  lynx: { name: 'Lynx A3', type: 'Rifle', mode: 'auto', dmg: 31, rpm: 700, mag: 30, spread: 0.008, kick: 0.95, heat: 0.022, range: 270,
    muzzle: [0, 0.055, -0.4], magAt: [0, 0.0, 0.15], fore: [0, -0.02, -0.17], cock: { at: [-0.03, 0.062, -0.12], d: 0.07 }, snd: { f: 1350, len: 0.2, low: 115, gain: 0.7 },
    build: () => ({ body: [prof([[-0.16, 0.03], [-0.16, 0.075], [0.12, 0.085], [0.36, 0.075], [0.37, -0.065], [0.33, -0.07], [0.26, 0.0], [0.05, -0.005], [0.045, -0.1], [0.005, -0.1], [-0.022, 0.0]], 0.044, OLIVE, { b: 0.009, skin: true }), prof([[-0.1, 0.002], [-0.1, -0.012], [-0.02, -0.095], [0.02, -0.1], [0.018, -0.088], [-0.012, -0.08], [-0.08, 0.002]], 0.02, OLIVE, SK), prof([[-0.19, 0.03], [-0.15, 0.03], [-0.158, -0.08], [-0.186, -0.08]], 0.028, OLIVE, { b: 0.006 }), ...scope(-0.02, 0.135, 0.22, 0.016), box(0.02, 0.03, 0.13, 0, 0.1, -0.03, BLK), box(0.036, 0.135, 0.008, 0, 0.006, 0.372, DARK), box(0.006, 0.024, 0.006, 0, -0.012, -0.035, DARK)],
      bolt: [cyl(0.007, 0.03, -0.034, 0.062, -0.12, BLK, { ry: Math.PI / 2 })], barrel: [cyl(0.0085, 0.22, 0, 0.055, -0.28, STEEL), cyl(0.012, 0.04, 0, 0.055, -0.38, BLK)], mag: [curvedMag(0.022, 0.056, 0.16, 0.025, 0x4a4a3a, 0.15, 0.02)] }) },
  scarab: { name: 'Scarab H', type: 'Rifle', mode: 'auto', dmg: 44, rpm: 560, mag: 20, spread: 0.008, kick: 1.9, heat: 0.03, range: 300,
    muzzle: [0, 0.058, -0.56], magAt: [0, 0.0, -0.11], fore: [0, 0.03, -0.28], cock: { at: [-0.032, 0.066, -0.15], d: 0.08 }, snd: { f: 1050, len: 0.25, low: 88, gain: 0.85 },
    build: () => ({ body: [grip(BLK, 0.1), prof([[-0.38, 0.032], [-0.38, 0.09], [0.1, 0.09], [0.1, 0.04], [0.04, 0.03]], 0.042, TAN, { b: 0.006, skin: true }), prof([[-0.15, -0.02], [-0.15, 0.034], [0.09, 0.034], [0.05, 0.008], [-0.07, 0.006], [-0.075, -0.02]], 0.034, BLK), ...rail(-0.37, 0.09, 0.093), ...scope(-0.03, 0.128, 0.16, 0.015), prof([[0.1, 0.088], [0.3, 0.088], [0.3, 0.105], [0.31, 0.105], [0.315, -0.055], [0.285, -0.055], [0.26, 0.03], [0.1, 0.045]], 0.036, TAN, { b: 0.007 }), box(0.034, 0.15, 0.01, 0, 0.022, 0.318, DARK), ...guard(-0.075, -0.02, -0.028), ...up(vents(0.0215, -0.36, -0.17, 4), 0.06)],
      bolt: [cyl(0.0065, 0.034, -0.036, 0.066, -0.15, BLK, { ry: Math.PI / 2 })], barrel: [cyl(0.0095, 0.16, 0, 0.058, -0.45, STEEL), cyl(0.0145, 0.06, 0, 0.058, -0.53, BLK)], mag: [curvedMag(0.026, 0.066, 0.15, 0.012, TAN, -0.112, 0.02)] }) },
  longbow: { name: 'Longbow 98', type: 'Sniper', mode: 'bolt', dmg: 95, rpm: 60, mag: 5, spread: 0.0015, kick: 3.4, heat: 0, range: 500,
    muzzle: [0, 0.045, -0.78], magAt: [0, -0.005, -0.1], fore: [0, 0.01, -0.3], cock: { at: [0.045, 0.045, 0.015], d: 0.085 }, snd: { f: 850, len: 0.42, low: 70, gain: 1 },
    build: () => ({ body: [prof([[-0.62, 0.018], [-0.62, 0.036], [0.06, 0.04], [0.1, 0.022], [0.36, 0.012], [0.37, -0.115], [0.34, -0.115], [0.13, -0.035], [0.07, -0.05], [0.03, -0.06], [0.0, -0.02], [-0.16, -0.012], [-0.5, 0.004]], 0.042, WOOD, { b: 0.01, skin: true }), cyl(0.0155, 0.24, 0, 0.045, -0.06, STEEL), ...guard(-0.075, -0.015, -0.04), ...scope(-0.05, 0.1, 0.3, 0.015), box(0.044, 0.02, 0.02, 0, 0.026, -0.44, STEEL), box(0.036, 0.13, 0.008, 0, -0.05, 0.37, STEEL), box(0.003, 0.018, 0.005, 0, 0.066, -0.76, DARK)],
      bolt: [cyl(0.0085, 0.1, 0, 0.047, 0.04, GREY), cyl(0.0055, 0.045, 0.026, 0.04, 0.02, GREY, { ry: Math.PI / 2 }), cyl(0.0105, 0.02, 0.05, 0.036, 0.02, GREY, { ry: Math.PI / 2 })], barrel: [cyl(0.0085, 0.6, 0, 0.045, -0.48, STEEL, { r2: 0.012 })], mag: [box(0.024, 0.055, 0.08, 0, -0.03, -0.1, DARK)] }) },
  reaper: { name: 'Reaper .50', type: 'Sniper', mode: 'semi', dmg: 160, rpm: 70, mag: 10, spread: 0.002, kick: 5, heat: 0.03, range: 600,
    muzzle: [0, 0.062, -0.98], magAt: [0, 0.0, -0.13], fore: [0, 0.02, -0.33], cock: { at: [0.032, 0.062, -0.05], d: 0.1 }, snd: { f: 600, len: 0.6, low: 48, gain: 1.15 },
    build: () => ({ body: [grip(BLK, 0.105), prof([[-0.44, 0.028], [-0.44, 0.098], [0.28, 0.098], [0.28, 0.03], [0.04, 0.014], [-0.08, 0.014], [-0.16, 0.01]], 0.05, TAN, { b: 0.006, skin: true }), ...up(vents(0.0255, -0.43, -0.18, 6), 0.064), ...rail(-0.3, 0.12, 0.101), ...scope(-0.06, 0.146, 0.34, 0.019), prof([[0.28, 0.1], [0.35, 0.1], [0.355, -0.05], [0.325, -0.05], [0.28, 0.02]], 0.044, BLK, { b: 0.008 }), ...guard(-0.08, -0.02, -0.03), box(0.012, 0.012, 0.24, 0.04, 0.012, -0.36, STEEL), box(0.012, 0.012, 0.24, -0.04, 0.012, -0.36, STEEL)],
      bolt: [box(0.004, 0.024, 0.09, 0.026, 0.062, -0.06, DARK), cyl(0.007, 0.034, 0.04, 0.062, -0.05, GREY, { ry: Math.PI / 2 })], barrel: [cyl(0.0125, 0.48, 0, 0.062, -0.67, STEEL, { r2: 0.016 }), box(0.05, 0.03, 0.085, 0, 0.062, -0.94, BLK, { c: 0.01 }), box(0.054, 0.018, 0.016, 0, 0.062, -0.925, DARK), box(0.054, 0.018, 0.016, 0, 0.062, -0.955, DARK)], mag: [box(0.032, 0.13, 0.1, 0, -0.05, -0.13, DARK)] }) },
  boom: { name: 'Boomstick 12', type: 'Shotgun', mode: 'pump', dmg: 17, pellets: 9, rpm: 90, mag: 8, spread: 0.045, kick: 3.4, heat: 0, range: 45,
    muzzle: [0, 0.055, -0.62], magAt: [0, 0.0, -0.08], fore: [0, 0.02, -0.33], cock: { at: [0, 0.022, -0.33], d: 0.09, fore: true }, snd: { f: 700, len: 0.36, low: 70, gain: 1 },
    build: () => ({ body: [prof([[-0.15, 0.008], [-0.15, 0.074], [0.06, 0.074], [0.09, 0.04], [0.34, 0.022], [0.35, -0.105], [0.315, -0.105], [0.09, -0.02], [0.055, -0.055], [0.022, -0.05], [0.005, -0.004]], 0.036, WOOD, { b: 0.008, skin: true }), box(0.038, 0.062, 0.21, 0, 0.042, -0.05, STEEL, SK), cyl(0.0115, 0.36, 0, 0.022, -0.33, STEEL), ...guard(-0.07, -0.012, -0.026), box(0.034, 0.13, 0.012, 0, -0.042, 0.35, DARK), box(0.004, 0.012, 0.004, 0, 0.072, -0.6, BRASS)],
      bolt: [prof([[-0.41, 0.0], [-0.41, 0.036], [-0.25, 0.036], [-0.25, 0.0]], 0.046, WOOD, { b: 0.01 }), ...[0, 1, 2, 3, 4].map((i) => box(0.05, 0.03, 0.005, 0, 0.018, -0.39 + i * 0.03, 0x4a2c16, { c: 0.001 }))], barrel: [cyl(0.0125, 0.46, 0, 0.055, -0.385, STEEL)], mag: [box(0.026, 0.03, 0.09, 0, -0.005, -0.09, RED), ...[0, 1, 2].map((i) => cyl(0.004, 0.02, 0, -0.022, -0.12 + i * 0.03, BRASS, { rx: Math.PI / 2 }))] }) },
  breacher: { name: 'Breacher Auto', type: 'Shotgun', mode: 'auto', dmg: 13, pellets: 8, rpm: 300, mag: 20, spread: 0.055, kick: 2.2, heat: 0.045, range: 40,
    muzzle: [0, 0.055, -0.48], magAt: [0, 0.0, -0.12], fore: [0, 0.01, -0.28], cock: { at: [0, 0.1, -0.12], d: 0.07 }, snd: { f: 780, len: 0.28, low: 78, gain: 0.95 },
    build: () => ({ body: [grip(BLK, 0.1), prof([[-0.36, 0.02], [-0.36, 0.088], [0.12, 0.088], [0.12, 0.02], [0.03, 0.006]], 0.052, STEEL, { b: 0.008, skin: true }), prof([[0.12, 0.085], [0.33, 0.07], [0.335, -0.06], [0.3, -0.06], [0.12, 0.02]], 0.042, BLK, { b: 0.008 }), prof([[-0.35, 0.02], [-0.19, 0.02], [-0.22, -0.03], [-0.34, -0.012]], 0.036, BLK, { b: 0.008 }), ...guard(-0.08, -0.02, -0.03), ...irons(-0.34, 0.08, 0.09, 0.034)],
      bolt: [box(0.034, 0.014, 0.03, 0, 0.098, -0.12, DARK)], barrel: [cyl(0.0135, 0.14, 0, 0.055, -0.42, STEEL), cyl(0.019, 0.03, 0, 0.055, -0.47, BLK)], mag: [cyl(0.072, 0.05, 0, -0.07, -0.12, DARK, { seg: 20 }), cyl(0.05, 0.056, 0, -0.07, -0.12, STEEL, { seg: 16 }), box(0.034, 0.05, 0.05, 0, 0.0, -0.12, DARK)] }) },
  mauler: { name: 'Mauler 249', type: 'Machine gun', mode: 'auto', dmg: 33, rpm: 820, mag: 150, spread: 0.016, kick: 1.3, heat: 0.0135, range: 280,
    muzzle: [0, 0.055, -0.68], magAt: [0, -0.02, -0.12], fore: [0, 0.01, -0.31], cock: { at: [0.034, 0.042, -0.06], d: 0.09 }, snd: { f: 1150, len: 0.22, low: 95, gain: 0.82 },
    build: () => ({ body: [grip(BLK, 0.1), prof([[-0.2, 0.008], [-0.2, 0.082], [-0.16, 0.098], [0.08, 0.098], [0.12, 0.07], [0.12, 0.02], [0.03, 0.006]], 0.054, STEEL, { b: 0.006, skin: true }), prof([[-0.4, 0.002], [-0.4, 0.045], [-0.2, 0.045], [-0.2, 0.002]], 0.05, OLIVE, { b: 0.01 }), prof([[0.12, 0.075], [0.34, 0.07], [0.35, -0.075], [0.31, -0.075], [0.25, 0.0], [0.12, 0.02]], 0.036, BLK, { b: 0.008 }), ...guard(-0.075, -0.02, -0.028), box(0.012, 0.012, 0.16, 0, 0.14, -0.23, BLK), box(0.01, 0.045, 0.012, 0, 0.115, -0.16, BLK), box(0.012, 0.012, 0.3, 0.02, -0.004, -0.5, STEEL, { rx: 0.03 }), box(0.012, 0.012, 0.3, -0.02, -0.004, -0.5, STEEL, { rx: 0.03 }), ...irons(-0.6, 0.04, 0.09, 0.03)],
      bolt: [cyl(0.0065, 0.04, 0.042, 0.042, -0.06, GREY, { ry: Math.PI / 2 })], barrel: [cyl(0.0115, 0.44, 0, 0.055, -0.43, STEEL), cyl(0.016, 0.06, 0, 0.055, -0.65, BLK), cyl(0.008, 0.26, 0, 0.026, -0.46, STEEL)], mag: [box(0.09, 0.11, 0.12, -0.005, -0.055, -0.12, OLIVE), box(0.05, 0.012, 0.03, 0.02, 0.008, -0.12, BRASS)] }) },
  buzzsaw: { name: 'Buzzsaw 42', type: 'Machine gun', mode: 'auto', dmg: 34, rpm: 1200, mag: 100, spread: 0.02, kick: 1.7, heat: 0.018, range: 260,
    muzzle: [0, 0.055, -0.76], magAt: [-0.06, 0.0, -0.13], fore: [0, 0.0, -0.3], cock: { at: [0.036, 0.042, -0.04], d: 0.1 }, snd: { f: 1250, len: 0.17, low: 90, gain: 0.85 },
    build: () => { const b = [grip(DARK, 0.1), prof([[-0.2, 0.014], [-0.2, 0.09], [0.12, 0.09], [0.14, 0.05], [0.14, 0.018], [0.03, 0.006]], 0.05, STEEL, { b: 0.006, skin: true }), cyl(0.03, 0.48, 0, 0.055, -0.44, STEEL, { seg: 8, skin: true }), prof([[0.14, 0.075], [0.24, 0.05], [0.37, 0.085], [0.38, -0.05], [0.34, -0.05], [0.14, 0.02]], 0.036, WOOD, { b: 0.009 }), ...guard(-0.075, -0.02, -0.028), box(0.012, 0.01, 0.34, 0.022, 0.0, -0.44, STEEL), box(0.012, 0.01, 0.34, -0.022, 0.0, -0.44, STEEL), box(0.004, 0.03, 0.006, 0, 0.098, -0.63, DARK), box(0.022, 0.018, 0.01, 0, 0.1, -0.04, DARK)]; for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.push(box(0.004, 0.018, 0.04, s * 0.0285, 0.055, -0.64 + i * 0.066, DARK, { c: 0.001 })); return { body: b,
      bolt: [box(0.02, 0.016, 0.03, 0.036, 0.042, -0.04, GREY)], barrel: [cyl(0.012, 0.56, 0, 0.055, -0.46, STEEL), cyl(0.024, 0.05, 0, 0.055, -0.72, BLK, { r2: 0.014 })], mag: [cyl(0.058, 0.09, -0.07, 0.02, -0.13, OLIVE, { seg: 18 }), cyl(0.03, 0.096, -0.07, 0.02, -0.13, STEEL), box(0.06, 0.014, 0.03, -0.02, 0.07, -0.13, BRASS)] }; } },
  mini: { name: 'Hailstorm', type: 'Minigun', mode: 'auto', dmg: 26, rpm: 1800, mag: 500, spread: 0.026, kick: 0.8, heat: 0.0068, range: 240, spin: true, nocock: true,
    muzzle: [0, -0.06, -0.78], magAt: [0, -0.2, 0.06], fore: [0, 0.09, -0.2], cock: { at: [0, 0, 0], d: 0.05 }, snd: { f: 1500, len: 0.13, low: 100, gain: 0.75 },
    build: () => { const br = []; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; br.push(cyl(0.0095, 0.56, Math.cos(a) * 0.034, Math.sin(a) * 0.034, -0.27, STEEL, { seg: 8 })); } br.push(cyl(0.05, 0.014, 0, 0, -0.52, BLK), cyl(0.05, 0.014, 0, 0, -0.26, BLK), cyl(0.012, 0.5, 0, 0, -0.26, DARK)); for (const g of br) g.translate(0, -0.06, -0.21); return { body: [box(0.028, 0.012, 0.13, 0, 0.018, 0, BLK, { c: 0.005 }), cyl(0.014, 0.12, 0, 0, 0, BLK), box(0.03, 0.07, 0.02, 0, -0.022, -0.065, STEEL), box(0.03, 0.07, 0.02, 0, -0.022, 0.065, STEEL), cyl(0.06, 0.2, 0, -0.06, -0.1, OLIVE, { seg: 16, skin: true }), cyl(0.045, 0.1, 0, -0.06, 0.05, STEEL, { seg: 14 }), box(0.1, 0.05, 0.12, 0, -0.11, -0.06, STEEL, SK), box(0.02, 0.09, 0.02, 0, 0.03, -0.17, BLK), cyl(0.013, 0.12, 0, 0.09, -0.2, BLK)],
      bolt: [box(0.004, 0.004, 0.004, 0, -0.06, 0, DARK)], barrel: br, barrelAxis: [0, -0.06], mag: [box(0.15, 0.16, 0.17, 0, -0.24, 0.05, OLIVE, { c: 0.012 }), box(0.03, 0.09, 0.05, 0.05, -0.13, 0.0, BRASS)] }; } },
  flare: { name: 'Flare Gun', type: 'Limited ammo', mode: 'single', dmg: 60, rpm: 60, mag: 1, reserve: 8, spread: 0.004, kick: 2, heat: 0, range: 300, projectile: 'flare', nocock: true, pistol: true,
    muzzle: [0, 0.045, -0.19], magAt: [0, 0.045, -0.02], fore: [0, -0.02, 0], cock: { at: [0, 0.05, 0.02], d: 0.03 }, snd: { f: 500, len: 0.3, low: 110, gain: 0.7 },
    build: () => ({ body: [grip(RED, 0.095), box(0.03, 0.03, 0.07, 0, 0.02, -0.015, RED, SK), ...guard(-0.065, -0.015, -0.024), box(0.012, 0.025, 0.01, 0, 0.062, 0.02, DARK)], bolt: [box(0.004, 0.004, 0.004, 0, 0.03, 0, DARK)], barrel: [cyl(0.021, 0.16, 0, 0.045, -0.11, RED), cyl(0.024, 0.012, 0, 0.045, -0.185, DARK)], mag: [cyl(0.0145, 0.05, 0, 0.045, -0.02, BRASS)] }) },
  mule: { name: 'Mule Kick', type: 'Limited ammo', mode: 'single', dmg: 400, rpm: 40, mag: 1, reserve: 5, spread: 0.003, kick: 4, heat: 0, range: 500, projectile: 'rocket', nocock: true,
    muzzle: [0, 0.075, -0.52], magAt: [0, 0.075, -0.5], fore: [0, -0.01, -0.2], cock: { at: [0, 0.05, 0.02], d: 0.03 }, snd: { f: 420, len: 0.7, low: 60, gain: 1.1 },
    build: () => ({ body: [grip(BLK, 0.1), prof([[-0.225, 0.04], [-0.185, 0.04], [-0.17, -0.055], [-0.2, -0.058]], 0.03, WOOD, { b: 0.007 }), cyl(0.03, 0.8, 0, 0.075, 0.02, OLIVE, { seg: 16, skin: true }), cyl(0.034, 0.24, 0, 0.075, -0.02, WOOD, { seg: 16 }), cyl(0.031, 0.1, 0, 0.075, 0.46, STEEL, { r2: 0.065, seg: 16 }), cyl(0.036, 0.03, 0, 0.075, -0.38, STEEL, { seg: 16 }), ...guard(-0.07, -0.015, -0.026), box(0.012, 0.05, 0.03, -0.04, 0.12, -0.12, BLK), cyl(0.014, 0.1, -0.04, 0.15, -0.12, DARK), box(0.02, 0.03, 0.05, 0, 0.028, -0.03, BLK)],
      bolt: [box(0.004, 0.004, 0.004, 0, 0.03, 0, DARK)], barrel: [cyl(0.027, 0.02, 0, 0.075, -0.385, DARK)], mag: [cyl(0.008, 0.07, 0, 0.075, -0.66, OLIVE, { r2: 0.042, seg: 14 }), cyl(0.042, 0.1, 0, 0.075, -0.57, OLIVE, { r2: 0.024, seg: 14 }), cyl(0.018, 0.16, 0, 0.075, -0.45, STEEL)] }) },
};
export const GUN_IDS = Object.keys(GUNS);
for (const id of GUN_IDS) { const g = GUNS[id]; g.id = id; g.pellets = g.pellets || 1; }

// ---- Materials ----
let base; const skinMats = {};
export function gunMaterial() {
  return base || (base = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.metal.map, normalMap: TEX.metal.normal, normalScale: new THREE.Vector2(0.35, 0.35), metalness: 0.55, roughness: 0.42, envMapIntensity: 1.3 }));
}
export function skinMaterial(id) {
  if (!id || id === 'plain') return gunMaterial(); if (skinMats[id]) return skinMats[id];
  const p = PATTERNS[id], t = pattern(id);
  return (skinMats[id] = new THREE.MeshStandardMaterial({ map: t, metalness: p.metal ? 0.95 : 0.25, roughness: p.metal ? 0.22 : 0.5, normalMap: TEX.metal.normal, normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: p.metal ? 1.8 : 1, emissive: p.glow ? 0xffffff : 0, emissiveMap: p.glow ? t : null, emissiveIntensity: p.glow ? 0.35 : 0 }));
}

const geoCache = {};
/** Merged geometry per moving group: fixed, skin, bolt, barrel, mag, plus one all-in-one for racks. */
export function gunGeo(id) {
  if (geoCache[id]) return geoCache[id];
  const parts = GUNS[id].build(), out = {}, prep = (g) => boxUV(paint(g, g.userData.c), 5);
  const bodySkin = [], bodyFix = [], boltSkin = [];
  for (const g of parts.body) (g.userData.skin ? bodySkin : bodyFix).push(prep(g));
  const bolt = []; for (const g of parts.bolt) (g.userData.skin ? boltSkin : bolt).push(prep(g));
  const barrel = parts.barrel.map(prep), mag = parts.mag.map(prep), cl = (l) => l.map((g) => g.clone());
  out.all = merge(cl([...bodyFix, ...bolt, ...barrel, ...mag])); out.allSkin = merge(cl([...bodySkin, ...boltSkin]));
  out.fix = merge(bodyFix); out.skin = merge(bodySkin); out.bolt = merge(bolt); out.boltSkin = merge(boltSkin); out.barrel = merge(barrel); out.mag = merge(mag);
  out.barrelAxis = parts.barrelAxis || null;
  out.all.computeBoundingBox(); if (out.allSkin) { out.allSkin.computeBoundingBox(); out.all.boundingBox.union(out.allSkin.boundingBox); } out.box = out.all.boundingBox;
  return (geoCache[id] = out);
}

/** Cheap, non-moving version for racks, holsters and soldiers. */
export function displayGun(id, skin) {
  const g = gunGeo(id), o = new THREE.Group(), a = new THREE.Mesh(g.all, gunMaterial()); o.add(a);
  if (g.allSkin) { const s = new THREE.Mesh(g.allSkin, skinMaterial(skin)); s.userData.skin = true; o.add(s); }
  o.traverse((m) => { m.castShadow = false; m.receiveShadow = true; }); return o;
}

const HOT = new THREE.Color(1, 0.22, 0.03);
/** A gun in someone's hands: parts move, the barrel glows with heat, and ammo is tracked. */
export class Gun {
  constructor(id, skin) {
    this.id = id; this.def = GUNS[id]; const g = gunGeo(id), m = gunMaterial(); this.geo = g;
    this.root = new THREE.Group(); this.kick = new THREE.Group(); this.root.add(this.kick);
    const mk = (geo, mat, parent = this.kick) => { if (!geo) return null; const x = new THREE.Mesh(geo, mat); x.castShadow = true; x.receiveShadow = true; parent.add(x); return x; };
    mk(g.fix, m); this.skinMesh = mk(g.skin, skinMaterial(skin)); this.bolt = new THREE.Group(); this.kick.add(this.bolt); mk(g.bolt, m, this.bolt); this.boltSkin = mk(g.boltSkin, skinMaterial(skin), this.bolt);
    this.barrelMat = m.clone(); this.barrelMat.emissive = HOT.clone(); this.barrelMat.emissiveIntensity = 0;
    this.barrel = new THREE.Group(); this.kick.add(this.barrel); const bm = mk(g.barrel, this.barrelMat, this.barrel);
    if (g.barrelAxis) { this.barrel.position.set(g.barrelAxis[0], g.barrelAxis[1], 0); bm.position.set(-g.barrelAxis[0], -g.barrelAxis[1], 0); }
    this.magMesh = mk(g.mag, m);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.fromArray(this.def.muzzle); this.kick.add(this.muzzle);
    this.ammo = this.def.mag; this.reserve = this.def.reserve ?? Infinity; this.hasMag = true; this.chambered = true; this.spent = false;
    this.heat = 0; this.jammed = false; this.cool = 0; this.back = 0; this.rise = 0; this.boltPos = 0; this.spinV = 0; this.held = false; this.trigger = false;
  }
  setSkin(s) { if (this.skinMesh) this.skinMesh.material = skinMaterial(s); if (this.boltSkin) this.boltSkin.material = skinMaterial(s); }
  get ready() { return this.chambered && !this.jammed && this.ammo > 0 && this.hasMag; }
  update(dt) {
    this.cool -= dt; this.heat = Math.max(0, this.heat - dt * (this.jammed ? 0.2 : this.cool > 0 ? 0.03 : 0.13));
    if (this.jammed && this.heat < 0.35) this.jammed = false;
    const h = Math.max(0, this.heat - 0.3) / 0.7; this.barrelMat.emissiveIntensity = h * h * 3.2; this.barrelMat.emissive.setRGB(1, 0.1 + h * 0.35, 0.02 + h * h * 0.12);
    this.back *= Math.exp(-14 * dt); this.rise *= Math.exp(-11 * dt); this.kick.position.z = this.back; this.kick.rotation.x = this.rise;
    if (!this.racking) this.boltPos *= Math.exp(-22 * dt);
    const locked = this.def.mode !== 'pump' && this.def.mode !== 'bolt' && this.ammo <= 0 && !this.def.nocock ? this.def.cock.d * 0.8 : 0;
    this.bolt.position.z = Math.max(this.boltPos, this.racking ? 0 : locked);
    if (this.def.spin) { this.spinV += ((this.trigger && !this.jammed ? 38 : 0) - this.spinV) * (1 - Math.exp(-(this.trigger ? 5 : 1.4) * dt)); this.barrel.rotation.z += this.spinV * dt; }
    if (this.magMesh) this.magMesh.visible = this.hasMag && !(this.def.mode === 'single' && this.ammo <= 0);
  }
}
