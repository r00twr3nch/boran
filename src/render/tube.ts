import * as THREE from 'three';
import { thin } from './simplify';

/** Izgaradan ince parça (boynuz, değnek, kulak, göz): yol boyunca kalınlığı değişen boru. */
export interface Tube {
  p: number[][];
  r: number[];
  /** Köşelerin aCol değeri */
  c: number[];
  /** Karşı yana da aynala */
  two?: boolean;
  /** Kesitin basıklığı (1: yuvarlak) */
  flat?: number;
}

/**
 * Mesafe alanından çıkan örgüye boruları ekler. Yakın ve uzak örgü aynı köşe belleğini paylaşır:
 * yakında sık, uzakta üçgen kesitli borular; gövdenin uzağı kümelemeyle seyrekleşir.
 */
export function attach(g: THREE.BufferGeometry, tubes: Tube[], far: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const lo = thin(g, far);
  const P = Array.from(g.attributes.position.array);
  const N = Array.from(g.attributes.normal.array);
  const C = Array.from(g.attributes.aCol.array);
  const T = new THREE.Vector3();
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const Q = new THREE.Vector3();
  const grow = (src: ArrayLike<number>, sides: number, sub: number) => {
    const idx = Array.from(src);
    for (const t of tubes)
      for (const m of t.two ? [1, -1] : [1]) {
        const K = t.p.length > 2 ? (t.p.length - 1) * sub : 1;
        const curve = new THREE.CatmullRomCurve3(t.p.map((q) => new THREE.Vector3(q[0], q[1], q[2])), false, 'centripetal');
        const at = (u: number) => (t.p.length > 2 ? curve.getPoint(u, Q) : Q.set(...(t.p[0] as [number, number, number])).lerp(new THREE.Vector3(...(t.p[1] as [number, number, number])), u));
        const base = P.length / 3;
        const flat = t.flat ?? 1;
        const push = (n: THREE.Vector3, x: number, y: number, z: number) => {
          P.push(x * m, y, z);
          N.push(n.x * m, n.y, n.z);
          C.push(...t.c);
        };
        for (let k = 0; k <= K; k++) {
          const u = k / K;
          const e = 0.02;
          T.copy(at(Math.min(1, u + e))).sub(at(Math.max(0, u - e)).clone()).normalize();
          A.set(1, 0, 0);
          if (Math.abs(T.x) > 0.85) A.set(0, 0, 1);
          A.addScaledVector(T, -A.dot(T)).normalize();
          B.crossVectors(T, A);
          const f = u * (t.r.length - 1);
          const i = Math.min(t.r.length - 2, Math.floor(f));
          const r = t.r[i] + (t.r[i + 1] - t.r[i]) * (f - i);
          const c = at(u).clone();
          for (let s = 0; s < sides; s++) {
            const a = (s / sides) * Math.PI * 2;
            const [ca, sa] = [Math.cos(a), Math.sin(a)];
            const n = new THREE.Vector3().addScaledVector(B, ca * flat).addScaledVector(A, sa).normalize();
            push(n, c.x + (B.x * ca + A.x * sa * flat) * r, c.y + (B.y * ca + A.y * sa * flat) * r, c.z + (B.z * ca + A.z * sa * flat) * r);
          }
        }
        const tri = (a: number, b: number, c: number) => (m > 0 ? idx.push(a, b, c) : idx.push(a, c, b));
        for (let k = 0; k < K; k++)
          for (let s = 0; s < sides; s++) {
            const a = base + k * sides + s;
            const b = base + k * sides + ((s + 1) % sides);
            tri(a, a + sides, b);
            tri(b, a + sides, b + sides);
          }
        // uçlar
        for (const [k, s] of [[0, -1], [K, 1]] as const) {
          const c = at(k / K).clone();
          T.copy(at(k ? 1 : 0.03)).sub(at(k ? 0.97 : 0).clone()).normalize().multiplyScalar(s);
          const o = P.length / 3;
          push(T, c.x + T.x * t.r[k ? t.r.length - 1 : 0] * 0.6, c.y + T.y * t.r[k ? t.r.length - 1 : 0] * 0.6, c.z + T.z * t.r[k ? t.r.length - 1 : 0] * 0.6);
          for (let q = 0; q < sides; q++) {
            const a = base + k * sides + q;
            const b = base + k * sides + ((q + 1) % sides);
            if (s > 0) tri(a, o, b);
            else tri(b, o, a);
          }
        }
      }
    return idx;
  };
  const iHi = grow(g.index!.array, 6, 3);
  const iLo = grow(lo.index!.array, 3, 1);
  const cs = g.attributes.aCol.itemSize;
  const pos = new THREE.Float32BufferAttribute(P, 3);
  const nor = new THREE.Float32BufferAttribute(N, 3);
  const col = new THREE.Float32BufferAttribute(C, cs);
  return [iHi, iLo].map((idx) => {
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', pos);
    q.setAttribute('normal', nor);
    q.setAttribute('aCol', col);
    q.setIndex(idx);
    q.boundingSphere = lo.boundingSphere;
    return q;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}
