import * as THREE from 'three';
import { Audio } from './audio/audio';
import { detectTier, type Tier } from './core/quality';
import { Save } from './core/save';
import { Game } from './game/game';
import { CHAPTERS } from './story/script';
import { Explorer } from './story/places';
import { Stage } from './story/stage';
import { Story } from './story/story';
import { M, i18n, tx } from './ui/i18n';
import { PhotoMode } from './ui/photo';
import { Loader, UI, lostScreen } from './ui/ui';

/** Oyunun kurulumu: yükleme, menü, mola ve olayların sese bağlanması. */
export async function boot(o: { tier?: Tier; tex?: number; keep?: boolean } = {}) {
  const root = document.getElementById('ui')!;
  const save = new Save();
  i18n.set(save.data.settings.lang ?? 'tr');
  const loader = new Loader(root);
  loader.set(0.01, 'tex');
  const audio = new Audio();
  audio.preload();
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  let r: THREE.WebGLRenderer;
  try {
    r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false, preserveDrawingBuffer: !!o.keep });
  } catch (e) {
    loader.fail(tx(M.noGl));
    throw e;
  }
  const s = save.data.settings;
  const tier = o.tier ?? (s.tier === 'auto' ? detectTier(r.getContext() as WebGL2RenderingContext) : s.tier);
  const g = new Game(canvas, r, tier, o.tex);
  // yüklenen örgülerin işlemcide kopyası tutulmaz, pişmiş dokular da gider: kopan bağlam yeniden kurulamaz
  canvas.addEventListener('webglcontextlost', () => {
    g.stop();
    g.input.unlock();
    if (audio.ctx) void audio.ctx.suspend().catch(() => {});
    lostScreen(root);
  });
  const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));
  let stage: Stage;
  try {
    await document.fonts?.ready;
    await g.load(async (f, l) => {
      loader.set(f * 0.9, l);
      await pause();
    });
    stage = await Stage.create(g, async (f) => {
      loader.set(0.9 + f * 0.05, 'kuslar');
      await pause();
    });
  } catch (e) {
    loader.fail(tx(M.loadFail));
    throw e;
  }

  let story: Story;
  const setPause = (on: boolean) => {
    if (on === g.paused) return;
    g.paused = on;
    if (on) {
      g.input.unlock();
      ui.openPause();
    } else {
      ui.closePanel();
      if (g.input.device === 'keyboard') g.input.lock();
    }
  };
  const enter = () => {
    g.paused = false;
    if (matchMedia('(pointer: coarse)').matches && g.input.device === 'touch') {
      // telefonda tam ekran ve yatay tutuş; izin verilmeyen yerde sessizce geç
      const el = document.documentElement;
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      void el.requestFullscreen?.({ navigationUI: 'hide' }).then(() => o.lock?.('landscape')).catch(() => {});
    }
    if (g.input.device === 'keyboard') g.input.lock();
  };
  const ui: UI = new UI(root, g, audio, save, {
    chapters: CHAPTERS,
    start: (c) => {
      enter();
      void story.play(c);
    },
    free: () => {
      enter();
      story.free();
    },
    toMenu: () => toMenu(),
    restart: () => {
      enter();
      story.restart();
    },
    resume: () => setPause(false),
    photo: () => shoot(),
  });
  const photo = new PhotoMode(root, g, audio);
  photo.onExit = () => ui.openPause();
  const shoot = () => {
    g.paused = true;
    g.input.unlock();
    photo.open();
  };
  story = new Story(g, stage, ui, audio, save);
  const toMenu = () => {
    g.paused = false;
    g.input.unlock();
    story.menu();
    ui.menu();
  };
  story.onMenu = toMenu;
  g.systems.unshift(story);
  g.systems.push(new Explorer(g, ui, audio, save));
  ui.applySettings();
  ui.onSkip = () => g.input.touchButton('act', true);

  // --- ses bağlamı ilk dokunuşta açılır
  const wake = () => void audio.unlock();
  for (const e of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(e, wake, { passive: true });

  // --- uçuş olayları → ses, sarsıntı, titreşim
  const p = g.player;
  const el = g.input;
  p.onEvent = (e) => {
    if (e.t === 'flap') {
      audio.flap(0.5 + e.power * 0.5);
      if (g.control) el.rumble(0, 0.08 + 0.1 * e.power, 50);
    } else if (e.t === 'takla') {
      audio.play('whoosh', { g: 0.55, rate: 1.15 });
      audio.play('flap2', { g: 0.4, rate: 1.5, delay: 0.25 });
      el.rumble(0.15, 0.55, 280);
    } else if (e.t === 'bump') {
      audio.play('carp', { g: Math.min(0.8, 0.2 + e.v * 0.03) });
      g.rig.bump(Math.min(1, e.v * 0.05));
      el.rumble(0.3 + e.v * 0.04, 0.5, 210);
    } else if (e.t === 'graze') {
      audio.play('whoosh', { g: 0.16 + 0.14 * e.v, rate: 1.4 });
      el.rumble(0.05, 0.35, 90);
    } else if (e.t === 'splash') {
      audio.play('cirpi', { g: 0.5 });
      el.rumble(0.1, 0.4, 120);
    } else if (e.t === 'land') {
      audio.play('flap3', { g: 0.35, rate: 0.8 });
      el.rumble(0.36, 0.2, 90);
    } else if (e.t === 'takeoff') {
      audio.play('kanat', { g: 0.4, rate: 1.1, dur: 0.6 });
      el.rumble(0.1, 0.36, 110);
    } else if (e.t === 'yaprak') {
      audio.play('cirpi', { g: 0.1 + 0.12 * e.v, rate: 1.7 + Math.random() * 0.3, dur: 0.12 });
      el.rumble(0.04, 0.16 + 0.16 * e.v, 80);
    } else if (e.t === 'current') {
      audio.play('whoosh', { g: 0.4, rate: 0.7 });
      el.rumble(0, 0.4, 340);
    }
  };
  g.life.flock.onScare = (at, n) => audio.play('kanat', { g: Math.min(0.9, 0.3 + n * 0.08), at, ref: 9, rev: 0.2 });
  g.life.ucurtmalar.onPass = (at) => {
    audio.play('kanat', { g: 0.45, rate: 1.7, dur: 0.7, at, ref: 6, rev: 0.15 });
    g.input.rumble(0.05, 0.3, 90);
  };
  g.life.onKazma = (at) => audio.play('kazma', { g: 0.4 + Math.random() * 0.14, rate: 0.9 + Math.random() * 0.2, at, ref: 6, rev: 0.1 });
  g.life.herds.onSound = (tur, at, alarm) => {
    // çanın ve sesin perdesi hayvandan hayvana değişir
    const k = Math.random();
    const loud = 0.75 + alarm * 0.5;
    if (tur === 'koyun' || tur === 'keci') {
      if (alarm > 0.2 || k < 0.62) audio.play('can', { g: 0.3 * loud, rate: (tur === 'keci' ? 1.25 : 0.86) * (0.9 + Math.random() * 0.3), at, ref: 11, rev: 0.12 });
      if (k > 0.5) audio.play('mele', { g: 0.34 * loud, rate: (tur === 'keci' ? 1.24 : 0.92) * (0.86 + Math.random() * 0.36), at, ref: 9, rev: 0.12 });
    } else if (tur === 'kopek') {
      if (alarm > 0.1 || k < 0.3) audio.play('hav', { g: 0.5 * loud, rate: 0.86 + Math.random() * 0.14, at, ref: 13, rev: 0.2 });
    } else if (tur === 'esek' && (alarm > 0.3 || k < 0.05)) audio.play('anir', { g: 0.42, rate: 0.94 + Math.random() * 0.12, at, ref: 14, rev: 0.25 });
    else if (tur === 'manda' && k < 0.2) audio.play('mele', { g: 0.4, rate: 0.36 + Math.random() * 0.05, at, ref: 14, rev: 0.25 });
  };
  g.storm.onThunder = (d, near) => {
    audio.play(near > 0.6 ? 'gok1' : 'gok2', { g: 0.4 + near * 0.6, delay: d, rate: 0.9 + Math.random() * 0.2, rev: 0.3 });
    if (near > 0.3) setTimeout(() => !g.paused && g.input.rumble(near * 0.9, near * 0.4, 520), d * 1000);
  };

  // --- konma ipucu, mola
  let landTip = false;
  let landT = 0;
  g.onFrame = (dt) => {
    const i = g.input;
    if (photo.active) {
      if (i.pause) photo.escape();
      photo.update(dt);
    } else if (i.photo && !ui.menuOpen && !g.paused) shoot();
    else if (i.pause) {
      if (ui.menuOpen) ui.panelOpen && ui.escape();
      else if (g.paused) ui.escape();
      else setPause(true);
    }
    if (!g.paused && g.control && !g.rig.cinematic && i.act && !p.landing) {
      const at = p.findPerch();
      if (at) g.kon(at);
    }
    if ((landT -= dt) < 0) {
      landT = 0.2;
      const can = g.control && !g.paused && !p.flight.perched && p.flight.speed < 24 && !!p.findPerch();
      ui.canLand = can;
      const tip = can && story.mode === 'free' && !story.ctx?.hint;
      if (tip !== landTip) ui.prompt(tip ? 'act' : null, M.land);
      landTip = tip;
    }
    ui.update(dt);
    audio.update(g, dt);
  };
  // fare kilidi Esc ile bırakıldı ya da oyun kolu koptu: molaya geç
  g.input.onUnlock = () => {
    if (!ui.menuOpen && !g.paused && g.control) setPause(true);
  };
  g.input.onLost = () => {
    if (!ui.menuOpen && !g.paused) setPause(true);
  };
  canvas.addEventListener('click', () => {
    if (!ui.menuOpen && !g.paused && !g.input.locked && g.input.device === 'keyboard') g.input.lock();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !ui.menuOpen && !g.paused) setPause(true);
    if (audio.ctx) void (document.hidden ? audio.ctx.suspend() : audio.ctx.resume()).catch(() => {});
  });

  await g.prepare(async (f) => {
    loader.set(0.95 + f * 0.05, 'isik');
    await pause();
  });
  story.menu();
  g.simulate(1 / 60);
  g.render();
  await pause();
  g.simulate(1 / 60);
  g.render();
  loader.done();
  ui.menu();
  return { g, ui, audio, story, stage, save, photo };
}
