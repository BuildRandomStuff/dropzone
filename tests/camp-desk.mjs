// A first visit with mouse and keyboard also starts in boot camp; a finished one does not.
import { open } from './lib.mjs';
let bad = 0; const check = (n, ok, i = '') => { if (!ok) bad++; console.log(`${ok ? 'pass' : 'FAIL'}  ${n}  ${JSON.stringify(i)}`); };
const [a, b] = await Promise.all([open({ port: 8226, first: true }), open({ port: 8228 })]);
for (const g of [a, b]) await g.page.click('#flat');
const r = await a.page.evaluate(async () => { game.manual = true; for (let i = 0; i < 3000 && game.phase !== 'war'; i++) { if (game.job && !game.job.done) game.job.step(150); game.frame(1 / 30, null); if (i % 20 === 0) await new Promise((r) => setTimeout(r, 4)); } for (let i = 0; i < 30; i++) game.frame(1 / 60, null); const C = game.objective, o = { phase: game.phase, t: C.L?.t, line: C.lines?.()[0] }; game.input.pressed.KeyN = true; for (let i = 0; i < 200; i++) game.frame(1 / 60, null); o.next = C.L?.t; return o; });
check('a first visit with the mouse starts in boot camp, and N salutes', r.phase === 'war' && r.t === 'SALUTE' && /N/.test(r.line) && r.next === 'MOVE', r); await a.shot('camp-desk');
const p = await b.page.evaluate(() => [game.phase, game.plane.map]); check('later visits start in the plane', p[0] === 'plane' && p[1] === 'trenches', p);
for (const g of [a, b]) { const e = g.errors.filter((x) => !/ReadPixels|parallel|ERR_|pointer/i.test(x)); check('no errors', !e.length, e.slice(0, 3)); await g.close(); } process.exit(bad ? 1 : 0);
