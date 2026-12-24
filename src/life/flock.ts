import * as THREE from 'three';
import { Rng, clamp, damp, lerp, smooth } from '../core/math';
import { applyWorld, depthMaterial } from '../render/materials';
import { LAYER } from '../render/shared';
import type { Air } from '../bird/flight';

/** Tür/renk: gölgelendiricideki palet sırası. */
export const TONE = { boz: 0, beyaz: 1, kahve: 2, saksagan: 3, sahin: 4, siyah: 5 } as const;

/** `far` uzaktaki kuşlar için: aynı veriler, dörtte bir üçgen */
function birdGeometry(far = false) {
  const pos: number[] = [];
  const nor: number[] = [];
  const dat: number[] = []; // x: bölüm (0 gövde 1 kanat 2 kuyruk), y: açıklık 0..1, z: veter 0..1, w: yan
  const idx: number[] = [];
  const sides = far ? 4 : 8;
  const full: [number, number, number, number][] = [
    [-0.185, 0.038, 0.002, 0.002], [-0.165, 0.042, 0.007, 0.007], [-0.15, 0.046, 0.019, 0.019], [-0.13, 0.044, 0.021, 0.021], [-0.11, 0.032, 0.0215, 0.023], [-0.08, 0.012, 0.034, 0.036],
    [-0.035, 0, 0.046, 0.048], [0.01, 0.001, 0.044, 0.044], [0.06, 0.006, 0.032, 0.029], [0.105, 0.01, 0.018, 0.013], [0.13, 0.011, 0.012, 0.005],
  ];
  const prof = far ? [0, 3, 6, 10].map((i) => full[i]) : full;
  prof.forEach(([z, y, rx, ry], i) => {
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      pos.push(Math.sin(a) * rx, y + Math.cos(a) * ry, z);
      const nz = i === 0 ? -1 : i === prof.length - 1 ? 0.6 : ((prof[i - 1][2] - prof[i + 1][2]) / (prof[i + 1][0] - prof[i - 1][0])) * 0.8;
      const n = new THREE.Vector3(Math.sin(a), Math.cos(a), nz).normalize();
      nor.push(n.x, n.y, n.z);
      dat.push(0, s / sides, far ? [0, 0.3, 0.6, 1][i] : i / (prof.length - 1), 0);
      if (i && s) {
        const k = i * (sides + 1) + s;
        const j = k - sides - 1;
        idx.push(j - 1, j, k - 1, j, k, k - 1);
      }
    }
  });
  // kanat: açıklık boyunca 5 dilim, veter boyunca 2
  const span: [number, number, number][] = [[0.03, -0.062, 0.075], [0.1, -0.078, 0.062], [0.175, -0.088, 0.052], [0.25, -0.066, 0.066], [0.33, -0.02, 0.075], [0.4, 0.05, 0.085]];
  const chord = far ? [0, 2, 3, 5].map((i) => span[i]) : span;
  const cuts = far ? 1 : 2;
  for (const side of [1, -1]) {
    const b = pos.length / 3;
    chord.forEach(([x, z0, z1], i) => {
      for (let c = 0; c <= cuts; c++) {
        const t = c / cuts;
        pos.push(side * x, 0.02 + (c === 0 ? 0 : 0.004 * (1 - t)), lerp(z0, z1, t));
        nor.push(0, 1, 0);
        dat.push(1, far ? [0, 0.4, 0.6, 1][i] : i / (chord.length - 1), t, side);
        if (i && c) {
          const w = cuts + 1;
          const k = b + i * w + c;
          if (side > 0) idx.push(k - w - 1, k - w, k - 1, k - w, k, k - 1);
          else idx.push(k - w - 1, k - 1, k - w, k - w, k - 1, k);
        }
      }
    });
  }
  const b = pos.length / 3;
  for (const [x, z] of [[-0.016, 0.09], [0.016, 0.09], [-0.05, 0.215], [0.05, 0.215]]) {
    pos.push(x, 0.012, z);
    nor.push(0, 1, 0);
    dat.push(2, x > 0 ? 1 : 0, z > 0.15 ? 1 : 0, 0);
  }
  idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aDat', new THREE.Float32BufferAttribute(dat, 4));
  g.setIndex(idx);
  return g;
}

