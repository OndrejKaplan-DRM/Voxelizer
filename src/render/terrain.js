// Terénní renderer Světa – vlastní WebGL2 vedle Three.js (0.8.0, „turbo“).
//
// Proč: v 0.7.0 byl každý sloučený kus terénu samostatný THREE.Mesh (150–310 volání kreslení, slučování kopírovalo
// megabajty na hlavním vlákně). Tady je celý terén v JEDNOM vertex bufferu a kreslí se JEDNÍM voláním na průchod:
//  1. mega-buffer: všechny chunky v jednom VBO, místo přiděluje buddy alokátor po 64 quadech (bez fragmentace,
//     uvolnění = sloučení s „kamarádem“ XOR offsetem); když dojde místo, buffer se zdvojí kopií na GPU (copyBufferSubData);
//  2. statický index: 4q + {0,1,2, 0,2,3} pro celý buffer – mesher točí pořadí vrcholů podle AO, takže
//     z workeru jdou jen vrcholy a nic se nepřepočítává při nahrání;
//  3. WEBGL_multi_draw + gl_DrawID: seznam rozsahů (offset, počet) jedním voláním; počátek a měřítko chunku si shader
//     vyzvedne z malé float textury podle gl_DrawID (bez rozšíření se kreslí smyčkou s uniformou – stejný shader);
//  4. ořez po směrech stěn: quady jsou v chunku seřazené po normálách (+X −X +Y −Y +Z −Z); stěna s normálou +X je
//     vidět jen z poloprostoru x > rovina, takže u chunku celého „před“ kamerou odpadne polovina vrcholů ještě před GPU;
//  5. ořez záběrem po chunku na typovaných polích.
import { SHARED } from './voxmat.js';
import { CS, lvlSize } from '../core/const.js';
import { FIRE } from '../game/firetex.js';

const QB = 32, UNIT = 64, DW = 128, DH = 64, DMAX = DW * DH;

// buddy alokátor v jednotkách (UNIT quadů); bloky 2^k
class Buddy {
  constructor(K) { this.K = K; this.free = []; for (let k = 0; k <= K; k++) this.free.push(new Set()); this.ord = new Map(); this.free[K].add(0); this.used = 0; }
  alloc(n) {
    let k = 0; while ((1 << k) < n) k++;
    if (k > this.K) return -1;
    let j = k; while (j <= this.K && !this.free[j].size) j++;
    if (j > this.K) return -1;
    const b = this.free[j].values().next().value; this.free[j].delete(b);
    while (j > k) { j--; this.free[j].add(b + (1 << j)); }
    this.ord.set(b, k); this.used += 1 << k; return b;
  }
  release(b) {
    let k = this.ord.get(b); if (k === undefined) return; this.ord.delete(b); this.used -= 1 << k;
    this._put(b, k);
  }
  _put(b, k) {
    while (k < this.K) { const m = b ^ (1 << k); if (!this.free[k].has(m)) break; this.free[k].delete(m); b = Math.min(b, m); k++; }
    this.free[k].add(b);
  }
  growTo(K) { while (this.K < K) { this.free.push(new Set()); const half = 1 << this.K; this.K++; this._put(half, this.K - 1); } }
}

