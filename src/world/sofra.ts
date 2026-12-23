import * as THREE from 'three';
import { CAM, Kit, PORSELEN, YALDIZ, sini, type Col, type V3 } from '../people/kit';
import { clothMaterial } from '../people/people';
import { depthMaterial } from '../render/materials';
import { LAYER } from '../render/shared';

/** Mirza'nın damındaki çay sinisi: ayaklı bakır sini, emaye çaydanlık ve demlik, dört bardak, şekerlik. */
function caySofrasi() {
  const k = new Kit();
  k.lathe([0, 0, 0], [[0.25, 0], [0.26, 0.012], [0.235, 0.03], [0.17, 0.14], [0.165, 0.2], [0.22, 0.29], [0.25, 0.305]], 28, [0.44, 0.2, 0.1, 7]);
  sini(k, 0.6, 0.31);
  const y = 0.313;
  const E: Col = [0.05, 0.13, 0.2, 9];
  const W: Col = [0.55, 0.55, 0.5, 9];
  const S: Col = [0.02, 0.02, 0.024, 9];
  const c: V3 = [0.08, y, -0.06];
  // altta çaydanlık, üstte demlik
  k.lathe(c, [[0.085, 0], [0.108, 0.006], [0.118, 0.035], [0.112, 0.075], [0.088, 0.108], [0.066, 0.12, S], [0.064, 0.126, S], [0.058, 0.128]], 26, E);
  k.tube([[c[0] - 0.1, y + 0.045, c[2] + 0.02], [c[0] - 0.135, y + 0.066, c[2] + 0.028], [c[0] - 0.16, y + 0.105, c[2] + 0.034], [c[0] - 0.178, y + 0.128, c[2] + 0.038]], [0.021, 0.0155, 0.011, 0.009], E, 10);
  k.tube([[c[0] + 0.1, y + 0.092, c[2] - 0.02], [c[0] + 0.15, y + 0.11, c[2] - 0.03], [c[0] + 0.166, y + 0.075, c[2] - 0.033], [c[0] + 0.15, y + 0.035, c[2] - 0.03], [c[0] + 0.112, y + 0.03, c[2] - 0.022]], 0.0085, S, 8);
  const d: V3 = [c[0], y + 0.127, c[2]];
  k.lathe(d, [[0.05, 0], [0.062, 0.004], [0.072, 0.028], [0.068, 0.056], [0.052, 0.078], [0.042, 0.084, S], [0.044, 0.088], [0.036, 0.1], [0.014, 0.108], [0.007, 0.112, S], [0.0115, 0.121, S], [0.0095, 0.13, S], [0, 0.133, S]], 24, W);
  k.tube([[d[0] - 0.062, d[1] + 0.034, d[2] + 0.012], [d[0] - 0.088, d[1] + 0.05, d[2] + 0.018], [d[0] - 0.108, d[1] + 0.082, d[2] + 0.022]], [0.013, 0.009, 0.0065], W, 8);
  k.tube([[d[0] + 0.058, d[1] + 0.062, d[2] - 0.012], [d[0] + 0.098, d[1] + 0.07, d[2] - 0.02], [d[0] + 0.104, d[1] + 0.038, d[2] - 0.021], [d[0] + 0.066, d[1] + 0.022, d[2] - 0.014]], 0.0065, S, 8);
  k.cay([-0.3, y, -0.22], 2.2).cay([-0.33, y, 0.14], 0.4, 0.55).cay([0.26, y, 0.3], 1.1).cay([0.02, y, 0.36], 4.2, 0.9);
  // şekerlik
  const q: V3 = [-0.1, y, 0.12];
  k.lathe(q, [[0.03, 0], [0.034, 0.006], [0.056, 0.03], [0.06, 0.044, YALDIZ], [0.057, 0.045], [0.05, 0.03], [0, 0.022]], 22, PORSELEN);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const r = i < 7 ? 0.031 : 0.013;
    k.box([q[0] + Math.cos(a) * r, y + 0.033 + (i < 7 ? 0 : 0.012), q[2] + Math.sin(a) * r], [0.016, 0.013, 0.016], a * 1.7, [0.7, 0.69, 0.66, 9]);
  }
  return k.geometry();
}

