import * as THREE from 'three';
import { cbox, tube, merge, paint, boxUV } from './geo.js';
import { TEX, pattern, PATTERNS } from './textures.js';
import { tmpBoxes } from './physics.js';
import { V, clamp, clamp01, damp, angDiff, lerp } from './util.js';
import { pbr } from './look.js';
import { sculpted, body, Hand, stillHand, PAT } from './models.js';

const HAND_R = 0.055, HEAD_R = 0.17, BODY_R = 0.19, BODY_Y = -0.43, ARM = 1.05, GRAV = 9.8, MAX_JUMP = 7.6, JUMP_MUL = 1.15, MIN_JUMP = 0.45;
const d1 = V(), d2 = V(), n1 = V(), f1 = V(), mv = V(), PIVOT = V(), UP = V(0, 1, 0), m4 = new THREE.Matrix4();

export const HOLSTER = { hipL: [-0.23, -0.52, 0.02], hip: [0.23, -0.5, 0.02], backR: [0.17, -0.06, 0.2], backL: [-0.17, -0.06, 0.2], chest: [0, -0.31, -0.17], knife: [-0.17, -0.27, -0.15], stim: [0.115, -0.285, -0.175] };

export class Player {
  constructor(scene, camera, input, audio) {
    this.isPlayer = true; this.parts = { open: [], closed: [] }; this.input = input; this.audio = audio; this.camera = camera; this.rig = new THREE.Group(); this.rig.add(camera); scene.add(this.rig); this.world = null; this.vel = V(); this.head = V(); this.headQ = new THREE.Quaternion(); this.fwd = V(0, 0, -1); this.yaw = 0; this.bodyYaw = 0;
    this.hands = [0, 1].map(() => ({ raw: V(), pos: V(), last: V(), q: new THREE.Quaternion(), touch: false, was: false, vel: V(), prev: V(), held: null, fist: 0, model: null })); this.hist = []; this.mode = 'ground'; this.grounded = false; this.hp = 100; this.dead = false; this.regen = 0; this.hurt = 0; this.daze = 0; this.fade = 1; this.fadeTo = 0; this.fadeCol = 0; this.fadeRate = 2.5; this.turnReady = true; this.snap = true; this.bounds = null; this.airTime = 0; this.speedScale = 1;
    this._overlay(scene); this._body(scene);
  }
  place(x, y, z, yaw = 0) { // put the head here, facing yaw
    this.yaw = yaw - (this.input.xr ? this._headYaw() : 0); if (!this.input.xr) { this.input.look.x = 0; this.input.look.y = 0; } this._sync(); this.rig.position.x += x - this.head.x; this.rig.position.y += y - this.head.y; this.rig.position.z += z - this.head.z; this.vel.set(0, 0, 0); this.hist.length = 0; this._sync(); this.bodyYaw = yaw; for (const h of this.hands) { h.last.copy(h.raw); h.pos.copy(h.raw); h.prev.copy(h.raw); h.was = h.touch = false; }
  }
  _headYaw() { d1.set(0, 0, -1).applyQuaternion(this.input.head.quat); return Math.atan2(-d1.x, -d1.z); }
  _sync() {
    this.rig.rotation.y = this.yaw; const q = this.rig.quaternion.setFromAxisAngle(UP, this.yaw), p = this.rig.position, I = this.input; this.head.copy(I.head.pos).applyQuaternion(q).add(p); this.headQ.copy(q).multiply(I.head.quat); this.fwd.set(0, 0, -1).applyQuaternion(this.headQ);
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], s = I.hands[i]; if (s.active) { h.raw.copy(s.pos).applyQuaternion(q).add(p); h.q.copy(q).multiply(s.quat); d1.subVectors(h.raw, this.head); if (d1.length() > ARM) h.raw.copy(this.head).addScaledVector(d1.normalize(), ARM); } else if (!I.xr) this._deskHand(i, h);
    }
    if (!I.xr) { this.camera.position.copy(I.head.pos); this.camera.quaternion.copy(I.head.quat); }
  }
  _deskHand(i, h) { const s = i ? 1 : -1, ads = this.input.mouse[2] ? 1 : 0; this._ads = lerp(this._ads || 0, ads, 0.12); const o = h.offset || (i ? [lerp(0.17, 0, this._ads), lerp(-0.19, this.adsY ?? -0.12, this._ads), lerp(-0.36, this.adsZ ?? -0.34, this._ads)] : [-0.2, -0.3, -0.4]); h.raw.set(o[0], o[1], o[2]).applyQuaternion(this.headQ).add(this.head); h.q.copy(this.headQ); void s; }
  slot(name, out = V()) { const o = HOLSTER[name]; return out.set(o[0], o[1], o[2]).applyAxisAngle(UP, this.bodyYaw).add(this.head); }

  /** Move the whole body, sliding along anything solid. */
  moveBody(delta) {
    const len = delta.length(); if (len < 1e-7) { this._push(); return; } const n = Math.min(60, Math.ceil(len / 0.09)); mv.copy(delta).multiplyScalar(1 / n); for (let i = 0; i < n; i++) { this.rig.position.add(mv); this.head.add(mv); this._push(mv); }
  }
  _push(step) {
    const w = this.world; if (!w) return; w.query(this.head.x, this.head.z, 0.5, tmpBoxes);
    for (const [dy, r] of [[0, HEAD_R], [BODY_Y, BODY_R]]) { d2.copy(this.head); d2.y += dy; f1.copy(d2); if (w.resolve(d2, r, n1, tmpBoxes, this.ignore)) { f1.subVectors(d2, f1); this.rig.position.add(f1); this.head.add(f1); if (n1.y > 0.45) { this.grounded = true; (this.slope ||= V()).copy(n1); } const vn = this.vel.dot(n1); if (vn < 0) { if (vn < -this.worstHit) this.worstHit = -vn; this.vel.addScaledVector(n1, -vn); } if (step) { const sn = step.dot(n1); if (sn < 0) step.addScaledVector(n1, -sn); } } }
  }

  update(dt) {
    const I = this.input; this.worstHit = 0; this._sync(); this._turn(); if (this.dead) { this._status(dt); this._visual(dt); return; }
    if (this.mode === 'ground') { if (I.xr) this._arms(dt); else this._walk(dt); if (this.bounds) this._bounds(); } else { for (const h of this.hands) { h.pos.copy(h.raw); h.last.copy(h.raw); h.touch = false; } }
    for (const h of this.hands) { d1.subVectors(h.pos, h.prev).multiplyScalar(1 / Math.max(dt, 0.004)); h.vel.lerp(d1, 0.5); h.prev.copy(h.pos); } this._status(dt); this._visual(dt);
  }
  _turn() {
    const s = this.input.hands[1].sx; if (!this.input.xr || this.noTurn) return; if (Math.abs(s) < 0.4) this.turnReady = true; let a = 0; if (this.snap) { if (Math.abs(s) > 0.7 && this.turnReady) { a = -Math.sign(s) * Math.PI / 6; this.turnReady = false; } } else if (Math.abs(s) > 0.2) a = -s * 0.035; if (!a) return;
    const pv = PIVOT.copy(this.head); this.yaw += a; this.bodyYaw += a; for (const h of this.hands) for (const v of [h.last, h.pos, h.prev]) v.sub(pv).applyAxisAngle(UP, a).add(pv); this._sync(); this.rig.position.add(d2.subVectors(pv, this.head)); // _sync uses d1, so the pivot needs its own vector
    this.vel.applyAxisAngle(UP, a); for (const x of this.hist) x.v.applyAxisAngle(UP, a); this._sync();
  }

  /** Arm locomotion: hands that touch something stay put, and your body moves instead. */
  _arms(dt) {
    const w = this.world, sx = this.rig.position.x, sy = this.rig.position.y, sz = this.rig.position.z; this.grounded = false; this.vel.y -= GRAV * dt; d1.copy(this.vel).multiplyScalar(dt); this.moveBody(d1); this._sync();
    if (this.grounded && !this.hands[0].was && !this.hands[1].was) {
      const k = Math.exp(-5.5 * dt), n = this.slope; this.vel.x *= k; this.vel.z *= k;
      // The ground grips you on a hillside: take away exactly what gravity added downhill, so you rest between two arm strokes but wind and blasts still push you.
      if (n.y > 0.7 && n.y < 0.998) { const f = GRAV * dt * k; this.vel.x -= f * n.y * n.x; this.vel.z -= f * n.y * n.z; this.vel.y = this.vel.y * k + f * (1 - n.y * n.y); if (this.vel.length() < 0.12 && Math.hypot(this.rig.position.x - sx, this.rig.position.y - sy, this.rig.position.z - sz) < 0.03) { this.rig.position.set(sx, sy, sz); this.vel.set(0, 0, 0); this._sync(); } } }
    const drop = 2 * GRAV * dt * dt; let cnt = 0; const mx = V();
    for (let i = 0; i < 2; i++) { const h = this.hands[i]; h.now = false; if (!this.input.hands[i].active || this.lost?.[i] || h.held?.obj?.lever) continue; d1.subVectors(h.raw, h.last); d1.y -= drop; if (w.sphereCast(h.last, d1, HAND_R, f1, n1, this.ignore)) { if (h.was) mx.add(d2.subVectors(h.last, h.raw)); else { mx.add(d2.subVectors(f1, h.raw)); const sp = d1.length() / dt; h.normal = n1.clone(); this._slap(i, h, sp); } h.now = true; cnt++; } }
    if (cnt) this.vel.set(0, 0, 0); if (cnt === 2) mx.multiplyScalar(0.5); if (mx.lengthSq() > 0.36) mx.setLength(0.6); this.moveBody(mx); this._sync();
    for (let i = 0; i < 2; i++) { const h = this.hands[i]; if (this.lost?.[i] || h.held?.obj?.lever /* a hand on a lever holds on, it does not push you away */) { h.last.copy(h.raw); h.pos.copy(h.raw); h.touch = h.was = false; continue; } d1.subVectors(h.raw, h.last); d1.y -= h.now ? drop : 0; if (w.sphereCast(h.last, d1, HAND_R, f1, n1, this.ignore)) { h.last.copy(f1); h.touch = true; } else { h.last.copy(h.raw); h.touch = h.now; } if (h.touch && h.last.distanceTo(h.raw) > 0.95 && w.clear(this.head, h.raw)) { h.last.copy(h.raw); h.touch = false; } h.was = h.touch; h.pos.copy(h.last); }
    const v = V(this.rig.position.x - sx, this.rig.position.y - sy, this.rig.position.z - sz).multiplyScalar(1 / dt); this.hist.push({ v, dt }); let t = 0; for (let i = this.hist.length - 1; i >= 0; i--) { t += this.hist[i].dt; if (t > 0.11) { this.hist.splice(0, i); break; } }
    if (this.hands[0].touch || this.hands[1].touch) { d1.set(0, 0, 0); let T = 0; for (const x of this.hist) { d1.addScaledVector(x.v, x.dt); T += x.dt; } d1.multiplyScalar(1 / Math.max(T, 0.001)); const s = d1.length(); if (s > MIN_JUMP) this.vel.copy(d1).multiplyScalar(Math.min(MAX_JUMP, s * JUMP_MUL) * (this.slow || 1) / s); this.airTime = 0; } else this.airTime += dt;
  }
  _slap(i, h, sp) { if (sp < 0.7 || (h.slapT || 0) > performance.now()) return; h.slapT = performance.now() + 90; const g = clamp01(sp / 5); this.audio.play('slap', { pos: h.last, gain: 0.25 + g * 0.6, rate: 0.85 + Math.random() * 0.3 }); this.input.buzz(i, 0.15 + g * 0.5, 25); }

  _walk(dt) { // mouse + keyboard fallback
    const I = this.input, f = (I.key('KeyW') ? 1 : 0) - (I.key('KeyS') ? 1 : 0), r = (I.key('KeyD') ? 1 : 0) - (I.key('KeyA') ? 1 : 0), sp = (I.key('ShiftLeft') ? 7.4 : 4.6) * this.speedScale * (this.slow || 1), y = this.yaw + I.look.x; d1.set(-Math.sin(y) * f + Math.cos(y) * r, 0, -Math.cos(y) * f - Math.sin(y) * r); if (d1.lengthSq() > 1) d1.normalize(); d1.multiplyScalar(sp); const k = damp(this.grounded ? 11 : 2.5, dt); this.vel.x += (d1.x - this.vel.x) * k; this.vel.z += (d1.z - this.vel.z) * k;
    if (this.grounded && I.hit('Space')) this.vel.y = 6.6; this.grounded = false; this.vel.y -= GRAV * 1.3 * dt; d1.copy(this.vel).multiplyScalar(dt); this.moveBody(d1); this._sync(); for (const h of this.hands) { h.pos.copy(h.raw); h.last.copy(h.raw); }
  }
  _bounds() { const b = this.bounds, dx = clamp(this.head.x, -b.x, b.x) - this.head.x, dz = clamp(this.head.z, -b.z, b.z) - this.head.z; if (dx || dz) { this.rig.position.x += dx; this.rig.position.z += dz; if (dx) this.vel.x = 0; if (dz) this.vel.z = 0; this._sync(); } }

  damage(n, o = {}) { if (this.dead || this.god) return; if (this.armour?.()) n *= 0.5; n *= this.tough?.() ?? 1; if (o.bullet && n >= this.hp && this.hp > 45 && !this.brutal?.()) n = this.hp - 7; /* one stray bullet does not end a healthy soldier */ this.hp -= n; this.regen = 7; this.hurt = Math.min(1, this.hurt + n / 60 + 0.15); this.input.buzz(0, 0.7, 80); this.input.buzz(1, 0.7, 80); this.audio.play('flesh', { gain: 0.8 }); if (this.hp <= 0) { this.hp = 0; this.last = o; this.dead = true; this.onDeath?.(o); } }
  heal() { this.hp = 100; this.dead = false; this.hurt = 0; this.daze = 0; }
  fadeOut(col = 0, rate = 3) { this.fadeCol = col; this.fadeTo = 1; this.fadeRate = rate; }
  fadeIn(rate = 1.6) { this.fadeTo = 0; this.fadeRate = rate; }
  _status(dt) {
    this.regen -= dt; if (!this.dead && this.regen <= 0 && this.hp < 100 && !this.noRegen) this.hp = Math.min(100, this.hp + 14 * dt); this.hurt = Math.max(0, this.hurt - dt * 0.7); this.daze = this.audio.deaf; const s = Math.sign(this.fadeTo - this.fade); this.fade = s ? clamp(this.fade + s * dt * this.fadeRate, Math.min(this.fade, this.fadeTo), Math.max(this.fade, this.fadeTo)) : this.fade;
    const u = this.ov.material.uniforms; u.uFade.value = this.fade; u.uCol.value.setScalar(this.fadeCol); u.uHurt.value = Math.max(this.hurt, this.dead ? 1 : (1 - this.hp / 100) * 0.55); u.uDaze.value = this.daze * 0.55; this.ov.visible = this.fade > 0.001 || u.uStim.value > 0.01 || u.uHurt.value > 0.01 || u.uDaze.value > 0.01;
  }
  _overlay() {
    const g = new THREE.PlaneGeometry(2, 2), m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uFade: { value: 1 }, uCol: { value: new THREE.Color(0) }, uHurt: { value: 0 }, uDaze: { value: 0 }, uStim: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.0,1.0); }',
      fragmentShader: 'varying vec2 v; uniform float uFade,uHurt,uDaze,uStim; uniform vec3 uCol; void main(){ float r=length(v); float h=smoothstep(0.35,1.3,r)*uHurt; float d=uDaze*(0.55+0.45*smoothstep(0.2,1.2,r)); vec3 c=mix(vec3(0.62,0.6,0.57),vec3(0.35,0.0,0.0),clamp(h/(h+d+0.001),0.0,1.0)); float a=1.0-(1.0-h)*(1.0-d); float s=smoothstep(0.45,1.5,r)*uStim*0.75+max(0.0,uStim-0.6)*0.5; c=mix(c,vec3(0.5,0.95,0.72),s/(s+a+0.001)); a=1.0-(1.0-a)*(1.0-s); c=mix(c,uCol,uFade); a=max(a,uFade); gl_FragColor=vec4(c,a); }' });
    this.ov = new THREE.Mesh(g, m); this.ov.frustumCulled = false; this.ov.renderOrder = 1000; this.camera.add(this.ov);
  }

  // ---- What you see of yourself ----
  _body(scene) {
    this.look = { jacket: 'plain', gloves: 'plain', helmet: 'plain', jacketColor: '#4d5338', glovesColor: '#4b443c' }; this.clothMat = sculpted('us', { color: 0x4d5338 }, PAT.us); this.gloveMat = sculpted('hand', { color: 0x4b443c }, PAT.hand); this.kitMat = sculpted('us'); this.gearMat = pbr({ map: TEX.fabric.map, vertexColors: true });
    const B = body('us'), mesh = (g, m, to) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; to.add(x); return x; }; this.torso = new THREE.Group(); mesh(B.jacket, this.clothMat, this.torso); mesh(B.gear, this.kitMat, this.torso); scene.add(this.torso); Object.assign(this.parts, { up: B.up, fore: B.fore }); this.arms = [0, 1].map(() => ({ u: mesh(B.up, this.clothMat, scene), f: mesh(B.fore, this.clothMat, scene) }));
    this.hands.forEach((h, i) => { h.model = new THREE.Group(); h.hand = new Hand(i, this.gloveMat); h.model.add(h.hand.mesh); scene.add(h.model); this.parts.closed[i] = stillHand(i); });
    const sg = boxUV(merge([paint(new THREE.SphereGeometry(0.05, 12, 8), 0xb9b0a0), paint(new THREE.SphereGeometry(0.036, 10, 8).translate(0, -0.026, 0), 0x6a1512)]), 3); this.parts.stump = sg; this.stumps = [0, 1].map(() => { const m = new THREE.Mesh(sg, this.gearMat); m.visible = false; scene.add(m); return m; });
  }
  dress(look) { // look: {jacket:{color,pattern}, gloves:{...}}
    for (const [k, mat] of [['jacket', this.clothMat], ['gloves', this.gloveMat]]) { const l = look[k]; if (!l) continue; const p = l.pattern && PATTERNS[l.pattern] ? pattern(l.pattern) : null; mat.map = p; mat.color.set(p ? 0xffffff : l.color); mat.emissive.set(p && PATTERNS[l.pattern].glow ? 0xffffff : 0); mat.emissiveMap = p && PATTERNS[l.pattern].glow ? p : null; mat.emissiveIntensity = 0.4; mat.needsUpdate = true; }
  }
  showBody(v) { this.torso.visible = v; for (const a of this.arms) a.u.visible = a.f.visible = v; if (!v) for (const k of this.stumps) k.visible = false; for (const h of this.hands) h.model.visible = v; }
  _visual(dt) {
    const y = Math.atan2(-this.fwd.x, -this.fwd.z); if (Math.abs(this.fwd.y) < 0.93) this.bodyYaw += angDiff(this.bodyYaw, y) * damp(7, dt); this.torso.position.copy(this.head); this.torso.position.y -= 0.02; this.torso.rotation.y = this.bodyYaw; const back = clamp(-this.fwd.y, 0, 1) * 0.12; this.torso.position.x += Math.sin(this.bodyYaw) * back; this.torso.position.z += Math.cos(this.bodyYaw) * back; const desk = !this.input.xr;
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], s = i ? 1 : -1, p = h.showAt || h.pos, q = h.showQ || h.q; h.model.position.copy(p); h.model.quaternion.copy(q); const I = this.input.hands[i], k = damp(22, dt), H = h.held, at = h.hand.mesh.position; at.set(0, 0, 0); if (H) { const gun = H.type === 'gun'; if (gun) at.set(s * 0.004, -0.043, 0.006); h.hand.set(gun ? 'gun' : H.type === 'support' ? 'hold' : H.type === 'ext' || H.type === 'knife' || H.type === 'stim' ? 'stick' : H.type === 'binos' ? 'hold' : 'pinch', gun ? 'squeeze' : null, I.trigger, k); } else if (h.grab || h.fistOn) h.hand.set(h.fistOn ? 'fist' : 'hold', null, 0, k); else h.hand.feel(I.trigger, I.grip, k); const vis = !this.dead && (!desk || !!h.held || !!h.grab); h.model.visible = vis;
      const A = this.arms[i], sh = d1.set(s * 0.19, -0.23, 0.05).applyAxisAngle(UP, this.bodyYaw).add(this.head), wr = d2.set(0, 0, 0.08).applyQuaternion(q).add(p), l = sh.distanceTo(wr), seg = Math.max(0.29, l * 0.502), mid = f1.addVectors(sh, wr).multiplyScalar(0.5), bend = Math.sqrt(Math.max(0, seg * seg - l * l / 4)); n1.set(s * 0.55, -1, 0.25).applyAxisAngle(UP, this.bodyYaw); mv.subVectors(wr, sh).normalize(); n1.addScaledVector(mv, -n1.dot(mv)).normalize(); mid.addScaledVector(n1, bend); limb(A.u, sh, mid); limb(A.f, mid, wr); A.u.visible = A.f.visible = vis; if (this.lost?.[i]) { mid.lerpVectors(sh, mid, 0.5); limb(A.u, sh, mid); A.f.visible = h.model.visible = false; this.stumps[i].position.copy(mid); } this.stumps[i].visible = vis && !!this.lost?.[i];
    }
    this.torso.visible = !this.dead && !desk;
  }
}
const limb = (m, a, b) => { m.position.addVectors(a, b).multiplyScalar(0.5); m.quaternion.setFromRotationMatrix(m4.lookAt(a, b, UP)); m.scale.set(1, 1, a.distanceTo(b)); };
