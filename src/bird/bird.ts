import * as THREE from 'three';
import { clamp, damp, lerp, sat, smooth } from '../core/math';
import { applyWorld, depthMaterial } from '../render/materials';
import { ellipsoid, limb, sdfMesh, smin } from '../render/sdf';
import { thin } from '../render/simplify';
import { LAYER } from '../render/shared';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Gece oyuncu kuşu karanlıkta kaybolmasın: ay ışığından ince bir kontur ve hafif dolgu. */
const MOONRIM = `if(uNight>0.3){ float rm=pow(1.0-abs(dot(normal,normalize(vViewPosition))),2.2); outgoingLight+=(vec3(0.62,0.74,1.0)*(rm*0.0075+0.0009)+diffuseColor.rgb*0.035)*smoothstep(0.3,1.0,uNight); }`;

/** Gövde: gaga −z yönünde, birimler metre (gerçek güvercin ölçüsü). */
function bodySdf(x: number, y: number, z: number) {
  let d = ellipsoid(x, y, z, 0, -0.003, -0.022, 0.0425, 0.0455, 0.086); // göğüs
  d = smin(d, ellipsoid(x, y, z, 0, 0.004, 0.052, 0.0305, 0.0285, 0.092), 0.05); // karın, kuyruk sokumu
  d = smin(d, limb(x, y, z, [0, 0.008, -0.080], [0, 0.036, -0.125], 0.0265, 0.0185), 0.045); // boyun
  d = smin(d, ellipsoid(x, y, z, 0, 0.046, -0.142, 0.0205, 0.0205, 0.025), 0.02); // baş
  d = smin(d, limb(x, y, z, [0, 0.0425, -0.16], [0, 0.038, -0.183], 0.0068, 0.003), 0.008); // gaga
  d = smin(d, ellipsoid(x, y, z, 0, 0.0478, -0.169, 0.0048, 0.0032, 0.006), 0.003); // gaga üstü beyaz et
  return d;
}

/** Saksağan: başı iri, gagası uzun ve kara, gövdesi daha ince. */
function magpieSdf(x: number, y: number, z: number) {
  let d = ellipsoid(x, y, z, 0, -0.002, -0.02, 0.0385, 0.0415, 0.08);
  d = smin(d, ellipsoid(x, y, z, 0, 0.004, 0.05, 0.0285, 0.0275, 0.088), 0.05);
  d = smin(d, limb(x, y, z, [0, 0.008, -0.074], [0, 0.036, -0.118], 0.027, 0.021), 0.045);
  d = smin(d, ellipsoid(x, y, z, 0, 0.0455, -0.137, 0.0215, 0.0205, 0.027), 0.02);
  d = smin(d, limb(x, y, z, [0, 0.0425, -0.158], [0, 0.0365, -0.194], 0.0082, 0.0028), 0.008);
  return d;
}

/** Kızıl şahin: geniş göğüs, çengel gaga, gözün üstünde sert kaş. */
function hawkSdf(x: number, y: number, z: number) {
  let d = ellipsoid(x, y, z, 0, -0.002, -0.024, 0.048, 0.046, 0.086);
  d = smin(d, ellipsoid(x, y, z, 0, 0.003, 0.05, 0.035, 0.031, 0.094), 0.05);
  d = smin(d, limb(x, y, z, [0, 0.01, -0.076], [0, 0.03, -0.116], 0.033, 0.0255), 0.045);
  d = smin(d, ellipsoid(x, y, z, 0, 0.0395, -0.136, 0.0255, 0.0215, 0.028), 0.02);
  d = smin(d, limb(x, y, z, [0, 0.039, -0.156], [0, 0.0362, -0.172], 0.0094, 0.0062), 0.008);
  d = smin(d, limb(x, y, z, [0, 0.0362, -0.172], [0, 0.0262, -0.1775], 0.0056, 0.0024), 0.004);
  for (const s of [-1, 1]) d = smin(d, limb(x, y, z, [s * 0.0165, 0.051, -0.159], [s * 0.0215, 0.0525, -0.14], 0.0036, 0.003), 0.006);
  return d;
}

export type Kind = 'boran' | 'saksagan' | 'sahin';
/** Türlerin ölçüleri: aynı iskelet, başka oranlar (metre). */
const BUILD: Record<Kind, { sdf: typeof bodySdf; cell: number; scale: number; bone: number; prim: number; peak: number; primW: number; sec: number; secW: number; cov: number; tail: number; step: number; tailW: number; fan: number; leg: [number, number, number]; legC: number[]; iris: number[]; lid: number; eye: number[] }> = {
  boran: { sdf: bodySdf, cell: 0.0027, scale: 1.5, bone: 1, prim: 0.2, peak: 0.14, primW: 0.031, sec: 0.126, secW: 0.034, cov: 1, tail: 0.136, step: 0.006, tailW: 0.028, fan: 0, leg: [1, 1, 1], legC: [0.52, 0.12, 0.09], iris: [0.62, 0.16, 0.02], lid: 0.1, eye: [0.0172, 0.0495, -0.1495] },
  saksagan: { sdf: magpieSdf, cell: 0.003, scale: 1.5, bone: 0.94, prim: 0.176, peak: 0.42, primW: 0.033, sec: 0.128, secW: 0.035, cov: 1, tail: 0.3, step: 0.13, tailW: 0.028, fan: 0.05, leg: [1, 1.75, 1.1], legC: [0.02, 0.019, 0.022], iris: [0.03, 0.018, 0.012], lid: 0.012, eye: [0.0183, 0.0492, -0.1465] },
  sahin: { sdf: hawkSdf, cell: 0.003, scale: 2.05, bone: 1.36, prim: 0.25, peak: 0.36, primW: 0.043, sec: 0.176, secW: 0.05, cov: 1.36, tail: 0.17, step: 0.012, tailW: 0.04, fan: 0.24, leg: [1.7, 1.35, 1.7], legC: [0.55, 0.36, 0.05], iris: [0.42, 0.21, 0.03], lid: 0.05, eye: [0.0212, 0.0442, -0.1475] },
};

