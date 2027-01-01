import * as THREE from 'three';
import { cbox, merge, paint, boxUV } from './geo.js';
import { TEX, Screen } from './textures.js';
import { FONT, Panel, AMB, INK, DIM } from './ui.js';
import { V, clamp, damp, pick, rand } from './util.js';

// Something new every minute or two: crates, aces, officers, a hill to hold, a charge to beat. Kill streaks call in help.
// The host picks and judges. Guests are told how it starts, how it goes and how it ends.
const a = V(), b = V(), COL = { drop: 0x6fd0ff, hill: 0xffc04a, ace: 0xff5a3a, officer: 0xff5a3a, rush: 0xff8a3a }, r1 = (v) => Math.round(v * 10) / 10;
export const KINDS = {
  drop: { name: 'SUPPLY DROP', sub: 'First to touch the crate gets what is inside', T: 85, pay: 25 },
  hill: { name: 'HOLD THE GROUND', sub: 'Stand in the ring for 20 seconds', T: 100, pay: 60 },
  ace: { name: 'ENEMY ACE', sub: 'Shoot down the marked fighter', T: 110, pay: 80 },
  officer: { name: 'ENEMY OFFICER', sub: 'Take out the marked soldier', T: 85, pay: 50 },
  rush: { name: 'THEY ARE CHARGING', sub: 'Your squad must drop 10 of them', T: 60, pay: 60 },
};
const LOOT = { double: ['DOUBLE DAMAGE', 'For 40 seconds', 40], armour: ['ARMOUR PLATES', 'You take half damage for 60 seconds', 60], rockets: ['FULL AMMO', 'Rockets, flares and grenades are topped up', 0], coins: ['PAY CHEST', '75 coins', 0] };
const STREAK = [[3, 'RECON', 'Enemies are marked for 20 seconds'], [5, 'ARTILLERY', 'Your guns are firing on them'], [8, 'AIR STRIKE', 'Help is on the way from above'], [12, 'JUGGERNAUT', 'Half damage taken, double damage given, one minute']];
export const RANKS = [['RECRUIT', 0], ['PRIVATE', 100], ['CORPORAL', 300], ['SERGEANT', 700], ['STAFF SERGEANT', 1300], ['LIEUTENANT', 2200], ['CAPTAIN', 3500], ['MAJOR', 5500], ['COLONEL', 8000], ['GENERAL', 12000], ['LEGEND', 20000]];
export const rankOf = (xp) => { let k = 0; while (k < RANKS.length - 1 && xp >= RANKS[k + 1][1]) k++; return k; };
const MEDALS = [['UNTOUCHED', 'Ten kills without dying', (s) => s.kills >= 10 && !s.deaths], ['UNSTOPPABLE', 'Eight kills in one life', (s) => s.best >= 8], ['SHARPSHOOTER', 'Eight headshots', (s) => s.heads >= 8], ['LONG SHOT', 'A kill from 120 metres', (s) => s.far >= 120], ['DEAD EYE', 'Half your shots hit', (s) => s.shots >= 40 && s.hits / s.shots >= 0.5], ['FIGHTER ACE', 'Two planes shot down', (s) => s.planes >= 2], ['HERO', 'Two battle events won', (s) => s.events >= 2], ['ROAD HOG', 'Three kills with a vehicle', (s) => s.ride >= 3], ['OLD SCHOOL', 'A knife kill', (s) => s.knife >= 1]];
const fresh = () => ({ kills: 0, heads: 0, deaths: 0, best: 0, far: 0, shots: 0, hits: 0, planes: 0, events: 0, ride: 0, knife: 0, coins: 0, xp: 0, t: 0 });

