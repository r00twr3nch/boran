import SURE from './sozler.json';

/**
 * Seslendirilmiş replikler: kişi ve Türkçe metinden dosya adı çıkar, süreler önden bilinir.
 * Metin değişirse kimlik de değişir; kaydı olmayan söz eskisi gibi kişinin çalgısıyla söylenir.
 */
export const SOZ_SURE = SURE as Record<string, number>;

export function sozId(kisi: string, soz: string) {
  let h = 2166136261;
  for (const c of `${kisi}:${soz}`) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  return h.toString(36);
}
