// Bütün müzik ve ses efektlerini üretir → public/audio/*.mp3
// kullanım: node tools/audio/render.mjs [ad ...]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Biquad, SR, TAU, buf, cents, drum, filt, metal, mix, mono, normalize, pluck, rng, sat, sec, smooth, softclip, voiceSing } from './dsp.mjs';
import { BAR, BARS, E8, EZGI, KAVAL, LOOP, MEY, hz, notes } from './ezgi.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '../../public/audio');
const loop = () => new Float32Array(sec(LOOP));
const hum = (R, a = 0.006) => (R() * 2 - 1) * a;

// ------------------------------------------------------------------ çalgılar
const bodyEQ = (x) => filt(x, new Biquad('hp', 90), new Biquad('pk', 205, 1.6, 5), new Biquad('pk', 430, 2, 4), new Biquad('pk', 1150, 1.2, 3), new Biquad('pk', 3300, 0.8, 4), new Biquad('lp', 8800));
const cache = new Map();
function string(f, d, v, seed) {
  const k = `${f.toFixed(1)}|${d.toFixed(2)}|${v.toFixed(1)}`; if (cache.has(k)) return cache.get(k);
  const a = pluck(f * cents(-2.5), d, { bright: 0.72, vel: v, seed, damp: 0.9962 }), b = pluck(f * cents(2.5), d, { bright: 0.66, vel: v, seed: seed + 1, damp: 0.9958, pick: 0.13 }), c = pluck(f * 2, d, { bright: 0.6, vel: v, seed: seed + 2, damp: 0.994 });
  const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] + b[i] * 0.8 + (c[i] ?? 0) * 0.22; cache.set(k, o); return o;
}
const erbane = {
  dum: drum(82, 0.9, { slap: 0.14, slapF: 900, tau: 0.32 }), tek: drum(210, 0.25, { slap: 0.75, slapF: 3400, tau: 0.07, drop: 0.1 }), ka: drum(235, 0.18, { slap: 0.42, slapF: 4200, tau: 0.045, drop: 0.1 }),
  zil: (() => { const R = rng(7), n = sec(0.35), o = new Float32Array(n), fs2 = Array.from({ length: 26 }, () => [3600 + R() * 6400, R() * TAU, R() * 0.05]); for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (const [f, p, d] of fs2) if (t > d) s += Math.sin(t * TAU * f + p) * Math.exp(-(t - d) * 34); o[i] = s / 26; } return o; })(),
};
const cekic = () => metal([[2130, 0.5, 0.11], [3470, 0.36, 0.075], [5180, 0.25, 0.05], [7020, 0.14, 0.03], [940, 0.3, 0.03]], 0.6);

