import * as THREE from 'three';
import { Rng, damp, lerp, clamp } from '../core/math';
import { applyWorld, depthMaterial } from '../render/materials';
import { ellipsoid, limb, sdfMesh, smax, smin, type Sdf } from '../render/sdf';
import { LAYER } from '../render/shared';
import type { World } from '../world/world';
import { cityDist } from '../world/layout';

/** Uzaktan görülen yürüyen figürler: tek örgü, köşe gölgelendiricide adım. */
function figure(woman: boolean) {
  const f: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    let d = smin(ellipsoid(x, y, z, 0, 1.18, 0, 0.19, 0.3, 0.14), limb(ax, y, z, [0, 1.38, 0], [0.17, 1.36, 0], 0.07, 0.065), 0.08);
    d = Math.min(d, limb(ax, y, z, [0.2, 1.36, 0], [0.25, 0.86, 0.03], 0.058, 0.04));
    d = smin(d, limb(x, y, z, [0, 1.4, 0], [0, 1.52, 0.01], 0.05, 0.05), 0.03);
    d = Math.min(d, ellipsoid(x, y, z, 0, 1.62, 0.01, 0.085, 0.115, 0.1));
    if (woman) {
      const t = clamp((1.05 - y) / 0.95, 0, 1);
      d = smin(d, smax(Math.hypot(x, z) - lerp(0.14, 0.25, t), Math.abs(y - 0.56) - 0.49, 0.03), 0.05);
      d = smin(d, smin(ellipsoid(x, y, z, 0, 1.64, -0.012, 0.105, 0.125, 0.11), ellipsoid(x, y, z, 0, 1.42, -0.04, 0.17, 0.12, 0.12), 0.06), 0.01);
    } else {
      d = smin(d, limb(ax, y, z, [0.085, 0.95, 0], [0.095, 0.1, 0], 0.115, 0.06), 0.05);
      d = Math.min(d, ellipsoid(x, y, z, 0, 1.71, -0.005, 0.105, 0.055, 0.115));
    }
    return Math.min(d, ellipsoid(ax, y, z, 0.095, 0.045, 0.05, 0.05, 0.045, 0.11));
  };
  return sdfMesh(f, [-0.36, -0.02, -0.3], [0.36, 1.82, 0.3], 0.036, (p) => {
    let slot = 1;
    if (p.y > 1.5) slot = woman ? (p.z > 0.06 && p.y < 1.7 ? 0 : 3) : p.y > 1.67 ? 3 : 0;
    else if (woman && p.y > 1.33 && Math.abs(p.x) < 0.17) slot = 3;
    else if (Math.abs(p.x) > 0.2 && p.y < 0.92 && p.y > 0.7) slot = 0;
    else if (p.y < 0.98 && Math.abs(p.x) < 0.27) slot = p.y < 0.1 ? 4 : 2;
    const arm = Math.abs(p.x) > 0.185 && p.y > 0.75 && p.y < 1.4 ? 1 : 0;
    return [slot, arm, 0, 0];
  });
}
interface Walker { x: number; y: number; z: number; yaw: number; v: number; v0: number; ph: number; s: number; w: boolean; stop: number }

