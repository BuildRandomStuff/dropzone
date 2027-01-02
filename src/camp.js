import { HUE } from './signal.js';
import * as THREE from 'three';
import { TrenchMap, Site } from './map.js';
import { GunRack } from './plane.js';
import { Soldier } from './ai.js';
import { Panel } from './ui.js';
import { boxUV, cbox, merge, paint } from './geo.js';
import { V, angDiff, clamp01, damp, rand } from './util.js';
import { salute } from './salute.js';

/*
  Boot camp. A training field in front of your own base, with no enemies. The sergeant waits at each station, a board
  floats beside you with what to do, and the next lesson starts when you have really done it.
*/
const a = V(), b = V(), INK = '#e8e6d6', DIM = '#a8a68f', AMB = '#ffb648', GRN = '#9fe0a6', flat = (p, x, z) => Math.hypot(p.x - x, p.z - z);
export const CHAPTERS = ['THE BASICS', 'GUNS', 'THE BATTLE', 'DRIVING', 'FLYING'];

export class CampMap extends TrenchMap {
  constructor(scene, quality) { super(scene, quality); this.title = 'BOOT CAMP'; this.camp = true; this.dropZ = 186; this.orders = ['Look for the sergeant and the board beside you', '']; this.morePads = [{ x: 0, z: 166, r: 25, f: 8 }]; }
  /** The training field. Everything stands between the front and the base. */
  *_extra() {
    const s = (x, z, yaw = 0) => new Site(this, x, z, yaw), T = 0xa3937a, bags = (x, z, yaw, n = 5, rows = 3) => { const p = s(x, z, yaw); for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) p.geo(this._bag, 'bag', (i - (n - 1) / 2) * 0.56 + (r % 2) * 0.24, 0.08 + r * 0.19, 0, { ry: (this.R() - 0.5) * 0.25, tint: 0xe3d8c2 }); const c = p.pt(0, rows * 0.1, 0); this.world.addBox(c.x, c.y, c.z, n * 0.28 + 0.1, rows * 0.1, 0.2, p.q, { kind: 'bag' }); };
    // A crate wall to climb
    { const p = s(-9, 172); p.solid('wood', 3.4, 1.25, 3, 0, 0.6, 0, { tint: 0x8b7a5c }); p.solid('wood', 1.6, 0.6, 1.2, 1.9, 0.3, 1.9, { tint: T }); for (const x of [-1.6, 1.6]) for (const z of [-1.4, 1.4]) p.solid('wood', 0.14, 1.34, 0.14, x, 0.64, z, { tint: 0x5e5343 }); }
    // The firing line, with a low wall to lean on and a bank of earth behind the targets
    bags(7, 164.5, 0, 9); bags(13.5, 164.5, 0, 9); for (const x of [2.5, 18]) { const p = s(x, 165); p.solid('wood', 0.16, 2.4, 0.16, 0, 1.1, 0, { tint: 0x5e5343 }); p.solid('metal', 0.9, 0.4, 0.05, 0, 2, 0, { tint: 0x8c2018 }); }
    // The grenade pit and the line you throw from
    for (let i = 0; i < 12; i++) { const k = i / 12 * 6.283; bags(-12 + Math.cos(k) * 4, 148 + Math.sin(k) * 4, Math.PI / 2 - k, 3, 2); } bags(-12, 163.5, 0, 7, 3);
    yield; this._bunker(-20, 176, Math.PI / 2 + Math.PI, 3.6, 3.2, 2.5, {}); const t = s(20.5, 172, Math.PI / 2); for (const x of [-2.6, 2.6]) t.solid('wood', 0.16, 2.5, 0.16, x, 1.15, 0.5, { tint: 0x84755f }); t.solid('wood', 5.4, 2.1, 0.1, 0, 1.05, 0.55, { tint: T }); t.solid('metal', 6, 0.06, 2.4, 0, 2.45, -0.2, { rx: 0.06, tint: 0x6a5a48 }); this.rackSite = t;
  }
}