const VERT = (md) => `#version 300 es
${md ? '#extension GL_ANGLE_multi_draw : require' : ''}
precision highp float; precision highp int;
layout(location = 0) in vec4 aPos; layout(location = 1) in vec4 aCol;
uniform mat4 uView, uProj; uniform highp sampler2D uDraw; uniform int uBase;
uniform float time;
out vec3 vCol; out vec3 vN; out vec3 vW; out float vAO; out float vDist; flat out float vMat; out vec3 vCell; out float vSc;
const vec3 NR[6] = vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
void main(){
  int id = uBase${md ? ' + gl_DrawID' : ''};
  vec4 D = texelFetch(uDraw, ivec2(id % ${DW}, id / ${DW}), 0);
  float sc = D.w;
  int pk = int(aPos.w + 0.5);
  int ni = pk & 7; int ao = (pk >> 3) & 3;
  vec3 n = NR[ni];
  vMat = aCol.w;
  vec3 w = D.xyz + aPos.xyz * sc;
  if (vMat > 1.5 && vMat < 2.5) {           // voda: hladina níž a vlny
    if (ni == 2) { w.y -= 0.12 * sc * 2.0; w.y += (sin(w.x * 1.7 + time * 1.6) + sin(w.z * 2.3 - time * 1.3)) * 0.035; }
  }
  if (vMat > 3.5 && vMat < 4.5) {           // listí: mírné vlnění ve větru
    w.xz += vec2(sin(time * 1.3 + w.y * 0.7 + w.x * 0.3), cos(time * 1.1 + w.z * 0.5)) * 0.025;
  }
  vW = w; vN = n; vSc = sc;
  vCell = floor((D.xyz + (aPos.xyz - n * 0.5) * sc) / sc + 0.001) * sc;
  vCol = aCol.rgb / 255.0;
  vAO = float(ao);
  vec4 mv = uView * vec4(w, 1.0);
  vDist = length(mv.xyz);
  gl_Position = uProj * mv;
}`;

