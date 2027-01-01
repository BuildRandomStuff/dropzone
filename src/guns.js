import * as THREE from 'three';
import { merge } from './geo.js';
import { MODELS, sculpted } from './models.js';
import { TEX, pattern, PATTERNS } from './textures.js';
import { addPod, podParts } from './bipod.js';
import { addSight } from './scope.js';

// Gun space: origin is the firing hand, -Z is forward, +Y is up. Units are metres.

/*
  Each gun: name, blurb, mode (semi | auto | bolt | pump | single), dmg per bullet, rpm, mag size,
  spread in radians, kick, heat per shot, muzzle position, where the magazine sits, where the free hand holds,
  the cocking handle and how far it moves, and sound shape. The shapes themselves come from art/guns.py.
*/
export const GUNS = {
  stinger: { name: 'Stinger 9', type: 'Pistol', mode: 'semi', dmg: 30, rpm: 420, mag: 17, spread: 0.008, kick: 1, heat: 0, range: 120, pistol: true,
    muzzle: [0, 0.045, -0.165], magAt: [0, -0.02, 0.015], fore: [0, -0.02, 0.0], cock: { at: [0, 0.048, 0.03], d: 0.04 }, snd: { f: 1500, len: 0.16, low: 130, gain: 0.6 } },
  hammer: { name: 'Hammer .50', type: 'Pistol', mode: 'semi', dmg: 70, rpm: 200, mag: 7, spread: 0.006, kick: 3, heat: 0, range: 160, pistol: true,
    muzzle: [0, 0.052, -0.225], magAt: [0, -0.02, 0.015], fore: [0, -0.02, 0], cock: { at: [0, 0.055, 0.03], d: 0.045 }, snd: { f: 950, len: 0.3, low: 80, gain: 0.9 } },
  buzz: { name: 'Buzz-10', type: 'SMG', mode: 'auto', dmg: 20, rpm: 1050, mag: 32, spread: 0.03, kick: 1.1, heat: 0.02, range: 70,
    muzzle: [0, 0.05, -0.21], magAt: [0, -0.02, 0.012], fore: [0, 0.0, -0.13], cock: { at: [0, 0.092, -0.05], d: 0.05 }, snd: { f: 1700, len: 0.12, low: 140, gain: 0.55 } },
  wasp: { name: 'Wasp SMG', type: 'SMG', mode: 'auto', dmg: 24, rpm: 800, mag: 30, spread: 0.014, kick: 0.8, heat: 0.017, range: 110,
    muzzle: [0, 0.05, -0.36], magAt: [0, 0.0, -0.115], fore: [0, 0.02, -0.24], cock: { at: [-0.024, 0.078, -0.23], d: 0.07 }, snd: { f: 1450, len: 0.14, low: 130, gain: 0.55 } },
  kv: { name: 'KV-47', type: 'Rifle', mode: 'auto', dmg: 38, rpm: 600, mag: 30, spread: 0.013, kick: 1.7, heat: 0.026, range: 220,
    muzzle: [0, 0.05, -0.56], magAt: [0, 0.0, -0.12], fore: [0, 0.025, -0.29], cock: { at: [0.028, 0.052, -0.06], d: 0.08 }, snd: { f: 1000, len: 0.24, low: 95, gain: 0.8 } },
  patriot: { name: 'Patriot 4', type: 'Rifle', mode: 'auto', dmg: 32, rpm: 780, mag: 30, spread: 0.009, kick: 1.1, heat: 0.022, range: 260,
    muzzle: [0, 0.055, -0.54], magAt: [0, 0.0, -0.105], fore: [0, 0.03, -0.29], cock: { at: [0, 0.082, 0.085], d: 0.08 }, snd: { f: 1300, len: 0.2, low: 110, gain: 0.72 } },
  lynx: { name: 'Lynx A3', type: 'Rifle', mode: 'auto', dmg: 31, rpm: 700, mag: 30, spread: 0.008, kick: 0.95, heat: 0.022, range: 270,
    muzzle: [0, 0.055, -0.4], magAt: [0, 0.0, 0.15], fore: [0, -0.02, -0.17], cock: { at: [-0.03, 0.062, -0.12], d: 0.07 }, snd: { f: 1350, len: 0.2, low: 115, gain: 0.7 } },
  scarab: { name: 'Scarab H', type: 'Rifle', mode: 'auto', dmg: 44, rpm: 560, mag: 20, spread: 0.008, kick: 1.9, heat: 0.03, range: 300,
    muzzle: [0, 0.058, -0.56], magAt: [0, 0.0, -0.11], fore: [0, 0.03, -0.28], cock: { at: [-0.032, 0.066, -0.15], d: 0.08 }, snd: { f: 1050, len: 0.25, low: 88, gain: 0.85 } },
  longbow: { name: 'Longbow 98', type: 'Sniper', mode: 'bolt', dmg: 95, rpm: 60, mag: 5, spread: 0.0015, kick: 3.4, heat: 0, range: 500,
    muzzle: [0, 0.045, -0.78], magAt: [0, -0.005, -0.1], fore: [0, 0.01, -0.3], cock: { at: [0.045, 0.045, 0.015], d: 0.085 }, snd: { f: 850, len: 0.42, low: 70, gain: 1 } },
  reaper: { name: 'Reaper .50', type: 'Sniper', mode: 'semi', dmg: 160, rpm: 70, mag: 10, spread: 0.002, kick: 5, heat: 0.03, range: 600,
    muzzle: [0, 0.062, -0.98], magAt: [0, 0.0, -0.13], fore: [0, 0.02, -0.33], cock: { at: [0.032, 0.062, -0.05], d: 0.1 }, snd: { f: 600, len: 0.6, low: 48, gain: 1.15 } },
  boom: { name: 'Boomstick 12', type: 'Shotgun', mode: 'pump', dmg: 17, pellets: 9, rpm: 90, mag: 8, spread: 0.045, kick: 3.4, heat: 0, range: 45,
    muzzle: [0, 0.055, -0.62], magAt: [0, 0.0, -0.08], fore: [0, 0.02, -0.33], cock: { at: [0, 0.022, -0.33], d: 0.09, fore: true }, snd: { f: 700, len: 0.36, low: 70, gain: 1 } },
  breacher: { name: 'Breacher Auto', type: 'Shotgun', mode: 'auto', dmg: 13, pellets: 8, rpm: 300, mag: 20, spread: 0.055, kick: 2.2, heat: 0.045, range: 40,
    muzzle: [0, 0.055, -0.48], magAt: [0, 0.0, -0.12], fore: [0, 0.01, -0.28], cock: { at: [0, 0.1, -0.12], d: 0.07 }, snd: { f: 780, len: 0.28, low: 78, gain: 0.95 } },
  mauler: { name: 'Mauler 249', type: 'Machine gun', mode: 'auto', dmg: 33, rpm: 820, mag: 150, spread: 0.016, kick: 1.3, heat: 0.0135, range: 280,
    muzzle: [0, 0.055, -0.68], magAt: [0, -0.02, -0.12], fore: [0, 0.01, -0.31], cock: { at: [0.034, 0.042, -0.06], d: 0.09 }, snd: { f: 1150, len: 0.22, low: 95, gain: 0.82 } },
  buzzsaw: { name: 'Buzzsaw 42', type: 'Machine gun', mode: 'auto', dmg: 34, rpm: 1200, mag: 100, spread: 0.02, kick: 1.7, heat: 0.018, range: 260,
    muzzle: [0, 0.055, -0.76], magAt: [-0.06, 0.0, -0.13], fore: [0, 0.0, -0.3], cock: { at: [0.036, 0.042, -0.04], d: 0.1 }, snd: { f: 1250, len: 0.17, low: 90, gain: 0.85 } },
  mini: { name: 'Hailstorm', type: 'Minigun', mode: 'auto', dmg: 26, rpm: 1800, mag: 500, spread: 0.026, kick: 0.8, heat: 0.0068, range: 240, spin: true, nocock: true,
    muzzle: [0, -0.06, -0.78], magAt: [0, -0.2, 0.06], fore: [0, 0.09, -0.2], cock: { at: [0, 0, 0], d: 0.05 }, snd: { f: 1500, len: 0.13, low: 100, gain: 0.75 } },
  flare: { name: 'Flare Gun', type: 'Limited ammo', mode: 'single', dmg: 60, rpm: 60, mag: 1, reserve: 8, spread: 0.004, kick: 2, heat: 0, range: 300, projectile: 'flare', nocock: true, pistol: true,
    muzzle: [0, 0.045, -0.19], magAt: [0, 0.045, -0.02], fore: [0, -0.02, 0], cock: { at: [0, 0.05, 0.02], d: 0.03 }, snd: { f: 500, len: 0.3, low: 110, gain: 0.7 } },
  mule: { name: 'Mule Kick', type: 'Limited ammo', mode: 'single', dmg: 400, rpm: 40, mag: 1, reserve: 5, spread: 0.003, kick: 4, heat: 0, range: 500, projectile: 'rocket', nocock: true,
    muzzle: [0, 0.075, -0.52], magAt: [0, 0.075, -0.5], fore: [0, -0.01, -0.2], cock: { at: [0, 0.05, 0.02], d: 0.03 }, snd: { f: 420, len: 0.7, low: 60, gain: 1.1 } },
};
export const GUN_IDS = Object.keys(GUNS);
for (const id of GUN_IDS) { const g = GUNS[id]; g.id = id; g.pellets = g.pellets || 1; }

