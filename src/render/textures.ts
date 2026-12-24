import * as THREE from 'three';
import { Pass, hdrTarget } from './fullscreen';
import { yaziHaritasi } from './yazi';

/** Pişirilen yüzey katmanları. */
export const TEX = {
  BAZALT: 0, // sur taşı: iri kesme bazalt
  EV: 1, // ev duvarı: moloz/ince yonu bazalt, beyaz derz
  KALKER: 2, // açık renk kalker kesme taş
  SIVA: 3, // eskimiş kireç sıva
  DAM: 4, // toprak dam
  AHSAP: 5,
  KALDIRIM: 6, // bazalt parke
  TOPRAK: 7,
  KURSUN: 8, // kurşun kubbe kaplaması
  KAYA: 9, // sütun bazalt / uçurum
  KILIM: 10,
  CIM: 11,
  TARLA: 12,
  KUM: 13,
  ANIZ: 14, // biçilmiş buğday: sıra sıra sap dibi, dökülmüş saman
  YAZI: 15, // yazı kuşağı: üst üste dört ayrı bölme
} as const;
export const TEX_COUNT = 16;
/** Bir doku karesinin kapladığı metre. */
export const TEX_SIZE = [4.6, 3.4, 3.2, 4, 5, 2, 3.2, 6, 4, 9, 2.2, 5, 7, 5, 4.2, 4];

const NOISE_LIB = /* glsl */ `
float h11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p + n * 17.0 + 3.1)); }
float vn(vec2 p, float per){
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
  vec2 a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(h21(a), h21(vec2(b.x,a.y)), f.x), mix(h21(vec2(a.x,b.y)), h21(b), f.x), f.y);
}
float fbm(vec2 p, float per, int oct){
  float s=0.0,a=0.5,n=0.0;
  for(int i=0;i<oct;i++){ s+=a*vn(p + float(i)*7.0, per); n+=a; a*=0.5; p*=2.0; per*=2.0; }
  return s/n;
}
// x: F1, y: F2, z: hücre kimliği
vec3 voro(vec2 p, float per, float jit){
  vec2 i=floor(p), f=fract(p); float d1=9.0,d2=9.0,id=0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y); vec2 c=mod(i+g,per); vec2 o=h22(c)*jit+0.5*(1.0-jit);
    float d=length(g+o-f);
    if(d<d1){d2=d1;d1=d;id=h21(c+3.7);} else if(d<d2) d2=d;
  }
  return vec3(d1,d2,id);
}
// Kesme taş duvar: x: derzden uzaklık (0 derz), y: taş kimliği, zw: taş içi konum
vec4 ashlar(vec2 uv, float rows, float cols, float jit, float gap){
  float ry = uv.y * rows; float r = floor(ry); float fy = fract(ry);
  float off = h11(mod(r, rows) + 3.0) ;
  float x = uv.x * cols + off; float c = floor(x);
  float rr = mod(r, rows);
  float j0 = (h21(vec2(mod(c, cols), rr)) - 0.5) * jit;
  float j1 = (h21(vec2(mod(c + 1.0, cols), rr)) - 0.5) * jit;
  float fx = x - c;
  if (fx < j0) { c -= 1.0; fx += 1.0; j1 = j0; j0 = (h21(vec2(mod(c, cols), rr)) - 0.5) * jit; }
  else if (fx > 1.0 + j1) { c += 1.0; fx -= 1.0; j0 = j1; j1 = (h21(vec2(mod(c + 1.0, cols), rr)) - 0.5) * jit; }
  float w = 1.0 + j1 - j0;
  vec2 q = vec2((fx - j0) / w, fy);
  vec2 e = min(q, 1.0 - q) * vec2(w / cols, 1.0 / rows);
  float rad = gap * 2.2;
  vec2 k = max(rad - e, 0.0);
  float d = rad - length(k);
  return vec4(clamp((d - 0.0) / gap, 0.0, 4.0), h21(vec2(mod(c, cols) + 0.5, rr + 11.0)), q);
}
`;

