import * as THREE from 'three';
import { GLSL_COMMON, U, asFx } from '../render/shared';

const SEG = 12;

/**
 * Baca dumanları: her biri kameraya dönen, rüzgârla eğilen bir şerit. Tek çizim; şekil köşe
 * programında, dağılma gürültüyle kesit programında hesaplanır.
 */
export class Smoke {
  readonly mesh: THREE.Mesh;
  /** 0–1: havaya göre yoğunluk */
  readonly amount = { value: 1 };
  constructor(spots: { x: number; y: number; z: number; s: number }[]) {
    const g = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      pos.push(-1, i / SEG, 0, 1, i / SEG, 0);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((s) => [s.x, s.y, s.z, s.s])), 4));
    g.instanceCount = spots.length;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...U, uK: this.amount },
      vertexShader: /* glsl */ `
        attribute vec4 aP; varying vec2 vQ; varying float vS; varying vec3 vW; varying float vF; varying float vY;
        uniform float uTime; uniform vec4 uWind;
        vec3 line(float h, float s, float z){
          float H=(8.0+7.0*s)*z; float t=uTime*0.55+s*60.0; vec2 d=normalize(uWind.xy+1e-4);
          vec3 c=vec3(0.0,H*pow(h,0.82)/(1.0+uWind.z*0.55),0.0);
          c.xz+=d*H*(0.18+0.42*uWind.z)*h*sqrt(h);
          float k=h*z; c.x+=sin(h*5.2-t*1.5+s*20.0)*0.5*k; c.z+=cos(h*4.4-t*1.25)*0.5*k;
          return c; }
        void main(){
          vQ=position.xy; vS=fract(aP.x*0.37+aP.z*0.71); float h=position.y;
          vec3 c=line(h,vS,aP.w), e=line(h+0.03,vS,aP.w); vec3 w=aP.xyz+c; vec3 T=normalize(e-c); vec3 V=cameraPosition-w; float d=length(V);
          vec3 S=cross(T,V/max(d,1e-3)); S=S/max(length(S),0.15);
          w+=S*position.x*(0.17+1.9*pow(h,0.85))*aP.w; vW=w;
          vF=smoothstep(520.0,300.0,d)*smoothstep(1.2,5.0,d)*mix(0.42,1.0,smoothstep(3.0,16.0,d)); vY=smoothstep(26.0,5.0,d);
          gl_Position=vF<=0.0?vec4(0.0,0.0,2.0,1.0):projectionMatrix*viewMatrix*vec4(w,1.0);
        }`,
      fragmentShader: /* glsl */ `${GLSL_COMMON}
        varying vec2 vQ; varying float vS; varying vec3 vW; varying float vF; varying float vY; uniform float uK;
        void main(){
          float t=uTime; float h=vQ.y; vec2 q=vec2(vQ.x*(0.05+0.10*h)+vS*7.0,h*0.42-t*0.030);
          float n=texture2D(uNoise,q).r*0.62+texture2D(uNoise,q*2.7+vec2(0.31,-t*0.021)).g*0.38;
          if(vY>0.0){ vec2 k=vec2(vQ.x*(0.16+0.34*h)+vS*3.0,h*2.3-t*0.12); k+=0.05*texture2D(uNoise,k*0.7).rg; n+=((texture2D(uNoise,k).r-0.5)*0.62+(texture2D(uNoise,k*2.6).g-0.5)*0.34)*vY; } // yakında kıvrımları seçilir
          float b=1.0-smoothstep(0.15,0.95,abs(vQ.x)+(0.5-n)*1.25*(0.35+h));
          float a=b*smoothstep(0.0,0.04,h)*pow(1.0-h,1.25)*(0.35+0.9*n)*0.85*vF*uK;
          if(a<0.003) discard;
          vec3 v=normalize(vW-cameraPosition); float mu=dot(v,uSunDir); float ph=0.10+0.34*pow(max(mu,0.0),6.0)+0.10*max(-mu,0.0);
          vec3 c=vec3(0.80,0.82,0.86)*(skyRadiance(vec3(0.0,1.0,0.0),4.0)*0.85+uSunColor*ph);
          float ft=fogTrans(cameraPosition,vW); a*=ft;
          gl_FragColor=vec4(c*a,a);
        }`,
    });
    this.mesh = asFx(new THREE.Mesh(g, m));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
  }
}
