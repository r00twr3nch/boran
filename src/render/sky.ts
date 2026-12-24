import * as THREE from 'three';
import { Pass, hdrTarget } from './fullscreen';
import { GLSL_COMMON, LAYER, U } from './shared';
import { DEG, lerp } from '../core/math';

/** Günün bir anını tarif eden bütün ışık/hava parametreleri. */
export interface Mood {
  sunAz: number; // derece, kuzeyden saat yönünde
  sunEl: number;
  sunPower: number;
  turbidity: number;
  dust: [number, number, number]; // sisin/pusun çarpanı
  fog: number;
  fogFall: number;
  haze: number;
  env: number; // ortam ışığı çarpanı
  exposure: number;
  night: number; // yıldız + pencere ışığı
  moon: number;
  wind: number;
  wet: number;
  cloudCover: number; // 0..1
  cloudDensity: number;
  cloudBase: number;
  cloudTop: number;
  cloudDark: number;
  cloudShadow: number;
  sat: number;
  contrast: number;
  tint: [number, number, number]; // gölge tonu
  gain: [number, number, number]; // ışık tonu
  bloom: number;
  shafts: number;
  storm: number;
}

const BASE: Mood = {
  sunAz: 110, sunEl: 32, sunPower: 1, turbidity: 1.2, dust: [1, 1, 1], fog: 0.0004, fogFall: 0.018, haze: 0.00003, env: 0.82, exposure: 1, night: 0, moon: 0,
  wind: 0.5, wet: 0, cloudCover: 0.42, cloudDensity: 1, cloudBase: 620, cloudTop: 1050, cloudDark: 0, cloudShadow: 0.45, sat: 1.06, contrast: 1.05,
  tint: [0, 0, 0], gain: [1, 1, 1], bloom: 0.7, shafts: 1, storm: 0,
};
export const MOODS: Record<string, Mood> = {
  safak: { ...BASE, sunAz: 97, sunEl: 4.6, turbidity: 1.5, fog: 0.0011, fogFall: 0.036, dust: [1.0, 0.98, 1.02], exposure: 1.52, contrast: 1.12, cloudCover: 0.44, tint: [0.008, 0.004, 0.026], gain: [1.05, 0.99, 0.95], shafts: 1.0, wind: 0.3, bloom: 0.9, cloudShadow: 0.15, night: 0.18 },
  sabah: { ...BASE, sunAz: 118, sunEl: 27, turbidity: 0.9, fog: 0.00026, exposure: 0.98, contrast: 1.12, gain: [1.015, 1, 0.985], cloudCover: 0.4, shafts: 1.1 },
  ogle: { ...BASE, sunAz: 188, sunEl: 54, turbidity: 0.8, fog: 0.0002, exposure: 0.86, cloudCover: 0.46, contrast: 1.14, gain: [1.015, 1, 0.985], cloudShadow: 0.55, shafts: 0.8 },
  ikindi: { ...BASE, sunAz: 246, sunEl: 21, turbidity: 1.05, fog: 0.00026, dust: [1.04, 1.0, 0.94], exposure: 1.02, contrast: 1.16, cloudCover: 0.4, gain: [1.03, 1, 0.965], shafts: 0.65, wind: 0.62 },
  gunbatimi: { ...BASE, sunAz: 268, sunEl: 5.4, turbidity: 1.7, fog: 0.00055, fogFall: 0.034, dust: [1.04, 0.97, 0.98], exposure: 1.46, contrast: 1.13, cloudCover: 0.52, tint: [0.012, 0.0, 0.03], gain: [1.04, 0.985, 0.97], sat: 1.12, bloom: 1, shafts: 1.0, cloudShadow: 0.1, wind: 0.5 },
  boran: { ...BASE, sunAz: 215, sunEl: 34, sunPower: 0.0042, moon: 1, turbidity: 1.2, fog: 0.0019, fogFall: 0.026, haze: 0.00011, dust: [0.86, 0.95, 1.08], exposure: 15, night: 1, wind: 2.1, wet: 1, cloudCover: 0.8, cloudDensity: 1.25, cloudBase: 300, cloudTop: 780, cloudDark: 0.6, cloudShadow: 0.3, sat: 0.88, contrast: 1.12, tint: [0.004, 0.006, 0.014], gain: [0.98, 1, 1.05], bloom: 1.25, shafts: 0.8, storm: 1 },
  gece: { ...BASE, sunAz: 205, sunEl: 40, sunPower: 0.0034, env: 1.15, moon: 1, fog: 0.0007, dust: [0.85, 0.95, 1.12], exposure: 11, night: 1, wind: 0.5, wet: 0.4, cloudCover: 0.3, cloudDark: 0.3, bloom: 1.2, shafts: 0.6, sat: 0.86, tint: [0.002, 0.005, 0.013], gain: [0.95, 1, 1.07] },
  sabah2: { ...BASE, sunAz: 95, sunEl: 8.5, turbidity: 1.25, fog: 0.00036, fogFall: 0.05, dust: [1.02, 1.0, 1.0], exposure: 1.3, contrast: 1.15, sat: 1.1, cloudCover: 0.32, wet: 0.2, tint: [0.006, 0.003, 0.018], gain: [1.05, 1, 0.95], shafts: 0.8, bloom: 0.95, wind: 0.35, cloudShadow: 0.15 },
};
export type MoodName = keyof typeof MOODS;

