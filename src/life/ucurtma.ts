import * as THREE from 'three';
import { Rng, clamp } from '../core/math';
import type { Game } from '../game/game';
import { applyWorld, depthMaterial } from '../render/materials';
import { GLSL_COMMON, LAYER, U, asFx } from '../render/shared';
import { PLACES } from '../world/layout';
import type { World } from '../world/world';

/** Çocuğun iki elinin arası, bir metrelik boya göre (Crowd'un kol duruşuyla aynı) */
export const EL = { y: 1.56, z: 0.45 };
/** Uçurtmanın yarıçapı (m): uzaktan da seçilsin diye gerçeğinden iri */
const R = 0.74;
/** Bu kadar yakından geçen kuşa uçurtmanın rüzgârı yeter (m) */
const YAKIN = 4.6;

export interface Ucurtma {
  /** çocuğun durduğu yer */
  x: number;
  y: number;
  z: number;
  /** çocuğun boyu (yetişkine göre) */
  boy: number;
  /** ip boyu (m), evre ve desen */
  ip: number;
  ph: number;
  desen: number;
  /** 0 damda, 1 havada */
  a: number;
  el: THREE.Vector3;
  p: THREE.Vector3;
  /** geçen kuşun savurması: sapma ve hızı */
  k: THREE.Vector3;
  v: THREE.Vector3;
  /** kuş yanından geçti; uzaklaşınca sıfırlanır */
  gecti: boolean;
}

/** Uçurtmaların toplandığı yerler: ilki Defter'deki dam, ötekiler hikâyenin uçuş yolları */
const ODAK: [number, number][] = [
  [PLACES.ucurtma.x, PLACES.ucurtma.z], [150, 150], [176, 60], [70, 128], [-6, 26], [66, -110], [-30, -150], [-150, -20], [-70, 130], [-250, 120], [160, 262], [-180, -190],
];

/** Düz, boş ve rüzgâr altı açık damlar. Kendi rastlantı dizisini kullanır. */
export function ucurtmaYerleri(w: World): Ucurtma[] {
  const r = new Rng(2323);
  const out: Ucurtma[] = [];
  const wind = new THREE.Vector3(U.uWind.value.x, 0, U.uWind.value.y).normalize();
  const el = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (const [fx, fz] of ODAK) {
    const near = w.city.roofs.map((o) => ({ o, d: Math.hypot(o.x + wind.x * 18 - fx, o.z + wind.z * 18 - fz) })).filter((q) => q.d < 70 && q.o.d > 5.4 && q.o.w > 5).sort((a, b) => a.d - b.d);
    let ok = false;
    for (const { o } of near) {
      if (Math.hypot(o.x - PLACES.dam.x, o.z - PLACES.dam.z) < 26 || out.some((q) => Math.hypot(q.x - o.x, q.z - o.z) < 34)) continue;
      const cs = Math.cos(o.yaw);
      const sn = Math.sin(o.yaw);
      // çarpışma yüzeyi damın biraz üstündedir; düzlük ona göre ölçülür
      const ust = w.col.roofAt(o.x, o.z);
      if (ust < o.y || ust > o.y + 0.6) continue;
      for (let i = 0; i < 6 && !ok; i++) {
        // eşya damın uzun ekseninde durur; çocuk eksenin yanında
        const lx = r.range(-0.3, 0.3) * o.w;
        const lz = (i & 1 ? 1 : -1) * r.range(1.75, Math.max(1.8, o.d / 2 - 0.8));
        const x = o.x + cs * lx + sn * lz;
        const z = o.z - sn * lx + cs * lz;
        let flat = true;
        for (let k = 0; k < 9 && flat; k++) {
          const a = (k / 8) * Math.PI * 2;
          const e = k === 8 ? 0 : 0.7;
          flat = Math.abs(w.col.floorAt(x + Math.cos(a) * e, o.y + 1.7, z + Math.sin(a) * e) - ust) < 0.02;
        }
        if (!flat) continue;
        const ip = r.range(30, 42);
        el.set(x, o.y + 1.1, z);
        dir.copy(wind).multiplyScalar(0.62).setY(0.78).normalize();
        if (w.col.cast(el, dir, ip + 4, 0.8) < ip + 3) continue;
        ok = true;
        out.push({ x, y: o.y, z, boy: r.range(0.64, 0.74), ip, ph: r.range(0, 40), desen: out.length % 6, a: 0, el: el.clone(), p: el.clone(), k: new THREE.Vector3(), v: new THREE.Vector3(), gecti: false });
      }
      if (ok) break;
    }
  }
  return out;
}

