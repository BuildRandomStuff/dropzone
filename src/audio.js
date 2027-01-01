import { clamp, clamp01, lerp, rand } from './util.js';

// All sound is synthesised: nothing to download.
export class Audio {
  constructor() { this.ctx = null; this.buf = {}; this.voices = 0; this.ring = 0; this.ringMax = 1; this.loops = {}; this.pos = { x: 0, y: 0, z: 0 }; this.volume = 0.9; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = (this.ctx = new C({ latencyHint: 'interactive' }));
    this.master = c.createDynamicsCompressor(); this.master.threshold.value = -14; this.master.ratio.value = 5; this.master.attack.value = 0.002; this.master.release.value = 0.18;
    this.out = c.createGain(); this.out.gain.value = this.volume; this.master.connect(this.out).connect(c.destination);
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.world = c.createGain(); this.world.connect(this.muffle).connect(this.master); this.ui = c.createGain(); this.ui.connect(this.out);
    this.tone = c.createOscillator(); this.tone.frequency.value = 5400; const t2 = c.createOscillator(); t2.frequency.value = 7130; this.toneGain = c.createGain(); this.toneGain.gain.value = 0;
    this.tone.connect(this.toneGain); t2.connect(this.toneGain); this.toneGain.connect(this.out); this.tone.start(); t2.start();
    this._synth();
  }

