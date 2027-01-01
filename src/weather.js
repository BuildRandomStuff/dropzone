import * as THREE from 'three';
import { TEX } from './textures.js';
import { V, clamp, clamp01, damp, pick, rand, smooth } from './util.js';

// Weather that joins the fight. Every event has its own switch. The host decides when and where; friends are told.
// explode() with team 2 hurts both sides.
export const EVENTS = [
  { id: 'hurricane', name: 'HURRICANE', sub: 'Gusts push you. Hold on or hide' },
  { id: 'tornado', name: 'TORNADO', sub: 'Lifts you up. Pull your chute' },
  { id: 'zap', name: 'LIGHTNING STRIKES', sub: 'Run when the ground sparks' },
  { id: 'hail', name: 'HAILSTORM', sub: 'Hurts you out in the open' },
  { id: 'meteor', name: 'METEOR SHOWER', sub: 'Burning rocks hit both sides' },
  { id: 'dust', name: 'DUST STORM', sub: 'Nobody can see far. Snow on cold days' },
  { id: 'quake', name: 'EARTHQUAKE', sub: 'The ground throws you about' },
  { id: 'aurora', name: 'NORTHERN LIGHTS', sub: 'Just beautiful. Best at night' },
];
const IDS = EVENTS.map((e) => e.id), UP = V(0, 1, 0), a = V(), b = V(), r1 = (v) => Math.round(v * 10) / 10;
export const cleanEv = (l) => (Array.isArray(l) ? IDS.filter((i) => l.includes(i)) : []);

