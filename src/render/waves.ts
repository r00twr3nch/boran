import * as THREE from 'three';
import { Rng } from '../core/math';
import { hdrTarget, Pass } from './fullscreen';

const N = 60;

/**
 * Döşenen su kırışığı. rg: yüzey eğimi (x, z), b: eğimin karesi, a: yükseklik; hepsi birim ölçekli.
 * Eğimin karesi ayrı saklanınca küçültülmüş katmanda "ne kadar pürüz kayboldu" bilinir: uzaktaki su
 * titreşen noktalar yerine doğru genişleyen bir parıltı verir.
 */
export function bakeWaves(r: THREE.WebGLRenderer, size: number, aniso: number): THREE.Texture {
  const rng = new Rng(733);
  const w: THREE.Vector4[] = [];
  let e = 0;
  while (w.length < N) {
    // dalga boyu döşemenin 1/2,5'inden 1/30'una; yön rüzgârın çevresinde, birkaçı çapraz
    const n = 2.5 * Math.pow(12, rng.next());
    const a = rng.gauss() * (rng.chance(0.25) ? 2.4 : 0.85);
    const kx = Math.round(Math.cos(a) * n);
    const ky = Math.round(Math.sin(a) * n);
    const l = Math.hypot(kx, ky);
    if (l < 2) continue;
    const s = Math.pow(l, -0.42) * (0.6 + 0.8 * rng.next());
    e += (s * s) / 2;
    w.push(new THREE.Vector4(kx, ky, s, rng.next() * Math.PI * 2));
  }
  for (const v of w) v.z /= Math.sqrt(e);
  const rt = hdrTarget(size, size, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: Math.min(aniso, r.capabilities.getMaxAnisotropy()),
  });
  new Pass(
    /* glsl */ `uniform vec4 uK[${N}];
    // tepeleri sivrilten yatay kayma d, onun türevi J
    void ev(vec2 x,out float h,out vec2 g,out vec2 d,out vec3 J){ h=0.0; g=d=vec2(0.0); J=vec3(0.0);
      for(int i=0;i<${N};i++){ vec4 k=uK[i]; float l=length(k.xy), a=dot(k.xy,x)+k.w, c=cos(a), s=sin(a); vec2 u=k.xy/l;
        h+=k.z/l*c; g-=u*k.z*s; d-=u*k.z/l*s*0.34; J-=vec3(u.x*u.x,u.x*u.y,u.y*u.y)*k.z*c*0.34; } }
    void main(){ vec2 x=vUv*6.2831853, q=x; float h; vec2 g,d; vec3 J;
      ev(q,h,g,d,J); q=x-d; ev(q,h,g,d,J); q=x-d; ev(q,h,g,d,J);
      mat2 M=mat2(1.0+J.x,J.y,J.y,1.0+J.z); float D=max(determinant(M),0.25); g=vec2(M[1][1]*g.x-M[0][1]*g.y,M[0][0]*g.y-M[1][0]*g.x)/D;
      outColor=vec4(g,dot(g,g),h*7.0); }`,
    { uK: { value: w } },
  ).render(r, rt);
  r.setRenderTarget(null);
  return rt.texture;
}