// Her katman: yükseklik (h), renk (a, sRGB), pürüz (r)
const LAYERS = /* glsl */ `
void bazalt(vec2 uv, out float h, out vec3 a, out float r){
  vec2 w = uv + (vec2(fbm(uv*8.0,8.0,3), fbm(uv*8.0+3.0,8.0,3))-0.5)*0.007;
  vec4 s = ashlar(w, 11.0, 7.0, 0.42, 0.0042);
  float face = fbm(uv*26.0,26.0,4); float big = fbm(uv*5.0,5.0,3);
  float m = smoothstep(0.35,1.2,s.x);
  vec3 pit = voro(uv*96.0,96.0,1.0);
  float por = step(0.42,s.y) * smoothstep(0.30,0.12,pit.x) * smoothstep(0.35,0.6,pit.z);
  float chip = smoothstep(0.62,0.8,fbm(uv*14.0+9.0,14.0,4)) * (1.0 - smoothstep(1.2,3.2,s.x));
  float bulge = 1.0 - pow(abs(s.z*2.0-1.0),3.0)*0.35 - pow(abs(s.w*2.0-1.0),3.0)*0.35;
  h = m*(0.56 + 0.12*s.y + 0.12*bulge + 0.16*face) - por*0.22 - chip*0.3 + (1.0-m)*0.22*fbm(uv*60.0,60.0,2);
  vec3 dark = vec3(0.265,0.262,0.268), warm = vec3(0.375,0.352,0.322), lite = vec3(0.46,0.445,0.425);
  a = mix(dark, warm, smoothstep(0.25,0.85,s.y)*0.75);
  a = mix(a, lite, smoothstep(0.82,0.98,h21(vec2(s.y,4.0)))*0.7);
  a *= 0.82 + 0.36*face; a *= 0.88 + 0.24*big;
  vec3 mortar = vec3(0.50,0.465,0.415)*(0.8+0.35*fbm(uv*40.0,40.0,3));
  a = mix(mortar, a, m); a *= 1.0 - por*0.45;
  float lich = smoothstep(0.64,0.78,fbm(uv*9.0+4.0,9.0,5)); a = mix(a, vec3(0.56,0.52,0.40), lich*0.30*m);
  r = mix(0.95, 0.74 + 0.2*face, m);
}
void ev(vec2 uv, out float h, out vec3 a, out float r){
  vec2 w = uv + (vec2(fbm(uv*10.0,10.0,3), fbm(uv*10.0+5.0,10.0,3))-0.5)*0.014;
  vec4 s = ashlar(w, 13.0, 8.0, 0.6, 0.0062);
  float face = fbm(uv*30.0,30.0,4);
  float m = smoothstep(0.3,1.0,s.x);
  h = m*(0.52 + 0.2*s.y + 0.26*face) + (1.0-m)*0.34;
  a = mix(vec3(0.25,0.248,0.255), vec3(0.40,0.378,0.352), s.y*s.y);
  a *= 0.78 + 0.42*face;
  vec3 mortar = vec3(0.70,0.668,0.60)*(0.82+0.3*fbm(uv*50.0,50.0,3));
  float worn = smoothstep(0.35,0.7,fbm(uv*4.0,4.0,3));
  a = mix(mix(mortar, a*1.1, worn*0.55), a, m);
  r = mix(0.96, 0.8 + 0.16*face, m);
}
void kalker(vec2 uv, out float h, out vec3 a, out float r){
  vec4 s = ashlar(uv + (fbm(uv*9.0,9.0,2)-0.5)*0.003, 8.0, 5.0, 0.3, 0.0034);
  float face = fbm(uv*34.0,34.0,4); float st = fbm(vec2(uv.x*22.0, uv.y*4.0),22.0,4);
  float m = smoothstep(0.35,1.1,s.x);
  float pits = smoothstep(0.7,0.85,fbm(uv*44.0+2.0,44.0,3));
  h = m*(0.62+0.08*s.y+0.14*face) - pits*0.16;
  a = mix(vec3(0.80,0.745,0.635), vec3(0.69,0.62,0.505), s.y);
  a *= 0.86+0.2*face; a = mix(a, vec3(0.45,0.41,0.35), smoothstep(0.55,0.8,st)*0.28);
  a = mix(vec3(0.52,0.47,0.40), a, m*0.8+0.2); a*=1.0-pits*0.22;
  r = 0.80+0.14*face;
}
void siva(vec2 uv, out float h, out vec3 a, out float r){
  float f = fbm(uv*7.0,7.0,5), g = fbm(uv*40.0,40.0,3);
  vec3 v = voro(uv*7.0 + (f-0.5)*1.5, 7.0, 1.0); float crack = smoothstep(0.035,0.0,v.y-v.x)*smoothstep(0.5,0.65,f);
  float peel = smoothstep(0.60,0.66,fbm(uv*5.0+7.0,5.0,5));
  h = 0.7 + 0.14*g - peel*0.4 - crack*0.25 + 0.1*f;
  a = mix(vec3(0.86,0.82,0.735), vec3(0.76,0.69,0.575), f);
  a = mix(a, vec3(0.52,0.47,0.41)*(0.8+0.4*g), peel*0.85); a *= 1.0-crack*0.4; a*=0.92+0.16*g;
  r = 0.92;
}
void dam(vec2 uv, out float h, out vec3 a, out float r){
  float f = fbm(uv*6.0,6.0,5), g = fbm(uv*46.0,46.0,3);
  vec3 v = voro(uv*16.0+(f-0.5)*1.4,16.0,1.0); float crack = smoothstep(0.06,0.0,v.y-v.x)*smoothstep(0.38,0.6,f);
  float straw = smoothstep(0.80,0.93,vn(vec2(uv.x*150.0+uv.y*60.0,uv.y*30.0-uv.x*10.0)*1.0,512.0));
  h = 0.55+0.28*f+0.14*g-crack*0.22;
  a = mix(vec3(0.62,0.535,0.415), vec3(0.735,0.655,0.525), f); a = mix(a, vec3(0.50,0.43,0.335), smoothstep(0.55,0.8,fbm(uv*3.0+2.0,3.0,4))*0.5);
  a *= 0.9+0.2*g; a = mix(a, vec3(0.80,0.71,0.50), straw*0.35); a*=1.0-crack*0.25;
  r = 0.97;
}
void ahsap(vec2 uv, out float h, out vec3 a, out float r){
  float p = uv.x*7.0; float id = h11(floor(p)+2.0); float e = min(fract(p),1.0-fract(p));
  float gr = fbm(vec2(uv.x*56.0, uv.y*5.0+id*9.0),56.0,4); float ring = 0.5+0.5*sin((uv.x*70.0+gr*7.0+id*20.0));
  float m = smoothstep(0.0,0.05,e);
  h = m*(0.6+0.2*gr+0.1*ring);
  a = mix(vec3(0.34,0.225,0.135), vec3(0.52,0.37,0.235), gr*0.7+id*0.3); a*=0.82+0.22*ring; a=mix(a,vec3(0.45,0.42,0.38),0.22); a*=0.35+0.65*m;
  r = 0.72+0.2*gr;
}
void kaldirim(vec2 uv, out float h, out vec3 a, out float r){
  vec2 w = uv+(vec2(fbm(uv*7.0,7.0,3),fbm(uv*7.0+3.0,7.0,3))-0.5)*0.03;
  vec4 s = ashlar(w, 13.0, 11.0, 0.55, 0.009);
  float face = fbm(uv*40.0,40.0,3); float m = smoothstep(0.2,1.3,s.x);
  float dome = 1.0-pow(length(s.zw-0.5)*1.5,2.5);
  h = m*(0.5+0.12*s.y+0.25*dome+0.12*face);
  a = mix(vec3(0.275,0.27,0.272), vec3(0.42,0.40,0.375), s.y); a*=0.82+0.32*face; a = mix(vec3(0.44,0.385,0.305),a,m);
  r = mix(0.95,0.60+0.2*face,m);
}
float kubbe(float d, float R){ return sqrt(max(1.0-d*d/(R*R),0.0)); }
void toprak(vec2 uv, out float h, out vec3 a, out float r){
  // toprağa yarı gömülü, her boydan çakıl: bazalt koyusu ve boz kireç; öbek öbek
  float f=fbm(uv*5.0,5.0,6), g=fbm(uv*60.0,60.0,3), ob=smoothstep(0.38,0.64,fbm(uv*6.0+3.0,6.0,4));
  vec2 w=uv+(vec2(vn(uv*96.0,96.0),vn(uv*96.0+7.0,96.0))-0.5)*0.0065;
  vec3 v=voro(w*27.0,27.0,1.0), v2=voro(w*63.0+0.5,63.0,1.0), v3=voro(w*140.0+0.3,140.0,1.0); float i1=fract(v.z*37.0), i2=fract(v2.z*41.0);
  float p1=kubbe(v.x,mix(0.09,0.21,i1*i1))*step(0.93-0.17*ob,v.z), p2=kubbe(v2.x,mix(0.13,0.33,i2))*step(0.90-0.36*ob,v2.z), p3=kubbe(v3.x,0.34)*step(0.84-0.30*ob,v3.z);
  h=0.4+0.4*f+0.12*g+max(max(p1*(0.13+0.11*i1),p2*(0.08+0.09*i2)),p3*0.06); a=mix(vec3(0.47,0.37,0.265),vec3(0.63,0.52,0.385),f); a*=0.86+0.26*g;
  a=mix(a,mix(vec3(0.33,0.30,0.27),vec3(0.62,0.54,0.43),fract(v3.z*29.0)),smoothstep(0.1,0.5,p3)*0.5);
  a=mix(a,mix(vec3(0.27,0.255,0.25),vec3(0.60,0.53,0.43),smoothstep(0.25,0.75,fract(v2.z*53.0))),smoothstep(0.05,0.45,p2)*0.82);
  a=mix(a,mix(vec3(0.25,0.24,0.245),vec3(0.58,0.52,0.43),smoothstep(0.35,0.8,fract(v.z*61.0))),smoothstep(0.05,0.45,p1)*0.88); r=0.96;
}
void kursun(vec2 uv, out float h, out vec3 a, out float r){
  float p=uv.x*6.0; float e=min(fract(p),1.0-fract(p)); float q=fract(uv.y*3.0+h11(floor(p))*0.5); float seam=max(smoothstep(0.06,0.0,e), smoothstep(0.02,0.0,min(q,1.0-q)));
  float f=fbm(uv*6.0,6.0,5), st=fbm(vec2(uv.x*36.0,uv.y*3.0),36.0,4);
  h=0.5+seam*0.4+0.12*f; a=mix(vec3(0.40,0.43,0.455),vec3(0.55,0.575,0.585),f); a=mix(a,vec3(0.68,0.69,0.67),smoothstep(0.55,0.8,st)*0.45); a*=1.0-seam*0.18; r=0.48+0.25*f;
}
void kaya(vec2 uv, out float h, out vec3 a, out float r){
  // kırık bazalt: iri bloklar, yatay basamaklar, ince çatlaklar, liken
  vec2 w=uv+(vec2(fbm(uv*5.0,5.0,4),fbm(uv*5.0+9.0,5.0,4))-0.5)*0.17;
  vec3 v=voro(w*6.0,6.0,1.0), v2=voro(w*17.0+0.5,17.0,1.0); float f=fbm(uv*11.0,11.0,6), g=fbm(uv*48.0,48.0,3);
  float c1=mix(1.0,smoothstep(0.0,0.10,v.y-v.x),0.12+0.88*smoothstep(0.38,0.60,fbm(uv*8.0+4.0,8.0,3))), c2=smoothstep(0.0,0.17,v2.y-v2.x);
  float led=0.5+0.5*sin((uv.y*7.0+(fbm(uv*4.0,4.0,4)-0.5)*2.2)*6.2831853); led=smoothstep(0.25,0.85,led);
  h=c1*(0.26+0.34*v.z)+0.13*c2*(0.4+v2.z)+0.20*f+0.20*led+0.05*g;
  a=mix(vec3(0.225,0.222,0.232),vec3(0.42,0.395,0.37),v.z*0.42+f*0.42+led*0.16); a*=0.46+0.54*c1; a*=0.80+0.20*c2; a*=0.74+0.40*f+0.14*g;
  a=mix(a,vec3(0.52,0.44,0.29),smoothstep(0.56,0.78,fbm(uv*6.0+2.0,6.0,5))*0.42); a=mix(a,vec3(0.45,0.47,0.38),smoothstep(0.60,0.80,fbm(uv*14.0+5.0,14.0,4))*0.34*c1); r=0.92;
}
void kilim(vec2 uv, out float h, out vec3 a, out float r){
  vec2 g = floor(uv*vec2(96.0,96.0)); vec2 c=(g+0.5)/96.0;
  float band=floor(c.y*8.0); float by=fract(c.y*8.0);
  float n=mod(band,4.0);
  vec3 kirmizi=vec3(0.60,0.115,0.09), lacivert=vec3(0.10,0.135,0.27), krem=vec3(0.86,0.77,0.60), hardal=vec3(0.80,0.51,0.13), siyah=vec3(0.10,0.075,0.07), yesil=vec3(0.13,0.31,0.23);
  float tx=abs(fract(c.x*(n<1.5?8.0:6.0))-0.5)*2.0; float ty=abs(by-0.5)*2.0;
  float dia=tx+ty;
  a = n<0.5? kirmizi : n<1.5? lacivert : n<2.5? kirmizi*0.85 : siyah;
  if(dia<0.86) a = n<0.5? krem : n<1.5? hardal : n<2.5? yesil : kirmizi;
  if(dia<0.55) a = n<0.5? lacivert : n<1.5? kirmizi : n<2.5? krem : hardal;
  if(dia<0.26) a = krem;
  if(by<0.09||by>0.91) a = mod(g.x,4.0)<2.0? krem : siyah;
  if(uv.x<0.045||uv.x>0.955) a=siyah;
  vec2 t=fract(uv*vec2(96.0,192.0)); float th=sin(t.x*3.14159)*0.5+sin(t.y*3.14159)*0.5; float f=fbm(uv*12.0,12.0,4);
  h=0.4+0.4*th; a*=0.75+0.3*th; a=mix(a,vec3(dot(a,vec3(0.33)))*1.15,0.12+0.2*f); r=0.98;
}
void cim(vec2 uv, out float h, out vec3 a, out float r){
  float f=fbm(uv*6.0,6.0,5), g=fbm(uv*70.0,70.0,3); float bl=vn(vec2(uv.x*180.0+sin(uv.y*50.0),uv.y*70.0),540.0);
  h=0.3+0.3*f+0.4*bl*g; a=mix(vec3(0.235,0.30,0.105),vec3(0.42,0.44,0.175),f); a=mix(a,vec3(0.56,0.50,0.27),smoothstep(0.5,0.8,fbm(uv*9.0+4.0,9.0,4))*0.55); a*=0.62+0.62*bl*0.7+0.25*g-0.1; r=0.95;
}
void tarla(vec2 uv, out float h, out vec3 a, out float r){
  float f=fbm(uv*8.0,8.0,5), g=fbm(uv*50.0,50.0,3); float row=0.5+0.5*sin((uv.y*12.0+(f-0.5)*0.35)*6.2831853);
  h=row*0.55+0.25*f+0.2*g; a=mix(vec3(0.33,0.225,0.145),vec3(0.53,0.40,0.275),row*0.55+f*0.45); a*=0.82+0.32*g; r=0.98;
}
void kum(vec2 uv, out float h, out vec3 a, out float r){
  // ince kum üstünde su dalgacıkları; aralarda her boydan çakıl öbekleri
  float f=fbm(uv*5.0,5.0,5), g=fbm(uv*110.0,110.0,3), cak=smoothstep(0.45,0.63,fbm(uv*4.0+2.0,4.0,5));
  float rp=0.5+0.5*sin((uv.y*19.0+uv.x*4.0+(fbm(uv*5.0+6.0,5.0,3)-0.5)*4.6)*6.2831853); rp*=(1.0-cak)*smoothstep(0.30,0.60,fbm(uv*3.0+8.0,3.0,3));
  vec3 v=voro(uv*21.0,21.0,1.0), v2=voro(uv*56.0+0.3,56.0,1.0), v3=voro(uv*130.0+0.7,130.0,1.0); float i1=fract(v.z*13.0), i2=fract(v2.z*17.0);
  float p1=kubbe(v.x,mix(0.16,0.40,i1))*step(0.93-0.42*cak,v.z), p2=kubbe(v2.x,mix(0.20,0.44,i2))*step(0.90-0.62*cak,v2.z), p3=kubbe(v3.x,0.42)*step(0.86-0.5*cak,v3.z);
  h=0.22+0.16*f+0.07*g+0.09*rp+max(max(p1*(0.34+0.22*i1),p2*0.24),p3*0.10);
  a=mix(vec3(0.60,0.52,0.40),vec3(0.71,0.64,0.515),f)*(0.90+0.20*g)*(0.95+0.08*rp); a=mix(a,a*vec3(0.80,0.78,0.76),cak*0.7);
  a=mix(a,mix(vec3(0.38,0.36,0.34),vec3(0.74,0.69,0.60),fract(v3.z*31.0)),step(0.05,p3)*0.55);
  a=mix(a,mix(vec3(0.31,0.30,0.30),vec3(0.70,0.64,0.55),fract(v2.z*41.0)),smoothstep(0.0,0.35,p2)*0.85);
  a=mix(a,mix(vec3(0.27,0.265,0.27),mix(vec3(0.68,0.63,0.55),vec3(0.52,0.39,0.31),step(0.7,fract(v.z*53.0))),fract(v.z*29.0)),smoothstep(0.0,0.35,p1)*0.92); r=0.90;
}
void aniz(vec2 uv, out float h, out vec3 a, out float r){
  float f=fbm(uv*6.0,6.0,5), g=fbm(uv*64.0,64.0,3); float ry=uv.y*22.0+(fbm(uv*9.0,9.0,2)-0.5)*0.5; float id=mod(floor(ry),22.0), fy=fract(ry);
  float n=vn(vec2(uv.x*190.0,id*3.0+h11(id)*40.0),190.0), k2=vn(vec2(uv.x*74.0,id*5.0+h11(id+9.0)*50.0),74.0); float stub=smoothstep(0.46,0.10,abs(fy-0.5+(k2-0.5)*0.42)*(0.8+0.6*k2))*smoothstep(0.30,0.66,n)*smoothstep(0.16,0.34,k2);
  float st=0.0; for(int i=0;i<90;i++){ float fi=float(i); vec2 c=vec2(h11(fi+1.0),h11(fi+140.0)); float an=(h11(fi+280.0)-0.5)*2.6; vec2 d=fract(uv-c+0.5)-0.5; vec2 q=vec2(cos(an)*d.x+sin(an)*d.y,-sin(an)*d.x+cos(an)*d.y); st=max(st,smoothstep(0.0034,0.0010,abs(q.y))*smoothstep(0.042,0.034,abs(q.x))); }
  h=0.30+0.25*f+0.12*g+0.42*stub+0.25*st; a=mix(vec3(0.47,0.375,0.255),vec3(0.60,0.495,0.345),f)*(0.86+0.26*g);
  a=mix(a,vec3(0.80,0.665,0.395)*(0.74+0.42*n),stub*0.86); a=mix(a,vec3(0.86,0.745,0.49),st*0.8); a=mix(a,vec3(0.72,0.60,0.37),smoothstep(0.45,0.8,fbm(uv*5.0+3.0,5.0,4))*0.4); r=0.94;
}
uniform sampler2D tY;
void yazi(vec2 uv, out float h, out vec3 a, out float r){
  float y=texture(tY,uv).r, face=fbm(uv*44.0,44.0,4), leke=fbm(uv*9.0,9.0,4), st=fbm(vec2(uv.x*30.0,uv.y*6.0),30.0,4);
  y*=1.0-0.5*smoothstep(0.58,0.78,fbm(uv*13.0+5.0,13.0,4)); // yer yer kütleşmiş
  float pits=smoothstep(0.72,0.86,fbm(uv*70.0+2.0,70.0,3)), q=fract(uv.x*2.0+floor(uv.y*4.0)*0.37), derz=1.0-smoothstep(0.0010,0.0030,abs(q-0.5)*0.5);
  h=0.18+0.64*y+0.10*face-0.10*pits-0.20*derz;
  a=mix(vec3(0.80,0.745,0.635),vec3(0.70,0.63,0.515),leke)*(0.86+0.2*face); a*=mix(0.56,1.06,smoothstep(0.0,0.75,y));
  a=mix(a,vec3(0.45,0.41,0.35),smoothstep(0.55,0.8,st)*0.25); a*=1.0-0.2*pits; a=mix(a,vec3(0.40,0.36,0.30),derz*0.6); r=0.82+0.12*face;
}
void evalLayer(int l, vec2 uv, out float h, out vec3 a, out float r){
  h=0.5;a=vec3(0.5);r=0.9;
  if(l==0) bazalt(uv,h,a,r); else if(l==1) ev(uv,h,a,r); else if(l==2) kalker(uv,h,a,r); else if(l==3) siva(uv,h,a,r);
  else if(l==4) dam(uv,h,a,r); else if(l==5) ahsap(uv,h,a,r); else if(l==6) kaldirim(uv,h,a,r); else if(l==7) toprak(uv,h,a,r);
  else if(l==8) kursun(uv,h,a,r); else if(l==9) kaya(uv,h,a,r); else if(l==10) kilim(uv,h,a,r); else if(l==11) cim(uv,h,a,r);
  else if(l==12) tarla(uv,h,a,r); else if(l==13) kum(uv,h,a,r); else if(l==14) aniz(uv,h,a,r); else yazi(uv,h,a,r);
}
`;