/** The funnel: three shells of torn cloud, plus dirt and wreckage circling the foot. All of it turns on the graphics chip. */
class Funnel {
  constructor(scene) {
    this.u = { tC: { value: TEX.clouds }, uT: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uD: { value: 0.003 } }; const mat = (v, f) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: v, fragmentShader: 'uniform sampler2D tC; uniform float uT,uK,uD; uniform vec3 uCol,uFog;' + f + '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const bend = 'vec2 bend(float h,float t){ return (vec2(sin(h*3.1+t*0.7),cos(h*2.3+t*0.53))-vec2(sin(t*0.7),cos(t*0.53)))*h*15.0; }'; this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    const c = new THREE.CylinderGeometry(1, 1, 1, 40, 30, true).translate(0, 0.5, 0), g = new THREE.InstancedBufferGeometry(); g.index = c.index; g.setAttribute('position', c.attributes.position); g.setAttribute('uv', c.attributes.uv); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array([0.5, 0.75, 1]), 1)); g.instanceCount = 3;
    this.tube = new THREE.Mesh(g, mat(`attribute float aS; uniform float uT; varying vec2 vU; varying float vS,vE,vD; ${bend} void main(){ float h=position.y, r=(3.0+46.0*pow(h,1.9))*aS*(1.0+0.09*sin(h*23.0-uT*5.0+aS*9.0)); vec2 o=bend(h,uT); vec3 p=vec3(position.x*r+o.x,h*185.0,position.z*r+o.y); vec4 w=modelMatrix*vec4(p,1.0); vec3 e=normalize(cameraPosition-w.xyz); vE=abs(dot(normalize(vec3(position.x,-0.25,position.z)),e)); vU=uv; vS=aS; vec4 m=viewMatrix*w; vD=-m.z; gl_Position=projectionMatrix*m; }`,
      `varying vec2 vU; varying float vS,vE,vD; void main(){ float sp=uT*(0.62-0.3*vU.y)/vS; vec2 q=vec2(vU.x*2.0+vU.y*1.7+sp,vU.y*1.5-uT*0.16); float n=texture2D(tC,q).r, m=texture2D(tC,q*vec2(2.0,1.7)+vec2(uT*0.11,0.3)).g; float al=smoothstep(0.2,0.75,n*0.75+m*0.5)*smoothstep(0.02,0.6,vE)*smoothstep(1.0,0.72,vU.y)*smoothstep(0.0,0.03,vU.y)*(0.5+0.5*(1.2-vS))*uK; vec3 c=uCol*(0.35+0.95*n*vE+0.25*m); c=mix(uFog,c,exp(-uD*uD*vD*vD*0.35)); gl_FragColor=vec4(c,min(al*1.25,0.96));`));
    const N = 520, p = new THREE.PlaneGeometry(1, 1), k = new THREE.InstancedBufferGeometry(), R = new Float32Array(N * 4).map(() => Math.random()); k.index = p.index; k.setAttribute('position', p.attributes.position); k.setAttribute('aR', new THREE.InstancedBufferAttribute(R, 4)); k.instanceCount = N;
    this.dirt = new THREE.Mesh(k, mat(`attribute vec4 aR; uniform float uT; varying vec2 vQ; varying float vB,vD,vR; ${bend} void main(){ vB=step(0.55,aR.w); float h=fract(aR.x+uT*(0.05+0.09*aR.y)), hh=vB>0.5?h*0.5:h*h*0.16, r=(vB>0.5?3.0:5.0)+hh*70.0+aR.z*(vB>0.5?9.0:17.0), g=aR.y*6.283+uT*(5.2-3.0*aR.z); vec2 o=bend(hh,uT); vec4 m=viewMatrix*modelMatrix*vec4(cos(g)*r+o.x,hh*185.0+0.6,sin(g)*r+o.y,1.0); float s=vB>0.5?0.16+0.55*fract(aR.w*37.0):6.0+9.0*aR.z, k=uT*(2.0+6.0*aR.z)*(vB>0.5?1.0:0.12)+aR.x*6.0; vec2 q=position.xy*(vB>0.5?vec2(1.0,0.35+aR.y):vec2(1.0)); m.xy+=mat2(cos(k),-sin(k),sin(k),cos(k))*q*s; vQ=position.xy*2.0; vD=-m.z; vR=smoothstep(0.0,0.1,h)*smoothstep(1.0,0.7,h); gl_Position=projectionMatrix*m; }`,
      `varying vec2 vQ; varying float vB,vD,vR; void main(){ float l=length(vQ), al; vec3 c; if(vB>0.5){ al=uK*vR; c=uCol*0.16; } else { float n=texture2D(tC,vQ*0.22+vR).r; al=smoothstep(1.0,0.1,l)*(0.25+0.75*n)*0.5*uK*vR*smoothstep(1.5,7.0,vD); c=uCol*(0.55+0.5*n); } c=mix(uFog,c,exp(-uD*uD*vD*vD*0.35)); gl_FragColor=vec4(c,al);`));
    for (const m of [this.tube, this.dirt]) { m.frustumCulled = false; this.root.add(m); } this.tube.renderOrder = 6; this.dirt.renderOrder = 7;
  }
  update(dt, k, p, sky) { this.root.visible = k > 0.01; if (!this.root.visible) return; const u = this.u; u.uT.value = (u.uT.value + dt) % 4000; u.uK.value = k; this.root.position.copy(p); u.uFog.value.copy(sky.scene.fog.color); u.uD.value = sky.scene.fog.density; u.uCol.value.copy(sky.scene.fog.color).multiplyScalar(0.62).lerp(a3.setRGB(0.2, 0.16, 0.12), 0.25).addScalar(0.012); }
}
const a3 = new THREE.Color(), TAN = new THREE.Color(0xb08a58), ICE = new THREE.Color(0xc4cdd6), GREY = new THREE.Color(0x76808a);

