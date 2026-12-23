import * as THREE from 'three';
import { Rng, damp } from '../core/math';
import type { Game } from '../game/game';
import { U } from '../render/shared';
import { TEX } from '../render/textures';
import { DUZ, MeshBuilder, type RGB } from '../world/builder';
import { type Durak, govde } from '../world/kelek';
import { type Boid, type Flock, TONE } from './flock';
import { ciftYeri } from './yol';

/** Öküzlerin sabandan ne kadar önde yürüdüğü ve yan aralığı (m) */
export const ON = 2.55;
export const ARA = 0.56;
/** Çiftçi sabanın bu kadar ardında */
export const ARD = 0.96;

const ODUN: RGB = [1.15, 0.94, 0.72];
/** Karasaban, ok ve boyunduruk: ucu +z'de, demiri toprakta. */
export function saban(mb: MeshBuilder) {
  const dal = (st: Durak[], n = 7, tint: RGB = ODUN) => govde(mb, st, n, TEX.AHSAP, tint);
  // ökçe ve demir uç
  dal([[0, 0.06, -0.42, 0.002], [0, 0.06, -0.4, 0.05], [0, 0.035, 0, 0.062], [0, -0.03, 0.34, 0.045], [0, -0.05, 0.36, 0.002]]);
  govde(mb, [[0, 0, 0.24, 0.002], [0, 0, 0.25, 0.06], [0, -0.06, 0.42, 0.055], [0, -0.12, 0.6, 0.004]], 6, DUZ, [0.16, 0.15, 0.145], 0.5);
  // tutamak: geriye yatık, ucunda el topuzu
  dal([[0, 0.03, -0.2, 0.045], [0, 0.4, -0.42, 0.034], [0, 0.78, -0.56, 0.028], [0, 0.96, -0.66, 0.026], [0, 0.97, -0.7, 0.002]]);
  dal([[-0.13, 0.95, -0.655, 0.002], [-0.125, 0.95, -0.655, 0.024], [0.125, 0.95, -0.655, 0.024], [0.13, 0.95, -0.655, 0.002]]);
  // ok: sabandan boyunduruğa uzanan eğri sırık
  dal([[0, 0.12, -0.12, 0.002], [0, 0.14, -0.1, 0.052], [0, 0.46, 0.34, 0.05], [0, 0.74, 1.0, 0.044], [0, 1.0, 2.0, 0.038], [0, 1.13, ON + 0.62, 0.034], [0, 1.135, ON + 0.66, 0.002]], 8);
  // okun ökçeye bağlandığı kılıç
  dal([[0, 0.02, 0.1, 0.022], [0, 0.55, 0.36, 0.02], [0, 0.6, 0.38, 0.002]], 5);
  // boyunduruk ve zelveler
  const by = 1.24;
  const bz = ON + 0.5;
  dal([[-1.02, by, bz, 0.002], [-1.0, by, bz, 0.035], [-ARA, by + 0.05, bz, 0.05], [0, by - 0.03, bz, 0.046], [ARA, by + 0.05, bz, 0.05], [1.0, by, bz, 0.035], [1.02, by, bz, 0.002]], 8);
  for (const s of [-1, 1])
    for (const k of [-0.2, 0.2]) dal([[s * ARA + k, by + 0.13, bz, 0.002], [s * ARA + k, by + 0.12, bz, 0.018], [s * ARA + k * 0.92, by - 0.42, bz + 0.02, 0.015], [s * ARA + k * 0.9, by - 0.44, bz + 0.02, 0.002]], 5);
  // boyunduruk kayışı
  const ip: RGB = [0.16, 0.1, 0.06];
  for (const k of [-0.035, 0.035]) govde(mb, [[k, by - 0.1, bz - 0.05, 0.002], [k, by - 0.09, bz - 0.06, 0.012], [k, by + 0.045, bz, 0.012], [k, by - 0.09, bz + 0.06, 0.012], [k, by - 0.1, bz + 0.05, 0.002]] as Durak[], 5, DUZ, ip);
}

/** Bu uzaklıktan sonra saban çizilmez (m) */
const FAR = 420;
interface Karga { b: Boid; c: number; ofs: number; side: number }

