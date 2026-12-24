import type { Tier } from './quality';
import type { Lang } from '../ui/i18n';
import type { Iz } from '../story/rakip';
import { bosPosta, postaOku, type PostaKaydi } from '../story/mektup';
import { PLACES, type PlaceId } from '../world/layout';

export interface Settings {
  tier: Tier | 'auto';
  sens: number;
  invertY: boolean;
  volume: number;
  music: number;
  sfx: number;
  voices: number;
  shake: boolean;
  rumble: boolean;
  lang: Lang | null;
}
export interface SaveData {
  v: 1;
  /** açılmış en ileri bölüm */
  reached: number;
  /** kalınan bölüm */
  chapter: number;
  done: boolean;
  towers: number[];
  /** deftere yazılmış yerler */
  places: PlaceId[];
  /** Uçuş modelinin sürümü: yavaşlayan uçuşla eski yarış süreleri tutulamaz, silinir */
  ucus: number;
  /** yarışların en iyi süreleri (sn) */
  best: Record<string, number>;
  /** o sürelerin uçuş kaydı */
  iz: Record<string, Iz>;
  /** Güvercin Postası'nda nereye gelindi */
  posta: PostaKaydi;
  settings: Settings;
}
const KEY = 'boran.kayit';
const UCUS = 2;
export const fresh = (): SaveData => ({ v: 1, reached: 0, chapter: 0, done: false, towers: [], places: [], ucus: UCUS, best: {}, iz: {}, posta: bosPosta(), settings: { tier: 'auto', sens: 1, invertY: false, volume: 0.9, music: 0.85, sfx: 1, voices: 1, shake: true, rumble: true, lang: null } });

const num = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
/** Bozuk ya da eski kayıt oyunu kilitlememeli: her alan ayrı ayrı doğrulanır. */
export function parseSave(raw: string | null, chapters = 7): SaveData {
  const d = fresh();
  if (!raw) return d;
  let o: Partial<SaveData>;
  try {
    o = JSON.parse(raw);
  } catch {
    return d;
  }
  if (!o || typeof o !== 'object' || o.v !== 1) return d;
  d.reached = Math.floor(num(o.reached, 0, chapters - 1, 0));
  d.chapter = Math.min(d.reached, Math.floor(num(o.chapter, 0, chapters - 1, 0)));
  d.done = o.done === true;
  if (Array.isArray(o.towers)) d.towers = [...new Set(o.towers.filter((n) => Number.isInteger(n) && n >= 0 && n < 200))];
  if (Array.isArray(o.places)) d.places = [...new Set(o.places.filter((p) => typeof p === 'string' && Object.hasOwn(PLACES, p)))];
  if (o.ucus === UCUS && o.best && typeof o.best === 'object') for (const [k, v] of Object.entries(o.best)) if (/^[a-z]{1,12}$/.test(k) && typeof v === 'number' && v > 0 && v < 3600) d.best[k] = v;
  if (o.iz && typeof o.iz === 'object')
    for (const [k, v] of Object.entries(o.iz))
      if (k in d.best && Array.isArray(v?.s) && v.s.length < 80 && v.s.every((n) => typeof n === 'number' && Number.isFinite(n)) && typeof v.p === 'string' && v.p.length < 30000 && /^[A-Za-z0-9+/]+=*$/.test(v.p)) d.iz[k] = { s: v.s, p: v.p };
  d.posta = postaOku(o.posta);
  const s = (o.settings ?? {}) as Partial<Settings>;
  const t = d.settings;
  if (['auto', 'low', 'medium', 'high', 'ultra'].includes(s.tier as string)) t.tier = s.tier!;
  t.sens = num(s.sens, 0.2, 3, 1);
  t.volume = num(s.volume, 0, 1, 0.9);
  t.music = num(s.music, 0, 1, 0.85);
  t.sfx = num(s.sfx, 0, 1, 1);
  t.voices = num(s.voices, 0, 1, 1);
  t.invertY = s.invertY === true;
  t.shake = s.shake !== false;
  t.rumble = s.rumble !== false;
  t.lang = s.lang === 'tr' || s.lang === 'en' ? s.lang : null;
  return d;
}
/**
 * Gömülü çerçevelerde depolama kapalı olabilir. O zaman kayıt pencerenin adında taşınır:
 * sekme kapanınca gider ama kalite değişince yenilenen sayfa kaldığı yerden açılır.
 */
function oku(): string | null {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return s;
  } catch {
    /* depolama kapalı */
  }
  return window.name.startsWith(KEY) ? window.name.slice(KEY.length) : null;
}
export class Save {
  data: SaveData;
  constructor() {
    this.data = parseSave(oku());
  }
  write() {
    const s = JSON.stringify(this.data);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      window.name = KEY + s;
    }
  }
}
