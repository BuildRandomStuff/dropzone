import * as THREE from 'three';
import { TEX } from './textures.js';
import { GpuPool, Tracers } from './gpu.js';
import { clamp01, rand, lerp } from './util.js';

// Smoke is sorted by the game so it stacks properly. Everything that glows, and every flying chip, lives on the graphics chip (gpu.js).
const VERT = `
attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iVel; varying vec2 vUv; varying vec4 vCol; varying float vFog;
uniform float uStretch;
void main(){
  float tile=floor(iVel.w); float rot=iPos.w==0.0?0.0:fract(iVel.w)*6.2831853*2.0;
  vec4 mv=modelViewMatrix*vec4(iPos.xyz,1.0); vec2 p=position.xy;
  if(tile==7.0){ vec3 v=(modelViewMatrix*vec4(iVel.xyz,0.0)).xyz; float l=length(v.xy); vec2 d=l>0.001?v.xy/l:vec2(1.,0.); mv.xy+=(d*p.x*(1.0+l*0.35)+vec2(-d.y,d.x)*p.y*0.5)*iPos.w; }
  else { float c=cos(rot),s=sin(rot); mv.xy+=vec2(c*p.x-s*p.y,s*p.x+c*p.y)*iPos.w; }
  vUv=(vec2(mod(tile,4.0),floor(tile/4.0))+vec2(p.x+0.5,0.5-p.y)*0.96+0.02)*0.25; vCol=iCol; vFog=-mv.z; gl_Position=projectionMatrix*mv;
}`;
const FRAG = `
uniform sampler2D tMap; uniform vec3 uFog; uniform float uDensity; uniform float uAdd; varying vec2 vUv; varying vec4 vCol; varying float vFog;
void main(){ vec4 t=texture2D(tMap,vUv); float a=t.a*vCol.a; if(a<0.004) discard; float nearFade=clamp(vFog*2.5-0.35,0.0,1.0); a*=nearFade;
  float f=1.0-exp(-uDensity*uDensity*vFog*vFog); vec3 c=t.rgb*vCol.rgb; if(uAdd>0.5){ gl_FragColor=vec4(c*a*(1.0-f),1.0);} else gl_FragColor=vec4(mix(c,uFog,f),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(max, additive) {
    this.max = max; this.n = 0; this.p = []; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.a = new Float32Array(max * 4); this.c = new Float32Array(max * 4); this.v = new Float32Array(max * 4);
    for (const [k, arr] of [['iPos', this.a], ['iCol', this.c], ['iVel', this.v]]) { const b = new THREE.InstancedBufferAttribute(arr, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: additive ? THREE.CustomBlending : THREE.NormalBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { tMap: { value: TEX.particles }, uFog: { value: new THREE.Color() }, uDensity: { value: 0.004 }, uAdd: { value: additive ? 1 : 0 }, uStretch: { value: 1 } } });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 11 : 10; this.sort = !additive;
  }
  spawn(o) { if (this.p.length >= this.max) { if (o.low) return; this.p.shift(); } this.p.push(o); }
  update(dt, cam, wind) {
    const P = this.p; let w = 0;
    for (let i = 0; i < P.length; i++) {
      const o = P[i]; o.t += dt; if (o.t >= o.life) continue; const drag = Math.exp(-o.drag * dt); o.vx = o.vx * drag + wind.x * o.wind * dt; o.vy = o.vy * drag - o.g * dt; o.vz = o.vz * drag + wind.z * o.wind * dt;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (o.floor !== undefined && o.y < o.floor) { o.y = o.floor; o.vx *= 0.6; o.vz *= 0.6; o.vy *= -0.25; } o.rot += o.spin * dt; P[w++] = o;
    }
    P.length = w; if (this.sort && w > 1) { for (const o of P) o.d = (o.x - cam.x) ** 2 + (o.y - cam.y) ** 2 + (o.z - cam.z) ** 2; P.sort((a, b) => b.d - a.d); }
    const { a, c, v } = this;
    for (let i = 0, j = 0; i < w; i++, j += 4) {
      const o = P[i], k = o.t / o.life; a[j] = o.x; a[j + 1] = o.y; a[j + 2] = o.z; a[j + 3] = lerp(o.s0, o.s1, 1 - (1 - k) * (1 - k));
      const al = k < o.in ? k / o.in : 1 - (k - o.in) / (1 - o.in); c[j] = lerp(o.r, o.r1, k); c[j + 1] = lerp(o.gg, o.g1, k); c[j + 2] = lerp(o.b, o.b1, k); c[j + 3] = o.a * al;
      v[j] = o.vx; v[j + 1] = o.vy; v[j + 2] = o.vz; v[j + 3] = o.tile + (((o.rot % 1) + 1) % 1) * 0.499;
    }
    const g = this.mesh.geometry; g.instanceCount = w; this.mesh.visible = w > 0; for (const k of ['iPos', 'iCol', 'iVel']) { const b = g.attributes[k]; b.clearUpdateRanges(); b.addUpdateRange(0, w * 4); b.needsUpdate = true; }
  }
}
const P = (o) => { const c = o.col || [1, 1, 1], e = o.col1 || c; return { x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, t: 0, life: o.life || 1, s0: o.s0 || 0.1, s1: o.s1 ?? o.s0 ?? 0.1, r: c[0], gg: c[1], b: c[2], r1: e[0], g1: e[1], b1: e[2], a: o.a ?? 1, drag: o.drag || 0, g: o.g || 0, wind: o.wind || 0, tile: o.tile || 0, rot: Math.random(), spin: o.spin || 0, in: o.in ?? 0.08, floor: o.floor, low: o.low, d: 0 }; };

export class FX {
  constructor(quality) {
    this.group = new THREE.Group(); this.soft = new Pool(quality.particles, false); this.glow = new GpuPool(4096, true); this.chips = new GpuPool(1536, false); this.haze = new GpuPool(900, false); this.haze.mesh.renderOrder = 9; this.P = P; this.group.add(this.soft.mesh, this.glow.mesh, this.chips.mesh, this.haze.mesh); this.wind = new THREE.Vector3(0.8, 0, 0.3); this.density = 1;
    this.trails = new Tracers(1100); this.group.add(this.trails.mesh);
    // Two roaming lights shared by every flash and explosion
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffa050, 0, 45, 1.6); l.userData = { t: 0, life: 1, i: 0 }; this.group.add(l); return l; });
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._z = new THREE.Vector3(0, 0, 1); this._c = new THREE.Color();
    // Casings and bullet holes
    this.cas = []; this.casMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.004, 0.005, 0.026, 6), new THREE.MeshStandardMaterial({ color: 0xc79a45, metalness: 0.9, roughness: 0.35 }), 50); this.casMesh.count = 0; this.casMesh.frustumCulled = false; this.group.add(this.casMesh);
    this.holeN = 0; const hg = new THREE.PlaneGeometry(0.09, 0.09), uv = hg.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, 0.5 + uv.getX(i) * 0.25, 0.75 + uv.getY(i) * 0.25);
    this.holes = new THREE.InstancedMesh(hg, new THREE.MeshBasicMaterial({ map: TEX.particles, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 80); this.holes.count = 0; this.holes.frustumCulled = false; this.group.add(this.holes);
  }
  setFog(color, density) { for (const p of [this.soft, this.glow, this.chips]) { p.mat.uniforms.uFog.value.copy(color); p.mat.uniforms.uDensity.value = density; } this.trails.mat.uniforms.uDensity.value = density; }
  light(x, y, z, color, intensity, life, dist = 45) { const l = this.lights[0].intensity <= this.lights[1].intensity ? this.lights[0] : this.lights[1]; l.position.set(x, y, z); l.color.set(color); l.distance = dist; l.userData.t = 0; l.userData.life = life; l.userData.i = intensity; l.intensity = intensity; }

  muzzle(p, d, size = 1, smoke = 1) {
    this.glow.spawn(P({ x: p.x + d.x * 0.06 * size, y: p.y + d.y * 0.06 * size, z: p.z + d.z * 0.06 * size, life: 0.045, s0: 0.34 * size, s1: 0.2 * size, col: [5, 3, 1.2], tile: 4 + (Math.random() * 2 | 0), in: 0.01 }));
    this.glow.spawn(P({ x: p.x + d.x * 0.18 * size, y: p.y + d.y * 0.18 * size, z: p.z + d.z * 0.18 * size, life: 0.05, s0: 0.2 * size, s1: 0.34 * size, col: [3, 1.4, 0.4], tile: 11, in: 0.01 }));
    if (Math.random() < smoke * this.density) this.soft.spawn(P({ x: p.x + d.x * 0.12, y: p.y + d.y * 0.12, z: p.z + d.z * 0.12, vx: d.x * 2.2 + rand(-0.2, 0.2), vy: d.y * 2.2 + rand(0.1, 0.4), vz: d.z * 2.2 + rand(-0.2, 0.2), life: rand(0.7, 1.5), s0: 0.06 * size, s1: 0.55 * size, col: [0.62, 0.6, 0.58], a: 0.26, drag: 3.5, wind: 1, tile: Math.random() * 4 | 0, spin: rand(-0.3, 0.3), low: true }));
    if (size > 0.8 && Math.random() < 0.6) this.sparks(p, d, 2, 7);
  }
  sparks(p, d, n, sp = 5, col = [4, 2, 0.6]) { for (let i = 0; i < n; i++) this.glow.spawn(P({ x: p.x, y: p.y, z: p.z, vx: d.x * sp * rand(0.3, 1) + rand(-2, 2), vy: d.y * sp * rand(0.3, 1) + rand(-1, 2.4), vz: d.z * sp * rand(0.3, 1) + rand(-2, 2), life: rand(0.12, 0.4), s0: 0.05, s1: 0.02, col, g: 9, drag: 1, tile: 7 })); }
  heatSmoke(p, h) { this.soft.spawn(P({ x: p.x, y: p.y, z: p.z, vx: rand(-0.05, 0.05), vy: rand(0.25, 0.6), vz: rand(-0.05, 0.05), life: rand(0.8, 1.6), s0: 0.03, s1: 0.28, col: [0.75, 0.75, 0.76], a: 0.2 * h, wind: 0.35, tile: Math.random() * 4 | 0, low: true })); }
  impact(p, n, kind) {
    if (kind === 'water') { for (let i = 0; i < 3; i++) this.soft.spawn(P({ x: p.x, y: p.y, z: p.z, vx: rand(-0.4, 0.4), vy: rand(2, 4.5), vz: rand(-0.4, 0.4), life: rand(0.4, 0.8), s0: 0.12, s1: 0.7, col: [0.72, 0.78, 0.81], a: 0.6, g: 8, tile: Math.random() * 4 | 0, low: true })); return; }
    const dirt = kind === 'dirt' || kind === 'bag', c = dirt ? [0.27, 0.21, 0.15] : kind === 'wood' ? [0.4, 0.31, 0.2] : [0.5, 0.49, 0.47];
    for (let i = 0; i < 2; i++) this.soft.spawn(P({ x: p.x, y: p.y, z: p.z, vx: n.x * rand(0.6, 2.2) + rand(-0.4, 0.4), vy: n.y * rand(0.6, 2.2) + rand(0, 0.7), vz: n.z * rand(0.6, 2.2) + rand(-0.4, 0.4), life: rand(0.35, 0.9), s0: 0.06, s1: 0.5, col: c, a: 0.55, drag: 3, g: 0.6, tile: Math.random() * 4 | 0, low: true }));
    for (let i = 0; i < 9 * this.density; i++) this.chips.spawn(P({ x: p.x, y: p.y, z: p.z, vx: n.x * 3 + rand(-1.5, 1.5), vy: n.y * 3 + rand(0.5, 2), vz: n.z * 3 + rand(-1.5, 1.5), life: rand(0.4, 0.8), s0: rand(0.015, 0.04), s1: 0.015, col: c.map((v) => v * 0.7), g: 9.8, tile: 8, spin: rand(-3, 3), in: 0 }));
    if (kind === 'metal' || kind === 'concrete') this.sparks(p, n, (kind === 'metal' ? 22 : 7) * this.density, kind === 'metal' ? 6 : 4);
    if (!dirt) { this._q.setFromUnitVectors(this._z, n); this._m.compose(this._v.copy(p).addScaledVector(n, 0.004), this._q, this._s.setScalar(rand(0.6, 1.1))); this.holes.setMatrixAt(this.holeN % 80, this._m); this.holeN++; this.holes.count = Math.min(80, this.holeN); this.holes.instanceMatrix.needsUpdate = true; }
  }
  blood(p, d) { for (let i = 0; i < 4; i++) this.soft.spawn(P({ x: p.x, y: p.y, z: p.z, vx: d.x * rand(0.5, 2) + rand(-0.5, 0.5), vy: d.y + rand(-0.1, 0.9), vz: d.z * rand(0.5, 2) + rand(-0.5, 0.5), life: rand(0.25, 0.55), s0: 0.05, s1: 0.32, col: [0.42, 0.02, 0.02], a: 0.6, drag: 4, g: 2, tile: Math.random() * 4 | 0 })); }

  /** A shell in the sea: a tall white column that hangs, then falls back. */
  splash(p, size = 1) {
    const q = this.density, s = size; for (let i = 0; i < 9 * q; i++) { const a = rand(6.28), r = rand(0, 1.6) * s, k = Math.random(); this.soft.spawn(P({ x: p.x + Math.cos(a) * r, y: 0.3, z: p.z + Math.sin(a) * r, vx: Math.cos(a) * rand(0.3, 1.6) * s, vy: (6 + 17 * k) * Math.sqrt(s), vz: Math.sin(a) * rand(0.3, 1.6) * s, life: rand(1.5, 2.9), s0: 1.1 * s, s1: rand(3, 5.5) * s, col: [0.7, 0.76, 0.79], col1: [0.56, 0.62, 0.66], a: 0.75, drag: 0.6, g: 8, tile: 12 + (Math.random() * 2 | 0), spin: rand(-0.2, 0.2), in: 0.03 })); }
    for (let i = 0; i < 8 * q; i++) { const a = rand(6.28); this.soft.spawn(P({ x: p.x, y: 0.4, z: p.z, vx: Math.cos(a) * rand(3, 8) * s, vy: rand(0.4, 2), vz: Math.sin(a) * rand(3, 8) * s, life: rand(1.2, 2.4), s0: 1 * s, s1: 4.5 * s, col: [0.66, 0.72, 0.75], a: 0.45, drag: 2.2, tile: Math.random() * 4 | 0, low: true })); }
  }
  explosion(p, size = 1, floor) {
    const q = this.density, s = size;
    this.light(p.x, p.y + 1.4 * s, p.z, 0xff9340, 260 * s * s, 0.45, 30 + 26 * s);
    this.glow.spawn(P({ ...xyz(p, 0, 0.8 * s, 0), life: 0.1, s0: 5 * s, s1: 8 * s, col: [5, 3.4, 1.8], tile: 6, in: 0.01 }));
    for (let i = 0; i < 7 * q; i++) this.glow.spawn(P({ ...xyz(p, rand(-0.6, 0.6) * s, rand(0.2, 1.4) * s, rand(-0.6, 0.6) * s), vx: rand(-4, 4) * s, vy: rand(1, 8) * s, vz: rand(-4, 4) * s, life: rand(0.2, 0.5), s0: 0.9 * s, s1: 2.8 * s, col: [4, 1.7, 0.4], col1: [0.9, 0.15, 0.02], drag: 3, tile: 11, spin: rand(-0.6, 0.6), in: 0.03 }));
    for (let i = 0; i < 6 * q; i++) { const a = rand(6.28), r = rand(0.1, 0.5); this.soft.spawn(P({ ...xyz(p, 0, 0.3, 0), vx: Math.cos(a) * r * 7 * s, vy: rand(8, 17) * Math.sqrt(s), vz: Math.sin(a) * r * 7 * s, life: rand(0.9, 1.6), s0: 0.8 * s, s1: 4 * s, col: [0.17, 0.125, 0.085], a: 0.95, drag: 1, g: 11, tile: 12 + (Math.random() * 2 | 0), spin: rand(-0.2, 0.2), in: 0.02 })); }
    for (let i = 0; i < 9 * q; i++) { const a = rand(6.28); this.soft.spawn(P({ ...xyz(p, rand(-0.8, 0.8) * s, rand(0.2, 1.6) * s, rand(-0.8, 0.8) * s), vx: Math.cos(a) * rand(0.5, 3.2) * s, vy: rand(0.8, 4) * s, vz: Math.sin(a) * rand(0.5, 3.2) * s, life: rand(2, 4.5), s0: 1.2 * s, s1: rand(4, 6.5) * s, col: [0.16, 0.14, 0.125], col1: [0.32, 0.3, 0.29], a: 0.6, drag: 1.7, wind: 1.2, tile: Math.random() * 4 | 0, spin: rand(-0.12, 0.12), in: 0.05 })); }
    for (let i = 0; i < 46 * q; i++) { const a = rand(6.28), v = rand(2, 10) * Math.sqrt(s); this.chips.spawn(P({ ...xyz(p, 0, 0.3, 0), vx: Math.cos(a) * v, vy: rand(5, 14), vz: Math.sin(a) * v, life: rand(1.4, 3.4), s0: rand(0.05, 0.24) * s, col: [0.13, 0.1, 0.07], g: 11, tile: 8 + (Math.random() * 2 | 0), spin: rand(-2, 2), in: 0, floor })); }
    this.sparks({ x: p.x, y: p.y + 0.4, z: p.z }, { x: 0, y: 1, z: 0 }, 60 * q, 13 * s); for (let i = 0; i < 34 * q; i++) { const a = rand(6.28), v = rand(1, 7) * s; this.glow.spawn(P({ ...xyz(p, 0, 0.6, 0), vx: Math.cos(a) * v, vy: rand(4, 15) * Math.sqrt(s), vz: Math.sin(a) * v, life: rand(0.9, 2.6), s0: rand(0.06, 0.16) * s, s1: 0.03, col: [6, 2.4, 0.6], col1: [1.6, 0.25, 0.03], g: 6.5, drag: 0.7, wind: 1, tile: 6, floor })); }
  }
  smoke(p, o = {}) { this.soft.spawn(P({ x: p.x, y: p.y, z: p.z, vx: rand(-0.3, 0.3), vy: rand(0.8, 1.8), vz: rand(-0.3, 0.3), life: rand(3, 6), s0: 0.6, s1: 4, col: [0.1, 0.1, 0.1], col1: [0.3, 0.3, 0.3], a: 0.45, wind: 1, tile: Math.random() * 4 | 0, spin: rand(-0.1, 0.1), low: true, ...o })); }
  flame(p, o = {}) { this.glow.spawn(P({ x: p.x + rand(-0.2, 0.2), y: p.y, z: p.z + rand(-0.2, 0.2), vy: rand(0.8, 2), life: rand(0.3, 0.7), s0: 0.6, s1: 0.2, col: [3, 1.2, 0.25], col1: [1, 0.15, 0.02], tile: 11, spin: rand(-0.5, 0.5), ...o })); }
  soft1(o) { this.soft.spawn(P(o)); } glow1(o) { this.glow.spawn(P(o)); }

  tracer(a, b, color = 0xffc070, speed = 420, len = 5) { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = Math.hypot(x, y, z); if (l < 3) return; this.trails.add(a, x / l, y / l, z / l, l, color, speed, len * 1.5, len > 6 ? 1.5 : 1); }
  /** A stream of light from far guns: n rounds, one after another, along nearly the same line. */
  burst(a, b, color, n = 8, speed = 260, gap = 0.07, spread = 0.02) { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = Math.hypot(x, y, z) || 1; for (let i = 0; i < n; i++) this.trails.add(a, x / l + rand(-spread, spread), y / l + rand(-spread, spread), z / l + rand(-spread, spread), l * rand(0.95, 1.25), color, speed, 11, 2, i * gap); }
  casing(p, right, big) { const c = this.cas.length < 50 ? {} : this.cas.shift(); Object.assign(c, { x: p.x, y: p.y, z: p.z, vx: right.x * rand(1.5, 2.6), vy: rand(1.2, 2.2), vz: right.z * rand(1.5, 2.6), t: 0, r: rand(6), w: rand(10, 30), s: big ? 1.7 : 1 }); this.cas.push(c); }

  update(dt, cam, heightAt) {
    this.soft.update(dt, cam, this.wind); this.glow.update(dt, cam, this.wind);
    for (const l of this.lights) { const u = l.userData; if (l.intensity > 0) { u.t += dt; l.intensity = Math.max(0, u.i * (1 - u.t / u.life)); } }
    this.chips.update(dt, cam, this.wind); this.haze.update(dt, cam, this.wind); this.trails.update(dt); let n = 0; const m = this._m, v = this._v;
    this.cas = this.cas.filter((c) => (c.t += dt) < 4);
    for (const c of this.cas) { const f = heightAt ? heightAt(c.x, c.z) + 0.01 : -99; if (c.y > f) { c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.r += c.w * dt; } else { c.y = f; } this._q.setFromEuler(EU.set(c.r, c.r * 0.7, 1.5)); m.compose(v.set(c.x, c.y, c.z), this._q, this._s.setScalar(c.s)); this.casMesh.setMatrixAt(n++, m); }
    this.casMesh.count = n; this.casMesh.visible = n > 0; if (n) this.casMesh.instanceMatrix.needsUpdate = true;
  }
}
const EU = new THREE.Euler();
const xyz = (p, a, b, c) => ({ x: p.x + a, y: p.y + b, z: p.z + c });
export { clamp01 };
