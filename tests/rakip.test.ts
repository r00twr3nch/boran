import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Kayit, hedefIz, izAc, izde } from '../src/story/rakip';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('yarış rakibi', () => {
  it('kaydedilen uçuş aynı yoldan geri okunur', () => {
    const yol = (t: number) => V(120 + 18 * t, 9 + 3 * Math.sin(t), -300 + 6 * t);
    const k = new Kayit();
    let t = 0;
    // düzensiz kare süreleri
    for (let i = 0; t < 30; i++) {
      k.ekle(t, yol(t));
      t += i % 3 ? 0.016 : 0.041;
    }
    k.halka(12.345);
    const iz = k.bitir();
    expect(iz.s).toEqual([12.35]);
    const a = izAc(JSON.parse(JSON.stringify(iz)))!;
    const q = V(0, 0, 0);
    for (const s of [0, 0.33, 7.77, 21.5, 29.1]) expect(izde(a, s, q).distanceTo(yol(s))).toBeLessThan(0.25);
  });
  it('bozuk kayıt yok sayılır', () => {
    expect(izAc(undefined)).toBeNull();
    expect(izAc({ s: [], p: '%%%' })).toBeNull();
    expect(izAc({ s: [], p: 'AAAA' })).toBeNull();
  });
  it('hedef uçuş halkalardan geçer ve süresinde biter', () => {
    const pts = [V(0, 5, 0), V(40, 7, 0), V(80, 6, 30), V(80, 9, 90)];
    const { yol, s } = hedefIz(pts, 10);
    expect(s).toHaveLength(3);
    expect(s[2]).toBeCloseTo(10);
    const q = V(0, 0, 0);
    expect(izde(yol, 0, q).distanceTo(pts[0])).toBeLessThan(0.01);
    expect(izde(yol, 10, q).distanceTo(pts[3])).toBeLessThan(0.05);
    s.forEach((t, i) => expect(izde(yol, t, q).distanceTo(pts[i + 1])).toBeLessThan(3.2));
  });
});
