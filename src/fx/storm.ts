import * as THREE from 'three';
import { GLSL_COMMON, U } from '../render/shared';
import { Rng } from '../core/math';
import { Strip } from './ribbon';
import type { Clouds } from '../render/clouds';

/** Şimşek: bulut içi ışıma, dallanan yıldırım, gecikmeli gök gürültüsü. */
export class Storm {
  readonly root = new THREE.Group();
  private bolts: Strip[] = [];
  private uB = { value: 0 };
  private t = 3;
  private seq: { at: number; k: number }[] = [];
  private flash = 0;
  private r = new Rng(91);
  onThunder: (delay: number, near: number) => void = () => {};
  /** Oyuncuya göre şimşek sıklığı çarpanı, 0 = kapalı */
  rate = 0;
  constructor() {
    for (let i = 0; i < 4; i++) {
      const s = new Strip(26, `uniform float uB; void main(){ float e=exp(-abs(vU.x)*2.4); float core=smoothstep(0.24,0.0,abs(vU.x)); gl_FragColor=vec4((vec3(0.55,0.66,1.0)*e*0.9+vec3(1.0)*core*3.5)*vA*uB,0.0); }`, { uB: this.uB }, i ? 1.1 : 2.4);
      s.mesh.visible = false;
      this.bolts.push(s);
      this.root.add(s.mesh);
    }
  }
  /** Belirli bir noktaya düşen yıldırım */
  strikeAt(x: number, z: number, cam: THREE.Vector3, clouds: Clouds | null, cloudBase = 300) {
    this.strike(cam, clouds, Math.max(30, Math.hypot(x - cam.x, z - cam.z)), cloudBase, Math.atan2(z - cam.z, x - cam.x));
  }
  /** Yıldırımsız, bulutun içinden vuran ışıma */
  glow(p: THREE.Vector3, k: number, cam: THREE.Vector3, clouds: Clouds | null) {
    clouds?.setFlashPos(p);
    U.uFlashDir.value.copy(p).sub(cam).normalize();
    for (const b of this.bolts) b.mesh.visible = false;
    this.seq = [{ at: 0, k: 0.5 * k }, { at: 0.11, k }, { at: 0.33, k: 0.45 * k }, { at: 0.47, k: 0.7 * k }];
    this.onThunder(Math.min(3.2, p.distanceTo(cam) / 340), k * 0.35);
  }
  strike(cam: THREE.Vector3, clouds: Clouds | null, dist = 0, cloudBase = 300, angle?: number) {
    const r = this.r;
    const d = dist || r.range(260, 1100);
    const a = angle ?? r.range(0, 6.28);
    const top = new THREE.Vector3(cam.x + Math.cos(a) * d, cloudBase + 60, cam.z + Math.sin(a) * d);
    clouds?.setFlashPos(top.clone().setY(cloudBase + 160));
    U.uFlashDir.value.copy(top).sub(cam).setY(top.y * 0.9).normalize();
    const real = r.chance(0.7) || dist > 0;
    const main: THREE.Vector3[] = [];
    let p = top.clone();
    for (let i = 0; i < 14; i++) {
      main.push(p.clone());
      p = p.clone().add(new THREE.Vector3(r.gauss() * 22, -(cloudBase + 100) / 13, r.gauss() * 22));
    }
    this.bolts.forEach((b, i) => {
      b.mesh.visible = real;
      if (!real) return;
      if (i === 0) b.curve(main, () => 1);
      else {
        const s = r.int(2, 8);
        const q = [main[s].clone()];
        for (let k = 0; k < 6; k++) q.push(q[k].clone().add(new THREE.Vector3(r.gauss() * 26 + (i - 2) * 9, -r.range(8, 26), r.gauss() * 26)));
        b.curve(q, (u) => (1 - u) * 0.6);
      }
    });
    const k = Math.min(1, 420 / d);
    this.seq = [{ at: 0, k: 1.0 * k }, { at: 0.09, k: 0.25 * k }, { at: 0.14, k: 1.25 * k }, { at: 0.3, k: 0.7 * k }];
    this.onThunder(Math.min(3.2, d / 340), k);
  }
  update(dt: number, cam: THREE.Vector3, clouds: Clouds | null, cloudBase: number) {
    if (this.rate > 0) {
      this.t -= dt * this.rate;
      if (this.t <= 0) {
        this.t = this.r.range(3.2, 9);
        this.strike(cam, clouds, 0, cloudBase);
      }
    }
    for (const s of this.seq) s.at -= dt;
    while (this.seq.length && this.seq[0].at <= 0) this.flash = Math.max(this.flash, this.seq.shift()!.k);
    this.flash *= Math.exp(-dt * 7.5);
    if (this.flash < 0.004) this.flash = 0;
    U.uFlash.value = this.flash * 0.16;
    this.uB.value = this.flash * 1.6;
    if (this.flash === 0) for (const b of this.bolts) b.mesh.visible = false;
  }
}
void GLSL_COMMON;
