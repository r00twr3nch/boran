import { clamp } from './math';

/**
 * Klavye + fare (pointer lock), oyun kolu ve dokunmatik girdiyi tek bir niyet durumunda birleştirir.
 * Havada yönü yalnız fare ya da çubuk verir (turn +sağ, pitch +yukarı); tuşlar yalnız yerde yürütür.
 */
export class Input {
  turn = 0;
  pitch = 0;
  /** Yerde yürüme: +sağ ve +ileri, kameraya göre. Uzunluğu 1'i geçmez. */
  yuruX = 0;
  yuruY = 0;
  /** Yerdeyken bakınma: sol çubuk yürüttüğü için sağ çubuk ya da kilitsiz imleç */
  bakX = 0;
  bakY = 0;
  lookX = 0; // bu karede biriken fare hareketi (radyan)
  lookY = 0;
  flap = false;
  dive = false;
  device: 'keyboard' | 'gamepad' | 'touch' = 'keyboard';
  sensitivity = 1;
  invertY = false;
  rumbleOn = true;
  enabled = true;
  locked = false;
  /** Fare kilidi verilmeyen çerçevelerde imlecin ekrandaki yeri çubuk yerine geçer. */
  free = false;
  /** İmleç uçuruyor mu? Fotoğraf modunda düğmelere gider, kamerayı döndürmez. */
  steer = true;
  private everLocked = false;
  /** Oyun kilidi istiyor. Esc'ten sonra tarayıcı bir süre vermez; ilk tuşta yeniden denenir. */
  private want = false;
  private lastTouch = -1e9;
  private cursor = { x: 0, y: 0 };