const STEMS = {
  dem() {
    const o = loop(), R = rng(11), n = o.length; const parts = [[-1, 0, 0.5], [-1, 0.7, 0.42], [-1, 3, 0.0], [0, 0, 0.2]];
    void parts; const voices = []; for (const [f, g] of [[110, 1], [165, 0.55], [220, 0.32], [55, 0.5]]) for (let k = 0; k < 4; k++) voices.push({ w: Math.round(f * cents((k - 1.5) * 5) * LOOP) / LOOP, g: g / 4, p: R(), l: 1 + Math.floor(R() * 5) });
    const lp = new Biquad('lp', 520, 0.6);
    for (let i = 0; i < n; i++) { const t = i / SR, u = t / LOOP; let s = 0; for (const v of voices) { const x = (v.w * t + v.p) % 1; const br = 0.7 + 0.3 * Math.sin(TAU * (u * v.l * 2 + v.p)); s += (2 * x - 1) * v.g * br * 0.5 + Math.sin(TAU * x) * v.g * 0.7; } if (i % 128 === 0) lp.set('lp', 430 + 210 * Math.sin(TAU * u * 4), 0.6); o[i] = lp.p(s); }
    const hm = voiceSing([{ t: 0, d: BAR * 3.6, f: 110, v: 0.5 }, { t: BAR * 4, d: BAR * 3.6, f: 110, v: 0.55 }, { t: BAR * 8, d: BAR * 3.6, f: 146.83 * 0.999, v: 0.5 }, { t: BAR * 12, d: BAR * 3.6, f: 110, v: 0.55 }], LOOP, 'm', { vibD: 8, seed: 12 });
    normalize(hm, 0.5); normalize(o, 0.6); for (let i = 0; i < n; i++) o[i] += hm[i] * 0.55; return normalize(o, 0.7);
  },
  erbane() {
    const o = loop(), R = rng(21), ck = cekic();
    for (let b = 0; b < BARS; b++) { const at = (p) => b * BAR + p * E8 + hum(R); const fill = b % 4 === 3;
      for (const [p, k, v] of [[0, 'dum', 1], [2, 'tek', 0.72], [3, 'ka', 0.3], [4, 'ka', 0.42], [5, 'dum', 0.82], [7, 'tek', 0.78], [8, 'ka', 0.3], [9, 'ka', 0.48], ...(fill ? [[8.5, 'tek', 0.45], [9.5, 'tek', 0.5], [6, 'ka', 0.4]] : [[6.5, 'ka', 0.2]])]) { mix(o, erbane[k], at(p), v * (0.92 + R() * 0.14)); mix(o, erbane.zil, at(p), v * (k === 'dum' ? 0.5 : 0.9)); }
      for (let p = 0; p < 10; p++) mix(o, erbane.zil, at(p + 0.5), 0.16 + R() * 0.1);
      if (b % 2 === 0) mix(o, ck, at(2), 0.34); mix(o, ck, at(7), 0.42); if (b % 4 === 1) { mix(o, ck, at(8), 0.2); mix(o, ck, at(9), 0.26); } }
    return normalize(softclip(normalize(o, 0.95), 1.5), 0.85);
  },
  baglama() {
    const o = loop(), R = rng(31); const N = notes();
    N.forEach((n, i) => { const f = hz(n.deg); const v = n.pos === 0 || n.pos === 5 ? 1 : 0.78; const t = n.t + hum(R);
      if (n.len >= 2 && i % 3 !== 1) { const up = hz(n.deg >= 4 ? (n.deg === 4 ? 5.5 : n.deg === 5 || n.deg === 5.5 ? 6 : n.deg === 6 ? 7 : n.deg === 7 ? 8 : 9) : n.deg + 1); mix(o, string(up, 0.09, 0.6, 40 + i), t - 0.055, 0.42); }
      mix(o, string(f, Math.min(1.9, n.d + 0.5), v, 60 + (i % 5)), t, v);
      // tezene tarama: uzun notayı böl
      if (n.len >= 3) { mix(o, string(f, 0.8, 0.55, 71), t + E8, 0.42); mix(o, string(f, 0.8, 0.6, 72), t + E8 * 2, 0.5); if (R() < 0.6) mix(o, string(f, 0.4, 0.5, 73), t + E8 * 1.5, 0.28); } else if (n.len === 2) mix(o, string(f, 0.6, 0.5, 74), t + E8, 0.36); });
    // dem telleri
    for (let b = 0; b < BARS; b++) for (const [p, v] of [[0, 0.5], [5, 0.42], [7, 0.22]]) { mix(o, string(110, 2.2, 0.7, 81), b * BAR + p * E8 + 0.004, v); mix(o, string(165, 1.8, 0.6, 82), b * BAR + p * E8 + 0.016, v * 0.55); }
    return normalize(softclip(normalize(bodyEQ(o), 0.95), 1.35), 0.82);
  },
  kaval() {
    const N = notes(KAVAL).map((n) => ({ t: n.t + 0.01, d: n.d * 0.97, f: hz(n.deg, 1), v: 0.8 }));
    const g = []; N.forEach((n) => { g.push(n); }); const b1 = new Biquad('bp', 1500, 1), b2 = new Biquad('bp', 4200, 0.7);
    const y = mono(g, LOOP, (ph, a, f, t, age, R, i) => { if (i % 128 === 0) { b1.set('bp', f * 1.5, 1.4); } const w = R() * 2 - 1; const nz = b1.p(w) * 0.9 + b2.p(w) * 0.12; const bl = 0.35 * Math.exp(-age * 16); const p = ph * TAU; const s = Math.sin(p) + (0.36 + 0.2 * a) * Math.sin(2 * p + 0.3) + 0.22 * a * Math.sin(3 * p) + 0.09 * a * Math.sin(4 * p + 1) + 0.04 * Math.sin(5 * p); return a * (s * 0.62 + nz * (0.34 + bl * 2.4)); }, { glide: 0.05, vibR: 5.0, vibD: 17, vibDelay: 0.35, att: 0.075, rel: 0.13, scoop: 90, seed: 33 });
    return normalize(filt(y, new Biquad('hp', 260), new Biquad('lp', 7000)), 0.78);
  },
  mey() {
    const N = notes(MEY).map((n) => ({ t: n.t, d: n.d * 0.985, f: hz(n.deg, -1) * 1, v: 0.85 })); let A = [];
    const y = mono(N, LOOP, (ph, a, f, t, age, R, i) => { if (i % 200 === 0 || !A.length) { A = []; for (let h = 1; h <= 26; h++) { const x = f * h; const fm = 1 / (1 + ((x - 520) / 260) ** 2) + 0.55 / (1 + ((x - 1150) / 260) ** 2) + 0.14 / (1 + ((x - 2500) / 500) ** 2) + 0.05; A.push(fm * Math.pow(h, -0.55) * (h % 2 ? 1 : 0.62)); } } let s = 0; const p = ph * TAU; const br = 0.55 + 0.45 * a; for (let h = 0; h < 26; h++) s += Math.sin(p * (h + 1)) * A[h] * Math.pow(br, h * 0.28); return a * (s + (R() * 2 - 1) * 0.05 * (1 + 2.5 * Math.exp(-age * 20))) * (1 + 0.09 * Math.sin(t * TAU * 5.3)); }, { glide: 0.06, vibR: 5.3, vibD: 24, vibDelay: 0.22, att: 0.05, rel: 0.1, scoop: 130, seed: 44 });
    return normalize(filt(y, new Biquad('hp', 85), new Biquad('lp', 4200)), 0.8);
  },
  koro() {
    const o = loop(); const N = notes(); // ezgiyi sadeleştir: ölçü başına ana sesler
    const S = []; N.forEach((n) => { const l = S[S.length - 1]; if (n.len === 1 && l) l.d += n.d; else S.push({ t: n.t, d: n.d, f: hz(n.deg), v: 0.75, deg: n.deg }); }); S.forEach((s) => (s.d *= 0.985));
    const add = (oct, vowel, k, seed, g, shift) => { for (let i = 0; i < k; i++) { const y = voiceSing(S.map((s) => ({ ...s, f: s.f * oct })), LOOP, vowel, { shift: shift * (1 + (i - k / 2) * 0.025), vibD: 16 + i * 5, vibR: 4.9 + i * 0.23, seed: seed + i, detune: (i - k / 2) * 6, delay: i * 0.013 }); normalize(y, 1); mix(o, y, 0, g / k); } };
    add(0.5, 'a', 3, 51, 1, 0.97); add(0.5, 'o', 2, 61, 0.7, 1.0); add(1, 'a', 3, 71, 0.72, 1.17);
    return normalize(softclip(normalize(filt(o, new Biquad('hp', 100)), 0.9), 1.3), 0.8);
  },
  kovala() {
    const o = loop(), R = rng(91); const dv = drum(58, 1.1, { slap: 0.25, slapF: 700, tau: 0.42, drop: 0.7 }), cb = drum(180, 0.2, { slap: 0.9, slapF: 2300, tau: 0.05 }), d1 = drum(120, 0.35, { slap: 0.4, slapF: 1500, tau: 0.13, drop: 0.5 }), t1 = drum(420, 0.14, { slap: 0.8, slapF: 5200, tau: 0.04, drop: 0.05 });
    for (let b = 0; b < BARS; b++) { const at = (p) => b * BAR + p * E8 + hum(R, 0.004); for (const [p, v] of [[0, 1], [3, 0.5], [5, 0.9], [8, 0.55], ...(b % 4 === 3 ? [[9, 0.6], [9.5, 0.7]] : [])]) mix(o, dv, at(p), v); for (const p of [2, 4, 7, 9]) mix(o, cb, at(p), 0.5);
      for (let k = 0; k < 20; k++) { const p = k / 2; const ac = [0, 2, 5, 7].includes(p) ? 1 : p % 1 ? 0.35 : 0.6; mix(o, ac === 1 ? d1 : t1, at(p), ac * 0.42 * (0.85 + R() * 0.3)); if (R() < 0.35) mix(o, t1, at(p + 0.25), 0.14); } }
    return normalize(softclip(normalize(o, 0.95), 1.9), 0.86);
  },
  firtina() {
    const o = loop(), R = rng(101); const seqs = [[0, 0, 0, 0, 0, 1, 1, 1, 0, 0], [0, 0, 0, 0, 0, 2, 2, 1, 1, 1], [3, 3, 3, 3, 3, 2, 2, 2, 1, 1], [1, 1, 0, 0, 0, 0, 0, -1, -1, -1]];
    const note = (f, d, v) => { const n = sec(d), y = new Float32Array(n), ph = [R(), R(), R()], lp = new Biquad('lp', 900 * v + 260, 0.9); for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (let k = 0; k < 3; k++) { ph[k] += (f * cents((k - 1) * 9)) / SR; s += 2 * (ph[k] % 1) - 1; } y[i] = lp.p(s / 3) * Math.min(1, t * 70) * Math.exp(-t * 3.6) * (1 - smooth(d - 0.05, d, t)); } return y; };
    for (let b = 0; b < BARS; b++) { const q = seqs[b % 4]; for (let p = 0; p < 10; p++) { const ac = p === 0 || p === 2 || p === 5 || p === 7; mix(o, note(hz(q[p], -2), E8 * 1.3, ac ? 1 : 0.55), b * BAR + p * E8, ac ? 0.9 : 0.5); if (ac) mix(o, note(hz(q[p], -1), E8 * 1.3, 0.6), b * BAR + p * E8, 0.35); } }
    // uzayan gerilim yayları
    const N = []; [[0, 4], [4, 5.5], [8, 7], [12, 4]].forEach(([b, d]) => N.push({ t: b * BAR, d: BAR * 3.9, f: hz(d), v: 0.5 }));
    const y = mono(N, LOOP, (ph, a, f, t) => { let s = 0; for (let h = 1; h < 14; h++) s += Math.sin(ph * TAU * h) / h; return s * a * (0.72 + 0.28 * Math.sin(t * TAU * 6.25 * 1)); }, { glide: 0.3, att: 1.3, rel: 0.6, vibD: 10, seed: 6 });
    mix(o, normalize(filt(y, new Biquad('lp', 1500)), 0.5), 0, 0.55); return normalize(softclip(normalize(o, 0.95), 1.5), 0.8);
  },
};

