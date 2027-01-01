import * as THREE from 'three';
import { DECL } from './look.js';
import { rng, rand } from './util.js';

// Things you look into rather than at: clouds and fire, both marched through the same block of 3D noise.
const N = 64;
/** Red: big soft lumps. Green: fine curls. Repeats in every direction. */
function noise3() {
  const D = new Uint8Array(N * N * N * 2), R = rng(41), P = [4, 8, 16, 32].map((n) => { const a = new Float32Array(n ** 3); for (let i = 0; i < a.length; i++) a[i] = R(); return a; });
  const val = (o, x, y, z) => { const n = 4 << o, a = P[o], s = n / N, X = x * s, Y = y * s, Z = z * s, x0 = X | 0, y0 = Y | 0, z0 = Z | 0, fx = X - x0, fy = Y - y0, fz = Z - z0, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz), x1 = (x0 + 1) % n, y1 = (y0 + 1) % n * n, z1 = (z0 + 1) % n * n * n, Y0 = y0 * n, Z0 = z0 * n * n, A = a[x0 + Y0 + Z0], B = a[x1 + Y0 + Z0], C = a[x0 + y1 + Z0], E = a[x1 + y1 + Z0], F = a[x0 + Y0 + z1], G = a[x1 + Y0 + z1], H = a[x0 + y1 + z1], I = a[x1 + y1 + z1], p = A + (B - A) * u, q = C + (E - C) * u, r = F + (G - F) * u, t = H + (I - H) * u, m = p + (q - p) * v; return m + (r + (t - r) * v - m) * w; };
  const cells = (n) => { const a = new Float32Array(n ** 3 * 3); for (let i = 0; i < a.length; i++) a[i] = R(); return (x, y, z) => { const s = n / N, X = x * s, Y = y * s, Z = z * s, cx = X | 0, cy = Y | 0, cz = Z | 0; let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = ((cx + i + n) % n + (cy + j + n) % n * n + (cz + k + n) % n * n * n) * 3, dx = cx + i + a[q] - X, dy = cy + j + a[q + 1] - Y, dz = cz + k + a[q + 2] - Z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } return 1 - Math.min(1, Math.sqrt(m)); }; }, w1 = cells(5), w2 = cells(11);
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 2) { const v1 = val(1, x, y, z); D[i] = 255 * Math.min(1, val(0, x, y, z) * 0.42 + v1 * 0.2 + w1(x, y, z) * 0.46); D[i + 1] = 255 * Math.min(1, val(2, x, y, z) * 0.34 + val(3, x, y, z) * 0.2 + w2(x, y, z) * 0.5); }
  const t = new THREE.Data3DTexture(D, N, N, N); t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
let vol = null; export const volume = () => (vol ||= noise3());

