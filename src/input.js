import * as THREE from 'three';
import { clamp } from './util.js';

const hand = () => ({ active: false, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), trigger: 0, grip: 0, a: false, b: false, sx: 0, sy: 0, stick: false, p: {}, down: {}, up: {}, src: null });

/** One shape for both headset controllers and mouse + keyboard, so the game never asks which it is. */
export class Input {
  constructor(renderer, dom) {
    this.renderer = renderer; this.hands = [hand(), hand()]; this.head = { pos: new THREE.Vector3(0, 1.6, 0), quat: new THREE.Quaternion() }; this.xr = false; this.keys = {}; this.pressed = {}; this.look = { x: 0, y: 0 }; this.mouse = [0, 0, 0]; this.locked = false; this.dom = dom;
    addEventListener('keydown', (e) => { if (!e.repeat) this.pressed[e.code] = true; this.keys[e.code] = true; if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); }); addEventListener('keyup', (e) => { this.keys[e.code] = false; }); addEventListener('blur', () => { this.keys = {}; this.mouse = [0, 0, 0]; });
    dom.addEventListener('mousedown', (e) => { if (this.locked) this.mouse[e.button] = 1; else if (!this.xr) dom.requestPointerLock?.()?.catch?.(() => {}); }); addEventListener('mouseup', (e) => { this.mouse[e.button] = 0; }); addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === dom; }); addEventListener('mousemove', (e) => { if (this.locked) { const k = 0.0022 * (this.sens ?? 1); this.look.x -= e.movementX * k; this.look.y = clamp(this.look.y - e.movementY * k, -1.5, 1.5); } });
  }
  _edges(h) { const n = { trigger: h.trigger > 0.55, grip: h.grip > 0.5, a: h.a, b: h.b, stick: h.stick }; for (const k in n) { h.down[k] = n[k] && !h.p[k]; h.up[k] = !n[k] && h.p[k]; h.p[k] = n[k]; } }
  poll(frame) {
    this.xr = !!(this.renderer.xr.isPresenting && frame);
    if (this.xr) {
      const ref = this.renderer.xr.getReferenceSpace(), vp = frame.getViewerPose(ref); if (vp) { const p = vp.transform.position, o = vp.transform.orientation; this.head.pos.set(p.x, p.y, p.z); this.head.quat.set(o.x, o.y, o.z, o.w); }
      for (const h of this.hands) h.active = false;
      for (const s of frame.session.inputSources) {
        if (!s.gripSpace || !s.gamepad || (s.handedness !== 'left' && s.handedness !== 'right')) continue; const h = this.hands[s.handedness === 'left' ? 0 : 1], g = frame.getPose(s.gripSpace, ref), r = frame.getPose(s.targetRaySpace, ref); if (!g || !r) continue;
        h.active = true; h.src = s; h.pos.copy(g.transform.position); const o = r.transform.orientation; h.quat.set(o.x, o.y, o.z, o.w); const b = s.gamepad.buttons, a = s.gamepad.axes; h.trigger = b[0]?.value || 0; h.grip = b[1]?.value || 0; h.stick = !!b[3]?.pressed; h.a = !!b[4]?.pressed; h.b = !!b[5]?.pressed; h.sx = a[2] || 0; h.sy = a[3] || 0;
      }
    } else { this.head.pos.set(0, 1.6, 0); this.head.quat.setFromEuler(EU.set(this.look.y, this.look.x, 0, 'YXZ')); for (const h of this.hands) h.active = false; }
    if (this.off) for (const i of [0, 1]) if (this.off[i]) { const h = this.hands[i]; h.grip = h.trigger = 0; if (!i) h.b = false; } // that arm is gone
    for (const h of this.hands) this._edges(h);
  }
  key(c) { return !!this.keys[c]; }
  hit(c) { return !!this.pressed[c]; }
  end() { this.pressed = {}; }
  buzz(i, power = 0.4, ms = 30) { const g = this.hands[i]?.src?.gamepad; if (this.xr && g) { const a = g.hapticActuators?.[0]; try { if (a?.pulse) a.pulse(clamp(power, 0, 1), ms); else g.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(power, 0, 1), weakMagnitude: clamp(power, 0, 1) }); } catch { /* controller has no motor */ } } }
}
const EU = new THREE.Euler();
