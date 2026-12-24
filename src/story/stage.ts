import * as THREE from 'three';
import { Bird } from '../bird/bird';
import { clamp, damp, lerp, smooth } from '../core/math';
import { Lamps } from '../fx/fire';
import type { Game } from '../game/game';
import { TONE, type Boid } from '../life/flock';
import { LAYER, U } from '../render/shared';
import { Person, clothMesh, type Act, type PersonId } from '../people/people';
import { sayfa, tomar } from '../people/kagit';
import { equip, hoe, saz, stool } from '../people/props';
import { MeshBuilder } from '../world/builder';
import { TAKOZ, cingirak, devKarpuz, islenenTas, kabaTas, tasGuvercin } from '../world/esya';
import { FENER, GUVERTE, ISKARMOZ, KUREK, fenerCami, kaya, kelek, kurek } from '../world/kelek';
import { PLACES, RIVER_F, WATER_Y } from '../world/layout';
import { MEKTUPLAR, type Kagit } from './mektup';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
void hoe;

/** Boran'ın evdeki yeri: Zelal'in damında, doğu korkuluğunun üstü. */
export const tunek = (g: Game) => {
  const R = g.world.marks.roof;
  return V(R.x + 8.055, R.y + 0.75, R.z - 1.2);
};

/** Kelek kılavuzluğunun geçitleri: [z, geçilecek yan]; kayalar öbür yandadır. */
export const BOGAZ = [[-196, 12], [-140, -13], [-84, 12], [-30, -12], [26, 14], [82, -12], [138, 10]] as const;

/** Nehir boyunca konum: u örnek dizisi üstünde (m cinsinden z tekdüze) */
export function riverPoint(z: number, lat = 0, out = V()): { p: THREE.Vector3; yaw: number; w: number } {
  let i = 0;
  while (i < RIVER_F.length - 2 && RIVER_F[i + 1][1] < z) i++;
  const a = RIVER_F[i];
  const b = RIVER_F[i + 1];
  const t = clamp((z - a[1]) / (b[1] - a[1]), 0, 1);
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz);
  out.set(lerp(a[0], b[0], t) - (dz / l) * lat, WATER_Y, lerp(a[1], b[1], t) + (dx / l) * lat);
  return { p: out, yaw: Math.atan2(dx, -dz), w: lerp(a[2], b[2], t) };
}