/** Tek tüy: z boyunca 0..1, x −1..1 genişlik. */
function featherGeometry() {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const n = 9;
  const cols = 4;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // sap dar başlar, gövde dolgun, uç yuvarlak
    const w = Math.pow(sat(t * 6 + 0.22), 0.7) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.72) / 0.28), 2.2)));
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      pos.push(u * w * 0.5, -0.05 * u * u * w - 0.045 * t * t, t);
      nor.push(u * 0.25, 1, 0.09 * t);
      uv.push(u, t);
      if (i && c) {
        const k = i * (cols + 1) + c;
        const j = k - cols - 1;
        idx.push(j - 1, k - 1, j, j, k - 1, k);
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export interface BirdPose {
  phase: number; // kanat çevrimi (tur)
  flap: number; // çırpış genliği
  tuck: number; // 0 açık 1 kapalı (dalış)
  fold: number; // 0 uçuş 1 tünek (tam kapalı)
  bank: number; // dönüş: kanatlar asimetrik
  brake: number; // iniş: kuyruk yelpaze, kanat yukarı
  headYaw: number;
  headPitch: number;
  legs: number; // 0 toplu 1 açık
  tail: number; // kuyruğu kaldırma (radyan)
  speed: number;
  /** Yürüyüş: adım çevrimi (tur) ve genliği (0..1) */
  adim: number;
  adimK: number;
}

const N_PRIM = 10;
const N_SEC = 12;
const N_COV1 = 15;
const N_COV2 = 16;
const N_COV3 = 13;
const N_TAIL = 12;
const PER_WING = N_PRIM + N_SEC + N_COV1 + N_COV2 + N_COV3;
const COUNT = PER_WING * 2 + N_TAIL + 6;

/**
 * Boran: gövdesi mesafe alanından, tüyleri tek tek örneklenmiş, kemik zinciriyle açılıp kapanan
 * kanatları olan boz güvercin. Hiçbir hazır animasyon yok; her poz parametrelerden hesaplanır.
 * Aynı iskelet başka oranlar ve renklerle yakındaki saksağanla şahini de çizer.
 */
export class Bird {
  readonly root = new THREE.Group();
  readonly casters: THREE.Object3D[] = [];
  readonly tipL = V();
  readonly tipR = V();
  private feathers: THREE.InstancedMesh;
  private legs: THREE.Group[] = [];
  private ribbon: Ribbon | null = null;
  private ribbon2: Ribbon | null = null;
  private uHead = { value: new THREE.Vector4() };
  private uFold = { value: 0 };
  private pose: BirdPose = { phase: 0, flap: 0, tuck: 0, fold: 0, bank: 0, brake: 0, headYaw: 0, headPitch: 0, legs: 0, tail: 0, speed: 14, adim: 0, adimK: 0 };
  private tailYaw = 0;
  private m = new THREE.Matrix4();

  constructor(readonly kind: Kind = 'boran') {
    const pica = kind === 'saksagan';
    const buteo = kind === 'sahin';
    const K = BUILD[kind];
    this.root.scale.setScalar(K.scale);
    this.root.rotation.order = 'YXZ';
    // gölge ve yansıma seyrek kopyayla çizilir; orta kademe, yüksekten uçarken yere düşen küçük gölge içindir
    const layers = (o: THREE.Mesh) => {
      o.frustumCulled = false;
      let s = o;
      if (!(o instanceof THREE.InstancedMesh)) {
        s = new THREE.Mesh(thin(o.geometry, 0.0075), o.material);
        s.userData.depth = o.userData.depth;
        s.frustumCulled = false;
        s.layers.disableAll();
        o.add(s);
      }
      for (const l of [LAYER.SHADOW_NEAR, LAYER.SHADOW_MID, LAYER.REFLECT]) s.layers.enable(l);
      this.casters.push(s);
    };

    // --- gövde
    const body = sdfMesh(K.sdf, [-0.066, -0.07, -0.2], [0.066, 0.08, 0.155], K.cell, (p, n) => {
      if (pica) {
        // kara baş, göğüs ve sırt; keskin sınırla ak karın
        const w = smooth(-0.052, -0.044, p.z + Math.max(0, p.y) * 0.8) * (1 - smooth(0.004, 0.011, p.y - p.z * 0.06)) * (1 - smooth(0.098, 0.108, p.z));
        return [lerp(0.009, 0.68, w), lerp(0.01, 0.68, w), lerp(0.016, 0.66, w), 0];
      }
      if (buteo) {
        const under = smooth(0.25, -0.35, n.y);
        const face = smooth(-0.1, -0.125, p.z);
        const belly = smooth(0.0, 0.05, p.z) * under;
        const streak = 0.5 + 0.5 * Math.sin(Math.atan2(p.x, p.y) * 26 + Math.sin(p.z * 160) * 1.4);
        const c = [lerp(0.13, 0.5, under), lerp(0.074, 0.385, under), lerp(0.04, 0.255, under)];
        const to = (q: number[], k: number) => q.forEach((v, i) => (c[i] = lerp(c[i], v, k)));
        to([0.46, 0.33, 0.2], face * 0.85);
        to([0.21, 0.095, 0.042], belly * 0.8);
        to([0.17, 0.09, 0.045], streak * (1 - belly) * smooth(-0.13, -0.07, p.z) * under * 0.6);
        to([0.09, 0.052, 0.032], smooth(0.011, 0.005, Math.abs(p.y - 0.0435 + (p.z + 0.147) * 0.3)) * smooth(-0.142, -0.13, p.z) * (1 - smooth(-0.122, -0.108, p.z)) * smooth(0.012, 0.018, Math.abs(p.x)) * 0.8);
        to([0.6, 0.4, 0.05], smooth(-0.1585, -0.1605, p.z));
        to([0.026, 0.026, 0.03], smooth(-0.1645, -0.167, p.z));
        return [c[0], c[1], c[2], 0];
      }
      const neck = smooth(-0.045, -0.085, p.z) * (1 - smooth(-0.122, -0.136, p.z - (p.y - 0.036) * 0.4));
      const head = smooth(-0.112, -0.13, p.z);
      const beak = smooth(-0.158, -0.163, p.z);
      const rump = smooth(0.01, 0.05, p.z) * smooth(0.1, 0.6, n.y);
      let r = 0.135;
      let g = 0.16;
      let b = 0.205;
      const mix = (R: number, G: number, B: number, k: number) => {
        r = lerp(r, R, k);
        g = lerp(g, G, k);
        b = lerp(b, B, k);
      };
      mix(0.09, 0.1, 0.13, neck);
      mix(0.05, 0.062, 0.088, head);
      mix(0.3, 0.33, 0.375, rump * 0.75);
      mix(0.165, 0.185, 0.225, smooth(-0.1, -0.8, n.y) * (1 - head) * 0.6);
      const cere = smooth(0.0435, 0.046, p.y) * smooth(-0.1625, -0.165, p.z) * (1 - smooth(-0.1735, -0.176, p.z));
      mix(0.03, 0.028, 0.03, beak);
      mix(0.5, 0.48, 0.45, cere);
      return [r, g, b, neck];
    });
    const mBody = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.62 }), {
      key: 'birdbody',
      post: MOONRIM,
      uniforms: { uHead: this.uHead },
      vertexPars: 'attribute vec4 aCol; varying vec4 vCol; varying vec3 vO; uniform vec4 uHead;',
      vertex: `vCol=aCol; vO=position; { float w=smoothstep(-0.075,-0.128,position.z); vec3 pv=vec3(0.0,0.016,-0.092); vec3 q=transformed-pv; float a=uHead.x*w,b=uHead.y*w; float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b); q=vec3(ca*q.x+sa*q.z,q.y,-sa*q.x+ca*q.z); q=vec3(q.x,cb*q.y-sb*q.z,sb*q.y+cb*q.z); transformed=pv+q+vec3(0.0,uHead.z*w,uHead.w*w); }`,
      fragPars: 'varying vec4 vCol; varying vec3 vO;',
      surface: `
        diffuseColor.rgb=vCol.rgb*0.8;
        // üst üste binen küçük tüyler
        vec2 q=vec2(atan(vO.x,vO.y+0.0)*0.052,vO.z)*vec2(230.0,150.0); float row=floor(q.y); q.x+=mod(row,2.0)*0.5; vec2 f=fract(q)-vec2(0.5,0.0); float sc=smoothstep(0.62,0.30,length(vec2(f.x*0.9,f.y-0.25)));
        float fd=1.0-smoothstep(3.0,9.0,length(vViewPosition)); float hd=1.0-smoothstep(-0.150,-0.158,vO.z);
        float mot=texture(uNoise,vO.xz*2.2+vO.y).b; diffuseColor.rgb*=(1.0+(sc-0.6)*0.045*fd)*(0.86+0.28*mot); boranAO=mix(1.0,0.95+0.06*sc,fd);
        // boyundaki yeşil–mor harelenme
        vec3 Vv=normalize(vViewPosition); float nv=clamp(dot(normal,Vv),0.0,1.0); float hue=nv*0.9+vO.y*5.0+(mot-0.5)*0.35;
        vec3 iri=mix(vec3(0.17,0.035,0.17),vec3(0.015,0.17,0.10),smoothstep(0.28,0.86,hue)); iri=mix(iri,vec3(0.05,0.09,0.20),smoothstep(0.95,1.25,hue));
        float nk=smoothstep(0.05,0.9,vCol.a); diffuseColor.rgb=mix(diffuseColor.rgb,iri*(0.88+0.2*sc),nk*0.85); metalnessFactor=nk*0.5; roughnessFactor=mix(roughnessFactor,0.38,nk);
      `,
      translucency: 0,
    });
    const bm = new THREE.Mesh(body, mBody);
    bm.userData.depth = depthMaterial({ key: 'birdbody', uniforms: { uHead: this.uHead } });
    layers(bm);
    this.root.add(bm);

    // --- gözler (başla birlikte döner)
    const eye = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.12 }), {
      key: 'birdeye',
      uniforms: { uHead: this.uHead, uIris: { value: new THREE.Color(...(K.iris as [number, number, number])) }, uLid: { value: K.lid } },
      vertexPars: 'varying vec3 vO; uniform vec4 uHead; attribute float aS; varying float vS;',
      vertex: `vO=normal; vS=aS; { vec3 pv=vec3(0.0,0.016,-0.092); vec3 q=transformed-pv; float a=uHead.x,b=uHead.y; float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b); q=vec3(ca*q.x+sa*q.z,q.y,-sa*q.x+ca*q.z); q=vec3(q.x,cb*q.y-sb*q.z,sb*q.y+cb*q.z); transformed=pv+q+vec3(0.0,uHead.z,uHead.w); }`,
      fragPars: 'varying vec3 vO; varying float vS; uniform vec3 uIris; uniform float uLid;',
      surface: `float r=length(vec2(vO.y-0.05,vO.z+0.22)); diffuseColor.rgb=mix(vec3(0.004),uIris,smoothstep(0.42,0.50,r)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(uLid),smoothstep(0.80,0.88,r));`,
    });
    const eg = new THREE.BufferGeometry();
    {
      const a = new THREE.SphereGeometry(0.0056, 16, 12);
      const l = a.clone().translate(-K.eye[0], K.eye[1], K.eye[2]);
      const r = a.clone().translate(K.eye[0], K.eye[1], K.eye[2]);
      const cat = (n: string) => new THREE.BufferAttribute(new Float32Array([...(l.getAttribute(n).array as Float32Array), ...(r.getAttribute(n).array as Float32Array)]), l.getAttribute(n).itemSize);
      eg.setAttribute('position', cat('position'));
      eg.setAttribute('normal', cat('normal'));
      const c = a.getAttribute('position').count;
      eg.setAttribute('aS', new THREE.Float32BufferAttribute([...Array(c).fill(-1), ...Array(c).fill(1)], 1));
      const ix = Array.from(a.index!.array);
      eg.setIndex([...ix, ...ix.map((i) => i + c)]);
    }
    const em = new THREE.Mesh(eg, eye);
    em.frustumCulled = false;
    this.root.add(em);

    // --- tüyler
    const fg = featherGeometry();
    const info = new Float32Array(COUNT * 4);
    fg.setAttribute('aF', new THREE.InstancedBufferAttribute(info, 4));
    const mFe = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.66, side: THREE.DoubleSide }), {
      key: 'feather',
      post: MOONRIM,
      uniforms: { uPica: { value: pica ? 1 : buteo ? 2 : 0 }, uFold: this.uFold },
      vertexPars: 'attribute vec4 aF; varying vec4 vF; varying vec2 vQ;',
      vertex: 'vF=aF; vQ=uv;',
      fragPars: 'varying vec4 vF; varying vec2 vQ; uniform float uPica, uFold;',
      surface: `
        float ty=vF.x; float t=vQ.y, u=vQ.x*vF.w; vec3 c;
        float out1=smoothstep(-0.1,0.25,u);
        if(ty<0.5){ c=mix(vec3(0.115,0.13,0.16),vec3(0.028,0.031,0.040),smoothstep(0.15,0.75,t)); c=mix(c,vec3(0.17,0.19,0.23),(1.0-out1)*0.35*(1.0-t)); }
        else if(ty<1.5){ c=vec3(0.165,0.19,0.235); c=mix(c,vec3(0.016,0.017,0.022),smoothstep(0.60,0.65,t)*(1.0-smoothstep(0.86,0.90,t))); c=mix(c,vec3(0.12,0.13,0.155),smoothstep(0.88,0.93,t)); }
        else if(ty<2.5){ c=vec3(0.19,0.22,0.27); }
        else if(ty<3.5){ c=vec3(0.18,0.208,0.255)*(0.86+0.2*t); if(ty<2.95) c=mix(c,vec3(0.016,0.017,0.022),smoothstep(0.66,0.72,t)*(1.0-smoothstep(0.93,0.98,t))*(1.0-smoothstep(0.48,0.62,vF.z))); }
        else { c=mix(vec3(0.125,0.142,0.178),vec3(0.015,0.016,0.021),smoothstep(0.74,0.80,t)); c=mix(c,vec3(0.085,0.092,0.11),smoothstep(0.955,0.98,t)); }
        if(uPica>1.5){ // kızıl şahin: üstü kahve, altı ak; uçlar ve bilek kara, kuyruk tarçın
          bool top=gl_FrontFacing; float bar=smoothstep(0.35,0.65,0.5+0.5*sin(t*44.0+vF.y*2.0));
          if(ty<0.5){ c=top?mix(vec3(0.155,0.10,0.065),vec3(0.022,0.018,0.017),smoothstep(0.30,0.62,t)):mix(vec3(0.60,0.56,0.50),vec3(0.020,0.018,0.018),smoothstep(0.56,0.66,t)); if(top) c=mix(c,vec3(0.36,0.31,0.25),(1.0-out1)*0.5*(1.0-smoothstep(0.2,0.5,t))); }
          else if(ty<1.5){ c=top?mix(vec3(0.15,0.086,0.050),vec3(0.055,0.034,0.024),0.55*bar*smoothstep(0.2,0.4,t)):mix(vec3(0.58,0.53,0.46),vec3(0.42,0.36,0.29),0.5*bar); c=mix(c,vec3(0.030,0.024,0.021),smoothstep(0.84,0.93,t)); }
          else if(ty<2.5){ c=top?mix(vec3(0.115,0.064,0.036),vec3(0.36,0.23,0.13),smoothstep(0.72,0.95,max(t,abs(vQ.x)))*0.7):vec3(0.52,0.44,0.34); }
          else if(ty<3.5){ c=top?mix(vec3(0.17,0.088,0.046),vec3(0.44,0.29,0.165),smoothstep(0.55,0.95,max(t,abs(vQ.x)))*0.75):mix(vec3(0.42,0.27,0.155),vec3(0.030,0.021,0.017),smoothstep(0.56,0.64,vF.z)*(1.0-smoothstep(0.80,0.90,vF.z))); }
          else c=mix(vec3(0.46,0.30,0.17),vec3(0.40,0.165,0.062),smoothstep(0.25,0.8,t))*(top?1.0:1.35);
          c*=1.2; }
        else if(uPica>0.5){ // yeşil–mavi harelenen kara, omuzda ve el tüylerinde ak
          float nv=clamp(dot(normal,normalize(vViewPosition)),0.0,1.0); vec3 ink=vec3(0.008,0.009,0.014), blu=mix(vec3(0.010,0.035,0.13),vec3(0.008,0.085,0.10),smoothstep(0.35,0.95,nv));
          if(ty<0.5) c=mix(vec3(0.62),ink,max(uFold,max(smoothstep(0.80,0.88,t),smoothstep(0.30,0.55,u)))); else if(ty<1.5) c=blu*1.25; else if(ty<2.5) c=mix(ink,blu,0.75);
          else if(ty<3.5) c=vF.z<0.42?vec3(0.72,0.72,0.70):ink; else c=mix(vec3(0.008,0.075,0.060),vec3(0.045,0.016,0.075),smoothstep(0.62,0.92,t));
          float sh=ty<0.5||ty>2.5&&ty<3.5?0.0:1.0; metalnessFactor=0.35*sh; roughnessFactor=mix(0.62,0.42,sh); c*=1.25; }
        c*=0.72+0.18*vF.y;
        float dist=length(vViewPosition); float fd=1.0-smoothstep(1.6,7.0,dist);
        float barb=sin((t*1.0+abs(u)*0.20)*190.0+vF.y*40.0); c*=1.0+barb*0.075*fd; 
        float ra=smoothstep(0.075,0.02,abs(u))*(1.0-t*0.6); c=mix(c,vec3(0.06,0.055,0.05),ra*0.7*fd);
        float edge=smoothstep(0.72,0.98,abs(vQ.x)); c*=1.0-edge*0.18;
        if(!gl_FrontFacing&&uPica<0.5){ c=mix(c,ty<0.5||ty>3.5?vec3(0.13,0.14,0.165):vec3(0.36,0.38,0.41),0.72); }
        diffuseColor.rgb=c; boranAO=(0.62+0.38*smoothstep(0.0,0.45,t));
        vec3 bn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); normal=normalize(normal+vec3(barb*0.05*fd,0.0,0.0)+bn*0.0);
      `,
      translucency: 0.3,
    });
    this.feathers = new THREE.InstancedMesh(fg, mFe, COUNT);
    this.feathers.userData.depth = depthMaterial({ side: THREE.DoubleSide, key: 'feather' });
    this.feathers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    layers(this.feathers);
    this.root.add(this.feathers);
    let i = 0;
    for (const s of [1, -1]) {
      for (let k = 0; k < N_PRIM; k++) info.set([0, (k * 0.37) % 1, 0, s], i++ * 4);
      for (let k = 0; k < N_SEC; k++) info.set([1, (k * 0.61) % 1, 0, s], i++ * 4);
      for (let k = 0; k < N_COV1; k++) info.set([2, (k * 0.47) % 1, 0, s], i++ * 4);
      for (let k = 0; k < N_COV2; k++) info.set([2.9, (k * 0.29) % 1, k / (N_COV2 - 1), s], i++ * 4); // ikinci şerit bu sırada
      for (let k = 0; k < N_COV3; k++) info.set([3, (k * 0.71) % 1, k / (N_COV3 - 1), s], i++ * 4);
    }
    for (let k = 0; k < N_TAIL; k++) info.set([4, (k * 0.43) % 1, 0, k < 6 ? -1 : 1], i++ * 4);
    for (let k = 0; k < 6; k++) info.set([3, (k * 0.33) % 1, 1, 1], i++ * 4);

    // --- bacaklar
    const pink = applyWorld(new THREE.MeshStandardMaterial({ color: new THREE.Color(...(K.legC as [number, number, number])), roughness: 0.55 }), { key: 'leg' });
    const legSdf = (x: number, y: number, z: number) => {
      let d = limb(x, y, z, [0, 0.0, 0.004], [0, -0.034, 0.0], 0.0062, 0.0032);
      for (const [ax, az] of [[0, -0.026], [0.012, -0.021], [-0.012, -0.021], [0, 0.016]]) d = smin(d, limb(x, y, z, [0, -0.034, 0], [ax, -0.0375, az], 0.003, 0.0017), 0.004);
      return d;
    };
    const lg = sdfMesh(legSdf, [-0.018, -0.044, -0.032], [0.018, 0.01, 0.022], 0.0016);
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.scale.set(...K.leg);
      g.position.set(s * 0.021, -0.036, 0.012);
      const m = new THREE.Mesh(lg, pink);
      layers(m);
      g.add(m);
      this.legs.push(g);
      this.root.add(g);
    }
    if (kind !== 'boran') {
      this.update({}, 0);
      return;
    }
    // mavi nazar boncuğu, sağ ayak bileğinde
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 14, 10), applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.08 }), { key: 'bead', vertexPars: 'varying vec3 vO;', vertex: 'vO=normal;', fragPars: 'varying vec3 vO;', surface: 'float r=length(vO.yz); diffuseColor.rgb=r<0.30?vec3(0.01,0.012,0.03):r<0.52?vec3(0.75,0.82,0.86):vec3(0.012,0.09,0.42);' }));
    bead.position.set(0.004, -0.02, 0.003);
    this.legs[1].add(bead);
    this.ribbon = new Ribbon();
    this.ribbon2 = new Ribbon(2.7);
    this.ribbon2.mesh.visible = false;
    this.casters.push(this.ribbon.mesh, this.ribbon2.mesh);
    this.update({}, 0);
  }

  /** Kurdeleler dünya uzayında çözülür: sahneye kuştan ayrı eklenirler. */
  get ribbonMeshes() {
    return [this.ribbon!.mesh, this.ribbon2!.mesh];
  }
  /** Konmuşken kurdelenin serileceği zemin; uçarken null */
  zemin: Zemin | null = null;
  /** Zelal'in öteki kurdelesi: sol ayağa sonradan bağlanır */
  get cift() {
    return this.ribbon2!.mesh.visible;
  }
  set cift(on: boolean) {
    this.ribbon2!.mesh.visible = on;
  }
  /** Sol ayak: mektup buraya bağlanır */
  get ayak() {
    return this.legs[0];
  }

  set(p: THREE.Vector3, yaw: number, pitch: number, roll: number) {
    this.root.position.copy(p);
    this.root.rotation.set(pitch, -yaw, -roll);
  }

  private feather(i: number, base: THREE.Vector3, dir: THREE.Vector3, n: THREE.Vector3, w: number, len: number) {
    const z = dir;
    const x = V().crossVectors(n, z).normalize();
    const y = V().crossVectors(z, x);
    this.m.makeBasis(x.multiplyScalar(w), y.multiplyScalar(len), z.clone().multiplyScalar(len)).setPosition(base);
    this.feathers.setMatrixAt(i, this.m);
  }

  update(patch: Partial<BirdPose>, dt: number) {
    const o = Object.assign(this.pose, patch);
    const B = BUILD[this.kind];
    const TAU = Math.PI * 2;
    const c = o.phase * TAU;
    // aşağı vuruş hızlı, yukarı toparlanma kısa: asimetrik çevrim
    const s1 = Math.sin(c + 0.35 * Math.sin(c));
    const s2 = Math.sin(c - 0.75 + 0.35 * Math.sin(c - 0.75));
    const upstroke = sat(Math.cos(c)) * o.flap; // yukarı giderken kanat biraz kapanır
    const glide = (1 - o.flap) * (1 - o.fold);
    let fi = 0;
    for (const side of [1, -1]) {
      const bk = o.bank * side; // sağa yatışta sağ kanat hafif toplanır
      const F = o.fold;
      const K = o.tuck * (1 - F);
      const up = (upstroke * 0.5 + Math.max(0, bk) * 0.22) * (1 - K) * (1 - F);
      const amp = o.flap * (1 - F) * (1 - K);
      // üç poz arasında geçiş: açık → dalış (geri süpürülmüş) → tünek (Z biçiminde kapalı)
      const P3 = (open: number, tuck: number, fold: number) => lerp(lerp(open, tuck, K), fold, F);
      const el0 = P3(0.1 + glide * 0.06 + o.brake * 0.35 + s1 * 0.92 * amp - bk * 0.1, 0.02, -0.98);
      const el1 = P3(el0 * 0.6 + s1 * 0.26 * amp - 0.03 * glide, -0.1, -1.02);
      const el2 = P3(el1 * 0.42 + s2 * 0.62 * amp + 0.07 * glide * (0.4 + o.speed * 0.012), -0.16, -1.06);
      const tw = (Math.cos(c) * 0.42 * amp - bk * 0.12) * (1 - F);
      const a0 = P3(0.04 - up * 0.45, -0.62, -1.32);
      const a1 = P3(0.42 + up * 0.35, 0.86, 1.16);
      const a2 = P3(-0.2 - up * 0.8, -0.98, -1.44);
      const S = V(side * lerp(0.031, 0.036, F), lerp(0.022, 0.0215, F), -0.052);
      const seg = (a: number, el: number, len: number) => V(side * Math.cos(a) * Math.cos(el) * len, Math.sin(el) * Math.cos(a) * len, -Math.sin(a) * len);
      const nrm = (el: number, t: number) => V(-side * Math.sin(el), Math.cos(el), 0).applyAxisAngle(V(side, 0, 0), side * t).normalize();
      const Lh = 0.062 * B.bone;
      const Lu = 0.078 * B.bone;
      const Lm = 0.066 * B.bone;
      const E = S.clone().add(seg(a0, el0, Lh));
      const W = E.clone().add(seg(a1, el1, Lu));
      const T = W.clone().add(seg(a2, el2, Lm));
      const n0 = nrm(el0, tw * 0.3);
      const n1 = nrm(el1, tw * 0.6);
      const n2 = nrm(el2, tw);
      const plan = (a: number, el: number, n: THREE.Vector3) => {
        const d = V(side * Math.cos(a) * Math.cos(el), Math.sin(el) * Math.max(0, Math.cos(a)), -Math.sin(a));
        d.addScaledVector(n, -d.dot(n));
        return d.normalize();
      };
      // el uçma tüyleri (primaries): dış → iç
      for (let k = 0; k < N_PRIM; k++) {
        const t = k / (N_PRIM - 1);
        const b = T.clone().lerp(W, t * 0.98).addScaledVector(n2, -0.0012 * (k * 0.4));
        const spread = P3(-0.26 - t * 1.12 - up * 0.55 * (1 - t), -1.08 - t * 0.4, -1.545 + t * 0.03);
        const d = plan(spread, el2 + (1 - t) * (0.1 * glide - Math.cos(c) * 0.14 * amp), n2);
        const len = B.prim * (1 - Math.abs(t - B.peak) * 0.41);
        this.feather(fi++, b, d, n2.clone().addScaledVector(V(side, 0, 0), 0.1).normalize(), B.primW, len);
      }
      // kol uçma tüyleri (secondaries): dış → gövde
      for (let k = 0; k < N_SEC; k++) {
        const t = k / (N_SEC - 1);
        const onArm = t < 0.72;
        const b = onArm ? W.clone().lerp(E, t / 0.72) : E.clone().lerp(S, (t - 0.72) / 0.28);
        const n = n1.clone().lerp(n0, smooth(0.6, 1, t)).normalize();
        b.addScaledVector(n, 0.0004 * k - 0.001);
        const d = plan(P3(-1.4 - t * 0.16, -1.5, -1.53), lerp(el1, el0, t) * 0.3, n);
        this.feather(fi++, b, d, n, B.secW, (B.sec / 0.126) * (0.126 - 0.012 * t + 0.022 * smooth(0.7, 1, t)));
      }
      const rows: [number, number, number, number, number][] = [
        [N_COV1, 0.081, 0.03, 0.0042, 0.004],
        [N_COV2, 0.055, 0.028, 0.0072, -0.006],
        [N_COV3, 0.038, 0.028, 0.0095, -0.0125],
      ];
      for (const [cnt, len, w, lift, fwd] of rows)
        for (let k = 0; k < cnt; k++) {
          // tüm kemik zinciri boyunca omuzdan uca
          const t = k / (cnt - 1);
          let b: THREE.Vector3;
          let n: THREE.Vector3;
          let el: number;
          if (t < 0.28) {
            b = S.clone().lerp(E, t / 0.28);
            n = n0;
            el = el0;
          } else if (t < 0.66) {
            b = E.clone().lerp(W, (t - 0.28) / 0.38);
            n = n1;
            el = el1;
          } else {
            b = W.clone().lerp(T, (t - 0.66) / 0.34);
            n = n2;
            el = el2;
          }
          const a = P3(-1.52 + smooth(0.62, 1, t) * 0.95, -1.5 + smooth(0.62, 1, t) * 0.25, -1.54);
          const d = plan(a, el * 0.5, n);
          b.addScaledVector(n, lift - t * 0.0022).addScaledVector(d, fwd);
          this.feather(fi++, b, d.addScaledVector(n, -0.05).normalize(), n, B.cov * w * (1 - t * 0.12), B.cov * len * (1 - smooth(0.7, 1, t) * 0.25));
        }
      (side > 0 ? this.tipR : this.tipL).copy(T).addScaledVector(plan(P3(-0.26, -1.08, -1.545), el2, n2), 0.17);
    }
    // --- kuyruk
    this.tailYaw = damp(this.tailYaw, o.bank * 0.22, 6, dt || 1);
    const spread = lerp(0.12 + B.fan + 0.16 * Math.abs(o.bank) + 0.1 * o.flap, 0.62, o.brake) * (1 - o.tuck * 0.6) * (1 - o.fold * 0.75);
    const tp = o.tail - 0.05 - o.brake * 0.55 + Math.sin(c + 1) * 0.05 * o.flap;
    for (let k = 0; k < N_TAIL; k++) {
      const u = (k / (N_TAIL - 1)) * 2 - 1;
      const a = u * spread * 1.25 + this.tailYaw;
      const d = V(Math.sin(a), Math.sin(tp) - Math.abs(u) * 0.03, Math.cos(a) * Math.cos(tp)).normalize();
      const n = V(0, 1, 0).addScaledVector(V(1, 0, 0), u * 0.12 + o.bank * 0.35);
      n.addScaledVector(d, -n.dot(d)).normalize();
      this.feather(fi++, V(u * 0.014, 0.006 + (1 - Math.abs(u)) * 0.0035, 0.092), d, n, B.tailW, B.tail - Math.abs(u) * B.step);
    }
    for (let k = 0; k < 6; k++) {
      const u = (k / 5) * 2 - 1;
      const d = V(u * (0.12 + spread * 0.6) + this.tailYaw * 0.6, Math.sin(tp) * 0.7, 1).normalize();
      this.feather(fi++, V(u * 0.016, 0.0165 - Math.abs(u) * 0.004, 0.066), d, V(u * 0.3, 1, 0).normalize(), 0.03, 0.062);
    }
    this.feathers.instanceMatrix.needsUpdate = true;

    // --- baş ve bacak
    const u = this.uHead.value;
    // yürürken baş dünyada asılı kalır, sonra bir vuruşta öne geçer: güvercin yürüyüşü
    const w = (o.adim * 2) % 1;
    const bas = (w < 0.62 ? lerp(-1, 1, w / 0.62) : lerp(1, -1, smooth(0.62, 1, w))) * 0.015 * o.adimK;
    u.set(-o.headYaw * (1 - 0.8 * o.adimK), o.headPitch, -Math.abs(s1) * 0.0015 * o.flap + o.fold * 0.006, o.fold * 0.012 + bas);
    this.uFold.value = o.fold;
    // saksağan öne eğilirken ayakları yerde dik kalır
    this.legs.forEach((l, i) => (l.rotation.x = lerp(1.35, this.kind === 'saksagan' ? -this.root.rotation.x : 0, o.legs) + Math.sin((o.adim + i * 0.5) * TAU) * 0.62 * o.adimK));
    this.root.updateMatrixWorld(true);
    if (!this.ribbon) return;
    const e = this.root.matrixWorld.elements;
    // kuyruğun iki yanına doğru
    const arka = (s: number) => V(e[8] + e[0] * s, 0, e[10] + e[2] * s).normalize();
    this.ribbon.update(V(0.004, -0.02, 0.004).applyMatrix4(this.legs[1].matrixWorld), dt, arka(1.15), this.zemin);
    if (this.ribbon2!.mesh.visible) this.ribbon2!.update(V(-0.004, -0.02, 0.004).applyMatrix4(this.legs[0].matrixWorld), dt, arka(-1.05), this.zemin);
  }
}

