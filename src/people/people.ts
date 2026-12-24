import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi } from '../core/math';
import { applyWorld, depthMaterial } from '../render/materials';
import { boxSdf, ellipsoid, limb, sdfMesh, smax, smin, type Sdf } from '../render/sdf';
import { thin } from '../render/simplify';
import { LAYER } from '../render/shared';

type C3 = [number, number, number];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export type PersonId = 'zelal' | 'mirza' | 'hanna' | 'gulistan' | 'havva' | 'bekir' | 'haydar';
type Seat = 'stand' | 'floor' | 'stool';
interface Look {
  h: number; // boy çarpanı (1 = 1.72 m)
  build: number;
  child?: boolean;
  woman?: boolean;
  seat: Seat;
  skin: C3;
  top: C3;
  topPat?: number;
  vest?: C3;
  vestPat?: number;
  sash?: C3;
  bottom: C3;
  bottomPat?: number;
  shoe: C3;
  apron?: C3;
  hair: C3;
  hat: 'none' | 'kasket' | 'pusi' | 'yazma' | 'takke';
  hatC: C3;
  hatC2?: C3;
  beard?: 'long' | 'short' | 'must';
  braids?: boolean;
  stoop?: number;
  age: number;
}

const LOOKS: Record<PersonId, Look> = {
  zelal: { h: 0.74, build: 0.8, child: true, woman: true, seat: 'stand', skin: [0.5, 0.29, 0.19], top: [0.52, 0.05, 0.045], topPat: 1, vest: [0.05, 0.13, 0.2], vestPat: 3, bottom: [0.42, 0.24, 0.05], bottomPat: 1, shoe: [0.05, 0.03, 0.025], hair: [0.022, 0.013, 0.01], hat: 'none', hatC: [0, 0, 0], braids: true, age: 0 },
  mirza: { h: 0.97, build: 1, seat: 'floor', skin: [0.4, 0.235, 0.16], top: [0.5, 0.47, 0.4], vest: [0.075, 0.06, 0.055], vestPat: 2, sash: [0.34, 0.06, 0.05], bottom: [0.085, 0.075, 0.075], shoe: [0.05, 0.03, 0.025], hair: [0.62, 0.6, 0.56], hat: 'pusi', hatC: [0.52, 0.5, 0.45], hatC2: [0.05, 0.045, 0.05], beard: 'long', stoop: 0.16, age: 1 },
  hanna: { h: 0.99, build: 1.16, seat: 'stool', skin: [0.43, 0.25, 0.17], top: [0.26, 0.3, 0.33], topPat: 2, bottom: [0.12, 0.1, 0.085], apron: [0.21, 0.105, 0.05], shoe: [0.06, 0.035, 0.02], hair: [0.34, 0.33, 0.31], hat: 'kasket', hatC: [0.11, 0.1, 0.09], beard: 'must', stoop: 0.24, age: 0.8 },
  gulistan: { h: 0.93, build: 0.98, woman: true, seat: 'stand', skin: [0.47, 0.28, 0.19], top: [0.06, 0.2, 0.18], topPat: 1, vest: [0.2, 0.035, 0.07], vestPat: 3, sash: [0.5, 0.3, 0.06], bottom: [0.075, 0.1, 0.15], bottomPat: 1, shoe: [0.05, 0.03, 0.03], hair: [0.05, 0.035, 0.03], hat: 'yazma', hatC: [0.56, 0.4, 0.16], hatC2: [0.42, 0.05, 0.06], age: 0.35 },
  havva: { h: 0.87, build: 1.02, woman: true, seat: 'stand', skin: [0.41, 0.24, 0.16], top: [0.16, 0.08, 0.2], topPat: 1, vest: [0.13, 0.12, 0.06], vestPat: 3, bottom: [0.24, 0.12, 0.06], bottomPat: 1, shoe: [0.05, 0.04, 0.03], hair: [0.6, 0.58, 0.55], hat: 'yazma', hatC: [0.66, 0.65, 0.61], hatC2: [0.12, 0.25, 0.4], stoop: 0.32, age: 1 },
  bekir: { h: 1, build: 1.05, seat: 'floor', skin: [0.37, 0.215, 0.145], top: [0.44, 0.42, 0.36], topPat: 2, vest: [0.12, 0.13, 0.1], bottom: [0.1, 0.12, 0.15], sash: [0.1, 0.2, 0.26], shoe: [0.07, 0.04, 0.03], hair: [0.5, 0.48, 0.45], hat: 'takke', hatC: [0.55, 0.53, 0.47], hatC2: [0.1, 0.1, 0.1], beard: 'short', stoop: 0.12, age: 0.9 },
  haydar: { h: 1.02, build: 1.02, seat: 'stand', skin: [0.41, 0.245, 0.165], top: [0.42, 0.38, 0.3], vest: [0.13, 0.085, 0.05], sash: [0.4, 0.07, 0.05], bottom: [0.09, 0.09, 0.1], shoe: [0.05, 0.03, 0.02], hair: [0.03, 0.022, 0.018], hat: 'pusi', hatC: [0.46, 0.44, 0.4], hatC2: [0.35, 0.05, 0.05], beard: 'must', age: 0.4 },
};

const mix3 = (a: C3, b: C3, t: number): C3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Kamera yönünden gelen reflektör: gölgede ve ateş başında yüzler okunur kalır. */
const FILL = 'outgoingLight+=diffuseColor.rgb*uFill*(0.2+0.8*max(dot(normal,normalize(vec3(0.45,0.5,1.0))),0.0));';