/** Kelek, üstünde Haydar, küreği ve feneri. */
export class Raft {
  readonly root = new THREE.Group();
  z = -250;
  lat = 0;
  latWant = 0;
  speed = 0;
  lit = 1;
  yaw = 0;
  private oar: THREE.Mesh;
  private glass: THREE.Mesh[];
  private halo: Lamps;
  private uE = { value: 0 };
  /** Kürek çevrimi: 0..π pala suda, π..2π geri dönüş */
  private stroke = 0;
  private flame = 0;
  /** Sahneye bağlıdır ve hep açıktır: ışık sayısı değişirse bütün malzemeler yeniden derlenir */
  private light = new THREE.PointLight(0xffa040, 0, 30, 1.25);
  constructor(private g: Game, readonly haydar: Person) {
    const prop = (f: (mb: MeshBuilder) => void) => {
      const mb = new MeshBuilder();
      f(mb);
      return g.world.prop(mb);
    };
    this.root.add(prop(kelek));
    this.oar = prop(kurek);
    this.oar.position.set(...ISKARMOZ);
    this.oar.rotation.order = 'YZX';
    this.root.add(this.oar);
    this.glass = [true, false].map((y) => prop((mb) => fenerCami(mb, y)));
    for (const m of this.glass) {
      m.position.set(...FENER);
      m.layers.disable(LAYER.SHADOW_NEAR);
      m.layers.disable(LAYER.SHADOW_MID);
      this.root.add(m);
    }
    this.binsin();
    haydar.grip = { R: V(), L: V(), lean: 0, twist: 0 };
    this.halo = new Lamps([V()], this.uE);
    this.light.layers.enableAll();
    g.scene.add(this.light, this.halo.mesh);
    this.root.visible = this.halo.mesh.visible = false;
  }
  get pos() {
    return this.root.position;
  }
  /** Haydar küreğinin başına geçer. */
  binsin() {
    const H = this.haydar;
    this.root.add(H.root);
    H.root.position.set(0.22, GUVERTE + 0.015, 0.9);
    H.root.rotation.y = Math.PI;
    H.act = 'pole';
    H.look = null;
  }
  /** Kürek: pala suya girer, geriye çekilir, sudan çıkıp öne döner; kabza ellerin yerini belirler. */
  private row(dt: number, storm: number) {
    const was = this.stroke;
    // Haydar küreği bıraktıysa pala suyun üstünde yatar
    const birak = this.haydar.act !== 'pole' && Math.abs(this.stroke - Math.PI * 1.12) < 0.12;
    if (!birak) this.stroke = (this.stroke + dt * (0.85 + Math.min(this.speed, 9) * 0.24)) % (Math.PI * 2);
    const s = Math.sin(this.stroke);
    const swing = Math.cos(this.stroke);
    const up = Math.max(0, -s);
    this.oar.rotation.set(up * 1.15, swing * 0.17, -(0.385 + 0.035 * Math.max(0, s) - 0.17 * smooth(0, 0.5, up)));
    this.oar.updateMatrix();
    const H = this.haydar;
    for (const o of [H.root, H.hips, H.spine]) o.updateMatrix();
    const inv = this.im.multiplyMatrices(H.root.matrix, H.hips.matrix).multiply(H.spine.matrix).invert();
    const grip = H.grip!;
    grip.R.set(KUREK.kabza + 0.5, 0.02, 0).applyMatrix4(this.oar.matrix).applyMatrix4(inv);
    grip.L.set(KUREK.kabza + 0.12, 0.02, 0).applyMatrix4(this.oar.matrix).applyMatrix4(inv);
    grip.lean = 0.1 - swing * 0.13;
    grip.twist = -0.12 + swing * 0.1;
    // pala suya girerken ve çıkarken
    if ((was < 0.35 && this.stroke >= 0.35) || (was < Math.PI && this.stroke >= Math.PI)) {
      const p = this.tmp.set(KUREK.uc - 0.3, 0, 0).applyMatrix4(this.oar.matrix).applyMatrix4(this.root.matrix).setY(WATER_Y + 0.04);
      this.g.world.water.ripple(p.x, p.z, 0.6);
      this.g.fx.emit({ kind: 'drop', p, v: V(0, 1.7 + storm * 0.6, 0), n: 9, spread: 0.22, vel: 0.8, life: 0.6, size: 0.026, gravity: 9, drag: 0.6, color: [0.8, 0.88, 1] });
    }
  }
  private im = new THREE.Matrix4();
  private tmp = new THREE.Vector3();
  update(dt: number, t: number) {
    const W = this.g.world.water;
    if (this.halo.mesh.visible !== this.root.visible) this.halo.mesh.visible = this.root.visible;
    if (!this.root.visible) {
      this.light.intensity = 0;
      W.raft(1e6, 0, 0, 0);
      W.lamp(null);
      return;
    }
    this.z += this.speed * dt;
    this.lat = damp(this.lat, this.latWant, 0.9, dt);
    const r = riverPoint(this.z, this.lat);
    const storm = this.g.sky.mood.storm;
    // tulumlar yarı batık: salınım sudan ayrılmayacak kadar küçük
    const amp = 0.022 + storm * 0.05;
    this.root.position.copy(r.p);
    this.root.position.y = WATER_Y - 0.015 + Math.sin(t * 1.3) * amp + Math.sin(t * 2.1 + 1) * amp * 0.45;
    this.yaw = r.yaw + (this.latWant - this.lat) * 0.03;
    this.root.rotation.set(Math.sin(t * 1.7) * amp * 0.5, -this.yaw, Math.sin(t * 1.1 + 2) * amp * 0.6, 'YXZ');
    this.root.updateMatrix();
    this.row(dt, storm);
    if (this.haydar.root.parent === this.root) this.haydar.update(dt, t);
    W.raft(this.root.position.x, this.root.position.z, -this.yaw, this.speed);

    this.flame = damp(this.flame, this.lit, this.lit > this.flame ? 3 : 14, dt);
    const fl = this.flame * (0.88 + 0.12 * Math.sin(t * 13) * Math.sin(t * 7.1));
    const p = this.tmp.set(...FENER).applyMatrix4(this.root.matrix);
    this.halo.move(p);
    this.uE.value = fl * 2.2;
    W.lamp(p, fl * 14);
    // yakındaki direk ve kol yanmasın diye ışık camdan biraz yukarıda ve önde durur
    this.light.position.set(FENER[0] - 0.3, FENER[1] + 0.3, FENER[2] - 0.85).applyMatrix4(this.root.matrix);
    this.light.intensity = fl * 7;
    this.glass[0].visible = this.flame > 0.05;
    this.glass[1].visible = !this.glass[0].visible;
    if (this.speed > 3) {
      // burunda kabaran su
      this.spray -= dt * this.speed;
      if (this.spray < 0) {
        this.spray = 2.4;
        const q = V(Math.sin(t * 37) * 1.3, 0.05, -2.05).applyMatrix4(this.root.matrix);
        this.g.fx.emit({ kind: 'drop', p: q, v: V(Math.sin(this.yaw) * this.speed * 0.6, 1.4 + this.speed * 0.12, -Math.cos(this.yaw) * this.speed * 0.6), n: 6, spread: 0.25, vel: 0.9, life: 0.6, size: 0.026, gravity: 9, drag: 0.6, color: [0.8, 0.88, 1] });
      }
    }
  }
  private spray = 0;
}

