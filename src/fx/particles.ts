import * as THREE from 'three';
import { GLSL_COMMON, U, asFx } from '../render/shared';
import { Rng } from '../core/math';

export type PKind = 'dot' | 'feather' | 'spark' | 'leaf' | 'drop' | 'smoke' | 'cop';
const KIND: Record<PKind, number> = { dot: 0, feather: 1, spark: 2, leaf: 3, drop: 4, smoke: 5, cop: 6 };
export interface Emit {
  kind: PKind;
  p: THREE.Vector3;
  v?: THREE.Vector3;
  n?: number;
  spread?: number;
  vel?: number;
  life?: number;
  size?: number;
  color?: [number, number, number];
  gravity?: number;
  drag?: number;
  glow?: number;
}

/** Tek havuzdan çizilen parçacıklar: tüy, kıvılcım, su zerresi, yaprak, duman. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private max: number;
  private n = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private c: THREE.InstancedBufferAttribute;
  private life: Float32Array;
  private phys: Float32Array;
  private rng = new Rng(5);
  constructor(max = 1400) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max * 2);
    this.phys = new Float32Array(max * 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // konum, boyut
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // renk, tür
    this.c = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // yaş, dönüş, parıltı, tohum
    for (const [k, v] of [['aA', this.a], ['aB', this.b], ['aC', this.c]] as const) {
      v.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, v);
    }
    const m = new THREE.ShaderMaterial({
      uniforms: { ...U },
      vertexShader: `attribute vec4 aA,aB,aC; varying vec2 vQ; varying vec4 vB,vC; varying vec3 vW; void main(){ vQ=position.xy; vB=aB; vC=aC; float s=sin(aC.y),c=cos(aC.y); vec2 q=mat2(c,s,-s,c)*position.xy; if(aB.w>0.5&&aB.w<1.5||aB.w>2.5&&aB.w<3.5) q.x*=0.35+0.65*abs(sin(aC.x*7.0+aC.w*9.0)); vec4 mv=viewMatrix*vec4(aA.xyz,1.0); mv.xy+=q*aA.w; vW=aA.xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `${GLSL_COMMON} varying vec2 vQ; varying vec4 vB,vC; varying vec3 vW;
        void main(){ float r=length(vQ); float k=vB.w; float t=vC.x; float fade=smoothstep(0.0,0.08,t)*(1.0-smoothstep(0.6,1.0,t)); float a=0.0; vec3 c=vB.rgb;
          vec3 L=uSunColor*0.24+skyRadiance(vec3(0.0,1.0,0.0),4.0)*1.8+uFlash*vec3(0.5,0.6,0.9);
          if(k<0.5){ a=smoothstep(1.0,0.0,r); a*=a; }
          else if(k<1.5){ float x=vQ.x+0.25*vQ.y*vQ.y; float w=0.30*sqrt(max(0.0,1.0-vQ.y*vQ.y)); a=smoothstep(w,w-0.12,abs(x)); c*=1.0-0.5*smoothstep(0.05,0.0,abs(x)); }
          else if(k<2.5){ a=smoothstep(1.0,0.0,r); a=a*a*a; c*=1.0+3.0*smoothstep(0.4,0.0,r); }
          else if(k<3.5){ float w=0.55*(1.0-vQ.y*vQ.y); a=smoothstep(w,w-0.08,abs(vQ.x)); c*=0.8+0.3*vQ.y; }
          else if(k<4.5){ a=smoothstep(1.0,0.55,r)*0.5+0.5*smoothstep(0.5,0.0,r); }
          else if(k>5.5){ float x=vQ.x+0.13*vQ.y*vQ.y-0.05+0.05*sin(vQ.y*4.0+vC.w*6.0), w=0.13*(1.0-0.8*vQ.y*vQ.y); a=smoothstep(w,w-0.07,abs(x)); c*=0.72+0.5*smoothstep(-0.1,0.1,x)+0.15*vQ.y; } // kuru yaprak şeridi
          else { float n=texture2D(uNoise,vQ*0.18+vC.w).r; a=smoothstep(1.0,0.1,r+(n-0.5)*0.9)*0.35; }
          a*=fade; if(a<0.004) discard; vec3 col=c*mix(L,vec3(1.0),step(0.001,vC.z))*(1.0+vC.z); float ad=vC.z>0.001?0.15:1.0; col=mix(col,aerial(col,cameraPosition,vW),1.0-step(0.001,vC.z)); gl_FragColor=vec4(col*a,a*ad); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = asFx(new THREE.Mesh(g, m));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 22;
  }
  emit(o: Emit) {
    const r = this.rng;
    for (let k = 0; k < (o.n ?? 1); k++) {
      const i = this.n < this.max ? this.n++ : Math.floor(r.next() * this.max);
      const s = o.spread ?? 0;
      const v = o.vel ?? 0;
      this.pos.set([o.p.x + r.gauss() * s, o.p.y + r.gauss() * s, o.p.z + r.gauss() * s], i * 3);
      this.vel.set([(o.v?.x ?? 0) + r.gauss() * v, (o.v?.y ?? 0) + r.gauss() * v, (o.v?.z ?? 0) + r.gauss() * v], i * 3);
      this.life.set([0, (o.life ?? 1.5) * r.range(0.7, 1.3)], i * 2);
      this.phys.set([o.gravity ?? 0, o.drag ?? 1], i * 2);
      this.a.setW(i, (o.size ?? 0.05) * r.range(0.7, 1.35));
      const c = o.color ?? [1, 1, 1];
      this.b.setXYZW(i, c[0], c[1], c[2], KIND[o.kind]);
      this.c.setXYZW(i, 0, r.range(0, 6.28), o.glow ?? 0, r.next());
    }
  }
  clear() {
    this.n = 0;
  }
  update(dt: number) {
    const w = U.uWind.value;
    for (let i = 0; i < this.n; i++) {
      const L = i * 2;
      this.life[L] += dt;
      const t = this.life[L] / this.life[L + 1];
      if (t >= 1) {
        const j = --this.n;
        if (j !== i) {
          this.pos.copyWithin(i * 3, j * 3, j * 3 + 3);
          this.vel.copyWithin(i * 3, j * 3, j * 3 + 3);
          this.life.copyWithin(i * 2, j * 2, j * 2 + 2);
          this.phys.copyWithin(i * 2, j * 2, j * 2 + 2);
          for (const b of [this.a, this.b, this.c]) (b.array as Float32Array).copyWithin(i * 4, j * 4, j * 4 + 4);
        }
        i--;
        continue;
      }
      const p = i * 3;
      const k = this.b.getW(i);
      const dr = Math.exp(-this.phys[L + 1] * dt);
      const light = k === 1 || k === 3 || k === 0 || k >= 5 ? 1 : 0;
      this.vel[p] = this.vel[p] * dr + w.x * w.z * light * 1.4 * dt;
      this.vel[p + 1] = this.vel[p + 1] * dr - this.phys[L] * dt;
      this.vel[p + 2] = this.vel[p + 2] * dr + w.y * w.z * light * 1.4 * dt;
      const sway = k === 1 || k === 3 || k === 6 ? Math.sin(this.life[L] * 5 + i) * 0.5 : 0;
      this.pos[p] += (this.vel[p] + sway) * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += (this.vel[p + 2] + sway * 0.6) * dt;
      this.a.setXYZ(i, this.pos[p], this.pos[p + 1], this.pos[p + 2]);
      this.c.setX(i, t);
      if (light) this.c.setY(i, this.c.getY(i) + dt * (k === 5 ? 0.2 : 1.6));
      if (k === 5) this.a.setW(i, this.a.getW(i) * (1 + dt * 0.35));
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}
