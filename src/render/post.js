// Snímek Světa (0.8.0): terén vlastním rendererem → objekty Three.js → voda → kouř a oheň → jeden kompoziční průchod.
//
// Cesty:
//  - přímá (nic zvláštního na obraze): terén, scéna, voda a kouř rovnou do plátna – žádný cíl, žádný průchod navíc;
//  - s efekty: scéna do cíle s hloubkovou texturou; kouř a oheň se kreslí do POLOVIČNÍHO rozlišení (¼ pixelů),
//    do jehož hloubkového bufferu se nejdřív zapíše nejvzdálenější hloubka z každých 2 × 2 pixelů (gl_FragDepth) –
//    překryvy obláčků (výbuch = tisíce vrstev) pak stojí čtvrtinu; kouř je „měkký“ (slábne u terénu podle hloubky).
//    Kompozice: scéna · (1 − α) + kouř (předem násobený alfou), k tomu rázová vlna (lom na kulové slupce), záblesk,
//    tma ve hmotě a volitelná hloubka ostrosti (ve výchozí předvolbě T460 vypnutá – 24 vzorků na pixel nebe).
import * as THREE from 'three';

const VSQ = /* glsl */`
in vec3 position; out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tCol, tDep, tFx; uniform vec2 px; uniform float near, far, nearF, farF, farR, maxR, inside, fxOn, dofOn;
uniform vec3 shC; uniform float shR, shW, shA, white; uniform vec3 whiteCol; uniform mat4 projInv, camW;
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
float coc(float d){
  float z = lin(d);
  float a = clamp((nearF - z) / nearF, 0.0, 1.0);
  float b = clamp((z - farF) / farR, 0.0, 1.0);
  return max(a, b * b * (3.0 - 2.0 * b)) * maxR;
}
const vec2 K[12] = vec2[](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480),
  vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
vec3 worldAt(vec2 uv, float d){ vec4 v = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); v /= v.w; return (camW * v).xyz; }
float shockBand(vec2 uv){
  float d = texture(tDep, uv).r;
  vec3 ro = (camW * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 p = worldAt(uv, min(d, 0.99999)); vec3 rd = normalize(p - ro);
  float band = 0.0;
  if (d < 0.99999) { float r = length(worldAt(uv, d) - shC); band = exp(-pow((r - shR) / shW, 2.0)); }
  vec3 oc = ro - shC; float b = dot(oc, rd), cc = dot(oc, oc) - b * b;
  float tm = -b; float dist = d < 0.99999 ? length(worldAt(uv, d) - ro) : 1e9;
  if (tm > 0.0 && tm < dist) { float m = sqrt(max(cc, 0.0)); band = max(band, exp(-pow((m - shR) / (shW * 1.6), 2.0)) * 0.8); }
  return band;
}
void main(){
  vec2 uv0 = vUv;
  float shk = 0.0;
  if (shA > 0.001) {
    shk = shockBand(vUv);
    if (shk > 0.002) { float e = 1.5; vec2 g = vec2(shockBand(vUv + vec2(px.x * e, 0.0)) - shockBand(vUv - vec2(px.x * e, 0.0)), shockBand(vUv + vec2(0.0, px.y * e)) - shockBand(vUv - vec2(0.0, px.y * e)));
      uv0 = vUv + g * shA * 30.0 * px * 60.0; }
  }
  vec3 col = texture(tCol, uv0).rgb;
  if (dofOn > 0.5 || inside > 0.001) {
    float c = max(dofOn > 0.5 ? coc(texture(tDep, uv0).r) : 0.0, inside * maxR * 2.5);
    if (c >= 0.5) {
      vec3 acc = col; float w = 1.0;
      for (int i = 0; i < 12; i++) {
        vec2 uv = uv0 + K[i] * c * px;
        float cs = dofOn > 0.5 ? coc(texture(tDep, uv).r) : c;
        float k = clamp(max(cs, inside * maxR * 2.5) / c, 0.0, 1.0);
        acc += texture(tCol, uv).rgb * k; w += k;
      }
      col = acc / w;
    }
  }
  if (fxOn > 0.5) { vec4 f = texture(tFx, uv0); col = col * (1.0 - f.a) + f.rgb; }
  col = mix(col, vec3(0.92, 0.93, 0.95), shk * shA * 0.28);   // kopule: zkreslení + mléčný kondenzační závoj
  col = mix(col, whiteCol, white);                              // záblesk: přesvícení
  col = mix(col, vec3(0.05, 0.045, 0.04) + col * 0.15, inside * 0.85);
  o = vec4(col, 1.0);
}`;
// zápis nejvzdálenější hloubky 2 × 2 pixelů do hloubkového bufferu polovičního cíle (barvu nepíše)
const FSD = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 o; uniform highp sampler2D tDep; uniform vec2 full;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy) * 2; ivec2 m = ivec2(full) - 1;
  float a = texelFetch(tDep, min(p, m), 0).r, b = texelFetch(tDep, min(p + ivec2(1, 0), m), 0).r;
  float c = texelFetch(tDep, min(p + ivec2(0, 1), m), 0).r, d = texelFetch(tDep, min(p + ivec2(1, 1), m), 0).r;
  gl_FragDepth = max(max(a, b), max(c, d));
  o = vec4(0.0);
}`;

export const SOFT = { tDep: { value: null }, near: { value: 0.03 }, far: { value: 1000 }, softOn: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } };

export class Post {
  constructor(terrain, fxScene) {
    this.terrain = terrain; this.fxScene = fxScene;
    this.rt = null; this.low = null; this.enabled = false; this.lowFx = true; this.white = 0; this.shock = null; this.inside = 0;
    this.whiteCol = new THREE.Color(1, 0.97, 0.9);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VSQ, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tCol: { value: null }, tDep: { value: null }, tFx: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 0.03 }, far: { value: 1000 },
        nearF: { value: 0.2 }, farF: { value: 100 }, farR: { value: 500 }, maxR: { value: 3.5 }, inside: { value: 0 }, fxOn: { value: 0 }, dofOn: { value: 0 },
        shC: { value: new THREE.Vector3() }, shR: { value: 0 }, shW: { value: 1 }, shA: { value: 0 }, white: { value: 0 }, whiteCol: { value: this.whiteCol },
        projInv: { value: new THREE.Matrix4() }, camW: { value: new THREE.Matrix4() } },
    });
    this.matD = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VSQ, fragmentShader: FSD, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, colorWrite: false,
      uniforms: { tDep: { value: null }, full: { value: new THREE.Vector2() } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g, this.mat); this.quad.frustumCulled = false;
    this.quadD = new THREE.Mesh(g, this.matD); this.quadD.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.sceneD = new THREE.Scene(); this.sceneD.add(this.quadD);
    this.cam = new THREE.Camera();
    this.path = 'direct';
  }
  ensure(r) {
    const v = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.rt && this.rt.width === v.x && this.rt.height === v.y) return;
    if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); this.low.dispose(); }
    this.rt = new THREE.WebGLRenderTarget(v.x, v.y, { depthBuffer: true });
    this.rt.depthTexture = new THREE.DepthTexture(v.x, v.y); this.rt.depthTexture.type = THREE.UnsignedIntType;
    const lw = Math.max(1, Math.ceil(v.x / 2)), lh = Math.max(1, Math.ceil(v.y / 2));
    this.low = new THREE.WebGLRenderTarget(lw, lh, { depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const u = this.mat.uniforms;
    u.tCol.value = this.rt.texture; u.tDep.value = this.rt.depthTexture; u.tFx.value = this.low.texture;
    u.px.value.set(1 / v.x, 1 / v.y);
    this.matD.uniforms.tDep.value = this.rt.depthTexture; this.matD.uniforms.full.value.set(v.x, v.y);
    SOFT.tDep.value = this.rt.depthTexture; SOFT.res.value.set(v.x, v.y);
  }
  // r: WebGLRenderer, scene: hlavní scéna (obloha, zvířata, úlomky…), list: chunky k nakreslení
  render(r, scene, camera, list) {
    const T = this.terrain, fx = this.fxScene;
    const special = this.white > 0.002 || (this.shock && this.shock.a > 0.001) || this.inside > 0.001 || this.enabled;
    const smoke = this.smokeN ? this.smokeN() > 0 : true;
    const useRT = special || (smoke && this.lowFx);
    const ac = r.autoClear; r.autoClear = false;
    const ar = r.info.autoReset; r.info.autoReset = false; r.info.reset();
    SOFT.near.value = camera.near; SOFT.far.value = camera.far;
    // pozor: terrain.draw volá renderer.resetState(), který zruší i aktuální cíl Three.js → po každém průchodu ho vrátit
    if (!useRT) {
      this.path = 'direct'; SOFT.softOn.value = 0;
      r.setRenderTarget(null); r.clear();
      T.draw(list, camera, 'opaque'); r.setRenderTarget(null); r.render(scene, camera);
      T.draw(list, camera, 'water'); r.setRenderTarget(null); if (smoke) r.render(fx, camera);
      r.autoClear = ac; r.info.autoReset = ar; return;
    }
    this.ensure(r);
    r.setRenderTarget(this.rt); r.clear();
    T.draw(list, camera, 'opaque'); r.setRenderTarget(this.rt); r.render(scene, camera);
    T.draw(list, camera, 'water'); r.setRenderTarget(this.rt);
    const u = this.mat.uniforms;
    u.fxOn.value = 0;
    if (smoke) {
      if (this.lowFx) {
        this.path = 'low';
        r.setRenderTarget(this.low);
        const cc = r.getClearAlpha(); r.setClearAlpha(0); r.clear(true, true, false); r.setClearAlpha(cc);
        r.render(this.sceneD, this.cam);                 // hloubka 2×2 → ½
        SOFT.softOn.value = 1;
        r.render(fx, camera);
        u.fxOn.value = 1;
      } else { this.path = 'rt'; SOFT.softOn.value = 0; r.render(fx, camera); }
    } else this.path = 'rt';
    u.near.value = camera.near; u.far.value = camera.far; u.inside.value = this.inside || 0;
    u.dofOn.value = this.enabled ? 1 : 0;
    u.maxR.value = 3.5 * this.rt.height / 900;
    u.white.value = Math.min(1, this.white || 0);
    const S = this.shock; u.shA.value = S ? S.a : 0; if (S) { u.shC.value.copy(S.c); u.shR.value = S.r; u.shW.value = S.w; }
    camera.updateMatrixWorld(); u.projInv.value.copy(camera.projectionMatrixInverse); u.camW.value.copy(camera.matrixWorld);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
    r.autoClear = ac; r.info.autoReset = ar;
  }
  dispose() { if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); this.low.dispose(); } this.mat.dispose(); this.matD.dispose(); }
}
