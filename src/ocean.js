import * as THREE from 'three';
import { TEX } from './textures.js';
import { rng, rand, clamp } from './util.js';

/*
  The sea. Gerstner waves: the water moves round in circles, so crests turn sharp and lean over while troughs go wide and flat.
  The same waves run on the graphics chip and in the code that floats boats, so they always agree.
  Where a crest folds over, a small simulation drops foam. The foam rides the water, thins into lace and takes half a minute to go.
  Each wave: height, waves per metre (k), direction x and z, speed, how sharp the crest is.
*/
const wave = (a, len, deg, q) => { const k = 6.28319 / len, r = deg * 0.0174533; return [a, k, Math.cos(r), Math.sin(r), Math.sqrt(9.8 * k), q]; };
const W = [wave(0.45, 112, 37, 1.2), wave(0.48, 61, 52, 1.5), wave(0.55, 31, 26, 2.1), wave(0.4, 17.3, 56, 2.3), wave(0.23, 10.1, 38, 2.3), wave(0.12, 5.9, 20, 2.2)];
const AREA = 320, CELLS = 320, SIZE = 200, RES = 384, HITS = 8; let map = null;
/** How rough the sea is here: calmer close beside a ship or a dock. */
const rough = (x, z) => { if (!map) return 1; const u = clamp(x + AREA / 2 - 0.5, 0, CELLS - 1.001), v = clamp(z + AREA / 2 - 0.5, 0, CELLS - 1.001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, at = (a, b) => map[(b * CELLS + a) * 4]; return ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz) / 255; };
const O = { x: 0, y: 0, z: 0, j: 1 };
/** Everything about the water that started at (x, z): where it is now and how far it has folded (j: 1 flat, 0 breaking). */
function swirl(x, z, t) { let dx = 0, dz = 0, y = 0, a = 1, b = 1, c = 0; for (const [A, k, u, v, w, q] of W) { const f = (x * u + z * v) * k - t * w, s = Math.sin(f), n = Math.cos(f), m = q * A * k * s; y += A * s; dx += q * A * u * n; dz += q * A * v * n; a -= m * u * u; b -= m * v * v; c -= m * u * v; } O.x = dx; O.y = y; O.z = dz; O.j = a * b - c * c; return O; }
/** The height of the water at a place in the world. */
export const waveAt = (x, z, t) => { const r = rough(x, z); let p = x, q = z; for (let i = 0; i < 4; i++) { swirl(p, q, t); p = x - O.x * r; q = z - O.z * r; } return swirl(p, q, t).y * r; };
export const foldAt = (x, z, t) => 1 - (1 - swirl(x, z, t).j) * rough(x, z);

const F = (n, d = 4) => n.toFixed(d), GL = `
vec3 dzW(vec2 p, float t, vec4 fade, out vec2 g, out float J){ vec3 o=vec3(0.0); float s,c,m,f,a=1.0,b=1.0,e=0.0,k; g=vec2(0.0);
${W.map(([A, k, u, v, w, q], i) => `k=${i < 2 ? '1.0' : 'fade.' + 'xyzw'[i - 2]}; f=dot(p,vec2(${F(u)},${F(v)}))*${F(k, 5)}-t*${F(w)}; s=sin(f)*k; c=cos(f)*k; o.y+=${F(A)}*s; o.xz+=vec2(${F(q * A * u)},${F(q * A * v)})*c; g+=vec2(${F(A * k * u, 5)},${F(A * k * v, 5)})*c; m=${F(q * A * k, 5)}*s; a-=m*${F(u * u)}; b-=m*${F(v * v)}; e-=m*${F(u * v)};`).join('\n')}
J=a*b-e*e; return o; }
float dzR(sampler2D m, vec2 w){ return texture2D(m, w/${F(AREA, 1)}+0.5).r; }`;

