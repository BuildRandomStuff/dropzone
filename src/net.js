import { SHOP } from './save.js';
import { Mate } from './avatar.js';
import { GUN_IDS } from './guns.js';
import { V } from './util.js';
import { cleanEv } from './weather.js';

// Friends connect straight to each other. The player who makes the code runs the battle for everyone.
// PeerJS's free public server is used only to introduce the two headsets to each other.
const PRE = 'dropzone-v2-', VER = 9, MAX = 6;
export const TEAMS = [{ name: 'GREEN TEAM', col: '#9fe0a6' }, { name: 'RED TEAM', col: '#ff8a6a' }];
export const cleanCode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const NAMES = ['Viper', 'Moose', 'Ghost', 'Rocket', 'Badger', 'Falcon', 'Tank', 'Comet', 'Bishop', 'Wolf', 'Ember', 'Rhino'];
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, v2 = (v) => [r2(v.x), r2(v.y), r2(v.z)], v3 = (v) => [r3(v.x), r3(v.y), r3(v.z)], vec = (a) => V(+a[0] || 0, +a[1] || 0, +a[2] || 0);
const RELAY = new Set(['look', 'fire', 'proj', 'boom', 'door', 'own', 'mark']); // the host passes these on to everyone else
let lib = null; export const loadLib = () => (lib ||= new Promise((ok, no) => { if (window.peerjs) return ok(window.peerjs); const s = document.createElement('script'); s.src = new URL('../vendor/peerjs/peerjs.min.js', import.meta.url).href; s.onload = () => ok(window.peerjs); s.onerror = () => { lib = null; no(new Error('load')); }; document.head.append(s); }));

export class Net {
  constructor(g) { this.g = g; this.role = null; this.code = ''; this.me = 0; this.mates = new Map(); this.links = new Map(); this.status = ''; this.busyT = false; this.tp = this.ta = this.to_ = this.tv = 0; this.shots = []; this.mic = null; this.micOn = false; this.calls = new Map(); const d = g.save.d; if (!d.name) { d.name = NAMES[Math.random() * NAMES.length | 0]; g.save.write(); } addEventListener('pagehide', () => this.peer?.destroy()); setInterval(() => this._beat(), 2000); }
  get on() { return !!this.role; } get host() { return this.role === 'host'; } get guest() { return this.role === 'guest'; }
  get live() { return !!this.g.map && ['drop', 'war', 'end'].includes(this.g.phase); }
  get name() { return this.g.save.d.name; }
  _say(s) { this.status = s; this.g.plane.codeP.redraw(); this.g.plane.mapP.redraw(); }

