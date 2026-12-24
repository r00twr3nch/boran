import * as THREE from 'three';
import type { Quality } from '../core/quality';
import { Rng, clamp, noise2, segDist, smooth } from '../core/math';
import { GLSL_KABART, applyWorld, depthMaterial } from '../render/materials';
import { LAYER, U } from '../render/shared';
import type { TreeSpot } from './city';
import { HOYUK, WATER_Y, cityDist, edgeDist, riverAt, roadDist } from './layout';
import { CROP, GLSL_BAHCE, cropOf, parcel } from './parcel';
import { GLSL_HOYUK, REGION, type Terrain } from './terrain';

type Kind = TreeSpot['kind'];
interface Spec { h: number; trunk: number; blobs: [number, number, number, number, number][]; tile: number; cards: number; size: number; tint: [number, number, number] }

/** Tür tarifleri: taç, [x,y,z,yarıçap,dikeyÖlçek] kürecikleriyle kurulur. */
const SPEC: Record<Kind, Spec> = {
  dut: { h: 7, trunk: 0.24, tile: 0, cards: 150, size: 1.75, tint: [1, 1, 1], blobs: [[0, 5.2, 0, 2.5, 0.8], [1.6, 4.5, 0.5, 1.7, 0.8], [-1.5, 4.7, -0.6, 1.8, 0.8], [0.2, 4.4, 1.7, 1.6, 0.8], [-0.3, 4.6, -1.7, 1.6, 0.8]] },
  kavak: { h: 17, trunk: 0.24, tile: 1, cards: 170, size: 1.5, tint: [1.12, 1.1, 0.8], blobs: [[0, 3.6, 0, 0.8, 1.6], [0.05, 5.2, 0, 1.15, 1.5], [0, 6.8, 0.05, 1.35, 1.5], [-0.05, 8.4, 0, 1.4, 1.5], [0.05, 10, 0, 1.3, 1.5], [0, 11.6, -0.05, 1.12, 1.6], [0, 13.2, 0.05, 0.86, 1.7], [0, 14.8, 0, 0.58, 1.9], [0, 16.2, 0, 0.3, 2.4]] },
  sogut: { h: 8, trunk: 0.32, tile: 2, cards: 150, size: 2.3, tint: [0.95, 1.05, 0.8], blobs: [[0, 5.6, 0, 2.5, 0.65], [1.9, 4.2, 0.4, 1.6, 1.1], [-1.8, 4.3, 0.6, 1.6, 1.1], [0.3, 4.1, -1.9, 1.6, 1.1], [0, 4.0, 1.9, 1.5, 1.1]] },
  cali: { h: 1.6, trunk: 0, tile: 0, cards: 26, size: 1.05, tint: [0.95, 0.98, 0.85], blobs: [[0, 0.65, 0, 0.75, 0.75], [0.5, 0.5, 0.3, 0.5, 0.7]] },
  asma: { h: 2.8, trunk: 0.05, tile: 0, cards: 96, size: 0.95, tint: [1.12, 1.12, 0.7], blobs: [] },
  kamis: { h: 2.6, trunk: 0, tile: 3, cards: 9, size: 2.4, tint: [1.05, 0.98, 0.72], blobs: [] },
  misir: { h: 2.2, trunk: 0, tile: 3, cards: 0, size: 2, tint: [1.55, 1.16, 0.62], blobs: [] },
};