/** A plywood man that drops when he is hit and stands up again. */
class Dummy {
  constructor(c, x, z, hay) {
    const g = c.g, M = c.map, y = M.height(x, z), W = M.world, q = new THREE.Quaternion(), mk = (o) => ({ team: 1, dead: false, pos: V(x, y, z), hurt: (n, k) => this.hit(k, o) }); this.c = c; this.at = V(x, y, z); this.down = 0; this.k = 0; this.hay = hay; this.n = 0; this.heads = 0;
    const P = hay ? [paint(cbox(0.5, 0.72, 0.34, 0.1).translate(0, 0.62, 0), 0xc2a866), paint(new THREE.SphereGeometry(0.16, 12, 9).translate(0, 1.14, 0), 0xc9b078), paint(cbox(0.54, 0.05, 0.38, 0.02).translate(0, 0.5, 0), 0x5a4a30), paint(cbox(0.07, 1, 0.07).translate(0, 0.3, 0.02), 0x6d5a42)] : [paint(cbox(0.52, 0.66, 0.03, 0.02).translate(0, 0.6, 0), 0xb99f74), paint(cbox(0.24, 0.27, 0.03, 0.05).translate(0, 1.07, 0), 0xb99f74), paint(cbox(0.3, 0.3, 0.012, 0.01).translate(0, 0.66, 0.018), 0x9b2a1c), paint(cbox(0.14, 0.14, 0.014, 0.01).translate(0, 0.66, 0.02), 0xe8e0cc), paint(cbox(0.11, 0.11, 0.014, 0.01).translate(0, 1.08, 0.018), 0x9b2a1c), paint(cbox(0.06, 0.5, 0.05).translate(0, 0.1, -0.02), 0x6d5a42)];
    this.m = new THREE.Mesh(boxUV(merge(P), 1), M.mats.wood); this.m.castShadow = true; this.m.position.copy(this.at); M.group.add(this.m); this.boxes = [W.addBox(x, y + 0.6, z, 0.26, 0.34, hay ? 0.17 : 0.03, q, { kind: 'wood', ref: mk('body') }), W.addBox(x, y + 1.08, z, 0.13, 0.14, hay ? 0.14 : 0.03, q, { kind: 'wood', ref: mk('head') })]; void g;
  }
  hit(k, part) { if (this.down > 0) return; this.down = 2.2; this.n++; if (part === 'head') this.heads++; for (const o of this.boxes) o.enabled = false; this.c.g.audio.play(this.hay ? 'flesh' : 'metalHit', { pos: this.at, gain: 0.7, rate: this.hay ? 0.8 : 1.5 }); }
  update(dt) { if (this.down > 0 && (this.down -= dt) <= 0) for (const o of this.boxes) o.enabled = true; this.k += ((this.down > 0 ? 1 : 0) - this.k) * damp(this.down > 0 ? 14 : 5, dt); this.m.rotation.x = -1.45 * this.k; }
}

/* One lesson: c chapter, t title, x what to do with controllers, d with a keyboard, at where the sergeant stands, ok done or how far, in on starting. */
const READ = [
  ['HOW YOU WIN', ['Every map has its own way to win. Your watch', 'and the board in your bunker say what is next.', '', 'THE TRENCHES: steal the code from their bunker,', 'type it in at home and launch.', 'IRON TIDE: plant charges and sink their ship.', 'WHITE PEAK: hold the generators, fire the summit gun.']],
  ['HOW YOU WIN', ['RUINED CITY: cut the power, close the valves in', 'the factory, pull the core and get out.', 'BLACKWOOD: find the parts of a fallen satellite', 'and carry them to your uplink.', 'DUST BASE: blow up their missile launchers, then', 'mark their bunker for your bombers.']],
  ['WHO YOU FIGHT', ['Soldiers hear shots, flank you and throw grenades.', 'Robots come later in the battle. Hit their weak spots.', '', 'A COMMANDER hides behind their lines and sends', 'platoons. Nobody tells you where. Spot his flag and', 'drop him, and his whole platoon runs.', 'Enemy fighters dive on you. Get under cover.']],
  ['FINDING YOUR WAY', ['Nothing floats in the air to guide you. Look for smoke:', 'amber is the job, green is yours, red is theirs,', 'white belongs to nobody, blue is supplies.', 'The compass on your watch shows the same colours.', '', 'Binoculars hang in the middle of your chest. Hold', 'them to your eyes. Your squad also calls out enemies.']],
  ['STAYING ALIVE', ['A shot in the head kills. Health grows back slowly.', 'A few hits in one arm take it off. A stim grows it', 'back. You carry two. Get more at your base or from', 'supply crates: look for blue smoke.', '', 'A whistle means a shell is coming. Get low or get', 'inside. You are back in 5 seconds if you die, except', 'in HARDCORE, where one death starts the battle again.']],
  ['GOING FURTHER', ['Kills in a row bring recon, artillery and air strikes.', 'Experience raises your rank. Coins buy looks only.', 'Every gun is free.', '', 'Play with up to 6 friends: make a code in the plane', 'and they join it. Fight together or green against red.', 'Weather and its storms are on the board by the door.']]];
