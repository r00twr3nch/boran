import * as THREE from 'three';
import { Pass, hdrTarget } from './fullscreen';
import { GLSL_COMMON, LAYER, U } from './shared';
import { CLOUD_NEAR, CLOUD_SHAPE, Clouds } from './clouds';
import { SunShadows } from './shadows';
import type { Quality } from '../core/quality';
import type { Mood } from './sky';

export interface PostParams {
  speed: number; // 0..1 radyal hız bulanıklığı
  fade: number; // 0 görünür, 1 tamamen fadeColor
  fadeColor: THREE.Color;
  rain: number; // mercekte damla
  focus: number; // DOF odak mesafesi (0 kapalı)
  aperture: number;
  flare: number;
}

/** Yansıma için su seviyesine göre aynalanmış kamera. */
export class Reflection {
  rt: THREE.WebGLRenderTarget;
  cam = new THREE.PerspectiveCamera();
  matrix = new THREE.Matrix4();
  active = false;
  constructor(public level: number, private scale: number) {
    this.rt = hdrTarget(4, 4, { depthBuffer: true });
  }
  setSize(w: number, h: number) {
    this.rt.setSize(Math.max(2, w * this.scale) | 0, Math.max(2, h * this.scale) | 0);
  }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, main: THREE.PerspectiveCamera, visible: boolean) {
    this.active = visible && this.scale > 0;
    if (!this.active) return;
    const c = this.cam;
    c.layers.set(LAYER.REFLECT);
    const y = this.level;
    const M = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1);
    // Aynalanmış dünya matrisi: el yönünü korumak için yerel y de çevrilir
    const p = main.position.clone();
    p.y = 2 * y - p.y;
    const fwd = main.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(main.quaternion);
    fwd.y *= -1;
    up.y *= -1;
    c.position.copy(p);
    c.up.copy(up);
    c.lookAt(p.clone().add(fwd));
    c.updateMatrixWorld();
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrix.copy(main.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Eğik yakın düzlem: su altını kes
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y + 0.05).applyMatrix4(c.matrixWorldInverse);
    const cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const e = c.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x;
    e[6] = cp.y;
    e[10] = cp.z + 1;
    e[14] = cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    void M;
    const lod = U.uLodR.value;
    U.uLodR.value = 0;
    r.setRenderTarget(this.rt);
    r.clear(true, true, false);
    r.render(scene, c);
    r.setRenderTarget(null);
    U.uLodR.value = lod;
  }
}

/** Göz uyumu: açık havada ölçülen ortalama parlaklık (log2) anahtar alınır; gölgeli avluda poz açılır, gece az oynar. */
const EV = { gun: { key: -1, str: 0.46, lo: -0.25, hi: 0.95 }, gece: { key: -4.4, str: 0.3, lo: -0.3, hi: 0.35 } };

const AGX = /* glsl */ `
vec3 agx(vec3 v){
  const mat3 IN=mat3(0.842479062253094,0.0423282422610123,0.0423756549057051,0.0784335999999992,0.878468636469772,0.0784336,0.0792237451477643,0.0791661274605434,0.879142973793104);
  v=IN*v; v=clamp(log2(max(v,1e-10)),-12.47393,4.026069); v=(v+12.47393)/(4.026069+12.47393);
  vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+0.4298*x2+0.1191*v-0.00232;
}
vec3 agxEotf(vec3 v){
  const mat3 OUT=mat3(1.19687900512017,-0.0528968517574562,-0.0529716355144438,-0.0980208811401368,1.15190312990417,-0.0980434501171241,-0.0990297440797205,-0.0989611768448433,1.15107367264116);
  return OUT*v;
}
`;

