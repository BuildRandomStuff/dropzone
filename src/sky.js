import * as THREE from 'three';
import { TEX } from './textures.js';
import { DECL, SHARED, setAir, setFogCol } from './look.js';
import { Bolts, Clouds } from './volume.js';
import { clamp01, lerp, rand } from './util.js';

/** Every sky. fall, fog, bolt and wind are where the sliders start. */
export const MOODS = {
  storm: { name: 'DAY STORM', top: 0x2a3440, mid: 0x5d6872, low: 0xa09c94, sun: 0xffe2c4, sunDir: [-0.58, 0.46, -0.42], sunI: 2.58, hemiSky: 0xb4c2d0, hemiGround: 0x8a7a68, hemiI: 2.66, fog: 0x7d7b76, fogD: 0.0034, cover: 0.84, exposure: 1.12, haze: 0.4, mist: 0.02, fall: 0.75, fogS: 0.4, bolt: 0.55, wind: 0.5 },
  stormN: { name: 'NIGHT STORM', top: 0x05080f, mid: 0x121a26, low: 0x222a35, sun: 0x93b2ea, sunDir: [-0.5, 0.55, -0.5], sunI: 1.9, hemiSky: 0x56709a, hemiGround: 0x353843, hemiI: 4.9, fog: 0x161e2a, fogD: 0.0036, cover: 0.88, exposure: 1.25, haze: 0.25, mist: 0.02, night: 1, fall: 0.8, fogS: 0.4, bolt: 0.75, wind: 0.55 },
  golden: { name: 'GOLDEN HOUR', top: 0x2c4a78, mid: 0xb08a72, low: 0xffb368, sun: 0xffa04e, sunDir: [-0.72, 0.2, -0.5], sunI: 7.66, hemiSky: 0x93a8cc, hemiGround: 0xa07a58, hemiI: 2.48, fog: 0xc08a5a, fogD: 0.0024, cover: 0.56, exposure: 1.0, haze: 0.9, mist: 0.016, fall: 0, fogS: 0.3, bolt: 0, wind: 0.25 },
  blue: { name: 'CLEAR SKY', top: 0x1f56a8, mid: 0x6ea6dc, low: 0xbcd3e4, sun: 0xfff0d8, sunDir: [-0.45, 0.72, -0.38], sunI: 5.08, hemiSky: 0xcbd9e6, hemiGround: 0x9a8468, hemiI: 1.95, fog: 0x9fb6c8, fogD: 0.0017, cover: 0.5, exposure: 0.95, haze: 0.2, mist: 0, fall: 0, fogS: 0.2, bolt: 0, wind: 0.3 },
  mist: { name: 'MORNING MIST', top: 0x66788a, mid: 0xa3aaac, low: 0xd8c9b0, sun: 0xffdca8, sunDir: [-0.66, 0.26, -0.5], sunI: 2.5, hemiSky: 0xb9c6d2, hemiGround: 0x86796a, hemiI: 2.97, fog: 0xaba69a, fogD: 0.0042, cover: 0.55, exposure: 1.0, haze: 0.7, mist: 0.06, fall: 0, fogS: 0.75, bolt: 0, wind: 0.1 },
  snow: { name: 'SNOWFALL', top: 0x6d7c8c, mid: 0x9fabb6, low: 0xc6ccd0, sun: 0xfff0e0, sunDir: [-0.5, 0.45, -0.5], sunI: 2.06, hemiSky: 0xc4d2e2, hemiGround: 0x9ba3ac, hemiI: 2.64, fog: 0xaab3bb, fogD: 0.0046, cover: 0.9, exposure: 0.9, haze: 0.25, mist: 0.01, snow: 1, fall: 0.6, fogS: 0.5, bolt: 0, wind: 0.4 },
  moon: { name: 'MOONLIGHT', top: 0x050a16, mid: 0x12203a, low: 0x26364e, sun: 0xa9c6ff, sunDir: [-0.5, 0.52, -0.55], sunI: 2.63, hemiSky: 0x5f7cae, hemiGround: 0x3a3c48, hemiI: 5.12, fog: 0x1b283a, fogD: 0.0032, cover: 0.48, exposure: 1.25, haze: 0.4, mist: 0.025, star: 1, fall: 0, fogS: 0.35, bolt: 0, wind: 0.2 },
  dead: { name: 'NIGHT OF THE DEAD', top: 0x1b211b, mid: 0x2b332a, low: 0x3a4335, sun: 0xced2bd, sunDir: [-0.5, 0.42, -0.55], sunI: 1.7, hemiSky: 0x71777a, hemiGround: 0x3c3834, hemiI: 3.5, fog: 0x3b4437, fogD: 0.062, hz: 0.62, cover: 0.9, exposure: 1.15, haze: 0.5, mist: 0.05, star: 0, fall: 0, fogS: 0.75, bolt: 0, wind: 0.2 },
  ash: { name: 'BURNING SKY', top: 0x1c0d0c, mid: 0x5b2216, low: 0xd2562a, sun: 0xff5a26, sunDir: [-0.7, 0.16, -0.55], sunI: 6.07, hemiSky: 0xb0705a, hemiGround: 0x7a4632, hemiI: 4.83, fog: 0x7a3520, fogD: 0.0044, cover: 0.85, exposure: 1.1, haze: 0.8, mist: 0.03, embers: 1, fall: 0, fogS: 0.5, bolt: 0.25, wind: 0.6 },
  night: { top: 0x04070d, mid: 0x10161f, low: 0x1d2229, sun: 0x8fb0e0, sunDir: [0.4, 0.5, -0.6], sunI: 0.78, hemiSky: 0x52637c, hemiGround: 0x24242c, hemiI: 3.02, fog: 0x0f141b, fogD: 0.006, cover: 0.85, exposure: 1.1, haze: 0, mist: 0, fall: 0, fogS: 0.5, bolt: 0.9, wind: 0 },
};
export const WEATHER = ['storm', 'stormN', 'golden', 'blue', 'mist', 'snow', 'moon', 'ash'];
export const weatherOf = (id) => { const m = MOODS[id] || MOODS.storm; return { id: MOODS[id] ? id : 'storm', fall: m.fall, fog: m.fogS, bolt: m.bolt, wind: m.wind }; };

