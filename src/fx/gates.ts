import * as THREE from 'three';
import { GLSL_COMMON, U, asFx } from '../render/shared';
import { Strip } from './ribbon';
import type { Particles } from './particles';

/** Havada asılı ışık halkası: ince altın tel ve etrafında dönen zerreler. İçinden geçilince çözülür. */
export class Gate {
  readonly root = new THREE.Group();
  passed = false;
  private mat: THREE.ShaderMaterial;
  private k = 0;
  private out = 0;
  private prev = NaN;
  readonly n: THREE.Vector3;
  constructor(readonly p: THREE.Vector3, dir: THREE.Vector3, readonly r = 4, color: [number, number, number] = [1.0, 0.62, 0.22]) {
    this.n = dir.clone().normalize();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uK: { value: 0 }, uOut: { value: 0 }, uC: { value: new THREE.Color(...color) }, uActive: { value: 1 } },
      vertexShader: `uniform float uOut; varying vec2 vQ; varying vec3 vW; void main(){ vQ=position.xy; vec4 w=modelMatrix*vec4(position.xy*(1.0+uOut*0.35),0.0,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `${GLSL_COMMON} varying vec2 vQ; varying vec3 vW; uniform float uK,uOut,uActive; uniform vec3 uC;
        void main(){ float r=length(vQ); float a=atan(vQ.y,vQ.x); float px=fwidth(r)+0.0005;
          float n=texture2D(uNoise,vec2(a*0.32,uTime*0.05)).r; float R=0.80+(n-0.5)*0.05;
          float ln=smoothstep(px*2.2+0.012,0.0,abs(r-R)); float halo=exp(-abs(r-R)*16.0)*0.22; float R2=0.80-(n-0.5)*0.09; float ln2=smoothstep(px*2.0+0.006,0.0,abs(r-R2))*0.5;
          float th=a*9.549+uTime*0.5; float cell=floor(th*4.0); float h=fract(sin(cell*91.7)*4375.5); vec2 q=vec2((fract(th*4.0)-0.5)*0.032,r-R-(h-0.5)*0.30*(1.0+uOut*3.0)); float mt=smoothstep(0.012,0.0,length(q))*(0.5+0.5*sin(uTime*3.0+h*40.0));
          float br=0.65+0.35*sin(a*3.0-uTime*2.0); float v=(ln*br+halo+ln2+mt*1.4)*uK*(1.0-uOut); float far=length(cameraPosition-vW); v*=smoothstep(1.0,5.0,far);
          gl_FragColor=vec4(uC*v*3.2/max(uSunColor.g*0.10+0.05,0.12)*mix(0.35,1.0,uActive)*0.35,v*0.12); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const m = asFx(new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), this.mat));
    m.renderOrder = 18;
    this.root.add(m);
    this.root.position.copy(p);
    this.root.scale.setScalar(r / 0.8);
    this.root.lookAt(p.clone().add(this.n));
  }
  set active(v: boolean) {
    this.mat.uniforms.uActive.value = v ? 1 : 0;
  }
  /** Kuş bu karede halkadan geçtiyse true (iki yönden de). */
  test(b: THREE.Vector3): boolean {
    const d = b.clone().sub(this.p);
    const s = d.dot(this.n);
    const was = this.prev;
    this.prev = s;
    if (this.passed || Number.isNaN(was) || Math.sign(was) === Math.sign(s) || Math.abs(s - was) > 8) return false;
    return d.addScaledVector(this.n, -s).length() < this.r * 1.12;
  }
  onPass: () => void = () => {};
  pass(fx: Particles, color: [number, number, number] = [1.0, 0.62, 0.25]) {
    this.passed = true;
    this.onPass();
    const u = new THREE.Vector3(0, 1, 0).cross(this.n).normalize();
    const v = this.n.clone().cross(u);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const o = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      fx.emit({ kind: 'spark', p: this.p.clone().addScaledVector(o, this.r), v: o.multiplyScalar(2.2), vel: 0.8, life: 1.1, size: 0.09, color, glow: 1.6, drag: 1.6, n: 1 });
    }
  }
  update(dt: number, exposure: number) {
    this.k = Math.min(1, this.k + dt * 1.6);
    if (this.passed) this.out = Math.min(1, this.out + dt * 2.4);
    this.mat.uniforms.uK.value = this.k / Math.max(1, exposure * 0.7);
    this.mat.uniforms.uOut.value = this.out;
    return this.out < 1;
  }
}

