/**
 * BORAN yazısı: harfler Diyarbakır yapılarının sivri kemerlerinden, dolgu ise
 * siyah bazalt / beyaz kireçtaşı sıralarından oluşur.
 */
const L: Record<string, [string, number]> = {
  B: ['M0 0H44Q67 4 67 27Q67 43 55 49Q71 56 71 75Q71 100 44 100H0ZM20 18V40H39Q47 38 47 29Q47 20 39 18ZM20 58V82H42Q51 80 51 70Q51 60 42 58Z', 71],
  O: ['M0 100V42Q1 14 36 0Q71 14 72 42V100ZM20 82H52V46Q51 31 36 23Q21 31 20 46Z', 72],
  R: ['M0 0H44Q68 4 68 31Q68 51 52 58L73 100H50L32 62H20V100H0ZM20 18V44H39Q48 42 48 31Q48 20 39 18Z', 73],
  A: ['M0 100V42Q1 14 36 0Q71 14 72 42V100H52V76H20V100ZM20 58H52V46Q51 31 36 23Q21 31 20 46Z', 72],
  N: ['M0 100V0H17L52 58V0H72V100H55L20 42V100Z', 72],
};
export function logo(cls = 'logo') {
  let x = 0;
  let d = '';
  for (const ch of 'BORAN') {
    const [p, w] = L[ch];
    d += `<path transform="translate(${x} 0)" d="${p}"/>`;
    x += w + 13;
  }
  const W = x - 13;
  const id = `st-${cls}`;
  const rows = [0, 15, 28, 43, 57, 71, 85, 100];
  let r = '';
  for (let i = 0; i < 7; i++) {
    const y = rows[i];
    const h = rows[i + 1] - y;
    r += `<rect x="-4" y="${y}" width="${W + 8}" height="${h}" fill="${i % 2 ? '#26272b' : '#efe5d0'}"/>`;
    // derzler
    for (let k = 0; k < W / 34 + 1; k++) r += `<rect x="${k * 34 + (i % 2) * 17 + ((i * 7 + k * 5) % 9) - 6}" y="${y}" width="0.9" height="${h}" fill="${i % 2 ? '#0f1012' : '#bcae92'}"/>`;
  }
  return `<svg class="${cls}" viewBox="-3 -3 ${W + 6} 106" role="img" aria-label="BORAN"><defs><clipPath id="${id}">${d}</clipPath></defs><g clip-path="url(#${id})">${r}</g><g fill="none" stroke="#efe5d0" stroke-width="1.5" stroke-linejoin="round">${d}</g></svg>`;
}