// ------------------------------------------------------------------ efektler
const nz = (dur, f) => { const o = buf(dur), R = rng(Math.round(dur * 1000) + 7); for (let i = 0; i < o.length; i++) o[i] = f(R() * 2 - 1, i / SR, R); return o; };
/** Döngü: uçları çapraz geçirir */
const seam = (x, s) => { const k = sec(s), n = x.length - k, o = x.slice(0, n); for (let i = 0; i < k; i++) { const a = i / k; o[i] = x[i] * Math.sqrt(a) + x[n + i] * Math.sqrt(1 - a); } return o; };
const flap = (seed, f, d) => { const R = rng(seed), bp = new Biquad('bp', f, 0.7), lp = new Biquad('lp', 2600); const o = buf(d); for (let i = 0; i < o.length; i++) { const t = i / SR; if (i % 64 === 0) bp.set('bp', f * (1.5 - 0.9 * sat(t / d)), 0.7); const e = Math.pow(Math.sin(Math.PI * Math.pow(sat(t / d), 0.55)), 2.2); o[i] = lp.p(bp.p(R() * 2 - 1)) * e * (1 + 0.5 * Math.sin(t * 190)); } return normalize(o, 0.6); };
const SFX = {
  flap1: () => flap(1, 520, 0.2), flap2: () => flap(2, 610, 0.19), flap3: () => flap(3, 450, 0.22),
  whoosh: () => { const bp = new Biquad('bp', 500, 1); return normalize(nz(0.9, (w, t) => { bp.set('bp', 300 + 1700 * Math.sin(Math.PI * sat(t / 0.9)), 1.3); return bp.p(w) * Math.sin(Math.PI * sat(t / 0.9)) ** 2; }), 0.6); },
  coo1: () => coo([[0, 0.22, 330, 380], [0.3, 0.75, 390, 420], [1.1, 0.4, 370, 330]], 1), coo2: () => coo([[0, 0.5, 360, 410], [0.6, 0.25, 350, 340]], 2),
  kanat: () => { const o = buf(1.7); for (let k = 0; k < 26; k++) { const R = rng(k + 40); mix(o, flap(50 + (k % 7), 700 + R() * 700, 0.1 + R() * 0.05), 0.02 + Math.pow(k / 26, 1.35) * 1.35 + R() * 0.03, (1 - k / 30) * (0.5 + R() * 0.6), false); } return normalize(o, 0.7); },
  gok1: () => thunder(7, 1), gok2: () => thunder(8, 0.55),
  yagmur: () => { const hp = new Biquad('hp', 700), lp = new Biquad('lp', 7500), o = nz(7.6, (w) => lp.p(hp.p(w)) * 0.22), R = rng(9); for (let k = 0; k < 900; k++) mix(o, metal([[1500 + R() * 4200, 0.4, 0.004 + R() * 0.006]], 0.04, { click: 0.2, seed: k }), R() * 7.5, 0.1 + R() * R() * 0.5, false); return normalize(seam(o, 0.6), 0.55); },
  nehir: () => { const b = [new Biquad('bp', 420, 0.6), new Biquad('bp', 1100, 0.8)], R = rng(17); const o = nz(8.6, (w, t) => b[0].p(w) * (0.8 + 0.2 * Math.sin(t * 3.1)) + b[1].p(w) * 0.35 * (0.7 + 0.3 * Math.sin(t * 4.7 + 1))); for (let k = 0; k < 170; k++) { const f = 260 + R() * 700, d = 0.05 + R() * 0.09, n = sec(d), y = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const u = i / n; p += (f * (1 + u * 0.9)) / SR; y[i] = Math.sin(p * TAU) * Math.sin(Math.PI * u) ** 2; } mix(o, y, R() * 8.4, 0.05 + R() * 0.12, false); } return normalize(seam(o, 0.6), 0.5); },
  cirpi: () => { const lp = new Biquad('lp', 5200), hp = new Biquad('hp', 500); const o = nz(0.75, (w, t) => hp.p(lp.p(w)) * (Math.exp(-t * 9) * Math.min(1, t * 120) + 0.25 * Math.exp(-((t - 0.22) ** 2) / 0.006))); const R = rng(3); for (let k = 0; k < 26; k++) mix(o, metal([[500 + R() * 1500, 0.4, 0.02]], 0.08, { click: 0, seed: k }), 0.08 + R() * 0.5, 0.3 * R(), false); return normalize(o, 0.7); },
  cekic: () => normalize(cekic(), 0.6), carp: () => { const d = drum(95, 0.4, { slap: 0.7, slapF: 700, tau: 0.09 }); mix(d, flap(9, 700, 0.25), 0.01, 0.7, false); return normalize(d, 0.75); },
  saksagan: () => { const o = buf(1.1); for (let k = 0; k < 9; k++) { const n = sec(0.052), y = new Float32Array(n), bp = new Biquad('bp', 2700, 1.4), R = rng(k); let p = 0; for (let i = 0; i < n; i++) { const u = i / n; p += (1500 - 420 * u) / SR; y[i] = bp.p(Math.sign(Math.sin(p * TAU)) * 0.5 + (R() * 2 - 1) * 0.8) * Math.sin(Math.PI * u); } mix(o, y, k * 0.092, 0.7 + 0.3 * Math.sin(k), false); } return normalize(o, 0.6); },
  sahin: () => { const n = sec(1.25), o = new Float32Array(n), R = rng(5), bp = new Biquad('bp', 3000, 0.8); let p = 0; for (let i = 0; i < n; i++) { const u = i / n; const f = 2750 - 950 * Math.pow(u, 0.8) + 60 * Math.sin(u * 160); p += f / SR; const x = Math.sin(p * TAU) + 0.5 * Math.sin(p * TAU * 2) + 0.28 * Math.sin(p * TAU * 3); o[i] = bp.p(x + (R() * 2 - 1) * 0.75) * Math.min(1, u * 14) * (1 - u) ** 0.7; } return normalize(o, 0.6); },
  ates: () => { const lp = new Biquad('lp', 900), R = rng(5); const o = nz(1.8, (w, t) => { lp.set('lp', 260 + 1700 * Math.exp(-t * 3.2), 0.7); return lp.p(w) * Math.min(1, t * 26) * Math.exp(-t * 1.9) * 2; }); for (let k = 0; k < 24; k++) mix(o, metal([[1800 + R() * 2600, 0.5, 0.004]], 0.03, { click: 0.8, seed: k }), 0.1 + R() * 1.5, 0.3 * R(), false); mix(o, drum(62, 0.8, { slap: 0.1, tau: 0.25 }), 0.02, 0.6, false); return normalize(o, 0.8); },
  cirit: () => { const o = buf(6.6), R = rng(23); for (let k = 0; k < 4; k++) { const f = 3900 + k * 370, r = 13 + k * 2.3; for (let i = 0; i < o.length; i++) { const t = i / SR; const g = Math.max(0, Math.sin(t * TAU * r + k)) ** 3 * smooth(0.25, 0.6, Math.sin(t * TAU * (0.3 + k * 0.11) + k * 2)); o[i] += Math.sin(t * TAU * f) * g * 0.2; } } void R; return normalize(seam(o, 0.6), 0.35); },
  kuslar: () => { const o = buf(12.6), R = rng(29); for (let k = 0; k < 46; k++) { const t0 = R() * 11.8, f = 2600 + R() * 2800, m = 1 + Math.floor(R() * 5); for (let j = 0; j < m; j++) { const d = 0.05 + R() * 0.07, n = sec(d), y = new Float32Array(n); let p = 0; const s = (R() - 0.5) * 1.1; for (let i = 0; i < n; i++) { const u = i / n; p += (f * (1 + s * u + 0.06 * Math.sin(u * 40))) / SR; y[i] = Math.sin(p * TAU) * Math.sin(Math.PI * u) ** 1.5; } mix(o, y, t0 + j * (d + 0.05), 0.12 + R() * 0.3, false); } } return normalize(seam(o, 0.6), 0.4); },
  carsi: () => { // uzaktan çarşı uğultusu: anlamsız insan mırıltısı + çekiç
    const o = buf(12.6), R = rng(37); for (let k = 0; k < 60; k++) { const f = 95 + R() * 140, L = 0.18 + R() * 0.3; const y = voiceSing([{ t: 0.02, d: L, f, v: 0.8 }], 0.75, R() < 0.5 ? 'a' : R() < 0.5 ? 'o' : 'u', { shift: 0.9 + R() * 0.35, vibD: 0, seed: k, breath: 0.05 }); mix(o, y, R() * 11.8, 0.05 + R() * 0.12, false); } const c = cekic(); for (let k = 0; k < 13; k++) mix(o, c, R() * 12, 0.02 + R() * 0.05, false); return normalize(seam(filt(o, new Biquad('lp', 1700), new Biquad('hp', 150)), 0.6), 0.4); },
  hisir: () => { // kuru yaprak: irili ufaklı çıtırtılar, altında ince bir sürtünme
    const hp = new Biquad('hp', 2600), lp = new Biquad('lp', 9000), R = rng(53); const o = nz(4.6, (w, t) => lp.p(hp.p(w)) * (0.045 + 0.03 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1)));
    for (let k = 0; k < 1500; k++) { const d = 0.006 + R() * R() * 0.04, n = sec(d * 2.2), y = new Float32Array(n), bp = new Biquad('bp', 1500 + R() * 6200, 0.9 + R() * 2), at = 0.0006 + R() * 0.004; for (let i = 0; i < n; i++) { const t = i / SR; y[i] = bp.p(R() * 2 - 1) * Math.min(1, t / at) * Math.exp((-t / d) * 2.4); } mix(o, y, R() * 4.5, 0.12 + 1.5 * R() ** 5, false); }
    return normalize(softclip(normalize(seam(o, 0.5), 1), 2.4), 0.5); },
  kagit: () => { // rulo açılır: sürtünme, sıklaşan çıtırtılar, sonunda kâğıdın gerilip iki kez şaklaması
    const R = rng(59), bp = new Biquad('bp', 3400, 0.6), hp = new Biquad('hp', 1100), zarf = (t) => Math.sin(Math.PI * Math.min(1, t / 0.62)) ** 1.4;
    const o = nz(1.05, (w, t) => { bp.set('bp', 2300 + 2600 * Math.min(1, t / 0.6), 0.6); return hp.p(bp.p(w)) * 0.16 * zarf(t) * (0.6 + 0.4 * Math.sin(t * 61) * Math.sin(t * 23)); });
    for (let k = 0; k < 300; k++) { const d = 0.002 + R() * R() * 0.013, n = sec(d * 3), y = new Float32Array(n), q = new Biquad('bp', 1100 + R() * 4800, 1.2 + R() * 3); for (let i = 0; i < n; i++) { const t = i / SR; y[i] = q.p(R() * 2 - 1) * Math.min(1, t / 0.0004) * Math.exp((-t / d) * 2.6); } const at = 0.03 + 0.62 * R() ** 0.8; mix(o, y, at, (0.15 + 1.3 * R() ** 4) * (0.35 + zarf(at)), false); }
    for (const [at, f, g] of [[0.56, 1500, 0.9], [0.71, 1150, 0.55]]) { const n = sec(0.09), y = new Float32Array(n), a = new Biquad('bp', f, 1.1), b = new Biquad('bp', f * 2.7, 1.6); for (let i = 0; i < n; i++) { const t = i / SR, w = R() * 2 - 1; y[i] = (a.p(w) + 0.7 * b.p(w)) * Math.min(1, t / 0.0012) * Math.exp(-t * 70); } mix(o, y, at, g * 2, false); }
    return fadeEnd(normalize(softclip(normalize(o, 1), 1.8), 0.6)); },
  sirilti: () => { // havuza ince ince dökülen su: irili ufaklı kabarcıklar (yarıçapı perdesini ve sönümünü belirler), altında hafif hışırtı
    const R = rng(67), hp = new Biquad('hp', 1900), lp = new Biquad('lp', 6200);
    const o = nz(6.6, (w, t) => lp.p(hp.p(w)) * (0.075 + 0.02 * Math.sin(t * 5.3) * Math.sin(t * 2.1 + 1)));
    for (let k = 0; k < 1700; k++) {
      const r = 0.0008 + 0.0036 * R() ** 2.4, f = 3 / r, d = 0.13 / r + 0.0072 * r ** -1.5, yuk = R() < 0.35 ? 0.12 * d : 0.02 * d, n = sec(Math.min(0.16, 5.5 / d)), y = new Float32Array(n); let p = R();
      for (let i = 0; i < n; i++) { const t = i / SR; p += (f * (1 + yuk * t)) / SR; y[i] = Math.sin(p * TAU) * Math.exp(-d * t) * Math.min(1, i / 24); }
      mix(o, y, R() * 6.6, (0.1 + 0.9 * R() ** 2.4) * (r / 0.002) ** 0.25 * 0.4);
    }
    return normalize(softclip(normalize(seam(o, 0.5), 1), 1.6), 0.5); },
  kazma: () => { // taşlı toprağa inen kazma: tok vuruş, kısa demir tınısı, dökülen toprak
    const o = buf(0.62), R = rng(71); mix(o, drum(96, 0.34, { slap: 0.5, slapF: 1250, tau: 0.055, drop: 0.55 }), 0.004, 0.9, false); mix(o, metal([[1710, 0.5, 0.018], [2860, 0.32, 0.012], [4350, 0.16, 0.008]], 0.12, { click: 0.5, seed: 5 }), 0.004, 0.2, false);
    for (let k = 0; k < 46; k++) { const d = 0.003 + R() * 0.011, n = sec(d * 3), y = new Float32Array(n), q = new Biquad('bp', 900 + R() * 3600, 1.1 + R() * 2); for (let i = 0; i < n; i++) { const t = i / SR; y[i] = q.p(R() * 2 - 1) * Math.min(1, t / 0.0008) * Math.exp(-t / d); } const at = 0.05 + R() ** 1.7 * 0.46; mix(o, y, at, (1 - at / 0.62) * (0.15 + R() * 0.6), false); }
    return fadeEnd(normalize(softclip(normalize(o, 1), 1.5), 0.62)); },
  tik: () => normalize(metal([[880, 0.6, 0.03], [1320, 0.3, 0.02]], 0.12, { click: 0.15 }), 0.4),
  perde: () => { const o = buf(3.6); mix(o, drum(52, 2.2, { slap: 0.12, slapF: 500, tau: 0.75, drop: 0.5 }), 0, 0.9, false); [110, 165, 220, hz(2), hz(4)].forEach((f, i) => mix(o, string(f, 3, 0.9, 200 + i), 0.03 + i * 0.05, 0.42, false)); return normalize(bodyEQ(o), 0.8); },
  kanun: () => { const o = buf(2.6); for (const d of [-4, 0, 4]) mix(o, pluck(440 * cents(d), 2.5, { bright: 0.9, damp: 0.9975, pick: 0.09, seed: 300 + d }), 0, 0.4, false); return normalize(filt(o, new Biquad('hp', 200), new Biquad('pk', 2600, 0.8, 4)), 0.7); },
  // konuşma sesleri: her kişinin bir çalgısı var (A3 = 220 Hz, çalarken perdelenir)
  s_baglama: () => normalize(bodyEQ(Float32Array.from(string(220, 0.5, 0.9, 400))), 0.6),
  s_mey: () => one(STEMSyn.mey, 0.3), s_kaval: () => one(STEMSyn.kaval, 0.26), s_zelal: () => { const y = voiceSing([{ t: 0.01, d: 0.16, f: 440, v: 0.8 }], 0.42, 'a', { shift: 1.32, vibD: 6, seed: 3 }); return normalize(fadeEnd(y), 0.6); },
  s_koro: () => { const y = voiceSing([{ t: 0.01, d: 0.2, f: 220, v: 0.8 }], 0.46, 'o', { shift: 1.16, vibD: 6, seed: 4 }); return normalize(fadeEnd(y), 0.6); }, s_dede: () => { const y = voiceSing([{ t: 0.01, d: 0.2, f: 110, v: 0.8 }], 0.48, 'o', { shift: 0.96, vibD: 10, seed: 6, breath: 0.09 }); return normalize(fadeEnd(y), 0.6); },
  // sur dışı: koyun çanı, meleme, havlama, anırma
  can: () => { const o = buf(1.5), P = [[628, 0.5, 0.3], [951, 0.36, 0.2], [1433, 0.3, 0.14], [1876, 0.2, 0.09], [2544, 0.13, 0.06], [3790, 0.08, 0.035]]; for (const [t, g, k] of [[0, 1, 1], [0.21, 0.5, 1.004], [0.52, 0.78, 0.998], [0.68, 0.36, 1.002]]) mix(o, metal(P.map(([f, a, d]) => [f * k, a, d]), 0.8, { click: 0.22, seed: 11 }), t, g, false); return normalize(filt(o, new Biquad('hp', 380)), 0.55); },
  mele: () => bogaz(0.95, (u, t) => ({ f: 262 + 26 * Math.sin(Math.PI * u) - 44 * u + 15 * Math.sin(TAU * 8.6 * t), a: Math.min(1, u * 14) * smooth(1, 0.72, u) * (0.66 + 0.34 * Math.sin(TAU * 8.6 * t + 1)), n: 0.1 }), [[610, 1, 130], [1640, 0.75, 190], [2650, 0.38, 260], [3600, 0.16, 330]], 61),
  hav: () => { const o = buf(0.95); for (const [t, g, k] of [[0, 1, 1], [0.31, 0.86, 0.95]]) mix(o, bogaz(0.24, (u) => ({ f: (225 + 150 * Math.sin(Math.PI * Math.min(1, u * 1.7)) - 70 * u) * k, a: Math.min(1, u * 22) * Math.exp(-u * 3.4), n: 0.42 }), [[640, 1, 220], [1180, 0.8, 260], [2300, 0.3, 420]], 63), t, g, false); return normalize(softclip(normalize(o, 0.9), 2), 0.62); },
  anir: () => { const o = buf(3.5); let t = 0.02; for (let k = 0; k < 4; k++) { const g = 1 - k * 0.17; mix(o, bogaz(0.36, (u) => ({ f: 560 + 230 * Math.sin(Math.PI * u) - k * 24, a: Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.6 * 0.55, n: 0.55 }), [[900, 0.8, 260], [1900, 0.7, 380], [3000, 0.3, 480]], 65 + k), t, g, false); t += 0.36; mix(o, bogaz(0.47, (u, q) => ({ f: 205 - 34 * u + 9 * Math.sin(TAU * 17 * q), a: Math.min(1, u * 9) * smooth(1, 0.7, u), n: 0.26 }), [[520, 1, 150], [1050, 0.72, 210], [2200, 0.28, 360]], 71 + k), t, g, false); t += 0.47; } return normalize(softclip(normalize(o, 0.9), 1.7), 0.6); },
  s_tas: () => normalize(metal([[220, 0.8, 0.12], [596, 0.4, 0.07], [1180, 0.25, 0.04], [2400, 0.1, 0.02]], 0.4, { click: 0.25 }), 0.6),
};
const fadeEnd = (y) => { const k = sec(0.05); for (let i = 0; i < k; i++) y[y.length - 1 - i] *= i / k; return y; };
const STEMSyn = {
  mey: (ph, a) => { let s = 0; for (let h = 1; h < 18; h++) { const x = 220 * h; s += Math.sin(ph * TAU * h) * (1 / (1 + ((x - 560) / 260) ** 2) + 0.4 / (1 + ((x - 1200) / 280) ** 2) + 0.05) * (h % 2 ? 1 : 0.6); } return s * a; },
  kaval: (ph, a, f, t, age, R) => a * (Math.sin(ph * TAU) + 0.4 * Math.sin(ph * TAU * 2) + 0.15 * Math.sin(ph * TAU * 3) + (R() * 2 - 1) * (0.05 + 0.3 * Math.exp(-age * 30))),
};
const one = (v, d) => normalize(fadeEnd(mono([{ t: 0.005, d, f: 220, v: 1 }], d + 0.25, v, { att: 0.02, rel: 0.05, scoop: 70, vibD: 5 })), 0.6);
/** Hayvan sesi: hırıltılı gırtlak darbeleri + ünlü yankıları. law(u, t) → {f: perde, a: şiddet, n: nefes} */
function bogaz(dur, law, form, seed) {
  const n = sec(dur), o = new Float32Array(n + sec(0.05)), R = rng(seed), F = form.map(([f, , b]) => new Biquad('bp', f, f / b)); let p = 0, j = 0;
  for (let i = 0; i < o.length; i++) { const u = Math.min(1, i / n), q = law(u, i / SR); j += ((R() * 2 - 1) - j) * 0.02; p += (q.f * (1 + j * 0.09)) / SR; const x = p % 1; const dp = q.f / SR; const bl = x < dp ? 2 * (x / dp) - (x / dp) ** 2 - 1 : x > 1 - dp ? ((x - 1) / dp) ** 2 + 2 * ((x - 1) / dp) + 1 : 0; const g = 2 * x - 1 - bl; const e = (g * (1 - q.n) + (R() * 2 - 1) * q.n * (0.35 + 0.65 * (x < 0.5 ? 1 : 0))) * q.a * (i < n ? 1 : 0); let s = 0; F.forEach((b, k) => (s += b.p(e) * form[k][1])); o[i] = s; }
  return normalize(o, 0.62);
}
function coo(parts, seed) { const T = Math.max(...parts.map((p) => p[0] + p[1])) + 0.15, o = buf(T), R = rng(seed); for (const [t0, d, f0, f1] of parts) { const n = sec(d); let p = 0; for (let i = 0; i < n; i++) { const u = i / n, t = i / SR; const f = f0 + (f1 - f0) * u + 9 * Math.sin(t * TAU * 24); p += f / SR; const e = Math.sin(Math.PI * Math.pow(u, 0.7)) ** 1.2 * (0.62 + 0.38 * Math.sin(t * TAU * 24)); o[sec(t0) + i] += (Math.sin(p * TAU) + 0.18 * Math.sin(p * TAU * 2) + 0.05 * (R() * 2 - 1)) * e; } } return normalize(filt(o, new Biquad('lp', 1300)), 0.6); }
function thunder(seed, near) { const R = rng(seed), o = buf(7.5), lp = new Biquad('lp', 200), lp2 = new Biquad('lp', 2400); const h = Array.from({ length: 9 }, () => [R() * 2.6, 0.3 + R() * 0.9, 0.3 + R()]); let br = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; const w = R() * 2 - 1; br = br * 0.997 + w * 0.05; let e = 0; for (const [a, d, g] of h) if (t > a) e += g * Math.exp(-(t - a) / d) * Math.min(1, (t - a) * 18); if (i % 128 === 0) lp.set('lp', 90 + 420 * Math.exp(-t * 0.8), 0.6); const crack = near * lp2.p(w) * (Math.exp(-t * 7) * Math.min(1, t * 300) + 0.6 * Math.exp(-Math.abs(t - 0.13) * 26) + 0.5 * Math.exp(-Math.abs(t - 0.31) * 20)); o[i] = lp.p(w * 1.3 + br * 6) * e * 0.8 * Math.exp(-t * 0.25) + crack * 1.3; } return normalize(softclip(normalize(o, 1), 2.2), 0.9); }

