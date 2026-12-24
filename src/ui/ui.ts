import * as THREE from 'three';
import type { Audio } from '../audio/audio';
import { clamp, damp, sat } from '../core/math';
import type { Tier } from '../core/quality';
import type { Save } from '../core/save';
import type { Game } from '../game/game';
import './style.css';
import { LOAD, M, T, i18n, tx, type Lang } from './i18n';
import { logo } from './logo';
import { mektupKarti, type Kart } from './mektup';
import { MEKTUPLAR, TASINAN, bosPosta } from '../story/mektup';
import { defterKur, type Defter, type Sekme } from './defter';
import { esc, h, type El } from './el';

export interface MenuActions {
  start(chapter: number): void;
  free(): void;
  toMenu(): void;
  restart(): void;
  resume(): void;
  photo(): void;
  chapters: { name: T; sub: T }[];
}

/** Yükleme duvarı: ilerledikçe taş sıraları örülür. */
export class Loader {
  readonly el = h('div', 'yukle');
  private stones: El[] = [];
  private st: El;
  constructor(root: El) {
    const wall = h('div', 'duvar');
    const N = 11;
    for (let i = 0; i < N; i++) {
      const row = h('div', 'sira');
      let k = 0;
      while (k < 100) {
        const w = 13 + ((i * 37 + k * 13) % 14);
        const s = h('div', 'tas');
        s.style.flex = String(w);
        const j = ((i * 53 + k * 29) % 10) / 10;
        s.style.background = i % 2 ? `rgb(${226 + j * 16} ${215 + j * 16} ${190 + j * 18})` : `rgb(${40 + j * 14} ${41 + j * 14} ${46 + j * 14})`;
        row.append(s);
        this.stones.push(s);
        k += w;
      }
      wall.append(row);
    }
    const d = h('div', 'sozluk', `<h1>${tx(M.dictHead)}</h1><ol><li>${tx(M.dictA)}</li><li>${tx(M.dictB)}</li></ol><div class="durum" role="status"></div>`);
    this.st = d.querySelector('.durum')!;
    this.el.append(wall, d);
    root.append(this.el);
  }
  set(f: number, label: string) {
    const n = Math.floor(sat(f) * this.stones.length);
    this.stones.forEach((s, i) => i < n && s.classList.add('var'));
    this.st.innerHTML = `<b>%${Math.round(sat(f) * 100)}</b>${LOAD[label] ? tx(LOAD[label]) : ''}`;
  }
  fail(msg: string) {
    this.st.textContent = msg;
  }
  done() {
    this.set(1, '');
    this.el.classList.add('gizli');
    setTimeout(() => this.el.remove(), 1300);
  }
}

/** Ekran kartı bağlantısı koptuğunda çıkan perde: dünya yeniden kurulmalı, bunun yolu sayfayı yenilemek. */
export function lostScreen(root: El) {
  const el = h('div', 'pano', `<div class="ic"><h2>${tx(M.lost)}</h2><button class="geri">${tx(M.reload)}</button></div>`);
  const b = el.querySelector('button')!;
  b.addEventListener('click', () => location.reload());
  root.append(el);
  b.focus();
}

export type PromptKey = 'flap' | 'dive' | 'takla' | 'act' | 'steer' | 'yuru';
const KEYS: Record<PromptKey, { keyboard: string[]; gamepad: string[]; touch: string[] }> = {
  flap: { keyboard: ['Space'], gamepad: ['A'], touch: ['◆'] },
  dive: { keyboard: ['Shift'], gamepad: ['B'], touch: ['◆'] },
  takla: { keyboard: ['F'], gamepad: ['Y'], touch: ['◆'] },
  act: { keyboard: ['E'], gamepad: ['X'], touch: ['◆'] },
  steer: { keyboard: ['Fare'], gamepad: ['L'], touch: ['◉'] },
  yuru: { keyboard: ['W A S D'], gamepad: ['L'], touch: ['◉'] },
};