// stejné osvětlení jako voxmat.js (AO, slunce + obloha, stylizované stěny, záblesk, mlha, voda) + požár z textury FIRE
const FRAG = (pass) => `#version 300 es
precision highp float;
in vec3 vCol; in vec3 vN; in vec3 vW; in float vAO; in float vDist; flat in float vMat; in vec3 vCell; in float vSc;
uniform vec3 sunDir, sunCol, skyCol, gndCol, fogCol; uniform float fogNear, fogFar, time, night, under;
uniform vec3 cameraPosition; uniform vec3 flashP; uniform float flashI, flashR;
uniform sampler2D uFire, uFc; uniform vec4 uFireBox; uniform float uFireOn, uFcOn;
out vec4 outColor;
float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 srgb2lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  vec3 base = srgb2lin(vCol);
  // požár: R = žár (0..1), G = ohoření (0..1), B = popel/uhašeno, A = spálené listí; textura pokrývá zásahové území
  vec4 F = vec4(0.0);
  if (uFireOn > 0.5) {
    vec2 fu = (vW.xz - uFireBox.xy) * uFireBox.zw;
    if (fu.x > 0.0 && fu.y > 0.0 && fu.x < 1.0 && fu.y < 1.0) F = texture(uFire, fu);
  }
  ${pass === 'l' ? `// listí nad spálenou buňkou postupně mizí (hash po voxelech = koruna řídne, ne celá naráz)
  if (F.a > 0.02 && h3(vCell * 1.7 + 3.1) < F.a * 1.15) discard;` : ''}
  float v = h3(vCell) - 0.5;
  vec3 fp = vW / vSc * 4.0;
  float g = h3(floor(fp + vN * 0.01)) - 0.5;
  base *= 1.0 + v * 0.10 + g * 0.05;
  // ohoření: saze s jemnou kresbou, na vrchních plochách popel
  if (F.g > 0.003) {
    float ch = clamp(F.g * 1.25, 0.0, 1.0);
    vec3 soot = vec3(0.018, 0.016, 0.014) * (0.7 + 0.6 * h3(vCell * 0.37));
    vec3 ash = vec3(0.16, 0.155, 0.15) * (0.6 + 0.4 * h3(vCell * 0.71));
    base = mix(base, mix(soot, ash, clamp(F.b * (0.5 + 0.5 * vN.y), 0.0, 1.0)), ch);
  }
  float ao = vec4(0.38, 0.58, 0.8, 1.0)[int(vAO + 0.5)];
  float ndl = max(dot(vN, sunDir), 0.0);
  float hemi = 0.5 + 0.5 * vN.y;
  vec3 amb = mix(gndCol, skyCol, hemi);
  float face = vN.y > 0.5 ? 1.0 : (vN.y < -0.5 ? 0.62 : (abs(vN.x) > 0.5 ? 0.84 : 0.76));
  vec3 lit = base * (amb * 0.75 * ao + sunCol * ndl * (0.35 + 0.65 * ao)) * face;
  if (flashI > 0.001) { vec3 fd = flashP - vW; float d2 = dot(fd, fd); lit += base * vec3(1.0, 0.62, 0.28) * flashI * (0.4 + 0.6 * max(dot(vN, normalize(fd)), 0.0)) / (1.0 + d2 / (flashR * flashR)); }
  // světlo požáru: rozmazaná mip úroveň textury = „kolik ohně je v okolí“ (2D šíření světla zadarmo)
  if (uFireOn > 0.5) {
    vec2 fu = (vW.xz - uFireBox.xy) * uFireBox.zw;
    float glow = textureLod(uFire, fu, 4.0).r * 2.2 + textureLod(uFire, fu, 2.0).r * 1.2;
    float fl = 0.85 + 0.15 * sin(time * 9.0 + vCell.x * 0.7) * sin(time * 6.3 + vCell.z * 0.9);
    lit += base * vec3(1.0, 0.45, 0.12) * glow * fl * (0.55 + 0.45 * hemi) * (0.4 + 1.6 * night);
    // žhavé uhlíky na spáleništi a čelo požáru
    float ember = F.r * (0.55 + 0.45 * h3(floor(vW / max(vSc, 0.04)) + floor(time * 3.0)));
    lit += vec3(1.0, 0.32, 0.05) * ember * ember * 2.4;
  }
  // předpověď požáru promítnutá do terénu: izochrony po 30 s (vyhlazené přes fwidth), výplň podle naléhavosti
  if (uFcOn > 0.5 && uFireOn > 0.5) {
    vec2 fu = (vW.xz - uFireBox.xy) * uFireBox.zw;
    float v = texture(uFc, fu).r, tt = v * 240.0, fq = tt / 30.0, fw = max(fwidth(fq), 1e-4);
    if (v < 0.99 && v > 0.002 && fu.x > 0.0 && fu.y > 0.0 && fu.x < 1.0 && fu.y < 1.0 && vN.y > 0.5 && (vMat < 3.5 || vMat > 4.5)) {
      float dl = abs(fract(fq - 0.5) - 0.5) / fw, line = 1.0 - min(dl / 1.6, 1.0);
      vec3 lc = tt < 30.0 ? vec3(1.0, 0.12, 0.05) : tt < 60.0 ? vec3(1.0, 0.45, 0.06) : tt < 120.0 ? vec3(1.0, 0.82, 0.12) : vec3(0.85, 0.9, 1.0);
      float fill = (1.0 - smoothstep(0.0, 150.0, tt)) * 0.3;
      lit = mix(lit, lit * 0.55 + lc * 0.35, fill);
      lit = mix(lit, lc * (0.85 - 0.35 * night), line * (0.85 - 0.25 * night));
    }
  }
  float a = 1.0;
  if (vMat > 4.5) lit = base * 1.6 + base * 0.4 * sin(time * 2.0 + vCell.x) * 0.1;          // svítící
  if (vMat > 1.5 && vMat < 2.5) {                       // voda
    vec3 V = normalize(cameraPosition - vW);
    vec3 N = vN;
    if (vN.y > 0.5) {
      float t = time;
      vec2 q = vW.xz;
      float dx = cos(q.x * 1.7 + t * 1.6) * 0.06 + cos(q.x * 4.1 + q.y * 2.3 + t * 2.7) * 0.03;
      float dz = cos(q.y * 2.3 - t * 1.3) * 0.06 + cos(q.y * 3.7 - q.x * 1.9 + t * 2.1) * 0.03;
      N = normalize(vec3(-dx, 1.0, -dz));
    }
    float fres = 1.0 - max(dot(V, N), 0.0); fres *= fres; fres *= fres;
    vec3 R = reflect(-V, N);
    float spec = pow(max(dot(R, sunDir), 0.0), 120.0);
    vec3 deep = vec3(0.012, 0.06, 0.16) * (0.35 + 0.65 * (amb.b + sunCol.b * ndl) * 0.6);
    vec3 refl = mix(vec3(0.06, 0.2, 0.42), srgb2lin(skyCol), 0.35) * (0.4 + 0.6 * (1.0 - night));
    lit = mix(deep, refl, 0.15 + 0.7 * fres) + sunCol * spec * 1.2;
    if (uFireOn > 0.5) { vec2 fu = (vW.xz - uFireBox.xy) * uFireBox.zw; lit += vec3(1.0, 0.4, 0.1) * textureLod(uFire, fu, 4.0).r * (0.6 + 1.5 * night) * (0.3 + fres); }
    a = 0.82 + 0.16 * fres;
    // svislá stěna vody = schod hladiny (kaskáda řeky, přetékající voda): padající pruhy a pěna, voda teče dolů
    if (abs(vN.y) < 0.5) {
      vec2 sp = vec2(dot(vW.xz, vN.zx * vec2(1.0, -1.0)), vW.y);
      float st = h3(vec3(floor(sp.x * 6.0), 1.0, 3.0));
      float fall = fract(sp.y * 1.8 + time * (1.6 + st * 1.4) + st * 7.0);
      float foam = smoothstep(0.6, 1.0, fall) * (0.55 + 0.45 * st);
      lit = mix(lit, vec3(0.75, 0.85, 0.9) * (0.45 + 0.55 * (1.0 - night)), 0.35 + 0.45 * foam); a = 0.9;
    }
  } else if (vMat > 2.5 && vMat < 3.5) { a = 0.45; lit += skyCol * 0.15; }
  float f = smoothstep(fogNear, fogFar, vDist);
  vec3 fc = fogCol;
  if (under > 0.5) { f = smoothstep(2.0, 22.0, vDist); fc = vec3(0.04, 0.16, 0.26); }
  vec3 col = mix(lit, srgb2lin(fc), f);
  col = pow(col, vec3(1.0 / 2.2));
  outColor = vec4(col, a);
}`;

