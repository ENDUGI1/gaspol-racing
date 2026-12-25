import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const BLOOM = { strength: 0.32, radius: 0.55, threshold: 1.15 } as const;

/**
 * Bloom yang berhenti di teksturnya sendiri. Versi aslinya menempelkan hasilnya kembali ke buffer
 * utama beresolusi penuh ber-MSAA; di sini penggabungannya menumpang di pass lensa.
 */
class BloomTexture extends UnrealBloomPass {
  constructor() {
    super(new THREE.Vector2(256, 256), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    Object.assign(this.compositeMaterial.uniforms.bloomStrength, { value: BLOOM.strength });
    Object.assign(this.compositeMaterial.uniforms.bloomRadius, { value: BLOOM.radius });
  }

  get texture(): THREE.Texture { return this.renderTargetsHorizontal[0].texture; }

  extract(renderer: THREE.WebGLRenderer, source: THREE.Texture): void {
    this.materialHighPassFilter.uniforms.tDiffuse.value = source;
    this.draw(renderer, this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    this.separableBlurMaterials.forEach((blur, i) => {
      blur.uniforms.colorTexture.value = input.texture;
      blur.uniforms.direction.value = AXIS_X;
      this.draw(renderer, blur, this.renderTargetsHorizontal[i]);
      blur.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      blur.uniforms.direction.value = AXIS_Y;
      this.draw(renderer, blur, this.renderTargetsVertical[i]);
      input = this.renderTargetsVertical[i];
    });
    this.draw(renderer, this.compositeMaterial, this.renderTargetsHorizontal[0]);
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget): void {
    this.fsQuad.material = material;
    renderer.setRenderTarget(target);
    this.fsQuad.render(renderer);
  }
}

const AXIS_X = new THREE.Vector2(1, 0);
const AXIS_Y = new THREE.Vector2(0, 1);

/** Pass terakhir: bloom + blur radial saat ngebut + vignette, lalu tone mapping & konversi sRGB ke layar. */
const lensMaterial = () => new THREE.ShaderMaterial({
  name: 'LensShader',
  depthTest: false,
  depthWrite: false,
  uniforms: { tScene: { value: null }, tBloom: { value: null }, uBlur: { value: 0 }, uVignette: { value: 0.32 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene, tBloom;
    uniform float uBlur, uVignette;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - vec2(0.5, 0.46);
      float r = dot(d, d);
      vec3 col = texture2D(tScene, vUv).rgb;
      // Tengah layar tetap tajam; hanya tepi yang tertarik
      float edge = uBlur * smoothstep(0.03, 0.32, r);
      if (edge > 0.002) {
        vec2 pull = d * edge * 0.055;
        for (int i = 1; i < 6; i++) col += texture2D(tScene, vUv - pull * float(i)).rgb;
        col /= 6.0;
      }
      vec4 bloom = texture2D(tBloom, vUv);
      col += bloom.rgb * bloom.a;
      gl_FragColor = vec4(col * (1.0 - uVignette * smoothstep(0.12, 0.62, r)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/** Gambar dunia ke buffer HDR ber-MSAA satu kali, lalu semua efek lensa dalam satu pass ke layar. */
export class PostStack {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly bloom = new BloomTexture();
  private readonly lens = lensMaterial();
  private readonly quad = new FullScreenQuad(this.lens);

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const { x, y } = renderer.getDrawingBufferSize(new THREE.Vector2());
    // HDR: hanya benda yang benar-benar menyala (> 1) yang kena bloom
    this.target = new THREE.WebGLRenderTarget(x, y, { type: THREE.HalfFloatType, samples: samplesFor(renderer) });
    this.lens.uniforms.tScene.value = this.target.texture;
    this.lens.uniforms.tBloom.value = this.bloom.texture;
    this.fit();
  }

  /** Kekuatan blur kecepatan, 0..1. */
  set speedBlur(amount: number) { this.lens.uniforms.uBlur.value = amount; }

  /** Ikuti ukuran layar yang baru, tanpa membangun ulang shader. */
  fit(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target.samples = samplesFor(this.renderer);
    this.target.setSize(x, y);
    // Bloom memang kabur: setengah resolusi tak terlihat bedanya, biayanya seperempat
    this.bloom.setSize(x / 2, y / 2);
  }

  /** Siapkan semua shader dunia ini sekarang, supaya tidak tersendat saat benda baru masuk layar. */
  prepare(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.setRenderTarget(this.target);
    this.renderer.compile(scene, camera);
    this.renderer.setRenderTarget(null);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    this.bloom.extract(renderer, this.target.texture);
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.target.dispose();
    this.bloom.dispose();
    this.bloom.materialHighPassFilter.dispose();
    this.lens.dispose();
    this.quad.dispose();
  }
}

/** Layar rapat butuh lebih sedikit sampel tepi. */
const samplesFor = (renderer: THREE.WebGLRenderer): number => (renderer.getPixelRatio() >= 1.5 ? 2 : 4);
