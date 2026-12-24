import * as THREE from 'three';
import type { Terrain } from './terrain';
import { inPoly, type P2 } from '../core/math';

export interface Hit {
  depth: number;
  n: THREE.Vector3;
  kind: 'ground' | 'solid' | 'water';
}

/** sirt: mazgal dişi. Kuş ortasına konar; sayı, üstündeki beşik örtünün yüksekliğidir (düzse 0) */
interface Box { t: 0; x: number; y: number; z: number; hx: number; hy: number; hz: number; c: number; s: number; sirt?: number }
/** kor: ateş çanağı, üstüne konulmaz; dal: ağaç tacının içi, tepesine konulur */
interface Cyl { t: 1; x: number; z: number; r: number; y0: number; y1: number; r1: number; kor?: boolean; dal?: boolean }
interface Sph { t: 2; x: number; y: number; z: number; r: number }
type Prim = Box | Cyl | Sph;

const X0 = -520;
const Z0 = -440;
const W = 1010;
const D = 860;
const CELL = 16;
/** Ufak eşyanın hücresi: çarşıda, damda yüzlercesi yan yanadır */
const INCE = 4;
/** pay değeri: zemin ızgaradan değil, surun kesin kesitinden okunur */
const KESIN = 255;

/**
 * Çarpışma dünyası: arazi + şehir yükseklik alanı (1 m) + boşluklu yapılar için temel şekiller.
 * Evler ve surlar yükseklik alanında; kemer altı uçulabilen her şey ilkel şekillerde.
 */
export class Collision {
  readonly roof = new Float32Array(W * D).fill(-1e3);
  /** Uçuş yüzeyinin görünen damdan kaç cm yukarıda olduğu: konan kuş gerçek zemine basar */
  private pay = new Uint8Array(W * D);
  /** Sur yolunun, korkuluğun ve burç döşemesinin kesin yüksekliği */
  sur: (x: number, z: number) => number = () => -1e3;
  private cells = new Map<number, Prim[]>();
  private ince = new Map<number, Prim[]>();
  /** Bu karede kuşun yakınındaki insanlar ve hayvanlar: içlerinden geçilmez, üstlerine konulmaz */
  canli: Cyl[] = [];
  waterY = -46;
  constructor(private terrain: Terrain) {}