const UNI = ['uView', 'uProj', 'uDraw', 'uBase', 'time', 'sunDir', 'sunCol', 'skyCol', 'gndCol', 'fogCol', 'fogNear', 'fogFar', 'night', 'under', 'cameraPosition', 'flashP', 'flashI', 'flashR', 'uFire', 'uFc', 'uFireBox', 'uFireOn', 'uFcOn'];

export class Terrain {
  constructor(three) {
    this.three = three; const gl = this.gl = three.getContext();
    this.md = gl.getExtension('WEBGL_multi_draw');
    this.vao = gl.createVertexArray(); this.vbo = null; this.ibo = gl.createBuffer();
    this.capU = 0; this.buddy = null; this.queue = []; this.qBytes = 0;
    this.setCap(1 << 13);              // 8 192 jednotek × 64 = 524 288 quadů (16 MB vrcholů, 12 MB indexů)
    this.prog = { o: this.build('o'), l: this.build('l'), t: this.build('t') };
    this.drawTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.drawTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, DW, DH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.dd = new Float32Array(DMAX * 4); this.cnt = new Int32Array(DMAX); this.off = new Int32Array(DMAX);
    this.planes = new Float32Array(24);
    this.stats = { draws: 0, tris: 0, chunks: 0, culled: 0, usedMB: 0, capMB: 0, calls: 0 };
    this.cullDirs = true;
    three.resetState();
  }
  build(pass) {
    const gl = this.gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('terrain shader: ' + gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT(!!this.md))); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG(pass)));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aCol');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('terrain link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (const n of UNI) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  // kapacita v jednotkách (mocnina 2); při zvětšení se starý obsah zkopíruje na GPU a doplní se statický index
  setCap(U) {
    const gl = this.gl, oldU = this.capU, nb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, U * UNIT * QB, gl.DYNAMIC_DRAW);
    if (this.vbo) {
      gl.bindBuffer(gl.COPY_READ_BUFFER, this.vbo); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.ARRAY_BUFFER, 0, 0, oldU * UNIT * QB);
      gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.deleteBuffer(this.vbo);
    }
    this.vbo = nb;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.UNSIGNED_BYTE, false, 8, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, 8, 4);
    // statický index: nový buffer celé velikosti, starou část zkopírovat, novou dopočítat po dávkách
    const ni = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ni); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, U * UNIT * 24, gl.STATIC_DRAW);
    if (oldU) { gl.bindBuffer(gl.COPY_READ_BUFFER, this.ibo); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.ELEMENT_ARRAY_BUFFER, 0, 0, oldU * UNIT * 24); gl.bindBuffer(gl.COPY_READ_BUFFER, null); }
    gl.deleteBuffer(this.ibo); this.ibo = ni;
    const step = 1 << 16, tmp = new Uint32Array(step * 6);
    for (let q0 = oldU * UNIT; q0 < U * UNIT; q0 += step) {
      for (let i = 0; i < step; i++) { const v = (q0 + i) * 4, o = i * 6; tmp[o] = v; tmp[o + 1] = v + 1; tmp[o + 2] = v + 2; tmp[o + 3] = v; tmp[o + 4] = v + 2; tmp[o + 5] = v + 3; }
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, q0 * 24, tmp);
    }
    gl.bindVertexArray(null);
    let K = 0; while ((1 << K) < U) K++;
    if (!this.buddy) this.buddy = new Buddy(K); else this.buddy.growTo(K);
    this.capU = U;
  }
  // nahrání meshe chunku (r = výstup meshChunk(..., true)); staré místo se uvolní
  upload(c, r) {
    this.remove(c);
    if (!r || !r.quads) return;
    const nu = Math.ceil(r.quads / UNIT);
    let u = this.buddy.alloc(nu);
    while (u < 0) { this.grow = true; this.setCapNow(); u = this.buddy.alloc(nu); }
    const cnt = r.cnt, o = new Int32Array(14);
    for (let k = 0; k < 13; k++) o[k + 1] = o[k] + cnt[k];
    c.gpu = { u, q0: u * UNIT, o, n: r.quads };
    this.queue.push(u * UNIT * QB, r.I); this.qBytes += r.I.byteLength;
  }
  setCapNow() { this.setCap(this.capU * 2); this.three.resetState(); }
  remove(c) { if (c.gpu) { this.buddy.release(c.gpu.u); c.gpu = null; } }
  flush() {
    if (!this.queue.length) return;
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < this.queue.length; i += 2) gl.bufferSubData(gl.ARRAY_BUFFER, this.queue[i], this.queue[i + 1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.queue.length = 0; this.qBytes = 0;
  }
  // roviny záběru z matice projekce × pohledu (Gribb–Hartmann)
  frustum(m) {
    const e = m.elements, P = this.planes;
    const set = (i, a, b, c, d) => { const l = Math.hypot(a, b, c); P[i] = a / l; P[i + 1] = b / l; P[i + 2] = c / l; P[i + 3] = d / l; };
    set(0, e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]); set(4, e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]);
    set(8, e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]); set(12, e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]);
    set(16, e[3] + e[2], e[7] + e[6], e[11] + e[10], e[15] + e[14]); set(20, e[3] - e[2], e[7] - e[6], e[11] - e[10], e[15] - e[14]);
  }
  inFrustum(x0, y0, z0, s) {
    const P = this.planes;
    for (let i = 0; i < 24; i += 4) {
      const a = P[i], b = P[i + 1], c = P[i + 2];
      const x = a > 0 ? x0 + s : x0, y = b > 0 ? y0 + s : y0, z = c > 0 ? z0 + s : z0;
      if (a * x + b * y + c * z + P[i + 3] < 0) return false;
    }
    return true;
  }
  // sestavení seznamu rozsahů: part 0 = pevné, 1 = listí (s ořezem směrů), 2 = průhledné (celé)
  collect(list, cam, n0) {
    const D = this.dd, CN = this.cnt, OF = this.off, cx = cam.x, cy = cam.y, cz = cam.z, M = 0.12;
    let n = n0; const parts = [n0, 0, 0, 0];
    const vis = [true, true, true, true, true, true];
    this._vis = this._vis || [];
    const V = this._vis; V.length = 0;
    for (const c of list) {
      const g = c.gpu; if (!g) continue;
      const sc = lvlSize(c.L), sz = CS * sc, x0 = c.cx * sz, y0 = c.cy * sz, z0 = c.cz * sz;
      if (!this.inFrustum(x0 - 0.3, y0 - 0.3, z0 - 0.3, sz + 0.6)) { this.stats.culled++; continue; }
      V.push(c);
    }
    for (let part = 0; part < 3; part++) {
      parts[part] = n;
      for (const c of V) {
        const g = c.gpu, o = g.o, sc = lvlSize(c.L), sz = CS * sc, x0 = c.cx * sz, y0 = c.cy * sz, z0 = c.cz * sz;
        const k0 = part * 6, all = part === 2 ? o[13] - o[12] : o[k0 + 6] - o[k0];
        if (!all) continue;
        if (part === 2 || !this.cullDirs || all < 96) {
          if (n >= DMAX) break;
          const s = g.q0 + (part === 2 ? o[12] : o[k0]);
          CN[n] = all * 6; OF[n] = s * 24; D[n * 4] = x0; D[n * 4 + 1] = y0; D[n * 4 + 2] = z0; D[n * 4 + 3] = sc; n++;
          continue;
        }
        vis[0] = cx > x0 - M; vis[1] = cx < x0 + sz + M; vis[2] = cy > y0 - M; vis[3] = cy < y0 + sz + M; vis[4] = cz > z0 - M; vis[5] = cz < z0 + sz + M;
        let rs = -1, re = -1;
        for (let k = 0; k < 6; k++) {
          const a = o[k0 + k], b = o[k0 + k + 1];
          if (b === a) continue;
          if (vis[k]) { if (re === a) re = b; else { if (rs >= 0 && n < DMAX) { CN[n] = (re - rs) * 6; OF[n] = (g.q0 + rs) * 24; D[n * 4] = x0; D[n * 4 + 1] = y0; D[n * 4 + 2] = z0; D[n * 4 + 3] = sc; n++; } rs = a; re = b; } }
        }
        if (rs >= 0 && n < DMAX) { CN[n] = (re - rs) * 6; OF[n] = (g.q0 + rs) * 24; D[n * 4] = x0; D[n * 4 + 1] = y0; D[n * 4 + 2] = z0; D[n * 4 + 3] = sc; n++; }
      }
    }
    parts[3] = n;
    return parts;
  }
  uniforms(P, camera) {
    const gl = this.gl, u = P.u, S = SHARED;
    gl.uniformMatrix4fv(u.uView, false, camera.matrixWorldInverse.elements);
    gl.uniformMatrix4fv(u.uProj, false, camera.projectionMatrix.elements);
    gl.uniform1i(u.uDraw, 0); gl.uniform1i(u.uFire, 1); gl.uniform1i(u.uFc, 2);
    gl.uniform1f(u.time, S.time.value);
    const v3 = (l, v) => gl.uniform3f(l, v.x, v.y, v.z), c3 = (l, c) => gl.uniform3f(l, c.r, c.g, c.b);
    v3(u.sunDir, S.sunDir.value); c3(u.sunCol, S.sunCol.value); c3(u.skyCol, S.skyCol.value); c3(u.gndCol, S.gndCol.value); c3(u.fogCol, S.fogCol.value);
    gl.uniform1f(u.fogNear, S.fogNear.value); gl.uniform1f(u.fogFar, S.fogFar.value); gl.uniform1f(u.night, S.night.value); gl.uniform1f(u.under, S.under.value);
    v3(u.cameraPosition, camera.position); v3(u.flashP, S.flashP.value); gl.uniform1f(u.flashI, S.flashI.value); gl.uniform1f(u.flashR, S.flashR.value);
    const F = FIRE;
    gl.uniform1f(u.uFireOn, F.on && F.tex ? 1 : 0); gl.uniform1f(u.uFcOn, F.fcOn && F.ftex ? 1 : 0);
    gl.uniform4f(u.uFireBox, F.x0, F.z0, 1 / F.size, 1 / F.size);
  }
  run(P, a, b) {
    const gl = this.gl, n = b - a; if (n <= 0) return;
    gl.useProgram(P.p); gl.uniform1i(P.u.uBase, a);
    if (this.md) { this.md.multiDrawElementsWEBGL(gl.TRIANGLES, this.cnt, a, gl.UNSIGNED_INT, this.off, a, n); this.stats.calls++; }
    else for (let i = a; i < b; i++) { gl.uniform1i(P.u.uBase, i); gl.drawElements(gl.TRIANGLES, this.cnt[i], gl.UNSIGNED_INT, this.off[i]); this.stats.calls++; }
    for (let i = a; i < b; i++) this.stats.tris += this.cnt[i] / 3;
  }
  // kreslení: pass 'opaque' (pevné + listí) nebo 'water' (voda a sklo); Three.js musí mít nastavený cíl (setRenderTarget)
  draw(list, camera, pass) {
    const gl = this.gl;
    camera.updateMatrixWorld();
    if (pass === 'opaque') {
      this.flush();
      if (FIRE.upload) FIRE.upload(gl);
      this.stats.draws = 0; this.stats.tris = 0; this.stats.culled = 0; this.stats.calls = 0;
      if (!this._pv) this._pv = camera.projectionMatrix.clone();
      this.frustum(this._pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      this.parts = this.collect(list, camera.position, 0);
      const n = this.parts[3];
      this.stats.draws = n; this.stats.chunks = this._vis.length;
      if (n) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.drawTex);
        // Three.js nechává nastavené pixelStorei z posledního nahrání textury (FLIP_Y!) → vždy vrátit na výchozí
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, DW, Math.ceil(n / DW), gl.RGBA, gl.FLOAT, this.dd, 0);
      }
    }
    const pr = this.parts; if (!pr) return;
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.drawTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, FIRE.tex || null);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, FIRE.ftex || null);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.colorMask(true, true, true, true);
    if (pass === 'opaque') {
      gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      for (const k of ['o', 'l']) { gl.useProgram(this.prog[k].p); this.uniforms(this.prog[k], camera); }
      this.run(this.prog.o, pr[0], pr[1]);
      this.run(this.prog.l, pr[1], pr[2]);
    } else {
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(this.prog.t.p); this.uniforms(this.prog.t, camera);
      this.run(this.prog.t, pr[2], pr[3]);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
    this.three.resetState();
    this.stats.usedMB = +(this.buddy.used * UNIT * QB / 1048576).toFixed(1); this.stats.capMB = +(this.capU * UNIT * QB / 1048576).toFixed(1);
  }
  dispose() { const gl = this.gl; gl.deleteBuffer(this.vbo); gl.deleteBuffer(this.ibo); gl.deleteVertexArray(this.vao); gl.deleteTexture(this.drawTex); for (const k in this.prog) gl.deleteProgram(this.prog[k].p); }
}
