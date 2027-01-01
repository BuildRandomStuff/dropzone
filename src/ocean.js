import * as THREE from 'three';
import { TEX } from './textures.js';

// The same few waves on the graphics chip and in the code that floats boats, so they always agree.
const W = [[0.36, 0.055, 0.8, 0.6, 0.72], [0.22, 0.11, -0.45, 0.89, 1.04], [0.13, 0.21, 0.96, -0.28, 1.45], [0.07, 0.38, -0.78, -0.62, 1.95]];
export const waveAt = (x, z, t) => { let y = 0; for (const [a, k, dx, dz, w] of W) y += a * Math.sin((x * dx + z * dz) * k + t * w); return y; };
const GL = `float dzW(vec2 p,out vec2 d){ float y=0.0,f; d=vec2(0.0); ${W.map(([a, k, dx, dz, w]) => `f=dot(p,vec2(${dx.toFixed(3)},${dz.toFixed(3)}))*${k.toFixed(4)}+uT*${w.toFixed(3)}; y+=${a.toFixed(3)}*sin(f); d+=vec2(${dx.toFixed(3)},${dz.toFixed(3)})*${(a * k).toFixed(5)}*cos(f);`).join(' ')} return y; }`;

/** A round sheet of water that follows you, fine near your feet and coarse at the horizon. */
export class Ocean {
  constructor(parent) {
    const R = 56, S = 84, P = [0, 0, 0], I = []; for (let i = 0; i < R; i++) { const r = 1.6 * Math.pow(1.143, i); for (let k = 0; k < S; k++) { const a = (k + (i % 2) * 0.5) / S * 6.28319; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } } for (let k = 0; k < S; k++) I.push(0, 1 + (k + 1) % S, 1 + k); for (let i = 0; i < R - 1; i++) for (let k = 0; k < S; k++) { const a = 1 + i * S + k, b = 1 + i * S + (k + 1) % S, c = a + S, d = b + S; I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I); this.u = { uT: { value: 0 }, tN: { value: TEX.clouds } };
    const m = new THREE.MeshStandardMaterial({ color: 0x0c2029, roughness: 0.16, metalness: 0, envMapIntensity: 1.5 }); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uT; varying vec3 vW; ${GL}`).replace('#include <begin_vertex>', 'vec3 transformed=position; vW=(modelMatrix*vec4(position,1.0)).xyz; { vec2 d; vW.y=dzW(vW.xz,d)*smoothstep(900.0,200.0,length(position.xz)); transformed.y+=vW.y; }');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uT; uniform sampler2D tN; varying vec3 vW; ${GL}`).replace('#include <normal_fragment_maps>', `{ vec2 d,p=vW.xz; float y=dzW(p,d), q=length(vW-cameraPosition), n=exp(-q*0.018), n2=exp(-q*0.006); vec2 e=vec2(0.0); d*=mix(0.35,1.0,exp(-q*0.0035));
        e+=vec2(0.62,0.78)*cos(dot(p,vec2(0.62,0.78))*1.1+uT*2.4+texture2D(tN,p*0.012).r*9.0)*0.05*n2/max(n,0.001); e+=vec2(-0.83,0.55)*cos(dot(p,vec2(-0.83,0.55))*1.9+uT*3.1)*0.05; e+=vec2(0.2,-0.98)*cos(dot(p,vec2(0.2,-0.98))*3.3+uT*4.2)*0.045; e+=vec2(0.97,0.22)*cos(dot(p,vec2(0.97,0.22))*5.7+uT*5.3)*0.04;
        float a=texture2D(tN,p*0.021+uT*0.006).r, b=texture2D(tN,p*0.083-uT*0.013).r, c=texture2D(tN,p*0.31+vec2(uT*0.02,0.0)).r; d=d*1.9+e*n*(0.7+a)+(vec2(b,c)-0.5)*0.16*n;
        normal=normalize((viewMatrix*vec4(normalize(vec3(-d.x,1.0,-d.y)),0.0)).xyz); float st=texture2D(tN,vec2(dot(p,vec2(0.8,0.6))*0.05+uT*0.02,dot(p,vec2(-0.6,0.8))*0.32)).r; float foam=smoothstep(0.38,0.95,y+b*0.35-0.1)*smoothstep(0.45,0.95,c*0.55+st*0.55)*(0.25+0.75*n); diffuseColor.rgb=mix(diffuseColor.rgb+vec3(0.01,0.045,0.045)*smoothstep(-0.2,0.8,y),vec3(0.62,0.68,0.7),foam*0.6); roughnessFactor=mix(roughnessFactor+0.3*(1.0-n2),0.8,foam); }`); };
    m.customProgramCacheKey = () => 'ocean'; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; parent.add(this.mesh);
  }
  update(dt, cam) { this.u.uT.value += dt; this.mesh.position.set(cam.x, 0, cam.z); }
  get t() { return this.u.uT.value; }
}
