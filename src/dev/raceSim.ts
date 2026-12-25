// Balapan tanpa layar untuk mengukur AI (dijalankan scripts/race-sim.mjs di Node, tidak ikut ke pemain).
import RAPIER from '@dimforge/rapier3d-compat';
import { RaceSession } from '../game/RaceSession';
import { botsFor, moody } from '../game/modes/RaceVsAiMode';
import { CARS } from '../entities/carPresets';
import { TRACKS, findTrack } from '../world/tracks';
import { settings } from '../data/settings';
import { countdownSeconds } from '../game/systems/Countdown';
import type { BotSkill } from '../entities/Bot';
import { EVEN_TEMPERED, type DrivingStyle, type Mood } from '../entities/temperament';
import { FIXED_DT } from '../core/constants';
import type { Difficulty } from '../game/types';
import type { InputState } from '../ui/controls/Input';
import type { WeatherPlan } from '../world/weather';

export interface SimJob { trackId: string; difficulty: Difficulty; seed: number; seconds: number; rolling?: boolean; weather?: WeatherPlan; without?: string; mood?: Mood }
export interface SimResult extends SimJob {
  /** Benturan terasa (> 0.3) semua mobil. */
  hits: number;
  /** Detik-mobil di bawah 5 m/s setelah selepas start. */
  stuck: number;
  resets: number;
  /** Kejadian khas karakter lawan (tanpa mobil pemain). */
  nitros: number;
  rattled: number;
  blocks: number;
  /** Berapa kali urutan dua mobil bertukar. */
  passes: number;
  /** Kecepatan rata-rata (m/s) sepanjang lintasan. */
  pace: number;
  /** Tempat kejadian macet/reset (fraksi lap, dua desimal). */
  spots: string[];
  /** Tempat mobil merayap, satu catatan per detik. */
  slow: string[];
}

const IDLE: InputState = { steer: 0, throttle: 0, brake: 0, handbrake: true, nitro: false, lookBack: false };
const HIT = 0.3;
const CRAWL = 5;
const LAUNCH_S = 3;

export const trackIds = TRACKS.flatMap((t) => [t.id, `${t.id}-r`]);

/** Hilangkan satu sifat (atau 'semua') untuk mencari tahu sifat mana yang menyebabkan sesuatu. */
function tamed(skill: BotSkill, trait?: string): BotSkill {
  if (!trait || !skill.style) return skill;
  if (trait === 'semua') return { ...skill, style: EVEN_TEMPERED };
  return { ...skill, style: { ...skill.style, [trait]: EVEN_TEMPERED[trait as keyof DrivingStyle] } };
}

export async function simulate(job: SimJob): Promise<SimResult> {
  await RAPIER.init();
  settings.quality = 'low';
  const def = findTrack(job.trackId);
  const session = new RaceSession({
    def, preset: CARS[job.seed % CARS.length], gridSlot: job.seed % 4, bots: botsFor({ laps: 9, difficulty: job.difficulty, quali: false }).map((s) => tamed(moody(s, job.mood ?? 'calm'), job.without)), rollingStart: job.rolling, weather: job.weather,
  });
  session.engageAutopilot();
  const { track, bots } = session;
  const cars = [session.car, ...bots.map((b) => b.car)];
  const result: SimResult = { ...job, hits: 0, stuck: 0, resets: 0, nitros: 0, rattled: 0, blocks: 0, passes: 0, pace: 0, spots: [], slow: [] };
  const spot = (i: number) => result.spots.push(track.progressOf(cars[i].group.position).toFixed(2));
  cars.forEach((car, i) => {
    const reset = car.reset.bind(car);
    car.reset = (traffic) => { result.resets++; spot(i); reset(traffic); };
  });

  if (job.rolling) for (let k = 0; k < countdownSeconds(true) / FIXED_DT || !session.readyToStart; k++) session.simulate(FIXED_DT, () => IDLE, false);
  const pilots = [(session as unknown as { autopilot: (typeof bots)[number] }).autopilot, ...bots];
  const start = pilots.map((p) => p.totalProgress());
  let order = '';
  const ticks = Math.round(job.seconds / FIXED_DT);
  for (let k = 0; k < ticks; k++) {
    session.simulate(FIXED_DT, () => IDLE, true);
    cars.forEach((car) => { if (car.consumeCrash() > HIT) result.hits++; });
    for (const bot of bots) {
      if (bot.car.consumeNitroStart()) result.nitros++;
      if (bot.consumeRattler()) result.rattled++;
    }
    if (k * FIXED_DT < LAUNCH_S) continue;
    cars.forEach((car) => {
      if (car.speedKmh() / 3.6 >= CRAWL) return;
      result.stuck += FIXED_DT;
      if (k % 60 === 0) result.slow.push(track.progressOf(car.group.position).toFixed(2));
    });
    if (k % 30) continue;
    const ranks = pilots.map((p, i) => ({ i, at: p.totalProgress() })).sort((a, b) => b.at - a.at).map((e) => e.i).join('');
    if (order && ranks !== order) result.passes++;
    order = ranks;
  }
  const travelled = pilots.reduce((sum, p, i) => sum + p.totalProgress() - start[i], 0) / pilots.length;
  result.pace = (travelled * track.lapLength) / job.seconds;
  result.blocks = bots.reduce((sum, b) => sum + b.blocks, 0);
  session.dispose();
  return result;
}