let clothMat: THREE.Material | null = null;
let clothDepth: THREE.Material | null = null;
/** Kumaş/deri malzemesi: köşe rengi + desen numarası (0 düz, 1 çiçekli, 2 çizgili, 3 işlemeli, 4 ten, 5 saç, 6 ahşap, 7 metal, 8 taş, 9 sırlı, 10 kalem işi bakır, 11 cam bardak). */
export function clothMaterial() {
  clothMat ??= applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.86 }), {
    key: 'cloth',
    post: FILL,
    vertexPars: 'attribute vec4 aCol; varying vec4 vC; varying vec3 vO;',
    vertex: 'vC=aCol; vO=position;',
    fragPars: 'varying vec4 vC; varying vec3 vO;',
    surface: `
      vec3 c=vC.rgb; int pt=int(vC.a+0.5); if(pt<=3){ c=mix(vec3(dot(c,vec3(0.3,0.5,0.2))),c,0.80)*0.62; } else if(pt==4) c*=0.80; float ds=length(vViewPosition); float fd=1.0-smoothstep(3.0,11.0,ds);
      vec2 u=vec2(atan(vO.x,vO.z)*0.20,vO.y);
      float nz=texture(uNoise,vO.xy*1.3+vO.z*1.7).r;
      if(pt<=3){ float wv=sin(u.x*900.0)*sin(vO.y*900.0)*0.5+0.5; c*=mix(1.0,0.86+0.24*wv,fd*0.7)*(0.82+0.36*nz); }
      if(pt==1){ vec2 g=u*vec2(17.0,17.0); vec2 id=floor(g); vec2 f=fract(g)-0.5; float h=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5); f+=(vec2(h,fract(h*7.3))-0.5)*0.4; float an=atan(f.y,f.x)+h*6.0; float r=length(f); float pet=smoothstep(0.03,-0.03,r-0.17*(0.75+0.35*cos(an*5.0))); vec3 fc=h<0.34?vec3(0.62,0.42,0.10):h<0.67?vec3(0.62,0.58,0.50):vec3(0.10,0.28,0.24); c=mix(c,fc*0.55,pet*0.85*step(0.30,h)); c=mix(c,vec3(0.3,0.16,0.02),smoothstep(0.045,0.02,r)*step(0.30,h)); }
      else if(pt==2){ float s=smoothstep(0.42,0.5,abs(fract(u.x*38.0)-0.5)); c=mix(c,c*0.35+vec3(0.02),s*0.75); }
      else if(pt==3){ float e=smoothstep(0.35,0.5,abs(fract(vO.y*24.0+0.35*abs(fract(u.x*24.0)-0.5)*2.0)-0.5)*1.05)*0.6; c=mix(c,c*2.1+vec3(0.10,0.06,0.01),e*0.65); }
      else if(pt==4){ c*=0.90+0.22*nz; roughnessFactor=0.56; float V=1.0-clamp(dot(normalize(vViewPosition),normal),0.0,1.0); c+=vec3(0.10,0.022,0.012)*V*V; }
      else if(pt==5){ float st=texture(uNoise,vec2(u.x*9.0+vO.x*3.0,vO.y*0.7)).a; c*=0.62+0.75*st; roughnessFactor=0.60; }
      else if(pt==6){ float g=texture(uNoise,vec2(vO.x*1.1+vO.z*1.1,vO.y*0.18)*3.0).b; c*=0.62+0.75*g; roughnessFactor=0.62; }
      else if(pt==7){ metalnessFactor=0.9; roughnessFactor=0.34+0.2*nz; }
      else if(pt==8){ c*=0.75+0.5*texture(uNoise,vO.xz*2.3+vO.y*1.9).b; roughnessFactor=0.92; }
      else if(pt==9){ roughnessFactor=0.18; }
      else if(pt==10){ // sinide kalem işi rozet: halkalar, halkalar arasında yapraklar
        float r=length(vO.xz), an=atan(vO.z,vO.x)/6.2831853; float q=r*15.0, bd=floor(q), f=fract(q); float aa=0.03+ds*0.02; float e=smoothstep(aa,0.0,abs(abs(f-0.5)-0.45)-0.012);
        float pn=abs(fract(an*6.0*(bd+1.0)+0.5*mod(bd,2.0))-0.5)*2.0; e=max(e,smoothstep(aa,0.0,abs(f-0.16-0.62*(1.0-pn*pn))-0.016)); e=max(e,smoothstep(aa,0.0,abs(pn-0.02)-0.02)*step(f,0.5)*0.7); e*=fd*step(r,0.57);
        c*=mix(1.0,0.42,e)*(0.86+0.28*nz); metalnessFactor=0.9; roughnessFactor=mix(0.30+0.22*nz,0.62,e); }
      else if(pt==11){ float V=1.0-clamp(dot(normalize(vViewPosition),normal),0.0,1.0); c=mix(c*0.8,c*2.4+vec3(0.03),pow(V,2.5)); roughnessFactor=0.06; }
      diffuseColor.rgb=c; boranAO=0.92;`,
  });
  clothDepth ??= depthMaterial({ key: 'cloth' });
  return clothMat;
}
export function clothMesh(g: THREE.BufferGeometry) {
  const m = new THREE.Mesh(g, clothMaterial());
  m.userData.depth = clothDepth!;
  m.layers.enable(LAYER.SHADOW_NEAR);
  return m;
}
/** Tek renkli SDF parçası */
export function part(f: Sdf, min: number[], max: number[], cell: number, col: C3 | ((p: THREE.Vector3, n: THREE.Vector3) => number[]), pat = 0) {
  return clothMesh(sdfMesh(f, min, max, cell, typeof col === 'function' ? col : () => [...col, pat]));
}

const eyeMat = () =>
  applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.12 }), {
    key: 'eye',
    post: FILL,
    vertexPars: 'varying vec3 vO;',
    vertex: 'vO=normal;',
    fragPars: 'varying vec3 vO;',
    surface: 'vec3 e=normalize(vO); float r=length(e.xy); diffuseColor.rgb=r<0.26?vec3(0.004):r<0.52?vec3(0.085,0.036,0.012):vec3(0.56,0.53,0.49); if(e.z<0.0) diffuseColor.rgb=vec3(0.5);',
  });

export interface Pose {
  /** gövde uzayında el hedefleri (x<0 kişinin sağı) ve dirsek yönü */
  R: THREE.Vector3;
  L: THREE.Vector3;
  eR: THREE.Vector3;
  eL: THREE.Vector3;
  lean: number;
  twist: number;
  headPitch: number;
  headYaw: number;
}
export type Act = 'idle' | 'talk' | 'hammer' | 'saz' | 'mey' | 'hoe' | 'tray' | 'toss' | 'wave' | 'hold' | 'pole' | 'sing' | 'point' | 'sad' | 'read';

/** Kodla kurulmuş, eklemli insan: gövde, baş, kollar, bacaklar ayrı mesafe alanı örgüleri. */
export class Person {
  readonly root = new THREE.Group();
  readonly casters: THREE.Object3D[] = [];
  readonly hips = new THREE.Group();
  readonly spine = new THREE.Group();
  readonly neck = new THREE.Group();
  readonly sh: THREE.Group[] = [];
  readonly el: THREE.Group[] = [];
  readonly hand: THREE.Group[] = [];
  readonly L: Look;
  act: Act = 'idle';
  /** Mey: çalarken ağızda, konuşurken kucakta */
  reed: { o: THREE.Object3D; up: { to: THREE.Object3D; p: number[] }; down: { to: THREE.Object3D; p: number[] } } | null = null;
  private reedUp = true;
  /** Elindeki iş eşyası: mektup okurken kenara konur */
  readonly tools: THREE.Object3D[] = [];
  /** Okuduğu mektup (gövdeye bağlı kâğıt) */
  kagit: THREE.Object3D | null = null;
  private gizli = false;
  /** Elindeki işi bırakmış: çekiç, çapa görünmez */
  elibos = false;
  talking = 0;
  look: THREE.Vector3 | null = null;
  private eyes: THREE.Mesh[] = [];
  private pose: Pose = { R: V(-0.22, -0.06, 0.06), L: V(0.22, -0.06, 0.06), eR: V(-0.5, -0.5, -1), eL: V(0.5, -0.5, -1), lean: 0, twist: 0, headPitch: 0, headYaw: 0 };
  private blink = 2;
  private hy = 0;
  private hp = 0;
  readonly seed: number;
  /** Vuruş anı (usta çekici) */
  onHit: () => void = () => {};
  private hitPh = 0;