const LESSONS = [
  { c: 0, t: 'SALUTE', at: [1.5, 182], x: ['Raise an empty hand to your brow', 'and hold it there.'], d: ['Press N to salute.'], in: (c) => { c.n0 = c.g.salutes.n; c.guide(3); }, ok: (c) => c.g.salutes.n > c.n0 },
  { c: 0, t: 'MOVE', at: [2, 173.5], go: [0, 174], x: ['You have no legs. Put a hand on the ground', 'and push yourself forward, like a gorilla.', 'Right thumbstick turns you.', 'Get to the green smoke.'], d: ['W A S D to move, Shift to sprint,', 'mouse to look. Get to the green smoke.'], ok: (c) => c.near(0, 174, 1.8) },
  { c: 0, t: 'JUMP', at: [-5, 175], x: ['Push down hard with both hands at once', 'and you leave the ground. Jump high.'], d: ['Space to jump.'], ok: (c) => clamp01((c.air - 0.35) / 0.35) >= 1 },
  { c: 0, t: 'CLIMB', at: [-5.4, 173], go: [-9, 172], x: ['You can hold on to anything.', 'Reach up, pull yourself onto the big crate.'], d: ['Jump on the small crate, then the big one.'], ok: (c) => c.near(-9, 172, 1.9) && c.P.head.y > c.map.height(-13, 172) + 1.7 },
  { c: 1, t: 'DRAW YOUR PISTOL', at: [5, 168.5], go: [7, 166.5], x: ['Go to the firing line. Reach down to your', 'right hip and squeeze grip.'], d: ['Go to the firing line.', 'Press 1 for your pistol.'], ok: (c) => c.near(9, 166, 7) && c.gun?.def.pistol },
  { c: 1, t: 'SHOOT', at: [4.2, 167.5], go: [7, 166.5], x: ['Hold it out, look along the sights and pull', 'the trigger. Your other hand steadies it.', 'Drop three targets.'], d: ['Left click fires, right click aims.', 'Drop three targets.'], in: (c) => (c.n0 = c.hits()), ok: (c) => (c.hits() - c.n0) / 3 },
  { c: 1, t: 'RELOAD', at: [4.2, 167.5], in: (c) => c.empty(), x: ['Your gun is empty.', '1  Grab a magazine from your left hip', '2  Knock the old one out with it', '3  Push the new one in', '4  Pull the slide or handle back, let go'], d: ['Your gun is empty. Press R.'], ok: (c) => c.reload(), part: (c) => c.step },
  { c: 1, t: 'TAKE A RIFLE', at: [17.5, 174.5], go: [19, 172], x: ['The rack holds every gun, and all are free.', 'Grip one to take it. Two go on your back.', 'Let go and reach over your shoulder', 'to draw it again.'], d: ['Look at a gun on the rack and press E.', '2 and 3 are your back guns.'], ok: (c) => c.gun && !c.gun.def.pistol && c.gun.def.mode !== 'single' },
  { c: 1, t: 'HEADSHOT', at: [4.2, 167.5], go: [9, 166.5], x: ['Back to the line. One shot in the head', 'kills anyone. Hit a target in the head,', 'with both hands on the gun.'], d: ['Back to the line. Hit a target in the head.'], in: (c) => (c.n0 = c.heads()), ok: (c) => c.heads() > c.n0 },
  { c: 1, t: 'GRENADE', at: [-9, 165.5], go: [-12, 165], x: ['Stand behind the bags. Press Y for a grenade.', 'Lift it to your mouth and click the trigger', 'to pull the pin. Squeeze grip, swing, let go.', 'Land it in the ring of bags.'], d: ['Stand behind the bags. G throws a grenade.', 'Land it in the ring of bags.'], in: (c) => (c.pit = false), ok: (c) => c.pit },
  { c: 1, t: 'KNIFE', at: [-15, 167], go: [-16, 169.5], x: ['Your knife is on the left of your chest.', 'Grip it and slash the straw man.'], d: ['Get close to the straw man and press V.'], in: (c) => (c.n0 = c.straw.n), ok: (c) => c.straw.n > c.n0 },
  { c: 1, t: 'STIM', at: [-15, 167], x: ['You are hurt. Two stims hang on the right of your', 'chest. Pull one off, hold it away from you,', 'then stab it into your body or your other arm.'], d: ['You are hurt. Press Q to use a stim.'], in: (c) => { const s = c.g.stims; c.n0 = s.used; s.fill(); c.P.hp = 25; }, ok: (c) => c.g.stims.used > c.n0 },
  { c: 2, t: 'TAKE COVER', at: [-15, 178.5], go: [-20, 176], x: ['Get inside the shelter and slap the red button.', 'Nothing gets through a closed steel door.'], d: ['Get inside the shelter.', 'Look at the red button and press E.'], ok: (c) => c.near(-20, 176, 2.6) && c.door && c.door.open < 0.1 },
  { c: 2, t: 'YOUR WATCH', at: [-14, 180], x: ['Open the door again. Raise your left hand and', 'look at your watch, or press X. Health, orders', 'and every setting are there.'], d: ['Your orders and ammo are in the corner.', 'In a headset they are on your watch.'], ok: (c) => !c.g.input.xr ? c.t > 6 : c.g.hud.wristOn && c.t > 1 },
  { c: 2, t: 'FLARE', at: [17.5, 174.5], go: [19, 172], x: ['Take the Flare Gun from the rack and fire it', 'at the sky. A friendly fighter comes', 'to cover you for a while.'], d: ['Take the Flare Gun from the rack (E)', 'and fire it at the sky.'], in: (c) => (c.flare = false), ok: (c) => c.flare },
  { c: 2, t: 'READ THIS', at: null, read: READ, ok: (c) => c.page >= READ.length },
  { c: 3, t: 'TRUCK', warp: [-6, 208, 2.36], at: [-10, 212], go: [-14, 216], x: ['Grip the wheel to get in. Turn it to steer.', 'Right trigger drives, left trigger brakes.', 'X is the horn. Drive 40 metres.', 'It is heavy: slow down before you turn.'], d: ['Press E at the truck. W A S D drives.', 'Drive 40 metres.'], in: (c) => (c.n0 = c.far = 0), ok: (c) => c.drove('truck', dtOf(c)) / 40 },
  { c: 3, t: 'TANK', at: [11, 212], go: [14, 216], x: ['Press B to leave the truck. Grip the tank hatch.', 'Look at a place, press A: your driver goes there.', 'Look near an enemy and the gun locks on.', 'Hold the right trigger. Fire the cannon twice.'], d: ['E to leave the truck, E to enter the tank.', 'Look at a place, press G: your driver goes there.', 'Hold click. Fire the cannon twice.'], in: (c) => { c.n0 = 0; c.cd = 0; }, ok: (c) => c.shots('tank') / 2 },
  { c: 3, t: 'HELICOPTER', warp: [-62, 262, Math.PI / 2], at: [-64, 259], go: [-72, 264], x: ['Get in. Left lever: up, down and turn.', 'Middle stick: lean it to fly that way.', 'Climb to 15 metres.'], d: ['Press E to get in. Space climbs, Shift goes down.', 'Climb to 15 metres.'], ok: (c) => { const s = c.g.station; return s?.name === 'heli' ? (s.pos.y - c.map.height(s.pos.x, s.pos.z)) / 15 : 0; } },
  { c: 3, t: 'LAND IT', at: [-64, 259], go: [-72, 264], x: ['Now come down gently and press B to get out.', 'Land on your own pad to fill up', 'fuel, rounds and rockets.'], d: ['Come down gently and press E to get out.', 'Your own pad fills it up again.'], ok: (c) => !c.g.station && c.P.mode === 'ground' && c.t > 1 },
  { c: 4, t: 'PICK A PLANE', warp: [2.6, 262, -Math.PI / 2], at: null, x: ['Touch a plane on the wall of your bunker.', 'You have limited fuel and weapons.', 'Leave it, and a new one takes a while.'], d: ['Click a plane on the wall of your bunker.'], in: (c) => (c.g.airT = 0), ok: (c) => !!c.g.station?.air },
  { c: 4, t: 'FLY', at: null, air: 1, x: ['Right stick banks and lifts the nose.', 'The lever sets your speed. Triggers fire.', 'Fire your guns and fly for 15 seconds.'], d: ['W S A D tilt, Shift and Ctrl change speed.', 'Click fires. Fly for 15 seconds.'], in: (c) => { c.n0 = 0; c.shot = false; }, ok: (c) => c.fly() },
  { c: 4, t: 'JUMP OUT', at: null, air: 2, x: ['Fuel runs out, and then the plane is lost.', 'Press B to jump out.'], d: ['Press E to jump out.'], ok: (c) => !c.g.station && ['fall', 'chute'].includes(c.P.mode) },
  { c: 4, t: 'PARACHUTE', at: null, air: 3, x: ['Grip the strap on your chest, or press A.', 'Then look at the spot where you want to land.', 'Your knife above your head cuts the lines.'], d: ['Space opens it. Look where you want to land.', 'V cuts the lines.'], ok: (c) => c.P.mode === 'ground' && c.t > 1 },
];
const dtOf = (c) => c.dt;