export function lerpMood(a: Mood, b: Mood, t: number): Mood {
  const o = {} as Record<string, unknown>;
  for (const k of Object.keys(a) as (keyof Mood)[]) {
    const x = a[k];
    const y = b[k];
    if (Array.isArray(x)) o[k] = x.map((v, i) => lerp(v, (y as number[])[i], t));
    else if (k === 'sunPower' || k === 'exposure') o[k] = Math.exp(lerp(Math.log(x as number), Math.log(y as number), t));
    else if (k === 'sunAz') {
      let d = (y as number) - (x as number);
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      o[k] = (x as number) + d * t;
    } else o[k] = lerp(x as number, y as number, t);
  }
  return o as unknown as Mood;
}

const ATMO = /* glsl */ `
const float RE = 6360.0, RA = 6460.0;
uniform float uTurb; uniform vec3 uSunD; uniform float uSunP; uniform float uNightK; uniform float uStorm;
const vec3 bR = vec3(5.802, 13.558, 33.1) * 1e-3;
const vec3 bO = vec3(0.650, 1.881, 0.085) * 1e-3;
float bM(){ return 3.996e-3 * uTurb; }
float rs(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r; float h=b*b-c; if(h<0.0) return -1.0; h=sqrt(h); float t=-b-h; return t>0.0? t : -b+h; }
bool hitG(vec3 o, vec3 d){ float b=dot(o,d), c=dot(o,o)-RE*RE; float h=b*b-c; return h>0.0 && -b-sqrt(h)>0.0; }
vec3 dens(float h){ return vec3(exp(-h/8.0), exp(-h/1.2), max(0.0,1.0-abs(h-25.0)/15.0)); }
vec3 ext(vec3 d){ return bR*d.x + bM()*1.11*d.y + bO*d.z; }
vec3 trans(vec3 p, vec3 d){ float L=rs(p,d,RA); vec3 s=vec3(0); float dt=L/8.0; for(int i=0;i<8;i++){ s+=ext(dens(length(p+d*(float(i)+0.5)*dt)-RE))*dt; } return exp(-s); }
vec3 atmosphere(vec3 dir){
  vec3 o=vec3(0.0,RE+0.75,0.0);
  float L=rs(o,dir,RA); bool g=hitG(o,dir); if(g) L=rs(o,dir,RE);
  float mu=dot(dir,uSunD);
  float pr=0.0596831*(1.0+mu*mu); const float G=0.78; float pm=0.1193662*((1.0-G*G)*(1.0+mu*mu))/((2.0+G*G)*pow(1.0+G*G-2.0*G*mu,1.5));
  vec3 T=vec3(1), S=vec3(0); float tp=0.0;
  for(int i=0;i<20;i++){ float t=L*pow((float(i)+1.0)/20.0,2.0); float dt=t-tp; vec3 p=o+dir*(tp+dt*0.5); tp=t;
    float h=length(p)-RE; vec3 d=dens(h); vec3 e=ext(d); vec3 st=exp(-e*dt);
    vec3 up=p/length(p); float sh=smoothstep(-0.10,0.05,dot(up,uSunD));
    vec3 ts=trans(p,uSunD)*(hitG(p,uSunD)?0.0:1.0);
    vec3 sc=(bR*d.x*pr+bM()*d.y*pm)*ts;
    // çoklu saçılım yaklaşığı
    vec3 msT=exp(-ext(vec3(8.0,1.2,15.0)*0.32)/max(uSunD.y+0.12,0.09)*0.55);
    sc+=(bR*d.x+bM()*d.y)*msT*sh*0.055;
    S+=T*(sc-sc*st)/max(e,1e-7); T*=st; }
  vec3 col=S*22.0*uSunP;
  if(g){ vec3 ts=trans(o,uSunD)*max(uSunD.y,0.0); col+=T*vec3(0.20,0.165,0.12)/3.14159*22.0*uSunP*(ts+vec3(0.10,0.12,0.16)*smoothstep(-0.1,0.3,uSunD.y)); }
  // gece gökyüzünün kendi ışıması
  col+=vec3(0.0035,0.0058,0.0115)*uNightK*(0.55+0.45*smoothstep(0.6,-0.1,dir.y));
  float gray=dot(col,vec3(0.3,0.5,0.2)); col=mix(col,vec3(gray)*vec3(0.80,0.95,1.2)*0.9,uStorm*0.75);
  return col;
}
`;

