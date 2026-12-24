import * as THREE from 'three';
import { indir } from '../core/indir';
import { clamp, damp, lerp, sat, smooth } from '../core/math';
import { cityDist, riverAt, WATER_Y } from '../world/layout';
import type { Game } from '../game/game';
import { i18n } from '../ui/i18n';
import { SOZ_SURE, sozId } from './soz';

export type Stem = 'dem' | 'erbane' | 'baglama' | 'kaval' | 'mey' | 'koro' | 'kovala' | 'firtina';
const STEMS: Record<Stem, number> = { dem: 0.62, erbane: 0.66, baglama: 0.86, kaval: 0.27, mey: 0.5, koro: 0.6, kovala: 0.6, firtina: 0.62 };
const SFX = ['can', 'mele', 'hav', 'anir', 'flap1', 'flap2', 'flap3', 'whoosh', 'coo1', 'coo2', 'kanat', 'gok1', 'gok2', 'cirpi', 'cekic', 'kazma', 'carp', 'saksagan', 'sahin', 'ates', 'kagit', 'tik', 'perde', 'kanun', 's_baglama', 's_mey', 's_kaval', 's_zelal', 's_koro', 's_dede', 's_tas'] as const;
export type Sfx = (typeof SFX)[number];
const LOOPS = { yagmur: 0.5, nehir: 0.5, sirilti: 0.4, cirit: 0.3, kuslar: 0.34, carsi: 0.34, hisir: 0.62 } as const;
type LoopName = keyof typeof LOOPS;
export type Voice = 'baglama' | 'mey' | 'kaval' | 'zelal' | 'koro' | 'dede' | 'tas';
export type Levels = Partial<Record<Stem, number>>;

/** Hüseyni dizisi, sent (dügâhtan). */
const HUSEYNI = [0, 165, 294, 498, 702, 882, 996, 1200, 1365, 1494, 1698, 1902];
const E8 = 0.32;
const LOOP = E8 * 160;
const PAD = 0.25;

/**
 * Ses: örnek düzeyinde eşzamanlı çalan müzik katmanları, mekânsal efektler, uçuş rüzgârı ve ortam.
 * Müzik tek bir ezgidir; toplanan her "ses" ona bir çalgı ekler.
 */
