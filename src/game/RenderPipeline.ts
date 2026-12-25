import { downloadBlob } from '../core/download';
import type { Dock } from '../ui/menu';
import * as THREE from 'three';
import { PostStack } from './PostStack';
import { settings } from '../data/settings';

/** Pencahayaan satu scene: eksposur, kekuatan cahaya sekitar, dan sumber pantulannya. */
export interface SceneLook {
  exposure: number;
  ambient: number;
  buildEnvironment(): THREE.Scene;
}

/**
 * Renderer + kamera + post-processing. Satu-satunya tempat yang tahu
 * soal kualitas grafis, ukuran layar, tone mapping, dan bloom.
 */
export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.15, 2600);
  private scene: THREE.Scene | null = null;
  /** Hanya di kualitas tinggi. */
  private post: PostStack | null = null;
  private renderScale = 1;
  private environment: THREE.WebGLRenderTarget | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    // Di kualitas tinggi tepi dihaluskan di buffer HDR milik PostStack; menghaluskan kanvasnya lagi sia-sia
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.highQuality, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
    // iOS kadang baru melaporkan ukuran yang benar sesaat setelah HP diputar
    screen.orientation?.addEventListener?.('change', () => setTimeout(() => this.resize(), 350));
  }

  get highQuality(): boolean { return settings.quality === 'high'; }

  applyQuality(): void {
    this.renderer.shadowMap.enabled = this.highQuality;
    if ((this.post !== null) !== (this.scene !== null && this.highQuality)) this.buildPost();
    this.fit();
  }

  /** Resolusi dinamis: skala render relatif ke resolusi layar (0.5..1). */
  setRenderScale(scale: number): void {
    if (scale === this.renderScale) return;
    this.renderScale = scale;
    this.fit();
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
    this.buildPost();
    if (this.post) this.post.prepare(scene, this.camera);
    else this.renderer.compile(scene, this.camera);
  }

  detach(): void {
    this.post?.dispose();
    this.post = null;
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
    if (this.post) this.post.speedBlur = settings.reduceFx ? 0 : amount;
  }

  render(): void {
    if (!this.scene) return;
    if (this.post) this.post.render(this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Render lalu simpan frame sebagai PNG. */
  saveScreenshot(filename: string): void {
    this.render();
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      downloadBlob(blob, filename);
    });
  }

  private buildPost(): void {
    this.post?.dispose();
    this.post = this.scene && this.highQuality ? new PostStack(this.renderer) : null;
  }

  private resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.fit();
  }

  private fit(): void {
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.post?.fit();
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
