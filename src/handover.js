import { loadLib } from './net.js';

/*
  Moves the OpenAI key from the browser on your computer to the one in your headset, so nobody has to type it in VR.
  The two browsers talk straight to each other over an encrypted link. The public server only introduces them and never
  sees the key. A code works once, for five minutes.
*/
const PRE = 'dropzone-key-', ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', LIFE = 300000;
const open = async (id) => { const P = (await loadLib()).Peer, o = window.DZ_PEER || {}; return new Promise((ok, no) => { const p = id ? new P(id, o) : new P(o), k = setTimeout(() => { p.destroy(); no(new Error('slow')); }, 12000); p.once('open', () => { clearTimeout(k); ok(p); }); p.once('error', (e) => { clearTimeout(k); p.destroy(); no(e); }); }); };
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((n) => ABC[n % ABC.length]).join('');

/** On the computer. done(why) is called once, with 'sent' or 'late'. */
export async function offerKey(key, done) {
  const code = newCode(), p = await open(PRE + code); let over = false; const end = (why) => { if (over) return; over = true; clearTimeout(t); setTimeout(() => p.destroy(), 400); if (why) done(why); }, t = setTimeout(() => end('late'), LIFE);
  p.on('error', () => {}); let used = false; p.on('connection', (c) => { if (used || over) { c.close(); return; } used = true; c.on('open', () => c.send({ key })); c.on('data', (m) => { if (m?.ok) end('sent'); }); c.on('close', () => end('late')); });
  return { code, stop: () => end() };
}
/** In the headset. */
export async function fetchKey(code) {
  const p = await open(); return new Promise((ok, no) => { const end = (f, v) => { clearTimeout(t); setTimeout(() => p.destroy(), 400); f(v); }, t = setTimeout(() => end(no, new Error('slow')), 15000); p.on('error', (e) => end(no, e)); const c = p.connect(PRE + code.toUpperCase(), { reliable: true }); c.on('data', (m) => { const k = String(m?.key || ''); if (!/^sk-[\w-]{8,300}$/.test(k)) { end(no, new Error('bad')); return; } c.send({ ok: 1 }); end(ok, k); }); });
}
