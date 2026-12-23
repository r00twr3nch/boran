import * as THREE from 'three';
import { clamp, fbm2, lerp, noise2, ridge2, sat, smooth } from '../core/math';
import { RESERVED, RIVER_F, WATER_Y, cityDist, edgeDist, hevselMask, riverAt, roadDist } from './layout';
import { applyWorld } from '../render/materials';
import { LAYER, U } from '../render/shared';
import type { SurfaceTextures } from '../render/textures';
import { DETAIL_SIZE, GLSL_DETAIL, TEX, TEX_SIZE } from '../render/textures';

export const REGION = { x0: -1000, z0: -1100, x1: 1300, z1: 1900, step: 4 };
const NX = (REGION.x1 - REGION.x0) / REGION.step + 1;
const NZ = (REGION.z1 - REGION.z0) / REGION.step + 1;

function plateau(x: number, z: number) {
  const c = cityDist(x, z);
  const calm = smooth(-160, 10, c);
  const base = (fbm2(x * 0.0021 + 5, z * 0.0021 + 9, 4) - 0.5) * 26 + (fbm2(x * 0.012, z * 0.012, 3) - 0.5) * 3;
  const inner = (px: number, pz: number) => (fbm2(px * 0.004, pz * 0.004, 2) - 0.5) * 2 - pz * 0.003;
  let c2 = inner(x, z);
  // Anıtların oturduğu düzlükler
  if (c > 0)
    for (const r of RESERVED) {
      const d = Math.max(Math.abs(x - r.x) - r.hx, Math.abs(z - r.z) - r.hz);
      if (d < 12) c2 = lerp(c2, inner(r.x, r.z), smooth(12, 1, d));
    }
  return lerp(base - 1, c2, calm);
}

/** Ham yükseklik fonksiyonu — yalnız pişirme sırasında çağrılır. */
export function rawHeight(x: number, z: number): number {
  const e = edgeDist(x, z);
  const r = riverAt(x, z);
  const n = fbm2(x * 0.018 + 3, z * 0.018 - 7, 4) - 0.5;
  let h = plateau(x, z);
  // Batı yamaç: şehrin doğusunda dik bazalt falez, güneyde yumuşayan bayır
  const steep = smooth(520, 200, z) * smooth(-1000, -520, z);
  const width = lerp(120, 44, steep);
  const t = sat((e + n * 16 - 4) / width);
  const cliff = lerp(smooth(0, 1, t), Math.pow(smooth(0, 1, t), 0.7), steep);
  // Vadi tabanı: basamaklı bahçe setleri
  const toRiver = sat((r.d - r.w) / 150);
  const terr = toRiver * 7;
  const stepT = Math.floor(terr) + smooth(0.72, 1, terr - Math.floor(terr));
  let floor = WATER_Y + 1.6 + stepT * 0.85 + n * 1.6;
  // Doğu yakası: nehirden sonra ağır ağır yükselir
  const east = e > 0 ? smooth(60, 620, r.d - r.w) * (riverSide(x, z, r.t) > 0 ? 1 : 0) : 0;
  floor += east * (34 + (ridge2(x * 0.0022, z * 0.0022, 4) - 0.4) * 46);
  h = lerp(h, floor, cliff);
  // Kırklar Dağı
  const kd = Math.hypot((x - 96) / 1.15, z - 1236);
  h += smooth(210, 0, kd) * (46 + n * 14) * smooth(r.w + 6, r.w + 70, r.d);
  // Nehir yatağı
  const bank = smooth(r.w + 14, r.w - 6, r.d);
  const bed = WATER_Y - 0.6 - 2.6 * smooth(r.w, r.w * 0.35, r.d) + (noise2(x * 0.03, z * 0.03) - 0.42) * 2.4 * smooth(r.w * 0.2, r.w * 0.8, r.d);
  h = lerp(h, bed, bank);
  // Uzak sırtlar
  const far = smooth(1300, 5200, Math.hypot(x, z - 200));
  h += far * (ridge2(x * 0.00042 + 2, z * 0.00042 + 5, 5) - 0.32) * 260 * smooth(120, 900, r.d);
  // Batıda Karacadağ
  h += 210 * Math.exp(-(((x + 7200) / 2600) ** 2) - ((z + 200) / 2600) ** 2);
  return h;
}
/** Nehrin hangi yakası: + doğu. */
function riverSide(x: number, z: number, t: number) {
  const i = Math.min(RIVER_F.length - 2, Math.floor(t));
  const a = RIVER_F[i];
  const b = RIVER_F[i + 1];
  return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0 ? 1 : -1;
}

