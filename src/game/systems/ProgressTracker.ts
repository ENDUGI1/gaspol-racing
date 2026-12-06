import { stats, markStatsDirty, progress, trackProgress, saveProgress } from '../../data/progress';
import { unlockAchievement } from '../../data/achievements';
import { TRACKS } from '../../world/tracks';
import type { Car } from '../../entities/Car';
import type { Telemetry } from './Telemetry';

/** Statistik pemain (jarak, waktu main, top speed, nitro) + achievement yang dipicu saat mengemudi. */
export class ProgressTracker {
  private nitroWasActive = false;

  markTrackPlayed(trackId: string): void {
    trackProgress(trackId).played = true;
    saveProgress();
    if (TRACKS.every((d) => progress.tracks[d.id]?.played)) unlockAchievement('all_tracks');
  }

  onLapComplete(): void {
    stats.laps++;
    markStatsDirty();
    unlockAchievement('first_lap');
  }

  update(car: Car, tm: Telemetry): void {
    stats.distanceM += (tm.speedKmh / 3.6) * tm.dt;
    stats.playMs += tm.dt * 1000;
    if (tm.speedKmh > stats.topSpeedKmh) stats.topSpeedKmh = tm.speedKmh;
    markStatsDirty();

    if (tm.speedKmh >= 120) unlockAchievement('speed_120');
    if (stats.distanceM >= 100_000) unlockAchievement('dist_100km');
    if (car.driftTime > 3) unlockAchievement('drift_3s');
    if (car.nitroActive && !this.nitroWasActive) {
      stats.nitroUses++;
      if (stats.nitroUses >= 10) unlockAchievement('nitro_10');
    }
    this.nitroWasActive = car.nitroActive;
  }
}