/** Rüzgâr koridorunun görünür hali: akan ince ipler. */
export class Stream {
  readonly root = new THREE.Group();
  private s: Strip[] = [];
  readonly uK = { value: 1 };
  constructor(readonly pts: THREE.Vector3[], readonly r: number, tint: [number, number, number] = [1, 1, 1], threads = 7) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const N = Math.min(120, Math.max(24, Math.round(curve.getLength() / 5)));
    const L = curve.getLength();
    for (let i = 0; i < threads; i++) {
      const a0 = (i / threads) * 6.28;
      const rr = r * (0.3 + 0.5 * ((i * 0.618) % 1));
      const p: THREE.Vector3[] = [];
      for (let k = 0; k <= N; k++) {
        const u = k / N;
        const c = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        const x = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
        const y = new THREE.Vector3().crossVectors(x, t);
        const a = a0 + (u * L) / (r * 3.4);
        p.push(c.addScaledVector(x, Math.cos(a) * rr).addScaledVector(y, Math.sin(a) * rr));
      }
      const s = new Strip(N + 1, `uniform vec3 uC; uniform float uL,uPh,uKs; void main(){ float x=vU.y*uL/26.0-uTime*1.1+uPh; float d=fract(x); float seg=smoothstep(0.0,0.6,d)*smoothstep(1.0,0.86,d); float e=smoothstep(1.0,0.0,abs(vU.x)); float a=seg*e*vA*uKs; vec3 c=(uSunColor*0.22+skyRadiance(vec3(0.0,1.0,0.0),4.0)*2.4)*uC; gl_FragColor=vec4(c*a*0.6,a*0.25); }`, { uC: { value: new THREE.Color(...tint) }, uL: { value: L }, uPh: { value: (i * 0.37) % 1 }, uKs: this.uK }, 0.045);
      s.curve(p, (u) => Math.min(1, u * 8) * Math.min(1, (1 - u) * 8));
      s.mesh.renderOrder = 19;
      this.s.push(s);
      this.root.add(s.mesh);
    }
  }
}

/** Hedefe uzanan "ses teli": sazın telleri gibi titreşen altın ip. */
export class Thread {
  readonly strip: Strip;
  private k = 0;
  private uK = { value: 0 };
  target: THREE.Vector3 | null = null;
  private last = new THREE.Vector3();
  constructor() {
    this.strip = new Strip(48, `uniform float uKt; void main(){ float e=smoothstep(1.0,0.0,abs(vU.x)); float run=0.35+0.65*smoothstep(0.75,1.0,fract(vU.y*2.2-uTime*0.75)); float a=e*vA*uKt*run; gl_FragColor=vec4(vec3(1.0,0.60,0.22)*a*2.2*(0.35+uSunColor.g*0.07),a*0.2); }`, { uKt: this.uK }, 0.022);
  }
  update(from: THREE.Vector3, dir: THREE.Vector3, time: number, dt: number, exposure: number) {
    if (this.target) this.last.copy(this.target);
    const d = this.last.distanceTo(from);
    this.k += ((this.target && d > 26 ? 1 : 0) - this.k) * (1 - Math.exp(-3 * dt));
    this.strip.mesh.visible = this.k > 0.01;
    if (!this.strip.mesh.visible) return;
    this.uK.value = this.k / Math.max(1, exposure * 0.8);
    const to = this.last;
    const L = Math.min(d, 46);
    const u = to.clone().sub(from).normalize();
    const a = from.clone().addScaledVector(dir, 2.2).add(new THREE.Vector3(0, -0.35, 0));
    const c = from.clone().addScaledVector(dir, 9).addScaledVector(u, 5);
    const b = from.clone().addScaledVector(u, L);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const p = a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(c, 2 * t * (1 - t)).addScaledVector(b, t * t);
      const w = Math.sin(t * 21 - time * 9) * 0.10 * Math.sin(t * Math.PI) + Math.sin(t * 7 + time * 3) * 0.18 * t;
      p.y += w;
      pts.push(p);
    }
    this.strip.curve(pts, (t) => Math.min(1, t * 5) * (1 - t) ** 0.8, (t) => 0.6 + t * 1.6);
  }
}