  private key(x: number, z: number) {
    return (Math.floor(x / CELL) + 512) * 2048 + Math.floor(z / CELL) + 512;
  }
  /** Noktanın hücresindeki şekiller; f true dönerse durur */
  private yakin(x: number, z: number, f: (p: Prim) => boolean | void): boolean {
    const a = this.cells.get(this.key(x, z));
    if (a) for (const p of a) if (f(p)) return true;
    const b = this.ince.get((Math.floor(x / INCE) + 2048) * 8192 + Math.floor(z / INCE) + 2048);
    if (b) for (const p of b) if (f(p)) return true;
    return false;
  }
  private ekle(p: Prim, r: number) {
    for (let i = Math.floor((p.x - r) / INCE); i <= Math.floor((p.x + r) / INCE); i++)
      for (let j = Math.floor((p.z - r) / INCE); j <= Math.floor((p.z + r) / INCE); j++) {
        const k = (i + 2048) * 8192 + j + 2048;
        const a = this.ince.get(k);
        if (a) a.push(p);
        else this.ince.set(k, [p]);
      }
  }
  /** Ufak eşya kutusu: x, y, z ortası; hx, hy, hz yarı boyları */
  kutu(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw: number) {
    this.ekle({ t: 0, x, y, z, hx, hy, hz, c: Math.cos(yaw), s: Math.sin(yaw) }, Math.hypot(hx, hz) + 0.75);
  }
  /** Ufak eşya silindiri */
  tuval(x: number, z: number, r: number, y0: number, y1: number, r1 = r) {
    this.ekle({ t: 1, x, z, r, y0, y1, r1 }, Math.max(r, r1) + 0.75);
  }
  /** Ağaç: gövde ve tacın yoğun içi. Kuş dış yapraklara sürtünür, içinden geçemez, tepesine konar. */
  agac(x: number, y: number, z: number, govde: number, tac: [r: number, y0: number, y1: number][]) {
    this.tuval(x, z, govde, y - 0.3, tac[0][1] + 0.3);
    for (const [r, y0, y1] of tac) this.ekle({ t: 1, x, z, r, y0, y1, r1: r, dal: true }, r + 0.75);
  }
  private insert(p: Prim, x0: number, z0: number, x1: number, z1: number) {
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++)
      for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
        const k = (x + 512) * 2048 + z + 512;
        const a = this.cells.get(k);
        if (a) a.push(p);
        else this.cells.set(k, [p]);
      }
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, sirt?: number) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const r = Math.hypot(sx, sz) / 2 + 1;
    this.insert({ t: 0, x, y: y + sy / 2, z, hx: sx / 2, hy: sy / 2, hz: sz / 2, c, s, sirt }, x - r, z - r, x + r, z + r);
  }
  cyl(x: number, z: number, r: number, y0: number, y1: number, r1 = r, kor = false) {
    const m = Math.max(r, r1) + 1;
    this.insert({ t: 1, x, z, r, y0, y1, r1, kor }, x - m, z - m, x + m, z + m);
  }
  sphere(x: number, y: number, z: number, r: number) {
    this.insert({ t: 2, x, y, z, r }, x - r - 1, z - r - 1, x + r + 1, z + r + 1);
  }
  /** Çokgeni yükseklik alanına işler. pay: yüzeyin görünen zeminden yüksekliği (m). */
  raster(p: P2[], y: number, pay = 0) {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const q of p) {
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[1]);
      z1 = Math.max(z1, q[1]);
    }
    this.tara(x0, z0, x1, z1, (x, z) => (inPoly(x, z, p) ? y : -1e3), Math.round(pay * 100));
  }
  /** Sur ve burç: f hücre ortasındaki uçuş yüzeyini verir, konulan zemin `sur` ile kesin okunur. */
  isle(x0: number, z0: number, x1: number, z1: number, f: (x: number, z: number) => number) {
    this.tara(x0, z0, x1, z1, f, KESIN);
  }
  private tara(x0: number, z0: number, x1: number, z1: number, f: (x: number, z: number) => number, pay: number) {
    for (let j = Math.max(0, Math.floor(z0 - Z0)); j <= Math.min(D - 1, Math.ceil(z1 - Z0)); j++)
      for (let i = Math.max(0, Math.floor(x0 - X0)); i <= Math.min(W - 1, Math.ceil(x1 - X0)); i++) {
        const y = f(i + X0 + 0.5, j + Z0 + 0.5);
        const k = j * W + i;
        if (this.roof[k] >= y) continue;
        this.roof[k] = y;
        this.pay[k] = pay;
      }
  }
  /** Eğimli yüzey (çatı, höyük): f her noktanın yüksekliğini verir, dışarıda -1e3 */
  yuzey(x0: number, z0: number, x1: number, z1: number, f: (x: number, z: number) => number) {
    this.tara(x0, z0, x1, z1, f, 0);
  }
  roofAt(x: number, z: number) {
    const i = Math.floor(x - X0);
    const j = Math.floor(z - Z0);
    if (i < 0 || j < 0 || i >= W || j >= D) return -1e3;
    return this.roof[j * W + i];
  }
  /** Nokta altındaki ilk zemin/çatı yüksekliği (ilkeller dahil, y'den aşağı doğru). */
  floorAt(x: number, y: number, z: number) {
    let h = Math.max(this.terrain.floor(x, z), this.waterY);
    const r = this.roofAt(x, z);
    if (r > h) {
      const pay = this.pay[Math.floor(z - Z0) * W + Math.floor(x - X0)];
      h = Math.max(h, pay === KESIN ? this.sur(x, z) : r - pay * 0.01);
    }
    this.yakin(x, z, (p) => {
        let top = -1e3;
        if (p.t === 0) {
          const dx = x - p.x;
          const dz = z - p.z;
          const lz = Math.abs(dx * p.s + dz * p.c);
          if (Math.abs(dx * p.c - dz * p.s) <= p.hx && lz <= p.hz) top = p.y + p.hy + (p.sirt ? p.sirt * (1 - lz / p.hz) : 0);
        } else if (p.t === 1) {
          if (Math.hypot(x - p.x, z - p.z) <= p.r) top = p.y1;
        } else {
          const d = p.r * p.r - (x - p.x) ** 2 - (z - p.z) ** 2;
          if (d > 0) top = p.y + Math.sqrt(d);
        }
        if (top > h && top <= y + 0.6) h = top;
      });
    return h;
  }
  /**
   * Tüneğe oturtur: mazgal dişinin üstünde yeri sırtın ortasına çeker, ateş çanağının çevresini kapatır (null).
   * undefined: burada özel bir şey yok, düz zemin kuralı geçerli.
   */
  tunek(x: number, y: number, z: number): THREE.Vector3 | null | undefined {
    const c = this.cells.get(this.key(x, z));
    if (!c) return undefined;
    let out: THREE.Vector3 | undefined;
    for (const p of c) {
      if (p.t === 1 && p.kor && Math.hypot(x - p.x, z - p.z) < Math.max(p.r, p.r1) + 0.4 && Math.abs(y - p.y1) < 12) return null;
      if (p.t !== 0 || p.sirt === undefined || y < p.y + p.hy) continue;
      const dx = x - p.x;
      const dz = z - p.z;
      let lx = dx * p.c - dz * p.s;
      let lz = dx * p.s + dz * p.c;
      if (Math.abs(lx) > p.hx || Math.abs(lz) > p.hz) continue;
      // kısa yönde ortala, uzun yönde kenardan çek
      if (p.hx > p.hz) {
        lx = Math.max(-p.hx + 0.25, Math.min(p.hx - 0.25, lx));
        lz = 0;
      } else {
        lz = Math.max(-p.hz + 0.25, Math.min(p.hz - 0.25, lz));
        lx = 0;
      }
      out = new THREE.Vector3(p.x + lx * p.c + lz * p.s, 0, p.z - lx * p.s + lz * p.c);
      out.y = this.floorAt(out.x, y, out.z);
    }
    return out;
  }
  /** Nokta bir ağaç tacının tepesinde mi */
  dalda(p: THREE.Vector3) {
    return this.yakin(p.x, p.z, (q) => q.t === 1 && !!q.dal && Math.abs(q.y1 - p.y) < 0.05 && Math.hypot(p.x - q.x, p.z - q.z) <= q.r);
  }
  /**
   * Yürüyen kuşun önü kapalı mı. ust: o noktada göğün altındaki yüzey. Ev ızgarası bir metre kaba olduğundan
   * komşu hücrelere de bakılır, ama yalnız tepede gerçekten bir şey çiziliyorsa duvar sayılır.
   */
  yolKapali(x: number, y: number, z: number, ust: number | null) {
    const g = y + 0.22;
    if (this.canli.some((q) => this.primDist(q, x, g, z, null) < 0.1)) return true;
    if (ust !== null && ust < y + 0.3) return false;
    for (const [a, b] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) if (this.roofAt(x + a, z + b) > y + 0.45) return true;
    return this.yakin(x, z, (q) => this.primDist(q, x, g, z, null) < 0.06);
  }
  /** Katı mı? (kamera ve sürü kaçınması için ucuz test) */
  solid(x: number, y: number, z: number, pad = 0) {
    if (y < this.terrain.floor(x, z) + pad) return true;
    if (y < this.roofAt(x, z) + pad) return true;
    return this.yakin(x, z, (p) => this.primDist(p, x, y, z, null) < pad);
  }

  private primDist(p: Prim, x: number, y: number, z: number, n: THREE.Vector3 | null): number {
    if (p.t === 0) {
      const dx = x - p.x;
      const dz = z - p.z;
      const lx = dx * p.c - dz * p.s;
      const lz = dx * p.s + dz * p.c;
      const ly = y - p.y;
      const qx = Math.abs(lx) - p.hx;
      const qy = Math.abs(ly) - p.hy;
      const qz = Math.abs(lz) - p.hz;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let d: number;
      if (qx < 0 && qy < 0 && qz < 0) {
        if (qx > qy && qx > qz) {
          nx = Math.sign(lx);
          d = qx;
        } else if (qy > qz) {
          ny = Math.sign(ly);
          d = qy;
        } else {
          nz = Math.sign(lz);
          d = qz;
        }
      } else {
        nx = Math.max(qx, 0) * Math.sign(lx);
        ny = Math.max(qy, 0) * Math.sign(ly);
        nz = Math.max(qz, 0) * Math.sign(lz);
        d = Math.hypot(nx, ny, nz);
        if (d > 1e-6) {
          nx /= d;
          ny /= d;
          nz /= d;
        }
      }
      n?.set(nx * p.c + nz * p.s, ny, -nx * p.s + nz * p.c);
      return d;
    }
    if (p.t === 1) {
      const dx = x - p.x;
      const dz = z - p.z;
      const l = Math.hypot(dx, dz) || 1e-6;
      const f = Math.min(1, Math.max(0, (y - p.y0) / (p.y1 - p.y0)));
      const qr = l - (p.r + (p.r1 - p.r) * f);
      const qy = Math.max(p.y0 - y, y - p.y1);
      if (qr < 0 && qy < 0) {
        if (qr > qy) n?.set(dx / l, 0, dz / l);
        else n?.set(0, y > (p.y0 + p.y1) / 2 ? 1 : -1, 0);
        return Math.max(qr, qy);
      }
      const a = Math.max(qr, 0);
      const b = Math.max(qy, 0);
      const d = Math.hypot(a, b) || 1e-6;
      n?.set((dx / l) * (a / d), (b / d) * (y > p.y1 ? 1 : -1), (dz / l) * (a / d));
      return d;
    }
    const dx = x - p.x;
    const dy = y - p.y;
    const dz = z - p.z;
    const l = Math.hypot(dx, dy, dz) || 1e-6;
    n?.set(dx / l, dy / l, dz / l);
    return l - p.r;
  }

  private tmp = new THREE.Vector3();
  /** Küre testi: en derin temas. Yoksa null. */
  test(p: THREE.Vector3, r: number, out: Hit): Hit | null {
    let best = 0;
    const g = this.terrain.floor(p.x, p.z);
    if (p.y - r < g) {
      best = g - (p.y - r);
      out.kind = 'ground';
      out.n.set(this.terrain.height(p.x - 1, p.z) - this.terrain.height(p.x + 1, p.z), 2, this.terrain.height(p.x, p.z - 1) - this.terrain.height(p.x, p.z + 1)).normalize();
    }
    if (p.y - r < this.waterY + 0.05 && g < this.waterY) {
      const d = this.waterY + 0.05 - (p.y - r);
      if (d > best) {
        best = d;
        out.kind = 'water';
        out.n.set(0, 1, 0);
      }
    }
    // Yükseklik alanı
    const here = this.roofAt(p.x, p.z);
    let sx = 0;
    let sz = 0;
    let solid = 0;
    const R = r + 0.45;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      if (this.roofAt(p.x + c * R, p.z + s * R) > p.y - r * 0.4) {
        sx -= c;
        sz -= s;
        solid++;
      }
    }
    if (here > p.y - r) {
      const up = here - (p.y - r);
      if (solid === 8 || up < 0.9 || solid === 0) {
        if (up > best) {
          best = Math.min(up, 2.5);
          out.kind = 'solid';
          out.n.set(0, 1, 0);
        }
      } else {
        const l = Math.hypot(sx, sz) || 1;
        best = Math.max(best, 0.6);
        out.kind = 'solid';
        out.n.set(sx / l, 0.12, sz / l).normalize();
      }
    } else if (solid > 0 && solid < 8) {
      const l = Math.hypot(sx, sz);
      if (l > 0.2) {
        const d = 0.22 + solid * 0.04;
        if (d > best) {
          best = d;
          out.kind = 'solid';
          out.n.set(sx / l, 0, sz / l);
        }
      }
    }
    const dene = (q: Prim) => {
      const d = r - this.primDist(q, p.x, p.y, p.z, this.tmp);
      if (d > best) {
        best = d;
        out.kind = 'solid';
        out.n.copy(this.tmp);
      }
    };
    this.yakin(p.x, p.z, dene);
    this.canli.forEach(dene);
    if (best <= 0) return null;
    out.depth = best;
    return out;
  }
  /** Işın yürütme: engele kadar mesafe (max ile sınırlı). */
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, pad = 0.3) {
    let t = 0;
    const step = Math.max(0.6, max / 40);
    while (t < max) {
      t += step;
      if (this.solid(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t, pad)) return t;
    }
    return max;
  }
}
