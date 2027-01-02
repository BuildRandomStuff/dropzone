import { ShaderChunk, ShaderLib, Color, MeshStandardMaterial } from 'three';
import { BOX, VOL } from './light.js';

// One small block of numbers that every material reads: air, mist, sunlight haze, weather on surfaces and colour grading.
// It costs almost nothing per pixel, so it is safe on a headset where full-screen effects are not.
const D = new Float32Array(32); export const SHARED = { value: D };
/* 0: sun direction, haze strength | 1: haze colour, mist density | 2: mist height, mist floor, contrast, colour | 3: shadow tint, film | 4: snow, wet, flash, time | 5: fog colour | 6: headlight place, power | 7: headlight direction, cone */
export const DECL = '#ifndef DZ_U\n#define DZ_U\nuniform vec4 uDZ[8];\n// Mie scattering: how strongly haze throws sunlight forward, towards you (Henyey-Greenstein, one wide and one tight lobe)\nfloat dzMie(float m){ float a=1.36-1.2*m, b=1.6724-1.64*m; return 0.0135/(a*sqrt(a))+0.0042/(b*sqrt(b)); }\n#endif\n';
for (const k in ShaderLib) if (ShaderLib[k].uniforms) Object.assign(ShaderLib[k].uniforms, { uDZ: SHARED, uDZB: BOX, uDZV: VOL });
ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogW=mvPosition.xyz*mat3(viewMatrix);\n#endif';
ShaderChunk.fog_pars_fragment = DECL + `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogW;
vec3 dzFog(vec3 c){ float d=length(vFogW); vec3 w=vFogW/max(d,0.001); float f=exp(-fogDensity*fogDensity*d*d);
  float k=1.0/max(uDZ[2].x,0.5), t=clamp(vFogW.y*k,-8.0,60.0), q=abs(t)<0.02?1.0:(1.0-exp(-t))/t; f*=exp(-uDZ[1].w*exp(-clamp((cameraPosition.y-uDZ[2].y)*k,-1.5,40.0))*q*d);
  vec3 fc=uDZ[5].rgb*(1.0+uDZ[4].z*0.6)+uDZ[1].rgb*dzMie(dot(w,uDZ[0].xyz))*uDZ[0].w; return mix(fc,c,max(f,0.045)); }
#if defined(LAMBERT)||defined(STANDARD)
uniform highp sampler3D uDZV; uniform vec4 uDZB[2];
// red: lamps, green: fires, blue: sun, alpha: open sky
vec4 dzVol(vec3 n){ vec3 q=(cameraPosition+vFogW+n*0.75-uDZB[0].xyz)*uDZB[1].xyz, e=abs(q-0.5); float m=max(e.x,max(e.y,e.z)); if(m>=0.5) return vec4(0.0,0.0,1.0,1.0); vec4 v=textureLod(uDZV,q.xzy,0.0); v.rg*=v.rg; return mix(vec4(0.0,0.0,1.0,1.0),v,smoothstep(0.5,0.47,m)); }
#endif
#endif`;
{ const put = (k, a, b) => { if (!ShaderChunk[k].includes(a)) console.warn('light field not installed', k); ShaderChunk[k] = ShaderChunk[k].replace(a, b); };
  ShaderChunk.lights_fragment_begin = '#ifdef USE_FOG\nvec4 dzL=dzVol((vec4(normalize(nonPerturbedNormal+normal),0.0)*viewMatrix).xyz);\n#endif\n' + ShaderChunk.lights_fragment_begin; const i = ShaderChunk.lights_fragment_begin.indexOf('getDirectionalLightInfo( directionalLight, directLight );'); if (i < 0) console.warn('sun light not installed');
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n#ifdef USE_FOG\ndirectLight.color*=mix(1.0,dzL.b,uDZ[5].w>0.5?smoothstep(22.0,32.0,length(vFogW)):1.0);\n#endif');
  put('lights_fragment_end', '#if defined( RE_IndirectDiffuse )', '#if defined( RE_IndirectDiffuse )\n#ifdef USE_FOG\n{ float a=0.2+0.8*pow(dzL.a,0.7); irradiance*=a; irradiance+=vec3(1.0,0.74,0.46)*dzL.r*uDZB[1].w+vec3(1.0,0.42,0.13)*dzL.g*uDZB[0].w;\nif(uDZ[6].w>0.0){ vec3 hb=cameraPosition+vFogW-uDZ[6].xyz; float hl=max(length(hb),0.5); hb/=hl; irradiance+=vec3(1.0,0.91,0.74)*uDZ[6].w*smoothstep(uDZ[7].w,mix(uDZ[7].w,1.0,0.55),dot(hb,uDZ[7].xyz))*max(0.0,0.12-0.88*dot((vec4(normal,0.0)*viewMatrix).xyz,hb))/(1.0+hl*hl*0.0035); } }\n#endif');
  put('lights_fragment_end', '#if defined( RE_IndirectSpecular )', '#if defined( RE_IndirectSpecular )\n#ifdef USE_FOG\nradiance*=0.04+0.96*dzL.a*dzL.a; radiance+=vec3(1.0,0.66,0.36)*dzL.r*uDZB[1].w*0.12;\n#endif'); }
