import type { Save } from '../core/save';
import type { Game } from '../game/game';
import type { PersonId } from '../people/people';
import { IZ_AD, MEKTUPLAR, TASINAN, VARIS, YOL, type Iz } from '../story/mektup';
import { NOTES, PLACE_IDS, placeName, whereabouts } from '../story/places';
import { RACES, RANKS, clock, rankOf, track } from '../story/races';
import type { PlaceId } from '../world/layout';
import { M, T, tx } from './i18n';
import { cizimCiz, kagitCiz } from './kagit';
import { esc, h, type El } from './el';
import { mapSvg } from './map';

export type Sekme = 'yer' | 'yaris' | 'mektup';
const SEKMELER: [Sekme, T][] = [
  ['yer', M.places],
  ['yaris', M.races],
  ['mektup', M.letters],
];

export interface DefterOrtami {
  g: Game;
  save: Save;
  /** Oyun içinden açıldı: kuş ve sıradaki durak haritada görünür */
  ucusta: boolean;
  durak: { x: number; z: number } | null;
  sekme: Sekme;
  secildi(s: Sekme): void;
  /** Mektubu kartında yeniden aç */
  oku(i: number, hal: string): void;
  /** Mektupları baştan taşı */
  yeniden(): void;
}
export interface Defter {
  el: El;
  /** Yan sekmeye geç (oyun kolunun omuz tuşları) */
  kay(yon: number): void;
}

/** Kâğıdın yolda aldığı izler, cümle olarak */
export function durum(hal: string): T {
  const k = (hal ? [...hal] : ['temiz']) as (Iz | 'temiz')[];
  const dizi = (l: 'tr' | 'en', ve: string) => k.map((q) => IZ_AD[q][l]).join(', ').replace(/, ([^,]*)$/, ` ${ve} $1`);
  const tr = dizi('tr', 've');
  return T(`${tr[0].toLocaleUpperCase('tr')}${tr.slice(1)} ulaştı`, `Arrived ${dizi('en', 'and')}`);
}

const MUREKKEP: Partial<Record<PersonId, string>> = { zelal: '#3a4568', hanna: '#2a2320', gulistan: '#362a55', bekir: '#22435f', haydar: '#4b2c61' };
/** Mektubun küçük resmi: kendi kâğıdı, kendi izleri, uzaktan seçilen satırları */
function kucukKagit(i: number, hal: string) {
  const m = MEKTUPLAR[i];
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  const W = 230;
  const H = 176;
  const satir = 19;
  kagitCiz(c, W, H, m.kagit, hal, i + 1, satir, 42);
  const g = c.getContext('2d')!;
  const k = c.width / W;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.globalCompositeOperation = 'source-over';
  if (!m.hitap) {
    g.translate(0, 8);
    cizimCiz(g, W, H - 16, hal.includes('i'));
    return c;
  }
  g.strokeStyle = MUREKKEP[m.from] ?? '#2c2724';
  g.globalAlpha = hal.includes('i') ? 0.5 : 0.75;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.beginPath();
  const ust = m.kagit === 'han' ? 74 : 40;
  for (let y = ust, n = 0; y < H - 22; y += satir, n++) {
    const son = n === 0 ? 80 : y + satir >= H - 22 ? 120 : W - 34 - ((n * 29) % 37);
    for (let x = n === 1 ? 44 : 30, q = i * 5 + n * 3; x < son; q++) {
      const l = 10 + ((q * 17) % 23);
      g.moveTo(x, y);
      for (let s = 3; s <= l; s += 3) g.lineTo(x + s, y + ((s / 3) % 2 ? -3 : 1.4) * (0.6 + ((q + s) % 3) * 0.35));
      x += l + 7;
    }
  }
  g.stroke();
  return c;
}