export class Camp {
  constructor(g) { this.g = g; this.kind = 'camp'; this.stage = 'off'; this.paper = { state: 'none' }; this.boards = [{}, {}]; this.n = [0, 0]; }
  get me() { return 0; } get foe() { return 1; } get P() { return this.g.player; } get L() { return LESSONS[this.i]; } get gun() { return this.g.weapons.gunIn(1) || this.g.weapons.gunIn(0); }
  setup(map) {
    const g = this.g; this.map = map; this.stage = 'steal'; this.i = -1; this.page = 0; this.won = 0; this.t = 0; this.sayT = 0; this.air = 0; this.nades = new Map(); this.flares = new Set(); this.siren = 0; this.menu = false; this.warpT = 0;
    this.men = [[7, 151], [10, 147], [13.5, 150], [9, 139], [14.5, 134]].map(([x, z]) => new Dummy(this, x, z)); this.straw = new Dummy(this, -16.6, 168.2, true); this.rack = new GunRack(g, map.group, map.rackSite.m.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, 0.45)), 5.2, undefined, 3, 0.36, 0.36); this.door = map.doors.find((d) => flat(d.center, -20, 176) < 5);
    this.goal = null;
    this.sgt = new Soldier(0, 'pal', 3); this.sgt.chief = true; this.sgt.pose = 'sit'; this.sgt.aimW = 0; const p = (this.board = new Panel(g, 960, 620, 1.25, (c, s) => this._board(c, s))); p.root.visible = false; map.group.add(p.root);
  }
  onDeath() {} carrier() { return null; } lostCarrier() {} netTake() {} netRecover() {} netStage() {} launch() {} net() {} pack() { return {}; } apply() {} raiderThink() {} raiderDown() {}
  brief() { const L = this.L; if (!L || this.g.phase !== 'war') return null; return ['BOOT CAMP: ' + L.t, this.lines()[0] || '']; }
  lines() { const L = this.L; if (!L) return []; return L.read ? L.read[Math.min(this.page, L.read.length - 1)][1] : this.g.input.xr ? L.x : L.d; }
  near(x, z, r) { return flat(this.P.head, x, z) < r; }
  hits() { return this.men.reduce((n, k) => n + k.n, 0); } heads() { return this.men.reduce((n, k) => n + k.heads, 0); }
  guide(t) { salute(this.sgt, t, this.P.head, 0.3); }
  empty() { let u = this.gun; if (!u) { u = this.g.weapons.slots.hip; } u.ammo = 0; u.chambered = false; u.hasMag = true; u.told = 1; this.step = 0; }
  reload() { const u = this.gun, H = this.P.hands; if (!u) return 0; const has = H.some((h) => h.held?.type === 'mag'); this.step = u.chambered && u.ammo > 0 ? 4 : u.hasMag && u.ammo > 0 ? 3 : !u.hasMag ? 2 : has ? 1 : Math.min(this.step, 1); return this.step / 4; }
  drove(name, dt) { const s = this.g.station; if (s?.name === name && !s.dead) this.far += Math.abs(s.v || 0) * dt; return this.far; }
  shots(name) { const s = this.g.station; if (s?.name === name) { if (s.cd > this.cd + 0.5) this.n0++; this.cd = Math.max(0, s.cd); } return this.n0; }
  fly() { const s = this.g.station; if (!s?.air) return 0; if (this.rd0 !== undefined && s.rds + s.ms < this.rd0) this.shot = true; this.rd0 = s.rds + s.ms; this.n0 += this.dt; const k = Math.min(1, this.n0 / 15); return this.shot || s.kind === 'recon' ? k : Math.min(k, 0.9); }
  /** A slash near the straw man. */
  stab(p) { if (this.straw.down > 0 || flat(p, this.straw.at.x, this.straw.at.z) > 0.5 || p.y > this.straw.at.y + 1.5) return false; this.straw.hit({}, 'body'); return true; }
  /** Start a lesson. */
  begin(i) {
    const g = this.g, L0 = LESSONS[this.i]; this.i = i; const L = this.L; this.t = 0; this.page = 0; this.sayT = 13; this.rd0 = undefined; if (!L) { this._done(); return; } if (L.warp && (!L0 || L0.c !== L.c || L.warp[3] || flat(this.P.head, L.warp[0], L.warp[1]) > 14)) this._warp(L.warp);
    L.in?.(this); this._stand(); this.goal = L.go ? V(L.go[0], this.map.height(...L.go), L.go[1]) : null; g.audio.play('radio', { pos: this.sgt.pos, gain: 0.5, rate: 0.9 }); if (L.air || g.station) g.say(L.t, 3.4, true, this.lines()[0]); this.place(); this.board.redraw(); g.save.d.campAt = i; g.save.write();
  }
  _stand() { const L = this.L, s = this.sgt, p = L.at; this.show = !!p; if (!p) return; s.pos.set(p[0], this.map.height(p[0], p[1]), p[1]); }
  _warp([x, z, yaw]) { const g = this.g, P = this.P; if (g.station) g.station.exit(); g.chute.visible = false; P.mode = 'ground'; P.vel.set(0, 0, 0); P.place(x, this.map.height(x, z) + 1, z, yaw); P.fade = 1; P.fadeIn(0.8); }
  /** The board floats in front of you and a little to the left. */
  place() { const P = this.P, r = this.board.root, y = Math.atan2(-P.fwd.x, -P.fwd.z) + 0.42; r.position.set(P.head.x - Math.sin(y) * 1.75, Math.max(P.head.y - 0.12, this.map.height(P.head.x - Math.sin(y) * 1.75, P.head.z - Math.cos(y) * 1.75) + 0.75), P.head.z - Math.cos(y) * 1.75); r.rotation.set(0, y, 0); }
  next() { this.begin(this.i + 1); }
  _board(c, s) {
    const g = this.g, L = this.L; if (!L) return; if (this.menu) { s.bg('CHOOSE A LESSON'); CHAPTERS.forEach((t, i) => s.button(40, 90 + i * 84, 560, 74, t, () => { this.menu = false; this.begin(LESSONS.findIndex((l) => l.c === i)); }, { size: 32, on: L.c === i })); s.button(640, 90, 280, 74, 'GO BACK', () => { this.menu = false; s.redraw(); }, { size: 28 }); s.button(640, 174, 280, 74, 'LEAVE CAMP', () => { this.menu = false; g.toPlane(); }, { size: 28 }); return; }
    s.bg(''); s.text(CHAPTERS[L.c], 34, 58, 26, DIM, 'left', 700); s.text(`${this.i + 1} of ${LESSONS.length}`, 926, 58, 26, DIM, 'right', 700); c.fillStyle = '#2c3024'; c.fillRect(34, 76, 892, 8); c.fillStyle = AMB; c.fillRect(34, 76, 892 * this.i / LESSONS.length, 8);
    s.text(L.read ? L.read[Math.min(this.page, READ.length - 1)][0] : L.t, 34, 150, 54, AMB, 'left', 700); this.lines().forEach((t, i) => { const k = L.part && g.input.xr && i && i <= this.step; s.text(t, 34, 206 + i * 43, 33, k ? GRN : INK); if (k) s.text('DONE', 926, 206 + i * 43, 26, GRN, 'right', 700); });
    if (L.read) s.button(640, 522, 286, 74, this.page < READ.length - 1 ? 'NEXT' : 'GOT IT', () => { this.page++; s.redraw(); }, { size: 32, on: true }); else { c.fillStyle = '#2c3024'; c.fillRect(34, 488, 892, 16); c.fillStyle = GRN; c.fillRect(34, 488, 892 * clamp01(this.bar || 0), 16); s.button(640, 522, 286, 74, 'SKIP', () => this.next(), { size: 30 }); }
    s.button(34, 522, 286, 74, 'ALL LESSONS', () => { this.menu = true; s.redraw(); }, { size: 30 });
  }
  update(dt) {
    const g = this.g, P = this.P; this.dt = dt; this.t += dt; for (const k of this.men) k.update(dt); this.straw?.update(dt); const on = g.phase === 'war'; if (this.stage === 'off' || this.stage === 'done') { this.board.root.visible = false; return; }
    if (on && this.i < 0) { g.army.puppets = [this.sgt]; const at = g.save.d.camp ? 0 : LESSONS[g.save.d.campAt | 0]?.c || 0; /* a visit you broke off goes on with its chapter */ this.begin(LESSONS.findIndex((l) => l.c === at)); } if (!on || this.i < 0) return;
    // what you throw and fire
    for (const p of g.projectiles) if (p.by === 'player') { if (p.type === 'grenade') { const q = this.nades.get(p) || V(); q.copy(p.pos); this.nades.set(p, q); } else if (p.type === 'flare') this.flare = true; } for (const [p, q] of this.nades) if (!g.projectiles.includes(p)) { this.nades.delete(p); if (flat(q, -12, 148) < 5) this.pit = true; else if (this.L.t === 'GRENADE') g.say('Good throw. Now land it in the ring of bags.', 3); }
    const h = P.head.y - this.map.height(P.head.x, P.head.z); this.air = P.mode === 'ground' && !P.grounded ? Math.max(this.air, h - 1) : 0;
    const L = this.L; if (L.air && !g.station && (L.air < 3 ? P.mode === 'ground' && this.t > 1 : false)) { this.begin(LESSONS.findIndex((l) => l.t === 'PICK A PLANE')); return; }
    const r = P.dead ? 0 : L.ok(this, dt), v = r === true ? 1 : r || 0; if (this.won > 0) { if ((this.won -= dt) <= 0) this.next(); } else if (v >= 1) { this.won = 1.3; this.guide(1.2); g.audio.play('good', { gain: 0.6, ui: true }); g.say('GOOD', 1.4, true, ''); g.input.buzz(0, 0.5, 60); g.input.buzz(1, 0.5, 60); }
    const bar = Math.round(v * 20) / 20; if (bar !== this.bar || this.step !== this.st0) { this.bar = bar; this.st0 = this.step; this.board.redraw(); } const ride = !!g.station || P.mode !== 'ground' || P.dead; this.board.root.visible = !ride; if (!ride && (this.was || flat(this.board.root.position, P.head.x, P.head.z) > (L.read ? 3 : 5))) this.place(); this.was = ride;
    if ((this.sayT -= dt) < 0 && ride && !(this.won > 0)) { this.sayT = 12; const l = this.lines(); g.say(L.t, 4, false, l[(this.sn = (this.sn || 0) + 1) % l.length]); }
    const s = this.sgt; if (!this.show) { s.pos.y = -60; return; } s.yaw += angDiff(s.yaw, Math.atan2(-(P.head.x - s.pos.x), -(P.head.z - s.pos.z))) * damp(5, dt); if (this.goal) g.signals.at('camp', this.goal, HUE.us, { name: 'GO HERE', size: 0.6 }); void a; void b; void rand;
  }
  _done() {
    const g = this.g, first = !g.save.d.camp; this.stage = 'done'; this.goal = null; this.board.root.visible = false; g.save.d.camp = 1; g.save.d.campAt = 0; if (first) g.save.add(150, 'Boot camp finished'); else g.save.write(); g.audio.play('good', { gain: 1, ui: true }); g.say('YOU ARE READY, SOLDIER', 6, true, first ? 'Boot camp finished. Now go and make a name for yourself' : 'Back to the plane'); g.won = null; for (const s of g.army.list) if (!s.dead && flat(s.pos, this.P.head.x, this.P.head.z) < 60) salute(s, 5, this.P.head, rand(0.1, 0.8)); setTimeout(() => { if (g.objective === this && g.phase === 'war') g.toPlane(); }, 6500);
  }
}
