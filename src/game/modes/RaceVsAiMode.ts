import { BaseMode, LapDelta, type ModeHost, type SessionNeeds } from './GameMode';
import { BOT_SKILLS, type BotSkill } from '../../entities/Bot';
import { DEFAULT_RACE_OPTS, type RaceOpts, type RaceRequest, type Standing } from '../types';
import { BOT_NAMES, DIFFICULTY_SPEED } from '../../core/constants';
import { stats, markStatsDirty, recordDuels } from '../../data/progress';
import { rememberRace, rivalMood } from '../../data/rivalry';
import { unlockAchievement } from '../../data/achievements';
import { settings } from '../../data/settings';
import { t } from '../../core/i18n';
import { EVEN_TEMPERED, inMood, type Mood } from '../../entities/temperament';
import { RivalRadio } from '../systems/RivalRadio';
import { RivalWitness } from '../systems/RivalWitness';
import type { RaceSession } from '../RaceSession';
import type { Telemetry } from '../systems/Telemetry';
import type { TowerRow, HudStatus } from '../../ui/hud';

/** Skill bot disesuaikan tingkat kesulitan: kecepatan lurus + keberanian menikung. */
export function botsFor(opts: RaceOpts): BotSkill[] {
  const mul = DIFFICULTY_SPEED[opts.difficulty] ?? 1;
  const gripMul = 0.5 + mul * 0.5;
  return BOT_SKILLS.map((skill) => ({ ...skill, topSpeed: skill.topSpeed * mul, grip: skill.grip * gripMul }));
}

/** Pengemudi yang sama, dengan suasana hati yang dibawanya hari ini. */
export const moody = (skill: BotSkill, mood: Mood): BotSkill => ({ ...skill, style: inMood(skill.style ?? EVEN_TEMPERED, mood) });

const cssColor = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

/** Balapan melawan 3 bot sampai jumlah lap tercapai. */
export class RaceVsAiMode extends BaseMode {
  readonly id = 'race' as const;
  readonly hudLaps: number;
  private opts: RaceOpts;
  private delta: LapDelta;
  private lapTimes: number[] = [];
  /** Waktu total tiap bot yang sudah finis (ms sejak lampu padam), menurut indeks bot. */
  private botFinishMs = new Map<number, number>();
  private radio!: RivalRadio;
  private witness!: RivalWitness;
  /** Suasana hati selama balapan ini; hasilnya baru mengubah balapan berikutnya. */
  private readonly moods: Mood[] = BOT_NAMES.map((_, i) => rivalMood(i));
  private started = false;
  private startedAt = 0;
  private now = 0;

  constructor(host: ModeHost, request: RaceRequest) {
    super(host, request);
    this.opts = request.opts ?? DEFAULT_RACE_OPTS;
    this.hudLaps = this.opts.laps;
    this.delta = new LapDelta(host.hud);
  }

  sessionNeeds(): SessionNeeds {
    return { gridSlot: this.request.gridSlot ?? 0, bots: botsFor(this.opts).map((skill, i) => moody(skill, this.moods[i])), rollingStart: this.opts.start === 'rolling' };
  }

  attach(session: RaceSession): void {
    super.attach(session);
    this.radio = new RivalRadio(this.host.hud, this.host.audio, session);
    this.witness = new RivalWitness(session);
  }

  onGo(now: number): void {
    this.started = true;
    this.startedAt = this.now = now;
    this.radio.onGo(now);
  }

  onLapComplete(ms: number): void {
    this.lapTimes.push(ms);
    this.delta.record(ms);
    const left = this.opts.laps - this.session.lapTimer.lapCount;
    if (left <= 0) this.finishRace();
    else if (left === 1) {
      this.witness.lastLap();
      this.radio.lastLap(this.now);
    }
  }

  afterFrame(dt: number): void {
    if (!this.started) this.radio.introduce(dt);
  }

  update(tm: Telemetry): void {
    this.now = tm.now;
    this.recordBotFinishers();
    this.witness.update(tm.dt);
    this.radio.update(tm);
  }

