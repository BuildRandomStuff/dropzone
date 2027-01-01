import * as THREE from 'three';
import { TEX } from './textures.js';

// Particles and tracers that live on the graphics chip. The game writes each one once, when it is born.
// From then on the chip works out where it is from its age, so thousands cost no more than a handful.
const FOG = 'uniform vec3 uFog; uniform float uDensity;';
class Ring {
  constructor(max, stride) { this.max = max; this.stride = stride; this.data = new Float32Array(max * stride); this.buf = new THREE.InstancedInterleavedBuffer(this.data, stride, 1); this.buf.setUsage(THREE.DynamicDrawUsage); this.at = 0; this.lo = 1e9; this.hi = -1; this.last = 0; this.t = 0; }
  attr(g, list) { let o = 0; for (const [n, k] of list) { g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, k, o)); o += k; } }
  slot() { const i = this.at; this.at = (i + 1) % this.max; if (!this.buf.updateRanges.length && this.sent) { this.lo = 1e9; this.hi = -1; this.sent = false; } this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.dirty = true; return i * this.stride; }
  flush() { if (!this.dirty) return; this.dirty = false; this.sent = true; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(this.lo * this.stride, (this.hi - this.lo + 1) * this.stride); this.buf.needsUpdate = true; }
}
const quad = () => { const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); return g; };