/** Defter: solda harita, sağda yerler; hikâye bitince yarışlar ve mektuplar da. */
export function defterKur(o: DefterOrtami): Defter {
  const d = o.save.data;
  const f = o.g.player.flight;
  const harita = h('div', 'harita', mapSvg({
    places: d.places,
    towers: o.g.world.walls.towers.map((t, i) => ({ x: t.x, z: t.z, lit: d.towers.includes(i) })),
    bird: o.ucusta ? { x: f.pos.x, z: f.pos.z, yaw: f.yaw } : null,
    races: d.done ? RACES.map((r) => ({ id: r.id, pts: track(r.id, o.g.world) })) : [],
    letter: o.durak,
  }));
  const isaretler = harita.querySelectorAll<SVGElement>('[data-id]');
  const isaretle = (id: string | null) => isaretler.forEach((e) => e.classList.toggle('sec-i', e.dataset.id === id));
  /** Üstüne gelinen ya da seçilen satır haritada yanar. */
  const secilir = (b: El, f: () => void) => (b.onfocus = b.onmouseenter = b.onclick = f);

  // ---------------------------------------------------------------- yerler
  let goster: (id: PlaceId) => void = () => {};
  const yerler = () => {
    const note = h('div', 'yernotu');
    note.setAttribute('aria-live', 'polite');
    const list = h('div', 'yerler');
    goster = (id) => {
      note.innerHTML = `<h3>${esc(tx(placeName(id)))}</h3><p>${esc(tx(d.places.includes(id) ? NOTES[id].note : whereabouts(id)))}</p>`;
      isaretle(id);
      list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === id)));
    };
    for (const id of PLACE_IDS) {
      const b = h('button', d.places.includes(id) ? 'var' : '', esc(tx(placeName(id))));
      b.dataset.id = id;
      secilir(b, () => goster(id));
      list.append(b);
    }
    goster(d.places.at(-1) ?? 'dam');
    return [list, note];
  };

  // ---------------------------------------------------------------- yarışlar
  const yarislar = () => {
    const w = h('div', 'yarislar');
    for (const r of RACES) {
      const t = d.best[r.id];
      const k = t ? rankOf(r, t) : 0;
      const rakip = k === 2 ? T('Rakip: kendi uçuşun', 'Rival: your own flight') : T(`Rakip: saksağan, ${clock(k ? r.gold : r.silver)}`, `Rival: the magpie, ${clock(k ? r.gold : r.silver)}`);
      const b = h('button', 'yaris', `<b>${esc(tx(r.name))}</b><span>${t ? `${clock(t)}<i>${tx(RANKS[k])}</i>` : tx(M.noTime)}</span><small>${esc(tx(r.sub))}</small><small>${esc(tx(rakip))}</small>`);
      secilir(b, () => isaretle(r.id));
      w.append(b);
    }
    isaretle(RACES[0].id);
    return [w];
  };

  // ---------------------------------------------------------------- mektuplar
  const mektuplar = () => {
    const { n, hal } = d.posta;
    const w = h('div', 'mektuplar');
    isaretle(null);
    for (let i = 0; i < Math.min(n, MEKTUPLAR.length); i++) {
      const iz = hal[i] ?? '';
      const b = h('button', 'zarf', `<b>${esc(tx(YOL[i]))}</b><small>${esc(tx(i === TASINAN ? M.toYou : durum(iz)))}</small>`);
      b.prepend(kucukKagit(i, iz));
      b.onfocus = b.onmouseenter = () => isaretle(VARIS[i]);
      b.onclick = () => o.oku(i, iz);
      w.append(b);
    }
    const not = (t: T) => w.append(h('p', 'posta-not', esc(tx(t))));
    if (n < TASINAN && (n > 0 || o.durak)) w.append(h('div', 'zarf yolda', `<i></i><b>${esc(tx(YOL[n]))}</b><small>${esc(tx(M.onLeg))}</small>`));
    else if (n === 0) not(M.zelalWaits);
    else if (n === TASINAN) not(M.gathering);
    else {
      let emin = false;
      const b = h('button', 'tekrar', esc(tx(M.carryAgain)));
      b.onclick = () => {
        if (emin) return o.yeniden();
        emin = true;
        b.textContent = tx(M.carrySure);
      };
      b.onblur = () => {
        emin = false;
        b.textContent = tx(M.carryAgain);
      };
      w.append(b);
    }
    return [w];
  };

  // ---------------------------------------------------------------- sekmeler
  const sayfa = h('div', 'sayfa');
  const yazi = h('div', 'yazi');
  const KUR: Record<Sekme, () => El[]> = { yer: yerler, yaris: yarislar, mektup: mektuplar };
  let sekme: Sekme = d.done ? o.sekme : 'yer';
  const dugme = new Map<Sekme, El>();
  const ac = (s: Sekme) => {
    sekme = s;
    sayfa.replaceChildren(...KUR[s]());
    for (const [k, b] of dugme) {
      b.setAttribute('aria-selected', String(k === s));
      b.tabIndex = k === s ? 0 : -1;
    }
    o.secildi(s);
  };
  const kay = (yon: number) => {
    if (!d.done) return;
    const i = SEKMELER.findIndex(([s]) => s === sekme);
    const s = SEKMELER[(i + yon + SEKMELER.length) % SEKMELER.length][0];
    ac(s);
    dugme.get(s)!.focus();
  };
  if (d.done) {
    const bar = h('div', 'sekmeler');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', tx(M.book));
    sayfa.setAttribute('role', 'tabpanel');
    for (const [s, ad] of SEKMELER) {
      const b = h('button', '', esc(tx(ad)));
      b.setAttribute('role', 'tab');
      b.onclick = () => ac(s);
      dugme.set(s, b);
      bar.append(b);
    }
    bar.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') kay(e.key === 'ArrowRight' ? 1 : -1);
    };
    yazi.append(bar);
  }
  yazi.append(sayfa);
  harita.querySelectorAll<SVGElement>('.yer-i').forEach((e) => e.addEventListener('pointerdown', () => {
    if (sekme !== 'yer') ac('yer');
    goster(e.dataset.id as PlaceId);
  }));
  ac(sekme);
  const el = h('div', 'defter');
  el.append(harita, yazi);
  return { el, kay };
}