export class Events {
  constructor(g) {
    this.g = g; this.stats = fresh(); this.streak = 0; this.perk = {}; this.E = null; this.root = new THREE.Group(); this.root.visible = false; g.scene.add(this.root);
    const grad = new THREE.CylinderGeometry(0.5, 0.5, 90, 20, 1, true).translate(0, 45, 0), A = new Float32Array(grad.attributes.position.count * 3); for (let i = 0; i < A.length; i += 3) { const k = grad.attributes.position.getY(i / 3) > 1 ? 0 : 1; A[i] = A[i + 1] = A[i + 2] = k; } grad.setAttribute('color', new THREE.BufferAttribute(A, 3));
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }); this.beam = new THREE.Mesh(grad, this.mat); this.beam.frustumCulled = false;
    this.ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.5, 48, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
    this.tag = new Screen(512, 160, null); this.tagM = new THREE.Mesh(new THREE.PlaneGeometry(1, 160 / 512), new THREE.MeshBasicMaterial({ map: this.tag.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); this.tagM.renderOrder = 690; this.tagM.frustumCulled = false; this.root.add(this.beam, this.ring, this.tagM); this._crate();
    this.panel = new Panel(g, 1000, 680, 1.02, (c, s) => this.R && this._draw(c, s)); this.panel.root.position.set(0, 0.84, -4.0); this.panel.root.visible = false; g.plane.group.add(this.panel.root);
  }
  _crate() {
    const W = 0x7c6a3e, D = 0x4b4f38, l = [paint(cbox(1, 0.8, 1, 0.03).translate(0, 0.42, 0), W)]; for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) l.push(paint(cbox(0.1, 0.86, 0.1, 0.01).translate(x, 0.43, z), D)); for (const y of [0.06, 0.8]) for (const k of [-0.5, 0.5]) l.push(paint(cbox(1.08, 0.1, 0.06, 0.01).translate(0, y, k), D), paint(cbox(0.06, 0.1, 1.08, 0.01).translate(k, y, 0), D)); l.push(paint(cbox(0.5, 0.02, 0.5, 0.004).translate(0, 0.835, 0), 0xd8b34a));
    this.crate = new THREE.Mesh(boxUV(merge(l), 1.2), new THREE.MeshStandardMaterial({ map: TEX.wood?.map, vertexColors: true, roughness: 0.75 })); this.crate.castShadow = true; const c = new THREE.SphereGeometry(2.6, 20, 7, 0, 6.283, 0, 1.15).scale(1, 0.75, 1).translate(0, 2.6, 0); this.canopy = new THREE.Mesh(c, new THREE.MeshStandardMaterial({ map: TEX.fabric.map, color: 0xd2793a, side: THREE.DoubleSide, roughness: 0.9 })); const L = []; for (let i = 0; i < 10; i++) { const k = i / 10 * 6.283; L.push(Math.cos(k) * 2.35, 3.4, Math.sin(k) * 2.35, 0, 0.85, 0); } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); this.canopy.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xbdb49a }))); this.crate.add(this.canopy); this.crate.visible = false; this.g.scene.add(this.crate);
  }
  /** A new battle. */
  start(M) { this.map = M; this.stats = fresh(); this.streak = 0; this.perk = {}; this.next = rand(38, 55); this.last = ''; this.party = 0; this.coin0 = this.g.save.d.coins; this._off(); }
  clear() { this._off(); this.map = null; this.perk = {}; this.party = 0; }
  _off() { if (this.E?.s) this.E.s.officer = false; if (this.E?.f) this.E.f.ace = false; this.E = null; this.root.visible = this.crate.visible = false; }

  // ---- Picking and judging (host) ----
  /** An open piece of ground between the lines that you can walk to and that a crate can fall on. */
  _spot() {
    const M = this.map, W = M.world; for (let i = 0; i < 60; i++) { let x, z, y; if (M.mid?.length) { const k = pick(M.mid); x = k.x + rand(-1, 1); z = k.z + rand(-1, 1); y = k.y; } else { x = rand(-62, 62); z = rand(-22, 22); y = M.height(x, z); } if (M.wet?.(x, z)) continue; if (!M.mid?.length) { if (M.terrain.trench(x, z).d < 3) continue; if (!W.clear(a.set(x, y + 0.9, z), b.set(x, y + 60, z), 0.3)) continue; if ([[2, 0], [-2, 0], [0, 2], [0, -2]].some(([u, v]) => Math.abs(M.height(x + u, z + v) - y) > 0.9)) continue; } return V(x, y, z); } return null;
  }
  _can(k) { const g = this.g, pvp = g.mode === 'pvp', foes = !g.test && !pvp; if (k === 'ace') return foes && g.stations.some((s) => s.kind === 'aijet' && s.team === 1 && !s.dead); if (k === 'officer' || k === 'rush') return foes && g.army.list.filter((s) => s.team === 1 && !s.dead).length > 4; return true; }
  begin(k, o = {}) {
    const g = this.g, K = KINDS[k]; if (!this.map || this.E || !this._can(k)) return false; const E = { k, t: K.T, T: K.T, p: V(), n: [0, 0], ...o };
    if (k === 'drop' || k === 'hill') { const p = this._spot(); if (!p) return false; E.p.copy(p); E.air = k === 'drop' ? 16 : 0; E.loot = pick(Object.keys(LOOT)); }
    if (k === 'ace') { const L = g.stations.filter((s) => s.kind === 'aijet' && s.team === 1 && !s.dead); E.f = pick(L); E.f.ace = true; E.f.hp = E.f.max * 2; E.f.hunt = 1; E.i = E.f.nid; }
    if (k === 'officer') { const L = g.army.list.filter((s) => s.team === 1 && !s.dead && !s.ride && !s.K && s.role !== 'raider'); E.s = pick(L); E.s.hp = 180; E.s.officer = true; E.i = g.army.list.indexOf(E.s); }
    if (k === 'rush') this.charge(1); this.E = E; this.last = k; this._show(); g.net.tell('ev', { a: 'go', k, p: [r1(E.p.x), r1(E.p.y), r1(E.p.z)], i: E.i, l: E.loot, s: r1(E.t), h: E.air }); return true;
  }
  /** Everybody on that side goes over the top at once. */
  charge(team) { const g = this.g; if (g.net.guest || g.test) return; let n = 0; for (const s of g.army.list) { if (s.team !== team || s.dead || s.ride || s.role === 'raider' || s.role === 'free' || (s.role === 'guard' && n > 2)) continue; if (s.spot?.busy === s) s.spot.busy = null; s.spot = null; s.role = 'assault'; s.stage = 1; s.at = false; s.path = null; s.goal = null; s.free = true; s.wait = rand(0, 3); s.crouchTo = 0; const P = g.targets(team)[0]; s.lane = clamp((P ? P.head.x : 0) + rand(-35, 35), -95, 95); n++; } g.audio.play('horn', { gain: 0.8, rate: 0.72, ui: true }); }
  /** The last minute of a win is the hardest: they throw everything at you. */
  lastStand(team) { const g = this.g; if (g.test || g.net.guest || (g.mode === 'pvp' && !g.bots)) return; this._end(-1, true); this.next = 60; this.charge(1 - team); g.net.tell('say', { a: 'LAST STAND', s: 4, b: true, c: 'They are throwing everything at you' }); g.say('LAST STAND', 4, true, 'They are throwing everything at you'); }
  _judge(dt) {
    const g = this.g, E = this.E, hum = g._humans(); E.t -= dt;
    if (E.k === 'drop') { if (E.air > 0) { E.air -= dt; return; } for (const p of hum) if (Math.hypot(p.head.x - E.p.x, p.head.z - E.p.z) < 1.9 && Math.abs(p.head.y - E.p.y) < 2.6) { this._end(p.team, false, p === g.player ? g.net.me : p.pid); return; } }
    if (E.k === 'hill') {
      const inn = (p) => Math.hypot(p.x - E.p.x, p.z - E.p.z) < 8 && Math.abs(p.y - E.p.y) < 5, h = [0, 0], s = [0, 0]; for (const p of hum) if (inn(p.head)) h[p.team]++; for (const k of g.army.list) if (!k.dead && inn(k.pos)) s[k.team]++; const pvp = g.mode === 'pvp'; for (let t = 0; t < 2; t++) { const own = h[t] || (s[t] && (pvp || t === 1)); if (own && !h[1 - t] && !(s[1 - t] && h[t] === 0) && s[1 - t] < 3) E.n[t] += dt * (pvp || t === 0 ? 1 : 0.5); } E.busy = h[0] && s[1] >= 3; for (let t = 0; t < 2; t++) if (E.n[t] >= 20) { this._end(t); return; }
      if ((E.send = (E.send || 0) - dt) < 0) { E.send = 9; for (let t = 0; t < 2; t++) { const L = g.army.list.filter((k) => k.team === t && !k.dead && !k.ride && k.role !== 'guard' && k.role !== 'raider' && Math.abs(k.pos.z - E.p.z) < 95).sort((x, y) => x.pos.distanceToSquared(E.p) - y.pos.distanceToSquared(E.p)).slice(0, t && !pvp ? 4 : 2); for (const k of L) { k.role = 'assault'; k.stage = 1; k.at = false; k.path = null; k.free = true; k.goal = { x: E.p.x + rand(-5, 5), z: E.p.z + rand(-5, 5) }; } } }
    }
    if (E.k === 'ace' && E.f.dead) { this._end(0); return; } if (E.k === 'officer' && E.s.dead) { this._end(0); return; } if (E.k === 'rush' && E.n[0] >= 10) { this._end(0); return; } if (E.t <= 0) { this._end(E.k === 'rush' ? 1 : -1); return; }
    if ((E.tx = (E.tx || 0) - dt) < 0) { E.tx = 0.5; g.net.tell('ev', { a: 'up', s: r1(E.t), n: E.n.map(r1), z: E.busy ? 1 : 0 }, true); }
  }
  /** w is the winning side, or -1 for nobody. */
  _end(w, quiet, pid) { const E = this.E; if (!E) return; this.g.net.tell('ev', { a: 'end', k: E.k, w, q: quiet ? 1 : 0, o: pid, l: E.loot }); this._done(E, w, quiet, pid); }
  _done(E, w, quiet, pid) {
    const g = this.g, K = KINDS[E.k], me = w === g.team, mine = E.k === 'drop' ? me && pid === g.net.me : me; this.next = rand(60, 95); const p = E.p.clone(); this._off(); if (quiet) return;
    if (me) { g.audio.play('good', { gain: 0.9, ui: true }); this.stats.events++; g.save.progress('event'); this.xp(50); if (E.k === 'drop') { if (mine) this.loot(E.loot); else g.say('Your squad got the crate', 3); g.save.add(mine ? K.pay : 10, 'Supply drop'); } else { g.say({ hill: 'GROUND HELD', ace: 'ACE DOWN', officer: 'OFFICER DOWN', rush: 'CHARGE BROKEN' }[E.k], 3.6, true, 'Plus ' + K.pay + ' coins' + (E.k === 'hill' ? '. Your guns fire on their line' : '')); g.save.d.coins += K.pay; g.save.write(); g.save.emit('change'); g.audio.play('coin', { gain: 0.5, ui: true }); } if (E.k === 'hill' && !g.net.guest) g.callFire(V(p.x, 0, p.z - 70 * g.sg), w); if (E.k === 'officer') g.markT = g.time + 15; }
    else if (w >= 0) { g.audio.play('bad', { gain: 0.6, ui: true }); g.say({ drop: 'They got the crate', hill: 'They took the ground', rush: 'They broke through' }[E.k] || 'Too late', 3.4); if (E.k === 'hill' && !g.net.guest) g.callFire(V(p.x, 0, p.z + 70 * (w ? 1 : -1)), w); } else g.say(E.k === 'drop' ? 'The crate is gone' : E.k === 'hill' ? 'Nobody held the ground' : 'They got away', 2.6);
  }
  loot(k) { const g = this.g, L = LOOT[k] || LOOT.coins; g.say(L[0], 4, true, L[1]); if (k === 'double') this.perk.double = L[2]; else if (k === 'armour') this.perk.armour = L[2]; else if (k === 'rockets') { g.weapons.resupply(); } else g.save.add(75); }
  /** From the host. */
  net(m) {
    if (!this.map) return; const g = this.g; if (m.a === 'go' && KINDS[m.k]) { this._off(); const E = (this.E = { k: m.k, t: +m.s, T: KINDS[m.k].T, p: V(+m.p[0], +m.p[1], +m.p[2]), n: [0, 0], i: m.i, loot: m.l, air: +m.h || 0 }); if (m.k === 'ace') E.f = g.stations[m.i]; if (m.k === 'officer') E.s = g.army.list[m.i]; if (E.s) E.s.officer = true; this._show(); } else if (m.a === 'up' && this.E) { this.E.t = +m.s; this.E.n = [+m.n[0] || 0, +m.n[1] || 0]; this.E.busy = !!m.z; } else if (m.a === 'end') { const E = this.E || { k: m.k, p: V(), n: [0, 0] }; if (KINDS[m.k]) { E.k = m.k; E.loot = m.l; this._done(E, m.w, !!m.q, m.o); } }
  }

  // ---- Seeing it ----
  _show() {
    const E = this.E, K = KINDS[E.k], g = this.g; g.say(K.name, 4.2, true, K.sub); g.audio.play('radio', { gain: 0.7, ui: true }); const c = new THREE.Color(COL[E.k]); this.mat.color.copy(c); this.ring.material.color.copy(c); this.ring.visible = E.k === 'hill'; this.ring.scale.set(8, 1, 8); this.root.visible = E.k !== 'rush'; this.crate.visible = E.k === 'drop'; this.canopy.visible = true; const t = this.tag.g; t.clearRect(0, 0, 512, 160); t.textAlign = 'center'; t.lineJoin = 'round'; t.font = `700 58px ${FONT}`; t.lineWidth = 12; t.strokeStyle = 'rgba(8,9,6,.9)'; const s = { drop: 'SUPPLIES', hill: 'HOLD HERE', ace: 'ACE', officer: 'OFFICER', rush: '' }[E.k]; t.strokeText(s, 256, 70); t.fillStyle = '#' + c.getHexString(); t.fillText(s, 256, 70); t.beginPath(); t.moveTo(226, 96); t.lineTo(286, 96); t.lineTo(256, 138); t.closePath(); t.stroke(); t.fill(); this.tag.tex.needsUpdate = true;
  }
  /** One line for the wrist and the desktop screen. */
  brief() { const E = this.E; if (!E) return null; const K = KINDS[E.k], t = Math.ceil(E.t) + 's', me = this.g.team; return [K.name + '  ' + t, E.k === 'rush' ? `${Math.floor(E.n[0])} of 10 down` : E.k === 'hill' ? (E.busy ? 'Too many enemies inside. Clear them out' : `Held ${Math.floor(E.n[me])} of 20 seconds, they have ${Math.floor(E.n[1 - me])}`) : K.sub]; }
  update(dt) {
    const g = this.g, P = g.player, F = g.fx, ph = g.phase; for (const k in this.perk) if ((this.perk[k] -= dt) <= 0) { delete this.perk[k]; g.say(k === 'double' ? 'Double damage is over' : 'Your armour is worn out', 2); } if (this.party > 0) this._party(dt); if (!this.map || ph !== 'war') { this.root.visible = this.crate.visible = false; if (ph === 'war' || ph === 'drop') return; if (this.E && ph !== 'war') return; return; }
    this.stats.t += dt; const ob = g.objective?.stage; if (!g.net.guest) { if (this.E) this._judge(dt); else if (['steal', 'count'].includes(ob) && (this.next -= dt) < 0) { const L = ['drop', 'hill', 'ace', 'officer', 'rush', 'drop'].filter((k) => k !== this.last && this._can(k)); this.next = 20; if (L.length) this.begin(pick(L)); } } else if (this.E) { this.E.t -= dt; if (this.E.air > 0) this.E.air -= dt; }
    const E = this.E; if (!E) return; const at = a.copy(E.p); if (E.k === 'ace' && E.f) at.copy(E.f.pos); if (E.k === 'officer' && E.s) at.copy(E.s.pos); if (E.k === 'drop') { const h = Math.max(0, E.air) * 7.5, c = this.crate; c.visible = true; c.position.copy(E.p).y += h; c.rotation.set(Math.sin(g.time * 1.3) * 0.12 * Math.min(1, h), g.time * 0.15 * Math.min(1, h), Math.cos(g.time) * 0.12 * Math.min(1, h)); if (this.canopy.visible && E.air <= 0) { this.canopy.visible = false; F.smoke(E.p, { s0: 1, s1: 4, col: [0.4, 0.35, 0.28] }); g.audio.play('dirt', { pos: E.p, gain: 1, ref: 14 }); } if (E.air <= 0 && Math.random() < dt * 9) F.smoke(b.copy(E.p).setY(E.p.y + 0.9), { col: [0.15, 0.45, 0.75], col1: [0.3, 0.5, 0.65], s0: 0.3, s1: 3.2, a: 0.5, life: 4, vy: 2.2 }); }
    this.root.visible = E.k !== 'rush'; this.beam.visible = E.k !== 'ace'; this.beam.position.copy(at); const d = at.distanceTo(P.head); this.beam.scale.set(Math.max(0.5, d * 0.012), 1, Math.max(0.5, d * 0.012)); this.mat.opacity = E.k === 'officer' ? 0.14 : 0.22; this.ring.position.copy(E.p); this.ring.material.opacity = 0.22 + Math.sin(g.time * 4) * 0.08 + (E.n[g.team] > 0 ? 0.1 : 0); const T = this.tagM; T.position.copy(at); T.position.y += E.k === 'ace' ? 9 : E.k === 'officer' ? 1.7 : E.k === 'drop' ? Math.max(0, E.air) * 7.5 + 2.2 + (E.air > 0 ? 4 : 0) : 3.4; const ds = T.position.distanceTo(P.head); T.scale.setScalar(clamp(ds * 0.13, 0.8, 90)); T.lookAt(P.head);
  }

  // ---- Streaks, ranks and the report ----
  /** You got one. Three in a row without dying starts to pay. */
  kill(s, o) {
    const g = this.g, S = this.stats; S.kills++; this.streak++; S.best = Math.max(S.best, this.streak); if (o.head) S.heads++; if (o.weapon === 'vehicle') S.ride++; if (o.weapon === 'knife') S.knife++; if (s.pos && o.weapon !== 'vehicle' && !o.blast) S.far = Math.max(S.far, s.pos.distanceTo(g.player.head)); this.xp(o.head ? 15 : 10); if (this.E?.k === 'rush' && !g.net.guest) this.E.n[0] += s.pos ? 0 : 0; const k = STREAK.find((x) => x[0] === this.streak); if (k) this.reward(k); else if (this.streak > 12 && this.streak % 5 === 0) this.reward(STREAK[1]);
  }
  /** Any enemy soldier going down, whoever did it. */
  fell(s) { if (this.E?.k === 'rush' && !this.g.net.guest && s.team === 1) this.E.n[0]++; }
  reward([n, name, text]) {
    const g = this.g; g.say(`${this.streak} IN A ROW: ${name}`, 4, true, text); g.audio.play('good', { gain: 0.8, ui: true, rate: 1 + n * 0.02 }); g.save.add(n); if (name === 'RECON') g.markT = g.time + 20; else if (name === 'ARTILLERY') { const p = this._crowd(); if (p) g.callFire(p); } else if (name === 'AIR STRIKE') { if (g.net.guest) g.net.tell('raid'); else this.raid(g.team); } else { this.perk.armour = this.perk.double = 60; g.player.heal?.(); }
  }
  /** Where most of them stand. */
  _crowd(team = this.g.team) { const g = this.g; let best = null, bn = 0; const L = g.army.list.filter((s) => s.team !== team && !s.dead); for (const s of L) { let n = 0; for (const o of L) if (o.pos.distanceToSquared(s.pos) < 196) n++; if (g.targets(1 - team).some((p) => p.head.distanceTo(s.pos) < 18)) n -= 9; if (n > bn) { bn = n; best = s.pos; } } return best ? best.clone() : V(0, 0, team ? 70 : -70); }
  raid(team) { const g = this.g, w = g.stations.find((s) => s.kind === 'aigunship' && s.team === team && s.n === 0); if (w && w.wing.every((k) => k.away || k.dead)) { w.go(); w.rest = 40; } else g.callFire(this._crowd(team), team); }
  died() { this.streak = 0; this.stats.deaths++; this.perk = {}; }
  xp(n) { const d = this.g.save.d, k = rankOf(d.xp || 0); d.xp = (d.xp || 0) + n; this.stats.xp += n; const r = rankOf(d.xp); if (r > k) { this.g.save.add(r * 25); setTimeout(() => this.g.say('PROMOTED: ' + RANKS[r][0], 4.5, true, 'Plus ' + r * 25 + ' coins'), 1800); } this.g.save.write(); }
  /** Fireworks over the winners. */
  celebrate(sec = 9) { this.party = sec; this.pt = 0; }
  _party(dt) { const g = this.g, P = g.player.head, F = g.fx; this.party -= dt; if ((this.pt -= dt) > 0) return; this.pt = rand(0.25, 0.6); const k = rand(6.28), r = rand(28, 70), x = P.x + Math.cos(k) * r, z = P.z + Math.sin(k) * r, y = P.y + rand(24, 46), c = pick([[6, 2, 0.6], [1, 5, 2], [1.2, 2.6, 7], [6, 5, 1.4], [6, 0.9, 3.4]]), n = 46; for (let i = 0; i < n; i++) { const u = rand(-1, 1), t = rand(6.28), s = Math.sqrt(1 - u * u), v = rand(9, 13); F.glow1({ x, y, z, vx: s * Math.cos(t) * v, vy: u * v, vz: s * Math.sin(t) * v, drag: 1.3, g: 3, life: rand(1.1, 2), s0: 0.55, s1: 0.12, col: c, tile: 6 }); } F.glow1({ x, y, z, life: 0.25, s0: 9, s1: 3, col: c, tile: 6 }); F.light(x, y, z, 0xffd9a0, 500, 0.3, 120); g.audio.play('boomFar', { pos: V(x, y, z), gain: 0.7, ref: 50, rate: rand(1.5, 1.9), travel: true }); }
  /** What you did out there, shown in the plane. */
  report() {
    const g = this.g, S = this.stats; if (!this.map || S.t < 20) return null; const M = MEDALS.filter((m) => m[2](S)), d = g.save.d; d.medals ||= {}; for (const m of M) d.medals[m[0]] = (d.medals[m[0]] || 0) + 1; if (M.length) g.save.add(M.length * 15); if (g.won) this.xp(150); const R = { ...S, won: g.won, medals: M, earned: d.coins - this.coin0, title: this.map.title || 'THE TRENCHES' }; g.legacy?.report(R, g.won); this._board(R); return R;
  }
  _board(R) {
    this.R = R; this.panel.root.visible = true; this.panel.redraw();
  }
  _draw(c, s) {
    const R = this.R, d = this.g.save.d, k = rankOf(d.xp || 0), N = RANKS[k + 1]; s.bg(R.title); s.text(R.won === true ? 'VICTORY' : R.won === false ? 'DEFEAT' : 'BACK EARLY', 966, 60, 44, R.won ? AMB : INK, 'right', 700); const L = [['Kills', R.kills], ['Headshots', R.heads], ['Best streak', R.best], ['Deaths', R.deaths], ['Longest kill', Math.round(R.far) + ' m'], ['Shots on target', R.shots ? Math.round(R.hits / R.shots * 100) + '%' : 'none'], ['Battle events won', R.events], ['Planes shot down', R.planes]];
    L.forEach(([n, v], i) => { const x = 34 + (i % 2) * 476, y = 84 + (i >> 1) * 58; c.fillStyle = '#23281b'; c.fillRect(x, y, 456, 50); s.text(n, x + 16, y + 34, 25, DIM); s.text(String(v), x + 440, y + 36, 32, INK, 'right', 700); }); s.text('MEDALS', 34, 352, 22, DIM, 'left', 700); if (!R.medals.length) s.text('None this time', 150, 352, 22, DIM); R.medals.slice(0, 4).forEach((m, i) => { const x = 34 + i * 236; c.fillStyle = '#3a3420'; c.fillRect(x, 366, 224, 92); c.fillStyle = AMB; c.beginPath(); c.arc(x + 30, 400, 15, 0, 6.3); c.fill(); s.text(m[0], x + 54, 408, 22, AMB, 'left', 700); s.text(m[1], x + 14, 442, 18, INK); });
    s.text(RANKS[k][0], 34, 512, 32, AMB, 'left', 700); s.text(N ? `${N[1] - d.xp} more to ${N[0]}` : 'Top rank', 966, 510, 22, DIM, 'right'); c.fillStyle = '#2c3024'; c.fillRect(34, 526, 932, 14); c.fillStyle = AMB; c.fillRect(34, 526, 932 * (N ? clamp((d.xp - RANKS[k][1]) / (N[1] - RANKS[k][1]), 0, 1) : 1), 14); s.text(`+${Math.max(0, R.earned)} coins`, 34, 606, 38, INK, 'left', 700); s.text(`+${R.xp} experience`, 300, 606, 38, INK, 'left', 700); s.button(716, 566, 250, 70, 'CLOSE', () => { this.panel.root.visible = false; }, { size: 30 });
  }
}
void damp;
