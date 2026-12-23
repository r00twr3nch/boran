import * as THREE from 'three';
import { boxSdf, ellipsoid, limb, smax, smin, type Sdf } from '../render/sdf';
import { Kit, sini } from './kit';
import { clothMesh, part, type Person } from './people';

type C3 = [number, number, number];
const WOOD: C3 = [0.3, 0.15, 0.06];
const DARK: C3 = [0.1, 0.05, 0.025];
const TAU = Math.PI * 2;

/** Bağlama: armudi tekne, uzun sap, perdeler. Sap +x yönünde. */
export function saz() {
  const g = new THREE.Group();
  const bowl: Sdf = (x, y, z) => smax(smin(ellipsoid(x, y, z, -0.06, 0, 0, 0.17, 0.115, 0.1), limb(x, y, z, [0.05, 0, 0.0], [0.17, 0, 0.018], 0.05, 0.018), 0.05), z - 0.022, 0.006);
  g.add(part(bowl, [-0.25, -0.13, -0.12], [0.2, 0.13, 0.04], 0.0075, (p) => (p.z > 0.017 ? (Math.hypot(p.x + 0.03, p.y) < 0.014 ? [0.01, 0.008, 0.006, 0] : [0.46, 0.27, 0.12, 6]) : Math.sin(Math.atan2(p.z, p.y) * 14) > 0 ? [0.22, 0.09, 0.035, 6] : [0.34, 0.16, 0.06, 6])));
  const neck: Sdf = (x, y, z) => {
    let d = boxSdf(x, y, z, 0.43, 0, 0.018, 0.3, 0.013, 0.011, 0.005);
    d = Math.min(d, boxSdf(x, y, z, 0.76, 0, 0.012, 0.06, 0.019, 0.01, 0.005));
    for (let i = 0; i < 6; i++) d = Math.min(d, limb(x, y, z, [0.72 + (i % 3) * 0.032, 0, 0.012], [0.72 + (i % 3) * 0.032, i < 3 ? 0.042 : -0.042, 0.012], 0.004, 0.0065));
    return d;
  };
  g.add(part(neck, [0.1, -0.055, -0.005], [0.84, 0.055, 0.04], 0.0068, (p) => (Math.sin(p.x * 160) > 0.93 && p.x < 0.7 ? [0.6, 0.55, 0.42, 0] : [...DARK, 6])));
  return g;
}
export function hammer() {
  const f: Sdf = (x, y, z) => Math.min(limb(x, y, z, [0, 0, 0], [0, 0, 0.24], 0.011, 0.013), boxSdf(x, y, z, 0, 0, 0.235, 0.022, 0.058, 0.022, 0.006));
  return part(f, [-0.03, -0.07, -0.02], [0.03, 0.07, 0.27], 0.007, (p) => (p.z > 0.212 ? [0.35, 0.34, 0.33, 7] : [...WOOD, 6]));
}
export function chisel() {
  return part((x, y, z) => limb(x, y, z, [0, 0.05, 0], [0, -0.13, 0], 0.0095, 0.007), [-0.02, -0.15, -0.02], [0.02, 0.07, 0.02], 0.006, [0.35, 0.34, 0.33], 7);
}
/** Ustanın önündeki yarım işlenmiş bazalt: üstünde sekiz köşeli yıldız */
export function stoneBlock() {
  const f: Sdf = (x, y, z) => {
    const a = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const st = Math.max(Math.abs(Math.cos(a * 1)) * r, Math.abs(Math.sin(a)) * r);
    const st2 = Math.max(Math.abs(Math.cos(a + 0.785)) * r, Math.abs(Math.sin(a + 0.785)) * r);
    const star = Math.min(st, st2) - 0.12;
    let d = boxSdf(x, y, z, 0, 0.22, 0, 0.27, 0.22, 0.21, 0.012) + Math.sin(x * 90 + y * 50) * Math.sin(z * 80 - y * 70) * 0.0015;
    d = smax(d, -Math.max(Math.abs(star) - 0.011, 0.425 - y), 0.004);
    d = smax(d, -Math.max(Math.abs(r - 0.05) - 0.008, 0.428 - y), 0.004);
    return d;
  };
  return part(f, [-0.3, -0.02, -0.24], [0.3, 0.47, 0.24], 0.0125, [0.085, 0.085, 0.092], 8);
}
export function stool(h = 0.42) {
  const f: Sdf = (x, y, z) => {
    let d = smax(Math.hypot(x, z) - 0.17, Math.abs(y - h) - 0.022, 0.01);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      d = Math.min(d, limb(x, y, z, [Math.cos(a) * 0.1, h, Math.sin(a) * 0.1], [Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17], 0.02, 0.016));
    }
    return d;
  };
  return part(f, [-0.2, -0.02, -0.2], [0.2, h + 0.04, 0.2], 0.013, WOOD, 6);
}
export function hoe() {
  const f: Sdf = (x, y, z) => Math.min(limb(x, y, z, [0, -0.95, 0], [0, 0.62, 0], 0.014, 0.012), boxSdf(x, y + 0.95 - z * 0.4, z, 0, 0, 0.08, 0.075, 0.006, 0.085, 0.004));
  return part(f, [-0.09, -1.02, -0.03], [0.09, 0.66, 0.19], 0.0105, (p) => (p.y < -0.88 && p.z > 0.01 ? [0.24, 0.22, 0.2, 7] : [...WOOD, 6]));
}
/** Bakır tepsi, üstünde fincanlar ve cezve */
export function tray() {
  const k = new Kit();
  sini(k, 0.19, 0);
  k.fincan([-0.085, 0.003, 0.045], 0.6).fincan([0.045, 0.003, 0.1], 1.9).fincan([0.095, 0.003, -0.02], -0.4).cezve([-0.02, 0.003, -0.075], 2.4);
  return clothMesh(k.geometry());
}
/** Mey: ağızdan ellere uzanan kısa çift kamışlı üflemeli */
export function mey() {
  const f: Sdf = (x, y, z) => {
    let d = limb(x, y, z, [0, 0, 0], [0, 0, 0.27], 0.0125, 0.0135);
    d = Math.min(d, boxSdf(x, y, z, 0, 0, -0.035, 0.012, 0.004, 0.036, 0.003));
    for (let i = 0; i < 7; i++) d = Math.max(d, -(Math.hypot(x, y - 0.013, z - 0.05 - i * 0.028) - 0.0055));
    return d;
  };
  return part(f, [-0.02, -0.02, -0.08], [0.02, 0.02, 0.29], 0.0052, (p) => (p.z < 0 ? [0.52, 0.4, 0.2, 6] : [0.24, 0.1, 0.04, 6]));
}
/** Minder ve kilim */
export function cushion(col: C3 = [0.34, 0.05, 0.05], r = 0.42) {
  const f: Sdf = (x, y, z) => boxSdf(x, y, z, 0, 0.075, 0, r, 0.075, r * 0.85, 0.07) + Math.sin(x * 22) * Math.sin(z * 22) * 0.004;
  return part(f, [-r - 0.03, -0.02, -r], [r + 0.03, 0.18, r], 0.022, col, 3);
}

