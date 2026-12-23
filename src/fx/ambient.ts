import * as THREE from 'three';
import { GLSL_COMMON, U, asFx } from '../render/shared';
import { Rng } from '../core/math';

function cloud(count: number, box: number, vert: string, frag: string, uniforms: Record<string, THREE.IUniform>) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = new Rng(77);
  const a = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) a.set([r.next() * box, r.next() * box, r.next() * box, r.next()], i * 4);
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, ...uniforms },
    vertexShader: `attribute vec4 aR; varying vec2 vQ; varying float vA; varying float vR; uniform float uTime; uniform vec4 uWind; uniform float uK; uniform vec3 uMove; uniform vec3 uCamV; const float B=${box.toFixed(1)}; vec3 wrap(vec3 p){ return cameraPosition+mod(p-cameraPosition+B*0.5,B)-B*0.5; } void main(){ vQ=position.xy; vR=aR.w; ${vert} }`,
    fragmentShader: `${GLSL_COMMON} varying vec2 vQ; varying float vA; varying float vR; uniform float uK; void main(){ ${frag} }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = asFx(new THREE.Mesh(g, m));
  mesh.frustumCulled = false;
  mesh.renderOrder = 21;
  return { mesh, m };
}

/** Havada asılı toz/polen (hız duygusu verir) ve yağmur. İkisi de kameranın etrafına sarılan kutularda. */
export class Ambient {
  readonly root = new THREE.Group();
  private dust;
  private rain;
  private rk = { value: 0 };
  private dk = { value: 1 };
  private camV = { value: new THREE.Vector3() };
  private drift = { value: new THREE.Vector3() };
  private prev = new THREE.Vector3();
  constructor(dust: number, rain: number) {
    this.dust = cloud(
      dust, 36,
      `vec3 p=wrap(aR.xyz+uMove*(0.6+0.8*aR.w)+vec3(sin(uTime*0.7+aR.w*40.0),sin(uTime*0.5+aR.w*90.0)*0.7,cos(uTime*0.6+aR.w*60.0))*0.5); vec3 d=p-cameraPosition; float l=length(d);
       vA=smoothstep(18.0,9.0,l)*smoothstep(0.6,2.2,l)*uK; vec3 v=uCamV*0.010; vec4 c0=viewMatrix*vec4(p,1.0), c1=viewMatrix*vec4(p-v,1.0); vec2 ax=c1.xy-c0.xy; float al=length(ax); vec2 n=al>1e-5?ax/al:vec2(0.0,1.0); vec2 s=vec2(-n.y,n.x); float w=0.0045+0.006*aR.w; vec4 c=mix(c0,c1,position.y); c.xy+=s*position.x*w+n*(position.y*2.0-1.0)*w; vA*=1.0/(1.0+al*7.0); gl_Position=projectionMatrix*c;`,
      `float r=abs(vQ.x); float a=smoothstep(1.0,0.0,r)*smoothstep(0.0,0.25,vQ.y)*smoothstep(1.0,0.75,vQ.y)*vA*0.8; vec3 c=uSunColor*0.16+skyRadiance(vec3(0.0,1.0,0.0),4.0); gl_FragColor=vec4(c*a,a*0.35);`,
      { uK: this.dk, uMove: this.drift, uCamV: this.camV },
    );
    this.rain = cloud(
      rain, 30,
      `float sp=17.0+7.0*aR.w; vec3 fall=vec3(uWind.x*uWind.z*2.6,-sp,uWind.y*uWind.z*2.6); vec3 p=wrap(aR.xyz+fall*uTime); float l=length(p-cameraPosition); vA=smoothstep(15.0,7.0,l)*smoothstep(0.4,1.6,l)*step(aR.w,uK)*0.9;
       vec3 v=(fall-uCamV)*0.020; vec4 c0=viewMatrix*vec4(p,1.0),c1=viewMatrix*vec4(p-v,1.0); vec2 ax=c1.xy-c0.xy; vec2 n=normalize(ax+1e-5); vec2 s=vec2(-n.y,n.x); vec4 c=mix(c0,c1,position.y); c.xy+=s*position.x*0.0042; gl_Position=projectionMatrix*c;`,
      `float a=smoothstep(1.0,0.0,abs(vQ.x))*smoothstep(0.0,0.3,vQ.y)*smoothstep(1.0,0.6,vQ.y)*vA; vec3 c=skyRadiance(vec3(0.0,1.0,0.0),4.0)*2.6+uSunColor*0.5+uFlash*vec3(0.6,0.7,1.0)*0.6; gl_FragColor=vec4(c*a*0.55,a*0.18);`,
      { uK: this.rk, uMove: this.drift, uCamV: this.camV },
    );
    this.root.add(this.dust.mesh, this.rain.mesh);
  }
  update(cam: THREE.Vector3, dt: number, rain: number, dust: number) {
    if (dt > 0) {
      const v = cam.clone().sub(this.prev).divideScalar(dt);
      if (v.length() > 120) v.set(0, 0, 0);
      this.camV.value.lerp(v, 0.35);
    }
    this.prev.copy(cam);
    const w = U.uWind.value;
    this.drift.value.x += w.x * w.z * 1.6 * dt;
    this.drift.value.z += w.y * w.z * 1.6 * dt;
    this.rk.value = rain;
    this.dk.value = dust;
    this.rain.mesh.visible = rain > 0.01;
    this.dust.mesh.visible = dust > 0.01;
  }
}
