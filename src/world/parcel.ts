/**
 * Tarla deseni. Gölgelendirici ile yerleşim aynı bölünmeyi kullanır: taş duvar, ağaç sırası ve ot yığını
 * boyanan tarlanın tam kenarına denk gelir.
 */
export const GLSL_PARCEL = /* glsl */ `
float ph(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 pwarp(vec2 w){ return 0.26*vec2(sin(w.y*0.0101+0.7)+0.6*sin(w.x*0.0067+2.1),sin(w.x*0.0093+1.9)+0.6*sin(w.y*0.0071+4.0)); }
// xy: sürüm yönü, z: kimlik, w: sınıra uzaklık (m)
vec4 parcel(vec2 w, float size){
  vec2 q=w/size+pwarp(w); q=mat2(0.9,-0.436,0.436,0.9)*q; float r=floor(q.y); q.x+=ph(vec2(r,3.0))*3.0; q.x*=0.62+0.75*ph(vec2(r,9.0)); vec2 c=floor(q); vec2 f=fract(q);
  float id=ph(c+0.5); float sp=ph(c+7.5); if(sp>0.55){ float k=0.35+0.3*ph(c+2.5); if(f.y<k){ f.y/=k; id=fract(id+0.37); } else { f.y=(f.y-k)/(1.0-k); id=fract(id+0.71); } }
  vec2 e=min(f,1.0-f); float an=(id>0.5?0.0:1.5708)+0.451; return vec4(cos(an),sin(an),id,min(e.x,e.y)*size); }
`;

const F = Math.fround;
const fr = (x: number) => x - Math.floor(x);
/** GLSL'deki ph: 32 bitlik kesirle aynı sonucu verir */
function ph(x: number, y: number) {
  let a = F(fr(F(F(x) * F(123.34))));
  let b = F(fr(F(F(y) * F(456.21))));
  const d = F(F(a * F(a + F(45.32))) + F(b * F(b + F(45.32))));
  a = F(a + d);
  b = F(b + d);
  return F(fr(F(a * b)));
}
const warp = (x: number, z: number): [number, number] => [
  0.26 * (Math.sin(z * 0.0101 + 0.7) + 0.6 * Math.sin(x * 0.0067 + 2.1)),
  0.26 * (Math.sin(x * 0.0093 + 1.9) + 0.6 * Math.sin(z * 0.0071 + 4.0)),
];

export interface Parcel {
  /** Sürüm yönü (birim, xz) */
  dx: number;
  dz: number;
  id: number;
  /** Sınıra yaklaşık uzaklık (m) */
  edge: number;
}
export function parcel(x: number, z: number, size: number): Parcel {
  const w = warp(x, z);
  const a = x / size + w[0];
  const b = z / size + w[1];
  let qx = 0.9 * a + 0.436 * b;
  const qy = -0.436 * a + 0.9 * b;
  const r = Math.floor(qy);
  qx = (qx + ph(r, 3) * 3) * (0.62 + 0.75 * ph(r, 9));
  const c = Math.floor(qx);
  const u = qx - c;
  let v = qy - r;
  let id = ph(c + 0.5, r + 0.5);
  if (ph(c + 7.5, r + 7.5) > 0.55) {
    const k = 0.35 + 0.3 * ph(c + 2.5, r + 2.5);
    if (v < k) {
      v /= k;
      id = fr(id + 0.37);
    } else {
      v = (v - k) / (1 - k);
      id = fr(id + 0.71);
    }
  }
  const an = (id > 0.5 ? 0 : 1.5708) + 0.451;
  return { dx: Math.cos(an), dz: Math.sin(an), id, edge: Math.min(u, 1 - u, v, 1 - v) * size };
}

/** Desen uzayından dünyaya: eğme yumuşak olduğundan birkaç yinelemede oturur. */
function unwarp(qx: number, qy: number, size: number): [number, number] {
  const a = 0.9 * qx - 0.436 * qy;
  const b = 0.436 * qx + 0.9 * qy;
  const k = 1 / (0.9 * 0.9 + 0.436 * 0.436);
  let x = a * k * size;
  let z = b * k * size;
  for (let i = 0; i < 24; i++) {
    const w = warp(x, z);
    x = (a * k - w[0]) * size;
    z = (b * k - w[1]) * size;
  }
  return [x, z];
}

