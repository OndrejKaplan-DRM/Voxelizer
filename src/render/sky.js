// Obloha (0.9.0): atmosféra s halem a soumrakem, slunce s okrajem a korónou, soumračné paprsky, kupovité mraky s vlastním
// stínem a stříbrným okrajem + řasy, měsíc jako osvětlená koule (fáze 8 herních dní), Mléčná dráha, barevné hvězdy, meteory.
import * as THREE from 'three';
import { SHARED } from './voxmat.js';
import { noiseTex, WIND } from './smoke.js';

const VERT = `
out vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
const FRAG = `
in vec3 vDir;
uniform vec3 sunDir, moonDir, zen, hor, sunCol, fogCol; uniform float night, time, moonLit, cloudy;
uniform vec2 wind; uniform vec4 meteor; uniform vec3 metA, metB;
uniform sampler2D tNoise;
out vec4 outColor;
// šum z textury 256² (lineární filtr): n1 = 1 čtení, fbm = 4 oktávy
float n1(vec2 p){ return texture(tNoise, p / 256.0).r; }
float fbm(vec2 p){ return n1(p) * 0.5 + n1(p * 2.02 + 31.0) * 0.27 + n1(p * 4.07 + 77.0) * 0.15 + n1(p * 8.3 + 13.0) * 0.08; }
float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
// rozptyl na mlhovině/mracích dopředu (Henyey–Greenstein)
float hg(float c, float g){ float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0), up = max(h, 0.0);
  float day = 1.0 - night;
  // atmosféra: zenit → obzor, u obzoru světlejší pás (delší dráha světla), kolem slunce Mieho halo
  vec3 col = mix(hor, zen, pow(up, 0.5));
  col += hor * 0.18 * pow(1.0 - up, 6.0) * day;
  if (d.y < 0.0) col = hor * (0.92 + 0.08 * exp(d.y * 8.0));
  float sd = dot(d, sunDir);
  col += sunCol * hg(sd, 0.8) * 0.22 * day;
  // západ/východ: oranžový pás u obzoru ve směru slunce
  float dusk = clamp(1.0 - abs(sunDir.y) * 4.0, 0.0, 1.0);
  col += vec3(1.0, 0.42, 0.14) * dusk * pow(max(sd, 0.0), 3.0) * (1.0 - smoothstep(0.0, 0.35, d.y)) * 0.7;
  col += vec3(0.55, 0.25, 0.5) * dusk * 0.12 * (1.0 - smoothstep(0.0, 0.5, d.y)) * (1.0 - max(sd, 0.0));   // fialový protisvit
  // --- noc: Mléčná dráha (pás podél velké kružnice) s tmavými prachovými trhlinami, hvězdy v barvách a jasech
  if (night > 0.01 && d.y > -0.05) {
    vec3 gal = normalize(vec3(0.9, 0.15, 0.4));                                            // pás prochází blízko zenitu
    float band = exp(-pow(dot(d, gal) / 0.16, 2.0));
    vec2 gp = vec2(atan(d.x, d.z) * 40.0, dot(d, gal) * 90.0);
    float dust = smoothstep(0.42, 0.7, fbm(gp * 0.6 + 7.0));
    col += vec3(0.16, 0.17, 0.24) * band * (0.55 + 0.6 * fbm(gp * 1.3)) * (1.0 - 0.75 * dust) * night * smoothstep(0.0, 0.2, d.y);
    vec3 q = d * 300.0; vec3 c = floor(q);
    float s = h3(c), m = h3(c + 7.1);
    float star = step(0.9975 - band * 0.0025, s) * smoothstep(0.55, 0.0, length(fract(q) - 0.5));
    float tw = 0.65 + 0.35 * sin(time * (2.0 + 6.0 * (1.0 - up)) + s * 140.0);          // u obzoru blikají víc
    vec3 sc = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.78, 0.55), m);                        // modrobílé až oranžové
    col += sc * star * tw * (0.7 + 2.2 * pow(m, 3.0)) * night * smoothstep(0.0, 0.15, d.y) * 2.4;
    // meteor: světlá čára od A k B, hlava jasná, ohon dohasíná
    if (meteor.x > 0.0) {
      vec3 a = normalize(metA), b = normalize(metB), hd = normalize(mix(a, b, meteor.y));
      vec3 tl = normalize(mix(a, b, max(0.0, meteor.y - 0.25)));
      vec3 ab = hd - tl; float t = clamp(dot(d - tl, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float dl = length(d - (tl + ab * t));
      col += vec3(0.9, 0.95, 1.0) * exp(-dl * dl / 2.5e-6) * t * t * meteor.x * night * 2.0;
    }
  }
  // slunce: kotouč se ztmavnutím okraje + koróna; za soumraku větší a rudší
  float sr = 0.99965 - dusk * 0.0001;
  if (sd > sr - 0.0004) {
    float r = clamp((1.0 - sd) / (1.0 - sr), 0.0, 1.0), limb = sqrt(max(0.0, 1.0 - r * r));
    col = mix(col, sunCol * (6.0 + 4.0 * limb) * (0.4 + 0.6 * limb), smoothstep(sr - 0.0004, sr + 0.00005, sd) * day);
  }
  col += sunCol * (pow(max(sd, 0.0), 300.0) * 2.5 + pow(max(sd, 0.0), 24.0) * 0.18) * day;
  // měsíc: koule osvětlená ze směru slunce → fáze a terminátor sedí samy; krátery ze šumu, popelavý svit
  float mdd = dot(d, moonDir);
  if (mdd > 0.9990) {
    vec3 mx = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0))), my = cross(mx, moonDir);
    vec2 mp = vec2(dot(d - moonDir, mx), dot(d - moonDir, my)) / 0.0447;              // poloměr disku ≈ 2,56°
    float rr = dot(mp, mp);
    if (rr < 1.0) {
      vec3 nn = mx * mp.x + my * mp.y - moonDir * sqrt(1.0 - rr);                          // přivrácená polokoule
      float lit = smoothstep(-0.06, 0.12, dot(nn, sunDir));
      float cr = 0.72 + 0.28 * fbm(mp * 14.0 + 40.0) - 0.18 * smoothstep(0.55, 0.75, n1(mp * 9.0 + 3.0));
      vec3 mc = vec3(0.93, 0.92, 0.88) * cr * (0.03 + 1.25 * lit) * (0.35 + 0.65 * night);
      // ve dne neosvětlená část splyne s oblohou (popelavý svit je vidět jen v noci)
      col = mix(col, mc + col * 0.2 * day, smoothstep(1.0, 0.92, rr) * mix(lit, 1.0, night * 0.92));
    }
  }
  col += vec3(0.55, 0.6, 0.75) * pow(max(mdd, 0.0), 220.0) * 0.5 * moonLit * night;
  // --- mraky: kupy (fbm se zkroucením, světlo ze směru slunce: hustota blíž ke slunci = vlastní stín) a vyšší řasy
  float cover = 0.0;
  if (d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.12) * 6.0 + wind * time * 0.015 + vec2(time * 0.03, time * 0.012);
    vec2 wp = vec2(fbm(uv * 0.35 + 3.0), fbm(uv * 0.35 - 5.0));
    float c = fbm(uv * 0.55 + wp * 2.2);
    float th = 0.56 - cloudy * 0.18;
    float cd = smoothstep(th, th + 0.2, c) * smoothstep(0.01, 0.22, d.y);
    vec2 toS = normalize(sunDir.xz + 1e-4) * 0.9;
    float c2 = fbm((uv + toS) * 0.55 + wp * 2.2);                                          // o kus blíž ke slunci
    float shade = clamp(1.0 - (c2 - c) * 3.2, 0.45, 1.15);
    float silver = pow(max(sd, 0.0), 10.0) * (1.0 - cd) * 1.6;                                   // stříbrný okraj proti slunci
    vec3 lc = mix(vec3(1.0), sunCol, 0.35 + 0.4 * dusk);
    vec3 cc = (lc * shade + sunCol * silver) * day * (0.6 + 0.4 * up) + vec3(0.03, 0.035, 0.06) * night + vec3(0.25, 0.27, 0.35) * moonLit * night * 0.4;
    cc = mix(cc, cc * vec3(1.05, 0.7, 0.55), dusk * 0.7);
    col = mix(col, cc, cd * 0.9);
    cover = cd;
    // řasy: protažený šum výš, průsvitné
    vec2 cu = d.xz / (d.y + 0.05) * 3.0 + vec2(time * 0.05, 0.0);
    float ci = smoothstep(0.55, 0.8, fbm(vec2(cu.x * 0.25, cu.y * 1.4) + 11.0)) * smoothstep(0.05, 0.4, d.y) * (1.0 - cd);
    col = mix(col, mix(vec3(1.0), sunCol, 0.5) * day + vec3(0.06, 0.065, 0.08) * night * moonLit, ci * 0.35 * (day + night * moonLit));
  }
  // soumračné paprsky: radiální pruhy od slunce, nejvýraznější, když slunce částečně kryjí mraky
  if (day > 0.01 && sd > 0.0) {
    vec3 sx = normalize(cross(sunDir, vec3(0.0, 1.0, 0.0))), sy = cross(sx, sunDir);
    float ang = atan(dot(d, sy), dot(d, sx));
    float rays = n1(vec2(ang * 30.0, time * 0.2)) * 0.6 + n1(vec2(ang * 71.0, 5.0 + time * 0.13)) * 0.4;
    col += sunCol * pow(sd, 12.0) * smoothstep(0.45, 0.9, rays) * (0.04 + 0.22 * cloudy) * day * (1.0 - cover * 0.6);
  }
  // pod obzorem barva mlhy terénu: z výšky (prohlídka, let) pak okraj načteného světa splyne s oparem
  col = mix(col, fogCol, smoothstep(0.015, -0.06, d.y));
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
    this.u = { sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3(0, -1, 0) }, zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, fogCol: SHARED.fogCol, sunCol: SHARED.sunCol, night: SHARED.night, time: SHARED.time,
      moonLit: { value: 0 }, cloudy: { value: 0.3 }, wind: { value: new THREE.Vector2() }, meteor: { value: new THREE.Vector4() }, metA: { value: new THREE.Vector3() }, metB: { value: new THREE.Vector3() }, tNoise: { value: noiseTex() } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, depthTest: true });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    scene.add(this.mesh);
    this.t = 0.3;               // denní doba 0..1 (0,25 = ráno, 0,5 = poledne)
    this.dayLen = 20 * 60;      // délka dne v sekundách
    this.speed = 1;
    this.day = 0; this.metT = 20;   // dny od začátku (fáze měsíce: 8 herních dní na cyklus) a odpočet do meteoru
  }
  update(dt, cam) {
    const t1 = this.t + dt * this.speed / this.dayLen; if (t1 >= 1) this.day++; this.t = t1 % 1;
    const a = (this.t - 0.25) * Math.PI * 2;
    const sd = this.u.sunDir.value.set(Math.cos(a) * 0.9, Math.sin(a), 0.35).normalize();
    SHARED.sunDir.value.copy(sd);
    const y = sd.y;
    this.u.zen.value.copy(lerpK(y, 1)); this.u.hor.value.copy(lerpK(y, 2));
    SHARED.sunCol.value.copy(lerpK(y, 3));
    SHARED.skyCol.value.copy(lerpK(y, 4)); SHARED.gndCol.value.copy(lerpK(y, 5));
    SHARED.fogCol.value.copy(lerpK(y, 6));
    SHARED.night.value = THREE.MathUtils.clamp(-y * 5, 0, 1);
    // měsíc: denní dráha jako slunce, zpožděná o fázi (0 = nov u slunce, 0,5 = úplněk naproti); osvětlený podíl = (1 − cos)/2
    const ph = ((this.day + this.t) / 8) % 1, am = (this.t - ph - 0.25) * Math.PI * 2;
    const md = this.u.moonDir.value.set(Math.cos(am) * 0.9, Math.sin(am), 0.3).normalize();
    const lit = (1 - Math.cos(ph * Math.PI * 2)) / 2, mUp = THREE.MathUtils.smoothstep(md.y, -0.02, 0.15);
    this.u.moonLit.value = lit * mUp; this.moonPhase = ph;
    SHARED.amb.value = 0.2 + 0.8 * THREE.MathUtils.smoothstep(y, -0.12, 0.25) + 0.12 * lit * mUp * SHARED.night.value;   // úplněk prosvětlí noc
    this.u.wind.value.set(WIND.x, WIND.z);
    // meteory: v noci zhruba jednou za 25–70 s, letí 0,7 s
    const M = this.u.meteor.value;
    if (M.x > 0) { M.y += dt / 0.7; if (M.y > 1.2) M.x = 0; }
    else if (SHARED.night.value > 0.6 && (this.metT -= dt) < 0) {
      this.metT = 25 + Math.random() * 45; const a = Math.random() * 6.283, e = 0.35 + Math.random() * 0.45;
      this.u.metA.value.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      this.u.metB.value.set(Math.cos(a + 0.35) * Math.cos(e - 0.22), Math.sin(e - 0.22), Math.sin(a + 0.35) * Math.cos(e - 0.22)); M.set(1, 0, 0, 0);
    }
    // v noci světlo „měsíce“ místo slunce, aby šlo něco vidět
    if (y < 0) { if (md.y > 0.05) SHARED.sunDir.value.copy(md); else SHARED.sunDir.value.copy(sd).multiplyScalar(-1); const k = 0.6 + 0.8 * lit * mUp; SHARED.sunCol.value.setRGB(0.12 * k, 0.14 * k, 0.22 * k); }
    this.mesh.position.copy(cam.position);
  }
  get clock() { const h = (this.t * 24 + 0) % 24; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0'); }
}