/** Takes the same particles as the sorted smoke pool, for things that need no sorting: fire, sparks, embers and chips. */
export class GpuPool extends Ring {
  constructor(max, additive) {
    super(max, 25); const g = quad(); this.attr(g, [['aP', 4], ['aV', 4], ['aC', 4], ['aD', 4], ['aS', 4], ['aT', 4], ['aF', 1]]); g.instanceCount = max; for (let i = 3; i < this.data.length; i += 25) this.data[i] = -1e6;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.CustomBlending : THREE.NormalBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { tMap: { value: TEX.particles }, uT: { value: 0 }, uWind: { value: new THREE.Vector3() }, uFog: { value: new THREE.Color() }, uDensity: { value: 0.004 }, uAdd: { value: additive ? 1 : 0 } },
      vertexShader: `attribute vec4 aP,aV,aC,aD,aS,aT; attribute float aF; uniform float uT; uniform vec3 uWind; varying vec2 vUv; varying vec4 vCol; varying float vFog;
      void main(){ float t=uT-aP.w, L=aV.w; if(t<0.0||t>=L){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } float k=aD.w, u=t/L; vec3 G=uWind*aT.w-vec3(0.0,aS.z,0.0), x, v;
        if(k>0.01){ float e=exp(-k*t), f=(1.0-e)/k; x=aV.xyz*f+G*(t-f)/k; v=aV.xyz*e+G*f; } else { x=aV.xyz*t+G*t*t*0.5; v=aV.xyz+G*t; } x+=aP.xyz; bool rest=x.y<aF; if(rest){ x.y=aF; v=vec3(0.0); }
        float size=mix(aS.x,aS.y,1.0-(1.0-u)*(1.0-u)), al=u<aT.y?u/aT.y:1.0-(u-aT.y)/(1.0-aT.y), tile=floor(aC.w), rot=(fract(aC.w)*2.0+aT.z*(rest?0.0:t))*6.2831853; vec4 mv=viewMatrix*vec4(x,1.0); vec2 p=position.xy;
        if(tile==7.0){ vec3 w=(viewMatrix*vec4(v,0.0)).xyz; float l=length(w.xy); vec2 d=l>0.001?w.xy/l:vec2(1.,0.); mv.xy+=(d*p.x*(1.0+l*0.35)+vec2(-d.y,d.x)*p.y*0.5)*size; } else { float c=cos(rot),s=sin(rot); mv.xy+=vec2(c*p.x-s*p.y,s*p.x+c*p.y)*size; }
        vUv=(vec2(mod(tile,4.0),floor(tile/4.0))+vec2(p.x+0.5,0.5-p.y)*0.96+0.02)*0.25; vCol=vec4(mix(aC.rgb,aD.rgb,u),aT.x*al); vFog=-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D tMap; uniform float uAdd; ${FOG} varying vec2 vUv; varying vec4 vCol; varying float vFog;
      void main(){ vec4 t=texture2D(tMap,vUv); float a=t.a*vCol.a; if(a<0.004) discard; a*=clamp(vFog*2.5-0.35,0.0,1.0); float f=1.0-exp(-uDensity*uDensity*vFog*vFog); vec3 c=t.rgb*vCol.rgb; gl_FragColor=uAdd>0.5?vec4(c*a*(1.0-f),1.0):vec4(mix(c,uFog,f),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 11 : 9;
  }
  spawn(o) { const i = this.slot(), d = this.data; d[i] = o.x; d[i + 1] = o.y; d[i + 2] = o.z; d[i + 3] = this.t; d[i + 4] = o.vx; d[i + 5] = o.vy; d[i + 6] = o.vz; d[i + 7] = o.life; d[i + 8] = o.r; d[i + 9] = o.gg; d[i + 10] = o.b; d[i + 11] = o.tile + o.rot * 0.499; d[i + 12] = o.r1; d[i + 13] = o.g1; d[i + 14] = o.b1; d[i + 15] = o.drag; d[i + 16] = o.s0; d[i + 17] = o.s1; d[i + 18] = o.g; d[i + 19] = 0; d[i + 20] = o.a; d[i + 21] = Math.max(0.0001, o.in); d[i + 22] = o.spin; d[i + 23] = o.wind; d[i + 24] = o.floor ?? -1e5; this.last = Math.max(this.last, this.t + o.life); }
  update(dt, cam, wind) { this.t += dt; const u = this.mat.uniforms; u.uT.value = this.t; u.uWind.value.copy(wind); this.mesh.visible = this.last > this.t; this.flush(); }
}

/** Bullets you can see: a hot core with a fading tail, flown by the chip. */
export class Tracers extends Ring {
  constructor(max) {
    super(max, 16); const g = quad(); this.attr(g, [['aA', 4], ['aB', 4], ['aC', 4], ['aL', 4]]); g.instanceCount = max; for (let i = 3; i < this.data.length; i += 16) this.data[i] = -1e6; this.c = new THREE.Color();
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uDensity: { value: 0.004 } },
      vertexShader: `attribute vec4 aA,aB,aC,aL; uniform float uT,uDensity; varying vec2 vQ; varying vec3 vC;
      void main(){ float t=(uT-aA.w)*aC.w, a=max(0.0,t-aL.x), b=min(aB.w,t); if(t<0.0||b<=a){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } vec3 p=aA.xyz+aB.xyz*mix(a,b,position.x+0.5), e=cameraPosition-p; float q=length(e); vec3 s=cross(e,aB.xyz); s*=1.0/max(length(s),0.001); p+=s*position.y*(0.035+q*0.0024)*aL.y; vQ=position.xy; vC=aC.rgb*(0.35+0.65*exp(-uDensity*uDensity*q*q)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float y=abs(vQ.y)*2.0, k=pow(vQ.x+0.5,1.6), core=smoothstep(0.34,0.1,y), halo=exp(-y*y*4.5)*0.35*smoothstep(1.0,0.7,y); gl_FragColor=vec4((vC*(core+halo)+vec3(1.0,0.95,0.85)*core*k*0.9)*k,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12;
  }
  add(a, dx, dy, dz, l, col, speed, len, w = 1, wait = 0) { const i = this.slot(), d = this.data, c = this.c.set(col).multiplyScalar(2.4); d[i] = a.x; d[i + 1] = a.y; d[i + 2] = a.z; d[i + 3] = this.t + wait; d[i + 4] = dx; d[i + 5] = dy; d[i + 6] = dz; d[i + 7] = l; d[i + 8] = c.r; d[i + 9] = c.g; d[i + 10] = c.b; d[i + 11] = speed; d[i + 12] = len; d[i + 13] = w; this.last = Math.max(this.last, this.t + wait + (l + len) / speed); }
  update(dt) { this.t += dt; this.mat.uniforms.uT.value = this.t; this.mesh.visible = this.last > this.t; this.flush(); }
}
