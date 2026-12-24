import type { HudStatus } from '../../ui/hud';
import { BaseMode } from './GameMode';
import type { RaceSession } from '../RaceSession';
import type { Telemetry } from '../systems/Telemetry';
import { RushGate } from '../../world/rushGate';
import { trackProgress, saveProgress } from '../../data/progress';
import { medalTargets } from '../../data/medals';
import { t } from '../../core/i18n';

const START_TIME_S = 40;
const BONUS_START_S = 6.5;
const BONUS_MIN_S = 3;
const BONUS_SHRINK_S = 0.15; // tiap gerbang makin pelit: cepat atau lambat waktunya habis
const REFERENCE_GOLD_MS = 26_600; // bonus diskalakan dengan waktu emas: sirkuit kencang memberi lebih sedikit

/** Checkpoint Rush: kejar gerbang berikutnya sebelum waktu habis; tiap gerbang menambah waktu. */
export class RushMode extends BaseMode {
  readonly id = 'rush' as const;
  readonly showSectors = false;
  private gate!: RushGate;
  private timeLeft = 0;
  private gates = 0;
  private finished = false;
  private pace = 1;

  attach(session: RaceSession): void {
    super.attach(session);
    this.pace = medalTargets(session.track).gold / REFERENCE_GOLD_MS;
    this.gate = new RushGate(session.scene, session.track);
    this.gate.moveTo(0.15);
  }

  onGo(): void {
    this.timeLeft = START_TIME_S;
  }

  update(tm: Telemetry): void {
    if (this.timeLeft <= 0) return;
    this.timeLeft -= tm.dt;

    const carProgress = this.session.track.progressOf(this.session.car.group.position);
    if (this.gate.isPassedBy(carProgress)) this.collectGate(carProgress);
    if (this.timeLeft <= 0) this.finish();
  }

  hudStatus(): HudStatus {
    return {
      main: `${Math.max(0, Math.ceil(this.timeLeft))}`,
      side: `${t('seconds_short')}  ${this.gates} ${t('rush_gates')}`,
    };
  }

  private collectGate(carProgress: number): void {
    this.gates++;
    const base = Math.max(BONUS_MIN_S, BONUS_START_S - this.gates * BONUS_SHRINK_S);
    const bonus = +(base * this.pace).toFixed(1);
    this.timeLeft += bonus;
    this.host.audio.beep(true);
    this.host.hud.showToast(t('rush_bonus', { s: String(bonus) }));
    this.gate.moveTo(carProgress + 0.14 + Math.random() * 0.08);
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const record = trackProgress(this.request.trackId);
    const best = Math.max(record.bestRush ?? 0, this.gates);
    record.bestRush = best;
    saveProgress();

    this.host.finish(t('finish'), {
      mode: 'rush',
      trackId: this.request.trackId,
      lapTimes: [],
      newRecord: this.gates >= best && this.gates > 0,
      medal: null,
      rushGates: this.gates,
      rushBest: best,
    }, 2400);
  }
}