export class Weather {
  constructor(g) { this.g = g; this.funnel = new Funnel(g.scene); g.gust = V(); this.wind = V(); this.reset(); }
  has(id) { return !!this.g.wx?.ev?.includes(id); }
  toggle(id) { const g = this.g, l = cleanEv(g.wx.ev); g.setWeather({ ...g.wx, ev: l.includes(id) ? l.filter((k) => k !== id) : [...l, id] }); }
  reset() { const g = this.g; this.T = { gust: 1, tw: rand(6, 14), zap: 4, hail: rand(4, 9), meteor: rand(5, 12), dust: rand(3, 8), quake: rand(12, 25) }; this.tw = null; this.twK = 0; this.zaps = []; this.rocks = []; this.hailT = this.dustT = this.quakeT = 0; this.dustK = 0; this.gs = 0; this.ga = rand(6.28); this.gTo = 0; this.cover = 0; this.scan = 0; this.fling = null; this.shaky = 1; this.sight = 1; this.hurtT = 0; g.gust?.set(0, 0, 0); this.wind?.set(0, 0, 0); this.funnel?.update(0, 0); if (g.sky) { g.sky.blow = null; g.sky.dust = 0; } if (g.audio) for (const k of ['gale', 'twister', 'quake', 'hail']) g.audio.loop(k, 'wind', 0); }
  get boss() { return !this.g.net.guest; }
  /** Somewhere worth hitting: often near a player, never on top of a base. */
  _spot(near, lo, hi) { const g = this.g, M = g.map, zm = this.zMax; for (let i = 0; i < 12; i++) { let x = rand(-110, 110), z = rand(-zm, zm); if (Math.random() < near) { const P = pick(g._humans?.() || [g.player]) || g.player, k = rand(6.28), r = rand(lo, hi), h = P.head || g.player.head; x = h.x + Math.cos(k) * r; z = h.z + Math.sin(k) * r; } if (Math.abs(z) > zm || Math.abs(x) > 190) continue; return V(x, Math.max(M.sea ?? -99, M.height(x, z)) + 0.15, z); } return V(rand(-60, 60), 0, 0).setY(Math.max(M.sea ?? -99, M.height(0, 0))); }
  get zMax() { return Math.max(28, Math.abs(this.g.map.bases[0].spawn.z) - 45); }
  _tell(k, d = {}) { if (this.g.net.host) this.g.net.tell('wev', { k, ...d }); }
  /** From the host. */
  net(m) {
    const g = this.g, p = Array.isArray(m.p) ? V(+m.p[0] || 0, +m.p[1] || 0, +m.p[2] || 0) : null; if (m.k === 'gust') { this.ga = +m.a || 0; this.gTo = clamp(+m.s || 0, 0, 1); } else if (m.k === 'tw') { if (!p) { this.tw = null; return; } if (!this.tw) { this.tw = { p: p.clone(), to: p }; this._say('tornado'); } this.tw.to = p; } else if (m.k === 'zap' && p) this._zap(p); else if (m.k === 'met' && p) this._rock(p, +m.a || 0, clamp(+m.s || 3, 1, 8)); else if (m.k === 'met0') this._say('meteor'); else if (['hail', 'dust', 'quake'].includes(m.k)) { this[m.k + 'T'] = clamp(+m.s || 0, 0, 90); this._say(m.k); } void g;
  }
  _say(id) { const g = this.g, t = { tornado: ['TORNADO', 'Get under cover or hold on tight'], meteor: ['METEOR SHOWER', 'Watch the sky'], hail: ['HAIL', 'Get a roof over your head'], dust: g.sky.snowing ? ['BLIZZARD', 'They cannot see you either'] : ['DUST STORM', 'They cannot see you either'], quake: ['EARTHQUAKE', 'Hold on to something'] }[id]; if (['war', 'drop'].includes(g.phase)) g.say(t[0], 3, true, t[1]); }
  _begin(k, sec) { this[k + 'T'] = sec; this._tell(k, { s: r1(sec) }); this._say(k); }
  _zap(p) { this.zaps.push({ p, t: 1.5 }); }
  _rock(p, an, T) { const f = V(Math.cos(an) * 190, 260, Math.sin(an) * 190).add(p); this.rocks.push({ p, f, t: 0, T, at: f.clone() }); }
  /** Is there something solid between you and the weather? */
  _open(from, dx, dy, dz) { return this.g.map.world.clear(a.copy(from), b.set(from.x + dx, from.y + dy, from.z + dz), 0.05, this.g.player.ignore); }

