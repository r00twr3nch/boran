import type { PersonId } from '../people/people';
import { NAMES } from '../story/script';
import { MEKTUPLAR } from '../story/mektup';
import { cizimCiz, kagitCiz } from './kagit';
import { T, tx } from './i18n';

const YAZILAR = ['Mali', 'Kalam', 'Marck Script', 'Caveat', 'Patrick Hand', 'Bad Script'];
/** El yazılarını önden indirir: ilk mektup açıldığında harfler yerini değiştirmesin. */
export const yaziYukle = () => Promise.all(YAZILAR.map((y) => document.fonts?.load(`20px '${y}'`, 'ağıişöüç Aa')).filter(Boolean)).then(() => {}, () => {});

const CIZIM = T('Kömürle çizilmiş bir mektup: batan güneş, damda kocaman bir karpuz, beş çöp adam ve dama dayalı bir merdiven', 'A letter drawn in soot: a setting sun, a huge melon on a rooftop, five stick figures and a ladder against the roof');
const kimden = (i: number): T => {
  const m = MEKTUPLAR[i];
  const a = NAMES[m.from];
  const b = m.to === 'boran' ? T('Boran', 'Boran') : NAMES[m.to];
  return T(`Mektup. Yazan: ${a.tr}. Alan: ${b.tr}`, `Letter from ${a.en} to ${b.en}`);
};

export interface Kart {
  el: HTMLElement;
  /** Yazının ortaya çıkması (sn) ve rahat okuma süresi */
  yazim: number;
  sure: number;
  /** Her paragrafın başladığı an (sn): yazanın çalgısı buna uyar */
  sozler: { t: number; s: string }[];
  /** Kalanı bir kerede göster */
  coz(): void;
}

/** Mektup kartı: tuvalde kâğıt, üstünde el yazısıyla gerçek metin. Kök öğeye eklenmiş olarak döner. */
export function mektupKarti(root: HTMLElement, i: number, hal: string, yan: 'sag' | 'orta', okuma: (s: string) => number = () => 0): Kart {
  const m = MEKTUPLAR[i];
  const el = document.createElement('div');
  el.className = `mektup el-${m.from} k-${m.kagit} y-${yan}${hal.includes('i') ? ' islak' : ''}`;
  el.setAttribute('role', 'document');
  el.setAttribute('aria-label', tx(kimden(i)) + (m.hitap ? '' : `. ${tx(CIZIM)}`));
  el.style.setProperty('--egim', `${[-1.5, 1.2, -0.8, 1.6, -1.1, 0.9, -0.7][i]}deg`);
  const kagit = document.createElement('canvas');
  const ic = document.createElement('div');
  ic.className = 'mek-ic';
  el.append(kagit, ic);
  let t = 0.45;
  let toplam = 0;
  let kelime = 0;
  let sesli = false;
  const sozler: Kart['sozler'] = [];
  const satir = (cls: string, metin: string) => {
    const p = document.createElement('p');
    p.className = cls;
    sozler.push({ t, s: metin });
    // seslendirilen satır okunurken belirir: harfler sesin hızına uyar
    const ses = okuma(metin);
    sesli ||= ses > 0;
    const kac = metin.split(' ').reduce((a, w) => a + 0.05 + w.length * 0.019, 0);
    const hiz = ses ? Math.max(1, (ses * 0.94) / kac) : 1;
    const bas = t;
    metin.split(' ').forEach((w, k) => {
      if (k) p.append(' ');
      const s = document.createElement('span');
      s.textContent = w;
      s.style.setProperty('--g', `${t.toFixed(2)}s`);
      // ıslak kâğıtta kimi söz dağılır, ama okunur
      if ((kelime++ * 7 + i * 3) % 11 < 3) s.className = 'akti';
      p.append(s);
      t += (0.05 + w.length * 0.019) * hiz;
      toplam += w.length + 1;
    });
    t = Math.max(t, bas + ses) + (ses ? 0.42 : 0.28);
    ic.append(p);
  };
  let cizim: HTMLCanvasElement | null = null;
  if (m.hitap) {
    satir('hitap', tx(m.hitap));
    for (const p of m.metin) satir('', tx(p));
    satir('imza', tx(m.imza));
    if (m.not) satir('not2', tx(m.not));
    if (m.to === 'boran') {
      const w = document.createElement('div');
      w.className = 'imzalar';
      for (const id of ['mirza', 'hanna', 'gulistan', 'havva', 'bekir', 'haydar'] as PersonId[]) {
        const s = document.createElement('span');
        s.className = `el-${id}`;
        s.style.setProperty('--g', `${(t += 0.34).toFixed(2)}s`);
        // Havva'nın imzası bir karpuz
        if (id === 'havva') s.innerHTML = '<svg viewBox="0 0 48 30" role="img" aria-label="Havva"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M24 4.6C36 3.8 45.6 9 45.2 16S36 27 23.4 26.8 3 22.6 3.2 15 12 5.2 24.6 4.3"/><path d="M11.6 8l-1.8 3 1.6 3.2-1.7 3.2 1.6 3.2 2 2.6M19.4 5.4l-1.7 4 1.7 3.4-1.8 3.6 1.7 3.6-.6 6M28 5l1.5 4-1.7 3.6 1.7 3.6-1.6 3.6 1 6.4M36.4 7.2l1.6 3.4-1.5 3.2 1.6 3.2-1.8 3.2-1.6 3.2" stroke-width="1.4"/></g></svg>';
        else s.textContent = tx(id === 'mirza' ? T('Mirza', 'Mirza') : MEKTUPLAR.find((q) => q.from === id)!.imza);
        w.append(s);
      }
      ic.append(w);
    }
  } else {
    cizim = document.createElement('canvas');
    cizim.className = 'cizim';
    cizim.style.setProperty('--g', '0.4s');
    ic.append(cizim);
    sozler.push({ t: 0.6, s: 'hım hım hım hım' }, { t: 2.2, s: 'hım hım hım' });
    t = 3.4;
    satir('imza', tx(m.imza));
    toplam = 90;
  }
  root.append(el);
  // boyut yazıya göre; kâğıt ölçülünce çizilir
  const k = getComputedStyle(ic);
  const lh = parseFloat(k.lineHeight) || 27;
  const ilk = ic.firstElementChild as HTMLElement;
  kagitCiz(kagit, el.offsetWidth, el.offsetHeight, m.kagit, hal, i + 1, lh, ic.offsetTop + ilk.offsetTop + lh * 0.8);
  if (cizim) {
    const d = Math.min(2, devicePixelRatio || 1);
    const w = cizim.offsetWidth;
    const h = cizim.offsetHeight;
    cizim.width = Math.round(w * d);
    cizim.height = Math.round(h * d);
    const g = cizim.getContext('2d')!;
    g.scale(d, d);
    cizimCiz(g, w, h, hal.includes('i'));
  }
  void el.offsetHeight;
  el.classList.add('acik');
  return { el, yazim: t, sure: Math.max(t + (sesli ? 3.5 : 6), sesli ? 0 : 6 + toplam * 0.085), sozler, coz: () => el.classList.add('tam') };
}
