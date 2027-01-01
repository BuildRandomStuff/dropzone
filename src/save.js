import { Bus, pick } from './util.js';
const KEY = 'dropzone.save.v1';

const J = (id, name, price, color, pattern) => ({ id, name, price, color, pattern });
export const SHOP = {
  jacket: [J('field', 'Field Issue', 0, '#4d5338'), J('trench', 'Trench Coat', 40, '#6b5a43'), J('night', 'Night Ops', 60, '#1f2226'), J('woodland', 'Woodland', 90, '#fff', 'woodland'), J('desert', 'Dust Storm', 90, '#fff', 'desert'), J('winter', 'Whiteout', 120, '#fff', 'winter'), J('urban', 'Rubble', 150, '#fff', 'urban'), J('tiger', 'Tiger Stripe', 250, '#fff', 'tiger'), J('crimson', 'Blood Moon', 350, '#fff', 'crimson'), J('neon', 'Night Circuit', 800, '#fff', 'neon'), J('lava', 'Magma Core', 1200, '#fff', 'lava'), J('gold', 'War Chest', 2500, '#fff', 'gold')],
  gloves: [J('black', 'Black Leather', 0, '#4b443c'), J('tan', 'Tan Leather', 25, '#8a6238'), J('red', 'Red Knuckle', 50, '#8c2018'), J('gwood', 'Woodland', 70, '#fff', 'woodland'), J('gurban', 'Rubble', 90, '#fff', 'urban'), J('gocean', 'Deep Sea', 130, '#fff', 'ocean'), J('gtiger', 'Tiger Paw', 220, '#fff', 'tiger'), J('gneon', 'Live Wire', 600, '#fff', 'neon'), J('glava', 'Hot Hands', 900, '#fff', 'lava'), J('gchrome', 'Steel Fist', 1500, '#fff', 'chrome'), J('ggold', 'Midas', 2500, '#fff', 'gold')],
  skin: [J('plain', 'Factory', 0, '#3b3e42'), J('swood', 'Woodland', 40, '#fff', 'woodland'), J('sdesert', 'Sandblast', 40, '#fff', 'desert'), J('swinter', 'Frostbite', 60, '#fff', 'winter'), J('surban', 'Concrete', 80, '#fff', 'urban'), J('sjungle', 'Viper', 110, '#fff', 'jungle'), J('socean', 'Riptide', 140, '#fff', 'ocean'), J('stiger', 'Bengal', 220, '#fff', 'tiger'), J('scrimson', 'Crimson Web', 320, '#fff', 'crimson'), J('schrome', 'Mirror', 700, '#fff', 'chrome'), J('sneon', 'Arcade', 900, '#fff', 'neon'), J('slava', 'Meltdown', 1300, '#fff', 'lava'), J('sgold', 'Solid Gold', 3000, '#fff', 'gold')],
};
export const MISSIONS = [
  ['kills', 10, 25, 'Take down 10 enemies'], ['kills', 25, 75, 'Take down 25 enemies'], ['headshot', 5, 50, 'Land 5 headshots'], ['grenade', 3, 50, 'Get 3 grenade kills'], ['knife', 2, 60, 'Get 2 knife kills'], ['mounted', 6, 50, 'Get 6 kills with a mounted gun'], ['trench', 1, 40, 'Set foot in the enemy trench'], ['paper', 1, 100, 'Steal the launch code'], ['tank', 1, 100, 'Destroy an enemy tank'], ['pistol', 4, 50, 'Get 4 pistol kills'], ['sniper', 4, 60, 'Get 4 sniper kills'], ['vehicle', 6, 60, 'Get 6 kills from a vehicle'], ['raider', 1, 80, 'Stop an enemy code thief'], ['survive', 180, 50, 'Stay alive for 3 minutes'], ['win', 1, 150, 'Win a match'], ['rocket', 3, 60, 'Get 3 rocket kills'], ['ace', 1, 80, 'Shoot down a plane'], ['event', 2, 80, 'Win 2 battle events'], ['gen', 2, 60, 'Capture 2 generators on White Peak'],
].map(([k, n, pay, text], i) => ({ id: i, k, n, pay, text }));

/** Coins, unlocks and missions, kept on this device. */
export class Save extends Bus {
  constructor() {
    super(); let d = {}; try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* first run or storage blocked */ }
    this.d = { coins: 0, owned: ['field', 'black', 'plain'], jacket: 'field', gloves: 'black', skins: { '*': 'plain' }, missions: [], kills: 0, wins: 0, xp: 0, medals: {}, hints: {}, settings: { snap: true, blood: true, difficulty: 'normal', hardcore: false, volume: 0.9 }, ...d }; this.d.missions = this.d.missions.filter((m) => MISSIONS[m.id]); while (this.d.missions.length < 3) this._deal();
  }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch { /* private browsing: progress lasts this session */ } }
  _deal() { const has = this.d.missions.map((m) => MISSIONS[m.id].k), c = MISSIONS.filter((m) => !has.includes(m.k) && m.id !== this.last); this.d.missions.push({ id: pick(c).id, n: 0 }); }
  add(n, why) { this.d.coins += n; this.write(); this.emit('coins', { n, why }); }
  progress(k, n = 1) { for (let i = 0; i < this.d.missions.length; i++) { const m = this.d.missions[i], M = MISSIONS[m.id]; if (M.k !== k) continue; m.n += n; if (m.n >= M.n) { this.last = m.id; this.d.missions.splice(i, 1); this._deal(); this.add(M.pay, 'Mission: ' + M.text); this.emit('mission', M); } } this.write(); this.emit('change'); }
  /** The secret code under CREDITS. Everything the shop has, now and later. */
  unlockAll() { const d = this.d; d.all = true; for (const c of Object.values(SHOP)) for (const it of c) if (!d.owned.includes(it.id)) d.owned.push(it.id); d.coins = Math.max(d.coins, 99999); this.write(); this.emit('look'); this.emit('change'); this.emit('coins', { n: 0, why: '' }); }
  resetStreak(k) { for (const m of this.d.missions) if (MISSIONS[m.id].k === k) m.n = 0; }
  item(cat, id) { return SHOP[cat].find((i) => i.id === id); }
  owns(id) { return !!this.d.all || this.d.owned.includes(id); }
  /** Buys if needed, then wears it. Returns 'poor', 'bought' or 'on'. */
  choose(cat, id, gun = '*') { const it = this.item(cat, id); let r = 'on'; if (!this.owns(id)) { if (this.d.coins < it.price) return 'poor'; this.d.coins -= it.price; this.d.owned.push(id); r = 'bought'; } if (cat === 'skin') { if (gun === '*') this.d.skins = { '*': id }; else this.d.skins[gun] = id; } else this.d[cat] = id; this.write(); this.emit('look'); this.emit('change'); return r; }
  skinFor(gun) { const it = this.item('skin', this.d.skins[gun] || this.d.skins['*']); return it?.pattern || 'plain'; }
  look() { const j = this.item('jacket', this.d.jacket) || SHOP.jacket[0], g = this.item('gloves', this.d.gloves) || SHOP.gloves[0]; return { jacket: j, gloves: g }; }
}