// ------------------------------------------------------------------ yazım
function write(name, x, kbps, padLoop) {
  fs.mkdirSync(OUT, { recursive: true });
  let y = x; if (padLoop) { const k = sec(0.25); y = new Float32Array(x.length + 2 * k); y.set(x.subarray(x.length - k), 0); y.set(x, k); y.set(x.subarray(0, k), k + x.length); }
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, path.join(OUT, `${name}.mp3`)], { input: Buffer.from(y.buffer, y.byteOffset, y.byteLength), maxBuffer: 1e9 });
  if (r.status) throw new Error(String(r.stderr)); 
}
const LOOPS = new Set(['yagmur', 'nehir', 'sirilti', 'cirit', 'kuslar', 'carsi', 'hisir']);
const names = process.argv.slice(2);
if (names.length === 0 || names[0] === '--all') {
  const all = [...Object.keys(STEMS), ...Object.keys(SFX)]; const q = [...all]; const t0 = Date.now(); let fail = 0;
  const next = () => new Promise((res) => { const n = q.shift(); if (!n) return res(); const c = spawn(process.execPath, [fileURLToPath(import.meta.url), n], { stdio: 'inherit' }); c.on('exit', (e) => { if (e) fail++; res(next()); }); });
  await Promise.all(Array.from({ length: Math.max(1, os.cpus().length - 1) }, next)); console.log(`${all.length} ses, ${((Date.now() - t0) / 1000).toFixed(0)} sn${fail ? `, ${fail} HATA` : ''}`); process.exit(fail ? 1 : 0);
}
for (const n of names) { const x = STEMS[n] ? STEMS[n]() : SFX[n](); let bad = 0; for (const v of x) if (!Number.isFinite(v)) bad++; if (bad) throw new Error(`${n}: ${bad} bozuk örnek`); write(n, x, STEMS[n] ? 80 : 64, !!STEMS[n] || LOOPS.has(n)); }
void EZGI;