function treeGeometry(kind: Kind, lod: 0 | 1, seed: number) {
  const s = SPEC[kind];
  const rng = new Rng(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const dat: number[] = []; // x: rüzgâr genliği, y: ao, z: gövde mi, w: ton
  const idx: number[] = [];
  const tx = (s.tile % 2) * 0.5;
  const ty = Math.floor(s.tile / 2) * 0.5;
  const card = (c: THREE.Vector3, n: THREE.Vector3, size: number, rot: number, sway: number, ao: number, flat = false) => {
    const up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const r = new THREE.Vector3().crossVectors(up, n).normalize();
    const u = new THREE.Vector3().crossVectors(n, r).normalize();
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const R = r.clone().multiplyScalar(cr).addScaledVector(u, sr).multiplyScalar(size / 2);
    const Up = u.clone().multiplyScalar(cr).addScaledVector(r, -sr).multiplyScalar(size / 2);
    const b = pos.length / 3;
    const tone = rng.next();
    for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(c.x + R.x * a + Up.x * d, c.y + R.y * a + Up.y * d, c.z + R.z * a + Up.z * d);
      // normaller taç küresinden: yumuşak, dolgun ışık
      nor.push(n.x, n.y, n.z);
      uv.push(tx + (a * 0.485 + 0.5) * 0.5, ty + (d * 0.485 + 0.5) * 0.5);
      dat.push(flat ? (d > 0 ? sway : 0) : sway, ao, 0, tone);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  if (kind === 'kamis') {
    const n = lod ? 3 : s.cards;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.next();
      const w = s.size * rng.range(0.7, 1.1);
      card(new THREE.Vector3(Math.cos(a * 2.3) * 0.5, w / 2 - 0.1, Math.sin(a * 2.3) * 0.5), new THREE.Vector3(Math.cos(a), 0.25, Math.sin(a)).normalize(), w, 0, 0.5, 0.9, true);
    }
  } else if (kind === 'misir') {
    // sıra boyunca 1,6 m: kurumuş saplar, kemerli yapraklar, tepede püskül. aDat.z = 2: dokusuz
    const kose = (x: number, y: number, z: number, n: THREE.Vector3, ao: number, w: number) => {
      pos.push(x, y, z);
      nor.push(n.x, n.y, n.z);
      uv.push(tx + 0.25, ty + 0.2);
      dat.push(0.42 * smooth(0, 2.2, y) ** 1.5, ao, 2, w);
    };
    const dilim = (p: number[][], g0: number[], n: THREE.Vector3, yan: number[], w: number) => {
      const b = pos.length / 3;
      p.forEach((q, i) => {
        for (const s of [-1, 1]) kose(q[0] + yan[0] * g0[i] * s, q[1], q[2] + yan[1] * g0[i] * s, n, clamp(0.35 + q[1] * 0.36, 0, 1), w);
        if (i) idx.push(b + i * 2 - 2, b + i * 2 - 1, b + i * 2, b + i * 2 - 1, b + i * 2 + 1, b + i * 2);
      });
    };
    if (lod)
      // uzakta iki çapraz perde: yandan da tepeden de dolu görünür
      for (const [e, h] of [[-1, 2.05], [1, 2.2]]) {
        const b = pos.length / 3;
        const n = new THREE.Vector3(0, 0.8, e * 0.6).normalize();
        for (const [a, d] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          pos.push(a * 0.86, d * h, e * (d - 0.5) * 0.95);
          nor.push(n.x, n.y, n.z);
          uv.push(tx + (a * 0.47 + 0.5) * 0.5, ty + (0.03 + d * 0.92) * 0.5);
          dat.push(d * 0.4, 0.4 + 0.6 * d, 0, 0.35 + 0.4 * d);
        }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    else
      for (let i = 0; i < 4; i++) {
        const x = -0.6 + i * 0.4 + rng.range(-0.08, 0.08);
        const z = rng.range(-0.07, 0.07);
        const h = rng.range(1.75, 2.25);
        const ex = rng.range(-0.09, 0.09);
        const ez = rng.range(-0.09, 0.09);
        const w0 = rng.next() * 0.3;
        const at = (y: number) => [x + ex * (y / h), y, z + ez * (y / h)];
        for (const a of [0.4, 1.97]) dilim([at(0), at(h)], [0.019, 0.008], new THREE.Vector3(-Math.sin(a), 0.4, Math.cos(a)).normalize(), [Math.cos(a), Math.sin(a)], w0);
        for (let j = 0; j < 6; j++) {
          const y = h * (0.17 + j * 0.125);
          const a = j * Math.PI + rng.range(-0.75, 0.75) + (i % 2) * 0.6 + 1.2;
          const L = rng.range(0.52, 0.82) * (j > 4 ? 0.7 : 1);
          const c = Math.cos(a);
          const s = Math.sin(a);
          const [bx, , bz] = at(y);
          const du = rng.range(0.1, 0.24);
          const sark = rng.range(0.1, 0.42);
          dilim([[bx, y, bz], [bx + c * L * 0.36, y + du * 0.9, bz + s * L * 0.36], [bx + c * L * 0.72, y + du * 0.95 - sark * 0.3, bz + s * L * 0.72], [bx + c * L, y + du - sark - 0.1, bz + s * L]], [0.02, 0.04, 0.03, 0.004], new THREE.Vector3(c * 0.35, 1, s * 0.35).normalize(), [-s, c], 0.34 + 0.6 * rng.next());
        }
        for (let j = 0; j < 3; j++) {
          const a = j * 2.1 + i;
          const [bx, , bz] = at(h);
          dilim([[bx, h - 0.03, bz], [bx + Math.cos(a) * 0.12, h + rng.range(0.16, 0.26), bz + Math.sin(a) * 0.12]], [0.011, 0.005], new THREE.Vector3(0, 1, 0), [-Math.sin(a), Math.cos(a)], 0.97);
        }
        // koçan
        const [kx, , kz] = at(h * 0.48);
        const ka = rng.range(0, 6.28);
        dilim([[kx + Math.cos(ka) * 0.03, h * 0.45, kz + Math.sin(ka) * 0.03], [kx + Math.cos(ka) * 0.08, h * 0.45 + 0.13, kz + Math.sin(ka) * 0.08], [kx + Math.cos(ka) * 0.1, h * 0.45 + 0.27, kz + Math.sin(ka) * 0.1]], [0.022, 0.036, 0.008], new THREE.Vector3(Math.cos(ka), 0.3, Math.sin(ka)).normalize(), [-Math.sin(ka), Math.cos(ka)], 0.9);
      }
  } else if (kind === 'asma') {
    // çardağın üstüne yayılan yaprak örtüsü, kenarlardan sarkan sürgünler
    const n = lod ? 16 : s.cards;
    for (let i = 0; i < n; i++) {
      const hang = i % 4 === 3;
      const x = rng.range(-2, 2);
      const z = rng.range(-1.65, 1.65);
      const side = rng.chance(0.55);
      const c = hang
        ? new THREE.Vector3(side ? x : Math.sign(x) * 2, rng.range(2.05, 2.5), side ? Math.sign(z) * 1.62 : z)
        : new THREE.Vector3(x, 2.62 + rng.range(0, 0.22) * (1 - (x * x) / 6), z);
      const d = hang ? new THREE.Vector3(side ? 0 : Math.sign(x), 0.35, side ? Math.sign(z) : 0) : new THREE.Vector3(rng.gauss() * 0.4, 1, rng.gauss() * 0.4);
      card(c, d.normalize(), s.size * rng.range(0.75, 1.2) * (lod ? 2 : 1), rng.range(0, 6.28), hang ? 0.3 : 0.14, hang ? 0.75 : 0.92);
    }
  } else {
    const n = lod ? Math.round(s.cards * 0.2) : s.cards;
    const size = lod ? s.size * 2.0 : s.size;
    const tot = s.blobs.reduce((a, b) => a + b[3] ** 2, 0);
    for (const [bx, by, bz, br, sy] of s.blobs) {
      const m = Math.max(2, Math.round((n * br * br) / tot));
      for (let i = 0; i < m; i++) {
        const y = 1 - ((i + 0.5) / m) * 1.86;
        const a = i * 2.39996 + rng.next() * 0.6;
        const q = Math.sqrt(Math.max(0, 1 - y * y));
        const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
        const rr = br * rng.range(lod ? 0.55 : 0.6, 1);
        const c = new THREE.Vector3(bx + d.x * rr, by + d.y * rr * sy, bz + d.z * rr);
        const nn = new THREE.Vector3(c.x * 0.7, (c.y - s.h * 0.52) * 0.8 + 0.5, c.z * 0.7).normalize().lerp(d, 0.45).normalize();
        const jn = d.clone().add(new THREE.Vector3(rng.gauss(), rng.gauss(), rng.gauss()).multiplyScalar(0.55)).normalize();
        const b0 = pos.length / 3;
        card(c, jn, size * rng.range(0.75, 1.15), rng.range(-0.6, 0.6), 0.12 + (c.y / s.h) * 0.3, clamp(0.35 + 0.65 * (rr / br) * smooth(-1.1, 0.8, d.y + 0.35), 0.3, 1));
        for (let k = 0; k < 4; k++) nor.splice((b0 + k) * 3, 3, nn.x, nn.y, nn.z);
      }
    }
  }
  if (s.trunk > 0) {
    const seg = lod ? 5 : 8;
    const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, a0 = 0.55, a1 = 0.9) => {
      const d = b.clone().sub(a).normalize();
      const x = new THREE.Vector3().crossVectors(Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), d).normalize();
      const z = new THREE.Vector3().crossVectors(d, x);
      const base = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2;
        const n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t));
        for (const [p, r, v] of [[a, r0, 0], [b, r1, 1]] as const) {
          pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
          nor.push(n.x, n.y, n.z);
          uv.push(0.25, 0.25);
          dat.push((p.y / s.h) * 0.18 * v, v ? a1 : a0, 1, i / seg);
        }
        if (i) {
          const k = base + i * 2;
          idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
      }
    };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    if (kind === 'asma') {
      limb(V(1.72, 0, 1.3), V(1.58, 1.4, 1.36), 0.075, 0.06);
      limb(V(1.58, 1.4, 1.36), V(1.7, 2.56, 1.25), 0.06, 0.045);
      if (!lod) for (const [x, z] of [[-1.2, 0.9], [0.2, -1.2], [-1.6, -0.8]]) limb(V(1.7, 2.56, 1.25), V(x, 2.62, z), 0.04, 0.015);
    } else if (kind === 'kavak') {
      limb(V(0, -0.5, 0), V(0, 14, 0), s.trunk, 0.05);
      if (!lod) limb(V(0, -0.5, 0), V(0, 0.75, 0), s.trunk * 1.9, s.trunk * 0.94, 0.38, 0.58);
    } else {
      if (!lod) limb(V(0, -0.5, 0), V(0.05, 0.8, 0.02), s.trunk * 2.3, s.trunk * 1.21, 0.38, 0.7);
      limb(V(0, -0.5, 0), V(0.12, 2.6, 0.05), s.trunk * 1.35, s.trunk);
      if (!lod) for (const b of s.blobs) limb(V(0.12, 2.5, 0.05), V(b[0] * 0.75, b[1], b[2] * 0.75), s.trunk * 0.62, 0.05);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aDat', new THREE.Float32BufferAttribute(dat, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const VPARS = 'attribute vec4 aDat; varying vec4 vDat;';
const VERT = `vDat=aDat; { vec3 wp0=(iM*vec4(transformed,1.0)).xyz; vec3 wo=windOffset(wp0,aDat.x); transformed+=(vec4(wo,0.0)*iM).xyz/max(dot(iM[0].xyz,iM[0].xyz),1e-4); }`;

/** Kamışın ve mısırın arasından uçan kuş sapları iki yana açar. */
const VERT_IT = VERT.replace('transformed+=', 'vec3 df=wp0-uFocus; wo.xz+=normalize(df.xz+vec2(1e-4))*smoothstep(2.3,0.35,length(df*vec3(1.0,0.5,1.0)))*1.25*aDat.x; transformed+=');

/** Ağaç, çalı, kamış, mısır: hücrelere bölünmüş örneklemeli çizim, iki LOD. */
export class Foliage {
  readonly root = new THREE.Group();
  casters: THREE.Object3D[] = [];
  spots: TreeSpot[] = [];
  private near: { m: THREE.InstancedMesh; x: number; z: number; r: number; k: number }[] = [];

  constructor(private t: Terrain, private leaf: THREE.Texture, private q: Quality) {}

  /** dolu: yapıların kapladığı yerler */
  scatter(dolu: (x: number, z: number) => boolean) {
    const r = new Rng(4401);
    const t = this.t;
    const put = (x: number, z: number, s: number, kind: Kind) => this.spots.push({ x, y: t.height(x, z) - 0.1, z, s, kind });
    const D = this.q.foliage;
    // Hevsel: kavak sıraları, meyve bahçeleri
    for (let i = 0; i < 90 * D; i++) {
      const x = r.range(440, 780);
      const z = r.range(-330, 830);
      if (t.maskAt(x, z, 0) < 0.7) continue;
      const a = 0.451 + (r.chance(0.5) ? 0 : Math.PI / 2);
      const n = r.int(8, 22);
      const st = r.range(3, 4.4);
      for (let k = 0; k < n; k++) {
        const px = x + Math.cos(a) * k * st + r.gauss() * 0.4;
        const pz = z - Math.sin(a) * k * st + r.gauss() * 0.4;
        if (t.maskAt(px, pz, 0) < 0.6 || roadDist(px, pz, true) < 2) continue;
        put(px, pz, r.range(0.72, 1.15), 'kavak');
      }
    }
    for (let i = 0; i < 2300 * D; i++) {
      const x = r.range(420, 790);
      const z = r.range(-360, 880);
      const m = t.maskAt(x, z, 0);
      if (m < 0.55 || roadDist(x, z, true) < 1.5) continue;
      const g = noise2(x * 0.021 + 40, z * 0.021);
      if (g < 0.5) continue;
      put(x, z, r.range(0.55, 1.1), r.chance(0.82) ? 'dut' : 'cali');
    }
    // Nehir kıyısı: söğüt ve kamış
    for (let i = 0; i < 4200 * D; i++) {
      const z = r.range(-900, 1650);
      const x = r.range(120, 1010);
      const v = riverAt(x, z);
      const e = v.d - v.w;
      const h = t.height(x, z);
      if (e > -8 && e < 9 && h > WATER_Y - 0.35 && h < WATER_Y + 1.2 && noise2(x * 0.04, z * 0.04) > 0.42) put(x, z, r.range(0.7, 1.3), 'kamis');
      else if (e > 7 && e < 34 && r.chance(0.28) && h > WATER_Y + 0.5 && segDist(x, z, 250, 940, 430, 1032) > 17) put(x, z, r.range(0.7, 1.25), r.chance(0.7) ? 'sogut' : 'kavak');
    }
    // Bozkır: seyrek çalı ve tek ağaçlar, yamaç bitkisi
    for (let i = 0; i < 2600 * D; i++) {
      const x = r.range(-960, 1250);
      const z = r.range(-1050, 1850);
      if (cityDist(x, z) > -12 || t.maskAt(x, z, 1) > 0.2 || roadDist(x, z) < 2 || dolu(x, z)) continue;
      const e = edgeDist(x, z);
      // sürülen tarlanın ortasında tek tük ağaç kalır, çalı bitmez
      if (e < -14) {
        const p = parcel(x, z, 150);
        if (p.edge > 5 && cropOf(p.id) !== 'nadas' && !r.chance(0.1)) continue;
      }
      const cl = noise2(x * 0.008 + 7, z * 0.008);
      if (e > -10 && e < 50 ? r.chance(0.85) : cl > 0.56) put(x, z, r.range(0.6, 1.5), r.chance(0.8) ? 'cali' : 'dut');
    }
    for (let i = 0; i < 34 * D; i++) {
      const x = r.range(-900, 1200);
      const z = r.range(-1000, 1800);
      if (cityDist(x, z) > -60 || edgeDist(x, z) > -20 || dolu(x, z)) continue;
      const n = r.int(5, 14);
      for (let k = 0; k < n; k++) put(x + k * 4 + r.gauss(), z + r.gauss() * 1.4, r.range(0.7, 1.05), 'kavak');
    }
  }

  build() {
    const mk = (kind: Kind, lod: 0 | 1) => {
      const s = SPEC[kind];
      const trans = kind === 'kamis' || kind === 'misir' ? 0.7 : 0.62;
      const m = new THREE.MeshStandardMaterial({ map: this.leaf, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, color: new THREE.Color(...s.tint) });
      if (this.q.msaa > 2) m.alphaToCoverage = true;
      applyWorld(m, {
        key: `leaf${kind === 'kamis' || kind === 'misir'}${lod}`,
        vertexPars: VPARS + 'varying float vTone; uniform vec3 uEye; uniform float uLodR;',
        vertex: `${kind === 'misir' || kind === 'kamis' ? VERT_IT : VERT} vTone=fract(sin(dot(iM[3].xz,vec2(12.98,78.23)))*43758.5); { float de=distance(iM[3].xyz,uEye)${kind === 'misir' ? '*2.0' : ''}; if(${lod ? 'de<uLodR' : 'de>=uLodR'}) transformed*=0.0; }`,
        fragPars: `varying vec4 vDat; varying float vTone; uniform float uYak; ${lod ? '' : GLSL_KABART}`,
        surface: `
          ${lod ? '' : `{ float k=mix(1.0,smoothstep(${kind === 'misir' ? '1.5,4.0' : '0.7,2.5'},distance(vWPos,cameraPosition)),uYak); ${m.alphaToCoverage ? 'diffuseColor.a*=clamp(k*1.25-0.125+(ign(gl_FragCoord.xy)-0.5)*0.25,0.0,1.0); if(k<0.02) discard;' : 'if(k<ign(gl_FragCoord.xy)) discard;'} } // ağacın içinden geçerken kuş görünür kalır`}
          if(vDat.z>1.5){ vec3 sm=mix(vec3(0.27,0.205,0.085),vec3(0.56,0.42,0.185),vDat.w); sm=mix(sm,vec3(0.17,0.21,0.065),smoothstep(0.55,0.95,fract(vTone*3.7+vDat.w*1.3))*0.55*(1.0-smoothstep(0.55,1.0,vDat.y))); diffuseColor=vec4(sm*mix(0.84,1.16,vTone),1.0); roughnessFactor=0.8; }
          else if(vDat.z>0.5){ float bk=texture(uNoise,vec2(vDat.w*0.6,vWPos.y*0.22)).b; diffuseColor=vec4(mix(vec3(0.085,0.066,0.052),vec3(0.22,0.185,0.15),bk),1.0); roughnessFactor=0.95;
            ${lod ? '' : `float yk=1.0-smoothstep(10.0,34.0,distance(vWPos,cameraPosition)); if(yk>0.01){ // kabuk: boyuna yarıklar, enine kırıklar, yer yer liken
              vec2 q=vec2(vDat.w,vWPos.y); float ka=(texture(uNoise,q*vec2(2.0,0.7)+0.3).g-0.5)*0.10; float yr=texture(uNoise,vec2(q.x*7.0+ka,q.y*0.62)).g*0.6+texture(uNoise,vec2(q.x*3.0+ka,q.y*0.35)).g*0.4, kr=texture(uNoise,vec2(q.x*4.0,q.y*2.6+ka*3.0)).r; float h=smoothstep(0.34,0.60,yr)*(0.74+0.26*smoothstep(0.34,0.46,kr)); float li=smoothstep(0.60,0.72,texture(uNoise,q*vec2(2.0,0.55)+vTone).b);
              vec3 kb=diffuseColor.rgb*mix(0.52,1.24,h); kb=mix(kb,vec3(0.21,0.225,0.13),li*0.45*h); diffuseColor.rgb=mix(diffuseColor.rgb,kb,yk); normal=kabart(-vViewPosition,normal,h*0.022*yk); }`} }
          else { vec3 au=mix(vec3(1.0),mix(vec3(1.55,1.12,0.42),vec3(1.7,0.80,0.34),fract(vTone*7.0)),smoothstep(0.66,1.0,vTone)*0.75); diffuseColor.rgb*=mix(0.70,1.25,vDat.w)*mix(0.82,1.18,vTone)*au*1.2; }
          boranAO=vDat.y; if(!gl_FrontFacing&&(vDat.z<0.5||vDat.z>1.5)){ normal=-normal; }`,
        translucency: trans,
      });
      // three'nin çift yüz normal çevirmesi yaprak küresi normalini bozmasın
      const d = depthMaterial({ map: this.leaf, alphaTest: 0.45, side: THREE.DoubleSide, vertexPars: VPARS, vertex: VERT, fragPars: 'varying vec4 vDat;', surface: 'if(vDat.z>0.5) diffuseColor.a=1.0;', key: 'leaf' });
      return { m, d };
    };
    const kinds = Object.keys(SPEC) as Kind[];
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0);
    const r = new Rng(9);
    // Yakın LOD küçük hücrelerde, uzak LOD büyük hücrelerde: az çizim çağrısı, tek tek geçiş
    const mats4 = this.spots.map((s) => {
      const turn = r.range(0, 6.28);
      Q.setFromAxisAngle(Y, s.yaw ?? turn);
      return new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), Q, new THREE.Vector3(s.s * r.range(0.9, 1.1), s.s, s.s * r.range(0.9, 1.1)));
    });
    void M;
    kinds.forEach((kind, ki) => {
      const tiny = kind === 'cali' || kind === 'kamis';
      for (const lod of [0, 1] as const) {
        const { m, d } = mk(kind, lod);
        const geo = treeGeometry(kind, lod, 11 + ki + lod * 20);
        // mısır sık ekilidir: ayrıntılı örgüsü yarı mesafede biter, hücresi de küçüktür
        const C = lod ? 480 : kind === 'misir' ? 40 : 150;
        const map = new Map<string, number[]>();
        this.spots.forEach((s, i) => {
          if (s.kind !== kind) return;
          const k = `${Math.floor(s.x / C)},${Math.floor(s.z / C)}`;
          (map.get(k) ?? map.set(k, []).get(k)!).push(i);
        });
        for (const [k, list] of map) {
          const im = new THREE.InstancedMesh(geo, m, list.length);
          list.forEach((i, j) => im.setMatrixAt(j, mats4[i]));
          im.computeBoundingSphere();
          im.userData.depth = d;
          im.matrixAutoUpdate = false;
          im.layers.set(LAYER.MAIN);
          // mısırın gölgesini her uzaklıkta seyrek örgüsü verir: yaprak yaprak hesaplamaya değmez
          if (kind === 'misir' ? lod : !lod) im.layers.enable(LAYER.SHADOW_NEAR);
          if (lod && !tiny) {
            im.layers.enable(LAYER.SHADOW_MID);
            im.layers.enable(LAYER.SHADOW_FAR);
            im.layers.enable(LAYER.REFLECT);
          }
          this.root.add(im);
          this.casters.push(im);
          const [cx, cz] = k.split(',').map((v) => (+v + 0.5) * C);
          if (!lod) this.near.push({ m: im, x: cx, z: cz, r: C * 0.72, k: kind === 'misir' ? 0.5 : 1 });
        }
      }
    });
    this.reach(1);
  }
  /** Yakın ağaç örgüsünün mesafesi (1 = kademenin tam değeri) */
  reach(k: number) {
    U.uLodR.value = (this.q.tier === 'ultra' ? 230 : this.q.tier === 'high' ? 150 : 90) * k;
  }
  update(cam: THREE.Vector3) {
    const R = U.uLodR.value;
    for (const c of this.near) {
      if (Math.hypot(cam.x - c.x, cam.z - c.z) < R * c.k + c.r) c.m.layers.enable(LAYER.MAIN);
      else c.m.layers.disable(LAYER.MAIN);
    }
  }
}

/** Kameranın çevresinde kayan ot halısı: yaprak konumu gölgelendiricide hücreye sarılır. */
export class Grass {
  readonly mesh: THREE.InstancedMesh;
  constructor(t: Terrain, count: number) {
    const g = new THREE.BufferGeometry();
    // her örnek: 3 yapraklı tutam
    const pos: number[] = [];
    const idx: number[] = [];
    const r = new Rng(3);
    for (let b = 0; b < 4; b++) {
      const a = r.range(0, 6.28);
      const ox = r.gauss() * 0.16;
      const oz = r.gauss() * 0.16;
      const w = r.range(0.011, 0.022);
      const h = r.range(0.55, 1);
      const ln = r.range(0.1, 0.34);
      const k = pos.length / 3;
      for (let s = 0; s <= 3; s++) {
        const v = s / 3;
        const ww = w * (1 - v * v);
        const lx = ox + Math.cos(a) * ln * v * v;
        const lz = oz + Math.sin(a) * ln * v * v;
        pos.push(lx - Math.sin(a) * ww, v * h, lz + Math.cos(a) * ww, lx + Math.sin(a) * ww, v * h, lz - Math.cos(a) * ww);
        if (s) {
          const p = k + s * 2;
          idx.push(p - 2, p - 1, p, p - 1, p + 1, p);
        }
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    const R = 28;
    const m = applyWorld(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), {
      key: 'grass',
      uniforms: { tH: { value: t.heightTex }, tM: { value: t.maskTex } },
      vertexPars: `uniform sampler2D tH; uniform sampler2D tM; uniform sampler2D uNoise; varying vec4 vG;
        ${GLSL_BAHCE}
        ${GLSL_HOYUK}
        vec2 huv(vec2 p){ return ((p-vec2(${REGION.x0}.0,${REGION.z0}.0))/${REGION.step}.0+0.5)/vec2(textureSize(tH,0)); }`,
      vertex: `{
        vec2 o=instanceMatrix[3].xz; vec2 c=uFocus.xz; vec2 p=c+mod(o-c+${R}.0,${R * 2}.0)-${R}.0; iM=mat4(1.0);
        float yaw=instanceMatrix[3].y; float cs=cos(yaw),sn=sin(yaw); float d=length(p-c);
        vec4 mk=texture(tM,huv(p)); float h=texture(tH,huv(p)).r; float n=texture(uNoise,p*0.021).r, n2=texture(uNoise,p*0.13).g; float rnd=fract(sin(dot(o,vec2(12.98,78.23)))*43758.5);
        // ovada otun boyunu tarlanın hâli belirler: sürülmüşte yok, anızda kısa ve sıra sıra, sınırda uzun ve kuru
        float ova=1.0-mk.r, sap=0.0, kisa=1.0, sik=smoothstep(0.30,0.6,n)*0.85;
        if(ova>0.5&&mk.a<0.5){ vec4 pc=parcel(p,150.0); float ks=max(smoothstep(3.0,1.6,pc.w),HOYUKTE(p));
          if(ks<0.5){ sap=step(${CROP.surulu.toFixed(2)},pc.z)*step(pc.z,${CROP.aniz.toFixed(2)}); float ek=step(${CROP.nadas.toFixed(2)},pc.z); sik=pc.z<${CROP.surulu.toFixed(2)}?0.0:sap>0.5?0.95:ek>0.5?0.7:0.5;
            if(sap+ek>0.5){ float ry=dot(p,vec2(-pc.y,pc.x))/0.38; float fr=(floor(ry)+0.5-ry)*0.38*0.82; p+=vec2(-pc.y,pc.x)*fr; kisa=sap>0.5?0.62:0.36; } }
          else { sik=0.9; kisa=1.25; } }
        // bahçede: sebze sıralarının arası seyrek ot, sulanan toprak çıplak, yonca gür, boş parsel kuru; arık kıyısı uzun
        float nem=mk.r;
        if(ova<=0.5){ vec4 pg=bahce(p); float id=pg.z; sik=0.30; kisa=0.42;
          if(id>B_SULAK){ sik=0.8; kisa=1.0; nem=0.18; } else if(id>B_YONCA) sik=0.03; else if(id>B_REYHAN){ sik=0.98; kisa=0.62; nem=1.0; } else if(id>B_MARUL&&id<B_MISIR){ sik=0.35; nem=0.35; }
          float kn=smoothstep(1.7,0.9,pg.w); sik=mix(sik,0.95,kn)*smoothstep(0.30,0.55,pg.w); kisa=mix(kisa,1.15,kn); nem=mix(nem,mk.r,kn); }
        float hs=mix(0.34+0.3*n2,0.42+0.5*n,mk.r)*kisa; float keep=(1.0-mk.a)*(1.0-smoothstep(0.15,0.5,mk.b))*(1.0-smoothstep(0.35,0.8,mk.g)*0.8)*step(-46.1,h)*step(rnd,sik);
        float fade=1.0-smoothstep(${R * 0.6},${R}.0,d); float s=hs*keep*fade*(0.65+0.7*rnd);
        vec3 q=transformed; q.xz=mat2(cs,-sn,sn,cs)*q.xz*mix(0.5+s,1.25,sap); q.y*=s; vec3 w=vec3(p.x,h-0.03,p.y)+q;
        vec3 wo=windOffset(w,0.55*transformed.y*s); 
        vec3 df=w-uFocus; float dl=length(df); wo+=normalize(vec3(df.x,0.001,df.z))*smoothstep(3.4,0.4,dl)*transformed.y*s*0.9; wo.y-=smoothstep(3.0,0.4,dl)*transformed.y*s*0.5;
        transformed=s<0.03?vec3(0.0,-999.0,0.0):w+wo; vG=vec4(transformed.y<-900.0?0.0:position.y,n,nem,sap);
        mat4 I=mat4(1.0); }`,
      fragPars: 'varying vec4 vG;',
      surface: `float hv=vG.z; vec3 dry=mix(vec3(0.30,0.24,0.125),vec3(0.55,0.46,0.27),vG.x); dry=mix(dry,mix(vec3(0.36,0.25,0.105),vec3(0.66,0.49,0.22),vG.x),vG.w); vec3 wet=mix(vec3(0.075,0.125,0.028),vec3(0.27,0.36,0.10),vG.x); diffuseColor.rgb=mix(dry,wet,hv)*(0.8+0.5*vG.y); boranAO=0.35+0.65*vG.x; normal=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);`,
      translucency: 0.55,
    });
    const obc = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r2) => {
      obc.call(m, sh, r2);
      // örnek matrisi yalnız veri taşır; konum köşe programında hesaplanır
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition=viewMatrix*vec4(transformed,1.0); gl_Position=projectionMatrix*mvPosition;').replace('#include <worldpos_vertex>', 'vec4 worldPosition=vec4(transformed,1.0);').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*objectNormal;');
    };
    this.full = count;
    this.mesh = new THREE.InstancedMesh(g, m, count);
    const M = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      M.makeTranslation(r.range(-R, R), r.range(0, 6.28), r.range(-R, R));
      this.mesh.setMatrixAt(i, M);
    }
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }
  private full: number;
  /** Otun ne kadarı çizilsin (0..1) */
  keep(k: number) {
    this.mesh.count = Math.round(this.full * k);
  }
  update(f: THREE.Vector3, t: Terrain) {
    // sur içinde ot yalnız höyükte biter; yüksekten de görünmez
    this.mesh.visible = f.y - t.height(f.x, f.z) < 26 && (cityDist(f.x, f.z) < 30 || Math.hypot(f.x - HOYUK.x, f.z - HOYUK.z) < HOYUK.r + 30);
  }
}
