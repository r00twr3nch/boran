import * as THREE from 'three';
import { Rng } from '../core/math';
import { applyWorld } from '../render/materials';
import type { TreeSpot } from './city';
import { BAHCE, BAHCE_EN, BAHCE_KAY, GLSL_BAHCE, SIRA, bahce, fields } from './parcel';
import { REGION, type Terrain } from './terrain';

/** Hevsel'in dış sınırı (m) */
const HEVSEL = { x0: 420, z0: -400, x1: 800, z1: 900 };

/**
 * Ayakta kalmış mısır: her örnek sıra boyunca 1,6 m'lik bir öbek. Sıralar gölgelendiricideki sıralarla örtüşür.
 * `bicik`: biçilmiş uçların orta noktaları; kargalar dökülen taneye oraya iner.
 */
export function misirlar(t: Terrain, bos: (x: number, z: number) => boolean): { dikili: TreeSpot[]; bicik: [number, number][] } {
  const r = new Rng(7741);
  const out: TreeSpot[] = [];
  const bicik: [number, number][] = [];
  const k = BAHCE_KAY;
  const box = { x0: HEVSEL.x0 + k, z0: HEVSEL.z0 + k, x1: HEVSEL.x1 + k, z1: HEVSEL.z1 + k };
  for (const f of fields(BAHCE_EN, box).fields) {
    if (f.id < BAHCE.marul || f.id >= BAHCE.misir) continue;
    const u = f.ring.map(([x, z]) => (x - k) * f.dx + (z - k) * f.dz);
    const v = f.ring.map(([x, z]) => -(x - k) * f.dz + (z - k) * f.dx);
    // kimi parselin bir ucu biçilmiştir
    const son = r.chance(0.4) ? Math.min(...u) + (Math.max(...u) - Math.min(...u)) * r.range(0.45, 0.8) : 1e9;
    const kes = { n: 0, x: 0, z: 0 };
    for (let b = (Math.floor(Math.min(...v) / SIRA.misir) + 0.5) * SIRA.misir; b < Math.max(...v); b += SIRA.misir)
      for (let a = Math.min(...u); a < Math.max(...u); a += 1.6) {
        const x = a * f.dx - b * f.dz;
        const z = a * f.dz + b * f.dx;
        const s = r.range(0.84, 1.12);
        const seyrek = r.chance(0.07);
        if (seyrek && a <= son) continue;
        const p = bahce(x, z);
        if (Math.abs(p.id - f.id) > 1e-3 || p.edge < 2 || t.maskAt(x, z, 0) < 0.7 || t.maskAt(x, z, 2) > 0.1 || bos(x, z)) continue;
        if (a > son) {
          kes.n++;
          kes.x += x;
          kes.z += z;
          continue;
        }
        out.push({ x, y: t.height(x, z) - 0.04, z, s, kind: 'misir', yaw: Math.atan2(-f.dz, f.dx) + r.range(-0.04, 0.04) });
      }
    if (kes.n > 24) bicik.push([kes.x / kes.n, kes.z / kes.n]);
  }
  return { dikili: out, bicik };
}

/** Tek bitki: beş dış, dört iç yaprak ve göbek. Biçimi köşe programı türe göre açar. */
function fide() {
  const pos: number[] = []; // yanda −1..1, boyda 0..1, halka (0 dış, 1 iç, 2 göbek)
  const ang: number[] = [];
  const idx: number[] = [];
  const yaprak = (halka: number, a: number, n: number) => {
    const b = pos.length / 3;
    for (let i = 0; i <= n; i++)
      for (const u of [-1, 1]) {
        pos.push(u, i / n, halka);
        ang.push(a);
      }
    for (let i = 0; i < n; i++) idx.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  };
  for (let i = 0; i < 5; i++) yaprak(0, (i / 5) * Math.PI * 2, 2);
  for (let i = 0; i < 4; i++) yaprak(1, (i / 4) * Math.PI * 2 + 0.6, 2);
  const b = pos.length / 3;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 6; i++) {
      pos.push(0, j * 0.6, 2);
      ang.push((i / 6) * Math.PI * 2);
    }
  pos.push(0, 1, 2);
  ang.push(0);
  for (let i = 0; i < 6; i++) {
    const n = (i + 1) % 6;
    idx.push(b + i, b + 6 + i, b + n, b + n, b + 6 + i, b + 6 + n, b + 6 + i, b + 12, b + 6 + n);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(ang, 1));
  g.setIndex(idx);
  return g;
}

