import * as THREE from 'three';
import { Rng, damp, lerp, clamp, smooth } from '../core/math';
import { applyWorld, depthMaterial } from '../render/materials';
import { ellipsoid, limb, sdfMesh, smax, smin, type Sdf } from '../render/sdf';
import { LAYER, U } from '../render/shared';
import { type Tube, attach } from '../render/tube';
import type { World } from '../world/world';
import { cityDist } from '../world/layout';
import { ARD } from '../life/cift';
import { KAFILE, ciftYeri, kafileYeri } from '../life/yol';
import type { Ucurtma } from '../life/ucurtma';

/** Uzaktan görülen yürüyen figürler: tek örgü, köşe gölgelendiricide adım. */
function figure(woman: boolean) {
  const f: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    let d = smin(ellipsoid(x, y, z, 0, 1.18, 0, 0.19, 0.3, 0.14), limb(ax, y, z, [0, 1.38, 0], [0.17, 1.36, 0], 0.07, 0.065), 0.08);
    d = Math.min(d, limb(ax, y, z, [0.2, 1.36, 0], [0.25, 0.86, 0.03], 0.058, 0.04));
    d = smin(d, limb(x, y, z, [0, 1.4, 0], [0, 1.52, 0.01], 0.05, 0.05), 0.03);
    d = Math.min(d, ellipsoid(x, y, z, 0, 1.62, 0.01, 0.085, 0.115, 0.1));
    if (woman) {
      const t = clamp((1.05 - y) / 0.95, 0, 1);
      d = smin(d, smax(Math.hypot(x, z) - lerp(0.14, 0.25, t), Math.abs(y - 0.56) - 0.49, 0.03), 0.05);
      d = smin(d, smin(ellipsoid(x, y, z, 0, 1.64, -0.012, 0.105, 0.125, 0.11), ellipsoid(x, y, z, 0, 1.42, -0.04, 0.17, 0.12, 0.12), 0.06), 0.01);
    } else {
      d = smin(d, limb(ax, y, z, [0.085, 0.95, 0], [0.095, 0.1, 0], 0.115, 0.06), 0.05);
      d = Math.min(d, ellipsoid(x, y, z, 0, 1.71, -0.005, 0.105, 0.055, 0.115));
    }
    return Math.min(d, ellipsoid(ax, y, z, 0.095, 0.045, 0.05, 0.05, 0.045, 0.11));
  };
  // x: elle seçilen renk, y: kol, z: 0 giysisi konumdan boyanan gövde, 1 renk x'ten, 2 kepenek
  return sdfMesh(f, [-0.36, -0.02, -0.3], [0.36, 1.82, 0.3], 0.036, (p) => [0, Math.abs(p.x) > 0.185 && p.y > 0.75 && p.y < 1.4 ? 1 : 0, 0, 0]);
}
/** Yüzün ince parçaları: göz, kaş, burun, bıyık, kulak */
const yuz = (woman: boolean): Tube[] => [
  { p: [[0, 1.65, 0.1], [0, 1.622, 0.124], [0, 1.602, 0.116]], r: [0.007, 0.013, 0.011], c: [0, 0, 1, 0] },
  { p: [[0.025, 1.639, 0.103], [0.042, 1.638, 0.096]], r: [0.007, 0.006], c: [4, 0, 1, 0], two: true, flat: 0.8 },
  { p: [[0.014, 1.66, 0.105], [0.034, 1.667, 0.1], [0.054, 1.656, 0.086]], r: [0.004, 0.0065, 0.003], c: [4, 0, 1, 0], two: true },
  ...(woman
    ? [{ p: [[-0.02, 1.581, 0.103], [0, 1.58, 0.109], [0.02, 1.581, 0.103]], r: [0.002, 0.005, 0.002], c: [2, 0, 1, 0] }]
    : [
        { p: [[0, 1.588, 0.112], [0.024, 1.583, 0.107], [0.047, 1.568, 0.088]], r: [0.009, 0.0095, 0.003], c: [4, 0, 1, 0], two: true },
        { p: [[0.082, 1.645, 0.002], [0.096, 1.625, -0.006], [0.084, 1.595, 0.004]], r: [0.007, 0.013, 0.006], c: [0, 0, 1, 0], two: true },
      ]),
];
/** Çobanın keçe kepeneği: omuzları köşeli, kolsuz; göğsünde nakış, elinde değnek */
function kepenek() {
  const f: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    const t = clamp((1.44 - y) / 1.2, 0, 1);
    const w = 0.31 + 0.06 * t;
    const g = 0.17 + 0.08 * t;
    const qx = ax - w + 0.09;
    const qz = Math.abs(z) - g + 0.09;
    const side = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 0.09 + Math.sin(x * 22 + z * 9 + y * 2) * 0.009 * t;
    return Math.min(smax(side, Math.abs(y - 0.85) - 0.62 + ax * 0.2, 0.05), ellipsoid(x, y, z, 0.43, 1.12, 0.24, 0.045, 0.05, 0.045));
  };
  return sdfMesh(f, [-0.46, 0.16, -0.32], [0.52, 1.56, 0.34], 0.04, (p) => (p.x > 0.37 && p.z > 0.16 && p.y > 1.04 && p.y < 1.2 ? [0, 0, 1, 0] : [0, 0, 2, 0]));
}
/**
 * Giysiler parça düzeyinde boyanır, sınırlar örgüden bağımsız ve keskindir.
 * Erkek: gömlek, yelek, kuşak, şalvar, kasket ya da poşu. Kadın: basma etek, önlük, yazma.
 */
