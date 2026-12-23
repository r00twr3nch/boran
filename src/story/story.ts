import type { Audio } from '../audio/audio';
import type { Save } from '../core/save';
import type { Game, System } from '../game/game';
import type { MoodName } from '../render/sky';
import { T } from '../ui/i18n';
import type { UI } from '../ui/ui';
import { chapters } from './chapters';
import { Cancelled, Ctx, glide } from './ctx';
import type { Stage } from './stage';
import { V } from './stage';

const HOURS: MoodName[] = ['safak', 'sabah', 'ogle', 'ikindi', 'gunbatimi', 'gece'];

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
    ui.meter(null);
    ui.prompt(null);
    ui.canSkip(false);
    this.au.setDuck(1);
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
    c.sit(V(212 + 7.6, g.world.marks.roof.y + 0.75, 214 - 1.2), 1.2);
    c.music(this.save.data.done ? { dem: 0.7, kaval: 0.6, baglama: 0.6, mey: 0.3 } : { dem: 0.75, kaval: 0.35 }, 4);
    g.fade = 1;
    g.fadeTarget = 0;
    g.fadeRate = 0.6;
    const views = [
      // güneş, çan kulesi ve Dört Ayaklı Minare sağda; yazılar solda kalır
      glide([4, 19, 84], [38, 15.5, 90], [118, 13, 62], [140, 14, 68], 24, 44, 40),
      // Keçi Burcu'ndan Hevsel ve Dicle'ye
      glide([146, 23, 378], [160, 21, 370], [560, -22, 330], [560, -20, 350], 24, 52, 48),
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

  /** Serbest uçuş: gün döner, 82 burcun ateşi yakılmayı bekler. */
  free() {
    this.mode = 'free';
    const c = this.begin(-1);
    const { g, ui, au } = this;
    const d = this.save.data;
    const W = g.world.walls.towers;
    const f = g.player.flight;
    let hour = 1;
    g.setMood(HOURS[hour]);
    c.sit(V(212 + 7.6, g.world.marks.roof.y + 0.75, 214 - 1.2), 0.4);
    ui.voices(5);
    c.music({ dem: 0.7, erbane: 0.55, baglama: 0.7, kaval: 0.5, mey: 0.35 }, 3);
    g.fade = 1;
    g.fadeTarget = 0;
    g.fadeRate = 0.8;
    c.free(0);
    const got = new Set(d.towers.filter((i) => i < W.length));
    const spot = W.map((w, i) => g.fires.add(w.beacon.clone().add(V(0, -0.5, 0)), 1.7, got.has(i)));
    const goal = T('Surun seksen iki burcunu uyandır', 'Wake all eighty-two towers of the wall');
    const say = () => ui.objective(goal, [got.size, W.length]);
    say();
    let clock = 0;
    let look = 0;
    let done = got.size >= W.length;
    c.every((dt) => {
      clock += dt;
      if (clock > 170) {
        clock = 0;
        hour = (hour + 1) % HOURS.length;
        g.setMood(HOURS[hour], 24);
      }
      look -= dt;
      if (look > 0) return;
      look = 0.12;
      let best = -1;
      let bd = 1e9;
      for (let i = 0; i < W.length; i++) {
        if (got.has(i)) continue;
        const q = spot[i].p.distanceTo(f.pos);
        if (q < bd) {
          bd = q;
          best = i;
        }
      }
      ui.markers = best >= 0 && bd < 420 ? [{ p: spot[best].p }] : [];
      c.goal = best >= 0 ? spot[best].p : null;
      if (best >= 0 && bd < 11 && !f.perched) {
        got.add(best);
        spot[best].on = true;
        d.towers = [...got];
        this.save.write();
        au.play('ates', { g: 0.8, rev: 0.4 });
        au.chime(got.size % 11, 0.5);
        ui.pluck(got.size % 5, 1);
        g.fx.emit({ kind: 'spark', p: spot[best].p, n: 26, spread: 0.5, vel: 2.4, v: V(0, 3.4, 0), life: 1.5, size: 0.09, color: [1, 0.5, 0.15], glow: 2, drag: 1 });
        const nm = W[best].name;
        if (nm) ui.toast(nm);
        say();
        if (got.size >= W.length && !done) {
          done = true;
          ui.toast(T('Sur baştan başa yanıyor. Dicle’deki herkes yolunu bulur.', 'The whole wall is alight. Everyone on the Tigris will find their way.'), 7);
          c.music({ dem: 0.9, erbane: 0.9, baglama: 0.9, kaval: 0.7, mey: 0.6, koro: 1 }, 3);
        }
      }
    });
  }
  restart() {
    if (this.mode === 'free') this.free();
    else void this.play(this.index);
  }
}
