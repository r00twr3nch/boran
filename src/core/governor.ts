/**
 * Kare süresini izler, takılma sürerse sırayla kısar: önce iç çözünürlük, işe yaramıyorsa sahne yükü.
 * Her adımın gerçekten hız kazandırıp kazandırmadığını ölçer; ekran zaten 30 kareye kilitliyse
 * (pil tasarrufu gibi) boşuna görüntü bozmaz, hepsini geri açar.
 */
export class Governor {
  /** İç çözünürlük çarpanı (minScale..1) */
  scale = 1;
  /** Kısılan yük basamağı (0..maxShed) */
  shed = 0;
  avg = 16;
  private slow = 0;
  private fast = 0;
  private rest = 0;
  private wait = 25000;
  private calm = 1e9; // son geri açmadan beri geçen süre
  private prev: { scale: number; shed: number } | null = null; // geri açmadan önceki çalışan ayar
  private useless = false; // çözünürlük düşürmek işe yaramadı
  private base = 0; // kısmaya başlamadan önceki süre
  private from = 1; // sonuç alınamayan çözünürlük denemelerinin başladığı yer
  private probe: { by: 'scale' | 'shed'; from: number; t: number; sum: number; n: number } | null = null;

  constructor(readonly maxShed = 3, readonly minScale = 0.5) {}

  reset() {
    this.scale = 1;
    this.shed = 0;
    this.slow = this.fast = this.rest = 0;
    this.useless = false;
    this.probe = null;
    this.avg = 16;
    this.wait = 25000;
  }

  /** Bir kare süresi (ms) işler; ayar değiştiyse true döner. */
  step(ms: number): boolean {
    if (ms > 250) return false; // sekme değişimi, yükleme
    this.avg = this.avg * 0.94 + ms * 0.06;
    this.calm += ms;
    if (this.probe) return this.measure(ms);
    if (this.rest > 0) {
      this.rest -= ms;
      return false;
    }
    this.slow = this.avg > 21 ? this.slow + ms : 0;
    this.fast = this.avg < 17.3 ? this.fast + ms : 0;
    if (this.slow > 1500) return this.lower();
    if (this.fast > this.wait && (this.shed > 0 || this.scale < 1)) return this.raise();
    return false;
  }

  private lower() {
    this.slow = 0;
    if (this.prev && this.calm < 12000) {
      // yeni açılan ayar hemen takıldı: çalışan ayara dön, bir dahaki denemeyi geciktir
      this.wait = Math.min(300000, this.wait * 2);
      this.scale = this.prev.scale;
      this.shed = this.prev.shed;
      this.prev = null;
      this.avg = 16;
      return true;
    }
    if (this.scale === 1 && this.shed === 0) this.base = this.avg;
    if (this.scale > this.minScale && !this.useless) {
      this.from = this.scale;
      this.probe = { by: 'scale', from: this.avg, t: 0, sum: 0, n: 0 };
      this.scale = Math.max(this.minScale, this.scale * (this.avg > 33 ? 0.74 : 0.86));
      return true;
    }
    if (this.shed < this.maxShed) {
      this.probe = { by: 'shed', from: this.avg, t: 0, sum: 0, n: 0 };
      this.shed++;
      return true;
    }
    if (this.useless && this.scale > this.minScale) {
      this.useless = false; // yük azaldı; darboğaz yeniden doldurma hızı olabilir
      return false;
    }
    this.rest = 20000;
    return false;
  }

  private measure(ms: number) {
    const p = this.probe!;
    p.t += ms;
    if (p.t > 400) {
      p.sum += ms;
      p.n++;
    }
    if (p.t < 1500 || p.n < 12) return false;
    const now = p.sum / p.n;
    this.probe = null;
    this.avg = now;
    const gain = 1 - now / p.from;
    if (p.by === 'scale') {
      if (gain > 0.05) return false;
      if (this.scale > this.minScale) {
        // dikey eşlemede kazanç ancak bir sonraki basamakta görünebilir: sonuna kadar dene
        this.probe = { ...p, t: 0, sum: 0, n: 0 };
        this.scale = Math.max(this.minScale, this.scale * 0.74);
        return true;
      }
      this.useless = true;
      this.scale = this.from;
      return true;
    }
    if (gain > 0.05) {
      this.useless = false;
      return false;
    }
    if (this.shed === this.maxShed && now > this.base * 0.93) {
      // hiçbir adım işe yaramadı: ekran kilitli ya da darboğaz başka yerde
      this.scale = 1;
      this.shed = 0;
      this.useless = false;
      this.rest = 90000;
      return true;
    }
    return false;
  }

  private raise() {
    this.fast = 0;
    this.calm = 0;
    this.useless = false;
    this.prev = { scale: this.scale, shed: this.shed };
    if (this.shed > 0) this.shed--;
    else this.scale = Math.min(1, this.scale * 1.12);
    return true;
  }
}