/** Kişiler, eşyalar ve bölümlere özgü canlılar. */
export class Stage {
  readonly cast = {} as Record<PersonId, Person>;
  readonly raft: Raft;
  readonly saz: THREE.Group;
  readonly magpie: Boid;
  /** Yakındaki saksağan ve şahin bu ayrıntılı modellerle çizilir */
  readonly thief = new Bird('saksagan');
  readonly raptor = new Bird('sahin');
  /** Şahin pençelerini uzatmış: 0..1 */
  strike = 0;
  readonly hawk: Boid;
  readonly bell: THREE.Group;
  /** null: havada sallanır; sayı: yerde durur, bu kadar yatıktır */
  bellTilt: number | null = null;
  readonly melon: THREE.Mesh;
  private tas: THREE.Mesh[];
  /** Hanna Usta'nın önündeki taş ve takozu: akşam sofraya gelirken geride kalır */
  tezgah = true;
  /** Hanna Usta'nın Boran'a yonttuğu taş güvercin */
  readonly tasKus: THREE.Mesh;
  private tomarlar = {} as Record<Kagit, THREE.Mesh>;
  private sayfalar = {} as Record<Kagit, THREE.Mesh>;
  private stoolG = stool(0.5);
  private rocks!: THREE.Mesh;

  static async create(g: Game, tick: (f: number) => Promise<void>) {
    const ids: PersonId[] = ['zelal', 'mirza', 'hanna', 'gulistan', 'havva', 'bekir', 'haydar'];
    const cast = {} as Record<PersonId, Person>;
    for (let i = 0; i < ids.length; i++) {
      const p = new Person(ids[i]);
      equip(p);
      p.root.visible = false;
      cast[ids[i]] = p;
      await tick((i + 1) / ids.length);
    }
    return new Stage(g, cast);
  }
  private constructor(private g: Game, cast: Record<PersonId, Person>) {
    this.cast = cast;
    const casters = g.world.casters;
    const own = (o: THREE.Object3D) => o.traverse((m) => m.userData.depth && casters.push(m as THREE.Mesh));
    for (const p of Object.values(cast)) {
      if (p.id !== 'haydar') g.scene.add(p.root);
      casters.push(...(p.casters as THREE.Mesh[]));
    }
    this.raft = new Raft(g, cast.haydar);
    cast.haydar.root.traverse((m) => (m as THREE.Mesh).isMesh && m.layers.enable(LAYER.REFLECT));
    g.scene.add(this.raft.root);
    this.rocks = this.buildRocks();
    this.showRocks(false);
    g.scene.add(this.rocks);
    this.saz = saz();
    own(this.saz);
    this.saz.position.set(-0.09, 0.1, 0.205);
    this.saz.rotation.set(-0.12, 0.12, 0.42);
    cast.mirza.spine.add(this.saz);
    const prop = (f: (mb: MeshBuilder) => void) => {
      const mb = new MeshBuilder();
      f(mb);
      return g.world.prop(mb);
    };
    this.melon = prop(devKarpuz);
    this.tasKus = prop(tasGuvercin);
    own(this.stoolG);
    // mektuplar: ayakta sarılı, elde açık
    for (const k of new Set(MEKTUPLAR.map((m) => m.kagit))) {
      this.tomarlar[k] = tomar(k);
      this.sayfalar[k] = sayfa(k);
      casters.push(this.tomarlar[k], this.sayfalar[k]);
    }
    cast.mirza.tools.push(this.saz);
    for (const m of [this.melon, this.tasKus, this.stoolG, ...Object.values(this.tomarlar), ...Object.values(this.sayfalar)]) {
      m.visible = false;
      g.scene.add(m);
    }
    // işlenen taş: yakında kabartmalı, uzakta düz
    this.tas = [prop(islenenTas), prop(kabaTas)];
    for (const m of this.tas) {
      m.position.set(0, 0.02 + TAKOZ, 0.62);
      cast.hanna.root.add(m);
    }
    this.bell = new THREE.Group();
    this.bell.add(prop(cingirak));
    this.bell.visible = false;
    g.scene.add(this.bell);

    const F = g.life.flock;
    for (const b of [this.thief, this.raptor]) {
      b.root.visible = false;
      g.scene.add(b.root);
      casters.push(...(b.casters as THREE.Mesh[]));
    }
    this.magpie = F.add(V(0, -300, 0), { mode: 'solo', tone: TONE.saksagan, scale: 1.75, hidden: true });
    this.hawk = F.add(V(0, -300, 0), { mode: 'solo', tone: TONE.sahin, scale: 2.7, hidden: true });

    const bas = V();
    const ayak = V();
    g.life.ek.push((koy) => {
      for (const p of Object.values(cast)) {
        if (!p.root.visible || (p.id === 'haydar' && !this.raft.root.visible)) continue;
        p.root.getWorldPosition(ayak);
        if (ayak.distanceToSquared(g.player.pos) < 100) koy(ayak.x, ayak.y, ayak.z, 0.27, p.headPos(bas).y + 0.12 - ayak.y);
      }
      const q = this.raft.root;
      if (q.visible) koy(q.position.x, q.position.y - 0.4, q.position.z, 1.5, 0.4 + GUVERTE);
    });
    this.home();
    for (const p of Object.values(cast)) p.root.updateMatrixWorld(true);
  }

