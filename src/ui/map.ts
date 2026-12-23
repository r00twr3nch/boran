import { hash2 } from '../core/math';
import { EDGE, GATES, PLACES, RIVER_F, ROADS, WALL, hevselMask, edgeDist, riverAt, type PlaceId } from '../world/layout';
import { i18n } from './i18n';

const X0 = -600;
const Y0 = -500;
const W = 1500;
const H = 1840;
const f = (n: number) => n.toFixed(0);
const line = (p: readonly (readonly number[])[]) => 'M' + p.map((q) => `${f(q[0])} ${f(q[1])}`).join('L');

/** Dicle: örnek noktalarının iki yanından kıyı çizgileri. */
function banks() {
  const L: number[][] = [];
  const R: number[][] = [];
  for (let i = 0; i < RIVER_F.length; i++) {
    const a = RIVER_F[Math.max(0, i - 1)];
    const b = RIVER_F[Math.min(RIVER_F.length - 1, i + 1)];
    const p = RIVER_F[i];
    if (p[1] < Y0 - 150 || p[1] > Y0 + H + 150) continue;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const nz = (b[0] - a[0]) / l;
    L.push([p[0] + nx * p[2], p[1] + nz * p[2]]);
    R.push([p[0] - nx * p[2], p[1] - nz * p[2]]);
  }
  return { L, R };
}

let base = '';
/** Değişmeyen katmanlar bir kez çizilir: nehir, yamaç, yollar, bahçeler, sur. */
function ground() {
  if (base) return base;
  const { L, R } = banks();
  const river = `${line([...L, ...R.reverse()])}Z`;
  // yamaç taraması: platonun kenarından vadiye inen kısa çizgiler
  let slope = '';
  for (let i = 0; i < EDGE.length - 1; i++) {
    const [ax, ay] = EDGE[i];
    const [bx, by] = EDGE[i + 1];
    const l = Math.hypot(bx - ax, by - ay);
    const nx = (by - ay) / l;
    const ny = -(bx - ax) / l;
    for (let d = 0; d < l; d += 13) {
      const x = ax + ((bx - ax) * d) / l;
      const y = ay + ((by - ay) * d) / l;
      if (y < Y0 || y > Y0 + H) continue;
      const k = 12 + 16 * hash2(Math.round(x), Math.round(y));
      slope += `M${f(x + nx * 5)} ${f(y + ny * 5)}l${f(nx * k)} ${f(ny * k)}`;
    }
  }
  // bahçeler: kavak ve dut işaretleri
  let trees = '';
  for (let y = -240; y < 880; y += 40)
    for (let x = 380; x < 780; x += 40) {
      const px = x + (hash2(x, y) - 0.5) * 30;
      const py = y + (hash2(y, x) - 0.5) * 30;
      const r = riverAt(px, py);
      if (hevselMask(px, py, edgeDist(px, py), r.d, r.w) < 0.6) continue;
      trees += hash2(x + 7, y) > 0.45 ? `M${f(px)} ${f(py)}v-19q-7 9 0 19q7 -10 0 -19` : `M${f(px - 7)} ${f(py)}a7 7 0 1 1 14 0a7 7 0 1 1 -14 0`;
    }
  const k = PLACES.kirklar;
  let hill = '';
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const r = 58 + 8 * hash2(i, 5);
    hill += `M${f(k.x + Math.cos(a) * 30)} ${f(k.z + Math.sin(a) * 26)}L${f(k.x + Math.cos(a) * r)} ${f(k.z + Math.sin(a) * r * 0.86)}`;
  }
  const roads = ROADS.map((r) => `<path d="${line(r.p)}"/>`).join('');
  base = `<defs><pattern id="su" width="46" height="20" patternUnits="userSpaceOnUse"><path d="M0 10q11 -9 23 0t23 0" fill="none" stroke="#8fa3a6" stroke-width="3"/></pattern></defs>
<path d="${river}" fill="#2c3a3f"/><path d="${river}" fill="url(#su)" stroke="#8fa3a6" stroke-width="4"/>
<path d="${slope}" stroke="#8c8371" stroke-width="3"/><path d="${trees}" fill="none" stroke="#8f9c6a" stroke-width="3.4" stroke-linejoin="round"/>
<path d="${hill}" stroke="#8c8371" stroke-width="3.4"/>
<g fill="none" stroke="#bfb298" stroke-width="4" stroke-dasharray="16 11">${roads}</g>
<path d="M262 950L428 1018" stroke="#17181b" stroke-width="26"/><path d="M262 950L428 1018" stroke="#efe5d0" stroke-width="17"/><path d="M270 953L420 1015" stroke="#17181b" stroke-width="10" stroke-dasharray="9 6"/>
<path d="${line(WALL)}Z" fill="rgb(239 229 208 / 0.08)"/>
<g fill="none" stroke="#bfb298" stroke-width="7" opacity="0.8"><path d="M6 -380L44 362"/><path d="M-480 10L26 2L393 -6"/></g>
<path d="${line(WALL)}Z" fill="none" stroke="#efe5d0" stroke-width="13" stroke-linejoin="round"/>`;
  return base;
}

