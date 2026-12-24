const bekle = (ms: number) => new Promise<void>((b) => setTimeout(b, ms));

/**
 * Dosya indirir. Sunucu ya da ağ anlık tökezlerse (5xx, 429, kopan bağlantı) kısa aralarla yeniden dener:
 * tek kaçan istek oyunu bir çalgısız bırakmasın. Kalıcı hatada (404 gibi) hemen vazgeçer.
 */
export async function indir(url: string, deneme = 4, ara = 350): Promise<ArrayBuffer> {
  for (let i = 1; ; i++) {
    let neden = 'bağlantı';
    let kalici = false;
    try {
      const r = await fetch(url);
      if (r.ok) return await r.arrayBuffer();
      neden = String(r.status);
      kalici = r.status < 500 && r.status !== 429;
    } catch {
      // ağ hatası: aşağıda yeniden denenir
    }
    if (kalici || i >= deneme) throw new Error(`${url}: ${neden}`);
    await bekle(ara * 2 ** (i - 1));
  }
}
