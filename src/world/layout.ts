import { type P2, noise2, polyDist, segDist, smooth } from '../core/math';

/**
 * Sur içi yerleşim planı. Gerçek coğrafyanın ~0.6 ölçekli, oynanışa göre sıkıştırılmış hâli.
 * x doğu, z güney, y yukarı. Merkez: Gazi Caddesi × Melik Ahmet kavşağı.
 */
export const WATER_Y = -46;

export const WALL: P2[] = [
  [0, -380], [120, -392], [235, -374], [330, -402], [430, -345], [450, -250], [402, -172], [386, -90], [394, -10], [374, 92], [332, 190], [264, 276],
  [168, 346], [58, 362], [-62, 352], [-206, 374], [-292, 332], [-366, 262], [-402, 170], [-456, 92], [-482, 8], [-456, -92], [-382, -186], [-290, -272], [-178, -342],
];

export interface Gate { name: string; x: number; z: number; w: number }
export const GATES: Gate[] = [
  { name: 'Dağ Kapı', x: 6, z: -380.5, w: 9 },
  { name: 'Urfa Kapı', x: -480.5, z: 12, w: 8 },
  { name: 'Mardin Kapı', x: 44, z: 361.8, w: 8 },
  { name: 'Yeni Kapı', x: 393, z: -6, w: 7 },
];

/** Adlandırılmış yerler — hikâye, HUD ve keşif bu tablodan beslenir. */
export const PLACES = {
  dam: { x: 212, z: 214, tr: 'Zelal’in Damı', en: 'Zelal’s Roof' },
  minare: { x: 128, z: 88, tr: 'Dört Ayaklı Minare', en: 'Four-Legged Minaret' },
  giragos: { x: 226, z: 78, tr: 'Surp Giragos', en: 'Surp Giragos' },
  uluCami: { x: -72, z: -58, tr: 'Ulu Cami', en: 'Great Mosque' },
  han: { x: 46, z: -46, tr: 'Hasan Paşa Hanı', en: 'Hasan Paşa Inn' },
  nebi: { x: -46, z: -262, tr: 'Nebi Camii', en: 'Nebi Mosque' },
  behram: { x: -128, z: 172, tr: 'Behram Paşa Camii', en: 'Behram Paşa Mosque' },
  safa: { x: -214, z: -72, tr: 'Safa Camii', en: 'Safa Mosque' },
  meryem: { x: -286, z: 176, tr: 'Meryem Ana Kilisesi', en: 'Church of the Virgin Mary' },
  ickale: { x: 356, z: -300, tr: 'İçkale', en: 'The Citadel' },
  fatih: { x: 96, z: 214, tr: 'Fatih Paşa Camii', en: 'Fatih Paşa Mosque' },
  keci: { x: 168, z: 358, tr: 'Keçi Burcu', en: 'The Goat Tower' },
  ulubeden: { x: -374, z: 268, tr: 'Ulu Beden', en: 'Ulu Beden Tower' },
  yedi: { x: -208, z: 384, tr: 'Yedi Kardeş Burcu', en: 'Seven Brothers Tower' },
  hevsel: { x: 545, z: 190, tr: 'Hevsel Bahçeleri', en: 'Hevsel Gardens' },
  boranhane: { x: 520, z: 330, tr: 'Boranhane', en: 'The Pigeon Tower' },
  kopru: { x: 338, z: 985, tr: 'On Gözlü Köprü', en: 'Ten-Eyed Bridge' },
  kirklar: { x: 96, z: 1236, tr: 'Kırklar Dağı', en: 'Kırklar Hill' },
  bostan: { x: 636, z: 436, tr: 'Dicle Bostanı', en: 'The Tigris Melon Patch' },
  oba: { x: -725, z: 252, tr: 'Kıl Çadır Obası', en: 'The Black-Tent Camp' },
  koy: { x: -150, z: -640, tr: 'Kerpiç Köy', en: 'The Mudbrick Village' },
  ucurtma: { x: 70, z: 170, tr: 'Uçurtmalı Dam', en: 'The Kite Roof' },
} as const;
export type PlaceId = keyof typeof PLACES;