export class UI {
  readonly root: El;
  private hudEl = h('div', 'hud gizli');
  private goal = h('div', 'gorev degis');
  private marks: El[] = [];
  private breath: El;
  private breathP!: SVGPathElement;
  private meterEl = h('div', 'olcer gizli', '<span></span><div><i></i></div>');
  private tip = h('div', 'ipucu gizli');
  private news = h('div', 'haber gizli');
  private foundEl = h('div', 'bulundu gizli');
  private foundT = 0;
  private foundAlt = 0;
  /** Sol üstteki yazıların altı: kenar işaretleri buradan aşağıda durur */
  private solUst = 0;
  private line = h('div', 'replik gizli', '<span class="kim"></span><span class="soz"></span>');
  private skipEl = h('button', 'gec gizli');
  private verseEl = h('div', 'kita');
  private card = h('div', 'kart gizli', `<div class="serit">${'<i></i>'.repeat(5)}</div><h2></h2><p></p>`);
  private credits = h('div', 'jenerik gizli');
  private menuEl = h('div', 'menu gizli');
  private panel = h('div', 'pano gizli');
  private touch = h('div', 'dokun gizli');
  private stick = h('div', 'cubuk gizli', '<i></i>');
  private strings: SVGPathElement[] = [];
  private stringA = [0, 0, 0, 0, 0];
  private have = 0;
  private goalT: { t: T | null; n?: [number, number]; s?: string } = { t: null };
  private tipT: { k: PromptKey[]; t: T } | null = null;
  private newsT = 0;
  private breathO = 0;
  private time = 0;
  /** Dünya işaretleri: konum + isteğe bağlı etiket */
  markers: { p: THREE.Vector3; label?: T }[] = [];
  skipHeld = false;
  onSkip: () => void = () => {};
  panelOpen = false;
  menuOpen = false;
  /** Altında konulacak yer var: telefonda düğmesi görünür */
  canLand = false;
  private backTo: (() => void) | null = null;
  private v = new THREE.Vector3();
  private aim = false;