/** Sabanlar, izlerinde yem arayan kargalar ve kalkan toz. Öküzleri `Herds`, çiftçileri `Crowd` çizer. */
export class Ciftler {
  /** Gece ve fırtınada tarla boştur; değişim gözden uzakta ya da kesmede olur */
  acik = false;
  private saban: THREE.Object3D[] = [];
  private karga: Karga[] = [];
  private at = { x: 0, z: 0, yaw: 0, donus: 0 };
  private last = new THREE.Vector3(1e9, 0, 0);
  private toz = 0;
  private tmp = new THREE.Vector3();

  constructor(private g: Game, F: Flock) {
    const r = new Rng(1207);
    g.world.kirsal.ciftler.forEach((_, c) => {
      const mb = new MeshBuilder();
      saban(mb);
      const m = g.world.prop(mb);
      m.rotation.order = 'YXZ';
      m.visible = false;
      this.saban.push(m);
      g.scene.add(m);
      for (let i = 0; i < 8; i++) {
        const b = F.add(this.tmp.set(0, -200, 0), { mode: 'perch', fold: 1, group: -1, tone: TONE.siyah, scale: r.range(1.35, 1.6) });
        b.hidden = true;
        this.karga.push({ b, c, ofs: 3.4 + i * 1.5 + r.range(0, 1.4), side: r.range(-1.7, 1.7) });
      }
    });
  }

  update(dt: number, t: number, cam: THREE.Vector3) {
    const T = this.g.world.terrain;
    const C = this.g.world.kirsal.ciftler;
    const uzak = C.map((c) => Math.hypot(c.x - cam.x, c.z - cam.z));
    const kesme = this.last.distanceTo(cam) > 60;
    this.last.copy(cam);
    if (kesme || Math.min(...uzak) > 260) this.acik = U.uWind.value.w < 0.35 && U.uNight.value < 0.6;
    C.forEach((c, i) => {
      const m = this.saban[i];
      m.visible = this.acik && uzak[i] < FAR;
      if (!m.visible) return;
      const p = ciftYeri(c, t, 0, 0, this.at);
      m.position.set(p.x, T.height(p.x, p.z), p.z);
      // toprağın eğimi; dönüşte çiftçi demiri kaldırır
      const e = Math.atan2(T.height(p.x + Math.sin(p.yaw) * 2, p.z + Math.cos(p.yaw) * 2) - m.position.y, 2);
      m.rotation.set(-e + p.donus * 0.07 + Math.sin(t * 5.1 + i) * 0.007, p.yaw, Math.sin(t * 2.3 + i * 2) * 0.03);
      m.position.y += p.donus * 0.12;
    });
    for (const k of this.karga) {
      const b = k.b;
      const gor = this.acik && uzak[k.c] < 330;
      const p = ciftYeri(C[k.c], t, k.ofs, k.side, this.at);
      if (b.hidden === gor) {
        b.hidden = !gor;
        b.mode = 'perch';
        b.p.copy(b.home.set(p.x, T.height(p.x, p.z) + 0.13, p.z));
        b.fold = 1;
      }
      if (!gor) continue;
      const d = Math.hypot(b.home.x - p.x, b.home.z - p.z);
      if (d > 2.6 + b.seed * 3) {
        b.home.set(p.x, T.height(p.x, p.z) + 0.13, p.z);
        if (b.mode === 'perch') {
          // birkaç kanat çırpışla pulluğun ardına sıçrar
          b.mode = 'free';
          b.t = 0.01;
          b.v.set((p.x - b.p.x) * 0.4, 2.4 + b.seed, (p.z - b.p.z) * 0.4);
        }
      } else if (b.mode === 'perch') b.yaw = damp(b.yaw, b.yaw + Math.sin(t * 0.5 + b.seed * 50) * 0.8, 1, dt);
    }
    if ((this.toz -= dt) < 0) {
      this.toz = 0.22;
      C.forEach((c, i) => {
        if (!this.acik || uzak[i] > 90) return;
        const p = ciftYeri(c, t, -0.4, (Math.random() - 0.5) * 0.4, this.at);
        if (p.donus > 0.2) return;
        this.g.fx.emit({ kind: 'smoke', p: this.tmp.set(p.x, T.height(p.x, p.z) + 0.08, p.z), n: 1, spread: 0.15, vel: 0.25, life: 1.8, size: 0.24, drag: 1.6, color: [0.42, 0.33, 0.25] });
      });
    }
  }
}