/** Yapıların kaplayacağı, evlere kapalı alanlar: merkez + yarı boyut. */
export const RESERVED: { id: string; x: number; z: number; hx: number; hz: number }[] = [
  { id: 'uluCami', x: PLACES.uluCami.x, z: PLACES.uluCami.z, hx: 56, hz: 44 },
  { id: 'han', x: PLACES.han.x, z: PLACES.han.z, hx: 24, hz: 22 },
  { id: 'minare', x: PLACES.minare.x - 8, z: PLACES.minare.z, hx: 32, hz: 23 },
  { id: 'giragos', x: PLACES.giragos.x, z: PLACES.giragos.z, hx: 27, hz: 24 },
  { id: 'nebi', x: PLACES.nebi.x, z: PLACES.nebi.z, hx: 20, hz: 19 },
  { id: 'behram', x: PLACES.behram.x, z: PLACES.behram.z, hx: 23, hz: 23 },
  { id: 'safa', x: PLACES.safa.x, z: PLACES.safa.z, hx: 19, hz: 19 },
  { id: 'meryem', x: PLACES.meryem.x, z: PLACES.meryem.z, hx: 22, hz: 19 },
  { id: 'fatih', x: PLACES.fatih.x, z: PLACES.fatih.z, hx: 23, hz: 21 },
  { id: 'ickale', x: PLACES.ickale.x - 6, z: PLACES.ickale.z, hx: 80, hz: 76 },
  { id: 'dam', x: PLACES.dam.x, z: PLACES.dam.z, hx: 13, hz: 12 },
];

/** İçkale'nin höyüğü: şehrin ilk kurulduğu yer. Tepesindeki saray iç surun kapısına dönüktür (yaw). */
export const HOYUK = { x: 362, z: -314, r: 45, y: 10.4, yaw: -0.134 };
/** Höyüğün düzlüğe kattığı yükseklik; eteğinin dışında 0 */
export function hoyuk(x: number, z: number) {
  const X = x - HOYUK.x;
  const Z = z - HOYUK.z;
  const d = Math.hypot(X, Z);
  if (d > HOYUK.r + 9) return 0;
  const a = Math.atan2(Z, X);
  // eteği düzgün bir daire değildir: yıkıntı dilleri, sel yatakları
  const R = HOYUK.r + 2 * Math.sin(a * 2 + 2.6) + 1.2 * Math.sin(a * 5 + 0.4) + (noise2(X * 0.09 + 31, Z * 0.09 + 7) - 0.5) * 5;
  let h = smooth(1, 0.49, d / R);
  const k = 4 * h * (1 - h);
  // üst üste kurulmuş mahallelerin basamakları, aralarında yağmurun oyduğu çukurlar
  h += k * (0.032 * Math.sin(h * 15.7 + a) + (noise2(X * 0.16 + 5, Z * 0.16 + 3) - 0.5) * 0.17);
  return h * HOYUK.y;
}
/** Artuklu Kemeri: iç surun şehre açılan kapısı (yüzü güneye) */
export const KEMER = { x: 352, z: -240, w: 13.2, ow: 8 };
/** İç sur, Yeni Kapı yanından Dağ Kapı yanına: x, z ve düğümün türü (0 burç, 1 burçsuz uç, 2 burçsuz ve ardı boş) */
export const IC_SUR: readonly [number, number, 0 | 1 | 2][] = [
  [441, -238.5, 1], [417, -239.6, 0], [391, -240.2, 0], [KEMER.x + 13.4, KEMER.z, 0], [KEMER.x + 6.2, KEMER.z, 2], [KEMER.x - 6.2, KEMER.z, 1], [KEMER.x - 13.4, KEMER.z, 0],
  [314, -240.4, 0], [296, -241.5, 0], [286.8, -254, 0], [286.6, -279, 0], [286.8, -304, 0], [286.4, -329, 0], [284.6, -353, 0], [270.8, -379, 1],
];

/** Dicle'nin orta çizgisi (x, z) ve yarı genişliği. */
export const RIVER: [number, number, number][] = [
  [1040, -2600, 40], [900, -1900, 38], [880, -1300, 36], [905, -800, 34], [830, -420, 36], [752, -80, 32], [742, 220, 34], [660, 500, 36],
  [500, 760, 46], [345, 978, 66], [262, 1180, 50], [300, 1500, 40], [470, 1900, 40], [520, 2600, 44],
];
/** Vadinin batı kenarı: şehir platosunun bittiği hat. */
export const EDGE: P2[] = [
  [560, -2600], [640, -1500], [650, -940], [540, -540], [492, -400], [492, -240], [446, -150], [430, -20], [416, 96], [376, 212], [304, 306], [206, 392], [90, 428],
  [-30, 480], [-110, 610], [-120, 790], [-40, 930], [20, 1040], [70, 1120], [40, 1400], [120, 1800], [220, 2600],
];
export const EAST_EDGE_W = 430;