const VERT = `vD=aDat; vS=aS; {
  float ph=aS.x*6.2831853, fl=aS.y, fo=aS.z;
  if(aDat.x>0.5&&aDat.x<1.5){ float sd=aDat.w; float r=abs(transformed.x)-0.03; float in1=min(r,0.145), out1=max(r-0.145,0.0);
    float a1=(0.12*(1.0-fo)+sin(ph+0.35*sin(ph))*0.95*fl)*(1.0-fo)-fo*1.05; float a2=a1*0.45+sin(ph-0.8)*0.75*fl*(1.0-fo)-fo*1.05;
    float shut=1.0-fo*0.80; float zz=transformed.z+fo*(0.02+r*0.42);
    transformed=vec3(sd*(0.03+cos(a1)*in1*shut+cos(a2)*out1*shut),0.02+sin(a1)*in1*shut+sin(a2)*out1*shut,zz);
    vec3 n=normalize(vec3(-sd*sin(mix(a1,a2,step(0.001,out1))),cos(a1),0.0)); vN2=n; } else vN2=normal; }`;
const VPARS = 'attribute vec4 aDat; attribute vec4 aS; varying vec4 vD; varying vec4 vS; varying vec3 vN2;';

export type Mode = 'free' | 'follow' | 'perch' | 'solo';
export interface Boid {
  p: THREE.Vector3;
  v: THREE.Vector3;
  seed: number;
  tone: number;
  scale: number;
  mode: Mode;
  phase: number;
  flap: number;
  fold: number;
  yaw: number;
  pitch: number;
  roll: number;
  group: number;
  home: THREE.Vector3;
  slot: THREE.Vector3;
  t: number;
  hidden: boolean;
  /** Ayrıntılı modelle çiziliyor: sürü çizimine girmez */
  own?: boolean;
  /** Evcil: yanından geçilince ürkmez */
  tame?: boolean;
}
export interface Group {
  center: THREE.Vector3;
  /** sürünün dolaştığı elipsoid */
  radius: THREE.Vector3;
  speed: number;
  spin: number;
  drift?: (t: number, out: THREE.Vector3) => void;
}