export interface SurfaceTextures {
  albedo: THREE.DataArrayTexture; // rgb: sRGB renk, a: yükseklik
  normal: THREE.DataArrayTexture; // xy: normal, z: pürüz, w: oyuk gölgesi
}

const NORMAL_STRENGTH = [5.2, 5.0, 3.4, 2.6, 2.4, 2.6, 5.5, 3.2, 3.0, 9.0, 1.6, 4.0, 4.2, 3.8, 3.6, 4.4];

export async function bakeSurfaces(r: THREE.WebGLRenderer, size: number, tick: (f: number) => Promise<void>): Promise<SurfaceTextures> {
  const uL = { value: 0 };
  const en = Math.min(1024, size);
  const yazi = new THREE.DataTexture(yaziHaritasi(en) as Uint8Array<ArrayBuffer>, en, en, THREE.RedFormat, THREE.UnsignedByteType);
  yazi.wrapS = yazi.wrapT = THREE.RepeatWrapping;
  yazi.minFilter = yazi.magFilter = THREE.LinearFilter;
  yazi.unpackAlignment = 1;
  yazi.needsUpdate = true;
  const tY = { value: yazi };
  const pH = new Pass(`${NOISE_LIB}${LAYERS} uniform int uL; void main(){ float h,r; vec3 a; evalLayer(uL, vUv, h, a, r); outColor = vec4(h, r, 0.0, 1.0); }`, { uL, tY });
  const pA = new Pass(`${NOISE_LIB}${LAYERS} uniform int uL; void main(){ float h,r; vec3 a; evalLayer(uL, vUv, h, a, r); outColor = vec4(clamp(a,0.0,1.0), clamp(h,0.0,1.0)); }`, { uL, tY });
  const tH = hdrTarget(size, size, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const pN = new Pass(
    `uniform sampler2D tH; uniform float uS; uniform float uK;
     float H(vec2 o){ return texture(tH, vUv + o / uS).r; }
     void main(){
       float hx = (H(vec2(1,0)) - H(vec2(-1,0))) + 0.5*(H(vec2(2,0)) - H(vec2(-2,0)));
       float hy = (H(vec2(0,1)) - H(vec2(0,-1))) + 0.5*(H(vec2(0,2)) - H(vec2(0,-2)));
       vec3 n = normalize(vec3(-hx*uK, -hy*uK, 1.0));
       float c = H(vec2(0)); float o = 0.0;
       for (int i=0;i<16;i++){ float an=float(i)*2.399963; float rr=sqrt(float(i)+0.5)*uS/1024.0*3.2; o += max(0.0, H(vec2(cos(an),sin(an))*rr) - c); }
       float ao = clamp(1.0 - o/16.0*3.2, 0.0, 1.0);
       outColor = vec4(n.xy*0.5+0.5, texture(tH, vUv).g, ao);
     }`,
    { tH: { value: tH.texture }, uS: { value: size }, uK: { value: 3 } },
  );
  const out = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.UnsignedByteType });
  const A = new Uint8Array(size * size * 4 * TEX_COUNT);
  const N = new Uint8Array(size * size * 4 * TEX_COUNT);
  const layerBytes = size * size * 4;
  for (let i = 0; i < TEX_COUNT; i++) {
    uL.value = i;
    pN.u.uK.value = NORMAL_STRENGTH[i] * (size / 1024);
    pH.render(r, tH);
    pA.render(r, out);
    r.readRenderTargetPixels(out, 0, 0, size, size, A.subarray(i * layerBytes, (i + 1) * layerBytes));
    pN.render(r, out);
    r.readRenderTargetPixels(out, 0, 0, size, size, N.subarray(i * layerBytes, (i + 1) * layerBytes));
    await tick((i + 1) / TEX_COUNT);
  }
  r.setRenderTarget(null);
  tH.dispose();
  out.dispose();
  yazi.dispose();
  const mk = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, size, size, TEX_COUNT);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(A, true), normal: mk(N, false) };
}

