// Měkké obláčky (kouř, oheň, prach) jako billboardy v jednom instancovaném meshi na druh míchání.
// CPU simulace bez alokací; každý obláček má barvu na začátku a na konci, růst, odpor, vztlak a vlastní „řízení“ (cb)
// pro hřib (prstenec čepice, sloupec). Barvy jsou v sRGB 0..1 (shadery projektu řeší gamu samy, ColorManagement je vypnutý).
import * as THREE from 'three';
import { SHARED } from './voxmat.js';
import { SOFT } from './post.js';

const VS = /* glsl */`
precision highp float;
in vec2 corner; in vec4 iPos; in vec4 iCol; in vec4 iExt;
uniform mat4 modelViewMatrix, projectionMatrix, viewMatrix;
uniform float fogNear, fogFar;
out vec2 vUv; out vec4 vCol; out float vFog; out float vZ; out float vR; out vec4 vExt;
void main(){
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
  mv.xy += corner * iPos.w;
  vUv = corner; vCol = iCol; vZ = -mv.z; vR = iPos.w; vExt = iExt;
  vFog = clamp((-mv.z - fogNear) / max(1.0, fogFar - fogNear), 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */`
precision highp float;
in vec2 vUv; in vec4 vCol; in float vFog; in float vZ; in float vR; in vec4 vExt; out vec4 o;
uniform vec3 fogCol; uniform float add, amb;
uniform highp sampler2D tDep; uniform float near, far, softOn;
uniform sampler2D tNoise;
// šum z textury (256², lineární filtr = hodnotový šum): 3 oktávy po jednom čtení
// p v texelech: 1. oktáva ~ 1 útvar na texel → přes obláček 3–4 kadeře, další oktávy 2× a 4× jemnější
float fb(vec2 p) { return texture(tNoise, p / 256.0).r * 0.52 + texture(tNoise, (p * 2.03 + 37.0) / 256.0).g * 0.3 + texture(tNoise, (p * 4.1 + 71.0) / 256.0).b * 0.18; }
void main(){
  float r2 = dot(vUv, vUv); if (r2 > 1.0) discard;
  float a; vec3 base = vCol.rgb;
  if (vExt.z > 0.0) {
    // plamen / valící se oblak (ext: semínko, stáří, turbulence, fáze): kadeř = vír, jehož úhel roste ke středu;
    // tvar = šum zkroucený šumem (domain warp); fáze běží čím dál pomaleji (CPU), takže pohyb „utichá“
    float r = sqrt(r2), ph = vExt.w, sd = vExt.x * 256.0;
    float ang = vExt.z * 2.6 * (1.0 - r) * (1.0 - r) * sin(ph * 0.55 + sd);
    float cs = cos(ang), sn = sin(ang); vec2 q = mat2(cs, -sn, sn, cs) * vUv;
    vec4 w4 = texture(tNoise, (q * 1.1 + vec2(sd, ph * 0.35)) / 256.0) * 0.6 + texture(tNoise, (q * 2.3 + vec2(ph * 0.3 - sd, 17.0)) / 256.0) * 0.4;
    float n = fb(q * 1.7 + (w4.rg - 0.5) * 1.9 + vec2(sd * 1.7, -ph * 0.45));
    // okraj: šum ukusuje obrys (žádné kulaté kotouče), střed drží hustotu
    float dens = clamp((1.0 - r2) * 1.5 - (1.0 - n) * vExt.z * 1.25 + (n - 0.5) * 0.35, 0.0, 1.0);
    a = pow(dens, 1.25) * vCol.a;
    base *= 0.6 + 0.8 * n;
    // bíle žhnoucí jazyky v mladém ohni
    if (add > 0.5) base = mix(base, vec3(1.0, 0.95, 0.78), smoothstep(0.7, 0.98, n * dens) * (1.0 - vExt.y) * step(0.45, vCol.r));
  } else a = pow(1.0 - r2, 1.6) * vCol.a;
  vec3 col0 = base;
  // měkké obláčky: slábnou, kde se noří do terénu (hloubka scény v plném rozlišení; kreslí se do ½ cíle → souřadnice × 2)
  if (softOn > 0.5) {
    float d = texelFetch(tDep, ivec2(gl_FragCoord.xy * 2.0), 0).r * 2.0 - 1.0;
    float zs = 2.0 * near * far / (far + near - d * (far - near));
    a *= clamp((zs - vZ) / (0.25 + vR * 0.6), 0.0, 1.0);
  }
  vec3 c = mix(col0 * (add > 0.5 ? 1.0 : amb), fogCol, vFog * (1.0 - add));
  // oheň: světlé obláčky svítí (část aditivně: menší alfa než příspěvek barvy), tmavé saze ve stejné vrstvě kryjí
  float lum = dot(vCol.rgb, vec3(0.3, 0.5, 0.2));
  o = add > 0.5 ? vec4(c * a * (1.0 + lum * 0.8), a * (1.0 - 0.55 * smoothstep(0.25, 0.6, lum))) : vec4(c, a * (1.0 - vFog * 0.7));
}`;

// vítr (m/s) v ~10 m nad zemí; nastavuje Svět, obláčky se mu přizpůsobují postupně (vyšší a starší víc)
export const WIND = { x: 0, z: 0 };
let NOISE = null;
export function noiseTex() {
  if (NOISE) return NOISE;
  const n = 256, d = new Uint8Array(n * n * 4); let s = 1234567;
  for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = s >>> 24; }
  NOISE = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); NOISE.wrapS = NOISE.wrapT = THREE.RepeatWrapping;
  NOISE.magFilter = THREE.LinearFilter; NOISE.minFilter = THREE.LinearMipmapLinearFilter; NOISE.generateMipmaps = true; NOISE.needsUpdate = true;
  return NOISE;
}

class Layer {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    this.P = new Float32Array(max * 3); this.V = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.grow = new Float32Array(max); this.life = new Float32Array(max); this.T = new Float32Array(max);
    this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4); this.drag = new Float32Array(max); this.buoy = new Float32Array(max); this.wind = new Float32Array(max);
    this.cb = new Array(max).fill(null); this.u = new Float32Array(max * 4);   // vlastní parametry pro řízení
    this.tb = new Float32Array(max); this.ease = new Float32Array(max); this.ph = new Float32Array(max); this.sd = new Float32Array(max);   // plamen: turbulence, křivka barvy, fáze, semínko
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iPos.setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iCol.setUsage(THREE.DynamicDrawUsage);
    this.iExt = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iExt.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iCol', this.iCol); g.setAttribute('iExt', this.iExt); g.instanceCount = 0;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { fogNear: SHARED.fogNear, fogFar: SHARED.fogFar, fogCol: SHARED.fogCol, add: { value: additive ? 1 : 0 }, amb: SHARED.amb, tDep: SOFT.tDep, near: SOFT.near, far: SOFT.far, softOn: SOFT.softOn, tNoise: { value: noiseTex() } },
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 7 : 6;
    this.geo = g; scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, size, grow, life, c0, c1, drag = 1, buoy = 0, cb = null) {
    if (this.n >= this.max) return -1;
    const i = this.n++;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.size[i] = size; this.grow[i] = grow; this.life[i] = life; this.T[i] = 0; this.drag[i] = drag; this.buoy[i] = buoy; this.cb[i] = cb; this.wind[i] = 1;
    this.tb[i] = 0; this.ease[i] = 1; this.ph[i] = 0; this.sd[i] = (i * 0.6180339 + x * 0.013 + z * 0.007) % 1;
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
    return i;
  }
  // obláček i jako plamen nebo valící se kouř: turbulence 0..1 (kadeře a šum), ease > 1 = barva drží déle, pak rychle chladne
  flame(i, turb = 0.9, ease = 1.5) { if (i >= 0) { this.tb[i] = turb; this.ease[i] = ease; } return i; }
  kill(i) {
    const j = --this.n; if (i === j) { this.cb[j] = null; return; }
    for (let k = 0; k < 3; k++) { this.P[i * 3 + k] = this.P[j * 3 + k]; this.V[i * 3 + k] = this.V[j * 3 + k]; }
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = this.c0[j * 4 + k]; this.c1[i * 4 + k] = this.c1[j * 4 + k]; this.u[i * 4 + k] = this.u[j * 4 + k]; }
    this.size[i] = this.size[j]; this.grow[i] = this.grow[j]; this.life[i] = this.life[j]; this.T[i] = this.T[j]; this.drag[i] = this.drag[j]; this.buoy[i] = this.buoy[j]; this.wind[i] = this.wind[j]; this.cb[i] = this.cb[j]; this.cb[j] = null;
    this.tb[i] = this.tb[j]; this.ease[i] = this.ease[j]; this.ph[i] = this.ph[j]; this.sd[i] = this.sd[j];
  }
  update(dt) {
    const ip = this.iPos.array, ic = this.iCol.array, ie = this.iExt.array;
    for (let i = 0; i < this.n; i++) {
      this.T[i] += dt;
      const t = this.T[i] / this.life[i];
      if (t >= 1) { this.kill(i); i--; continue; }
      const cb = this.cb[i];
      if (cb) cb(this, i, dt, t);
      else {
        const d = Math.exp(-this.drag[i] * dt);
        this.V[i * 3] *= d; this.V[i * 3 + 1] = this.V[i * 3 + 1] * d + this.buoy[i] * dt; this.V[i * 3 + 2] *= d;
        const wk = Math.min(1, this.T[i] * 0.5) * this.wind[i];
        this.P[i * 3] += (this.V[i * 3] + WIND.x * wk) * dt; this.P[i * 3 + 1] += this.V[i * 3 + 1] * dt; this.P[i * 3 + 2] += (this.V[i * 3 + 2] + WIND.z * wk) * dt;
      }
      this.size[i] += this.grow[i] * dt;
      ip[i * 4] = this.P[i * 3]; ip[i * 4 + 1] = this.P[i * 3 + 1]; ip[i * 4 + 2] = this.P[i * 3 + 2]; ip[i * 4 + 3] = this.size[i];
      const e = Math.min(1, this.T[i] / Math.min(0.08 * this.life[i], 0.12));   // náběh průhlednosti (max 0,12 s)
      const te = this.ease[i] === 1 ? t : Math.pow(t, this.ease[i]);
      for (let k = 0; k < 4; k++) ic[i * 4 + k] = this.c0[i * 4 + k] + (this.c1[i * 4 + k] - this.c0[i * 4 + k]) * te;
      ic[i * 4 + 3] *= e;
      // turbulence: fáze běží zpočátku rychle a s věkem zpomaluje (vír „utichá“), kadeře slábnou
      const tb = this.tb[i];
      if (tb > 0) this.ph[i] += dt * (2.2 * Math.exp(-3 * t) + 0.18);
      ie[i * 4] = this.sd[i]; ie[i * 4 + 1] = t; ie[i * 4 + 2] = tb * (1 - 0.45 * t); ie[i * 4 + 3] = this.ph[i];
    }
    this.geo.instanceCount = this.n;
    // nahrát jen živé obláčky (ne celé pole 2 600–4 000 × 3 atributy každý snímek)
    for (const A of [this.iPos, this.iCol, this.iExt]) { A.clearUpdateRanges(); A.addUpdateRange(0, Math.max(4, this.n * 4)); A.needsUpdate = true; }
  }
}

export class Smoke {
  constructor(scene) { this.smoke = new Layer(scene, 4000, false); this.fire = new Layer(scene, 2600, true); }
  update(dt) { this.smoke.update(dt); this.fire.update(dt); }
  get n() { return this.smoke.n + this.fire.n; }
  dispose() { for (const L of [this.smoke, this.fire]) { L.mesh.parent && L.mesh.parent.remove(L.mesh); L.geo.dispose(); L.mat.dispose(); } }
}
