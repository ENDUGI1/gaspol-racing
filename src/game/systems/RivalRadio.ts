import { BOT_NAMES } from '../../core/constants';
import { banterLine, type BanterCue } from '../../data/banter';
import { rivalLine } from '../../data/rivalLines';
import { rivalMood, rivalState } from '../../data/rivalry';
import { settings } from '../../data/settings';
import type { Hud } from '../../ui/hud';
import type { GameAudio } from '../../services/audio';
import type { RaceSession } from '../RaceSession';
import type { Telemetry } from './Telemetry';

const QUIET_MS = 6500;           // jeda antar celetukan
const URGENT_AFTER_MS = 3000;     // kabar penting boleh memotong jeda, tapi tidak memotong kalimat
const QUIET_AFTER_GO_MS = 4000;  // rebutan posisi selepas start tidak dikomentari
const INTRO_DELAY_S = 0.6;
const CLEAR_LEAD_M = 3;          // unggul sejauh ini baru dihitung menyalip
const EARSHOT_M = 45;
const BUMP = 0.25;
const BUMP_RANGE_M = 5.5;
const NITRO_BEHIND_M = 28;

/** Mendengarkan balapan dan memutuskan kapan seorang lawan angkat bicara, dan siapa. */
export class RivalRadio {
  private quietUntil = 0;
  private introIn = INTRO_DELAY_S;
  /** Per lawan: true = di depan pemain. */
  private leading: (boolean | undefined)[] = [];

  constructor(private readonly hud: Hud, private readonly audio: GameAudio, private readonly session: RaceSession) {}

  /** Satu lawan menyapa sebelum lampu menyala; yang punya cerita dari balapan lalu didahulukan. */
  introduce(dt: number): void {
    if (this.introIn <= 0) return;
    this.introIn -= dt;
    if (this.introIn > 0) return;
    const states = this.session.bots.map((_, i) => ({ i, mood: rivalMood(i), ...rivalState(i) }));
    const teller = states.find((s) => s.fresh && s.mood === 'grudge') ?? states.find((s) => s.fresh);
    if (teller?.memory) this.show(teller.i, rivalLine(BOT_NAMES[teller.i], teller.memory, 'before'));
    else this.say(Math.floor(Math.random() * states.length), 'intro');
  }

  onGo(now: number): void {
    this.introIn = 0;
    this.quietUntil = now + QUIET_AFTER_GO_MS;
  }

  /** Lawan yang paling dekat posisinya dengan pemain. */
  lastLap(now: number): void {
    const mine = this.session.playerProgress();
    const gaps = this.session.bots.map((b) => Math.abs(b.totalProgress() - mine));
    this.speak(gaps.indexOf(Math.min(...gaps)), 'last_lap', now, true);
  }

  update(tm: Telemetry): void {
    const { bots, car, track } = this.session;
    const mine = this.session.playerProgress();
    bots.forEach((bot, i) => {
      const lead = (bot.totalProgress() - mine) * track.lapLength;
      const range = bot.car.group.position.distanceTo(car.group.position);
      // Dibaca tiap frame walau sedang sunyi, supaya kejadian lama tidak menyusul belakangan
      const rattled = bot.consumeRattler() === car;
      const nitro = bot.car.consumeNitroStart();
      const swapped = this.swapped(i, lead);
      if (range > EARSHOT_M) return;
      if (tm.crash > BUMP && range < BUMP_RANGE_M) this.speak(i, 'bumped', tm.now);
      else if (rattled) this.speak(i, 'rattled', tm.now);
      else if (swapped) this.speak(i, swapped, tm.now);
      else if (nitro && lead < 0 && lead > -NITRO_BEHIND_M) this.speak(i, 'nitro', tm.now);
    });
  }

  private swapped(i: number, lead: number): BanterCue | null {
    if (Math.abs(lead) < CLEAR_LEAD_M) return null;
    const before = this.leading[i];
    this.leading[i] = lead > 0;
    if (before === undefined || before === this.leading[i]) return null;
    if (lead < 0) return 'overtaken';
    return rivalMood(i) === 'grudge' ? 'payback' : 'overtakes';
  }

  private speak(i: number, cue: BanterCue, now: number, urgent = false): void {
    const allowedAt = urgent ? this.quietUntil - QUIET_MS + URGENT_AFTER_MS : this.quietUntil;
    if (now < allowedAt) return;
    this.quietUntil = now + QUIET_MS;
    this.say(i, cue);
  }

  private say(i: number, cue: BanterCue): void {
    this.show(i, banterLine(BOT_NAMES[i], cue));
  }

  private show(i: number, line: string): void {
    if (!settings.banter) return;
    this.hud.showRadio(BOT_NAMES[i], `#${this.session.bots[i].car.preset.color.toString(16).padStart(6, '0')}`, line);
    this.audio.radioClick();
  }
}