ShaderChunk.fog_fragment = '';
ShaderChunk.tonemapping_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb=dzFog(gl_FragColor.rgb);\n#endif\n' + ShaderChunk.tonemapping_fragment;
ShaderChunk.tonemapping_pars_fragment = DECL + ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, `vec3 CustomToneMapping(vec3 color){ vec3 c=ACESFilmicToneMapping(color); float l=dot(c,vec3(0.2126,0.7152,0.0722));
  c=max(mix(vec3(l),c,1.0+uDZ[2].w),0.0); c=0.2*pow(c/0.2+1e-5,vec3(1.0+uDZ[2].z)); c*=1.0+uDZ[3].rgb*(1.0-2.0*smoothstep(0.02,0.5,l));
  if(uDZ[3].w>0.0) c=mix(c,vec3(l)*vec3(1.14,0.98,0.76),uDZ[3].w); else if(uDZ[3].w<0.0) c=vec3(0.08,1.0,0.22)*pow(l*2.6+0.01,0.75); return clamp(c,0.0,1.0); }`);
if (!/0\.1, ?1|ACESFilmicToneMapping\(color\);/.test(ShaderChunk.tonemapping_pars_fragment)) console.warn('colour grading not installed');
/** Rain darkens and polishes, snow settles on anything that faces the sky. Added to outdoor materials. */
export function weathered(m) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old?.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { float up=(vec4(normal,0.0)*viewMatrix).y; float sn=uDZ[4].x*smoothstep(0.35,0.8,up+diffuseColor.g*0.3); diffuseColor.rgb=mix(diffuseColor.rgb*(1.0-0.3*uDZ[4].y),vec3(0.56,0.6,0.67),sn);
    #ifdef STANDARD
      roughnessFactor=mix(mix(roughnessFactor,roughnessFactor*0.8,uDZ[4].y*(0.3+0.7*smoothstep(0.2,0.9,up))),0.85,sn);
    #endif
    }`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
    { float dzF=pow(1.0-saturate(dot(normal,normalize(vViewPosition))),5.0), dzWt=uDZ[4].y*(1.0-uDZ[4].x)*smoothstep(0.1,0.8,(vec4(normal,0.0)*viewMatrix).y); material.specularColorBlended=max(material.specularColorBlended,vec3(0.02+0.2*dzF)*dzWt); material.roughness=mix(material.roughness,material.roughness*0.8,dzWt*dzF); }`); }; const key = m.customProgramCacheKey?.bind(m); m.customProgramCacheKey = () => String(old) + (key ? key() : '') + 'wx'; return m;
}

