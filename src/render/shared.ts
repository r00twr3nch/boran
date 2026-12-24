import * as THREE from 'three';

/** Kamera katmanları: görünür, yakın gölge, uzak gölge, yansıma. YER: üstüne konulabilen katı yapılar */
export const LAYER = { MAIN: 0, SHADOW_NEAR: 1, SHADOW_FAR: 2, REFLECT: 3, FX: 4, SHADOW_MID: 5, YER: 6 } as const;
/** Saydam efektler bulut ve ışık huzmelerinden sonra çizilir; yoksa gökyüzünün önündeyken silinirler. */
export const asFx = <T extends THREE.Object3D>(o: T, reflect = false): T => {
  o.layers.set(LAYER.FX);
  if (reflect) o.layers.enable(LAYER.REFLECT);
  return o;
};

/** Ateşin çevresinde gölgesi izlenen en çok gövde */
export const GOVDE = 12;
const v4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);

/** Bütün malzemelerin paylaştığı küresel uniform'lar. */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSkyLUT: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
  uDetail: { value: null as THREE.Texture | null },
  uWave: { value: null as THREE.Texture | null }, // su kırışığı
  uShadow0: { value: null as THREE.Texture | null },
  uShadow1: { value: null as THREE.Texture | null },
  uShadow2: { value: null as THREE.Texture | null },
  uShadowM: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
  uShadowI: { value: [v4(), v4(), v4()] }, // x: çözünürlük, y: texel (m), z: derinlik ölçeği
  uFog: { value: v4(0.0006, 0.02, 0, 0.00002) }, // yoğunluk, irtifa düşüşü, taban, sabit pus
  uFogTint: { value: new THREE.Color(1, 1, 1) },
  uWind: { value: v4(1, 0.3, 0.6, 0) }, // yön x, yön z, şiddet, fırtına
  uCloudSh: { value: v4(0.0011, 0.35, 0, 0) }, // ölçek, koyuluk, kayma
  uWet: { value: 0 },
  uFlash: { value: 0 },
  uFlashDir: { value: new THREE.Vector3(0, 1, 0) },
  uNight: { value: 0 }, // pencere ışıkları
  uFill: { value: new THREE.Vector3() }, // yakın planda yüzlere vuran yumuşak dolgu ışığı
  uFocus: { value: new THREE.Vector3() }, // kuşun yeri (ot, su izi)
  uYak: { value: 1 }, // 1 uçarken: kameraya değen yapraklar silinir; çekimlerde 0
  uEye: { value: new THREE.Vector3() }, // ana kamera (yansıma/gölge geçişlerinde de)
  uLodR: { value: 170 }, // bitki LOD yarıçapı; yansıma geçişinde 0
  uAtes: { value: v4() }, // çevresindekilerin gölgesini düşüren ateş: yeri, gövde sayısı
  uAtesY: { value: 0 }, // mangalın ağzı
  uGolge: { value: Array.from({ length: GOVDE * 2 }, () => v4()) }, // gövdelerin iki ucu ve yarıçapı
};

export const GLSL_COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform sampler2D uSkyLUT;
uniform sampler2D uNoise;
uniform sampler2DShadow uShadow0;
uniform sampler2DShadow uShadow1;
uniform sampler2DShadow uShadow2;
uniform mat4 uShadowM[3];
uniform vec4 uShadowI[3];
uniform vec4 uFog;
uniform vec3 uFogTint;
uniform vec4 uWind;
uniform vec4 uCloudSh;
uniform float uWet;
uniform float uFlash;
uniform vec3 uFlashDir;
uniform float uNight;
uniform vec3 uFill;
uniform vec3 uFocus;

vec3 toWorld(vec3 v) { return normalize((vec4(v, 0.0) * viewMatrix).xyz); }
vec2 dirToLut(vec3 d) {
  return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
}
vec3 skyRadiance(vec3 d, float lod) { return textureLod(uSkyLUT, dirToLut(d), lod).rgb; }