export interface Field {
  id: number;
  c: [number, number];
  /** Köşeler ve kenar boyunca noktalar, saat yönünde */
  ring: [number, number][];
  dx: number;
  dz: number;
}
export type Edge = [number, number][];
/** Bölgedeki tarlalar ve aralarındaki sınırlar (her sınır bir kez). */
export function fields(size: number, box: { x0: number; z0: number; x1: number; z1: number }): { fields: Field[]; edges: Edge[] } {
  const out: Field[] = [];
  const edges: Edge[] = [];
  const R = Math.ceil((Math.max(Math.abs(box.x0), Math.abs(box.x1)) + Math.max(Math.abs(box.z0), Math.abs(box.z1))) / size) + 2;
  const inside = (p: [number, number]) => p[0] > box.x0 && p[0] < box.x1 && p[1] > box.z0 && p[1] < box.z1;
  for (let r = -R; r <= R; r++) {
    const off = ph(r, 3) * 3;
    const sc = 0.62 + 0.75 * ph(r, 9);
    const at = (u: number, v: number) => unwarp(u / sc - off, r + v, size);
    const line = (u0: number, v0: number, u1: number, v1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => at(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n));
    const c0 = Math.floor((-R + off) * sc);
    const c1 = Math.ceil((R + off) * sc);
    for (let c = c0; c <= c1; c++) {
      if (!inside(at(c + 0.5, 0.5))) continue;
      const cut = ph(c + 7.5, r + 7.5) > 0.55 ? 0.35 + 0.3 * ph(c + 2.5, r + 2.5) : 0;
      const id = ph(c + 0.5, r + 0.5);
      const add = (v0: number, v1: number, i: number) => {
        const an = (i > 0.5 ? 0 : 1.5708) + 0.451;
        const ring = [...line(c, v0, c + 1, v0, 5), ...line(c + 1, v0, c + 1, v1, 4).slice(1), ...line(c + 1, v1, c, v1, 5).slice(1), ...line(c, v1, c, v0, 4).slice(1, -1)];
        out.push({ id: i, c: at(c + 0.5, (v0 + v1) / 2), ring, dx: Math.cos(an), dz: Math.sin(an) });
      };
      if (cut) {
        add(0, cut, fr(id + 0.37));
        add(cut, 1, fr(id + 0.71));
        edges.push(line(c, cut, c + 1, cut, 8));
      } else add(0, 1, id);
      edges.push(line(c, 0, c + 1, 0, 8), line(c, 0, c, 1, 6));
    }
  }
  return { fields: out, edges };
}

/** Kimliğe göre tarlanın hâli; gölgelendiricideki eşiklerle aynı. */
export type Crop = 'surulu' | 'aniz' | 'nadas' | 'ekin';
export const CROP = { surulu: 0.34, aniz: 0.8, nadas: 0.92 } as const;
export const cropOf = (id: number): Crop => (id < CROP.surulu ? 'surulu' : id < CROP.aniz ? 'aniz' : id < CROP.nadas ? 'nadas' : 'ekin');

/** Hevsel'in güz bahçesi: parsel kimliğine göre ekin (üst sınırlar). 0.90 üstü o yıl boş bırakılmıştır. */
export const BAHCE = { ispanak: 0.15, lahana: 0.31, marul: 0.44, misir: 0.56, reyhan: 0.65, yonca: 0.77, sulak: 0.9 } as const;
export type Ekin = keyof typeof BAHCE | 'nadas';
export const ekinOf = (id: number): Ekin => (Object.entries(BAHCE).find(([, v]) => id < v)?.[0] as Ekin | undefined) ?? 'nadas';
/** Bahçe parselinin boyu ve deseninin kayması (m); sebze ve mısır sıra aralıkları */
export const BAHCE_EN = 34;
export const BAHCE_KAY = 37;
export const SIRA = { sebze: 1, misir: 1.25 } as const;
export const bahce = (x: number, z: number) => parcel(x + BAHCE_KAY, z + BAHCE_KAY, BAHCE_EN);
export const GLSL_BAHCE = `${GLSL_PARCEL}
vec4 bahce(vec2 p){ return parcel(p+${BAHCE_KAY.toFixed(1)},${BAHCE_EN.toFixed(1)}); }
${Object.entries(BAHCE).map(([k, v]) => `const float B_${k.toUpperCase()}=${v.toFixed(2)};`).join(' ')}
`;
