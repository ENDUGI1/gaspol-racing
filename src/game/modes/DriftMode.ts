import type { HudStatus } from '../../ui/hud';
import { BaseMode } from './GameMode';
import type { Telemetry } from '../systems/Telemetry';
import { trackProgress, saveProgress } from '../../data/progress';
import { t } from '../../core/i18n';

const DURATION_MS = 120_000;
const COMBO_DECAY_S = 1.2;
const POINTS = 0.5; // per (m/s slip × m/s laju) per detik
const GRADES: [number, string][] = [[60000, 'S'], [40000, 'A'], [22000, 'B'], [8000, 'C'], [0, 'D']];

export function driftGrade(score: number): string {
  return GRADES.find(([min]) => score >= min)?.[1] ?? 'D';
}

/** Skor = slip × kecepatan × combo selama 2 menit; nabrak menghanguskan combo. */
export class DriftMode extends BaseMode {
  readonly id = 'drift' as const;
  readonly showSectors = false;
  private score = 0;
  private comboTime = 0;
  private idle = 0;
  private endAt = 0;
  private finished = false;

  get combo(): number { return 1 + Math.min(4, this.comboTime * 0.7); }

  onGo(now: number): void {
    this.endAt = now + DURATION_MS;
  }

  update(tm: Telemetry): void {
    if (tm.drifting && !tm.onGrass) {
      this.comboTime += tm.dt;
      this.idle = 0;
      this.score += tm.slip * (tm.speedKmh / 3.6) * tm.dt * POINTS * this.combo;
    } else {
      this.idle += tm.dt;
      if (this.idle > COMBO_DECAY_S) this.comboTime = 0;
    }
    if (tm.crash > 0.3) this.comboTime = 0;
    if (this.endAt > 0 && tm.now >= this.endAt) this.finish();
  }

  hudStatus(now: number): HudStatus {
    const left = this.endAt > 0 ? Math.max(0, this.endAt - now) : DURATION_MS;
    return {
      main: Math.round(this.score).toLocaleString('id'),
      side: `×${this.combo.toFixed(1)}  ${Math.ceil(left / 1000)} ${t('seconds_short')}`,
    };
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const score = Math.round(this.score);
    const record = trackProgress(this.request.trackId);
    const best = Math.max(record.bestDrift ?? 0, score);
    record.bestDrift = best;
    saveProgress();

    const grade = driftGrade(score);
    this.host.finish(`${t('grade')} ${grade}`, {
      mode: 'drift',
      trackId: this.request.trackId,
      lapTimes: [],
      newRecord: score >= best && score > 0,
      medal: null,
      driftScore: score,
      driftGrade: grade,
      driftBest: best,
    }, 2600);
  }
}
