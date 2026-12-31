import * as THREE from 'three';
import { TEX } from './textures.js';
import { clamp01, lerp, rand } from './util.js';

/** Sky moods. The trenches use "storm"; other maps can add their own. */
export const MOODS = {
  storm: { top: 0x1b222c, mid: 0x4a4f55, low: 0x8a7460, sun: 0xffb878, sunDir: [-0.62, 0.3, -0.42], sunI: 3.4, hemiSky: 0xa2aebb, hemiGround: 0x7a6653, hemiI: 2.5, fog: 0x7c6d60, fogD: 0.0036, cover: 0.78, rain: 0.75, exposure: 1.15 },
  night: { top: 0x04070d, mid: 0x10161f, low: 0x1d2229, sun: 0x8fb0e0, sunDir: [0.4, 0.5, -0.6], sunI: 0.5, hemiSky: 0x52637c, hemiGround: 0x24242c, hemiI: 1.3, fog: 0x0f141b, fogD: 0.006, cover: 0.85, rain: 1, exposure: 1.1 },
};

export class Sky {
  constructor(renderer, scene, quality) {
    this.scene = scene; this.renderer = renderer; this.flash = 0; this.next = 5; this.onThunder = null; this.lightning = 1;
    this.u = { tC: { value: TEX.clouds }, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3() }, uT: { value: 0 }, uCover: { value: 0.7 }, uFlash: { value: 0 }, uFDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() }, uFog: { value: new THREE.Color() } };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.0); gl_Position=p.xyww; gl_Position.z=p.w*0.99999; }',
      fragmentShader: `uniform sampler2D tC; uniform vec3 uTop,uMid,uLow,uSun,uDir,uFDir,uFog; uniform float uT,uCover,uFlash; varying vec3 vD;
      void main(){ vec3 d=normalize(vD); float h=max(d.y,0.0); vec3 c=mix(uLow,uMid,smoothstep(0.0,0.16,h)); c=mix(c,uTop,smoothstep(0.1,0.75,h)); float s=max(dot(d,uDir),0.0);
        c+=uSun*(pow(s,6.0)*0.35+pow(s,60.0)*0.7);
        vec2 q=d.xz/(h+0.16); vec4 a=texture2D(tC,q*0.09+uT*0.0016), b=texture2D(tC,q*0.21-uT*0.0024); float cl=smoothstep(1.0-uCover,1.15,a.r*0.72+b.g*0.5); float lit=clamp(a.r-texture2D(tC,q*0.09+uT*0.0016+uDir.xz*0.02).r+0.45,0.0,1.0);
        vec3 cc=mix(uTop*0.55,uMid*1.25,lit)+uSun*pow(s,3.0)*0.34*lit; float fd=smoothstep(0.0,0.14,h); c=mix(c,cc,cl*fd*0.94);
        float fl=uFlash*(0.25+1.6*pow(max(dot(d,uFDir),0.0),5.0)); c+=vec3(0.62,0.7,0.95)*fl*(0.35+cl*b.g*1.2);
        c=mix(uFog*(1.0+uFlash*0.6),c,smoothstep(-0.03,0.075,d.y));
        gl_FragColor=vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.hemi = new THREE.HemisphereLight(); scene.add(this.hemi); this.sun = new THREE.DirectionalLight(); scene.add(this.sun, this.sun.target); this.setShadow(quality);
    // Rain: streaks that wrap around the player, moved entirely on the GPU
    const N = quality.rain, g = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1); g.index = pl.index; g.setAttribute('position', pl.attributes.position); const o = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) o[i] = Math.random(); g.setAttribute('off', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = N;
    this.ru = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uA: { value: 0 }, uFall: { value: 15 }, uFlash: { value: 0 } };
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.ru,
      vertexShader: 'attribute vec3 off; uniform float uT,uFall; uniform vec3 uC; varying float vA; void main(){ vec3 B=vec3(26.,16.,26.); vec3 p=off*B; p.y-=uT*uFall*(0.85+off.x*0.3); p.x+=uT*2.2; p=mod(p-uC,B)-B*0.5+uC; vec4 m=viewMatrix*vec4(p,1.0); vec4 m2=viewMatrix*vec4(p+vec3(-0.08,0.55,0.0),1.0); vec2 d=normalize(m2.xy-m.xy+1e-5); float w=0.004+length(m.xyz)*0.0006; vec4 r=mix(m,m2,position.y+0.5); r.xy+=vec2(-d.y,d.x)*position.x*w; vA=smoothstep(0.4,1.6,-m.z)*(1.0-smoothstep(9.0,14.0,-m.z)); gl_Position=projectionMatrix*r; }',
      fragmentShader: 'uniform float uA,uFlash; varying float vA; void main(){ gl_FragColor=vec4(vec3(0.66,0.71,0.78)+uFlash*0.4,vA*uA*0.3); }' })); this.rain.frustumCulled = false; this.rain.renderOrder = 9; scene.add(this.rain);
    // A jagged bolt that is re-rolled on every strike
    this.boltGeo = new THREE.BufferGeometry(); this.boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3)); this.bolt = new THREE.Mesh(this.boltGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.5, 7), transparent: true, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, depthWrite: false })); this.bolt.visible = false; this.bolt.frustumCulled = false; scene.add(this.bolt);
    scene.fog = new THREE.FogExp2(0x555555, 0.004); this.pm = new THREE.PMREMGenerator(renderer); this.setMood('storm');
  }
  setShadow(q) {
    const s = this.sun; s.castShadow = q.shadow > 0; if (!q.shadow) return; s.shadow.mapSize.set(q.shadow, q.shadow); const c = s.shadow.camera, r = (this.shR = 34); c.left = c.bottom = -r; c.right = c.top = r; c.near = 5; c.far = 190; c.updateProjectionMatrix(); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05; s.shadow.intensity = 0.85;
  }
  setMood(id) {
    const m = (this.mood = MOODS[id]), u = this.u; u.uTop.value.set(m.top); u.uMid.value.set(m.mid); u.uLow.value.set(m.low); u.uSun.value.set(m.sun); u.uDir.value.fromArray(m.sunDir).normalize(); u.uCover.value = m.cover; u.uFog.value.set(m.fog);
    this.hemi.color.set(m.hemiSky); this.hemi.groundColor.set(m.hemiGround); this.hemi.intensity = m.hemiI; this.sun.color.set(m.sun); this.sun.intensity = m.sunI; this.scene.fog.color.set(m.fog); this.scene.fog.density = m.fogD; this.renderer.toneMappingExposure = m.exposure; this.rainAmt = m.rain;
    const s = new THREE.Scene(), d = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.dome.material); s.add(d); const cap = new THREE.Mesh(new THREE.CircleGeometry(9, 24).rotateX(-Math.PI / 2).translate(0, -1, 0), new THREE.MeshBasicMaterial({ color: m.hemiGround })); s.add(cap); const tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; if (this.env) this.env.dispose(); this.env = this.pm.fromScene(s, 0.02); this.renderer.toneMapping = tm; this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.55;
  }
  strike(center, force) {
    const a = rand(6.28), r = rand(180, 420), x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r; this.flash = 1; this.u.uFDir.value.set(x - center.x, 120, z - center.z).normalize();
    if (force || Math.random() < 0.6) {
      const p = this.boltGeo.attributes.position; let i = 0, bx = x, by = 190, bz = z; const px = -Math.sin(a), pz = Math.cos(a);
      for (let k = 0; k < 20; k++) { const nx = bx + px * rand(-11, 11), nz = bz + pz * rand(-11, 11), ny = by - 11, w = 0.9 * (1 - k / 26); for (const [vx, vy, vz] of [[bx - px * w, by, bz - pz * w], [bx + px * w, by, bz + pz * w], [nx - px * w, ny, nz - pz * w], [nx - px * w, ny, nz - pz * w], [bx + px * w, by, bz + pz * w], [nx + px * w, ny, nz + pz * w]]) p.setXYZ(i++, vx, vy, vz); bx = nx; by = ny; bz = nz; }
      p.needsUpdate = true; this.bolt.visible = true; this.boltT = 0.22;
    }
    if (this.onThunder) this.onThunder({ x, y: 60, z }, r);
  }
  update(dt, cam, fallSpeed = 0) {
    this.u.uT.value += dt; this.dome.position.copy(cam); this.next -= dt; if (this.next <= 0 && this.lightning > 0) { this.next = rand(5, 17) / this.lightning; this.strike(cam); }
    this.scene.fog.density = this.mood.fogD * (1 - 0.72 * clamp01((cam.y - 25) / 90)); this.flash = Math.max(0, this.flash - dt * 2.6); const f = this.flash > 0 ? this.flash * (0.55 + 0.45 * Math.sin(this.flash * 46)) : 0; this.u.uFlash.value = f; this.ru.uFlash.value = f;
    this.hemi.intensity = this.mood.hemiI + f * 2.2; this.boltT -= dt; if (this.bolt.visible) { this.bolt.visible = this.boltT > 0; this.bolt.material.opacity = clamp01(this.boltT * 8); }
    this.ru.uT.value += dt; this.ru.uC.value.copy(cam); this.ru.uA.value = this.rainAmt; this.ru.uFall.value = 15 - fallSpeed; this.rain.visible = this.rainAmt > 0.01;
    // Snap the shadow box to whole texels so shadows do not shimmer
    const st = (this.shR * 2) / this.sun.shadow.mapSize.x * 8, cx = Math.round(cam.x / st) * st, cz = Math.round(cam.z / st) * st, cy = Math.round(cam.y / 4) * 4, d = this.u.uDir.value; this.sun.target.position.set(cx, cy, cz); this.sun.position.set(cx + d.x * 90, cy + d.y * 90, cz + d.z * 90);
  }
}
export { lerp };