const GIYSI = `
vec3 kabart(vec3 p, vec3 n, float h){ vec3 a=dFdx(p), b=dFdy(p), r1=cross(b,n), r2=cross(n,a); float d=dot(a,r1); return normalize(abs(d)*n-sign(d)*(dFdx(h)*r1+dFdy(h)*r2)); }
float kare(vec2 q){ vec2 f=abs(fract(q)-0.5); return step(0.25,f.x)+step(0.25,f.y); }
vec3 giysi(vec3 o, out float kv){
  float ax=abs(o.x), a=atan(o.x,o.z); vec3 ten=vec3(0.33,0.19,0.125), koyu=vec3(0.04,0.028,0.02); kv=0.0;
  if(vC.z>1.5){ // kepenek
    kv=0.35; vec3 kc=vec3(0.32,0.275,0.2), nk=vec3(0.13,0.07,0.045);
    if(o.z>0.05&&ax<0.007+0.014*(1.45-o.y)) return koyu;
    vec2 q=vec2((ax-0.16)/0.052,fract(o.y*6.4)*2.0-1.0); float e=abs(q.x)+abs(q.y);
    if(o.z>0.06&&o.y>0.94&&o.y<1.4&&(e<0.34||e>0.62&&e<0.96)) return nk;
    if(o.y<0.31&&abs(fract(a*5.0)-0.5)*0.16>o.y-0.225) return nk;
    return kc; }
  if(vC.z>0.5) return vC.x<1.0?ten:vC.x<3.0?ten*vec3(0.95,0.62,0.6):vC.x<5.0?koyu:vec3(0.13,0.078,0.043);
  float arm=vC.y;
  if(vT.w>0.5){
    if(o.y>1.5||(o.y>1.315+0.05*cos(a*2.0)&&arm<0.5)){
      if(o.z>0.02&&length(vec2(o.x/0.060,(o.y-1.626)/0.083))<1.0) return ten;
      kv=0.5; float oy=o.y>1.5?length(vec2(o.x/0.060,(o.y-1.626)/0.083)):9.0;
      vec2 q=vec2(a*2.2,o.y*13.0), f=fract(q+vec2(0.5*floor(mod(q.y,2.0)),0.0))-0.5;
      return oy<1.16&&o.z>0.0||o.y<1.5&&o.y<1.345+0.05*cos(a*2.0)?vec3(0.5,0.47,0.4):mix(vH,vec3(0.5,0.46,0.38),0.75*smoothstep(0.17,0.12,length(f))); }
    if(arm>0.5) return o.y<0.9?ten:o.y<0.935?vH:vT.rgb;
    if(o.y<0.075) return koyu;
    if(o.y>1.0&&o.y<1.05) return vH*0.8;
    if(o.y<1.0){
      kv=1.0; vec2 q=vec2(a*1.9,o.y*8.5); q.x+=0.5*floor(mod(q.y,2.0)); vec2 f=fract(q)-0.5; float g=length(f), yp=atan(f.y,f.x);
      vec3 c=mix(vB,mix(vH,vec3(0.45,0.36,0.24),0.3),smoothstep(0.03,0.0,g-0.17-0.07*cos(yp*5.0))); c=mix(c,vec3(0.42,0.3,0.1),smoothstep(0.07,0.05,g));
      if(o.z>0.0&&ax<0.115+0.05*(1.0-o.y)&&o.y>0.36){ c=mix(vT.rgb*0.55,vec3(0.4,0.37,0.31),0.35); if(o.y<0.41||ax>0.10+0.05*(1.0-o.y)) c=vH; kv=0.6; }
      return o.y<0.13?vH*0.9:c; }
    kv=0.3; return vT.rgb; }
  if(o.y>1.5){
    if(o.y>1.672+0.02*step(o.z,0.0)-0.012*smoothstep(0.05,0.12,o.z)) { kv=0.2; return vH; }
    return o.z<0.012-0.05*step(o.y,1.6)&&o.y>1.555?koyu*1.3:ten; }
  if(o.y>1.435&&ax<0.075) return ten;
  float pos=step(0.33,vH.r)*step(vH.b,0.33); // açık başlıklı erkek boynuna poşu dolar
  if(pos>0.5&&arm<0.5&&o.y>1.36+0.6*max(ax-0.06,0.0)-0.10*step(0.0,o.z)*smoothstep(0.09,0.0,ax)) { kv=0.6; return mix(vec3(0.48,0.46,0.42),vec3(0.05,0.05,0.055),0.5*kare(vec2(a*6.0,o.y*34.0))); }
  vec3 gom=mix(vec3(0.44,0.42,0.38),vT.rgb,0.22);
  if(arm>0.5){ kv=0.45; return o.y<0.9?ten:o.y<0.94?gom*0.8:gom; }
  if(o.y>0.945&&o.y<1.045+0.01*sin(a*2.0)){ kv=0.7; return mix(vH,vec3(0.42,0.36,0.26),step(0.62,fract(o.y*34.0+a*0.35))); }
  if(o.y>1.0){
    kv=0.35; float ac=0.022+0.105*smoothstep(1.12,1.42,o.y);
    if(o.z>0.0&&ax<ac) return ax<0.006||length(vec2(o.x,fract(o.y*11.0)*0.09-0.045))<0.0075?gom*0.55:gom;
    if(o.z>0.0&&ax<ac+0.012) return vT.rgb*0.5;
    if(o.z>0.0&&abs(o.y-1.13)<0.006&&ax>0.09) return vT.rgb*0.5;
    return vT.rgb; }
  if(o.y<0.1) return koyu;
  kv=0.8; return vB*(0.9+0.2*step(0.5,fract(a*7.0)));
}`;
/** sabit: yerinden ayrılmayan köylü; yolcu: köy yolunda kafileyle yürüyen; ciftci: sabanın ardında; ucurtma: damda ip tutan çocuk */
const enum Role { gezen, musteri, satici, sabit, yolcu, ciftci, ucurtma }
interface Walker { x: number; y: number; z: number; yaw: number; v: number; v0: number; ph: number; s: number; w: boolean; stop: number; top: number[]; bot: number[]; hat: number[]; d: number; role: Role; stall: number; yaw0: number; cloak: boolean; /** bahçıvan: toplar, küfeye koyar */ is?: boolean; /** belden eğilme açısı */ egil: number; wave: number; /** evine çekildi */ in: boolean; /** Kişiye özgü sıra: gece kimin dışarıda kalacağı */ h: number }
/** Bir cinsiyetin bir ayrıntı kademesi: her karede görünenlerle baştan doldurulur. */
interface Batch { m: THREE.InstancedMesh; T: THREE.InstancedBufferAttribute; B: THREE.InstancedBufferAttribute; H: THREE.InstancedBufferAttribute; W: THREE.InstancedBufferAttribute }
/** Bu uzaklıktan sonra seyrek örgü (m) */
const NEAR = 26;
const FAR = 230;