/**
 * Yakın plan dokusu: birkaç metreden yakına gelince ana dokunun üstüne biner.
 * Katmanlar: 0 bazalt (gaz gözenekleri), 1 kalker/sıva (tarak izi, kum tanesi), 2 toprak (çakıl, saman), 3 ahşap/kumaş (lif).
 * xy: eğim, z: renk çarpanı (0,5 = değişmez), w: açık renkli tane
 */
export const DETAIL_SIZE = [0.52, 0.46, 0.62, 0.4];
export function bakeDetail(r: THREE.WebGLRenderer, size = 512): THREE.DataArrayTexture {
  const uL = { value: 0 };
  const uS = { value: size };
  const lib = /* glsl */ `${NOISE_LIB}
    uniform int uL; uniform float uS;
    // x: yükseklik, y: renk, z: tane
    vec3 D(vec2 uv){
      if(uL==0){
        vec2 w=uv+(vec2(vn(uv*40.0,40.0),vn(uv*40.0+9.0,40.0))-0.5)*0.016;
        vec3 a=voro(w*19.0,19.0,1.0), b=voro(w*47.0+0.5,47.0,1.0); float sel=smoothstep(0.30,0.62,fbm(uv*5.0,5.0,3));
        float p1=smoothstep(0.36,0.20,a.x)*step(0.50,a.z)*(0.35+0.65*sel), p2=smoothstep(0.40,0.20,b.x)*step(0.38,b.z)*(0.25+0.75*sel); float g=fbm(uv*64.0,64.0,3), s=fbm(uv*11.0,11.0,4);
        float cry=smoothstep(0.80,0.92,vn(uv*190.0,190.0));
        return vec3(0.34*g+0.40*s-p1*0.60-p2*0.32, (0.86+0.26*g+0.12*(s-0.5))*(1.0-0.42*p1-0.26*p2), cry*(1.0-p1));
      }
      if(uL==1){
        float t=0.0; for(int i=0;i<2;i++){ float fi=float(i); vec2 q=i==0?vec2(uv.x*1.0+uv.y*1.0,uv.y-uv.x):vec2(uv.x-uv.y*2.0,uv.y+uv.x*2.0); float n=vn(vec2(q.x*46.0,q.y*5.0)+fi*13.0,460.0); t+=smoothstep(0.50,0.86,n)*(0.65-0.25*fi); }
        float g=fbm(uv*70.0,70.0,3), s=fbm(uv*9.0,9.0,4); vec3 b=voro(uv*36.0,36.0,1.0); float p=smoothstep(0.30,0.14,b.x)*step(0.74,b.z);
        return vec3(0.30*g+0.34*s-0.26*t-0.42*p, (0.88+0.20*g+0.10*(s-0.5))*(1.0-0.10*t-0.30*p), smoothstep(0.78,0.9,vn(uv*170.0,170.0)));
      }
      if(uL==2){
        vec3 a=voro(uv*24.0,24.0,1.0), b=voro(uv*61.0+0.5,61.0,1.0); float p1=smoothstep(0.42,0.16,a.x)*step(0.70,a.z), p2=smoothstep(0.44,0.14,b.x)*step(0.35,b.z); float g=fbm(uv*58.0,58.0,3), s=fbm(uv*8.0,8.0,4);
        float st=0.0; for(int i=0;i<34;i++){ float fi=float(i); vec2 c=vec2(h11(fi+1.0),h11(fi+40.0)); float an=h11(fi+80.0)*3.14159; vec2 d=abs(fract(uv-c+0.5)-0.5)*sign(fract(uv-c+0.5)-0.5); vec2 q=vec2(cos(an)*d.x+sin(an)*d.y,-sin(an)*d.x+cos(an)*d.y); float L=0.016+0.03*h11(fi+7.0); st=max(st,smoothstep(0.0026,0.0012,abs(q.y+q.x*q.x*4.0*(h11(fi+3.0)-0.5)))*step(abs(q.x),L)); }
        return vec3(0.34*g+0.30*s+0.46*p1+0.24*p2+0.22*st, (0.84+0.24*g+0.10*(s-0.5))*mix(1.0,0.72+0.55*a.z*a.z,p1)*mix(1.0,0.86+0.30*b.z,p2), st);
      }
      float f=fbm(vec2(uv.x*120.0,uv.y*9.0),360.0,3), g=fbm(uv*60.0,60.0,2), k=smoothstep(0.70,0.82,vn(vec2(uv.x*64.0,uv.y*6.0),192.0));
      return vec3(0.55*f+0.12*g-0.42*k, (0.80+0.40*f)*(1.0-0.30*k), 0.0);
    }`;
  const p = new Pass(
    `${lib} void main(){ float e=1.0/uS; vec3 c=D(vUv); float hx=D(vUv+vec2(e,0.0)).x-D(vUv-vec2(e,0.0)).x, hy=D(vUv+vec2(0.0,e)).x-D(vUv-vec2(0.0,e)).x;
      vec3 n=normalize(vec3(-hx*3.4,-hy*3.4,1.0)); outColor=vec4(n.xy*0.5+0.5,clamp(c.y*0.5,0.0,1.0),clamp(c.z,0.0,1.0)); }`,
    { uL, uS },
  );
  const out = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.UnsignedByteType });
  const bytes = size * size * 4;
  const D = new Uint8Array(bytes * 4);
  for (let i = 0; i < 4; i++) {
    uL.value = i;
    p.render(r, out);
    r.readRenderTargetPixels(out, 0, 0, size, size, D.subarray(i * bytes, (i + 1) * bytes));
  }
  r.setRenderTarget(null);
  out.dispose();
  const t = new THREE.DataArrayTexture(D as Uint8Array<ArrayBuffer>, size, size, 4);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(4, r.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}
