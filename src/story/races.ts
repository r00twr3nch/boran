import * as THREE from 'three';
import { T } from '../ui/i18n';
import type { World } from '../world/world';
import { warp } from '../world/city';
import { RIVER_F, WATER_Y } from '../world/layout';

export type RaceId = 'carsi' | 'sur' | 'dicle';
export interface Race {
  id: RaceId;
  name: T;
  sub: T;
  /** Boran ve Rüzgâr derecelerinin süreleri (sn) */
  gold: number;
  silver: number;
  r: number;
}
export const RACES: Race[] = [
  { id: 'carsi', name: T('Çarşı Yolu', 'The Bazaar Run'), sub: T('Dağ Kapı’dan Mardin Kapı’ya, tentelerin üstünden', 'From Dağ Gate to Mardin Gate, just over the awnings'), gold: 43, silver: 54, r: 4 },
  { id: 'sur', name: T('Sur Turu', 'Around the Wall'), sub: T('Keçi Burcu’ndan Keçi Burcu’na, bütün sur boyunca', 'The whole wall, from the Goat Tower and back'), gold: 146, silver: 178, r: 5.5 },
  { id: 'dicle', name: T('Dicle Akıntısı', 'The Tigris Current'), sub: T('Suya değmeden köprünün gözüne', 'Low over the water to the arches of the bridge'), gold: 69, silver: 85, r: 4.6 },
];
export const RANKS = [T('Esinti', 'Breeze'), T('Rüzgâr', 'Wind'), T('Boran', 'Storm')];
/** 0 Esinti, 1 Rüzgâr, 2 Boran */
export const rankOf = (r: Race, sec: number) => (sec <= r.gold ? 2 : sec <= r.silver ? 1 : 0);
export const clock = (sec: number) => {
  const t = Math.max(0, Math.round(sec * 10));
  return `${Math.floor(t / 600)}:${String(Math.floor((t % 600) / 10)).padStart(2, '0')}.${t % 10}`;
};

/** Yarışın halkaları; ilki başlangıç halkasıdır. */
export function track(id: RaceId, w: World): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const V = (x: number, y: number, z: number) => out.push(new THREE.Vector3(x, y, z));
  const col = w.col;
  if (id === 'carsi') {
    const h = [9, 6.5, 5.6, 8.5, 6, 5.4, 7.5, 12, 7, 5.6, 6.2, 9.5, 6, 11];
    h.forEach((y, i) => {
      const z = -338 + (i * 672) / (h.length - 1);
      const p = warp([25 + (z + 9) * 0.0512, z]);
      const at = new THREE.Vector3(p[0], w.terrain.height(p[0], p[1]) + y, p[1]);
      // iki cephenin ortası; boşluk varsa bir sağa bir sola
      const E = col.cast(at, new THREE.Vector3(1, 0, 0), 14, 0);
      const L = col.cast(at, new THREE.Vector3(-1, 0, 0), 14, 0);
      const room = Math.max(0, (E + L) / 2 - 4.2);
      V(at.x + (E - L) / 2 + (i % 2 ? 1 : -1) * Math.min(1.6, room), at.y, at.z);
    });
  } else if (id === 'sur') {
    const W = w.walls.towers;
    const s = Math.max(0, W.findIndex((t) => t.name === 'Keçi Burcu'));
    for (let k = 0; k <= W.length; k += 4) {
      const t = W[(s + k) % W.length];
      const over = (k / 4) % 3 !== 1;
      if (over) V(t.x, t.top + 5.2, t.z);
      else V(t.x + t.nx * (t.r + 9), t.top - 1, t.z + t.nz * (t.r + 9));
    }
  } else {
    // Yeni Kapı açıklarından akıntıyla köprüye
    let acc = 1e9;
    let last: readonly number[] | null = null;
    let n = 0;
    for (const p of RIVER_F) {
      if (p[1] < -90 || p[1] > 860) continue;
      if (last) acc += Math.hypot(p[0] - last[0], p[1] - last[1]);
      last = p;
      if (acc < 72) continue;
      acc = 0;
      V(p[0] + Math.sin(n * 1.7) * p[2] * 0.42, WATER_Y + [3.4, 2.7, 5.5, 3][n % 4], p[1]);
      n++;
    }
    // son iki halka kemerle aynı doğrultuda: girişi hizalar
    const e = w.marks.eyes[Math.floor(w.marks.eyes.length / 2)];
    const up = e.dir.z > 0 ? -1 : 1;
    const y = WATER_Y + Math.min(e.h * 0.5, 3.6);
    V(e.p.x + e.dir.x * up * 52, y + 0.6, e.p.z + e.dir.z * up * 52);
    V(e.p.x, y, e.p.z);
  }
  // araya burç ya da dam giriyorsa halkaları yükselt
  if (id !== 'dicle')
    for (let k = 0; k < 14; k++) {
      let ok = true;
      for (let i = 0; i < out.length - 1; i++) {
        const d = out[i + 1].clone().sub(out[i]);
        const l = d.length();
        if (col.cast(out[i], d.normalize(), l, 1.1) > l - 0.5) continue;
        ok = false;
        out[i].y += 0.8;
        out[i + 1].y += 0.8;
      }
      if (ok) break;
    }
  return out;
}