export interface MapState {
  places: PlaceId[];
  towers: { x: number; z: number; lit: boolean }[];
  bird: { x: number; z: number; yaw: number } | null;
  races: { x: number; z: number }[];
}

/** Defterin haritası. Kuzey yukarıda; dünya x sağa, z aşağıya. */
export function mapSvg(s: MapState) {
  const tr = i18n.lang === 'tr';
  const gate = GATES.map((g) => {
    const v = Math.abs(g.z) > 300;
    const lx = v ? g.x : g.x + (g.x < 0 ? 26 : 26);
    const ly = v ? g.z + (g.z < 0 ? -30 : 62) : g.z + (g.x < 0 ? 62 : -26);
    const nm = tr ? g.name : g.name.replace(/ Kapı$/, ' Gate').replace('Yeni', 'New');
    return `<path d="${v ? `M${g.x - 13} ${g.z}h26` : `M${g.x} ${g.z - 13}v26`}" stroke="#17181b" stroke-width="17"/><text x="${lx}" y="${ly}" text-anchor="${v ? 'middle' : 'start'}">${nm}</text>`;
  }).join('');
  const tow = s.towers.map((t) => `<circle cx="${f(t.x)}" cy="${f(t.z)}" r="${t.lit ? 11 : 8.5}" fill="${t.lit ? '#ffc46b' : '#17181b'}" stroke="${t.lit ? '#17181b' : '#efe5d0'}" stroke-width="${t.lit ? 3 : 4}"/>`).join('');
  const races = s.races.map((r) => `<circle cx="${f(r.x)}" cy="${f(r.z)}" r="21" fill="none" stroke="#ffc46b" stroke-width="6"/>`).join('');
  const pl = (Object.keys(PLACES) as PlaceId[])
    .map((id) => {
      const p = PLACES[id];
      const got = s.places.includes(id);
      return `<g class="yer-i${got ? ' var' : ''}" data-id="${id}" transform="translate(${p.x} ${p.z})"><rect x="-13" y="-13" width="26" height="26" transform="rotate(45)"/></g>`;
    })
    .join('');
  const b = s.bird;
  const bird = b ? `<path class="kus-i" d="M0 -34L20 22L0 9L-20 22Z" transform="translate(${f(b.x)} ${f(b.z)}) rotate(${f((b.yaw * 180) / Math.PI)})"/>` : '';
  return `<svg viewBox="${X0} ${Y0} ${W} ${H}" role="img" aria-label="${tr ? 'Harita' : 'Map'}">${ground()}${tow}<g class="kapi-i">${gate}</g><g class="su-i"><text transform="translate(806 -190) rotate(82)">${tr ? 'Dicle' : 'Tigris'}</text></g>${races}${pl}${bird}<g class="yon-i" transform="translate(-520 -400)"><path d="M0 46V-34M-13 -12L0 -38L13 -12"/><text x="0" y="-52" text-anchor="middle">${tr ? 'K' : 'N'}</text></g></svg>`;
}