export class Terrain {
  readonly h = new Float32Array(NX * NZ);
  readonly heightTex: THREE.DataTexture;
  readonly group = new THREE.Group();
  /** Bölge maskeleri (r: Hevsel, g: çakıl, b: yol/toprak, a: şehir) */
  readonly mask = new Uint8Array(NX * NZ * 4);
  readonly maskTex: THREE.DataTexture;

  static async create(tick: (f: number) => Promise<void>) {
    const t = new Terrain();
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const x = REGION.x0 + i * REGION.step;
        const z = REGION.z0 + j * REGION.step;
        const k = j * NX + i;
        t.h[k] = rawHeight(x, z);
        const e = edgeDist(x, z);
        const r = riverAt(x, z);
        const road = roadDist(x, z);
        const c = cityDist(x, z);
        const jit = (noise2(x * 0.06, z * 0.06) - 0.5) * 12;
        t.mask[k * 4] = 255 * hevselMask(x, z, e + jit, r.d + jit, r.w);
        t.mask[k * 4 + 1] = 255 * smooth(r.w + 20 + jit * 1.4, r.w + 3 + jit, r.d);
        t.mask[k * 4 + 2] = 255 * Math.max(smooth(2.6, -0.6, road), smooth(-13, -5, c) * smooth(16, 8, c) * 0.9);
        t.mask[k * 4 + 3] = 255 * smooth(4, 9, c);
      }
      if (j % 40 === 0) await tick(j / NZ);
    }
    (t.heightTex.image as { data: Float32Array }).data = t.h;
    t.heightTex.needsUpdate = true;
    t.maskTex.needsUpdate = true;
    return t;
  }
  private constructor() {
    const mk = (d: Float32Array | Uint8Array, f: THREE.PixelFormat, ty: THREE.TextureDataType) => {
      const t = new THREE.DataTexture(d as Float32Array<ArrayBuffer>, NX, NZ, f, ty);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      return t;
    };
    this.heightTex = mk(this.h, THREE.RedFormat, THREE.FloatType);
    this.maskTex = mk(this.mask, THREE.RGBAFormat, THREE.UnsignedByteType);
  }

  height(x: number, z: number): number {
    const fx = (x - REGION.x0) / REGION.step;
    const fz = (z - REGION.z0) / REGION.step;
    if (fx < 0 || fz < 0 || fx >= NX - 1 || fz >= NZ - 1) return rawHeight(x, z);
    const i = fx | 0;
    const j = fz | 0;
    const u = fx - i;
    const v = fz - j;
    const k = j * NX + i;
    const h = this.h;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + NX] * (1 - u) + h[k + NX + 1] * u) * v;
  }
  maskAt(x: number, z: number, ch: 0 | 1 | 2 | 3) {
    const i = clamp(Math.round((x - REGION.x0) / REGION.step), 0, NX - 1);
    const j = clamp(Math.round((z - REGION.z0) / REGION.step), 0, NZ - 1);
    return this.mask[(j * NX + i) * 4 + ch] / 255;
  }
  slope(x: number, z: number) {
    const d = 3;
    return Math.hypot(this.height(x + d, z) - this.height(x - d, z), this.height(x, z + d) - this.height(x, z - d)) / (2 * d);
  }

  build(tex: SurfaceTextures) {
    const mat = terrainMaterial(tex, this.maskTex);
    const S = 8;
    const CH = 48; // parça başına hücre
    const W = CH * S;
    for (let cz = REGION.z0; cz < REGION.z1 - 8; cz += W)
      for (let cx = REGION.x0; cx < REGION.x1 - 8; cx += W) {
        const nx = Math.min(CH, Math.floor((REGION.x1 - cx) / S));
        const nz = Math.min(CH, Math.floor((REGION.z1 - cz) / S));
        this.add(this.grid(cx, cz, nx, nz, S, 0), mat, true);
      }
    // Uzak halka
    const F = 125;
    const R = 9000;
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    const n = (R * 2) / F;
    const at = new Int32Array((n + 1) * (n + 1)).fill(-1);
    const vtx = (i: number, j: number) => {
      const k = j * (n + 1) + i;
      if (at[k] >= 0) return at[k];
      const x = -R + i * F;
      const z = -R + 200 + j * F;
      const inn = x > REGION.x0 - 2 && x < REGION.x1 + 2 && z > REGION.z0 - 2 && z < REGION.z1 + 2;
      const y = rawHeight(x, z) - (inn ? 6 : 0);
      const dx = rawHeight(x + 40, z) - rawHeight(x - 40, z);
      const dz = rawHeight(x, z + 40) - rawHeight(x, z - 40);
      const l = Math.hypot(dx, 80, dz);
      pos.push(x, y, z);
      nor.push(-dx / l, 80 / l, -dz / l);
      return (at[k] = pos.length / 3 - 1);
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -R + i * F;
        const z = -R + 200 + j * F;
        if (x > REGION.x0 && x + F < REGION.x1 && z > REGION.z0 && z + F < REGION.z1) continue;
        if (Math.hypot(x, z - 200) > R) continue;
        const a = vtx(i, j);
        const b = vtx(i + 1, j);
        const c = vtx(i, j + 1);
        const d = vtx(i + 1, j + 1);
        idx.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    const m = this.add(g, mat, false);
    m.frustumCulled = false;
  }
  private add(g: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) {
    const m = new THREE.Mesh(g, mat);
    m.layers.enable(LAYER.REFLECT);
    if (cast) {
      m.userData.cast = true;
      // sur eteğinin ve tepelerin gölgesi her kademede olmalı; yoksa kuşun çevresinde aydınlık bir halka gezer
      m.layers.enable(LAYER.SHADOW_NEAR);
      m.layers.enable(LAYER.SHADOW_MID);
      m.layers.enable(LAYER.SHADOW_FAR);
    }
    m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }
  private grid(x0: number, z0: number, nx: number, nz: number, s: number, dy: number) {
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    const nor = new Float32Array(pos.length);
    const idx = new Uint32Array(nx * nz * 6);
    let k = 0;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = x0 + i * s;
        const z = z0 + j * s;
        const dx = this.height(x + 4, z) - this.height(x - 4, z);
        const dz = this.height(x, z + 4) - this.height(x, z - 4);
        const l = Math.hypot(dx, 8, dz);
        pos.set([x, this.height(x, z) + dy, z], k);
        nor.set([-dx / l, 8 / l, -dz / l], k);
        k += 3;
      }
    k = 0;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        idx.set((i + j) % 2 ? [a, c, b, b, c, c + 1] : [a, c, c + 1, a, c + 1, b], k);
        k += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
}

