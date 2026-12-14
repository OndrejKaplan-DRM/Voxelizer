// Obloha: přechod barev podle výšky slunce, kotouč slunce a měsíce, hvězdy, jednoduché mraky. Denní cyklus.
import * as THREE from 'three';
import { SHARED } from './voxmat.js';

const VERT = `
out vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
const FRAG = `
in vec3 vDir;
uniform vec3 sunDir, zen, hor, sunCol; uniform float night, time;
out vec4 outColor;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 col = mix(hor, zen, pow(max(h, 0.0), 0.55));
  if (d.y < 0.0) col = hor;
  float sd = dot(d, sunDir);
  // slunce + záře
  col += sunCol * (pow(max(sd, 0.0), 900.0) * 9.0 + pow(max(sd, 0.0), 12.0) * 0.25 * (1.0 - night));
  // západ: oranžový pás u obzoru ve směru slunce
  float dusk = clamp(1.0 - abs(sunDir.y) * 4.0, 0.0, 1.0);
  col += vec3(1.0, 0.45, 0.15) * dusk * pow(max(sd, 0.0), 3.0) * (1.0 - smoothstep(0.0, 0.35, d.y)) * 0.6;
  // měsíc naproti slunci
  vec3 md = -sunDir; float mdd = dot(d, md);
  if (mdd > 0.9993) { float k = smoothstep(0.9993, 0.9996, mdd); col = mix(col, vec3(0.92, 0.93, 0.98) * (0.6 + 0.4 * vn(d.xz * 900.0)), k * (0.3 + 0.7 * night)); }
  col += vec3(0.6, 0.65, 0.8) * pow(max(mdd, 0.0), 60.0) * 0.12 * night;
  // hvězdy
  if (night > 0.01 && d.y > 0.0) {
    vec3 q = d * 260.0; vec3 c = floor(q);
    float s = fract(sin(dot(c, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
    float star = step(0.9985, s) * smoothstep(0.5, 0.0, length(fract(q) - 0.5));
    float tw = 0.7 + 0.3 * sin(time * 3.0 + s * 100.0);
    col += vec3(star * tw) * night * smoothstep(0.0, 0.15, d.y) * 1.4;
  }
  // mraky (2D šum promítnutý na kopuli)
  if (d.y > 0.02) {
    vec2 uv = d.xz / (d.y + 0.15) * 2.2 + vec2(time * 0.008, time * 0.003);
    float c = vn(uv) * 0.55 + vn(uv * 2.1) * 0.3 + vn(uv * 4.3) * 0.15;
    c = smoothstep(0.55, 0.85, c) * smoothstep(0.02, 0.25, d.y);
    vec3 cc = mix(vec3(1.0), sunCol, 0.3) * (1.0 - night * 0.85) + vec3(0.02, 0.03, 0.06) * night;
    col = mix(col, cc, c * 0.85);
  }
  outColor = vec4(col, 1.0);
}`;

const K = [ // [výška slunce, zenit, obzor, slunce, ambient obloha, ambient zem, mlha]
  [-0.35, 0x02040b, 0x070b16, 0x000000, 0x1a2238, 0x0c0d12, 0x060a14],
  [-0.08, 0x0b1430, 0x2a2440, 0x301810, 0x2a3350, 0x15151c, 0x1c1e30],
  [0.02, 0x2a4580, 0xe08a50, 0xff8a40, 0x6a6a90, 0x3a3030, 0xc08a70],
  [0.18, 0x3f78c8, 0xb8cde0, 0xffd8a8, 0x8aa0c8, 0x605048, 0xaac0d8],
  [0.6, 0x3a76d0, 0xa9cbee, 0xfff4e0, 0x9cb6dc, 0x6b5c4c, 0xb4cfe8],
];
const tmp = [new THREE.Color(), new THREE.Color()];
function lerpK(y, i) {
  let a = K[0], b = K[K.length - 1];
  for (let k = 0; k < K.length - 1; k++) if (y >= K[k][0] && y <= K[k + 1][0]) { a = K[k]; b = K[k + 1]; break; }
  if (y < K[0][0]) b = a; if (y > K[K.length - 1][0]) a = b;
  const t = a === b ? 0 : (y - a[0]) / (b[0] - a[0]);
  return tmp[0].set(a[i]).lerp(tmp[1].set(b[i]), t).clone();
}

export class Sky {
  constructor(scene) {
    this.u = { sunDir: { value: new THREE.Vector3() }, zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: SHARED.sunCol, night: SHARED.night, time: SHARED.time };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, depthTest: true });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    scene.add(this.mesh);
    this.t = 0.3;               // denní doba 0..1 (0,25 = ráno, 0,5 = poledne)
    this.dayLen = 20 * 60;      // délka dne v sekundách
    this.speed = 1;
  }
  update(dt, cam) {
    this.t = (this.t + dt * this.speed / this.dayLen) % 1;
    const a = (this.t - 0.25) * Math.PI * 2;
    const sd = this.u.sunDir.value.set(Math.cos(a) * 0.9, Math.sin(a), 0.35).normalize();
    SHARED.sunDir.value.copy(sd);
    const y = sd.y;
    this.u.zen.value.copy(lerpK(y, 1)); this.u.hor.value.copy(lerpK(y, 2));
    SHARED.sunCol.value.copy(lerpK(y, 3));
    SHARED.skyCol.value.copy(lerpK(y, 4)); SHARED.gndCol.value.copy(lerpK(y, 5));
    SHARED.fogCol.value.copy(lerpK(y, 6));
    SHARED.night.value = THREE.MathUtils.clamp(-y * 5, 0, 1);
    SHARED.amb.value = 0.2 + 0.8 * THREE.MathUtils.smoothstep(y, -0.12, 0.25);
    // v noci světlo „měsíce“ místo slunce, aby šlo něco vidět
    if (y < 0) { SHARED.sunDir.value.copy(sd).multiplyScalar(-1); SHARED.sunCol.value.setRGB(0.12, 0.14, 0.22); }
    this.mesh.position.copy(cam.position);
  }
  get clock() { const h = (this.t * 24 + 0) % 24; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0'); }
}