/** Kişiye işine göre eşya verir. */
export function equip(p: Person) {
  const put = (to: THREE.Object3D, o: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    to.add(o);
    o.traverse((m) => m instanceof THREE.Mesh && m.userData.depth && p.casters.push(m));
    return o;
  };
  switch (p.id) {
    case 'hanna':
      put(p.hand[0], hammer(), 0, -0.06, -0.02, 0.35, 0, 0);
      put(p.hand[1], chisel(), 0, -0.05, 0.02, -1.2, 0, 0.1);
      put(p.root, stoneBlock(), 0, 0.02, 0.62);
      put(p.root, stool(0.42), 0, 0, 0);
      break;
    case 'havva':
      put(p.spine, hoe(), 0.0, 0.2, 0.36, -0.12, 0, 0.1);
      break;
    case 'gulistan':
      put(p.spine, tray(), 0, 0.185, 0.36);
      break;
    case 'bekir':
      p.reed = { o: put(p.neck, mey(), 0, 0.045, 0.105, 0.62, 0, 0), up: { to: p.neck, p: [0, 0.045, 0.105, 0.62, 0, 0] }, down: { to: p.spine, p: [0.17, 0.13, 0.33, 1.45, 0, 1.25] } };
      put(p.root, cushion([0.1, 0.16, 0.2]), 0, -0.12, 0.05);
      break;
    case 'mirza':
      put(p.root, cushion(), 0, -0.12, 0.05);
      break;
    default:
  }
}
