import * as THREE from 'three';

/**
 * Izgara kümeleme ile seyreltme: köşe belleği ortak kalır, yalnız daha kısa bir dizin üretilir.
 * Uzaktaki insanlar ve gölgeler için; yakın plan her zaman özgün örgüyü kullanır.
 */
export function thin(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  const src = g.index!.array;
  const rep = new Map<number, number>();
  const to = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = (Math.floor(p.getX(i) / cell) + 512) * 1048576 + (Math.floor(p.getY(i) / cell) + 512) * 1024 + Math.floor(p.getZ(i) / cell) + 512;
    const r = rep.get(k);
    if (r === undefined) rep.set(k, (to[i] = i));
    else to[i] = r;
  }
  const out: number[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < src.length; i += 3) {
    const a = to[src[i]];
    const b = to[src[i + 1]];
    const c = to[src[i + 2]];
    if (a === b || b === c || a === c) continue;
    const m = Math.min(a, b, c);
    const key = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a, b, c);
  }
  const q = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
  q.setIndex(p.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(out), 1) : new THREE.BufferAttribute(new Uint16Array(out), 1));
  if (!g.boundingSphere) g.computeBoundingSphere();
  q.boundingSphere = g.boundingSphere;
  q.boundingBox = g.boundingBox;
  return q;
}