  constructor(root: El, private g: Game, private audio: Audio, private save: Save, private act: MenuActions) {
    this.root = root;
    const svg = 'http://www.w3.org/2000/svg';
    const st = document.createElementNS(svg, 'svg');
    st.setAttribute('class', 'teller');
    st.setAttribute('viewBox', '0 0 100 46');
    st.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 5; i++) {
      const p = document.createElementNS(svg, 'path');
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', '#efe5d0');
      this.strings.push(p);
      st.append(p);
    }
    this.breath = h('div', 'nefes', '<svg viewBox="0 0 130 20" width="100%" height="100%" aria-hidden="true"><path d="M5 6Q35 16 65 9Q95 16 125 6" fill="none" stroke="rgb(14 14 16 / .5)" stroke-width="5" stroke-linecap="round"/><path class="n" pathLength="100" d="M5 6Q35 16 65 9Q95 16 125 6" fill="none" stroke="#efe5d0" stroke-width="3" stroke-linecap="round"/></svg>');
    this.breathP = this.breath.querySelector('.n')!;
    this.hudEl.append(this.goal, st, this.breath, this.meterEl, this.tip, this.foundEl);
    root.append(this.hudEl, h('div', 'perde ust'), h('div', 'perde alt2'), this.news, this.verseEl, this.line, this.skipEl, this.card, this.credits, this.touch, this.menuEl, this.panel);
    this.line.setAttribute('aria-live', 'polite');
    this.skipEl.onclick = () => this.onSkip();
    this.buildTouch();
    i18n.listeners.add(() => {
      this.refresh();
      if (this.menuOpen) this.menu();
    });
    g.input.onDevice = () => this.refresh();
    this.refresh();
  }

  // ------------------------------------------------------------------ dil/cihaz değişimi
  /** Menüye dokunmaz: ilk dokunuşta aygıt değişirken basılan düğme silinmemeli. */
  private refresh() {
    this.drawGoal();
    this.drawTip();
    this.root.dataset.aygit = this.g.input.device;
    this.skipEl.innerHTML = this.g.input.device === 'touch' ? tx(M.skip) : `<kbd>${this.g.input.device === 'gamepad' ? 'A' : 'Space'}</kbd>${tx(M.skip)}`;
    this.touch.querySelectorAll<El>('[data-k]').forEach((b) => (b.firstElementChild!.textContent = tx(M[b.dataset.k as 'flap'])));
  }

  // ------------------------------------------------------------------ HUD
  hud(on: boolean) {
    this.hudEl.classList.toggle('gizli', !on);
  }
  /** Görev satırı; `s` verilirse sayacın yanında süre yazılır. */
  objective(t: T | null, n?: [number, number], s?: string) {
    const same = t && this.goalT.t && t.tr === this.goalT.t.tr;
    this.goalT = { t, n, s };
    if (same) return this.drawGoal();
    this.goal.classList.add('degis');
    setTimeout(() => {
      this.drawGoal();
      if (this.goalT.t) this.goal.classList.remove('degis');
    }, 420);
  }
  private drawGoal() {
    const { t, n, s } = this.goalT;
    if (t) this.goal.innerHTML = esc(tx(t)) + (n ? `<b>${s ? `<em>${s}</em>` : ''}${n[0]} / ${n[1]}</b>` : '');
  }
  prompt(k: PromptKey | PromptKey[] | null, t?: T) {
    this.tipT = k && t ? { k: Array.isArray(k) ? k : [k], t } : null;
    this.drawTip();
  }
  private drawTip() {
    const p = this.tipT;
    this.tip.classList.toggle('gizli', !p);
    this.root.classList.toggle('ipuclu', !!p);
    this.touch.querySelectorAll<El>('[data-k]').forEach((b) => b.classList.toggle('vurgu', !!p?.k.includes(b.dataset.k === 'land' ? 'act' : (b.dataset.k as PromptKey))));
    if (!p) return;
    const d = this.g.input.device;
    const name = (s: string) => (s === 'Fare' ? (i18n.lang === 'tr' ? 'Fare' : 'Mouse') : s);
    const btn = d === 'touch' ? '' : p.k.flatMap((k) => KEYS[k][d]).map((s) => `<kbd>${name(s)}</kbd>`).join('');
    this.tip.innerHTML = `${btn}<span>${esc(tx(d === 'touch' && p.k.includes('steer') ? M.steerTouch : p.t))}</span>`;
  }
  meter(v: number | null, t?: T) {
    this.meterEl.classList.toggle('gizli', v === null);
    if (v === null) return;
    if (t) this.meterEl.querySelector('span')!.textContent = tx(t);
    this.meterEl.querySelector<El>('i')!.style.transform = `scaleX(${sat(v).toFixed(3)})`;
  }
  toast(t: T | string, sec = 3.2) {
    this.news.textContent = tx(t);
    this.news.classList.remove('gizli');
    this.newsT = sec;
  }
  /** Yeni yer deftere yazıldı: görev yazısının altında kısa bir not. */
  found(name: T, n: number, all: number) {
    this.foundEl.innerHTML = `<b>${esc(tx(name))}</b><span>${tx(M.bookFound)} ${n}/${all}</span>`;
    this.foundEl.classList.remove('gizli');
    this.foundAlt = this.foundEl.offsetTop + this.foundEl.offsetHeight;
    this.foundT = 4.5;
  }
  voices(n: number, ring = -1) {
    this.have = n;
    if (ring >= 0) this.stringA[ring] = 1;
  }
  pluck(i: number, a = 1) {
    if (i >= 0 && i < 5) this.stringA[i] = Math.max(this.stringA[i], a);
  }

  // ------------------------------------------------------------------ sinema
  letterbox(on: boolean) {
    this.root.classList.toggle('sinema', on);
    if (on) this.newsT = Math.min(this.newsT, 0.01);
  }
  say(who: T | null, t: T | null) {
    this.line.classList.toggle('gizli', !t);
    if (!t) return;
    this.line.querySelector('.kim')!.textContent = who ? tx(who) : '';
    this.line.querySelector('.soz')!.textContent = tx(t);
  }
  canSkip(on: boolean) {
    this.skipEl.classList.toggle('gizli', !on);
  }
  verse(lines: T[] | null, shown = 0) {
    if (!lines) {
      this.verseEl.querySelectorAll('p').forEach((p) => p.classList.remove('var'));
      return;
    }
    if (shown === 0) this.verseEl.replaceChildren(...lines.map((l) => {
      const p = h('p');
      p.textContent = tx(l);
      return p;
    }));
    void this.verseEl.offsetHeight;
    this.verseEl.querySelectorAll('p').forEach((p, i) => p.classList.toggle('var', i < shown));
  }
  title(name: T | null, sub?: T) {
    if (name) {
      this.card.querySelector('h2')!.textContent = tx(name);
      this.card.querySelector('p')!.textContent = sub ? tx(sub) : '';
    }
    this.card.classList.toggle('gizli', !name);
    this.card.classList.toggle('acik', !!name);
  }
  credit(head: T | null, body?: T, big = false) {
    this.credits.classList.toggle('gizli', !head);
    if (head) this.credits.innerHTML = big ? logo('logo2') + `<p>${esc(tx(body!))}</p>` : `<h3>${esc(tx(head))}</h3><p>${esc(tx(body!))}</p>`;
  }

  private kart: Kart | null = null;
  /** Mektubu açar; null kapatır. */
  mektup(i: number | null, hal = '', yan: 'sag' | 'orta' = 'sag') {
    const old = this.kart?.el;
    if (old) {
      old.classList.remove('acik');
      setTimeout(() => old.remove(), 700);
    }
    return (this.kart = i === null ? null : mektupKarti(this.root, i, hal, yan, (s) => this.audio.sozSure(MEKTUPLAR[i].from, s)));
  }

  // ------------------------------------------------------------------ menü ve panolar
  private btn(t: T, f: () => void, cls = '') {
    const b = h('button', cls) as HTMLButtonElement;
    b.textContent = tx(t);
    b.onmouseenter = () => this.audio.play('tik', { g: 0.18, rate: 1.1 });
    b.onclick = () => {
      this.audio.play('tik', { g: 0.4, rate: 0.8 });
      f();
    };
    return b;
  }
  menu() {
    const d = this.save.data;
    this.menuOpen = true;
    const list = h('div', 'liste');
    const go = (c: number) => () => {
      this.hideMenu();
      this.act.start(c);
    };
    const begun = d.reached > 0 || d.done;
    if (begun && !d.done) list.append(this.btn(M.cont, go(d.chapter), 'bas'), this.btn(M.chapters, () => this.openChapters()));
    else if (d.done) list.append(this.btn(M.free, () => { this.hideMenu(); this.act.free(); }, 'bas'), this.btn(M.chapters, () => this.openChapters()));
    else list.append(this.btn(M.start, go(0), 'bas'));
    if (begun || d.places.length) list.append(this.btn(M.book, () => this.openBook()));
    list.append(this.btn(M.controls, () => this.openControls()), this.btn(M.settings, () => this.openSettings()));
    const foot = h('div', 'alt', `<span class="kulak">${tx(M.sound)}</span>`);
    foot.append(this.langPick());
    this.menuEl.replaceChildren(h('div', '', logo()), h('p', 'yer', tx(d.done ? this.postaSozu(d.posta.n) : M.place)), list, foot);
    this.menuEl.classList.remove('gizli');
    this.focusSoon(() => list.querySelector<El>('button'));
  }
  /** Menüdeki söz: posta sürüyorsa nerede kaldığını söyler */
  private postaSozu(n: number) {
    return n === 0 ? M.zelalWaits : n < TASINAN ? M.undelivered : n === TASINAN ? M.gathering : M.place;
  }
  private langPick() {
    const w = h('div', 'dil');
    for (const [l, n] of [['tr', 'Türkçe'], ['en', 'English']] as [Lang, string][]) {
      const b = h('button', '', n);
      b.setAttribute('aria-pressed', String(i18n.lang === l));
      b.onclick = () => {
        this.save.data.settings.lang = l;
        this.save.write();
        i18n.set(l);
      };
      w.append(b);
    }
    return w;
  }
  /** Görünürlük geçişi sürerken odak reddedilir; kabul edilene dek kare kare dener. */
  private focusSoon(pick: () => El | null, tries = 30) {
    requestAnimationFrame(() => {
      const e = pick();
      e?.focus({ preventScroll: true });
      if (e?.isConnected && document.activeElement !== e && tries > 0) this.focusSoon(pick, tries - 1);
    });
  }
  /** Gizlenen düğmede odak kalırsa boşluk tuşu onu yeniden tıklar. */
  private drop() {
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
  hideMenu() {
    this.drop();
    this.menuOpen = false;
    this.menuEl.classList.add('gizli');
  }
  private open(title: T, back: (() => void) | null, ...body: El[]) {
    if (title !== M.book) this.defter = null;
    const ic = h('div', 'ic', `<h2>${tx(title)}</h2>`);
    ic.append(...body);
    if (back) {
      const b = this.btn(M.back, back, 'geri');
      ic.append(b);
    }
    this.backTo = back;
    this.panel.replaceChildren(ic);
    this.panel.classList.remove('gizli');
    this.menuEl.classList.add('arka');
    this.root.classList.add('panolu');
    this.panelOpen = true;
    this.focusSoon(() => this.panel.querySelector<El>('.liste button, .yerler button[aria-current=true], .yaris, .zarf, .bolumler button:not(:disabled), .sec button[aria-pressed=true], .geri'));
  }
  closePanel() {
    this.okuma?.kapat();
    this.defter = null;
    this.drop();
    this.panel.classList.add('gizli');
    this.menuEl.classList.remove('arka');
    this.root.classList.remove('panolu');
    this.panelOpen = false;
    if (this.menuOpen) this.focusSoon(() => this.menuEl.querySelector<El>('.liste button'));
    this.backTo = null;
  }
  /** Esc: bir üst panoya döner, yoksa kapatır. */
  escape() {
    if (this.backTo) this.backTo();
    else if (this.panelOpen) this.act.resume();
  }
  openPause() {
    const l = h('div', 'liste');
    const again = () => this.openPause();
    l.append(
      this.btn(M.resume, () => this.act.resume(), 'bas'),
      this.btn(M.book, () => this.openBook(again)),
      this.btn(M.photo, () => { this.closePanel(); this.act.photo(); }),
      this.btn(M.controls, () => this.openControls(again)),
      this.btn(M.settings, () => this.openSettings(again)),
      this.btn(M.restart, () => { this.closePanel(); this.act.restart(); }),
      this.btn(M.toMenu, () => { this.closePanel(); this.act.toMenu(); }),
    );
    this.open(M.paused, null, l);
  }
  openChapters() {
    const w = h('div', 'bolumler');
    const d = this.save.data;
    this.act.chapters.forEach((c, i) => {
      const b = h('button', '', `<span>${i ? i : ''}</span><b>${tx(c.name)}</b><span>${i <= d.reached ? tx(c.sub) : tx(M.locked)}</span>`) as HTMLButtonElement;
      b.disabled = i > d.reached;
      b.onclick = () => {
        this.closePanel();
        this.hideMenu();
        this.act.start(i);
      };
      w.append(b);
    });
    this.open(M.chapters, () => this.closePanel(), w);
  }
  /** Mektup taşınırken gidilecek yer; defterin haritasında zarfla gösterilir */
  durak: THREE.Vector3 | null = null;
  private defter: Defter | null = null;
  private sekme: Sekme = 'yer';
  openBook(back = () => this.closePanel()) {
    this.defter = defterKur({
      g: this.g,
      save: this.save,
      ucusta: !this.menuOpen,
      durak: this.menuOpen ? null : this.durak,
      sekme: this.sekme,
      secildi: (s) => (this.sekme = s),
      oku: (i, hal) => this.yenidenOku(i, hal),
      yeniden: () => {
        this.save.data.posta = bosPosta();
        this.save.write();
        this.closePanel();
        this.hideMenu();
        this.act.free();
      },
    });
    this.open(M.book, back, this.defter.el);
    this.panel.firstElementChild!.classList.add('genis');
  }
  /** Defterden açılan mektup: panonun üstünde, yazısı tamam; dokununca kapanır. */
  private okuma: { el: El; kapat(): void } | null = null;
  private yenidenOku(i: number, hal: string) {
    const don = document.activeElement as El | null;
    const geri = this.backTo;
    const kart = mektupKarti(this.root, i, hal, 'orta');
    kart.coz();
    kart.el.classList.add('defterde');
    const el = h('div', 'okuma');
    const kapat = () => {
      if (!this.okuma) return;
      this.okuma = null;
      this.backTo = geri;
      this.audio.play('kagit', { g: 0.4, rate: 1.2 });
      kart.el.classList.remove('acik');
      el.classList.add('gizli');
      setTimeout(() => (kart.el.remove(), el.remove()), 500);
      don?.focus({ preventScroll: true });
    };
    el.append(this.btn(M.close, () => {}, 'geri'));
    el.onclick = kapat;
    this.root.append(el);
    this.audio.play('kagit', { g: 0.7, rev: 0.2 });
    this.okuma = { el, kapat };
    this.backTo = kapat;
    this.focusSoon(() => el.querySelector('button'));
  }
  openControls(back = () => this.closePanel()) {
    const w = h('div', 'tuslar');
    const row = (keys: string[], t: T) => w.append(h('div', 'k', keys.map((k) => `<kbd>${k}</kbd>`).join('')), h('div', '', tx(t)));
    const tr = i18n.lang === 'tr';
    row([tr ? 'Fare' : 'Mouse'], M.look);
    row(['W', 'A', 'S', 'D'], T('Konmuşken yürü. Shift ile koş', 'Walk while perched. Hold Shift to run'));
    row(['Space'], T('Kanat çırp, yüksel, hızlan. Konmuşken havalan', 'Flap to climb and gain speed. Takes off when perched'));
    row(['Shift'], T('Kanatları topla, dal. Hızı sonra tırmanışa çevir', 'Fold the wings and dive. Trade the speed for height'));
    row(['F'], T('Takla', 'Tumble'));
    row(['E'], T('Yakındaki dama, dala, burca kon', 'Land on a nearby roof or tower'));
    row(['C'], M.photo);
    row(['Esc'], M.pauseK);
    const pad = h('p', 'not', tr ? 'Oyun kolu: sol çubuk havada yön verir, yerde yürütür; sağ çubuk yerde bakındırır. A kanat, B dalış, Y takla, X kon, Select fotoğraf. Telefonda ekranın sol yarısı çubuktur: havada yön, yerde yürüyüş.' : 'Gamepad: the left stick steers in the air and walks on the ground, the right stick looks around while perched. A flaps, B dives, Y tumbles, X lands, Select opens photo mode. On a phone, the left half of the screen is the stick: steer in the air, walk on the ground.');
    this.open(M.controls, back, w, pad);
  }
  openSettings(back = () => this.closePanel()) {
    const s = this.save.data.settings;
    const box = h('div');
    const row = (t: T, c: El) => {
      const r = h('div', 'satir', `<div class="ad">${tx(t)}</div>`);
      c.setAttribute('aria-label', tx(t));
      r.append(c);
      box.append(r);
    };
    const pick = <V extends string | boolean>(opts: [V, T | string][], cur: V, f: (v: V) => void) => {
      const w = h('div', 'sec');
      for (const [v, t] of opts) {
        const b = h('button', '', tx(t));
        b.setAttribute('aria-pressed', String(v === cur));
        b.onclick = () => {
          w.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          f(v);
          this.save.write();
          this.applySettings();
        };
        w.append(b);
      }
      return w;
    };
    const slide = (min: number, max: number, cur: number, f: (v: number) => void) => {
      const i = document.createElement('input');
      i.type = 'range';
      i.min = String(min);
      i.max = String(max);
      i.step = '0.01';
      i.value = String(cur);
      const p = () => i.style.setProperty('--v', `${((+i.value - min) / (max - min)) * 100}%`);
      p();
      i.oninput = () => {
        p();
        f(+i.value);
        this.save.write();
        this.applySettings();
      };
      return i;
    };
    row(M.lang, pick<Lang>([['tr', 'Türkçe'], ['en', 'English']], i18n.lang, (v) => { s.lang = v; i18n.set(v); this.openSettings(back); }));
    row(M.quality, pick<Tier | 'auto'>([['auto', M.auto], ['low', M.low], ['medium', M.medium], ['high', M.high], ['ultra', M.ultra]], s.tier, (v) => {
      if (s.tier === v) return;
      s.tier = v;
      this.save.write();
      location.reload();
    }));
    row(M.volume, slide(0, 1, s.volume, (v) => (s.volume = v)));
    row(M.music, slide(0, 1, s.music, (v) => (s.music = v)));
    row(M.sfx, slide(0, 1, s.sfx, (v) => (s.sfx = v)));
    row(M.voices, slide(0, 1, s.voices, (v) => (s.voices = v)));
    row(M.sens, slide(0.3, 2.5, s.sens, (v) => (s.sens = v)));
    row(M.invert, pick<boolean>([[false, M.off], [true, M.on]], s.invertY, (v) => (s.invertY = v)));
    row(M.shake, pick<boolean>([[true, M.on], [false, M.off]], s.shake, (v) => (s.shake = v)));
    row(M.rumble, pick<boolean>([[true, M.on], [false, M.off]], s.rumble, (v) => { s.rumble = v; this.g.input.rumbleOn = v; this.g.input.rumble(0.4, 0.4, 160); }));
    this.open(M.settings, back, box, h('p', 'not', tx(M.qualityNote)));
  }
  applySettings() {
    const s = this.save.data.settings;
    this.audio.volume = s.volume;
    this.audio.musicVolume = s.music;
    this.audio.sfxVolume = s.sfx;
    this.audio.voiceVolume = s.voices;
    this.g.input.sensitivity = s.sens;
    this.g.input.invertY = s.invertY;
    this.g.rig.shakeOn = s.shake;
    this.g.input.rumbleOn = s.rumble;
  }

  // ------------------------------------------------------------------ dokunmatik
  private buildTouch() {
    for (const k of ['flap', 'dive', 'takla', 'act', 'pause'] as const) {
      const b = h('button', `d-${k}`, '<span></span>');
      if (k === 'pause') b.firstElementChild!.textContent = 'II';
      else b.dataset.k = k === 'act' ? 'land' : k;
      const f = (d: boolean) => (e: Event) => {
        e.preventDefault();
        b.classList.toggle('bas2', d);
        this.g.input.touchButton(k, d);
      };
      b.addEventListener('pointerdown', f(true));
      b.addEventListener('pointerup', f(false));
      b.addEventListener('pointercancel', f(false));
      b.addEventListener('pointerleave', f(false));
      this.touch.append(b);
    }
    this.touch.append(this.stick);
  }

  /** Menüde ok tuşları ve oyun koluyla gezinme. */
  private browse() {
    const i = this.g.input;
    const box = this.okuma?.el ?? (this.panelOpen ? this.panel : this.menuOpen ? this.menuEl : null);
    if (!box) return;
    const yan = (i.hit('PadR') ? 1 : 0) - (i.hit('PadL') ? 1 : 0);
    if (yan && !this.okuma) this.defter?.kay(yan);
    const all = [...box.querySelectorAll<HTMLElement>('button:not(:disabled), input')];
    const el = document.activeElement as HTMLElement;
    const cur = all.indexOf(el);
    const go = (d: number) => all[cur < 0 ? 0 : (cur + d + all.length) % all.length]?.focus();
    const up = i.hit('PadUp', 'ArrowUp');
    const down = i.hit('PadDown', 'ArrowDown');
    if (up || down) go(up ? -1 : 1);
    const side = (i.hit('PadRight') ? 1 : 0) - (i.hit('PadLeft') ? 1 : 0);
    if (side && el instanceof HTMLInputElement) {
      el.value = String(+el.value + side * 0.1 * (+el.max - +el.min));
      el.dispatchEvent(new Event('input'));
    } else if (side) go(side);
    if (i.hit('PadA') && cur >= 0) el.click();
    else if (i.hit('PadB')) this.escape();
  }

  // ------------------------------------------------------------------ her kare
  update(dt: number) {
    this.time += dt;
    const g = this.g;
    this.browse();
    const wild = g.input.free && !this.menuOpen && !this.panelOpen;
    if (wild !== this.aim) document.documentElement.classList.toggle('imlec', (this.aim = wild));
    if (this.newsT > 0 && (this.newsT -= dt) <= 0) this.news.classList.add('gizli');
    if (this.foundT > 0 && (this.foundT -= dt) <= 0) this.foundEl.classList.add('gizli');
    const f = g.player.flight;
    // nefes: yalnız eksikken görünür
    this.breathO = damp(this.breathO, f.stamina < 0.985 && !f.perched && g.control ? 1 : 0, 6, dt);
    this.breath.style.opacity = this.breathO.toFixed(2);
    this.breathP.setAttribute('stroke-dasharray', `${(f.stamina * 100).toFixed(1)} 200`);
    this.breathP.setAttribute('stroke-dashoffset', `${(-(1 - f.stamina) * 50).toFixed(1)}`);
    this.breathP.setAttribute('stroke', f.stamina < 0.25 ? '#ff7a5c' : '#efe5d0');
    // saz telleri
    for (let i = 0; i < 5; i++) {
      this.stringA[i] = Math.max(this.stringA[i] * Math.exp(-dt * 2.4), i < this.have ? 0.05 : 0);
      const a = this.stringA[i] * 4.2 * Math.sin(this.time * (31 + i * 7));
      const y = 5 + i * 9;
      this.strings[i].setAttribute('d', `M2 ${y}Q26 ${(y + a).toFixed(2)} 50 ${y}T98 ${y}`);
      this.strings[i].setAttribute('stroke-width', (i < this.have ? 2.3 - i * 0.2 : 0.8).toFixed(1));
      this.strings[i].setAttribute('opacity', i < this.have ? '1' : '0.45');
    }
    // dünya işaretleri
    while (this.marks.length < this.markers.length) {
      const m = h('div', 'isaret', '<i></i><span></span>');
      this.marks.push(m);
      this.hudEl.append(m);
    }
    const W = innerWidth;
    const H = innerHeight;
    const used: number[] = []; // x, y çiftleri: üst üste binen etiketler aşağı, yer yoksa yukarı kayar
    const row = H * 0.055 + 12;
    // alt ortadaki söz, ipucu ve nefes yayı okunur kalsın: işaretler onların üstünde durur
    const orta = W * (g.input.device === 'touch' ? 0.34 : 0.5);
    const alt = H * (this.line.classList.contains('gizli') ? (this.tipT ? 0.75 : 0.82) : this.tipT ? 0.6 : 0.68);
    this.solUst = damp(this.solUst, Math.max(H * 0.24, this.foundT > 0 ? this.foundAlt + row * 0.6 : 0), 9, dt);
    this.marks.forEach((m, i) => {
      const k = this.markers[i];
      if (!k || g.rig.cinematic) {
        m.style.opacity = '0';
        return;
      }
      const d = k.p.distanceTo(f.pos);
      const v = this.v.copy(k.p).project(g.cam);
      const behind = v.z > 1;
      let x = v.x * (behind ? -1 : 1);
      let y = v.y * (behind ? -1 : 1);
      const ex = 0.9;
      const ey = 0.8;
      const edge = behind || Math.abs(x) > ex || Math.abs(y) > ey;
      if (edge) {
        const s = Math.max(Math.abs(x) / ex, Math.abs(y) / ey, behind ? 1e-3 : 0);
        x /= s || 1;
        y /= s || 1;
      }
      const px = (x * 0.5 + 0.5) * W;
      let py = (-y * 0.5 + 0.5) * H;
      if (px < W * 0.36) py = Math.max(py, this.solUst); // görev ve defter yazısının üstüne binmesin
      const son = Math.abs(px - orta) < W * 0.24 ? alt : H;
      py = Math.min(py, son);
      let yon = py >= son ? -row : row;
      for (let j = 0; j < used.length; j += 2) {
        if (Math.abs(used[j] - px) >= 74 || Math.abs(used[j + 1] - py) >= row - 0.5) continue;
        if (used[j + 1] + yon > son) yon = -row;
        py = used[j + 1] + yon;
        j = -2; // yeni yerinde de baştan bak
      }
      used.push(px, py);
      m.classList.toggle('kenar', edge);
      m.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%)`;
      m.style.opacity = String(clamp((d - 7) / 12, 0, 1));
      const s = m.lastElementChild!;
      const t = `${k.label ? tx(k.label) + ' ' : ''}${Math.round(d)} ${tx(M.far)}`;
      if (s.textContent !== t) s.textContent = t;
    });
    // dokunmatik
    const touch = g.input.device === 'touch' && !this.menuOpen && !this.panelOpen;
    this.touch.classList.toggle('gizli', !(touch && g.control && !g.rig.cinematic));
    if (touch) {
      this.touch.querySelector('.d-act')!.classList.toggle('gizli', !this.canLand && !this.tipT?.k.includes('act'));
      const st = g.input.stick;
      this.stick.classList.toggle('gizli', !st);
      if (st) {
        this.stick.style.left = `${st.x0}px`;
        this.stick.style.top = `${st.y0}px`;
        const r = Math.min(W, H) * 0.13;
        (this.stick.firstElementChild as El).style.transform = `translate(${clamp(st.x - st.x0, -r, r)}px, ${clamp(st.y - st.y0, -r, r)}px)`;
      }
    }
  }
}
