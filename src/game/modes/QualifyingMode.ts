import type { HudStatus } from '../../ui/hud';
import { BaseMode, type ModeHost } from './GameMode';
import { botsFor } from './RaceVsAiMode';
import { estimateLapMs } from '../../entities/Bot';
import { DEFAULT_RACE_OPTS, type RaceOpts, type RaceRequest } from '../types';
import { t } from '../../core/i18n';

/**
 * Satu lap solo. Waktunya dibandingkan dengan estimasi waktu lap bot
 * untuk menentukan posisi grid, lalu balapan utama dimulai.
 */
export class QualifyingMode extends BaseMode {
  readonly id = 'race' as const;
  readonly hudLaps = 1;
  private opts: RaceOpts;

  constructor(host: ModeHost, request: RaceRequest) {
    super(host, request);
    this.opts = request.opts ?? DEFAULT_RACE_OPTS;
  }

  onLapComplete(ms: number): void {
    const rank = 1 + this.estimatedBotLapTimes().filter((botMs) => botMs < ms).length;
    this.host.hud.showCenterText(t('quali_result', { n: String(rank) }), false);
    this.host.restart({
      ...this.request,
      opts: { ...this.opts, quali: false },
      gridSlot: rank - 1,
    }, 1800);
  }

  hudStatus(): HudStatus {
    return { main: t('quali_lap') };
  }

  private estimatedBotLapTimes(): number[] {
    return botsFor(this.opts).map((skill) => estimateLapMs(this.session.track, skill));
  }
}