/** Yolların dönüm noktaları; dünyada `ROADS` olarak yumuşatılmış hâli kullanılır. */
const ROAD_PLAN: { p: P2[]; w: number }[] = [
  { p: [[6, -395], [0, -520], [-60, -760], [-140, -1200], [-120, -2000]], w: 5 },
  { p: [[-495, 12], [-640, 30], [-860, -20], [-1300, 60], [-2200, 40]], w: 5 },
  { p: [[44, 376], [60, 430], [130, 520], [120, 640], [180, 760], [236, 880], [262, 950]], w: 4.5 },
  { p: [[415, -8], [470, 20], [500, 90], [540, 180], [560, 300], [500, 460], [420, 620], [330, 800], [262, 950]], w: 3 },
  { p: [[428, 1018], [540, 1060], [760, 1100], [1200, 1060], [2200, 1300]], w: 5 },
];

/** Catmull-Rom ile kıvrımı yumuşatılmış yollar (8–10 m'de bir nokta). */
export const ROADS: { p: P2[]; w: number }[] = ROAD_PLAN.map(({ p, w }) => {
  const out: P2[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 14));
    for (let k = 0; k < n; k++) {
      const u = k / n;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u)) as P2);
    }
  }
  out.push(p[p.length - 1]);
  return { p: out, w };
});

export const riverAt = (x: number, z: number): { d: number; w: number; t: number } => {
  let d = 1e9;
  let w = 40;
  let tt = 0;
  for (let i = 0; i < RIVER_F.length - 1; i++) {
    const a = RIVER_F[i];
    const b = RIVER_F[i + 1];
    // nehir z'de tekdüze ilerler; uzak parçaları ele
    if (a[1] > z + 700 && i > 0) break;
    if (b[1] < z - 700 && i < RIVER_F.length - 2) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    const q = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (q < d) {
      d = q;
      w = a[2] + (b[2] - a[2]) * t;
      tt = i + t;
    }
  }
  return { d, w, t: tt };
};
/** Yumuşatılmış nehir örnekleri (Catmull-Rom). */
export const RIVER_F: [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  const P = RIVER;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < 10; k++) {
      const u = k / 10;
      out.push(
        [0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u * u + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * u * u * u)) as [number, number, number],
      );
    }
  }
  out.push([...P[P.length - 1]]);
  return out;
})();

/** Vadi kenarına işaretli uzaklık: + vadide (doğu/güney), − platoda. */
export const edgeDist = (x: number, z: number) => {
  let d = 1e9;
  let s = 1;
  for (let i = 0; i < EDGE.length - 1; i++) {
    const a = EDGE[i];
    const b = EDGE[i + 1];
    const q = segDist(x, z, a[0], a[1], b[0], b[1]);
    if (q < d - 1e-6) {
      d = q;
      // kuzeyden güneye giderken sol taraf doğu
      s = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0 ? 1 : -1;
    }
  }
  return d * s;
};
export const roadDist = (x: number, z: number, plan = false) => {
  let d = 1e9;
  for (const r of plan ? ROAD_PLAN : ROADS)
    for (let i = 0; i < r.p.length - 1; i++) {
      const a = r.p[i];
      const b = r.p[i + 1];
      if (x < Math.min(a[0], b[0]) - 30 || x > Math.max(a[0], b[0]) + 30 || z < Math.min(a[1], b[1]) - 30 || z > Math.max(a[1], b[1]) + 30) continue;
      d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1]) - r.w);
    }
  return d;
};
export const cityDist = (x: number, z: number) => polyDist(x, z, WALL);
/** Hevsel Bahçeleri: sur eteği ile nehir arası. */
export const hevselMask = (x: number, z: number, e: number, rd: number, rw: number) =>
  smooth(38, 66, e) * smooth(rw + 10, rw + 34, rd) * smooth(-420, -260, z) * smooth(900, 780, z) * (x < 780 ? 1 : 0);