/**
 * Bahçedeki sebze: kuşla birlikte kayan bir halı. Bitkiler bir metrelik sıra ızgarasında durur; türü altındaki parsel
 * belirler: pazı, lahana, marul, mor reyhan. Alçaktan geçen kuşun yeli yaprakları yatırır.
 */
export class Sebze {
  readonly mesh: THREE.Mesh;
  constructor(t: Terrain, R: number, a2c: boolean) {
    const g = fide();
    const o: number[] = [];
    for (let i = 0; i < R * 2; i++) for (let j = 0; j < R * 2; j++) for (const k of [-0.25, 0.25]) o.push(i + 0.5, j + 0.5, k);
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(o), 3));
    g.instanceCount = o.length / 3;
    const an = 0.451; // tarla deseninin sürüm açısı
    const m = applyWorld(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, alphaTest: 0.5, alphaToCoverage: a2c }), {
      key: 'sebze',
      uniforms: { tH: { value: t.heightTex }, tM: { value: t.maskTex } },
      vertexPars: `attribute float aA; attribute vec3 aO; uniform sampler2D tH; uniform sampler2D tM; varying vec4 vB; varying vec3 vE;
        ${GLSL_BAHCE}
        vec2 huv(vec2 p){ return ((p-vec2(${REGION.x0}.0,${REGION.z0}.0))/${REGION.step}.0+0.5)/vec2(textureSize(tH,0)); }
        float hs(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }`,
      vertex: `{
        vec2 A=vec2(${Math.cos(an).toFixed(6)},${Math.sin(an).toFixed(6)}), N=vec2(-A.y,A.x), f=vec2(dot(uFocus.xz,A),dot(uFocus.xz,N)); vec2 c=floor(f+mod(aO.xy-f+${R}.0,${R * 2}.0)-${R}.0)+0.5;
        vec2 q=A*c.x+N*c.y; vec4 pg=bahce(q), mk=texture(tM,huv(q)); float id=pg.z, rn=hs(c+aO.z), r2=fract(rn*17.3), d=length(c-f);
        int tur=id<B_ISPANAK?0:id<B_LAHANA?1:id<B_MARUL?2:(id>=B_MISIR&&id<B_REYHAN)?3:-1;
        vec2 p=q+pg.xy*(aO.z+(rn-0.5)*0.10)+vec2(-pg.y,pg.x)*(r2-0.5)*0.12; float kx=floor(fract(id*57.0)*17.0), xb=(0.5-abs(fract((dot(p,pg.xy)+kx)/17.0)-0.5))*17.0;
        float s=(tur<0||pg.w<1.9||mk.r<0.7||mk.b>0.12||xb<0.42||rn<0.05)?0.0:(0.72+0.5*r2)*(0.86+0.24*fract(id*29.0))*(1.0-smoothstep(${(R * 0.72).toFixed(1)},${R}.0,d));
        if(s<0.02) transformed=vec3(0.0,-999.0,0.0);
        else {
          float y=texture(tH,huv(p)).r; vec3 yer=vec3(p.x,y,p.y); float u=position.x, v=position.y, ic=step(0.5,position.z), gb=step(1.5,position.z);
          // boy, yarı en, dış ve iç yaprağın dikliği, kıvrımı, göbeğin yarıçapı
          float L=0.34, W=0.165, e0=0.28, e1=0.86, kv=0.75, G=0.150; vec3 dis=vec3(0.078,0.158,0.108), icr=vec3(0.205,0.305,0.175);
          if(tur==0){ L=0.40; W=0.085; e0=0.95; e1=1.22; kv=-0.65; G=0.0; dis=vec3(0.040,0.130,0.030); icr=vec3(0.075,0.21,0.045); }
          else if(tur==2){ L=0.25; W=0.120; e0=0.55; e1=1.02; kv=0.35; G=0.075; dis=vec3(0.21,0.34,0.060); icr=vec3(0.42,0.53,0.14); }
          else if(tur==3){ L=0.31; W=0.075; e0=0.50; e1=1.00; kv=-0.15; G=0.130; dis=vec3(0.058,0.034,0.046); icr=vec3(0.088,0.062,0.066); }
          float a=aA+rn*6.283; vec3 df=yer-uFocus; float yel=smoothstep(2.8,0.5,length(df)); vec3 D=vec3(cos(a),0.0,sin(a)), T=vec3(-D.z,0.0,D.x), n, P;
          if(gb>0.5){ float h=v*1.5708; vec3 o=D*cos(h)+vec3(0.0,sin(h),0.0); P=o*G+vec3(0.0,G*0.55,0.0); n=normalize(o+vec3(0.0,0.4,0.0)); v=0.75+0.25*v; }
          else {
            float el=mix(e0,e1,ic)+kv*v-yel*(0.75-0.25*ic)+sin(uTime*(2.1+rn)+a*3.0+p.x*0.6)*0.05*uWind.z+sin(uTime*31.0+a*5.0)*0.14*yel, l=L*(1.0-0.22*ic)*v, w=W*(v<0.25?0.5:1.0);
            P=D*(cos(el)*l+0.02)+vec3(0.0,sin(el)*l+abs(u)*w*0.45,0.0)+T*u*w; n=normalize(vec3(0.0,cos(el),0.0)-D*sin(el)-T*u*0.42+vec3(0.0,0.35,0.0)); }
          transformed=yer+P*s-vec3(0.0,0.02,0.0); vB=vec4(mix(dis,icr,max(ic*0.72,gb))*(0.82+0.36*r2),v); vE=vec3(u,gb,float(tur)); vNormal=normalize(mat3(viewMatrix)*n);
        } }`,
      fragPars: 'varying vec4 vB; varying vec3 vE;',
      surface: `{ // yaprağın dış çizgisi: lahana yuvarlak, marul kıvırcık, ötekiler saplı
          float v=vB.w, u=abs(vE.x), r=sqrt(max(0.0,1.0-pow((v-0.53)/0.49,2.0))), pr=vE.z<0.5||vE.z>2.5?max(0.20*step(v,0.5),pow(max(sin(3.1416*clamp((v-0.12)/0.88,0.0,1.0)),0.0),0.8)):vE.z>1.5?r*(0.87+0.13*sin(v*34.0+vE.x*7.0)):r*(0.96+0.04*sin(v*21.0+vE.x*5.0));
          diffuseColor.a=vE.y>0.5?1.0:clamp(0.5+(pr-u)*3.5,0.0,1.0); }
        float dm=(1.0-vE.y)*smoothstep(0.16,0.04,abs(vE.x))*(1.0-0.65*vB.w); vec3 ak=vE.z<0.5?vec3(0.42,0.46,0.30):vE.z>2.5?vec3(0.22,0.10,0.17):vec3(0.40,0.50,0.32);
        diffuseColor.rgb=mix(vB.rgb*(0.74+0.42*vB.w),ak,dm*0.6)*(0.9+0.2*texture(uNoise,vWPos.xz*1.7).r); boranAO=0.32+0.68*smoothstep(0.0,0.7,vB.w);`,
      translucency: 0.45,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }
  update(f: THREE.Vector3, t: Terrain) {
    const H = HEVSEL;
    this.mesh.visible = f.x > H.x0 - 30 && f.x < H.x1 + 30 && f.z > H.z0 - 30 && f.z < H.z1 + 30 && f.y - t.height(f.x, f.z) < 26;
  }
}
