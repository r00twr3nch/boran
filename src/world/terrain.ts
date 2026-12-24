import * as THREE from 'three';
import { type P2, clamp, fbm2, lerp, noise2, ridge2, sat, smooth } from '../core/math';
import { HOYUK, RESERVED, RIVER_F, ROADS, WATER_Y, cityDist, edgeDist, hevselMask, hoyuk, riverAt } from './layout';
import { applyWorld } from '../render/materials';
import { LAYER, U } from '../render/shared';
import type { SurfaceTextures } from '../render/textures';
import { DETAIL_SIZE, GLSL_DETAIL, TEX, TEX_SIZE } from '../render/textures';
import { CROP, GLSL_BAHCE, SIRA } from './parcel';

export const REGION = { x0: -1000, z0: -1100, x1: 1300, z1: 1900, step: 4 };
const NX = (REGION.x1 - REGION.x0) / REGION.step + 1;
const NZ = (REGION.z1 - REGION.z0) / REGION.step + 1;
/** Höyüğün çevresinde arazi örgüsü iki kat sıktır; çerçevesi 8 m'lik ızgaraya oturur */
const SIK = { x0: 304, z0: -372, nx: 30, nz: 28 };

function plateau(x: number, z: number, c: number) {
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

/** Son rawHeight çağrısının ara uzaklıkları: maske aynı hesabı yinelemesin. */
const near = { e: 0, c: 0, r: { d: 0, w: 0, t: 0 } };
/** Ham yükseklik fonksiyonu — yalnız pişirme sırasında çağrılır. */
export function rawHeight(x: number, z: number): number {
  const e = (near.e = edgeDist(x, z));
  const r = (near.r = riverAt(x, z));
  const c = (near.c = cityDist(x, z));
  const n = fbm2(x * 0.018 + 3, z * 0.018 - 7, 4) - 0.5;
  let h = plateau(x, z, c);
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
  return c > 0 ? h + hoyuk(x, z) : h;
}
/** Nehrin hangi yakası: + doğu. */
function riverSide(x: number, z: number, t: number) {
  const i = Math.min(RIVER_F.length - 2, Math.floor(t));
  const a = RIVER_F[i];
  const b = RIVER_F[i + 1];
  return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0 ? 1 : -1;
}

const t255 = (a: Uint8Array, i: number, v: number) => (a[i] = Math.round(255 * sat(v)));

export class Terrain {
  readonly h = new Float32Array(NX * NZ);
  readonly heightTex: THREE.DataTexture;
  readonly group = new THREE.Group();
  /** Bölge maskeleri (r: Hevsel, g: çakıl, b: yol/toprak, a: şehir) */
  readonly mask = new Uint8Array(NX * NZ * 4);
  readonly maskTex: THREE.DataTexture;
  /** Yol alanı (r: ortadan işaretli uzaklık, g: yakınlık, b: yarı genişlik, a: sur dibi toprağı) */
  readonly road = new Uint8Array(NX * NZ * 4);
  readonly roadTex: THREE.DataTexture;
  /** Yeni sürülen evlekler: tarlanın sürüm ekseninde orta (x, y), yarı boy, yarı en */
  readonly evlek = { value: [0, 1, 2].map(() => new THREE.Vector4(1e6, 1e6, 1, 1)) };

  static async create(tick: (f: number) => Promise<void>) {
    const t = new Terrain();
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const x = REGION.x0 + i * REGION.step;
        const z = REGION.z0 + j * REGION.step;
        const k = j * NX + i;
        t.h[k] = rawHeight(x, z);
        const { e, c, r } = near;
        const jit = (noise2(x * 0.06, z * 0.06) - 0.5) * 12;
        t.mask[k * 4] = 255 * hevselMask(x, z, e + jit, r.d + jit, r.w);
        t.mask[k * 4 + 1] = 255 * smooth(r.w + 20 + jit * 1.4, r.w + 3 + jit, r.d);
        t.road[k * 4] = 128;
        t.road[k * 4 + 3] = 255 * smooth(-13, -5, c) * smooth(16, 8, c) * 0.9;
        t.mask[k * 4 + 2] = t.road[k * 4 + 3];
        // höyükte taş döşeme yoktur: kuru ot ve toprak
        const hy = c > 0 ? hoyuk(x, z) : 0;
        t.mask[k * 4 + 3] = 255 * smooth(4, 9, c) * smooth(0.5, 0.05, hy);
        if (hy > 0) t.mask[k * 4 + 2] = t.road[k * 4 + 3] = 235 * smooth(2.6, 0.7, hy + (noise2(x * 0.19, z * 0.19) - 0.5) * 2);
      }
      if (j % 40 === 0) await tick(j / NZ);
    }
    for (const { p, w } of ROADS) t.yol(p, w);
    (t.heightTex.image as { data: Float32Array }).data = t.h;
    t.heightTex.needsUpdate = true;
    t.maskTex.needsUpdate = true;
    t.roadTex.needsUpdate = true;
    return t;
  }
  /** Yol kenarına uzaklık (m); iki yol kesişince geniş olan üstte kalır */
  private kenar = new Float32Array(NX * NZ).fill(20);
  /**
   * Yolu alana işler; w = 0 patikadır. İşaretli uzaklık doğrusal olduğundan 4 m'lik ızgarada bile kenar ve
   * teker izi pürüzsüz çıkar. Dokular ilk çizimde yüklenir, o zamana dek eklenebilir.
   */
  yol(p: P2[], w: number) {
    const half = w ? 1.35 + w * 0.425 : 0.6;
    const R = w ? 20 : 16;
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = dx * dx + dz * dz || 1;
      this.cells(Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, (k, px, pz) => {
        const x = px - a[0];
        const z = pz - a[1];
        const u = sat((x * dx + z * dz) / l);
        const d = Math.hypot(x - dx * u, z - dz * u);
        if (d > R || d - half >= this.kenar[k]) return;
        this.kenar[k] = d - half;
        const sg = dx * z - dz * x < 0 ? -1 : 1;
        t255(this.road, k * 4, 0.5 + (sg * d) / 40);
        t255(this.road, k * 4 + 1, smooth(16, 9, d));
        t255(this.road, k * 4 + 2, w / 8);
        this.mask[k * 4 + 2] = Math.max(this.mask[k * 4 + 2], 255 * smooth(half + 3, half, d) * (w ? 1 : 0.4));
      });
    }
  }
  /** Çiğnenmiş toprak: köy içi, çadır önü, harman çevresi */
  toprak(x: number, z: number, R: number, k = 1) {
    this.cells(x - R, z - R, x + R, z + R, (i, px, pz) => {
      const v = 255 * k * smooth(R, R * 0.45, Math.hypot(px - x, pz - z) + (noise2(px * 0.09, pz * 0.09) - 0.5) * R * 0.5);
      for (const [a, c] of [[this.road, 3], [this.mask, 2]] as const) a[i * 4 + c] = Math.max(a[i * 4 + c], v);
    });
  }
  private cells(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) {
    const S = REGION.step;
    const i1 = Math.min(NX - 1, Math.ceil((x1 - REGION.x0) / S));
    const j1 = Math.min(NZ - 1, Math.ceil((z1 - REGION.z0) / S));
    for (let j = Math.max(0, Math.floor((z0 - REGION.z0) / S)); j <= j1; j++) for (let i = Math.max(0, Math.floor((x0 - REGION.x0) / S)); i <= i1; i++) f(j * NX + i, REGION.x0 + i * S, REGION.z0 + j * S);
  }
  private constructor() {
    const mk = (d: Float32Array | Uint8Array, f: THREE.PixelFormat, ty: THREE.TextureDataType) => {
      const t = new THREE.DataTexture(d as Float32Array<ArrayBuffer>, NX, NZ, f, ty);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      return t;
    };
    this.heightTex = mk(this.h, THREE.RedFormat, THREE.FloatType);
    this.maskTex = mk(this.mask, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.roadTex = mk(this.road, THREE.RGBAFormat, THREE.UnsignedByteType);
  }

  private readonly dosemeler: { x: number; z: number; c: number; s: number; hx: number; hz: number; y: number }[] = [];
  /** Araziden biraz yüksek taş döşeme (meydan, avlu): merkez, yarı genişlikler, yön, yüzey yüksekliği */
  doseme(x: number, z: number, hx: number, hz: number, yaw: number, y: number) {
    this.dosemeler.push({ x, z, hx, hz, y, c: Math.cos(yaw), s: Math.sin(yaw) });
  }
  /** Ayağın bastığı yükseklik: arazi ya da üstüne serilmiş döşeme */
  floor(x: number, z: number): number {
    let h = this.height(x, z);
    for (const d of this.dosemeler) {
      const dx = x - d.x;
      const dz = z - d.z;
      if (d.y > h && Math.abs(dx * d.c - dz * d.s) <= d.hx && Math.abs(dx * d.s + dz * d.c) <= d.hz) h = d.y;
    }
    return h;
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
    const mat = terrainMaterial(tex, this.maskTex, this.roadTex, this.evlek);
    const S = 8;
    const CH = 48; // parça başına hücre
    const W = CH * S;
    for (let cz = REGION.z0; cz < REGION.z1 - 8; cz += W)
      for (let cx = REGION.x0; cx < REGION.x1 - 8; cx += W) {
        const nx = Math.min(CH, Math.floor((REGION.x1 - cx) / S));
        const nz = Math.min(CH, Math.floor((REGION.z1 - cz) / S));
        this.add(this.grid(cx, cz, nx, nz, S), mat, true);
      }
    this.add(this.grid(SIK.x0, SIK.z0, SIK.nx, SIK.nz, REGION.step), mat, true);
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
  private grid(x0: number, z0: number, nx: number, nz: number, s: number) {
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
        pos.set([x, this.height(x, z), z], k);
        nor.set([-dx / l, 8 / l, -dz / l], k);
        k += 3;
      }
    k = 0;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const [dx, dz] = [x0 + i * s - SIK.x0, z0 + j * s - SIK.z0];
        if (s > REGION.step && dx >= 0 && dz >= 0 && dx < SIK.nx * REGION.step && dz < SIK.nz * REGION.step) continue;
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        idx.set((i + j) % 2 ? [a, c, b, b, c, c + 1] : [a, c, c + 1, a, c + 1, b], k);
        k += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx.subarray(0, k), 1));
    return g;
  }
}