/** A tile of foam lace: thin walls round bubbles of two sizes. Red is the lace, green is fine froth. */
function lace() {
  const N = 256, D = new Uint8Array(N * N * 4), R = rng(77), cells = (n) => { const p = []; for (let i = 0; i < n * n; i++) p.push(R(), R()); return (x, y) => { const X = x / N * n, Y = y / N * n, cx = X | 0, cy = Y | 0; let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = (((cy + j + n) % n) * n + ((cx + i + n) % n)) * 2, d = Math.hypot(cx + i + p[k] - X, cy + j + p[k + 1] - Y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }; }, A = cells(9), B = cells(22), C = cells(54);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { const e = (v, w) => Math.max(0, 1 - v / w), q = Math.max(e(A(x, y), 0.34), e(B(x, y), 0.42) * 0.85), c = e(C(x, y), 0.6); D[i] = 255 * Math.min(1, q * 0.8 + c * 0.25); D[i + 1] = 255 * Math.min(1, c * 0.7 + q * 0.4); D[i + 2] = 0; D[i + 3] = 255; }
  const t = new THREE.DataTexture(D, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** A round sheet of water that follows you, fine near your feet and coarse at the horizon. */
export class Ocean {
  /** wall(x, z) is the distance to the nearest big thing that shelters the water, post(x, z) to the nearest thing that waves break on. */
  constructor(parent, renderer, wall = () => 99, post = wall) {
    const M = (map = new Uint8Array(CELLS * CELLS * 4)); for (let j = 0, i = 0; j < CELLS; j++) for (let k = 0; k < CELLS; k++, i += 4) { const x = k - AREA / 2 + 0.5, z = j - AREA / 2 + 0.5, d = wall(x, z), s = clamp(d / 24, 0, 1), e = Math.min(d, post(x, z)); M[i] = 255 * (0.3 + 0.7 * s * s * (3 - 2 * s)); M[i + 1] = 255 * clamp(1 - Math.abs(e) / 5, 0, 1); M[i + 2] = z > 0 ? 255 : 0; M[i + 3] = 255; } this.map = M; for (let i = 0; i < CELLS; i++) for (const k of [i, (CELLS - 1) * CELLS + i, i * CELLS, i * CELLS + CELLS - 1]) { M[k * 4] = 255; M[k * 4 + 1] = 0; }
    this.tM = new THREE.DataTexture(M, CELLS, CELLS); this.tM.magFilter = this.tM.minFilter = THREE.LinearFilter; this.tM.needsUpdate = true; this.tL = lace();
    const R = 112, S = 120, P = [0, 0, 0], I = []; for (let i = 0; i < R; i++) { const r = 1.3 * Math.pow(1.0705, i); for (let k = 0; k < S; k++) { const a = (k + (i % 2) * 0.5) / S * 6.28319; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } } for (let k = 0; k < S; k++) I.push(0, 1 + (k + 1) % S, 1 + k); for (let i = 0; i < R - 1; i++) for (let k = 0; k < S; k++) { const a = 1 + i * S + k, b = 1 + i * S + (k + 1) % S, c = a + S, d = b + S; I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
    this.u = { uT: { value: 40 }, tN: { value: TEX.clouds }, tM: { value: this.tM }, tL: { value: this.tL }, tF: { value: null }, uF: { value: new THREE.Vector2() } }; this._sim(renderer);
    const m = new THREE.MeshStandardMaterial({ color: 0x0b2029, roughness: 0.15, metalness: 0, envMapIntensity: 1.5 }), head = `#include <common>\nuniform float uT; uniform sampler2D tM,tN,tL,tF; uniform vec2 uF; varying vec3 vW; varying vec2 vP; ${GL}`; m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u); s.vertexShader = s.vertexShader.replace('#include <common>', head).replace('#include <begin_vertex>', `vec3 transformed=position; { vP=(modelMatrix*vec4(position,1.0)).xz; float q=length(position.xz),J; vec2 g; vec4 fd=1.0-smoothstep(vec4(95.0,55.0,32.0,18.0),vec4(210.0,120.0,72.0,40.0),vec4(q)); transformed+=dzW(vP,uT,fd,g,J)*dzR(tM,vP)*smoothstep(1300.0,300.0,q); vW=(modelMatrix*vec4(transformed,1.0)).xyz; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', head).replace('#include <normal_fragment_maps>', `{ vec2 g,p=vP; float J,q=length(vW-cameraPosition),n=exp(-q*0.018),n2=exp(-q*0.006),h=dzR(tM,p); vec3 o=dzW(p,uT,exp(-q*vec4(0.0015,0.003,0.006,0.011)),g,J); g*=h; J=1.0-(1.0-J)*h;
        vec2 d=g/max(0.35,J),e=vec2(0.0); d*=mix(0.45,1.0,exp(-q*0.0035)); e+=vec2(-0.83,0.55)*cos(dot(p,vec2(-0.83,0.55))*1.9+uT*3.1)*0.045; e+=vec2(0.2,-0.98)*cos(dot(p,vec2(0.2,-0.98))*3.3+uT*4.2)*0.045; e+=vec2(0.97,0.22)*cos(dot(p,vec2(0.97,0.22))*5.7+uT*5.3)*0.04;
        float a=texture2D(tN,p*0.021+uT*0.006).r,b=texture2D(tN,p*0.083-uT*0.013).r,c=texture2D(tN,p*0.31+vec2(uT*0.02,0.0)).r; d+=e*n*(0.7+a)+(vec2(b,c)-0.5)*0.16*n;
        vec2 fu=(p-uF)/${F(SIZE, 1)}+0.5,ed=smoothstep(0.5,0.44,abs(fu-0.5)); float in1=ed.x*ed.y; vec4 f=texture2D(tF,fu)*in1; float far=(1.0-in1)*smoothstep(0.5,0.22,J+b*0.12); f.r=max(f.r,far*0.7); f.g=max(f.g,far*(0.5+0.5*a));
        vec2 bend=vec2(a,b)*0.22+vec2(c,a)*0.05; vec4 l1=texture2D(tL,p*0.23+bend),l2=texture2D(tL,p*vec2(0.61,0.66)+bend.yx*1.6); float torn=texture2D(tN,p*0.055+bend*0.5).r,age=clamp(f.g*1.25-(0.75-torn)*0.75,0.0,1.0),web=mix(l1.r*0.62+l2.r*0.5,0.45,1.0-n);
        float thick=smoothstep(0.16,1.0,f.r*(0.55+0.75*l2.g)+f.r*torn*0.55-0.08),thin=smoothstep(1.0-age,1.75-age*0.9,web+age*0.25)*(0.25+0.75*age), foam=clamp(max(thick*0.95,thin*0.8)+f.b*0.05,0.0,1.0);
        d+=(vec2(l2.r,l2.g)-0.4)*foam*0.5*n; normal=normalize((viewMatrix*vec4(normalize(vec3(-d.x,1.0,-d.y)),0.0)).xyz);
        float up=clamp(o.y*h*0.5+0.35,0.0,1.0); vec3 V=normalize(cameraPosition-vW); float thru=pow(clamp(1.0-J,0.0,1.0),1.2)*up*(0.35+0.65*(1.0-abs(V.y))); diffuseColor.rgb+=vec3(0.006,0.075,0.07)*thru*1.5+vec3(0.0,0.02,0.022)*up+vec3(0.05,0.13,0.125)*f.b*(1.0-foam);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.56,0.62,0.645)*(0.68+0.32*l2.g),foam); roughnessFactor=mix(roughnessFactor+0.3*(1.0-n2)+f.b*0.15,0.85,foam); }`); };
    m.customProgramCacheKey = () => 'ocean2'; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; parent.add(this.mesh);
  }
  /** The foam: red is fresh white water, green is old lace, blue is bubbles under the surface. Two pictures, each drawn from the other. */
  _sim(r) {
    this.r = r; if (!r) return; this.paint = r.paint || r.render.bind(r); const T = () => new THREE.WebGLRenderTarget(RES, RES, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.rt = [T(), T()]; this.k = 0; this.cx = this.cz = 0; this.left = 0; this.first = true; this.hits = []; this.cam = new THREE.Camera(); this.scene = new THREE.Scene();
    this.s = { tP: { value: null }, tM: { value: this.tM }, tN: { value: TEX.clouds }, uC: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2() }, uD: { value: 0 }, uT: this.u.uT, uNew: { value: 0 }, uSink: { value: new THREE.Vector2() }, uH: { value: Array.from({ length: HITS }, () => new THREE.Vector4()) } };
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.s, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: `varying vec2 vU; uniform sampler2D tP,tM,tN; uniform vec2 uC,uS,uSink; uniform float uD,uT,uNew; uniform vec4 uH[${HITS}]; ${GL}
      vec4 old(vec2 u){ vec2 i=step(abs(u-0.5),vec2(0.499)); return texture2D(tP,u)*i.x*i.y*(1.0-uNew); }
      void main(){ vec2 p=uC+(vU-0.5)*${F(SIZE, 1)},u=vU+uS-vec2(0.35,0.25)*uD/${F(SIZE, 1)},g; float e=1.0/${F(RES, 1)},J; vec4 m=old(u),s=(old(u+vec2(e,0.0))+old(u-vec2(e,0.0))+old(u+vec2(0.0,e))+old(u-vec2(0.0,e)))*0.25;
        vec3 o=dzW(p,uT,vec4(1.0),g,J); vec4 w0=texture2D(tM,p/${F(AREA, 1)}+0.5); float h=w0.r; J=1.0-(1.0-J)*h; vec2 w=p+o.xz*h; vec4 k=texture2D(tM,w/${F(AREA, 1)}+0.5); float n=texture2D(tN,p*0.09+uT*0.011).r,n1=texture2D(tN,p*0.031-uT*0.004).r,z=k.b>0.5?uSink.x:uSink.y;
        float crest=smoothstep(0.40,0.12,J+(n-0.5)*0.22)*smoothstep(-0.2,0.7,o.y*h);
        float beat=0.5+0.5*sin(uT*0.95+dot(w,vec2(0.07,0.05))+n1*5.0),wash=smoothstep(0.55,1.0,k.g+(n-0.5)*0.5+beat*0.18)*(0.35+0.65*beat)*(1.0-step(0.01,z)); wash=max(wash,z*smoothstep(0.35,0.7,n1+n*0.3)*step(w0.r,0.9));
        float hit=0.0; for(int i=0;i<${HITS};i++){ float d=length(w-uH[i].xy)/max(0.1,uH[i].z); hit=max(hit,uH[i].w*smoothstep(1.0,0.45,d+(n-0.5)*0.5)); }
        float add=max(max(crest,wash*0.85),hit); float r=max(mix(m.r,s.r,0.12)-uD*0.34,0.0); r=max(r,mix(r,add,clamp(uD*9.0,0.0,1.0)));
        float l=mix(m.g,s.g,0.05)*exp(-uD*0.07)-uD*0.012; l=max(l,r*0.92); float b=mix(m.b,s.b,0.3)*exp(-uD*0.22); b=max(b,r*0.8); gl_FragColor=vec4(r,max(l,0.0),max(b,0.0),1.0); }` })); q.frustumCulled = false; this.scene.add(q); this.still = 0;
  }
  /** Something churned the water here. */
  hit(x, z, r, k = 1) { if (this.hits && this.hits.length < 40) this.hits.push([x, z, r, k]); }
  _step(dt, cam) {
    const r = this.r, s = this.s, c = SIZE / RES, nx = Math.round(cam.x / c) * c, nz = Math.round(cam.z / c) * c; s.uS.value.set((nx - this.cx) / SIZE, (nz - this.cz) / SIZE); s.uC.value.set(nx, nz); this.cx = nx; this.cz = nz; s.uD.value = dt; s.uNew.value = this.first ? 1 : 0; this.first = false; for (let i = 0; i < HITS; i++) { const h = this.hits.shift(); if (h) s.uH.value[i].set(...h); else s.uH.value[i].set(0, 0, 0.1, 0); } s.tP.value = this.rt[this.k].texture; this.k ^= 1; const o = r.getRenderTarget(), x = r.xr.enabled, ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.xr.enabled = false; r.autoClear = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt[this.k]); this.paint(this.scene, this.cam); r.setRenderTarget(o); r.xr.enabled = x; r.autoClear = ac; r.shadowMap.autoUpdate = sh; this.u.tF.value = this.rt[this.k].texture; this.u.uF.value.set(nx, nz);
  }
  update(dt, cam) { this.u.uT.value += dt; this.mesh.position.set(cam.x, 0, cam.z); if (!this.r) return; this.left += dt; /* thirty times a second is enough for foam */ if (this.first) { for (let i = 0; i < 24; i++) { this.u.uT.value -= 0.25; } for (let i = 0; i < 24; i++) { this.u.uT.value += 0.25; this._step(0.25, cam); } this.left = 0; } else if (this.left > 0.032) { this._step(Math.min(0.1, this.left), cam); this.left = 0; } }
  /** Spray where waves hit steel and off the top of breaking crests near you. side(x, z) is the distance to the nearest wall. */
  spray(dt, g, side) {
    const P = g.player.head, t = this.t; if ((this.sp = (this.sp || 0) - dt) > 0) return; this.sp = 0.05; for (let i = 0; i < 3; i++) { const a = rand(6.283), r = rand(4, 62), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, d = side(x, z); if (d < 0.2) continue; const near = d < 1.6, o = swirl(x, z, t), k = rough(x, z); if (near ? o.y * k > 0.16 : foldAt(x, z, t) < 0.2) { const y = o.y * k, n = near ? 7 : 3; for (let q = 0; q < n; q++) g.fx.soft1({ x: x + o.x * k + rand(-1, 1) * (near ? 1.4 : 0.8), y: y + 0.1, z: z + o.z * k + rand(-1, 1) * (near ? 1.4 : 0.8), vx: near ? rand(-1, 1) : rand(-2.4, -0.6), vy: near ? rand(2.5, 6.5) : rand(0.4, 1.6), vz: near ? rand(-1, 1) : rand(-2, -0.4), g: near ? 7 : 2, drag: 0.9, life: rand(0.7, 1.5), s0: 0.25, s1: near ? 2.1 : 1.5, col: [0.7, 0.76, 0.79], a: near ? 0.42 : 0.26, tile: Math.random() * 4 | 0 }); if (near) { this.hit(x, z, 2.4, 1); if (r < 34 && (this.sl || 0) < t) { this.sl = t + rand(0.9, 2.4); g.audio.play('splash', { pos: { x, y, z }, gain: 0.4, ref: 9, rate: rand(0.55, 0.8) }); } } } }
  }
  get t() { return this.u.uT.value; }
  dispose() { this.rt?.forEach((t) => t.dispose()); this.tM.dispose(); this.tL.dispose(); if (map === this.map) map = null; }
}