  private keys = new Set<string>();
  private pressed = new Set<string>();
  private padPrev: boolean[] = [];
  private padStep = '';
  private accX = 0;
  private accY = 0;
  private touchStick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 };
  private touchFlap = false;
  private touchDive = false;
  onDevice: (d: Input['device']) => void = () => {};
  onUnlock: () => void = () => {};
  /** Elde tutulan oyun kolu koptu */
  onLost: () => void = () => {};

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      // Menüde Tab, boşluk ve sürgü okları tarayıcıya kalır; oyunda sayfa kaymasın
      const at = (e.target as HTMLElement | null)?.closest?.('button, input');
      const vert = e.code === 'ArrowUp' || e.code === 'ArrowDown';
      if (at ? vert : vert || ['Space', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.setDevice('keyboard');
      if (this.want && !this.locked && !this.free && e.code !== 'Escape') this.lock();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    // pili biten ya da çekilen kol kuşu başıboş bırakmasın
    addEventListener('gamepaddisconnected', () => {
      this.padPrev = [];
      if (this.device === 'gamepad') this.onLost();
    });
    // Aygıtı ilk dokunuş belirler: o dokunuş çoğu zaman tuvale değil bir menü düğmesine gelir
    addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') this.lastTouch = performance.now();
        this.setDevice(e.pointerType === 'touch' ? 'touch' : 'keyboard');
      },
      true,
    );
    addEventListener('mousemove', (e) => {
      if (this.ghost) return;
      this.cursor.x = (e.clientX / innerWidth) * 2 - 1;
      this.cursor.y = (e.clientY / innerHeight) * 2 - 1;
      if (!this.locked) {
        if (this.free) this.setDevice('keyboard');
        return;
      }
      // Bazı tarayıcılar kilit başında tek karelik dev sıçramalar üretir.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.accX += e.movementX * 0.0017;
      this.accY += e.movementY * 0.0017;
      this.setDevice('keyboard');
    });
    addEventListener('mousedown', (e) => {
      if (this.ghost) return;
      if (!this.locked && !(this.free && e.target === el)) return;
      this.keys.add(`Mouse${e.button}`);
      this.pressed.add(`Mouse${e.button}`);
    });
    addEventListener('mouseup', (e) => this.keys.delete(`Mouse${e.button}`));
    addEventListener('contextmenu', (e) => (this.locked || this.free) && e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.el;
      if (this.locked) {
        this.everLocked = true;
        this.free = false;
      }
      if (was && !this.locked) this.onUnlock();
    });
    document.addEventListener('pointerlockerror', () => this.refused());
    this.bindTouch();
  }
  /** Tarayıcının dokunuştan sonra ürettiği sahte fare olayı mı? */
  private get ghost() {
    return performance.now() - this.lastTouch < 900;
  }
  private refused() {
    // Esc'ten hemen sonraki geçici ret sayılmaz; hiç kilitlenemediyse imleçle uçulur
    if (!this.everLocked) this.free = true;
  }

  private setDevice(d: Input['device']) {
    if (this.device === d) return;
    this.device = d;
    this.onDevice(d);
  }

  lock() {
    if (this.device === 'touch') return;
    this.want = true;
    try {
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => this.refused());
    } catch {
      this.refused();
    }
  }
  unlock() {
    this.want = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private bindTouch() {
    const st = this.touchStick;
    const half = () => innerWidth * 0.5;
    this.el.addEventListener(
      'touchstart',
      (e) => {
        this.setDevice('touch');
        for (const t of Array.from(e.changedTouches)) {
          if (t.clientX < half() && st.id < 0) {
            st.id = t.identifier;
            st.x0 = st.x = t.clientX;
            st.y0 = st.y = t.clientY;
          }
        }
        this.pressed.add('TouchTap');
        e.preventDefault();
      },
      { passive: false },
    );
    this.el.addEventListener(
      'touchmove',
      (e) => {
        for (const t of Array.from(e.changedTouches))
          if (t.identifier === st.id) {
            st.x = t.clientX;
            st.y = t.clientY;
          }
        e.preventDefault();
      },
      { passive: false },
    );
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === st.id) st.id = -1;
    };
    this.el.addEventListener('touchend', end);
    this.el.addEventListener('touchcancel', end);
  }
  /** Ekran düğmeleri (UI katmanı) buraya bağlanır. */
  touchButton(name: 'flap' | 'dive' | 'takla' | 'act' | 'pause', down: boolean) {
    this.setDevice('touch');
    if (name === 'flap') this.touchFlap = down;
    else if (name === 'dive') this.touchDive = down;
    else if (down) this.pressed.add(name === 'takla' ? 'KeyF' : name === 'act' ? 'KeyE' : 'Escape');
  }
  private rumbleT = 0;
  private rumbleK = 0;
  /** Elde hissedilen titreşim: oyun kolunda ağır ve hafif motor (0..1), telefonda kısa dokunuş. */
  rumble(strong: number, weak: number, ms: number) {
    if (!this.rumbleOn || this.device === 'keyboard') return;
    const k = Math.max(strong, weak);
    const now = performance.now();
    if (now < this.rumbleT && k < this.rumbleK) return; // hafif titreşim ağırını kesmesin
    this.rumbleT = now + ms;
    this.rumbleK = k;
    if (this.device === 'touch') {
      if (k >= 0.35) navigator.vibrate?.(Math.round(ms * 0.2));
      return;
    }
    const pad = (navigator.getGamepads?.() ?? []).find((p) => p?.connected);
    pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {});
  }
  get stick() {
    const s = this.touchStick;
    return s.id < 0 ? null : s;
  }

  hit(...codes: string[]) {
    return codes.some((c) => this.pressed.has(c));
  }
  held(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }
  get takla() {
    return this.enabled && this.hit('KeyF', 'Mouse1', 'KeyQ');
  }
  get act() {
    return this.enabled && this.hit('KeyE', 'Enter', 'TouchAct');
  }
  get advance() {
    return this.hit('Space', 'Enter', 'KeyE', 'Mouse0', 'TouchTap', 'PadA');
  }
  get photo() {
    return this.enabled && this.hit('KeyC');
  }
  get pause() {
    return this.hit('Escape', 'KeyP');
  }

  update() {
    let turn = 0;
    let pitch = 0;
    let bx = 0;
    let by = 0;
    let wx = +this.held('KeyD', 'ArrowRight') - +this.held('KeyA', 'ArrowLeft');
    let wy = +this.held('KeyW', 'ArrowUp') - +this.held('KeyS', 'ArrowDown');
    if (this.free && this.steer && this.device === 'keyboard') {
      const bend = (v: number) => {
        const a = clamp((Math.abs(v) - 0.08) / 0.72, 0, 1);
        return Math.sign(v) * a * (0.45 + 0.55 * a);
      };
      turn += bx = bend(this.cursor.x);
      pitch -= by = bend(this.cursor.y);
      by = -by;
    }
    let flap = this.held('Space', 'Mouse0');
    let dive = this.held('ShiftLeft', 'ShiftRight', 'Mouse2');
    this.lookX = this.accX * this.sensitivity;
    this.lookY = this.accY * this.sensitivity;
    this.accX = this.accY = 0;

    const st = this.touchStick;
    if (st.id >= 0) {
      const r = Math.min(innerWidth, innerHeight) * 0.13;
      const x = clamp((st.x - st.x0) / r, -1, 1);
      const y = clamp((st.y - st.y0) / r, -1, 1);
      turn += x;
      pitch -= y;
      wx += x;
      wy -= y;
    }
    flap ||= this.touchFlap;
    dive ||= this.touchDive;

    const pads = navigator.getGamepads?.() ?? [];
    const pad = pads.find((p) => p && p.connected);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      const ax = dz(pad.axes[0] ?? 0);
      const ay = dz(pad.axes[1] ?? 0);
      turn += ax;
      pitch -= ay;
      wx += ax;
      wy -= ay;
      const rx = dz(pad.axes[2] ?? 0);
      const ry = dz(pad.axes[3] ?? 0);
      bx += rx;
      by -= ry;
      const b = pad.buttons.map((x) => x.pressed);
      flap ||= !!b[0] || (pad.buttons[7]?.value ?? 0) > 0.3;
      dive ||= !!b[1] || (pad.buttons[6]?.value ?? 0) > 0.3;
      const edge = (i: number, k: string) => {
        if (b[i] && !this.padPrev[i]) this.pressed.add(k);
      };
      edge(0, 'PadA');
      edge(1, 'PadB');
      edge(4, 'PadL');
      edge(5, 'PadR');
      edge(8, 'KeyC');
      edge(12, 'PadUp');
      edge(13, 'PadDown');
      edge(14, 'PadLeft');
      edge(15, 'PadRight');
      // sol çubuk menüde ok tuşu gibi: her itişte bir adım
      const step = Math.abs(ay) > 0.55 ? (ay < 0 ? 'PadUp' : 'PadDown') : Math.abs(ax) > 0.55 ? (ax < 0 ? 'PadLeft' : 'PadRight') : '';
      if (step && step !== this.padStep) this.pressed.add(step);
      this.padStep = step;
      edge(2, 'KeyE');
      edge(3, 'KeyF');
      edge(9, 'Escape');
      if (ax || ay || rx || ry || b.some(Boolean)) this.setDevice('gamepad');
      this.padPrev = b;
    }
    if (this.invertY) {
      pitch = -pitch;
      by = -by;
      this.lookY = -this.lookY;
    }
    if (!this.enabled) {
      turn = pitch = bx = by = wx = wy = this.lookX = this.lookY = 0;
      flap = dive = false;
    }
    this.turn = clamp(turn, -1, 1);
    this.pitch = clamp(pitch, -1, 1);
    this.bakX = clamp(bx, -1, 1);
    this.bakY = clamp(by, -1, 1);
    const l = Math.max(1, Math.hypot(wx, wy));
    this.yuruX = wx / l;
    this.yuruY = wy / l;
    this.flap = flap;
    this.dive = dive;
  }
  endFrame() {
    this.pressed.clear();
  }
}