  update(dt) {
    const g = this.g, P = g.player, S = g.sky, T = this.T, boss = this.boss, live = ['drop', 'war', 'end'].includes(g.phase); if (!live || !g.map) return; const on = P.mode === 'ground' && !P.dead && !g.station, hold = P.hands[0].touch || P.hands[1].touch; this.scan -= dt; const look = this.scan <= 0; if (look) this.scan = 0.25;
    // Hurricane
    const hur = this.has('hurricane'); if (hur && boss && (T.gust -= dt) <= 0) { const big = this.gTo < 0.6; T.gust = big ? rand(2.6, 4.5) : rand(4, 7); this.gTo = big ? rand(0.8, 1) : rand(0.25, 0.45); this.ga += rand(-0.5, 0.5); this._tell('gust', { a: r1(this.ga), s: r1(this.gTo) }); } if (!hur) this.gTo = 0;
    this.gs += (this.gTo - this.gs) * damp(1.3, dt); if (this.gs < 0.004) this.gs = 0; a.set(Math.cos(this.ga), 0, Math.sin(this.ga)).multiplyScalar(this.gs * 13); this.wind.lerp(a, damp(1.5, dt)); if (!hur && this.gs === 0) this.wind.multiplyScalar(Math.exp(-2 * dt)); g.gust.copy(this.wind).multiplyScalar(0.55);
    if (hur || this.wind.lengthSq() > 0.1) {
      S.blow = this.wind; if (hur) { S.rainAmt = Math.max(g.wx.fall, S.snowing ? 1 : 0.55 + this.gs * 0.45); S.cover = Math.max(S.cover0, 0.93); } const l = this.wind.length(); if (look) this.cover = this._open(P.head, -this.wind.x / (l + 0.1) * 7, 0.4, -this.wind.z / (l + 0.1) * 7) ? 1 : 0.12; this.cov = (this.cov || 0) + (this.cover - (this.cov || 0)) * damp(4, dt);
      if (on && !hold) P.vel.addScaledVector(this.wind, dt * 0.95 * this.cov); if (on && this.cov > 0.5 && this.gs > 0.7 && Math.random() < dt * 5) { g.input.buzz(0, 0.25, 60); g.input.buzz(1, 0.25, 60); }
      for (let i = dt * (10 + 60 * this.gs) * g.fx.density; i > 0; i--) if (i >= 1 || Math.random() < i) { const w = this.wind; g.fx.chips.spawn(PX({ x: P.head.x - w.x * 1.3 + rand(-13, 13), y: P.head.y + rand(-0.8, 5), z: P.head.z - w.z * 1.3 + rand(-13, 13), vx: w.x * 1.5, vy: rand(-1, 1.6), vz: w.z * 1.5, life: 2.4, s0: rand(0.025, 0.08), s1: 0.04, col: pick(LEAF), g: 0.4, tile: 8, spin: rand(-4, 4) })); }
      g.fx.wind.set(0.3 + g.wx.wind * 1.5 + this.wind.x * 0.5, 0, 0.1 + g.wx.wind * 0.6 + this.wind.z * 0.5);
    } else if (S.blow) { S.blow = null; S.cover = S.cover0; S.rainAmt = g.wx.fall; g.fx.wind.set(0.3 + g.wx.wind * 1.5, 0, 0.1 + g.wx.wind * 0.6); }
    g.audio.loop('gale', 'wind', this.gs * (this.cov > 0.5 ? 0.85 : 0.45), { rate: 0.75 + this.gs * 0.5 });
    this._tornado(dt, on, hold, look); this._strikes(dt); this._meteors(dt);
    // Hail
    if (this.has('hail') && boss && this.hailT <= 0 && (T.hail -= dt) <= 0) { T.hail = rand(28, 45); this._begin('hail', rand(20, 30)); } if (!this.has('hail')) this.hailT = Math.min(this.hailT, 0.5);
    if (this.hailT > 0) { this.hailT -= dt; const k = clamp01(this.hailT); for (let i = dt * 420 * k * g.fx.density; i > 0; i--) if (i >= 1 || Math.random() < i) { const x = P.head.x + rand(-13, 13), z = P.head.z + rand(-13, 13), f = Math.max(g.map.sea ?? -99, g.map.height(x, z)) + 0.02; if (Math.random() < 0.5) { g.fx.chips.spawn(PX({ x, y: f, z, vx: rand(-1, 1), vy: rand(1.5, 3.2), vz: rand(-1, 1), g: 9.8, life: rand(0.7, 1.6), s0: 0.035, s1: 0.03, col: [1.1, 1.2, 1.3], tile: 8, floor: f })); } else g.fx.chips.spawn(PX({ x, y: P.head.y + rand(6, 11), z, vx: this.wind.x * 0.4, vy: -24, vz: this.wind.z * 0.4, life: 0.5, s0: rand(0.03, 0.055), s1: 0.03, col: [1.1, 1.2, 1.3], tile: 8 })); } this.hurtT -= dt; if (on && this.hurtT <= 0 && P.hp > 22) { this.hurtT = rand(0.9, 2); if (this._open(P.head, 0, 28, 0)) { P.damage(3, { by: 'storm' }); g.audio.play('dirt', { gain: 0.5, rate: 2.2, ui: true }); } } } g.audio.loop('hail', 'rain', this.hailT > 0 ? 0.5 : 0, { rate: 0.6 });
    // Dust storm, or a blizzard when it is snowing
    if (this.has('dust') && boss && this.dustT <= 0 && (T.dust -= dt) <= 0) { T.dust = rand(22, 38); this._begin('dust', rand(28, 42)); } if (!this.has('dust')) this.dustT = 0; if (this.dustT > 0) this.dustT -= dt; this.dustK += ((this.dustT > 0 ? 1 : 0) - this.dustK) * damp(0.55, dt); if (this.dustK < 0.003) this.dustK = 0; const wet = (hur ? 0.14 : 0) + this.gs * 0.12; S.dust = Math.max(this.dustK, wet); S.dustCol = S.snowing ? ICE : this.dustK > wet ? TAN : GREY; this.sight = 1 - 0.7 * this.dustK;
    if (this.dustK > 0.05) for (let i = dt * 90 * this.dustK * g.fx.density; i > 0; i--) if (i >= 1 || Math.random() < i) g.fx.chips.spawn(PX({ x: P.head.x - 12 + rand(-10, 10), y: P.head.y + rand(-1, 4), z: P.head.z + rand(-13, 13), vx: rand(9, 15), vy: rand(-0.6, 0.6), vz: rand(1, 4), life: 1.8, s0: rand(0.012, 0.03), s1: 0.02, col: S.snowing ? [1, 1.05, 1.1] : [0.62, 0.48, 0.3], tile: 8 }));
    // Earthquake
    if (this.has('quake') && boss && this.quakeT <= 0 && (T.quake -= dt) <= 0) { T.quake = rand(40, 70); this._begin('quake', rand(7, 11)); } if (!this.has('quake')) this.quakeT = 0; const q = this.quakeT > 0 ? smooth(0, 1.5, this.quakeT) : 0; this.shaky = 1 + q * 2;
    if (this.quakeT > 0) { this.quakeT -= dt; if (Math.random() < dt * 7) { g.shake(0.5 * q); if (on && P.grounded && !hold) { P.vel.x += rand(-2.4, 2.4) * q; P.vel.z += rand(-2.4, 2.4) * q; P.vel.y += rand(0.4, 1.9) * q; } } for (let i = 0; i < 2; i++) if (Math.random() < dt * 14) { const x = P.head.x + rand(-22, 22), z = P.head.z + rand(-22, 22); if (!g.map.wet?.(x, z)) g.fx.soft1({ x, y: g.map.height(x, z) + 0.1, z, vy: rand(0.5, 1.6), life: rand(1.5, 3), s0: 0.5, s1: 3.2, a: 0.35, col: [0.3, 0.26, 0.2], wind: 1, tile: Math.random() * 4 | 0, low: true }); } } g.audio.loop('quake', 'battle', q * 1.3, { rate: 0.4 });
    const au = this.has('aurora') ? (S.u.uStar.value > 0 ? 1 : 0.3) : 0; S.u.uAur.value += (au - S.u.uAur.value) * damp(0.8, dt); if (!au && S.u.uAur.value < 0.004) S.u.uAur.value = 0;
  }