  constructor(readonly id: PersonId) {
    const L = (this.L = LOOKS[id]);
    this.seed = id.length * 1.7 + id.charCodeAt(0);
    const S = L.h;
    this.root.scale.setScalar(S);
    const W = L.build;
    const seatY = L.seat === 'stand' ? 0.9 : L.seat === 'stool' ? 0.5 : 0.17;
    this.hips.position.y = seatY;
    this.root.add(this.hips);
    this.hips.add(this.spine);
    const cs = L.child ? 0.0115 : 0.014;

    // ---------------------------------------------------------------- alt gövde
    const skirt = !!L.woman;
    if (L.seat === 'stand') {
      const f: Sdf = (x, y, z) => {
        if (skirt) {
          const t = clamp((-y + 0.12) / 0.86, 0, 1);
          const r = lerp(0.135, 0.27, Math.pow(t, 0.85)) * W;
          const a = Math.atan2(x, z);
          const pl = Math.sin(a * 13 + Math.sin(y * 5) * 0.8) * 0.013 * t + Math.sin(a * 5 + 1) * 0.011 * t;
          const d = Math.hypot(x, z * 1.16) - r - pl;
          return smax(d * 0.92, Math.max(y - 0.13, -0.76 - y), 0.02);
        }
        const ax = Math.abs(x);
        let d = limb(ax, y, z, [0.07 * W, 0.03, 0], [0.105 * W, -0.45, 0.012], 0.1 * W, 0.1 * W);
        d = smin(d, limb(ax, y, z, [0.105 * W, -0.45, 0.012], [0.105 * W, -0.79, -0.012], 0.098 * W, 0.058), 0.06);
        d = smin(d, ellipsoid(x, y, z, 0, -0.1, 0, 0.17 * W, 0.2, 0.125 * W), 0.16); // şalvar ağı
        d += Math.sin(y * 40 + x * 25 + z * 18) * 0.0012 + Math.sin(y * 13 - z * 30 + ax * 34) * 0.0026;
        return d;
      };
      this.add(this.hips, part(f, [-0.34, -0.8, -0.3], [0.34, 0.16, 0.3], cs * 1.15, L.bottom, L.bottomPat ?? 0));
      const shoe: Sdf = (x, y, z) => {
        const ax = Math.abs(x);
        const X = 0.105 * W;
        let d = smin(ellipsoid(ax, y, z, X, -0.855, 0.075, 0.045, 0.038, 0.09), ellipsoid(ax, y, z, X, -0.845, -0.015, 0.042, 0.048, 0.055), 0.05);
        d = smax(d, -0.9 - y, 0.01);
        return smin(d, limb(ax, y, z, [X, -0.74, -0.012], [X, -0.84, -0.01], 0.034, 0.036), 0.02);
      };
      this.add(this.hips, part(shoe, [-0.18, -0.91, -0.1], [0.18, -0.72, 0.19], 0.011, (p) => (p.y > -0.795 ? [...L.skin, 4] : [...L.shoe, 0])));
    } else if (L.seat === 'floor') {
      // bağdaş
      const f: Sdf = (x, y, z) => {
        const ax = Math.abs(x);
        let d = limb(ax, y, z, [0.09, -0.02, 0.0], [0.33 * W, -0.045, 0.24], 0.118 * W, 0.092 * W);
        d = smin(d, limb(x, y, z, [0.33 * W, -0.06, 0.24], [-0.13, -0.1, 0.33], 0.082 * W, 0.055), 0.07);
        d = smin(d, limb(x, y, z, [-0.33 * W, -0.05, 0.24], [0.13, -0.075, 0.39], 0.082 * W, 0.055), 0.05);
        d = smin(d, ellipsoid(x, y, z, 0, -0.03, 0.02, 0.2 * W, 0.14, 0.17), 0.12);
        d += Math.sin(ax * 40 + z * 26) * 0.0028 + Math.sin(ax * 17 - y * 30) * 0.003;
        return smax(d, -0.165 - y, 0.02);
      };
      this.add(this.hips, part(f, [-0.46, -0.18, -0.2], [0.46, 0.14, 0.5], cs * 1.1, L.bottom, L.bottomPat ?? 0));
      const foot: Sdf = (x, y, z) => Math.min(ellipsoid(x, y, z, 0.18, -0.11, 0.4, 0.075, 0.045, 0.045), ellipsoid(x, y, z, -0.18, -0.12, 0.34, 0.075, 0.042, 0.045));
      this.add(this.hips, part(foot, [-0.27, -0.17, 0.28], [0.27, -0.05, 0.46], 0.011, [0.3, 0.27, 0.22]));
    } else {
      const f: Sdf = (x, y, z) => {
        const ax = Math.abs(x);
        let d = limb(ax, y, z, [0.09, 0, 0], [0.16 * W, 0.0, 0.4], 0.112 * W, 0.084 * W);
        d = smin(d, limb(ax, y, z, [0.16 * W, 0, 0.4], [0.17 * W, -0.42, 0.4], 0.084 * W, 0.055), 0.05);
        d = smin(d, ellipsoid(x, y, z, 0, -0.01, 0.03, 0.17 * W, 0.12, 0.15), 0.1);
        d += Math.sin(z * 40 + y * 30) * 0.0025;
        return d;
      };
      this.add(this.hips, part(f, [-0.34, -0.48, -0.17], [0.34, 0.15, 0.52], cs * 1.1, L.bottom, L.bottomPat ?? 0));
      const shoe: Sdf = (x, y, z) => smax(ellipsoid(Math.abs(x), y, z, 0.17 * W, -0.46, 0.46, 0.05, 0.05, 0.12), -0.5 - y, 0.01);
      this.add(this.hips, part(shoe, [-0.28, -0.52, 0.3], [0.28, -0.38, 0.62], 0.012, L.shoe));
      if (L.apron) {
        const ap: Sdf = (x, y, z) => {
          const t = 1 - clamp((z - 0.3) / 0.2, 0, 1);
          let d = smin(f(x, y, z), ellipsoid(x, y, z, 0, 0.01, 0.22, 0.12, 0.07, 0.24), 0.1) - 0.013;
          d = smax(d, Math.abs(x) - 0.235 - Math.sin(z * 22) * 0.006, 0.012);
          d = smax(d, -0.2 + t * 0.2 - y, 0.012);
          return smax(d, -z - 0.02, 0.01);
        };
        this.add(this.hips, part(ap, [-0.27, -0.24, -0.05], [0.27, 0.17, 0.54], 0.014, L.apron));
      }
    }

    // ---------------------------------------------------------------- gövde
    const hw = (L.woman ? 0.135 : 0.165) * W;
    const torso: Sdf = (x, y, z) => {
      const ax = Math.abs(x);
      let d = ellipsoid(x, y, z, 0, 0.1, 0.0, hw * 1.02, 0.21, 0.125 * W);
      d = smin(d, ellipsoid(x, y, z, 0, 0.33, -0.008, hw * 1.08, 0.2, 0.122 * W), 0.1);
      d = smin(d, limb(ax, y, z, [0, 0.47, -0.012], [hw * 0.98, 0.45, -0.012], 0.066, 0.06), 0.09);
      if (L.woman && !L.child) d = smin(d, ellipsoid(ax, y, z, 0.062, 0.33, 0.095, 0.062, 0.062, 0.05), 0.05);
      d = smin(d, limb(x, y, z, [0, 0.46, -0.01], [0, 0.6, 0.012], 0.056 * (L.child ? 0.82 : 1), 0.047 * (L.child ? 0.82 : 1)), 0.035);
      d += Math.sin(y * 34 + x * 12) * 0.0016;
      return d;
    };
    const topCol = (p: THREE.Vector3): number[] => {
      if (p.y > 0.532) return [...L.skin, 4];
      return [...L.top, L.topPat ?? 0];
    };
    this.add(this.spine, part(torso, [-0.29, -0.14, -0.19], [0.29, 0.64, 0.2], cs, topCol));
    if (L.vest) {
      const open = L.woman ? 0.045 : 0.062;
      const vest: Sdf = (x, y, z) => {
        const shell = torso(x, y, z) - 0.014;
        const cut = Math.max(-0.03 - y, 0.085 - Math.hypot(x, z * 0.9 + 0.01) - Math.max(0, 0.47 - y));
        let d = smax(shell, cut, 0.012);
        const v = open + Math.max(0, y - 0.34) * 0.12;
        if (z > 0) d = smax(d, v - Math.abs(x), 0.012);
        d = smax(d, Math.abs(x) - hw * 1.08, 0.02);
        return d;
      };
      this.add(this.spine, part(vest, [-0.3, -0.06, -0.21], [0.3, 0.57, 0.21], cs * 0.92, L.vest, L.vestPat ?? 0));
    }
    if (L.sash) {
      const s: Sdf = (x, y, z) => {
        const r = Math.hypot(x / (L.woman ? hw * 1.16 : 0.186 * W), z / (0.148 * W)) - 1;
        const w = Math.sin(y * 130 + Math.atan2(x, z) * 2) * 0.004;
        return smax(r * 0.12 - w, Math.abs(y - 0.03) - 0.062, 0.02);
      };
      this.add(this.spine, part(s, [-0.27, -0.06, -0.2], [0.27, 0.12, 0.2], 0.012, L.sash));
    }
    if (L.apron) {
      const a: Sdf = (x, y, z) => {
        const sh = torso(x, y, z) - 0.02;
        let d = smax(sh, -z + 0.02, 0.01);
        d = smax(d, y - 0.4, 0.01);
        return smax(d, Math.abs(x) - 0.15, 0.012);
      };
      this.add(this.spine, part(a, [-0.2, -0.13, 0], [0.2, 0.42, 0.2], cs, L.apron));
    }

    // ---------------------------------------------------------------- kollar
    for (const s of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(s * (hw + 0.02), 0.445, -0.012);
      sh.rotation.order = 'YXZ';
      this.spine.add(sh);
      const el = new THREE.Group();
      el.position.y = -0.262;
      sh.add(el);
      const slv = L.sash || L.woman ? 1.12 : 1;
      const up: Sdf = (x, y, z) => limb(x, y, z, [0, 0.0, 0], [0, -0.262, 0], 0.06 * W * slv, 0.049 * W * slv) + Math.sin(y * 60 + x * 30) * 0.0016;
      this.add(sh, part(up, [-0.09, -0.33, -0.09], [0.09, 0.08, 0.09], 0.012, L.top, L.topPat ?? 0));
      const cuff = -0.2;
      const fo: Sdf = (x, y, z) => {
        const sleeve = smax(limb(x, y, z, [0, 0, 0], [0, -0.23, 0], 0.05 * W * slv, 0.041 * slv), cuff - y, 0.006);
        return Math.min(sleeve, limb(x, y, z, [0, -0.1, 0], [0, -0.25, 0], 0.032, 0.025));
      };
      this.add(el, part(fo, [-0.075, -0.285, -0.075], [0.075, 0.065, 0.075], 0.0105, (p) => (p.y < cuff - 0.0035 ? [...L.skin, 4] : [...L.top, L.topPat ?? 0])));
      const hd = new THREE.Group();
      hd.position.y = -0.262;
      el.add(hd);
      const hf: Sdf = (x, y, z) => {
        let d = ellipsoid(x, y, z, 0, -0.035, 0, 0.019, 0.045, 0.036);
        for (let k = 0; k < 4; k++) d = smin(d, limb(x, y, z, [0, -0.062, -0.024 + k * 0.016], [0.007 * -s, -0.112 + Math.abs(k - 1.4) * 0.008, -0.026 + k * 0.0165], 0.0095, 0.0072), 0.008);
        return smin(d, limb(x, y, z, [0, -0.02, 0.026], [-0.012 * s, -0.062, 0.052], 0.011, 0.0085), 0.012);
      };
      this.add(hd, part(hf, [-0.04, -0.13, -0.045], [0.04, 0.02, 0.07], 0.0058, L.skin, 4));
      const i = s < 0 ? 0 : 1; // 0 = kişinin sağı (−x), 1 = solu
      this.sh[i] = sh;
      this.el[i] = el;
      this.hand[i] = hd;
    }

    // ---------------------------------------------------------------- baş
    this.neck.position.set(0, L.child ? 0.553 : 0.556, 0.01);
    this.spine.add(this.neck);
    const hs = L.child ? 1.3 : 1.06;
    this.neck.scale.setScalar(hs);
    const old = L.age;
    const head: Sdf = (x, y, z) => {
      const ax = Math.abs(x);
      let d = ellipsoid(x, y, z, 0, 0.135, -0.012, 0.079, 0.099, 0.095);
      d = smin(d, ellipsoid(x, y, z, 0, 0.068, 0.022, lerp(0.058, 0.052, L.woman ? 1 : 0), 0.066, 0.062), 0.045);
      d = smin(d, ellipsoid(x, y, z, 0, 0.022, 0.056, 0.024, 0.017, 0.02), 0.03); // çene
      d = smin(d, ellipsoid(ax, y, z, 0.043, 0.078, 0.05, 0.022, 0.02, 0.022), 0.03); // elmacık
      d = smin(d, limb(ax, y, z, [0.012, 0.142, 0.079], [0.05, 0.14, 0.061], 0.0095, 0.0075), 0.02); // kaş kemeri
      d = smax(d, -ellipsoid(ax, y, z, 0.031, 0.117, 0.094, 0.019, 0.0135, 0.019), 0.013); // göz çukuru
      const nl = L.child ? 0.006 : 0.013 + old * 0.003;
      d = smin(d, limb(x, y, z, [0, 0.128, 0.081], [0, 0.088, 0.093 + nl], 0.0085, 0.0125), 0.011);
      d = smin(d, ellipsoid(ax, y, z, 0.0105, 0.083, 0.09, 0.0085, 0.0075, 0.0105), 0.007);
      d = smax(d, -limb(ax, y, z, [0, 0.0538, 0.091], [0.023, 0.0588, 0.08], 0.0026, 0.0022), 0.004); // ağız çizgisi, hafif gülümser
      d = smin(d, limb(ax, y, z, [0, 0.0603, 0.0805], [0.022, 0.0612, 0.0715], 0.0058, 0.0036), 0.006);
      d = smin(d, limb(ax, y, z, [0, 0.0478, 0.0795], [0.019, 0.0535, 0.0725], 0.0064, 0.0042), 0.006);
      d = smin(d, ellipsoid(ax, y, z, 0.08, 0.107, -0.008, 0.011, 0.026, 0.017), 0.01); // kulak
      d = smin(d, limb(x, y, z, [0, 0.03, -0.012], [0, -0.06, -0.012], 0.047, 0.05), 0.03);
      if (old > 0.6) d += (Math.sin(y * 330) * 0.0006 * smooth(0.13, 0.17, y) + Math.sin((ax * 0.8 - y) * 260) * 0.0006 * smooth(0.02, 0.05, ax)) * (z > 0.03 ? 1 : 0);
      return d;
    };
    this.add(this.neck, part(head, [-0.1, -0.05, -0.12], [0.1, 0.245, 0.12], L.child ? 0.0052 : 0.0055, (p) => {
      const ax = Math.abs(p.x);
      let c: C3 = L.skin;
      const lip = Math.max(0, 1 - Math.hypot((ax - 0) / 0.024, (p.y - 0.0545) / 0.0105)) * (p.z > 0.065 ? 1 : 0);
      c = mix3(c, [L.skin[0] * 0.92, L.skin[1] * 0.5, L.skin[2] * 0.5], Math.min(1, lip * 2.2) * (L.woman ? 0.8 : 0.45));
      const chk = Math.exp(-(((ax - 0.045) / 0.02) ** 2 + ((p.y - 0.076) / 0.02) ** 2)) * (p.z > 0.03 ? 1 : 0);
      c = mix3(c, [L.skin[0] * 1.12, L.skin[1] * 0.72, L.skin[2] * 0.68], chk * 0.5);
      // kaşlar
      const by = (L.woman ? 0.149 : 0.1455) - Math.abs(ax - 0.028) * 0.16;
      if (ax > 0.0115 && ax < 0.054 && Math.abs(p.y - by) < (L.woman ? 0.0036 : old > 0.7 ? 0.0064 : 0.005) && p.z > 0.05) return [...L.hair.map((v) => v * 0.9), 5];
      // sakal gölgesi
      if (!L.woman && !L.child && p.y < 0.075 && p.z > -0.01 && p.y > 0.0) c = mix3(c, [L.hair[0] * 0.4 + 0.1, L.hair[1] * 0.4 + 0.07, L.hair[2] * 0.4 + 0.06], 0.35 * smooth(0.078, 0.05, p.y));
      return [...c, 4];
    }));
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.0128, 16, 12), eyeMat());
      e.position.set(s * 0.031, 0.1165, 0.0755);
      this.eyes.push(e);
      this.neck.add(e);
      // göz kapağı
      const lid: Sdf = (x, y, z) => smax(smax(ellipsoid(x, y, z, 0, 0, 0, 0.0152, 0.0142, 0.0142), 0.0042 - 0.0035 * old * (1 - Math.abs(x) * 20) - y, 0.0015), -(Math.hypot(x, y, z) - 0.0127), 0.0008);
      const lm = part(lid, [-0.017, -0.016, -0.016], [0.017, 0.017, 0.017], 0.0021, [L.skin[0] * 0.82, L.skin[1] * 0.74, L.skin[2] * 0.72], 4);
      lm.position.copy(e.position);
      lm.layers.disable(LAYER.SHADOW_NEAR);
      this.neck.add(lm);
    }
    this.hair(cs);
    if (L.beard) this.beardMesh();
    this.root.updateMatrixWorld(true);
  }

  private add(g: THREE.Object3D, m: THREE.Mesh) {
    g.add(m);
    this.casters.push(m);
    return m;
  }
  attach(to: THREE.Object3D, m: THREE.Mesh) {
    return this.add(to, m);
  }

  private hair(cs: number) {
    const L = this.L;
    const skull = (x: number, y: number, z: number, g: number) => ellipsoid(x, y, z, 0, 0.138, -0.014, 0.079 + g, 0.099 + g, 0.095 + g);
    void cs;
    if (L.hat !== 'yazma') {
      const f: Sdf = (x, y, z) => {
        let d = skull(x, y, z, 0.009) + Math.sin(Math.atan2(x, z) * 30 + y * 40) * 0.0014;
        // alın ve yüz açıklığı
        d = smax(d, -(ellipsoid(x, y, z, 0, 0.07, 0.098, 0.066, 0.108, 0.082)), 0.012);
        d = smax(d, 0.055 - y - Math.max(0, -z) * 0.35, 0.02);
        return d;
      };
      this.add(this.neck, part(f, [-0.1, 0.0, -0.13], [0.1, 0.26, 0.1], 0.0062, L.hair, 5));
    }
    if (L.braids) {
      for (const s of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(s * 0.078, 0.075, -0.035);
        const f: Sdf = (x, y, z) => {
          const t = clamp(-y / 0.27, 0, 1);
          const cx = s * 0.022 * Math.sin(t * 2.6);
          const cz = 0.055 * t;
          const r = 0.0185 * (1 - t * 0.35) * (0.82 + 0.26 * Math.abs(Math.sin(y * 88)));
          return smax(Math.hypot(x - cx, z - cz) - r, Math.max(-0.3 - y, y - 0.02), 0.012) * 0.8;
        };
        this.add(g, part(f, [-0.05, -0.31, -0.04], [0.05, 0.03, 0.1], 0.0068, (p) => (s > 0 && p.y < -0.238 && p.y > -0.252 ? [0.09, 0.05, 0.03, 0] : [...L.hair, 5])));
        if (s > 0) {
          // Tek örgüde kurdele: ötekisi Boran'ın ayağında. Çözülünce altında saç bağı kalır.
          const bow: Sdf = (x, y, z) => Math.min(smax(Math.abs(Math.hypot(x - 0.0038, z + 0.0185) - 0.0125) - 0.0026, Math.abs(y + 0.002) - 0.0125, 0.002), ellipsoid(x, y, z, 0.021, 0.004, 0, 0.022, 0.012, 0.006), ellipsoid(x, y, z, -0.021, 0.004, 0, 0.022, 0.012, 0.006), limb(x, y, z, [0, 0, 0], [0.012, -0.045, 0.004], 0.006, 0.007), limb(x, y, z, [0, 0, 0], [-0.013, -0.04, 0.004], 0.006, 0.007));
          const m = part(bow, [-0.048, -0.055, -0.038], [0.048, 0.022, 0.014], 0.0042, [0.5, 0.01, 0.015]);
          this.fiyonk = m;
          m.position.set(s * 0.012, -0.243, 0.068);
          this.add(g, m);
        }
        this.neck.add(g);
        this.braid.push(g);
      }
    }
    const C = L.hatC;
    const C2 = L.hatC2 ?? C;
    if (L.hat === 'kasket') {
      const f: Sdf = (x, y, z) => {
        let d = smax(ellipsoid(x, y, z, 0, 0.186, -0.018, 0.109, 0.071, 0.121), 0.171 - y - z * 0.12, 0.012);
        d = smin(d, smax(smax(ellipsoid(x, y, z, 0, 0.168, 0.075, 0.074, 0.013, 0.07), -(z - 0.045), 0.01), 0.15 - y, 0.004), 0.006);
        return d;
      };
      this.add(this.neck, part(f, [-0.125, 0.14, -0.155], [0.125, 0.27, 0.16], 0.0072, C, 0));
    } else if (L.hat === 'takke' || L.hat === 'pusi') {
      const f: Sdf = (x, y, z) => smax(skull(x, y, z, 0.0145), 0.17 - y - z * 0.15, 0.008);
      this.add(this.neck, part(f, [-0.11, 0.14, -0.13], [0.11, 0.265, 0.1], 0.0075, (p) => [...(Math.sin(Math.atan2(p.x, p.z) * 16) * Math.sin(p.y * 190) > 0.45 ? C2 : C), 0]));
      if (L.hat === 'pusi') {
        const w: Sdf = (x, y, z) => {
          const a = Math.atan2(x, z);
          const yy = y - 0.178 - z * 0.16 - Math.sin(a * 2 + 0.6) * 0.006;
          const r = Math.hypot(x / 0.098, (z + 0.014) / 0.112) - 1;
          let d = Math.hypot(r * 0.1, yy * 0.72) - 0.0215 - Math.sin(a * 9 + yy * 170) * 0.003;
          d = smin(d, limb(x, y, z, [0.062, 0.16, -0.095], [0.074, 0.05, -0.1], 0.018, 0.026) + Math.sin(y * 120) * 0.001, 0.02);
          return d * 0.85;
        };
        this.add(this.neck, part(w, [-0.145, 0.01, -0.165], [0.145, 0.235, 0.14], 0.0072, (p) => {
          const a = Math.atan2(p.x, p.z);
          const g = Math.sin(a * 26 + p.y * 60) * Math.sin(p.y * 210 - a * 8);
          return [...mix3(C, C2, g > 0.35 ? 0.85 : 0.08), 0];
        }));
      }
    } else if (L.hat === 'yazma') {
      // başörtüsü: başın üstünden omuza dökülür
      const f: Sdf = (x, y, z) => {
        const a = Math.atan2(x, z + 0.02);
        let d = skull(x, y, z, 0.013);
        d = smin(d, ellipsoid(x, y, z, 0, 0.015, -0.052, 0.088, 0.11, 0.062), 0.05);
        d = smin(d, smax(ellipsoid(x, y, z, 0, -0.06, -0.018, 0.17, 0.085, 0.118), y + 0.02, 0.03), 0.08);
        d += Math.sin(a * 11 + y * 24) * 0.0024 + Math.sin(y * 60 + x * 40) * 0.0014;
        d = smax(d, -ellipsoid(x, y, z, 0, 0.078, 0.092, 0.064, 0.09, 0.075), 0.012);
        return d;
      };
      this.add(this.neck, part(f, [-0.19, -0.17, -0.15], [0.19, 0.26, 0.12], 0.0082, (p) => {
        const face = ellipsoid(p.x, p.y, p.z, 0, 0.078, 0.092, 0.064, 0.09, 0.075);
        const edge = p.y > -0.03 && p.z > 0.02 && face < 0.013;
        const g = Math.sin(p.x * 120) * Math.sin(p.y * 120 + p.z * 60);
        return [...(edge ? C2 : g > 0.72 ? mix3(C, C2, 0.7) : C), 0];
      }));
    }
  }
  private braid: THREE.Group[] = [];
  /** Zelal'in saçındaki kurdele */
  fiyonk: THREE.Object3D | null = null;

  private beardMesh() {
    const L = this.L;
    const st = (x: number, y: number, z: number) => Math.sin(x * 260 + Math.sin(y * 60) * 2) * 0.0013 + Math.sin(x * 120 - y * 90) * 0.001;
    const f: Sdf = (x, y, z) => {
      const ax = Math.abs(x);
      let d = 1;
      // bıyık
      d = Math.min(d, smin(limb(ax, y, z, [0.003, 0.071, 0.095], [0.03, 0.06, 0.082], 0.0092, 0.006), limb(ax, y, z, [0.03, 0.06, 0.082], [0.043, 0.0535, 0.07], 0.006, 0.0025), 0.006));
      if (L.beard === 'long' || L.beard === 'short') {
        const len = L.beard === 'long' ? 0.105 : 0.03;
        let b = smin(ellipsoid(x, y, z, 0, 0.012, 0.055, 0.047, 0.04, 0.036), ellipsoid(x, y, z, 0, 0.0 - len * 0.55, 0.062, 0.033, len * 0.62 + 0.01, 0.022), 0.03);
        b = smin(b, limb(ax, y, z, [0.067, 0.1, 0.012], [0.05, 0.02, 0.045], 0.0115, 0.02), 0.02);
        b = smax(b, -(ellipsoid(x, y, z, 0, 0.055, 0.09, 0.021, 0.0085, 0.02)), 0.005);
        d = smin(d, b, 0.006);
      }
      return d + st(x, y, z);
    };
    this.add(this.neck, part(f, [-0.085, -0.13, 0.0], [0.085, 0.115, 0.125], 0.0052, L.hair, 5));
  }

  /** Tutulan küreğin kabzası, gövde ekseninde */
  grip: { R: THREE.Vector3; L: THREE.Vector3; lean: number; twist: number } | null = null;

  /** Dünya uzayında baş konumu (kamera ve altyazı işareti için). */
  headPos(out = V()) {
    return this.neck.localToWorld(out.set(0, 0.11, 0.03));
  }

  private tier = -1;
  private lods: { m: THREE.Mesh; g: THREE.BufferGeometry[] }[] | null = null;
  /** Kameraya uzaklığa göre örgü ve gölge kademesi; yakın plan hep özgün örgüdür. */
  lod(d: number) {
    const k = d < 13 ? 0 : d < 42 ? 1 : d < 240 ? 2 : 3;
    if (k === this.tier) return;
    this.tier = k;
    if (!this.lods) {
      this.lods = [];
      this.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m.userData.depth !== clothDepth) return;
        const big = m.geometry.index!.count > 1500;
        this.lods!.push({ m, g: [m.geometry, big ? thin(m.geometry, 0.024) : m.geometry, big ? thin(m.geometry, 0.062) : m.geometry] });
      });
    }
    for (const { m, g } of this.lods) {
      m.geometry = g[Math.min(k, 2)];
      if (k < 3) m.layers.enable(LAYER.MAIN);
      else m.layers.disable(LAYER.MAIN);
      // göz kapağı gölge düşürmez: listede olmayan parça gölge geçişine girerse kart çizimi reddeder
      const golge = this.casters.includes(m);
      if (golge && k < 2) m.layers.enable(LAYER.SHADOW_NEAR);
      else m.layers.disable(LAYER.SHADOW_NEAR);
      if (golge && (k === 1 || k === 2)) m.layers.enable(LAYER.SHADOW_MID);
      else m.layers.disable(LAYER.SHADOW_MID);
    }
  }

  update(dt: number, t: number) {
    const s = this.seed;
    const p = this.pose;
    const oku = this.act === 'read';
    if ((oku || this.elibos) !== this.gizli) {
      this.gizli = oku || this.elibos;
      for (const o of this.tools) o.visible = !this.gizli;
    }
    if (this.kagit) this.kagit.visible = oku;
    const br = Math.sin(t * 1.5 + s);
    const seated = this.L.seat !== 'stand';
    const T: Pose = {
      R: seated ? V(-0.25, 0.055, 0.25) : V(-0.225 * this.L.build, -0.055, 0.075), L: seated ? V(0.25, 0.055, 0.25) : V(0.225 * this.L.build, -0.055, 0.075), eR: V(-0.6, -0.35, -0.8), eL: V(0.6, -0.35, -0.8),
      lean: 0, twist: Math.sin(t * 0.4 + s) * 0.03, headPitch: Math.sin(t * 0.6 + s) * 0.03, headYaw: Math.sin(t * 0.33 + s * 2) * 0.16,
    };
    const talk = this.talking;
    const g1 = Math.sin(t * 2.6 + s) * 0.5 + Math.sin(t * 4.1 + s * 3) * 0.5;
    const g2 = Math.sin(t * 2.1 + s * 5) * 0.5 + Math.sin(t * 3.7 + s) * 0.5;
    let fast = 5;
    let busy = true;
    switch (this.act) {
      case 'hammer': {
        const ph = (t * 1.15 + s) % 1;
        const up = ph < 0.62 ? smooth(0, 0.62, ph) : 1 - smooth(0.62, 0.74, ph);
        if (ph > 0.72 && this.hitPh <= 0.72 && talk < 0.3) this.onHit();
        this.hitPh = ph;
        const k = talk > 0.3 ? 0.12 : up;
        T.R.set(-0.15 - k * 0.08, 0.27 + k * 0.28, 0.4 - k * 0.12);
        T.L.set(0.05, 0.2, 0.42);
        T.eR.set(-1, -0.4, -0.3);
        T.lean = 0.1;
        T.headPitch = talk > 0.3 ? 0 : 0.3;
        T.headYaw = 0;
        fast = 24;
        break;
      }
      case 'saz':
        T.R.set(-0.1 + Math.sin(t * 9.2) * 0.02, 0.15 + Math.sin(t * 9.2) * 0.035, 0.23);
        T.L.set(0.4 + Math.sin(t * 1.3) * 0.05, 0.33 + Math.sin(t * 1.3) * 0.02, 0.2);
        T.eR.set(-1, -0.1, -0.2);
        T.eL.set(0.7, -1, -0.1);
        T.headPitch = 0.22 + Math.sin(t * 1.15) * 0.06;
        T.headYaw = 0.25;
        T.twist += Math.sin(t * 1.15) * 0.04;
        fast = 18;
        break;
      case 'mey':
        if (talk > 0.3) {
          busy = false;
          break;
        }
        T.R.set(-0.025, 0.4, 0.27 + Math.sin(t * 5.1) * 0.004);
        T.L.set(0.03, 0.475, 0.225 + Math.sin(t * 6.3) * 0.004);
        T.eR.set(-1, -0.7, 0);
        T.eL.set(1, -0.7, 0);
        T.headPitch = 0.14 + Math.sin(t * 0.9) * 0.05;
        T.lean = 0.04 + Math.sin(t * 0.9) * 0.03;
        break;
      case 'hoe': {
        const k = talk > 0.3 ? 0 : Math.sin(t * 1.9);
        T.R.set(-0.05, 0.12 + k * 0.05, 0.32);
        T.L.set(0.06, 0.36 + k * 0.05, 0.3);
        T.lean = 0.06 + k * 0.05;
        break;
      }
      case 'tray':
        T.R.set(-0.17, 0.17, 0.3);
        T.L.set(0.17, 0.17, 0.3);
        break;
      case 'toss':
        T.R.set(-0.1, 0.93, 0.2);
        T.L.set(0.1, 0.93, 0.2);
        T.headPitch = -0.5;
        fast = 9;
        break;
      case 'wave':
        T.R.set(-0.3 + Math.sin(t * 7) * 0.09, 0.9, 0.08);
        T.headPitch = -0.3;
        fast = 12;
        break;
      case 'hold':
        T.R.set(-0.055, 0.25, 0.25);
        T.L.set(0.055, 0.25, 0.25);
        T.headPitch = 0.24;
        break;
      case 'read': // kâğıdı iki yanından tutar, satırları izler
        T.R.set(-0.094, 0.3, 0.285);
        T.L.set(0.094, 0.3, 0.285);
        T.eR.set(-0.8, -0.75, -0.2);
        T.eL.set(0.8, -0.75, -0.2);
        T.headPitch = 0.36 + 0.05 * (((t * 0.13 + s) % 1) - 0.5);
        T.headYaw = 0.05 * Math.sin(t * 1.9);
        T.twist = 0;
        break;
      case 'pole': // kürek: eller kabzanın bu karedeki yerine gider
        if (this.grip) {
          T.R.copy(this.grip.R);
          T.L.copy(this.grip.L);
          T.lean = this.grip.lean;
          T.twist = this.grip.twist;
          T.eR.set(-0.75, -0.6, -0.2);
          T.eL.set(0.75, -0.6, -0.2);
          fast = 60;
        }
        break;
      case 'sing': // el kulakta: dengbêj duruşu
        T.R.set(-0.125, 0.665, 0.045);
        T.eR.set(-1, -0.45, 0.35);
        T.headPitch = -0.16 + Math.sin(t * 0.8) * 0.05;
        T.headYaw = Math.sin(t * 0.5) * 0.12;
        break;
      case 'point':
        T.R.set(-0.3, 0.52, 0.5);
        break;
      default:
        busy = false;
        if (this.act === 'sad') {
          T.headPitch = 0.42;
          T.lean = 0.08;
        }
    }
    if (talk > 0.01 && !busy) {
      T.R.lerp(V(-0.17 + g2 * 0.06, 0.25 + g1 * 0.07, 0.3), talk);
      T.L.lerp(V(0.19 + g1 * 0.03, 0.14 + g2 * 0.05, 0.27), talk * 0.7);
    }
    if (this.reed && !oku) {
      const up = this.act === 'mey' && talk <= 0.3;
      if (up !== this.reedUp) {
        this.reedUp = up;
        const k = up ? this.reed.up : this.reed.down;
        k.to.add(this.reed.o);
        this.reed.o.position.set(k.p[0], k.p[1], k.p[2]);
        this.reed.o.rotation.set(k.p[3], k.p[4], k.p[5]);
      }
      if (!up) T.L.set(0.1, 0.14, 0.3);
    }
    T.headPitch += g1 * 0.05 * talk;
    T.headYaw += g2 * 0.06 * talk;
    const kf = 1 - Math.exp(-fast * dt);
    for (const k of ['R', 'L', 'eR', 'eL'] as const) p[k].lerp(T[k], kf);
    for (const k of ['lean', 'twist', 'headPitch', 'headYaw'] as const) p[k] = damp(p[k], T[k], 5, dt);
    const stoop = this.L.stoop ?? 0;
    this.spine.rotation.set(stoop + p.lean + br * 0.008, p.twist, 0);
    this.spine.scale.set(1 + br * 0.004, 1, 1 + br * 0.012);
    // [0]: −x tarafı = kişinin sağı (yüzü +z'ye dönük)
    this.reach(0, p.R, p.eR);
    this.reach(1, p.L, p.eL);
    // baş: ilgilendiği şeye döner
    let hy = p.headYaw;
    let hp = p.headPitch - stoop * 0.8;
    let gy = Math.sin(t * 0.7 + s) > 0.6 ? 0.18 : 0;
    let gp = 0;
    if (oku) {
      gp = 0.3;
      gy = 0.1 * Math.sin(t * 1.9);
    } else if (this.look) {
      const w = this.neck.parent!.worldToLocal(this.look.clone()).sub(this.neck.position);
      const yaw = clamp(wrapPi(Math.atan2(w.x, w.z)), -1.15, 1.15);
      const pit = clamp(-Math.atan2(w.y - 0.1, Math.hypot(w.x, w.z)), -0.75, 0.6);
      hy = yaw * 0.72 + p.headYaw * 0.2;
      hp = pit * 0.5 + p.headPitch * 0.2;
      gy = clamp(yaw - this.hy, -0.5, 0.5);
      gp = clamp(pit - this.hp, -0.4, 0.4);
    }
    this.hy = damp(this.hy, hy, 4.5, dt);
    this.hp = damp(this.hp, hp, 4.5, dt);
    this.neck.rotation.set(this.hp, this.hy, Math.sin(t * 0.5 + s) * 0.03, 'YXZ');
    for (const b of this.braid) b.rotation.set(-this.hp * 0.7 + Math.sin(t * 1.4 + b.position.x * 20) * 0.04, 0, Math.sin(t * 1.1 + b.position.x * 30) * 0.05);
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 1.8 + ((Math.sin(t * 91 + s) + 1) / 2) * 3.6;
    const sh = this.blink < 0 ? 0.12 : 1;
    for (const e of this.eyes) {
      e.scale.y = damp(e.scale.y, sh, 40, dt);
      e.rotation.y = damp(e.rotation.y, gy, 16, dt);
      e.rotation.x = damp(e.rotation.x, gp, 16, dt);
    }
  }
  /** İki kemikli ters kinematik: el hedefe, dirsek `pole` yönüne. */
  private reach(i: number, target: THREE.Vector3, pole: THREE.Vector3) {
    const S = this.sh[i].position;
    const a = 0.262;
    const b = 0.3;
    const d = target.clone().sub(S);
    const l = clamp(d.length(), 0.08, a + b - 0.004);
    d.normalize();
    const u = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const cosA = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1);
    const up = d.clone().multiplyScalar(cosA).addScaledVector(u, Math.sqrt(1 - cosA * cosA));
    const fore = d.clone().multiplyScalar(l).addScaledVector(up, -a).normalize();
    const Y = up.clone().negate();
    const Z = fore.clone().addScaledVector(up, -fore.dot(up));
    if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1);
    Z.normalize();
    const X = V().crossVectors(Y, Z);
    this.sh[i].quaternion.setFromRotationMatrix(this.mm.makeBasis(X, Y, Z));
    this.el[i].rotation.set(-Math.acos(clamp(fore.dot(up), -1, 1)), 0, 0);
  }
  private mm = new THREE.Matrix4();
}

/** Stüdyo girişi */
export function studio(kind: string, t: number, equip?: (p: Person) => void) {
  const p = new Person(kind as PersonId);
  equip?.(p);
  const act: Partial<Record<PersonId, Act>> = { hanna: 'hammer', mirza: 'sing', bekir: 'mey', havva: 'hoe', gulistan: 'tray', zelal: 'hold', haydar: 'pole' };
  p.act = act[kind as PersonId] ?? 'idle';
  for (let i = 0; i < 90; i++) p.update(1 / 30, t + i / 30);
  return p;
}
