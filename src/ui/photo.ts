import * as THREE from 'three';
import type { Audio } from '../audio/audio';
import { clamp, damp, smooth } from '../core/math';
import type { Game } from '../game/game';
import type { MoodName } from '../render/sky';
import { WATER_Y } from '../world/layout';
import { T, tx } from './i18n';

const X = {
  now: T('Olduğu gibi', 'As it is'),
  lens: T('Mercek', 'Lens'),
  blur: T('Alan derinliği', 'Depth of field'),
  shoot: T('Çek', 'Take photo'),
  back: T('Geri', 'Back'),
  close: T('Kapat', 'Close'),
  copy: T('Kopyala', 'Copy'),
  copied: T('Kopyalandı', 'Copied'),
  noCopy: T('Kopyalanamadı. Resme sağ tıklayıp kaydedin.', 'Could not copy. Right-click the picture to save it.'),
  save: T('İndir', 'Download'),
  how: T('Sürükle: döndür. Tekerlek: yaklaş. Sağ tuşla sürükle: kaydır.', 'Drag to orbit. Scroll to zoom. Right-drag to pan.'),
  howTouch: T('Tek parmak döndürür, iki parmak yaklaştırır ve kaydırır.', 'One finger orbits, two fingers zoom and pan.'),
  keep: T('Kaydetmek için resme sağ tıklayın ya da basılı tutun.', 'Right-click or press and hold the picture to save it.'),
};
const LIGHT: [MoodName, T][] = [
  ['safak', T('Şafak', 'Dawn')],
  ['sabah', T('Sabah', 'Morning')],
  ['ogle', T('Öğle', 'Noon')],
  ['ikindi', T('İkindi', 'Afternoon')],
  ['gunbatimi', T('Gün batımı', 'Sunset')],
  ['gece', T('Gece', 'Night')],
  ['boran', T('Boran', 'Storm')],
];