// ---- Materials ----
let base;
export function gunMaterial() {
  return base || (base = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.metal.map, normalMap: TEX.metal.normal, normalScale: new THREE.Vector2(0.35, 0.35), metalness: 0.55, roughness: 0.42, envMapIntensity: 1.3 }));
}
/** Sculpted surface of one gun. paint: a pattern you bought, or nothing for the real finish. */
const mats = {}, bare = (at) => sculpted(at, { metalness: 0.9, roughness: 0.8, envMapIntensity: 1.1 }, 1, 'metal');
export function gunMat(id, paint) { const at = homeOf(id), k = at + (paint && paint !== 'plain' ? paint : ''); if (mats[k]) return mats[k]; if (k === at) return (mats[k] = bare(at)); const p = PATTERNS[paint], t = pattern(paint); return (mats[k] = sculpted(at, { map: t, metalness: p.metal ? 0.95 : 0.25, roughness: p.metal ? 0.22 : 0.55, envMapIntensity: p.metal ? 1.8 : 0.9, emissive: p.glow ? 0xffffff : 0, emissiveMap: p.glow ? t : null, emissiveIntensity: p.glow ? 0.35 : 0 }, 7, 'paint')); }
const homeOf = (id) => (MODELS.guns1.geo[id + '.fix'] ? 'guns1' : 'guns2');

