// Jeden shader pro všechny voxelové meshe: AO, slunce + obloha, jemná variace barvy po voxelech, mlha, svítící materiály.
import * as THREE from 'three';

export const SHARED = {
  sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  sunCol: { value: new THREE.Color(1, 0.96, 0.88) },
  skyCol: { value: new THREE.Color(0.55, 0.68, 0.85) },
  gndCol: { value: new THREE.Color(0.35, 0.3, 0.25) },
  fogCol: { value: new THREE.Color(0.7, 0.8, 0.92) },
  fogNear: { value: 40 }, fogFar: { value: 90 },
  time: { value: 0 },
  night: { value: 0 },
  amb: { value: 1 },       // jas neosvětlených objektů (kouř, úlomky, chaty) podle denní doby
  under: { value: 0 },
  vs: { value: 0.5 },
  flashP: { value: new THREE.Vector3() }, flashI: { value: 0 }, flashR: { value: 10 },
};

const VERT = /* glsl */`
precision highp float;
in vec4 aPos; in vec4 aCol;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float time, vs;
out vec3 vCol; out vec3 vN; out vec3 vW; out float vAO; out float vDist; flat out float vMat; out vec3 vCell;
const vec3 NR[6] = vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
void main(){
  int pk = int(aPos.w + 0.5);
  int ni = pk & 7; int ao = (pk >> 3) & 3;
  vec3 n = NR[ni];
  vec3 p = aPos.xyz;
  vMat = aCol.w;
  vec4 w = modelMatrix * vec4(p, 1.0);
  if (vMat > 1.5 && vMat < 2.5) {           // voda: hladina níž a vlny
    if (ni == 2) { w.y -= 0.12 * vs * 2.0; w.y += (sin(w.x * 1.7 + time * 1.6) + sin(w.z * 2.3 - time * 1.3)) * 0.035; }
  }
  if (vMat > 3.5 && vMat < 4.5) {           // listí: mírné vlnění ve větru
    w.xz += vec2(sin(time * 1.3 + w.y * 0.7 + w.x * 0.3), cos(time * 1.1 + w.z * 0.5)) * 0.025;
  }
  vW = w.xyz; vN = n;
  float sc = length(modelMatrix[0].xyz);     // velikost voxelu této úrovně
  vCell = floor((modelMatrix * vec4(p - n * 0.5, 1.0)).xyz / sc + 0.001) * sc / vs;
  vCol = aCol.rgb / 255.0;
  vAO = float(ao);
  vec4 mv = viewMatrix * w;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
precision highp float;
in vec3 vCol; in vec3 vN; in vec3 vW; in float vAO; in float vDist; flat in float vMat; in vec3 vCell;
uniform vec3 sunDir, sunCol, skyCol, gndCol, fogCol; uniform float fogNear, fogFar, time, night, under, vs;
uniform float alpha; uniform vec3 cameraPosition; uniform vec3 flashP; uniform float flashI, flashR;
out vec4 outColor;
float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 srgb2lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  vec3 base = srgb2lin(vCol);
  // variace po voxelech + jemné „zrno“ uvnitř plochy
  float v = h3(vCell) - 0.5;
  vec3 fp = vW / vs * 4.0;
  float g = h3(floor(fp + vN * 0.01)) - 0.5;
  base *= 1.0 + v * 0.10 + g * 0.05;
  float ao = pow(vec4(0.38, 0.58, 0.8, 1.0)[int(vAO + 0.5)], 1.0);
  float ndl = max(dot(vN, sunDir), 0.0);
  float hemi = 0.5 + 0.5 * vN.y;
  vec3 amb = mix(gndCol, skyCol, hemi);
  // stylizované stínování stěn (čitelnost tvarů)
  float face = vN.y > 0.5 ? 1.0 : (vN.y < -0.5 ? 0.62 : (abs(vN.x) > 0.5 ? 0.84 : 0.76));
  vec3 lit = base * (amb * 0.75 * ao + sunCol * ndl * (0.35 + 0.65 * ao)) * face;
  if (flashI > 0.001) { vec3 fd = flashP - vW; float d2 = dot(fd, fd); lit += base * vec3(1.0, 0.62, 0.28) * flashI * (0.4 + 0.6 * max(dot(vN, normalize(fd)), 0.0)) / (1.0 + d2 / (flashR * flashR)); }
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
    float fres = pow(1.0 - max(dot(V, N), 0.0), 4.0);
    vec3 R = reflect(-V, N);
    float spec = pow(max(dot(R, sunDir), 0.0), 120.0);
    vec3 deep = vec3(0.012, 0.06, 0.16) * (0.35 + 0.65 * (amb.b + sunCol.b * ndl) * 0.6);
    vec3 refl = mix(vec3(0.06, 0.2, 0.42), srgb2lin(skyCol), 0.35) * (0.4 + 0.6 * (1.0 - night));
    lit = mix(deep, refl, 0.15 + 0.7 * fres) + sunCol * spec * 1.2;
    a = 0.82 + 0.16 * fres;
  } else if (vMat > 2.5 && vMat < 3.5) { a = 0.45; lit += skyCol * 0.15; }
  // mlha (pod vodou hustší a modrá)
  float f = smoothstep(fogNear, fogFar, vDist);
  vec3 fc = fogCol;
  if (under > 0.5) { f = smoothstep(2.0, 22.0, vDist); fc = vec3(0.04, 0.16, 0.26); }
  vec3 col = mix(lit, srgb2lin(fc), f);
  col = pow(col, vec3(1.0 / 2.2));
  outColor = vec4(col, a);
}`;

export function makeVoxMaterial(transparent = false) {
  const m = new THREE.RawShaderMaterial({
    uniforms: { ...SHARED, alpha: { value: 1 } },
    vertexShader: VERT, fragmentShader: FRAG, glslVersion: THREE.GLSL3,
    transparent, depthWrite: !transparent, side: transparent ? THREE.DoubleSide : THREE.FrontSide,
  });
  return m;
}

export function buildGeometry(s) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('aPos', new THREE.BufferAttribute(s.pos, 4, false));
  g.setAttribute('aCol', new THREE.BufferAttribute(s.col, 4, false));
  g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(16, 16, 16), 28);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(32, 32, 32));
  return g;
}