const el = (tag: string, cls = '', html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

/** Fotoğraf modu: zaman durur, kamera kuşun çevresinde serbestçe dolaşır, günün saati ve mercek seçilir. */
export class PhotoMode {
  active = false;
  /** Fotoğrafın genişliği (piksel); 0 ise kaliteye göre */
  size = 0;
  onExit: () => void = () => {};
  private box = el('div', 'foto gizli');
  private bar = el('div', 'fotobar');
  private view = el('div', 'baski gizli');
  private yaw = 0;
  private pitch = 0;
  private dist = 4;
  private at = new THREE.Vector3();
  private want = { yaw: 0, pitch: 0, dist: 4, at: new THREE.Vector3() };
  private fov = 50;
  private blur = 0;
  private ptr = new Map<number, { x: number; y: number }>();
  private busy = false;
  private url = '';

  constructor(private root: HTMLElement, private g: Game, private audio: Audio) {
    this.box.append(this.bar, this.view);
    root.append(this.box);
    const b = this.box;
    b.addEventListener('contextmenu', (e) => e.target === b && e.preventDefault());
    b.addEventListener('pointerdown', (e) => {
      if (e.target !== b) return;
      b.setPointerCapture(e.pointerId);
      this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    const end = (e: PointerEvent) => this.ptr.delete(e.pointerId);
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
    b.addEventListener('pointermove', (e) => this.drag(e));
    b.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(Math.exp(clamp(e.deltaY, -240, 240) * 0.0014));
    }, { passive: false });
  }

  open() {
    if (this.active) return;
    this.active = true;
    const { g } = this;
    g.input.steer = false;
    const c = g.cam;
    g.keepMood();
    // olduğu yerden başla: kuş merkezde; sahnede ise odaktaki kişi
    const dir = c.getWorldDirection(new THREE.Vector3());
    const L = g.rig.cinematic ? clamp(g.rig.focus || 6, 1, 30) : c.position.distanceTo(g.player.flight.pos);
    this.at.copy(c.position).addScaledVector(dir, L);
    this.dist = L;
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(clamp(-dir.y, -1, 1));
    this.fov = c.fov;
    this.blur = Math.max(0.35, Math.sqrt(g.rig.aperture / 0.7));
    Object.assign(this.want, { yaw: this.yaw, pitch: this.pitch, dist: this.dist });
    this.want.at.copy(g.rig.cinematic ? this.at : g.player.flight.pos);
    this.draw();
    this.props(false);
    this.root.classList.add('fotolu');
    this.box.classList.remove('gizli');
    this.bar.querySelector<HTMLElement>('.cek')?.focus({ preventScroll: true });
  }
  close() {
    if (!this.active) return;
    this.shut();
    this.active = false;
    this.g.input.steer = true;
    this.ptr.clear();
    this.g.restoreMood();
    this.g.pipe.cut();
    this.props(true);
    this.root.classList.remove('fotolu');
    this.box.classList.add('gizli');
    this.onExit();
  }
  /** Yol gösteren halkalar ve ip fotoğrafa girmez. */
  private props(on: boolean) {
    for (const x of this.g.gates) x.root.visible = on;
    if (!on) this.g.thread.strip.mesh.visible = false;
  }
  /** Esc: önce açık baskı kapanır, sonra mod. */
  escape() {
    if (this.view.classList.contains('gizli')) this.close();
    else this.shut();
  }

  private draw() {
    const { g } = this;
    this.bar.replaceChildren();
    const row = el('div', 'vakit');
    const mk = (t: T, name: MoodName | null) => {
      const b = el('button', '', tx(t));
      b.setAttribute('aria-pressed', String(name === null));
      b.onclick = () => {
        row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (name) g.setMood(name);
        else {
          g.restoreMood();
          g.keepMood();
        }
        g.pipe.cut();
        this.audio.play('tik', { g: 0.3 });
      };
      row.append(b);
    };
    mk(X.now, null);
    for (const [n, t] of LIGHT) mk(t, n);
    const slide = (t: T, min: number, max: number, cur: number, f: (v: number) => void) => {
      const w = el('label', 'ayar', `<span>${tx(t)}</span>`);
      const i = document.createElement('input');
      Object.assign(i, { type: 'range', min: String(min), max: String(max), step: '0.01', value: String(cur) });
      const p = () => i.style.setProperty('--v', `${((+i.value - min) / (max - min)) * 100}%`);
      p();
      i.oninput = () => {
        p();
        f(+i.value);
      };
      w.append(i);
      return w;
    };
    const low = el('div', 'alt3');
    // sürgü sağa gittikçe tele: görüş açısı daralır
    low.append(slide(X.lens, 0, 1, clamp((95 - this.fov) / 80, 0, 1), (v) => (this.fov = 95 - v * 80)));
    if (g.q.dof) low.append(slide(X.blur, 0, 1, clamp(this.blur, 0, 1), (v) => (this.blur = v)));
    const shoot = el('button', 'cek', tx(X.shoot));
    shoot.onclick = () => void this.shoot();
    const back = el('button', 'don', tx(X.back));
    back.onclick = () => this.close();
    low.append(shoot, back);
    this.bar.append(el('p', 'nasil', tx(g.input.device === 'touch' ? X.howTouch : X.how)), row, low);
  }

  private zoom(k: number) {
    this.want.dist = clamp(this.want.dist * k, 0.7, 60);
  }
  private pan(dx: number, dy: number) {
    const c = this.g.cam;
    const k = (2 * this.dist * Math.tan((c.fov * Math.PI) / 360)) / innerHeight;
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion);
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    const a = this.want.at.addScaledVector(r, -dx * k).addScaledVector(u, dy * k);
    const from = this.g.player.flight.pos;
    // sahne sonsuz değil: merkezden çok uzaklaşma
    const off = a.clone().sub(from);
    const lim = this.g.rig.cinematic ? 400 : 45;
    if (off.length() > lim) a.copy(from).add(off.setLength(lim));
  }
  private drag(e: PointerEvent) {
    const p = this.ptr.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (this.ptr.size > 1) {
      const [a, b] = [...this.ptr.values()];
      const was = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX;
      p.y = e.clientY;
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (now > 1) this.zoom(clamp(was / now, 0.8, 1.25));
      this.pan(dx / 2, dy / 2);
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (e.buttons & 2 || e.shiftKey) this.pan(dx, dy);
    else {
      const k = (this.g.cam.fov / 60) * 0.0052;
      this.want.yaw -= dx * k;
      this.want.pitch = clamp(this.want.pitch + dy * k, -1.35, 1.45);
    }
  }

  update(dt: number) {
    if (!this.active) return;
    const { g, want } = this;
    const i = g.input;
    if (i.hit('PadB')) return this.escape();
    if (i.hit('PadA')) (document.activeElement as HTMLElement | null)?.click();
    const step = (i.hit('PadRight', 'PadDown') ? 1 : 0) - (i.hit('PadLeft', 'PadUp') ? 1 : 0);
    if (step) {
      const box = this.view.classList.contains('gizli') ? this.bar : this.view;
      const all = [...box.querySelectorAll<HTMLElement>('button, a')];
      all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
    }
    if (!(document.activeElement instanceof HTMLInputElement)) {
      want.yaw += i.turn * dt * 1.3;
      want.pitch = clamp(want.pitch + i.pitch * dt * 0.9, -1.35, 1.45);
    }
    this.yaw = damp(this.yaw, want.yaw, 14, dt);
    this.pitch = damp(this.pitch, want.pitch, 14, dt);
    this.dist = damp(this.dist, want.dist, 12, dt);
    this.at.lerp(want.at, 1 - Math.exp(-14 * dt));
    const c = g.cam;
    const out = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const free = Math.max(0.35, g.world.col.cast(this.at, out, this.dist + 0.4, 0.16) - 0.3);
    c.position.copy(this.at).addScaledVector(out, Math.min(this.dist, free));
    const floor = Math.max(WATER_Y + 0.3, g.world.terrain.height(c.position.x, c.position.z) + 0.25);
    if (c.position.y < floor) c.position.y = floor;
    c.lookAt(this.at);
    const a = c.aspect;
    c.fov = a < 1.4 ? (2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) * Math.min(1.7, 1.4 / a)) * 180) / Math.PI : this.fov;
    c.updateProjectionMatrix();
    g.still();
    g.pipe.post.focus = c.position.distanceTo(this.at);
    // uzak konuda aynı açıklık görüntüyü boğmasın
    g.pipe.post.aperture = this.blur ** 2 * 0.7 * (0.35 + 0.65 * smooth(24, 4, g.pipe.post.focus));
  }

  /** Yüksek çözünürlükte bir kare: bulutların zamansal birikimi için birkaç kez çizilir. */
  private async shoot() {
    if (this.busy) return;
    this.busy = true;
    const { g } = this;
    this.audio.play('tik', { g: 0.6, rate: 0.6 });
    this.box.classList.add('simsek');
    await new Promise((ok) => setTimeout(ok, 60));
    let blob: Blob | null = null;
    try {
      const w = this.size || (g.q.tier === 'low' ? 1600 : g.q.tier === 'ultra' ? 3200 : 2560);
      g.pipe.allocate(w, Math.round(w / g.cam.aspect));
      g.cut();
      for (let i = 0; i < 12; i++) g.render();
      blob = await new Promise<Blob | null>((ok) => g.canvas.toBlob(ok, 'image/jpeg', 0.94));
    } catch {
      /* bellek yetmedi: ekrandaki boyutla dene */
    }
    g.resize();
    g.cut();
    g.render();
    blob ??= await new Promise<Blob | null>((ok) => {
      g.render();
      g.canvas.toBlob(ok, 'image/jpeg', 0.94);
    });
    this.box.classList.remove('simsek');
    this.busy = false;
    if (blob && this.active) this.print(blob);
  }
  private print(blob: Blob) {
    this.shut();
    this.url = URL.createObjectURL(blob);
    const img = document.createElement('img');
    img.src = this.url;
    img.alt = 'BORAN';
    const note = el('p', 'nasil', tx(X.keep));
    const tools = el('div', 'alt3');
    const copy = el('button', '', tx(X.copy));
    copy.onclick = async () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = img.naturalWidth;
        cv.height = img.naturalHeight;
        cv.getContext('2d')!.drawImage(img, 0, 0);
        const png = new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('png'))), 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        note.textContent = tx(X.copied);
      } catch {
        note.textContent = tx(X.noCopy);
      }
    };
    tools.append(copy);
    if (window.self === window.top) {
      // başka sayfanın içinde gömülüyken indirme engellenir; orada hiç gösterme
      const a = document.createElement('a');
      a.href = this.url;
      a.download = 'boran.jpg';
      a.textContent = tx(X.save);
      tools.append(a);
    }
    const x = el('button', 'cek', tx(X.close));
    x.onclick = () => this.shut();
    tools.append(x);
    const fig = el('figure');
    fig.append(img);
    this.view.replaceChildren(fig, note, tools);
    this.view.classList.remove('gizli');
    x.focus({ preventScroll: true });
  }
  private shut() {
    this.view.classList.add('gizli');
    this.view.replaceChildren();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = '';
  }
}
