import * as THREE from 'three';
import { Panel, FONT } from './ui.js';
import { GUNS, GUN_IDS } from './guns.js';
import { RANKS, rankOf } from './events.js';
import { V, clamp, clamp01, damp, pick, rand } from './util.js';

/*
  What lasts from one battle to the next. Four people who jump with you, have names, earn ranks and can die for good.
  One enemy who remembers every time you met. Your own record, and how well you know each gun. And the pulse in your ears.
*/
const AMB = '#ffb648', INK = '#e9e4d2', DIM = '#a5a28c', GRN = '#8fe07a', RED = '#ff6a4a', a = V(), flat = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const NAMES = ['HAWK', 'BISHOP', 'ROOK', 'DUTCH', 'SPARROW', 'TANNER', 'MOSS', 'RED', 'OKORO', 'LINDQVIST', 'PAGE', 'COLE', 'VEGA', 'TINKER', 'FROST', 'BEAR', 'WREN', 'SALAZAR', 'NOVAK', 'PIKE', 'DOC', 'HOLLIS', 'KIMURA', 'ASH', 'BRANDT', 'LUCKY', 'QUINN', 'STONE', 'MARLOW', 'JUNO', 'PATCH', 'REYES', 'FINCH', 'BARO', 'SLATE', 'WICK'];
const FOES = ['VIPER', 'THE WIDOW', 'GRAVES', 'IRON JACK', 'KESTREL', 'SCAR', 'THE CROW', 'MALKOV', 'NETTLE', 'THE UNDERTAKER', 'WOLF', 'RAZOR ANN', 'OLD NAIL', 'HALF EAR', 'THE PALE ONE', 'TUSK'];
const GRADE = [['PVT', 0], ['PFC', 6], ['CPL', 16], ['SGT', 34], ['SSG', 60], ['LT', 100]], grade = (m) => { const x = m.k + m.b * 2; let g = 0; while (g < 5 && x >= GRADE[g + 1][1]) g++; return GRADE[g][0]; };
export const MASTERY = [['HANDY', 10], ['SKILLED', 40], ['EXPERT', 120], ['MASTER', 300], ['LEGEND', 750]], skill = (n) => { let k = 0; while (k < 5 && n >= MASTERY[k][1]) k++; return k; };
/** Long roads. Each one pays once, in coins. */
const GOALS = [['FIRST BLOOD', 'Win your first battle', 1, (l, d) => d.wins, 50], ['TRAVELLER', 'Win on all six maps', 6, (l) => Object.values(l.maps).filter((m) => m[1]).length, 300], ['HEADHUNTER', '100 headshots', 100, (l) => l.heads, 200], ['BROTHERS', 'Keep one squadmate alive for 10 battles', 10, (l) => l.b10, 250], ['NEMESIS', 'Finish a rival for good', 1, (l) => l.slain.length, 200], ['FAR AWAY', 'A kill from 200 metres', 200, (l) => Math.round(l.far), 150], ['ON A ROLL', '12 kills in one life', 12, (l) => l.best, 150], ['GUNSMITH', 'Be an expert with 5 guns', 5, (l) => Object.values(l.guns).filter((n) => skill(n) >= 3).length, 400], ['IRON WILL', 'Win in hardcore', 1, (l, d) => d.hardWins || 0, 300], ['OLD SOLDIER', 'Fight 50 battles', 50, (l) => l.battles, 500]];
const SAY = { kill: ['Got one!', 'He is down!', 'One less!', 'Target down!'], head: ['What a shot!', 'Clean. Very clean.', 'Right between the eyes!'], low: ['{me}! You are bleeding! Get down!', '{me}, get behind something!', 'Cover {me}!'], close: ['That was close, {me}!', 'They have seen us! Move!'], back: ['Good to have you back, {me}.', 'Thought we lost you, {me}.'], streak: ['Nobody stops {me}!', 'Leave some for us!'], start: ['Right behind you, {me}.', 'We go where you go, {me}.', 'Stay close. Nobody dies today.'], end: ['We did it. We really did it!', 'Drinks are on {me}!'] };
const pickName = (pool, used) => pick(pool.filter((n) => !used.includes(n))) || pick(pool);

