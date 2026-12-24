import type { Audio } from '../audio/audio';
import type { Save } from '../core/save';
import type { Game, System } from '../game/game';
import type { UI } from '../ui/ui';
import { chapters } from './chapters';
import { Cancelled, Ctx, glide } from './ctx';
import { freeFlight } from './free';
import type { Stage } from './stage';
import { tunek } from './stage';

/** Bölümleri sırayla yürütür, kaydeder; menü manzarasını ve serbest uçuşu da o kurar. */
export class Story implements System {
  ctx: Ctx | null = null;
  mode: 'menu' | 'story' | 'free' = 'menu';
  index = 0;
  onMenu: () => void = () => {};

  constructor(private g: Game, private st: Stage, private ui: UI, private au: Audio, private save: Save) {}

  update(dt: number, t: number) {
    this.ctx?.update(dt, t);
    this.st.update(dt, t);
  }
  private begin(index: number) {
    const old = this.ctx;
    this.ctx = null;
    old?.cancel();
    const { g, ui } = this;
    g.player.setPuppet(null);
    g.player.landing = null;
    g.clearGates();
    g.fires.clear();
    g.thread.target = null;
    g.storm.rate = 0;
    ui.markers = [];
    ui.say(null, null);
    ui.verse(null);
    ui.title(null);
    ui.credit(null);
    ui.mektup(null);
    ui.durak = null;
    ui.meter(null);
    ui.prompt(null);
    ui.canSkip(false);
    this.au.setDuck(1);
    this.au.sus();
    this.st.home();
    return (this.ctx = new Ctx(g, this.st, ui, this.au, index));
  }

  async play(index: number) {
    this.mode = 'story';
    this.index = index;
    const d = this.save.data;
    d.chapter = index;
    d.reached = Math.max(d.reached, index);
    this.save.write();
    const c = this.begin(index);
    try {
      await chapters[index](c);
    } catch (e) {
      if (e instanceof Cancelled) return;
      throw e;
    }
    if (this.ctx !== c) return;
    if (index + 1 < chapters.length) void this.play(index + 1);
    else {
      d.done = true;
      this.save.write();
      this.onMenu();
    }
  }

  /** Menü: şehrin üstünde ağır ağır dönen kamera. */
  menu() {
    this.mode = 'menu';
    const c = this.begin(-1);
    const { g, ui } = this;
    g.control = false;
    ui.hud(false);
    ui.letterbox(false);
    g.setMood(this.save.data.done ? 'sabah2' : 'safak');
    c.sit(tunek(g), 1.2);
    c.music(this.save.data.done ? { dem: 0.7, kaval: 0.6, baglama: 0.6, mey: 0.3 } : { dem: 0.75, kaval: 0.35 }, 4);
    g.fade = 1;
    g.fadeTarget = 0;
    g.fadeRate = 0.6;
    const views = [
      // güneş, çan kulesi ve Dört Ayaklı Minare sağda; yazılar solda kalır
      glide([4, 19, 84], [38, 15.5, 90], [118, 13, 62], [140, 14, 68], 24, 44, 40),
      // Keçi Burcu'ndan Hevsel ve Dicle'ye
      glide([140, 24, 366], [152, 22, 372], [470, -34, 700], [500, -34, 660], 24, 52, 48),
      glide([228, 13, 236], [236, 12, 222], [150, 12, 90], [128, 13, 88], 22, 44, 40),
      glide([255, -39, 1035], [285, -37, 1028], [345, -39, 975], [355, -40, 975], 22, 46, 44),
      glide([640, -14, 210], [610, -17, 160], [470, 2, -20], [440, 6, -40], 22, 50, 46),
    ];
    const run = async () => {
      for (let i = 0; ; i++) {
        c.shot(views[i % views.length]);
        await c.wait(19);
        await c.fade(1, 1.1);
        g.fadeTarget = 0;
      }
    };
    run().catch(() => {});
  }

  free() {
    this.mode = 'free';
    freeFlight(this.begin(-1), this.save);
  }
  restart() {
    if (this.mode === 'free') this.free();
    else void this.play(this.index);
  }
}
