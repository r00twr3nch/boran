import * as THREE from 'three';
import { LAYER, U } from './shared';
import { DEPTH_DEFAULT } from './materials';

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/**
 * Kuş merkezli üç kademeli güneş gölgesi. Uzak kademe durağandır: yalnız güneş kıpırdadığında ya da
 * kuş bölge değiştirdiğinde yeniden çizilir, böylece bütün şehir tek karede gölgelenebilir.
 */
export class SunShadows {
  private cams: THREE.OrthographicCamera[] = [];
  private rts: THREE.WebGLRenderTarget[] = [];
  private half = [26, 130, 640];
  private lastSun = new THREE.Vector3();
  private lastFar = new THREE.Vector3(1e9, 0, 0);
  private frame = 0;
  farDirty = true;
  /** Orta kademe kaç karede bir çizilir */
  every = 2;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, sizes: [number, number, number]) {
    this.half.forEach((h, i) => {
      const c = new THREE.OrthographicCamera(-h, h, h, -h, 0, i === 2 ? 2600 : 900);
      c.layers.set([LAYER.SHADOW_NEAR, LAYER.SHADOW_MID, LAYER.SHADOW_FAR][i]);
      this.cams.push(c);
      const s = sizes[i];
      const dt = new THREE.DepthTexture(s, s, THREE.UnsignedIntType);
      dt.compareFunction = THREE.LessEqualCompare;
      dt.minFilter = dt.magFilter = THREE.LinearFilter;
      const rt = new THREE.WebGLRenderTarget(s, s, { depthTexture: dt, format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false });
      this.rts.push(rt);
      U.uShadowI.value[i].set(s, (h * 2) / s, 0, 0);
    });
    U.uShadow0.value = this.rts[0].depthTexture;
    U.uShadow1.value = this.rts[1].depthTexture;
    U.uShadow2.value = this.rts[2].depthTexture;
  }

  private place(i: number, focus: THREE.Vector3, sun: THREE.Vector3) {
    const c = this.cams[i];
    const h = this.half[i];
    const texel = (h * 2) / this.rts[i].width;
    c.up.set(0, 1, 0);
    if (Math.abs(sun.y) > 0.98) c.up.set(0, 0, 1);
    c.position.copy(sun);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    // Texel ızgarasına oturt: kamera kayarken gölge kenarları titremesin
    const l = focus.clone().applyMatrix4(c.matrixWorldInverse.copy(c.matrixWorld).invert());
    l.x = Math.round(l.x / texel) * texel;
    l.y = Math.round(l.y / texel) * texel;
    l.applyMatrix4(c.matrixWorld);
    c.position.copy(l).addScaledVector(sun, (c.far - c.near) * 0.5);
    c.updateMatrixWorld();
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    U.uShadowM.value[i].copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }

  /** Gölge malzemelerini çizmeden derletir. */
  compile(casters: THREE.Object3D[]) {
    // yalnız gölge düşürenler: sahnenin kalanı ortam ışığı olmadan bir daha derlenmesin
    const bag = new THREE.Object3D();
    bag.children = casters;
    return this.swap(casters, () => {
      this.renderer.setRenderTarget(this.rts[0]);
      return this.renderer.compileAsync(bag, this.cams[0], this.scene);
    });
  }
  /** f sürerken gölge düşürenler derinlik malzemesi giyer. */
  private swap<T>(casters: THREE.Object3D[], f: () => T): T {
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    for (const o of casters) {
      const m = o as THREE.Mesh;
      swapped.push([m, m.material]);
      m.material = (m.userData.depth as THREE.Material) ?? DEPTH_DEFAULT;
    }
    const env = this.scene.environment;
    this.scene.environment = null;
    const out = f();
    this.scene.environment = env;
    for (const [m, mat] of swapped) m.material = mat;
    return out;
  }
  private draw(i: number, casters: THREE.Object3D[]) {
    this.swap(casters, () => {
      this.renderer.setRenderTarget(this.rts[i]);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.scene, this.cams[i]);
    });
  }

  update(focus: THREE.Vector3, viewDir: THREE.Vector3, sun: THREE.Vector3, casters: THREE.Object3D[]) {
    this.frame++;
    const f0 = focus.clone().addScaledVector(viewDir, 12);
    const f1 = focus.clone().addScaledVector(viewDir, 80);
    this.place(0, f0, sun);
    this.draw(0, casters);
    const sunMoved = this.lastSun.distanceToSquared(sun) > 1e-7;
    if (this.frame % this.every === 0 || sunMoved || this.frame < 4) {
      this.place(1, f1, sun);
      this.draw(1, casters);
    }
    if (sunMoved || this.farDirty || Math.hypot(focus.x - this.lastFar.x, focus.z - this.lastFar.z) > 220) {
      this.farDirty = false;
      this.lastFar.set(focus.x, 0, focus.z);
      this.lastSun.copy(sun);
      this.place(2, this.lastFar, sun);
      this.draw(2, casters);
    }
    this.renderer.setRenderTarget(null);
  }
}