/** Han avlusundaki sofra: peynir, zeytin, domates, bal; tandır ekmeği ve çay. */
function kahvalti() {
  const k = new Kit();
  sini(k, 0.42, 0.006);
  const y = 0.009;
  k.tabak([-0.17, y, -0.14], 0.085);
  for (let i = 0; i < 8; i++) k.box([-0.17 + ((i % 3) - 1) * 0.034, y + 0.02 + (i > 5 ? 0.018 : 0), -0.14 + ((i / 3) | 0) * 0.03 - 0.03 + (i > 5 ? -0.03 : 0)], [0.026, 0.018, 0.024], i * 0.7, [0.68, 0.64, 0.54, 9]);
  k.tabak([0.06, y, -0.23], 0.07);
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4;
    const r = 0.012 * Math.sqrt(i) * 1.05;
    k.ball([0.06 + Math.cos(a) * r, y + 0.017 + (i < 4 ? 0.012 : 0), -0.23 + Math.sin(a) * r], [0.0095, 0.0085, 0.0115], [0.018, 0.013, 0.016, 9], 7);
  }
  k.tabak([0.2, y, -0.02], 0.085);
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = i < 6 ? 0.042 : 0;
    k.lathe([0.2 + Math.cos(a) * r, y + 0.008 + i * 0.0015, -0.02 + Math.sin(a) * r], [[0.021, 0], [0.024, 0.004], [0.023, 0.009], [0.018, 0.0095, [0.6, 0.16, 0.07, 9]], [0, 0.0095, [0.62, 0.2, 0.09, 9]]], 12, [0.5, 0.045, 0.025, 9]);
  }
  k.lathe([-0.02, y, -0.02], [[0.026, 0], [0.032, 0.006], [0.044, 0.03], [0.045, 0.034, YALDIZ], [0.042, 0.034], [0.036, 0.022, [0.5, 0.25, 0.03, 9]], [0, 0.021, [0.55, 0.28, 0.035, 9]]], 18, CAM);
  // üst üste iki tandır ekmeği
  for (let i = 0; i < 2; i++) k.lathe([-0.21 + i * 0.03, y + i * 0.018, 0.13 - i * 0.02], [[0.085, 0], [0.104, 0.006], [0.107, 0.013], [0.098, 0.02], [0.084, 0.017, [0.42, 0.24, 0.1, 0]], [0.05, 0.019, [0.5, 0.31, 0.15, 0]], [0, 0.017, [0.52, 0.32, 0.15, 0]]], 20, [0.44, 0.26, 0.115, 0]);
  k.cay([0.04, y, 0.27], 1.4).cay([0.27, y, 0.17], 5.2, 0.8).cay([-0.31, y, -0.03], 3.4, 0.6);
  return k.geometry();
}

export interface SofraSpot { kind: 'cay' | 'kahvalti'; x: number; y: number; z: number; yaw: number }
export function sofralar(spots: SofraSpot[]) {
  const depth = depthMaterial({ key: 'cloth' });
  return (['cay', 'kahvalti'] as const).flatMap((kind) => {
    const S = spots.filter((s) => s.kind === kind);
    if (!S.length) return [];
    const m = new THREE.InstancedMesh(kind === 'cay' ? caySofrasi() : kahvalti(), clothMaterial(), S.length);
    const M = new THREE.Matrix4();
    S.forEach((s, i) => m.setMatrixAt(i, M.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z)));
    m.computeBoundingSphere();
    m.userData.depth = depth;
    m.layers.enable(LAYER.SHADOW_NEAR);
    return [m];
  });
}
