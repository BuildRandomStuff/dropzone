import * as THREE from 'three';
import { merge, paint } from './geo.js';
import { V, clamp } from './util.js';
import { pbr } from './look.js';

// Sculpted models, made by the scripts in art/ and stored in models/. Everything else in the game is still built in code.
const AT = new URL('../models/', import.meta.url), SETS = ['hand', 'us', 'them', 'guns1', 'guns2', 'bots', 'chief', 'city', 'wild', 'dead'];
export const MODELS = {};
const again = async (f) => { for (let k = 0; ; k++) { try { return await f(); } catch (e) { if (k > 2) throw e; await new Promise((r) => setTimeout(r, 400 * (k + 1))); } } };

async function shapes(file) {
  const buf = await again(async () => { const r = await fetch(new URL(file, AT)); if (!r.ok) throw new Error(`${file} did not load`); return r.arrayBuffer(); }), n = new DataView(buf).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), o = 8 + n, out = {};
  for (const [name, h] of Object.entries(head)) {
    const g = new THREE.BufferGeometry(), q = new Uint16Array(buf, o + h.p, h.n * 3), P = new Float32Array(h.n * 3), nq = new Int8Array(buf, o + h.nrm, h.n * 4), N = new Float32Array(h.n * 3), uq = new Uint16Array(buf, o + h.uv, h.n * 2), U = new Float32Array(h.n * 2);
    for (let i = 0; i < h.n; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = h.lo[k] + q[i * 3 + k] / 65535 * h.sc[k]; N[i * 3 + k] = nq[i * 4 + k] / 127; } U[i * 2] = uq[i * 2] / 65535; U[i * 2 + 1] = uq[i * 2 + 1] / 65535; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute((h.n > 65535 ? new Uint32Array(buf, o + h.i, h.ni) : new Uint16Array(buf, o + h.i, h.ni)).slice(), 1));
    if (h.bi) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, o + h.bi, h.n * 4).slice(), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, o + h.bw, h.n * 4).slice(), 4, true)); } if (h.x) g.userData = h.x; out[name] = g;
  } return out;
}
const picture = (file, srgb) => again(() => new THREE.TextureLoader().loadAsync(new URL(file, AT).href)).then((t) => { t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });

export async function loadModels(step = () => {}) { let n = 0; const all = SETS.length * 3, tick = (p) => p.then((v) => { step('Models', ++n / all); return v; }); await Promise.all(SETS.map(async (id) => { const [geo, detail, tint] = await Promise.all([tick(shapes(id + '.bin')), tick(picture(id + '.webp')), tick(picture(id + '-c.webp', true))]); MODELS[id] = { geo, detail, tint }; })); }

/** Rot for machines: flesh and mould creep over the metal and the lamps burn a sick yellow. x is how far it has spread. */
export const ROT = { value: 0 };
const ROTF = 'uniform float uRot; float rn(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.0-2.0*f); vec4 h=fract(sin(vec4(0.0,1.0,57.0,58.0)+dot(i,vec2(1.0,57.0)))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); } float rotK=0.0;';
export const rotten = (s, uv) => { s.uniforms.uRot = ROT; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + ROTF).replace('#include <color_fragment>', `#include <color_fragment>\nif(uRot>0.0){ vec2 rp=${uv}; float n1=rn(rp)*0.6+rn(rp*2.7)*0.3+rn(rp*7.0)*0.1,n2=rn(rp*1.6+9.0); rotK=smoothstep(0.44,0.58,n1)*uRot; diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(1.0),vec3(0.62,0.58,0.42),uRot),mix(vec3(0.17,0.032,0.026),vec3(0.17,0.2,0.1),smoothstep(0.42,0.6,n2)),rotK*0.88); }`).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.0-rotK*0.95; roughnessFactor=mix(roughnessFactor,0.55,rotK);'); };

/** Cloth or metal for a sculpted model: one picture bends the light and darkens the cracks, one holds colour and gloss.
    kind: 'metal' lets glossy spots act as metal, 'bot' also lights up the lamps, 'paint' covers the colours with a bought pattern but keeps the wear. */
