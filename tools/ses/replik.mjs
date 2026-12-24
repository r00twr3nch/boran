// Oyunda söylenen bütün Türkçe sözleri kaynak koddan toplar: [{ kisi, soz, id }]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const oku = (f) => readFileSync(fileURLToPath(new URL(`../../src/story/${f}`, import.meta.url)), 'utf8');
/** src/audio/soz.ts içindeki sozId ile aynı */
export const sozId = (kisi, soz) => {
  let h = 2166136261;
  for (const c of `${kisi}:${soz}`) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return h.toString(36);
};
const METIN = String.raw`T\('((?:[^'\\]|\\.)*)'`;
const hepsi = (s, re) => [...s.matchAll(new RegExp(re, 'g'))];

export function replikler() {
  const out = [];
  const ekle = (kisi, soz, tur) => {
    soz = soz.replace(/\\'/g, "'");
    if (!out.some((q) => q.kisi === kisi && q.soz === soz)) out.push({ kisi, soz, tur, id: sozId(kisi, soz) });
  };
  const bolum = oku('chapters.ts');
  const posta = oku('posta.ts');
  for (const s of [bolum, posta])
    for (const m of hepsi(s, String.raw`\.(say|call|montage)\('(\w+)', ([^\n]*)`)) {
      // koşullu sözde iki seçenek de söylenebilir
      const [ilk] = m[3].split(/, \{ (?:cam|shot|hold|act)|, \[look|\)\.catch/);
      for (const t of hepsi(ilk, METIN)) ekle(m[2], t[1], m[1]);
    }
  const script = oku('script.ts');
  const kita = script.slice(script.indexOf('VERSES'), script.indexOf('CHAPTERS'));
  const OKUR = ['hanna', 'gulistan', 'havva', 'bekir', 'mirza'];
  hepsi(kita, METIN).forEach((t, i) => ekle(OKUR[i >> 2], t[1], 'kita'));
  const mek = oku('mektup.ts');
  const ALICI = [];
  for (const m of mek.slice(mek.indexOf('MEKTUPLAR:'), mek.indexOf('export const TASINAN')).split(/\bfrom: '/).slice(1)) {
    const from = m.match(/^\w+/)[0];
    ALICI.push(m.match(/to: '(\w+)'/)[1]);
    for (const t of hepsi(m, METIN)) ekle(from, t[1], 'mektup');
  }
  const hal = mek.slice(mek.indexOf('export const HAL'), mek.indexOf('export const enAgir'));
  hepsi(hal, METIN).forEach((t, i) => ekle(ALICI[i >> 2], t[1], 'hal'));
  hepsi(mek.slice(mek.indexOf('export const ALTINCI')), METIN).forEach((t) => ekle('zelal', t[1], 'kita'));
  const soz = posta.slice(posta.indexOf('const SOZLER'), posta.indexOf('const IS:'));
  soz.split(/\n  \[\n/).slice(1).forEach((b, i) => {
    for (const l of b.split('\n')) for (const t of hepsi(l, METIN)) ekle(l.match(/kim: '(\w+)'/)?.[1] ?? ALICI[i], t[1], 'say');
  });
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const R = replikler();
  const K = {};
  for (const r of R) (K[r.kisi] ??= []).push(r);
  for (const [k, l] of Object.entries(K)) {
    console.log(`\n## ${k}: ${l.length} söz, ${l.reduce((s, q) => s + q.soz.length, 0)} harf`);
    if (process.argv[2]) l.forEach((q, i) => console.log(i, q.tur, q.soz));
  }
  console.log(R.length, 'söz', R.reduce((s, q) => s + q.soz.length, 0), 'harf', new Set(R.map((r) => r.id)).size, 'kimlik');
}
