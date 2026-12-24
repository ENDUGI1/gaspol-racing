import { estimateLapMs, type BotSkill } from '../entities/Bot';
import type { TrackData } from '../world/TrackData';

export interface MedalTargets { gold: number; silver: number; bronze: number }

/** Pembalap acuan: melaju di batas ban tanpa nitro & drift boost. */
const REFERENCE: BotSkill = { topSpeed: 41, grip: 17 };

/** Target waktu lap per sirkuit, dihitung dari bentuk tikungannya (bukan sekadar panjangnya). */
export function medalTargets(track: TrackData): MedalTargets {
  const reference = estimateLapMs(track, REFERENCE);
  return {
    gold: Math.round(reference * 1.03),
    silver: Math.round(reference * 1.17),
    bronze: Math.round(reference * 1.42),
  };
}
