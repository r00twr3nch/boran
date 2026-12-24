import * as THREE from 'three';
import { GLSL_COMMON, U, asFx } from '../render/shared';

const VERT = /* glsl */ `
attribute vec3 aPrev; attribute vec3 aNext; attribute vec4 aD; // yan, u, alfa, genişlik
varying vec2 vU; varying float vA; varying vec3 vW;
uniform float uWidth;
void main(){
  vec3 t=normalize(aNext-aPrev+vec3(1e-5)); vec3 v=normalize(cameraPosition-position); vec3 s=normalize(cross(t,v));
  vec3 p=position+s*aD.x*aD.w*uWidth; vU=vec2(aD.x,aD.y); vA=aD.z; vW=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
}`;

/** Kameraya dönük şerit: uç izleri, rüzgâr koridorları, ses teli. */
export class Strip {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private a: Record<'position' | 'aPrev' | 'aNext' | 'aD', THREE.BufferAttribute>;
  constructor(readonly n: number, frag: string, uniforms: Record<string, THREE.IUniform> = {}, width = 0.02) {
    const g = new THREE.BufferGeometry();
    const mk = (s: number) => {
      const b = new THREE.BufferAttribute(new Float32Array(n * 2 * s), s);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.a = { position: mk(3), aPrev: mk(3), aNext: mk(3), aD: mk(4) };
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, v);
    const idx: number[] = [];
    for (let i = 1; i < n; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: `${GLSL_COMMON} varying vec2 vU; varying float vA; varying vec3 vW; ${frag}`,
      uniforms: { ...U, uWidth: { value: width }, ...uniforms },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = asFx(new THREE.Mesh(g, this.mat));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.matrixAutoUpdate = false;
  }
  set(i: number, p: THREE.Vector3, prev: THREE.Vector3, next: THREE.Vector3, u: number, alpha: number, w: number) {
    for (const s of [0, 1]) {
      const k = i * 2 + s;
      this.a.position.setXYZ(k, p.x, p.y, p.z);
      this.a.aPrev.setXYZ(k, prev.x, prev.y, prev.z);
      this.a.aNext.setXYZ(k, next.x, next.y, next.z);
      this.a.aD.setXYZW(k, s * 2 - 1, u, alpha, w);
    }
  }
  /** Eğriyi noktalarla doldurur. */
  curve(pts: THREE.Vector3[], alpha: (u: number) => number, width: (u: number) => number = () => 1) {
    const L = pts.length - 1;
    for (let i = 0; i < this.n; i++) {
      const u = i / (this.n - 1);
      const f = Math.min(L - 1e-4, u * L);
      const k = Math.floor(f);
      const p = pts[k].clone().lerp(pts[k + 1], f - k);
      this.set(i, p, pts[Math.max(0, k)], pts[Math.min(L, k + 1)], u, alpha(u), width(u));
    }
    this.flush();
  }
  flush() {
    for (const b of Object.values(this.a)) b.needsUpdate = true;
  }
}

const ARA = 1 / 60;

/** Kanat ucunun ardında bıraktığı buğu. Noktalar süreyle bırakılıp yaşla söner, araları eğriyle doldurulur: izin boyu ve biçimi kare hızına bağlı değildir. */
export class Trail {
  readonly strip: Strip;
  private pts: THREE.Vector3[] = [];
  private al: number[] = [];
  private yas: number[] = [];
  private q: THREE.Vector3[];
  constructor(private n = 40, width = 0.0042, private omur = 0.66) {
    this.q = Array.from({ length: n * 2 - 1 }, () => new THREE.Vector3());
    this.strip = new Strip(this.q.length, `void main(){ float e=1.0-abs(vU.x); float a=vA*smoothstep(0.0,0.7,e)*pow(1.0-vU.y,1.4); vec3 c=(uSunColor*0.10+skyRadiance(vec3(0.0,1.0,0.0),4.0)*1.6); a*=0.5*smoothstep(1.1,3.4,length(vW-cameraPosition)); gl_FragColor=vec4(c*a,a*0.5); }`, {}, width);
  }
  push(p: THREE.Vector3, a: number, dt: number) {
    const { pts, al, yas, q } = this;
    if (pts.length && pts[0].distanceToSquared(p) > 400) this.reset();
    for (let i = 0; i < yas.length; i++) yas[i] += dt;
    // son bırakılan nokta henüz tazeyse baş, kanatla birlikte taşınır
    if (pts.length > 1 && yas[1] < ARA * 0.98) pts[0].copy(p);
    else {
      pts.unshift(p.clone());
      al.unshift(a);
      yas.unshift(0);
    }
    al[0] = a;
    yas[0] = 0;
    while (pts.length > this.n || (pts.length > 2 && yas[pts.length - 2] > this.omur)) {
      pts.pop();
      al.pop();
      yas.pop();
    }
    const L = pts.length - 1;
    const P = (i: number) => pts[Math.max(0, Math.min(L, i))];
    for (let i = 0; i <= L * 2; i++) {
      const k = i >> 1;
      if (i & 1) q[i].copy(P(k)).add(P(k + 1)).multiplyScalar(9 / 16).addScaledVector(P(k - 1), -1 / 16).addScaledVector(P(k + 2), -1 / 16);
      else q[i].copy(P(k));
    }
    for (let i = 0; i < q.length; i++) {
      const k = Math.min(i, L * 2);
      const [m, o] = [k >> 1, (k + 1) >> 1];
      const u = Math.min(1, (yas[m] + yas[o]) / 2 / this.omur);
      this.strip.set(i, q[k], q[Math.max(0, k - 1)], q[Math.min(L * 2, k + 1)], u, i <= L * 2 ? (al[m] + al[o]) / 2 : 0, 1 + u * 3.5);
    }
    this.strip.flush();
  }
  reset() {
    this.pts.length = this.al.length = this.yas.length = 0;
  }
}