export class Crowd {
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly walkers: Walker[] = [];
  private attr: THREE.InstancedBufferAttribute[][] = [];
  constructor(private world: World, n: number) {
    const r = new Rng(301);
    const VP = 'attribute vec4 aCol; attribute vec4 aT; attribute vec3 aB; attribute vec3 aH; attribute vec2 aW; varying vec4 vC; varying vec3 vT,vB,vH;';
    const VX = `vC=aCol; vT=aT.rgb; vB=aB; vH=aH; { float ph=aW.x, am=aW.y; float sd=sign(position.x+1e-4); if(position.y<0.95){ float k=(0.95-position.y); float sw=sin(ph+(sd>0.0?0.0:3.14159))*0.52*am; transformed.z+=sin(sw)*k*mix(1.0,0.45,aT.w); transformed.y+=(1.0-cos(sw))*k*0.6; } else if(aCol.y>0.5){ float k=1.36-position.y; transformed.z+=sin(ph+(sd>0.0?3.14159:0.0))*0.42*am*k; } transformed.y+=abs(cos(ph))*0.03*am; }`;
    const mat = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
      key: 'crowd', vertexPars: VP, vertex: VX, fragPars: 'varying vec4 vC; varying vec3 vT,vB,vH;',
      surface: 'float sl=vC.x; diffuseColor.rgb=sl<0.5?vec3(0.33,0.19,0.125):sl<1.5?vT:sl<2.5?vB:sl<3.5?vH:vec3(0.04,0.028,0.02); diffuseColor.rgb*=0.8+0.4*texture(uNoise,vWPos.xy*0.9+vWPos.z).r;',
    });
    const dep = depthMaterial({ key: 'crowd', vertexPars: VP, vertex: VX });
    const tops = [[0.2, 0.18, 0.15], [0.1, 0.12, 0.15], [0.26, 0.24, 0.2], [0.14, 0.05, 0.04], [0.05, 0.11, 0.1], [0.15, 0.1, 0.05], [0.09, 0.06, 0.12], [0.3, 0.2, 0.08]];
    const bots = [[0.06, 0.06, 0.07], [0.09, 0.07, 0.05], [0.05, 0.07, 0.1], [0.12, 0.05, 0.05], [0.12, 0.1, 0.07]];
    const hats = [[0.36, 0.35, 0.32], [0.05, 0.05, 0.055], [0.2, 0.05, 0.05], [0.28, 0.2, 0.08], [0.1, 0.16, 0.2]];
    // sokak hücrelerine yerleştir
    let guard = 0;
    while (this.walkers.length < n && guard++ < 20000) {
      const x = r.range(-470, 420);
      const z = r.range(-380, 370);
      if (cityDist(x, z) < 8 || !this.free(x, z)) continue;
      this.walkers.push({ x, y: world.terrain.height(x, z), z, yaw: r.range(0, 6.28), v: 0, v0: r.range(0.85, 1.45), ph: r.range(0, 6), s: r.chance(0.16) ? r.range(0.62, 0.75) : r.range(0.93, 1.04), w: r.chance(0.42), stop: r.chance(0.22) ? 1e9 : 0 });
    }
    for (const w of [false, true]) {
      const list = this.walkers.filter((q) => q.w === w);
      const g = figure(w);
      const mk = (k: number, f: () => number[]) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(list.length * k), k);
        list.forEach((_, i) => (a.array as Float32Array).set(f(), i * k));
        return a;
      };
      g.setAttribute('aT', mk(4, () => [...r.pick(tops), w ? 1 : 0]));
      g.setAttribute('aB', mk(3, () => r.pick(bots)));
      g.setAttribute('aH', mk(3, () => r.pick(hats)));
      const aw = mk(2, () => [0, 0]);
      aw.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aW', aw);
      const m = new THREE.InstancedMesh(g, mat, list.length);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.userData.depth = dep;
      m.userData.list = list;
      m.frustumCulled = false;
      m.layers.enable(LAYER.SHADOW_NEAR);
      this.meshes.push(m);
      this.attr.push([aw]);
    }
  }
  private free(x: number, z: number) {
    const w = this.world;
    const y = w.terrain.height(x, z);
    return w.col.roofAt(x, z) < y + 0.6 && !w.col.solid(x, y + 0.9, z, 0.35);
  }
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);
  private i0 = 0;
  /** Uzakta kalan yürüyenleri oyuncunun çevresindeki sokaklara taşır; böylece az kişiyle dolu sokaklar. */
  private recycle(w: Walker, cam: THREE.Vector3, near: number) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.283;
      const d = near + Math.sqrt(Math.random()) * (150 - near);
      const x = cam.x + Math.sin(a) * d;
      const z = cam.z + Math.cos(a) * d;
      if (cityDist(x, z) < 8 || !this.free(x, z)) continue;
      w.x = x;
      w.z = z;
      w.y = this.world.terrain.height(x, z);
      return;
    }
  }
  /** Sahne kesmesinden sonra herkesi yeni yere dağıtır. */
  gather(cam: THREE.Vector3) {
    for (const w of this.walkers) if (Math.hypot(w.x - cam.x, w.z - cam.z) > 150) this.recycle(w, cam, 5);
  }
  private last = new THREE.Vector3(1e9, 0, 0);
  update(dt: number, _t: number, cam: THREE.Vector3) {
    if (this.last.distanceTo(cam) > 60) this.gather(cam);
    this.last.copy(cam);
    // yön kararı her karede birkaç yürüyene bakılır
    const N = this.walkers.length;
    for (let k = 0; k < Math.min(24, N); k++) {
      const w = this.walkers[(this.i0 = (this.i0 + 1) % N)];
      if (Math.hypot(w.x - cam.x, w.z - cam.z) > 175) this.recycle(w, cam, 90);
      if (w.stop > 0) continue;
      const look = (a: number, d: number) => this.free(w.x + Math.sin(a) * d, w.z + Math.cos(a) * d);
      if (!look(w.yaw, 1.6) || !look(w.yaw, 0.8)) {
        const s = w.ph % 2 > 1 ? 1 : -1;
        for (const o of [0.5, -0.5, 1, -1, 1.57, -1.57, 2.4, 3.14]) if (look(w.yaw + o * s, 1.8)) {
          w.yaw += o * s;
          break;
        }
      } else w.yaw += Math.sin(w.ph * 0.13 + w.v0 * 40) * 0.05;
    }
    this.meshes.forEach((m, mi) => {
      const list = m.userData.list as Walker[];
      const a = this.attr[mi][0];
      list.forEach((w, i) => {
        w.v = damp(w.v, w.stop > 0 ? 0 : w.v0, 3, dt);
        const nx = w.x + Math.sin(w.yaw) * w.v * dt;
        const nz = w.z + Math.cos(w.yaw) * w.v * dt;
        if (w.stop <= 0 && this.free(nx, nz)) {
          w.x = nx;
          w.z = nz;
        }
        w.y = damp(w.y, this.world.terrain.height(w.x, w.z), 10, dt);
        w.ph += w.v * dt * 4.6;
        const far = Math.hypot(w.x - cam.x, w.z - cam.z) > 240;
        this.M.compose(new THREE.Vector3(w.x, far ? -500 : w.y, w.z), this.Q.setFromAxisAngle(this.Y, w.yaw), new THREE.Vector3(w.s, w.s, w.s));
        m.setMatrixAt(i, this.M);
        a.setXY(i, w.ph, w.v / w.v0);
      });
      a.needsUpdate = m.instanceMatrix.needsUpdate = true;
    });
  }
}