const SIZE = 640, BANDS = 20;
/** The whole sky's clouds, marched into a picture a strip at a time. The dome blends from the last picture to the next, so they billow slowly. */
export class Clouds {
  constructor(renderer) {
    this.r = renderer; this.paint = renderer.render.bind(renderer); const T = () => new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.rt = [T(), T(), T()]; this.k = 0; this.band = 0; this.t = 0; this.seen = -1;
    this.u = { tV: { value: volume() }, uCover: { value: 0.7 }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uT: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.0,1.0); }',
      fragmentShader: `precision highp sampler3D; uniform sampler3D tV; uniform float uCover,uT; uniform vec3 uDir; varying vec2 v;
      float den(vec3 p,float h,bool fine){ vec2 w=p.xz+vec2(uT*0.05,uT*0.018); float b=texture(tV,vec3(w*0.085,h*0.34+uT*0.0012)).r, m=texture(tV,vec3(w.yx*0.0193,0.37)).r; b=clamp((b-0.34)*2.1,0.0,1.0); m=clamp((m-0.38)*2.6,0.0,1.0); float pr=smoothstep(0.0,0.14,h)*smoothstep(1.0,0.3+0.45*m,h), c=b*0.66+m*0.34-mix(0.86,0.26,uCover); if(c<=0.0) return 0.0; float d=min(c*5.4,1.0)*pr; if(fine&&d>0.0) d-=((1.0-texture(tV,vec3(w*0.235,h*1.05)).g)*0.78+(1.0-texture(tV,vec3(w.yx*0.71,h*2.7)).g)*0.26)*(1.0-d*0.4); return clamp(d*1.9,0.0,1.0); }
      float hg(float m,float g){ float k=1.0+g*g-2.0*g*m; return (1.0-g*g)/(k*sqrt(k)); }
      void main(){ float r=length(v); if(r>1.01){ gl_FragColor=vec4(0.0); return; } r=min(r,0.9995); float h=1.0-r*r, s=sqrt(1.0-h*h); vec3 d=vec3(v.x/max(r,1e-4)*s,h,v.y/max(r,1e-4)*s); float t0=1.5/(h+0.055), t1=3.7/(h+0.055), ds=(t1-t0)/24.0, od=min(ds,0.42)*5.0; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
        float mu=dot(d,uDir), ph=0.55*hg(mu,0.72)+0.3*hg(mu,0.1)+0.25*hg(mu,-0.3), T=1.0, A=0.0, S=0.0, F=0.0; float up=max(uDir.y,0.22);
        for(int i=0;i<24;i++){ float f=(float(i)+0.25+j*0.5)/24.0; vec3 p=d*mix(t0,t1,f); float q=den(p,f,true)*(0.35+1.3*f); if(q<0.005) continue; float o=0.0; for(int k=1;k<4;k++){ float e=0.13*float(k*k); float hh=f+uDir.y*e/2.2; if(hh<1.0) o+=den(p+uDir*e,hh,false)*0.26*float(k); } o/=up; float a=1.0-exp(-q*od), sun=(exp(-o*3.0)*ph+0.32*exp(-o*0.7))*(1.0-0.55*exp(-q*3.5)); A+=T*a*(0.18+0.82*f*f*(3.0-2.0*f)); S+=T*a*sun; F+=T*a*q; T*=1.0-a; if(T<0.02) break; }
        gl_FragColor=vec4(A,min(S*0.3,1.0),F,1.0-T); }` });
    this.scene = new THREE.Scene(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m); this.cam = new THREE.Camera();
  }
  _draw(rt, y, h) { const r = this.r, o = r.getRenderTarget(), x = r.xr.enabled, ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.xr.enabled = false; r.autoClear = false; r.shadowMap.autoUpdate = false; rt.scissorTest = true; rt.scissor.set(0, y, SIZE, h); r.setRenderTarget(rt); this.paint(this.scene, this.cam); r.setRenderTarget(o); r.xr.enabled = x; r.autoClear = ac; r.shadowMap.autoUpdate = sh; this.seen = r.info.render.frame; }
  /** All of it, now: for a new sky. */
  bake(cover, dir) { this.u.uCover.value = cover; this.u.uDir.value.copy(dir); this.u.uT.value = this.t; for (const t of this.rt) this._draw(t, 0, SIZE); this.band = 0; this.k = 0; this.head = 0; }
  /** One strip a frame, and only when frames are really being drawn. */
  update(dt, cover, wind) {
    this.t += dt * (0.5 + wind * 2.5); if (this.r.info.render.frame === this.seen) return; if (this.band === 0) { this.u.uT.value = this.t; this.u.uCover.value = cover; } const h = SIZE / BANDS; this._draw(this.rt[(this.head + 2) % 3], this.band * h, h); if (++this.band === BANDS) { this.band = 0; this.head = (this.head + 1) % 3; } this.k = this.band / BANDS;
  }
  get a() { return this.rt[this.head].texture; } get b() { return this.rt[(this.head + 1) % 3].texture; }
}