float pcfTent(sampler2DShadow s, vec2 uv, float z, float size) {
  uv *= size;
  vec2 b = floor(uv + 0.5);
  float st = uv.x + 0.5 - b.x, tt = uv.y + 0.5 - b.y;
  b = (b - 0.5) / size;
  vec3 uw = vec3(4.0 - 3.0 * st, 7.0, 1.0 + 3.0 * st);
  vec3 vw = vec3(4.0 - 3.0 * tt, 7.0, 1.0 + 3.0 * tt);
  vec3 u = vec3((3.0 - 2.0 * st) / uw.x - 2.0, (3.0 + st) / 7.0, st / uw.z + 2.0) / size;
  vec3 v = vec3((3.0 - 2.0 * tt) / vw.x - 2.0, (3.0 + tt) / 7.0, tt / vw.z + 2.0) / size;
  float r = 0.0;
  r += uw.x * vw.x * texture(s, vec3(b + vec2(u.x, v.x), z));
  r += uw.y * vw.x * texture(s, vec3(b + vec2(u.y, v.x), z));
  r += uw.z * vw.x * texture(s, vec3(b + vec2(u.z, v.x), z));
  r += uw.x * vw.y * texture(s, vec3(b + vec2(u.x, v.y), z));
  r += uw.y * vw.y * texture(s, vec3(b + vec2(u.y, v.y), z));
  r += uw.z * vw.y * texture(s, vec3(b + vec2(u.z, v.y), z));
  r += uw.x * vw.z * texture(s, vec3(b + vec2(u.x, v.z), z));
  r += uw.y * vw.z * texture(s, vec3(b + vec2(u.y, v.z), z));
  r += uw.z * vw.z * texture(s, vec3(b + vec2(u.z, v.z), z));
  return r / 144.0;
}
vec3 shadowUv(int i, vec3 p) { return (uShadowM[i] * vec4(p, 1.0)).xyz; }
float inside(vec3 c, float m) {
  vec2 d = min(c.xy, 1.0 - c.xy);
  return smoothstep(0.0, m, min(d.x, d.y)) * step(c.z, 1.0) * step(0.0, c.z);
}
float cloudShadow(vec3 p) {
  vec2 q = (p.xz + uSunDir.xz / max(uSunDir.y, 0.12) * (380.0 - p.y)) * uCloudSh.x + uCloudSh.zw;
  float n = texture(uNoise, q * 0.31).r * 0.62 + texture(uNoise, q * 0.93 + 0.37).g * 0.38;
  return 1.0 - uCloudSh.y * smoothstep(0.46, 0.68, n);
}
float sunShadow(vec3 p, vec3 n) {
  float ndl = clamp(dot(n, uSunDir), 0.0, 1.0);
  float off = sqrt(1.0 - ndl * ndl);
  float res = 1.0;
  float cover = 0.0;
  vec3 c0 = shadowUv(0, p + n * uShadowI[0].y * (0.8 + off * 1.8));
  float w0 = inside(c0, 0.08);
  if (w0 > 0.0) { res = pcfTent(uShadow0, c0.xy, c0.z - 0.00006, uShadowI[0].x); cover = w0; }
  if (cover < 1.0) {
    vec3 c1 = shadowUv(1, p + n * uShadowI[1].y * (0.8 + off * 1.8));
    float w1 = inside(c1, 0.08);
    float s1 = 1.0;
    if (w1 > 0.0) s1 = pcfTent(uShadow1, c1.xy, c1.z - 0.00008, uShadowI[1].x);
    if (w1 < 1.0) {
      vec3 c2 = shadowUv(2, p + n * uShadowI[2].y * (0.9 + off * 1.8));
      float w2 = inside(c2, 0.05);
      float s2 = w2 > 0.0 ? mix(1.0, pcfTent(uShadow2, c2.xy, c2.z - 0.00012, uShadowI[2].x), w2) : 1.0;
      s1 = mix(s2, s1, w1);
    }
    res = mix(s1, res, cover);
  }
  return res;
}
vec3 fogColor3(vec3 v) {
  vec3 d = normalize(vec3(v.x, max(v.y, 0.0) * 0.6 + 0.035, v.z));
  vec3 c = skyRadiance(d, 2.5);
  return c * uFogTint;
}
float fogTrans(vec3 cam, vec3 p) {
  vec3 d = p - cam;
  float dist = length(d);
  float b = uFog.y;
  float k = b * d.y;
  float integ = abs(k) > 1e-3 ? (1.0 - exp(-clamp(k, -40.0, 40.0))) / k : 1.0;
  float od = uFog.x * exp(-clamp(b * (cam.y - uFog.z), -6.0, 20.0)) * dist * integ + uFog.w * dist;
  return exp(-min(od, 30.0));
}
vec3 aerial(vec3 col, vec3 cam, vec3 p) {
  float t = fogTrans(cam, p);
  vec3 v = normalize(p - cam);
  vec3 f = fogColor3(v) + uFlash * vec3(0.5, 0.58, 0.8) * 0.25;
  return col * t + f * (1.0 - t);
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** Rüzgâr yer değiştirmesi (bitki, kumaş). amp ~ metre cinsinden uç oynama. */
export const GLSL_WIND = /* glsl */ `
vec3 windOffset(vec3 wp, float amp) {
  float t = uTime;
  float s = uWind.z;
  vec2 dir = normalize(uWind.xy);
  float gust = 0.5 + 0.5 * sin(dot(wp.xz, dir) * 0.045 - t * (0.9 + s * 0.6) + sin(wp.x * 0.013 + wp.z * 0.017) * 3.0);
  float fl = sin(t * (2.3 + s) + wp.x * 0.37 + wp.z * 0.29) * 0.5 + sin(t * (5.1 + s * 2.0) + wp.x * 1.7 - wp.z * 1.3 + wp.y) * 0.22;
  vec2 o = dir * (gust * 0.9 + fl * 0.55) * s * amp;
  return vec3(o.x, -length(o) * 0.22, o.y);
}
`;
