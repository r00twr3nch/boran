import * as THREE from 'three';
import { smooth } from '../core/math';
import { Pass, hdrTarget } from './fullscreen';
import { GLSL_COMMON, U } from './shared';
import type { Mood } from './sky';

function bakeCloudNoise(r: THREE.WebGLRenderer): THREE.Data3DTexture {
  const N = 64;
  const G = 8;
  const S = N * G;
  const rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false });
  new Pass(
    `vec3 h33(vec3 p){ p=fract(p*vec3(0.1031,0.1030,0.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
     float worley(vec3 p,float per){ vec3 i=floor(p),f=fract(p); float d=1.0; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); vec3 o=h33(mod(i+g,per)+7.0); vec3 q=g+o-f; d=min(d,dot(q,q)); } return 1.0-sqrt(d); }
     float vn(vec3 p,float per){ vec3 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); float r=0.0; for(int x=0;x<2;x++)for(int y=0;y<2;y++)for(int z=0;z<2;z++){ vec3 g=vec3(x,y,z); vec3 w=mix(1.0-f,f,g); r+=w.x*w.y*w.z*h33(mod(i+g,per)+19.0).x; } return r; }
     float remap(float v,float a,float b,float c,float d){ return c+(v-a)/(b-a)*(d-c); }
     void main(){ vec2 px=floor(vUv*${S}.0); vec2 cell=floor(px/${N}.0); vec3 p=vec3(mod(px,${N}.0)+0.5,cell.x+cell.y*${G}.0+0.5)/${N}.0;
       float pf=vn(p*4.0,4.0)*0.5+vn(p*8.0,8.0)*0.27+vn(p*16.0,16.0)*0.15+vn(p*32.0,32.0)*0.08;
       float w0=worley(p*4.0,4.0)*0.625+worley(p*8.0,8.0)*0.25+worley(p*16.0,16.0)*0.125;
       float w1=worley(p*6.0,6.0)*0.6+worley(p*12.0,12.0)*0.28+worley(p*24.0,24.0)*0.12;
       float pw=clamp(remap(pf,0.0,1.0,w0*0.9,1.0),0.0,1.0);
       outColor=vec4(pw,w0,w1,pf); }`,
    {},
  ).render(r, rt);
  const px = new Uint8Array(S * S * 4);
  r.readRenderTargetPixels(rt, 0, 0, S, S, px);
  r.setRenderTarget(null);
  rt.dispose();
  const out = new Uint8Array(N * N * N * 4);
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++) {
      const sx = (z % G) * N;
      const sy = Math.floor(z / G) * N + y;
      const from = (sy * S + sx) * 4;
      out.set(px.subarray(from, from + N * 4), (z * N * N + y * N) * 4);
    }
  const t = new THREE.Data3DTexture(out, N, N, N);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Bundan yakın nesneler (kuş, kurdele) düşük çözünürlüklü bulut geçişinde yok sayılır (m) */
export const CLOUD_NEAR = 40;
/** Bulut yoğunluğu: hem ışın yürütmede hem birleştirmede (kuşun önündeki pus) kullanılır. */
export const CLOUD_SHAPE = /* glsl */ `
       uniform sampler3D tVol; uniform vec4 uC; uniform vec4 uC2;
       float cov(vec2 p){ vec2 q=(p+uDrift)*0.000135; return textureLod(uNoise,q,0.0).r*0.65+textureLod(uNoise,q*2.7+0.21,0.0).g*0.35; }
       float shapeD(vec3 p, float lod, bool det){
         float h=(p.y-uC.z)/(uC.w-uC.z); if(h<0.0||h>1.0) return 0.0;
         float c=cov(p.xz); float cv=smoothstep(1.0-uC.x*0.92-0.13,1.0-uC.x*0.92+0.17,c+0.12);
         if(cv<=0.01) return 0.0;
         vec3 q=p+vec3(uDrift.x,0.0,uDrift.y)*1.3; float top=1.0;
         if(uC2.z>0.01){ // kapalı gökte tepeler düz bir tabaka değil, kabaran kümelerdir
           // Worley koni biçimlidir; karesi alınınca tepe yuvarlanır
           float w=1.0-textureLod(tVol,vec3(q.x*0.00078,0.37,q.z*0.00078),lod).g; top=1.12-1.55*w*w;
           w=1.0-textureLod(tVol,vec3(q.z*0.0031,h*0.45,q.x*0.0031),lod).g; top+=0.13-0.44*w*w; top=mix(1.0,clamp(top,0.34,0.98),uC2.z); }
         float prof=smoothstep(0.0,0.12,h)*(1.0-smoothstep((0.35+0.5*cv+0.06*uC2.z)*top,(0.62+0.40*cv)*top,h)); vec4 n=textureLod(tVol,q*vec3(0.00125,0.0016,0.00125),lod);
         float b=n.r*prof; float base=clamp((b-(1.0-cv*0.90))/max(cv*0.90,0.05),0.0,1.0);
         if(base<=0.0) return 0.0;
         if(det){ vec4 e=textureLod(tVol,q*0.0072+vec3(0.0,-uTime*0.004,0.0),lod); if(lod<1.2){ vec4 e2=textureLod(tVol,q*0.0231+vec3(uTime*0.003,0.0,0.0),lod); e.b=mix(e.b,e2.b,0.34); } float er=mix(e.b,1.0-e.b,clamp(h*4.0,0.0,1.0)); float es=0.33+0.30*uC2.z*smoothstep(0.2,0.4,h); base=clamp((base-er*es)/(1.0-er*es),0.0,1.0); base=mix(base,min(1.0,base*2.2),uC2.z*smoothstep(0.2,0.4,h)); }
         return base*uC.y*smoothstep(0.03,0.34,cv);
       }
`;

