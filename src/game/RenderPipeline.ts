import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { settings } from '../data/settings';

/**
 * Renderer + kamera + post-processing. Satu-satunya tempat yang tahu
 * soal kualitas grafis, ukuran layar, dan bloom.
 */
export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 900);
  private scene: THREE.Scene | null = null;
  private composer: EffectComposer | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
  }

  get highQuality(): boolean { return settings.quality === 'high'; }

  applyQuality(): void {
    this.renderer.shadowMap.enabled = this.highQuality;
    this.renderer.setPixelRatio(this.highQuality ? Math.min(window.devicePixelRatio, 2) : 1);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /** Pasang scene sesi baru (+ bloom kalau kualitas Tinggi). */
  attach(scene: THREE.Scene): void {
    this.detach();
    this.scene = scene;
    if (!this.highQuality) return;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.32, // strength: halus, cuma bikin lampu & langit "bernafas"
      0.5,  // radius
      0.78  // threshold: hanya area terang
    ));
  }

  detach(): void {
    this.composer?.dispose();
    this.composer = null;
    this.scene = null;
  }

  render(): void {
    if (!this.scene) return;
    if (this.composer && this.highQuality) this.composer.render();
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

  private resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer?.setSize(window.innerWidth, window.innerHeight);
  }
}
