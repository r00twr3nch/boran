import * as THREE from 'three';

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const scene = new THREE.Scene();
const mesh = new THREE.Mesh(geo);
mesh.frustumCulled = false;
scene.add(mesh);
scene.matrixWorldAutoUpdate = false;

/** Tek üçgenle tam ekran gölgelendirici geçişi. */
export class Pass {
  readonly mat: THREE.ShaderMaterial;
  /** Derlenmeyi bekleyen geçişler */
  static readonly fresh = new Set<Pass>();
  constructor(frag: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string | number> = {}, blending: THREE.Blending = THREE.NoBlending) {
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `precision highp float; precision highp sampler2DArray; precision highp sampler3D; precision highp sampler2DShadow;\nin vec2 vUv;\nlayout(location=0) out vec4 outColor;\n${frag}`,
      uniforms,
      defines,
      depthTest: false,
      depthWrite: false,
      blending,
      toneMapped: false,
    });
    Pass.fresh.add(this);
  }
  /** Çizmeden derletir; `target` çizileceği hedefle aynı türden olmalı. */
  compile(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    mesh.material = this.mat;
    r.setRenderTarget(target);
    Pass.fresh.delete(this);
    return r.compileAsync(scene, cam);
  }
  get u() {
    return this.mat.uniforms;
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, clear = false) {
    mesh.material = this.mat;
    Pass.fresh.delete(this);
    r.setRenderTarget(target);
    const ac = r.autoClear;
    r.autoClear = clear;
    r.render(scene, cam);
    r.autoClear = ac;
  }
}

export const hdrTarget = (w: number, h: number, o: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    ...o,
  });
