import type { Hud } from '../../ui/hud';
import type { GameAudio } from '../../services/audio';
import { t } from '../../core/i18n';
import { haptic } from '../../services/haptics';

const LIGHT_COUNT = 5;
const FIRST_LIGHT_MS = 400;
const LIGHT_INTERVAL_MS = 600;
/** Semua lampu padam = GO. */
const GO_MS = FIRST_LIGHT_MS + LIGHT_COUNT * LIGHT_INTERVAL_MS;

/** Start ala F1: lima lampu merah menyala satu per satu, lalu padam serentak = GAS! */
export class Countdown {
  private startAt = 0;
  private lit = 0;
  private running = false;

  constructor(private hud: Hud, private audio: GameAudio) {}

  begin(now: number): void {
    this.startAt = now;
    this.lit = 0;
    this.running = true;
    this.hud.setStartLights(0);
  }

  /** @returns true tepat di frame saat lampu padam (balapan dimulai). */
  update(now: number): boolean {
    if (!this.running) return false;
    const elapsed = now - this.startAt;

    if (elapsed >= GO_MS) {
      this.running = false;
      this.hud.setStartLights(null);
      this.audio.beep(true);
      this.hud.showCenterText(t('countdown_go'));
      setTimeout(() => this.hud.showCenterText(''), 800);
      return true;
    }

    const shouldBeLit = Math.min(LIGHT_COUNT, Math.max(0, Math.floor((elapsed - FIRST_LIGHT_MS) / LIGHT_INTERVAL_MS) + 1));
    if (shouldBeLit > this.lit) {
      this.lit = shouldBeLit;
      this.hud.setStartLights(this.lit);
      this.audio.beep(false);
      haptic(30, 1, 0);
    }
    return false;
  }

  cancel(): void {
    this.running = false;
    this.hud.setStartLights(null);
  }
}
