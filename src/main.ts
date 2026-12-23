import * as THREE from 'three';
import { detectTier, type Tier } from './core/quality';
import { Game } from './game/game';
import { MOODS } from './render/sky';
import { U } from './render/shared';

const params = new URLSearchParams(location.search);
async function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false, preserveDrawingBuffer: params.has('dev') });
  const tier = (params.get('q') as Tier) || detectTier(r.getContext() as WebGL2RenderingContext);
  const g = new Game(canvas, r, tier, params.get('tex') ? +params.get('tex')! : undefined);
  const T0 = performance.now();
  await g.load(async (f, l) => {
    console.log('load', l, f.toFixed(2), Math.round(performance.now() - T0));
    await new Promise((s) => setTimeout(s, 0));
  });
  g.setMood('sabah');
  g.player.flight.place(new THREE.Vector3(212, 30, 260), 0);
  g.control = true;
  if (params.has('dev')) {
    g.autoScale = false;
    const api = {
      g, THREE, U,
      /** Serbest kamera karesi */
      shot(o: { p: number[]; t: number[]; mood?: string; fov?: number; frames?: number; w?: number; h?: number; time?: number }) {
        const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
        if (o.mood) g.setMood(MOODS[o.mood]);
        g.rig.play((_t, c) => {
          c.p.copy(V(o.p));
          c.l.copy(V(o.t));
          c.fov = o.fov ?? 62;
        });
        U.uTime.value = g.time = o.time ?? 10;
        g.cut();
        for (let i = 0; i < (o.frames ?? 1); i++) {
          g.simulate(1 / 60);
          g.render();
        }
        r.getContext().finish();
        return { calls: r.info.render.calls, tris: r.info.render.triangles };
      },
      /** Uçuş karesi: yerleştir, `sec` saniye pilotla uç, kareyi al */
      fly(o: { p: number[]; yaw: number; pitch?: number; speed?: number; sec?: number; mood?: string; stick?: Record<string, number | boolean>; frames?: number }) {
        if (o.mood) g.setMood(MOODS[o.mood]);
        g.rig.play(null);
        g.player.flight.place(new THREE.Vector3(o.p[0], o.p[1], o.p[2]), o.yaw, o.pitch ?? 0, o.speed ?? 16);
        g.rig.snap(g.player.flight);
        const base = { turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: false, dive: false, takla: false };
        let once = true;
        g.pilot = () => {
          const s = { ...base, ...o.stick } as typeof base;
          if (!once) s.takla = false;
          once = false;
          return s;
        };
        const n = Math.round((o.sec ?? 1) * 60);
        for (let i = 0; i < n; i++) g.simulate(1 / 60);
        g.cut();
        for (let i = 0; i < (o.frames ?? 3); i++) {
          g.simulate(1 / 60);
          g.render();
        }
        r.getContext().finish();
        const f = g.player.flight;
        return { calls: r.info.render.calls, tris: r.info.render.triangles, pos: f.pos.toArray().map((v) => +v.toFixed(1)), speed: +f.speed.toFixed(1), near: +f.near.toFixed(1), rush: +f.rush.toFixed(2) };
      },
    };
    (window as unknown as { B: typeof api }).B = api;
  } else g.start();
  console.log('ready', Math.round(performance.now() - T0));
}
boot().catch((e) => console.error('BOOT', e?.stack ?? e));