/** Kuyruğun s (0..1) noktası; hem fiyonklar hem ip bunu kullanır. */
const KUYRUK = /* glsl */ `
vec3 kuyruk(vec3 b, float s, float ph, float k){
  vec2 w=normalize(uWind.xy); float g=0.55+0.55*uWind.z;
  vec3 p=b+5.6*k*(vec3(w.x,0.0,w.y)*(0.30*s+0.36*s*s)*g-vec3(0.0,0.92*s-0.12*s*s,0.0));
  return p+k*(vec3(-w.y,0.0,w.x)*sin(uTime*3.4-s*6.2+ph)*0.50*s+vec3(w.x*0.5,0.8,w.y*0.5)*cos(uTime*2.7-s*4.6+ph*1.7)*0.26*s); }`;

/** Kâğıt: köşe türü aK.x (0 gövde, 1 kuyruk fiyongu, 2 püskül), aK.y dizideki yeri */
function govde() {
  const pos: number[] = [];
  const nor: number[] = [];
  const k: number[] = [];
  const tri = (a: number[], b: number[], c: number[], t: number, s: [number, number, number]) => {
    const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    // püskül gölgelendiricide açılır; buradaki üçgeninin alanı yoktur
    if (t === 2) n.set(0, 0, 1);
    [a, b, c].forEach((p, i) => {
      pos.push(...p);
      nor.push(n.x, n.y, n.z);
      k.push(t, s[i]);
    });
  };
  for (let i = 0; i < 6; i++) {
    const c = (j: number) => [Math.cos((j * Math.PI) / 3), Math.sin((j * Math.PI) / 3), 0];
    tri([0, 0, 0.13], c(i), c(i + 1), 0, [0, 0, 0]);
  }
  // iki yanda kâğıt püskül
  for (const s of [-1, 1])
    for (let j = 0; j < 5; j++) {
      const x = s * (0.965 - j * 0.045);
      const y = -j * 0.075;
      const z = -0.014; // dibi kâğıdın arkasında kalır
      const h = 0.034;
      const n = 3;
      for (let i = 0; i < n; i++) {
        const q0 = i / n;
        const q1 = (i + 1) / n;
        tri([x - h, y, z], [x + h, y, z], [x + h, y, z], 2, [q0, q0, q1]);
        tri([x - h, y, z], [x + h, y, z], [x - h, y, z], 2, [q0, q1, q1]);
      }
    }
  // kuyrukta fiyonklar: z'de rengin sırası
  const N = 12;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.7) / N;
    const w = 0.21 - 0.06 * s;
    const e = i % 3;
    for (const q of [-1, 1]) tri([0, 0, e], [q * w, 0.085, e], [q * w, -0.085, e], 1, [s, s, s]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 2));
  return g;
}

/** Gölge geçişinde kâğıt güneşten biraz uzağa itilir; yoksa kendi gölgesi yüzünde çizgi çizgi görünür. */
const VP = `attribute vec2 aK; attribute vec4 aU; varying vec3 vO; varying vec4 vU; varying float vK; ${KUYRUK}`;
const vx = (normal: boolean) => `vO=position; vU=aU; vK=aK.x;
  if(aK.x>1.5){ float q=aK.y; transformed.y-=0.66*q; transformed.x+=sin(uTime*7.0+aU.x*3.0+position.y*31.0-q*2.5)*0.13*q; transformed.z+=cos(uTime*6.1+aU.x+position.y*23.0)*0.11*q-0.12*q; }
  else if(aK.x>0.5){ vec3 b=(iM*vec4(0.0,-0.866,0.0,1.0)).xyz; float s=aK.y; vec3 c=kuyruk(b,s,aU.x,aU.z); vec3 T=normalize(kuyruk(b,s+0.03,aU.x,aU.z)-c+vec3(0.0,-1e-4,0.0)), S=normalize(cross(T,vec3(uWind.x,0.02,uWind.y))), N=cross(S,T);
    float an=sin(uTime*4.3+s*23.0+aU.x)*1.1+s*9.0; vec3 X=S*cos(an)+N*sin(an), P=c+(X*position.x+T*position.y)*smoothstep(0.0,0.3,aU.z); ${normal ? 'vNormal=normalize(mat3(viewMatrix)*cross(X,T));' : ''}
    transformed=((P-iM[3].xyz)*mat3(iM))/dot(iM[0].xyz,iM[0].xyz); }
  else transformed.z+=sin(uTime*12.0+aU.x*5.0+position.x*4.0+position.y*3.0)*0.014*length(position.xy);
  ${normal ? '' : 'transformed-=(uSunDir*0.22*mat3(iM))/dot(iM[0].xyz,iM[0].xyz);'}`;

