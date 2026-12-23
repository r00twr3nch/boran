import * as THREE from 'three';
import { Bird } from '../bird/bird';
import { clamp, damp, lerp, noise2, smooth } from '../core/math';
import type { Game } from '../game/game';
import { TONE, type Boid } from '../life/flock';
import { LAYER } from '../render/shared';
import { Person, clothMesh, part, type Act, type PersonId } from '../people/people';
import { cushion, equip, hoe, kelek, lantern, saz, stool } from '../people/props';
import { ellipsoid, limb, type Sdf } from '../render/sdf';
import { PLACES, RIVER_F, WATER_Y, riverAt } from '../world/layout';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
void hoe;

/** Diyarbakır karpuzu: Havva Nine'nin gururu, Boran'ın tüneği. */
function melon() {
  const f: Sdf = (x, y, z) => ellipsoid(x, y, z, 0, 0.3, 0, 0.46, 0.31, 0.33) + Math.sin(x * 9) * 0.003;
  const g = new THREE.Group();
  g.add(part(f, [-0.5, -0.04, -0.37], [0.5, 0.64, 0.37], 0.024, (p) => {
    const a = Math.atan2(p.y - 0.3, p.z) * 5.5;
    const s = Math.sin(a + Math.sin(p.x * 22) * 0.55 + Math.sin(p.x * 51) * 0.25);
    return s > 0.35 ? [0.012, 0.045, 0.016, 9] : s > 0.1 ? [0.035, 0.1, 0.03, 9] : [0.13, 0.2, 0.075, 9];
  }));
  g.add(part((x, y, z) => limb(x, y, z, [0.44, 0.33, 0], [0.56, 0.42, 0.05], 0.014, 0.01), [0.4, 0.28, -0.04], [0.6, 0.46, 0.09], 0.012, [0.16, 0.17, 0.06], 6));
  return g;
}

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

