import { settings, saveSettings } from '../../data/settings';

const LOW_FPS = 38;
const PATIENCE_S = 6;

/** Turunkan kualitas grafis sekali secara otomatis kalau FPS rendah berkepanjangan. */
export class QualityGovernor {
  private fps = 60;
  private lowFor = 0;
  private done = false;

  constructor(private onDowngrade: () => void) {}

  update(dt: number): void {
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    if (this.done || settings.quality !== 'high') return;
    this.lowFor = this.fps < LOW_FPS ? this.lowFor + dt : 0;
    if (this.lowFor <= PATIENCE_S) return;
    this.done = true;
    settings.quality = 'low';
    saveSettings();
    this.onDowngrade();
  }
}