/** Elişi kâğıdı renkleri. Doygun kırmızı yalnız Boran'ın kurdelesinindir. */
const KAGIT = /* glsl */ `
const vec3 AK=vec3(0.68,0.65,0.57), SARI=vec3(0.78,0.50,0.08), LACI=vec3(0.07,0.13,0.33), TURK=vec3(0.07,0.36,0.38), YES=vec3(0.17,0.35,0.12), TUR=vec3(0.80,0.37,0.10), GUL=vec3(0.56,0.34,0.36), MOR=vec3(0.28,0.17,0.36);
float es(float e,float x){ float w=max(fwidth(x)*0.75,1e-4); return smoothstep(e-w,e+w,x); }
vec3 kagit(vec2 o, int d, float ph, float k, float e){
  vec3 A=d==0?SARI:d==1?LACI:d==2?AK:d==3?TUR:d==4?YES:GUL, B=d==0?TURK:d==1?AK:d==2?TUR:d==3?AK:d==4?AK:AK, C=d==0?AK:d==1?TUR:d==2?TURK:d==3?LACI:d==4?GUL:MOR;
  if(k>1.5) return B; if(k>0.5) return e<0.5?A:e<1.5?C:B;
  float r=length(o), a=atan(o.y,o.x)/1.04719755+6.0; float hd=max(abs(o.y),max(abs(dot(o,vec2(0.866,0.5))),abs(dot(o,vec2(0.866,-0.5)))))/0.866; vec3 c;
  if(d==0) c=mix(C,mod(floor(a),2.0)<0.5?A:B,es(0.30,hd));
  else if(d==1) c=mix(mix(C,B,es(0.28,hd)),A,es(0.60,hd));
  else if(d==2){ // gazete kâğıdı: sütunlar, satırlar, bir başlık
    c=vec3(0.62,0.59,0.50); vec2 q=mat2(0.970,-0.242,0.242,0.970)*o*vec2(1.0,1.0); float col=fract(q.x*1.9+0.2), ln=fract(q.y*17.0), w=texture(uNoise,vec2(q.x*2.3,floor(q.y*17.0)*0.137)).r;
    float yz=step(0.07,col)*step(col,0.93)*step(0.42,ln)*step(0.40,w); if(q.y>0.42&&q.y<0.60) yz=step(0.10,fract(q.y*5.6))*step(0.46,texture(uNoise,vec2(q.x*0.9,0.31)).g); c=mix(c,vec3(0.17,0.16,0.15),yz*0.62);
    c=mix(c,B,es(0.86,hd)); }
  else if(d==3) c=mix(C,mix(A,B,es(0.0,fract(a)-hd)),es(0.15,r)); // fırıldak
  else if(d==4) c=mix(C,mix(B,A,es(0.0,o.y+o.x*0.577)),es(0.30,r));
  else c=mix(hd>0.76?C:A,B,es(0.5,abs(fract(hd*2.3-0.25)-0.5)*2.0));
  c=mix(c,C,0.65*es(0.93,hd));
  // sırtındaki kamış çıtalar ve kâğıdın kırışığı
  float st=min(abs(o.y),min(abs(dot(o,vec2(0.866,-0.5))),abs(dot(o,vec2(0.866,0.5))))); c*=mix(0.42,1.0,smoothstep(0.013,0.013+max(0.012,fwidth(st)),st));
  return c*(0.84+0.32*texture(uNoise,o*0.55+ph).r); }`;

/** Damlarda çocukların uçurduğu altıgen uçurtmalar: kâğıt gövde, fiyonklu kuyruk, ip. Çocukları `Crowd` çizer. */
export class Ucurtmalar {
  readonly mesh: THREE.InstancedMesh;
  private ipler: THREE.Mesh;
  private u: THREE.InstancedBufferAttribute;
  private h: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private d: THREE.InstancedBufferAttribute;
  private uH = { value: 720 };
  private last = new THREE.Vector3(1e9, 0, 0);
  /** Yanından geçilen uçurtmanın yeri */
  onPass: ((at: THREE.Vector3) => void) | null = null;

