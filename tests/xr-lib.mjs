import { open } from './lib.mjs';
/** Starts the game inside a virtual Quest 3, in a landed test-mode match, with helpers for moving the hands. */
export async function xr(port, { test = true, god = false, plane = false, map = 'trenches', w = 640, h = 360, first = false, dead = false } = {}) {
  const g = await open({ xr: true, port, w, h, first }), { page } = g; await page.click('#vr', { timeout: 40000 }); await page.waitForFunction(() => game.input.xr, null, { timeout: 20000, polling: 100 });
  await page.evaluate(async ({ test, god, plane, map, first, dead }) => {
    const D = window.xrDevice, C = [D.controllers.left, D.controllers.right], T = window.T = {}; const frame = game.frame.bind(game); let q = []; const draw = game.renderer.render.bind(game.renderer);
    game.frame = (dt, f) => { for (let k = 0; k < (T.fast || 1); k++) frame(1 / 72, f); const w = q; q = []; w.forEach((r) => r()); }; T.render = (on) => { game.renderer.render = on ? (s, c) => { game.scopes?.draw(draw); draw(s, c); } : () => {}; }; T.render(false);
    T.tick = async (n = 1) => { for (let i = 0; i < n; i++) await new Promise((r) => q.push(r)); };
    T.off = [null, null]; T.cal = async (i) => { await T.tick(4); const p = game.input.hands[i].pos; T.off[i] = { x: C[i].position.x - p.x, y: C[i].position.y - p.y, z: C[i].position.z - p.z }; };
    T.local = (v) => v.clone().sub(game.player.rig.position).applyAxisAngle({ x: 0, y: 1, z: 0 }, -game.player.yaw);
    T.set = (i, l) => C[i].position.set(l.x + T.off[i].x, l.y + T.off[i].y, l.z + T.off[i].z);
    T.move = async (i, world, n = 14) => { const a = game.input.hands[i].pos.clone(); for (let k = 1; k <= n; k++) { const b = T.local(typeof world === 'function' ? world() : world); T.set(i, a.clone().lerp(b, k / n)); await T.tick(); } for (let k = 0; k < 4; k++) { T.set(i, T.local(typeof world === 'function' ? world() : world)); await T.tick(); } };
    T.rel = (x, y, z) => () => game.player.head.clone().add(new (game.player.head.constructor)(x, y, z).applyAxisAngle({ x: 0, y: 1, z: 0 }, game.player.bodyYaw));
    T.btn = async (i, b, v = 1) => { C[i].updateButtonValue(b, v); await T.tick(3); }; T.tap = async (i, b) => { await T.btn(i, b, 1); await T.btn(i, b, 0); };
    T.key = (pan, w, h, px, py) => { pan.mesh.updateWorldMatrix(true, false); pan.mesh.geometry.computeBoundingBox(); const bb = pan.mesh.geometry.boundingBox; return pan.mesh.localToWorld(game.player.head.clone().set((px / w - 0.5) * (bb.max.x - bb.min.x), (0.5 - py / h) * (bb.max.y - bb.min.y), 0)); };
    T.poke = async (pan, w, h, px, py) => { const t = T.key(pan, w, h, px, py), P = game.player, n = P.head.clone().set(0, 0, 1).transformDirection(pan.mesh.matrixWorld), tip = () => P.head.clone().set(0, 0.01, -0.12).applyQuaternion(P.hands[1].q), at = (d) => () => t.clone().sub(tip()).addScaledVector(n, d); await T.move(1, at(0.09), 8); await T.move(1, at(-0.004), 6); await T.move(1, at(0.09), 6); };
    await T.tick(30); await T.cal(0); await T.cal(1);
    if (first) { const t0 = performance.now(); while (game.phase !== 'war' && performance.now() - t0 < 60000) { if (game.job && !game.job.done) game.job.step(150); await T.tick(3); } } else if (!plane) { if (test) game.setTest(true); if (dead) game.undead = true; game.plane.map = map; game.prepare(map); while (!game.job.step(200)) await T.tick(); game.ready = true; game.army.puppets = []; game.plane.show(false); game.sky.cabin = false; game.phase = 'fall'; game._drop(); game.player.mode = 'ground'; game.phase = 'war'; game.lived = 0; game.player.fade = game.player.fadeTo = 0; const s = game.map.bases[0].spawn; game.player.place(s.x, s.y, s.z, 0); await T.tick(10); } game.player.god = god;
  }, { test, god, plane, map, first, dead });
  let bad = 0; g.check = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${info === '' ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); };
  g.look = async (n) => { await page.evaluate(async () => { T.render(true); await T.tick(3); }); await page.waitForTimeout(250); await g.shot(n); await page.evaluate(() => T.render(false)); };
  g.end = async () => { const e = g.errors.filter((x) => !/ReadPixels|parallel/.test(x)); g.check('no errors in the console', !e.length, e.slice(0, 4).join(' | ')); await g.close(); process.exitCode = bad ? 1 : 0; };
  return g;
}
