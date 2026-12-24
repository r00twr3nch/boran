import * as THREE from 'three';
import { Rng } from '../core/math';
import type { Game, System } from '../game/game';
import { Crowd } from '../people/crowd';
import { PLACES } from '../world/layout';
import { Ciftler } from './cift';
import { Flock, TONE, type Boid } from './flock';
import { Herds } from './herd';
import { Ucurtmalar, ucurtmaYerleri } from './ucurtma';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Şehrin kuşları ve insanları, sur dışının sürüleri. */
export class Life implements System {
  readonly flock: Flock;
  readonly crowd: Crowd;
  readonly herds: Herds;
  readonly ciftler: Ciftler;
  readonly ucurtmalar: Ucurtmalar;
  /** Hevsel'deki yabani sürüler (3. bölümde toplanır) */
  readonly wild: number[] = [];
  /** Öbeklerin asıl üyeleri; bölüm yeniden başlayınca geri dönebilsinler */
  wildBirds: Boid[][] | null = null;
  constructor(private g: Game) {
    const w = g.world;
    const q = g.q;
    this.flock = new Flock(Math.max(700, q.flock), w.col);
    this.ucurtmalar = new Ucurtmalar(g, ucurtmaYerleri(w));
    this.crowd = new Crowd(w, { low: 90, medium: 160, high: 240, ultra: 320 }[q.tier], this.ucurtmalar.list);
    this.herds = new Herds(w, { low: 16, medium: 24, high: 34, ultra: 48 }[q.tier]);
    g.scene.add(this.flock.mesh, this.flock.far, ...this.crowd.meshes, ...this.herds.meshes);
    w.casters.push(this.flock.mesh, ...this.crowd.meshes, ...this.herds.meshes);
    const r = new Rng(616);
    const F = this.flock;
    // damlarda, sur üstünde ve avlularda tünekler
    const sit = (x: number, y: number, z: number, tone?: number) => F.add(V(x, y + 0.13, z), { mode: 'perch', fold: 1, group: -1, ...(tone === undefined ? {} : { tone }) });
    const bunch = (x: number, z: number, yTop: number, n: number, rad: number) => {
      for (let i = 0; i < n; i++) {
        const px = x + r.gauss() * rad;
        const pz = z + r.gauss() * rad;
        const y = w.col.floorAt(px, yTop, pz);
        if (Math.abs(y - w.col.floorAt(px + 0.2, yTop, pz + 0.2)) < 0.2 && y > yTop - 9) sit(px, y, pz);
      }
    };
    const roofs = w.city.roofs;
    for (let i = 0; i < 46; i++) {
      const o = roofs[r.int(0, roofs.length - 1)];
      if (Math.hypot(o.x - PLACES.dam.x, o.z - PLACES.dam.z) < 26) continue;
      bunch(o.x, o.z, o.y + 1.5, r.int(3, 8), 1.6);
    }
    bunch(PLACES.uluCami.x, PLACES.uluCami.z + 6, w.terrain.height(PLACES.uluCami.x, PLACES.uluCami.z) + 2, 26, 6);
    bunch(PLACES.keci.x, PLACES.keci.z, 40, 9, 4);
    for (const b of w.marks.boranhane) bunch(b.x, b.z, b.y + 3, 10, 1.6);
    // Zelal'in kümesindeki evcil güvercinler
    for (const p of w.marks.tunek) if (r.chance(0.72)) F.add(V(p.x, p.y + 0.125, p.z), { mode: 'perch', fold: 1, group: -1, tame: true, yaw: Math.PI + r.gauss() * 0.7, scale: r.range(1.3, 1.5), ...(r.chance(0.4) ? { tone: TONE.beyaz } : {}) });
    // şehir üstünde tur atan güvercinci sürüleri
    const fly = (c: THREE.Vector3, rad: THREE.Vector3, n: number, speed: number, spin: number, tone?: number, scale?: number) => {
      const id = F.group({ center: c, radius: rad, speed, spin });
      for (let i = 0; i < n; i++) F.add(c.clone().add(V(r.gauss() * rad.x, r.gauss() * rad.y, r.gauss() * rad.z)), { group: id, ...(tone === undefined ? {} : { tone }), ...(scale ? { scale: scale * r.range(0.9, 1.1) } : {}) });
      return id;
    };
    fly(V(150, 46, 150), V(46, 5, 40), 34, 14, 0.36);
    fly(V(-150, 52, 40), V(60, 6, 44), 40, 14, -0.3);
    fly(V(40, 60, -210), V(50, 7, 60), 34, 14, 0.27);
    // kırlangıçlar: surların ve minarelerin çevresinde
    fly(V(168, 38, 340), V(60, 10, 34), 26, 17, 0.55, TONE.siyah, 0.75);
    fly(V(-60, 50, -60), V(44, 12, 44), 22, 17, -0.6, TONE.siyah, 0.75);
    fly(V(335, -26, 985), V(70, 7, 40), 24, 17, 0.5, TONE.siyah, 0.75);
    // Hevsel'in yabanileri
    this.wild.push(fly(V(610, -18, 90), V(20, 3, 20), 14, 13, 0.6), fly(V(560, -16, -60), V(20, 3, 18), 14, 13, -0.6), fly(V(640, -14, 420), V(22, 3, 20), 14, 13, 0.55), fly(V(470, -12, 520), V(20, 3, 18), 14, 13, -0.5));
    this.ciftler = new Ciftler(g, F);
  }
  update(dt: number, t: number) {
    this.ciftler.update(dt, t, this.g.cam.position);
    this.ucurtmalar.update(dt, t, this.g.cam.position);
    this.crowd.cift = this.herds.cift = this.ciftler.acik;
    const f = this.g.player.flight;
    const L = this.flock.leader;
    L.pos.copy(f.pos);
    L.vel.copy(f.vel);
    L.yaw = f.yaw;
    L.active = !f.perched;
    this.flock.eye.copy(this.g.cam.position);
    this.flock.update(dt, t);
    this.g.cam.getWorldDirection(this.crowd.view);
    this.crowd.bird.p.copy(f.pos);
    this.crowd.bird.on = !f.perched;
    this.crowd.update(dt, t, this.g.cam.position, this.g.rig.cinematic);
    const H = this.herds;
    H.bird.p.copy(f.pos);
    H.bird.v.copy(f.vel);
    H.bird.low = !f.perched;
    H.view.copy(this.crowd.view);
    H.update(dt, t, this.g.cam.position, this.g.rig.cinematic);
  }
}
