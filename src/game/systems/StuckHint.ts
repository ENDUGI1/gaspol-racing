import type { Hud } from '../../ui/hud';
import type { Telemetry } from './Telemetry';
import { t } from '../../core/i18n';

const STUCK_AFTER_S = 3;

/** Pemain menekan gas/rem tapi mobil tidak bergerak? Beri tahu cara reset (sekali per kejadian). */
export class StuckHint {
  private stuckFor = 0;
  private shown = false;

  constructor(private hud: Hud) {}

  update(tm: Telemetry): void {
    const pushing = tm.input.throttle > 0 || tm.input.brake > 0;
    if (!pushing || tm.speedKmh > 3) {
      this.stuckFor = 0;
      this.shown = false;
      return;
    }
    this.stuckFor += tm.dt;
    if (this.stuckFor > STUCK_AFTER_S && !this.shown) {
      this.shown = true;
      this.hud.showToast(t('stuck_hint'), 'bulb');
    }
  }
}
