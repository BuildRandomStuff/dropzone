import * as THREE from 'three';
import { cbox, tube, merge, paint } from './geo.js';
import { pbr } from './look.js';
import { Screen } from './textures.js';
import { FONT } from './ui.js';
import { bearing } from './signal.js';
import { V, clamp, damp } from './util.js';

/*
  Binoculars. They hang on your chest. Hold them to your eyes and you see seven times closer, with a compass bearing at the bottom of the picture,
  like real army ones. While you look through them the world is drawn once, through the lenses, and not again around them.
*/
const LAYER = 7, FOV = 9.5, a = V(), b = V(), q = new THREE.Quaternion(), e = new THREE.Euler();
function body() {
  const P = [], add = (g, c) => P.push(paint(g, c)), B = 0x2c3026, K = 0x171916; for (const s of [-1, 1]) { const x = s * 0.034; add(tube(0.0235, 0.0265, 0.062, 26).translate(x, 0, -0.052), B); add(tube(0.0275, 0.0275, 0.012, 26).translate(x, 0, -0.086), K); add(cbox(0.046, 0.05, 0.05, 0.012).translate(x * 0.94, 0, 0.002), B); add(tube(0.016, 0.018, 0.03, 22).translate(s * 0.032, 0, 0.041), K); add(tube(0.0205, 0.0205, 0.012, 22).translate(s * 0.032, 0, 0.06), K); for (let i = 0; i < 5; i++) add(cbox(0.03, 0.0015, 0.003, 0.0005).translate(x, 0.0255, -0.014 + i * 0.008), K); } add(tube(0.009, 0.009, 0.07, 18).translate(0, 0.004, -0.008), K); add(tube(0.0125, 0.0125, 0.016, 20).translate(0, 0.006, 0.024), 0x3a3d33); add(cbox(0.03, 0.012, 0.05, 0.004).translate(0, 0.004, -0.02), B); return merge(P);
}
export class Binos {
  constructor(g) {
    this.g = g; const m = (this.mesh = new THREE.Mesh(body(), pbr({ vertexColors: true, roughness: 0.7, metalness: 0.15 }))); m.castShadow = true; m.visible = false; const gl = new THREE.Mesh(merge([-1, 1].map((s) => new THREE.CircleGeometry(0.0225, 24).rotateY(Math.PI).translate(s * 0.034, 0, -0.0845))), pbr({ color: 0x2a1c44, roughness: 0.08, metalness: 0.9 })); m.add(gl); g.scene.add(m);
    const S = (this.scale = new Screen(512, 64, null)); this.root = new THREE.Group(); this.root.visible = false; g.scene.add(this.root); this.k = 0; this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 2600); this.dir = new THREE.Quaternion();
    this.eye = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, s: { value: S.tex }, k: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: `uniform sampler2D t,s; uniform float k; varying vec2 v; void main(){ float r=length(v), e=1.0-smoothstep(0.9,0.985,r); vec2 u=v*0.5+0.5; vec2 o=v*r*r*0.0022; vec3 c=vec3(texture2D(t,u+o).r,texture2D(t,u).g,texture2D(t,u-o).b); c*=mix(1.0,0.62,smoothstep(0.35,0.95,r)); c*=vec3(0.97,1.0,0.94);
      float l=0.0; vec2 m=abs(v); if(m.y<0.0028&&m.x<0.5) l=1.0; if(m.x<0.0028&&v.y<0.0&&m.y<0.3) l=1.0; if(m.x<0.5&&abs(fract(v.x*10.0+0.5)-0.5)<0.028&&v.y>0.0&&v.y<0.03) l=1.0; c=mix(c,vec3(0.01),l*0.75); vec2 w=vec2(v.x/0.62*0.5+0.5,(v.y+0.72)/0.155+0.5); if(w.x>0.0&&w.x<1.0&&w.y>0.0&&w.y<1.0){ vec4 h=texture2D(s,w); c=mix(c,h.rgb,h.a*(1.0-smoothstep(0.35,0.5,abs(w.x-0.5)))); }
      gl_FragColor=vec4(c*e*k,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const dark = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), new THREE.MeshBasicMaterial({ color: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false })), lens = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.eye); lens.position.z = -2; dark.renderOrder = 2000; lens.renderOrder = 2001; for (const o of [dark, lens]) { o.layers.set(LAYER); o.frustumCulled = false; this.root.add(o); } this.lens = lens;
  }
  get free() { const P = this.g.player; return !P.dead && P.mode === 'ground'; }
  hide() { this.on = false; this.k = 0; this.mesh.visible = this.root.visible = false; this.g.camera.layers.set(0); for (const h of this.g.player.hands) if (h.held?.type === 'binos') h.held = null; }
  grab(i) { const P = this.g.player, h = P.hands[i]; if (!this.free || P.hands[1 - i].held?.type === 'binos' || P.slot('chest', a).distanceTo(h.pos) > 0.15) return false; h.held = { type: 'binos' }; P.input.buzz(i, 0.3, 20); this.g.audio.play('grab', { gain: 0.35, rate: 1.1 }); return true; }
  update(dt) {
    const g = this.g, P = g.player, I = g.input, xr = I.xr, war = g.phase === 'war'; let h = null; for (const k of P.hands) if (k.held?.type === 'binos') { if (this.free) h = k; else k.held = null; }
    if (!xr && war && I.hit('KeyB')) this.desk = !this.desk; if (!this.free || !war) this.desk = false; const m = this.mesh; m.visible = xr && this.free && (war || g.phase === 'plane') && P.mode !== 'cine';
    if (h) { m.position.copy(h.pos); m.quaternion.copy(h.q); m.translateY(0.004); m.translateX(h === P.hands[0] ? 0.045 : -0.045); m.translateZ(-0.035); } else if (m.visible) { P.slot('chest', m.position); e.set(-1.15, P.bodyYaw, 0, 'YXZ'); m.quaternion.setFromEuler(e); m.translateY(0.02); }
    let up = !xr && this.desk; if (h) { a.copy(m.position).sub(P.head); const f = a.dot(P.fwd), l = a.length(); up = this.on ? l < 0.27 : l < 0.2 && f > -0.02 && b.set(0, 0, -1).applyQuaternion(h.q).dot(P.fwd) > 0.5; }
    if (up !== !!this.on) { this.on = up; if (up) { this.dir.copy(P.headQ); g.hint?.('binos', 'The number at the bottom is the direction you are looking in. North is 0.'); } g.camera.layers.set(up ? LAYER : 0); this.root.visible = up; } this.k += ((up ? 1 : 0) - this.k) * damp(14, dt); if (!up) return; m.visible = false;
    this.root.position.copy(P.head); this.root.quaternion.copy(P.headQ); this.dir.slerp(P.headQ, damp(13, dt)); /* steadier than your head */ const s = xr ? 1.3 : Math.tan(g.camera.fov * 0.00873) * 1.9; this.lens.scale.set(s, s, 1); this.eye.uniforms.k.value = this.k; this._tape();
  }
  _tape() { a.set(0, 0, -1).applyQuaternion(this.dir); const d = bearing({ x: 0, z: 0 }, a), r = Math.round(d * 4) / 4; if (r === this.last) return; this.last = r; const c = this.scale.g; c.clearRect(0, 0, 512, 64); c.textAlign = 'center'; c.fillStyle = c.strokeStyle = '#ffd9a0'; c.font = `700 24px ${FONT}`; c.lineWidth = 2; for (let t = Math.ceil(d - 8); t <= d + 8; t++) { const x = 256 + (t - d) * 30, n = ((t % 360) + 360) % 360; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, n % 5 ? 9 : 18); c.stroke(); if (!(n % 5)) c.fillText(String(n).padStart(3, '0'), x, 42); } c.fillRect(255, 44, 3, 20); this.scale.tex.needsUpdate = true; }
  /** Draw the far view. Called just before the normal picture. */
  draw(paint) {
    if (!this.on) return; const g = this.g, r = g.renderer, C = this.cam; if (!this.rt) { this.rt = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, samples: 4 }); this.eye.uniforms.t.value = this.rt.texture; } C.position.copy(g.player.head).addScaledVector(a.set(0, 0, -1).applyQuaternion(this.dir), 0.3); C.quaternion.copy(this.dir); C.updateMatrixWorld(); const x = r.xr.enabled, o = r.getRenderTarget(), hands = g.player.hands.map((h) => h.model.visible); r.xr.enabled = false; for (const h of g.player.hands) h.model.visible = false; r.setRenderTarget(this.rt); r.clear(); const fog = g.scene.fog, fd = fog?.density; if (fd) fog.density = fd * 0.55; paint(g.scene, C); if (fd) fog.density = fd; r.setRenderTarget(o); r.xr.enabled = x; g.player.hands.forEach((h, i) => (h.model.visible = hands[i])); void clamp; void q;
  }
}
