/*
  ChatGPT as the enemy commander. Off unless the player puts their own OpenAI key on the start page. The key stays in
  this browser and is only ever sent to OpenAI. It never goes to other players, and nothing here writes it to the console.
  Every so often the battle is described in a few numbers, and ChatGPT picks orders from a fixed list. The soldiers
  carry them out. No answer, a wrong key or no internet: the built-in commander just carries on.
*/
const URL0 = 'https://api.openai.com/v1/', KEY = 'dropzone.ai.key', OFF = 'dropzone.ai.off', MODEL = 'dropzone.ai.model', EVERY = 42, MOST = 24, WAIT = 9000;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* storage blocked */ } return v || ''; };
/** Small, quick models first. Models get retired, so the choice is made from what the key can really use. */
const LIKE = [/^gpt-[\d.]+-luna$/, /^gpt-[\d.]+-nano$/, /^gpt-[\d.]+-mini$/, /^gpt-[\d.]+-terra$/, /^gpt-4o-mini$/, /^gpt-[\d.]+$/], num = (s) => parseFloat(s.slice(4)) || 0;
export const choose = (ids) => { for (const r of LIKE) { const l = ids.filter((i) => r.test(i)).sort((a, b) => num(b) - num(a)); if (l.length) return l[0]; } return ''; };

const TARGETS = ['their_position', 'left', 'centre', 'right'], SIDES = ['left', 'right', 'straight'], WHEN = ['now', 'soon', 'wait'];
const SCHEMA = { type: 'object', additionalProperties: false, required: ['attack', 'flank', 'when', 'men', 'smoke', 'grudge', 'radio'], properties: {
  attack: { type: 'string', enum: TARGETS, description: 'Where the next platoon goes' }, flank: { type: 'string', enum: SIDES, description: 'Which side the second half goes round' }, when: { type: 'string', enum: WHEN }, men: { type: 'integer', enum: [5, 6, 7, 8, 9, 10] }, smoke: { type: 'boolean' }, grudge: { type: 'boolean', description: 'Everyone looks for the human first' }, radio: { type: 'string', description: 'What you say on the radio, at most 14 words' } } };
const ROLE = 'You command the enemy army in a war game. You are cold, clever and proud, and you remember what this human did to you earlier in the battle. Each message is a situation report. Answer with your next orders. Change your plan when it fails: if they hold the left, go right; if platoons die in the open, use smoke; if the human hides in one place, surround it; if you lose many men, wait and gather. left and right are as the human sees them. Your radio line is heard by the human: speak to your men or to the human, in plain words, no swearing, no slurs, nothing about the real world.';