/** Parsel deseni: kuş bakışı tarlaları ayırır. xy: yerel yön, z: kimlik, w: sınır uzaklığı */
export const GLSL_PARCEL = /* glsl */ `
float ph(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec4 parcel(vec2 w, float size){
  vec2 q=w/size; q+=(texture(uNoise,w*0.0016).rg-0.5)*1.1; q=mat2(0.9,-0.436,0.436,0.9)*q; float r=floor(q.y); q.x+=ph(vec2(r,3.0))*3.0; q.x*=0.62+0.75*ph(vec2(r,9.0)); vec2 c=floor(q); vec2 f=fract(q);
  float id=ph(c+0.5); float sp=ph(c+7.5); if(sp>0.55){ float k=0.35+0.3*ph(c+2.5); if(f.y<k){ f.y/=k; id=fract(id+0.37); } else { f.y=(f.y-k)/(1.0-k); id=fract(id+0.71); } }
  vec2 e=min(f,1.0-f); float an=(id>0.5?0.0:1.5708)+0.451; return vec4(cos(an),sin(an),id,min(e.x,e.y)*size); }
`;

function terrainMaterial(tex: SurfaceTextures, mask: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const s = (i: number) => (1 / TEX_SIZE[i]).toFixed(5);
  return applyWorld(m, {
    key: 'terrain',
    uniforms: { tA: { value: tex.albedo }, tN: { value: tex.normal }, tMask: { value: mask } },
    fragPars: /* glsl */ `
      uniform highp sampler2DArray tA; uniform highp sampler2DArray tN; uniform sampler2D tMask;
      ${GLSL_DETAIL}
      ${GLSL_PARCEL}
      vec3 gA; vec4 gN; float gW; float gH;
      void lay(float id, vec2 uv, vec3 tint, float w, vec2 dx, vec2 dy, float k){
        if(w<0.012) return; vec4 a=textureGrad(tA,vec3(uv,id),dx,dy); vec4 n=textureGrad(tN,vec3(uv,id),dx,dy);
        float ww=w*(0.25+a.a*1.5)*w; gA+=a.rgb*tint*ww; gN+=vec4((n.xy*2.0-1.0)*k,n.z,n.w)*ww; gW+=ww; }
    `,
    surface: /* glsl */ `
      {
        vec3 wp=vWPos; vec2 xz=wp.xz; vec2 ddx=dFdx(xz), ddy=dFdy(xz); float dist=length(cameraPosition-wp);
        vec2 muv=(xz-vec2(${REGION.x0}.0,${REGION.z0}.0))/vec2(${(NX - 1) * REGION.step}.0,${(NZ - 1) * REGION.step}.0); 
        vec4 M=texture(tMask,(muv*vec2(${NX - 1}.0,${NZ - 1}.0)+0.5)/vec2(${NX}.0,${NZ}.0)); if(any(lessThan(muv,vec2(0.0)))||any(greaterThan(muv,vec2(1.0)))) M=vec4(0.0);
        vec3 gn=normalize(boranN); float slope=1.0-gn.y; vec4 nz=texture(uNoise,xz*0.011); vec4 nz2=texture(uNoise,xz*0.0017+0.3);
        float rock=smoothstep(0.17,0.34,slope+(nz.g-0.5)*0.22);
        float hev=M.r, grav=M.g, road=M.b, city=M.a;
        gA=vec3(0.0); gN=vec4(0.0); gW=0.0;
        float open=(1.0-rock)*(1.0-grav)*(1.0-road)*(1.0-city);
        // Bozkır tarlaları
        vec4 pc=parcel(xz,150.0); vec4 pg=parcel(xz+37.0,34.0);
        float dry=open*(1.0-hev);
        float wheat=step(0.42,pc.z), green=step(0.93,pc.z);
        vec2 ruv=mat2(pc.x,-pc.y,pc.y,pc.x)*xz; vec2 rdx=mat2(pc.x,-pc.y,pc.y,pc.x)*ddx, rdy=mat2(pc.x,-pc.y,pc.y,pc.x)*ddy;
        float edge=smoothstep(3.5,1.2,pc.w+(nz.b-0.5)*2.5);
        float wild=smoothstep(0.50,0.62,nz2.r+(nz.r-0.5)*0.4);
        vec3 stub=mix(vec3(1.86,1.30,0.84),vec3(2.35,1.70,1.12),fract(pc.z*7.0));
        lay(${TEX.TARLA}.0,ruv*${s(TEX.TARLA)},mix(vec3(1.05,1.05,1.0),vec3(1.4,1.36,1.22),fract(pc.z*13.0)),dry*(1.0-wheat)*(1.0-edge)*(1.0-wild),rdx*${s(TEX.TARLA)},rdy*${s(TEX.TARLA)},1.0);
        lay(${TEX.CIM}.0,ruv*${s(TEX.CIM)},mix(stub,vec3(0.85,1.0,0.75),green*0.75),dry*wheat*(1.0-edge)*(1.0-wild),rdx*${s(TEX.CIM)},rdy*${s(TEX.CIM)},0.8);
        lay(${TEX.CIM}.0,xz*${s(TEX.CIM)},mix(vec3(1.84,1.32,0.90),vec3(1.40,1.12,0.84),nz.r),dry*max(edge,wild)*(0.4+0.6*nz.g),ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0);
        lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(1.12,1.0,0.86),dry*max(edge*0.3,wild*0.75)*(1.2-nz.g),ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0);
        // Hevsel parselleri
        vec2 huv=mat2(pg.x,-pg.y,pg.y,pg.x)*xz; vec2 hdx=mat2(pg.x,-pg.y,pg.y,pg.x)*ddx, hdy=mat2(pg.x,-pg.y,pg.y,pg.x)*ddy; float he=smoothstep(1.7,0.5,pg.w+(nz.b-0.5)*1.4);
        float H=open*hev; float crop=fract(pg.z*5.0); float rows=smoothstep(0.15,0.75,0.5+0.5*sin(huv.y*3.9)); rows=mix(rows,0.62,smoothstep(60.0,240.0,dist));
        vec3 lush=mix(vec3(0.72,1.02,0.62),vec3(1.05,1.12,0.62),crop); if(crop>0.8) lush=vec3(1.45,1.2,0.62);
        float bare=step(0.80,pg.z);
        lay(${TEX.CIM}.0,huv*${s(TEX.CIM)},lush,H*(1.0-he)*mix(1.0,rows,0.72)*(1.0-bare*0.86),hdx*${s(TEX.CIM)},hdy*${s(TEX.CIM)},1.1);
        lay(${TEX.TARLA}.0,huv*${s(TEX.TARLA)},vec3(0.80,0.76,0.70),H*(1.0-he)*max((1.0-rows)*0.8,bare),hdx*${s(TEX.TARLA)},hdy*${s(TEX.TARLA)},1.0);
        lay(${TEX.CIM}.0,xz*${s(TEX.CIM)},vec3(0.85,1.0,0.7),H*he,ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0);
        lay(${TEX.KUM}.0,xz*${s(TEX.KUM)},vec3(1.0),grav*(1.0-rock)*(1.0-smoothstep(0.52,0.72,nz.r)*0.8),ddx*${s(TEX.KUM)},ddy*${s(TEX.KUM)},1.0);
        lay(${TEX.CIM}.0,xz*${s(TEX.CIM)},vec3(0.80,1.02,0.66),grav*(1.0-rock)*smoothstep(0.50,0.70,nz.r)*0.8,ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0);
        lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(1.15,1.05,0.92),road*(1.0-city)*(1.0-rock),ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0);
        lay(${TEX.KALDIRIM}.0,xz*${s(TEX.KALDIRIM)},vec3(1.12,1.06,0.98),city*(0.35+0.65*smoothstep(0.35,0.6,nz.r)),ddx*${s(TEX.KALDIRIM)},ddy*${s(TEX.KALDIRIM)},1.0);
        lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(1.05,1.0,0.94),city*(1.0-smoothstep(0.35,0.6,nz.r))*0.8,ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0);
        { float scr=(1.0-rock)*(1.0-city)*(1.0-road)*smoothstep(0.07,0.20,slope+(nz.r-0.5)*0.10); lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(0.92,0.84,0.74),scr*0.85,ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0); } // yamaç döküntüsü
        if(rock>0.012){ bool ax=abs(gn.x)>abs(gn.z); vec2 q=ax?wp.zy:wp.xy; vec4 rn=texture(uNoise,q*vec2(0.0075,0.013)); float bg=smoothstep(0.36,0.64,rn.r); float rw=rock*(1.0-city); vec3 rt=mix(vec3(0.92,0.92,0.98),vec3(1.24,1.10,0.94),rn.g);
          vec2 k1=q*${s(TEX.KAYA)}, k2=q*${s(TEX.KAYA)}*0.34+0.37; lay(${TEX.KAYA}.0,k1,rt,rw*mix(0.45,1.0,bg),dFdx(k1),dFdy(k1),1.0); lay(${TEX.KAYA}.0,k2,rt*0.96,rw*mix(1.0,0.40,bg),dFdx(k2),dFdy(k2),1.5); }
        gW=max(gW,1e-4); gA/=gW; gN/=gW;
        float yk=yakinlik(dist); if(yk>0.004){ bool tas=city*smoothstep(0.35,0.6,nz.r)>0.5||rock>0.5; float ds=tas?${(1 / DETAIL_SIZE[0]).toFixed(4)}:${(1 / DETAIL_SIZE[2]).toFixed(4)}; bool ax=abs(gn.x)>abs(gn.z); vec2 mq=rock>0.5?(ax?wp.zy:wp.xy):xz;
          vec4 dt=yakinDoku(tas?0.0:2.0,mq*ds,dFdx(mq)*ds,dFdy(mq)*ds); gA*=mix(1.0,dt.z,yk); gA=mix(gA,tas?gA*1.8+0.02:vec3(0.58,0.46,0.28),dt.w*yk*(tas?0.3:0.45)); gN.xy+=dt.xy*yk; }
        float macro=0.80+0.42*nz2.g*0.9+0.20*(nz.r-0.5); diffuseColor.rgb=gA*macro; roughnessFactor=clamp(gN.z,0.3,1.0); boranAO=mix(1.0,gN.w,0.8);
        float nf=1.0/(1.0+dist*0.006); vec3 wn=normalize(gn+vec3(gN.x,0.0,gN.y)*nf*0.85); normal=normalize((viewMatrix*vec4(wn,0.0)).xyz);
        // nehir kıyısı ıslak çamur
        float wetb=smoothstep(${(-46 + 0.9).toFixed(1)},${(-46 - 0.1).toFixed(1)},wp.y); diffuseColor.rgb*=mix(vec3(1.0),vec3(0.50,0.47,0.42),wetb); roughnessFactor=mix(roughnessFactor,0.35,wetb*0.7);
      }
    `,
  });
}
void U;