  put(id: PersonId, p: THREE.Vector3, yaw: number, act: Act = 'idle') {
    const c = this.cast[id];
    // Haydar karaya çıkıyorsa keleğinden iner
    if (c.root.parent === this.raft.root) this.g.scene.add(c.root);
    c.root.position.copy(p);
    c.root.rotation.y = yaw;
    c.root.visible = true;
    c.act = act;
    c.look = null;
    c.talking = 0;
    c.elibos = false;
    c.root.updateMatrixWorld(true);
    return c;
  }
  ground(x: number, z: number, from = 60) {
    return this.g.world.col.floorAt(x, from, z);
  }

  /** Mektup tomarı: 'ayak' Boran'ın ayağında, konum verilirse orada; null ortada tomar yok. */
  tomar(i: number | null, yer: 'ayak' | THREE.Vector3 = 'ayak') {
    for (const m of Object.values(this.tomarlar)) m.visible = false;
    if (i === null) return null;
    const m = this.tomarlar[MEKTUPLAR[i].kagit];
    m.visible = true;
    if (yer === 'ayak') {
      this.g.player.bird.ayak.add(m);
      m.position.set(-0.0135, -0.011, 0.002);
      m.rotation.set(0.12, -1.2, 0.1);
      m.scale.setScalar(1);
    } else {
      this.g.scene.add(m);
      m.position.copy(yer);
      m.rotation.set(0, 0, 0);
    }
    return m;
  }
  /** Mektubu kişinin eline verir (okuma duruşuyla birlikte); null kâğıdı kaldırır. */
  oku(id: PersonId | null, i = 0) {
    for (const p of Object.values(this.cast)) {
      if (!p.kagit) continue;
      p.kagit.visible = false;
      p.kagit = null;
    }
    if (!id) return;
    const p = this.cast[id];
    const m = this.sayfalar[MEKTUPLAR[i].kagit];
    p.spine.add(m);
    m.position.set(0, 0.352, 0.312);
    m.rotation.set(0.6 - (p.L.stoop ?? 0), Math.PI, 0);
    m.scale.setScalar(1.14);
    p.kagit = m;
    p.act = 'read';
  }
  /** Havada savrulan açık kâğıt */
  ucan(i: number | null) {
    const m = this.sayfalar[MEKTUPLAR[i ?? 0].kagit];
    m.visible = i !== null;
    if (i !== null) this.g.scene.add(m);
    return m;
  }