  _make(name, dur, fn, norm = 0.95) {
    const sr = 32000, n = (dur * sr) | 0, b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0); fn(d, n, sr);
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); if (m > 0) for (let i = 0; i < n; i++) d[i] *= norm / m;
    this.buf[name] = b; return b;
  }
  _loop(name, dur, fn) { // crossfaded ends so it loops cleanly
    this._make(name, dur, (d, n, sr) => { const x = (sr * 0.4) | 0, t = new Float32Array(n + x); fn(t, n + x, sr); for (let i = 0; i < n; i++) d[i] = i < x ? t[i] * (i / x) + t[n + i] * (1 - i / x) : t[i]; });
  }

  _synth() {
    const N = () => Math.random() * 2 - 1;
    const lp = (fc, sr) => { let y = 0; const f = (x, c = fc) => (y += (1 - Math.exp(-6.283 * c / sr)) * (x - y)); return f; };
    this._make('boom', 3.2, (d, n, sr) => { const a = lp(900, sr), b = lp(160, sr); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += 6.283 * (34 + 75 * Math.exp(-t * 9)) / sr; const w = N(); d[i] = Math.tanh((a(w, 350 + 5000 * Math.exp(-t * 14)) * 2.4 * Math.exp(-t * 4.2) + b(w) * 4 * Math.exp(-t * 1.6) + Math.sin(ph) * 1.5 * Math.exp(-t * 3)) * 1.7) + (Math.random() < 0.004 * Math.exp(-t * 2) ? N() * 0.4 : 0); } });
    this._make('boomFar', 3.6, (d, n, sr) => { const a = lp(170, sr), b = lp(120, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = b(a(N())) * (Math.min(1, t * 14) * Math.exp(-t * 1.5) + 0.35 * Math.exp(-Math.pow((t - 0.8) * 3, 2))); } });
    this._make('cannon', 2.4, (d, n, sr) => { const a = lp(600, sr); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += 6.283 * (42 + 90 * Math.exp(-t * 16)) / sr; d[i] = Math.tanh((a(N(), 220 + 3800 * Math.exp(-t * 20)) * 2.4 * Math.exp(-t * 3.4) + Math.sin(ph) * 1.6 * Math.exp(-t * 4.5)) * 1.9); } });
    this._make('whistle', 2.2, (d, n, sr) => { let ph = 0; const a = lp(3000, sr); for (let i = 0; i < n; i++) { const t = i / n; ph += 6.283 * lerp(1750, 520, t * t) / sr; d[i] = (Math.sin(ph) * 0.6 + Math.sin(ph * 1.5) * 0.12 + a(N()) * 0.35) * Math.pow(t, 1.4) * (1 - Math.pow(t, 30)); } });
    this._make('distGun', 0.5, (d, n, sr) => { const a = lp(700, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N(), 1100 * Math.exp(-t * 8) + 150) * (Math.exp(-t * 26) + 0.25 * Math.exp(-t * 8)); } });
    const click = (name, fr, len, amp = 1, noisy = 0.6) => this._make(name, len, (d, n, sr) => { for (const [at, f, g] of fr) { const s = (at * sr) | 0; for (let i = s; i < n; i++) { const t = (i - s) / sr; d[i] += amp * g * (Math.sin(6.283 * f * t) * (1 - noisy) + N() * noisy) * Math.exp(-t * 90) + g * 0.25 * Math.sin(6.283 * f * 2.7 * t) * Math.exp(-t * 45); } } });
    click('magOut', [[0, 900, 0.8], [0.05, 500, 0.6]], 0.2); click('magIn', [[0, 420, 0.7], [0.07, 1300, 1]], 0.25); click('rackBack', [[0, 1500, 0.6], [0.04, 800, 1]], 0.2); click('rackFwd', [[0, 700, 1], [0.03, 1800, 0.8]], 0.22);
    click('dry', [[0, 2200, 1]], 0.08); click('button', [[0, 260, 1], [0.045, 190, 0.7]], 0.15, 1, 0.45); click('pin', [[0, 3400, 0.7], [0.06, 4200, 0.9]], 0.3, 1, 0.15); click('grab', [[0, 300, 0.7], [0.03, 500, 0.4]], 0.14, 1, 0.8); click('metalHit', [[0, 2600, 1], [0.01, 3900, 0.5]], 0.3, 1, 0.2);
    this._make('slap', 0.18, (d, n, sr) => { const a = lp(900, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N(), 300 + 1500 * Math.exp(-t * 60)) * Math.exp(-t * 34); } });
    this._make('splash', 1.5, (d, n, sr) => { const a = lp(2600, sr), b = lp(500, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N()) * (Math.exp(-t * 7) + 0.35 * Math.exp(-((t - 0.55) ** 2) * 18)) + b(N()) * 1.4 * Math.exp(-t * 5); } });
    this._make('dirt', 0.35, (d, n, sr) => { const a = lp(1600, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N()) * Math.exp(-t * 20) + (Math.random() < 0.02 ? N() * 0.5 * Math.exp(-t * 9) : 0); } });
    this._make('flesh', 0.2, (d, n, sr) => { const a = lp(500, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (a(N()) * 2 + Math.sin(6.283 * 120 * t) * 0.5) * Math.exp(-t * 30); } });
    const throat = (name, dur, f0, lo, hi, wet) => this._make(name, dur, (d, n, sr) => { let ph = 0, j = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0; const a = lp(2600, sr), w = [Math.random() * 6, Math.random() * 6]; for (let i = 0; i < n; i++) { const t = i / n, s = i / sr, env = Math.min(1, t * 7) * Math.min(1, (1 - t) * 3.2); if (i % 180 === 0) j = N() * 0.16; const f = f0 * (1 + 0.22 * Math.sin(3.1 * t + w[0]) + 0.05 * Math.sin(s * 31 + w[1]) + j); ph += f / sr; if (ph > 1) ph -= 1; const pulse = (ph < 0.32 ? Math.sin(ph / 0.32 * 3.1416) : 0) * (Math.sin(s * 6.283 * f0 * 0.5) > -0.3 ? 1 : 0.35), x = pulse + N() * wet * (0.35 + 0.65 * pulse), F1 = lo + (hi - lo) * Math.sin(t * 3.1416), F2 = F1 * 2.3 + 260, r1 = Math.exp(-3.1416 * 95 / sr), r2 = Math.exp(-3.1416 * 170 / sr), o1 = x + 2 * r1 * Math.cos(6.283 * F1 / sr) * y1 - r1 * r1 * y2, o2 = x + 2 * r2 * Math.cos(6.283 * F2 / sr) * z1 - r2 * r2 * z2; y2 = y1; y1 = o1; z2 = z1; z1 = o2; d[i] = Math.tanh(a(o1 * 0.05 + o2 * 0.06) * 2.2) * env; } });
    throat('groan', 2.3, 62, 300, 520, 0.5); throat('snarl', 0.85, 96, 420, 900, 1.1);
    this._make('whiz', 0.28, (d, n, sr) => { const a = lp(4000, sr), b = lp(900, sr); for (let i = 0; i < n; i++) { const t = i / n, x = a(N(), 5200 - 3800 * t); d[i] = (x - b(x)) * Math.exp(-Math.pow((t - 0.3) * 5, 2)); } });
    this._make('whoosh', 0.5, (d, n, sr) => { const a = lp(700, sr); for (let i = 0; i < n; i++) { const t = i / n; d[i] = a(N(), 400 + 1400 * Math.sin(t * 3.14)) * Math.sin(t * 3.14); } });
    this._make('rocket', 1.6, (d, n, sr) => { const a = lp(1500, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N(), 600 + 2600 * Math.exp(-t * 3)) * Math.exp(-t * 2.2); } });
    this._make('steam', 1.3, (d, n, sr) => { const a = lp(2500, sr); for (let i = 0; i < n; i++) { const t = i / sr, w = N(); d[i] = (w - a(w)) * Math.exp(-t * 2.4); } });
    this._make('chute', 1.3, (d, n, sr) => { const a = lp(900, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N(), 400 + 2500 * Math.exp(-Math.pow((t - 0.25) * 7, 2))) * (Math.min(1, t * 6) * Math.exp(-t * 2.4)) * (1 + 0.5 * Math.sin(t * 90)); } });
    this._make('thunder', 5, (d, n, sr) => { const a = lp(260, sr); let g = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (Math.random() < 0.0006) g = rand(0.3, 1); g *= 0.99993; d[i] = a(N(), 90 + 500 * Math.exp(-t * 3)) * (g + 0.4 * Math.exp(-t)) * Math.min(1, t * 20) * Math.exp(-t * 0.5); } });
    this._make('heart', 0.42, (d, n, sr) => { const a = lp(130, sr); for (let i = 0; i < n; i++) { const t = i / sr, q = t - 0.17, th = (k, g) => (k > 0 ? g * Math.sin(6.283 * (62 - 60 * k) * k) * Math.exp(-k * 26) * Math.min(1, k * 260) : 0); d[i] = a(th(t, 1) + th(q, 0.72)) + a(N()) * 0.02 * Math.exp(-t * 20); } });
    this._loop('breath', 2.8, (d, n, sr) => { const a = lp(1500, sr), b = lp(420, sr); for (let i = 0; i < n; i++) { const t = (i / sr % 1.4) / 1.4, e = t < 0.42 ? Math.sin(t / 0.42 * 3.14) ** 1.4 * 0.75 : t > 0.5 && t < 0.95 ? Math.sin((t - 0.5) / 0.45 * 3.14) ** 1.2 : 0, x = a(N(), t < 0.45 ? 2100 : 1100); d[i] = (x - b(x)) * e; } });
    this._make('beep', 0.11, (d, n, sr) => { const a = lp(900, sr); for (let i = 0; i < n; i++) { const t = i / n; d[i] = a(Math.sign(Math.sin(6.283 * 410 * i / sr)) + N() * 0.3) * Math.sin(t * 3.14); } });
    this._make('clank', 0.28, (d, n, sr) => { const a = lp(1500, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N()) * Math.exp(-t * 38) * 1.6 + (Math.sin(6.283 * 212 * t) + 0.6 * Math.sin(6.283 * 547 * t) + 0.35 * Math.sin(6.283 * 1130 * t)) * Math.exp(-t * 22) * 0.5 + Math.sin(6.283 * 70 * t) * Math.exp(-t * 26); } });
    this._make('powerdown', 1.1, (d, n, sr) => { let p = 0; const a = lp(1800, sr); for (let i = 0; i < n; i++) { const t = i / n; p += 6.283 * (620 * Math.exp(-t * 3.4) + 30) / sr; d[i] = a(Math.sign(Math.sin(p)) * 0.5 + Math.sin(p * 0.5) + N() * 0.15) * (1 - t) * (Math.random() < t * 0.5 ? 0.2 : 1); } });
    this._make('drone', 0.6, (d, n, sr) => { let p = 0, q = 0; const a = lp(1700, sr); for (let i = 0; i < n; i++) { const t = i / n; p += 6.283 * 172 / sr; q += 6.283 * 181 / sr; d[i] = a(Math.sign(Math.sin(p)) * 0.5 + Math.sign(Math.sin(q)) * 0.5 + N() * 0.25) * Math.sin(t * 3.14); } });
    // Coins: a dull metal tick, never a chime
    this._make('coin', 0.16, (d, n, sr) => { const a = lp(1400, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N()) * Math.exp(-t * 70) * 1.5 + (Math.sin(6.283 * 183 * t) + 0.5 * Math.sin(6.283 * 411 * t)) * Math.exp(-t * 38) * 0.5; } });
    // Something went your way: a heavy drum and a low, cold swell. Something went wrong: the same drum under two notes that grind
    const grim = (name, fs, len) => this._make(name, len, (d, n, sr) => { const a = lp(700, sr), b = lp(420, sr), ph = fs.map(() => 0); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += 6.283 * (38 + 46 * Math.exp(-t * 18)) / sr; let v = 0; fs.forEach((f, k) => { ph[k] += f * (1 + 0.0016 * Math.sin(t * 9 + k)) / sr; v += (ph[k] % 1) * 2 - 1; }); d[i] = Math.tanh(Math.sin(p) * 1.5 * Math.exp(-t * 5.5) + a(N()) * 1.1 * Math.exp(-t * 20)) + b(v, 160 + 520 * Math.exp(-((t - 0.3) ** 2) * 9)) * 0.5 * Math.min(1, t * 5) * Math.pow(1 - i / n, 1.6); } });
    grim('good', [73.4, 110, 146.8], 1.7); grim('bad', [69.3, 73.4, 98], 1.5);
    this._make('hit', 0.07, (d, n, sr) => { const a = lp(1500, sr); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = a(N()) * Math.exp(-t * 90) * 1.6 + Math.sin(6.283 * 210 * t) * Math.exp(-t * 60) * 0.7; } });
    this._make('radio', 0.35, (d, n, sr) => { const a = lp(2200, sr); for (let i = 0; i < n; i++) { const t = i / sr, w = N(); d[i] = (w - a(w)) * 0.5 * (t < 0.06 || t > 0.28 ? 1 : 0.25) + (t > 0.05 && t < 0.12 ? Math.sin(6.283 * 640 * t) * 0.3 : 0); } });
    this._make('horn', 1.3, (d, n, sr) => { let p = 0, q = 0; const a = lp(900, sr); for (let i = 0; i < n; i++) { const t = i / sr; p += 6.283 * 116.5 / sr; q += 6.283 * 138.6 / sr; d[i] = a(Math.tanh(Math.sin(p) * 3) + Math.tanh(Math.sin(q) * 3) + N() * 0.12) * 0.36 * Math.min(1, t * 14) * Math.min(1, (1.3 - t) * 5); } });
    this._loop('wind', 4, (d, n, sr) => { const a = lp(500, sr), b = lp(90, sr); for (let i = 0; i < n; i++) { const t = i / sr, w = N(); d[i] = a(w, 420 + 260 * Math.sin(t * 1.57)) - b(w) * 0.4; } });
    this._loop('rain', 3, (d, n, sr) => { const a = lp(5200, sr), b = lp(700, sr); for (let i = 0; i < n; i++) { const w = a(N()); d[i] = (w - b(w)) * 0.5 + (Math.random() < 0.004 ? N() : 0); } });
    this._loop('prop', 2, (d, n, sr) => { const a = lp(260, sr); let p = 0, q = 0; for (let i = 0; i < n; i++) { p += 6.283 * 46 / sr; q += 6.283 * 92.5 / sr; d[i] = Math.tanh(Math.sin(p) * 1.3 + Math.sin(q) * 0.6 + a(N()) * 1.6) * (0.8 + 0.2 * Math.sin(p * 0.25)); } });
    this._loop('siren', 4, (d, n, sr) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / sr, f = 420 + 260 * (0.5 - 0.5 * Math.cos(t * 1.5708)); p += 6.283 * f / sr; d[i] = Math.tanh(Math.sin(p) * 1.6 + Math.sin(p * 2) * 0.5) * 0.8; } });
    this._loop('engine', 1.5, (d, n, sr) => { const a = lp(320, sr); let p = 0; for (let i = 0; i < n; i++) { p += 6.283 * 30 / sr; d[i] = Math.tanh((Math.sin(p) + Math.sin(p * 2.01) * 0.6 + Math.sin(p * 3) * 0.4) * 1.3 + a(N()) * 1.8); } });
    this._loop('fire', 3, (d, n, sr) => { const a = lp(600, sr); for (let i = 0; i < n; i++) d[i] = a(N()) * 0.6 + (Math.random() < 0.0012 ? N() * 1.4 : 0); });
    // Always there under a battle, very quiet: low notes that never settle
    this._loop('dread', 14, (d, n, sr) => { const a = lp(240, sr), w = lp(300, sr), f = [55, 58.3, 82.4, 110.4], ph = f.map(() => 0); for (let i = 0; i < n; i++) { const t = i / sr; let v = 0; f.forEach((h, k) => { ph[k] += h / sr; v += ((ph[k] % 1) * 2 - 1) * (0.5 + 0.5 * Math.sin(t * (0.45 + k * 0.17) + k * 2)); }); d[i] = a(v, 150 + 110 * Math.sin(t * 0.45)) + w(N()) * 0.25; } });
    this._loop('battle', 9, (d, n, sr) => { // distant rumble of a whole front
      const a = lp(130, sr); for (let i = 0; i < n; i++) d[i] = a(N()) * 0.35;
      for (let k = 0; k < 14; k++) { const s = (Math.random() * (n - sr * 1.6)) | 0, f = lp(rand(90, 220), sr), g = rand(0.8, 3); for (let i = 0; i < sr * 1.5; i++) d[s + i] += f(N()) * g * Math.exp(-i / sr * 3.2) * Math.min(1, i / 900); }
      for (let k = 0; k < 11; k++) { const s = (Math.random() * (n - sr)) | 0, c = 3 + (Math.random() * 9 | 0), g = rand(0.12, 0.4), gap = rand(0.07, 0.12) * sr; for (let j = 0; j < c; j++) { const f = lp(650, sr), o = (s + j * gap) | 0; for (let i = 0; i < 1800 && o + i < n; i++) d[o + i] += f(N()) * g * Math.exp(-i / 420); } }
    });
  }

  gunBuffer(def) {
    const k = 'gun_' + def.id; if (this.buf[k]) return k; const s = def.snd, N = () => Math.random() * 2 - 1;
    this._make(k, s.len * 3.2 + 0.15, (d, n, sr) => {
      let y = 0, z = 0, ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = N(), fc = 350 + s.f * 5 * Math.exp(-t * 26 / (s.len * 4)); y += (1 - Math.exp(-6.283 * fc / sr)) * (w - y); z += 0.05 * (w - z);
        ph += 6.283 * (s.low + s.low * 2.2 * Math.exp(-t * 45)) / sr;
        d[i] = Math.tanh((y * 2.6 * Math.exp(-t / (s.len * 0.32)) + z * 2.2 * Math.exp(-t / s.len) + Math.sin(ph) * 1.5 * Math.exp(-t / (s.len * 0.42)) + (t < 0.003 ? w * 1.5 : 0)) * 2.1);
      }
    });
    return k;
  }

  /** opts: pos {x,y,z}, gain, rate, delay, ref (metres at full volume), ui */
  play(name, o = {}) {
    if (!this.ctx || !this.buf[name] || this.voices > 40) return null;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf[name]; s.playbackRate.value = o.rate || 1;
    let gain = o.gain ?? 1, delay = o.delay || 0, pan = null;
    if (o.pos) {
      const d = Math.hypot(o.pos.x - this.pos.x, o.pos.y - this.pos.y, o.pos.z - this.pos.z), ref = o.ref || 8;
      gain *= ref / (ref + Math.max(0, d - ref * 0.5)); if (gain < 0.008) return null;
      if (o.travel) delay += d / 340;
      pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'linear'; pan.rolloffFactor = 0;
      pan.positionX.value = o.pos.x; pan.positionY.value = o.pos.y; pan.positionZ.value = o.pos.z;
    }
    g.gain.value = gain; s.connect(g); const bus = o.ui ? this.ui : this.world; if (pan) g.connect(pan).connect(bus); else g.connect(bus);
    this.voices++; s.onended = () => { this.voices--; g.disconnect(); if (pan) pan.disconnect(); }; s.start(c.currentTime + delay); return s;
  }

  loop(key, name, gain, o = {}) { // creates or updates a looping sound; gain 0 fades it out
    if (!this.ctx) return; let l = this.loops[key];
    if (!l) {
      if (gain <= 0.001) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[name]; s.loop = true; g.gain.value = 0; s.connect(g);
      l = this.loops[key] = { s, g, p: null }; if (o.pos) { l.p = this.ctx.createPanner(); l.p.panningModel = 'equalpower'; l.p.rolloffFactor = 0; g.connect(l.p).connect(this.world); } else g.connect(o.ui ? this.ui : this.world); s.start();
    }
    if (o.pos && l.p) { l.p.positionX.value = o.pos.x; l.p.positionY.value = o.pos.y; l.p.positionZ.value = o.pos.z; const d = Math.hypot(o.pos.x - this.pos.x, o.pos.y - this.pos.y, o.pos.z - this.pos.z), r = o.ref || 10; gain *= r / (r + d); }
    l.g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.12); if (o.rate) l.s.playbackRate.setTargetAtTime(o.rate, this.ctx.currentTime, 0.1);
    if (gain <= 0.0001) { const x = l; delete this.loops[key]; x.s.stop(this.ctx.currentTime + 0.8); }
  }
  stopLoops() { for (const k of Object.keys(this.loops)) this.loop(k, '', 0); }

  /** Deafen for `sec` seconds; hearing creeps back over the last part. */
  deafen(sec) { if (sec > this.ring) { this.ring = this.ringMax = sec; } }
  get deaf() { return this.ring > 0 ? clamp01(this.ring / Math.max(4, this.ringMax * 0.6)) : 0; }

  update(dt, cam, fwd, up) {
    if (this.ring > 0) this.ring = Math.max(0, this.ring - dt);
    if (!this.ctx) return; const t = this.ctx.currentTime, L = this.ctx.listener, d = this.deaf; this.pos.x = cam.x; this.pos.y = cam.y; this.pos.z = cam.z;
    if (L.positionX) { L.positionX.value = cam.x; L.positionY.value = cam.y; L.positionZ.value = cam.z; L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z; } else { L.setPosition(cam.x, cam.y, cam.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
    this.muffle.frequency.setTargetAtTime(d > 0 ? 180 + 9000 * Math.pow(1 - d, 3) : 20000, t, 0.03); this.world.gain.setTargetAtTime(1 - 0.97 * clamp(d * 1.2, 0, 1), t, 0.03); this.toneGain.gain.setTargetAtTime(d * 0.035, t, 0.05);
  }
}