/** Sürüler: güvercin, kırlangıç gibi uzak kuşlar, şahin ve saksağan tek bir örneklemeli çizimde. */
export class Flock {
  /** Yakındakiler ayrıntılı ve gölgeli, uzaktakiler seyrek örgülü */
  readonly mesh: THREE.InstancedMesh;
  readonly far: THREE.InstancedMesh;
  readonly birds: Boid[] = [];
  readonly groups: Group[] = [];
  private s: THREE.InstancedBufferAttribute;
  private sFar: THREE.InstancedBufferAttribute;
  private rng = new Rng(808);
  leader = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, active: false };
  /** Tünekteki kuşlar ürkünce çağrılır (ses için) */
  onScare: (p: THREE.Vector3, n: number) => void = () => {};
  private scareCool = 0;
  /** Takipçilerin kuş çevresinde ağır ağır burgulanması (rad/sn) */
  swirl = 0;

  constructor(readonly max: number, private air: Air) {
    const NEAR_MAX = Math.min(max, 900);
    const attr = (geo: THREE.BufferGeometry, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aS', a);
      return a;
    };
    const g = birdGeometry();
    const gf = birdGeometry(true);
    this.s = attr(g, NEAR_MAX);
    this.sFar = attr(gf, max);
    const m = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), {
      key: 'flock',
      vertexPars: VPARS,
      vertex: VERT,
      fragPars: 'varying vec4 vD; varying vec4 vS; varying vec3 vN2;',
      surface: `
        int tn=int(floor(vS.w)); float rr=fract(vS.w); vec3 c; float part=vD.x; float sp=vD.y, ch=vD.z;
        vec3 base=tn==1?vec3(0.62,0.62,0.60):tn==2?vec3(0.24,0.13,0.085):tn==3?vec3(0.012,0.016,0.024):tn==4?vec3(0.17,0.105,0.062):tn==5?vec3(0.018,0.018,0.022):vec3(0.15,0.172,0.212);
        c=base*(0.82+0.36*rr);
        if(part<0.5){ if(tn==0||tn==2){ float nk=smoothstep(0.36,0.46,ch)*0.0+smoothstep(0.62,0.38,ch); c=mix(c,tn==0?vec3(0.045,0.075,0.075):vec3(0.10,0.05,0.045),nk); c=mix(c,vec3(0.02),step(ch,0.08)); if(ch>0.75) c=mix(c,vec3(0.32,0.34,0.36),0.6); }
          if(tn==3){ float bel=smoothstep(0.35,0.5,abs(vD.y-0.5)<0.28?0.6:0.0); c=mix(c,vec3(0.62),bel*step(0.5,ch)*step(ch,0.9)); }
          if(tn==4){ c=mix(c,vec3(0.42,0.33,0.22),step(abs(vD.y-0.5),0.26)*0.7*(0.6+0.4*step(0.5,fract(ch*14.0)))); } }
        else if(part<1.5){ float fe=0.86+0.14*sin(sp*85.0+ch*3.0); c*=fe; if(tn==0){ float bar=smoothstep(0.60,0.66,ch)*(1.0-smoothstep(0.80,0.86,ch))*(1.0-smoothstep(0.50,0.56,sp)); c=mix(c,vec3(0.018),bar); c=mix(c,vec3(0.035,0.038,0.046),smoothstep(0.52,0.85,sp)*0.9); }
          if(tn==3) c=mix(c,vec3(0.66),smoothstep(0.58,0.66,sp)*(1.0-smoothstep(0.90,0.96,sp))*step(0.3,ch)); if(tn==3) c=mix(c,vec3(0.01,0.05,0.12),(1.0-smoothstep(0.4,0.6,sp))*0.6);
          if(tn==4){ c*=0.75+0.35*step(0.5,fract(ch*5.0+sp*2.0)); c=mix(c,vec3(0.03,0.022,0.016),smoothstep(0.8,1.0,sp)); }
          if(!gl_FrontFacing) c=mix(c,tn==4?vec3(0.38,0.30,0.21):tn==5?c:vec3(0.38,0.40,0.42),tn==1||tn==3?0.0:0.6); }
        else { if(tn==0) c=mix(c,vec3(0.018),smoothstep(0.62,0.72,ch)); if(tn==4) c*=0.7+0.4*step(0.5,fract(ch*4.0)); if(tn==3) c=vec3(0.008,0.03,0.035); }
        if(tn==5) roughnessFactor=0.96; // karga ve kırlangıç: eğik bakışta gök yansıması siyahı ağartmasın
        diffuseColor.rgb=c;`,
      translucency: 0.25,
    });
    const mk = (geo: THREE.BufferGeometry, n: number) => {
      const im = new THREE.InstancedMesh(geo, m, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.layers.enable(LAYER.REFLECT);
      im.count = 0;
      return im;
    };
    this.mesh = mk(g, NEAR_MAX);
    this.far = mk(gf, max);
    this.mesh.userData.depth = depthMaterial({ side: THREE.DoubleSide, vertexPars: VPARS, vertex: VERT, key: 'flock' });
    this.mesh.layers.enable(LAYER.SHADOW_NEAR);
    this.mesh.layers.enable(LAYER.SHADOW_MID);
  }

  add(p: THREE.Vector3, o: Partial<Boid> = {}, r = this.rng): Boid {
    const b: Boid = {
      p: p.clone(), v: new THREE.Vector3(r.gauss(), 0, r.gauss()).multiplyScalar(6), seed: r.next(), tone: r.chance(0.12) ? TONE.beyaz : r.chance(0.14) ? TONE.kahve : TONE.boz, scale: r.range(1.35, 1.6), mode: 'free', phase: r.next(), flap: 0, fold: 0,
      yaw: r.range(0, 6.28), pitch: 0, roll: 0, group: 0, home: p.clone(), slot: new THREE.Vector3((r.chance(0.5) ? 1 : -1) * (2.1 + Math.abs(r.gauss()) * 3.4), r.gauss() * 1.5 + 0.5, r.range(-8.5, 4.5)), t: r.range(0, 10), hidden: false, ...o,
    };
    this.birds.push(b);
    return b;
  }
  group(g: Group) {
    this.groups.push(g);
    return this.groups.length - 1;
  }
  remove(f: (b: Boid) => boolean) {
    for (let i = this.birds.length - 1; i >= 0; i--) if (f(this.birds[i])) this.birds.splice(i, 1);
  }
  get following() {
    let n = 0;
    for (const b of this.birds) if (b.mode === 'follow') n++;
    return n;
  }

  private d = new THREE.Vector3();
  private acc = new THREE.Vector3();
  update(dt: number, t: number) {
    const L = this.leader;
    const sy = Math.sin(L.yaw);
    const cy = Math.cos(L.yaw);
    this.scareCool -= dt;
    let scared = 0;
    const sp = new THREE.Vector3();
    const lv = L.vel.length();
    for (const g of this.groups) g.drift?.(t, g.center);
    for (const b of this.birds) {
      if (b.mode === 'solo' || b.hidden) continue;
      b.t += dt;
      if (b.mode === 'perch') {
        b.fold = damp(b.fold, 1, 6, dt);
        b.flap = 0;
        b.phase = 0;
        b.pitch = 0.25 + (Math.sin(b.t * 0.9 + b.seed * 40) > 0.93 ? -0.7 : 0);
        b.roll = 0;
        const dx = b.p.x - L.pos.x;
        const dz = b.p.z - L.pos.z;
        const dd = dx * dx + dz * dz;
        if (!b.tame && dd < 90 && Math.abs(b.p.y - L.pos.y) < 7 && lv > 7 && L.active) {
          b.mode = 'free';
          b.t = -4 - b.seed * 7; // bu süre dolunca yuvaya döner
          const k = 1 / Math.max(0.5, Math.sqrt(dd));
          b.v.set(dx * k * 5 + L.vel.x * 0.35, 5 + b.seed * 3, dz * k * 5 + L.vel.z * 0.35);
          b.group = -1;
          scared++;
          sp.copy(b.p);
        }
        continue;
      }
      b.fold = damp(b.fold, 0, 12, dt);
      const w = this.d;
      let vmax = 17;
      let k = 1.5;
      if (b.mode === 'follow') {
        const s = b.slot;
        const br = 1 + 0.35 * Math.sin(t * 0.7 + b.seed * 20);
        const lx = s.x * br + Math.sin(t * 1.1 + b.seed * 50) * 0.8;
        const lz = s.z + Math.sin(t * 0.8 + b.seed * 30) * 1.2;
        if (L.active) {
          let ly = s.y;
          let lxx = lx;
          if (this.swirl) {
            const a = Math.sin(t * this.swirl + b.seed * 0.9) * 0.9;
            lxx = lx * Math.cos(a) - s.y * 1.6 * Math.sin(a);
            ly = lx * Math.sin(a) * 0.62 + s.y * Math.cos(a);
          }
          w.set(L.pos.x + cy * lxx - sy * lz, L.pos.y + ly + Math.sin(t * 1.3 + b.seed * 70) * 0.5, L.pos.z + sy * lxx + cy * lz);
        } else {
          // öncü konmuş: çevresinde dönerek bekle
          const a = t * 0.8 + b.seed * 6.28;
          const R = 11 + b.seed * 9 + Math.abs(s.x);
          w.set(L.pos.x + Math.cos(a) * R, L.pos.y + 7 + s.y * 1.6, L.pos.z + Math.sin(a) * R);
        }
        vmax = Math.max(18, lv * 1.3 + 9);
        k = 2.4;
      } else if (b.group >= 0 && this.groups[b.group]) {
        const g = this.groups[b.group];
        const a = b.seed * 6.283 + t * g.spin * (0.75 + 0.5 * ((b.seed * 7.3) % 1));
        const rr = 0.55 + 0.45 * Math.sin(t * 0.31 + b.seed * 37);
        w.set(g.center.x + Math.cos(a) * g.radius.x * rr, g.center.y + Math.sin(t * 0.43 + b.seed * 61) * g.radius.y, g.center.z + Math.sin(a) * g.radius.z * rr);
        vmax = g.speed * 1.3;
      } else {
        // ürkmüş: havada bir tur atıp yuvaya
        const back = b.t > 0;
        const a = t * 0.9 + b.seed * 6.28;
        w.copy(b.home);
        if (!back) w.add(new THREE.Vector3(Math.cos(a) * 16, 9 + b.seed * 6, Math.sin(a) * 16));
        const d2 = b.p.distanceToSquared(b.home);
        if (back) {
          vmax = clamp(Math.sqrt(d2) * 1.6, 1.5, 14);
          k = 3;
          if (d2 < 0.12) {
            b.mode = 'perch';
            b.p.copy(b.home);
            b.v.set(0, 0, 0);
            continue;
          }
        }
      }
      const a = this.acc.copy(w).sub(b.p).multiplyScalar(k);
      if (b.mode === 'follow' && L.active) a.add(L.vel);
      const al = a.length();
      if (al > vmax) a.multiplyScalar(vmax / al);
      a.sub(b.v).multiplyScalar(b.mode === 'follow' ? 3.2 : 1.6);
      const m = a.length();
      const am = b.mode === 'follow' ? 46 : 20;
      if (m > am) a.multiplyScalar(am / m);
      b.v.addScaledVector(a, dt);
      // asgari hava hızı: sürü askıda kalmaz
      const v = b.v.length();
      if (v < 5 && !(b.t > 0 && b.group < 0)) b.v.multiplyScalar(1 + (5 - v) * 0.12);
      b.p.addScaledVector(b.v, dt);
      if (b.mode === 'follow' || b.group < 0) {
        const fl = this.air.floorAt(b.p.x, b.p.y + 1, b.p.z) + 0.25;
        if (b.p.y < fl) {
          b.p.y = damp(b.p.y, fl, 14, dt);
          b.v.y = Math.max(b.v.y, 1);
        }
      }
      const hv = Math.hypot(b.v.x, b.v.z);
      const yaw = hv > 0.4 ? Math.atan2(b.v.x, -b.v.z) : b.yaw;
      let dy = yaw - b.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      b.yaw += dy * (1 - Math.exp(-9 * dt));
      b.roll = damp(b.roll, clamp((dy / Math.max(dt, 0.004)) * 0.09 + (a.x * Math.cos(b.yaw) + a.z * Math.sin(b.yaw)) * 0.035, -1.1, 1.1), 7, dt);
      b.pitch = damp(b.pitch, Math.atan2(b.v.y, Math.max(hv, 2)) * 0.8, 7, dt);
      const want = clamp(0.35 + b.v.y * 0.12 + a.length() * 0.02 + (Math.sin(t * 0.6 + b.seed * 30) > 0.35 ? 0.35 : -0.25), 0, 1);
      b.flap = damp(b.flap, want, 5, dt);
      b.phase += dt * (5.2 + b.seed * 1.4) * smooth(0, 0.1, b.flap);
    }
    if (scared && this.scareCool <= 0) {
      this.scareCool = 0.25;
      this.onScare(sp, scared);
    }
    this.write();
  }
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private E = new THREE.Euler(0, 0, 0, 'YXZ');
  private S = new THREE.Vector3();
  /** Ayrıntı bu noktaya göre seçilir (kamera) */
  readonly eye = new THREE.Vector3();
  /** Son karede yer kalmadığı için çizilmeyen kuş sayısı; hep 0 olmalı */
  tasan = 0;
  private write() {
    let n = 0;
    let f = 0;
    this.tasan = 0;
    const cap = this.mesh.instanceMatrix.count;
    for (const b of this.birds) {
      if (b.hidden || b.own) continue;
      if (n + f >= this.max) {
        this.tasan++;
        continue;
      }
      const near = n < cap && b.p.distanceToSquared(this.eye) < 2700;
      const i = near ? n++ : f++;
      this.E.set(b.pitch, -b.yaw, -b.roll);
      this.M.compose(b.p, this.Q.setFromEuler(this.E), this.S.setScalar(b.scale));
      (near ? this.mesh : this.far).setMatrixAt(i, this.M);
      (near ? this.s : this.sFar).setXYZW(i, b.phase % 1, b.flap, b.fold, b.tone + 0.05 + b.seed * 0.9);
    }
    this.mesh.count = n;
    this.far.count = f;
    this.mesh.instanceMatrix.needsUpdate = this.s.needsUpdate = n > 0;
    this.far.instanceMatrix.needsUpdate = this.sFar.needsUpdate = f > 0;
  }
}
