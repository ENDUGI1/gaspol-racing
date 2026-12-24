import { BaseMode, LapDelta, type ModeHost } from './GameMode';
import type { RaceSession } from '../RaceSession';
import type { RaceRequest } from '../types';
import type { Telemetry } from '../systems/Telemetry';
import type { MapDot } from '../../ui/hud';
import { GhostRecorder, GhostPlayer } from '../../entities/ghost';
import { Tutorial } from '../systems/Tutorial';
import { trackProgress, saveProgress, progress, type TrackProgress } from '../../data/progress';
import { unlockAchievement } from '../../data/achievements';
import { dailySeed, todayStr, getDailyChallenge } from '../../data/daily';
import { settings } from '../../data/settings';
import { medalTargets } from '../../world/TrackData';
import { TRACKS } from '../../world/tracks';
import { DEV } from '../../core/constants';
import { submitTime, leaderboardAvailable } from '../../services/leaderboard';
import { formatShort } from '../../core/format';
import { t } from '../../core/i18n';

type Medal = 'gold' | 'silver' | 'bronze';
const MEDAL_RANK: Record<Medal, number> = { gold: 3, silver: 2, bronze: 1 };
const MEDAL_ICON: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };

/** Time trial: lap tanpa batas melawan ghost; rekor, medali, tantangan harian, leaderboard. */
export class TimeTrialMode extends BaseMode {
  readonly id = 'trial' as const;
  private recorder = new GhostRecorder();
  private ghost: GhostPlayer | null = null;
  private delta: LapDelta;
  private tutorial: Tutorial;

  constructor(host: ModeHost, request: RaceRequest) {
    super(host, request);
    this.delta = new LapDelta(host.hud);
    this.tutorial = new Tutorial(host.hud);
  }

  attach(session: RaceSession): void {
    super.attach(session);
    const ghostData = this.request.ghost?.data ?? trackProgress(this.request.trackId).ghost;
    if (ghostData) this.ghost = new GhostPlayer(session.scene, ghostData);
    if (this.request.ghost) this.host.hud.showToast(`👻 ${t('ghost_vs')} ${this.request.ghost.name}`);
  }

  onLapStart(now: number): void {
    this.recorder.start(now);
  }

  onLapComplete(ms: number): void {
    this.delta.record(ms);
    const record = trackProgress(this.request.trackId);
    if (!record.bestMs || ms < record.bestMs) this.saveRecord(record, ms);
    this.awardMedal(record, ms);
    this.checkDailyChallenge(ms);
    saveProgress();
  }

  update(tm: Telemetry): void {
    const lap = this.session.lapTimer;
    this.recorder.sample(this.session.car, tm.now);
    this.ghost?.update(lap.started ? lap.current : 0);
    this.tutorial.update(this.session.car, tm);
  }

  extraMapDots(): MapDot[] {
    return this.ghost?.group.visible ? [{ pos: this.ghost.group.position, color: '#58c4ff' }] : [];
  }

  private saveRecord(record: TrackProgress, ms: number): void {
    if (record.bestMs) { // lap pertama otomatis "rekor": belum pantas dirayakan
      this.session.celebrate(6);
      this.host.audio.fanfare();
    }
    record.bestMs = ms;
    record.ghost = this.recorder.stop();
    this.ghost?.dispose(this.session.scene);
    this.ghost = new GhostPlayer(this.session.scene, record.ghost);
    this.host.hud.showToast(`⭐ ${t('new_record')} ${formatShort(ms)}`);
    const official = TRACKS.some((d) => d.id === this.request.trackId); // papan global hanya untuk sirkuit asli arah normal
    if (leaderboardAvailable() && !DEV && official) { // sesi dev/autopilot jangan mengotori papan skor global
      void submitTime(this.request.trackId, settings.playerName || 'Racer', ms, record.ghost).catch(() => {});
    }
  }

  private awardMedal(record: TrackProgress, ms: number): void {
    const targets = medalTargets(this.session.track);
    const medal: Medal | null =
      ms <= targets.gold ? 'gold' : ms <= targets.silver ? 'silver' : ms <= targets.bronze ? 'bronze' : null;
    if (!medal) return;
    if (!record.medal || MEDAL_RANK[medal] > MEDAL_RANK[record.medal]) {
      record.medal = medal;
      this.host.hud.showToast(MEDAL_ICON[medal]);
    }
    if (medal === 'gold') unlockAchievement('gold_medal');
  }

  private checkDailyChallenge(ms: number): void {
    const daily = getDailyChallenge(dailySeed());
    const today = todayStr();
    if (this.request.trackId !== daily.def.id || ms > daily.targetMs || progress.dailyDone === today) return;
    progress.dailyDone = today;
    this.host.hud.showToast(`🔥 ${t('daily_challenge')} ✔`);
  }
}