export class Legacy {
  constructor(g) { this.g = g; this.men = []; this.away = []; this.barkT = 0; this.stress = 0; this.beat = 0; this.rv = null; this.rivT = 0; this.page = 'you'; this.news = []; this.lowT = 0; this.tagM = null; this.muster(); }
  get d() { const s = this.g.save.d, l = (s.leg ||= {}); for (const [k, v] of Object.entries({ squad: [], fallen: [], slain: [], guns: {}, maps: {}, goals: {}, heads: 0, far: 0, best: 0, most: 0, battles: 0, mins: 0, b10: 0, rival: null })) l[k] ??= v; return l; }
  /** Fill the empty seats with new people. */
  muster() { const l = this.d; let n = 0; while (l.squad.length < 4) { l.squad.push({ n: pickName(NAMES, [...l.squad.map((m) => m.n), ...l.fallen.slice(0, 20).map((m) => m.n)]), k: 0, b: 0 }); n++; } l.rival ||= { n: pickName(FOES, l.slain.map((m) => m.n)), w: 0, l: 0, at: '' }; return n; }
  /** In the plane: who sits where. */
  seat() { this.muster(); (this.g.army.puppets || []).forEach((s, i) => { s.sq = this.d.squad[i]; }); }
  get real() { const g = this.g; return g.mode !== 'pvp' && !g.net.guest && !g.camp && !g.zomb; }
  deploy() {
    const g = this.g; this.men = []; this.away = []; this.rv = null; this.rivT = rand(70, 110); this.stress = 0; this.told = false; this.seen = new Set(); if (!this.real) return; this.muster(); const n = Math.max(0, 4 - g.net.mates.size), L = g.army.list.filter((s) => s.team === 0 && !s.K && !s.ride && (s.role === 'assault' || s.role === 'line')).sort((p, q) => (p.role === 'line') - (q.role === 'line')), M = g.map, z = (M.dropZ || 118) * g.sg; for (let i = 0; i < n && i < L.length - 5; i++) { const s = L[i]; if (M.kind !== 'ship') { const x = [-6, 6, -11, 11][i]; if (s.spot?.busy === s) s.spot.busy = null; s.spot = null; s.at = false; s.path = s.goal = null; s.pos.set(x, M.height(x, z), z); } /* they come down with you */ this._join(s, this.d.squad[i], i); }
  }
  _join(s, m, i) { s.sq = m; s.role = 'squad'; s.slot = i; s.hp = 170; s.skill = Math.max(s.skill, 1 + Math.min(0.5, m.k * 0.006)); s.nerve = Math.max(s.nerve, 0.6); this.men.push(s); }
  /** Patched up: back from the base, and on the way to you. */
  _return(w) { const g = this.g, B = g.home.spawn, L = g.army.list.filter((s) => s.team === 0 && !s.dead && !s.K && !s.ride && !s.unit && !s.officer && !s.chief && !s.sq && (s.role === 'assault' || s.role === 'line')).sort((p, q) => flat(p.pos, B) - flat(q.pos, B)); if (!L.length) { w.t = g.time + 8; return false; } const s = L[0]; if (s.spot?.busy === s) s.spot.busy = null; s.spot = null; s.at = false; s.path = s.goal = null; this._join(s, w.m, w.i); g.say(`${w.m.n} IS BACK`, 2.6, false, 'Patched up, and on the way to you'); return true; }
  clear() { this.men = []; this.away = []; this.rv = null; this.stress = 0; if (this.tagM) this.tagM.visible = false; }
  /** Your people stay with you. Without you on the ground they hold the line. Your rival comes looking for you. */
  think(s) {
    const g = this.g, A = g.army, M = g.map, P = g.player, riv = s === this.rv, ok = !P.dead && P.mode === 'ground' && !g.station; if (!ok) { if (!riv && s.stage !== 0) s.stage = 0; return false; }
    if (s.spot) { if (s.spot.busy === s) s.spot.busy = null; s.spot = null; } s.at = false; const sg = s.team ? -1 : 1, x = P.head.x + (riv ? 0 : [-4.5, 4.5, -8, 8][s.slot]), z = P.head.z + (riv ? -14 : 3) * sg, d = Math.hypot(x - s.pos.x, z - s.pos.z), near = riv ? 9 : 5;
    if (s.target && s.tdist < 60 && d < (riv ? 45 : 22)) { s.path = s.goal = null; s.free = false; s.crouchTo = Math.random() < 0.35 ? 1 : 0; return true; } if (d < near) { s.path = s.goal = null; s.free = false; s.crouchTo = 0; return true; }
    const nd = M.nodes.length ? M.nodes[M.nearestNode(x, z)] : null; if (d > 26 && nd && Math.hypot(nd.x - x, nd.z - z) < 9) { if (!s.path || Math.hypot((s.gx ?? 1e9) - x, (s.gz ?? 1e9) - z) > 14) { s.gx = x; s.gz = z; s.goal = null; A._go(s, x, z); } } else { s.path = null; s.goal = { x, z }; s.free = true; s.crouchTo = 0; } if (d > 24 && !s.target) s.run = Math.max(s.run || 0, 1.2); return true;
  }
  _fill(t) { return t.replace(/\{me\}/g, (this.g.save.d.name || 'Soldier').slice(0, 12)); }
  /** Someone from your squad says something, if they are close and nobody else is talking. */
  bark(kind, m, force) { const g = this.g; if ((this.barkT > 0 && !force) || (!force && g.hud.cur)) return false; const s = m || this.men.filter((k) => k.sq && !k.dead && flat(k.pos, g.player.head) < 40).sort(() => Math.random() - 0.5)[0]; if (!s?.sq) return false; this.barkT = rand(13, 22); g.audio.play('radio', { pos: s.pos, gain: 0.35 }); g.say(s.sq.n, 2.6, false, this._fill(pick(SAY[kind]))); return true; }
  /** A bullet went past your head. */
  close() { this.stress = Math.min(1, this.stress + 0.13); if (this.stress > 0.6 && Math.random() < 0.2) this.bark('close'); }
  /** Somebody was killed by somebody. */
  kill(s, o) {
    const g = this.g, l = this.d, by = o.by; if (s.sq) this._fell(s); if (s === this.rv) this._beaten(s, o); if (by?.sq && s.team !== by.team) { by.sq.k++; if (Math.random() < 0.4) this.bark('kill', by); } if (by !== 'player' || s.team === g.team) return; if (o.head) { l.heads++; if (Math.random() < 0.35) this.bark('head'); }
    const w = o.weapon; if (GUNS[w]) { const n0 = l.guns[w] || 0, k = skill(n0 + 1); l.guns[w] = n0 + 1; if (k > skill(n0)) { g.save.add(k * 20, 'Mastery'); setTimeout(() => g.say(GUNS[w].name.toUpperCase() + ': ' + MASTERY[k - 1][0], 4, true, `${n0 + 1} kills with it. Plus ${k * 20} coins`), 900); } } if (g.events.streak === 5 || g.events.streak === 9) this.bark('streak');
  }
  _fell(s) {
    const g = this.g, l = this.d, m = s.sq; s.sq = null; s.role = 'assault'; s.stage = 1; this.men = this.men.filter((k) => k !== s); if (g.won !== null) return; const gone = Math.random() < (g.hard ? 0.4 : 0.16); this.stress = Math.min(1, this.stress + 0.4);
    if (gone) { l.squad = l.squad.filter((k) => k !== m); l.fallen.unshift({ n: m.n, r: grade(m), k: m.k, b: m.b, at: g.map.title || 'THE TRENCHES', d: new Date().toISOString().slice(0, 10) }); l.fallen.length = Math.min(l.fallen.length, 60); g.audio.play('bad', { gain: 0.7, ui: true }); g.say(`${m.n} IS DEAD`, 4.5, true, m.k ? `${m.k} kills, ${m.b} battles. The name goes on the wall` : 'The name goes on the wall'); } else { m.hit = (m.hit || 0) + 1; g.say(`${m.n} IS HIT`, 3.4, false, 'The medics have them. Back in a minute'); this.away.push({ m, t: g.time + rand(45, 65), i: s.slot }); } g.save.write();
  }
  /** Your rival steps onto the field. */
  _arrive() {
    const g = this.g, R = this.d.rival, P = g.player, L = g.army.list.filter((s) => s.team === 1 && !s.dead && !s.K && !s.ride && !s.unit && !s.officer && !s.chief && (s.role === 'assault' || s.role === 'line')); if (!L.length) { this.rivT = 8; return; } const s = L.sort((p, q) => flat(p.pos, P.head) - flat(q.pos, P.head))[L.length >> 1]; this.rv = s; if (s.spot?.busy === s) s.spot.busy = null; s.spot = null; s.at = false; s.role = 'rival'; s.slot = 0; s.hp = 190 + Math.min(5, R.w + R.l) * 22; s.skill = Math.max(s.skill, 1.35); s.nerve = 1; s.path = s.goal = null;
    g.audio.play('horn', { gain: 0.5, rate: 0.6, ui: true }); g.say(`${R.n} IS HERE`, 5, true, !R.w && !R.l ? 'An enemy who has picked you out. This one will remember you' : R.l && R.at ? `Still carries the scar from ${R.at}` : `Has killed you ${R.w === 1 ? 'once' : R.w + ' times'}, and wants more`);
  }
  _beaten(s, o) {
    const g = this.g, l = this.d, R = l.rival; this.rv = null; s.role = 'assault'; s.stage = 1; if (o.by !== 'player' && !o.by?.sq) return; R.l++; R.at = g.map.title || 'THE TRENCHES'; const end = R.l >= 5 || (R.l >= 3 && Math.random() < 0.5); g.save.add(end ? 200 : 60, 'Rival'); g.events.xp(end ? 200 : 60);
    if (end) { l.slain.unshift({ n: R.n, w: R.w, l: R.l, at: R.at }); l.rival = null; } setTimeout(() => g.say(end ? `${R.n} IS DEAD` : `${R.n} CRAWLED AWAY`, 5, true, end ? `It is over. ${R.w ? `Killed you ${R.w} times. Never again` : 'You never lost to this one'}` : 'Hurt, but not finished. You will meet again'), 1000); g.save.write();
  }
  /** You died. Returns what the screen should say if it was your rival. */
  died(o) { const s = o.by; this.stress = 0; if (!s || s !== this.rv) return null; const R = this.d.rival; R.w++; this.g.save.write(); return [`${R.n} GOT YOU`, pick(R.l ? ['That was for the scar.', 'You should have finished it.', 'I said we would meet again.'] : ['Remember my name.', 'Too slow.', 'Get up. I want to do it again.'])]; }
  back() { this.bark('back'); }
  /** The battle is over: write it all down. */
  report(S, won) {
    const g = this.g, l = this.d, N = this.news; N.length = 0; l.battles++; l.mins += S.t / 60; const t = g.map?.title || S.title; if (t) { const m = (l.maps[t] ||= [0, 0]); m[0]++; if (won) m[1]++; } for (const [k, v, n, u] of [['most', S.kills, 'Most kills in a battle', ''], ['best', S.best, 'Best streak', ''], ['far', S.far, 'Longest kill', ' m']]) if (v > l[k] && v > 2) { if (l[k] > 0) N.push(`New best: ${n.toLowerCase()}, ${Math.round(v)}${u}`); l[k] = v; }
    for (const m of [...this.men.map((s) => s.sq), ...this.away.map((w) => w.m)]) { if (!m) continue; const r = grade(m); m.b++; l.b10 = Math.max(l.b10, m.b); if (grade(m) !== r) N.push(`${m.n} is now ${grade(m)}`); } this.goals(); this.page = N.length ? 'you' : this.page; g.save.write();
  }
  goals() { const g = this.g, l = this.d; for (const [n, , need, f, pay] of GOALS) if (!l.goals[n] && f(l, g.save.d) >= need) { l.goals[n] = 1; this.news.push(`${n}: plus ${pay} coins`); g.save.add(pay, n); } }
  update(dt) {
    const g = this.g, P = g.player; this.barkT -= dt; this._tag(dt); if (g.phase !== 'war') { this.stress = 0; return; }
    if (!this.told && g.lived > 7 && this.men.length) { this.told = true; this.bark('start'); } if (this.real && !g.test && g.won === null && !this.rv && g.objective.stage === 'steal' && !P.dead && this.rivT < 900 && (this.rivT -= dt) <= 0) { this._arrive(); if (this.rv) this.rivT = 999; } if (this.away.length && g.won === null && g.time > this.away[0].t && this._return(this.away[0])) this.away.shift(); if (P.hp < 38 && !P.dead && (this.lowT -= dt) < 0) { this.lowT = 20; this.bark('low', null, true); }
    // Your pulse: near misses and wounds make it race
    this.stress = Math.max(0, this.stress - dt * 0.07); const x = P.dead || P.god ? 0 : Math.max(this.stress * 0.75, clamp01((62 - P.hp) / 50)); this.pulse = (this.pulse || 0) + (x - (this.pulse || 0)) * damp(x > (this.pulse || 0) ? 4 : 0.7, dt); const k = this.pulse; g.audio.loop('breath', 'breath', k > 0.12 ? clamp01(k * 1.1 - 0.1) * 0.34 : 0, { rate: 0.85 + k * 0.45 }); if (k > 0.12 && (this.beat -= dt) < 0) { this.beat = 60 / (72 + k * 78); g.audio.play('heart', { gain: 0.25 + k * 0.75, ui: true, rate: 0.95 + k * 0.12 }); for (const i of [0, 1]) g.input.buzz(i, 0.06 + k * 0.2, 45); }
  }
  /** A name over the squadmate you look at, and over your rival. */
  _tag() {
    const g = this.g, P = g.player; let m = this.tagM; if (!m) { const c = document.createElement('canvas'); c.width = 320; c.height = 64; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; m = this.tagM = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); m.userData = { c, t, n: '' }; m.visible = false; m.renderOrder = 600; g.scene.add(m); }
    let best = null, bs = 0; const look = (s, far, cone) => { const dx = s.pos.x - P.head.x, dy = s.pos.y + 0.9 - P.head.y, dz = s.pos.z - P.head.z, d = Math.hypot(dx, dy, dz) || 1, dot = (dx * P.fwd.x + dy * P.fwd.y + dz * P.fwd.z) / d; if (d < far && dot > cone && dot > bs) { bs = dot; best = [s, d]; } }; if (g.phase === 'plane') for (const s of g.army.puppets || []) { if (s.sq) look(s, 6, 0.965); } else if (g.phase === 'war') { for (const s of this.men) if (!s.dead && s.sq) look(s, 12, 0.965); if (this.rv && !this.rv.dead) look(this.rv, 70, 0.985); }
    m.visible = !!best; if (!best) return; const [s, d] = best, rv = s === this.rv, n = rv ? this.d.rival?.n || '' : `${grade(s.sq)} ${s.sq.n}`; if (m.userData.n !== n) { m.userData.n = n; const x = m.userData.c.getContext('2d'); x.clearRect(0, 0, 320, 64); x.font = `700 38px ${FONT}`; x.textAlign = 'center'; x.lineWidth = 7; x.strokeStyle = '#000b'; x.strokeText(n, 160, 45); x.fillStyle = rv ? RED : '#cfe6b8'; x.fillText(n, 160, 45); m.userData.t.needsUpdate = true; } const z = clamp(d * 0.05, 0.14, 2.4); m.scale.set(z * 5 * 0.5, z * 0.5, 1); m.position.set(s.pos.x, s.pos.y + (s.pose === 'sit' ? 1.35 : 1.42) + z * 0.1, s.pos.z);
  }
  /** The board on the wall of the plane. */
  draw(c, s) {
    const g = this.g, l = this.d, d = g.save.d, k = rankOf(d.xp || 0), N = RANKS[k + 1], bar = (x, y, w, h, f, col = AMB) => { c.fillStyle = '#2c3024'; c.fillRect(x, y, w, h); c.fillStyle = col; c.fillRect(x, y, w * clamp01(f), h); }; s.bg('SERVICE RECORD'); [['you', 'YOU'], ['squad', 'SQUAD'], ['guns', 'GUNS'], ['goals', 'GOALS']].forEach(([id, t], i) => s.button(392 + i * 148, 14, 140, 52, t, () => { this.page = id; s.redraw(); }, { size: 24, on: this.page === id }));
    if (this.page === 'you') {
      s.text(RANKS[k][0], 34, 150, 56, AMB, 'left', 700); s.text(N ? `${d.xp || 0} of ${N[1]} for ${N[0]}` : 'The highest rank there is', 34, 186, 24, DIM); bar(34, 200, 932, 12, N ? ((d.xp || 0) - RANKS[k][1]) / (N[1] - RANKS[k][1]) : 1); const L = [['Battles', l.battles], ['Victories', d.wins], ['Kills', d.kills], ['Headshots', l.heads], ['Most kills in a battle', l.most], ['Best streak', l.best], ['Longest kill', Math.round(l.far) + ' m'], ['Time in battle', l.mins < 60 ? Math.round(l.mins) + ' min' : (l.mins / 60).toFixed(1) + ' h']]; L.forEach(([t, v], i) => { const x = 34 + (i % 2) * 480, y = 262 + (i >> 1) * 52; s.text(t, x, y, 27, DIM); s.text(String(v), x + 440, y, 31, INK, 'right', 700); });
      s.text(this.news.length ? 'AFTER YOUR LAST BATTLE' : 'THE SQUAD', 34, 486, 22, AMB, 'left', 700); (this.news.length ? this.news.slice(0, 4) : [l.squad.map((m) => m.n).join(', '), l.fallen.length ? `${l.fallen.length} names on the wall` : 'Everybody is still alive']).forEach((t, i) => s.text(t, 34, 522 + i * 34, 26, INK));
    } else if (this.page === 'squad') {
      l.squad.forEach((m, i) => { const y = 92 + i * 66; c.fillStyle = '#20241a'; c.fillRect(34, y, 560, 58); s.text(`${grade(m)} ${m.n}`, 50, y + 39, 31, INK, 'left', 700); s.text(`${m.k} kills   ${m.b} battles`, 578, y + 38, 23, DIM, 'right'); }); const R = l.rival; c.fillStyle = '#2a1713'; c.fillRect(612, 92, 354, 256); s.text('YOUR RIVAL', 630, 128, 22, RED, 'left', 700); if (R) { s.text(R.n, 630, 178, 36, INK, 'left', 700); s.text(`Killed you: ${R.w}`, 630, 226, 26, DIM); s.text(`Beaten by you: ${R.l}`, 630, 262, 26, DIM); s.text(R.at ? 'Scar from ' + R.at : 'You have not met properly', 630, 306, 21, DIM); } else s.text('Somebody is coming', 630, 178, 28, DIM);
      s.text('THE WALL', 34, 398, 24, AMB, 'left', 700); if (!l.fallen.length) s.text('No names yet. Keep it that way.', 34, 436, 26, DIM); l.fallen.slice(0, 8).forEach((m, i) => { const x = 34 + (i % 2) * 476, y = 436 + (i >> 1) * 52; s.text(`${m.r} ${m.n}`, x, y, 27, INK, 'left', 700); s.text(`${m.at}, ${m.k} kills`, x, y + 23, 18, DIM); }); if (l.fallen.length > 8) s.text(`and ${l.fallen.length - 8} more`, 966, 398, 22, DIM, 'right');
    } else if (this.page === 'guns') GUN_IDS.forEach((id, i) => { const n = l.guns[id] || 0, q = skill(n), x = 34 + (i % 2) * 480, y = 112 + (i >> 1) * 62, lo = q ? MASTERY[q - 1][1] : 0, hi = MASTERY[q]?.[1]; s.text(GUNS[id].name, x, y, 25, INK, 'left', 700); s.text(q ? MASTERY[q - 1][0] : 'NEW', x + 452, y, 21, q ? GRN : DIM, 'right', 700); bar(x, y + 10, 452, 8, hi ? (n - lo) / (hi - lo) : 1, q >= 4 ? GRN : AMB); s.text(hi ? `${n} of ${hi}` : `${n} kills`, x + 452, y + 36, 16, DIM, 'right'); });
    else GOALS.forEach(([n, t, need, f, pay], i) => { const y = 92 + i * 57, v = Math.min(need, f(l, d) || 0), ok = l.goals[n]; s.text(n, 34, y + 24, 25, ok ? GRN : INK, 'left', 700); s.text(t, 300, y + 24, 23, DIM); s.text(ok ? 'DONE' : `${v} of ${need}`, 850, y + 24, 23, ok ? GRN : INK, 'right', 700); s.text(`+${pay}`, 966, y + 24, 21, DIM, 'right'); bar(34, y + 36, 932, 7, ok ? 1 : v / need, ok ? GRN : AMB); });
  }
  board(parent) { const p = (this.panel = new Panel(this.g, 1000, 680, 1.35, (c, s) => this.draw(c, s))); p.root.position.set(-1.56, 0.94, 0.84); p.root.rotation.y = Math.PI / 2; parent.add(p.root); this.g.save.on('change', () => 0); return p; }
}