  // ---- Making and joining ----
  async _open(id) { const P = (await loadLib()).Peer, o = window.DZ_PEER || {}; return new Promise((ok, no) => { const p = (this.peer = id ? new P(id, o) : new P(o)); const k = setTimeout(() => no({ type: 'slow' }), 12000); p.once('open', () => { clearTimeout(k); ok(p); }); p.on('error', (e) => { clearTimeout(k); no(e); this._err(e); }); p.on('call', (c) => this._answer(c)); p.on('disconnected', () => { if (this.role && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch { /* already back */ } }, 1500); }); }); }
  _why(e) { return { 'unavailable-id': 'CODE ALREADY IN USE', 'peer-unavailable': 'NO PLANE WITH THAT CODE', slow: 'NO ANSWER. TRY AGAIN' }[e?.type] || 'CONNECTION FAILED'; }
  _err(e) { if (e.type === 'peer-unavailable' && !this.role) this._fail(e); }
  _fail(e) { clearTimeout(this.jt); this.busyT = false; const p = this.peer; this.peer = null; p?.destroy(); this.role = null; this.g.audio.play('bad', { gain: 0.5, ui: true }); this._say(this._why(e)); }
  async create(code) {
    code = cleanCode(code); if (this.busyT || this.role) return; if (code.length < 3) return this._say('USE 3 TO 8 LETTERS OR NUMBERS'); this.busyT = true; this._say('OPENING...'); try { const p = await this._open(PRE + code); this.busyT = false; this.role = 'host'; this.me = 0; this.code = code; p.on('connection', (c) => this._accept(c)); this.g.audio.play('good', { gain: 0.6, ui: true }); this._say(''); this.g.lobbyChanged(); } catch (e) { this._fail(e); }
  }
  async join(code) {
    code = cleanCode(code); if (this.busyT || this.role) return; if (code.length < 3) return this._say('TYPE YOUR FRIEND\'S CODE'); this.busyT = true; this._say('LOOKING FOR ' + code + '...'); try {
      const p = await this._open(); const ev = p.connect(PRE + code, { label: 'ev', reliable: true, serialization: 'json' }), st = p.connect(PRE + code, { label: 'st', reliable: false, serialization: 'json' }), L = { ev, st, pid: 0, last: performance.now() }; this.links.clear(); this.links.set(0, L); this.pend = code; this.jt = setTimeout(() => { if (!this.role) this._fail({ type: 'slow' }); }, 15000);
      ev.on('open', () => ev.send({ t: 'hello', v: VER, name: this.name, look: this._look() })); for (const c of [ev, st]) c.on('data', (m) => this._recv(m, L)); ev.on('close', () => this._lost('The host left. You are on your own.'));
    } catch (e) { this._fail(e); }
  }
  leave() { if (!this.role) return; const p = this.peer; this.role = null; this._clear(); setTimeout(() => p?.destroy(), 50); this._say('YOU LEFT THE SQUAD'); this.g.lobbyChanged(); }
  _lost(why) { if (!this.role) { if (this.busyT) this._fail({}); return; } this.role = null; const p = this.peer; this._clear(); p?.destroy(); this._say('DISCONNECTED'); this.g.lobbyChanged(); if (this.g.phase !== 'plane') this.g.toPlane(); this.g.say(why, 5); }
  _clear() { for (const m of this.mates.values()) m.dispose(); this.mates.clear(); this.links.clear(); for (const c of this.calls.values()) { c.el?.remove(); c.call.close(); } this.calls.clear(); this.peer = null; this.code = ''; this.g.mode = 'coop'; this.g.side = 0; this.g.army.remote = false; }
  _look() { const d = this.g.save.d; return { j: d.jacket, g: d.gloves }; }
  sendLook() { if (this.on) this.tell('look', { name: this.name, look: this._look() }); }

  _accept(c) { // host: a guest opens two channels, one sure and one fast
    let L = [...this.links.values()].find((l) => l.peer === c.peer); if (!L) { L = { peer: c.peer, pid: -1, last: performance.now() }; this.links.set(c.peer, L); } L[c.label === 'st' ? 'st' : 'ev'] = c; c.on('data', (m) => this._recv(m, L)); if (c.label !== 'st') c.on('close', () => this._gone(L));
  }
  _gone(L) { if (!this.host) return; this.links.delete(L.peer); if (L.pid < 0) return; const m = this.mates.get(L.pid); this._out(L.pid); this.tell('out', { pid: L.pid }); if (m) this.g.say(m.name + ' left', 3); }
  _out(pid) { const m = this.mates.get(pid); if (!m) return; for (const s of this.g.stations) if (s.owner === pid) { s.owner = null; s.on = false; } if (this.host) this.g.objective.lostCarrier(pid, m.head); const c = this.calls.get(pid); if (c) { c.el?.remove(); c.call.close(); this.calls.delete(pid); } m.dispose(); this.mates.delete(pid); this.g.lobbyChanged(); }
  _in(p) { if (p.pid === this.me || this.mates.has(p.pid)) return; const m = new Mate(this.g, p.pid, String(p.name || 'Friend').slice(0, 12), p.peer); m.dress(p.look); this.mates.set(p.pid, m); this.g.lobbyChanged(); this.g.audio.play('radio', { gain: 0.5, ui: true }); this.g.say(m.name + ' joined', 3); this._call(m); }
  _beat() { if (!this.role) return; const now = performance.now(); for (const L of [...this.links.values()]) { this._tx(L, { t: 'ping' }); if (now - L.last > 25000) { if (this.host) { L.ev?.close(); this._gone(L); } else this._lost('Lost the connection to your squad.'); } } }

  // ---- Sending ----
  _tx(L, m, fast) { const c = fast && L.st?.open ? L.st : L.ev; if (!c?.open || (fast && (c.dataChannel?.bufferedAmount || 0) > 60000)) return; try { c.send(m); } catch { /* closing */ } }
  tell(t, d = {}, fast = false, skip = -1) { if (!this.role) return; const m = { t, f: this.me, ...d }; for (const L of this.links.values()) if (L.pid >= 0 && L.pid !== skip) this._tx(L, m, fast); }
  /** To one player. Guests only have a line to the host, who passes it on. */
  to(pid, t, d = {}) { if (!this.role) return; const m = { t, f: this.me, to: pid, ...d }; if (this.guest) this._tx(this.links.get(0), m); else for (const L of this.links.values()) if (L.pid === pid) this._tx(L, m); }

  _recv(m, L) {
    if (!m || typeof m !== 'object') return; L.last = performance.now(); try {
      if (this.host) { if (m.t === 'hello') { this._hello(m, L); return; } if (L.pid < 0) return; m.f = L.pid; if (m.to > 0) { for (const o of this.links.values()) if (o.pid === m.to) this._tx(o, m); return; } if (RELAY.has(m.t)) for (const o of this.links.values()) if (o !== L && o.pid >= 0) this._tx(o, m, m.t === 'fire'); } else if (!this.role && !['hi', 'no'].includes(m.t)) return; this['on_' + m.t]?.(m);
    } catch (e) { console.warn('net', m.t, e); }
  }
  _hello(m, L) {
    if (m.v !== VER) { L.ev.send({ t: 'no', why: 'REFRESH THE PAGE, NEW VERSION' }); return; } if (this.mates.size >= MAX - 1) { L.ev.send({ t: 'no', why: 'THAT PLANE IS FULL' }); return; } let pid = 1; while (this.mates.has(pid)) pid++; L.pid = pid; const g = this.g, me = { pid: 0, name: this.name, look: this._look(), peer: this.peer.id }, all = [me, ...[...this.mates.values()].map((k) => ({ pid: k.pid, name: k.name, look: k.look, peer: k.peer }))];
    this._tx(L, { t: 'hi', f: 0, pid, code: this.code, all, test: g.test, busy: g.phase !== 'plane', mc: g.matchCode, wx: g.wx }); const inn = { pid, name: String(m.name || 'Friend').slice(0, 12), look: m.look, peer: L.peer }; this._in(inn); this.tell('in', inn, false, pid); const n = [0, 0]; n[g.side]++; for (const k of this.mates.values()) if (k.pid !== pid) n[k.side]++; this.mates.get(pid).side = n[1] < n[0] ? 1 : 0; this.sendTeams(); if (g.phase === 'plane' && g.plane.rampTo) this.to(pid, 'ramp', this.orders());
  }
  on_no(m) { this._fail({}); this._say(String(m.why).slice(0, 40)); }
  on_hi(m) { clearTimeout(this.jt); const g = this.g; if (g.phase !== 'plane') g.toPlane(); this.busyT = false; this.role = 'guest'; this.me = m.pid; this.code = m.code; for (const p of m.all) this._in(p); g.test = !!m.test; g.matchCode = m.mc; if (m.wx) g.wx = { ...m.wx, ev: cleanEv(m.wx.ev) }; this.warOn = m.busy; g.plane.reset(); const s = m.pid; g.player.place(s % 2 ? -0.55 : 0.55, 0.75, -4.4 + s * 0.8, Math.PI); g.audio.play('good', { gain: 0.6, ui: true }); this._say(''); g.lobbyChanged(); g.say('YOU ARE IN', 3, true, m.busy ? 'Your squad is already fighting. Open the ramp to drop in.' : 'Same plane, same war'); }
  on_in(m) { this._in(m); } on_out(m) { const k = this.mates.get(m.pid); if (k) this.g.say(k.name + ' left', 3); this._out(m.pid); }
  on_look(m) { const k = this.mates.get(m.f); if (k) { k.name = String(m.name || k.name).slice(0, 12); k.dress(m.look); this.g.lobbyChanged(); } }

  // ---- Co-op or player against player ----
  /** The host picks the mode. Everyone picks a side, and the host keeps the official list. */
  setMode(mode, bots = this.g.bots) { const g = this.g; if (this.guest) { g.say('The host picks the mode'); return; } if (!this.host || g.plane.rampTo) return; g.mode = mode === 'pvp' ? 'pvp' : 'coop'; g.bots = !!bots; if (mode === 'pvp') g.test = false; this.sendTeams(); g.audio.play('good', { gain: 0.5, ui: true }); }
  pick(side) { const g = this.g; if (!this.role || g.plane.rampTo) return; if (this.guest) this.tell('side', { v: side }); else { g.side = side ? 1 : 0; this.sendTeams(); } g.audio.play('button', { gain: 0.6, ui: true }); }
  sendTeams() { if (!this.host) return; const g = this.g; this.tell('teams', { m: g.mode, b: g.bots, x: g.test, mp: g.plane.map, df: g.diff, h: g.settings.hardcore, z: g.undead, w: g.war.pack(), l: [[0, g.side], ...[...this.mates.values()].map((k) => [k.pid, k.side])] }); this._dress(); }
  on_side(m) { const k = this.mates.get(m.f); if (!this.host || !k || k.ph !== 0 || (this.g.phase === 'plane' && this.g.plane.rampTo)) return; k.side = m.v ? 1 : 0; this.sendTeams(); }
  on_teams(m) { const g = this.g; if (!this.guest) return; g.mode = m.m === 'pvp' ? 'pvp' : 'coop'; g.bots = !!m.b; g.test = !!m.x; g.hostDiff = String(m.df || 'normal'); g.hostHard = !!m.h; g.undead = !!m.z; g.war.see(m.w); if (m.mp && !g.plane.rampTo) g.plane.setMap(String(m.mp), true); for (const [pid, s] of m.l) if (pid === this.me) g.side = s ? 1 : 0; else { const k = this.mates.get(pid); if (k) k.side = s ? 1 : 0; } this._dress(); }
  _dress() { for (const k of this.mates.values()) k.dress(k.look); this.g.lobbyChanged(); }
  /** In a PvP battle you only hear your own team. In the plane everyone can talk. */
  _ears() { const g = this.g, war = g.mode === 'pvp' && g.phase !== 'plane'; for (const [pid, c] of this.calls) { const m = this.mates.get(pid); if (c.el && m) c.el.muted = m.muted || (war && m.team !== g.team); } }

  // ---- Everybody jumps when they like. The battle runs on the host's headset, so it starts when the host is down. ----
  on_test(m) { this.g.test = !!m.v; this.g.lobbyChanged(); }
  on_wx(m) { if (m.w && this.guest) this.g.setWeather({ id: String(m.w.id), fall: +m.w.fall || 0, fog: +m.w.fog || 0, bolt: +m.w.bolt || 0, wind: +m.w.wind || 0, ev: cleanEv(m.w.ev) }, false); }
  on_wev(m) { if (this.guest && this.live) this.g.weather.net(m); }
  /** The orders of a war battle, without what each headset works out for itself. */
  bt() { const b = this.g.battle; if (!b) return null; const { R, ...o } = b; void R; return o; }
  on_rampq(m) { const g = this.g; if (!this.host) return; if (g.phase === 'plane' && !g.plane.rampTo) g.plane.toggleRamp(); else if (g.phase !== 'end') this.to(m.f, 'ramp', this.orders()); }
  /** Everything a headset needs to build the same battle. */
  orders() { const g = this.g; return { mc: g.matchCode, test: g.test, z: g.undead, mp: g.plane.map, sd: g.plane.seed, bt: this.bt() }; }
  on_mark(m) { if (this.mates.get(m.f)?.team === this.g.team) this.g.markT = this.g.time + 1.6; }
  on_strike(m) { if (this.host && this.live) this.g.callFire(V(+m.x || 0, 0, +m.z || 0), this.mates.get(m.f)?.team); }
  on_ace(m) { this.g.save.add(Math.min(60, +m.n || 20), 'Enemy plane shot down'); this.g.save.progress('ace'); this.g.onAir?.(); }
  on_dive(m) { if (this.live) this.g.stations[m.k]?.warn?.(); }
  /** The host's fighters fire: guests see and hear it. */
  air(s, at) { if (this.host) this.tell('air', { k: s.nid, p: v2(at) }, true); }
  on_air(m) { const s = this.g.stations[m.k]; if (this.live && s?.trace && !s.dead) s.trace(vec(m.p)); }
  on_ramp(m) { const g = this.g; if (g.phase !== 'plane' || g.plane.rampTo) return; g.matchCode = m.mc; g.test = !!m.test; g.undead = !!m.z; if (m.mp) g.plane.setMap(String(m.mp), true); if (Number.isFinite(m.sd)) g.plane.seed = Math.abs(m.sd | 0) || 1; const bt = g.war.clean(m.bt); if (bt) g.war.begin(bt); else g.battle = null; g.plane.goRamp(); }
  on_land() { this.landOk = true; }
  on_fell(m) { if (this.host && this.g.phase !== 'plane' && this.g.oneLife) this.g.over(this.mates.get(m.f)?.name || 'Somebody'); }
  on_over(m) { const g = this.g; if (this.guest && g.phase !== 'plane') g.over(g.player.dead ? '' : String(m.n || 'Somebody').slice(0, 12)); }
  on_home() { const g = this.g, o = g.objective; if (g.phase === 'plane') { if (g.plane.rampTo) { g.toPlane(); g.say('THE BATTLE IS OVER', 3, true, 'You were still in the plane'); } return; } if (this.live && g.won === null && ['rise', 'cam', 'boom', 'lost', 'sink', 'bury', 'melt', 'star', 'sky'].includes(o?.stage)) g.win(o.by === g.team); g.toPlane(); } // a slow headset still gets its result
  on_salute(m) { const h = this.mates.get(m.f); if (this.host && this.live && h && Array.isArray(m.p) && Array.isArray(m.d) && [...m.p, ...m.d].every(Number.isFinite)) this.g.salutes.seen(vec(m.p), vec(m.d), h.team, false); }
  on_say(m) { if (!this.live || (m.m !== undefined && m.k === undefined && m.m !== this.g.team)) return; this.g.say(m.a, m.s, m.b, m.c); if (m.k !== undefined) { const o = this.g.objective; o.siren = m.k; o.sirenAt = this.g.map.bases[m.m].mast; } }
  /** The host never waits. Everybody else can land once the host is over the battlefield. */
  allReady() { return !this.guest || !!this.landOk || this.mates.get(0)?.ph === 2; }

  // ---- Bodies ----
  _pack() {
    const g = this.g, P = g.player, H = P.hands, W = g.weapons, gi = (i) => { const k = W.gunIn(i); return k ? GUN_IDS.indexOf(k.id) : -1; }, st = g.station, ph = g.phase === 'plane' ? 0 : g.phase === 'fall' ? 1 : 2, desk = !g.input.xr, hp = (i) => (desk && !H[i].held ? P.head.clone().add(V(i ? 0.24 : -0.24, -0.5, -0.14).applyAxisAngle({ x: 0, y: 1, z: 0 }, P.bodyYaw)) : H[i].showAt || H[i].pos), q4 = (q) => [r3(q.x), r3(q.y), r3(q.z), r3(q.w)];
    return [v3(P.head), q4(P.headQ), v3(hp(0)), q4(H[0].showQ || H[0].q), v3(hp(1)), q4(H[1].showQ || H[1].q), r2(P.bodyYaw), gi(0), gi(1), (P.dead ? 1 : 0) | (P.mode === 'cine' ? 2 : 0) | (P.mode === 'chute' ? 4 : 0) | (P.mode === 'fall' ? 256 : 0) | (st?.hp ? 8 : 0) | (H[0].held || g.input.hands[0].grip > 0.4 ? 16 : 0) | (H[1].held || g.input.hands[1].grip > 0.4 ? 32 : 0) | (g.wounds?.flags || 0), Math.round(P.hp), ph, r2(this.g.head || 0)];
  }
  on_p(m) { const k = this.mates.get(m.f); if (k && Array.isArray(m.s)) k.read(m.s); }
  on_ps(m) { for (const [pid, s] of m.l) if (pid !== this.me) this.mates.get(pid)?.read(s); }
  on_fire(m) { if (!this.live && this.g.phase !== 'plane') return; const k = this.mates.get(m.f); if (!k || !k.near) return; this.g.mateFire(k, m.w, vec(m.p), vec(m.d)); }
  fire(o) { if (this.ft === this.g.time) return; this.ft = this.g.time; this.tell('fire', { w: o.weapon, p: v2(o.from), d: v3(o.dir) }, true); }
  proj(p) { if (this.on) this.tell('proj', { y: p.type, m: p.team, p: v2(p.pos), v: v2(p.vel), u: p.fuse, w: p.gun }); }
  on_proj(m) { if (!this.live) return; const p = { type: m.y, team: m.m, by: 'mate', pid: m.f, pos: vec(m.p), vel: vec(m.v), t: 0, fuse: m.u, ghost: true }; this.g.projectiles.push(p); if (m.y !== 'grenade') this.g.fx.muzzle(p.pos, p.vel.clone().normalize(), m.y === 'tankshell' ? 4.5 : 1.4, 1); if (m.y === 'tankshell') this.g.audio.play('cannon', { pos: p.pos, gain: 1.1, ref: 16, travel: true }); if (m.y === 'rocket') this.g.audio.play('rocket', { pos: p.pos, gain: 0.8 }); }
  boom(o) { this.tell('boom', { p: v2(o.pos), i: o.inner, o: o.outer, d: o.dmg, m: o.team, s: o.size, c: o.crater, w: o.weapon, k: o.direct?.nid ?? -1, a: o.anti, e: o.by === 'storm' ? 1 : 0 }); }
  on_boom(m) { if (!this.live) return; this.g.explode({ pos: vec(m.p), inner: m.i, outer: m.o, dmg: m.d, team: m.m, size: m.s, crater: m.c, weapon: m.w, anti: m.a, direct: this.g.stations[m.k], by: m.e ? 'storm' : 'mate', pid: m.f, net: true }); }

  // ---- Soldiers and shells: the host decides, everyone sees ----
  on_a(m) { if (this.guest && this.live) this.g.army.apply(m.l); }
  on_die(m) { if (this.live) this.g.army.netDie(m); }
  on_sho(m) { if (this.live) for (const s of m.l) this.g.army.netShot(s); }
  on_hit(m) { if (!this.live) return; const s = this.g.army.list[m.i]; if (s && !s.dead) this.g.army.hurt(s, m.d, { by: 'mate', pid: m.f, weapon: m.w, head: m.h, dir: vec(m.r), force: m.o, blast: m.b, point: m.p ? vec(m.p) : null }); }
  on_kill(m) { const g = this.g; g.onKill({ team: 1 - g.team }, { by: 'player', weapon: m.w, head: m.h }); if (m.r) g.save.progress('raider'); }
  on_veil(m) { if (this.live) this.g.veil(vec(m.p), m.r, m.l, true); }
  on_tank() { this.g.save.add(15, 'Tank destroyed'); this.g.save.progress('tank'); }
  on_dmg(m) { const P = this.g.player; if (this.live && P.mode !== 'cine') P.damage(Math.min(999, Math.max(0, +m.n || 0)), m.pl && this.mates.get(m.f)?.team !== this.g.team ? { by: 'mate', pid: m.f, weapon: m.w, head: !!m.h } : { by: 'enemy' }); if (this.live && Array.isArray(m.q)) this.g.wounds.take(m.q[0] ? 1 : 0, !!m.q[1], +m.q[2] || 1, +m.n || 25); }
  on_slain(m) { const g = this.g, k = this.mates.get(m.f); if (!k) return; g.onKill({ team: 1 - g.team }, { by: 'player', weapon: m.w, head: m.h }); g.say('You got ' + k.name, 2.4); }
  shell(i, s) { this.tell('sh', { i, x: r2(s.to.x), z: r2(s.to.z), T: r3(s.T), c: r2(s.cr) }); }
  on_sh(m) { const A = this.g.artillery; if (this.live && A) { const h = A.guns[m.i]; if (h) A.fire(h, V(m.x, 0, m.z), m.T, m.c); } }
  on_big(m) { if (this.live) this.g.bigGun(this.mates.get(m.f)?.team); }

  // ---- Doors, vehicles, mounted guns ----
  on_door(m) { const d = this.g.map?.doors[m.k]; if (d && d.target !== m.v) { d.flip(); this.g.doorSound(d); } }
  /** Is somebody else in charge of this vehicle or gun? */
  remote(s) { return this.on && (s.owner == null ? this.guest : s.owner !== this.me); }
  busy(s) { return this.on && !!s && s.nid !== undefined && s.owner != null && s.owner !== this.me; }
  claim(s, on) { if (!this.on) return; s.owner = on ? this.me : null; this.tell('own', { k: s.nid, o: s.owner, s: s.pack() }); }
  on_own(m) { const s = this.g.stations[m.k]; if (!s) return; if (m.o !== null && s.on) s.exit(); s.owner = m.o; s.read?.(m.s, m.o === null && this.host); }
  on_v(m) { if (this.live) for (const [k, a] of m.l) { const s = this.g.stations[k]; if (s && this.remote(s)) s.read(a); } }
  on_sth(m) { const s = this.g.stations[m.k]; if (!s || !this.live) return; if (!this.remote(s)) s.hurt(m.n, { kind: m.q, by: m.f === undefined ? 'enemy' : 'mate', pid: m.pid ?? m.f }); else if (this.host && s.owner != null) this.to(s.owner, 'sth', { k: m.k, n: m.n, q: m.q, pid: m.f }); }

  // ---- Mission ----
  on_sos(m) { const k = this.mates.get(m.f); if (this.host && this.live && k && this.g.phase === 'war') this.g.sos({ x: Math.max(-300, Math.min(300, +m.x || 0)), y: 0, z: Math.max(-400, Math.min(400, +m.z || 0)) }, k.team, false); }
  on_ob(m) { const k = this.mates.get(m.f); if (this.host && this.live && k) this.g.objective.net?.(m, k.team); }
  on_zpow(m) { if (this.guest && this.live) this.g.zomb?._power(m.k); }
  on_zback() { const z = this.g.zomb; if (this.guest && z) { z.wait = false; this.g.say('YOU WENT DOWN', 4.5, true, 'You used one of the team\'s lives'); } }
  on_zbang(m) { if (this.guest && this.live && Array.isArray(m.p)) this.g.audio.play('clank', { pos: vec(m.p), gain: 1, rate: 0.6 }); }
  on_o(m) { if (this.guest && this.live) this.g.objective.apply(m); }
  on_ev(m) { if (this.live && this.guest) this.g.events.net(m); }
  on_raid(m) { if (this.host && this.live) this.g.events.raid(this.mates.get(m.f)?.team ?? 0); }
  on_stage(m) { if (this.live) this.g.objective.netStage(m.s, m.w); }
  on_take(m) { if (this.live) this.g.objective.netTake(m.f); }
  on_drop(m) { if (this.live) this.g.objective.lostCarrier(m.f, vec(m.p)); }
  on_launch(m) { const o = this.g.objective; const t = this.mates.get(m.f)?.team; if (this.host && this.live && t !== undefined && o.c[1 - t].carrier !== undefined && o.c[1 - t].carrier === m.f) o.launch(t); }
  on_rec(m) { const k = this.mates.get(m.f); if (this.live && k) this.g.objective.netRecover(k.team); }

  update(dt) {
    if (!this.role) return; const g = this.g; if ((this.et = (this.et || 0) - dt) < 0) { this.et = 0.5; this._ears(); } for (const m of this.mates.values()) m.update(dt); this.tp += dt; this.ta += dt; this.to_ += dt; this.tv += dt;
    if (this.tp > 0.05) { this.tp = 0; const s = this._pack(); if (this.host) this.tell('ps', { l: [[0, s], ...[...this.mates.values()].filter((m) => m.raw).map((m) => [m.pid, m.raw])] }, true); else this.tell('p', { s }, true); }
    if (!this.live) return; if (this.tv > 0.066) { this.tv = 0; this.full = (this.full || 0) + 1; const l = []; g.stations.forEach((s, k) => { if (s.gone || s.quiet) return; const mine = !this.remote(s); if (s.air && !s.act) return; if (this.host ? s.owner != null || s.auto || s.team === 1 && s.hp || this.full % 24 === 0 : mine) l.push([k, s.pack()]); }); if (l.length) this.tell('v', { l }, true); }
    if (!this.host) return; if (this.ta > 0.1) { this.ta = 0; this.tell('a', { l: g.army.snap() }, true); } if (this.shots.length) { this.tell('sho', { l: this.shots.splice(0, 12) }, true); this.shots.length = 0; } if (this.to_ > 0.4) { this.to_ = 0; this.tell('o', g.objective.pack()); }
  }

  // ---- Voice ----
  async voice() { if (this.mic) { this.micOn = !this.micOn; for (const t of this.mic.getTracks()) t.enabled = this.micOn; return this.micOn; } const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); this.mic = s; this.micOn = true; for (const m of this.mates.values()) this._call(m); return true; }
  _call(m) { if (!this.mic || !this.peer || !m.peer) return; const c = this.peer.call(m.peer, this.mic); if (c) this._wire(m.pid, c, 'out'); }
  _answer(c) { const m = [...this.mates.values()].find((k) => k.peer === c.peer); if (!m) { c.close(); return; } c.answer(); this._wire(m.pid, c, 'in'); }
  _wire(pid, call, dir) { const key = dir === 'in' ? pid : 'o' + pid, old = this.calls.get(key); if (old) { old.el?.remove(); old.call.close(); } const o = { call, el: null }; this.calls.set(key, o); if (dir === 'in') call.on('stream', (s) => { if (o.el) return; const el = (o.el = document.createElement('audio')); el.autoplay = true; el.srcObject = s; el.muted = !!this.mates.get(pid)?.muted; document.body.append(el); el.play().catch(() => {}); }); }
  mute(pid) { const m = this.mates.get(pid); if (!m) return; m.muted = !m.muted; const c = this.calls.get(pid); if (c?.el) c.el.muted = m.muted; this.g.plane.codeP.redraw(); }
}
export { SHOP };
