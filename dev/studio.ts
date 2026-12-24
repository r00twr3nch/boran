// Geliştirme stüdyosu: dünya kurulmadan kuş ve insan modellerine bakmak için.
import * as THREE from 'three';
import { makeQuality, type Tier } from '../src/core/quality';
import { Pipeline } from '../src/render/pipeline';
import { U, LAYER } from '../src/render/shared';
import { MOODS, Sky } from '../src/render/sky';
import { bakeNoise } from '../src/render/textures';
import { applyWorld } from '../src/render/materials';
import { Bird, type BirdPose } from '../src/bird/bird';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, preserveDrawingBuffer: true });
r.autoClear = false;
r.toneMapping = THREE.NoToneMapping;
r.info.autoReset = false;
const q = { ...makeQuality((new URLSearchParams(location.search).get('q') as Tier) || 'high'), clouds: 0, shafts: 0 };
U.uNoise.value = bakeNoise(r);
const scene = new THREE.Scene();
const sky = new Sky(r, scene);
const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 14000);
const pipe = new Pipeline(r, scene, cam, q, -46);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), applyWorld(new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.95 }), { key: 'studio' }));
ground.layers.enable(LAYER.SHADOW_NEAR);
scene.add(ground);
const mods = import.meta.glob('../src/people/*.ts');
const api = {
  THREE, scene, pipe,
  async shot(o: { kind?: string; p?: number[]; t?: number[]; mood?: string; fov?: number; w: number; h: number; pose?: Partial<BirdPose>; att?: number[]; time?: number; at?: number[] }) {
    for (const c of [...scene.children]) if (c.userData.tmp) scene.remove(c);
    pipe.casters = [ground];
    sky.apply(MOODS[o.mood ?? 'sabah'], 0, true);
    U.uTime.value = o.time ?? 3;
    const focus = new THREE.Vector3(...((o.at ?? [0, 1.2, 0]) as [number, number, number]));
    if (!o.kind || o.kind === 'bird') {
      const b = new Bird();
      b.root.userData.tmp = b.ribbonMeshes[0].userData.tmp = true;
      scene.add(b.root, b.ribbonMeshes[0]);
      const [y, pt, rl] = o.att ?? [0, 0, 0];
      for (let i = 0; i < 40; i++) {
        b.set(focus.clone().add(new THREE.Vector3(0, 0, (40 - i) * 0.2)), y, pt, rl);
        b.update({ ...o.pose }, 1 / 60);
      }
      b.set(focus, y, pt, rl);
      b.update({ ...o.pose }, 1 / 60);
      pipe.casters.push(...b.casters);
    } else {
      const m = (await mods['../src/people/people.ts']()) as { studio: (kind: string, t: number, e: unknown) => { root: THREE.Object3D; casters: THREE.Object3D[] } };
      const pr = (await mods['../src/people/props.ts']()) as Record<string, () => THREE.Object3D> & { equip: unknown };
      const h = o.kind in pr ? { root: pr[o.kind](), casters: [] as THREE.Object3D[] } : m.studio(o.kind, o.time ?? 3, pr.equip);
      if (!h.casters.length) h.root.traverse((x) => x.userData.depth && h.casters.push(x));
      h.root.userData.tmp = true;
      scene.add(h.root);
      pipe.casters.push(...h.casters);
    }
    cam.position.set(...((o.p ?? [1.2, 1.6, 1.6]) as [number, number, number]));
    cam.fov = o.fov ?? 40;
    cam.aspect = o.w / o.h;
    cam.updateProjectionMatrix();
    cam.lookAt(new THREE.Vector3(...((o.t ?? [0, 1.2, 0]) as [number, number, number])));
    pipe.setSize(o.w, o.h);
    pipe.cut();
    pipe.render(sky.mood, focus, false);
    r.getContext().finish();
    return r.info.programs?.length;
  },
};
(window as unknown as { B: typeof api }).B = api;
console.log('ready');