export class Crowd {
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly walkers: Walker[] = [];
  private batches: Batch[][] = [];
  constructor(private world: World, n: number, private ucurtma: readonly Ucurtma[]) {
    const r = new Rng(301);
    const VP = 'attribute vec4 aCol; attribute vec4 aT; attribute vec3 aB; attribute vec3 aH; attribute vec4 aW; varying vec4 vC,vT; varying vec3 vB,vH,vO;';
    const VX = `vC=aCol; vO=position; vT=aT; vB=aB; vH=aH; { float ph=aW.x, am=aW.y; float sd=sign(position.x+1e-4); if(aW.z<-0.01&&aCol.y>0.5){ float c=cos(aW.z), s=-sin(aW.z); vec2 q=vec2(transformed.y-1.35,transformed.z); transformed.yz=vec2(1.35+q.x*c+q.y*s,q.y*c-q.x*s); transformed.x-=sd*(1.35-position.y)*0.24; }
      else if(aW.z>0.01&&aCol.y>0.5&&position.x>0.0){ float a=aW.z*(2.35+0.32*sin(uTime*8.5+ph)); float c=cos(a), s=sin(a); vec2 q=transformed.xy-vec2(0.2,1.35); transformed.xy=vec2(0.2,1.35)+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }
      else if(position.y<0.95){ float k=(0.95-position.y); float sw=sin(ph+(sd>0.0?0.0:3.14159))*0.52*am; transformed.z+=sin(sw)*k*mix(1.0,0.45,aT.w); transformed.y+=(1.0-cos(sw))*k*0.6; } else if(aCol.y>0.5){ float k=1.36-position.y; transformed.z+=sin(ph+(sd>0.0?3.14159:0.0))*0.42*am*k; } transformed.y+=abs(cos(ph))*0.03*am;
      if(aW.w>0.01){ float a=aW.w*smoothstep(0.80,1.04,position.y), c=cos(a), s=sin(a); vec2 q=vec2(transformed.y-0.92,transformed.z); if(position.y>0.80) transformed.yz=vec2(0.92+q.x*c-q.y*s,q.y*c+q.x*s); transformed.z-=0.15*aW.w*smoothstep(0.08,0.9,position.y); } }`;
    const mat = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
      key: 'crowd', vertexPars: VP, vertex: `${VX} if(aW.w>0.01){ float a=aW.w*smoothstep(0.80,1.04,position.y); vec3 n=normal; n.yz=vec2(n.y*cos(a)-n.z*sin(a),n.z*cos(a)+n.y*sin(a)); vNormal=normalize(normalMatrix*(mat3(instanceMatrix)*n)); }`, fragPars: `varying vec4 vC,vT; varying vec3 vB,vH,vO; ${GIYSI}`,
      surface: `float kv; vec3 gr=texture(uNoise,vO.xy*3.1+vO.z*2.0+vB.xy*40.0).rgb; diffuseColor.rgb=giysi(vO,kv)*(0.78+0.44*gr.r);
        float yd=1.0-smoothstep(5.0,32.0,length(cameraPosition-vWPos));
        if(kv*yd>0.01){ float a=atan(vO.x,vO.z), ek=vO.y<1.0?smoothstep(1.02,0.35,vO.y):0.25; float h=(sin(a*11.0+gr.g*5.0+vO.y*2.0)*ek*0.011+(texture(uNoise,vec2(a*0.35+vB.r*9.0,vO.y*1.3)).g-0.5)*0.03)*kv*yd; normal=kabart(-vViewPosition,normal,h); }`,
    });
    const dep = depthMaterial({ key: 'crowd', vertexPars: VP, vertex: VX });
    const tops = [[0.2, 0.18, 0.15], [0.1, 0.12, 0.15], [0.26, 0.24, 0.2], [0.14, 0.05, 0.04], [0.05, 0.11, 0.1], [0.15, 0.1, 0.05], [0.09, 0.06, 0.12], [0.3, 0.2, 0.08]];
    const bots = [[0.06, 0.06, 0.07], [0.09, 0.07, 0.05], [0.05, 0.07, 0.1], [0.12, 0.05, 0.05], [0.12, 0.1, 0.07]];
    const hats = [[0.36, 0.35, 0.32], [0.05, 0.05, 0.055], [0.2, 0.05, 0.05], [0.28, 0.2, 0.08], [0.1, 0.16, 0.2]];
    // sokak hücrelerine yerleştir
    let guard = 0;
    while (this.walkers.length < n && guard++ < 20000) {
      const x = r.range(-470, 420);
      const z = r.range(-380, 370);
      if (cityDist(x, z) < 8 || !this.free(x, z)) continue;
      const w = r.chance(0.42);
      this.walkers.push({ x, y: world.terrain.floor(x, z), z, yaw: r.range(0, 6.28), v: 0, v0: r.range(0.85, 1.45), ph: r.range(0, 6), s: r.chance(0.16) ? r.range(0.62, 0.75) : r.range(0.93, 1.04), w, stop: 0, role: Role.gezen, stall: -1, yaw0: 0, cloak: false, wave: 0, egil: 0, in: false, h: (this.walkers.length * 0.618) % 1, top: r.pick(tops), bot: r.pick(bots), hat: r.pick(hats), d: 0 });
    }
    // üçte biri çarşıda durur: tezgâhın arkasında satıcı, önünde müşteri
    this.walkers.forEach((w, i) => {
      const k = i % 20;
      if (k < 4) w.role = Role.satici;
      else if (k < 8) w.role = Role.musteri;
      else if (k === 8) w.stop = 1e9;
      if (w.role) w.stop = 1e9;
      if (w.role === Role.satici) w.s = Math.max(w.s, 0.95);
    });
    // sur dışı: köylüler ve yolcular taşınmaz, uzaklaşınca yalnız çizilmez
    const ek = (x: number, z: number, yaw: number, w: boolean, s: number, role: Role, stall = -1, cloak = false) =>
      this.walkers.push({ x, y: world.terrain.floor(x, z), z, yaw, v: 0, v0: 1.1, ph: r.range(0, 6), s, w, stop: role >= Role.yolcu ? 0 : 1e9, role, stall, yaw0: yaw, cloak, wave: 0, egil: 0, in: false, h: (this.walkers.length * 0.618) % 1, top: r.pick(tops), bot: r.pick(bots), hat: r.pick(hats), d: 0 });
    for (const k of world.kirsal.people) ek(k.x, k.z, k.yaw, k.woman, k.s ?? r.range(0.93, 1.03), Role.sabit, -1, !!k.cloak);
    KAFILE.forEach((_, i) => {
      ek(0, 0, 0, i % 3 === 1, 1, Role.yolcu, i * 2);
      ek(0, 0, 0, i % 2 === 0, i % 2 ? 0.7 : 0.97, Role.yolcu, i * 2 + 1);
    });
    world.kirsal.ciftler.forEach((_, i) => ek(0, 0, 0, false, 1.01, Role.ciftci, i));
    ucurtma.forEach((k, i) => {
      ek(k.x, k.z, 0, i % 3 === 1, k.boy, Role.ucurtma, i);
      Object.assign(this.walkers[this.walkers.length - 1], { y: k.y, stop: 1e9 });
    });
    for (const k of world.kirsal.bahcivan) {
      ek(k.x, k.z, k.yaw, k.woman, k.s ?? 1, Role.sabit);
      this.walkers[this.walkers.length - 1].is = true;
    }
    const tubes = [yuz(false), yuz(true), [{ p: [[0.46, 0.01, 0.29], [0.435, 1.0, 0.25], [0.41, 1.74, 0.21], [0.4, 1.8, 0.25], [0.4, 1.78, 0.29]], r: [0.017, 0.018, 0.02, 0.018, 0.014], c: [6, 0, 1, 0] }]];
    for (const k of [0, 1, 2]) {
      const cap = this.walkers.filter((q) => (k === 2 ? q.cloak : q.w === (k === 1))).length;
      this.batches.push(attach(k === 2 ? kepenek() : figure(k === 1), tubes[k], 0.085).map((src) => {
        const g = new THREE.BufferGeometry();
        for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a);
        g.setIndex(src.index);
        const mk = (name: string, k: number) => {
          const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k);
          a.setUsage(THREE.DynamicDrawUsage);
          g.setAttribute(name, a);
          return a;
        };
        const T = mk('aT', 4);
        const B = mk('aB', 3);
        const H = mk('aH', 3);
        const W = mk('aW', 4);
        const m = new THREE.InstancedMesh(g, mat, cap);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.userData.depth = dep;
        m.count = 0;
        m.frustumCulled = false;
        m.layers.enable(LAYER.SHADOW_NEAR);
        m.layers.enable(LAYER.SHADOW_MID);
        this.meshes.push(m);
        return { m, T, B, H, W };
      }));
    }
  }
  private free(x: number, z: number) {
    const w = this.world;
    const y = w.terrain.floor(x, z);
    return w.col.roofAt(x, z) < y + 0.6 && !w.col.solid(x, y + 0.9, z, 0.35);
  }
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);
  private i0 = 0;
  private taken = new Set<number>();
  /** Çarşıda boş bir tezgâh bulup yanına yerleştirir */
  private atStall(w: Walker, cam: THREE.Vector3, near: number) {
    const all = this.world.city.stalls;
    if (w.stall >= 0 && w.role === Role.satici) this.taken.delete(w.stall);
    w.stall = -1;
    for (let i = 0; i < 14; i++) {
      const k = (Math.random() * all.length) | 0;
      const s = all[k];
      const d = Math.hypot(s.x - cam.x, s.z - cam.z);
      if (d < near || d > 150 || (w.role === Role.satici && this.taken.has(k))) continue;
      const lx = (Math.random() - 0.5) * (w.role === Role.satici ? 0.8 : 2.3);
      const lz = w.role === Role.satici ? -0.62 : 1.55 + Math.random() * 0.5;
      const sn = Math.sin(s.yaw);
      const cs = Math.cos(s.yaw);
      w.x = s.x + cs * lx + sn * lz;
      w.z = s.z - sn * lx + cs * lz;
      w.y = this.world.terrain.floor(w.x, w.z);
      w.yaw = s.yaw + (w.role === Role.satici ? 0 : Math.PI) + (Math.random() - 0.5) * 0.7;
      w.stall = k;
      if (w.role === Role.satici) this.taken.add(k);
      return true;
    }
    return false;
  }
  /** Uzakta kalan yürüyenleri oyuncunun çevresindeki sokaklara taşır; böylece az kişiyle dolu sokaklar. */
  private recycle(w: Walker, cam: THREE.Vector3, near: number) {
    if (w.role && this.atStall(w, cam, near)) return;
    // gezenlerin yarısı da çarşı yolunda yürür
    const all = this.world.city.stalls;
    if (!w.role && Math.random() < 0.5)
      for (let i = 0; i < 8; i++) {
        const s = all[(Math.random() * all.length) | 0];
        const d = Math.hypot(s.x - cam.x, s.z - cam.z);
        const x = s.x + Math.sin(s.yaw) * 4 + (Math.random() - 0.5) * 5;
        const z = s.z + Math.cos(s.yaw) * 4 + (Math.random() - 0.5) * 5;
        if (d < near || d > 150 || !this.free(x, z)) continue;
        w.x = x;
        w.z = z;
        w.y = this.world.terrain.floor(x, z);
        w.yaw = s.yaw + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
        return;
      }
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.283;
      const d = near + Math.sqrt(Math.random()) * (150 - near);
      const x = cam.x + Math.sin(a) * d;
      const z = cam.z + Math.cos(a) * d;
      if (cityDist(x, z) < 8 || !this.free(x, z)) continue;
      w.x = x;
      w.z = z;
      w.y = this.world.terrain.floor(x, z);
      return;
    }
  }
  /** Sahne kesmesinden sonra herkesi yeni yere dağıtır. */
  gather(cam: THREE.Vector3) {
    for (const w of this.walkers) if (w.role < Role.sabit && (Math.hypot(w.x - cam.x, w.z - cam.z) > 150 || (w.role && w.stall < 0))) this.recycle(w, cam, 5);
  }
  private last = new THREE.Vector3(1e9, 0, 0);
  /** Sahne kamerası kesildiğinde merceğin dibinde kalan yayalar o çekim boyunca gizlenir */
  private hidden = new Set<Walker>();
  private frameShot(cam: THREE.Vector3, cine: boolean) {
    if (!cine) return this.hidden.clear();
    if (this.last.distanceTo(cam) < 1.5) return;
    this.hidden.clear();
    for (const w of this.walkers) if (Math.hypot(w.x - cam.x, w.y + 1.2 - cam.y, w.z - cam.z) < 5) this.hidden.add(w);
  }
  private yer = { x: 0, z: 0, yaw: 0, donus: 0 };
  /** Çiftçiler tarlada mı (Ciftler belirler) */
  cift = false;
  update(dt: number, t: number, cam: THREE.Vector3, cine: boolean) {
    const kesme = this.last.distanceTo(cam) > 60;
    if (kesme) this.gather(cam);
    // gece ve fırtınada sokaklar tenhalaşır; değişim uzakta ya da kesmede olur
    const st = U.uWind.value.w;
    const kalan = st > 0.35 ? 0.12 : 1 - 0.62 * smooth(0.45, 0.8, U.uNight.value);
    for (const w of this.walkers) if (kesme || w.d > 110) w.in = w.role === Role.ciftci ? !this.cift : w.role === Role.yolcu || w.cloak || w.is ? kalan < 0.7 : w.role === Role.sabit ? kalan < 0.3 : w.h > kalan;
    this.frameShot(cam, cine);
    this.last.copy(cam);
    // yön kararı her karede birkaç yürüyene bakılır
    const N = this.walkers.length;
    for (let k = 0; k < Math.min(24, N); k++) {
      const w = this.walkers[(this.i0 = (this.i0 + 1) % N)];
      if (w.role >= Role.sabit) continue;
      if (Math.hypot(w.x - cam.x, w.z - cam.z) > 175) this.recycle(w, cam, 90);
      if (w.stop > 0) continue;
      const look = (a: number, d: number) => this.free(w.x + Math.sin(a) * d, w.z + Math.cos(a) * d);
      if (!look(w.yaw, 1.6) || !look(w.yaw, 0.8)) {
        const s = w.ph % 2 > 1 ? 1 : -1;
        for (const o of [0.5, -0.5, 1, -1, 1.57, -1.57, 2.4, 3.14]) if (look(w.yaw + o * s, 1.8)) {
          w.yaw += o * s;
          break;
        }
      } else w.yaw += Math.sin(w.ph * 0.13 + w.v0 * 40) * 0.05;
    }
    const fwd = this.view;
    for (const w of this.walkers) {
      if (w.role === Role.ucurtma) {
        // iki eli önde, gözü uçurtmada
        const k = this.ucurtma[w.stall];
        w.yaw = Math.atan2(k.p.x - w.x, k.p.z - w.z);
        w.wave = -1.95 - 0.1 * Math.sin(t * 1.9 + k.ph);
        // ipi topladıktan sonra kuş uzaklaşana dek damda kalır
        if (k.a > 0) w.in = false;
        else if (kesme || w.d > 60) w.in = true;
        w.ph += 1.7 * dt;
        w.d = Math.hypot(w.x - cam.x, w.y - cam.y, w.z - cam.z);
        continue;
      }
      if (w.role === Role.ciftci) {
        const c = this.world.kirsal.ciftler[w.stall];
        const p = ciftYeri(c, t, ARD, 0, this.yer);
        w.x = p.x;
        w.z = p.z;
        w.yaw = p.yaw;
        w.y = this.world.terrain.height(p.x, p.z);
        w.v = w.v0 = c.v;
        w.ph += c.v * 4.6 * dt;
        w.wave = -0.66;
        w.d = Math.hypot(w.x - cam.x, w.y - cam.y, w.z - cam.z);
        continue;
      }
      if (w.role === Role.yolcu) {
        // kafilenin önündeki ve ardındaki; yer yalnız zamana bağlı
        const k = KAFILE[w.stall >> 1];
        const p = kafileYeri(k, t, w.stall & 1 ? 3.4 + k.esek * 2.5 : 0, w.stall & 1 ? -0.5 : 0.3, this.yer);
        w.x = p.x;
        w.z = p.z;
        w.yaw = p.yaw;
        w.y = this.world.terrain.floor(p.x, p.z);
        w.v = w.v0 = k.v;
        w.ph += k.v * 4.6 * dt;
        w.d = Math.hypot(w.x - cam.x, w.y - cam.y, w.z - cam.z);
        continue;
      }
      // duranlar alçaktan geçen kuşa bakar, kimisi el sallar
      if (w.stop > 0 && w.role !== Role.satici && w.d < 90) {
        const bx = this.bird.p.x - w.x;
        const bz = this.bird.p.z - w.z;
        const near = this.bird.on && this.bird.p.y - w.y < 26 && bx * bx + bz * bz < (w.role === Role.sabit && !w.is ? 1500 : 500);
        // bahçıvan yandaki sıradan eğilip toplar, döner küfeye koyar, arada belini doğrultur
        const c = w.is && !near ? (t * 0.085 + w.h * 7) % 1 : -1;
        const topla = c >= 0 && c < 0.6;
        const koy = c >= 0.6 && c < 0.86;
        const want = near ? Math.atan2(bx, bz) : w.role === Role.sabit ? w.yaw0 + (topla ? (w.h < 0.5 ? -1.15 : 1.15) : 0) : w.yaw;
        w.yaw += Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw)) * Math.min(1, dt * 2.6);
        w.wave = damp(w.wave, near && !w.cloak && (w.s < 0.85 || w.v0 > 1.3) ? 1 : topla ? -1.0 - 0.3 * Math.sin(t * 3.1 + w.h * 20) : koy ? -1.05 : 0, 5, dt);
        w.egil = damp(w.egil, topla ? 1.12 + 0.1 * Math.sin(t * 1.55 + w.h * 20) : koy ? 0.72 : 0, 3.2, dt);
      }
      w.v = damp(w.v, w.stop > 0 ? 0 : w.v0, 3, dt);
      const nx = w.x + Math.sin(w.yaw) * w.v * dt;
      const nz = w.z + Math.cos(w.yaw) * w.v * dt;
      if (w.stop <= 0 && this.free(nx, nz)) {
        w.x = nx;
        w.z = nz;
      }
      w.y = damp(w.y, this.world.terrain.floor(w.x, w.z), 10, dt);
      w.ph += (w.stop > 0 ? 1.7 : w.v * 4.6) * dt;
      w.d = Math.hypot(w.x - cam.x, w.y - cam.y, w.z - cam.z);
    }
    for (const pair of this.batches) for (const b of pair) b.m.count = 0;
    for (const w of this.walkers) {
      if (w.in || w.d > FAR || (cine && (w.d < 2.4 || this.hidden.has(w)))) continue;
      // arkada ve uzakta kalanlar çizilmez (gölgesi de görüşe girmez)
      if (w.d > 45 && (w.x - cam.x) * fwd.x + (w.y - cam.y) * fwd.y + (w.z - cam.z) * fwd.z < w.d * 0.2) continue;
      this.M.compose(this.P.set(w.x, w.y, w.z), this.Q.setFromAxisAngle(this.Y, w.yaw), this.S.setScalar(w.s));
      for (let c = w.cloak ? 1 : 0; c >= 0; c--) {
      const b = this.batches[c ? 2 : w.w ? 1 : 0][w.d < NEAR ? 0 : 1];
      const i = b.m.count++;
      b.m.setMatrixAt(i, this.M);
      b.T.setXYZW(i, w.top[0], w.top[1], w.top[2], w.w ? 1 : 0);
      b.B.setXYZ(i, w.bot[0], w.bot[1], w.bot[2]);
      b.H.setXYZ(i, w.hat[0], w.hat[1], w.hat[2]);
      b.W.setXYZW(i, w.ph, w.stop > 0 ? 0.07 : w.v / w.v0, w.wave, w.egil);
      }
    }
    for (const pair of this.batches) for (const b of pair) if (b.m.count) b.m.instanceMatrix.needsUpdate = b.T.needsUpdate = b.B.needsUpdate = b.H.needsUpdate = b.W.needsUpdate = true;
  }
  private P = new THREE.Vector3();
  private S = new THREE.Vector3();
  /** Oyuncunun kuşu: duranlar ona bakar */
  readonly bird = { p: new THREE.Vector3(), on: false };
  /** Kameranın baktığı yön (Life her karede günceller) */
  readonly view = new THREE.Vector3(0, 0, -1);
}