/** Çeyrek çözünürlükte ışın yürütmeli hacimsel bulutlar + zamansal biriktirme. */
export class Clouds {
  private march: Pass;
  private accum: Pass;
  private cur: THREE.WebGLRenderTarget;
  private hist: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private flip = 0;
  private frame = 0;
  private prevVP = new THREE.Matrix4();
  /** Son kesmeden beri biriken kare */
  private n = 0;

  constructor(private r: THREE.WebGLRenderer, level: number, readonly drift: THREE.Vector2) {
    this.cur = hdrTarget(4, 4);
    this.hist = [hdrTarget(4, 4), hdrTarget(4, 4)];
    this.march = new Pass(
      `${GLSL_COMMON}
       uniform sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform vec2 uDrift; ${CLOUD_SHAPE} uniform float uFrame; uniform vec2 uPx; uniform vec3 uFlashPos;
       float hg(float m,float g){ float g2=g*g; return (1.0-g2)/(12.566*pow(1.0+g2-2.0*g*m,1.5)); }
       vec2 gB; float gK; // ışının bulut karnını deldiği yer ve oraya ne kadar uyulacağı: desen karna çizilir, tepeye bakınca dikey perdeler oluşmaz
       vec3 light(vec3 p,float d,float lod,float mu,float ph,float phM,vec3 ambT,vec3 ambB){
         float od=0.0; float sl=26.0; vec3 q=p; for(int j=0;j<LSTEPS;j++){ q+=uSunDir*sl; od+=shapeD(q,lod+1.0,false)*sl; sl*=1.75; }
             od*=mix(0.105,0.034,uC2.y); float h=clamp((p.y-uC.z)/(uC.w-uC.z),0.0,1.0);
             float beer=max(exp(-od),0.5*exp(-od*0.22)); float sct=(ph*exp(-od)+phM*0.5*exp(-od*0.22))*0.62; float powder=mix(1.0,1.0-exp(-od*1.6-d*2.2),0.55*(0.5-0.5*mu));
             vec3 L=uSunColor*sct*powder*6.0*(1.0-uC2.x*0.55)+mix(ambB,ambT,h)*(0.75+0.25*h);
             if(uC2.y>0.01){ // fırtına bulutu: kabaran karın, koyu yarıklar, ay ışığıyla kenarlar
               vec2 sq=(mix(p.xz,gB,gK)+uDrift*1.6)*0.00062; float s1=textureLod(uNoise,sq,0.0).r, s2=textureLod(uNoise,sq*2.9+s1*0.35,0.0).g, s3=textureLod(uNoise,sq*7.3+s2*0.2,1.0).b; float lump=smoothstep(0.30,0.74,s1*0.5+s2*0.33+s3*0.17);
               float ed=1.0-smoothstep(0.0,0.42,d); L*=mix(1.0,0.14+3.1*lump*lump,uC2.y*(1.0-0.7*h)*smoothstep(40.0,420.0,length(p-uCam))); L+=uSunColor*(0.05+0.55*ed*ed)*beer*uC2.y*(0.35+0.65*lump); }
             if(uFlash>0.001){ float fd=length(p-uFlashPos); L+=vec3(0.62,0.70,1.0)*uFlash*(2.6*exp(-fd*0.0040)+0.10)*(0.45+0.9*smoothstep(0.3,0.75,textureLod(uNoise,(mix(p.xz,gB,gK)+uDrift)*0.0021,0.0).g)); }
         return L; }
       void main(){
         vec4 a=uInvVP*vec4(vUv*2.0-1.0,1.0,1.0); vec3 rd=normalize(a.xyz/a.w-uCam);
         float dz=texture(tDepth,vUv).r; for(int i=0;i<4;i++) dz=max(dz,texture(tDepth,vUv+(vec2(i&1,i>>1)*2.0-1.0)*uPx).r); // en uzak komşu: uzak kuşlar ve çatı kenarları bulutta delik açmaz
         vec4 w=uInvVP*vec4(vUv*2.0-1.0,dz*2.0-1.0,1.0); float sceneD=dz>=1.0?1e9:length(w.xyz/w.w-uCam); if(sceneD<NEARD) sceneD=1e9;
         float t0=(uC.z-uCam.y)/rd.y, t1=(uC.w-uCam.y)/rd.y; if(t0>t1){ float t=t0;t0=t1;t1=t; }
         if(abs(rd.y)<1e-4){ t0=(uCam.y>uC.z&&uCam.y<uC.w)?0.0:1e9; t1=1e9; }
         t0=max(t0,0.0); t1=min(min(t1,sceneD),t0+5200.0);
         if(t1<=t0||t0>11000.0||rd.y<-0.9&&false){ outColor=vec4(0,0,0,1); return; }
         gB=uCam.xz+rd.xz*t0; gK=0.88*smoothstep(0.0,110.0,uC.z-uCam.y);
         float mu=dot(rd,uSunDir); float ph=mix(hg(mu,0.72),hg(mu,-0.22),0.38)*mix(1.15,0.80,smoothstep(0.55,0.9,mu))+0.032; float phM=(mix(hg(mu,0.30),hg(mu,-0.15),0.5)*1.25+0.03)*mix(1.0,0.36,smoothstep(0.35,0.97,mu)); // tek saçılım sivri, çoklu saçılım yayvan: güneşin önünde kenar parlar, gövde gölgede kalır
         vec3 up=skyRadiance(vec3(0.0,1.0,0.0),4.0), hor=mix(skyRadiance(normalize(vec3(rd.x,0.12,rd.z)),4.0),skyRadiance(normalize(vec3(-rd.x,0.12,-rd.z)),4.0),0.65); // bize bakan yüzü daha çok arkamızdaki gök aydınlatır
         float over=uC2.z*smoothstep(-60.0,20.0,uCam.y-uC.w); // bulut denizinin üstünde: ay ışığı belirgin, gölge derin
         vec3 ambT=mix(up,hor,0.35)*mix(1.25,0.62,over), ambB=(mix(hor,up,0.4)*0.55+uSunColor*max(uSunDir.y,0.0)*vec3(0.046,0.037,0.027))*(1.0-uC2.x*0.72)*mix(1.0,0.5,over); // karnına yerden ılık ışık yansır
         ph*=1.0+1.1*over; phM*=1.0+1.3*over;
         float jit=ign(gl_FragCoord.xy+5.588238*uFrame); float T=1.0; vec3 S=vec3(0.0); float tm=0.0,wm=0.0;
         // boşlukta uzun, bulutta kısa adım: ufuktaki küme de yakındaki kadar pürüzsüz çıkar
         float fm=uCam.y>uC.z-20.0?5.0:mix(14.0,36.0,uC2.z), fs=max(fm,t0*0.011), tt=t0+fs*3.0*jit; bool fine=false; int gap=0;
         for(int i=0;i<STEPS;i++){
           if(tt>t1) break; fs=clamp(tt*0.011,fm,70.0);
           vec3 p=uCam+rd*tt; float lod=clamp(log2(tt/900.0),0.0,3.0); float d=shapeD(p,lod,true);
           if(d>0.002){
             if(!fine){ fine=true; gap=0; tt=max(t0,tt-fs*3.0*(1.0-jit)); continue; }
             float ext=d*0.034; vec3 L=light(p,d,lod,mu,ph,phM,ambT,ambB); fs*=1.0+1.6*(1.0-T); float st=exp(-ext*fs); S+=T*L*(1.0-st); tm+=T*(1.0-st)*tt; wm+=T*(1.0-st); T*=st; if(T<0.02){T=0.0;break;} // derinde adım uzar
             gap=0;
           } else if(fine&&++gap>5) fine=false;
           tt+=fine?fs:fs*4.0;
         }
         if(wm>0.0){ tm/=wm; vec3 P=uCam+rd*tm; float ft=fogTrans(uCam,P)*exp(-tm*0.000085*(1.0+uC2.x)); vec3 fc=fogColor3(rd); S=S*ft+fc*(1.0-T)*(1.0-ft); }
         float hf=smoothstep(11000.0,6000.0,t0); outColor=vec4(S*hf,mix(1.0,T,hf));
       }`,
      {
        ...U, tVol: { value: bakeCloudNoise(r) }, tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector4() },
        uC2: { value: new THREE.Vector4() }, uDrift: { value: this.drift }, uFrame: { value: 0 }, uPx: { value: new THREE.Vector2() }, uFlashPos: { value: new THREE.Vector3(0, 500, 0) },
      },
      { STEPS: level > 1 ? 110 : 80, LSTEPS: level > 1 ? 5 : 4, NEARD: CLOUD_NEAR.toFixed(1) },
    );
    this.accum = new Pass(
      `uniform sampler2D tCur, tHist; uniform mat4 uInvVP, uPrevVP; uniform vec3 uCam; uniform vec2 uSlab; uniform vec2 uPx; uniform float uK;
       void main(){
         vec4 c=texture(tCur,vUv); vec4 mn=c,mx=c,av=c; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0)continue; vec4 s=texture(tCur,vUv+vec2(x,y)*uPx); mn=min(mn,s);mx=max(mx,s);av+=s; } av/=9.0;
         vec4 a=uInvVP*vec4(vUv*2.0-1.0,1.0,1.0); vec3 rd=normalize(a.xyz/a.w-uCam);
         float t0=(uSlab.x-uCam.y)/rd.y,t1=(uSlab.y-uCam.y)/rd.y; float t=max(min(t0,t1),0.0); if(t<1.0) t=260.0; t=min(t+150.0,9000.0);
         vec4 q=uPrevVP*vec4(uCam+rd*t,1.0); vec2 uv=q.xy/q.w*0.5+0.5;
         float k=(q.w<0.0||any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0))))?0.0:uK;
         vec4 ex=(mx-mn)*0.35; vec4 h=clamp(texture(tHist,uv),mn-ex,mx+ex);
         outColor=mix(mix(c,av,0.6),h,k); }`,
      { tCur: { value: null }, tHist: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: this.prevVP }, uCam: { value: new THREE.Vector3() }, uSlab: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uK: { value: 0 } },
    );
  }
  /** Birleştirme geçişinin yoğunluk işlevi için paylaştığı değerler */
  get shape() {
    const { tVol, uC, uC2 } = this.march.u;
    return { tVol, uC, uC2 };
  }
  get texture() {
    return this.hist[this.flip].texture;
  }
  setSize(w: number, h: number) {
    this.cur.setSize(w, h);
    this.hist.forEach((t) => t.setSize(w, h));
    this.n = 0;
  }
  setFlashPos(p: THREE.Vector3) {
    this.march.u.uFlashPos.value.copy(p);
  }
  cut() {
    this.n = 0;
  }
  render(depth: THREE.Texture, cam: THREE.PerspectiveCamera, vp: THREE.Matrix4, ivp: THREE.Matrix4, m: Mood) {
    this.frame = (this.frame + 1) % 64;
    const u = this.march.u;
    u.tDepth.value = depth;
    u.uInvVP.value.copy(ivp);
    u.uCam.value.copy(cam.position);
    u.uC.value.set(m.cloudCover, m.cloudDensity, m.cloudBase, m.cloudTop);
    u.uC2.value.set(m.cloudDark, m.storm * m.night, smooth(0.6, 0.78, m.cloudCover), 0);
    u.uFrame.value = this.frame;
    u.uPx.value.set(1 / this.cur.width, 1 / this.cur.height);
    this.march.render(this.r, this.cur);
    const next = 1 - this.flip;
    const a = this.accum.u;
    a.tCur.value = this.cur.texture;
    a.tHist.value = this.hist[this.flip].texture;
    a.uInvVP.value.copy(ivp);
    a.uCam.value.copy(cam.position);
    a.uSlab.value.set(m.cloudBase, m.cloudTop);
    a.uPx.value.set(1 / this.cur.width, 1 / this.cur.height);
    // kesmeden sonra düz ortalama, sonra kayan ortalama: birkaç karede oturur
    a.uK.value = Math.min(0.9, this.n / (this.n + 1));
    this.n++;
    this.accum.render(this.r, this.hist[next]);
    this.flip = next;
    this.prevVP.copy(vp);
  }
}