export class Pipeline {
  main!: THREE.WebGLRenderTarget;
  private comp!: THREE.WebGLRenderTarget;
  private full!: THREE.WebGLRenderTarget;
  private aoRt!: THREE.WebGLRenderTarget;
  private aoRt2!: THREE.WebGLRenderTarget;
  private shRt!: THREE.WebGLRenderTarget;
  private shRt2!: THREE.WebGLRenderTarget;
  private dofRt!: THREE.WebGLRenderTarget;
  private dofRt2!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private ups: THREE.WebGLRenderTarget[] = [];
  private pAO: Pass;
  private pAOb: Pass;
  private pSh: Pass;
  private pShb: Pass;
  private pComp: Pass;
  private pCopy = new Pass('uniform sampler2D tA; void main(){ outColor=texelFetch(tA,ivec2(gl_FragCoord.xy),0); }', { tA: { value: null } });
  private pCoc: Pass;
  private pDof: Pass;
  private pDofFill: Pass;
  private pDown: Pass;
  private pUp: Pass;
  private pEv: Pass;
  /** Göz uyumu: son iki karenin ortalama parlaklığı (1×1) */
  private ev = [hdrTarget(1, 1), hdrTarget(1, 1)];
  private evCut = true;
  private pFinal: Pass;
  clouds: Clouds | null;
  shadows: SunShadows;
  reflection: Reflection;
  casters: THREE.Object3D[] = [];
  post: PostParams = { speed: 0, fade: 0, fadeColor: new THREE.Color(0, 0, 0), rain: 0, focus: 0, aperture: 0, flare: 1 };
  scale = 1;
  width = 1;
  height = 1;
  private vp = new THREE.Matrix4();
  private ivp = new THREE.Matrix4();
  private frame = 0;

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, public cam: THREE.PerspectiveCamera, public q: Quality, waterY: number) {
    this.fullQ = { ...q };
    this.reflects = q.reflection > 0;
    this.shadows = new SunShadows(r, scene, q.shadow);
    this.reflection = new Reflection(waterY, q.reflection);
    this.clouds = q.clouds ? new Clouds(r, q.clouds, this.drift) : null;
    const nf = { uNF: { value: new THREE.Vector2() } };
    const LIN = `uniform vec2 uNF; float lin(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }`;
    this.pAO = new Pass(
      `${LIN} uniform sampler2D tDepth; uniform vec2 uPx; uniform vec4 uP; uniform float uRad;
       vec3 vp(vec2 uv){ float z=lin(texture(tDepth,uv).r); return vec3((uv*2.0-1.0)*uP.xy*z,-z); }
       void main(){
         float d0=texture(tDepth,vUv).r; if(d0>=0.99999){ outColor=vec4(1.0,1.0,0.0,1.0); return; }
         vec3 P=vp(vUv); vec2 e=uPx;
         vec3 r1=vp(vUv+vec2(e.x,0))-P,l1=P-vp(vUv-vec2(e.x,0)),u1=vp(vUv+vec2(0,e.y))-P,d1=P-vp(vUv-vec2(0,e.y));
         vec3 dx=abs(r1.z)<abs(l1.z)?r1:l1, dy=abs(u1.z)<abs(d1.z)?u1:d1; vec3 N=normalize(cross(dx,dy));
         float R=uRad*(1.0+min(-P.z,300.0)*0.018); float pr=clamp(R/(uP.y*-P.z)*0.5/uPx.y,3.0,64.0);
         float nz=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
         float occ=0.0; const int N1=12; for(int i=0;i<N1;i++){ float a=(float(i)+nz)*2.399963; float rr=sqrt((float(i)+0.5)/float(N1)); vec2 o=vec2(cos(a),sin(a))*rr*pr*uPx; vec3 Q=vp(vUv+o)-P; float l=length(Q); float c=dot(Q,N)/(l+1e-4)-0.10; occ+=max(c,0.0)*smoothstep(R*1.6,R*0.35,l); }
         float ao=clamp(1.0-occ/float(N1)*2.7,0.0,1.0); outColor=vec4(ao,-P.z/uNF.y,0.0,1.0); }`,
      { tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uP: { value: new THREE.Vector4() }, uRad: { value: 1.7 }, ...nf },
    );
    const blur = (ch: string) =>
      `uniform sampler2D tA; uniform vec2 uDir; void main(){ vec4 c=texture(tA,vUv); float z0=c.${ch}; vec4 s=c*0.2; float w=0.2; for(int i=1;i<=4;i++){ for(int k=-1;k<=1;k+=2){ vec4 q=texture(tA,vUv+uDir*float(i*k)); float g=exp(-float(i*i)*0.11)*exp(-abs(q.${ch}-z0)/(z0*0.035+1e-5)); s+=q*g*0.2; w+=g*0.2; } } outColor=vec4(s/w); }`;
    this.pAOb = new Pass(blur('g'), { tA: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.pSh = new Pass(
      `${GLSL_COMMON} ${LIN} uniform sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform float uFrame; uniform float uStr;
       void main(){ float d=texture(tDepth,vUv).r; vec4 w=uInvVP*vec4(vUv*2.0-1.0,d*2.0-1.0,1.0); vec3 P=w.xyz/w.w; vec3 rd=P-uCam; float L=length(rd); rd/=L; float zz=lin(d)/uNF.y; L=min(L,420.0);
         float j=fract(ign(gl_FragCoord.xy)+uFrame*0.618034); float mu=dot(rd,uSunDir); float g=0.74; float ph=(1.0-g*g)/(12.566*pow(1.0+g*g-2.0*g*mu,1.5))+0.02;
         float s=0.0; float n=float(SN); for(int i=0;i<SN;i++){ float u=(float(i)+j)/n; float t=L*u*u; float dt=2.0*u*L/n; vec3 p=uCam+rd*t; vec3 c1=shadowUv(1,p); float v; if(inside(c1,0.02)>0.5) v=textureLod(uShadow1,vec3(c1.xy,c1.z-0.0002),0.0); else { vec3 c2=shadowUv(2,p); v=inside(c2,0.02)>0.5?textureLod(uShadow2,vec3(c2.xy,c2.z-0.0003),0.0):1.0; }
           float den=uFog.x*exp(-clamp(uFog.y*(p.y-uFog.z),-3.0,20.0))+0.00012; s+=v*den*dt*exp(-t*0.004); }
         outColor=vec4(uSunColor*s*ph*uStr*cloudShadow(uCam), zz); }`,
      { ...U, tDepth: { value: null }, uInvVP: { value: this.ivp }, uCam: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uStr: { value: 1 }, ...nf },
      { SN: Math.max(8, q.shafts) },
    );
    this.pShb = new Pass(blur('a'), { tA: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.pComp = new Pass(
      `${GLSL_COMMON} ${LIN} uniform sampler2D tCol,tDepth,tAO,tSh,tCloud; uniform mat4 uInvVP; uniform vec3 uCam; uniform vec4 uOn; uniform vec2 uSlab; uniform vec2 uAoPx; uniform vec4 uFlat; uniform vec2 uDrift;
       ${this.clouds ? CLOUD_SHAPE : ''}
       // Hacimsel bulutun kapalı olduğu kademelerde tek katlı bulut örtüsü: hem alttan hem üstten görünür
       float cloudN(vec2 p,float lod){ vec2 q=(p+uDrift)*0.00019; return textureLod(uNoise,q,lod).r*0.55+textureLod(uNoise,q*2.7+0.21,lod).g*0.28+textureLod(uNoise,q*8.3+0.6,lod).b*0.17; }
       vec4 sheet(vec3 rd,float tp){
         vec3 P=uCam+rd*tp; float lod=clamp(log2(tp/1400.0),0.0,4.0); float th=mix(0.62,0.36,uFlat.x)-uFlat.w*0.13; float n=cloudN(P.xz,lod); float a=smoothstep(th,th+0.11,n); if(a<0.004) return vec4(0.0,0.0,0.0,1.0);
         float thick=smoothstep(th+0.02,th+0.26,n); float n2=cloudN(P.xz+normalize(uSunDir.xz+1e-4)*150.0,lod+1.0); float lit=clamp(0.5+(n-n2)*3.6,0.0,1.0); float mu=max(dot(rd,uSunDir),0.0);
         vec3 up=skyRadiance(vec3(0.0,1.0,0.0),4.0), hor=skyRadiance(normalize(vec3(rd.x,0.12,rd.z)),4.0); float top=rd.y<0.0?1.0:0.0;
         vec3 L=uSunColor*(0.05+0.26*lit*(1.0-0.55*thick)+0.10*top+(0.8*pow(mu,16.0)+0.16*pow(mu,3.0))*(1.0-0.85*thick))*(1.0-uFlat.z*0.55)+mix(hor,up,0.4)*mix(1.05,0.60,thick*(1.0-top))*(1.0-uFlat.z*0.55);
         if(uFlat.w>0.01){ float lump=smoothstep(th+0.04,th+0.30,cloudN(P.xz*1.7+900.0,lod)); L*=mix(1.0,0.35+1.5*lump*lump+0.5*lit*top,uFlat.w); }
         L+=vec3(0.62,0.70,1.0)*uFlash*0.5*lit; float ft=fogTrans(uCam,P)*exp(-tp*0.000085); a*=smoothstep(13000.0,6000.0,tp)*0.97; return vec4(mix(fogColor3(rd),L,ft)*a,1.0-a); }
       // Kapalı gökte örtünün üstü kabartmadır: yükseklik alanı ışınla taranır, yumuşak kabuğunda birikir
       float nz(vec2 q,float l){ float S=256.0/exp2(l); vec2 x=q*S+0.5, i=floor(x), f=x-i; return textureLod(uNoise,(i+f*f*(3.0-2.0*f)-0.5)/S,l).r*2.0-1.0; }
       float puff(vec2 p,bool det){ vec2 q=(p+uDrift)*0.00046; float a=nz(q,2.0), b=nz(q*2.7+0.31,2.0); float h=0.64*smoothstep(0.0,0.50,sqrt(a*a+0.003))+0.27*smoothstep(0.0,0.50,sqrt(b*b+0.002));
         if(det){ float d=nz(q*7.9+0.7,2.0); h+=0.11*smoothstep(0.0,0.5,abs(d)); } return h; }
       float surf(vec2 p,bool det){ return mix(uSlab.x+(uSlab.y-uSlab.x)*0.36,uSlab.y+6.0,puff(p,det)); }
       vec4 relief(vec3 rd,float rl){
         float t=uCam.y>uSlab.y?(uSlab.y-uCam.y)/rd.y:0.0; if(t<0.0||t>9000.0) return vec4(0.0,0.0,0.0,1.0); t+=ign(gl_FragCoord.xy)*(4.0+t*0.004);
         float sl=length(rd.xz)*1.15-rd.y; float T=1.0, hn=0.0; vec3 S=vec3(0.0), L=vec3(0.0); bool lit=false; float mu=max(dot(rd,uSunDir),0.0);
         vec3 amb=mix(skyRadiance(normalize(vec3(rd.x,0.12,rd.z)),4.0),skyRadiance(vec3(0.0,1.0,0.0),4.0),0.6);
         for(int i=0;i<46;i++){ vec3 P=uCam+rd*t; if(P.y>uSlab.y+8.0||t>9000.0||t>rl) break; float h=surf(P.xz,t<1800.0); float g=P.y-h;
           if(g>0.0){ t+=max(g/sl,3.0+t*0.005); lit=false; continue; }
           if(!lit){ lit=true; float e=16.0+t*0.012; vec3 N=normalize(vec3(h-surf(P.xz+vec2(e,0.0),false),e,h-surf(P.xz+vec2(0.0,e),false)));
             hn=clamp((h-uSlab.x)/(uSlab.y-uSlab.x),0.0,1.0); float sh=0.0; for(int k=1;k<4;k++){ vec3 q=P+uSunDir*float(k*k)*24.0; sh=max(sh,smoothstep(-20.0,70.0,surf(q.xz,false)-q.y)); }
             float w=clamp(dot(N,uSunDir)*0.6+0.4,0.0,1.0)*(1.0-0.8*sh); L=uSunColor*(0.015+0.30*w+0.55*pow(mu,5.0)*(1.0-0.75*sh))+amb*(0.08+0.72*hn*hn)+vec3(0.62,0.70,1.0)*uFlash*0.4*hn;
             float ft=fogTrans(uCam,P)*exp(-t*0.00012); L=mix(fogColor3(rd),L,ft); }
           float ds=9.0+t*0.008; float st=exp(-ds*0.055*clamp(-g/46.0,0.04,1.0)); S+=T*(1.0-st)*L; T*=st; if(T<0.02){ T=0.0; break; } t+=ds; }
         return vec4(S,T); }
       void main(){ vec3 c=texture(tCol,vUv).rgb; c=min(max(c,0.0),vec3(900.0)); if(any(isnan(c))) c=vec3(0.0); float d=texture(tDepth,vUv).r; vec4 w=uInvVP*vec4(vUv*2.0-1.0,d*2.0-1.0,1.0); vec3 P=w.xyz/w.w; bool sky=d>=0.99999;
         if(uOn.x>0.5&&!sky){ float z=lin(d)/uNF.y; float s=0.0,ws=0.0; for(int i=0;i<4;i++){ vec2 o=(vec2(i&1,i>>1)-0.5)*uAoPx; vec2 q=texture(tAO,vUv+o).rg; float g=1.0/(abs(q.g-z)/z*60.0+0.02); s+=q.r*g; ws+=g; } float ao=s/ws; float ft=fogTrans(uCam,P); float lum=dot(c,vec3(0.3,0.5,0.2)); ao=mix(1.0,ao,ft*0.92); vec3 mb=max(vec3(ao),ao*(ao*(ao*0.35+0.15)+0.55)); c*=mix(vec3(ao*ao*0.35+ao*0.65),vec3(1.0),0.0); }
         if(uOn.z>0.5){ bool can=sky||uCam.y>uSlab.x-4.0||P.y>uSlab.x; if(can){ vec4 k=texture(tCloud,vUv); float rl=length(P-uCam);
           ${this.clouds ? `if(!sky&&rl<${CLOUD_NEAR}.0){ float q=0.0; for(int i=0;i<3;i++) q+=shapeD(uCam+(P-uCam)*(float(i)+0.5)/3.0,0.0,true); float T=exp(-q/3.0*0.034*rl); c=c*T+(k.a<0.99?k.rgb/(1.0-k.a):vec3(0.0))*(1.0-T); } else` : ''}
           c=c*k.a+k.rgb; } }
         else if(uFlat.x>0.66&&uCam.y>uSlab.x){ vec3 rv=P-uCam; float rl=sky?1e9:length(rv); vec3 rd=normalize(rv); float top=surf(uCam.xz,true);
           if(uCam.y>top){ if(rd.y<0.06){ vec4 k=relief(rd,rl); c=c*k.a+k.rgb; } }
           // bulutun içi: çıkışa yaklaştıkça açılan sis
           float dp=max(top-uCam.y,0.0)+12.0*smoothstep(12.0,-6.0,uCam.y-top); float ex=rd.y>0.02?dp/rd.y:900.0; ex=min(min(ex,rl),900.0); vec3 hz=mix(skyRadiance(rd,4.0),skyRadiance(vec3(0.0,1.0,0.0),4.0),0.6)*0.72+uSunColor*0.03+vec3(0.62,0.70,1.0)*uFlash*0.5; c=mix(hz,c,uCam.y>top+12.0?1.0:exp(-ex*0.014*smoothstep(uSlab.x,uSlab.x+50.0,uCam.y))); }
         else if(uFlat.x>0.001){ vec3 rv=P-uCam; float rl=length(rv); vec3 rd=rv/rl; float dy=uFlat.y-uCam.y; float tp=dy/rd.y; if(tp>0.0&&tp<13000.0&&(sky||rl>tp)){ vec4 k=sheet(rd,tp); c=c*k.a+k.rgb; }
           if(abs(dy)<90.0){ float th=mix(0.62,0.36,uFlat.x)-uFlat.w*0.13; float in1=smoothstep(90.0,10.0,abs(dy))*smoothstep(th-0.05,th+0.12,cloudN(uCam.xz,0.0)); vec3 hz=mix(skyRadiance(rd,4.0),skyRadiance(vec3(0.0,1.0,0.0),4.0),0.5)*0.9+uSunColor*0.05; c=mix(c,hz,in1*(1.0-exp(-min(rl,400.0)*0.02))); } }
         if(uOn.y>0.5) c+=texture(tSh,vUv).rgb;
         outColor=vec4(c,1.0); }`,
      { ...U, tCol: { value: null }, tDepth: { value: null }, tAO: { value: null }, tSh: { value: null }, tCloud: { value: null }, uInvVP: { value: this.ivp }, uCam: { value: new THREE.Vector3() }, uOn: { value: new THREE.Vector4() }, uSlab: { value: new THREE.Vector2() }, uAoPx: { value: new THREE.Vector2() }, uFlat: { value: new THREE.Vector4() }, uDrift: { value: this.drift }, ...(this.clouds?.shape ?? {}), ...nf },
    );
    // Alan derinliği üç adım: yarı çözünürlükte süz ve bulanıklık yarıçapını yaz, seyrek diskle topla, küçük diskle doldur
    const DISK = (n: number) => `float r=sqrt(float(i)/${n}.0); float t=float(i)*2.399963; vec2 o=vec2(cos(t),sin(t))*r*18.0*uPx;`;
    this.pCoc = new Pass(
      `${LIN} uniform sampler2D tCol,tDepth; uniform vec2 uPx; uniform vec2 uF;
       float coc(vec2 uv){ float z=lin(texture(tDepth,uv).r); return clamp((z-uF.x)/z*uF.y,-1.0,1.0); }
       void main(){ vec3 s=vec3(0); float w=0.0,m=0.0,n=1.0; for(int i=0;i<4;i++){ vec2 uv=vUv+vec2(float(i&1)-0.5,float(i>>1)-0.5)*uPx; vec3 c=min(texture(tCol,uv).rgb,vec3(60.0)); float k=1.0/(1.0+max(c.r,max(c.g,c.b))*0.04); s+=c*k; w+=k; float q=coc(uv); m+=q*0.25; n=min(n,q); }
         outColor=vec4(s/w,n<-0.02?n:m); }`,
      { tCol: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uF: { value: new THREE.Vector2() }, ...nf },
    );
    this.pDof = new Pass(
      `uniform sampler2D tA; uniform vec2 uPx;
       void main(){ vec4 a=texture(tA,vUv); float c0=a.a; float R=max(abs(c0),0.03); float w=mix(1.0,0.25,smoothstep(0.05,0.4,R)); vec3 s=a.rgb*w;
         // disk pikselin kendi bulanıklığı kadar açılır: küçük yarıçapta da örnek yeter
         for(int i=1;i<36;i++){ ${DISK(36)} vec4 q=texture(tA,vUv+o*R); float c=q.a; float m=c<0.0?-c:min(c,abs(c0)+0.05); float d=r*R; float g=smoothstep(d*0.75-0.01,d+0.015,m); s+=q.rgb*g; w+=g; }
         // yakındaki bulanık nesne, ardındaki net yüzeye taşar
         float sp=0.0; for(int i=1;i<14;i++){ ${DISK(14)} vec4 q=texture(tA,vUv+o); float g=smoothstep(r-0.12,r+0.04,-q.a)*smoothstep(0.0,0.1,max(c0,0.0)-q.a); s+=q.rgb*g*3.0; w+=g*3.0; sp+=g; }
         outColor=vec4(s/w,max(abs(c0),min(1.0,sp/6.0)*0.3)); }`,
      { tA: { value: null }, uPx: { value: new THREE.Vector2() } },
    );
    this.pDofFill = new Pass(
      `uniform sampler2D tA; uniform vec2 uPx;
       void main(){ vec4 a=texture(tA,vUv); float c0=abs(a.a); vec3 s=a.rgb; float w=1.0;
         for(int i=1;i<17;i++){ ${DISK(17)} vec4 q=texture(tA,vUv+o*0.26*c0); float g=smoothstep(0.02,0.1,abs(q.a)); s+=q.rgb*g; w+=g; }
         outColor=vec4(s/w,smoothstep(0.03,0.22,c0)); }`,
      { tA: { value: null }, uPx: { value: new THREE.Vector2() } },
    );
    this.pDown = new Pass(
      `uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst; vec3 S(vec2 o){ vec3 c=texture(tA,vUv+o*uPx).rgb; if(uFirst>0.5) c=min(c,vec3(120.0))/(1.0+dot(c,vec3(0.25))*0.18); return c; }
       void main(){ vec3 a=S(vec2(-2,2)),b=S(vec2(0,2)),c=S(vec2(2,2)),d=S(vec2(-2,0)),e=S(vec2(0)),f=S(vec2(2,0)),g=S(vec2(-2,-2)),h=S(vec2(0,-2)),i=S(vec2(2,-2)),j=S(vec2(-1,1)),k=S(vec2(1,1)),l=S(vec2(-1,-1)),m=S(vec2(1,-1));
         outColor=vec4(e*0.125+(a+c+g+i)*0.03125+(b+d+f+h)*0.0625+(j+k+l+m)*0.125,1.0); }`,
      { tA: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    );
    this.pUp = new Pass(
      `uniform sampler2D tA,tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 s=vec3(0); s+=texture(tA,vUv+vec2(-1,1)*uPx).rgb+texture(tA,vUv+vec2(1,1)*uPx).rgb+texture(tA,vUv+vec2(-1,-1)*uPx).rgb+texture(tA,vUv+vec2(1,-1)*uPx).rgb; s+=2.0*(texture(tA,vUv+vec2(0,1)*uPx).rgb+texture(tA,vUv+vec2(0,-1)*uPx).rgb+texture(tA,vUv+vec2(1,0)*uPx).rgb+texture(tA,vUv+vec2(-1,0)*uPx).rgb); s+=4.0*texture(tA,vUv).rgb; outColor=vec4(mix(texture(tB,vUv).rgb,s/16.0,uK),1.0); }`,
      { tA: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.6 } },
    );
    // Kadrajın ortalama parlaklığı (log2, poz sonrası), zamanla yumuşatılır; karanlığa ağır, aydınlığa çabuk alışılır
    this.pEv = new Pass(
      `uniform sampler2D tA,tP; uniform float uX,uDt,uCut;
       void main(){ float s=0.0,w=0.0; for(int j=0;j<7;j++) for(int i=0;i<11;i++){ vec2 q=(vec2(i,j)+0.5)/vec2(11.0,7.0); vec2 d=q-vec2(0.5,0.45); float k=exp(-dot(d,d)*3.0); vec3 c=texture(tA,q).rgb; s+=k*log2(max(dot(c,vec3(0.2126,0.7152,0.0722))*uX,0.0006)); w+=k; }
         float e=s/w, p=texture(tP,vec2(0.5)).r; float r=e<p?0.9:2.2; outColor=vec4(uCut>0.5||isnan(p)?e:mix(p,e,1.0-exp(-uDt*r)),0.0,0.0,1.0); }`,
      { tA: { value: null }, tP: { value: null }, uX: { value: 1 }, uDt: { value: 0.016 }, uCut: { value: 1 } },
    );
    this.pFinal = new Pass(
      `${AGX} uniform sampler2D tCol,tBloom,tDof,tDepth,uNoise; uniform vec4 uA; uniform vec4 uB; uniform vec3 uTint,uGain,uFadeC,uWB; uniform vec4 uC; uniform vec3 uSunS; uniform vec3 uSunCol; uniform float uT; uniform vec2 uRes; uniform float uDofOn; uniform sampler2D tEv; uniform vec4 uEv;
       float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
       vec3 fetch(vec2 uv){ vec3 c=texture(tCol,uv).rgb; if(uDofOn>0.5){ vec4 d=texture(tDof,uv); c=mix(c,d.rgb,d.a); } return c; }
       vec2 drops(vec2 uv,float t){ vec2 o=vec2(0); for(int k=0;k<2;k++){ float s=k==0?6.0:11.0; vec2 g=uv*vec2(uRes.x/uRes.y,1.0)*s; g.y+=t*(k==0?0.35:0.12)*(1.0+0.0); vec2 id=floor(g); vec2 f=fract(g)-0.5; float n=h21(id+float(k)*31.0); float life=fract(n*7.0+t*(0.25+n*0.3)); vec2 c=(vec2(h21(id+3.1),h21(id+7.7))-0.5)*0.6; c.y+=(life-0.5)*0.15; float r=0.05+0.16*h21(id+1.9); float d=length((f-c)*vec2(1.0,0.85)); float m=smoothstep(r,r*0.2,d)*step(0.62,n)*smoothstep(1.0,0.6,life)*smoothstep(0.0,0.06,life); o+=(f-c)*m*1.6; } return o; }
       void main(){
         vec2 uv=vUv; vec2 cc=uv-0.5; float asp=uRes.x/uRes.y; float r2=dot(cc*vec2(asp*0.72,1.0),cc*vec2(asp*0.72,1.0));
         if(uC.y>0.01){ vec2 dr=drops(uv,uT)*uC.y; uv-=dr*0.22; }
         vec3 col; float sp=uC.x; vec2 dir=cc*sp*0.085*smoothstep(0.03,0.42,r2);
         float ca=(0.0010+sp*0.0030)*r2*4.0; float jit=h21(gl_FragCoord.xy+fract(uT)*61.0);
         if(sp>0.02){ vec3 s=vec3(0); for(int i=0;i<8;i++){ float f=(float(i)+jit)/8.0; vec2 q=uv-dir*f; s+=vec3(fetch(q+cc*ca).r,fetch(q).g,fetch(q-cc*ca).b); } col=s/8.0; }
         else col=vec3(fetch(uv+cc*ca).r,fetch(uv).g,fetch(uv-cc*ca).b);
         vec3 bl=texture(tBloom,uv).rgb; col+=bl*uA.y*0.16; col=mix(col,bl,0.035*uA.y);
         // Güneş parlaması
         if(uSunS.z>0.001){ vec2 q=(vUv-uSunS.xy)*vec2(asp,1.0); float d=length(q); vec3 sc=uSunCol*uSunS.z; col+=sc*(0.020/(1.0+d*d*60.0)+0.012*exp(-d*5.0)); float an=atan(q.y,q.x); col+=sc*0.010*exp(-d*7.0)*pow(abs(sin(an*3.0+0.6)),24.0);
           vec2 gd=vec2(0.5)-uSunS.xy; for(int i=0;i<4;i++){ float k=0.55+float(i)*0.42; vec2 gp=uSunS.xy+gd*k*1.0; float gr=0.035+0.03*float(i); float gl=length((vUv-gp)*vec2(asp,1.0)); vec3 gc=i==0?vec3(1.0,0.6,0.3):i==1?vec3(0.5,0.9,0.7):i==2?vec3(0.6,0.6,1.0):vec3(1.0,0.8,0.5); col+=sc*gc*0.0018*smoothstep(gr,gr*0.72,gl); } }
         col*=uA.x*uWB*exp2(clamp((uEv.x-texture(tEv,vec2(0.5)).r)*uEv.y,uEv.z,uEv.w));
         col=agx(col);
         // Görünüm: gölge tonu, ışık tonu, kontrast, doygunluk
         col=col*uGain+uTint*(1.0-col); float L=dot(col,vec3(0.2126,0.7152,0.0722)); col=pow(max(col,0.0),vec3(uB.y*1.10)); L=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(L),col,uB.x*1.24);
         col=agxEotf(col); col=clamp(col,0.0,1.0);
         float vig=1.0-smoothstep(0.18,0.95,r2)*0.42; col*=vig;
         float gr=(h21(gl_FragCoord.xy+fract(uT*7.13)*311.0)-0.5); col+=gr*(0.008+0.008*(1.0-L));
         col=mix(col,uFadeC,uC.z);
         outColor=vec4(col+(h21(gl_FragCoord.xy*1.3+7.0)-0.5)/255.0,1.0); }`,
      {
        tCol: { value: null }, tBloom: { value: null }, tDof: { value: null }, tDepth: { value: null }, uNoise: U.uNoise, uA: { value: new THREE.Vector4(1, 1, 0, 0) }, uB: { value: new THREE.Vector4(1, 1, 0, 0) },
        uTint: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uWB: { value: new THREE.Vector3(1, 1, 1) }, uFadeC: { value: this.post.fadeColor }, uC: { value: new THREE.Vector4() }, uSunS: { value: new THREE.Vector3() }, uSunCol: U.uSunColor, uT: U.uTime,
        uRes: { value: new THREE.Vector2() }, uDofOn: { value: 0 }, tEv: { value: null }, uEv: { value: new THREE.Vector4() },
      },
    );
  }

  setSize(cssW: number, cssH: number) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const full = cssW * dpr * cssH * dpr;
    const k = Math.min(1, Math.sqrt(this.q.maxPixels / full)) * this.scale;
    const w = Math.max(320, Math.round((cssW * dpr * k) / 8) * 8);
    const h = Math.max(180, Math.round((cssH * dpr * k) / 8) * 8);
    if (w !== this.width || h !== this.height) this.allocate(w, h);
  }
  /** Hedef dokuları tam bu boyda kurar (fotoğraf modu ekrandan büyük çizebilir). */
  allocate(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.r.setPixelRatio(1);
    this.r.setSize(w, h, false);
    for (const t of [this.main, this.comp, this.full, this.aoRt, this.aoRt2, this.shRt, this.shRt2, this.dofRt, this.dofRt2, ...this.mips, ...this.ups]) t?.dispose();
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = hdrTarget(w, h, { samples: this.q.msaa, depthBuffer: true, depthTexture: dt });
    this.comp = hdrTarget(w, h);
    this.full = hdrTarget(w, h, { depthBuffer: true, depthTexture: dt });
    this.aoRt = hdrTarget(w / 2, h / 2);
    this.aoRt2 = hdrTarget(w / 2, h / 2);
    this.shRt = hdrTarget(w / 4, h / 4);
    this.shRt2 = hdrTarget(w / 4, h / 4);
    this.dofRt = hdrTarget(w / 2, h / 2);
    this.dofRt2 = hdrTarget(w / 2, h / 2);
    this.mips = [];
    this.ups = [];
    let mw = w;
    let mh = h;
    for (let i = 0; i < 6; i++) {
      mw = Math.max(2, mw >> 1);
      mh = Math.max(2, mh >> 1);
      this.mips.push(hdrTarget(mw, mh));
      if (i < 5) this.ups.push(hdrTarget(mw, mh));
    }
    this.clouds?.setSize((w / (this.q.clouds > 1 ? 2.5 : 3.5)) | 0, (h / (this.q.clouds > 1 ? 2.5 : 3.5)) | 0);
    this.reflection.setSize(w, h);
  }

  /** Başarım kısması: kademenin kendi değerlerinden geriye doğru kapatır, 0'da hepsi geri gelir. */
  shed(k: number) {
    const { q, fullQ: f } = this;
    q.ao = f.ao && k < 3;
    q.shafts = k < 3 ? f.shafts : 0;
    q.dof = f.dof && k < 3;
    this.reflects = f.reflection > 0 && k < 2;
    this.cloudsOn = k < 3;
    this.shadows.every = k < 1 ? 2 : 4;
  }
  reflects = true;
  /** Bulut kayması (hacimsel ve düz örtü ortak) */
  readonly drift = new THREE.Vector2();
  private cloudsOn = true;
  private fullQ: Quality;

  /** Ölçülen ortalama parlaklık (geliştirme) */
  meter() {
    const b = new Uint16Array(4);
    this.r.readRenderTargetPixels(this.ev[0], 0, 0, 1, 1, b);
    return THREE.DataUtils.fromHalfFloat(b[0]);
  }

  /** Bütün gölgelendiricileri sürücüye verir. Tarayıcı destekliyorsa koşut derlenirler; bitince çözülür. */
  compile(): Promise<unknown> {
    const { r } = this;
    r.setRenderTarget(this.main);
    const jobs: Promise<unknown>[] = [r.compileAsync(this.scene, this.cam), this.shadows.compile(this.casters)];
    for (const p of [...Pass.fresh]) jobs.push(p.compile(r, p === this.pFinal ? null : this.full));
    r.setRenderTarget(null);
    return Promise.all(jobs);
  }

  /** Sahne kesmesi: zamansal geçmişi sıfırla. */
  cut() {
    this.clouds?.cut();
    this.evCut = true;
    this.shadows.farDirty = true;
  }

  render(m: Mood, focus: THREE.Vector3, waterVisible: boolean, dt = 0.016) {
    const { r, scene, cam } = this;
    this.frame = (this.frame + 1) % 1024;
    cam.updateMatrixWorld();
    U.uEye.value.copy(cam.position);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.ivp.copy(this.vp).invert();
    const dir = cam.getWorldDirection(new THREE.Vector3());
    scene.updateMatrixWorld();
    const auto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    this.shadows.update(focus, dir, U.uSunDir.value, this.casters);
    this.reflection.render(r, scene, cam, waterVisible);

    r.setRenderTarget(this.main);
    r.clear(true, true, false);
    r.render(scene, cam);
    scene.matrixWorldAutoUpdate = auto;

    const depth = this.main.depthTexture!;
    const nf = [cam.near, cam.far] as const;
    const th = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    if (this.q.ao) {
      const u = this.pAO.u;
      u.tDepth.value = depth;
      u.uNF.value.set(...nf);
      u.uPx.value.set(1 / this.aoRt.width, 1 / this.aoRt.height);
      u.uP.value.set(th * cam.aspect, th, 0, 0);
      this.pAO.render(r, this.aoRt);
      this.pAOb.u.tA.value = this.aoRt.texture;
      this.pAOb.u.uDir.value.set(1 / this.aoRt.width, 0);
      this.pAOb.render(r, this.aoRt2);
      this.pAOb.u.tA.value = this.aoRt2.texture;
      this.pAOb.u.uDir.value.set(0, 1 / this.aoRt.height);
      this.pAOb.render(r, this.aoRt);
    }
    const vol = this.cloudsOn ? this.clouds : null;
    vol?.render(depth, cam, this.vp, this.ivp, m);
    const sh = this.q.shafts > 0 && m.shafts > 0.01;
    if (sh) {
      const u = this.pSh.u;
      u.tDepth.value = depth;
      u.uNF.value.set(...nf);
      u.uCam.value.copy(cam.position);
      u.uFrame.value = this.frame % 16;
      u.uStr.value = m.shafts * 1.15;
      this.pSh.render(r, this.shRt);
      this.pShb.u.tA.value = this.shRt.texture;
      this.pShb.u.uDir.value.set(1 / this.shRt.width, 0);
      this.pShb.render(r, this.shRt2);
      this.pShb.u.tA.value = this.shRt2.texture;
      this.pShb.u.uDir.value.set(0, 1 / this.shRt.height);
      this.pShb.render(r, this.shRt);
    }
    {
      const u = this.pComp.u;
      u.tCol.value = this.main.texture;
      u.tDepth.value = depth;
      u.tAO.value = this.aoRt.texture;
      u.tSh.value = this.shRt.texture;
      u.tCloud.value = vol?.texture ?? null;
      u.uNF.value.set(...nf);
      u.uCam.value.copy(cam.position);
      u.uOn.value.set(this.q.ao ? 1 : 0, sh ? 1 : 0, vol ? 1 : 0, 0);
      u.uSlab.value.set(m.cloudBase, m.cloudTop);
      u.uFlat.value.set(vol ? 0 : m.cloudCover, m.cloudBase, m.cloudDark, m.storm * m.night);
      u.uAoPx.value.set(1 / this.aoRt.width, 1 / this.aoRt.height);
      this.pComp.render(r, this.comp);
    }
    // Saydam efektler: derinlik ana geçişten ödünç alınır, bulutların üstüne eklenir
    this.pCopy.u.tA.value = this.comp.texture;
    this.pCopy.render(r, this.full);
    const mask = cam.layers.mask;
    cam.layers.set(LAYER.FX);
    scene.matrixWorldAutoUpdate = false;
    const clear = r.autoClear;
    r.autoClear = false;
    r.render(scene, cam);
    r.autoClear = clear;
    scene.matrixWorldAutoUpdate = auto;
    cam.layers.mask = mask;
    const dof = this.q.dof && this.post.focus > 0 && this.post.aperture > 0.001;
    if (dof) {
      const u = this.pCoc.u;
      u.tCol.value = this.full.texture;
      u.tDepth.value = depth;
      u.uNF.value.set(...nf);
      u.uPx.value.set(1 / this.width, 1 / this.height);
      u.uF.value.set(this.post.focus, this.post.aperture);
      this.pCoc.render(r, this.dofRt);
      for (const [p, a, b] of [[this.pDof, this.dofRt, this.dofRt2], [this.pDofFill, this.dofRt2, this.dofRt]] as const) {
        p.u.tA.value = a.texture;
        p.u.uPx.value.set(1 / a.width, 1 / a.height).multiplyScalar(this.height / 1080);
        p.render(r, b);
      }
    }
    // Bloom zinciri
    let src: THREE.WebGLRenderTarget = this.full;
    for (let i = 0; i < this.mips.length; i++) {
      this.pDown.u.tA.value = src.texture;
      this.pDown.u.uPx.value.set(1 / src.width, 1 / src.height);
      this.pDown.u.uFirst.value = i === 0 ? 1 : 0;
      this.pDown.render(r, this.mips[i]);
      src = this.mips[i];
    }
    {
      const e = this.pEv.u;
      e.tA.value = src.texture;
      e.tP.value = this.ev[0].texture;
      e.uX.value = m.exposure;
      e.uDt.value = dt;
      e.uCut.value = this.evCut ? 1 : 0;
      this.evCut = false;
      this.pEv.render(r, this.ev[1]);
      this.ev.reverse();
    }
    for (let i = this.ups.length - 1; i >= 0; i--) {
      this.pUp.u.tA.value = src.texture;
      this.pUp.u.tB.value = this.mips[i].texture;
      this.pUp.u.uPx.value.set(1 / src.width, 1 / src.height);
      this.pUp.u.uK.value = 0.62;
      this.pUp.render(r, this.ups[i]);
      src = this.ups[i];
    }
    const u = this.pFinal.u;
    u.tCol.value = this.full.texture;
    u.tBloom.value = this.ups[0].texture;
    u.tDof.value = this.dofRt.texture;
    u.uDofOn.value = dof ? 1 : 0;
    u.uA.value.set(m.exposure, m.bloom, 0, 0);
    u.uB.value.set(m.sat, m.contrast, 0, 0);
    u.tEv.value = this.ev[0].texture;
    const E = (k: 'key' | 'str' | 'lo' | 'hi') => EV.gun[k] + (EV.gece[k] - EV.gun[k]) * m.night;
    u.uEv.value.set(E('key'), E('str'), E('lo'), E('hi'));
    u.uTint.value.set(...m.tint);
    u.uGain.value.set(...m.gain);
    // Göz uyumu: güneşin rengine kısmi beyaz dengesi (sıcaklık kalır, sepya olmaz)
    const sc = U.uSunColor.value;
    const lum = sc.r * 0.2126 + sc.g * 0.7152 + sc.b * 0.0722;
    const k = m.moon > 0.5 ? 0 : 0.2 + 0.2 * Math.min(1, m.sunEl / 20);
    const wb = [sc.r, sc.g, sc.b].map((v) => Math.min(1.7, Math.pow(lum / Math.max(v, lum * 0.04), k)));
    u.uWB.value.set(wb[0], wb[1], wb[2]);
    u.uC.value.set(this.post.speed, this.post.rain, this.post.fade, 0);
    u.uRes.value.set(this.width, this.height);
    // Güneşin ekran konumu ve (yaklaşık) görünürlüğü
    const s = U.uSunDir.value.clone().multiplyScalar(cam.far * 0.5).add(cam.position).project(cam);
    const front = dir.dot(U.uSunDir.value) > 0;
    const edge = Math.max(Math.abs(s.x), Math.abs(s.y));
    u.uSunS.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, front ? this.post.flare * Math.max(0, 1 - Math.max(0, edge - 0.9) * 4) * (m.moon > 0.5 ? 0.15 : 1) : 0);
    this.pFinal.render(r, null);
  }
}
