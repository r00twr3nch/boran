// Küçük DSP kitaplığı: gürültü, süzgeç, zarf, telli/üflemeli/vurmalı fizik modelleri.
export const SR = 44100;
export const TAU = Math.PI * 2;
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    let t = (s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const sec = (s) => Math.round(s * SR);
export const buf = (s) => new Float32Array(sec(s));
export const sat = (x) => Math.max(0, Math.min(1, x));
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const cents = (c) => Math.pow(2, c / 1200);

/** RBJ biquad */
export class Biquad {
  constructor(type, f, q = 0.707, gain = 0) { this.z1 = this.z2 = 0; this.set(type, f, q, gain); }
  set(type, f, q = 0.707, gain = 0) {
    const w = TAU * Math.min(f, SR * 0.47) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, gain / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this;
  }
  p(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
export function filt(x, ...f) { for (const b of f) for (let i = 0; i < x.length; i++) x[i] = b.p(x[i]); return x; }

/** Döngüsel karıştırma: kuyruk başa sarar, böylece döngü dikişsiz olur. */
export function mix(dst, src, at, g = 1, wrap = true) {
  const L = dst.length; let k = Math.round(at * SR);
  for (let i = 0; i < src.length; i++) { let j = k + i; if (wrap) j = ((j % L) + L) % L; else if (j < 0 || j >= L) continue; dst[j] += src[i] * g; }
}
export function normalize(x, peak = 0.89) { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); const g = peak / m; for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
export function rms(x) { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); }
export function softclip(x, d = 1) { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * d) / Math.tanh(d); return x; }

/** Karplus–Strong tel: kesirli gecikme, mızrap yeri, sönüm. */
export function pluck(f, dur, { bright = 0.6, damp = 0.996, pick = 0.17, vel = 1, seed = 1, bend = 0 } = {}) {
  const R = rng(seed), n = sec(dur), out = new Float32Array(n);
  const per = SR / f, N = Math.floor(per - 0.5), fr = per - 0.5 - N, ap = (1 - fr) / (1 + fr);
  const d = new Float32Array(N), pk = Math.max(1, Math.round(N * pick));
  let lp = 0; const e = new Float32Array(N);
  for (let i = 0; i < N; i++) { lp += (R() * 2 - 1 - lp) * (0.25 + 0.75 * bright * vel); e[i] = lp; }
  for (let i = 0; i < N; i++) d[i] = e[i] - e[(i + N - pk) % N] * 0.9;
  let i0 = 0, prev = 0, ax = 0, ay = 0; const b = 0.5 + 0.5 * bright;
  for (let i = 0; i < n; i++) {
    const x = d[i0]; const s = (b * x + (1 - b) * prev) * damp; prev = x;
    const y = ap * s + ax - ap * ay; ax = s; ay = y; d[i0] = y; out[i] = x; i0 = (i0 + 1) % N;
  }
  const rel = sec(0.03); for (let i = 0; i < rel; i++) out[n - 1 - i] *= i / rel;
  void bend; return out;
}

/** Tek sesli sürekli çalgı: notalar arası kayma, titreme, nefes. notes: {t,d,f,v}[] ; L: döngü süresi */
export function mono(notes, L, voice, { glide = 0.045, vibR = 5.2, vibD = 14, vibDelay = 0.25, att = 0.06, rel = 0.12, scoop = 0, seed = 3 } = {}) {
  const n = sec(L), out = new Float32Array(n + sec(1)), R = rng(seed);
  const N = notes.slice().sort((a, b) => a.t - b.t); let ph = 0, amp = 0, f = N[0].f, k = -1, wob = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR; while (k + 1 < N.length && t >= N[k + 1].t) { k++; if (k > 0 && N[k].t - (N[k - 1].t + N[k - 1].d) > 0.04) f = N[k].f * cents(-scoop); }
    const c = k >= 0 ? N[k] : null; const on = c && t < c.t + c.d; const age = c ? t - c.t : 0;
    amp += ((on ? c.v : 0) - amp) * (1 - Math.exp(-1 / (SR * (on ? att : rel))));
    if (c) f += (c.f - f) * (1 - Math.exp(-1 / (SR * glide)));
    wob += ((R() * 2 - 1) * 6 - wob) * 0.0006; const vd = vibD * smooth(vibDelay, vibDelay + 0.5, age);
    const ff = f * cents(Math.sin(t * TAU * vibR) * vd + wob * 8); ph += ff / SR; if (ph > 1e6) ph -= 1e6;
    out[i] = voice(ph, amp, ff, t, age, R, i);
  }
  const y = new Float32Array(n); for (let i = 0; i < out.length; i++) y[i % n] += i < n ? out[i] : out[i] * 1; return y;
}
/** Zar: düşen perdeli kipler + tokat gürültüsü */
export function drum(f0, dur, { drop = 0.35, modes = [[1, 1, 1], [1.59, 0.45, 0.6], [2.14, 0.3, 0.45], [2.65, 0.2, 0.35]], slap = 0.3, slapF = 2600, tau = 0.35, seed = 9 } = {}) {
  const n = sec(dur), o = new Float32Array(n), R = rng(seed), bp = new Biquad('bp', slapF, 0.8), ph = modes.map(() => 0);
  for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; const pf = f0 * (1 + drop * Math.exp(-t * 38));
    modes.forEach(([r, a, d], k) => { ph[k] += (pf * r) / SR; s += Math.sin(ph[k] * TAU) * a * Math.exp(-t / (tau * d)); });
    s += bp.p(R() * 2 - 1) * slap * 5 * Math.exp(-t * 95); o[i] = s * Math.min(1, t * 900); } return o;
}
export function metal(parts, dur, { click = 0.3, seed = 4 } = {}) {
  const n = sec(dur), o = new Float32Array(n), R = rng(seed), hp = new Biquad('hp', 3000);
  for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (const [f, a, d] of parts) s += Math.sin(t * TAU * f) * a * Math.exp(-t / d); o[i] = s + hp.p(R() * 2 - 1) * click * Math.exp(-t * 320); } return o;
}
/** Formantlı ses: harmonik toplam + ünlü */
export const VOWEL = { a: [[730, 1, 90], [1090, 0.55, 110], [2440, 0.18, 160], [3400, 0.08, 220]], o: [[470, 1, 80], [820, 0.42, 100], [2500, 0.07, 170], [3300, 0.04, 220]], u: [[330, 1, 70], [700, 0.18, 90], [2300, 0.03, 170]], m: [[260, 1, 60], [1100, 0.04, 200], [2200, 0.02, 200]] };
export function voiceSing(notes, L, vowel, { shift = 1, vibD = 22, vibR = 5.4, seed = 5, breath = 0.02, detune = 0, delay = 0 } = {}) {
  const F = VOWEL[vowel]; let cached = 0, amps = [];
  const nz = F.map(([f, , b]) => new Biquad('bp', f * shift, f / b / 3));
  const y = mono(notes.map((q) => ({ ...q, t: q.t + delay, f: q.f * cents(detune) })), L, (ph, a, f, t, age, R, i) => {
    if (i % 256 === 0 || !amps.length) { cached = f; amps = []; const H = Math.min(46, Math.floor(9000 / f)); for (let h = 1; h <= H; h++) { const hf = cached * h; let g = 0; for (const [ff, aa, bw] of F) { const x = (hf - ff * shift) / (bw * 0.9 * shift); g += aa / (1 + x * x); } amps.push((g + 0.012) * Math.pow(h, -0.72)); } }
    let s = 0; for (let h = 0; h < amps.length; h++) s += Math.sin(ph * TAU * (h + 1)) * amps[h];
    let b = 0; const w = (R() * 2 - 1); for (const q of nz) b += q.p(w); return (s * a + b * breath * 6 * a);
  }, { glide: 0.07, vibR, vibD, vibDelay: 0.3, att: 0.13, rel: 0.2, scoop: 60, seed });
  return y;
}
