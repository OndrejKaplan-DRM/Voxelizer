// Kamerový dojem: hloubka ostrosti (rozmazání blíž než ~20 cm a dál než ~100 m) jedním průchodem přes celý obraz.
// Scéna se vykreslí do cíle s hloubkovou texturou; průchod spočte kruh rozptylu z lineární hloubky a vzorkuje 12bodový disk.
// Vzorky se váží jejich vlastním rozptylem, aby ostrý popředí „nepřetékalo“ do rozmazaného pozadí.
import * as THREE from 'three';

const VS = /* glsl */`
in vec3 position; out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tCol, tDep; uniform vec2 px; uniform float near, far, nearF, farF, farR, maxR, inside;
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
float coc(float d){
  float z = lin(d);
  float a = clamp((nearF - z) / nearF, 0.0, 1.0);                // blíž než nearF
  float b = clamp((z - farF) / farR, 0.0, 1.0);                  // dál než farF, plně za farF + farR
  return max(a, b * b * (3.0 - 2.0 * b)) * maxR;
}
const vec2 K[12] = vec2[](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480),
  vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
void main(){
  float c = max(coc(texture(tDep, vUv).r), inside * maxR * 2.5);
  vec4 base = texture(tCol, vUv);
  if (c < 0.5) { o = base; return; }
  vec3 acc = base.rgb; float w = 1.0;
  for (int i = 0; i < 12; i++) {
    vec2 uv = vUv + K[i] * c * px;
    float cs = coc(texture(tDep, uv).r);
    float k = clamp(cs / c, 0.0, 1.0);
    acc += texture(tCol, uv).rgb * k; w += k;
  }
  vec3 col = acc / w;
  col = mix(col, vec3(0.05, 0.045, 0.04) + col * 0.15, inside * 0.85);   // ve hmotě: tma
  o = vec4(col, 1.0);
}`;

export class Post {
  constructor() {
    this.rt = null; this.enabled = true;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tCol: { value: null }, tDep: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 0.03 }, far: { value: 1000 },
        nearF: { value: 0.2 }, farF: { value: 100 }, farR: { value: 500 }, maxR: { value: 3.5 }, inside: { value: 0 } },
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g, this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
  }
  ensure(r) {
    const v = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.rt && this.rt.width === v.x && this.rt.height === v.y) return;
    if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); }
    this.rt = new THREE.WebGLRenderTarget(v.x, v.y, { depthBuffer: true });
    this.rt.depthTexture = new THREE.DepthTexture(v.x, v.y); this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.mat.uniforms.tCol.value = this.rt.texture; this.mat.uniforms.tDep.value = this.rt.depthTexture;
    this.mat.uniforms.px.value.set(1 / v.x, 1 / v.y);
  }
  render(r, scene, camera) {
    if (!this.enabled && !(this.inside > 0)) { r.render(scene, camera); return; }
    this.ensure(r);
    const u = this.mat.uniforms; u.near.value = camera.near; u.far.value = camera.far; u.inside.value = this.inside || 0;
    u.farR.value = this.enabled ? 500 : 1e9; u.nearF.value = this.enabled ? 0.2 : 0;
    u.maxR.value = 3.5 * this.rt.height / 900;     // stejný dojem při různém rozlišení
    const ar = r.info.autoReset; r.info.autoReset = false; r.info.reset();     // statistiky za scénu + průchod dohromady
    r.setRenderTarget(this.rt); r.render(scene, camera);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
    r.info.autoReset = ar;
  }
  dispose() { if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); } this.mat.dispose(); }
}
