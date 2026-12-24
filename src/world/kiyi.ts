import { Rng } from '../core/math';
import { TEX } from '../render/textures';
import { BEZ, DESEN, DUZ, METAL, type MeshBuilder, type RGB, type V3 } from './builder';
import { fener, rope } from './dam';
import { govde, kaya, sirik } from './kelek';
import { BAKIR, boru } from './tezgah';

/**
 * Bekir Emmi'nin kıyısı: suya uzanan yassı bazalt, üstünde köz, çaydanlık, olta ve sepet.
 * Yerel eksende x kaya boyunca, −z nehre ve köprüye bakar; y = 0 su yüzü.
 */
export const UST = 0.72;
export const OTURAN: V3 = [-0.6, UST, 0.02];
export const TUNEK: V3 = [0.92, UST + 0.27, -0.08];

const DEMIR: RGB = [0.42, 0.4, 0.38];
const SAZ: RGB = [1.3, 1.06, 0.68];

/** İnce belli bardak: içinde çay */
function bardak(mb: MeshBuilder, x: number, y: number, z: number) {
  mb.lathe(x, z, [[0.045, y], [0.052, y + 0.006], [0.03, y + 0.008]], 12, DUZ, { tint: [1.5, 1.46, 1.38] });
  mb.lathe(x, z, [[0.018, y + 0.008], [0.021, y + 0.03], [0.017, y + 0.045], [0.024, y + 0.068]], 10, DUZ, { tint: [1.12, 0.42, 0.14] });
  mb.lathe(x, z, [[0.024, y + 0.068], [0.026, y + 0.078]], 10, DUZ, { tint: [1.5, 1.5, 1.46] });
}

export function kiyi(mb: MeshBuilder, seed: number) {
  const r = new Rng(seed);
  const y = UST - 0.012;
  // yassı kaya ve kuşun konduğu taş
  kaya(mb, 31, 0, 0, 1, 0, 18, { E: [2.35, 1.1, 1.5], yaw: 0, duz: 0.8 });
  kaya(mb, 47, TUNEK[0], TUNEK[2], 0.36, UST, 9, { E: [0.44, 0.42, 0.37], yaw: 0.5, duz: 0.78 });

  // köz: üç taş, küllenmiş odun, isli çaydanlık
  const [fx, fz] = [-1.42, 0.42];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.2566 + 0.4;
    kaya(mb, 70 + k, fx + Math.cos(a) * 0.23, fz + Math.sin(a) * 0.23, 0.095, y + 0.02, 4);
  }
  mb.disc(fx, y + 0.02, fz, 0.2, 12, TEX.TOPRAK, { tint: [0.5, 0.48, 0.47], scale: 0.2 });
  mb.disc(fx, y + 0.028, fz, 0.12, 9, DUZ, { tint: [1.5, 0.62, 0.22], glow: 0.55 });
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + 0.2;
    govde(mb, [[fx + Math.cos(a) * 0.03, y + 0.055, fz + Math.sin(a) * 0.03, 0.02], [fx + Math.cos(a) * 0.27, y + 0.035, fz + Math.sin(a) * 0.27, 0.023]], 6, TEX.AHSAP, [0.34, 0.31, 0.29]);
  }
  mb.push(fx, y + 0.1, fz, 0.9);
  mb.lathe(0, 0, [[0.004, 0], [0.075, 0.004], [0.1, 0.03], [0.102, 0.08], [0.074, 0.125], [0.05, 0.136], [0.052, 0.142], [0.03, 0.152], [0.012, 0.158], [0.016, 0.172], [0.004, 0.18]], 14, METAL, { tint: DEMIR });
  boru(mb, [[0.09, 0.06, 0], [0.135, 0.09, 0], [0.16, 0.14, 0]], 0.012, DEMIR);
  boru(mb, [[-0.07, 0.12, 0], [-0.1, 0.18, 0], [-0.04, 0.235, 0], [0.04, 0.235, 0], [0.09, 0.18, 0], [0.068, 0.122, 0]], 0.0065, DEMIR);
  mb.pop();

  // tepsi ve bardaklar
  const [tx, tz] = [-0.02, 0.6];
  mb.lathe(tx, tz, [[0.004, y + 0.012], [0.165, y + 0.012], [0.18, y + 0.024], [0.186, y + 0.022], [0.17, y + 0.004]], 20, METAL, { tint: BAKIR });
  bardak(mb, tx - 0.07, y + 0.014, tz - 0.02);
  bardak(mb, tx + 0.06, y + 0.014, tz + 0.05);

  // olta: çatala dayalı kamış, misina ve mantar
  sirik(mb, r, [0.2, y - 0.02, -0.62], [0.24, y + 0.38, -0.74], 0.016, 0.012, 0.004);
  for (const s of [-1, 1]) sirik(mb, r, [0.24, y + 0.37, -0.74], [0.24 + s * 0.05, y + 0.46, -0.76], 0.009, 0.006, 0.001);
  const ucu: V3 = [0.62, y + 1.62, -3.7];
  govde(mb, [[0.13, y + 0.03, 0.22, 0.014], [0.24, y + 0.41, -0.75, 0.012], [0.4, y + 0.98, -2.1, 0.008], [0.52, y + 1.4, -3.05, 0.005], [...ucu, 0.0025]], 6, TEX.AHSAP, SAZ);
  mb.detail(() => {
    rope(mb, ucu, [0.7, 0.03, -4.5], 0.12, 0.0022, 8, [1.6, 1.6, 1.55]);
    mb.lathe(0.7, -4.5, [[0.004, -0.03], [0.02, 0.0], [0.016, 0.03], [0.004, 0.05]], 7, DUZ, { tint: [1.5, 1.1, 0.7] });
  });
  kaya(mb, 91, 0.13, 0.3, 0.085, y + 0.05, 4);

  // balık sepeti: saz örgü, kapağı yarı açık
  mb.push(-1.06, y, -0.62, 0.5);
  mb.lathe(0, 0, [[0.13, 0], [0.18, 0.08], [0.19, 0.17], [0.165, 0.25], [0.178, 0.262], [0.15, 0.255]], 16, BEZ, { tint: SAZ, desen: DESEN.sepet, ur: 0.19 });
  mb.lathe(0.05, 0.03, [[0.004, 0.31], [0.1, 0.3], [0.172, 0.268], [0.165, 0.26]], 16, BEZ, { tint: [1.16, 0.94, 0.6], desen: DESEN.sepet, ur: 0.16 });
  boru(mb, [[-0.17, 0.2, 0], [-0.13, 0.42, 0], [0, 0.49, 0], [0.13, 0.42, 0], [0.17, 0.2, 0]], 0.009, SAZ);
  mb.pop();
  fener(mb, -0.66, y + 0.055, -0.78, 1.1);
}
