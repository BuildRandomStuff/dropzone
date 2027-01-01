import { V, clamp01 } from './util.js';

// Levers you can really pull. Anything in game.grabs may add these:
//   seg: [V, V]   the two ends of the handle, so a hand anywhere along it counts
//   lever: true   a hand that is already squeezed takes it as soon as it touches
const a = V(), b = V(), p = V(), q = V();
/** Metres from a point to the handle. */
const gap = (e, v) => { if (!e.seg) return e.at(p).distanceTo(v); a.copy(e.seg[0]); b.copy(e.seg[1]).sub(a); q.copy(v).sub(a); const l = b.lengthSq(), t = l ? clamp01(q.dot(b) / l) : 0; return a.addScaledVector(b, t).distanceTo(v); };
/** The thing this hand can take right now. The palm counts and so does the real hand, which may be inside a wall. */
export function reach(g, h, early = false) { let best = 0.17, ext = null; for (const e of g.grabs) { if (e.enabled === false || early && !e.lever && h.sq > 0.45 || g.net.busy(e.obj)) continue; const d = Math.min(gap(e, h.pos), gap(e, h.raw)) / (e.r || 1); if (d < best) { best = d; ext = e; } } return ext; }
/** How far a held lever has been pulled, 0 to 1, in any direction you like. */
export const pulled = (o, raw, travel = 0.2) => (raw && o.p0 ? clamp01((o.p0.distanceTo(raw) - 0.03) / travel) : 0);
/** The ends of an upright handle around a point. */
export const upright = (v, up, down = up) => [v.clone().setY(v.y - down), v.clone().setY(v.y + up)];
