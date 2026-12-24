import * as THREE from 'three';
import type { Quality } from '../core/quality';
import { LAYER } from '../render/shared';
import type { SurfaceTextures } from '../render/textures';
import { MeshBuilder, coreOf, stoneDepth, stoneMaterial } from './builder';
import { City, type TreeSpot } from './city';
import { Collision } from './collision';
import { Kirsal } from './kirsal';
import { Landmarks } from './landmarks';
import { IC_SUR, WATER_Y } from './layout';
import { Terrain } from './terrain';
import { Sebze, misirlar } from './bahce';
import { Foliage, Grass } from './foliage';
import { sofralar } from './sofra';
import { Water } from './water';
import type { Reflection } from '../render/pipeline';
import { CityWalls } from './walls';

/** Ağaçların içinden geçilmeyen yanı, bir boy ölçeğinde: gövde yarıçapı ve tacın yoğun içi (yarıçap, alt, üst) */
const AGAC: Partial<Record<TreeSpot['kind'], { govde: number; tac: [number, number, number][] }>> = {
  dut: { govde: 0.24, tac: [[1.9, 3.9, 5.6], [1.2, 5.6, 6.7]] },
  sogut: { govde: 0.32, tac: [[1.9, 4, 5.7], [1.3, 5.7, 6.8]] },
  kavak: { govde: 0.2, tac: [[0.75, 4.4, 12.6], [0.4, 12.6, 15.6]] },
};

export type Tick = (f: number, label?: string) => Promise<void>;

/** Ekran kartına yüklenen örgünün işlemcideki kopyasını bırakır: durağan yapılar 300 MB tutar. */
function release(g: THREE.BufferGeometry) {
  function drop(this: THREE.BufferAttribute) {
    (this as { array: unknown }).array = null;
  }
  for (const a of [...Object.values(g.attributes), g.index]) (a as THREE.BufferAttribute | null)?.onUpload(drop);
  return g;
}

/** Statik dünyanın tamamı: arazi, surlar, şehir, anıtlar. */
export class World {
  readonly root = new THREE.Group();
  readonly casters: THREE.Object3D[] = [];
  terrain!: Terrain;
  col!: Collision;
  city!: City;
  walls!: CityWalls;
  marks!: Landmarks;
  /** Hevsel'in mısırı: ayakta duranlar ve biçilmiş uçlar */
  misir!: ReturnType<typeof misirlar>;
  kirsal!: Kirsal;
  stone!: THREE.Material;
  private depth = stoneDepth();
  foliage!: Foliage;
  grass: Grass | null = null;
  sebze: Sebze | null = null;
  water!: Water;
  /** half: geniş hücrelerde uzaklık merkeze değil hücrenin kenarına ölçülür */
  private lods: { hi: THREE.Mesh; lo: THREE.Mesh; x: number; z: number; half: number }[] = [];

  constructor(readonly q: Quality) {}

  async build(tex: SurfaceTextures, leaf: THREE.Texture, refl: Reflection, tick: Tick) {
    this.terrain = await Terrain.create((f) => tick(f * 0.35, 'terrain'));
    this.terrain.build(tex);
    this.root.add(this.terrain.group);
    this.terrain.group.traverse((o) => o.userData.cast && this.casters.push(o));
    this.col = new Collision(this.terrain);
    this.col.waterY = WATER_Y;
    this.stone = stoneMaterial(tex);
    await tick(0.4, 'walls');
    this.walls = new CityWalls(this.terrain, this.col);
    for (const b of this.walls.builders) this.addSolid(b);
    for (const q of this.walls.oyma) this.addChunk(q.hi, q.lo, q.x, q.z);
    await tick(0.5, 'city');
    this.city = new City(this.terrain, this.col);
    await this.city.build((f) => tick(0.5 + f * 0.25, 'city'));
    for (const b of new CityWalls(this.terrain, this.col, IC_SUR).builders) this.addSolid(b);
    this.marks = new Landmarks(this.terrain, this.col, this.city);
    for (const b of this.marks.builders) this.addSolid(b);
    for (const c of this.marks.cells) this.addCell(c.b, c.x, c.z, c.half);
    for (const m of sofralar(this.marks.sofra)) {
      m.layers.enable(LAYER.YER);
      this.root.add(m);
      this.casters.push(m);
    }
    for (const c of this.city.chunks) this.addChunk(c.hi, c.lo, c.x, c.z);
    this.kirsal = new Kirsal(this.terrain, this.col);
    for (const c of this.kirsal.cells) this.addCell(c.b, c.x, c.z);
    await tick(0.8, 'landmarks');
    this.foliage = new Foliage(this.terrain, leaf, this.q);
    this.foliage.spots.push(...this.city.trees, ...this.marks.trees, ...this.kirsal.trees);
    this.foliage.scatter((x, z) => this.kirsal.dolu(x, z));
    const misir = misirlar(this.terrain, (x, z) => this.kirsal.dolu(x, z));
    this.foliage.spots.push(...misir.dikili);
    this.misir = misir;
    this.foliage.build();
    for (const s of this.foliage.spots) {
      const a = AGAC[s.kind];
      if (a) this.col.agac(s.x, s.y, s.z, a.govde * s.s, a.tac.map(([r, y0, y1]) => [r * s.s, s.y + y0 * s.s, s.y + y1 * s.s]));
    }
    this.root.add(this.foliage.root);
    this.casters.push(...this.foliage.casters);
    if (this.q.grass) {
      this.grass = new Grass(this.terrain, this.q.grass);
      this.root.add(this.grass.mesh);
      this.sebze = new Sebze(this.terrain, { low: 0, medium: 17, high: 25, ultra: 34 }[this.q.tier], this.q.msaa > 2);
      this.root.add(this.sebze.mesh);
    }
    this.water = new Water(this.terrain, refl, this.marks.piers, this.q.tier === 'low' ? 1 : this.q.tier === 'medium' ? 3 : 5);
    this.water.engel.push(...this.kirsal.kayalar.map((k) => ({ ...k, on: true, kaya: true })));
    this.root.add(this.water.mesh);
    await tick(0.95, 'gardens');
  }

