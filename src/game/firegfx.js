// Grafika požáru: textura stavu (pro terénní shader), předpověď, plameny, kouř a žhavé částice.
// - Textura RGBA n × n (žár, ohoření, popel, spálená koruna) se nahrává jen ve změněném obdélníku (UNPACK_SKIP_*),
//   mipmapy = rozmazané „kolik ohně je kolem“ pro záři na terénu (src/render/terrain.js, textureLod úroveň 2 a 4).
// - Předpověď: R8 textura časů příchodu fronty (0–240 s), shader z ní kreslí vyhlazené izochrony po 30 s (fwidth).
// - Plameny: válcové billboardy s procedurálním plamenem (šum stoupá, barevná rampa), výběr buněk podle stabilního
//   hashe s vahou 1/(1 + (d/50)²) a zpětnou vazbou na rozpočet instancí → stálý počet, žádné blikání.
// - Žhavé částice letí analyticky po oblouku (bez simulace na CPU), kouř přes vrstvu obláčků výbuchů.
import * as THREE from 'three';
import { FIRE } from './firetex.js';
import { SOFT } from '../render/post.js';
import { SHARED } from '../render/voxmat.js';
import { WIND } from '../render/smoke.js';
import { S_BURN, S_SMOLDER, F_HOUSE } from './fire.js';