  /** Herkes gündelik yerinde. */
  home() {
    this.tezgah = true;
    this.burcta = false;
    this.g.fires.golge = 0;
    this.tomar(null);
    this.oku(null);
    for (const m of Object.values(this.sayfalar)) m.visible = false;
    if (this.cast.zelal.fiyonk) this.cast.zelal.fiyonk.visible = true;
    this.g.player.bird.cift = false;
    this.tasKus.visible = false;
    const R = this.g.world.marks.roof;
    this.put('zelal', V(R.x + 1.5, R.y, R.z + 1.3), Math.PI * 0.62, 'idle');
    this.put('mirza', V(R.x - 2.9, R.y + 0.18, R.z + 2.8), Math.PI / 2, 'sad');
    const m = PLACES.minare;
    this.put('hanna', V(m.x - 9, this.ground(m.x - 9, m.z + 8, 3), m.z + 8), 2.2, 'hammer');
    const h = PLACES.han;
    this.put('gulistan', V(h.x - 4.6, this.ground(h.x - 4.6, h.z + 5.2, 2), h.z + 5.2), 2.5, 'tray');
    this.stoolG.position.set(h.x - 3.85, this.ground(h.x - 3.85, h.z + 4.2, 2), h.z + 4.2);
    this.stoolG.rotation.y = 0;
    this.stoolG.visible = true;
    const b = PLACES.boranhane;
    this.put('havva', V(b.x + 11, this.ground(b.x + 11, b.z - 2, 0), b.z - 2), 1.9, 'hoe');
    this.melon.position.set(b.x + 12.6, this.ground(b.x + 12.6, b.z - 2.6, 0) - 0.03, b.z - 2.6);
    this.melon.rotation.y = 0.5;
    this.melon.visible = true;
    const y = this.g.world.kirsal.kiyi;
    this.put('bekir', y.yer.clone().add(V(0, 0.13, 0)), y.yaw, 'mey');
    this.cast.haydar.root.visible = true;
    this.raft.binsin();
    this.raft.root.visible = false;
    this.bell.visible = false;
    this.thief.root.visible = this.raptor.root.visible = false;
    this.strike = 0;
    this.bellTilt = null;
    this.magpie.hidden = this.hawk.hidden = true;
    this.saz.visible = true;
  }

  /** Akşam sofrası: herkes Mirza'nın damında, kilimin çevresinde. */
  sofra() {
    const R = this.g.world.marks.roof;
    const at = (x: number, y: number, z: number) => V(R.x + x, R.y + y, R.z + z);
    const bak = (id: PersonId, a: THREE.Vector3, b: THREE.Vector3, act: Act) => this.put(id, a, Math.atan2(b.x - a.x, b.z - a.z), act);
    const orta = at(-1.4, 0, 2.8);
    this.put('mirza', at(-2.9, 0.18, 2.8), Math.PI / 2, 'saz');
    bak('haydar', at(-2.35, 0, 1.5), orta, 'idle');
    bak('bekir', at(-2.5, 0.13, 4.2), orta, 'mey');
    bak('hanna', at(-1.15, 0, 4.8), orta, 'idle').elibos = true;
    bak('gulistan', at(0.2, 0, 4.35), orta, 'tray');
    bak('zelal', at(0.75, 0, 2.9), orta, 'idle');
    bak('havva', at(-0.9, 0, 0.45), orta, 'idle').elibos = true;
    this.tezgah = false;
    this.melon.position.copy(at(-1.62, -0.02, 0.2));
    this.melon.visible = true;
    this.stoolG.visible = false;
  }