/** Fizik tabanlı gökyüzü: LUT üretimi, gök kubbe, güneş rengi, IBL. */
export class Sky {
  mood: Mood = { ...MOODS.sabah };
  readonly sunDir = new THREE.Vector3();
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  readonly dome: THREE.Mesh;
  private lut = hdrTarget(512, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
  private pass: Pass;
  private pmrem: THREE.PMREMGenerator;
  private envRt: THREE.WebGLRenderTarget | null = null;
  private dirtyEnv = true;
  private envAge = 1;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.pass = new Pass(`${ATMO} void main(){ float ph=(vUv.x-0.5)*6.2831853, th=(vUv.y-0.5)*3.14159265; vec3 d=vec3(cos(th)*cos(ph), sin(th), cos(th)*sin(ph)); outColor=vec4(min(atmosphere(d),vec3(400.0)),1.0); }`, {
      uTurb: { value: 1 }, uSunD: { value: new THREE.Vector3() }, uSunP: { value: 1 }, uNightK: { value: 0 }, uStorm: { value: 0 },
    });
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.lut.texture.mapping = THREE.EquirectangularReflectionMapping;
    U.uSkyLUT.value = this.lut.texture;
    this.light.layers.enableAll();
    scene.add(this.light, this.light.target);

    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...U, uMoon: { value: 0 }, uStars: { value: 0 } },
      vertexShader: `out vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `in vec3 vD; layout(location=0) out vec4 outColor; ${GLSL_COMMON}
        uniform float uMoon; uniform float uStars;
        float h3(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float stars(vec3 d){ float s=0.0; for(int k=0;k<2;k++){ float sc=k==0?190.0:330.0; vec3 p=d*sc; vec3 i=floor(p); float r=h3(i+float(k)*9.0); vec3 c=i+0.5+0.35*(vec3(h3(i+1.7),h3(i+3.1),h3(i+5.3))-0.5); float dd=length(p-c); float m=step(k==0?0.985:0.975,r); float tw=0.75+0.25*sin(uTime*(2.0+r*30.0)+r*900.0); s+=m*smoothstep(0.42,0.0,dd)*(k==0?1.6:0.55)*tw*(0.35+fract(r*517.0)); } return s; }
        void main(){
          vec3 d=normalize(vD); vec3 c=skyRadiance(d,0.0);
          float mu=dot(d,uSunDir);
          if(uMoon<0.5){
            float sd=smoothstep(0.99984,0.99993,mu); vec3 sc=uSunColor*(sd*900.0+pow(max(mu,0.0),1800.0)*18.0+pow(max(mu,0.0),180.0)*0.35);
            c+=sc*smoothstep(-0.02,0.02,d.y);
          } else {
            // Ay
            vec3 r=normalize(cross(uSunDir,vec3(0.0,1.0,0.0))), u=cross(r,uSunDir); vec2 q=vec2(dot(d,r),dot(d,u))/0.026;
            float l=length(q); if(l<1.0&&mu>0.0){ float z=sqrt(1.0-l*l); float ph=clamp(dot(vec3(q,z),normalize(vec3(-0.45,0.25,0.85))),0.0,1.0); float mr=texture(uNoise,q*0.22+0.3).r*0.6+texture(uNoise,q*0.5).g*0.4; c=mix(c,vec3(0.95,0.93,0.86)*(0.35+0.9*smoothstep(0.35,0.7,mr))*ph*0.55,smoothstep(1.0,0.93,l)); }
            c+=uSunColor*(pow(max(mu,0.0),900.0)*1.6+pow(max(mu,0.0),60.0)*0.09);
          }
          if(uStars>0.01&&d.y>-0.05){ vec3 g=normalize(vec3(0.35,0.45,0.82)); float band=exp(-pow(dot(d,g)*3.2,2.0)); float mw=texture(uNoise,d.xz*0.7+d.y).r*texture(uNoise,d.zy*1.3).g; c+=uStars*(stars(d)*vec3(0.85,0.93,1.1)*0.075+band*mw*vec3(0.30,0.34,0.46)*0.028)*smoothstep(-0.02,0.25,d.y); }
          // Karacadağ silüeti ve uzak sırtlar
          float az=atan(d.z,d.x); float rid=0.0;
          float karaca=exp(-pow((abs(abs(az)-3.14159)-0.12)*2.1,2.0))*0.060;
          float hills=(texture(uNoise,vec2(az*0.35,0.13)).r-0.35)*0.030+(texture(uNoise,vec2(az*1.4,0.63)).g-0.4)*0.010;
          rid=max(karaca+hills*0.35,hills);
          float m=smoothstep(0.0012,-0.0012,d.y-rid); vec3 hz=fogColor3(d); c=mix(c,hz*mix(0.80,0.96,smoothstep(0.02,-0.02,d.y)),m*0.85);
          c+=uFlash*vec3(0.55,0.62,0.9)*0.10;
          outColor=vec4(c,1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1000; // en son: derinlik testi boşa giden pikselleri eler
    this.dome.layers.enable(LAYER.REFLECT);
    scene.add(this.dome);
  }

  apply(m: Mood, dt = 0, force = false) {
    this.mood = m;
    const el = m.sunEl * DEG;
    const az = m.sunAz * DEG;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    U.uSunDir.value.copy(this.sunDir);
    const T = this.transmittance(m.sunEl, m.turbidity);
    const p = 15 * m.sunPower * (m.storm > 0.5 ? 0.75 : 1);
    U.uSunColor.value.setRGB(T[0] * p, T[1] * p, T[2] * p);
    if (m.moon > 0.5) U.uSunColor.value.multiply(new THREE.Color(0.72, 0.88, 1.18));
    this.light.color.copy(U.uSunColor.value);
    this.light.intensity = 1;
    this.light.position.copy(this.sunDir).multiplyScalar(1000);
    this.light.target.position.set(0, 0, 0);
    U.uFog.value.set(m.fog, m.fogFall, -20, m.haze);
    U.uFogTint.value.setRGB(...m.dust);
    U.uWind.value.z = m.wind;
    U.uWind.value.w = m.storm;
    U.uWet.value = m.wet;
    U.uCloudSh.value.y = m.cloudShadow;
    U.uNight.value = m.night;
    const dm = this.dome.material as THREE.ShaderMaterial;
    dm.uniforms.uMoon.value = m.moon > 0.5 ? 1 : 0;
    dm.uniforms.uStars.value = m.night * (1 - m.storm * 0.0);
    const u = this.pass.u;
    u.uTurb.value = m.turbidity;
    u.uSunD.value.copy(this.sunDir);
    u.uSunP.value = m.sunPower;
    u.uNightK.value = m.night;
    u.uStorm.value = m.storm;
    this.pass.render(this.renderer, this.lut);
    this.renderer.setRenderTarget(null);
    this.dirtyEnv = true;
    this.envAge += dt;
    if (force) this.envAge = 1;
    this.refreshEnv();
    this.scene.environmentIntensity = m.env;
  }
  private refreshEnv() {
    if (!this.dirtyEnv || this.envAge < 0.35) return;
    this.envAge = 0;
    this.dirtyEnv = false;
    const old = this.envRt;
    this.envRt = this.pmrem.fromEquirectangular(this.lut.texture);
    this.scene.environment = this.envRt.texture;
    old?.dispose();
  }

  /** Güneş yönünde atmosfer geçirgenliği (gölgelendiricideki modelle aynı). */
  private transmittance(elDeg: number, turb: number): [number, number, number] {
    const RE = 6360;
    const RA = 6460;
    const el = elDeg * DEG;
    const oy = RE + 0.75;
    const dx = Math.cos(el);
    const dy = Math.sin(el);
    const b = oy * dy;
    const L = -b + Math.sqrt(b * b - oy * oy + RA * RA);
    const n = 40;
    const s = [0, 0, 0];
    const bR = [5.802e-3, 13.558e-3, 33.1e-3];
    const bO = [0.65e-3, 1.881e-3, 0.085e-3];
    const bM = 3.996e-3 * turb * 1.11;
    let tp = 0;
    for (let i = 0; i < n; i++) {
      const t = L * Math.pow((i + 1) / n, 2);
      const dt = t - tp;
      const m = tp + dt / 2;
      tp = t;
      const h = Math.hypot(dx * m, oy + dy * m) - RE;
      const r = Math.exp(-h / 8);
      const mi = Math.exp(-h / 1.2);
      const oz = Math.max(0, 1 - Math.abs(h - 25) / 15);
      for (let k = 0; k < 3; k++) s[k] += (bR[k] * r + bM * mi + bO[k] * oz) * dt;
    }
    return s.map((v) => Math.exp(-v)) as [number, number, number];
  }
}
