import * as THREE from 'three';
import { GLSL_COMMON, GLSL_WIND, GOVDE, U } from './shared';

// Güneş ışığını kendi kademeli gölgemizle çarpmak için three.js ışık döngüsüne tek satırlık kanca.
const CHUNK = THREE.ShaderChunk as unknown as Record<string, string>;
CHUNK.lights_fragment_begin = CHUNK.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `getDirectionalLightInfo( directionalLight, directLight );
  #ifdef BORAN
    directLight.color *= boranSun;
  #endif`,
).replace(
  'getPointLightInfo( pointLight, geometryPosition, directLight );',
  `getPointLightInfo( pointLight, geometryPosition, directLight );
  #ifdef BORAN
    if (uAtes.w > 0.5) directLight.color *= atesGolge(pointLight.position, vWPos);
  #endif`,
);

/**
 * Burçtaki ateşin gölgeleri. Nokta ışığa gölge haritası her karede altı çizim ister; onun yerine çevredeki birkaç gövde
 * kapsül olarak ışına sorulur. Gölge gövdeye yakınken keskin, uzaklaştıkça yumuşaktır. Ateş yakılmamışsa hiç çalışmaz.
 */
const GLSL_ATES = `
uniform vec4 uAtes;
uniform float uAtesY;
uniform vec4 uGolge[${GOVDE * 2}];
float atesGolge(vec3 lv, vec3 p) {
  vec3 e = (viewMatrix * vec4(uAtes.xyz, 1.0)).xyz - lv;
  if (dot(e, e) > 0.01) return 1.0;
  vec3 d = uAtes.xyz - p;
  float D = length(d);
  if (D > 26.0) return 1.0;
  vec3 rd = d / D;
  float s = 1.0;
  // mangalın çanağı kendi dibini karartır
  if (p.y < uAtesY) s = smoothstep(0.5, 1.25, length(d.xz) * (uAtes.y - uAtesY) / d.y);
  int n = int(uAtes.w + 0.5);
  for (int i = 0; i < ${GOVDE}; i++) {
    if (i >= n) break;
    vec4 a = uGolge[i * 2], b = uGolge[i * 2 + 1];
    vec3 ba = b.xyz - a.xyz, oa = p - a.xyz;
    float dba = dot(rd, ba);
    float y = clamp((dot(oa, ba) - dot(oa, rd) * dba) / max(dot(ba, ba) - dba * dba, 1e-4), 0.0, 1.0);
    float t = clamp(dot(ba * y - oa, rd), 0.0, D);
    float w = 0.012 + 0.42 * t / D;
    float k = smoothstep(-w, w, length(oa + rd * t - ba * y) - mix(a.w, b.w, y));
    s *= mix(1.0, k, smoothstep(0.03, 0.15, t));
  }
  return 0.05 + 0.95 * s;
}`;

export interface WorldOpts {
  /** vertex main içine, `transformed` hesaplandıktan sonra eklenen kod. `iwp` = örnek/dünya konumu */
  vertex?: string;
  vertexPars?: string;
  fragPars?: string;
  /** albedo / roughness / normal ayarı: diffuseColor, roughnessFactor, normal, boranAO, totalEmissiveRadiance */
  surface?: string;
  /** Işıklandırma sonrası (outgoingLight) */
  post?: string;
  translucency?: number;
  uniforms?: Record<string, THREE.IUniform>;
  wrap?: number;
  key?: string;
  noShadow?: boolean;
  noWet?: boolean;
}

/**
 * MeshStandardMaterial'i oyunun dünyasına bağlar: güneş gölgesi, bulut gölgesi, ıslaklık,
 * atmosferik perspektif, yaprak geçirgenliği.
 */
/** Yükseklikten normal: yakın planda örgüde olmayan kabartı */
export const GLSL_KABART = `vec3 kabart(vec3 p, vec3 n, float h){ vec3 a=dFdx(p), b=dFdy(p), r1=cross(b,n), r2=cross(n,a); float d=dot(a,r1); return normalize(abs(d)*n-sign(d)*(dFdx(h)*r1+dFdy(h)*r2)); }`;

