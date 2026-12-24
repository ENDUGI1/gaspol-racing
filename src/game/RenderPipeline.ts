import type { Dock } from '../ui/menu';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { settings } from '../data/settings';

/** Pencahayaan satu scene: eksposur, kekuatan cahaya sekitar, dan sumber pantulannya. */
export interface SceneLook {
  exposure: number;
  ambient: number;
  buildEnvironment(): THREE.Scene;
}

/** Pass terakhir: blur radial saat ngebut + vignette, lalu tone mapping & konversi sRGB ke layar. */
const LensShader = {
  name: 'LensShader',
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uVignette: { value: 0.32 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlur, uVignette;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - vec2(0.5, 0.46);
      float r = dot(d, d);
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (uBlur > 0.002) {
        // Tengah layar tetap tajam; hanya tepi yang tertarik
        vec2 pull = d * uBlur * smoothstep(0.03, 0.32, r) * 0.055;
        for (int i = 1; i < 6; i++) col += texture2D(tDiffuse, vUv - pull * float(i)).rgb;
        col /= 6.0;
      }
      gl_FragColor = vec4(col * (1.0 - uVignette * smoothstep(0.12, 0.62, r)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/**
 * Renderer + kamera + post-processing. Satu-satunya tempat yang tahu
 * soal kualitas grafis, ukuran layar, tone mapping, dan bloom.
 */
export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.15, 2600);
  private scene: THREE.Scene | null = null;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private lens: ShaderPass | null = null;
  private renderScale = 1;
  private environment: THREE.WebGLRenderTarget | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
  }

  get highQuality(): boolean { return settings.quality === 'high'; }

  applyQuality(): void {
    this.renderer.shadowMap.enabled = this.highQuality;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.buildComposer();
  }

  /** Resolusi dinamis: skala render relatif ke resolusi layar (0.5..1). */
  setRenderScale(scale: number): void {
    if (scale === this.renderScale) return;
    this.renderScale = scale;
    this.applyQuality();
  }

  private pixelRatio(): number {
    return (this.highQuality ? Math.min(window.devicePixelRatio, 2) : 1) * this.renderScale;
  }

  /** Pasang scene baru: bakar pantulan sekitarnya, atur eksposur, siapkan post-processing. */
  attach(scene: THREE.Scene, look: SceneLook): void {
    this.detach();
    this.scene = scene;
    this.renderer.toneMappingExposure = look.exposure;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const reflections = look.buildEnvironment();
    this.environment = pmrem.fromScene(reflections, 0.01, 0.1, 50);
    pmrem.dispose();
    disposeGeometries(reflections);
    scene.environment = this.environment.texture;
    scene.environmentIntensity = look.ambient;
    this.buildComposer();
  }

  detach(): void {
    this.disposeComposer();
    this.environment?.dispose();
    this.environment = null;
    this.scene = null;
  }

  /** Geser titik pusat gambar ke tengah area layar yang tidak tertutup panel menu. */
  frameBesidePanel(panel: Dock): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (panel.width <= 0) {
      if (this.camera.view) this.camera.clearViewOffset();
    } else if (h > w) this.camera.setViewOffset(w, h, 0, panel.height / 2, w, h);
    else this.camera.setViewOffset(w, h, -panel.width / 2, 0, w, h);
  }

  /** Kekuatan blur kecepatan, 0..1. */
  setSpeedBlur(amount: number): void {
    if (this.lens) this.lens.uniforms.uBlur.value = settings.reduceFx ? 0 : amount;
  }

  render(): void {
    if (!this.scene) return;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Render lalu simpan frame sebagai PNG. */
  saveScreenshot(filename: string): void {
    this.render();
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }

  private buildComposer(): void {
    this.disposeComposer();
    if (!this.scene || !this.highQuality) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    // Buffer HDR + MSAA: hanya benda yang benar-benar menyala (> 1) yang kena bloom
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.renderer.getPixelRatio() >= 1.5 ? 2 : 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.32, 0.55, 1.15);
    this.composer.addPass(this.bloom);
    this.lens = new ShaderPass(LensShader);
    this.composer.addPass(this.lens);
    this.sizeComposer();
  }

  private sizeComposer(): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(window.innerWidth, window.innerHeight);
    // Bloom memang kabur: setengah resolusi tak terlihat bedanya, biayanya seperempat
    const ratio = this.renderer.getPixelRatio() / 2;
    this.bloom?.setSize(window.innerWidth * ratio, window.innerHeight * ratio);
  }

  private disposeComposer(): void {
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    this.lens = null;
  }

  private resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.sizeComposer();
  }
}

/** Bebaskan geometri dari GPU. Program shader sengaja dibiarkan supaya sesi berikutnya tidak kompilasi ulang. */
export function disposeGeometries(root: THREE.Object3D): void {
  root.traverse((o) => {
    (o as THREE.Mesh).geometry?.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (o instanceof THREE.DirectionalLight || o instanceof THREE.SpotLight) o.shadow.dispose();
  });
}