const geoCache = {};
const FINE = {};
/** The whole gun with every detail, in one or two pieces: for racks and holsters you stand next to. */
const fineGun = (id) => (FINE[id] ||= (() => { const G = gunGeo(id), one = (l) => merge(l.filter(Boolean).map((k) => { const c = k.clone(); c.userData = {}; return c; })); return { all: one([G.fix, G.bolt, G.barrel, G.mag]), skin: one([G.skin, G.boltSkin]) }; })());
/** Shapes per moving group: fix, skin (takes paint), bolt, slide, barrel, mag. all and allSkin are the whole gun, made cheap for racks and soldiers. */
export function gunGeo(id) {
  if (geoCache[id]) return geoCache[id]; const G = MODELS[homeOf(id)].geo, g = (n) => G[`${id}.${n}`] || null, out = { fix: g('fix'), skin: g('skin'), bolt: g('bolt'), boltSkin: g('slide'), barrel: g('barrel'), mag: g('mag') }, low = (l) => merge(l.map((n) => g(n + '2')).filter(Boolean).map((k) => { const c = k.clone(); c.userData = {}; return c; }));
  out.all = low(['fix', 'bolt', 'barrel', 'mag']); out.allSkin = low(['skin', 'slide']); out.barrelAxis = out.barrel.userData.axis || null; out.all.computeBoundingBox(); if (out.allSkin) { out.allSkin.computeBoundingBox(); out.all.boundingBox.union(out.allSkin.boundingBox); } out.box = out.all.boundingBox; return (geoCache[id] = out);
}

/** Non-moving version for racks and holsters: the full model when you are near, a cheap one from further away. */
export function displayGun(id, skin) {
  const g = gunGeo(id), o = new THREE.LOD(), F = fineGun(id);
  for (const [all, top, d] of [[F.all, F.skin, 0], [g.all, g.allSkin, 5]]) { const k = new THREE.Group(); k.add(new THREE.Mesh(all, gunMat(id))); if (top) { const s = new THREE.Mesh(top, gunMat(id, skin)); s.userData.skin = id; k.add(s); } o.addLevel(k, d, 0.1); }
  o.traverse((m) => { m.castShadow = false; m.receiveShadow = true; }); return o;
}

const HOT = new THREE.Color(1, 0.22, 0.03);
/** A gun in someone's hands: parts move, the barrel glows with heat, and ammo is tracked. */
export class Gun {
  constructor(id, skin) {
    this.id = id; this.def = GUNS[id]; const g = gunGeo(id), m = gunMat(id); this.geo = g;
    this.root = new THREE.Group(); this.kick = new THREE.Group(); this.root.add(this.kick);
    const mk = (geo, mat, parent = this.kick) => { if (!geo) return null; const x = new THREE.Mesh(geo, mat); x.castShadow = true; x.receiveShadow = true; parent.add(x); return x; };
    const pod = podParts(id); mk(pod ? pod.fix : g.fix, m); addPod(this, m); addSight(this); this.skinMesh = mk(g.skin, gunMat(id, skin)); this.bolt = new THREE.Group(); this.kick.add(this.bolt); mk(g.bolt, m, this.bolt); this.boltSkin = mk(g.boltSkin, gunMat(id, skin), this.bolt);
    this.barrelMat = bare(homeOf(id)); /* its own copy, so only this barrel glows */ this.barrelMat.emissive = HOT.clone(); this.barrelMat.emissiveIntensity = 0;
    this.barrel = new THREE.Group(); this.kick.add(this.barrel); const bm = mk(g.barrel, this.barrelMat, this.barrel);
    if (g.barrelAxis) { this.barrel.position.set(g.barrelAxis[0], g.barrelAxis[1], 0); bm.position.set(-g.barrelAxis[0], -g.barrelAxis[1], 0); }
    this.magMesh = mk(g.mag, m);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.fromArray(this.def.muzzle); this.kick.add(this.muzzle);
    this.ammo = this.def.mag; this.reserve = this.def.reserve ?? Infinity; this.hasMag = true; this.chambered = true; this.spent = false;
    this.heat = 0; this.jammed = false; this.cool = 0; this.back = 0; this.rise = 0; this.boltPos = 0; this.spinV = 0; this.held = false; this.trigger = false;
  }
  setSkin(s) { if (this.skinMesh) this.skinMesh.material = gunMat(this.id, s); if (this.boltSkin) this.boltSkin.material = gunMat(this.id, s); }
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