/** Real flames: rays walked through rising, curling heat. Only the nearest few fires get them. */
export class Fires {
  constructor(parent, max = 5) {
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); this.u = { tV: { value: volume() }, uT: { value: 0 }, uSteps: { value: 18 } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'varying vec3 vP; varying vec3 vO; varying vec3 vS; void main(){ vec3 s=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)), o=instanceMatrix[3].xyz; vS=vec3(fract(o.x*0.37+o.z*0.61),s.y/s.x,1.0); vO=(cameraPosition-o)/s; vP=position; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.0); }',
      fragmentShader: `precision highp sampler3D; uniform sampler3D tV; uniform float uT,uSteps; varying vec3 vP,vO,vS;
      void main(){ vec3 d=normalize(vP-vO), i=1.0/d, a=(vec3(-0.5,0.0,-0.5)-vO)*i, b=(vec3(0.5,1.0,0.5)-vO)*i; float t0=max(0.0,max(min(a.x,b.x),max(min(a.y,b.y),min(a.z,b.z)))), t1=min(max(a.x,b.x),min(max(a.y,b.y),max(a.z,b.z))); if(t1<=t0) discard; float ds=(t1-t0)/uSteps, t=t0+ds*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))+uT*7.0); vec3 c=vec3(0.0); float tm=uT+vS.x*40.0;
        for(int k=0;k<18;k++){ if(float(k)>=uSteps) break; vec3 p=vO+d*t; float y=p.y; vec2 sw=vec2(texture(tV,vec3(p.y*0.35-tm*0.55,vS.x,tm*0.05)).r,texture(tV,vec3(vS.x,p.y*0.35-tm*0.5,tm*0.06)).r)-0.55; vec2 q=p.xz+sw*y*0.85; float r=length(q)*2.0; float n=texture(tV,vec3(q*0.62+vS.x,y*0.5-tm*0.62)).g*0.62+texture(tV,vec3(q*0.3-vS.x,y*0.26-tm*0.42)).r*0.5; float e=n*1.5-r*(1.0+y*0.7)-y*1.12+0.06; e*=smoothstep(0.0,0.06,y); if(e>0.0){ float h=clamp(e*1.9*(1.15-y),0.0,1.0); c+=mix(vec3(0.9,0.1,0.012),mix(vec3(2.6,0.72,0.08),vec3(4.2,2.3,0.75),smoothstep(0.35,0.95,h)),smoothstep(0.0,0.4,h))*min(e*2.6,1.0)*ds; } t+=ds; }
        c*=vec3(1.9,1.15,0.7); gl_FragColor=vec4(c/(1.0+dot(c,vec3(0.3,0.25,0.1))*0.55),1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10.5; this.mesh.count = 0; this.mesh.visible = false; this.max = max; parent.add(this.mesh); this.m = new THREE.Matrix4(); this.near = []; this.cd = 0;
  }
  /** list: [{ p, k }]. */
  update(dt, list, cam, level) {
    this.u.uT.value = (this.u.uT.value + dt) % 2000; this.u.uSteps.value = level > 1 ? 10 : 18; if ((this.cd -= dt) < 0) { this.cd = 0.3; for (const f of this.near) f.vol = false; this.near = !list || level > 2 ? [] : list.map((f) => [f.p.distanceToSquared(cam), f]).filter((x) => x[0] < 75 * 75).sort((a, b) => b[0] - a[0]).slice(-this.max).map((x) => x[1]); for (const f of this.near) f.vol = true; }
    let n = 0; for (const f of this.near) { const w = 1.75 * f.k, h = 2.9 * f.k; this.mesh.setMatrixAt(n++, this.m.makeScale(w, h, w).setPosition(f.p.x, f.p.y - 0.25 * f.k, f.p.z)); } this.mesh.count = n; this.mesh.visible = n > 0; if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Lightning grown fresh for every strike: a jagged trunk, branches off it and twigs off those. */
export class Bolts {
  constructor(parent, max = 560) {
    this.max = max; const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); this.g = g; this.u = { uGrow: { value: 1 }, uI: { value: 0 } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u, vertexShader: `attribute vec4 aA,aB; uniform float uGrow; varying vec2 vQ; varying float vW; void main(){ float o=aB.w; if(o>uGrow){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } vec3 d=aB.xyz-aA.xyz, p=aA.xyz+d*(position.x*1.04+0.5), e=cameraPosition-p; vec3 s=cross(e,d); s/=max(length(s),0.001); float w=aA.w; p+=s*position.y*(w*9.0+length(e)*0.006*sqrt(w)); vQ=position.xy; vW=w*(0.8+0.8*smoothstep(0.1,0.0,uGrow-o)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragmentShader: `uniform float uI; varying vec2 vQ; varying float vW; void main(){ float y=abs(vQ.y)*2.0; float core=smoothstep(0.2,0.05,y), halo=exp(-y*y*6.0)*smoothstep(1.0,0.6,y); gl_FragColor=vec4((vec3(7.0,7.4,9.0)*core+vec3(0.55,0.6,1.5)*halo)*uI*clamp(vW*1.6,0.15,1.0),1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 8; parent.add(this.mesh); this.t = 9;
  }
  /** from and to are [x, y, z]. */
  make(from, to) {
    let n = 0; const A = this.a.array, B = this.b.array, put = (p, q, w, o) => { if (n >= this.max) return; A.set([p[0], p[1], p[2], w], n * 4); B.set([q[0], q[1], q[2], o], n * 4); n++; };
    const grow = (p, q, w, o0, o1, deep, lv) => { // split in half, push the middle aside, repeat
      let P = [p, q]; const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); let off = L * (lv ? 0.13 : 0.1); for (let i = 0; i < deep; i++, off *= 0.54) { const Q = [P[0]]; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k]; Q.push([(a[0] + b[0]) / 2 + rand(-off, off), (a[1] + b[1]) / 2 + rand(-off, off) * 0.35, (a[2] + b[2]) / 2 + rand(-off, off)], b); } P = Q; }
      const M = P.length - 1; for (let k = 0; k < M; k++) { const f = k / M, o = o0 + (o1 - o0) * f; put(P[k], P[k + 1], w * (lv ? 1 - f * 0.75 : 1 - f * 0.25), o); if (lv < 3 && k > M * 0.08 && f < 0.88 && Math.random() < [0.15, 0.14, 0.06][lv]) { const a = P[k], dx = q[0] - p[0], dz = q[2] - p[2], l = L * (1 - f) * rand(0.18, 0.5), an = rand(6.28), s = rand(0.5, 1); grow(a, [a[0] + dx / L * l * 0.5 + Math.cos(an) * l * s, a[1] - l * rand(0.35, 0.9), a[2] + dz / L * l * 0.5 + Math.sin(an) * l * s], w * 0.45, o, o + (1 - f) * 0.5, lv ? 3 : 4, lv + 1); } }
    }; grow(from, to, 0.34, 0, 0.92, 6, 0); this.g.instanceCount = n; for (const x of [this.a, this.b]) { x.clearUpdateRanges(); x.addUpdateRange(0, n * 4); x.needsUpdate = true; } this.n = n; this.t = 0; this.mesh.visible = true; this.hits = [0.07, 0.07 + rand(0.07, 0.12), 0.07 + rand(0.17, 0.3), ...(Math.random() < 0.5 ? [0.07 + rand(0.34, 0.5)] : [])];
  }
  /** How bright the sky is from it: a faint leader feels its way down, then the strike and its echoes. */
  update(dt) {
    if (this.t > 1.1) { this.mesh.visible = false; return 0; } this.t += dt; const t = this.t; let I = t < this.hits[0] ? 0.12 : 0; for (const h of this.hits) if (t >= h) I = Math.max(I, Math.exp(-(t - h) * (h === this.hits[0] ? 9 : 15)) * (h === this.hits[0] ? 1 : 0.75)); this.u.uGrow.value = Math.min(1.5, t / this.hits[0]); this.u.uI.value = I; this.mesh.visible = I > 0.012; return I;
  }
}
void DECL;
