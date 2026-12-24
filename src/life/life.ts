import * as THREE from 'three';
import { Rng, polyDist, type P2 } from '../core/math';
import type { Game, System } from '../game/game';
import { Crowd } from '../people/crowd';
import { PLACES } from '../world/layout';
import { Ciftler } from './cift';
import type { SuruTur } from '../world/kirsal';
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
  /** İçkale'deki kazıda kazma vuruşu */
  onKazma: (at: THREE.Vector3) => void = () => {};
  private kazma = 1;
  private kazan = 0;
  constructor(private g: Game) {
    const w = g.world;
    const q = g.q;
    this.flock = new Flock(Math.max(1100, q.flock), w.col);
    this.ucurtmalar = new Ucurtmalar(g, ucurtmaYerleri(w));
    this.crowd = new Crowd(w, { low: 90, medium: 160, high: 240, ultra: 320 }[q.tier], this.ucurtmalar.list);
    this.herds = new Herds(w, { low: 16, medium: 24, high: 34, ultra: 48 }[q.tier]);
    g.scene.add(this.flock.mesh, this.flock.far, ...this.crowd.meshes, ...this.herds.meshes);
    w.casters.push(this.flock.mesh, ...this.crowd.meshes, ...this.herds.meshes);
    const r = new Rng(616);
    const F = this.flock;
    // damlarda, sur üstünde ve avlularda tünekler
    const sit = (x: number, y: number, z: number, tone?: number) => F.add(V(x, y + 0.13, z), { mode: 'perch', fold: 1, group: -1, ...(tone === undefined ? {} : { tone }) });
    const bunch = (x: number, z: number, yTop: number, n: number, rad: number, dam?: P2[]) => {
      for (let i = 0; i < n; i++) {
        const px = x + r.gauss() * rad;
        const pz = z + r.gauss() * rad;
        const y = w.col.floorAt(px, yTop, pz);
        if (dam && Math.abs(polyDist(px, pz, dam)) < 0.55) continue; // korkuluğun içine oturmasın
        if (Math.abs(y - w.col.floorAt(px + 0.2, yTop, pz + 0.2)) < 0.2 && y > yTop - 9) sit(px, y, pz);
      }
    };
    const roofs = w.city.roofs;
    for (let i = 0; i < 46; i++) {
      const k = r.int(0, roofs.length - 1);
      const o = roofs[k];
      if (Math.hypot(o.x - PLACES.dam.x, o.z - PLACES.dam.z) < 26) continue;
      bunch(o.x, o.z, o.y + 1.5, r.int(3, 8), 1.6, w.city.damlar[k]);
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
    this.ekinKuslari();
  }
  /** Biçilmiş mısıra inen kargalar, püsküllere tünemiş serçeler; alçaktan geçince topluca kalkarlar. Biri de korkuluğun tepesinde. */
  private ekinKuslari() {
    const w = this.g.world;
    const r = new Rng(4409);
    const kon = (x: number, y: number, z: number, tone: number, scale: number) => this.flock.add(V(x, y, z), { mode: 'perch', fold: 1, group: -1, tone, scale }, r);
    for (const [x, y, z] of w.kirsal.korkuluklar) kon(x, y + 0.12, z, TONE.siyah, 1.4);
    for (const [cx, cz] of w.misir.bicik)
      for (let i = 0, n = r.int(4, 7); i < n; i++) {
        const x = cx + r.gauss() * 3.4;
        const z = cz + r.gauss() * 3.4;
        kon(x, w.terrain.height(x, z) + 0.12, z, TONE.siyah, r.range(1.3, 1.5));
      }
    const M = w.misir.dikili;
    for (let k = 0; k < 14 && M.length; k++) {
      const a = r.pick(M);
      const yakin = M.filter((m) => Math.hypot(m.x - a.x, m.z - a.z) < 6);
      for (let i = 0, n = r.int(5, 8); i < n; i++) {
        const m = r.pick(yakin);
        kon(m.x + r.range(-0.6, 0.6), m.y + 2.25 * m.s, m.z + r.range(-0.6, 0.6), TONE.kahve, r.range(0.55, 0.66));
      }
    }
  }
  /** Gündüz ve açık havada iki kazıcı sırayla vurur: birkaç vuruş, bir soluk */
  private kaz(dt: number) {
    const { night, storm } = this.g.sky.mood;
    const K = this.g.world.marks.kazma;
    if ((this.kazma -= dt) > 0 || this.g.rig.cinematic) return;
    this.kazma = this.kazan % 7 === 6 ? 2.6 + Math.random() * 2.4 : 0.85 + Math.random() * 0.5;
    const at = K[(this.kazan++ / 7 | 0) % K.length];
    if (night < 0.3 && storm < 0.4 && at.distanceTo(this.g.cam.position) < 90) this.onKazma(at);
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
    this.kaz(dt);
    this.govdeler();
  }
  /** Kuşun yakınındaki insan, hayvan ve kelek bu karede katıdır */
  private govdeler() {
    const f = this.g.player.flight.pos;
    const C = this.g.world.col.canli;
    C.length = 0;
    const koy = (x: number, y: number, z: number, r: number, h: number) => {
      if (Math.hypot(x - f.x, z - f.z) < 6 && Math.abs(y - f.y) < 8) C.push({ t: 1, x, z, r, r1: r * 0.7, y0: y, y1: y + h });
    };
    for (const w of this.crowd.walkers) if (!w.in) koy(w.x, w.y, w.z, 0.27 * w.s, 1.74 * w.s);
    for (const s of this.herds.herds) if (!s.in) for (const a of s.a) koy(a.x, a.y, a.z, GOVDE[s.tur][0] * a.s, GOVDE[s.tur][1] * a.s);
    for (const h of this.ek) h(koy);
  }
  /** Hikâyenin kendi kişileri ve keleği (Stage ekler) */
  readonly ek: ((koy: (x: number, y: number, z: number, r: number, h: number) => void) => void)[] = [];
}
/** Hayvanın yarıçapı ve sırt yüksekliği, bir boy ölçeğinde (m) */
const GOVDE: Record<SuruTur, [number, number]> = { koyun: [0.4, 0.82], keci: [0.36, 0.85], kopek: [0.34, 0.72], esek: [0.45, 1.15], manda: [0.75, 1.4], okuz: [0.7, 1.4] };
