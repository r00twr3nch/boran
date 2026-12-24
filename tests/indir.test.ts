import { afterEach, describe, expect, it, vi } from 'vitest';
import { indir } from '../src/core/indir';

/** Sırayla verilen yanıtları döndüren sahte sunucu; sayı durum kodu, null kopan bağlantıdır. */
const sunucu = (...yanit: (number | null)[]) => {
  const f = vi.fn(async () => {
    const s = yanit.length > 1 ? yanit.shift()! : yanit[0];
    if (s === null) throw new TypeError('Failed to fetch');
    return new Response(s === 200 ? new Uint8Array([7, 8, 9]) : null, { status: s });
  });
  vi.stubGlobal('fetch', f);
  return f;
};
afterEach(() => vi.unstubAllGlobals());

describe('indirme', () => {
  it('anlık sunucu ve ağ hatalarından sonra dosyayı getirir', async () => {
    const f = sunucu(503, null, 200);
    expect([...new Uint8Array(await indir('a.mp3', 4, 0))]).toEqual([7, 8, 9]);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('olmayan dosyada diretmez', async () => {
    const f = sunucu(404);
    await expect(indir('yok.mp3', 4, 0)).rejects.toThrow('404');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('süren hatada sınırlı sayıda dener', async () => {
    const f = sunucu(503);
    await expect(indir('a.mp3', 4, 0)).rejects.toThrow('503');
    expect(f).toHaveBeenCalledTimes(4);
  });
});