/** Yakın plan dokusunu okur; `yk`: yakınlık ağırlığı */
export const GLSL_DETAIL = /* glsl */ `
uniform highp sampler2DArray uDetail;
float yakinlik(float d){ return 1.0-smoothstep(2.6,11.0,d); }
vec4 yakinDoku(float k, vec2 m, vec2 gx, vec2 gy){ vec4 d=textureGrad(uDetail,vec3(m,k),gx,gy); return vec4(d.xy*2.0-1.0,d.z*2.0,d.w); }
`;

/** Her yerde kullanılan 256² döşenebilir gürültü: r,g,b,a = farklı ölçek/tohumlarda fbm. */
export function bakeNoise(r: THREE.WebGLRenderer): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(256, 256, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
  new Pass(
    `${NOISE_LIB} void main(){ outColor = vec4(fbm(vUv*4.0,4.0,6), fbm(vUv*8.0+3.0,8.0,5), fbm(vUv*16.0+7.0,16.0,4), vn(vUv*64.0,64.0)); }`,
    {},
  ).render(r, rt);
  r.setRenderTarget(null);
  return rt.texture;
}

/** Yaprak kümesi atlası: 2x2 (dut/genel, kavak, söğüt/kamış, ot). RGBA, alfa = maske. */
export function bakeLeaves(r: THREE.WebGLRenderer): THREE.Texture {
  const size = 1024;
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
  new Pass(
    `${NOISE_LIB}
     vec4 over(vec4 b, vec4 t){ return vec4(mix(b.rgb,t.rgb,t.a), max(b.a,t.a)); }
     vec4 leaf(vec2 p, vec2 c, float ang, vec2 sz, vec3 col, float sharp){
       p-=c; float s=sin(ang),co=cos(ang); p=vec2(co*p.x+s*p.y,-s*p.x+co*p.y)/sz;
       float t=clamp(p.y*0.5+0.5,0.0,1.0); float w=sin(pow(t,sharp)*3.14159)*0.5;
       float d=w-abs(p.x)*0.5; if(abs(p.y)>1.0) d=-1.0;
       float a=smoothstep(0.0,0.05,d); float vein=smoothstep(0.05,0.0,abs(p.x))*0.25+0.10*smoothstep(0.6,1.0,sin(p.y*22.0+abs(p.x)*9.0));
       return vec4(col*(0.72+0.4*t+vein+p.x*0.16), a);
     }
     void main(){
       vec2 q=floor(vUv*2.0), p=fract(vUv*2.0)*2.0-1.0; int k=int(q.x+q.y*2.0);
       vec4 o=vec4(0.30,0.36,0.14,0.0);
       if(k==3){ // ot
         o.rgb=vec3(0.45,0.5,0.2);
         for(int i=0;i<46;i++){ float fi=float(i); float x=(h11(fi+1.0)*1.7-0.85); float ht=0.7+h11(fi+9.0)*1.1; float ben=(h11(fi+5.0)-0.5)*0.7;
           float y=(p.y+1.0)/ht; float cx=x+ben*y*y; float w=0.030*(1.0-y); float a=step(abs(p.x-cx),w)*step(y,1.0); o=over(o,vec4(mix(vec3(0.22,0.28,0.10),vec3(0.62,0.62,0.30),y)*(0.8+0.4*h11(fi)),a)); }
       } else {
         int n = k==0? 190 : k==1? 210 : 170;
         for(int i=0;i<9;i++){ float fi=float(i)+float(k)*50.0; float an=h11(fi+400.0)*6.2831; vec2 dr=vec2(cos(an),sin(an)); float al=dot(p,dr), ac=dot(p,vec2(-dr.y,dr.x))+0.06*sin(al*7.0+fi); float a=step(0.0,al)*step(al,0.82)*step(abs(ac),0.013*(1.1-al)); if(k!=2) o=over(o,vec4(vec3(0.15,0.11,0.07),a)); }
         for(int i=0;i<n;i++){ float fi=float(i)+float(k)*200.0; float an=h11(fi)*6.2831; float rad=pow(h11(fi+31.0),0.62)*(k==2?0.80:0.90); an+=sin(floor(h11(fi+51.0)*9.0)*2.4)*0.35;
           vec2 c=vec2(cos(an),sin(an))*rad; vec3 col=mix(vec3(0.20,0.27,0.085),vec3(0.44,0.49,0.17),h11(fi+77.0));
           vec2 sz= k==0? vec2(0.060,0.088) : k==1? vec2(0.056,0.062) : vec2(0.021,0.150);
           float rot= k==2? (h11(fi+3.0)-0.5)*0.9+3.14159 : an+1.57+(h11(fi+3.0)-0.5)*2.4;
           o=over(o,leaf(p,c,rot,sz*(0.75+0.5*h11(fi+13.0)),col*(0.6+0.4*float(i)/float(n)), k==1?0.62:0.8)); }
       }
       outColor=o;
     }`,
    {},
  ).render(r, rt);
  // Mip'lerde alfa kapsamasını korumak için CPU tarafında zincir kur
  const base = new Uint8Array(size * size * 4);
  r.readRenderTargetPixels(rt, 0, 0, size, size, base);
  rt.dispose();
  r.setRenderTarget(null);
  // Kenar renginin siyaha/yeşile kanamaması için alfa=0 pikselleri komşu yaprak tonuyla kalır (o.rgb başlangıcı).
  const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: base, width: size, height: size }];
  let w = size;
  let prev = base;
  while (w > 1) {
    const n = w >> 1;
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sa = 0;
        for (let j = 0; j < 4; j++) {
          const k = ((y * 2 + (j >> 1)) * w + x * 2 + (j & 1)) * 4;
          const a = prev[k + 3] + 4;
          sr += prev[k] * a;
          sg += prev[k + 1] * a;
          sb += prev[k + 2] * a;
          sa += a;
        }
        const o = (y * n + x) * 4;
        d[o] = sr / sa;
        d[o + 1] = sg / sa;
        d[o + 2] = sb / sa;
        d[o + 3] = Math.min(255, (sa / 4 - 4) * 1.18); // kapsama telafisi
      }
    mips.push({ data: d, width: n, height: n });
    prev = d;
    w = n;
  }
  const t = new THREE.DataTexture(base, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = mips as unknown as typeof t.mipmaps;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