const MAXF = 2200, MAXE = 500;
const hashU = (c) => { let h = Math.imul(c ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

const FVS = /* glsl */`
precision highp float;
in vec2 corner; in vec4 iPos; in vec4 iDat;
uniform mat4 viewMatrix, projectionMatrix; uniform float time; uniform vec3 wind;
out vec2 vUv; out vec4 vD; out float vZ; out float vR;
void main(){
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) + vec3(1e-5, 0.0, 0.0));
  float h = iPos.w, w = h * iDat.z;
  float sway = sin(time * 2.3 + iDat.y * 17.0) * 0.08 * h * corner.y;
  // plamen se ve větru naklání (vršek po větru), koruny méně
  vec3 lean = wind * (0.09 * corner.y * corner.y * h) * (1.0 - 0.6 * iDat.w);
  vec3 p = iPos.xyz + right * (corner.x * w + sway * 0.5) + vec3(0.0, corner.y * h, 0.0) + lean;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vUv = corner; vD = iDat; vZ = -mv.z; vR = w;
  gl_Position = projectionMatrix * mv;
}`;
const FFS = /* glsl */`
precision highp float;
in vec2 vUv; in vec4 vD; in float vZ; in float vR; out vec4 o;
uniform float time; uniform highp sampler2D tDep; uniform float near, far, softOn;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main(){
  float y = vUv.y, x = vUv.x, s = vD.y * 31.0;
  // šum stoupá nahoru (plamen „teče“), doménové zkřivení dává jazyky; tři oktávy
  vec2 q = vec2(x * 1.6 + s, y * 1.9 - time * 2.6 + s);
  float wq = vn(q * 0.7 + vec2(0.0, -time * 0.9)) - 0.5;
  float n = vn(q + vec2(wq * 1.6, 0.0)) * 0.55 + vn(q * 2.3 + vec2(-s, -time * 2.2)) * 0.3 + vn(q * 5.1) * 0.15;
  float tongue = 0.5 + 0.5 * sin(x * 7.0 + s * 3.0 + n * 4.0);
  float wid = pow(max(0.0, 1.0 - y), 0.6) * (0.45 + 0.75 * n) * (0.8 + 0.25 * tongue);
  float body = smoothstep(wid, wid * 0.15, abs(x)) * smoothstep(1.0, 0.35, y + (n - 0.45) * 0.75);
  float heat = body * (1.25 - y * 1.05) * (0.7 + 0.45 * vD.x);
  if (heat < 0.015) discard;
  // barva podle teploty (černé těleso zhruba): tmavě rudá → oranžová → žlutá → světle žlutá jen v jádru
  vec3 col = heat > 0.8 ? mix(vec3(1.0, 0.68, 0.25), vec3(1.0, 0.86, 0.52), (heat - 0.8) * 5.0)
           : heat > 0.45 ? mix(vec3(0.98, 0.36, 0.06), vec3(1.0, 0.68, 0.25), (heat - 0.45) / 0.35)
           : heat > 0.15 ? mix(vec3(0.55, 0.09, 0.02), vec3(0.98, 0.36, 0.06), (heat - 0.15) / 0.3)
           : mix(vec3(0.12, 0.08, 0.07), vec3(0.55, 0.09, 0.02), heat / 0.15);
  float a = clamp(heat * 1.25, 0.0, 1.0) * vD.x;
  if (softOn > 0.5) {
    float d = texelFetch(tDep, ivec2(gl_FragCoord.xy * 2.0), 0).r * 2.0 - 1.0;
    float zs = 2.0 * near * far / (far + near - d * (far - near));
    a *= clamp((zs - vZ) / (0.15 + vR * 0.5), 0.0, 1.0);
  }
  o = vec4(col * a * 1.15, a * 0.6);        // předem násobeno alfou, z části aditivní (svítí)
}`;
const EVS = /* glsl */`
precision highp float;
in vec4 aPos; uniform mat4 viewMatrix, projectionMatrix; uniform float time, scale;
out float vA;
void main(){ vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0); gl_PointSize = clamp(scale * 0.09 / -mv.z, 1.5, 9.0); vA = aPos.w * (0.7 + 0.3 * sin(time * 23.0 + aPos.x * 3.0)); gl_Position = projectionMatrix * mv; }`;
const EFS = /* glsl */`
precision highp float;
in float vA; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard; float a = (1.0 - r) * vA; o = vec4(vec3(1.0, 0.55, 0.15) * a * 1.6, a * 0.3); }`;

export class FireGfx {
  constructor(wm, fire) {
    this.wm = wm; this.fire = fire; const n = fire.n;
    FIRE.on = true; FIRE.x0 = fire.x0; FIRE.z0 = fire.z0; FIRE.size = n * fire.cell; FIRE.n = n; FIRE.fcOn = false;
    FIRE.upload = (gl) => this.upload(gl);
    this.texT = 0; this.rect = null; this.fullUp = true; this.fcUp = false; this.fcData = new Uint8Array(n * n).fill(255);
    // plameny
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAXF * 4), 4); this.iPos.setUsage(THREE.DynamicDrawUsage);
    this.iDat = new THREE.InstancedBufferAttribute(new Float32Array(MAXF * 4), 4); this.iDat.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iDat', this.iDat); g.instanceCount = 0;
    this.fmat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FVS, fragmentShader: FFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { time: SHARED.time, tDep: SOFT.tDep, near: SOFT.near, far: SOFT.far, softOn: SOFT.softOn, wind: { value: new THREE.Vector3() } } });
    this.flames = new THREE.Mesh(g, this.fmat); this.flames.frustumCulled = false; this.flames.renderOrder = 8; this.fgeo = g;
    wm.fxScene.add(this.flames);
    // žhavé částice
    const eg = new THREE.BufferGeometry(); this.ePos = new THREE.BufferAttribute(new Float32Array(MAXE * 4), 4); this.ePos.setUsage(THREE.DynamicDrawUsage);
    eg.setAttribute('aPos', this.ePos); eg.setDrawRange(0, 0);
    this.emat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: EVS, fragmentShader: EFS, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time: SHARED.time, scale: { value: 800 } } });
    this.embers = new THREE.Points(eg, this.emat); this.embers.frustumCulled = false; this.embers.renderOrder = 9; this.egeo = eg;
    wm.fxScene.add(this.embers);
    this.q = 1; this.smokeAcc = 0; this.n = 0;
  }
  // GL: nahrát změněný obdélník stavu (+ mipmapy) a předpověď; volá terrain.draw před kreslením
  upload(gl) {
    const f = this.fire, n = f.n;
    if (!FIRE.tex) {
      FIRE.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, FIRE.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, f.vis); gl.generateMipmap(gl.TEXTURE_2D);
      FIRE.ftex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, FIRE.ftex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, this.fcData);
      gl.bindTexture(gl.TEXTURE_2D, null); this.rect = null; this.fcUp = false;
      return;
    }
    const ps = () => {   // výchozí stav rozbalování (cizí kód mohl nechat FLIP_Y, ROW_LENGTH, SKIP_*)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    };
    if (this.rect) {
      const [x, z, w, h] = this.rect; this.rect = null; ps();
      gl.bindTexture(gl.TEXTURE_2D, FIRE.tex);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, n); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, z);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, z, w, h, gl.RGBA, gl.UNSIGNED_BYTE, f.vis);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (this.fcUp) {
      this.fcUp = false; ps(); gl.bindTexture(gl.TEXTURE_2D, FIRE.ftex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.UNSIGNED_BYTE, this.fcData);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // předpověď hotová → R8: (A − T) / 240 s
  // jen buňky, které předpověď navštívila (a minule navštívené vrátit na „nikdy“) – ne celých n² v každém přepočtu
  setForecast(fc) {
    const D = this.fcData, A = fc.A, T = fc.T0;
    for (const i of fc.prev || []) D[i] = 255;
    for (const i of fc.list) { const t = A[i] - T; D[i] = t > 0 && t < 240 ? Math.max(1, Math.round(t / 240 * 254)) : (this.fire.state[i] === S_BURN ? 0 : 255); }
    this.fcUp = true; FIRE.fcT = T;
  }
  update(dt, cam) {
    const f = this.fire, wm = this.wm;
    // textura po ~66 ms
    this.texT -= dt;
    if (this.texT <= 0) { this.texT = 0.066; const r = f.writeTexture(); if (r) this.rect = this.rect ? union(this.rect, r) : r; }
    // plameny: výběr hořících buněk (stabilní hash, váha podle vzdálenosti, zpětná vazba na rozpočet)
    const P = this.iPos.array, D = this.iDat.array, L = f.burnList, cx = cam.x, cz = cam.z;
    let n = 0, cand = 0; const q = this.q;
    for (let p = 0; p < L.length && n < MAXF - 64; p++) {
      const c = L[p]; if (f.state[c] !== S_BURN) continue;
      const x = f.cx(c), z = f.cz(c), d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      const wgt = 1 / (1 + d2 / 2500); cand += wgt;
      const hu = hashU(c);
      if (hu > wgt * q) continue;
      const I = f.intensity(c); if (I < 0.04) continue;
      const fu = f.fuel[c], k = Math.max(1, Math.sqrt(1 / Math.min(1, wgt * q)));   // řídké daleké plameny jsou větší
      const h = (fu === F_HOUSE ? 5.5 : fu === 3 ? 2.4 : fu === 2 ? 1.4 : 1.9) * (0.4 + 0.8 * I) * (0.75 + 0.5 * hashU(c + 7)) * Math.min(2.2, k * 0.8 + 0.2) * (1 + Math.min(0.6, f.U * 0.06));
      const o = n * 4;
      P[o] = x + (hashU(c + 3) - 0.5) * 0.8 * f.cell; P[o + 1] = f.elev[c] - 0.05; P[o + 2] = z + (hashU(c + 5) - 0.5) * 0.8 * f.cell; P[o + 3] = h;
      D[o] = Math.min(1, I * 1.25); D[o + 1] = hashU(c + 11); D[o + 2] = 0.42 + 0.25 * hashU(c + 13); D[o + 3] = 0;
      n++;
    }
    // hořící koruny: velké plameny v objemu koruny
    for (let k = 0; k < f.trees.length && n < MAXF; k++) {
      const t = f.trees[k]; if (t.st !== 1) continue;
      const life = Math.min(1, (f.T - t.tT) / 2) * Math.min(1, (t.tE - f.T) / 6);
      // koruna sahá od (y + H − 2·CR) do (y + H): plameny po celé výšce, nejvyšší ji přesahují
      const cb = t.y + Math.max(1, t.H - 2 * t.CR);
      for (let j = 0; j < 6 && n < MAXF; j++) {
        const u = hashU(k * 7 + j), a = u * 6.28 + f.T * 0.3, r = t.CR * 0.7 * hashU(k * 13 + j), o = n * 4;
        P[o] = t.x + Math.cos(a) * r; P[o + 1] = cb + (t.H - (cb - t.y)) * 0.55 * hashU(k * 3 + j) - 0.5; P[o + 2] = t.z + Math.sin(a) * r;
        P[o + 3] = (t.CR * 2.2 + 2.5) * (0.6 + 0.55 * hashU(k + j * 5)) * life;
        D[o] = 0.85 * life + 0.15; D[o + 1] = hashU(k * 17 + j); D[o + 2] = 0.5 + 0.2 * hashU(k * 19 + j); D[o + 3] = 1; n++;
      }
    }
    // zpětná vazba: cíl ~MAXF·0,8 instancí
    const want = (MAXF * 0.8) / Math.max(1, cand); this.q += (Math.min(1.5, want) - this.q) * Math.min(1, dt * 3);
    this.fgeo.instanceCount = n; this.iPos.needsUpdate = true; this.iDat.needsUpdate = true; this.iPos.updateRanges = [{ start: 0, count: n * 4 }]; this.iDat.updateRanges = [{ start: 0, count: n * 4 }];
    this.n = n;
    // žhavé částice: oblouk z koruny na místo dopadu
    const E = f.embers, EP = this.ePos.array; let m = 0, w = 0;
    for (let i = 0; i < E.length; i++) {
      const e = E[i]; const s = (f.T - e[4]) / (e[5] - e[4]);
      if (s >= 1) continue; E[w++] = e; if (m >= MAXE || s < 0) continue;
      const y0 = (e[6] || 8) + 2, gy = f.elev[Math.max(0, f.idx(e[2], e[3]))] || y0 - 8;
      const o = m * 4; EP[o] = e[0] + (e[2] - e[0]) * s + Math.sin(f.T * 7 + i) * 0.4; EP[o + 2] = e[1] + (e[3] - e[1]) * s + Math.cos(f.T * 5 + i) * 0.4;
      EP[o + 1] = y0 + (gy - y0) * s + Math.sin(s * Math.PI) * (4 + (e[5] - e[4]) * 1.5); EP[o + 3] = 1 - s * 0.5; m++;
    }
    E.length = w;
    this.egeo.setDrawRange(0, m); this.ePos.needsUpdate = true;
    // kouř: z náhodných hořících buněk a korun (rozpočet obláčků)
    const S = wm.smoke.smoke; this.smokeAcc += dt * Math.min(60, 4 + L.length * 0.04 + f.stats.torching * 0.8);
    while (this.smokeAcc > 1 && S.n < 3200) {
      this.smokeAcc -= 1;
      let x, y, z, big = false;
      if (f.stats.torching > 0 && Math.random() < 0.4) { const t = f.trees[Math.floor(Math.random() * f.trees.length)]; if (t.st !== 1) continue; x = t.x; z = t.z; y = t.y + t.H; big = true; }
      else { if (!L.length) break; const c = L[Math.floor(Math.random() * L.length)]; if (f.state[c] !== S_BURN) continue; x = f.cx(c); z = f.cz(c); y = f.elev[c] + 1; }
      const g = 0.08 + Math.random() * 0.1, sz = big ? 2.2 : 1.2;
      S.spawn(x, y, z, WIND.x * 0.3, 1.6 + Math.random() * 1.5, WIND.z * 0.3, sz, big ? 1.4 : 0.9, 14 + Math.random() * 12, [g, g * 0.95, g * 0.9, big ? 0.7 : 0.45], [0.42, 0.41, 0.4, 0], 0.25, 0.35);
    }
    FIRE.fcOn = !!this.wm.game && this.wm.game.showFc;
    this.fmat.uniforms.wind.value.set(WIND.x, 0, WIND.z);
  }
  dispose() { FIRE.on = false; FIRE.upload = null; this.wm.fxScene.remove(this.flames); this.wm.fxScene.remove(this.embers); this.fgeo.dispose(); this.egeo.dispose(); this.fmat.dispose(); this.emat.dispose(); }
  disposeGL(gl) { if (FIRE.tex) gl.deleteTexture(FIRE.tex); if (FIRE.ftex) gl.deleteTexture(FIRE.ftex); FIRE.tex = FIRE.ftex = null; }
}
const union = (a, b) => { const x0 = Math.min(a[0], b[0]), z0 = Math.min(a[1], b[1]), x1 = Math.max(a[0] + a[2], b[0] + b[2]), z1 = Math.max(a[1] + a[3], b[1] + b[3]); return [x0, z0, x1 - x0, z1 - z0]; };