  _tornado(dt, on, hold, look) {
    const g = this.g, P = g.player, T = this.T, M = g.map, has = this.has('tornado'); if (!has) this.tw = null;
    if (this.boss && has) {
      if (!this.tw) { if ((T.tw -= dt) <= 0) { const s = Math.random() < 0.5 ? -1 : 1, zm = this.zMax; this.tw = { p: V(s * 150, 0, rand(-zm, zm) * 0.6), to: V(), life: rand(55, 80), turn: 0, send: 0 }; this.tw.to.copy(this.tw.p); this._say('tornado'); } }
      else { const w = this.tw; w.life -= dt; if ((w.turn -= dt) <= 0) { w.turn = rand(6, 11); w.goal = w.life < 14 ? V(Math.sign(w.p.x || 1) * 190, 0, w.p.z) : this._spot(0.45, 0, 26); } a.subVectors(w.goal, w.p).setY(0); const l = a.length(); if (l > 1) w.p.addScaledVector(a, Math.min(1, 7.5 * dt / l)); w.to.copy(w.p); if ((w.send -= dt) <= 0) { w.send = 0.8; this._tell('tw', { p: [r1(w.p.x), 0, r1(w.p.z)] }); } if (w.life <= 0) { this.tw = null; T.tw = rand(25, 45); this._tell('tw'); } }
    }
    const w = this.tw; this.twK += ((w ? 1 : 0) - this.twK) * damp(w ? 0.7 : 1.4, dt); if (w) { if (!this.boss) w.p.lerp(w.to, damp(1.6, dt)); w.p.y = Math.max(M.sea ?? -99, M.height(w.p.x, w.p.z)) - 0.4; this.last = (this.last || V()).copy(w.p); } if (this.last) this.funnel.update(dt, this.twK, this.last, g.sky);
    if (this.fling) { this._spin(dt); return; } const d = w ? Math.hypot(P.head.x - w.p.x, P.head.z - w.p.z) : 999; g.audio.loop('twister', 'wind', w ? 1.1 * this.twK * clamp01(1.25 - d / 130) : 0, { rate: 0.45 }); if (!w || this.twK < 0.5) return;
    if (this.boss && (w.hit = (w.hit || 0) - dt) <= 0) { w.hit = 0.4; for (const s of g.army.list) if (!s.dead && Math.hypot(s.pos.x - w.p.x, s.pos.z - w.p.z) < 9 && !s.ride && this.g.map.world.clear(a.set(s.pos.x, s.pos.y + 1, s.pos.z), b.set(s.pos.x, s.pos.y + 14, s.pos.z))) g.army.hurt(s, 999, { by: 'storm', weapon: 'storm', dir: V(rand(-1, 1), 1.6, rand(-1, 1)), force: 11, blast: true }); for (const s of g.stations) if (s.hurt && !s.dead && !s.gone && s.pos && Math.hypot(s.pos.x - w.p.x, s.pos.z - w.p.z) < 13 && s.pos.y < w.p.y + 150) g.hitSt(s, 30, 'blast', 'storm'); }
    if (d > 62 || P.dead || g.station) return; if (d < 55 && Math.random() < dt * 6) g.shake(0.35 * (1 - d / 62)); const k = Math.pow(1 - d / 62, 1.3); a.set(w.p.x - P.head.x, 0, w.p.z - P.head.z).normalize(); b.set(-a.z, 0, a.x);
    if (P.mode === 'chute') { g.gust.addScaledVector(a, 9 * k).addScaledVector(b, 12 * k); return; } if (!on) return; if (look) this.twOpen = this._open(P.head, a.x * Math.min(d, 9), 2.5, a.z * Math.min(d, 9)) && this._open(P.head, 0, 14, 0); if (!this.twOpen) return; if (!hold) P.vel.addScaledVector(a, dt * 15 * k).addScaledVector(b, dt * 8 * k);
    if (d < 9 && g.phase === 'war') { P.mode = 'fall'; g.cut = 1; g.cutT = 0; P.rig.position.y += 1.2; P._sync(); this.fling = { t: 0, an: Math.atan2(P.head.z - w.p.z, P.head.x - w.p.x), y: P.head.y, top: w.p.y + rand(48, 66) }; g.input.buzz(0, 1, 500); g.input.buzz(1, 1, 500); g.say('IT HAS YOU', 2.2, true); }
  }
  /** Round and up, then out of the side. Your reserve parachute works up there. */
  _spin(dt) {
    const g = this.g, P = g.player, f = this.fling, c = this.last; f.t += dt; if (P.dead || P.mode !== 'fall' || g.phase !== 'war') { this.fling = null; return; } f.an += dt * 2.3; f.y += dt * 13; const r = 7 + f.t * 1.2; a.set(c.x + Math.cos(f.an) * r, f.y, c.z + Math.sin(f.an) * r).sub(P.head).multiplyScalar(4); P.vel.lerp(a, damp(6, dt)); if (P.vel.length() > 30) P.vel.setLength(30); g.cutT = 0; if (Math.random() < dt * 5) g.shake(0.4);
    if (f.y > f.top || f.t > 7) { P.vel.set(-Math.sin(f.an) * 13, 5, Math.cos(f.an) * 13); this.fling = null; g.cutT = 0.4; g.say('PULL YOUR CHUTE', 3, true, g.input.xr ? 'Grab your chest strap or press A' : 'Press Space'); }
  }
  _strikes(dt) {
    const g = this.g, T = this.T; if (this.has('zap') && this.boss && (T.zap -= dt) <= 0) { T.zap = rand(3.5, 8); const p = this._spot(0.4, 9, 34); this._zap(p); this._tell('zap', { p: [r1(p.x), r1(p.y), r1(p.z)] }); }
    this.zaps = this.zaps.filter((z) => { z.t -= dt; const near = z.p.distanceTo(g.player.head) < 120; if (near) for (let i = dt * 90; i > 0; i--) if (i >= 1 || Math.random() < i) { const k = rand(6.28), r = rand(0, 3.2); g.fx.glow1({ x: z.p.x + Math.cos(k) * r, y: z.p.y, z: z.p.z + Math.sin(k) * r, vx: 0, vy: rand(2, 7), vz: 0, life: rand(0.15, 0.5), s0: 0.09, s1: 0.03, col: [2.4, 3.4, 7], tile: 6 }); } if (near && Math.random() < dt * 20) g.fx.light(z.p.x, z.p.y + 1, z.p.z, 0x88aaff, rand(10, 40), 0.07, 18); if (z.t > 0) return true; g.sky.strike(g.player.head, z.p); if (this.boss) g.explode({ pos: z.p.clone(), inner: 1.8, outer: 7.5, dmg: 75, team: 2, size: 0.9, crater: 0.9, by: 'storm', weapon: 'storm' }); return false; });
  }
  _meteors(dt) {
    const g = this.g, T = this.T; if (this.has('meteor') && this.boss) { if ((T.meteor -= dt) <= 0 && !this.left) { this.left = Math.round(rand(6, 11)); this.an = rand(6.28); this.gap = 1.5; this._say('meteor'); this._tell('met0'); } if (this.left && (this.gap -= dt) <= 0) { this.gap = rand(0.5, 1.9); const p = this._spot(0.35, 16, 60), s = rand(2.6, 3.8), an = this.an + rand(-0.2, 0.2); this._rock(p, an, s); this._tell('met', { p: [r1(p.x), r1(p.y), r1(p.z)], a: r1(an), s: r1(s) }); if (!--this.left) T.meteor = rand(20, 38); } } else this.left = 0;
    this.rocks = this.rocks.filter((m) => { m.t += dt; const k = m.t / m.T, n = Math.max(1, Math.round(dt * 200 * g.fx.density)); a.copy(m.at); m.at.lerpVectors(m.f, m.p, Math.min(1, k)); for (let i = 0; i < n; i++) { b.lerpVectors(a, m.at, i / n); g.fx.glow1({ x: b.x + rand(-0.6, 0.6), y: b.y + rand(-0.6, 0.6), z: b.z + rand(-0.6, 0.6), vx: rand(-2, 2), vy: rand(-2, 2), vz: rand(-2, 2), life: rand(0.35, 1), s0: rand(1.6, 3), s1: 0.3, col: [7, 3, 0.8], col1: [1.5, 0.2, 0.02], tile: 6 }); } g.fx.glow1({ x: m.at.x, y: m.at.y, z: m.at.z, life: 0.06, s0: 7, col: [6, 4, 2.2], tile: 6 }); if (Math.random() < dt * 40) g.fx.smoke(m.at, { s0: 1.6, s1: 7, life: rand(2, 3.6), a: 0.5, col: [0.14, 0.11, 0.1], vy: 0.5 }); if (k > 0.6) g.fx.light(m.at.x, m.at.y, m.at.z, 0xff8a3a, 160, 0.06, 60); if (!m.snd && k > 0.35) { m.snd = 1; g.audio.play('whistle', { pos: m.p, gain: 0.8, ref: 30, rate: 0.55 }); } if (k < 1) return true; if (this.boss) g.explode({ pos: m.p.clone(), inner: 2.6, outer: 11, dmg: 90, team: 2, size: 2, crater: 2.4, by: 'storm', weapon: 'storm' }); return false; });
  }
}
const LEAF = [[0.2, 0.17, 0.08], [0.13, 0.16, 0.06], [0.22, 0.15, 0.09], [0.1, 0.09, 0.07]], PX = (o) => ({ x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life, s0: o.s0, s1: o.s1, r: o.col[0], gg: o.col[1], b: o.col[2], r1: o.col[0], g1: o.col[1], b1: o.col[2], a: 1, drag: 0, g: o.g || 0, wind: 0, tile: o.tile, rot: Math.random(), spin: o.spin || 0, in: 0.02, floor: o.floor }); void UP;
