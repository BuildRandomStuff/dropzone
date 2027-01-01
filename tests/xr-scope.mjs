import { xr } from './xr-lib.mjs';
/* Scopes: the picture is magnified, the crosshair is where the bullet goes, and the red dot marks the same spot. */
const only = process.argv[2], g = await xr(8337, { god: true, w: 900, h: 900 }), { page, check } = g;
await page.evaluate(async () => { const THREE = await import('three'), P = game.player; window.V3 = P.head.constructor; game.army.active = false; for (const s of game.army.list) { s.dead = true; s.deadT = 99; s.pos.y = -60; } game.setWeather({ ...game.wx, fall: 0, fog: 0 }); await T.tick(5);
  window.fw = new V3(0, 0, -1).applyAxisAngle({ x: 0, y: 1, z: 0 }, P.bodyYaw); window.eye = P.head.clone();
  const t = new THREE.Group(), c = document.createElement('canvas'); c.width = c.height = 256; const k = c.getContext('2d'); ['#fff', '#111', '#fff', '#111', '#e22'].forEach((s, i) => { k.fillStyle = s; k.beginPath(); k.arc(128, 128, 128 - i * 25, 0, 7); k.fill(); }); const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthTest: false, transparent: true })); m.renderOrder = 900; t.add(m); game.scene.add(t); window.tgt = t;
  /* hold a gun so its eyepiece is right in front of your eye */
  window.hold = async (id, gap = 0.1, dx = 0, dy = 0) => { const W = game.weapons, { SIGHTS } = await import('/src/scope.js'), S = SIGHTS[id]; W.dropAll(); await T.btn(1, 'squeeze', 0); await T.move(1, T.rel(0.25, -0.1, -0.3), 4); W.take(id, 1); window.xrDevice.controllers.right.updateButtonValue('squeeze', 1); await T.tick(3); const gun = W.gunIn(1); window.gun = gun; game.hud.cur = null; game.hud.say('', 0); await T.move(1, () => P.head.clone().addScaledVector(fw, gap + S.z).add(new V3(dx, dy - S.y, 0)), 10); await T.tick(25); return gun; };
});
for (const id of only ? [only] : ['longbow', 'reaper', 'lynx', 'scarab']) {
  const r = await page.evaluate(async (id) => { const o = {}, gun = await hold(id, 0.1, id === 'longbow' ? 0 : -0.032), G = game.scopes; o.on = G.aims(gun); const d = new V3(0, 0, -1).applyQuaternion(G.dir), from = gun.root.localToWorld(new V3().fromArray(gun.def.muzzle)); tgt.position.copy(from).addScaledVector(d, 90); tgt.lookAt(from); o.fov = +G.cam.fov.toFixed(2); const was = game.shoot; let hit = null; game.shoot = (q) => { hit ||= q; }; const sp = gun.def.spread; gun.def.spread = 0; gun.chambered = true; gun.cool = 0; game.weapons.fire(gun, 1); gun.def.spread = sp; game.shoot = was; const l = hit.from.clone().addScaledVector(hit.dir, 90); o.miss = +l.distanceTo(tgt.position).toFixed(3); await T.tick(60); return o; }, id);
  await g.look('scope-' + id); const c = await page.evaluate(async () => { const G = game.scopes, r = game.renderer, n = G.n, px = new Uint16Array(4), THREE = await import('three'), at = async (x, y) => { r.readRenderTargetPixels(G.rt, x, y, 1, 1, px); return [0, 1, 2].map((i) => +THREE.DataUtils.fromHalfFloat(px[i]).toFixed(2)); }; return [await at(n / 2, n / 2), n]; });
  check(`${id}: you see the target closer, and the bullet hits the middle`, r.on && r.fov < 12 && r.miss < 0.06 && c[0][0] > 0.3 && c[0][1] < 0.25, { ...r, c });
}
if (!only) {
  const o = await page.evaluate(async () => { const o = {}, gun = game.weapons.gunIn(1), P = game.player; await T.move(1, T.rel(0.25, -0.3, -0.35), 10); await T.tick(20); o.down = [!!game.scopes.gun, gun.sight.k]; const p = await hold('patriot', 0.25, -0.032); o.dot = !!p.sight.S.dot; const from = p.root.localToWorld(new V3().fromArray(p.def.muzzle)), d = new V3(0, 0, -1).applyQuaternion(p.root.quaternion); tgt.position.copy(from).addScaledVector(d, 45); tgt.lookAt(from); return o; });
  check('lower the gun and nothing extra is drawn', !o.down[0] && o.down[1] === 0, o.down); await g.look('scope-dot');
}
await g.end();