  constructor(private g: Game, readonly list: Ucurtma[]) {
    const n = list.length;
    const geo = govde();
    const inst = (k: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.u = inst(4);
    geo.setAttribute('aU', this.u);
    const mat = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide }), {
      key: 'ucurtma', vertexPars: VP, vertex: vx(true), fragPars: `varying vec3 vO; varying vec4 vU; varying float vK; ${KAGIT}`,
      surface: 'diffuseColor.rgb=kagit(vO.xy,int(vU.y+0.5),vU.x,vK,vO.z);', translucency: 0.75, noWet: true,
    });
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, n));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.userData.depth = depthMaterial({ key: 'ucurtma', side: THREE.DoubleSide, vertexPars: `uniform vec3 uSunDir; ${VP}`, vertex: vx(false) });
    m.frustumCulled = false;
    m.count = 0;
    for (const l of [LAYER.SHADOW_NEAR, LAYER.SHADOW_MID]) m.layers.enable(l);

    // ip ve kuyruk ipi: ekranda bir pikselden incelince saydamlaşır, titremez
    const ig = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    for (const [tur, seg] of [[0, 22], [1, 14]])
      for (let i = 0; i <= seg; i++) {
        const q = pos.length / 3;
        pos.push(i / seg, -1, tur, i / seg, 1, tur);
        if (i) idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
      }
    ig.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ig.setIndex(idx);
    this.h = inst(4);
    this.b = inst(4);
    this.d = inst(4);
    ig.setAttribute('aH', this.h);
    ig.setAttribute('aB', this.b);
    ig.setAttribute('aD', this.d);
    ig.instanceCount = 0;
    this.ipler = asFx(new THREE.Mesh(ig, new THREE.ShaderMaterial({
      uniforms: { ...U, uH: this.uH },
      vertexShader: `attribute vec4 aH,aB,aD; varying float vA,vY; varying vec3 vW; uniform float uTime,uH; uniform vec4 uWind; ${KUYRUK}
        vec3 yer(float t){ if(position.z>0.5) return kuyruk(aD.xyz,t,aB.w,aD.w); vec3 d=aB.xyz-aH.xyz; return aH.xyz+d*t-vec3(0.0,length(d)*0.10*t*(1.0-t),0.0); }
        void main(){ vec3 p=yer(position.x), d=normalize(yer(position.x+0.03)-p+vec3(0.0,1e-5,0.0)), c=cameraPosition-p; float l=length(c), w=max(0.004,1.5*l/(projectionMatrix[1][1]*uH));
          vA=aH.w*min(1.0,0.0055/w)*smoothstep(0.3,1.4,l); vY=position.y; vW=p+normalize(cross(d,c))*position.y*w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
      fragmentShader: `${GLSL_COMMON} varying float vA,vY; varying vec3 vW; void main(){ float a=smoothstep(1.0,0.3,abs(vY))*vA; vec3 c=(uSunColor*0.3*cloudShadow(vW)+skyRadiance(vec3(0.0,1.0,0.0),4.0)*0.9)*vec3(0.9,0.86,0.76); gl_FragColor=vec4(aerial(c,cameraPosition,vW)*a,a); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })));
    this.ipler.frustumCulled = false;
    this.ipler.renderOrder = 15;
    g.scene.add(m, this.ipler);
    g.world.casters.push(m);
  }

  private tmp = new THREE.Vector3();
  private X = new THREE.Vector3();
  private Y = new THREE.Vector3();
  private Z = new THREE.Vector3();
  private M = new THREE.Matrix4();

  update(dt: number, t: number, cam: THREE.Vector3) {
    const kesme = this.last.distanceTo(cam) > 60;
    this.last.copy(cam);
    const w = U.uWind.value;
    // şafakta herkes uykuda; gece ve fırtınada uçurtmalar toplanır
    const acik = U.uNight.value < 0.16 && w.w < 0.3;
    const f = this.g.player.flight;
    const az0 = Math.atan2(w.x, w.y);
    const wl = Math.hypot(w.x, w.y);
    this.uH.value = this.g.r.domElement.height;
    let n = 0;
    for (const o of this.list) {
      o.a = kesme ? (acik ? 1 : 0) : clamp(o.a + (acik ? 0.11 : -0.16) * dt, 0, 1);
      if (kesme) {
        o.k.set(0, 0, 0);
        o.v.set(0, 0, 0);
      }
      if (o.a <= 0) continue;
      const a = o.a * o.a * (3 - 2 * o.a);
      const q = t * 0.4 + o.ph;
      const yan = 0.3 * Math.sin(q) + 0.1 * Math.sin(2.3 * q + 1.7);
      const dik = 0.9 + 0.1 * Math.sin(2 * q + 0.6) + 0.07 * Math.sin(0.37 * q);
      const az = az0 + yan;
      const L = o.ip * (0.05 + 0.95 * a);
      const D = this.tmp.set(Math.sin(az) * Math.cos(dik), Math.sin(dik), Math.cos(az) * Math.cos(dik));
      // çocuk uçurtmaya döner, ip ellerinden çıkar
      const cy = Math.atan2(o.p.x - o.x, o.p.z - o.z);
      o.el.set(o.x + Math.sin(cy) * EL.z * o.boy, o.y + EL.y * o.boy, o.z + Math.cos(cy) * EL.z * o.boy);
      // geçen kuşun kanadı uçurtmayı savurur
      if (dt > 0) {
        const dx = o.p.x - f.pos.x;
        const dy = o.p.y - f.pos.y;
        const dz = o.p.z - f.pos.z;
        const d = Math.hypot(dx, dy, dz);
        if (!f.perched && d < 8) {
          const s = ((8 - d) * 3.4 * dt) / Math.max(d, 0.5);
          o.v.x += dx * s + f.vel.x * dt * 0.45;
          o.v.y += dy * s;
          o.v.z += dz * s + f.vel.z * dt * 0.45;
          if (d < YAKIN && !o.gecti && this.g.control) {
            o.gecti = true;
            f.stamina = Math.min(1, f.stamina + 0.35);
            this.onPass?.(o.p);
          }
        } else if (d > 14) o.gecti = false;
        o.v.addScaledVector(o.k, -7 * dt).multiplyScalar(Math.exp(-1.7 * dt));
        o.k.addScaledVector(o.v, dt);
      }
      o.p.copy(o.el).addScaledVector(D, L).add(o.k);
      // yüzü rüzgâra ve ipe bakar; yana kayarken o yana yatar
      const Z = this.Z.set(-D.x * 0.62 - (w.x / wl) * 0.38, -D.y * 0.62, -D.z * 0.62 - (w.y / wl) * 0.38).normalize();
      const X = this.X.set(0, 1, 0).cross(Z).normalize();
      const Y = this.Y.crossVectors(Z, X);
      const hiz = 0.12 * Math.cos(q) + 0.092 * Math.cos(2.3 * q + 1.7) + (o.v.x * X.x + o.v.z * X.z) * 0.05;
      const roll = clamp(hiz * 2.4, -0.9, 0.9) + Math.sin(t * 2.6 + o.ph) * 0.07;
      const cs = Math.cos(roll);
      const sn = Math.sin(roll);
      const s = R * (0.4 + 0.6 * a) * Math.min(1, o.a * 18);
      const e = this.M.elements;
      for (let i = 0; i < 3; i++) {
        const x = X.getComponent(i);
        const y = Y.getComponent(i);
        e[i] = (x * cs + y * sn) * s;
        e[4 + i] = (y * cs - x * sn) * s;
        e[8 + i] = Z.getComponent(i) * s;
        e[12 + i] = o.p.getComponent(i);
      }
      this.mesh.setMatrixAt(n, this.M);
      this.u.setXYZW(n, o.ph, o.desen, a, 0);
      this.h.setXYZW(n, o.el.x, o.el.y, o.el.z, 1);
      this.b.setXYZW(n, o.p.x + e[8] * 0.13, o.p.y + e[9] * 0.13, o.p.z + e[10] * 0.13, o.ph);
      this.d.setXYZW(n, o.p.x - e[4] * 0.866, o.p.y - e[5] * 0.866, o.p.z - e[6] * 0.866, a);
      n++;
    }
    this.mesh.count = n;
    (this.ipler.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = this.u.needsUpdate = this.h.needsUpdate = this.b.needsUpdate = this.d.needsUpdate = true;
  }
}