  hudStatus(): HudStatus {
    return { main: `P${this.session.playerRank()}`, side: `/${this.session.bots.length + 1}` };
  }

  extraMapDots() {
    return this.session.bots.map((b) => ({ pos: b.car.group.position, color: cssColor(b.car.preset.color) }));
  }

  /** Selisih ditampilkan dalam detik ke pemimpin, dihitung dari jarak & kecepatan mobil itu sendiri. */
  liveStandings(): TowerRow[] {
    const { bots, car, track } = this.session;
    const entries = [
      { id: 'you', name: settings.playerName || t('you'), you: true, mood: 'calm' as Mood, car, progress: this.session.playerProgress() },
      ...bots.map((bot, i) => ({ id: `bot${i}`, name: BOT_NAMES[i], you: false, mood: this.moods[i], car: bot.car, progress: bot.totalProgress() })),
    ].sort((a, b) => b.progress - a.progress);
    const leader = entries[0].progress;
    return entries.map((e, i) => {
      const seconds = ((leader - e.progress) * track.lapLength) / Math.max(12, e.car.speedKmh() / 3.6);
      return { id: e.id, name: e.name, you: e.you, mood: e.mood, color: cssColor(e.car.preset.color), gap: i === 0 ? t('leader') : `+${seconds.toFixed(1)}` };
    });
  }

  private finishRace(): void {
    const standings = this.standings();
    const playerWon = standings[0]?.you === true;

    this.onStandings(standings);
    const rivalNews = rememberRace(this.witness.encounters(standings.map((s) => s.id)));

    this.host.finish(t('finish'), {
      mode: 'race',
      trackId: this.request.trackId,
      lapTimes: this.lapTimes,
      newRecord: false,
      medal: null,
      standings,
      playerWon,
      rivalNews,
      championship: this.request.championship,
    }, 1800);
  }

  /** Catat hasil akhir ke statistik; turunan bisa menambah pencatatannya sendiri. */
  protected onStandings(standings: Standing[]): void {
    stats.racesFinished++;
    if (standings[0].you) {
      stats.racesWon++;
      if (this.opts.difficulty === 'hard') stats.winsHard++;
      unlockAchievement('race_win');
      if (this.session.weather.wetness > 0.6) unlockAchievement('rain_win');
    }
    recordDuels(standings.map((s) => s.id));
    markStatsDirty();
  }

  private recordBotFinishers(): void {
    this.session.bots.forEach((bot, i) => {
      if (bot.laps >= this.opts.laps && !this.botFinishMs.has(i)) this.botFinishMs.set(i, this.now - this.startedAt);
    });
  }

  /**
   * Klasemen akhir saat pemain finis. Bot yang masih di lintasan mendapat perkiraan waktu
   * dari sisa jarak dibagi kecepatan rata-ratanya sendiri selama balapan.
   */
  private standings(): Standing[] {
    this.recordBotFinishers(); // tangkap bot yang finis di frame yang sama
    const elapsed = this.now - this.startedAt;
    const entries = [
      { id: 'you', name: settings.playerName || t('you'), you: true, ms: elapsed, lapsBehind: 0 },
      ...this.session.bots.map((bot, i) => {
        const done = Math.max(0.05, bot.totalProgress());
        const remaining = Math.max(0, this.opts.laps - done);
        const finished = this.botFinishMs.get(i);
        return {
          id: `bot${i}`, name: BOT_NAMES[i], you: false,
          ms: finished ?? elapsed * (1 + remaining / done),
          lapsBehind: finished === undefined ? Math.floor(remaining) : 0,
        };
      }),
    ].sort((a, b) => a.ms - b.ms);
    const winner = entries[0].ms;
    return entries.map((e, i) => ({ id: e.id, name: e.name, you: e.you, gap: { ms: i === 0 ? e.ms : e.ms - winner, laps: e.lapsBehind } }));
  }
}
