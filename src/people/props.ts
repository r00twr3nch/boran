import * as THREE from 'three';
import { boxSdf, ellipsoid, limb, smax, smin, type Sdf } from '../render/sdf';
import { part, type Person } from './people';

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
  const cups: [number, number][] = [[-0.07, 0.04], [0.06, 0.07], [0.02, -0.07]];
  const f: Sdf = (x, y, z) => {
    const r = Math.hypot(x, z);
    let d = smax(r - 0.19, Math.abs(y) - 0.006, 0.004);
    d = Math.min(d, Math.hypot(r - 0.19, y - 0.012) - 0.009);
    for (const [cx, cz] of cups) {
      const q = Math.hypot(x - cx, z - cz);
      d = Math.min(d, smax(smax(q - 0.026 - Math.max(0, y - 0.02) * 0.15, Math.abs(y - 0.033) - 0.026, 0.004), -smax(q - 0.021, 0.02 - y, 0.003), 0.003));
    }
    const q = Math.hypot(x + 0.03, z + 0.05 - 0.0);
    void q;
    return d;
  };
  return part(f, [-0.21, -0.02, -0.21], [0.21, 0.07, 0.21], 0.0075, (p) => {
    for (const [cx, cz] of cups) {
      const q = Math.hypot(p.x - cx, p.z - cz);
      if (q < 0.034 && p.y > 0.009) return p.y < 0.05 && q < 0.0215 ? [0.03, 0.012, 0.005, 9] : [0.6, 0.57, 0.5, 9];
    }
    return [0.5, 0.2, 0.09, 7];
  });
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
/** Gemici feneri */
export function lantern() {
  const g = new THREE.Group();
  const f: Sdf = (x, y, z) => {
    const r = Math.hypot(x, z);
    let d = smax(r - 0.052, Math.abs(y - 0.018) - 0.018, 0.006);
    d = Math.min(d, smax(r - 0.046 + Math.max(0, y - 0.16) * 0.9, Math.abs(y - 0.18) - 0.022, 0.006));
    for (let i = 0; i < 4; i++) d = Math.min(d, limb(x, y, z, [Math.cos((i * TAU) / 4) * 0.045, 0.03, Math.sin((i * TAU) / 4) * 0.045], [Math.cos((i * TAU) / 4) * 0.04, 0.17, Math.sin((i * TAU) / 4) * 0.04], 0.0035, 0.0035));
    const q = Math.hypot(Math.hypot(x, y - 0.2) - 0.055, z) - 0.0035;
    return Math.min(d, y > 0.19 ? q : 1);
  };
  g.add(part(f, [-0.07, -0.01, -0.07], [0.07, 0.27, 0.07], 0.0062, [0.16, 0.12, 0.08], 7));
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.12, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.75, 0.25) }));
  gl.position.y = 0.095;
  g.add(gl);
  return g;
}
/** Minder ve kilim */
export function cushion(col: C3 = [0.34, 0.05, 0.05], r = 0.42) {
  const f: Sdf = (x, y, z) => boxSdf(x, y, z, 0, 0.075, 0, r, 0.075, r * 0.85, 0.07) + Math.sin(x * 22) * Math.sin(z * 22) * 0.004;
  return part(f, [-r - 0.03, -0.02, -r], [r + 0.03, 0.18, r], 0.022, col, 3);
}
/**
 * Kelek: şişirilmiş tulumların üstüne bağlanmış kavak sırıkları. Dicle'nin binlerce yıllık salı.
 */
export function kelek() {
  const f: Sdf = (x, y, z) => {
    let d = 1;
    for (let i = -3; i <= 3; i++) d = Math.min(d, limb(x, y, z, [i * 0.42, 0.34 + (i % 2) * 0.012, -1.75], [i * 0.42 + 0.03, 0.34, 1.75], 0.052, 0.045));
    for (let i = -4; i <= 4; i++) d = Math.min(d, limb(x, y, z, [-1.42, 0.43, i * 0.4 + 0.02], [1.42, 0.43, i * 0.4], 0.042, 0.05));
    return d + Math.sin(x * 31 + z * 23) * 0.002;
  };
  const g = new THREE.Group();
  g.add(part(f, [-1.55, 0.22, -1.86], [1.55, 0.52, 1.86], 0.031, [0.34, 0.24, 0.13], 6));
  const skins: Sdf = (x, y, z) => {
    const gx = Math.max(-1, Math.min(1, Math.round(x / 0.92)));
    const gz = Math.max(-1.5, Math.min(1.5, Math.round(z / 0.86 - 0.5) + 0.5));
    return ellipsoid(x, y, z, gx * 0.92, 0.1, gz * 0.86, 0.4, 0.21, 0.35) + Math.sin(x * 17 + z * 13) * 0.006;
  };
  g.add(part(skins, [-1.4, -0.14, -1.72], [1.4, 0.34, 1.72], 0.045, [0.17, 0.095, 0.05], 0));
  return g;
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