/** İçkale höyüğü ekilmez: tarla deseni yerine baştan başa kuru ot */
export const GLSL_HOYUK = `#define HOYUKTE(p) step(distance(p,vec2(${HOYUK.x.toFixed(1)},${HOYUK.z.toFixed(1)})),${(HOYUK.r + 14).toFixed(1)})`;

function terrainMaterial(tex: SurfaceTextures, mask: THREE.Texture, road: THREE.Texture, uEv: { value: THREE.Vector4[] }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const s = (i: number) => (1 / TEX_SIZE[i]).toFixed(5);
  return applyWorld(m, {
    key: 'terrain',
    uniforms: { tA: { value: tex.albedo }, tN: { value: tex.normal }, tMask: { value: mask }, tYol: { value: road }, uEv },
    fragPars: /* glsl */ `
      uniform highp sampler2DArray tA; uniform highp sampler2DArray tN; uniform sampler2D tMask; uniform sampler2D tYol; uniform vec4 uEv[3];
      ${GLSL_DETAIL}
      ${GLSL_BAHCE}
      ${GLSL_HOYUK}
      vec3 gA; vec4 gN; float gW; float gH;
      void lay(float id, vec2 uv, vec3 tint, float w, vec2 dx, vec2 dy, float k){
        if(w<0.012) return; vec4 a=textureGrad(tA,vec3(uv,id),dx,dy); vec4 n=textureGrad(tN,vec3(uv,id),dx,dy);
        float ww=w*(0.25+a.a*1.5)*w; gA+=a.rgb*tint*ww; gN+=vec4((n.xy*2.0-1.0)*k,n.z,n.w)*ww; gW+=ww; }
      // geniş tarlalar: uzakta aynı doku dört kat iri de okunur ki karelerin yinelenmesi göze çarpmasın
      void layF(float id, vec2 uv, vec3 tint, float w, vec2 dx, vec2 dy, float k, float far){
        if(w<0.012) return; vec4 a=textureGrad(tA,vec3(uv,id),dx,dy); vec4 n=textureGrad(tN,vec3(uv,id),dx,dy);
        if(far>0.02){ vec3 u2=vec3(uv*0.217+0.31,id); a=mix(a,textureGrad(tA,u2,dx*0.217,dy*0.217),far*0.62); n=mix(n,textureGrad(tN,u2,dx*0.217,dy*0.217),far*0.62); }
        float ww=w*(0.25+a.a*1.5)*w; gA+=a.rgb*tint*ww; gN+=vec4((n.xy*2.0-1.0)*k,n.z,n.w)*ww; gW+=ww; }
      // sıralı tarla: her karo kuşağı sıra boyunca rastgele kayar, dikişi iki sıranın arasına düşer; kareler alt alta dizilmez
      vec2 kaydir(vec2 uv, float faz){ return vec2(uv.x+fract(sin(floor(uv.y+faz)*91.7+3.1)*43758.5453),uv.y); }
      void layT(float id, vec2 uv, float faz, vec3 tint, float w, vec2 dx, vec2 dy, float far){
        if(w<0.012) return; vec3 u=vec3(kaydir(uv,faz),id); vec4 a=textureGrad(tA,u,dx,dy); vec4 n=textureGrad(tN,u,dx,dy);
        if(far>0.02){ vec3 u2=vec3(kaydir(uv*0.217+0.31,faz),id); a=mix(a,textureGrad(tA,u2,dx*0.217,dy*0.217),far*0.62); n=mix(n,textureGrad(tN,u2,dx*0.217,dy*0.217),far*0.62); }
        float ww=w*(0.25+a.a*1.5)*w; gA+=a.rgb*tint*ww; gN+=vec4(n.xy*2.0-1.0,n.z,n.w)*ww; gW+=ww; }
    `,
    surface: /* glsl */ `
      {
        vec3 wp=vWPos; vec2 xz=wp.xz; vec2 ddx=dFdx(xz), ddy=dFdy(xz); float dist=length(cameraPosition-wp);
        vec2 muv=(xz-vec2(${REGION.x0}.0,${REGION.z0}.0))/vec2(${(NX - 1) * REGION.step}.0,${(NZ - 1) * REGION.step}.0); 
        muv=(muv*vec2(${NX - 1}.0,${NZ - 1}.0)+0.5)/vec2(${NX}.0,${NZ}.0); vec4 M=texture(tMask,muv), Y=texture(tYol,muv); if(any(lessThan(muv,vec2(0.0)))||any(greaterThan(muv,vec2(1.0)))){ M=vec4(0.0); Y=vec4(0.5,0.0,0.0,0.0); }
        vec3 gn=normalize(boranN); float slope=1.0-gn.y; vec4 nz=texture(uNoise,xz*0.011); vec4 nz2=texture(uNoise,xz*0.0017+0.3);
        float rock=smoothstep(0.17,0.34,slope+(nz.g-0.5)*0.22);
        float hev=M.r, grav=M.g, city=M.a;
        // araba yolu: iki teker izi, arada kuru ot, kenarı düzensiz
        float far=smoothstep(24.0,130.0,dist); vec4 nzf=texture(uNoise,xz*0.09); float yd=abs((Y.r-0.5)*40.0+(nz.b-0.5)*1.3), pat=1.0-smoothstep(0.02,0.10,Y.b), yw=mix(1.35+Y.b*3.4,0.42,pat)+((nz.r-0.5)*1.1+(nzf.g-0.5)*1.1)*(1.0-0.62*pat);
        float yol=Y.g*smoothstep(yw+0.55,yw-0.35,yd), iz=yol*smoothstep(0.62,0.22,abs(yd-0.92*(1.0-pat))), orta=(1.0-pat)*yol*smoothstep(0.46,0.14,yd+(nzf.r-0.5)*0.5), road=max(yol*(1.0-orta*0.72),smoothstep(0.26,0.60,Y.a+(nz.b-0.5)*0.42));
        gA=vec3(0.0); gN=vec4(0.0); gW=0.0;
        float open=(1.0-rock)*(1.0-grav)*(1.0-road)*(1.0-city);
        // Ova tarlaları: sürülmüş toprak, anız, nadas, yeni ekin
        vec4 pc=parcel(xz,150.0);
        float dry=open*(1.0-hev), taze=0.0;
        if(dry>0.012){
          float pid=pc.z, tone=fract(pid*13.0); mat2 rm=mat2(pc.x,-pc.y,pc.y,pc.x); vec2 ruv=rm*xz, rdx=rm*ddx, rdy=rm*ddy;
          float band=0.84+0.34*texture(uNoise,vec2(ruv.y*0.019+pid*7.0,ruv.x*0.0011)).r+0.10*(nz2.b-0.5);
          float edge=max(smoothstep(3.2,1.3,pc.w+(nz.b-0.5)*2.0),HOYUKTE(xz));
          float tasli=smoothstep(0.62,0.74,nz2.r+(nz.r-0.5)*0.35);
          float body=dry*(1.0-edge)*(1.0-tasli);
          float sur=step(pid,${CROP.surulu.toFixed(2)}), ekin=step(${CROP.nadas.toFixed(2)},pid), nad=step(${CROP.aniz.toFixed(2)},pid)*(1.0-ekin), an=1.0-sur-ekin-nad;
          // öküzlerin yeni çevirdiği evlek: koyu, nemli toprak
          for(int i=0;i<3;i++){ vec2 q=abs(ruv-uEv[i].xy); if(q.x<uEv[i].z+9.0&&q.y<uEv[i].w+1.0) taze=smoothstep(0.35,-0.25,q.y-uEv[i].w+(nzf.r-0.5)*0.5)*smoothstep(1.5,-1.5,q.x-uEv[i].z-sqrt(max(uEv[i].w*uEv[i].w-q.y*q.y,0.0))+(nzf.g-0.5)*4.0); }
          layT(${TEX.TARLA}.0,ruv*${s(TEX.TARLA)},0.0208,mix(vec3(0.98,0.80,0.68),vec3(1.34,1.20,1.04),tone)*band,body*(sur+ekin*0.7),rdx*${s(TEX.TARLA)},rdy*${s(TEX.TARLA)},far);
          layT(${TEX.ANIZ}.0,ruv*${s(TEX.ANIZ)},0.0,mix(vec3(0.94,0.90,0.86),vec3(1.12,1.04,0.92),tone)*band,body*an,rdx*${s(TEX.ANIZ)},rdy*${s(TEX.ANIZ)},far);
          layF(${TEX.CIM}.0,ruv*${s(TEX.CIM)},vec3(0.86,1.12,0.80)*band,body*ekin*(0.45+0.55*smoothstep(0.2,0.7,0.5+0.5*sin(ruv.y*5.2))),rdx*${s(TEX.CIM)},rdy*${s(TEX.CIM)},0.8,far);
          layF(${TEX.CIM}.0,xz*${s(TEX.CIM)},mix(vec3(1.92,1.34,1.90),vec3(1.30,1.08,1.30),smoothstep(0.3,0.7,nz.r)),dry*max(max(edge,tasli),nad*0.62)*(0.45+0.55*nz.g),ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0,far);
          layF(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(1.10,0.98,0.84),dry*max(max(edge*0.35,tasli*0.8),nad*0.75)*(1.2-nz.g),ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0,far);
        }
        // Hevsel: güz bahçesi. Parselin kimliği ekini, sürüm yönü sıraları, tarh yollarını ve arıkları belirler
        float H=open*hev, ark=0.0, camur=0.0;
        if(H>0.012){
          vec4 pg=bahce(xz); mat2 hm=mat2(pg.x,-pg.y,pg.y,pg.x); vec2 huv=hm*xz, hdx=hm*ddx, hdy=hm*ddy; float id=pg.z, py=abs(hdx.y)+abs(hdy.y), pu=abs(hdx.x)+abs(hdy.x);
          float mis=step(B_MARUL,id)*step(id,B_MISIR), yon=step(B_REYHAN,id)*step(id,B_YONCA), slk=step(B_YONCA,id)*step(id,B_SULAK), nad=step(B_SULAK,id);
          float sa=mis>0.5?${SIRA.misir.toFixed(2)}:${SIRA.sebze.toFixed(2)}, he=smoothstep(1.7,0.6,pg.w+(nz.b-0.5)*1.2);
          // sıralar ancak seçilebildikleri uzaklığa dek çizilir, sonra ortalamalarına söner
          float rw=abs(fract(huv.y/sa)-0.5)*2.0, sira=mix(smoothstep(1.02,0.46,rw+(nzf.g-0.5)*0.6),0.70,smoothstep(0.28,0.8,py/sa));
          vec2 kay=floor(fract(id*vec2(31.0,57.0))*vec2(8.0,17.0)); float yb=(0.5-abs(fract((huv.y/sa+kay.x)/8.0)-0.5))*sa*8.0, xb=(0.5-abs(fract((huv.x+kay.y)/17.0)-0.5))*17.0;
          float patika=max(1.0-smoothstep(0.16-py*0.5,0.30+py,yb),1.0-smoothstep(0.16-pu*0.5,0.30+pu,xb))*(1.0-max(yon,nad))*(0.55+0.45*step(0.45,fract(id*19.0)));
          vec3 ren=id<B_ISPANAK?vec3(0.42,0.70,0.52):id<B_LAHANA?vec3(0.90,1.02,2.05):id<B_MARUL?vec3(1.62,1.56,1.02):mis>0.5?vec3(2.30,1.26,1.45):id<B_REYHAN?vec3(0.74,0.30,1.18):vec3(0.74,1.04,0.72);
          ren*=(0.84+0.34*fract(id*47.0))*(0.90+0.24*nz.r);
          float ort=yon>0.5?1.0:slk>0.5?0.10*sira:nad>0.5?0.0:sira*(1.0-patika), ic=H*(1.0-he);
          lay(${TEX.CIM}.0,huv*${s(TEX.CIM)},ren,ic*ort,hdx*${s(TEX.CIM)},hdy*${s(TEX.CIM)},1.1);
          lay(${TEX.TARLA}.0,huv*${s(TEX.TARLA)},slk>0.5?vec3(0.56,0.50,0.46)*(0.9+0.3*sira):vec3(0.82,0.77,0.70),ic*(1.0-ort)*(1.0-nad)*(1.0-patika*0.45),hdx*${s(TEX.TARLA)},hdy*${s(TEX.TARLA)},1.0);
          lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},mix(vec3(1.05,0.95,0.82),vec3(0.80,0.74,0.62),patika),ic*max(patika*0.62,nad*0.62*(1.25-nz.g)),ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0);
          lay(${TEX.CIM}.0,xz*${s(TEX.CIM)},vec3(1.75,1.30,1.60),ic*nad*(0.5+0.5*nz.g),ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0);
          lay(${TEX.CIM}.0,xz*${s(TEX.CIM)},vec3(0.85,1.0,0.7),H*he,ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0);
          // sınırlarda su arkı: kimi yerde akar, kimi yerde kurumuş ve otlanmıştır
          float fe=max(0.07,fwidth(pg.w)*0.75), kw=pg.w+(nzf.b-0.5)*0.24, akar=smoothstep(0.42,0.48,texture(uNoise,xz*0.0034+0.61).g);
          ark=H*akar*clamp((min(kw+fe,0.42)-max(kw-fe,-0.42))/(2.0*fe),0.0,1.0)*smoothstep(0.03,0.26,normalize(cameraPosition-vWPos).y); /* alçaktan bakınca suyu otlu kıyısı örter */ camur=H*akar*(1.0-smoothstep(0.50,1.10+fe,kw));
        }
        layF(${TEX.KUM}.0,mat2(0.92,0.39,-0.39,0.92)*xz*${s(TEX.KUM)},vec3(0.93+0.14*nz.b),grav*(1.0-rock)*(1.0-smoothstep(0.52,0.72,nz.r)*0.8),mat2(0.92,0.39,-0.39,0.92)*ddx*${s(TEX.KUM)},mat2(0.92,0.39,-0.39,0.92)*ddy*${s(TEX.KUM)},1.0,smoothstep(14.0,70.0,dist)*1.3);
        lay(${TEX.CIM}.0,xz*${s(TEX.CIM)},vec3(0.80,1.02,0.66),grav*(1.0-rock)*smoothstep(0.50,0.70,nz.r)*0.8,ddx*${s(TEX.CIM)},ddy*${s(TEX.CIM)},1.0);
        lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},mix(vec3(1.16,1.06,0.93),vec3(1.40,1.29,1.13),iz)*(0.88+0.24*nzf.b),road*(1.0-city)*(1.0-rock),ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0);
        // sokaklar: bazalt döşeme; yer yer taşların arasını toprak doldurmuş
        float toz=smoothstep(0.56,0.80,nz.r+(nzf.g-0.5)*0.40);
        lay(${TEX.KALDIRIM}.0,xz*${s(TEX.KALDIRIM)},mix(vec3(1.12,0.99,0.85),vec3(1.32,1.14,0.93),nzf.b),city*(1.0-0.62*toz),ddx*${s(TEX.KALDIRIM)},ddy*${s(TEX.KALDIRIM)},1.0);
        lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(1.05,1.0,0.94),city*toz*0.78,ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0);
        { float scr=(1.0-rock)*(1.0-city)*(1.0-road)*smoothstep(0.07,0.20,slope+(nz.r-0.5)*0.10); lay(${TEX.TOPRAK}.0,xz*${s(TEX.TOPRAK)},vec3(0.92,0.84,0.74),scr*0.85,ddx*${s(TEX.TOPRAK)},ddy*${s(TEX.TOPRAK)},1.0); } // yamaç döküntüsü
        if(rock>0.012){ bool ax=abs(gn.x)>abs(gn.z); vec2 q=ax?wp.zy:wp.xy; vec4 rn=texture(uNoise,q*vec2(0.0075,0.013)); float bg=smoothstep(0.36,0.64,rn.r); float rw=rock*(1.0-city); vec3 rt=mix(vec3(0.92,0.92,0.98),vec3(1.24,1.10,0.94),rn.g);
          vec2 k1=q*${s(TEX.KAYA)}, k2=q*${s(TEX.KAYA)}*0.34+0.37; lay(${TEX.KAYA}.0,k1,rt,rw*mix(0.45,1.0,bg),dFdx(k1),dFdy(k1),1.0); lay(${TEX.KAYA}.0,k2,rt*0.96,rw*mix(1.0,0.40,bg),dFdx(k2),dFdy(k2),1.5); }
        gW=max(gW,1e-4); gA/=gW; gN/=gW; gA*=mix(vec3(1.0),vec3(0.55,0.47,0.42),max(taze,camur*0.8)); gN.xy*=1.0+0.7*taze;
        float yk=yakinlik(dist); if(yk>0.004){ bool tas=city*(1.0-toz)>0.4||rock>0.5; float ds=tas?${(1 / DETAIL_SIZE[0]).toFixed(4)}:${(1 / DETAIL_SIZE[2]).toFixed(4)}; bool ax=abs(gn.x)>abs(gn.z); vec2 mq=rock>0.5?(ax?wp.zy:wp.xy):xz;
          vec4 dt=yakinDoku(tas?0.0:2.0,mq*ds,dFdx(mq)*ds,dFdy(mq)*ds); gA*=mix(1.0,dt.z,yk); gA=mix(gA,tas?gA*1.8+0.02:vec3(0.58,0.46,0.28),dt.w*yk*(tas?0.3:0.45)); gN.xy+=dt.xy*yk; }
        float macro=0.80+0.42*nz2.g*0.9+0.20*(nz.r-0.5); diffuseColor.rgb=gA*macro; roughnessFactor=clamp(gN.z,0.3,1.0); boranAO=mix(1.0,gN.w,0.8);
        float alt=smoothstep(${WATER_Y.toFixed(1)},${(WATER_Y - 0.5).toFixed(1)},wp.y), nf=(1.0-0.9*alt)/(1.0+dist*0.006); vec3 wn=normalize(gn+vec3(gN.x,0.0,gN.y)*nf*0.85); wn=normalize(mix(wn,vec3((nzf.r-0.5)*0.05,1.0,(nzf.g-0.5)*0.05),ark)); normal=normalize((viewMatrix*vec4(wn,0.0)).xyz);
        // nehir kıyısı ıslak çamur
        float wetb=smoothstep(${(-46 + 0.9).toFixed(1)},${(-46 - 0.1).toFixed(1)},wp.y); diffuseColor.rgb*=mix(vec3(1.0),vec3(0.50,0.47,0.42),wetb); roughnessFactor=mix(roughnessFactor,0.35+0.6*alt,wetb*0.7); diffuseColor.rgb*=1.0-0.5*alt; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.030,0.042,0.030),ark); roughnessFactor=mix(roughnessFactor,0.07,ark); boranAO=mix(boranAO,1.0,ark);
      }
    `,
  });
}
void U;
