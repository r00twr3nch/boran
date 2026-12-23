/** Kalite kademeleri ve otomatik seçim. */
export type Tier = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  tier: Tier;
  maxPixels: number; // iç çözünürlük üst sınırı (piksel)
  msaa: number;
  shadow: [number, number, number];
  ao: boolean;
  clouds: number; // 0 kapalı (2B), 1 orta, 2 yüksek
  shafts: number; // ışık huzmesi örnek sayısı, 0 kapalı
  reflection: number; // yansıma ölçeği, 0 = yalnız gökyüzü
  grass: number; // ot yaprağı sayısı
  foliage: number; // ağaç yoğunluğu çarpanı
  texture: number; // pişirilen doku boyutu
  cityLod: number; // yüksek ayrıntı mesafesi (m)
  flock: number; // ambiyans kuş sayısı
  dof: boolean;
}

const T: Record<Tier, Omit<Quality, 'tier'>> = {
  low: { maxPixels: 1.0e6, msaa: 0, shadow: [1024, 1024, 2048], ao: false, clouds: 0, shafts: 0, reflection: 0.25, grass: 0, foliage: 0.5, texture: 512, cityLod: 160, flock: 500, dof: false },
  medium: { maxPixels: 1.6e6, msaa: 2, shadow: [1536, 1536, 2048], ao: true, clouds: 1, shafts: 12, reflection: 0.35, grass: 14000, foliage: 0.75, texture: 512, cityLod: 240, flock: 1200, dof: true },
  high: { maxPixels: 2.6e6, msaa: 4, shadow: [2048, 2048, 4096], ao: true, clouds: 1, shafts: 18, reflection: 0.5, grass: 36000, foliage: 1, texture: 1024, cityLod: 340, flock: 2400, dof: true },
  ultra: { maxPixels: 5.6e6, msaa: 4, shadow: [3072, 3072, 4096], ao: true, clouds: 2, shafts: 28, reflection: 0.65, grass: 70000, foliage: 1.15, texture: 1024, cityLod: 520, flock: 4000, dof: true },
};

export const makeQuality = (tier: Tier): Quality => ({ tier, ...T[tier] });

export function detectTier(gl: WebGL2RenderingContext): Tier {
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase();
  } catch {
    /* gizlilik ayarları ismi saklayabilir */
  }
  const mobile = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (mobile) return /apple gpu|adreno.*(7[3-9]\d|8\d\d)|xclipse/.test(name) ? 'medium' : 'low';
  if (/rtx|radeon rx (6[7-9]|7[6-9]|9)\d\d|m[1-9] (max|ultra)|arc b/.test(name)) return 'ultra';
  if (/apple m\d|geforce gtx 1[0-6][6-8]0|gtx|radeon rx|radeon pro|arc a|quadro|apple gpu/.test(name)) return 'high';
  if (/intel|uhd|iris|vega|radeon graphics|mali|adreno/.test(name)) return 'medium';
  return 'high';
}