export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private rev!: GainNode;
  private duck!: GainNode;
  private sozBus!: GainNode;
  private sozDuck!: GainNode;
  private agizOlc!: AnalyserNode;
  private stems = new Map<Stem, GainNode>();
  private bufs = new Map<string, AudioBuffer>();
  private loops = new Map<LoopName, GainNode>();
  private wind!: { g: GainNode; f: BiquadFilterNode; g2: GainNode; f2: BiquadFilterNode };
  private lp!: BiquadFilterNode;
  private want: Levels = {};
  private data = new Map<string, Promise<ArrayBuffer>>();
  volume = 0.9;
  musicVolume = 0.85;
  sfxVolume = 1;
  voiceVolume = 1;
  muted = false;
  ready = false;
  private flapN = 0;
  private coo = 4;
  private startAt = 0;

  /** Dosyaları önden indirir (çözme, ses bağlamı açılınca). */
  preload() {
    const base = new URL('audio/', document.baseURI).href;
    for (const n of [...Object.keys(STEMS), ...SFX, ...Object.keys(LOOPS)])
      this.data.set(n, indir(`${base}${n}.mp3`));
    for (const p of this.data.values()) p.catch(() => {});
    // konuşmalar ana dosyalardan sonra, arkadan iner
    void Promise.allSettled(this.data.values()).then(() => (this.sozSira = true));
  }

  // ------------------------------------------------------------------ konuşma
  /** Replik kayıtları sıkışık hâlde bekler (hepsi çözülse yüz megabaytı aşar), söylenince çözülür. */
  private sozler = new Map<string, ArrayBuffer>();
  private sozSira = false;
  private soz: { buf: AudioBuffer | null; s: AudioBufferSourceNode | null; g: GainNode; t0: number; off: number; kis: number } | null = null;
  private agizV = new Float32Array(512);

  /** Kayıtları anlatı sırasıyla, dörder dörder indirir. */
  private async sozIndir() {
    this.sozSira = false;
    const base = new URL('audio/soz/', document.baseURI).href;
    const sira = Object.keys(SOZ_SURE);
    const isci = async () => {
      for (let id = sira.shift(); id; id = sira.shift()) {
        try {
          this.sozler.set(id, await indir(`${base}${id}.mp3`));
        } catch (e) {
          console.warn('söz', id, e);
        }
      }
    };
    await Promise.all([isci(), isci(), isci(), isci()]);
  }
  /** Söz seslendirilecekse kaç saniye süreceği, yoksa 0. */
  sozSure(kisi: string, text: string) {
    if (i18n.lang !== 'tr') return 0;
    const id = sozId(kisi, text);
    return this.sozler.has(id) || !this.ready ? SOZ_SURE[id] ?? 0 : 0;
  }
  /** Kişinin kendi sesi; kaydı yoksa ya da henüz inmediyse çalgısı. Süreyi döner. */
  soyle(kisi: string, v: Voice, text: string, o: { at?: THREE.Vector3; rev?: number; kis?: number } = {}) {
    this.sus();
    const sure = this.sozSure(kisi, text);
    if (!sure) return this.speak(v, text, o.at);
    const c = this.ctx;
    const d = this.sozler.get(sozId(kisi, text));
    if (!c || !this.ready || !d) return sure;
    const q: NonNullable<Audio['soz']> = (this.soz = { buf: null, s: null, g: c.createGain(), t0: 0, off: 0, kis: o.kis ?? 0.5 });
    q.g.connect(this.sozBus);
    const r = c.createGain();
    r.gain.value = o.rev ?? 0.1;
    q.g.connect(r).connect(this.rev);
    c.decodeAudioData(d.slice(0)).then(
      (b) => {
        q.buf = b;
        if (this.soz === q && !this.sozDurdu) this.sozCal();
      },
      (e) => console.warn('söz', e),
    );
    return sure;
  }
  private sozDurdu = false;
  private sozCal() {
    const q = this.soz;
    const c = this.ctx!;
    if (!q?.buf || q.s) return;
    const s = (q.s = c.createBufferSource());
    s.buffer = q.buf;
    s.connect(q.g);
    q.t0 = c.currentTime;
    q.g.gain.cancelScheduledValues(q.t0);
    q.g.gain.setValueAtTime(1, q.t0);
    s.onended = () => {
      if (q.s === s && this.soz === q) this.soz = null;
    };
    s.start(0, q.off);
    this.sozDuck.gain.setTargetAtTime(q.kis, q.t0, 0.08);
  }
  /** Süren sözü yumuşakça keser. */
  sus() {
    const q = this.soz;
    this.soz = null;
    if (!q?.s) return;
    const t = this.ctx!.currentTime;
    q.g.gain.setTargetAtTime(0, t, 0.025);
    q.s.stop(t + 0.15);
  }
  /** Oyun durunca söz de durur, sürünce kaldığı yerden devam eder. */
  private sozDur(dur: boolean) {
    if (dur === this.sozDurdu) return;
    this.sozDurdu = dur;
    const q = this.soz;
    if (!q) return;
    if (!dur) this.sozCal();
    else if (q.s) {
      const t = this.ctx!.currentTime;
      const s = q.s;
      q.off += t - q.t0;
      q.s = null;
      q.g.gain.setTargetAtTime(0, t, 0.02);
      s.stop(t + 0.1);
    }
  }
  /** Konuşanın o anki ağız açıklığı (0..1); kayıtlı söz çalmıyorsa null. */
  get agiz(): number | null {
    if (!this.soz?.s) return null;
    this.agizOlc.getFloatTimeDomainData(this.agizV);
    let e = 0;
    for (const x of this.agizV) e += x * x;
    return sat(Math.sqrt(e / this.agizV.length) * 7);
  }

  /** İlk kullanıcı tıklamasında çağrılır. */
  async unlock() {
    if (this.ctx) {
      void this.ctx.resume().catch(() => {});
      return;
    }
    let c: AudioContext;
    try {
      c = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return; // sesi olmayan ortam: oyun sessiz sürer
    }
    this.ctx = c;
    void c.resume().catch(() => {});
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.006;
    comp.release.value = 0.22;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp).connect(c.destination);
    this.lp = c.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 20000;
    this.lp.connect(this.master);
    this.duck = c.createGain();
    this.sozDuck = c.createGain();
    this.duck.connect(this.sozDuck).connect(this.lp);
    this.sozBus = c.createGain();
    this.sozBus.connect(this.lp);
    this.agizOlc = c.createAnalyser();
    this.agizOlc.fftSize = 512;
    this.sozBus.connect(this.agizOlc);
    this.musicBus = c.createGain();
    this.musicBus.connect(this.duck);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.lp);
    // taş avlu yankısı
    const conv = c.createConvolver();
    conv.buffer = this.impulse(c);
    this.rev = c.createGain();
    this.rev.gain.value = 0.55;
    this.rev.connect(conv).connect(this.lp);
    const send = c.createGain();
    send.gain.value = 0.34;
    this.musicBus.connect(send).connect(this.rev);
    this.makeWind(c);
    await Promise.all(
      [...this.data].map(async ([n, p]) => {
        try {
          this.bufs.set(n, await c.decodeAudioData((await p).slice(0)));
        } catch (e) {
          console.warn('ses', n, e);
        }
      }),
    );
    const t0 = (this.startAt = c.currentTime + 0.12);
    for (const s of Object.keys(STEMS) as Stem[]) {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(this.musicBus);
      this.stems.set(s, g);
      this.loopNode(s, g, t0, LOOP);
    }
    for (const n of Object.keys(LOOPS) as LoopName[]) {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(this.sfxBus);
      this.loops.set(n, g);
      this.loopNode(n, g, t0);
    }
    this.ready = true;
    this.music(this.want, 1.5);
  }
  private loopNode(n: string, to: AudioNode, at: number, len?: number) {
    const b = this.bufs.get(n);
    if (!b || !this.ctx) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.loopStart = PAD;
    s.loopEnd = PAD + (len ?? b.duration - PAD * 2 - 0.03);
    s.connect(to);
    s.start(at, PAD);
  }
  private impulse(c: AudioContext) {
    const n = Math.floor(c.sampleRate * 2.3);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let l = 0;
      for (let i = 0; i < n; i++) {
        const t = i / c.sampleRate;
        const k = 0.65 * Math.exp(-t * 1.6) + 0.06;
        l += ((Math.random() * 2 - 1) - l) * k;
        d[i] = l * Math.exp(-t * 2.9) * (t < 0.012 ? 0 : 1);
      }
      for (const [t, g] of [[0.017, 0.7], [0.029, 0.5], [0.043, 0.45], [0.061, 0.3]]) d[Math.floor((t + ch * 0.004) * c.sampleRate)] += g * 0.6;
    }
    return b;
  }
  private makeWind(c: AudioContext) {
    const n = c.sampleRate * 4;
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    let br = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      br = br * 0.985 + w * 0.06;
      d[i] = br + w * 0.12;
    }
    const k = Math.floor(c.sampleRate * 0.4);
    for (let i = 0; i < k; i++) d[i] = d[i] * (i / k) + d[n - k + i] * (1 - i / k);
    const mk = (type: BiquadFilterType, q: number) => {
      const s = c.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.loopEnd = 4 - 0.4;
      const f = c.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(f).connect(g).connect(this.sfxBus);
      s.start(0, type === 'lowpass' ? 0 : 1.7);
      return { f, g };
    };
    const a = mk('lowpass', 0.4);
    const h = mk('bandpass', 1.6);
    this.wind = { g: a.g, f: a.f, g2: h.g, f2: h.f };
  }

  // ------------------------------------------------------------------ müzik
  music(l: Levels, sec = 2.5) {
    this.want = l;
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [s, g] of this.stems) {
      const v = (l[s] ?? 0) * STEMS[s];
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(v, t, Math.max(0.02, sec / 3));
    }
  }
  get levels() {
    return this.want;
  }
  /** Döngüdeki sekizlik konumu (vuruşa oturan efektler için). */
  get beat() {
    return this.ctx && this.ready ? (((this.ctx.currentTime - this.startAt) % LOOP) + LOOP) % LOOP / E8 : 0;
  }
  setDuck(v: number, sec = 0.4) {
    if (this.ctx && this.duck) this.duck.gain.setTargetAtTime(v, this.ctx.currentTime, sec / 3);
  }

  // ------------------------------------------------------------------ efektler
  play(n: Sfx, o: { g?: number; rate?: number; at?: THREE.Vector3; pan?: number; delay?: number; rev?: number; ref?: number; dur?: number } = {}) {
    const c = this.ctx;
    const b = this.bufs.get(n);
    if (!c || !b || !this.ready) return;
    const t = c.currentTime + (o.delay ?? 0);
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = o.rate ?? 1;
    const g = c.createGain();
    g.gain.value = o.g ?? 0.6;
    if (o.dur) g.gain.setTargetAtTime(0, t + o.dur, 0.03);
    s.connect(g);
    let out: AudioNode = g;
    if (o.at) {
      const p = c.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = o.ref ?? 6;
      p.rolloffFactor = 1.15;
      p.maxDistance = 600;
      p.positionX.value = o.at.x;
      p.positionY.value = o.at.y;
      p.positionZ.value = o.at.z;
      g.connect(p);
      out = p;
    } else if (o.pan) {
      const p = c.createStereoPanner();
      p.pan.value = o.pan;
      g.connect(p);
      out = p;
    }
    out.connect(this.sfxBus);
    if (o.rev) {
      const r = c.createGain();
      r.gain.value = o.rev;
      out.connect(r).connect(this.rev);
    }
    s.start(t);
  }
  /** Halka geçişi: dizide basamak basamak çıkan kanun sesi. */
  chime(step: number, g = 0.42) {
    const c = HUSEYNI[clamp(step, 0, HUSEYNI.length - 1)];
    this.play('kanun', { g, rate: Math.pow(2, (c - 1200 + 1200) / 1200) * 0.5 * 1.0, rev: 0.7 });
    this.play('kanun', { g: g * 0.5, rate: Math.pow(2, c / 1200), rev: 0.9, delay: 0.035 });
  }
  /** Replik: hece sayısı kadar notayla konuşan çalgı. */
  speak(v: Voice, text: string, at?: THREE.Vector3) {
    const syl = Math.min(26, (text.match(/[aeıioöuüâîûêAEIİOÖUÜ]/g) ?? []).length || 1);
    // ses kapalıyken de konuşan konuşur görünsün
    if (!this.ready) return 0.02 + syl * 0.13;
    const S = (n: number) => HUSEYNI[clamp(n, 0, 11)];
    let d = 4;
    let t = 0.02;
    let h = 7;
    for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const q = text.includes('?');
    const base = { baglama: 1, mey: 0.5, kaval: 1, zelal: 1, koro: 1, dede: 1, tas: 1 }[v];
    for (let i = 0; i < syl; i++) {
      h = (h * 1664525 + 1013904223) >>> 0;
      const r = (h >>> 8) % 100;
      d += r < 34 ? -1 : r < 62 ? 1 : r < 72 ? -2 : r < 80 ? 2 : 0;
      d = clamp(d, 1, 7);
      if (i === syl - 1) d = q ? 6 : 0;
      const end = i === syl - 1;
      this.play(`s_${v}` as Sfx, { g: (end ? 0.36 : 0.26 + (r % 9) * 0.008) * (v === 'kaval' ? 0.7 : 1), rate: base * Math.pow(2, S(d) / 1200) * 0.84, at, ref: 9, delay: t, rev: 0.25 });
      t += 0.098 + (r % 7) * 0.007 + (r > 90 ? 0.12 : 0);
    }
    return t;
  }

  // ------------------------------------------------------------------ her kare
  update(g: Game, dt: number) {
    const c = this.ctx;
    if (!c || !this.ready) return;
    const t = c.currentTime;
    const set = (p: AudioParam, v: number, k = 0.09) => p.setTargetAtTime(v, t, k);
    set(this.master.gain, this.muted ? 0 : this.volume, 0.12);
    set(this.musicBus.gain, this.musicVolume, 0.12);
    set(this.sfxBus.gain, this.sfxVolume, 0.12);
    set(this.sozBus.gain, this.voiceVolume * 1.15, 0.12);
    if (this.sozSira && i18n.lang === 'tr') void this.sozIndir();
    this.sozDur(g.paused);
    if (!this.soz) set(this.sozDuck.gain, 1, 0.25);
    set(this.lp.frequency, g.paused ? 700 : 20000, 0.1);
    const L = c.listener;
    const cam = g.cam;
    const f = g.player.flight;
    const fw = cam.getWorldDirection(new THREE.Vector3());
    if (L.positionX) {
      set(L.positionX, cam.position.x, 0.02);
      set(L.positionY, cam.position.y, 0.02);
      set(L.positionZ, cam.position.z, 0.02);
      set(L.forwardX, fw.x, 0.02);
      set(L.forwardY, fw.y, 0.02);
      set(L.forwardZ, fw.z, 0.02);
    }
    const m = g.sky.mood;
    const cine = g.rig.cinematic ? 0.35 : 1;
    const sp = f.perched ? 0 : f.speed;
    const k = smooth(6, 38, sp);
    const storm = m.storm;
    const gust = 0.5 + 0.5 * Math.sin(g.time * 0.83) * Math.sin(g.time * 0.31 + 1);
    set(this.wind.g.gain, (0.05 + k * k * 0.85) * cine + storm * (0.22 + gust * 0.26));
    set(this.wind.f.frequency, 240 + k * 1900 + storm * gust * 500);
    set(this.wind.g2.gain, ((k * k * k * 0.3 + (f.near < 5 ? (1 - f.near / 5) * k * 0.35 : 0)) * cine + storm * gust * 0.1));
    set(this.wind.f2.frequency, 500 + k * 1500 + gust * 260);
    const p = cam.position;
    const loop = (n: LoopName, v: number, k = 0.35) => set(this.loops.get(n)!.gain, clamp(v, 0, 1) * LOOPS[n], k);
    const rd = riverAt(p.x, p.z);
    const water = smooth(150, 0, Math.max(0, Math.abs(rd.d) - rd.w)) * smooth(75, 6, p.y - WATER_Y);
    const inCity = smooth(-60, 40, cityDist(p.x, p.z)) * smooth(95, 12, p.y);
    const day = 1 - sat(m.night * 1.6);
    const calm = 1 - storm;
    loop('nehir', water * lerp(1, 1.4, storm));
    let su = 0;
    for (const q of g.world.marks.sular) su = Math.max(su, smooth(24, 2.5, q.distanceTo(p)));
    loop('sirilti', su * su * (1 - 0.7 * storm) * cine);
    loop('yagmur', this.rain = damp(this.rain, sat((storm - 0.3) * 1.5) * smooth(m.cloudBase + 60, m.cloudBase - 40, p.y), 2, dt));
    loop('carsi', inCity * day * calm * cine);
    loop('kuslar', day * calm * (1 - inCity * 0.7) * smooth(110, 10, p.y - g.world.terrain.height(p.x, p.z)));
    loop('hisir', g.player.hisir * cine, 0.03);
    loop('cirit', (1 - day) * calm * smooth(80, 4, p.y - g.world.terrain.height(p.x, p.z)));
    // konmuşken ara sıra guruldar
    if (f.perched && !g.rig.cinematic) {
      this.coo -= dt;
      if (this.coo < 0) {
        this.coo = 5 + Math.random() * 9;
        this.play(Math.random() < 0.6 ? 'coo1' : 'coo2', { g: 0.3, rate: 0.94 + Math.random() * 0.12, rev: 0.2 });
      }
    }
  }
  private rain = 0;
  flap(v = 1) {
    this.flapN = (this.flapN + 1) % 3;
    this.play((['flap1', 'flap2', 'flap3'] as const)[this.flapN], { g: 0.34 * v, rate: 0.92 + Math.random() * 0.16 });
  }
}
