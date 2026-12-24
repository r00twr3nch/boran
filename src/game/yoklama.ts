import * as THREE from 'three';
import { LAYER } from '../render/shared';

/** Karenin bir kenarındaki örnek sayısı, yarı kenarı (m) ve bakılan derinlik (m) */
const N = 160;
const YARI = 2.6;
const DIP = 14;
const HUCRE = (2 * YARI) / N;

/** Ölçülmüş küçük yüzey parçası: konulacak nokta ve çevresinin yüksekliği */
export interface Yer {
  p: THREE.Vector3;
  h(x: number, z: number): number | null;
  /** yaw yönünde, max metre içinde kuşu kapatan en yüksek şeyin açısı (radyan) */
  ufuk(yaw: number, max: number): number;
}

/** Yürüyen kuşun çevresi: ayağının bastığı (alt) ve göğün altındaki (ust) yüzeyler */
export interface Cevre {
  p: THREE.Vector3;
  alt(x: number, z: number): number | null;
  ust(x: number, z: number): number | null;
}

/** Yükseklik fonksiyonundan görüş ufku: gözün y hizasından yaw yönüne bakınca aşılması gereken açı */
export function ufukAcisi(h: (x: number, z: number) => number | null, x: number, y: number, z: number, yaw: number, max: number) {
  let t = -9;
  for (const s of [-0.09, 0, 0.09])
    for (let r = 0.16; r < max; r += 0.05) {
      const v = h(x + Math.sin(yaw + s) * r, z - Math.cos(yaw + s) * r);
      if (v !== null) t = Math.max(t, (v - y) / r);
    }
  return Math.atan(t);
}

/**
 * Yükseklik karesinde güvercinin basabileceği en yakın yer. h: satır satır yükseklik, a: örnek aralığı (m).
 * Ayağın altı düz olacak, gövdenin değeceği yerde daha yüksek bir şey olmayacak. Bulunmazsa ölçü gevşer.
 * Beklenen yükseklikten (y0) uzak yüzeyler biraz geri planda kalır: hedef damsa bitişik duvarın tepesine çıkılmaz.
 */
