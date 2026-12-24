import { settings, saveSettings } from '../../data/settings';

const SCALES = [1, 0.85, 0.72, 0.6] as const;
const TARGET_FPS = 52;
const HEALTHY_FPS = 58;
const STEP_DOWN_S = 1.5;
const STEP_UP_S = 12;
const HOPELESS_FPS = 38;
const HOPELESS_S = 6;

export interface QualityActions {
  setRenderScale(scale: number): void;
  onDowngrade(): void;
}

/**
 * Jaga kelancaran seperti game konsol: turunkan resolusi render bertahap saat FPS jatuh,
 * naikkan lagi saat longgar. Kalau resolusi terendah pun masih berat, pindah ke kualitas Rendah.
 */
export class QualityGovernor {
  private fps = 60;
  private level = 0;
  /** Level terbaik yang terbukti kuat; mencegah naik-turun terus-menerus. */
  private floor = 0;
  private slowFor = 0;
  private fastFor = 0;

  constructor(private actions: QualityActions) {}

  update(dt: number): void {
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    this.slowFor = this.fps < TARGET_FPS ? this.slowFor + dt : 0;
    this.fastFor = this.fps > HEALTHY_FPS ? this.fastFor + dt : 0;

    const last = SCALES.length - 1;
    if (this.slowFor > STEP_DOWN_S && this.level < last) {
      this.floor = this.level + 1;
      this.goTo(this.level + 1);
    } else if (this.fastFor > STEP_UP_S && this.level > this.floor) {
      this.goTo(this.level - 1);
    } else if (this.level === last && settings.quality === 'high' && this.fps < HOPELESS_FPS && this.slowFor > HOPELESS_S) {
      settings.quality = 'low';
      saveSettings();
      this.floor = 0;
      this.goTo(0);
      this.actions.onDowngrade();
    }
  }

  private goTo(level: number): void {
    this.level = level;
    this.slowFor = 0;
    this.fastFor = 0;
    this.fps = 60; // beri waktu frame rate stabil di resolusi baru
    this.actions.setRenderScale(SCALES[level]);
  }
}