  /** Fırtına gecesi: Keçi Burcu'nda ateşin çevresi. */
  tower() {
    const k = this.g.world.walls.towers[37];
    const y = this.ground(k.x, k.z, 40);
    const at = (a: number, r: number) => V(k.x + Math.sin(a) * r, this.ground(k.x + Math.sin(a) * r, k.z + Math.cos(a) * r, 40), k.z + Math.cos(a) * r);
    // doğuya, nehre dönük
    this.put('mirza', at(1.45, 3.4).add(V(0, 0.11, 0)), 1.35, 'sad');
    this.put('zelal', at(1.95, 4.1), 1.5, 'idle');
    this.put('hanna', at(-0.9, 3.8), 2.2, 'hammer');
    this.put('gulistan', at(0.62, 3.9), 1.9, 'idle');
    this.put('havva', at(2.7, 4.2), 0.9, 'idle');
    this.put('bekir', at(0.05, 3.6).add(V(0, 0.12, 0)), 1.7, 'mey');
    this.stoolG.visible = false;
    this.burcta = true;
    return V(k.x, y, k.z);
  }

  /** Burçta ateşin çevresindeler */
  private burcta = false;
  private ga = new THREE.Vector3();
  private gb = new THREE.Vector3();
  /** Ateşin ışığını kesen gövdeler: ayaktaki tek kapsül, oturanın gövdesi ve dizleri ayrı. */
  private golgeler() {
    const G = U.uGolge.value;
    const { ga: a, gb: b } = this;
    let n = 0;
    const koy = (ra: number, rb: number) => {
      G[n * 2].set(a.x, a.y, a.z, ra);
      G[n * 2 + 1].set(b.x, b.y, b.z, rb);
      n++;
    };
    for (const id of ['mirza', 'zelal', 'hanna', 'gulistan', 'havva', 'bekir'] as const) {
      const p = this.cast[id];
      p.headPos(b);
      if (p.L.seat === 'stand') {
        p.root.localToWorld(a.set(0, 0.12, 0));
        koy((p.L.woman ? 0.2 : 0.13) * p.L.h, 0.1);
        continue;
      }
      p.hips.localToWorld(a.set(0, 0.06, 0));
      koy(0.17, 0.1);
      const alcak = p.L.seat !== 'stool';
      p.root.localToWorld(alcak ? a.set(-0.26, 0.08, 0.14) : a.set(0, 0.46, 0.05));
      p.root.localToWorld(alcak ? b.set(0.26, 0.08, 0.14) : b.set(0, 0.26, 0.42));
      koy(0.15, 0.13);
      if (id !== 'hanna' || !this.tezgah) continue;
      p.root.localToWorld(a.set(-0.16, 0.24, 0.68));
      p.root.localToWorld(b.set(0.16, 0.24, 0.68));
      koy(0.23, 0.23);
    }
    const f = this.g.player.flight;
    if (f.pos.distanceTo(this.cast.mirza.root.position) < 9) {
      const dx = Math.sin(f.yaw) * 0.13;
      const dz = -Math.cos(f.yaw) * 0.13;
      a.set(f.pos.x - dx, f.pos.y + 0.08, f.pos.z - dz);
      b.set(f.pos.x + dx, f.pos.y + 0.17, f.pos.z + dz);
      koy(0.05, 0.045);
    }
    this.g.fires.golge = n;
  }

