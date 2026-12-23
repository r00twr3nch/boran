import { clamp } from './math';

/**
 * Klavye + fare (pointer lock), oyun kolu ve dokunmatik girdiyi tek bir niyet durumunda birleştirir.
 * Eksenler: turn +sağ, pitch +yukarı.
 */
export class Input {
  turn = 0;
  pitch = 0;
  lookX = 0; // bu karede biriken fare hareketi (radyan)
  lookY = 0;
  flap = false;
  dive = false;
  device: 'keyboard' | 'gamepad' | 'touch' = 'keyboard';
  sensitivity = 1;
  invertY = false;
  enabled = true;
  locked = false;

  private keys = new Set<string>();
  private pressed = new Set<string>();
  private padPrev: boolean[] = [];
  private accX = 0;
  private accY = 0;
  private touchStick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 };
  private touchFlap = false;
  private touchDive = false;
  onDevice: (d: Input['device']) => void = () => {};
  onUnlock: () => void = () => {};

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.repeat) {
        if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
        return;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.setDevice('keyboard');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Bazı tarayıcılar kilit başında tek karelik dev sıçramalar üretir.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.accX += e.movementX * 0.0021;
      this.accY += e.movementY * 0.0021;
      this.setDevice('keyboard');
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.keys.add(`Mouse${e.button}`);
      this.pressed.add(`Mouse${e.button}`);
    });
    addEventListener('mouseup', (e) => this.keys.delete(`Mouse${e.button}`));
    addEventListener('contextmenu', (e) => this.locked && e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.el;
      if (was && !this.locked) this.onUnlock();
    });
    this.bindTouch();
  }

  private setDevice(d: Input['device']) {
    if (this.device === d) return;
    this.device = d;
    this.onDevice(d);
  }

  lock() {
    if (this.device === 'touch') return;
    try {
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {
      /* korumalı çerçevelerde reddedilebilir; klavye yine çalışır */
    }
  }
  unlock() {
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
  get pause() {
    return this.hit('Escape', 'KeyP');
  }

  update() {
    let turn = 0;
    let pitch = 0;
    if (this.held('KeyA', 'ArrowLeft')) turn -= 1;
    if (this.held('KeyD', 'ArrowRight')) turn += 1;
    if (this.held('KeyW', 'ArrowUp')) pitch -= 1; // uçak düzeni: ileri = burun aşağı
    if (this.held('KeyS', 'ArrowDown')) pitch += 1;
    let flap = this.held('Space', 'Mouse0');
    let dive = this.held('ShiftLeft', 'ShiftRight', 'Mouse2');
    this.lookX = this.accX * this.sensitivity;
    this.lookY = this.accY * this.sensitivity;
    this.accX = this.accY = 0;

    const st = this.touchStick;
    if (st.id >= 0) {
      const r = Math.min(innerWidth, innerHeight) * 0.13;
      turn += clamp((st.x - st.x0) / r, -1, 1);
      pitch += clamp((st.y - st.y0) / r, -1, 1);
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
      pitch += ay;
      const b = pad.buttons.map((x) => x.pressed);
      flap ||= !!b[0] || (pad.buttons[7]?.value ?? 0) > 0.3;
      dive ||= !!b[1] || (pad.buttons[6]?.value ?? 0) > 0.3;
      const edge = (i: number, k: string) => {
        if (b[i] && !this.padPrev[i]) this.pressed.add(k);
      };
      edge(0, 'PadA');
      edge(2, 'KeyE');
      edge(3, 'KeyF');
      edge(9, 'Escape');
      if (ax || ay || b.some(Boolean)) this.setDevice('gamepad');
      this.padPrev = b;
    }
    if (this.invertY) {
      pitch = -pitch;
      this.lookY = -this.lookY;
    }
    if (!this.enabled) {
      turn = pitch = this.lookX = this.lookY = 0;
      flap = dive = false;
    }
    this.turn = clamp(turn, -1, 1);
    this.pitch = clamp(pitch, -1, 1);
    this.flap = flap;
    this.dive = dive;
  }
  endFrame() {
    this.pressed.clear();
  }
}
