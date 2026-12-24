import * as THREE from 'three';
import { GLSL_COMMON, U, asFx } from '../render/shared';

interface FireSpot { p: THREE.Vector3; s: number; k: number; on: boolean; lit: number }

/**
 * Ateşler (burç meşaleleri, kandiller) ve en yakınlarına bağlanan küçük bir nokta ışık havuzu.
 * Işık sayısı sabittir; böylece gölgelendiriciler oyun ortasında yeniden derlenmez.
 */
export class Fires {
  readonly root = new THREE.Group();
  readonly spots: FireSpot[] = [];
  /** Çevresindekilerin gölgesini düşüren ateş ve o gövdelerin sayısı */
  ana: FireSpot | null = null;
  golge = 0;
  private lights: THREE.PointLight[] = [];
  private mesh: THREE.Mesh;
  private a: THREE.InstancedBufferAttribute;
  private halo: THREE.Mesh;
  private hAttr: THREE.InstancedBufferAttribute;
  constructor(private max = 120, lights = 3) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.a);
    g.instanceCount = 0;
    const base = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const m = new THREE.ShaderMaterial({
      ...base,
      uniforms: { ...U, uE: { value: 1 } },
      vertexShader: `attribute vec4 aP; varying vec2 vQ; varying float vS; varying vec3 vW; uniform vec4 uWind; uniform float uTime; void main(){ vQ=vec2(position.x,position.y); vS=fract(aP.x*0.37+aP.z*0.71); vec3 r=normalize(vec3(viewMatrix[0][0],0.0,viewMatrix[2][0])); float h=position.y; vec3 p=aP.xyz+r*position.x*aP.w*0.62+vec3(0.0,h*aP.w*1.7,0.0); p.xz+=uWind.xy*uWind.z*h*h*aP.w*0.42; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragmentShader: `${GLSL_COMMON} varying vec2 vQ; varying float vS; varying vec3 vW; uniform float uE; void main(){ float t=uTime*1.25+vS*40.0; vec2 q=vQ; float n=texture2D(uNoise,vec2(q.x*0.16+vS,q.y*0.16-t*0.22)).r*0.6+texture2D(uNoise,vec2(q.x*0.36-vS,q.y*0.30-t*0.42)).g*0.4;
        float x=q.x+(n-0.5)*0.95*q.y; float w=0.62*pow(1.0-q.y,0.62)*smoothstep(-0.05,0.16,q.y); float d=w-abs(x)-(1.0-n)*0.42*q.y; float a=smoothstep(0.0,0.17,d); float hot=smoothstep(0.05,0.40,d)*(1.0-q.y*0.75);
        vec3 c=mix(vec3(1.0,0.16,0.015),vec3(1.0,0.62,0.16),hot); c=mix(c,vec3(1.0,0.93,0.62),smoothstep(0.65,1.0,hot)); c*=a*(1.6+3.6*hot)*uE; float ft=fogTrans(cameraPosition,vW); gl_FragColor=vec4(c*mix(0.35,1.0,ft),a*0.35); }`,
    });
    this.mesh = asFx(new THREE.Mesh(g, m), true);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 17;
    const hg = new THREE.InstancedBufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    hg.setIndex([0, 1, 2, 0, 2, 3]);
    this.hAttr = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.hAttr.setUsage(THREE.DynamicDrawUsage);
    hg.setAttribute('aP', this.hAttr);
    hg.instanceCount = 0;
    // hale yakında çanağın ardında durur ki kenarını kesmesin; uzakta öne geçer, mazgalların üstüne taşar
    this.halo = asFx(new THREE.Mesh(
      hg,
      new THREE.ShaderMaterial({
        ...base,
        uniforms: { ...U, uE: (m.uniforms as Record<string, THREE.IUniform>).uE },
        vertexShader: `attribute vec4 aP; varying vec2 vQ; varying vec3 vW; varying float vF; uniform float uTime; void main(){ vQ=position.xy; vec4 mv=viewMatrix*vec4(aP.xyz,1.0); float d=-mv.z; mv.xy+=position.xy*aP.w*(2.2+min(d*0.022,9.0)); mv.xyz*=1.0+mix(1.15/max(d,1.0),-0.015,smoothstep(14.0,60.0,d)); vW=aP.xyz; vF=0.85+0.15*sin(uTime*11.0+aP.x)*sin(uTime*7.3+aP.z); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `${GLSL_COMMON} varying vec2 vQ; varying vec3 vW; varying float vF; uniform float uE; void main(){ float r=length(vQ); float a=pow(max(0.0,1.0-r),2.6); float ft=fogTrans(cameraPosition,vW); vec3 c=vec3(1.0,0.36,0.08)*a*vF*0.42*uE*mix(0.25,1.0,ft); gl_FragColor=vec4(c,0.0); }`,
      }),
    ));
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 16;
    this.root.add(this.halo, this.mesh);
    for (let i = 0; i < lights; i++) {
      const l = new THREE.PointLight(0xffad66, 0, 38, 1.7);
      l.layers.enableAll();
      this.lights.push(l);
      this.root.add(l);
    }
  }
  add(p: THREE.Vector3, s = 1, on = true): FireSpot {
    const f = { p: p.clone(), s, k: on ? 1 : 0, on, lit: on ? 1 : 0 };
    this.spots.push(f);
    return f;
  }
  get uE() {
    return (this.mesh.material as THREE.ShaderMaterial).uniforms.uE;
  }
  clear() {
    this.spots.length = 0;
    this.ana = null;
    U.uAtes.value.w = 0;
  }
  update(cam: THREE.Vector3, dt: number, exposure: number, time: number) {
    let n = 0;
    const near: { d: number; f: FireSpot }[] = [];
    for (const f of this.spots) {
      f.k += ((f.on ? 1 : 0) - f.k) * (1 - Math.exp(-2.4 * dt));
      if (f.k < 0.02 || n >= this.max) continue;
      const s = f.s * f.k;
      this.a.setXYZW(n, f.p.x, f.p.y, f.p.z, s);
      this.hAttr.setXYZW(n, f.p.x, f.p.y + s * 0.7, f.p.z, s);
      n++;
      near.push({ d: f.p.distanceToSquared(cam), f });
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    (this.halo.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.mesh.visible = this.halo.visible = n > 0;
    this.a.needsUpdate = this.hAttr.needsUpdate = true;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uE.value = 2.4 / Math.max(0.8, exposure);
    near.sort((a, b) => a.d - b.d);
    this.lights.forEach((l, i) => {
      const c = near[i];
      if (!c || c.d > 220 * 220) {
        l.intensity = 0;
        return;
      }
      l.position.copy(c.f.p);
      l.position.y += c.f.s * 1.2;
      if (c.f === this.ana) {
        // alev yalpaladıkça gölgeler de oynar
        l.position.x += 0.06 * (Math.sin(time * 6.1) + Math.sin(time * 9.7 + 1.3));
        l.position.z += 0.06 * (Math.sin(time * 5.3 + 2) + Math.sin(time * 11.1));
        U.uAtes.value.set(l.position.x, l.position.y, l.position.z, this.golge);
        U.uAtesY.value = c.f.p.y + 0.4;
      }
      const fl = 0.82 + 0.18 * Math.sin(time * 13 + i * 9) * Math.sin(time * 7.7 + i);
      l.intensity = (c.f.s * c.f.k * fl * 260) / Math.max(1, exposure);
      l.distance = 20 + c.f.s * 16;
    });
  }
}

/** Gece yanan kandil ve sokak fenerlerinin haleleri. Yer değiştirmez, tek çizim. */
export class Lamps {
  readonly mesh: THREE.Mesh;
  constructor(pts: THREE.Vector3[], uE: THREE.IUniform) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(pts.flatMap((p, i) => [p.x, p.y, p.z, 0.75 + ((i * 0.618) % 1) * 0.5])), 4));
    g.instanceCount = pts.length;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { ...U, uE },
      vertexShader: `attribute vec4 aP; varying vec2 vQ; varying vec3 vW; varying float vF; uniform float uTime; uniform float uNight; void main(){ vQ=position.xy; vec4 mv=viewMatrix*vec4(aP.xyz,1.0); float d=-mv.z; mv.xy+=position.xy*aP.w*(0.8+min(d*0.010,3.2)); mv.xyz*=0.99; vW=aP.xyz; vF=(0.9+0.1*sin(uTime*6.0+aP.x))*smoothstep(0.3,0.9,uNight); gl_Position=vF>0.001?projectionMatrix*mv:vec4(2.0,2.0,2.0,1.0); }`,
      fragmentShader: `${GLSL_COMMON} varying vec2 vQ; varying vec3 vW; varying float vF; uniform float uE; void main(){ float r=length(vQ); float a=pow(max(0.0,1.0-r),3.0)+0.8*exp(-r*r*90.0); float ft=fogTrans(cameraPosition,vW); gl_FragColor=vec4(vec3(1.0,0.52,0.18)*a*vF*0.30*uE*ft,0.0); }`,
    });
    this.mesh = asFx(new THREE.Mesh(g, m), true);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
  }
  /** Tek fenerli haleyi taşır (kelek). */
  move(p: THREE.Vector3) {
    const a = this.mesh.geometry.attributes.aP as THREE.InstancedBufferAttribute;
    a.setXYZ(0, p.x, p.y, p.z);
    a.needsUpdate = true;
  }
}