export function sculpted(id, o = {}, pat = 1, kind = '') {
  const M = MODELS[id], m = pbr({ normalMap: M.detail, ...o }), was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => {
    s.uniforms.uTint = { value: M.tint }; was(s, r); if (kind === 'bot') rotten(s, 'vNormalMapUv*26.0'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTint; vec4 dzT; float dzA;')
      .replace('#include <map_fragment>', `dzT=texture2D(uTint,vNormalMapUv); dzA=texture2D(normalMap,vNormalMapUv).b;\n#ifdef USE_MAP\n diffuseColor.rgb*=texture2D(map,vMapUv*${pat.toFixed(2)}).rgb;\n#endif\n diffuseColor.rgb*=${kind === 'paint' ? 'mix(0.8,1.0,smoothstep(0.0,0.05,dot(dzT.rgb,vec3(0.333))))' : 'dzT.rgb'}*mix(0.62,1.0,dzA);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor*=${kind === 'paint' ? 'mix(1.0,dzT.a,0.3)' : 'dzT.a'};`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${kind === 'metal' || kind === 'bot' ? 'metalnessFactor*=smoothstep(0.62,0.54,dzT.a)*smoothstep(0.2,0.3,dzT.a);' : ''}`)
      .replace('#include <normal_fragment_maps>', 'vec3 mapN=vec3(texture2D(normalMap,vNormalMapUv).xy*2.0-1.0,0.0); mapN.xy*=normalScale; mapN.z=sqrt(max(0.05,1.0-dot(mapN.xy,mapN.xy))); normal=normalize(tbn*mapN);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${kind === 'bot' ? 'float dzLit=1.0;\n#ifdef USE_COLOR\n dzLit=vColor.r;\n#endif\n totalEmissiveRadiance+=dzT.rgb*mix(vec3(1.0,0.06,0.05),vec3(1.1,0.75,0.12),uRot)*smoothstep(0.17,0.13,dzT.a)*1.5*smoothstep(0.4,0.9,dzLit);' : kind === 'dead' ? 'totalEmissiveRadiance+=vec3(1.0,0.5,0.12)*smoothstep(0.17,0.13,dzT.a)*4.5;' : ''}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=dzA; reflectedLight.indirectSpecular*=dzA*dzA; reflectedLight.directSpecular*=dzA;');
  }; m.customProgramCacheKey = () => 'sculpt' + pat + kind; return m;
}
export const PAT = { hand: 1.6, us: 7, them: 7 };
const only = (g) => { const c = g.clone(); c.userData = {}; return c; }, unit = (g) => only(g).scale(1, 1, 1 / 0.29);
const memo = {}, once = (k, f) => (memo[k] ||= f());
/** Shapes for a body seen from close by. Arms are one metre long and get stretched to fit. */
export const body = (id) => once('b' + id, () => { const g = MODELS[id].geo; return { jacket: g.jacket, gear: g.gear, head: g.head, up: unit(g.up), fore: unit(g.fore) }; });
/** The same soldier as a few shapes that can be drawn many times over. far picks the cheap version. */
export const squaddie = (id, cloth, far) => once(`s${id}${cloth}${far}`, () => { const g = MODELS[id].geo, k = far ? '2' : '', p = (n, c) => paint(only(g[n + k]), c); return { torso: merge([p('jacket', cloth), p('gear', 0xffffff)]).translate(0, 0.95, 0), head: p('head', 0xffffff), up: p('up', cloth).scale(1, 1, 1 / 0.29), lo: merge([p('fore', cloth), p('fist', 0xffffff)]).scale(1, 1, 1 / 0.29) }; });

// ---------- hands ----------
const AX = V();
/** How far each joint bends, knuckle first: index, middle, ring, little finger, thumb. */
export const POSE = {
  open: [[0, 0, 0], [0, 0, 0], [0.02, 0.02, 0], [0.04, 0.04, 0], [0, 0, 0]], rest: [[0.12, 0.2, 0.1], [0.24, 0.32, 0.16], [0.32, 0.4, 0.2], [0.38, 0.46, 0.24], [0.06, 0.12, 0.1]], fist: [[1.25, 1.42, 0.85], [1.28, 1.45, 0.9], [1.3, 1.45, 0.9], [1.34, 1.42, 0.9], [0.55, 0.62, 0.6]],
  gun: [[0.3, 0.42, 0.24], [0.98, 1.22, 0.62], [1.0, 1.24, 0.62], [1.04, 1.22, 0.62], [0.42, 0.3, 0.2]], squeeze: [[0.56, 0.72, 0.4], [0.98, 1.22, 0.62], [1.0, 1.24, 0.62], [1.04, 1.22, 0.62], [0.42, 0.3, 0.2]], stick: [[0.86, 1.16, 0.56], [0.92, 1.2, 0.58], [0.95, 1.2, 0.58], [1.0, 1.18, 0.58], [0.5, 0.42, 0.3]],
  hold: [[0.62, 0.72, 0.4], [0.66, 0.78, 0.42], [0.68, 0.78, 0.42], [0.7, 0.76, 0.42], [0.16, 0.16, 0.12]], point: [[0, 0.03, 0.02], [1.22, 1.4, 0.86], [1.26, 1.42, 0.88], [1.3, 1.4, 0.88], [0.56, 0.6, 0.5]], pinch: [[0.72, 0.72, 0.3], [0.8, 0.8, 0.36], [0.62, 0.7, 0.4], [0.56, 0.66, 0.4], [0.4, 0.28, 0.24]],
};
const handGeo = (i) => once('h' + i, () => { const g = MODELS.hand.geo.hand; if (i) return g; const c = g.clone(), p = c.attributes.position, n = c.attributes.normal, x = c.index.array; for (let k = 0; k < p.count; k++) { p.setX(k, -p.getX(k)); n.setX(k, -n.getX(k)); } for (let k = 0; k < x.length; k += 3) { const t = x[k]; x[k] = x[k + 1]; x[k + 1] = t; } return c; });
/** A gloved hand with real fingers. i: 0 left, 1 right. */
export class Hand {
  constructor(i, mat) {
    const g = handGeo(i), B = MODELS.hand.geo.hand.userData.bones, s = i ? 1 : -1; this.i = i; this.mesh = new THREE.SkinnedMesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.ax = []; this.bones = B.map((b) => { const o = new THREE.Bone(), u = b.up >= 0 ? B[b.up].p : [0, 0, 0]; o.position.set(s * (b.p[0] - u[0]), b.p[1] - u[1], b.p[2] - u[2]); this.ax.push(V(b.ax[0], s * b.ax[1], s * b.ax[2]).normalize()); return o; });
    B.forEach((b, k) => (b.up >= 0 ? this.bones[b.up] : this.mesh).add(this.bones[k])); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones)); this.cur = new Float32Array(15); this.to = new Float32Array(15); this.set('rest', null, 0, 1);
  }
  /** Blend towards a pose (and part of the way to a second one). k is how much of the gap to close now. */
  set(a, b, t = 0, k = 1) { const A = POSE[a], C = b ? POSE[b] : A; for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) this.to[f * 3 + j] = A[f][j] + (C[f][j] - A[f][j]) * t; this.go(k); }
  /** Fingers that follow the buttons: trigger bends the index finger, grip the rest. */
  feel(trigger, grip, k) { const R = POSE.rest, F = POSE.fist, th = clamp(Math.max(grip, trigger * 0.8), 0, 1); for (let f = 0; f < 5; f++) { const t = f === 0 ? trigger : f === 4 ? th : grip, P = f === 0 && grip > 0.3 && trigger < 0.2 ? POSE.point[0] : R[f]; for (let j = 0; j < 3; j++) this.to[f * 3 + j] = P[j] + (F[f][j] - P[j]) * t; } this.go(k); }
  go(k) { let moved = false; for (let n = 0; n < 15; n++) { const d = this.to[n] - this.cur[n]; if (Math.abs(d) < 0.002) continue; this.cur[n] += d * k; moved = true; this.bones[n + 1].quaternion.setFromAxisAngle(AX.copy(this.ax[n + 1]), this.cur[n]); } return moved; }
}
/** A hand frozen in one pose, as plain geometry. */
export const stillHand = (i, pose = 'fist') => once('q' + i + pose, () => { const h = new Hand(i, new THREE.MeshBasicMaterial()); h.set(pose); h.mesh.updateMatrixWorld(true); h.mesh.skeleton.update(); const g = handGeo(i).clone(), p = g.attributes.position, v = V(); for (let k = 0; k < p.count; k++) { h.mesh.getVertexPosition(k, v); p.setXYZ(k, v.x, v.y, v.z); } g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.userData = {}; g.computeVertexNormals(); return g; });
