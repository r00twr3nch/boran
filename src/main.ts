import * as THREE from 'three';
import { detectTier, makeQuality, type Tier } from './core/quality';
import { bakeLeaves, bakeNoise, bakeSurfaces } from './render/textures';
import { U } from './render/shared';
import { MOODS, Sky } from './render/sky';
import { Pipeline } from './render/pipeline';
import { World } from './world/world';
import { WATER_Y } from './world/layout';

const params = new URLSearchParams(location.search);
async function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false, preserveDrawingBuffer: params.has('dev') });
  r.autoClear = false;
  r.toneMapping = THREE.NoToneMapping;
  r.info.autoReset = false;
  const q = makeQuality((params.get('q') as Tier) || detectTier(r.getContext() as WebGL2RenderingContext));
  if (params.get('tex')) q.texture = +params.get('tex')!;
  const T0 = performance.now();
  const tick = async (f: number, l?: string) => {
    console.log('load', l, f.toFixed(2), Math.round(performance.now() - T0));
    await new Promise((s) => setTimeout(s, 0));
  };
  U.uNoise.value = bakeNoise(r);
  const tex = await bakeSurfaces(r, q.texture, (f) => tick(f, 'tex'));
  const scene = new THREE.Scene();
  const sky = new Sky(r, scene);
  sky.apply(MOODS.sabah, 0, true);
  const world = new World(q);
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 14000);
  const pipe = new Pipeline(r, scene, cam, q, WATER_Y);
  await world.build(tex, bakeLeaves(r), pipe.reflection, tick);
  scene.add(world.root);
  pipe.casters = world.casters;
  const api = {
    r, scene, sky, world, cam, pipe, U, THREE,
    shot(o: { p: number[]; t: number[]; mood?: string; fov?: number; frames?: number; w?: number; h?: number; time?: number }) {
      cam.position.set(o.p[0], o.p[1], o.p[2]);
      cam.fov = o.fov ?? 62;
      cam.aspect = (o.w ?? innerWidth) / (o.h ?? innerHeight);
      cam.updateProjectionMatrix();
      cam.lookAt(o.t[0], o.t[1], o.t[2]);
      if (o.mood) sky.apply(MOODS[o.mood], 0, true);
      U.uTime.value = o.time ?? 10;
      pipe.setSize(o.w ?? innerWidth, o.h ?? innerHeight);
      pipe.cut();
      const f = new THREE.Vector3(...(o.p as [number, number, number]));
      U.uFocus.value.copy(f);
      world.update(cam.position, f);
      r.info.reset();
      for (let i = 0; i < (o.frames ?? 1); i++) {
        pipe.render(sky.mood, f, true);
        world.water.update(pipe.reflection);
      }
      r.getContext().finish();
      return { calls: r.info.render.calls, tris: r.info.render.triangles };
    },
  };
  (window as unknown as { B: typeof api }).B = api;
  console.log('ready', Math.round(performance.now() - T0));
}
boot().catch((e) => console.error('BOOT', e?.stack ?? e));