// Everything in this war is dusty. Solid things lose most of their gloss here, once, for every material in the game.
// Glass keeps its shine, and so do the gold and chrome looks you pay for.
ShaderChunk.roughnessmap_fragment += '\nif(opacity>0.95&&!(metalness>0.9&&roughness<0.3)) roughnessFactor=mix(roughnessFactor,1.0,0.55);';
ShaderChunk.metalnessmap_fragment += '\nif(opacity>0.95&&!(metalness>0.9&&roughness<0.3)) metalnessFactor*=0.5;';

/** A physically based surface: how rough it is varies with the grain of its own picture, so light slides over it unevenly. */
export function pbr(o = {}) {
  const m = new MeshStandardMaterial({ roughness: 0.86, metalness: 0, envMapIntensity: 0.8, ...o }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(dot(diffuseColor.rgb,vec3(0.333))-0.22)*0.45,0.12,1.0);'); }; m.customProgramCacheKey = () => 'pbr'; return m;
}

export const FILTERS = [
  { id: 'cine', name: 'CINEMATIC', k: 0.07, s: 0.08, t: [-0.13, -0.01, 0.16], f: 0 }, { id: 'real', name: 'NATURAL', k: 0, s: 0, t: [0, 0, 0], f: 0 }, { id: 'vivid', name: 'VIVID', k: 0.14, s: 0.38, t: [-0.03, 0, 0.05], f: 0 },
  { id: 'cold', name: 'COLD STEEL', k: 0.18, s: -0.34, t: [-0.2, 0, 0.2], f: 0 }, { id: 'film', name: 'OLD FILM', k: 0.24, s: -1, t: [0, 0, 0], f: 0.95 }, { id: 'nv', name: 'NIGHT VISION', k: 0, s: 0, t: [0, 0, 0], f: -1 },
];
export const DEF_LOOK = { filter: 'cine', bright: 0.5, contrast: 0.5, color: 0.5 };
const c = new Color();
export function setLook(l, renderer, exposure) { const f = FILTERS.find((x) => x.id === l.filter) || FILTERS[0]; D[10] = f.k + (l.contrast - 0.5) * 0.7; D[11] = Math.max(-1, f.s + (l.color - 0.5) * 1.1); D[12] = f.t[0]; D[13] = f.t[1]; D[14] = f.t[2]; D[15] = f.f; renderer.toneMappingExposure = exposure * Math.pow(2, (l.bright - 0.5) * 2.4); }
/** Good glass cuts through the haze: fog, ground mist and sun glare are thinned to k while a scope or binocular picture is drawn. */
export function clearAir(scene, k, draw) { const F = scene.fog, f = F?.density, m = D[7], h = D[3]; if (f) F.density = f * k; D[7] = m * k; D[3] = h * Math.min(1, k * 2); try { draw(); } finally { if (f) F.density = f; D[7] = m; D[3] = h; } }
export function setAir(o) { D.set([o.dir.x, o.dir.y, o.dir.z, o.haze], 0); c.set(o.sun); D.set([c.r, c.g, c.b, o.mist, o.mistH, o.mistY ?? -2], 4); D[16] = o.snow; D[17] = o.wet; }
export function setFogCol(k, flash, t) { D[20] = k.r; D[21] = k.g; D[22] = k.b; D[18] = flash; D[19] = t; BOX.value[3] = 13 * (0.86 + Math.sin(t * 11) * 0.07 + Math.sin(t * 17.3) * 0.07); BOX.value[7] = 15; }
/** The headlight of whatever you are driving. One lamp, worked out in every material, with no extra light for the renderer to carry. */
export function setBeam(p, d, power, cone = 0.9) { D[27] = power; if (!power) return; D[24] = p.x; D[25] = p.y; D[26] = p.z; D[28] = d.x; D[29] = d.y; D[30] = d.z; D[31] = cone; }
export const nearShadows = (on) => { D[23] = on ? 1 : 0; };
