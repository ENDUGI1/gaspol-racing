import type { Hud } from '../../ui/hud';
import type { Car } from '../../entities/Car';
import type { Telemetry } from './Telemetry';
import { progress, saveProgress } from '../../data/progress';
import { t } from '../../core/i18n';

interface Step { hint: string; done: (car: Car, tm: Telemetry) => boolean }

const STEPS: Step[] = [
  { hint: 'tut_gas', done: (_, tm) => tm.speedKmh > 20 },
  { hint: 'tut_steer', done: (_, tm) => Math.abs(tm.input.steer) > 0.3 && tm.speedKmh > 10 },
  { hint: 'tut_handbrake', done: (car) => car.driftTime > 0.4 },
  { hint: 'tut_nitro', done: (car) => car.nitroActive },
];
const HINT_REPEAT_MS = 5000;

/** Tutorial interaktif sekali seumur hidup: gas -> belok -> drift -> nitro. */
export class Tutorial {
  private step = 0;
  private lastHintAt = 0;

  constructor(private hud: Hud) {}

  get finished(): boolean { return progress.tutorialDone; }

  update(car: Car, tm: Telemetry): void {
    if (this.finished) return;
    if (STEPS[this.step].done(car, tm)) {
      this.step++;
      this.lastHintAt = 0;
    }
    if (this.step >= STEPS.length) {
      progress.tutorialDone = true;
      saveProgress();
      this.hud.showToast(t('tut_done'), 'check');
    } else if (tm.now - this.lastHintAt > HINT_REPEAT_MS) {
      this.hud.showToast(t(STEPS[this.step].hint), 'bulb');
      this.lastHintAt = tm.now;
    }
  }
}
