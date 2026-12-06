import { BaseMode, LapDelta, type ModeHost, type SessionNeeds } from './GameMode';
import { BOT_SKILLS, type BotSkill } from '../../entities/Bot';
import { DEFAULT_RACE_OPTS, type RaceOpts, type RaceRequest, type Standing } from '../types';
import { BOT_NAMES, DIFFICULTY_SPEED } from '../../core/constants';
import { stats, markStatsDirty } from '../../data/progress';
import { unlockAchievement } from '../../data/achievements';
import { settings } from '../../data/settings';
import { t } from '../../core/i18n';

/** Skill bot disesuaikan tingkat kesulitan: kecepatan lurus + keberanian menikung. */
export function botsFor(opts: RaceOpts): BotSkill[] {
  const mul = DIFFICULTY_SPEED[opts.difficulty] ?? 1;
  const gripMul = 0.5 + mul * 0.5;
  return BOT_SKILLS.map((skill) => ({ ...skill, topSpeed: skill.topSpeed * mul, grip: skill.grip * gripMul }));
}

/** Balapan melawan 3 bot sampai jumlah lap tercapai. */
export class RaceVsAiMode extends BaseMode {
  readonly id = 'race' as const;
  readonly hudLaps: number;
  private opts: RaceOpts;
  private delta: LapDelta;
  private lapTimes: number[] = [];

  constructor(host: ModeHost, request: RaceRequest) {
    super(host, request);
    this.opts = request.opts ?? DEFAULT_RACE_OPTS;
    this.hudLaps = this.opts.laps;
    this.delta = new LapDelta(host.hud);
  }

  sessionNeeds(): SessionNeeds {
    return { gridSlot: this.request.gridSlot ?? 0, bots: botsFor(this.opts) };
  }

  onLapComplete(ms: number): void {
    this.lapTimes.push(ms);
    this.delta.record(ms);
    if (this.session.lapTimer.lapCount >= this.opts.laps) this.finishRace();
  }

  hudStatus(): string {
    return `P${this.session.playerRank()}/${this.session.bots.length + 1}`;
  }

  extraMapDots() {
    return this.session.bots.map((b) => ({ pos: b.car.group.position, color: '#ffffff' }));
  }

  private finishRace(): void {
    const standings = this.standings();
    const playerWon = standings[0]?.you === true;

    stats.racesFinished++;
    if (playerWon) {
      stats.racesWon++;
      if (this.opts.difficulty === 'hard') stats.winsHard++;
      unlockAchievement('race_win');
    }
    markStatsDirty();

    this.host.finish(t('finish'), {
      mode: 'race',
      trackId: this.request.trackId,
      lapTimes: this.lapTimes,
      newRecord: false,
      medal: null,
      standings,
      playerWon,
    }, 1800);
  }

  /** Pemain baru saja finis, jadi dari sudut pandangnya ia di depan siapa pun yang belum finis. */
  private standings(): Standing[] {
    const playerEntry = { name: settings.playerName || t('you'), you: true, prog: Infinity, finished: true };
    const botEntries = this.session.bots.map((b, i) => ({
      name: `Bot ${BOT_NAMES[i] ?? i + 1}`,
      you: false,
      prog: b.totalProgress(),
      finished: b.laps >= this.opts.laps,
    }));
    return [playerEntry, ...botEntries]
      .sort((a, b) => b.prog - a.prog)
      .map(({ name, you, finished }) => ({ name, you, finished }));
  }
}