  private closeUp(b: Boid, h: Bird, dt: number, strike = 0) {
    const on = !b.hidden && b.p.distanceToSquared(this.g.cam.position) < 5600;
    if (on !== !!b.own) h.root.visible = b.own = on;
    if (!on) return;
    h.set(b.p, b.yaw, b.pitch, b.roll);
    h.update({ phase: b.phase, flap: b.flap, tuck: clamp(b.fold / 0.55, 0, 1), fold: 0, bank: clamp(b.roll * 0.8, -1, 1), brake: strike, legs: 0.5 * strike, headYaw: 0, headPitch: -b.pitch * 0.35, tail: 0, speed: b.v.length() }, dt);
  }

  private wp = new THREE.Vector3();
  update(dt: number, t: number) {
    const cam = this.g.cam.position;
    for (const p of Object.values(this.cast)) {
      const salda = p.root.parent === this.raft.root;
      if (!p.root.visible || (salda && !this.raft.root.visible)) continue;
      const d = p.root.getWorldPosition(this.wp).distanceTo(cam);
      p.lod(d);
      if (p.id === 'hanna') {
        this.tas[0].visible = this.tezgah && d < 45;
        this.tas[1].visible = this.tezgah && d >= 45;
      }
      if (salda) continue; // salla birlikte güncellenir
      if (d < 90) p.update(dt, t);
    }
    if (this.burcta) this.golgeler();
    this.raft.update(dt, t);
    this.closeUp(this.magpie, this.thief, dt);
    this.closeUp(this.hawk, this.raptor, dt, this.strike);
    if (this.bellTilt !== null) this.bell.rotation.set(this.bellTilt, 0.6, this.bellTilt * 0.4);
    else if (this.bell.visible) this.bell.rotation.set(Math.sin(t * 5) * 0.5, t * 2.2, Math.cos(t * 4.3) * 0.5);
  }

  /** Tek kuşu (saksağan, şahin) verilen noktaya uçur; yönü ve yatışı hareketten çıkar. */
  steer(b: Boid, to: THREE.Vector3, dt: number, flap = 0.7) {
    const v = to.clone().sub(b.p).divideScalar(Math.max(dt, 1e-3));
    b.p.copy(to);
    const h = Math.hypot(v.x, v.z);
    if (h > 0.5) {
      const yaw = Math.atan2(v.x, -v.z);
      const dy = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw));
      b.yaw += dy * (1 - Math.exp(-12 * dt));
      b.roll = damp(b.roll, clamp((dy / Math.max(dt, 0.004)) * 0.12, -1.2, 1.2), 6, dt);
      b.pitch = damp(b.pitch, Math.atan2(v.y, h), 8, dt);
    }
    b.v.copy(v);
    b.fold = 0;
    b.flap = damp(b.flap, flap, 5, dt);
    b.phase += dt * 5 * (b.flap > 0.08 ? 1 : 0);
  }

  /** Fırtınada geçilecek boğazın kayaları: suda köpük ve iz bırakır. */
  showRocks(on: boolean) {
    this.rocks.visible = on;
    for (const e of this.foam) e.on = on;
  }
  private buildRocks() {
    const mb = new MeshBuilder();
    BOGAZ.flatMap(([z, l]) => [[z, -l * 0.9], [z + 7, -l * 1.9], [z - 5, -l * 0.15]]).forEach(([z, lat], i) => {
      const { p } = riverPoint(z, lat);
      const r = 1.9 + ((i * 0.37) % 1) * 1.7;
      kaya(mb, i + 1, p.x, p.z, r, WATER_Y);
      // büyük kayanın dibinde kopmuş küçüğü
      const a = i * 2.4;
      const q = r * 0.42;
      kaya(mb, i + 60, p.x + Math.cos(a) * r * 1.45, p.z + Math.sin(a) * r * 1.35, q, WATER_Y, 7);
      this.foam.push({ x: p.x, z: p.z, r: r * 1.12, on: false, kaya: true });
    });
    this.g.world.water.engel.push(...this.foam);
    return this.g.world.prop(mb);
  }
  private foam: { x: number; z: number; r: number; on: boolean; kaya: boolean }[] = [];
}
export { clothMesh, smooth };