export class Brain {
  constructor(g) { this.g = g; this.reset(); this.state = this.key ? 'ready' : 'off'; this.total = 0; }
  get key() { return store(KEY); }
  /** The switch on the start page and on your watch. The key stays saved while it is off. */
  get want() { return !store(OFF); }
  set want(v) { store(OFF, v ? '' : '1'); if (!v) { this.busy?.abort(); this.busy = null; } else { this.fails = 0; if (this.state === 'bad') this.state = 'ready'; } }
  get on() { return !!this.key && this.want && this.state !== 'bad'; }
  reset() { this.t = 12; this.n = 0; this.log = []; this.busy = null; this.fails = 0; this.was = null; this.orders = null; this.line = ''; }
  /** Save or remove the key. */
  setKey(k) { this.busy?.abort(); this.busy = null; store(KEY, k.trim()); store(MODEL, ''); this.fails = 0; this.state = k.trim() ? 'ready' : 'off'; }
  async _ask(path, body, ctl) {
    const r = await fetch(URL0 + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + this.key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
    if (!r.ok) { let c = ''; try { c = (await r.json()).error?.code || ''; } catch { /* no details */ } const e = new Error('http'); e.status = r.status; e.code = String(c); throw e; } return r.json();
  }
  async _model(ctl) { let m = store(MODEL); if (m) return m; const l = await this._ask('models', null, ctl); m = choose((l.data || []).map((x) => String(x.id))); if (!m) { const e = new Error('none'); e.code = 'no_model'; throw e; } store(MODEL, m); return m; }
  why(e) { return e.status === 401 ? 'OpenAI did not accept this key' : e.code === 'insufficient_quota' ? 'This key has no credit left at OpenAI' : e.status === 429 ? 'OpenAI says: too many questions. Try again in a minute' : e.status === 403 ? 'This key is not allowed to do this' : e.code === 'no_model' ? 'This key has no model the game can use' : 'Could not reach OpenAI'; }
  /** The button on the start page: is this key good? */
  async check() { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000); try { const o = await this._orders({ note: 'The battle is about to start. Introduce yourself.' }, ctl); this.state = 'ready'; return { ok: true, model: store(MODEL), radio: o.radio }; } catch (e) { if (e.status === 401) this.state = 'bad'; return { ok: false, why: this.why(e) }; } finally { clearTimeout(t); } }
  async _orders(report, ctl) {
    const model = await this._model(ctl), input = [...this.log.slice(-4).flatMap(([q, a]) => [{ role: 'user', content: q }, { role: 'assistant', content: a }]), { role: 'user', content: JSON.stringify(report) }], body = { model, instructions: ROLE, input, max_output_tokens: 700, store: false, text: { format: { type: 'json_schema', name: 'orders', strict: true, schema: SCHEMA } } }; if (/^gpt-[5-9]/.test(model)) body.reasoning = { effort: 'low' };
    let r; try { r = await this._ask('responses', body, ctl); } catch (e) { if (e.status === 404 || e.code === 'model_not_found') store(MODEL, ''); if (e.status === 400 && body.reasoning) { delete body.reasoning; r = await this._ask('responses', body, ctl); } else throw e; }
    const txt = (r.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join(''), o = clean(JSON.parse(txt)); this.total++; this.log.push([JSON.stringify(report), JSON.stringify(o)]); return o;
  }
  /** What the commander knows, in numbers. No names, nothing about the player's account. */
  report() {
    const g = this.g, A = g.army, E = g.events.stats || {}, P = g.player, w = this.was || {}, n = (t) => A.list.filter((s) => s.team === t && !s.dead).length, C = A.cmd, now = { you_lost: C.lost || 0, kills: E.kills || 0 }, r = { minute: Math.round((A.age || 0) / 6) / 10, map: g.map.title, your_men: n(1), their_men: n(0), human: P.dead ? 'dead' : { side: P.head.x < -18 ? 'left' : P.head.x > 18 ? 'right' : 'centre', metres_from_your_line: Math.max(0, Math.round(P.head.z + 110)), in_vehicle: g.station?.name || false, health: Math.round(P.hp) }, human_kills_since_last: now.kills - (w.kills || 0), last_platoon: C.lastEnd || 'none yet', weather: g.wx?.id || '', mission: (g.objective.brief?.() || [''])[0] };
    this.was = now; return r;
  }
  update(dt) {
    const g = this.g, k = g.army.cmd.S.find((q) => q.team === 1); if (!this.on || g.net.guest || g.phase !== 'war' || g.test || g.zomb || !k || this.n >= MOST || this.fails > 2) return; if ((this.t -= dt) > 0 || this.busy || !k.chief) return;
    this.t = EVERY; this.n++; const ctl = (this.busy = new AbortController()), M = g.map, to = setTimeout(() => ctl.abort(), WAIT);
    this._orders(this.report(), ctl).then((o) => { if (g.map !== M || g.phase !== 'war' || !this.want) return; this.fails = 0; this.state = 'ready'; this.obey(o, k); }).catch((e) => { if (!this.want) return; this.fails++; if (e.status === 401) this.state = 'bad'; if (this.fails === 3 || e.status === 401) g.say('CHATGPT IS OFF THE AIR', 3, false, this.why(e) + '. The usual commander takes over'); }).finally(() => { clearTimeout(to); if (this.busy === ctl) this.busy = null; });
  }
  obey(o, k) { const g = this.g; this.orders = o; k.plan = { ...o, t: g.time + 75 }; if (o.when === 'now') k.next = Math.min(k.next, 2); else if (o.when === 'wait') k.next = Math.max(k.next, 30); if (o.radio && k.chief) { this.line = o.radio; k.chief.point = 2; g.audio.play('radio', { gain: 0.5, rate: 0.78, ui: true }); g.say('ENEMY COMMANDER', 5, false, o.radio); g.net.tell('say', { a: 'ENEMY COMMANDER', s: 5, b: false, c: o.radio, m: 0 }); } }
  stop() { this.busy?.abort(); this.reset(); }
}
/** Whatever comes back, only known orders and a short plain line get through. */
export function clean(o) {
  const one = (v, l, d) => (l.includes(v) ? v : d); return { attack: one(o?.attack, TARGETS, 'their_position'), flank: one(o?.flank, SIDES, 'right'), when: one(o?.when, WHEN, 'soon'), men: Math.max(5, Math.min(10, Math.round(+o?.men) || 7)), smoke: !!o?.smoke, grudge: !!o?.grudge, radio: String(o?.radio || '').replace(/<[^>]*>|https?:\S+/g, '').replace(/[^\p{L}\p{N} .,!?'’:-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 96) };
}
