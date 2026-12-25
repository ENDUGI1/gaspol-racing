import { settings, saveSettings } from '../../data/settings';

const SCALES = [1, 0.85, 0.72, 0.6] as const;
const TARGET_FPS = 52;
const HEALTHY_FPS = 58;
const STEP_DOWN_S = 1.5;
const STEP_UP_S = 12;
/** Kenaikan FPS minimal supaya pengorbanan resolusi dianggap ada gunanya. */
const WORTH_IT = 1.06;
const HOPELESS_FPS = 38;
/** Di bawah ini bukan lagi batas 30 FPS dari mode hemat baterai: perangkatnya memang tidak kuat. */
const STRUGGLING_FPS = 27;
const HOPELESS_S = 6;
const SMOOTHING_S = 0.4;
/** Hasil penurunan dinilai dalam jendela ini; lewat itu, lambat berarti adegannya yang makin berat. */
const JUDGE_WITHIN_S = 4;
const RETRY_S = 120;
/** Lebih lama dari ini artinya tab tertidur atau dunia baru dibangun, bukan perangkat yang lambat. */
const LONGEST_FRAME_S = 0.2;

export interface QualityActions {
  setRenderScale(scale: number): void;
  onDowngrade(): void;
}

/**
 * Jaga kelancaran seperti game konsol: turunkan resolusi render bertahap saat FPS jatuh, naikkan lagi
 * saat longgar. Kalau penurunannya tidak menolong (layar dibatasi 30 FPS, atau CPU yang jadi hambatan),
 * ketajaman dikembalikan. Kualitas Rendah hanya jalan terakhir.
 */
export class QualityGovernor {
  private fps = 60;
  private level = 0;
  /** Level terbaik yang terbukti kuat; mencegah naik-turun terus-menerus. */
  private floor = 0;
  private slowFor = 0;
  private fastFor = 0;
  /** FPS sebelum resolusi terakhir diturunkan. */
  private before = 0;
  private sinceStep = 0;
  /** Resolusi terbukti bukan penyebab lambatnya (dicoba lagi nanti, keadaan bisa berubah). */
  private futile = false;

  constructor(private actions: QualityActions) {}

  /** @param frameSeconds lama frame sebenarnya, tanpa pembatasan simulasi */
  update(frameSeconds: number): void {
    const dt = Math.min(frameSeconds, LONGEST_FRAME_S);
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * (1 - Math.exp(-dt / SMOOTHING_S));
    this.slowFor = this.fps < TARGET_FPS ? this.slowFor + dt : 0;
    this.fastFor = this.fps > HEALTHY_FPS ? this.fastFor + dt : 0;
    this.sinceStep += dt;
    if (this.sinceStep > RETRY_S) this.futile = false;

    const last = SCALES.length - 1;
    const slow = this.slowFor > STEP_DOWN_S && !this.futile;
    if (slow && this.level > 0 && this.sinceStep < JUDGE_WITHIN_S && this.fps < this.before * WORTH_IT) {
      this.futile = true;
      this.floor = 0;
      this.goTo(0);
    } else if (slow && this.level < last) {
      this.before = this.fps;
      this.floor = this.level + 1;
      this.goTo(this.level + 1);
    } else if (this.fastFor > STEP_UP_S && this.level > this.floor) {
      this.goTo(this.level - 1);
    } else if (this.isHopeless(last)) {
      settings.quality = 'low';
      saveSettings();
      this.floor = 0;
      this.futile = false;
      this.goTo(0);
      this.actions.onDowngrade();
    }
  }

  private isHopeless(last: number): boolean {
    if (settings.quality !== 'high' || this.slowFor <= HOPELESS_S) return false;
    return this.futile ? this.fps < STRUGGLING_FPS : this.level === last && this.fps < HOPELESS_FPS;
  }

  private goTo(level: number): void {
    this.level = level;
    this.slowFor = 0;
    this.fastFor = 0;
    this.sinceStep = 0;
    this.actions.setRenderScale(SCALES[level]);
  }
}
