import { createRequire } from 'node:module'; import { serve } from './serve.mjs'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'tests/out/'; fs.mkdirSync(OUT, { recursive: true });
/** Opens the game. With xr, a virtual Quest 3 is installed before the page loads. */
export async function open({ xr = false, port = 8123, w = 960, h = 540, first = false } = {}) {
  const server = await serve(port), browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await browser.newPage({ viewport: { width: w, height: h } }); const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'))); page.on('console', (m) => { if (m.type() === 'error' || /THREE|WebGL/.test(m.text())) errors.push(m.type() + ' ' + m.text().slice(0, 600)); });
  if (xr) { await page.addInitScript({ path: ROOT + 'node_modules/iwer/build/iwer.min.js' }); await page.addInitScript(() => { const I = window.IWER || window.iwer; const d = new I.XRDevice(I.metaQuest3); d.installRuntime({ forceInstall: true }); d.stereoEnabled = false; window.xrDevice = d; }); }
  if (!first) await page.addInitScript(() => { try { if (!localStorage.getItem('dropzone.save.v1')) localStorage.setItem('dropzone.save.v1', '{"camp":1}'); } catch { /* blank page */ } });
  await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => (window.game?.phase === 'plane' && !document.getElementById('flat').disabled) || /could not start/.test(document.getElementById('note').textContent), null, { timeout: 60000, polling: 200 }).catch(() => errors.push('BOOT TIMEOUT'));
  if (await page.evaluate(() => window.game?.phase !== 'plane')) { console.log(errors.join('\n')); console.log(await page.textContent('#note')); await browser.close(); server.close(); process.exit(1); }
  return { page, errors, shot: (n) => page.screenshot({ path: `${OUT}${n}.png` }), close: async () => { await browser.close(); server.close(); } };
}
/** Step the game by hand: n frames of dt, no rendering in between. */
export const step = (page, sec, dt = 1 / 60) => page.evaluate(([s, d]) => { game.manual = true; for (let t = 0; t < s; t += d) game.frame(d, null); }, [sec, dt]);