type Zemin = (x: number, y: number, z: number) => number;
/** Ayak bileğindeki kırmızı kurdele: verlet zinciri. Zelal'in saçından. */
class Ribbon {
  readonly mesh: THREE.Mesh;
  private p: THREE.Vector3[] = [];
  private q: THREE.Vector3[] = [];
  private n = 11;
  private seg = 0.034;
  private yat = new Float32Array(11);
  private konali = 0;
  private adim = 1 / 60;
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  /** faz: iki kurdele birbirinin eşi gibi savrulmasın */
  constructor(private t = 0) {
    for (let i = 0; i < this.n; i++) {
      this.p.push(V(0, -i * this.seg, 0));
      this.q.push(V(0, -i * this.seg, 0));
    }
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3);
    this.nor = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    const idx: number[] = [];
    for (let i = 1; i < this.n; i++) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, applyWorld(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.006, 0.012), roughness: 0.55, side: THREE.DoubleSide }), { key: 'ribbon', translucency: 0.35, post: 'outgoingLight+=vec3(0.055,0.0022,0.0032)*smoothstep(0.3,1.0,uNight);' }));
    this.mesh.userData.depth = depthMaterial({ side: THREE.DoubleSide, key: 'ribbon' });
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER.SHADOW_NEAR);
    this.mesh.layers.enable(LAYER.REFLECT);
  }
  /** arka: kurdelenin serileceği yön; zemin: konduğunda altındaki yükseklik (havadayken null) */
  update(a: THREE.Vector3, dt: number, arka: THREE.Vector3, zemin: Zemin | null) {
    const { p, q, n, seg, yat } = this;
    // serili duruş: kuşun yanından arkaya, hafif kıvrımlı
    const seril = (i: number, o: THREE.Vector3) => o.set(a.x + arka.x * i * seg * 0.94 + arka.z * Math.sin(i * 0.85) * 0.02, a.y, a.z + arka.z * i * seg * 0.94 - arka.x * Math.sin(i * 0.85) * 0.02);
    const yerde = !!zemin && a.y - zemin(a.x, a.y, a.z) < 0.3;
    if (p[0].distanceToSquared(a) > 2.2)
      for (let i = 0; i < n; i++) {
        // kesmeyle gelen kuşun kurdelesi zemine serili başlar
        if (yerde) seril(i, p[i]);
        else p[i].set(a.x, a.y - i * seg, a.z);
        q[i].copy(p[i]);
      }
    this.konali = yerde ? this.konali + dt : 0;
    if (dt > 0) {
      const h = Math.min(dt, 1 / 30);
      this.t += h;
      // adım boyu değişince hız da çırpınış da aynı kalsın: 60 ile 144 karede kurdele bir dalgalanır
      const drag = Math.exp(-h * 6.5) * (h / this.adim);
      const kare = (h * 60) ** 2;
      this.adim = h;
      for (let i = 1; i < n; i++) {
        const v = p[i].clone().sub(q[i]).multiplyScalar(drag);
        const hiz = Math.min(1, (v.length() / h / 60) * 26) * kare;
        q[i].copy(p[i]);
        const f = i / n;
        const fl = Math.sin(this.t * 21 + i * 1.1) * 0.5 + Math.sin(this.t * 13.3 + i * 0.7) * 0.5;
        p[i].add(v);
        p[i].y += -5.5 * h * h + fl * f * 0.0032 * hiz;
        p[i].x += Math.cos(this.t * 16.7 + i * 0.9) * f * 0.0026 * hiz;
      }
      p[0].copy(a);
      for (let k = 0; k < 5; k++)
        for (let i = 1; i < n; i++) {
          const d = p[i].clone().sub(p[i - 1]);
          const l = d.length() || 1e-5;
          d.multiplyScalar((l - seg) / l);
          if (i === 1) p[i].sub(d);
          else {
            p[i - 1].addScaledVector(d, 0.5);
            p[i].addScaledVector(d, -0.5);
          }
        }
      const kf = 1 - Math.exp(-14 * h);
      // konduktan sonraki ilk saniyede kuyruğun altından yana süzülür
      const cek = yerde ? (1 - Math.exp(-5 * h)) * clamp(1.6 - this.konali, 0, 1) : 0;
      for (let i = 1; i < n; i++) {
        if (cek > 0) {
          const o = seril(i, V());
          p[i].x += (o.x - p[i].x) * cek;
          p[i].z += (o.z - p[i].z) * cek;
        }
        const y = zemin ? zemin(p[i].x, a.y, p[i].z) + 0.007 + 0.0006 * i : -1e9;
        const degdi = p[i].y < y;
        if (degdi) {
          p[i].y = y;
          // kumaş taşa sürtünür: düştüğü yerde durulur
          q[i].lerp(p[i], 0.55).y = y;
        }
        yat[i] += ((degdi ? 1 : 0) - yat[i]) * kf;
      }
    }
    p[0].copy(a);
    const side = V();
    const up = V(0.25, 1, 0.1);
    for (let i = 0; i < n; i++) {
      const d = p[Math.min(n - 1, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize();
      side.crossVectors(d, up).normalize();
      const tw = i * 0.32 + this.t * 2.2;
      const nn = V().crossVectors(side, d);
      side.multiplyScalar(Math.cos(tw)).addScaledVector(nn, Math.sin(tw));
      // yerde burulmaz, yassı yatar
      if (yat[i] > 0.01) {
        nn.set(-d.z, 0, d.x);
        if (nn.dot(side) < 0) nn.negate();
        side.lerp(nn, yat[i]).normalize();
      }
      const nm = V().crossVectors(side, d).normalize();
      const w = 0.0085 * (i === n - 1 ? 0.6 : 1) * clamp(i * 0.8 + 0.4, 0, 1);
      this.pos.setXYZ(i * 2, p[i].x + side.x * w, p[i].y + side.y * w, p[i].z + side.z * w);
      this.pos.setXYZ(i * 2 + 1, p[i].x - side.x * w, p[i].y - side.y * w, p[i].z - side.z * w);
      this.nor.setXYZ(i * 2, nm.x, nm.y, nm.z);
      this.nor.setXYZ(i * 2 + 1, nm.x, nm.y, nm.z);
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}
