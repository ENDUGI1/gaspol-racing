import * as THREE from 'three';
import { t } from '../core/i18n';

/** Foto mode: kamera orbit bebas di sekitar mobil (seret = putar, scroll = zoom). */
export class PhotoMode {
  active = false;
  private theta = 0.7;
  private height = 0.45; // 0..1
  private radius = 8;
  private drag: { x: number; y: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private camera: THREE.PerspectiveCamera,
    handlers: { onSave: () => void; onExit: () => void }
  ) {
    document.getElementById('photo-save')!.addEventListener('click', () => { if (this.active) handlers.onSave(); });
    document.getElementById('photo-exit')!.addEventListener('click', () => { if (this.active) handlers.onExit(); });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.active) this.drag = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !this.drag) return;
      this.theta -= (e.clientX - this.drag.x) * 0.008;
      this.height = THREE.MathUtils.clamp(this.height + (e.clientY - this.drag.y) * 0.004, 0.05, 0.95);
      this.drag = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointerup', () => { this.drag = null; });
    canvas.addEventListener('wheel', (e) => {
      if (this.active) this.radius = THREE.MathUtils.clamp(this.radius + e.deltaY * 0.01, 3.5, 22);
    });
  }

  enter(): void {
    this.active = true;
    document.body.classList.add('photo');
    document.getElementById('photo-hint')!.textContent = t('photo_hint');
    document.getElementById('photo-save')!.textContent = t('photo_save');
    document.getElementById('photo-exit')!.textContent = t('photo_exit');
  }

  exit(): void {
    this.active = false;
    this.drag = null;
    document.body.classList.remove('photo');
  }

  /** Posisikan kamera mengorbit titik fokus (mobil). */
  aim(focus: THREE.Vector3): void {
    const h = 0.4 + this.height * this.radius;
    const flat = Math.max(1.2, this.radius * (1 - this.height * 0.7));
    this.camera.position.set(focus.x + Math.sin(this.theta) * flat, focus.y + h, focus.z + Math.cos(this.theta) * flat);
    this.camera.lookAt(focus.x, focus.y + 0.4, focus.z);
  }
}