export function applyWorld<T extends THREE.Material>(mat: T, o: WorldOpts = {}): T {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, o.uniforms ?? {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\nuniform vec4 uWind;\nuniform vec3 uFocus;\n${GLSL_WIND}\n${o.vertexPars ?? ''}`)
      .replace(
        '#include <project_vertex>',
        `mat4 iM = modelMatrix;
         #ifdef USE_INSTANCING
           iM = modelMatrix * instanceMatrix;
         #endif
         ${o.vertex ?? ''}
         #include <project_vertex>
         vWPos = (iM * vec4(transformed, 1.0)).xyz;`,
      );
    let fs = sh.fragmentShader;
    fs = fs.replace('#include <common>', `#define BORAN\n#include <common>\nvarying vec3 vWPos;\n${GLSL_COMMON}\n${GLSL_ATES}\n${o.fragPars ?? ''}`);
    fs = fs.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       float boranAO = 1.0;
       vec3 boranN = toWorld(normal);
       ${o.surface ?? ''}
       ${
         o.noWet
           ? ''
           : `{ // Islaklık: yatay yüzeyler suyu tutar, koyulaşır ve parlar
         float up = smoothstep(0.55, 0.98, boranN.y);
         float pud = up * smoothstep(0.42, 0.62, texture(uNoise, vWPos.xz * 0.045).r + 0.12);
         pud *= 1.0 - smoothstep(40.0, 190.0, length(vWPos - cameraPosition));
         float w = uWet * (0.55 + 0.45 * up);
         diffuseColor.rgb *= mix(1.0, 0.55, w);
         roughnessFactor = mix(roughnessFactor, mix(0.46, 0.06, pud), w);
         if (pud * uWet > 0.01) {
           normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pud * uWet * 0.9));
         }
       }`
       }
       boranN = toWorld(normal);
       float boranSh = ${o.noShadow ? '1.0' : 'sunShadow(vWPos, toWorld(normalize(nonPerturbedNormal)))'} * cloudShadow(vWPos);
       vec3 boranSun = vec3(boranSh);`,
    );
    const tr = o.translucency ?? 0;
    fs = fs.replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
       { // gölgeye düşen gök mavisi: bulut aklığı biraz soldurur, güneş vuran taş ve toprak ılık ışık sektirir
         float g = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
         reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(g) * vec3(1.04, 1.0, 0.94), 0.2);
         reflectedLight.indirectDiffuse += diffuseColor.rgb * uSunColor * max(uSunDir.y, 0.0) * vec3(0.0200, 0.0160, 0.0116) * (0.75 - 0.3 * boranN.y);
       }
       reflectedLight.indirectDiffuse *= boranAO;
       reflectedLight.indirectSpecular *= boranAO * mix(1.0, 0.6 + 0.4 * boranSh, 0.5);
       reflectedLight.directDiffuse *= mix(1.0, boranAO, 0.35);
       ${
         tr > 0
           ? `{ // Yaprak/tüy arkasından sızan güneş
         vec3 V = normalize(cameraPosition - vWPos);
         float vl = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 3.0);
         float wrapL = clamp(dot(-boranN, uSunDir) * 0.6 + 0.4, 0.0, 1.0);
         reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * boranSh * boranAO * (wrapL * 0.35 + vl * 1.3) * float(${tr.toFixed(3)});
       }`
           : ''
       }
       if (uFlash > 0.001) reflectedLight.directDiffuse += diffuseColor.rgb * uFlash * vec3(0.62, 0.72, 1.0) * clamp(dot(boranN, uFlashDir) * 0.75 + 0.35, 0.0, 1.0) * boranAO;`,
    );
    fs = fs.replace('#include <opaque_fragment>', `${o.post ?? ''}\n#include <opaque_fragment>`);
    fs = fs.replace('#include <fog_fragment>', `gl_FragColor.rgb = aerial(gl_FragColor.rgb, cameraPosition, vWPos);`);
    sh.fragmentShader = fs;
  };
  const key = `boran:${o.key ?? ''}:${o.vertex ?? ''}:${o.surface ?? ''}:${o.post ?? ''}:${o.translucency ?? 0}:${o.noShadow}:${o.noWet}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Gölge haritası için derinlik malzemesi; rüzgâr gibi köşe oynatmaları görünür malzemeyle aynı olmalı. */
export function depthMaterial(o: { vertex?: string; vertexPars?: string; map?: THREE.Texture | null; alphaTest?: number; side?: THREE.Side; surface?: string; fragPars?: string; uniforms?: Record<string, THREE.IUniform>; key?: string } = {}) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: o.side ?? THREE.FrontSide, map: o.map ?? null, alphaTest: o.alphaTest ?? 0 });
  m.colorWrite = false;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, o.uniforms ?? {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\nuniform vec4 uWind;\nuniform vec3 uFocus;\n${GLSL_WIND}\n${o.vertexPars ?? ''}`)
      .replace(
        '#include <project_vertex>',
        `mat4 iM = modelMatrix;
         #ifdef USE_INSTANCING
           iM = modelMatrix * instanceMatrix;
         #endif
         ${o.vertex ?? ''}
         #include <project_vertex>
         vWPos = (iM * vec4(transformed, 1.0)).xyz;`,
      );
    if (o.surface || o.fragPars)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${o.fragPars ?? ''}`).replace('#include <alphatest_fragment>', `${o.surface ?? ''}\n#include <alphatest_fragment>`);
  };
  const key = `boran-depth:${o.key ?? ''}:${o.vertex ?? ''}:${o.surface ?? ''}`;
  m.customProgramCacheKey = () => key;
  return m;
}
export const DEPTH_DEFAULT = depthMaterial();
export const DEPTH_DOUBLE = depthMaterial({ side: THREE.DoubleSide });
