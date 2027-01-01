import * as THREE from 'three';
import { V, clamp, damp } from './util.js';

/*
  Glass sights that work like real ones.
  Scopes: the eyepiece shows what the barrel points at, magnified. The crosshair stays on the same spot of the picture
  wherever your eye is, and the view goes dark when your eye is too far off the axis.
  The far view is only drawn while you are looking through a scope.
  Red dot: the dot floats on the spot the bullet goes to, not on the glass.
  z, y: middle of the eyepiece (gun space), r: its radius, m: how many times closer, style: 0 sniper crosshair, 1 ring and dot.
*/
export const SIGHTS = {
  longbow: { z: 0.1032, y: 0.104, r: 0.0187, m: 6, style: 0 }, reaper: { z: 0.1132, y: 0.152, r: 0.024, m: 8, style: 0 },
  lynx: { z: 0.0907, y: 0.136, r: 0.02, m: 4, style: 1 }, scarab: { z: 0.0557, y: 0.132, r: 0.0191, m: 3, style: 1 },
  patriot: { dot: true, z: -0.024, y: 0.1165, w: 0.0285, h: 0.031 },
};
const VIEW = 0.3, ZERO = 45, a = V(), b = V(), c = V(), q = new THREE.Quaternion();
const VERT = `varying vec3 vp, ve; void main(){ vp=position; ve=(inverse(modelViewMatrix)*vec4(0.0,0.0,0.0,1.0)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const lensMat = (S) => new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 0 }, r: { value: S.r }, style: { value: S.style } }, vertexShader: VERT, fragmentShader: `uniform sampler2D t; uniform float k,r,style; varying vec3 vp,ve;
  float ln(float d,float w){ float f=fwidth(d)*0.8; return 1.0-smoothstep(w,w+f+0.0003,abs(d)); }
  void main(){
    vec3 E=vec3(ve.xy*0.22,ve.z), d=vp-E; /* forgiving: an eye that is off to the side counts as almost behind the glass, so both eyes get the picture */ vec2 g=d.xy/max(0.0001,-d.z); float l=length(g), e=max(0.01,ve.z);
    vec2 x=mix(vp.xy,E.xy,min(1.4,0.09/e)); float see=(1.0-smoothstep(0.0125,0.0195,length(x)))*(1.0-smoothstep(${(VIEW * 0.86).toFixed(3)},${(VIEW * 0.97).toFixed(3)},l))*(1.0-smoothstep(r*0.9,r*0.985,length(vp.xy)))*k;
    vec2 u=g/${VIEW.toFixed(2)}*0.5+0.5; vec2 o=g*l*0.02; vec3 p=vec3(texture2D(t,u+o).r,texture2D(t,u).g,texture2D(t,u-o).b)*vec3(0.95,1.0,0.96);
    vec2 m=abs(g); float n=0.0, h=0.0;
    if(style<0.5){ n=max(ln(g.x,0.0007)*step(0.006,m.y),ln(g.y,0.0007)*step(0.006,m.x)); n=max(n,max(ln(g.x,0.0042)*smoothstep(0.118,0.122,m.y),ln(g.y,0.0042)*smoothstep(0.118,0.122,m.x))); for(int i=1;i<5;i++){ float s=float(i)*0.024; n=max(n,max(ln(m.x-s,0.0006)*step(m.y,0.0065),ln(m.y-s,0.0006)*step(m.x,0.0065))); } h=1.0-smoothstep(0.0017,0.0032,l); }
    else { n=ln(l-0.043,0.0016); n=max(n,max(ln(g.x,0.0009)*step(0.06,m.y)*step(m.y,0.15),ln(g.y,0.0009)*step(0.06,m.x)*step(m.x,0.15))); h=1.0-smoothstep(0.0028,0.0045,l); }
    p=mix(p,vec3(0.004),n*0.94); p=mix(p,vec3(2.6,0.12,0.05),h);
    vec3 glass=vec3(0.006,0.009,0.012)+vec3(0.02,0.03,0.045)*pow(clamp(1.0-length(vp.xy-vec2(-0.3,0.45)*r)/r,0.0,1.0),2.0)*(1.0-k);
    gl_FragColor=vec4(mix(glass,p,see),1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }` });
const dotMat = (S, drop) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { z: { value: -drop / ZERO } }, vertexShader: VERT, fragmentShader: `uniform float z; varying vec3 vp,ve; void main(){ vec3 d=vp-ve; float l=d.z<0.0?length(d.xy/-d.z-vec2(0.0,z)):1.0; float h=1.0-smoothstep(0.0016,0.0034,l), w=exp(-l*l*26000.0)*0.35; gl_FragColor=vec4(mix(vec3(0.10,0.16,0.20),vec3(1.0,0.10,0.05),min(1.0,h+w)),max(0.05,min(1.0,h+w))); }` });

/** Gives a gun in your hands its glass. */
export function addSight(gun) {
  const S = SIGHTS[gun.id]; if (!S) return; const m = S.dot ? dotMat(S, S.y - gun.def.muzzle[1]) : lensMat(S), x = new THREE.Mesh(S.dot ? new THREE.PlaneGeometry(S.w, S.h) : new THREE.CircleGeometry(S.r, 40), m); x.position.set(0, S.y, S.z); if (S.dot) x.renderOrder = 5; gun.kick.add(x); gun.sight = { S, lens: x, k: 0 };
}

export class Scopes {
  constructor(g) { this.g = g; this.gun = null; this.dir = new THREE.Quaternion(); this.cam = new THREE.PerspectiveCamera(6, 1, 1.2, 2600); }
  /** Looking through a scope right now? Then the bullet goes exactly where the crosshair is. */
  aims(gun) { return this.gun === gun && gun.sight.k > 0.5; }
  update(dt) {
    const g = this.g, P = g.player, xr = g.input.xr; let best = null; for (const h of P.hands) {
      const gun = h.held?.type === 'gun' ? h.held.gun : null, s = gun?.sight; if (!s || s.S.dot) continue; gun.root.updateMatrixWorld(true); const e = s.lens.worldToLocal(a.copy(P.head)), f = b.set(0, 0, -1).applyQuaternion(gun.root.quaternion).dot(c.set(0, 0, -1).applyQuaternion(P.headQ)), was = gun === this.gun, w = was ? 1.25 : 1;
      if (!P.dead && !g.binos?.on && e.z > 0.01 && e.z < 0.42 * w && Math.hypot(e.x, e.y) < (0.055 + e.z * 0.2) * w && f > 0.85) best = gun;
    }
    if (best && best !== this.gun) { if (this.gun) { this.gun.sight.k = 0; this.gun.sight.lens.material.uniforms.k.value = 0; } this.gun = best; this.dir.copy(best.root.quaternion); if (xr) g.hint?.('scope', 'Bring the scope right up to your eye and look along the barrel. The bullet goes where the crosshair is.'); }
    const G = this.gun; g.input.sens = 1; if (!G) return; const s = G.sight; s.k = clamp(s.k + (best ? dt : -dt) * 9, 0, 1); s.lens.material.uniforms.k.value = s.k; if (!best && s.k <= 0) { this.gun = null; return; } if (!xr && best) g.input.sens = 1.6 / s.S.m;
    /* small shakes are smoothed away, real movements are followed at once */ q.copy(G.root.quaternion); this.dir.slerp(q, xr ? damp(9 + Math.min(70, Math.max(0, this.dir.angleTo(q) - 0.0025) * 5000), dt) : 1);
  }
  /** Draw the far view. Called just before the normal picture. */
  draw(paint) {
    const G = this.gun, g = this.g; if (!G || g.binos?.on) return; const r = g.renderer, C = this.cam, S = G.sight.S, n = g.level >= 2 ? 512 : 768; if (this.n !== n) { this.rt?.dispose(); this.n = n; this.rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, samples: g.level >= 2 ? 2 : 4 }); } G.sight.lens.material.uniforms.t.value = this.rt.texture;
    C.fov = Math.atan(VIEW / S.m) * 114.59; C.updateProjectionMatrix(); G.root.updateMatrixWorld(true); C.position.copy(G.root.localToWorld(a.fromArray(G.def.muzzle))); C.quaternion.copy(this.dir); C.updateMatrixWorld();
    const x = r.xr.enabled, o = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, off = [G.root, ...g.player.hands.map((h) => h.model)], v = off.map((k) => k.visible); off.forEach((k) => (k.visible = false)); r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.clear(); const fog = g.scene.fog, fd = fog?.density, thin = fd && !g.zomb; if (thin) fog.density = fd * 0.6; /* never in the zombie fog */ paint(g.scene, C); if (thin) fog.density = fd; r.setRenderTarget(o); r.xr.enabled = x; r.shadowMap.autoUpdate = sh; off.forEach((k, i) => (k.visible = v[i]));
  }
}