const DC = new THREE.Color();

export class Sky {
  constructor(renderer, scene, quality) {
    this.scene = scene; this.renderer = renderer; this.flash = 0; this.next = 5; this.onThunder = null; this.lightning = 1;
    this.clouds = new Clouds(renderer); this.u = { tC: { value: TEX.clouds }, tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uAur: { value: 0 }, uHz: { value: 0 }, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3() }, uT: { value: 0 }, uCover: { value: 0.7 }, uFlash: { value: 0 }, uFDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() }, uFog: { value: new THREE.Color() }, uStar: { value: 0 }, uDZ: SHARED };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.0); gl_Position=p.xyww; gl_Position.z=p.w*0.99999; }',
      fragmentShader: DECL + `uniform sampler2D tC,tA,tB; uniform float uMix,uAur,uHz; uniform vec3 uTop,uMid,uLow,uSun,uDir,uFDir,uFog; uniform float uT,uCover,uFlash,uStar; varying vec3 vD; float hs(vec3 p){ p=fract(p*vec3(0.1031,0.103,0.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
      void main(){ vec3 d=normalize(vD); float h=max(d.y,0.0); vec3 c=mix(uLow,uMid,smoothstep(0.0,0.16,h)); c=mix(c,uTop,smoothstep(0.1,0.75,h)); float s=max(dot(d,uDir),0.0);
        float mu=dot(d,uDir), air=1.0-exp(-0.22/(h+0.09)); c*=0.84+0.16*(1.0+mu*mu); c+=uSun*(dzMie(mu)*(0.35+0.9*air)+pow(s,80.0)*0.4)*(1.0-uStar*0.7); float disc=smoothstep(0.99935,0.99965,s); if(uStar>0.0){ vec3 g=floor(d*190.0); float r=hs(g); vec3 fp=fract(d*190.0)-0.5; c+=vec3(0.75,0.85,1.0)*step(0.9965,r)*smoothstep(0.4,0.0,length(fp))*(0.5+2.5*fract(r*917.0))*uStar*smoothstep(0.02,0.3,h); } c+=mix(uSun*14.0,vec3(1.6,1.75,2.0)*(0.75+0.25*texture2D(tC,d.xy*6.0).r),uStar)*disc;
        if(uAur>0.0){ vec3 au=vec3(0.0); float dj=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); for(int i=0;i<7;i++){ float k=1.0+(float(i)+dj)*0.13; vec2 q=d.xz/(h+0.12)*k; float w=texture2D(tC,q*0.035+vec2(uT*0.003,0.0)).r, l=abs(abs(q.y)*0.42-0.85+(w-0.5)*2.2+sin(q.x*0.6+uT*0.06)*0.3); float ray=0.55+0.45*texture2D(tC,vec2(q.x*0.16+w*0.7,uT*0.01)).g; au+=mix(vec3(0.1,1.0,0.45),vec3(0.55,0.18,0.95),float(i)/6.0)*exp(-l*5.5)*ray*(1.0-float(i)*0.11); } c+=au*0.34*uAur*smoothstep(0.03,0.3,h); }
        // Clouds: red is light from the sky, green is light from the sun, blue is how much lightning they would catch
        float cr=sqrt(1.0-h); vec2 cu=0.5+0.5*cr*d.xz/max(length(d.xz),1e-4); vec4 cl=mix(texture2D(tA,cu),texture2D(tB,cu),uMix)*smoothstep(0.0,0.1,h); float cf=exp(-0.09/(h+0.03)); vec3 cc=uTop*0.5*(cl.a-cl.r)+uMid*1.35*cl.r+uSun*cl.g*(1.15-0.55*uStar); cc=mix(uLow*0.82*cl.a,cc,cf); c=c*(1.0-min(cl.a*1.035,1.0))+cc;
        float fl=uFlash*(0.25+1.6*pow(max(dot(d,uFDir),0.0),5.0)); c+=vec3(0.62,0.7,0.95)*fl*(0.25+cl.b*0.9);
        c=mix(uFog*(1.0+uFlash*0.6)+uDZ[1].rgb*dzMie(dot(d,uDir))*uDZ[0].w,c,smoothstep(-0.03,0.075+uHz*1.3,d.y-uHz*0.3));
        gl_FragColor=vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.hemi = new THREE.HemisphereLight(); scene.add(this.hemi); this.sun = new THREE.DirectionalLight(); scene.add(this.sun, this.sun.target); this.setShadow(quality);
    // Rain: streaks that wrap around the player, moved entirely on the GPU
    const N = quality.rain, g = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1); g.index = pl.index; g.setAttribute('position', pl.attributes.position); const o = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) o[i] = Math.random(); g.setAttribute('off', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = N;
    this.ru = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uA: { value: 0 }, uFall: { value: 15 }, uFlash: { value: 0 }, uSnow: { value: 0 }, uW: { value: new THREE.Vector2() }, uOff: { value: new THREE.Vector3() }, uRf: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -1, -1)) }, uRt: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(1, 0, -99)) } }; this.roofs = null; this.roofT = 0; this.blow = null; this.dust = 0; this.dustCol = new THREE.Color(); this.fog0 = new THREE.Color();
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: this.ru,
      vertexShader: 'attribute vec3 off; uniform vec4 uRf[4]; uniform vec3 uRt[4]; uniform float uT,uFall,uSnow; uniform vec2 uW; uniform vec3 uC,uOff; varying float vA; varying vec2 vQ; void main(){ vec3 B=vec3(26.,16.,26.); vQ=position.xy; vec3 p=off*B; p+=vec3(uOff.x,-uOff.y*(0.85+off.x*0.3),uOff.z); p.x+=uSnow*sin(uT*1.3+off.z*40.)*0.5; p.z+=uSnow*cos(uT*1.1+off.x*40.)*0.5; p=mod(p-uC,B)-B*0.5+uC; vec4 m=viewMatrix*vec4(p,1.0); vec4 m2=viewMatrix*vec4(p+vec3(-uW.x,uFall,-uW.y)*0.55/max(abs(uFall),4.0),1.0); vec2 d=normalize(m2.xy-m.xy+1e-5); float w=0.004+length(m.xyz)*0.0006; vec4 r=mix(m,m2,position.y+0.5); r.xy+=vec2(-d.y,d.x)*position.x*w; if(uSnow>0.5){ r=m; r.xy+=position.xy*(0.016+0.022*off.y+length(m.xyz)*0.0012); } vA=smoothstep(0.4,1.6,-m.z)*(1.0-smoothstep(9.0,14.0,-m.z)); for(int i=0;i<4;i++){ vec2 e=p.xz-uRf[i].xy; e=vec2(e.x*uRt[i].x-e.y*uRt[i].y,e.x*uRt[i].y+e.y*uRt[i].x); if(abs(e.x)<uRf[i].z&&abs(e.y)<uRf[i].w&&p.y<uRt[i].z) vA=0.0; } gl_Position=projectionMatrix*r; }',
      fragmentShader: 'uniform float uA,uFlash,uSnow; varying float vA; varying vec2 vQ; void main(){ float k=uSnow>0.5?smoothstep(0.5,0.1,length(vQ))*0.85:0.42; gl_FragColor=vec4(mix(vec3(0.66,0.71,0.78),vec3(0.95,0.97,1.0),uSnow)+uFlash*0.4,vA*min(uA*1.3,1.0)*k); }' })); this.rain.frustumCulled = false; this.rain.renderOrder = 9; scene.add(this.rain);
    this.bolts = new Bolts(scene);
    scene.fog = new THREE.FogExp2(0x555555, 0.004); this.pm = new THREE.PMREMGenerator(renderer); this.setMood('storm');
  }
  setShadow(q) {
    const s = this.sun; s.castShadow = q.shadow > 0; if (!q.shadow) return; s.shadow.mapSize.set(q.shadow, q.shadow); const c = s.shadow.camera, r = (this.shR = 34); c.left = c.bottom = -r; c.right = c.top = r; c.near = 5; c.far = 190; c.updateProjectionMatrix(); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05; s.shadow.intensity = 0.85;
  }
  /** w: { id, fall, fog, bolt, wind }. Leaves everything ready for the next frame. */
  setMood(w) {
    if (typeof w === 'string') w = weatherOf(w); const same = this.w?.id === w.id; this.w = { ...w }; const m = (this.mood = MOODS[w.id] || MOODS.storm), u = this.u; const fk = Math.pow(4, (w.fog - m.fogS) * 2); this.fogD = m.fogD * fk; this.rainAmt = w.fall; this.lightning = w.bolt * 1.8; const cold = m.snow || this.alpine; this.ru.uSnow.value = cold ? 1 : 0; this.snowing = !!cold; this.embers = m.embers || 0; u.uStar.value = m.star || 0; u.uHz.value = m.hz || 0; u.uCover.value = m.cover;
    setAir({ dir: u.uDir.value.fromArray(m.sunDir).normalize(), sun: m.sun, haze: m.haze, mist: (m.mist + Math.max(0, w.fog - m.fogS) * 0.06) * Math.min(1.5, fk), mistH: 2.6, snow: Math.max(m.snow ? 0.35 + 0.65 * w.fall : 0, this.alpine ? 0.9 : 0), wet: cold ? 0 : w.fall }); this.exposure = m.exposure; this.onMood?.(); this.cover = this.cover0 = m.cover; if (same) return; u.uTop.value.set(m.top); u.uMid.value.set(m.mid); u.uLow.value.set(m.low); u.uSun.value.set(m.sun); u.uFog.value.set(m.fog);
    this.hemi.color.set(m.hemiSky); this.hemi.groundColor.set(m.hemiGround); this.hemi.intensity = m.hemiI; this.sun.color.set(m.sun); this.sun.intensity = m.sunI; this.fog0.set(m.fog); this.dusty = true; this.scene.fog.color.set(m.fog); this.scene.fog.density = this.fogD;
    this.clouds.bake(m.cover, u.uDir.value); this._cloudTex();
    const s = new THREE.Scene(), d = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.dome.material); s.add(d); const cap = new THREE.Mesh(new THREE.CircleGeometry(9, 24).rotateX(-Math.PI / 2).translate(0, -1, 0), new THREE.MeshBasicMaterial({ color: m.hemiGround })); s.add(cap); const tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; if (this.env) this.env.dispose(); this.env = this.pm.fromScene(s, 0.02); this.renderer.toneMapping = tm; this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.7;
  }
  _cloudTex() { const u = this.u, c = this.clouds; u.tA.value = c.a; u.tB.value = c.b; u.uMix.value = c.k; }
  /** One strike. at is where it hits the ground, or nothing for somewhere out there. */
  strike(center, at) {
    const a = rand(6.28), r = rand(130, 420), x = at ? at.x : center.x + Math.cos(a) * r, z = at ? at.z : center.z + Math.sin(a) * r, d = Math.hypot(x - center.x, z - center.z) || 1; this.u.uFDir.value.set(x - center.x, Math.max(60, d * 0.5), z - center.z).normalize();
    if (at || Math.random() < 0.75) this.bolts.make([x + rand(-60, 60), 210 + (at?.y || 0), z + rand(-60, 60)], [x, at ? at.y : -4, z]); else { this.bolts.t = 9; this.flash = 1; } this.onThunder?.({ x, y: 60, z }, d);
  }
  /** Guns beyond the horizon light the clouds. */
  rumble(cam) { const a = rand(6.28); this.u.uFDir.value.set(Math.cos(a), 0.12, Math.sin(a)).normalize(); this.flash = Math.max(this.flash, rand(0.12, 0.3)); void cam; }
  /** Keep rain and snow out of the four nearest buildings. A roof is {x, z, hx, hz, yaw, top}. */
  _roofs(c) { const l = (this.roofs || []).map((r) => [Math.hypot(r.x - c.x, r.z - c.z) - Math.max(r.hx, r.hz), r]).filter((k) => k[0] < 20).sort((a, b) => a[0] - b[0]); for (let i = 0; i < 4; i++) { const r = l[i]?.[1]; if (r) { this.ru.uRf.value[i].set(r.x, r.z, r.hx, r.hz); this.ru.uRt.value[i].set(Math.cos(r.yaw || 0), Math.sin(r.yaw || 0), r.top); } else this.ru.uRt.value[i].z = -999; } }
  update(dt, cam, fallSpeed = 0) {
    this.u.uT.value += dt; this.dome.position.copy(cam); this.next -= dt; if (this.next <= 0 && this.lightning > 0.02) { this.next = rand(5, 17) / this.lightning; this.strike(cam); }
    const du = this.cabin ? 0 : this.dust; this.scene.fog.density = this.fogD * (1 - 0.72 * clamp01((cam.y - 25) / 90)) + du * 0.034 * (1 - 0.8 * clamp01((cam.y - 40) / 90)); if (du || this.dusty) { const lum = this.fog0.r * 0.3 + this.fog0.g * 0.55 + this.fog0.b * 0.15; this.scene.fog.color.copy(this.fog0).lerp(DC.copy(this.dustCol).multiplyScalar(Math.min(1, 0.12 + lum * 2.2)), du * 0.75); this.u.uFog.value.copy(this.scene.fog.color); this.u.uHz.value = Math.max(this.mood?.hz || 0, du); this.dusty = du > 0; } this.flash = Math.max(0, this.flash - dt * 2.6); const f = Math.max(this.flash > 0 ? this.flash * (0.55 + 0.45 * Math.sin(this.flash * 46)) : 0, this.bolts.update(dt)); this.clouds.update(dt, this.cover, this.w.wind); this._cloudTex(); this.u.uFlash.value = f; this.ru.uFlash.value = f;
    this.hemi.intensity = this.mood.hemiI * (this.cabin ? 0.42 : 1) + f * 2.2; this.sun.intensity = this.cabin ? 0 : this.mood.sunI * (1 - 0.75 * this.dust); this.scene.environmentIntensity = this.cabin ? 0.3 : 0.7;
    if ((this.roofT -= dt) <= 0) { this.roofT = 0.25; this._roofs(cam); } this.ru.uT.value += dt; this.ru.uC.value.copy(cam); const bw = this.blow, W = this.ru.uW.value.set(0.3 + this.w.wind * 5 + (bw ? bw.x * 1.1 : 0), bw ? bw.z * 1.1 : 0), O = this.ru.uOff.value, fl = (this.snowing ? 1.5 : 15) - fallSpeed; O.x = (O.x + W.x * dt) % 2600; O.z = (O.z + W.y * dt) % 2600; O.y += fl * dt; this.ru.uA.value = this.cabin ? 0 : this.rainAmt; this.ru.uFall.value = fl; setFogCol(this.scene.fog.color, f, this.u.uT.value % 1000); this.rain.visible = this.rainAmt > 0.01 && !this.cabin;
    // Snap the shadow box to whole texels so shadows do not shimmer
    const st = (this.shR * 2) / this.sun.shadow.mapSize.x * 8, cx = Math.round(cam.x / st) * st, cz = Math.round(cam.z / st) * st, cy = Math.round(cam.y / 4) * 4, d = this.u.uDir.value; this.sun.target.position.set(cx, cy, cz); this.sun.position.set(cx + d.x * 90, cy + d.y * 90, cz + d.z * 90);
  }
}
export { lerp };
