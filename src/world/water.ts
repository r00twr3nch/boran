import * as THREE from 'three';
import { GLSL_COMMON, U } from '../render/shared';
import type { Reflection } from '../render/pipeline';
import { REGION, type Terrain } from './terrain';
import { RIVER_F, WATER_Y } from './layout';

const NP = 12;

/** Dicle: akıntıyla iki evrede taşınan dalga eğimi, bükülen düzlemsel yansıma, güneş parıltısı, derinliğe göre renk, köpük. */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  /** Kuşun bıraktığı halkalar: xy konum, z doğuş anı, w şiddet */
  private ripples: THREE.Vector4[] = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -100, 0));
  private ri = 0;
  /** Akıntıyı bölen her şey: köprü ayakları ve kayalar. Kameraya en yakın NP tanesi çizilir. */
  readonly engel: { x: number; z: number; r: number; on: boolean; kaya?: boolean }[];
  private secim: THREE.Vector4[];
  private sal = new THREE.Vector4(1e6, 0, 1, 0);
  private isik = new THREE.Vector4();

  constructor(terrain: Terrain, refl: Reflection, bridge: { x: number; z: number; r: number }[], taps: number) {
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
    this.engel = bridge.map((b) => ({ ...b, on: true }));
    this.secim = Array.from({ length: NP }, () => new THREE.Vector4(1e6, 0, 1, 0));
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
        uPiers: { value: this.secim },
        uSal: { value: this.sal },
        uSalV: { value: 0 },
        uFener: { value: this.isik },
      },
      defines: { NP, TAPS: taps },
      vertexShader: `in vec4 aFlow; out vec3 vW; out vec4 vF; void main(){ vW=(modelMatrix*vec4(position,1.0)).xyz; vF=aFlow; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp sampler2DShadow;
        in vec3 vW; in vec4 vF; layout(location=0) out vec4 outColor;
        ${GLSL_COMMON}
        uniform sampler2D uWave; uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uHasRefl; uniform sampler2D tHeight; uniform vec4 uRip[16]; uniform vec4 uPiers[NP]; uniform vec4 uSal; uniform float uSalV; uniform vec4 uFener;
        float H(vec2 p){ vec2 uv=((p-vec2(${REGION.x0}.0,${REGION.z0}.0))/${REGION.step}.0+0.5)/vec2(textureSize(tHeight,0)); return texture(tHeight,clamp(uv,0.0,1.0)).r; }
        // bir dalga katı: döşeme boyu L, dönüş r, rüzgârla ilerleyiş c. s: görünen eğim, v: piksele sığmayan eğimin karesi, h: yükseklik
        void kat(vec2 p,float L,vec2 r,float c,float w,inout vec2 s,inout float v,inout float h){
          vec2 q=p-uWind.xy*uTime*c; vec4 t=texture(uWave,vec2(dot(q,r),dot(q,vec2(-r.y,r.x)))/L);
          s+=(r*t.x+vec2(-r.y,r.x)*t.y)*w; v+=max(t.z-dot(t.xy,t.xy),0.0)*w*w; h+=t.w*w; }
        void dalga(vec2 p,vec4 w,out vec2 s,out float v,out float h){ s=vec2(0.0); v=h=0.0;
          kat(p,31.0,vec2(0.94,0.34),0.85,w.x,s,v,h); kat(p+7.0,11.7,vec2(0.62,-0.78),0.55,w.y,s,v,h);
          kat(p+3.0,3.9,vec2(0.80,0.60),0.34,w.z,s,v,h); kat(p,1.37,vec2(0.98,-0.17),0.20,w.w,s,v,h); }
        // yağmur damlası halkaları
        vec2 damla(vec2 p,float t){ vec2 o=vec2(0.0);
          for(int i=0;i<3;i++){ vec2 q=p*(1.5+float(i)*0.9)+float(i)*7.31, c=floor(q); float z=fract(sin(dot(c,vec2(12.98,78.23)))*4375.5), T=t*1.7+z*9.0, n=floor(T), f=T-n;
            vec2 m=0.28+0.44*fract(sin(vec2(dot(c,vec2(41.3,28.9)),dot(c,vec2(19.7,63.1)))+n*3.7)*917.3), d=q-c-m; float l=length(d), x=l-f*0.30; o+=d/max(l,0.02)*sin(x*46.0)*exp(-x*x*220.0)*(1.0-f); }
          return o; }
        void main(){
          vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
          vec2 fl=normalize(vF.xy); float sp=(1.1+vF.z*2.4)*(1.0+uWind.w*0.8);
          float depth=max(${WATER_Y.toFixed(1)}-H(vW.xz),0.0);
          // esintinin suya değdiği ve değmediği yerler: durgun parçalar ayna gibi kalır
          float es=smoothstep(0.30,0.66,texture(uNoise,vW.xz*0.0083-uWind.xy*uTime*0.0035).r); es=mix(es,1.0,uWind.w);
          float k0=(0.24+0.62*uWind.z+uWind.w*1.6)*mix(0.45,1.0,smoothstep(0.0,1.2,depth));
          vec4 w=vec4(0.050,0.062,0.062,0.058)*k0*vec4(0.75+0.4*es,mix(0.45,1.15,es),mix(0.22,1.25,es),mix(0.12,1.30,es));
          // akıntı iki evrede taşınır; karışımın ortasında sönmesin diye genlik eşitlenir
          float ph0=fract(uTime*0.16), ph1=fract(uTime*0.16+0.5), k=abs(ph0*2.0-1.0), kn=1.0/sqrt(k*k+(1.0-k)*(1.0-k));
          vec2 s0,s1; float v0,v1,h0,h1; dalga(vW.xz-fl*sp*ph0*6.0,w,s0,v0,h0); dalga(vW.xz-fl*sp*ph1*6.0+19.0,w,s1,v1,h1);
          vec2 s=mix(s0,s1,k)*kn; float v=(v0*(1.0-k)*(1.0-k)+v1*k*k)*kn*kn, h=mix(h0,h1,k)*kn/max(k0,0.01);
          if(uWind.w>0.05&&dist<45.0) s+=damla(vW.xz,uTime)*uWind.w*0.42*smoothstep(45.0,12.0,dist);
          // iz halkaları
          float foamR=0.0;
          for(int i=0;i<16;i++){ vec4 r=uRip[i]; float t=uTime-r.z; if(t<0.0||t>3.2) continue; vec2 d=vW.xz-r.xy; float l=length(d); float R=t*1.9+0.12; float a=exp(-pow((l-R)*3.2,2.0))*exp(-t*1.5)*r.w; s+=d/max(l,0.05)*a*sin((l-R)*11.0)*0.9; foamR+=exp(-l*l*3.0/(0.15+t*0.5))*exp(-t*2.6)*r.w; }
          // köprü ayağı ve kaya girdapları: önünde kabaran köpük, ardında iki kol
          float wake=0.0; for(int i=0;i<NP;i++){ vec4 e=uPiers[i]; float ky=step(1.5,e.w), gu=e.w-2.0*ky; vec2 d=vW.xz-e.xy; float al=dot(d,fl), ac=dot(d,vec2(-fl.y,fl.x)); if(al>-e.z-3.0&&al<34.0&&abs(ac)<e.z+7.0){ float ww=e.z*(0.7+al*0.045);
            wake+=(exp(-pow(abs(abs(ac)-ww)*1.1,2.0))*exp(-max(al,0.0)*0.075)*smoothstep(-5.0,-1.5,al)+exp(-pow((length(d)-e.z)*1.5,2.0))*(0.45+0.4*smoothstep(0.5*e.z,-e.z,al))*ky)*gu*mix(1.0,mix(0.26,1.0,uWind.w),ky);
            s+=vec2(-fl.y,fl.x)*sign(ac)*exp(-pow((abs(ac)-ww)*0.8,2.0))*smoothstep(-2.0,1.0,al)*exp(-max(al,0.0)*0.09)*sin(al*2.1-uTime*3.0)*0.10*ky*gu; } }
          // kelek: altında gölge, kenarında köpük, ardında açılan iz
          float kg=0.0; { vec2 d=vW.xz-uSal.xy; if(dot(d,d)<1600.0){ vec2 q=vec2(dot(d,vec2(uSal.z,-uSal.w)),dot(d,vec2(uSal.w,uSal.z))), e=abs(q)-vec2(1.42,2.0); float b=length(max(e,0.0))+min(max(e.x,e.y),0.0);
            kg=1.0-smoothstep(-0.25,0.85,b); float al=q.y-1.2; wake+=exp(-pow((b-0.10)*4.2,2.0))*(0.35+0.75*uSalV*smoothstep(0.5,-2.2,q.y));
            if(al>0.0){ float kol=exp(-pow((abs(q.x)-1.2-al*0.20)*1.5/(1.0+al*0.07),2.0))*exp(-al*0.13); wake+=kol*uSalV*0.85; s+=vec2(uSal.z,-uSal.w)*sign(q.x)*kol*uSalV*0.22; } } }
          vec3 N=normalize(vec3(-s.x,1.0,-s.y)); float nv=max(dot(N,V),0.03), sg=sqrt(v*0.5);
          // pürüzlü yüzeyin ortalama Fresnel'i (Bruneton)
          float F=0.02+0.98*pow(1.0-nv,5.0*exp(-2.69*sg))/(1.0+22.7*pow(sg,1.5));
          // yansıma: bükülen ışın, sığmayan eğim kadar dağıtılır; sıyıran bakışta göze dönük yüzler ağır basar
          vec2 vh=V.xz/max(length(V.xz),1e-3); float D=15.0+dist*0.22, yan=smoothstep(0.45,0.05,V.y); vec3 refl=vec3(0.0);
          for(int i=0;i<TAPS;i++){ float o=TAPS>1?(float(i)+0.5)/float(TAPS)*3.2-1.6+yan*0.8:0.0; vec2 sj=s-vh*sg*o; vec3 R=reflect(-V,normalize(vec3(-sj.x,1.0,-sj.y))); R.y=max(R.y,0.012+0.03*yan); R=normalize(R);
            vec3 q=skyRadiance(R,1.5+sg*8.0);
            if(uHasRefl>0.5){ vec4 c=uReflM*vec4(vW+R*D,1.0); vec2 uv=c.xy/c.w, e=min(uv,1.0-uv); q=mix(q,texture(tRefl,clamp(uv,0.002,0.998)).rgb,smoothstep(-0.06,0.02,min(e.x,e.y))); }
            refl+=q; }
          refl/=float(TAPS);
          float sh=sunShadow(vW,vec3(0.0,1.0,0.0))*cloudShadow(vW);
          vec3 amb=skyRadiance(vec3(0.0,1.0,0.0),5.0);
          vec3 sun=uSunColor*sh*max(uSunDir.y,0.05);
          // bulanık yeşil-boz Dicle suyu
          float t1=exp(-depth*1.15); vec3 deep=vec3(0.036,0.066,0.052), shal=vec3(0.150,0.140,0.088); vec3 body=mix(deep,shal,t1)*(sun*0.42+amb*1.3);
          body*=1.0+clamp(-dot(s,uSunDir.xz)*2.4,-0.35,0.7); float back=pow(max(dot(-V,uSunDir),0.0),4.0); body+=vec3(0.05,0.09,0.05)*sun*back*max(dot(s,vh),0.0)*3.0;
          // güneş parıltısı: eğim uzayında normal dağılım
          vec3 Hn=normalize(V+uSunDir); vec2 dh=s+Hn.xz/max(Hn.y,0.06); float s2=v*0.5+0.0006; float gl=exp(-dot(dh,dh)/(2.0*s2))/(6.2832*s2);
          float fh=0.02+0.98*pow(1.0-max(dot(V,Hn),0.0),5.0); gl=min(gl*fh*0.785/(max(Hn.y*Hn.y*Hn.y*Hn.y,0.02)*max(nv,0.14)),220.0); vec3 spec=uSunColor*sh*gl*(1.0-0.6*uWind.w);
          // köpük
          vec2 kq=vW.xz-fl*sp*uTime*0.55+s*0.9; float kb=texture(uNoise,kq*0.11).b, k1=texture(uNoise,kq*0.52+0.3).r, k2=texture(uNoise,mat2(0.8,0.6,-0.6,0.8)*(vW.xz-fl*sp*uTime*0.7)*0.93).g;
          // dantel: iki gürültünün sırtları, araları delik
          float fn=kb*0.62+0.52*(1.0-min(abs(k1-0.5),abs(k2-0.5)*0.8)*7.0)*smoothstep(0.30,0.52,kb+0.12);
          float shore=smoothstep(0.55,0.05,depth); float rap=smoothstep(1.5,0.5,depth)*vF.z*0.55, tepe=uWind.w*smoothstep(0.10,0.26,h)*0.8;
          float fo=clamp((shore*0.55+wake*0.95+rap*0.55+uWind.w*0.12+tepe)*smoothstep(0.46,0.80,fn+wake*0.25)+foamR*0.8,0.0,1.0);
          vec3 col=mix(body,refl,F)+spec*(1.0-fo); col=mix(col,vec3(0.72,0.70,0.64)*(sun*0.32+amb*1.1),fo*0.82);
          col*=1.0-0.72*kg*(1.0-fo*0.6);
          // keleğin feneri: suda ılık bir göl ve bakana uzanan kırık yol
          if(uFener.w>0.001){ vec3 L=uFener.xyz-vW; float d2=dot(L,L); vec3 l=L*inversesqrt(d2); float at=uFener.w*smoothstep(3600.0,300.0,d2)/(1.0+d2);
            vec3 Hl=normalize(V+l); vec2 dl=s+Hl.xz/max(Hl.y,0.06); float g2=exp(-dot(dl,dl)/(2.0*(s2+0.004)))/(6.2832*(s2+0.004)); float fl2=0.02+0.98*pow(1.0-max(dot(V,Hl),0.0),5.0);
            col+=vec3(1.0,0.46,0.14)*at*((vec3(0.034,0.030,0.020)+fo*0.075)*l.y+min(g2*fl2/max(nv*4.0,0.5),9.0)*0.8)*(1.0-0.8*kg); }
          col+=uFlash*vec3(0.5,0.6,0.9)*F*0.4;
          float a=clamp(1.0-exp(-depth*3.4)+F*0.4+fo,0.0,1.0)*smoothstep(0.0,0.05,depth+0.01);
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
  /** Keleğin yeri, dönüşü ve hızı; suda gölge, köpük ve iz bırakır. */
  raft(x: number, z: number, yaw: number, speed: number) {
    this.sal.set(x, z, Math.cos(yaw), Math.sin(yaw));
    this.mat.uniforms.uSalV.value = Math.min(speed / 6, 1);
  }
  lamp(p: THREE.Vector3 | null, k = 0) {
    this.isik.set(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0, k);
  }
  private sira: { e: Water['engel'][number]; d: number }[] = [];
  /** Kameraya en yakın engeller; sınıra yaklaşanın izi silinerek çekilir. */
  private sec(cam: THREE.Vector3) {
    const S = this.sira;
    S.length = 0;
    for (const e of this.engel) if (e.on) S.push({ e, d: Math.hypot(e.x - cam.x, e.z - cam.z) });
    S.sort((a, b) => a.d - b.d);
    const far = S[NP]?.d ?? 1e9;
    this.secim.forEach((v, i) => {
      const s = S[i];
      if (s) v.set(s.e.x, s.e.z, s.e.r, Math.min(1, Math.max(0, (1 - s.d / far) * 5)) + (s.e.kaya ? 2 : 0));
      else v.set(1e6, 0, 1, 0);
    });
  }
  update(refl: Reflection, cam: THREE.Vector3) {
    this.sec(cam);
    this.mat.uniforms.uHasRefl.value = refl.active ? 1 : 0;
    this.mat.uniforms.tRefl.value = refl.rt.texture;
  }
}
