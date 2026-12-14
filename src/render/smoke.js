// Měkké obláčky (kouř, oheň, prach) jako billboardy v jednom instancovaném meshi na druh míchání.
// CPU simulace bez alokací; každý obláček má barvu na začátku a na konci, růst, odpor, vztlak a vlastní „řízení“ (cb)
// pro hřib (prstenec čepice, sloupec). Barvy jsou v sRGB 0..1 (shadery projektu řeší gamu samy, ColorManagement je vypnutý).
import * as THREE from 'three';
import { SHARED } from './voxmat.js';
import { SOFT } from './post.js';

const VS = /* glsl */`
precision highp float;
in vec2 corner; in vec4 iPos; in vec4 iCol;
uniform mat4 modelViewMatrix, projectionMatrix, viewMatrix;
uniform float fogNear, fogFar;
out vec2 vUv; out vec4 vCol; out float vFog; out float vZ; out float vR;
void main(){
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
  mv.xy += corner * iPos.w;
  vUv = corner; vCol = iCol; vZ = -mv.z; vR = iPos.w;
  vFog = clamp((-mv.z - fogNear) / max(1.0, fogFar - fogNear), 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */`
precision highp float;
in vec2 vUv; in vec4 vCol; in float vFog; in float vZ; in float vR; out vec4 o;
uniform vec3 fogCol; uniform float add, amb;
uniform highp sampler2D tDep; uniform float near, far, softOn;
void main(){
  float r2 = dot(vUv, vUv); if (r2 > 1.0) discard;
  float a = pow(1.0 - r2, 1.6) * vCol.a;
  // měkké obláčky: slábnou, kde se noří do terénu (hloubka scény v plném rozlišení; kreslí se do ½ cíle → souřadnice × 2)
  if (softOn > 0.5) {
    float d = texelFetch(tDep, ivec2(gl_FragCoord.xy * 2.0), 0).r * 2.0 - 1.0;
    float zs = 2.0 * near * far / (far + near - d * (far - near));
    a *= clamp((zs - vZ) / (0.25 + vR * 0.6), 0.0, 1.0);
  }
  vec3 c = mix(vCol.rgb * (add > 0.5 ? 1.0 : amb), fogCol, vFog * (1.0 - add));
  // oheň: světlé obláčky svítí (část aditivně: menší alfa než příspěvek barvy), tmavé saze ve stejné vrstvě kryjí
  float lum = dot(vCol.rgb, vec3(0.3, 0.5, 0.2));
  o = add > 0.5 ? vec4(c * a * (1.0 + lum * 0.8), a * (1.0 - 0.55 * smoothstep(0.25, 0.6, lum))) : vec4(c, a * (1.0 - vFog * 0.7));
}`;

// vítr (m/s) v ~10 m nad zemí; nastavuje Svět, obláčky se mu přizpůsobují postupně (vyšší a starší víc)
export const WIND = { x: 0, z: 0 };

class Layer {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    this.P = new Float32Array(max * 3); this.V = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.grow = new Float32Array(max); this.life = new Float32Array(max); this.T = new Float32Array(max);
    this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4); this.drag = new Float32Array(max); this.buoy = new Float32Array(max); this.wind = new Float32Array(max);
    this.cb = new Array(max).fill(null); this.u = new Float32Array(max * 4);   // vlastní parametry pro řízení
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iPos.setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iCol.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iCol', this.iCol); g.instanceCount = 0;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { fogNear: SHARED.fogNear, fogFar: SHARED.fogFar, fogCol: SHARED.fogCol, add: { value: additive ? 1 : 0 }, amb: SHARED.amb, tDep: SOFT.tDep, near: SOFT.near, far: SOFT.far, softOn: SOFT.softOn },
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 7 : 6;
    this.geo = g; scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, size, grow, life, c0, c1, drag = 1, buoy = 0, cb = null) {
    if (this.n >= this.max) return -1;
    const i = this.n++;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.size[i] = size; this.grow[i] = grow; this.life[i] = life; this.T[i] = 0; this.drag[i] = drag; this.buoy[i] = buoy; this.cb[i] = cb; this.wind[i] = 1;
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
    return i;
  }
  kill(i) {
    const j = --this.n; if (i === j) { this.cb[j] = null; return; }
    for (let k = 0; k < 3; k++) { this.P[i * 3 + k] = this.P[j * 3 + k]; this.V[i * 3 + k] = this.V[j * 3 + k]; }
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = this.c0[j * 4 + k]; this.c1[i * 4 + k] = this.c1[j * 4 + k]; this.u[i * 4 + k] = this.u[j * 4 + k]; }
    this.size[i] = this.size[j]; this.grow[i] = this.grow[j]; this.life[i] = this.life[j]; this.T[i] = this.T[j]; this.drag[i] = this.drag[j]; this.buoy[i] = this.buoy[j]; this.wind[i] = this.wind[j]; this.cb[i] = this.cb[j]; this.cb[j] = null;
  }
  update(dt) {
    const ip = this.iPos.array, ic = this.iCol.array;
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
      for (let k = 0; k < 4; k++) ic[i * 4 + k] = this.c0[i * 4 + k] + (this.c1[i * 4 + k] - this.c0[i * 4 + k]) * t;
      ic[i * 4 + 3] *= e;
    }
    this.geo.instanceCount = this.n;
    this.iPos.needsUpdate = true; this.iCol.needsUpdate = true;
  }
}

export class Smoke {
  constructor(scene) { this.smoke = new Layer(scene, 4000, false); this.fire = new Layer(scene, 2600, true); }
  update(dt) { this.smoke.update(dt); this.fire.update(dt); }
  get n() { return this.smoke.n + this.fire.n; }
  dispose() { for (const L of [this.smoke, this.fire]) { L.mesh.parent && L.mesh.parent.remove(L.mesh); L.geo.dispose(); L.mat.dispose(); } }
}