/** Kelek, üstünde Haydar ve feneri. */
export class Raft {
  readonly root = new THREE.Group();
  readonly lamp = lantern();
  z = -250;
  lat = 0;
  latWant = 0;
  speed = 0;
  lit = 1;
  yaw = 0;
  /** Sahneye bağlıdır ve hep açıktır: ışık sayısı değişirse bütün malzemeler yeniden derlenir */
  private light = new THREE.PointLight(0xffa040, 0, 26, 1.6);
  constructor(private g: Game, readonly haydar: Person) {
    const k = kelek();
    this.root.add(k);
    haydar.root.position.set(0, 0.49, 0.9);
    haydar.root.rotation.y = Math.PI;
    this.root.add(haydar.root);
    const post: Sdf = (x, y, z) => Math.min(limb(x, y, z, [0, 0.4, 0], [0, 2.05, 0], 0.035, 0.028), limb(x, y, z, [0, 2.0, 0], [0, 2.0, 0.34], 0.022, 0.018));
    const pm = part(post, [-0.06, 0.36, -0.06], [0.06, 2.12, 0.4], 0.022, [0.2, 0.12, 0.06], 6);
    pm.position.set(0.9, 0, -1.2);
    this.root.add(pm);
    this.lamp.position.set(0.9, 1.7, -0.88);
    this.root.add(this.lamp);
    // yük: çuvallar
    const sack: Sdf = (x, y, z) => Math.min(ellipsoid(x, y, z, 0, 0.24, 0, 0.36, 0.26, 0.28), ellipsoid(x, y, z, 0.6, 0.22, 0.1, 0.32, 0.24, 0.3), ellipsoid(x, y, z, 0.28, 0.58, 0.04, 0.34, 0.2, 0.26)) + Math.sin(x * 30 + y * 24) * 0.004;
    const s = part(sack, [-0.42, -0.04, -0.34], [0.98, 0.82, 0.44], 0.032, [0.27, 0.2, 0.11], 0);
    s.position.set(-0.95, 0.46, -0.75);
    this.root.add(s);
    this.light.layers.enableAll();
    g.scene.add(this.light);
    this.root.visible = false;
  }
  get pos() {
    return this.root.position;
  }
  update(dt: number, t: number) {
    if (!this.root.visible) {
      this.light.intensity = 0;
      return;
    }
    this.z += this.speed * dt;
    this.lat = damp(this.lat, this.latWant, 0.9, dt);
    const r = riverPoint(this.z, this.lat);
    const storm = this.g.sky.mood.storm;
    const amp = 0.05 + storm * 0.2;
    this.root.position.copy(r.p);
    this.root.position.y = WATER_Y + 0.02 + Math.sin(t * 1.3) * amp + Math.sin(t * 2.1 + 1) * amp * 0.5;
    this.yaw = r.yaw + (this.latWant - this.lat) * 0.03;
    this.root.rotation.set(Math.sin(t * 1.7) * amp * 0.35, -this.yaw, Math.sin(t * 1.1 + 2) * amp * 0.45, 'YXZ');
    this.haydar.update(dt, t);
    const fl = this.lit * (0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.1));
    this.light.intensity = fl * 40;
    this.root.updateMatrix();
    this.light.position.set(0.9, 1.75, -0.7).applyMatrix4(this.root.matrix);
    this.lamp.children[1].visible = fl > 0.05;
    if (this.speed > 0.5 && Math.floor(t * 2) !== Math.floor((t - dt) * 2)) this.g.world.water.ripple(this.root.position.x, this.root.position.z, 1.3 + storm);
  }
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
  private melon = melon();
  private stoolG = stool(0.5);
  private cushionM = cushion([0.1, 0.16, 0.2]);
  rocks: THREE.Group = new THREE.Group();
  /** Bekir Emmi'nin oturduğu kıyı */
  readonly bank: THREE.Vector3;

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
    this.raft.root.traverse((m) => m.userData.depth && !casters.includes(m as THREE.Mesh) && casters.push(m as THREE.Mesh));
    this.raft.root.traverse((m) => {
      if (!(m as THREE.Mesh).isMesh) return;
      m.layers.enable(LAYER.REFLECT);
      m.layers.enable(LAYER.SHADOW_MID);
    });
    g.scene.add(this.raft.root);
    this.saz = saz();
    own(this.saz);
    this.saz.position.set(-0.09, 0.1, 0.205);
    this.saz.rotation.set(-0.12, 0.12, 0.42);
    cast.mirza.spine.add(this.saz);
    for (const m of [this.melon, this.stoolG]) {
      m.visible = false;
      own(m);
      g.scene.add(m);
    }
    void this.cushionM;
    // çıngırak
    this.bell = new THREE.Group();
    const bf: Sdf = (x, y, z) => {
      const r = Math.hypot(x, z);
      const R = 0.05 + Math.max(0, -y) * 0.55;
      return Math.max(Math.abs(r - R) - 0.007, Math.abs(y + 0.03) - 0.06);
    };
    this.bell.add(part((x, y, z) => Math.min(bf(x, y, z), Math.hypot(x, y - 0.045, z) - 0.03, Math.hypot(x, y + 0.085, z) - 0.02), [-0.13, -0.12, -0.13], [0.13, 0.09, 0.13], 0.011, [0.72, 0.72, 0.7], 7));
    this.bell.visible = false;
    g.scene.add(this.bell);
    own(this.bell);

    const F = g.life.flock;
    for (const b of [this.thief, this.raptor]) {
      b.root.visible = false;
      g.scene.add(b.root);
      casters.push(...(b.casters as THREE.Mesh[]));
    }
    this.magpie = F.add(V(0, -300, 0), { mode: 'solo', tone: TONE.saksagan, scale: 1.75, hidden: true });
    this.hawk = F.add(V(0, -300, 0), { mode: 'solo', tone: TONE.sahin, scale: 2.7, hidden: true });

    // köprünün kuzey ucunda, suya yakın kuru bir kıyı bul
    let best = V(262, -44, 940);
    let bd = 1e9;
    for (let x = 200; x < 330; x += 3)
      for (let z = 860; z < 960; z += 3) {
        const h = g.world.terrain.height(x, z);
        const r = riverAt(x, z);
        if (h < WATER_Y + 0.5 || h > WATER_Y + 2.6 || r.d < r.w) continue;
        const d = Math.hypot(x - 268, z - 912) + Math.abs(h - WATER_Y - 1) * 8;
        if (d < bd) {
          bd = d;
          best = V(x, h, z);
        }
      }
    this.bank = best;
    this.home();
    for (const p of Object.values(cast)) p.root.updateMatrixWorld(true);
  }

  put(id: PersonId, p: THREE.Vector3, yaw: number, act: Act = 'idle') {
    const c = this.cast[id];
    c.root.position.copy(p);
    c.root.rotation.y = yaw;
    c.root.visible = true;
    c.act = act;
    c.look = null;
    c.talking = 0;
    c.root.updateMatrixWorld(true);
    return c;
  }
  ground(x: number, z: number, from = 60) {
    return this.g.world.col.floorAt(x, from, z);
  }

  /** Herkes gündelik yerinde. */
  home() {
    const R = this.g.world.marks.roof;
    this.put('zelal', V(R.x + 1.5, R.y, R.z + 1.3), Math.PI * 0.62, 'idle');
    this.put('mirza', V(R.x - 2.9, R.y + 0.18, R.z + 2.8), Math.PI / 2, 'sad');
    const m = PLACES.minare;
    this.put('hanna', V(m.x - 9, this.ground(m.x - 9, m.z + 8, 3), m.z + 8), 2.2, 'hammer');
    const h = PLACES.han;
    this.put('gulistan', V(h.x - 4.6, this.ground(h.x - 4.6, h.z + 5.2, 2), h.z + 5.2), 2.5, 'tray');
    this.stoolG.position.set(h.x - 3.85, this.ground(h.x - 3.85, h.z + 4.2, 2), h.z + 4.2);
    this.stoolG.visible = true;
    const b = PLACES.boranhane;
    this.put('havva', V(b.x + 11, this.ground(b.x + 11, b.z - 2, 0), b.z - 2), 1.9, 'hoe');
    this.melon.position.set(b.x + 12.6, this.ground(b.x + 12.6, b.z - 2.6, 0) - 0.03, b.z - 2.6);
    this.melon.rotation.y = 0.5;
    this.melon.visible = true;
    this.put('bekir', this.bank.clone().add(V(0, 0.15, 0)), Math.atan2(PLACES.kopru.x - 30 - this.bank.x, PLACES.kopru.z - 10 - this.bank.z), 'mey');
    this.cast.haydar.root.visible = true;
    this.cast.haydar.act = 'pole';
    this.raft.root.visible = false;
    this.bell.visible = false;
    this.thief.root.visible = this.raptor.root.visible = false;
    this.strike = 0;
    this.bellTilt = null;
    this.magpie.hidden = this.hawk.hidden = true;
    this.saz.visible = true;
  }

  /** Fırtına gecesi: Keçi Burcu'nda ateşin çevresi. */
  tower() {
    const k = this.g.world.walls.towers[37];
    const y = this.ground(k.x, k.z, 40);
    const at = (a: number, r: number) => V(k.x + Math.sin(a) * r, this.ground(k.x + Math.sin(a) * r, k.z + Math.cos(a) * r, 40), k.z + Math.cos(a) * r);
    // doğuya, nehre dönük
    this.put('mirza', at(1.45, 3.4).add(V(0, 0.15, 0)), 1.35, 'sad');
    this.put('zelal', at(1.95, 4.1), 1.5, 'idle');
    this.put('hanna', at(-0.9, 3.8), 2.2, 'hammer');
    this.put('gulistan', at(0.62, 3.9), 1.9, 'idle');
    this.put('havva', at(2.7, 4.2), 0.9, 'idle');
    this.put('bekir', at(0.05, 3.6).add(V(0, 0.12, 0)), 1.7, 'mey');
    this.stoolG.visible = false;
    return V(k.x, y, k.z);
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
      if (!p.root.visible || (p.id === 'haydar' && !this.raft.root.visible)) continue;
      const d = p.root.getWorldPosition(this.wp).distanceTo(cam);
      p.lod(d);
      if (p.id === 'haydar') continue; // salla birlikte güncellenir
      if (d < 90) p.update(dt, t);
    }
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

  /** Nehirdeki kayalar: geçilecek yanın karşısına. */
  buildRocks(list: { z: number; lat: number }[]) {
    this.clearRocks();
    list.forEach((r, i) => {
      const p = riverPoint(r.z, r.lat).p.clone();
      const s = 1.6 + ((i * 0.37) % 1) * 1.2;
      const f: Sdf = (x, y, z) => ellipsoid(x, y, z, 0, 0, 0, 1.5, 1.25, 1.1) + (noise2(x * 1.4 + i * 7, z * 1.4 + y) - 0.5) * 0.7 + (noise2(x * 4 + i, y * 4 + z * 3) - 0.5) * 0.16;
      const m = part(f, [-2, -1.7, -1.7], [2, 1.8, 1.7], 0.15, [0.055, 0.056, 0.062], 8);
      m.position.copy(p).setY(WATER_Y - 0.2);
      m.scale.setScalar(s);
      m.rotation.y = i * 1.3;
      this.rocks.add(m);
    });
    this.g.scene.add(this.rocks);
  }
  clearRocks() {
    this.g.scene.remove(this.rocks);
    this.rocks.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.rocks = new THREE.Group();
  }
}
export { clothMesh, smooth };
