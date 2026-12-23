import * as THREE from 'three';
import { GLSL_COMMON, U } from '../render/shared';
import type { Reflection } from '../render/pipeline';
import { REGION, type Terrain } from './terrain';
import { RIVER_F, WATER_Y } from './layout';

/** Dicle: akıntı yönlü çift fazlı dalga normali, düzlemsel yansıma, derinliğe göre renk, köpük. */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  /** Kuşun bıraktığı halkalar: xy konum, z doğuş anı, w şiddet */
  private ripples: THREE.Vector4[] = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -100, 0));
  private ri = 0;

  constructor(terrain: Terrain, refl: Reflection, bridge: { x: number; z: number; r: number }[]) {
    const pos: number[] = [];
    const flow: number[] = [];
    const idx: number[] = [];
    const across = 14;
    let L = 0;
    RIVER_F.forEach((p, i) => {
      const a = RIVER_F[Math.max(0, i - 1)];
      const b = RIVER_F[Math.min(RIVER_F.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / l;
      const dz = (b[1] - a[1]) / l;
      if (i) L += Math.hypot(p[0] - RIVER_F[i - 1][0], p[1] - RIVER_F[i - 1][1]);
      const w = p[2] + 26;
      for (let k = 0; k <= across; k++) {
        const u = (k / across) * 2 - 1;
        pos.push(p[0] + dz * u * w, WATER_Y, p[1] - dx * u * w);
        flow.push(dx, dz, 1 - u * u * 0.75, L);
        if (i && k) {
          const c = i * (across + 1) + k;
          const d = c - across - 1;
          idx.push(d - 1, d, c - 1, d, c, c - 1);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        ...U,
        tRefl: { value: refl.rt.texture },
        uReflM: { value: refl.matrix },
        uHasRefl: { value: 0 },
        tHeight: { value: terrain.heightTex },
        uRip: { value: this.ripples },
        uPiers: { value: bridge.map((b) => new THREE.Vector4(b.x, b.z, b.r, 0)) },
      },
      defines: { NP: Math.max(1, bridge.length) },
      vertexShader: `in vec4 aFlow; out vec3 vW; out vec4 vF; void main(){ vW=(modelMatrix*vec4(position,1.0)).xyz; vF=aFlow; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp sampler2DShadow;
        in vec3 vW; in vec4 vF; layout(location=0) out vec4 outColor;
        ${GLSL_COMMON}
        uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uHasRefl; uniform sampler2D tHeight; uniform vec4 uRip[16]; uniform vec4 uPiers[NP];
        float H(vec2 p){ vec2 uv=((p-vec2(${REGION.x0}.0,${REGION.z0}.0))/${REGION.step}.0+0.5)/vec2(textureSize(tHeight,0)); return texture(tHeight,clamp(uv,0.0,1.0)).r; }
        vec2 slope(vec2 p){ // iki oktav gürültü türevi
          float e=0.004; vec2 q=p*0.045; float a=texture(uNoise,q).g; vec2 d=vec2(texture(uNoise,q+vec2(e,0.0)).g-a,texture(uNoise,q+vec2(0.0,e)).g-a)*7.0;
          q=p*0.19+0.4; a=texture(uNoise,q).b; d+=vec2(texture(uNoise,q+vec2(e*1.6,0.0)).b-a,texture(uNoise,q+vec2(0.0,e*1.6)).b-a)*4.6; return d; }
        void main(){
          vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
          vec2 fl=normalize(vF.xy); float sp=(1.1+vF.z*2.4)*(1.0+uWind.w*0.8);
          float ph0=fract(uTime*0.16), ph1=fract(uTime*0.16+0.5); float k=abs(ph0*2.0-1.0);
          vec2 s0=slope(vW.xz-fl*sp*ph0*6.0), s1=slope(vW.xz-fl*sp*ph1*6.0+19.0); vec2 s=mix(s0,s1,k);
          float rough=0.55+0.5*uWind.z*0.5+uWind.w*0.9; s*=rough/(1.0+dist*0.0035);
          float depth=max(${WATER_Y.toFixed(1)}-H(vW.xz),0.0);
          // iz halkaları
          float foamR=0.0;
          for(int i=0;i<16;i++){ vec4 r=uRip[i]; float t=uTime-r.z; if(t<0.0||t>3.2) continue; vec2 d=vW.xz-r.xy; float l=length(d); float R=t*1.9+0.12; float w=exp(-pow((l-R)*3.2,2.0))*exp(-t*1.5)*r.w; s+=d/max(l,0.05)*w*sin((l-R)*11.0)*0.9; foamR+=exp(-l*l*3.0/(0.15+t*0.5))*exp(-t*2.6)*r.w; }
          // köprü ayağı girdapları
          float wake=0.0; for(int i=0;i<NP;i++){ vec2 d=vW.xz-uPiers[i].xy; float al=dot(d,fl), ac=dot(d,vec2(-fl.y,fl.x)); if(al>-5.0&&al<34.0&&abs(ac)<9.0){ float ww=uPiers[i].z*(0.7+al*0.045); wake+=exp(-pow(abs(abs(ac)-ww)*1.1,2.0))*exp(-max(al,0.0)*0.075)*smoothstep(-5.0,-1.5,al); } }
          vec3 N=normalize(vec3(-s.x,1.0,-s.y)); float nv=max(dot(N,V),0.02); float F=0.02+0.98*pow(1.0-nv,5.0); F=mix(F,F*0.85,rough*0.4);
          vec3 R=reflect(-V,N); R.y=abs(R.y)+0.01; R=normalize(R); vec3 sky=skyRadiance(R,1.5); vec3 refl=sky;
          if(uHasRefl>0.5){ vec4 c=uReflM*vec4(vW,1.0); vec2 uv=c.xy/c.w+s*vec2(0.065,0.12)*min(1.0,16.0/dist+0.35); vec3 q=texture(tRefl,clamp(uv,0.002,0.998)).rgb; refl=q; }
          float sh=sunShadow(vW,vec3(0.0,1.0,0.0))*cloudShadow(vW);
          vec3 amb=skyRadiance(vec3(0.0,1.0,0.0),5.0);
          vec3 sun=uSunColor*sh*max(uSunDir.y,0.05);
          // bulanık yeşil-boz Dicle suyu
          float t1=exp(-depth*1.15); vec3 deep=vec3(0.036,0.066,0.052), shal=vec3(0.150,0.140,0.088); vec3 body=mix(deep,shal,t1)*(sun*0.42+amb*1.3);
          float back=pow(max(dot(-V,uSunDir),0.0),4.0); body+=vec3(0.05,0.09,0.05)*sun*back*max(s.x+s.y,0.0)*3.0;
          vec3 Hn=normalize(V+uSunDir); float nh=max(dot(N,Hn),0.0); float gl=pow(nh,900.0)*46.0+pow(nh,140.0)*1.5; vec3 spec=uSunColor*sh*gl*F*5.0;
          // köpük
          float fn=texture(uNoise,(vW.xz-fl*sp*uTime*0.55)*0.11).b*0.6+texture(uNoise,(vW.xz-fl*sp*uTime*0.8)*0.33).a*0.5;
          float shore=smoothstep(0.55,0.05,depth); float rap=smoothstep(1.5,0.5,depth)*vF.z*0.55; float fo=clamp((shore*0.55+wake*0.95+rap*0.55+uWind.w*0.20)*smoothstep(0.46,0.80,fn+wake*0.25)+foamR*0.8,0.0,1.0);
          vec3 col=mix(body,refl,F)+spec; col=mix(col,vec3(0.72,0.70,0.64)*(sun*0.32+amb*1.1),fo*0.82);
          col+=uFlash*vec3(0.5,0.6,0.9)*F*0.4;
          float a=clamp(smoothstep(0.0,0.40,depth)*0.88+F*0.4+fo,0.0,1.0)*smoothstep(0.0,0.05,depth+0.01);
          outColor=vec4(aerial(col,cameraPosition,vW),a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 5;
  }
  ripple(x: number, z: number, s: number) {
    this.ripples[this.ri].set(x, z, U.uTime.value, s);
    this.ri = (this.ri + 1) % 16;
  }
  update(refl: Reflection) {
    this.mat.uniforms.uHasRefl.value = refl.active ? 1 : 0;
    this.mat.uniforms.tRefl.value = refl.rt.texture;
  }
}