export function basilir(h: ArrayLike<number>, n: number, a: number, y0: number, enAlt = -Infinity, enUst = Infinity): { i: number; j: number; y: number } | null {
  const ayak = Math.max(1, Math.round(0.06 / a));
  const govde = Math.max(2, Math.round(0.19 / a));
  const orta = (n - 1) / 2;
  for (const [duz, bos] of [[0.035, 0.07], [0.1, 0.2]]) {
    let out: { i: number; j: number; y: number } | null = null;
    let best = Infinity;
    for (let j = govde; j < n - govde; j++)
      for (let i = govde; i < n - govde; i++) {
        const d = Math.hypot(i - orta, j - orta) * a;
        if (d >= best || d > 0.5) continue;
        let lo = Infinity;
        let hi = -Infinity;
        for (let q = -ayak; q <= ayak; q++)
          for (let p = -ayak; p <= ayak; p++) {
            const v = h[(j + q) * n + i + p];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        if (hi - lo > duz || lo < enAlt || hi > enUst) continue;
        const puan = d + 0.12 * Math.max(0, Math.abs(hi - y0) - 0.15);
        if (puan >= best) continue;
        let ust = hi;
        for (let k = 0; k < 16; k++) {
          const t = (k / 16) * Math.PI * 2;
          for (const r of [govde, govde * 0.6]) ust = Math.max(ust, h[Math.round(j + Math.sin(t) * r) * n + Math.round(i + Math.cos(t) * r)]);
        }
        if (ust - hi > bos) continue;
        best = puan;
        out = { i, j, y: hi };
      }
    if (out) return out;
  }
  return null;
}

/**
 * Konulacak yerin gerçekte çizilen yüzeyini ölçer: hedefe tepeden bakan küçük bir derinlik karesi, birkaç kare sonra
 * okunur. Çarpışma alanı kabadır; dam korkuluğunu, bacayı, küpü, tahtı bilmez. Kuş gördüğü taşa bassın diye.
 */
export class Yoklama {
  private rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private cam = new THREE.OrthographicCamera(-YARI, YARI, YARI, -YARI, 0, DIP);
  private mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    vertexShader: 'varying float vD; void main(){ vec4 p=modelViewMatrix*vec4(position,1.0); vD=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: `varying float vD; void main(){ float v=clamp(vD/${DIP}.0,0.0,1.0)*255.0; gl_FragColor=vec4(floor(v)/255.0,fract(v),0.0,1.0); }`,
  });

  /** arazi: yapı olmayan yerde zemin */
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private arazi: (x: number, z: number) => number) {
    this.cam.up.set(0, 0, -1);
    this.cam.layers.set(LAYER.YER);
  }

  private ciz(x: number, ust: number, z: number) {
    const { r, scene, cam } = this;
    cam.position.set(x, ust, z);
    cam.lookAt(x, ust - 1, z);
    cam.updateMatrixWorld();
    const eski = scene.overrideMaterial;
    const alfa = r.getClearAlpha();
    scene.overrideMaterial = this.mat;
    r.setClearAlpha(0);
    r.setRenderTarget(this.rt);
    r.clear(true, true, false);
    r.render(scene, cam);
    r.setRenderTarget(null);
    r.setClearAlpha(alfa);
    scene.overrideMaterial = eski;
  }
  /** Yükleme perdesinde: gölgelendirici oynarken derlenmesin */
  hazirla(at: THREE.Vector3) {
    this.ciz(at.x, at.y + 6, at.z);
  }

  /**
   * at: yaklaşık hedef, enUst: kuşun yüksekliği (daha yukarıya konulmaz). Göğün altında yukarıdan bakılır ki evin içi
   * zemin sanılmasın; kapali (kemer, eyvan altı) ise kuşun hizasından. Ölçü alınamazsa null.
   */
  async bak(at: THREE.Vector3, enAlt: number, enUst: number, kapali = false): Promise<Yer | null> {
    const { x, z } = at;
    const k = await this.kare(x, z, kapali ? enUst : Math.max(enUst, at.y + DIP - 2));
    if (!k) return null;
    const { h, X, Z, oku } = k;
    const b = basilir(h, N, HUCRE, at.y, enAlt, enUst);
    if (!b) return null;
    const p = new THREE.Vector3(X(b.i), b.y, Z(b.j));
    return { p, h: oku, ufuk: (yaw, max) => ufukAcisi(oku, p.x, p.y + 0.1, p.z, yaw, max) };
  }
  /** Yürüyüş için: tentenin, çardağın altından da geçilsin diye hem kuşun hemen üstünden hem gökten bakar. */
  async cevre(p: THREE.Vector3): Promise<Cevre | null> {
    const [a, u] = await Promise.all([this.kare(p.x, p.z, p.y + 1.1), this.kare(p.x, p.z, p.y + DIP - 2)]);
    return a && u ? { p: p.clone(), alt: a.oku, ust: u.oku } : null;
  }

  /** ust yüksekliğinden aşağı bakan yükseklik karesi */
  private async kare(x: number, z: number, ust: number) {
    this.ciz(x, ust, z);
    const px = new Uint8Array(N * N * 4);
    try {
      await this.r.readRenderTargetPixelsAsync(this.rt, 0, 0, N, N, px);
    } catch {
      return null;
    }
    // satırlar alttan yukarı: kamera kuzeye dik durur, yukarısı −z
    const X = (i: number) => x - YARI + (i + 0.5) * HUCRE;
    const Z = (j: number) => z + YARI - (j + 0.5) * HUCRE;
    const h = new Float32Array(N * N);
    const taban = this.arazi(x, z) + 2.5; // damda araziye bakmaya gerek yok
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        const y = px[k * 4 + 3] ? ust - ((px[k * 4] + px[k * 4 + 1] / 255) / 255) * DIP : -1e3;
        h[k] = y > taban ? y : Math.max(y, this.arazi(X(i), Z(j)));
      }
    const oku = (u: number, v: number) => {
      const i = Math.floor((u - x + YARI) / HUCRE);
      const j = Math.floor((z + YARI - v) / HUCRE);
      return i < 0 || j < 0 || i >= N || j >= N ? null : h[j * N + i];
    };
    return { h, X, Z, oku };
  }
}