  /** Her katmanda görünen, gölge düşüren kalıcı yapı parçası. */
  addSolid(b: MeshBuilder, mat = this.stone) {
    if (!b.tris) return null;
    const m = new THREE.Mesh(release(b.geometry()), mat);
    m.userData.depth = this.depth;
    m.matrixAutoUpdate = false;
    m.layers.enable(LAYER.SHADOW_NEAR);
    m.layers.enable(LAYER.SHADOW_MID);
    m.layers.enable(LAYER.SHADOW_FAR);
    m.layers.enable(LAYER.REFLECT);
    m.layers.enable(LAYER.YER);
    this.casters.push(m);
    this.root.add(m);
    return m;
  }
  /** Hareketli eşya: yapı malzemesiyle çizilir, yerini sahibi belirler. */
  prop(b: MeshBuilder) {
    const m = new THREE.Mesh(release(b.geometry()), this.stone);
    m.userData.depth = this.depth;
    for (const l of [LAYER.SHADOW_NEAR, LAYER.SHADOW_MID, LAYER.REFLECT]) m.layers.enable(l);
    this.casters.push(m);
    return m;
  }
  /** Sur dışındaki yapılar: uzakta aynı örgünün yalnız ana gövdesi çizilir. */
  private addCell(b: MeshBuilder, x: number, z: number, half = 190) {
    if (!b.tris) return;
    const core = b.ni;
    const H = new THREE.Mesh(release(b.geometry()), this.stone);
    const C = new THREE.Mesh(coreOf(H.geometry, core), this.stone);
    H.matrixAutoUpdate = C.matrixAutoUpdate = false;
    C.userData.depth = this.depth;
    H.layers.set(LAYER.MAIN);
    H.layers.enable(LAYER.YER);
    C.layers.set(LAYER.SHADOW_NEAR);
    for (const l of [LAYER.SHADOW_MID, LAYER.SHADOW_FAR, LAYER.REFLECT]) C.layers.enable(l);
    this.casters.push(C);
    this.root.add(H, C);
    this.lods.push({ hi: H, lo: C, x, z, half });
  }
  private addChunk(hi: MeshBuilder, lo: MeshBuilder, x: number, z: number) {
    if (!hi.tris || !lo.tris) return;
    const core = hi.ni;
    const H = new THREE.Mesh(release(hi.geometry()), this.stone);
    const L = new THREE.Mesh(release(lo.geometry()), this.stone);
    const C = new THREE.Mesh(coreOf(H.geometry, core), this.stone);
    H.matrixAutoUpdate = L.matrixAutoUpdate = C.matrixAutoUpdate = false;
    H.userData.depth = C.userData.depth = this.depth;
    H.layers.set(LAYER.MAIN);
    H.layers.enable(LAYER.YER);
    // ince ayrıntının gölgesi yalnız üst kademelerde ve yalnız yakında
    if (this.q.tier === 'low' || this.q.tier === 'medium') C.layers.set(LAYER.SHADOW_NEAR);
    else {
      H.layers.enable(LAYER.SHADOW_NEAR);
      C.layers.set(LAYER.SHADOW_MID);
    }
    C.layers.enable(LAYER.SHADOW_MID);
    L.layers.set(LAYER.SHADOW_FAR);
    L.layers.enable(LAYER.REFLECT);
    this.casters.push(H, L, C);
    this.root.add(H, L, C);
    this.lods.push({ hi: H, lo: L, x, z, half: 0 });
  }
  /** Başarım ayarı yakın ayrıntı mesafesini kısabilir (1 = tam) */
  reach = 1;
  update(cam: THREE.Vector3, focus: THREE.Vector3) {
    this.foliage.update(cam);
    this.grass?.update(focus, this.terrain);
    this.sebze?.update(focus, this.terrain);
    for (const l of this.lods) {
      const near = Math.hypot(Math.max(0, Math.abs(cam.x - l.x) - l.half), cam.y * 0.8, Math.max(0, Math.abs(cam.z - l.z) - l.half)) < this.q.cityLod * this.reach * (l.half ? 0.55 : 1);
      if (near) {
        l.hi.layers.enable(LAYER.MAIN);
        l.lo.layers.disable(LAYER.MAIN);
      } else {
        l.hi.layers.disable(LAYER.MAIN);
        l.lo.layers.enable(LAYER.MAIN);
      }
    }
  }
}
